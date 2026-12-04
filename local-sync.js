(() => {
  const STORE_KEY = 'human-archive-pixel-2';
  const LANG_KEY = 'archive-lang';
  const TRACKED = new Set([STORE_KEY, LANG_KEY]);
  const TAURI_BOOT_FLAG = '__100bcards_tauri_booted__';

  const rawSetItem = Storage.prototype.setItem;
  const rawGetItem = Storage.prototype.getItem;
  const rawRemoveItem = Storage.prototype.removeItem;

  const boot = window.__LOCAL_BOOTSTRAP__ || {};
  const isLocalServer = !!boot.isLocalServer;
  const tauriInvoke = () => window.__TAURI__?.core?.invoke || null;
  const isTauri = !!boot.isTauri || typeof window.__TAURI__?.core?.invoke === 'function';
  const tabId = Math.random().toString(36).slice(2, 10);
  const channel = typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('100bcards-local-sync')
    : null;

  // In-memory mirror guarantees disk sync & reads keep working even if localStorage hits 5MB quota
  const memMirror = new Map();
  let currentRev = Number.isSafeInteger(boot.rev) ? boot.rev : 0;
  let conflictDetected = false;
  let storageQuotaHit = false;
  let fileHandle = null; // Optional File System Access API handle for static web / offline mode

  const pending = new Map();
  let syncing = false;
  let lastSyncAt = null;
  let lastError = null;

  function showConflictBanner() {
    if (document.getElementById('localSyncConflictBanner')) return;
    const render = () => {
      if (document.getElementById('localSyncConflictBanner')) return;
      const bar = document.createElement('div');
      bar.id = 'localSyncConflictBanner';
      bar.style.cssText = [
        'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:99999;',
        'background:#231838;color:#f6e6bd;border:1px solid #dcbd84;border-radius:12px;',
        'padding:10px 14px;font-size:13px;display:flex;align-items:center;gap:10px;',
        'box-shadow:0 12px 32px rgba(0,0,0,.45);max-width:92vw;',
      ].join('');
      bar.innerHTML =
        '<span>检测到其他标签页已更新存档，当前页已暂停覆盖写入</span>' +
        '<button type="button" style="background:#dcbd84;color:#1c142c;border:0;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer">刷新同步</button>';
      bar.querySelector('button').addEventListener('click', () => window.location.reload());
      document.body.appendChild(bar);
    };
    if (document.body) render();
    else window.addEventListener('DOMContentLoaded', render, { once: true });
  }

  if (channel && !isTauri) {
    channel.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || msg.tabId === tabId) return;
      if (msg.type === 'save-updated' && Number.isSafeInteger(msg.rev) && msg.rev > currentRev) {
        conflictDetected = true;
        showConflictBanner();
      } else if (msg.type === 'save-reset') {
        window.location.reload();
      }
    });
  }

  async function writeBoundFile(valueStr) {
    if (!fileHandle) return;
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(valueStr);
      await writable.close();
      lastSyncAt = new Date().toISOString();
      lastError = null;
    } catch (err) {
      lastError = err?.message || String(err);
      console.warn('[LocalSync] 写入绑定本地文件失败:', lastError);
    }
  }

  async function drainQueue() {
    if (syncing || pending.size === 0) return;
    if (conflictDetected) return;
    syncing = true;
    try {
      while (pending.size > 0) {
        const [key, value] = pending.entries().next().value;
        pending.delete(key);

        if (isTauri && tauriInvoke()) {
          await tauriInvoke()('write_save', { key, value });
          currentRev += 1;
          lastSyncAt = new Date().toISOString();
          lastError = null;
        } else if (isLocalServer) {
          const resp = await fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value, baseRev: key === STORE_KEY ? currentRev : undefined }),
            keepalive: true,
          });
          if (resp.status === 409) {
            conflictDetected = true;
            showConflictBanner();
            pending.clear();
            return;
          }
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const data = await resp.json().catch(() => ({}));
          if (key === STORE_KEY && Number.isSafeInteger(data.rev)) {
            currentRev = data.rev;
            channel?.postMessage({ type: 'save-updated', rev: currentRev, tabId });
          }
          lastSyncAt = new Date().toISOString();
          lastError = null;
        } else if (key === STORE_KEY && fileHandle) {
          await writeBoundFile(value);
        }
      }
    } catch (err) {
      lastError = err?.message || String(err);
      console.warn('[LocalSync] 写入本地硬盘存档失败:', lastError);
    } finally {
      syncing = false;
      if (pending.size > 0 && !conflictDetected) {
        setTimeout(drainQueue, 300);
      }
    }
  }

  function enqueueSync(key, value) {
    if (conflictDetected) return;
    if (!isTauri && !isLocalServer && !(key === STORE_KEY && fileHandle)) return;
    pending.set(key, String(value));
    drainQueue();
  }

  function flushBeacon() {
    if (!isLocalServer || conflictDetected || pending.size === 0) return;
    if (typeof navigator.sendBeacon !== 'function') return;
    for (const [key, value] of pending.entries()) {
      const payload = { key, value, baseRev: key === STORE_KEY ? currentRev : undefined };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      navigator.sendBeacon('/api/save', blob);
    }
    pending.clear();
  }

  // Startup hydration:
  // - Local Node server: always hydrate from fresh server-rendered boot payload.
  // - Tauri desktop: hydrate synchronously from Rust boot payload on cold start (avoid overwriting on F5 reload).
  const shouldHydrateFromBoot = isLocalServer || (isTauri && !sessionStorage.getItem(TAURI_BOOT_FLAG));
  if (shouldHydrateFromBoot) {
    try {
      if (isTauri) {
        try { sessionStorage.setItem(TAURI_BOOT_FLAG, '1'); } catch {}
      }
      if (boot.hasDiskSave && boot.save && typeof boot.save === 'object') {
        const serialized = JSON.stringify(boot.save);
        memMirror.set(STORE_KEY, serialized);
        try {
          rawSetItem.call(window.localStorage, STORE_KEY, serialized);
        } catch {
          storageQuotaHit = true;
        }
      } else {
        memMirror.delete(STORE_KEY);
        try {
          rawRemoveItem.call(window.localStorage, STORE_KEY);
        } catch {}
      }

      if (typeof boot.lang === 'string' && boot.lang) {
        memMirror.set(LANG_KEY, boot.lang);
        try {
          rawSetItem.call(window.localStorage, LANG_KEY, boot.lang);
        } catch {}
      }
    } catch (err) {
      console.warn('[LocalSync] 启动同步异常:', err);
    }
  }

  // Always enqueue disk sync BEFORE attempting localStorage write so 5MB quota never breaks persistence
  Storage.prototype.setItem = function patchedSetItem(key, value) {
    const strVal = String(value);
    if (this === window.localStorage && TRACKED.has(key)) {
      memMirror.set(key, strVal);
      enqueueSync(key, strVal);
      try {
        rawSetItem.call(this, key, strVal);
        storageQuotaHit = false;
      } catch (err) {
        storageQuotaHit = true;
        if (isTauri || isLocalServer || fileHandle) {
          console.warn('[LocalSync] 浏览器 localStorage 配额已满，已由本地硬盘存档接管:', err?.message);
          return;
        }
        throw err;
      }
      return;
    }
    rawSetItem.call(this, key, strVal);
  };

  Storage.prototype.getItem = function patchedGetItem(key) {
    if (this === window.localStorage && TRACKED.has(key)) {
      if (memMirror.has(key)) return memMirror.get(key);
    }
    return rawGetItem.call(this, key);
  };

  window.addEventListener('pagehide', flushBeacon);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushBeacon();
  });

  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.LocalSync = {
    isLocalServer,
    isTauri,
    dataDir: boot.dataDir || null,
    status: () => ({
      isLocalServer,
      isTauri,
      dataDir: boot.dataDir || null,
      rev: currentRev,
      conflictDetected,
      storageQuotaHit,
      boundFile: fileHandle ? fileHandle.name : null,
      syncing,
      pendingKeys: [...pending.keys()],
      lastSyncAt,
      lastError,
    }),
    flush: drainQueue,
    openDataDir: async () => {
      if (isTauri && tauriInvoke()) {
        return tauriInvoke()('open_data_dir');
      }
      throw new Error('仅桌面客户端支持直接打开文件夹');
    },
    downloadBackup: () => {
      if (isLocalServer) {
        window.open('/api/backup', '_blank');
        return;
      }
      const raw = memMirror.get(STORE_KEY) || rawGetItem.call(window.localStorage, STORE_KEY);
      const obj = raw ? JSON.parse(raw) : (window.GameAPI?.getSave?.() || {});
      const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      downloadJsonFile(obj, `100bcards-save-${ts}.json`);
    },
    importSave: async (saveObjOrJsonString) => {
      const obj = typeof saveObjOrJsonString === 'string'
        ? JSON.parse(saveObjOrJsonString)
        : saveObjOrJsonString;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error('存档格式必须是 JSON 对象');
      }
      const str = JSON.stringify(obj);
      if (isTauri && tauriInvoke()) {
        await tauriInvoke()('import_save', { value: str });
      } else if (isLocalServer) {
        const resp = await fetch('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ save: obj }),
        });
        const result = await resp.json();
        if (!resp.ok || !result.ok) {
          throw new Error(result.error || `HTTP ${resp.status}`);
        }
        currentRev = result.rev ?? currentRev + 1;
        channel?.postMessage({ type: 'save-reset', rev: currentRev, tabId });
      }
      memMirror.set(STORE_KEY, str);
      try {
        rawSetItem.call(window.localStorage, STORE_KEY, str);
      } catch {}
      if (!isTauri && !isLocalServer && fileHandle) {
        await writeBoundFile(str);
      }
      window.location.reload();
      return { ok: true };
    },
    resetSave: async () => {
      if (isTauri && tauriInvoke()) {
        await tauriInvoke()('reset_save');
      } else if (isLocalServer) {
        const resp = await fetch('/api/reset', { method: 'POST' });
        const result = await resp.json();
        if (!resp.ok || !result.ok) {
          throw new Error(result.error || `HTTP ${resp.status}`);
        }
        currentRev = result.rev ?? currentRev + 1;
        channel?.postMessage({ type: 'save-reset', rev: currentRev, tabId });
      }
      memMirror.delete(STORE_KEY);
      try {
        rawRemoveItem.call(window.localStorage, STORE_KEY);
      } catch {}
      window.location.reload();
      return { ok: true };
    },
    // Static web / offline mode helper: bind a local save.json via File System Access API
    bindLocalFile: async () => {
      if (typeof window.showSaveFilePicker !== 'function') {
        throw new Error('当前浏览器不支持 File System Access API，请使用 Chrome 或 Edge 桌面版');
      }
      fileHandle = await window.showSaveFilePicker({
        suggestedName: '100bcards-save.json',
        types: [{ description: 'JSON Save', accept: { 'application/json': ['.json'] } }],
      });
      const current = memMirror.get(STORE_KEY) || rawGetItem.call(window.localStorage, STORE_KEY);
      if (current) await writeBoundFile(current);
      return fileHandle.name;
    },
  };
})();
