(function () {
  'use strict';
  var FE = window.FE, android = 'http://schemas.android.com/apk/res/android';
  var cache = new Map();
  var allowed = {
    vector: ['width','height','viewportWidth','viewportHeight','alpha','tint','tintMode','autoMirrored'],
    group: ['pivotX','pivotY','scaleX','scaleY','rotation','translateX','translateY'],
    path: ['pathData','fillColor','fillAlpha','fillType','strokeColor','strokeAlpha','strokeWidth','strokeLineCap','strokeLineJoin','strokeMiterLimit','trimPathStart','trimPathEnd','trimPathOffset'],
    'clip-path': ['pathData','fillType']
  };
  function requireValue(valid) { if (!valid) throw new Error('Unsupported vector'); }
  function attr(node, name) { return node.getAttributeNS(android, name); }
  function numeric(node, name, fallback, min, max) {
    var raw = attr(node, name);
    if (raw === null) return fallback;
    requireValue(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw));
    var value = Number(raw);
    requireValue(Number.isFinite(value) && (min == null || value >= min) && (max == null || value <= max));
    return value;
  }
  function choice(node, name, values, fallback) {
    var raw = attr(node, name);
    if (raw === null) return fallback;
    requireValue(values.indexOf(raw) >= 0);
    return raw;
  }
  function colorAlpha(raw) {
    if (raw === null || raw === '@android:color/transparent') return 0;
    if (raw === '@android:color/white') raw = '#ffffff';
    if (raw === '@android:color/black') raw = '#000000';
    requireValue(/^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(raw));
    var digits = raw.slice(1);
    if (digits.length < 5) digits = digits.replace(/./g, function (digit) { return digit + digit; });
    if (digits.length === 6) digits = 'ff' + digits;
    return parseInt(digits.slice(0, 2), 16) / 255;
  }
  function convert(raw) {
    if (typeof DOMParser !== 'function' || /<!DOCTYPE|<!ENTITY/i.test(raw)) return null;
    var doc = new DOMParser().parseFromString(raw, 'application/xml'), root = doc.documentElement;
    requireValue(root.localName === 'vector' && !doc.getElementsByTagName('parsererror').length);
    var tintAlpha = attr(root, 'tint') === null ? 1 : colorAlpha(attr(root, 'tint'));
    requireValue(!attr(root,'autoMirrored') || attr(root,'autoMirrored') === 'false');
    choice(root, 'tintMode', ['src_in','srcIn'], null);
    var width = numeric(root,'viewportWidth',0), height = numeric(root,'viewportHeight',0);
    requireValue(width > 0 && height > 0);
    var count = 0, paths = 0, clips = 0, prefix;
    function verify(node, depth) {
      requireValue(++count <= 2048 && depth <= 32 && !node.namespaceURI && Object.hasOwn(allowed, node.localName));
      Array.from(node.attributes).forEach(function (attribute) {
        if (attribute.namespaceURI === 'http://www.w3.org/2000/xmlns/' || attribute.namespaceURI === 'http://schemas.android.com/tools') return;
        requireValue(attribute.namespaceURI === android && (attribute.localName === 'name' || allowed[node.localName].indexOf(attribute.localName) >= 0));
      });
    }
    function paint(node, role) {
      var opacity = colorAlpha(attr(node, role + 'Color')) * numeric(node, role + 'Alpha', 1, 0, 1) * tintAlpha;
      return ' ' + role + '="' + (opacity ? 'currentColor' : 'none') + '"' + (opacity > 0 && opacity < 1 ? ' ' + role + '-opacity="' + opacity + '"' : '');
    }
    function children(group, depth) {
      var output = '', clipped = 0;
      Array.from(group.children).forEach(function (node) {
        verify(node, depth);
        if (node.localName === 'group') {
          var pivotX = numeric(node,'pivotX',0), pivotY = numeric(node,'pivotY',0);
          var transform = 'translate(' + (numeric(node,'translateX',0) + pivotX) + ' ' + (numeric(node,'translateY',0) + pivotY) + ') rotate(' + numeric(node,'rotation',0) + ') scale(' + numeric(node,'scaleX',1) + ' ' + numeric(node,'scaleY',1) + ') translate(' + -pivotX + ' ' + -pivotY + ')';
          output += '<g transform="' + transform + '">' + children(node, depth + 1) + '</g>';
          return;
        }
        requireValue(!node.children.length && (node.localName === 'path' || node.localName === 'clip-path'));
        var data = (attr(node,'pathData') || '').trim();
        requireValue(/^[Mm]/.test(data) && /^[MmZzLlHhVvCcSsQqTtAaEe\d\s.,+\-]+$/.test(data) && /\d/.test(data));
        var rule = choice(node, 'fillType', ['evenOdd','nonZero','0','1'], 'nonZero');
        rule = rule === 'evenOdd' || rule === '1' ? 'evenodd' : 'nonzero';
        if (node.localName === 'clip-path') {
          if (!prefix) {
            var hash = 2166136261;
            for (var index = 0; index < raw.length; index++) hash = Math.imul(hash ^ raw.charCodeAt(index), 16777619);
            prefix = 'foxy-vector-' + (hash >>> 0).toString(36) + '-';
          }
          var id = prefix + (++clips);
          output += '<defs><clipPath id="' + id + '"><path d="' + data + '" clip-rule="' + rule + '"/></clipPath></defs><g clip-path="url(#' + id + ')">';
          clipped++;
        } else {
          requireValue(numeric(node,'trimPathStart',0) === 0 && numeric(node,'trimPathEnd',1) === 1 && numeric(node,'trimPathOffset',0) === 0);
          paths++;
          output += '<path d="' + data + '" fill-rule="' + rule + '"' + paint(node,'fill') + paint(node,'stroke') + ' stroke-width="' + numeric(node,'strokeWidth',0,0) + '" stroke-linecap="' + choice(node,'strokeLineCap',['butt','round','square'],'butt') + '" stroke-linejoin="' + choice(node,'strokeLineJoin',['miter','round','bevel'],'miter') + '" stroke-miterlimit="' + numeric(node,'strokeMiterLimit',4,1) + '"/>';
        }
      });
      return output + '</g>'.repeat(clipped);
    }
    verify(root, 0);
    var content = children(root, 1);
    return paths ? '<svg xmlns="http://www.w3.org/2000/svg" class="kb-icon" viewBox="0 0 ' + width + ' ' + height + '" opacity="' + numeric(root,'alpha',1,0,1) + '">' + content + '</svg>' : null;
  }
  FE.vectorPreviewSvg = function (raw) {
    if (typeof raw !== 'string' || raw.length > 262144) return null;
    if (cache.has(raw)) return cache.get(raw);
    var result;
    try { result = convert(raw); } catch (error) { result = null; }
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(raw, result);
    return result;
  };
})();
