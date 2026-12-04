/* 启动公告：关于这个离线版 */
(function () {
  var KEY = '100b-notice';
  var VER = 'v1.5';

  var CSS = ''
    + '.n100-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;'
    + 'padding:22px;background:rgba(28,20,44,.55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}'
    + '.n100-card{position:relative;width:100%;max-width:430px;max-height:86vh;overflow:auto;border-radius:20px;'
    + 'background:linear-gradient(180deg,#fbf8f1,#f3eee2);color:#2c2318;'
    + 'border:1px solid #d8c9a6;box-shadow:0 26px 70px rgba(0,0,0,.45);padding:22px 20px 16px}'
    + '.n100-card:before{content:"";position:absolute;inset:8px;border:1px solid rgba(160,130,80,.28);border-radius:14px;pointer-events:none}'
    + '.n100-tag{display:inline-block;font:600 11px/1 system-ui,sans-serif;letter-spacing:.18em;color:#8a6a2f;'
    + 'border:1px solid #d8c9a6;border-radius:999px;padding:5px 10px;margin-bottom:12px}'
    + '.n100-title{margin:0 0 10px;font-size:21px;line-height:1.3;font-weight:800;letter-spacing:.02em}'
    + '.n100-body{font-size:14px;line-height:1.85;color:#3a2f22}'
    + '.n100-body p{margin:0 0 10px}'
    + '.n100-body b{color:#7d5218}'
    + '.n100-hr{height:1px;background:linear-gradient(90deg,transparent,#d8c9a6,transparent);margin:14px 0}'
    + '.n100-sign{font-size:12px;color:#8b7c63;line-height:1.7}'
    + '.n100-actions{display:flex;gap:10px;margin-top:16px}'
    + '.n100-btn{flex:1;border:0;border-radius:12px;padding:13px 12px;font-size:15px;font-weight:700;cursor:pointer}'
    + '.n100-btn.primary{background:#2b2140;color:#f6e6bd;box-shadow:0 8px 20px rgba(43,33,64,.28)}'
    + '.n100-btn.ghost{background:#fff;color:#5a4a32;border:1px solid #d8c9a6}'
    + '@media (max-width:360px){.n100-title{font-size:19px}.n100-body{font-size:13px}}';

  function injectCSS() {
    if (document.getElementById('n100-style')) return;
    var st = document.createElement('style');
    st.id = 'n100-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function close() {
    var el = document.getElementById('n100-overlay');
    if (el) el.remove();
    try { localStorage.setItem(KEY, VER); } catch (e) {}
  }

  function show(force) {
    if (!force) {
      try { if (localStorage.getItem(KEY) === VER) return; } catch (e) {}
    }
    if (document.getElementById('n100-overlay')) return;
    injectCSS();
    var wrap = document.createElement('div');
    wrap.className = 'n100-overlay';
    wrap.id = 'n100-overlay';
    wrap.innerHTML = ''
      + '<div class="n100-card" role="dialog" aria-modal="true" aria-labelledby="n100-title">'
      + '  <div class="n100-tag">关于这个版本</div>'
      + '  <h2 class="n100-title" id="n100-title">1000亿分之一 · 离线版</h2>'
      + '  <div class="n100-body">'
      + '    <p>《1000亿分之一》的原作在 <b>100bcards.com</b>（原作者网站，<b>目前已关闭</b>）。</p>'
      + '    <p>原作只有网页这一种形态——服务器一停，抽卡、图鉴、进度就全都打不开了。我做这个版本，就是为了让它别再这样消失。</p>'
      + '    <p>这一版把整份游戏搬进了手机：卡池、图鉴、语言、存档全部<b>本地运行</b>，不连服务器，也不用登录账号。</p>'
      + '    <p>只要不卸载这个应用，它<b>随时都能打开</b>。进度存在本机，卸载才会清空——重要的话，去<b>「关于 → 本地存档」</b>备份一份 JSON。</p>'
      + '  </div>'
      + '  <div class="n100-hr"></div>'
      + '  <div class="n100-sign">原作 © 100bcards.com<br>本版本为离线保存与个人游玩制作，与原作者无隶属关系。</div>'
      + '  <div class="n100-actions">'
      + '    <button type="button" class="n100-btn primary" data-n100="ok">知道了</button>'
      + '    <button type="button" class="n100-btn ghost" data-n100="save">本地存档</button>'
      + '  </div>'
      + '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('[data-n100]');
      if (!b) return;
      var act = b.getAttribute('data-n100');
      close();
      if (act === 'save') {
        try { window.__onShowAbout && window.__onShowAbout(); } catch (err) {}
      }
    });
  }

  window.show100bNotice = function (force) { show(!!force); };

  function boot() { setTimeout(function () { show(false); }, 700); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
