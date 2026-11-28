'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const {documentStub, localStorageStub, buildSkeleton, JscolorStub, makeEvent} = require('./dom-stub');
buildSkeleton();
Object.assign(global, {window: global, document: documentStub, localStorage: localStorageStub, jscolor: JscolorStub,
  addEventListener() {}, removeEventListener() {}, requestAnimationFrame(callback) { callback(); return 0; },
  cancelAnimationFrame() {}, Event: function(type, options) { return Object.assign(makeEvent(type, null), options); }});
for (const name of ['data', 'android-vector', 'default-profile', 'app', 'key-dialog', 'edit-session', 'gesture-editor', 'key-editor']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/' + name + '.js'), 'utf8'), {filename: name + '.js'});
}
const FE = global.FE;
let checks = 0;
function equal(actual, expected, reason) { assert.deepEqual(actual, expected, reason); checks++; }
function change(control, value) { control.value = value; control._fire('change'); }
const golden = fs.readFileSync(path.join(__dirname, '../conformance/golden/builtins.txt'), 'utf8').replace(/\r/g, '');
let count = 0;
for (const row of golden.matchAll(/^(\S+)\n  key [^\n]+? type=(\S+) [^\n]*\n    gesture click label=(.*?) hint=null popup=true(?:\n      action ([^\n]+))?/gm)) {
  const [, ref, type, label, action] = row;
  const builtin = FE.BUILTIN_KEYS[ref];
  equal(builtin.label, label, ref + ' click label');
  equal(builtin.keyType || 'null', type, ref + ' key type');
  if (action && action.startsWith('Key(')) {
    const [, key, meta] = /^Key\(key=(\w+), metaState=(\d+)\)$/.exec(action);
    equal(builtin.tap, meta === '1' ? {type: 'key', key, meta: ['SHIFT']} : {type: 'key', key}, ref + ' key action');
  } else if (!action) equal(builtin.tap, {actions: []}, ref + ' empty click');
  count++;
}
equal(count, Object.keys(FE.BUILTIN_KEYS).length, 'Every builtin appears in the fixture');

const profile = {type: 'foxy.keyboard-layout', actions: {paste: {type: 'app', command: 'paste'}},
  keys: {base: {ref: 'rime.a', soundEffect: 'SPACEBAR', drag: {left: {ref: 'rime.Left', soundEffect: 'DELETE'}, feedback: 'key', end: 'paste'}}},
  layouts: {default: {sections: [{type: 'rows', rows: [[{ref: 'base'}]]}]}}};
FE.state.profile = profile;
const scope = FE.scopeFrom(profile);
function validate(action) {
  const issues = [];
  FE.validateAction(action, 'action', (message, info) => issues.push((info && info.code) || message), profile);
  return issues;
}
const commands = ['clipboard_category', 'tokenize_clipboard', 'toggle_key_sound', 'toggle_key_vibration'];
for (const command of commands) {
  const spec = {type: 'app', command};
  equal(validate(spec), [], command);
  equal(FE.buildActionEditor(spec).getValue(), spec, command + ' form');
}
for (const spec of [{type: 'KEY', key: 'backspace'}, {type: 'modifier', modifier: 'ctrl', state: 'locked'},
  {type: 'app', command: 'SETTINGS', argument: 'keyboard'}, {type: 'app', command: 'CLIPBOARD_CATEGORY', argument: 'images'}]) {
  equal(validate(spec), [], 'Runtime accepts mixed-case names');
}
for (const command of ['js.llm_assistant', 'js.bilibili_translate', 'js.local-app.3', 'js.' + 'x'.repeat(64)]) {
  equal(FE.isPluginAppCommand(command), true, command);
  equal(FE.buildActionEditor({type: 'app', command}).getValue(), {type: 'app', command}, 'Plugin command is not replaced');
}
for (const command of ['js.', 'js.-invalid', 'js.not valid', 'js.' + 'x'.repeat(65)]) equal(FE.isPluginAppCommand(command), false, command);
const newCommand = FE.buildActionEditor({type: 'app', command: 'settings'});
equal(newCommand.el.querySelector('datalist').children.length, 11, 'Selectable settings pages');
change(newCommand.el.querySelector('.action-command-select'), 'clipboard_category');
equal(newCommand.el.querySelector('datalist').children.length, 6, 'Selectable clipboard categories');
change(newCommand.el.querySelector('.action-command-select'), '__custom__');
change(newCommand.el.querySelector('.action-plugin-input'), 'js.new-app');
equal(newCommand.getValue(), {type: 'app', command: 'js.new-app'}, 'Author an unlisted plugin command');
equal(validate({type: 'app', command: 'select_switch_option', argument: 'a='}), ['app-switch-option']);
equal(validate({type: 'app', command: 'select_switch_option', argument: 'a=b'}), []);
equal(validate({type: 'app', command: 'toggle_toolbar_container', argument: ' '}), ['app-argument-required']);
equal(validate({type: 'app', command: 'editor_select_step', argument: 'north'}), ['app-selection-direction']);

