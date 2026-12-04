/* 100b 离线版：把网页的「下载/分享/复制」接到 Android 原生 */
(function () {
  var N = window.YGNative;
  if (!N) return;

  function b64(fileOrBlob, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var s = String(fr.result || '');
      cb(s.indexOf(',') >= 0 ? s.split(',')[1] : '', fileOrBlob.type || 'application/octet-stream');
    };
    fr.readAsDataURL(fileOrBlob);
  }

  // 1) blob: / data: 的 <a download> → 存到 下载/100b/
  var rawClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var a = this, href = a.href || '', name = a.download;
    try {
      if (name && href.indexOf('blob:') === 0) {
        fetch(href).then(function (r) { return r.blob(); }).then(function (blob) {
          b64(blob, function (data, mime) { N.saveBase64(name, mime, data); });
        }).catch(function () { rawClick.call(a); });
        return;
      }
      if (name && href.indexOf('data:') === 0) {
        var comma = href.indexOf(',');
        if (comma > 0) {
          N.saveBase64(name, (href.slice(5, comma).split(';')[0]) || 'application/octet-stream', href.slice(comma + 1));
          return;
        }
      }
    } catch (e) { /* 回退到原生行为 */ }
    return rawClick.apply(a, arguments);
  };

  // 2) navigator.share：WebView 没有，映射成"保存文件"
  try {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: function (d) { return !!(d && d.files && d.files.length); }
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: function (d) {
        return new Promise(function (resolve, reject) {
          var f = d && d.files && d.files[0];
          if (!f) return reject(new Error('no file'));
          b64(f, function (data, mime) {
            try { N.saveBase64(f.name || 'card.png', mime || f.type || 'image/png', data); resolve(); }
            catch (e) { reject(e); }
          });
        });
      }
    });
  } catch (e) { /* ignore */ }

  // 3) 剪贴板兜底
  try {
    var clip = navigator.clipboard;
    if (!clip || !clip.writeText) {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: function (t) { N.copyText(String(t)); return Promise.resolve(); } }
      });
    }
  } catch (e) { /* ignore */ }
})();
