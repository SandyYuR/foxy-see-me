/* 工具栏模型 + DOM 回归。零依赖：node test/test-toolbar.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { documentStub, buildSkeleton, el } = require('./dom-stub');
global.window = global;
function load(name) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8'), { filename: name });
}
// 先无 DOM 载入，复用真正的图标净化器，不启动整页 boot。
load('data.js'); load('default-profile.js'); load('app.js'); load('toolbar-preview.js');
const FE = global.FE;
buildSkeleton();
global.document = documentStub;
FE.h = (tag, attrs, ...kids) => {
  const attributes = Object.assign({}, attrs), events = [];
  Object.keys(attributes).forEach(key => {
    if (key.startsWith('on') && typeof attributes[key] === 'function') {
      events.push([key.slice(2), attributes[key]]); delete attributes[key];
    }
  });
  const node = el(tag, attributes, ...kids);
  if (attributes.disabled) node.disabled = true;
  events.forEach(([type, fn]) => node.addEventListener(type, fn));
  return node;
};
FE.clearEl = node => { while (node.firstChild) node.removeChild(node.firstChild); };
FE.resolveThemeField = field => ({ value: field === 'accentColor' ? '#f65a15' : '#234567' });
FE.colorToCss = value => value;
FE.kbDp = value => value;
const $ = id => document.getElementById(id);
const clone = value => JSON.parse(JSON.stringify(value));
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
let checks = 0, mutations = 0;
function check(title, fn) { fn(); checks++; console.log('✓ ' + title); }
FE.renderPreviewOnly = () => FE.renderPreviewToolbar($('preview-toolbar'), 38);
// 隔离页签的内容变更边界；真实 app 的 snapshot/undo 由 test-ui 覆盖。
FE.mutate = fn => { mutations++; fn(); FE.renderToolbarTab(); FE.renderPreviewOnly(); };
FE.autosaveDraft = () => {};
load('toolbar-editor.js');
const icon = '  svg:<svg viewBox="0 0 24 24"><path fill="currentColor" d="M1 1h4v4z"/></svg>  ';
const activeIcon = '<?xml version="1.0"?><svg viewBox="0 0 24 24"><path fill="#1a6db8" d="M2 2h8v8z"/></svg>';
// 实际主题的 object 按钮表：自定义中文 id、click/longPress/actions、两态 SVG。
const source = {
  type: 'foxy.toolbar', version: 'future-2', author: 'theme-author',
  toolbars: { main: ['schema', '编辑', 'custom_13'], expanded: ['size', 'one_hand', 'split_keyboard'], tools: ['hidden'], options: { keep: true } },
  buttons: {
    schema: { id: 'schema', label: '切方案', icon, activeIcon, click: { type: 'app', command: 'schema' }, longPress: { action: 'deploy' }, actions: [{ future: true }], privateFlag: 3 },
    编辑: { id: '编辑', label: ' 编辑 ', click: { action: { type: 'app', command: 'text_editor' } }, metadata: { a: [1, 2] } },
    custom_13: { label: '右', actions: { click: { type: 'key', key: 'RIGHT' } } },
    size: { icon, activeIcon }, one_hand: { icon, activeIcon }, split_keyboard: { icon, activeIcon },
    hidden: { label: '未显示', actions: { keep: ['all', 'data'] } }
  },
  containers: { main: { gap: 2, extra: [1, 'a'] } }, extra: { nested: null }
};
function install(doc) {
  const store = FE.toolbarStoreFromDoc(doc, '真实工具栏.json');
  FE.state.toolbarRaw = store;
  FE.state.toolbarConfig = { main: store.main.slice(), expanded: store.expanded.slice() };
  FE.state.toolbarLabels = clone(store.labels);
  FE.state.toolbarIcons = Object.create(null);
  Object.keys(store.icons).forEach(id => {
    FE.state.toolbarIcons[id] = {};
    FE.TOOLBAR_ICON_FIELDS.forEach(field => {
      const markup = FE.iconMarkupFromPayload(store.icons[id][field]);
      if (markup) FE.state.toolbarIcons[id][field] = markup;
    });
  });
  FE.state.folderToolbar = { name: '真实工具栏.json' };
  FE.resetToolbarPreviewState();
  FE.renderToolbarTab(); FE.renderPreviewOnly();
  return store;
}
function exported() { return JSON.parse(FE.exportToolbarText()); }
function labelInput(id) { return $('tb-labels').querySelectorAll('input').find(input => input.getAttribute('data-tb-label') === id); }
function editLabel(id, value) { const input = labelInput(id); input.value = value; input._fire('change'); }
function rows(group = 'main') { return $('tb-' + group).querySelectorAll('.tb-row'); }
function startDrag(row) { row.querySelector('.tb-drag-handle')._fire('pointerdown', {button: 0, pointerId: 7, clientX: 25, clientY: 25}); }
function dragEvent(type, hit) {
  document.elementFromPoint = () => hit;
  try { document.dispatchEvent({type, pointerId: 7, clientX: 30, clientY: 75}); }
  finally { delete document.elementFromPoint; }
}
check('完整原始结构导入导出严格相等，且不修改输入', () => {
  const before = JSON.stringify(source), store = FE.toolbarStoreFromDoc(source, 'a.json');
  assert.deepStrictEqual(FE.toolbarDocFromStore(store), source);
  assert.strictEqual(JSON.stringify(source), before);
  assert.deepStrictEqual(FE.toolbarDocFromStore(clone(store)), source);
  store.sourceDoc.buttons.schema.privateFlag = 9;
  assert.strictEqual(source.buttons.schema.privateFlag, 3);
});
check('预览用净化 SVG，导出仍保留原始 SVG 字节串', () => {
  install(source);
  assert.notStrictEqual(FE.state.toolbarIcons.schema.icon, source.buttons.schema.icon);
  assert.deepStrictEqual(exported(), source);
});
check('空 main/expanded 与额外分组可无损载回', () => {
  const doc = { type: 'foxy.toolbar', toolbars: { main: [], expanded: [], custom: ['a'] }, buttons: { a: { actions: [1] } }, containers: [] };
  const store = FE.toolbarStoreFromDoc(doc);
  assert(store);
  assert.deepStrictEqual(FE.toolbarDocFromStore(store), doc);
  assert.deepStrictEqual(FE.toolbarAllIds(store), []);
});
check('对象键可作为自定义 id，不依赖 icon 或显式 id 字段', () => {
  const store = FE.toolbarStoreFromDoc(source);
  assert.strictEqual(store.labels.custom_13, '右');
  assert.deepStrictEqual(FE.toolbarDocFromStore(store).buttons.custom_13.actions, source.buttons.custom_13.actions);
});
check('array 按钮表、字符串图标简写和未建模项保持原类型', () => {
  const array = { type: 'foxy.toolbar', toolbars: { main: ['a'], extension: ['z'] }, buttons: [null, { id: 'a', label: '甲', actions: { tap: 1 } }, { id: 'z', future: 8 }] };
  const store = FE.toolbarStoreFromDoc(array); store.labels.a = '乙';
  const expected = clone(array); expected.buttons[1].label = '乙';
  assert.deepStrictEqual(FE.toolbarDocFromStore(store), expected);
  const doc = { type: 'foxy.toolbar', toolbars: { main: ['a'] }, buttons: { a: icon } };
  assert.deepStrictEqual(FE.toolbarDocFromStore(FE.toolbarStoreFromDoc(doc)), doc);
});
check('未定义 expanded/version/buttons 字段不会无故补写', () => {
  const doc = { type: 'foxy.toolbar', toolbars: { main: [] }, unrelated: ['x'] };
  assert.deepStrictEqual(FE.toolbarDocFromStore(FE.toolbarStoreFromDoc(doc)), doc);
});
check('更新内置按钮名称立即用于编辑列表及预览 title', () => {
  install(source); const before = mutations;
  editLabel('schema', '我的方案');
  assert.strictEqual(mutations, before + 1);
  assert.strictEqual($('tb-main').querySelector('.tb-name').textContent, '我的方案');
  assert($('preview-toolbar').querySelectorAll('.kbt-chip').find(chip => chip.getAttribute('data-toolbar-btn') === 'schema').title.includes('我的方案'));
  const expected = clone(source); expected.buttons.schema.label = '我的方案';
  assert.deepStrictEqual(exported(), expected);
});
check('名称首尾空白与显式空字符串不被 trim 或恢复旧值', () => {
  install(source); editLabel('编辑', '  新名字  '); editLabel('custom_13', '');
  assert.strictEqual(exported().buttons.编辑.label, '  新名字  ');
  assert.strictEqual(exported().buttons.custom_13.label, '');
  assert.strictEqual(FE.toolbarLabelOf('custom_13'), '');
});
check('移动、移除只改指定分组，不丢 actions、containers 或其它分组', () => {
  install(source);
  $('tb-main').querySelectorAll('.tb-row')[1].querySelectorAll('button')[0].click();
  assert.deepStrictEqual(FE.state.toolbarConfig.main, ['编辑', 'schema', 'custom_13']);
  $('tb-main').querySelectorAll('.tb-row')[2].querySelectorAll('button')[2].click();
  const doc = exported(), expected = clone(source);
  expected.toolbars.main = ['编辑', 'schema'];
  assert.deepStrictEqual(doc, expected);
  assert(own(doc.buttons, 'custom_13'));
});
check('同 id 重复项按实际行移动，名称表只显示一个输入框', () => {
  install({ type: 'foxy.toolbar', toolbars: { main: ['a', 'a', 'b'], expanded: ['a'] }, buttons: { a: { label: '甲' }, b: { label: '乙' } } });
  assert.strictEqual($('tb-labels').querySelectorAll('input').length, 2);
  const before = mutations;
  rows()[0].querySelector('.tb-move-down').click();
  assert.strictEqual(mutations, before);
  rows()[1].querySelector('.tb-move-down').click();
  assert.deepStrictEqual(FE.state.toolbarConfig.main, ['a', 'b', 'a']);
  assert(document.activeElement === rows()[2]);
});
check('两组不需切换整理模式，按原条件显示固定和排序控件', () => {
  install(source);
  assert.strictEqual($('tb-organize-main'), null);
  assert.strictEqual($('tb-organize-expanded'), null);
  assert.deepStrictEqual(rows().map(row => !!row.querySelector('.tb-pin')), [true, false, true]);
  assert(rows('expanded').every(row => !row.querySelector('.tb-pin')));
  assert(rows().concat(rows('expanded')).every(row => row.querySelector('.tb-drag-handle') && row.querySelectorAll('button').length === 4));
});
check('拖动重复 ID 按行命中，移动中不重绘，松手只保存一次', () => {
  const file = clone(source);
  file.toolbars.main = ['schema', '编辑', 'schema', 'custom_13'];
  file.pins = {schema: 'left', custom_13: 'right'};
  install(file);
  const before = mutations, originalRows = rows();
  startDrag(originalRows[2]);
  dragEvent('pointermove', originalRows[1].querySelector('.tb-name'));
  assert(originalRows[1].classList.contains('tb-drop-before'));
  dragEvent('pointermove', originalRows[3].querySelector('.tb-name'));
  assert(!originalRows[1].classList.contains('tb-drop-before'));
  assert(originalRows[3].classList.contains('tb-drop-after'));
  assert(rows()[2] === originalRows[2]);
  assert.strictEqual(mutations, before);
  assert.deepStrictEqual(exported(), file);
  dragEvent('pointerup', originalRows[3]);
  const expected = clone(file);
  expected.toolbars.main = ['schema', '编辑', 'custom_13', 'schema'];
  delete expected.pins.custom_13;
  assert.deepStrictEqual(exported(), expected);
  assert.strictEqual(mutations, before + 1);
  assert(document.activeElement === rows()[3]);
  assert(!originalRows[3].classList.contains('tb-drop-after'));
});
check('取消、跨组落点与中途重绘均不写入顺序或历史', () => {
  install(source);
  const before = mutations, original = rows()[0];
  startDrag(original);
  dragEvent('pointermove', rows()[1]);
  dragEvent('pointercancel');
  dragEvent('pointerup', rows()[1]);
  assert(!original.classList.contains('tb-row-dragging'));
  startDrag(original);
  dragEvent('pointermove', rows('expanded')[1]);
  dragEvent('pointerup', rows('expanded')[1]);
  startDrag(original);
  dragEvent('pointermove', rows()[1]);
  FE.renderToolbarTab();
  dragEvent('pointerup', rows()[1]);
  assert.strictEqual(mutations, before);
  assert.deepStrictEqual(exported(), source);
});
check('未应用工具栏草稿阻止排序与固定，保留原文和文件', () => {
  install(source);
  const before = mutations;
  FE.state.toolbarJsonDraft = '{未完成';
  try {
    startDrag(rows()[0]);
    dragEvent('pointermove', rows()[2]);
    dragEvent('pointerup', rows()[2]);
    rows()[0].querySelector('.tb-move-down').click();
    const pin = rows()[0].querySelector('.tb-pin');
    pin.value = 'left'; pin._fire('change');
    assert.strictEqual(pin.value, '');
    assert.strictEqual(FE.readToolbarJsonDraft(), '{未完成');
    assert($('tb-status').textContent.includes('草稿'));
    assert.strictEqual(mutations, before);
    assert.deepStrictEqual(exported(), source);
  } finally { FE.state.toolbarJsonDraft = null; }
});
check('尺寸、单手、分体与语音可预览激活，展开本身不会激活', () => {
  install(source); FE.state.splitMode = false;
  assert.deepStrictEqual(Object.keys(FE.toolbarActiveSet()), []);
  FE.state.toolbarPreviewActive = { size: true, one_hand: true, schema: true, voice: true };
  FE.state.splitMode = true; FE.state.toolbarPreviewView = 'overview'; FE.renderPreviewOnly();
  assert.deepStrictEqual(Object.keys(FE.toolbarActiveSet()).sort(), ['one_hand', 'size', 'split_keyboard', 'voice']);
  const el = $('preview-toolbar').querySelectorAll('.kbt-chip').find(chip => chip.getAttribute('data-toolbar-btn') === 'size');
  assert.strictEqual(el.getAttribute('data-toolbar-active'), 'true');
  assert(el.classList.contains('is-active'));
  assert(el.querySelector('.kbt-icon').innerHTML.includes('#1a6db8'));
  assert(el.style.boxShadow.includes('#f65a15'));
  assert.strictEqual(FE.toolbarIconOf('schema', false).markup, FE.state.toolbarIcons.schema.icon);
  assert.strictEqual(FE.toolbarIconOf('schema', true).markup, FE.state.toolbarIcons.schema.activeIcon);
});
check('常态/激活态样本同时可见，预览开关不产生文档历史', () => {
  install(source); const before = mutations;
  const samples = $('tb-main').querySelector('.tb-row').querySelectorAll('.tb-icon-state');
  assert.strictEqual(samples.length, 2);
  assert.strictEqual(samples[0].querySelector('.icon-list-preview').style.backgroundColor, '#234567');
  assert.strictEqual(samples[0].querySelector('.icon-list-preview').style.color, '#234567');
  assert.strictEqual(samples[1].querySelector('.icon-list-preview').style.color, '#f65a15');
  const toggle = document.querySelectorAll('.tb-preview-states input').find(input => input.getAttribute('data-tb-active') === 'size');
  toggle.checked = true; toggle._fire('change');
  assert.strictEqual(mutations, before);
  assert.strictEqual(FE.toolbarActiveSet().size, true);
  assert.deepStrictEqual(exported(), source);
});
check('导入图标替换只改目标 icon，已有动作及 activeIcon 保留', () => {
  install(source);
  const replacement = '<svg viewBox="0 0 4 4"><circle r="1" fill="#ff0000"/></svg>';
  FE.importToolbarIcons([{ name: '方案.svg', text: replacement }]);
  const doc = exported();
  assert(doc.buttons.schema.icon.includes('circle'));
  assert.deepStrictEqual(doc.buttons.schema.actions, source.buttons.schema.actions);
  assert.strictEqual(doc.buttons.schema.activeIcon, source.buttons.schema.activeIcon);
});
check('重置清原始文档、名称、图标和激活模拟，恢复内置顺序', () => {
  install(source); FE.state.toolbarPreviewActive = { size: true, one_hand: true };
  FE.state.splitMode = false; const before = mutations;
  $('tb-import-file').value = 'old.json';
  FE.resetToolbarConfig();
  assert.strictEqual(mutations, before + 1);
  ['toolbarRaw', 'toolbarConfig', 'toolbarLabels', 'folderToolbar'].forEach(key => assert.strictEqual(FE.state[key], null));
  assert.deepStrictEqual(FE.state.toolbarIcons, {});
  assert.deepStrictEqual(FE.state.toolbarPreviewActive, {});
  assert.strictEqual($('tb-import-file').value, '');
  assert.deepStrictEqual(exported().toolbars, FE.TOOLBAR_DEFAULT);
  assert.deepStrictEqual(exported().buttons, {});
  assert.strictEqual(FE.toolbarIconOf('schema', false).from, 'builtin');
});
check('自定义原型同名 id 不被忽略或污染模型', () => {
  const doc = JSON.parse('{"type":"foxy.toolbar","toolbars":{"main":["__proto__","constructor"]},"buttons":{"__proto__":{"label":"原型","actions":[1]},"constructor":{"label":"构造"}}}');
  const store = FE.toolbarStoreFromDoc(doc);
  assert.strictEqual(store.labels.__proto__, '原型');
  assert.deepStrictEqual(FE.toolbarAllIds(store), ['__proto__', 'constructor']);
  store.labels.__proto__ = '新原型';
  const expected = clone(doc); expected.buttons.__proto__.label = '新原型';
  assert.deepStrictEqual(FE.toolbarDocFromStore(store), expected);
});
check('主栏保留顺序和重复项，空组只在绘制时回落；容器按钮在触发项原位展开', () => {
  const doc = {buttons:{clip:{}}, containers:{tools:{trigger:'settings',contents:['clip','bogus','size']}}};
  const cfg = {main:['schema','tools','schema','missing'],expanded:[]};
  const scene = view => FE.toolbarScene(cfg, doc, view);
  assert.deepStrictEqual(scene('main').slots.map(item => item.displayId), ['schema','settings','schema']);
  assert.deepStrictEqual(scene('container:tools').slots.map(item => item.id), ['schema','clip','size','schema']);
  doc.pins = {tools:'right'};
  assert.strictEqual(scene('container:tools').slots[1].pin, 'right');
  doc.containers.tools.popup = true;
  assert.deepStrictEqual(scene('container:tools').popup, ['clip','size']);
  assert.deepStrictEqual(FE.toolbarScene({main:[],expanded:[]}, {}, 'main').slots.map(item=>item.id), FE.TOOLBAR_DEFAULT.main);
});
check('旧式工具栏可显式转换，重名 ID 会中止且不改原件', () => {
  const legacy = {toolbars:{main:['a']},buttons:[{id:'a',extra:true}]};
  assert.deepStrictEqual(JSON.parse(JSON.stringify(FE.nativeToolbarDocument(legacy))).buttons, {a:{id:'a',extra:true}});
  assert(Array.isArray(legacy.buttons));
  assert.throws(() => FE.nativeToolbarDocument({buttons:[{id:'a'},{id:'a'}]}));
  assert.throws(() => FE.nativeToolbarDocument({buttons:[{}]}));
});
console.log(checks + ' toolbar checks passed');
