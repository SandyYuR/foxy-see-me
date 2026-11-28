(function () {
  'use strict';
  var FE = window.FE;
  var presets = [
    ['剪贴板', {type:'app', action:'show_clipboard'}], ['粘贴', {type:'app', action:'paste'}],
    ['复制', {type:'app', action:'copy'}], ['全选', {type:'app', action:'select_all'}],
    ['撤销', {type:'app', action:'undo'}], ['打开键盘设置', {type:'app', action:'open_settings', target:'KEYBOARD'}],
    ['输入方案列表', {type:'app', action:'show_schema_list'}], ['键盘布局列表', {type:'app', action:'show_keyboard_layout_picker'}],
    ['切换语音', {type:'app', action:'toggle_voice'}], ['文本服务', {type:'app', action:'toggle_text_service'}],
    ['确认文本服务', {type:'app', action:'confirm_text_service'}], ['取消文本服务', {type:'app', action:'cancel_text_service'}],
    ['展开工具栏', {type:'app', action:'expand_toolbar'}], ['收起工具栏', {type:'app', action:'collapse_toolbar'}],
    ['隐藏键盘', {type:'app', action:'hide_keyboard'}], ['插件：LLM 助手', {type:'app', action:'js.llm_assistant'}],
    ['插件：Bilibili 翻译', {type:'app', action:'js.bilibili_translate'}],
    ['服务：Bilibili 翻译到英语', {type:'app', action:'service.bilibili-translate/text.translate/english'}],
    ['发送按键', {type:'key', key:'ENTER'}], ['引用布局按键', {type:'key_ref', ref:'rime.a'}],
    ['直接上屏文字', {type:'commit_text', text:''}]
  ];
  function own(value, key) { return value != null && Object.prototype.hasOwnProperty.call(value, key); }
  function locate(buttons, id) {
    if (!buttons || typeof buttons !== 'object' || id == null) return null;
    if (!Array.isArray(buttons) && own(buttons, id)) return id;
    return Object.keys(buttons).find(function (key) { return buttons[key] && buttons[key].id === id; });
  }
  function inUse(doc, id) {
    if (locate(doc.buttons, id) != null || own(FE.TOOLBAR_BUTTONS, id)) return true;
    return Object.keys(doc.toolbars || {}).some(function (key) {
      return Array.isArray(doc.toolbars[key]) && doc.toolbars[key].indexOf(id) !== -1;
    }) || Object.keys(doc.containers || {}).some(function (key) {
      var item = doc.containers[key];
      return item && (item.trigger === id || (Array.isArray(item.contents) && item.contents.indexOf(id) !== -1));
    });
  }
  function pretty(value) { return JSON.stringify(value, null, 2); }
  function asButton(value) { return FE.isPlainObject(value) ? FE.deepClone(value) : (typeof value === 'string' ? {icon:value} : {}); }
  FE.toolbarButtonDocument = function (source, existingId, id, value, group) {
    if (!FE.isPlainObject(value)) throw Error('按钮 JSON 必须是对象');
    if (typeof id !== 'string' || !id.trim()) throw Error('请输入按钮 ID');
    if (existingId != null && existingId !== id) throw Error('现有按钮 ID 不可更改');
    if (existingId == null && inUse(source, id)) throw Error('按钮 ID 已存在：' + id);
    var doc = FE.deepClone(source), buttons = doc.buttons;
    if (buttons == null) buttons = doc.buttons = {};
    if (!Array.isArray(buttons) && !FE.isPlainObject(buttons)) throw Error('原按钮表既不是字典也不是数组，请先检查工具栏 JSON');
    var slot = locate(buttons, existingId), original = slot == null ? null : buttons[slot];
    var expectedId = original && typeof original.id === 'string' ? original.id : id;
    if (own(value, 'id') && value.id !== expectedId) throw Error('按钮 JSON 中的 id 与按钮 ID 不符');
    var button = FE.deepClone(value);
    if (Array.isArray(buttons) || existingId == null) button.id = expectedId;
    if (slot == null) slot = Array.isArray(buttons) ? String(buttons.length) : id;
    Object.defineProperty(buttons, slot, {value:button, enumerable:true, writable:true, configurable:true});
    if (existingId == null) {
      if (!FE.isPlainObject(doc.toolbars)) doc.toolbars = {};
      group = group === 'expanded' ? 'expanded' : 'main';
      var list = doc.toolbars[group];
      if (!Array.isArray(list) || !list.length) list = doc.toolbars[group] = FE.TOOLBAR_DEFAULT[group].slice();
      var pinnedLast = group === 'main' && doc.pins && doc.pins[list[list.length - 1]] === 'right';
      list.splice(pinnedLast ? list.length - 1 : list.length, 0, id);
    }
    return doc;
  };

  FE.openToolbarButton = function (existingId, group) {
    var h = FE.h, state = FE.state;
    function hasPending() { return FE.readToolbarJsonDraft && FE.readToolbarJsonDraft() != null; }
    if (hasPending()) { FE.uiAlert('请先应用或放弃工具栏 JSON 草稿，再编辑按钮。'); return; }
    var initial = FE.exportToolbarText(), source = JSON.parse(initial), name = (state.folderToolbar || {}).name || 'toolbar.json';
    var slot = locate(source.buttons, existingId), original = slot == null ? null : source.buttons[slot];
    var working = asButton(original), adding = existingId == null, id = existingId;
    if (adding) {
      var number = 1;
      while (inUse(source, 'custom_' + number)) number++;
      id = 'custom_' + number;
      working.click = FE.deepClone(presets[0][1]);
    }
    var rawMode = false, fields = {}, initialFields = {}, longPreset;
    var idInput = h('input', {type:'text', class:'mini-input wide', 'aria-label':'按钮 ID', value:id, disabled:!adding});
    var raw = h('textarea', {class:'json-editor', rows:12, 'aria-label':'整条按钮 JSON', spellcheck:'false'});
    var guard = FE.snapshotGuard(function () {
      try { return {id:idInput.value,button:read()}; }
      catch (error) { return {id:idInput.value,invalid:rawMode ? raw.value : Object.keys(fields).map(function (key) { return fields[key].value; })}; }
    });
    var modal = FE.openModal({title:adding ? '新建工具栏按钮' : '编辑工具栏按钮：' + id, wide:true, onBeforeClose:guard.onBeforeClose});
    var form = h('div'), rawBox = h('div', {hidden:true}, raw), message = h('div', {class:'status error', role:'alert'});
    function field(key, title, multiline) {
      var attrs = {class:multiline ? 'json-editor small' : 'mini-input wide', 'aria-label':title};
      if (multiline) { attrs.rows = 2; attrs.spellcheck = 'false'; } else attrs.type = 'text';
      var input = fields[key] = h(multiline ? 'textarea' : 'input', attrs);
      return h('label', {class:'form-row'}, h('span', {class:'mini-label'}, title), input);
    }
    function actionField(key, title) {
      var row = field(key, title + ' JSON', true), select = h('select', {class:'mini-select', 'aria-label':title + '模板'}, h('option', {value:''}, '选择模板以替换此动作…'));
      if (key === 'longPress') longPreset = select;
      presets.forEach(function (preset, index) { select.appendChild(h('option', {value:String(index)}, preset[0])); });
      select.addEventListener('change', function () {
        if (select.value === '') return;
        fields[key].value = pretty(presets[Number(select.value)][1]);
        select.value = '';
        if (key === 'click') updateServiceControls();
      });
      form.appendChild(h('div', {class:'form-row'}, h('label', {class:'mini-label'}, title + '模板 ', select), row));
    }
    form.appendChild(field('label','显示名称',false));
    form.appendChild(field('text','按钮文字',false));
    actionField('click','点按'); actionField('longPress','长按');
    form.appendChild(h('div', {class:'status'}, '工具栏使用 action 而非布局的 command。可修改模板参数；插件与服务须已安装，此处不会执行动作。'));
    var icons = h('details', null, h('summary', null, '四态图标（SVG / XML）'));
    var labels = {icon:'常态图标', activeIcon:'激活 / 采集图标', processingIcon:'处理图标', resultIcon:'结果确认图标'};
    FE.TOOLBAR_ICON_FIELDS.forEach(function (key) { icons.appendChild(field(key, labels[key], true)); });
    form.appendChild(icons);
    function updateServiceControls() {
      var click;
      try { click = JSON.parse(fields.click.value); } catch (error) { click = null; }
      var fixed = FE.toolbarServiceAction(working.id || idInput.value, click && click.type === 'app' ? click.action : '');
      fields.longPress.disabled = longPreset.disabled = fixed;
      fields.longPress.title = longPreset.title = fixed ? 'Foxy 固定使用文本处理菜单；保留文件中的原始配置。' : '';
    }
    idInput.addEventListener('input', updateServiceControls);
    fields.click.addEventListener('input', updateServiceControls);
    function sync() {
      Object.keys(fields).forEach(function (key) {
        var value = working[key];
        fields[key].value = value == null ? '' : (key === 'click' || key === 'longPress' ? pretty(value) : String(value));
        initialFields[key] = fields[key].value;
      });
      updateServiceControls();
    }
    function read() {
      if (rawMode) {
        var parsed = JSON.parse(raw.value);
        if (!FE.isPlainObject(parsed)) throw Error('整条按钮 JSON 必须是对象');
        return parsed;
      }
      var result = FE.deepClone(working);
      Object.keys(fields).forEach(function (key) {
        var text = fields[key].value;
        if (initialFields[key] === text) return;
        if (!text) { delete result[key]; return; }
        if (key === 'click' || key === 'longPress') {
          var action = JSON.parse(text);
          if (!FE.isPlainObject(action)) throw Error('点按与长按动作须为 JSON 对象，或清空以移除');
          if (action.type === 'app' && typeof action.action !== 'string') throw Error('工具栏 app 动作需要 action 字段，不使用 command');
          result[key] = action;
        } else result[key] = text;
      });
      return result;
    }
    var toggle = h('button', {type:'button', class:'mini-button'}, '编辑整条按钮 JSON');
    toggle.addEventListener('click', function () {
      try { working = read(); } catch (error) { message.textContent = error.message; return; }
      rawMode = !rawMode; form.hidden = rawMode; rawBox.hidden = !rawMode;
      if (rawMode) raw.value = pretty(working); else sync();
      toggle.textContent = rawMode ? '返回按钮表单' : '编辑整条按钮 JSON'; message.textContent = '';
    });
    modal.body.append(h('label', {class:'form-row'}, '按钮 ID', idInput), toggle, form, rawBox, message);
    var save = h('button', {type:'button', class:'primary'}, '应用按钮');
    save.addEventListener('click', function () {
      try {
        if (hasPending() || FE.exportToolbarText() !== initial || ((state.folderToolbar || {}).name || 'toolbar.json') !== name) throw Error('工具栏已改变；请先关闭，处理草稿后重新打开。');
        var value = read();
        if (!adding && FE.stableJson(asButton(original)) === FE.stableJson(value)) { modal.close(); return; }
        var doc = FE.toolbarButtonDocument(source,existingId,idInput.value,value,group);
        var applied = FE.importToolbarText(pretty(doc),name);
        if (!applied.ok) throw Error(applied.message || '应用失败');
        modal.close();
      } catch (error) { message.textContent = error.message; }
    });
    modal.toolbar.append(h('button', {type:'button', onclick:modal.requestClose}, '取消'), save);
    sync(); guard.reset();
    return modal;
  };
})();
