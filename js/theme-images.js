(function () {
  'use strict';
  var FE = window.FE;

  function relativePath(value) {
    if (typeof value !== 'string') return '';
    var path = value.trim().replace(/\\/g, '/');
    if (!path || /[:\x00-\x1f]/.test(path) || path[0] === '/' || path.split('/').indexOf('..') >= 0) return '';
    return path.split('/').filter(function (part) { return part && part !== '.'; }).join('/');
  }

  FE.setThemeImageFiles = function (entries, directory) {
    var old = FE.state.previewThemeImages || {}, images = Object.create(null);
    Object.keys(old).forEach(function (key) { if (old[key].url) URL.revokeObjectURL(old[key].url); });
    var root = directory ? relativePath(directory) + '/' : '';
    (entries || []).forEach(function (entry) {
      var path = relativePath(entry.path);
      if (!path.startsWith(root) || !/\.(png|jpe?g|webp|gif|bmp)$/i.test(path)) return;
      var file = entry.file;
      if (typeof Blob === 'undefined' || !(file instanceof Blob) || file.size > 12582912) return;
      images[path.slice(root.length)] = { file: file };
    });
    FE.state.previewThemeImages = images;
  };

  function bounds(value, fallback, low, high) {
    var number = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.max(low, Math.min(high, number)) : fallback;
  }
  FE.themeImageRect = function (width, height, imageWidth, imageHeight, mode, transform) {
    if (!(width > 0 && height > 0 && imageWidth > 0 && imageHeight > 0)) return null;
    mode = String(mode || 'cover').toLowerCase();
    if (mode === 'fill') return { x: 0, y: 0, width: width, height: height };
    transform = transform || {};
    var fit = mode === 'contain' ? Math.min : Math.max;
    var scale = fit(width / imageWidth, height / imageHeight) * bounds(transform.scale, 1, 1, 4);
    var scaledWidth = scale * imageWidth, scaledHeight = scale * imageHeight;
    function offset(frame, size, amount) {
      var limit = Math.max(0, (size / frame - 1) / 2);
      return (frame - size) / 2 + frame * bounds(bounds(amount, 0, -2, 2), 0, -limit, limit);
    }
    return { x: offset(width, scaledWidth, transform.offsetX), y: offset(height, scaledHeight, transform.offsetY), width: scaledWidth, height: scaledHeight };
  };

  function asset(path) {
    var images = FE.state.previewThemeImages, key = relativePath(path);
    if (!images || !key || !Object.prototype.hasOwnProperty.call(images, key)) return null;
    var item = images[key];
    if (!item.url && !item.failed && typeof Image === 'function' && typeof URL.createObjectURL === 'function') {
      var probe = new Image();
      item.url = URL.createObjectURL(item.file);
      probe.onload = probe.onerror = function () {
        if (FE.state.previewThemeImages !== images) return;
        var width = probe.naturalWidth, height = probe.naturalHeight;
        if (width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 32000000) {
          item.width = width; item.height = height;
        } else {
          URL.revokeObjectURL(item.url); item.url = null; item.failed = true;
        }
        if (FE.renderPreviewOnly) FE.renderPreviewOnly();
      };
      probe.src = item.url;
    }
    return item.width ? item : null;
  }
  function palette() { return (FE.state.themeProfile || {})[FE.state.themeSlot === 'dark' ? 'dark' : 'light'] || {}; }
  FE.hasPreviewKeyImage = function () {
    var slot = palette();
    return !!asset(slot.keyboardBackgroundImage || slot.wholeKeyboardImage);
  };
  FE.applyThemeImages = function (host, toolbar) {
    if (!host) return;
    var slot = palette(), missing = [], area = host.querySelector('.kb-key-area') || host.querySelector('.sym-pv');
    function paint(node, field, mode, transform, blur) {
      if (!node) return false;
      var path = slot[field], item = asset(path);
      var rect = item && FE.themeImageRect(node.clientWidth, node.clientHeight, item.width, item.height, mode, transform);
      node.classList.toggle('theme-image-region', !!rect);
      if (!rect) {
        if (typeof path === 'string' && path.trim() && !item) missing.push(path);
        return false;
      }
      node.style.setProperty('--region-image', 'url("' + item.url + '")');
      node.style.setProperty('--region-size', rect.width + 'px ' + rect.height + 'px');
      node.style.setProperty('--region-position', rect.x + 'px ' + rect.y + 'px');
      node.style.setProperty('--region-blur', blur + 'px');
      return true;
    }
    var blur = bounds(slot.backgroundBlurRadius, 10, 0, 25), keyBlur = FE.state.keyBorderEnabled === false ? blur : 0;
    var whole = paint(host, 'wholeKeyboardImage', 'cover', slot.wholeKeyboardImageTransform, keyBlur);
    var keyArea = paint(area, 'keyboardBackgroundImage', slot.keyboardBackgroundScale, slot.keyboardBackgroundTransform, keyBlur);
    paint(toolbar, 'candidateBarImage', slot.candidateBarImageScale, slot.candidateBarImageTransform, blur);
    if (area) area.classList.toggle('theme-image-fallback', whole && !!slot.keyboardBackgroundImage && !keyArea);
    if (whole && toolbar && !slot.candidateBarImage) toolbar.style.background = 'transparent';
    host.classList.toggle('has-key-area-image', keyArea || (whole && !slot.keyboardBackgroundImage));
    var status = document.getElementById('th-image-status');
    if (status) status.textContent = missing.length ? '未能预览：' + missing.join('、') + '。请选择包含对应相对路径的主题图片目录。' : '';
  };

  if (typeof document === 'undefined') return;
  var pick = document.getElementById('th-image-pick'), input = document.getElementById('th-image-files');
  if (pick && input) {
    pick.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var files = Array.from(input.files || []);
      if (!files.length) return;
      var entries = files.map(function (file) { return { path: file.webkitRelativePath || file.name, file: file }; });
      var first = entries[0].path;
      FE.setThemeImageFiles(entries, first.indexOf('/') < 0 ? '' : first.split('/')[0]);
      input.value = '';
      if (FE.renderPreviewOnly) FE.renderPreviewOnly();
    });
  }
})();