function editGesture(slot, input, update) {
  const editor = FE.openGestureDialog({slot, gesture: input, onChange() {}});
  if (update) update(editor.el);
  const result = editor.read();
  documentStub._openDialogs[documentStub._openDialogs.length - 1].close();
  assert.ok(result && result.ok);
  return result.value;
}
for (const slot of ['swipe.up', 'longPress', 'drag.right']) {
  const result = editGesture(slot, {ref: 'rime.a', action: 'paste', label: 'Key'}, root => change(root.querySelector('.sound-effect-select'), 'RETURN'));
  equal(result, {ref: 'rime.a', action: 'paste', label: 'Key', soundEffect: 'RETURN'}, slot);
  equal(FE.gestureInfo(result, FE.NEUTRAL_STATUS, 0, scope).soundEffect, 'RETURN', slot + ' resolved sound');
}
for (const slot of ['tap', 'doubleTap', 'hold', 'drag', 'drag.end']) {
  const input = slot === 'hold' ? {start: 'paste'} : slot === 'drag' ? {left: {ref: 'rime.a'}} : {ref: 'rime.a'};
  editGesture(slot, input, root => equal(root.querySelector('.sound-effect-select'), null, slot + ' does not have a sound control'));
}
equal(editGesture('swipe.left', {action: 'paste', soundEffect: 'delete'}), {action: 'paste', soundEffect: 'delete'}, 'No-op save preserves case and wrapper');
const removed = editGesture('swipe.left', {ref: 'rime.a', soundEffect: 'DELETE'}, root => change(root.querySelector('.sound-effect-select'), ''));
equal(removed, {ref: 'rime.a'}, 'Automatic sound removes the field');
equal(editGesture('drag', {ref: 'base'}), {ref: 'base'}, 'No-op save preserves inherited feedback');
const drag = FE.dragInfo({ref: 'base', feedback: 'VIBRATE'}, FE.NEUTRAL_STATUS, 0, scope);
equal(drag.end.action.name, 'paste', 'Referenced end action is inherited');
equal(drag.feedback, 'vibrate', 'Explicit vibration overrides key feedback');
equal(drag.directions.left.soundEffect, 'DELETE', 'Inherited direction retains its sound');
equal(FE.dragInfo({ref: 'base', feedback: null}, FE.NEUTRAL_STATUS, 0, scope).feedback, 'key', 'Null feedback defers to the referenced gesture');
const inherited = FE.gestureInfo({ref: 'rime.a', override: {soundEffect: 'return', action: 'paste'}}, FE.NEUTRAL_STATUS, 0, scope);
equal(inherited.soundEffect, 'RETURN', 'Gesture override sound');
equal(inherited.action.name, 'paste', 'Gesture override action');
const invalid = FE.deepClone(profile);
invalid.layouts.default.sections[0].rows[0][0].soundEffect = 'unknown';
equal(FE.validateProfile(invalid).issues.some(issue => issue.code === 'unknown-sound-effect' && issue.level === 'warn' && issue.rowIndex === 0 && issue.keyIndex === 0), true, 'Invalid sound falls back without rejecting the layout');
const select = FE.buildSoundEffectSelect('SPACEBAR', true);
change(select.el, '__null__');
equal(select.read(), null, 'Clear inherited key sound');
change(select.el, '');
equal(select.read(), undefined, 'Restore inherited key sound');
const cacheForm = FE.h('div', null, select.el, FE.h('select', null, FE.h('option', {value:'off'}, 'Off'), FE.h('option', {value:'on'}, 'On')));
const afterSound = cacheForm.querySelectorAll('select')[1];
const cacheControls = {querySelectorAll: () => cacheForm.querySelectorAll('select')};
FE.restoreEditorFields(cacheControls, [{tag:'SELECT',type:afterSound.type || '',value:'on',checked:false}]);
equal([select.el.value, afterSound.value], ['', 'on'], 'Old snapshots skip new controls even when the tag and type match');
change(select.el, 'RETURN');
const newerFields = FE.readEditorFields(cacheControls);
change(select.el, '');
FE.restoreEditorFields(cacheControls, newerFields);
equal(select.read(), 'RETURN', 'New snapshots restore sound via its stable field identity');
const nativeXml = 'xml:' + fs.readFileSync(path.join(__dirname,'fixtures/ic_tool_theme.xml'),'utf8');
const nativeProfile = FE.deepClone(profile);
nativeProfile.icons = {palette:nativeXml};
nativeProfile.keys.base.icon = 'palette';
equal(FE.iconSvgOf('palette', FE.scopeFrom(nativeProfile)), null, 'No DOMParser: native icon preview falls back without emitting XML into HTML');
equal(FE.validateProfile(nativeProfile).errors, [], 'No DOMParser: an Android drawable does not invalidate its layout');
equal(JSON.parse(FE.serializeProfile(nativeProfile,true)).icons.palette, nativeXml, 'No DOMParser: raw XML is exported unchanged');
console.log('App actions: ' + checks + ' checks passed, including ' + count + ' builtin keys.');
