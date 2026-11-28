(function () {
  'use strict';
  var FE = (window.FE = window.FE || {});

  /* 工具栏页签：把 foxy.toolbar 当成可编辑对象 —— 出现哪些按钮、顺序、显示名、
   * 以及导出一份能被 App 读的 toolbar.json。
   *
   * 分工：
   *   - 文档 ↔ 编辑模型互转在 toolbar-preview.js（FE.toolbarStoreFromDoc /
   *     FE.toolbarDocFromStore），本文件只做 UI 与状态写回；
   *   - 按钮图标不在这里编辑：图标来自主题包的 SVG（主题页「工具栏图标」）或
   *     foxy.toolbar 的 buttons[id].icon，本页只显示「有图标 / 无图标」。
   *
   * 状态落点（与预览共用一份，改完立刻重画）：
   *   state.toolbarRaw    最后载入的 store（导出时据此带回 containers 等字段）
   *   state.toolbarConfig { main: [id…], expanded: [id…] }
   *   state.toolbarLabels { id: 显示名 }
   *   state.toolbarIcons  { id: { icon, activeIcon } }（渲染好的 innerHTML）
   */
  function st() { return FE.state || {}; }
  function own(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }
  function h() { return FE.h.apply(FE, arguments); }
  function $(id) { return document.getElementById(id); }
  function targetGroup() { return $('tb-add-group') && $('tb-add-group').value === 'expanded' ? 'expanded' : 'main'; }
  function source() { return (st().toolbarRaw || {}).sourceDoc || {}; }
  function setStatus(msg, tone) {
    var el = $('tb-status');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (tone ? ' ' + tone : '');
  }

  /* 当前模型：没有导入过工具栏文件时用内置顺序，labels/icons 为空。 */
  function currentModel() {
    var s = st();
    var cfg = s.toolbarConfig || FE.TOOLBAR_DEFAULT || { main: [], expanded: [] };
    return {
      main: (cfg.main || []).slice(),
      expanded: (cfg.expanded || []).slice(),
      pins: Object.assign(Object.create(null), own(cfg, 'pins') ? cfg.pins : source().pins),
      labels: Object.assign(Object.create(null), s.toolbarLabels || {}),
      icons: s.toolbarIcons || {}
    };
  }

  /* 写回：先同步 config/labels，再重画预览 + 存草稿。icons 不动（图标有自己的入口）。 */
  function changeToolbar(apply) {
    if (FE.mutate) FE.mutate(apply);
    else {
      apply();
      if (FE.renderToolbarTab) FE.renderToolbarTab();
      if (FE.renderPreviewOnly) FE.renderPreviewOnly();
      if (FE.autosaveDraft) FE.autosaveDraft();
    }
  }
  function commit(model, msg) {
    changeToolbar(function () {
      var s = st();
      var oldMain = (s.toolbarConfig || FE.TOOLBAR_DEFAULT).main || [];
      if (JSON.stringify(oldMain) !== JSON.stringify(model.main)) {
        Object.keys(model.pins).forEach(function (id) {
          var pin = model.pins[id], edge = pin === 'left' ? model.main[0] : model.main[model.main.length - 1];
          if ((pin === 'left' || pin === 'right') && id !== edge) delete model.pins[id];
        });
      }
      s.toolbarConfig = { main: model.main.slice(), expanded: model.expanded.slice() };
      if (JSON.stringify(model.pins) !== JSON.stringify(source().pins || {})) s.toolbarConfig.pins = model.pins;
      s.toolbarLabels = model.labels;
      if (msg) setStatus(msg, 'ok');
    });
  }

  /* 所有已知按钮 id：内置表 + 工具栏文件里出现过的 + labels/icons 里的。
   * 用集合去重后按中文名排序，「加入工具栏」下拉才不至于把 custom_13 之类排在最前。 */
  function allIds(model) {
    var seen = Object.create(null), out = [];
    function add(id) { if (typeof id !== 'string' || !id || seen[id]) return; seen[id] = 1; out.push(id); }
    Object.keys(FE.TOOLBAR_BUTTONS || {}).forEach(add);
    Object.keys(FE.TOOLBAR_LABELS || {}).forEach(add);
    model.main.concat(model.expanded).forEach(add);
    Object.keys(model.labels).forEach(add);
    Object.keys(model.icons).forEach(add);
    var raw = source().buttons;
    Object.keys(raw || {}).forEach(function (key) { add(Array.isArray(raw) ? (raw[key] || {}).id : key); });
    Object.keys(source().containers || {}).forEach(add);
    return out;
  }

  function labelOf(id, model) {
    var labels = model && model.labels || st().toolbarLabels || {};
    if (own(labels, id) && typeof labels[id] === 'string') return labels[id];
    var builtins = FE.TOOLBAR_BUTTONS || {};
    var builtin = own(builtins, id) ? builtins[id] : null;
    if (builtin && builtin.label) return builtin.label;
    var lazy = FE.TOOLBAR_LABELS || {};
    return own(lazy, id) ? lazy[id] : id;
  }
  FE.toolbarLabelOf = labelOf;

  function iconStateText(id, model) {
    var bag = own(model.icons, id) ? model.icons[id] : {};
    if (FE.toolbarIsTextService(id)) return '文本处理 · 四态图标';
    if (bag.icon && bag.activeIcon) return '两态图标';
    if (bag.icon) return '常态图标';
    if (bag.activeIcon) return '只有激活态图标';
    var alias = (FE.TOOLBAR_ICON_ALIAS || {})[id];
    if (alias && model.icons[alias] && model.icons[alias].icon) return '借用 ' + alias + ' 的图标';
    return FE.TOOLBAR_BUILTIN_SVG[id] && id !== 'rime_switches' ? '内置图标' : '文字按钮';
  }

  /* 一行 = 图标预览 + 名称 + id + 图标状态 + 上移/下移/移除 */
  function rowFor(id, model, listKey, idx) {
    var list = model[listKey];
    var bag = own(model.icons, id) ? model.icons[id] : {};
    var preview = h('span', { class: 'tb-icon-pair' });
    function sample(active, slot, label) {
      var pick = FE.toolbarIconOf && id !== 'rime_switches' ? FE.toolbarIconOf(id, active, slot) : null;
      var image = h('span', { class: 'kb-icon-wrap icon-list-preview' });
      if (typeof FE.resolveThemeField === 'function' && typeof FE.colorToCss === 'function') {
        var bg = FE.resolveThemeField('candidateBackgroundColor', { includeBuiltin: true });
        var fg = FE.resolveThemeField(active ? 'accentColor' : 'toolTextColor', { includeBuiltin: true });
        if (bg && bg.value != null) image.style.backgroundColor = FE.colorToCss(bg.value);
        if (fg && fg.value != null) image.style.color = FE.colorToCss(fg.value);
      }
      if (pick && pick.markup) {
        if (FE.iconTintable && FE.iconTintable(pick.markup)) image.classList.add('kb-icon-monochrome');
        image.innerHTML = pick.markup;
      } else image.textContent = '字';
      return h('span', { class: 'tb-icon-state' + (active ? ' tb-icon-active' : ''),
        title: (label || (active ? '激活' : '常态')) + '图标样本' }, image,
        h('small', {}, label || (active ? '激活' : '常态')));
    }
    preview.appendChild(sample(false));
    var alias = (FE.TOOLBAR_ICON_ALIAS || {})[id];
    var aliasBag = alias && own(model.icons, alias) ? model.icons[alias] : null;
    if (FE.toolbarIsTextService(id)) {
      ['采集', '处理', '结果'].forEach(function (label, index) { preview.appendChild(sample(true, FE.TOOLBAR_ICON_FIELDS[index + 1], label)); });
    } else if (bag.activeIcon || (aliasBag && aliasBag.activeIcon)) preview.appendChild(sample(true));
    function move(delta) {
      var to = idx + delta;
      if (to < 0 || to >= list.length) return;
      list.splice(idx, 1);
      list.splice(to, 0, id);
      commit(model, '已调整“' + labelOf(id, model) + '”的位置');
    }
    function remove() {
      list.splice(idx, 1);
      commit(model, '已从工具栏移除“' + labelOf(id, model) + '”');
    }
    var pin;
    if (listKey === 'main' && (idx === 0 || idx === list.length - 1 || model.pins[id])) {
      pin = h('select', { class: 'mini-select', 'aria-label': labelOf(id, model) + '的固定位置', 'data-tb-pin': id },
        h('option', { value: '' }, '不固定'));
      if (idx === 0 || model.pins[id] === 'left') pin.appendChild(h('option', { value: 'left' }, '固定左侧'));
      if (idx === list.length - 1 || model.pins[id] === 'right') pin.appendChild(h('option', { value: 'right' }, '固定右侧'));
      pin.value = model.pins[id] || '';
      pin.addEventListener('change', function () {
        if (pin.value) model.pins[id] = pin.value; else delete model.pins[id];
        commit(model, '已更新固定位置');
      });
    }
    return h('div', { class: 'tb-row', 'data-tb-id': id },
      preview,
      h('span', { class: 'tb-name' }, labelOf(id, model)),
      h('span', { class: 'tb-id' }, id),
      h('span', { class: 'tb-icons' }, iconStateText(id, model)),
      pin,
      h('span', { class: 'tb-ops' },
        h('button', {
          type: 'button', class: 'mini-button',
          disabled: idx <= 0 ? 'disabled' : null,
          title: '上移',
          onclick: function (e) { e.stopPropagation(); move(-1); }
        }, '↑'),
        h('button', {
          type: 'button', class: 'mini-button',
          disabled: idx >= list.length - 1 ? 'disabled' : null,
          title: '下移',
          onclick: function (e) { e.stopPropagation(); move(1); }
        }, '↓'),
        h('button', {
          type: 'button', class: 'mini-button danger',
          title: '从这个组里移除',
          onclick: function (e) { e.stopPropagation(); remove(); }
        }, '移除'),
        h('button', { type:'button', class:'mini-button', onclick:function () { if (FE.openToolbarButton) FE.openToolbarButton(id, listKey); } }, '动作与图标')));
  }

  function renderList(hostId, model, listKey) {
    var host = $(hostId);
    if (!host) return;
    FE.clearEl(host);
    var list = model[listKey];
    if (!list.length) {
      host.appendChild(h('div', { class: 'status' },
        listKey === 'main' ? '主组是空的 —— 用上面的「加入工具栏」挑按钮。' : '展开组为空。'));
      return;
    }
    list.forEach(function (id, index) { host.appendChild(rowFor(id, model, listKey, index)); });
  }

  /* 「按钮名称」区：只列主组 + 展开组里的按钮（列表外的按钮在预览里不出现）。 */
  function renderLabels(model) {
    var host = $('tb-labels');
    if (!host) return;
    FE.clearEl(host);
    var ids = model.main.concat(model.expanded).filter(function (id, index, all) { return all.indexOf(id) === index; });
    if (!ids.length) {
      host.appendChild(h('div', { class: 'status' }, '还没有按钮。'));
      return;
    }
    ids.forEach(function (id) {
      var input = h('input', {
        type: 'text', class: 'mini-input',
        value: own(model.labels, id) ? model.labels[id] : '',
        placeholder: labelOf(id, model),
        'data-tb-label': id
      });
      input.addEventListener('change', function () {
        model.labels[id] = input.value;
        commit(model, '已更新“' + labelOf(id, model) + '”的显示名');
      });
      host.appendChild(h('div', { class: 'form-row form-inline' },
        h('label', { class: 'mini-label' }, labelOf(id, model)), input));
    });
  }

  function renderAddOptions(model) {
    var sel = $('tb-add-select');
    if (!sel) return;
    var cur = sel.value;
    FE.clearEl(sel);
    var used = Object.create(null);
    model[targetGroup()].forEach(function (id) { used[id] = 1; });
    var avail = allIds(model).filter(function (id) { return !used[id]; });
    if (!avail.length) {
      sel.appendChild(h('option', { value: '' }, '（所有已知按钮都已加入）'));
    } else {
      avail.forEach(function (id) {
        sel.appendChild(h('option', { value: id }, labelOf(id, model) + '（' + id + '）'));
      });
    }
    if (cur && avail.indexOf(cur) >= 0) sel.value = cur;
  }

  function renderSource() {
    var el = $('tb-source');
    if (!el) return;
    var ft = st().folderToolbar;
    if (ft && ft.name) {
      var cfg = st().toolbarConfig || {};
      el.textContent = '当前：' + ft.name + '（主组 ' + ((cfg.main || []).length) +
        ' 个按钮，展开组 ' + ((cfg.expanded || []).length) + ' 个）';
      return;
    }
    el.textContent = '当前用的是内置默认顺序；导入主题包里的工具栏 JSON 后会换成它的按钮与顺序。';
  }

  function renderPreviewStates() {
    var source = $('tb-source');
    if (!source || !source.parentNode) return;
    var host = source.parentNode.querySelector('.tb-preview-states');
    if (!host) {
      host = h('div', { class: 'tb-preview-states' });
      source.parentNode.appendChild(host);
    }
    FE.clearEl(host);
    host.appendChild(h('span', { class: 'dim' }, '激活态预览：'));
    [['size', '尺寸菜单'], ['one_hand', '单手模式'], ['voice', '语音输入'], ['toggle_key_sound', '按键音'], ['toggle_key_vibration', '振动']].forEach(function (item) {
      var input = h('input', { type: 'checkbox', 'data-tb-active': item[0] });
      input.checked = !!(st().toolbarPreviewActive || {})[item[0]];
      input.addEventListener('change', function () {
        var active = st().toolbarPreviewActive || (st().toolbarPreviewActive = {});
        if (input.checked) active[item[0]] = true;
        else delete active[item[0]];
        if (FE.applyPreviewToolbar) FE.applyPreviewToolbar();
      });
      host.appendChild(h('label', { class: 'check' }, input, item[1]));
    });
    var phase = h('select', { class: 'mini-select', 'aria-label': '文本处理图标状态' });
    FE.TOOLBAR_ICON_FIELDS.forEach(function (field, i) { phase.appendChild(h('option', { value: field }, ['待机', '采集', '处理中', '结果确认'][i])); });
    phase.value = st().toolbarServiceSlot || 'icon';
    phase.addEventListener('change', function () { st().toolbarServiceSlot = phase.value; if (FE.applyPreviewToolbar) FE.applyPreviewToolbar(); });
    host.appendChild(h('label', { class: 'mini-label' }, '文本处理 ', phase));
    host.appendChild(h('small', { class: 'dim' }, '仅预览；分体状态跟随预览区的“分体”开关。'));
  }

  FE.renderToolbarTab = function () {
    if (typeof document === 'undefined' || !$('tb-main')) return;
    var model = currentModel();
    renderSource();
    if ($('tb-compat')) $('tb-compat').hidden = !FE.toolbarNeedsButtonConversion(source());
    renderPreviewStates();
    renderList('tb-main', model, 'main');
    renderList('tb-expanded', model, 'expanded');
    renderLabels(model);
    renderAddOptions(model);
    if ($('tb-json')) {
      var text = st().toolbarJsonDraft == null ? FE.exportToolbarText() : st().toolbarJsonDraft;
      if ($('tb-json').value !== text) $('tb-json').value = text;
      $('tb-json-discard').disabled = st().toolbarJsonDraft == null;
    }
    var box = $('tb-preview');
    if (box) box.checked = st().previewToolbar !== false;
  };

  /* ---------------- 导入 / 导出 / 重置 ---------------- */
  FE.importToolbarText = function (text, name) {
    if (!FE.classifyFoxyFile || !FE.applyToolbarEntries) return { ok: false, message: '缺少导入链路' };
    var cls = FE.classifyFoxyFile(text, name || '');
    if (!cls || cls.kind !== 'toolbar') {
      return { ok: false, message: (cls && cls.error) || '这不是 Foxy 工具栏文件，请检查 type 和 toolbars。' };
    }
    var previous = st().folderToolbar;
    return FE.applyToolbarEntries([{ name: name || '', path: previous && previous.name === name ? previous.path : name, text: text }]);
  };

  FE.exportToolbarText = function () {
    var s = st();
    var model = currentModel();
    var store = s.toolbarRaw ? Object.assign({}, s.toolbarRaw) : {
      version: 1, fileName: null, main: [], expanded: [], labels: {}, icons: {}, extra: {}
    };
    store.main = model.main.slice();
    store.expanded = model.expanded.slice();
    store.labels = model.labels;
    store.icons = model.icons;
    var doc = FE.toolbarDocFromStore(store);
    if (own(s.toolbarConfig, 'pins')) {
      if (Object.keys(model.pins).length) doc.pins = model.pins;
      else delete doc.pins;
    }
    return JSON.stringify(doc, null, 2);
  };

  FE.readToolbarJsonDraft = function () { return st().toolbarJsonDraft == null ? null : st().toolbarJsonDraft; };
  FE.applyToolbarJson = function (text) {
    var result = FE.importToolbarText(text, (st().folderToolbar || {}).name || 'toolbar.json');
    setStatus(result.ok ? '已应用工具栏 JSON' : result.message, result.ok ? 'ok' : 'error');
    return !!result.ok;
  };

  /* 回到内置顺序：只清工具栏模型，布局与主题不动（与「清除导入的图标」同一粒度）。 */
  FE.resetToolbarConfig = function () {
    changeToolbar(function () {
      var s = st();
      s.toolbarConfig = null;
      s.toolbarLabels = null;
      s.toolbarRaw = null;
      s.toolbarJsonDraft = null;
      s.toolbarIcons = {};
      s.folderToolbar = null;
      if (FE.resetToolbarPreviewState) FE.resetToolbarPreviewState();
      var fileInput = $('tb-import-file');
      if (fileInput) fileInput.value = '';
      var iconStatus = $('pt-toolbar-status');
      if (iconStatus) iconStatus.textContent = '';
    });
  };

  if (typeof document === 'undefined' || !$('tb-import')) return;

  if ($('tb-json')) {
    $('tb-json').addEventListener('input', function () {
      st().toolbarJsonDraft = this.value === FE.exportToolbarText() ? null : this.value;
      $('tb-json-discard').disabled = st().toolbarJsonDraft == null;
      if (FE.autosaveDraft) FE.autosaveDraft();
    });
    $('tb-json-apply').addEventListener('click', function () { FE.applyToolbarJson($('tb-json').value); });
    $('tb-json-discard').addEventListener('click', function () {
      st().toolbarJsonDraft = null;
      FE.renderToolbarTab();
      if (FE.autosaveDraft) FE.autosaveDraft();
    });
  }
  if ($('pt-toolbar-view')) $('pt-toolbar-view').addEventListener('change', function () {
    st().toolbarPreviewView = this.value;
    if (FE.applyPreviewToolbar) FE.applyPreviewToolbar();
  });
  if ($('tb-add-group')) $('tb-add-group').addEventListener('change', function () { renderAddOptions(currentModel()); });
  if ($('tb-create')) $('tb-create').addEventListener('click', function () { if (FE.openToolbarButton) FE.openToolbarButton(null, targetGroup()); });
  if ($('tb-convert')) $('tb-convert').addEventListener('click', function () {
    if (FE.readToolbarJsonDraft() != null) { setStatus('请先应用或放弃工具栏 JSON 草稿。', 'error'); return; }
    try {
      var doc = FE.nativeToolbarDocument(JSON.parse(FE.exportToolbarText()));
      if (FE.applyToolbarJson(JSON.stringify(doc))) setStatus('已转换为 Foxy 按钮字典，可撤销。', 'ok');
    } catch (error) { setStatus(error.message, 'error'); }
  });

  var importBtn = $('tb-import'), importFile = $('tb-import-file');
  if (importBtn && importFile) {
    importBtn.addEventListener('click', function () { importFile.click(); });
    importFile.addEventListener('change', function () {
      var file = (importFile.files || [])[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var rep = FE.importToolbarText(String(reader.result || ''), file.name);
        if (rep && rep.ok) {
          setStatus('已导入 ' + file.name + '：' + rep.count + ' 个按钮图标' +
            (rep.unknownIds && rep.unknownIds.length
              ? '；包含 ' + rep.unknownIds.length + ' 个自定义按钮（' + rep.unknownIds.join('、') + '）'
              : ''), 'ok');
        } else {
          setStatus('导入失败：' + ((rep && rep.message) || '无法解析'), 'error');
        }
        importFile.value = '';
      };
      reader.onerror = reader.onabort = function () {
        setStatus('无法读取工具栏文件，请重新选择；当前工具栏未更改。', 'error');
        importFile.value = '';
      };
      reader.readAsText(file);
    });
  }

  var exportBtn = $('tb-export');
  if (exportBtn) {
    function downloadToolbar() {
      var text = FE.exportToolbarText();
      var blob = new Blob([text], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'toolbar.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 0);
      setStatus('已导出 toolbar.json（' + Object.keys(JSON.parse(text).buttons || {}).length + ' 个按钮）', 'ok');
      if (FE.noteFileExport) FE.noteFileExport('toolbar');
    }
    exportBtn.addEventListener('click', function () {
      if (FE.guardFileExport) FE.guardFileExport('toolbar', downloadToolbar);
      else downloadToolbar();
    });
  }

  var resetBtn = $('tb-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      FE.resetToolbarConfig();
      setStatus('已回到内置默认顺序', '');
    });
  }

  var addBtn = $('tb-add');
  if (addBtn) {
    addBtn.addEventListener('click', function () {
      var sel = $('tb-add-select');
      var id = sel && sel.value;
      if (!id) { setStatus('没有可加入的按钮了', ''); return; }
      var model = currentModel();
      var group = targetGroup();
      if (model[group].indexOf(id) >= 0) {
        setStatus('“' + labelOf(id, model) + '”已经在工具栏里了', '');
        return;
      }
      model[group].push(id);
      commit(model, '已加入“' + labelOf(id, model) + '”');
    });
  }

  var previewBox = $('tb-preview');
  if (previewBox) {
    previewBox.addEventListener('change', function () {
      st().previewToolbar = !!previewBox.checked;
      if (FE.renderPreviewOnly) FE.renderPreviewOnly();
      if (FE.autosaveDraft) FE.autosaveDraft();
    });
  }

  /* 首次进入页签时把列表画出来（activateTab 也会调一次） */
  FE.renderToolbarTab();
})();
