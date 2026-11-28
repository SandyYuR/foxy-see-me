/* 小狐狸 see me — 核心逻辑测试（Node 环境）
 * 用法: node test/test-core.js
 * 加载 data.js / default-profile.js / app.js（纯逻辑部分），对解析引擎、
 * 变体合并、行权重、网格与校验器做断言。
 */
'use strict';
const fs = require('fs');
const path = require('path');

/* 浏览器全局垫片（app.js 的 UI 部分会因缺少 #preview-kb 而跳过初始化） */
global.window = global;
const vm = require('vm');
function load(file) {
  /* 主题页纯逻辑必须加载；符号页由另一模块提供，**缺席时不报错** ——
   * 否则「另一个模块还没落地」会把本套件整体拖红，掩盖真正的失败。 */
  if (!fs.existsSync(path.join(__dirname, '..', 'js', file))) return false;
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
  vm.runInThisContext(code, { filename: file });
  return true;
}
load('data.js');
load('android-vector.js');
load('default-profile.js');
load('app.js');
load('folder-import.js');
load('key-dialog.js');
load('edit-session.js');
load('gesture-editor.js');
load('key-editor.js');
load('macro-editor.js');
load('popup-editor.js');
load('theme-editor.js');
load('theme-images.js');
load('color-source.js');
load('symbol-editor.js');
load('symbol-preview.js');
load('font-preview.js');
load('toolbar-preview.js');
load('toolbar-editor.js');
load('toolbar-button.js');
load('batch-editor.js');
load('workspace.js');
load('workspace-reset.js');

const FE = global.FE;
let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('  ✗ FAIL: ' + msg); }
}
function eq(a, b, msg) {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  ok(ja === jb, msg + ' — 期望 ' + jb + ' 实际 ' + ja);
}

/* ---------------- 基础注册表 ---------------- */
console.log('== 内置注册表 ==');
ok(FE.BUILTIN_KEYS['rime.q'], 'rime.q 存在');
ok(FE.BUILTIN_KEYS['rime.KP_Enter'], 'rime.KP_Enter 存在');
ok(FE.BUILTIN_KEYS['foxy.Shift'], 'foxy.Shift 存在');
eq(FE.BUILTIN_KEYS['rime.exclam'].label, '!', 'rime.exclam 标签');
eq(FE.BUILTIN_KEYS['foxy.LayoutNumpad'].label, '123', 'foxy.LayoutNumpad 标签');
ok(FE.DEFAULT_PROFILE_TEXT.length > 1000, '内置默认 profile 已加载');

/* ---------------- 载入默认 profile 并测试解析引擎 ---------------- */
console.log('== 解析引擎 ==');
const profile = FE.normalizeProfile(JSON.parse(FE.DEFAULT_PROFILE_TEXT));
FE.state.profile = profile;
FE.state.status = { composing: false, ascii_mode: false, disabled: false, shift: false };

/* qwerty.q → rime.q */
let ev = FE.evalPlacement({ ref: 'qwerty.q' }, FE.NEUTRAL_STATUS);
eq(ev.chain, ['rime.q', 'qwerty.q'], 'qwerty.q 解析链');
eq(FE.rawLabelOf(ev.eff, FE.NEUTRAL_STATUS), 'q', 'qwerty.q 主标签');
eq(ev.eff.swipe && ev.eff.swipe.up && ev.eff.swipe.up.ref, 'rime.Q', 'qwerty.q 上滑引用');

/* qwerty.space → rime.space，带 statusLabel */
ev = FE.evalPlacement({ ref: 'qwerty.space' }, FE.NEUTRAL_STATUS);
eq(ev.eff.statusLabel, 'schema_name', 'space statusLabel');
eq(ev.eff.weight, 5, 'space 权重');

/* foxy.Shift 引用 + longPress */
ev = FE.evalPlacement({ ref: 'qwerty.shift' }, FE.NEUTRAL_STATUS);
eq(ev.eff.icon, 'shift', 'shift 图标');
eq(ev.eff.modifier, 'SHIFT', 'shift 修饰键');

/* 仓颉放置：override label */
const cangjieProfile = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'layout-variant.json'), 'utf8'));
const cangjieQ = cangjieProfile.layouts.cangjie5.sections[0].rows[0][0];
ev = FE.evalPlacement(cangjieQ, FE.NEUTRAL_STATUS);
eq(FE.rawLabelOf(ev.eff, FE.NEUTRAL_STATUS), '手', '仓颉 q 显示 手');

/* 状态变体：composing 时逗号变 2 */
ev = FE.evalPlacement({ ref: 'qwerty.comma' }, { composing: true, ascii_mode: false, disabled: false });
eq(FE.rawLabelOf(ev.eff, { composing: true, ascii_mode: false, disabled: false }), '2', '组字时逗号显示 2');
let ti = FE.tapInfo(ev.eff, { composing: true, ascii_mode: false, disabled: false });
ok(ti && ti.action && ti.action.actions[0].type === 'key' && ti.action.actions[0].key === 'DIGIT_2', '组字时逗号点击动作为 rime.2');

/* 布局变体：ascii 时 cangjie5 → default */
eq(FE.resolvePreviewLayout(cangjieProfile, 'cangjie5', { composing: false, ascii_mode: true, disabled: false }), 'default', '仓颉 ASCII 切回 default');

/* tap 带 action 对象（qwerty.layout） */
ev = FE.evalPlacement({ ref: 'qwerty.layout' }, FE.NEUTRAL_STATUS);
ti = FE.tapInfo(ev.eff, FE.NEUTRAL_STATUS);
ok(ti && ti.action && ti.action.actions[0].type === 'switch_layout', 'qwerty.layout tap 为 switch_layout');
eq(ti.action.actions[0].layout, 'numpad', 'switch_layout 目标 numpad');

/* swipe 手势信息（上滑提示标签继承自目标） */
let gi = FE.gestureInfo({ ref: 'rime.Q' }, FE.NEUTRAL_STATUS);
eq(gi.label, 'Q', '手势引用继承目标标签');
gi = FE.gestureInfo({ ref: 'rime.Q', label: '大写Q' }, FE.NEUTRAL_STATUS);
eq(gi.label, '大写Q', '手势显式标签覆盖');

/* 手势级 hint 字段（与 label 并列的补丁字段，文档：gesture patch fields） */
gi = FE.gestureInfo({ ref: 'rime.Q', hint: '提示Q' }, FE.NEUTRAL_STATUS);
eq(gi.hint, '提示Q', '手势显式 hint 生效');
eq(gi.label, 'Q', '显式 hint 不影响 label');
gi = FE.gestureInfo({ ref: 'rime.Q' }, FE.NEUTRAL_STATUS);
ok(gi.hint == null, '无 hint 的手势引用不产生 hint（回落 label）');
profile.keys['__t.hintkey'] = { ref: 'rime.a', tap: { ref: 'rime.b', hint: '继承提示' } };
gi = FE.gestureInfo({ ref: '__t.hintkey' }, FE.NEUTRAL_STATUS);
eq(gi.hint, '继承提示', '手势引用继承被引用按键 tap 的 hint');
delete profile.keys['__t.hintkey'];

/* hold 引用继承 start/end（数字行示例中无，构造一个） */
profile.keys['__t.holdkey'] = { ref: 'rime.a', hold: { label: 'Mic', start: { type: 'app', command: 'voice_start' }, end: { type: 'app', command: 'voice_stop' } } };
gi = FE.gestureInfo({ ref: '__t.holdkey' }, FE.NEUTRAL_STATUS);
ok(gi.start && gi.start.command === 'voice_start', 'hold 引用继承 start');
delete profile.keys['__t.holdkey'];

/* 长按 repeat 动作 */
gi = FE.gestureInfo({ label: '⌫', repeat: true, action: { type: 'key', key: 'BACKSPACE' } }, FE.NEUTRAL_STATUS);
ok(gi.repeat === true && gi.action.actions[0].key === 'BACKSPACE', 'longPress repeat + 动作');
eq(gi.action.display, 'BACKSPACE', '动作显示文本');

/* swipe null 合并语义 */
let eff2 = FE.mergePatch({ swipe: { up: 1, down: 2, left: 3 } }, { swipe: { up: null, right: { ref: 'rime.x' } } });
eq(Object.keys(eff2.swipe).sort(), ['down', 'left', 'right'], 'swipe 按方向合并/删除');
eff2 = FE.mergePatch({ swipe: { up: 1 } }, { swipe: null });
eq(eff2.swipe, {}, 'swipe:null 清空全部');
eff2 = FE.mergePatch({ label: 'a', longPress: { repeat: true } }, { longPress: null });
ok(eff2.longPress === null, 'longPress:null 显式清除');
eff2 = FE.mergePatch({ tap: { ref: 'rime.a' } }, { tap: null });
ok(eff2.tap && eff2.tap.ref === 'rime.a', 'tap:null 保留继承');

/* ---------------- 行与网格计算 ---------------- */
console.log('== 行/网格计算 ==');
let section = { type: 'rows', rows: [[{ ref: 'rime.q' }], [{ ref: 'rime.w' }], [{ ref: 'rime.e' }]] };
let rows = FE.rowsOfSection(section);
eq(rows[0].heightUnits, 5 / 3, '默认行高 5/行数');
eq(rows[2].heightUnits, 5 / 3, '每行获得相同默认高度');

section = { type: 'rows', rows: [{ width: 0.9, height: 1.2, keys: [{ ref: 'rime.a' }, { ref: 'rime.b' }] }] };
rows = FE.rowsOfSection(section);
eq(rows[0].heightUnits, 1.2, '对象行显式高度');
eq(rows[0].width, 0.9, '对象行宽度');

/* weight：行宽按解析后的有效 weight（含定义链）分配；"auto" 按 totalWeight 分剩余 */
section = { type: 'rows', rows: [{ totalWeight: 10, keys: [{ ref: 'rime.a' }, { ref: 'rime.b', weight: 2 }, { ref: 'rime.c', weight: 'auto' }] }] };
{
  const wScope = FE.scopeFrom(FE.normalizeProfile({ keys: {}, layouts: { default: { sections: [section] } } }));
  const wCmp = FE.compileSections([section], FE.NEUTRAL_STATUS, wScope);
  eq(wCmp.sections[0].rows[0].keys.map(k => k.grow), [1, 2, 7], 'auto 权重获得剩余值');
}
section = { type: 'rows', rows: [[{ ref: 'rime.a' }, { ref: 'rime.b' }]] };
{
  const wScope2 = FE.scopeFrom(FE.normalizeProfile({ keys: {}, layouts: { default: { sections: [section] } } }));
  const wCmp2 = FE.compileSections([section], FE.NEUTRAL_STATUS, wScope2);
  eq(wCmp2.sections[0].rows[0].keys.map(k => k.grow), [1, 1], '默认权重 1');
}
/* 定义链上的 weight 参与行宽分配（与 App 一致）：qwerty.shift 定义 weight=1.5 */
{
  const dProfile = FE.normalizeProfile(JSON.parse(FE.DEFAULT_PROFILE_TEXT));
  const dScope = FE.scopeFrom(dProfile);
  const dCmp = FE.compileSections(
    [{ type: 'rows', rows: [[{ ref: 'qwerty.shift' }, { ref: 'rime.a' }]] }], FE.NEUTRAL_STATUS, dScope);
  eq(dCmp.sections[0].rows[0].keys.map(k => k.grow), [1.5, 1], '定义 weight 进入 flex 分配');
  /* 放置位显式 weight 覆盖定义 */
  const oCmp = FE.compileSections(
    [{ type: 'rows', rows: [[{ ref: 'qwerty.shift', weight: 2 }, { ref: 'rime.a' }]] }], FE.NEUTRAL_STATUS, dScope);
  eq(oCmp.sections[0].rows[0].keys.map(k => k.grow), [2, 1], '放置位 weight 覆盖定义');
}

/* 布局高度单位 */
const units = FE.layoutHeightUnits(profile.layouts.default);
eq(Math.round(units * 100) / 100, 5, 'default 四行总高度 5 单位');
const npUnits = FE.layoutHeightUnits(profile.layouts.numpad);
eq(Math.round(npUnits * 100) / 100, 5, 'numpad 网格总高度 5 单位');

/* ---------------- 校验器 ---------------- */
console.log('== 校验器 ==');
let v = FE.validateProfile(profile);
eq(v.errors, [], '默认 profile 无错误');
ok(v.warnings.length === 0, '默认 profile 无警告');

/* 制造各种错误 */
const broken = FE.normalizeProfile(JSON.parse(FE.DEFAULT_PROFILE_TEXT));
broken.keys['bad.key'] = { ref: 'no.such.key' };
broken.layouts.default.sections[0].rows[0].push({ ref: 'also.missing' });
broken.keys['conflict'] = { ref: 'rime.a', hold: { start: { type: 'app', command: 'undo' } }, longPress: { repeat: true, action: { type: 'key', key: 'A' } } };
broken.layouts.default.sections[0].rows.push({ totalWeight: 2, keys: [{ ref: 'rime.a', weight: 2 }, { ref: 'rime.b', weight: 'auto' }] });
broken.layouts['gridbad'] = {
  sections: [{
    type: 'grid', columns: 2, rows: 2,
    keys: [
      { column: 0, row: 0, ref: 'rime.KP_1' },
      { column: 0, row: 0, ref: 'rime.KP_2' },
      { column: 1, row: 1, ref: 'rime.KP_3', rowSpan: 2 }
    ]
  }]
};
broken.layouts['cyc'] = { variants: [{ when: { rime: { composing: true } }, layout: 'cyc2' }], sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] };
broken.layouts['cyc2'] = { variants: [{ when: { rime: { composing: true } }, layout: 'cyc' }], sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] };
v = FE.validateProfile(broken);
const msgs = v.errors.join('\n');
ok(msgs.indexOf('no.such.key') >= 0, '未解析 ref 被检出');
ok(msgs.indexOf('also.missing') >= 0, '放置未解析 ref 被检出');
ok(msgs.indexOf('hold 与 longPress') >= 0, 'hold+longPress 冲突被检出');
ok(msgs.indexOf('totalWeight') >= 0, 'auto 权重不足被检出');
ok(msgs.indexOf('重叠') >= 0, '网格重叠被检出');
ok(msgs.indexOf('超出网格范围') >= 0, '网格越界被检出');
ok(msgs.indexOf('布局变体存在循环') >= 0, '布局变体循环被检出');

/* 引用链循环 */
broken.keys['c1'] = { ref: 'c2' };
broken.keys['c2'] = { ref: 'c1' };
v = FE.validateProfile(broken);
ok(v.errors.join('\n').indexOf('循环') >= 0, '按键引用循环被检出');

/* 高度单位不一致警告 */
const warnP = FE.normalizeProfile({ layouts: { a: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] }, b: { sections: [{ type: 'rows', rows: [{ height: 2, keys: [{ ref: 'rime.a' }] }] }] } } });
v = FE.validateProfile(warnP);
ok(v.warnings.join('\n').indexOf('高度单位不一致') >= 0, '高度单位不一致警告');
eq(v.errors.filter(e => e.indexOf('缺少点击动作') >= 0).length, 0, 'rime.a 直接放置有 tap，不算缺失');

/* 内联按键缺 tap */
const noTap = FE.normalizeProfile({ layouts: { a: { sections: [{ type: 'rows', rows: [[{ label: 'x' }]] }] } } });
v = FE.validateProfile(noTap);
ok(v.errors.join('\n').indexOf('缺少点击动作') >= 0, '内联缺 tap 被检出');

/* ---------------- 序列化 ---------------- */
console.log('== 序列化 ==');
const ser = FE.serializeProfile(FE.normalizeProfile({ layouts: { default: { sections: [] } }, author: 'x' }));
const serObj = JSON.parse(ser);
eq(serObj.type, 'foxy.keyboard-layout', '序列化补 type');
ok(ser.indexOf('"type"') < ser.indexOf('"author"'), 'type 在最前');

/* ---------------- 宽松 JSON 导入 ---------------- */
console.log('== 宽松 JSON 导入（BOM / 尾逗号） ==');
const exDir = path.join(__dirname, '..', 'examples');
eq(FE.sanitizeJsonText('{"a":1,}'), '{"a":1}', '清理对象尾逗号');
eq(FE.sanitizeJsonText('{"a":[1,2,3,],}'), '{"a":[1,2,3]}', '清理数组与对象尾逗号');
eq(FE.sanitizeJsonText('{"a":"x,}","b":[1,]}'), '{"a":"x,}","b":[1]}', '字符串内的逗号不受影响');
eq(FE.sanitizeJsonText('{"a":"b\\",c"}'), '{"a":"b\\",c"}', '转义引号不破坏字符串状态');
eq(FE.sanitizeJsonText('\uFEFF{"a":1,\n}'), '{"a":1\n}', 'BOM 与跨行尾逗号均被清理');
eq(FE.sanitizeJsonText('{"a":[],\n\n"b":{},\n}'), '{"a":[],\n\n"b":{}\n}', '跨行尾逗号清理');

/* cc lite.json：原文件含尾逗号，严格解析必须失败，宽松解析后应校验通过 */
const ccRaw = fs.readFileSync(path.join(exDir, 'cc lite.json'), 'utf8');
let strictThrew = false;
try { JSON.parse(ccRaw); } catch (e) { strictThrew = true; }
ok(strictThrew, 'cc lite.json 原文含尾逗号，严格 JSON.parse 失败（复现导入问题）');
const ccLite = FE.normalizeProfile(JSON.parse(FE.sanitizeJsonText(ccRaw)));
ok(ccLite.layouts && ccLite.layouts.default && ccLite.layouts.numpad, '宽松解析后得到 default/numpad 布局');
FE.state.profile = ccLite;
const ccv = FE.validateProfile(ccLite);
eq(ccv.errors, [], 'cc lite.json 宽松导入后校验无错误');
eq(ccv.warnings, [], 'cc lite.json 校验无警告');
eq(FE.rawLabelOf(FE.evalPlacement(ccLite.layouts.default.sections[0].rows[0][0], FE.NEUTRAL_STATUS).eff, FE.NEUTRAL_STATUS), 'ㄅ', '注音标签解析');
FE.state.profile = profile;

/* ---------------- JSON 诊断与一键修复 ---------------- */
console.log('== JSON 诊断（inspectJsonText） ==');

/* 尾逗号：类型/次数/行号/位置 + 修复结果 */
let rep = FE.inspectJsonText('{\n  "a": 1,\n  "b": 2,\n}');
eq(rep.issues.length, 1, '只报告一类问题');
eq(rep.issues[0].kind, 'trailingComma', '问题类型 = 尾逗号');
eq(rep.issues[0].count, 1, '尾逗号计数 = 1');
eq(rep.issues[0].lines, [3], '尾逗号行号 = 3');
ok(typeof rep.issues[0].positions[0] === 'number' && rep.issues[0].positions[0] > 0, '提供字符位置（可定位）');
eq(rep.total, 1, '问题总数 = 1');
ok(rep.parseOk, '修复后可正常解析');
eq(JSON.parse(rep.fixedText).b, 2, '修复文本内容正确');
ok(rep.changed, 'changed 标记为 true');

/* 干净 JSON：无问题 */
rep = FE.inspectJsonText('{"a": 1}');
eq(rep.total, 0, '正常 JSON 无问题');
ok(rep.parseOk && !rep.changed, '正常 JSON 无需改动');

/* BOM */
rep = FE.inspectJsonText('\uFEFF{"a": 1}');
eq(rep.issues[0].kind, 'bom', '检出 BOM');
ok(rep.parseOk && rep.fixedText === '{"a": 1}', 'BOM 被移除');

/* 注释 */
rep = FE.inspectJsonText('{\n  // 这是注释\n  "a": 1\n}');
eq(rep.issues[0].kind, 'lineComment', '检出 // 行注释');
eq(rep.issues[0].lines, [2], '注释行号正确');
ok(rep.parseOk, '移除注释后可解析');
rep = FE.inspectJsonText('{ /* 块注释\n 跨行 */ "a": 1 }');
eq(rep.issues[0].kind, 'blockComment', '检出块注释');
ok(rep.parseOk && JSON.parse(rep.fixedText).a === 1, '移除块注释后可解析');

/* 单引号字符串 → 双引号（含转义与内嵌双引号） */
rep = FE.inspectJsonText("{'a': 'b'}");
eq(rep.issues[0].kind, 'singleQuote', '检出单引号字符串');
eq(rep.issues[0].count, 2, '两处单引号字符串');
ok(rep.parseOk && JSON.parse(rep.fixedText).a === 'b', '单引号转双引号后可解析');
rep = FE.inspectJsonText("{'a': 'it\\'s \"x\"'}");
eq(JSON.parse(rep.fixedText).a, 'it\'s "x"', '单引号内的转义与双引号处理正确');

/* 未加引号的键名 */
rep = FE.inspectJsonText('{a: 1, bcd: 2}');
eq(rep.issues[0].kind, 'unquotedKey', '检出未加引号键名');
eq(rep.issues[0].count, 2, '两个未加引号键名');
ok(rep.parseOk && JSON.parse(rep.fixedText).bcd === 2, '键名补引号后可解析');

/* 全角标点 / 引号 */
rep = FE.inspectJsonText('{“a”：1，}');
ok(rep.issues.some(i => i.kind === 'fullwidth'), '检出全角标点');
ok(rep.issues.some(i => i.kind === 'trailingComma'), '同时检出尾逗号');
ok(rep.parseOk && JSON.parse(rep.fixedText).a === 1, '全角标点修复后可解析');

/* 字符串内部内容必须原样保留 */
rep = FE.inspectJsonText('{"a": "x,} // 不是注释 \'q\'，全角“引号”",}');
ok(rep.parseOk, '含敏感内容的字符串修复后可解析');
eq(JSON.parse(rep.fixedText).a, 'x,} // 不是注释 \'q\'，全角“引号”', '字符串内容原样保留');

/* 无法自动修复的错误：issues 为空但 parseOk=false */
rep = FE.inspectJsonText('{"a": oops}');
eq(rep.total, 0, '不可修复错误不产生可修复项');
ok(!rep.parseOk && !!rep.parseError, '提供解析错误信息');

/* 修复后仍不可解析的情况 */
rep = FE.inspectJsonText('{"a": 1,,,}');
ok(!rep.parseOk, '修复后仍无法解析时 parseOk=false');
ok(!!rep.parseError, '仍提供错误信息');

/* cc lite.json：真实场景 */
rep = FE.inspectJsonText(ccRaw);
ok(rep.total > 0, 'cc lite.json 检出可修复问题');
ok(rep.issues.some(i => i.kind === 'trailingComma'), '问题类型含尾逗号');
ok(rep.parseOk, '一键修复后可解析');
const ccFixed = FE.normalizeProfile(JSON.parse(rep.fixedText));
FE.state.profile = ccFixed;
eq(FE.validateProfile(ccFixed).errors, [], '一键修复后的 cc lite.json 校验无错误');
FE.state.profile = profile;

/* ---------------- 示例文件全部校验 ---------------- */
console.log('== 工作区示例文件 ==');
for (const f of fs.readdirSync(exDir)) {
  const raw = fs.readFileSync(path.join(exDir, f), 'utf8');
  const parsed = JSON.parse(FE.sanitizeJsonText(raw));
  /* ⚠️ examples/ 里现在有**四类**文件，不能一律当布局校验：
   *   · 弹出菜单  → type foxy.popup-profile / 有 schemas
   *   · 主题      → type foxy.keyboard-theme
   *   · 符号面板  → {multiLine, groups}（无 layouts/schemas）
   *   · 布局      → 其余
   * 少了符号那条，三个符号文件会被 validateProfile 判成「layouts 必须是非空对象」
   * （踩过：新增预置符号后 core 直接红 3 条）；主题同理，还会多报一条
   * 「type 必须为 foxy.keyboard-layout」（踩过：新增 18 份主题后红 18 条）。
   * 判定口径与 tools/build-examples.js、test/check-real-files.js 保持一致。 */
  if (parsed.type === 'foxy.keyboard-theme') {
    const tp = FE.normalizeThemeProfile(parsed);
    const r = FE.validateThemeProfile(tp);
    eq(r.errors, [], f + '（主题）无错误');
    ok(tp.light || tp.dark, f + '（主题）至少有一个槽位');
    continue;
  }
  if (Array.isArray(parsed.groups) && !parsed.layouts && !parsed.schemas) {
    const kind = /颜文字|kaomoji/i.test(f) ? 'kaomoji'
      : (/表情|emoji/i.test(f) ? 'emoji' : 'symbols');
    const sp = FE.normalizeSymbolProfile(kind, parsed);
    ok(sp.groups.length > 0, f + '（符号）解析出分组（实际 ' + sp.groups.length + '）');
    ok(sp.groups.every(g => Array.isArray(g.symbols)), f + '（符号）每个分组的 symbols 都是数组');
    ok(sp.groups.some(g => Object.keys(g.names || {}).length > 0),
      f + '（符号）至少有一个分组带可显示的名字');
    continue;
  }
  const p = FE.normalizeProfile(parsed);
  if (p && p.type === 'foxy.popup-profile') {
    const pp = FE.normalizePopupProfile(parsed);
    const r = FE.validatePopupProfile(pp);
    eq(r.errors, [], f + '（弹出菜单）无错误');
    continue;
  }
  FE.state.profile = p;
  const r = FE.validateProfile(p);
  eq(r.errors, [], f + ' 无错误');
}
FE.state.profile = profile;

/* ---------------- 分体布局（split） ---------------- */
console.log('== 分体布局（split） ==');
/* 示例源已换成工作区 布局/split2.json（旧 examples/split.json 已移除）：
 * split2 = split.json 的超集，多出 cangjie5 的 split 片段与 text_editor 布局。 */
const splitRaw = fs.readFileSync(path.join(exDir, 'split2.json'), 'utf8');
const splitP = FE.normalizeProfile(JSON.parse(FE.sanitizeJsonText(splitRaw)));
ok(splitP.layouts.default && splitP.layouts.default.split, 'split2.json 的 default 含 split 片段');
ok(Array.isArray(splitP.layouts.default.split.sections), 'split 片段含 sections 数组');
eq(Object.keys(splitP.layouts), ['default', 'cangjie5', 'numpad', 'text_editor'], 'split2.json 含 4 个布局（比旧 split.json 多 text_editor）');
ok(!!(splitP.layouts.cangjie5 && splitP.layouts.cangjie5.split), 'cangjie5 也含 split 片段');
FE.state.profile = splitP;
eq(FE.validateProfile(splitP).errors, [], 'split2.json 校验无错误');
/* split 片段非法时被拒绝 */
const badSplit = FE.normalizeProfile(JSON.parse(FE.sanitizeJsonText(splitRaw)));
badSplit.layouts.default.split = { sections: [{ type: 'rows', rows: [[{ ref: 'no.such.key' }]] }] };
ok(FE.validateProfile(badSplit).errors.length > 0, 'split 片段引用错误被检出');
badSplit.layouts.default.split = { sections: [] };
ok(FE.validateProfile(badSplit).errors.length > 0, 'split 片段空 sections 被检出');
badSplit.layouts.default.split = 'not-object';
ok(FE.validateProfile(badSplit).errors.length > 0, 'split 非对象被检出');
/* 常规/分体高度不一致警告 */
const hSplit = FE.normalizeProfile({ layouts: { a: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }], split: { sections: [{ type: 'rows', rows: [{ height: 2, keys: [{ ref: 'rime.a' }] }] }] } } } });
ok(FE.validateProfile(hSplit).warnings.join('\n').indexOf('分体') >= 0, '常规/分体高度不一致警告');
FE.state.profile = profile;

/* ---------------- 弹出菜单（popup profile） ---------------- */
console.log('== 弹出菜单（popup profile） ==');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['q', 'ɋ'] } } } }),
  'default', 'q', false), ['q', 'ɋ'], 'normal 候选读取');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['q'], shifted: ['Q'] } } } }),
  'default', 'q', true), ['Q'], 'shifted 候选读取');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['q'], shifted: ['Q'] } } } }),
  'default', 'q', false), ['q'], '非 shifted 走 normal');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['q'] } } } }),
  'default', 'q', true), ['q'], 'shifted 缺失回退 normal');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: {}, my: { q: { shifted: ['Q'] } } } }),
  'my', 'q', true), ['Q'], '指定 schema 的 shifted');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['dq'] } }, my: { q: { shifted: ['Q'] } } } }),
  'my', 'q', true), ['Q'], 'schema shifted 优先于 default');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: ['dq'] } }, my: {} } }),
  'my', 'q', false), ['dq'], 'schema 未定义时回退 default');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: { q: { normal: null } } } }),
  'default', 'q', false), null, 'null 显式清除');
eq(FE.popupCandidates(
  FE.normalizePopupProfile({ schemas: { default: {} } }),
  'default', 'zz', false), null, '未定义键返回 null');
/* 候选标签/摘要 */
eq(FE.popupCandidateLabel('ā'), 'ā', '字符串候选标签');
eq(FE.popupCandidateLabel({ label: '行首', action: { type: 'key', key: 'HOME' } }), '行首', '对象候选 label');
eq(FE.popupCandidateLabel({ action: { type: 'key', key: 'HOME' } }), 'HOME', '无 label 用动作摘要');
eq(FE.popupCandidateKind('x'), 'text', '字符串候选类型');
eq(FE.popupCandidateKind({ action: 'a.b' }), 'action-name', '动作名候选');
eq(FE.popupCandidateKind({ macro: 'm' }), 'macro', '宏候选');
eq(FE.popupCandidateKind({ ref: 'k' }), 'ref', '共享键候选');
eq(FE.popupCandidateKind({ actions: [{ type: 'key', key: 'A' }] }), 'actions', 'actions 数组候选');
/* 校验器 */
const ppBad = FE.normalizePopupProfile({
  type: 'foxy.popup-profile',
  schemas: { default: { q: { normal: [{ action: 'no.such' }, { label: 'x' }, null], shifted: 'oops' }, bad: 'x' } }
});
const ppr = FE.validatePopupProfile(ppBad);
const ppm = ppr.errors.join('\n');
ok(ppm.indexOf('no.such') >= 0, '引用不存在的动作被检出');
ok(ppm.indexOf('缺少 action / actions / macro / ref') >= 0, '无动作对象候选被检出');
/* actions 数组候选：合法则通过、内部非法动作被检出 */
const ppActions = FE.normalizePopupProfile({
  type: 'foxy.popup-profile',
  schemas: { default: { q: { normal: [{ actions: [{ type: 'key', key: 'A' }] }] } } }
});
eq(FE.validatePopupProfile(ppActions).errors, [], 'actions 数组候选（合法）通过校验');
const ppActionsBad = FE.normalizePopupProfile({
  type: 'foxy.popup-profile',
  schemas: { default: { q: { normal: [{ actions: [{ type: 'key', key: 'NO_SUCH_KEY' }] }] } } }
});
ok(FE.validatePopupProfile(ppActionsBad).errors.some(e => e.indexOf('NO_SUCH_KEY') >= 0), 'actions 数组内非法动作被检出');
ok(ppm.indexOf('不能为 null') >= 0, 'null 候选被检出');
ok(ppm.indexOf('必须是数组') >= 0, '候选列表非数组被检出');
ok(ppm.indexOf('不是对象') >= 0, '非法 entry 被检出');
const ppBadType = FE.normalizePopupProfile({ type: 'foxy.keyboard-layout', schemas: { default: {} } });
ok(FE.validatePopupProfile(ppBadType).errors.join('\n').indexOf('foxy.popup-profile') >= 0, '错误 type 被检出');
/* 真实示例 */
const qipuRaw = fs.readFileSync(path.join(exDir, '气泡-popup.json'), 'utf8');
const qipu = FE.normalizePopupProfile(JSON.parse(FE.sanitizeJsonText(qipuRaw)));
eq(FE.validatePopupProfile(qipu).errors, [], '气泡-popup.json 校验无错误');
eq(FE.popupCandidates(qipu, 'default', 'a', false).length, 27, '气泡 a 常规候选 27 个');
ok(FE.popupCandidateLabel(FE.popupCandidates(qipu, 'default', 'q', false)[1]) === 'q', '字符串候选 label 正确');
ok(FE.popupCandidateLabel(FE.popupCandidates(qipu, 'default', 'g', false)[0]) === '行首', '动作候选 label 正确');
const yaoRaw = fs.readFileSync(path.join(exDir, '药丸-popup.json'), 'utf8');
const yao = FE.normalizePopupProfile(JSON.parse(FE.sanitizeJsonText(yaoRaw)));
eq(FE.validatePopupProfile(yao).errors, [], '药丸-popup.json 校验无错误');
eq(FE.popupCandidates(yao, 'default', 'a', false)[0], 'a', '药丸 a 首选为小写');
eq(FE.popupCandidates(yao, 'default', 'a', true)[0], 'A', '药丸 a Shift 首选为大写');
/* 序列化 */
ok(FE.serializePopupProfile(yao).indexOf('"type": "foxy.popup-profile"') >= 0, '弹出菜单序列化补 type');

/* ---------------- 审查缺陷回归 ---------------- */
console.log('== 审查缺陷回归 ==');
ok(FE.ALL_KEYCODES.NUMBERSIGN && !FE.ALL_KEYCODES.NUMBERSHAR, 'NUMBERSIGN KeyCode 拼写正确');
gi = FE.gestureInfo({ type: 'key', key: 'ENTER', label: '回车' }, FE.NEUTRAL_STATUS);
ok(gi.action && gi.action.actions[0].key === 'ENTER', '直接动作手势可被解析');
rep = FE.inspectJsonText('{"a":1/*x*/2}');
ok(!rep.parseOk && rep.fixedText === '{"a":1 2}', '块注释删除不会拼接相邻 token');
const invalidActions = FE.normalizeProfile({
  actions: { bad: { type: 'key' }, badApp: { type: 'app', command: 'not_real' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ label: 'x', tap: { type: 'key', key: 'NO_SUCH_KEY', meta: ['BAD'] } }]] }] } }
});
v = FE.validateProfile(invalidActions);
ok(v.errors.some(e => e.indexOf('NO_SUCH_KEY') >= 0), '非法 KeyCode 被检出');
ok(v.errors.some(e => e.indexOf('not_real') >= 0), '非法 app command 被检出');
ok(v.errors.some(e => e.indexOf('缺少 key') >= 0), 'key 动作缺少 key 被检出');
const runtimeMetaAliases = FE.normalizeProfile({
  layouts: { default: { sections: [{ type: 'rows', rows: [[{
    label: 'alias',
    tap: { type: 'key', key: 'A', meta: ['CONTROL'] },
    swipe: { up: { type: 'key', key: 'ENTER', meta: 'control' } }
  }]] }] } }
});
eq(FE.validateProfile(runtimeMetaAliases).errors, [], 'Foxy 运行时接受 CONTROL/control 作为 Ctrl meta 别名');
eq(FE.actionDisplay({ type: 'key', key: 'ENTER', meta: ['CONTROL'] }), 'CTRL+ENTER', 'CONTROL 在动作摘要中规范显示为 CTRL');
const runtimeModifierCase = FE.normalizeProfile({
  layouts: { default: { sections: [{ type: 'rows', rows: [[{
    label: 'modifier', tap: { type: 'modifier', modifier: 'shift' }
  }]] }] } }
});
eq(FE.validateProfile(runtimeModifierCase).errors, [], 'modifier 名称按 Foxy 运行时大小写不敏感');
const holeGrid = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 2, keys: [{ column: 0, row: 0, ref: 'rime.a' }] }] } } });
/* 文档只禁止重叠/越界，未要求铺满：空格子是合法留白，应为警告而非错误 */
const holeRes = FE.validateProfile(holeGrid);
ok(holeRes.errors.every(e => e.indexOf('空单元格') < 0 && e.indexOf('未覆盖') < 0), '网格空格子不再报错');
ok(holeRes.warnings.some(w => w.indexOf('空单元格') >= 0), '网格空格子给出警告');
const badVariant = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', variants: [{ when: { rime: { composing: true } }, ref: 'missing.variant' }] }]] }] } } });
ok(FE.validateProfile(badVariant).errors.some(e => e.indexOf('missing.variant') >= 0), 'placement 变体坏引用被检出');

/* ---------------- 对齐 Foxy 文档：新增 app 命令 / text_editor / hintTextSize ---------------- */
console.log('== 对齐 Foxy 文档更新 ==');
/* 文档 App Commands 列表中的命令必须全部被编辑器接受 */
['split', 'split_keyboard', 'text_editor', 'split_adjust_start', 'candidate_previous',
  'candidate_next', 'select_schema', 'select_switch_option'].forEach(cmd => {
  ok(FE.APP_COMMANDS.some(c => c[0] === cmd), 'APP_COMMANDS 含 ' + cmd);
});
const newCmds = FE.normalizeProfile({
  layouts: {
    default: {
      sections: [{
        type: 'rows',
        rows: [[
          { label: 'sp', tap: { type: 'app', command: 'split' } },
          { label: 'te', tap: { type: 'app', command: 'text_editor' } },
          { label: 'cp', tap: { type: 'app', command: 'candidate_previous' } },
          { label: 'ss', tap: { type: 'app', command: 'select_schema', argument: 'cangjie5' } }
        ]]
      }]
    }
  }
});
eq(FE.validateProfile(newCmds).errors, [], '新增 app 命令全部通过校验');

/* commit_text 的 argument 可选：不写 argument 不应报错 */
const commitNoArg = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'c', tap: { type: 'app', command: 'commit_text' } }
]] }] } } });
ok(FE.validateProfile(commitNoArg).errors.every(e => e.indexOf('commit_text') < 0), 'commit_text 无 argument 不报错（可选）');
/* 但写了非字符串 argument 仍报错 */
const commitBadArg = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'c', tap: { type: 'app', command: 'commit_text', argument: 123 } }
]] }] } } });
ok(FE.validateProfile(commitBadArg).errors.some(e => e.indexOf('commit_text') >= 0), 'commit_text 非字符串 argument 报错');
/* select_schema / select_switch_option 缺 argument 应报错 */
const selNoArg = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 's', tap: { type: 'app', command: 'select_schema' } }
]] }] } } });
ok(FE.validateProfile(selNoArg).errors.some(e => e.indexOf('select_schema') >= 0 && e.indexOf('argument') >= 0), 'select_schema 缺 argument 报错');

/* switch_layout：symbols/emoji/kaomoji 实测可作为目标（多个官方示例如此），不报错；
 * 真正不存在的目标才报错。 */
const swPanel = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout', layout: 'symbols' } }
]] }] } } });
ok(FE.validateProfile(swPanel).errors.every(e => e.indexOf('switch_layout') < 0), 'switch_layout 切内置面板 symbols 不报错');
const swMissing = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout', layout: 'no_such_layout' } }
]] }] } } });
ok(FE.validateProfile(swMissing).errors.some(e => e.indexOf('no_such_layout') >= 0), 'switch_layout 目标不存在被检出');
/* switch_layout_once（SKILL.md 临时层）：字段与 switch_layout 相同，目标解析与保留名豁免复用；
 * 但绝不能落进「不支持的动作 type」。 */
const oncePanel = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout_once', layout: 'numpad' } }
]] }] }, numpad: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] } } });
eq(FE.validateProfile(oncePanel).errors.length, 0, 'switch_layout_once 指向存在的布局不报错');
eq(FE.actionDisplay({ type: 'switch_layout_once', layout: 'numpad' }), '临时切换布局 numpad',
  'switch_layout_once 摘要与普通切换区分开');
const onceMissing = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout_once', layout: 'no_such_layout' } }
]] }] } } });
ok(FE.validateProfile(onceMissing).errors.some(e => e.indexOf('switch_layout_once') >= 0 && e.indexOf('no_such_layout') >= 0),
  'switch_layout_once 目标不存在被检出且报错里点名 once');
const onceNoLayout = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout_once' } }
]] }] } } });
ok(FE.validateProfile(onceNoLayout).errors.some(e => e.indexOf('switch_layout_once') >= 0 && e.indexOf('layout') >= 0),
  'switch_layout_once 缺 layout 被检出');
const onceReserved = FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'rows', rows: [[
  { label: 'x', tap: { type: 'switch_layout_once', layout: 'symbols' } }
]] }] } } });
ok(FE.validateProfile(onceReserved).errors.every(e => e.indexOf('switch_layout_once') < 0),
  'switch_layout_once 同样豁免 symbols/emoji/kaomoji 三个保留名');
/* 端到端往返：导出（FE.serializeProfile）→ JSON.parse → 重新规范化 → 校验。
 * 锁住「不改 schema 不会挡住保存/加载」——整条链路只经自研校验，once 不被任何一环改写。 */
const onceExported = FE.serializeProfile(oncePanel, true);
const onceReloaded = FE.normalizeProfile(JSON.parse(onceExported));
eq(onceReloaded.layouts.default.sections[0].rows[0][0].tap.type, 'switch_layout_once',
  '导出文本重新载入后仍是 switch_layout_once（不被降级成 switch_layout）');
eq(FE.validateProfile(onceReloaded).errors.length, 0, '导出往返后的 switch_layout_once 仍校验通过');

/* text_editor 结构约束：恰好一个 rows 区段、恰好一行 */
const teTooMany = FE.normalizeProfile({
  layouts: {
    default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] },
    text_editor: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }], [{ ref: 'rime.b' }]] }] }
  }
});
ok(FE.validateProfile(teTooMany).errors.some(e => e.indexOf('text_editor') >= 0 && e.indexOf('一行') >= 0),
  'text_editor 多行被检出');
const teTwoSections = FE.normalizeProfile({
  layouts: {
    default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] },
    text_editor: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }, { type: 'grid', columns: 1, rows: 1, keys: [{ column: 0, row: 0, ref: 'rime.b' }] }] }
  }
});
ok(FE.validateProfile(teTwoSections).errors.some(e => e.indexOf('text_editor') >= 0 && e.indexOf('一个 rows 区段') >= 0),
  'text_editor 多区段被检出');
const teOk = FE.normalizeProfile({
  layouts: {
    default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] },
    text_editor: { sections: [{ type: 'rows', rows: [[{ ref: 'foxy.LayoutDefault' }, { ref: 'rime.BackSpace' }]] }] }
  }
});
eq(FE.validateProfile(teOk).errors, [], '合规的 text_editor 无错误');

/* hintTextSize 方向名大小写不敏感（文档：Direction names are case-insensitive） */
eq(FE.hintSizeOf(11, 'up'), 11, '数值型 hintTextSize 对任意方向生效');
eq(FE.hintSizeOf({ UP: 9 }, 'up'), 9, '方向名大写可被识别');
eq(FE.hintSizeOf({ Up: 9, DoWn: 8 }, 'down'), 8, '方向名混合大小写可被识别');
eq(FE.hintSizeOf({ left: 7 }, 'up'), null, '未指定的方向回落 null（用全局字号）');
eq(FE.hintSizeOf(null, 'up'), null, 'hintTextSize 缺失时不报错');

/* ---------------- 对齐 Foxy 文档（9/21）：label 优先级 / null 语义 / TOGGLE_LOCKED ---------------- */
console.log('== 对齐 Foxy 文档：label 优先级与 null 语义 ==');

/* label 优先级：tap 自带 label > 外层 key/variant label > 被引用 tap 的标签 */
let lEff = FE.evalPlacement({ ref: 'rime.q', label: '手', tap: { ref: 'rime.a' } }, FE.NEUTRAL_STATUS).eff;
eq(FE.rawLabelOf(lEff, FE.NEUTRAL_STATUS), '手', '外层 label 优先于 tap.ref 继承的标签');
lEff = FE.evalPlacement({ ref: 'rime.q', label: '手', tap: { ref: 'rime.a', label: 'A标' } }, FE.NEUTRAL_STATUS).eff;
eq(FE.rawLabelOf(lEff, FE.NEUTRAL_STATUS), 'A标', 'tap 自带 label 优先于外层 label');
lEff = FE.evalPlacement({ ref: 'rime.q' }, FE.NEUTRAL_STATUS).eff;
eq(FE.rawLabelOf(lEff, FE.NEUTRAL_STATUS), 'q', '无外层 label 时用被引用按键的标签');

/* override 与直接字段：直接字段赢（9/21 文档反转后的优先级） */
lEff = FE.evalPlacement({ ref: 'rime.a', label: '直接', override: { label: '覆盖' } }, FE.NEUTRAL_STATUS).eff;
eq(lEff.label, '直接', '直接放置字段优先于 override（文档已反转）');
lEff = FE.evalPlacement({ ref: 'rime.a', override: { label: '仅覆盖' } }, FE.NEUTRAL_STATUS).eff;
eq(lEff.label, '仅覆盖', '只写 override 时仍然生效');

/* label:null 清空为空字符串，不再回退 */
lEff = FE.evalPlacement({ ref: 'rime.q', label: null }, FE.NEUTRAL_STATUS).eff;
eq(lEff.label, '', 'label:null 清空为空字符串');
eq(FE.rawLabelOf(lEff, FE.NEUTRAL_STATUS), '', 'label:null 后不再回退到继承标签');

/* weight / height:null 恢复解析器默认 1 */
lEff = FE.evalPlacement({ ref: 'rime.a', weight: null, height: null }, FE.NEUTRAL_STATUS).eff;
eq(lEff.weight, 1, 'weight:null 恢复默认 1');
eq(lEff.height, 1, 'height:null 恢复默认 1');

/* colors:null 清除继承的颜色覆盖（放在 override 里、且无同名直接字段时生效） */
profile.keys['__t.colorkey'] = { ref: 'rime.a', colors: { text: '#FFFFFF' } };
lEff = FE.evalPlacement({ ref: '__t.colorkey', override: { colors: null } }, FE.NEUTRAL_STATUS).eff;
ok(lEff.colors == null, 'colors:null 清除继承的颜色覆盖');
lEff = FE.evalPlacement({ ref: '__t.colorkey', colors: { text: '#000000' }, override: { colors: null } }, FE.NEUTRAL_STATUS).eff;
eq(lEff.colors && lEff.colors.text, '#000000', '直接字段的 colors 优先于 override 的 colors:null');
delete profile.keys['__t.colorkey'];

/* 手势引用字段的 null 语义：label/hint 清空、popup 变 false、action 变空列表 */
const gNull = FE.gestureInfo({ ref: 'rime.q', label: null, hint: null, popup: null, action: null }, FE.NEUTRAL_STATUS);
eq(gNull.label, '', '手势 label:null 清空为空串');
eq(gNull.hint, '', '手势 hint:null 清空为空串');
eq(gNull.popup, false, '手势 popup:null 变为 false');
eq(gNull.action.actions, [], '手势 action:null 变为空动作列表');
/* 未指定 ≠ 显式 null：未指定时 hint 应保持 undefined 以便回退 label */
const gPlain = FE.gestureInfo({ ref: 'rime.q' }, FE.NEUTRAL_STATUS);
ok(gPlain.hint === undefined, '未指定 hint 时为 undefined（仍回退 label）');
eq(gPlain.popup, undefined, '未指定 popup 时为 undefined（继承被引用手势）');

/* TOGGLE_LOCKED：合法修饰键状态（命令而非持久状态）；非法状态仍被检出 */
ok(FE.MODIFIER_STATES.indexOf('TOGGLE_LOCKED') >= 0, 'MODIFIER_STATES 含 TOGGLE_LOCKED');
const modOk = FE.normalizeProfile({
  layouts: {
    default: {
      sections: [{
        type: 'rows',
        rows: [[{ label: 'L', tap: { type: 'modifier', modifier: 'SHIFT', state: 'TOGGLE_LOCKED' } }]]
      }]
    }
  }
});
eq(FE.validateProfile(modOk).errors, [], 'TOGGLE_LOCKED 通过校验');
const modBad = FE.normalizeProfile({
  layouts: {
    default: {
      sections: [{
        type: 'rows',
        rows: [[{ label: 'X', tap: { type: 'modifier', modifier: 'SHIFT', state: 'NOT_A_STATE' } }]]
      }]
    }
  }
});
ok(FE.validateProfile(modBad).errors.some(e => e.indexOf('NOT_A_STATE') >= 0), '非法 modifier state 仍被检出');

const renameProfile = FE.normalizeProfile({ keys: { old: { ref: 'rime.a' } }, layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'old' }]] }], split: { sections: [{ type: 'rows', rows: [[{ ref: 'old' }]] }] } } } });
FE.state.profile = renameProfile;
FE.renameKeyDef('old', 'renamed');
eq(renameProfile.layouts.default.sections[0].rows[0][0].ref, 'renamed', '重命名更新常规引用');
eq(renameProfile.layouts.default.split.sections[0].rows[0][0].ref, 'renamed', '重命名更新 split 引用');
FE.state.profile = profile;

/* ---------------- 布局编译中间层 ---------------- */
console.log('== 布局编译层（compileSections / compileLayout） ==');
const cmpProfile = FE.normalizeProfile(JSON.parse(FE.DEFAULT_PROFILE_TEXT));
const cmpScope = FE.scopeFrom(cmpProfile);
const cmp = FE.compileSections(cmpProfile.layouts.default.sections, FE.NEUTRAL_STATUS, cmpScope);
eq(cmp.sections.length, 1, '编译出 1 个区段');
eq(cmp.sections[0].rows.length, 4, 'default 四行');
ok(Math.abs(cmp.totalUnits - 5) < 1e-6, '编译总高度 5 单位', cmp.totalUnits);

/* 编译项与源数组索引一一对应（编辑与定位都依赖） */
const srcRow0 = cmpProfile.layouts.default.sections[0].rows[0];
const item0 = cmp.sections[0].rows[0].keys[0];
ok(item0.placement === srcRow0[0], '编译项保留原始 placement 引用');
eq([item0.s, item0.r, item0.k, item0.group], [0, 0, 0, 'rows'], '编译项带区段/行/键坐标与分组');
eq(item0.label, 'q', '标签在编译期算好');
/* grow 取解析后的有效 weight（含定义链），与 App 的 base < override < 直接字段一致 */
eq(item0.grow, 1, '编译项带 flex 权重（默认 1）');
const explicitW = FE.compileSections(
  [{ type: 'rows', rows: [[{ ref: 'rime.a', weight: 2 }]] }], FE.NEUTRAL_STATUS, cmpScope);
eq(explicitW.sections[0].rows[0].keys[0].grow, 2, '放置位显式 weight 编译为 flex 权重');
/* item.weight 反映解析后的有效权重（含定义链），供检查器展示 */
const defW = FE.compileSections(
  [{ type: 'rows', rows: [[{ ref: 'qwerty.shift' }]] }], FE.NEUTRAL_STATUS, cmpScope);
eq(defW.sections[0].rows[0].keys[0].weight, 1.5, 'item.weight 反映定义链上的有效权重');
eq(item0.hints.up.text, 'Q', '编译项含上滑提示文字');
ok(item0.summaries.tap && item0.summaries.tap.display, '编译项含点击动作摘要');
eq(item0.isBroken, false, '正常键不标记破损');

/* 网格：非法项以 null 占位，索引不错位 */
const gridProfile = FE.normalizeProfile({
  layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [
    { column: 0, row: 0, ref: 'rime.a' }, null, { column: 1, row: 0, ref: 'rime.b' }
  ] }] } }
});
const gcmp = FE.compileSections(gridProfile.layouts.default.sections, FE.NEUTRAL_STATUS, FE.scopeFrom(gridProfile));
eq(gcmp.sections[0].keys.length, 3, '网格编译保留源数组长度');
ok(gcmp.sections[0].keys[1] === null, '非法网格项为 null 占位');
eq([gcmp.sections[0].keys[2].k, gcmp.sections[0].keys[2].column], [2, 1], '占位后索引与坐标未错位');

/* ---- 网格预览几何：间隙必须随列/行数缩放，不能固定 5px ----
 * 固定间隙在列数多时会把单元格压没：48 列时 47 个 5px 间隙吃掉 57% 宽度，
 * 单元格仅 3.73px 宽，而字号仍是 18px（格高的 1.9 倍）→ 文字溢出压叠，
 * 整块预览糊成一团（用户反馈的「大网格把预览撑爆」）。 */
const gmNumpad = FE.gridMetrics(5, 4, 43, 5);
eq(gmNumpad.colGap, 5, '小网格（numpad 5 列）间隙保持 5px，外观零变化');
eq(gmNumpad.rowGap, 5, '小网格行间隙保持 5px');
const gmBig = FE.gridMetrics(48, 15, 43, 5);
ok(gmBig.colGap < 1, '48 列时间隙自动缩小（实际 ' + gmBig.colGap.toFixed(2) + 'px）');
ok(gmBig.cellW > 3.73, '48 列单元格比固定间隙时更宽（' + gmBig.cellW.toFixed(2) + 'px > 3.73px）');
ok((48 - 1) * gmBig.colGap <= gmBig.contentW * 0.10 + 0.01, '间隙总占用不超过可用宽的 10%');
ok(gmBig.cellH > 0 && gmBig.cellW > 0, '单元格尺寸为正（间隙不会吃成负数）');
eq(FE.gridMetrics(0, 0, 43, 5).columns, 1, '非法列数回落 1');
eq(FE.gridMetrics(48, 15, 0, 5).cellW > 0, true, 'unit 为 0 时不产生负尺寸');

/* ---- 网格 rowHeights 的合法性（FE.effectiveRowHeights） ----
 * 依据 App 端解析器：`arrayList7.size() == intValue3`（长度必须 == rows）且逐项
 * `floatValue() > 0`（`fo.java:1501` / CFR `fo.java:1601-1608`）。不满足就不构建
 * 该网格 → 区段变 null → **整个布局解析失败**（`fo.java:1796`）。
 *
 * 真实缺陷（用户反馈「numpad 预览异常」的根因）：某布局写 columns:5 rows:5 却只给
 * `rowHeights: [4.8]`。校验器当时只判「是不是数组」，于是零错误零警告通过；
 * 编辑器把它写成 `grid-template-rows: 4.8fr` 一条轨道，其余 4 行落进**隐式 auto
 * 轨道** —— 首行吃满容器、其余挤成细条。 */
eq(FE.effectiveRowHeights([4.8], 5), null, 'rowHeights 长度 ≠ rows 时判为不可采用');
eq(FE.effectiveRowHeights([1, 1, 1, 1, 1, 1], 5), null, 'rowHeights 多于 rows 同样不可采用');
eq(FE.effectiveRowHeights([0.96, 0.96, 0.96, 0.96, 0.96], 5),
  [0.96, 0.96, 0.96, 0.96, 0.96], '长度 == rows 且全为正数 → 原样采用');
eq(FE.effectiveRowHeights(null, 5), null, 'rowHeights 缺席 → null（调用方回落默认口径）');
eq(FE.effectiveRowHeights([1, 1, 0, 1, 1], 5), null, '含 0 的项不可采用');
eq(FE.effectiveRowHeights([1, 1, -2, 1, 1], 5), null, '含负数的项不可采用');
eq(FE.effectiveRowHeights([1, 1, 'x', 1, 1], 5), null, '非数值项不可采用（App 的 Float 解析会跳过它）');
eq(FE.effectiveRowHeights([1, 1, '', 1, 1], 5), null, '空串不可采用（Number("") 是 0，不能放行）');
eq(FE.effectiveRowHeights([1, 1, null, 1, 1], 5), null, 'null 不可采用（Number(null) 是 0）');
eq(FE.effectiveRowHeights(['1.2', 1, 1, 1, 1], 5), [1.2, 1, 1, 1, 1],
  '数字字符串可采用（App 走 Float.parseFloat，接受字符串）');

/* gridDims 同时给出原始值与可采用值：输入框要显示用户写的原文，渲染只认可采用值 */
const gdRaw = FE.gridDims({ type: 'grid', columns: 5, rows: 5, rowHeights: [4.8] });
eq(gdRaw.rowHeights, [4.8], 'gridDims 保留原始 rowHeights（供编辑框回显）');
eq(gdRaw.effectiveRowHeights, null, 'gridDims 的可采用值为 null');
const gdOk = FE.gridDims({ type: 'grid', columns: 5, rows: 5, rowHeights: [1, 1, 1, 1, 1] });
eq(gdOk.effectiveRowHeights, [1, 1, 1, 1, 1], '合法 rowHeights 在 gridDims 里被采用');

/* 非法 rowHeights：高度按 App 默认口径（每行 5/rows，合计 5），而不是把
 * 用户写的和值当高度 —— 否则编辑器显示的高度与手机上完全不是一回事。 */
const badRhProfile = FE.normalizeProfile({
  type: 'foxy.keyboard-layout',
  layouts: { default: { sections: [{ type: 'grid', columns: 5, rows: 5, rowHeights: [4.8], keys: [] }] } }
});
eq(Math.round(FE.layoutHeightUnits(badRhProfile.layouts.default) * 100) / 100, 5,
  '非法 rowHeights 时高度回落默认 5 单位（不误用 4.8）');
const badRhCompiled = FE.compileSections(
  badRhProfile.layouts.default.sections, FE.NEUTRAL_STATUS, FE.scopeFrom(badRhProfile));
eq(badRhCompiled.sections[0].rowHeights, null, '编译产物不带非法 rowHeights');
eq(Math.round(badRhCompiled.totalUnits * 100) / 100, 5, '编译产物高度回落 5 单位');
const goodRhCompiled = FE.compileSections(
  [{ type: 'grid', columns: 5, rows: 5, rowHeights: [0.96, 0.96, 0.96, 0.96, 0.96], keys: [] }],
  FE.NEUTRAL_STATUS, FE.scopeFrom(badRhProfile));
eq(goodRhCompiled.sections[0].rowHeights, [0.96, 0.96, 0.96, 0.96, 0.96], '合法 rowHeights 进入编译产物');
eq(Math.round(goodRhCompiled.totalUnits * 100) / 100, 4.8, '合法 rowHeights 决定高度单位');

/* 校验器必须报出来 —— 这是本次缺陷最关键的一环：文件不合法却零提示，
 * 用户在编辑器里拿不到任何线索，只能看到一团错乱的预览。 */
const rhBad = FE.validateProfile(badRhProfile);
ok(rhBad.errors.some(e => e.indexOf('rowHeights') >= 0 && e.indexOf('5') >= 0),
  'rowHeights 长度 ≠ rows 时校验器报错（不再静默通过）');
const rhBadIssue = rhBad.issues.find(i => i.code === 'rowheights-length-mismatch');
ok(!!rhBadIssue, '该错误带可定位的结构化 code（供 UI 跳转）');
eq([rhBadIssue.layout, rhBadIssue.sectionIndex], ['default', 0], '错误带布局与区段坐标');
const rhNeg = FE.validateProfile(FE.normalizeProfile({
  type: 'foxy.keyboard-layout',
  layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 2, rowHeights: [1, -1], keys: [] }] } }
}));
ok(rhNeg.issues.some(i => i.code === 'rowheights-not-positive'), '含非正数项时给出 rowheights-not-positive');
const rhGood = FE.validateProfile(FE.normalizeProfile({
  type: 'foxy.keyboard-layout',
  layouts: { default: { sections: [{ type: 'grid', columns: 5, rows: 5, rowHeights: [1, 1, 1, 1, 1], keys: [] }] } }
}));
eq(rhGood.errors, [], '合法 rowHeights 不报错（不误伤正确文件）');

/* ---- 网格横向滚动条几何（FE.gridScrollMetrics） ----
 * 背景：`.gedit-key` 的 touch-action:none 是拖动排序的前提，于是「在键上横滑」
 * 永远是拖动、不是滚动；而 cc_grid_4 这类 48×15 全由跨距键铺满的网格
 * （194 键 / **0 个空格**）根本没有可起手的横向滚动面，右侧的键在窄屏够不到。
 * 修法是给网格配一条**独立**滚动条，而不是去动 touch-action（那会破坏拖动）。
 * 几何算成纯函数，DOM 桩量不到真实尺寸时也能断言。 */
const sbBig = FE.gridScrollMetrics(350, 1889, 260);      // 414px 竖屏实测值
eq(sbBig.scrollable, true, '大网格（可视 350 / 内容 1889）判定为可滚动');
eq(sbBig.maxScroll, 1539, '可滑距离 = 内容宽 − 可视宽');
ok(sbBig.thumbW >= 44, '滑块不小于 44px 触摸目标（实际 ' + Math.round(sbBig.thumbW) + 'px）');
ok(sbBig.thumbW < 260, '滑块短于轨道（否则无处可滑）');
eq(Math.round(sbBig.usable), Math.round(260 - sbBig.thumbW), '可滑距离 = 轨道宽 − 滑块宽');

/* 小网格 / 量不到尺寸：不得显示滚动条（否则给普通布局凭空多出一条控件） */
eq(FE.gridScrollMetrics(1080, 1080, 1078).scrollable, false, '内容不超出可视宽 → 不可滚动');
eq(FE.gridScrollMetrics(1080, 1081, 1078).scrollable, false, '仅差 1px（亚像素舍入）不算可滚动');
eq(FE.gridScrollMetrics(0, 0, 0).scrollable, false, 'DOM 桩量不到尺寸（全 0）→ 不可滚动，滚动条自动隐藏');

/* 病态输入不得算出负尺寸/负距离 */
const sbTiny = FE.gridScrollMetrics(10, 100000, 20);
/* 不变量是「滑块尽量不小于 44px，但**不得超出轨道**」——
 * 轨道比 44px 还窄时，只能退让到轨道宽（否则滑块会溢出轨道、usable 变负）。 */
ok(sbTiny.thumbW <= 20, '极窄轨道时滑块不超出轨道宽（' + Math.round(sbTiny.thumbW) + 'px）');
ok(sbTiny.thumbW >= Math.min(44, 20), '极窄轨道时滑块仍取满轨道（' + Math.round(sbTiny.thumbW) + 'px）');
ok(sbTiny.usable >= 0, '可滑距离不为负');
const sbZero = FE.gridScrollMetrics(350, 1889, 0);
eq(sbZero.scrollable, false, '轨道宽为 0 → 不可滚动（除零保护）');
ok(isFinite(sbZero.thumbW) && sbZero.usable >= 0, '轨道宽为 0 时不产生 NaN / 负值');

/* 破损引用在编译期即被标记 */
const brokenCmp = FE.compileSections([{ type: 'rows', rows: [[{ ref: 'no.such.key' }]] }], FE.NEUTRAL_STATUS, cmpScope);
ok(brokenCmp.sections[0].rows[0].keys[0].isBroken === true, '未解析引用标记 isBroken');
eq(brokenCmp.sections[0].rows[0].keys[0].unresolved, 'no.such.key', '编译项记录未解析的引用名');

/* eachCompiledKey 覆盖全部键 */
let visited = 0;
FE.eachCompiledKey(cmp, function () { visited++; });
eq(visited, cmp.sections[0].rows.reduce((a, r) => a + r.keys.length, 0), 'eachCompiledKey 覆盖全部键');

/* compileLayout：布局级入口 */
const lc = FE.compileLayout(cmpProfile, 'default', { status: FE.NEUTRAL_STATUS });
ok(lc.ok, 'compileLayout default 通过');
eq(lc.resolvedName, 'default', '无变体时 resolvedName 即布局名');
ok(lc.hasSplit === true && lc.split === false, 'App 内置 default 带可选 split 片段，默认不启用');
ok(Math.abs(lc.totalUnits - 5) < 1e-6, 'compileLayout 总高度与 compileSections 一致');
const lcSplit = FE.compileLayout(cmpProfile, 'default', { split: true });
ok(lcSplit.ok && lcSplit.split && lcSplit.sections[0].rows[0].keys.some(key => key.spacer), 'App 内置 split 使用独立的分体按键');
const noSplit = FE.compileLayout(cangjieProfile, 'default', {split:true});
ok(noSplit.ok && !noSplit.split && noSplit.issues.some(issue => issue.code === 'no-split'), '缺失 split 按常规布局渲染并提示回退');
const lcMissing = FE.compileLayout(cmpProfile, '不存在的布局', {});
ok(!lcMissing.ok && lcMissing.issues.some(i => i.code === 'missing-layout'), '布局不存在时带 missing-layout');
/* 布局变体：noVariants 时不跳到目标布局（区段编辑器必须编辑当前布局本身） */
const varProfile = FE.normalizeProfile({
  layouts: {
    default: { variants: [{ when: { rime: { ascii_mode: true } }, layout: 'other' }], sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] },
    other: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.b' }], [{ ref: 'rime.c' }]] }] }
  }
});
const asciiStatus = { composing: false, ascii_mode: true, disabled: false };
eq(FE.compileLayout(varProfile, 'default', { status: asciiStatus }).resolvedName, 'other', 'ASCII 下解析到变体目标');
eq(FE.compileLayout(varProfile, 'default', { status: asciiStatus, noVariants: true }).resolvedName, 'default', 'noVariants 时不解析变体');

/* ---------------- 结构化校验 issue ---------------- */
console.log('== 结构化校验 issue ==');
const locProfile = FE.normalizeProfile({
  keys: { good: { ref: 'rime.a' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'good' }, { ref: 'missing.ref' }]] }] } }
});
const lv = FE.validateProfile(locProfile);
ok(Array.isArray(lv.issues), 'validateProfile 返回 issues 数组');
eq(lv.issues.length, lv.errors.length + lv.warnings.length, 'issues 与 errors+warnings 等长');
const missIssue = lv.issues.find(i => i.code === 'unresolved-ref');
ok(!!missIssue, '未解析引用产生 unresolved-ref 条目');
eq([missIssue.sectionIndex, missIssue.rowIndex, missIssue.keyIndex, missIssue.group],
  [0, 0, 1, 'rows'], '未解析引用带区段/行/键坐标与分组');
eq(missIssue.layout, 'default', '未解析引用带布局名');
ok(missIssue.path.indexOf('按键 1') >= 0, 'path 含可读位置', missIssue.path);
eq(missIssue.level, 'error', '未解析引用为 error 级');
const noTapIssue = lv.issues.find(i => i.code === 'no-tap');
ok(!!noTapIssue, '缺 tap 也产生结构化条目（带 code no-tap）');

/* path 未被 code 覆盖：显式传 loc 时仍保留 ctx 坐标 */
ok(noTapIssue.sectionIndex === 0 && noTapIssue.keyIndex === 1,
  '显式 loc 与 ctx 合并（坐标不丢失）', [noTapIssue.sectionIndex, noTapIssue.keyIndex]);

/* split 片段的问题带 isSplit 标记 */
const spProfile = FE.normalizeProfile({
  layouts: {
    default: {
      sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }],
      split: { sections: [{ type: 'rows', rows: [[{ ref: 'nope.split' }]] }] }
    }
  }
});
const spv = FE.validateProfile(spProfile);
const spIssue = spv.issues.find(i => i.code === 'unresolved-ref');
ok(spIssue && spIssue.isSplit === true, 'split 片段的问题带 isSplit 标记');
eq(spIssue.rowIndex, 0, 'split 问题带行索引');

/* 网格问题带 grid 分组、无行索引 */
const gIssueProfile = FE.normalizeProfile({
  layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 2, keys: [
    { column: 0, row: 0, ref: 'rime.a' },
    { column: 0, row: 0, ref: 'rime.b' }
  ] }] } }
});
const gv = FE.validateProfile(gIssueProfile);
const overlapIssue = gv.issues.find(i => i.code === 'grid-overlap');
ok(!!overlapIssue, '网格重叠产生 grid-overlap');
eq([overlapIssue.group, overlapIssue.keyIndex], ['grid', 1], '网格问题带 grid 分组与键索引');
ok(overlapIssue.rowIndex == null, '网格问题不带行索引');

/* 警告也进入 issues */
const holeIssue = gv.issues.find(i => i.code === 'grid-holes');
ok(holeIssue && holeIssue.level === 'warn', '空格子警告也带 code 且为 warn 级');

/* ---- 定义内部的问题带定义坐标（按键定义 / 动作 / 宏） ----
 * 这些位置**没有**布局坐标，早期不传 defKind/defName → UI 的 issueLocatable
 * 判 false → 校验详情里渲染成不可点的纯文本行（用户报告的缺陷）。 */
const dv = FE.validateProfile(FE.normalizeProfile({
  keys: { 'k.bad': { ref: 'nope.ref' }, 'k.hold': { ref: 'rime.a', hold: {}, longPress: {} } },
  actions: { badact: { type: 'nope' } },
  macros: { badstep: [{ action: 'no_such_action' }] },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.bad' }]] }] } }
}));
const keyDefIssue = dv.issues.find(i => i.defKind === 'key' && i.defName === 'k.bad');
ok(!!keyDefIssue, '按键定义内部的问题带 defKind/defName');
eq(keyDefIssue.defName, 'k.bad', 'defName 是出错的按键定义名');
eq([keyDefIssue.layout, keyDefIssue.sectionIndex], [undefined, undefined],
  '按键定义问题没有布局坐标（只能靠定义坐标定位）');
ok(dv.issues.some(i => i.defKind === 'key' && i.defName === 'k.hold' && i.message.indexOf('hold') >= 0),
  '同一按键定义的多类问题都带该定义坐标');
ok(dv.issues.some(i => i.defKind === 'action' && i.defName === 'badact'),
  '动作定义内部的问题带 defKind/defName');
ok(dv.issues.some(i => i.defKind === 'macro' && i.defName === 'badstep'),
  '宏步骤的问题带所属宏的坐标');
/* 布局问题仍走布局坐标，不该被定义坐标覆盖 */
ok(dv.issues.some(i => i.layout === 'default' && i.sectionIndex === 0 && !i.defKind),
  '布局按键的问题仍带布局坐标（不误加定义坐标）');

/* ---------------- 校验器作用域（不污染全局 state） ---------------- */
console.log('== 校验器作用域化 ==');
const keepProfile = FE.state.profile;
const otherProfile = FE.normalizeProfile({
  keys: { only_here: { ref: 'rime.a' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'only_here' }]] }] } }
});
eq(FE.validateProfile(otherProfile).errors, [], '显式作用域下 only_here 可解析');
ok(FE.state.profile === keepProfile, '校验过程不修改 state.profile（不再临时篡改全局）');
/* 定义不跨 profile 泄漏：同一份引用在别的作用域下必须解析失败 */
const leakCheck = FE.validateProfile(FE.normalizeProfile({
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'only_here' }]] }] } }
}));
ok(leakCheck.errors.some(e => e.indexOf('only_here') >= 0), '定义不跨 profile 泄漏');
/* 可重入：连续两次结果一致 */
eq(FE.validateProfile(otherProfile).errors, FE.validateProfile(otherProfile).errors, '重复校验结果一致（可重入）');

/* 解析器显式 scope */
const oScope = FE.scopeFrom(otherProfile);
eq(FE.lookupDef('only_here', oScope), otherProfile.keys.only_here, 'lookupDef 用显式 scope 查到定义');
ok(FE.lookupDef('only_here') === null, '默认作用域（state.profile）查不到 only_here');
ok(!FE.evalPlacement({ ref: 'only_here' }, FE.NEUTRAL_STATUS, oScope).unresolved, 'evalPlacement 支持显式 scope');
eq(FE.evalPlacement({ ref: 'only_here' }, FE.NEUTRAL_STATUS).unresolved, 'only_here', '无 scope 时沿用全局并解析失败');
/* 动作名/宏同样走 scope */
const actScope = FE.scopeFrom(FE.normalizeProfile({
  actions: { my_action: { type: 'key', key: 'A' } },
  macros: { my_macro: [{ action: 'my_action' }] },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] } }
}));
eq(FE.resolveActionSpec('my_action', actScope).kind, 'action-name', 'resolveActionSpec 用显式 scope 解析动作名');
/* 宏名要经 {macro:...} 规格，字符串形式只查 actions 表 */
eq(FE.resolveActionSpec({ macro: 'my_macro' }, actScope).unresolved, undefined, '宏在显式 scope 下可解析');
eq(FE.resolveActionSpec({ macro: 'my_macro' }).unresolved, 'my_macro', '无 scope 时宏走全局并解析失败');

/* ================================================================
 * 对齐新版 skill 文档（schemas/ + SKILL.md 重排）
 * 这一组防的是「把合法布局误判为错误」：文档新增的能力若编辑器不认识，
 * 用户手里的正确文件会在编辑器里报错。
 * ================================================================ */
console.log('== 对齐新版 skill 文档 ==');
const vNew = (p) => FE.validateProfile(FE.normalizeProfile(p));
function lay(inner) {
  return { type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'rows', rows: [[inner]] }] } } };
}

/* ---- 1. sync / sync_rime app 命令 ---- */
ok(FE.APP_COMMANDS.some(c => c[0] === 'sync'), 'sync 命令已加入 APP_COMMANDS');
ok(FE.APP_COMMANDS.some(c => c[0] === 'sync_rime'), 'sync_rime 别名已加入 APP_COMMANDS');
eq(vNew(lay({ ref: 'rime.a', longPress: { action: { type: 'app', command: 'sync' } } })).errors, [],
  'sync 命令不再被误报为不支持');
eq(vNew(lay({ ref: 'rime.a', longPress: { action: { type: 'app', command: 'sync_rime' } } })).errors, [],
  'sync_rime 命令不再被误报为不支持');

/* ---- 2. 低层 KeyCode 补 F1..F12 ---- */
eq([1, 2, 6, 12].every(n => FE.ALL_KEYCODES['F' + n] === true), true, '低层 F1..F12 已加入 KeyCode 表');
eq(vNew(lay({ label: 'F1', tap: { type: 'key', key: 'F1' } })).errors, [], '低层 key F1 不再被误报');
eq(vNew(lay({ label: 'F12', tap: { type: 'key', key: 'F12' } })).errors, [], '低层 key F12 不再被误报');
ok(FE.BUILTIN_KEYS['rime.F1'] !== undefined, 'rime.F1 内置引用仍可用');
ok(FE.ALL_KEYCODES['KP_F1'] === true, 'KP_F1 仍是独立键码（未被 F1 覆盖）');
ok(FE.ALL_KEYCODES['F1'] === true && FE.ALL_KEYCODES['KP_F1'] === true, 'F1 与 KP_F1 并存不冲突');

/* ---- 3. 网格 col / colSpan 别名 ---- */
eq(vNew({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [{ col: 0, row: 0, ref: 'rime.a' }] }] } } }).errors, [],
  '网格 col 别名不再被误报为缺少 column');
eq(vNew({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [{ col: 0, row: 0, colSpan: 2, ref: 'rime.a' }] }] } } }).errors, [],
  '网格 colSpan 别名不被误报且跨距生效');
/* colSpan 真的参与占位：跨 2 列占两格，故 2 列 1 行无空洞警告 */
eq(vNew({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [{ col: 0, row: 0, colSpan: 2, ref: 'rime.a' }] }] } } }).warnings, [],
  'colSpan 别名参与占用计算（无空洞警告）');
/* col 别名参与重叠检测 */
ok(vNew({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [{ col: 0, row: 0, ref: 'rime.a' }, { column: 0, row: 0, ref: 'rime.b' }] }] } } }).errors.some(e => e.indexOf('重叠') >= 0),
  'col 与 column 混用时重叠仍被检出');
eq(vNew({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [{ type: 'grid', columns: 2, rows: 1, keys: [{ col: 5, row: 0, ref: 'rime.a' }] }] } } }).errors.some(e => e.indexOf('超出网格范围') >= 0), true,
  'col 别名参与越界检测');
/* 编译层也要认别名（渲染与区段编辑器消费编译产物） */
const gCompiled = FE.compileLayout(FE.normalizeProfile({ layouts: { default: { sections: [{ type: 'grid', columns: 3, rows: 1, keys: [{ col: 1, row: 0, colSpan: 2, ref: 'rime.a' }] }] } } }), 'default', {});
eq(gCompiled.sections[0].keys[0].column, 1, '编译层认 col 别名');
eq(gCompiled.sections[0].keys[0].columnSpan, 2, '编译层认 colSpan 别名');

/* ---- 4. hold 的 endAction / endActions ---- */
const holdEndA = lay({ ref: 'rime.a', hold: { action: { type: 'app', command: 'voice_start' }, endAction: { type: 'app', command: 'voice_stop' } } });
eq(vNew(holdEndA).errors, [], 'hold.endAction（单数）通过校验');
const holdEndAs = lay({ ref: 'rime.a', hold: { action: { type: 'app', command: 'voice_start' }, endActions: [{ type: 'app', command: 'voice_stop' }] } });
eq(vNew(holdEndAs).errors, [], 'hold.endActions（复数数组）通过校验');
const giEndAs = FE.gestureInfo(holdEndAs.layouts.default.sections[0].rows[0][0].hold, FE.NEUTRAL_STATUS, 0, FE.scopeFrom(FE.normalizeProfile(holdEndAs)));
eq(giEndAs.start, { type: 'app', command: 'voice_start' }, 'hold action 作为起始侧');
eq(giEndAs.end, [{ type: 'app', command: 'voice_stop' }], 'hold endActions 作为结束侧（数组保留）');
ok(FE.validateProfile(FE.normalizeProfile(lay({ ref: 'rime.a', hold: { endActions: 'oops' } }))).errors.some(e => e.indexOf('endActions') >= 0),
  'endActions 非数组被检出');
ok(FE.validateProfile(FE.normalizeProfile(lay({ ref: 'rime.a', hold: { endActions: [{ type: 'app', command: 'no_such_cmd' }] } }))).errors.some(e => e.indexOf('endActions[0]') >= 0),
  'endActions 内非法动作被检出并带下标定位');

/* ---- 5. 弹出菜单：schemas.default 必需 ---- */
const popNoDefault = FE.normalizePopupProfile({ type: 'foxy.popup-profile', schemas: { luna_pinyin: { q: { normal: ['a'] } } } });
ok(FE.validatePopupProfile(popNoDefault).errors.some(e => e.indexOf('default') >= 0),
  '缺少 schemas.default 被检出（新版 schema 要求必填）');
const popWithDefault = FE.normalizePopupProfile({ type: 'foxy.popup-profile', schemas: { default: { q: { normal: ['a'] } }, luna_pinyin: { q: { normal: ['b'] } } } });
eq(FE.validatePopupProfile(popWithDefault).errors, [], '含 default 的多 schema 通过校验');

/* ---- 6. 弹出菜单：裸数组简写 = normal ---- */
const popBare = FE.normalizePopupProfile({ type: 'foxy.popup-profile', schemas: { default: { q: ['a', 'b'] } } });
eq(FE.validatePopupProfile(popBare).errors, [], '裸数组简写通过校验');
eq(FE.popupCandidates(popBare, 'default', 'q', false), ['a', 'b'], '裸数组简写作为 normal 候选');
eq(FE.popupCandidates(popBare, 'default', 'q', true), ['a', 'b'], '裸数组简写时 shifted 回退到 normal');

/* ---- 7. 弹出菜单：只支持 normal / shifted ---- */
const popBadState = FE.normalizePopupProfile({ type: 'foxy.popup-profile', schemas: { default: { q: { weird: ['a'] } } } });
ok(FE.validatePopupProfile(popBadState).errors.some(e => e.indexOf('weird') >= 0),
  '非 normal/shifted 状态名被检出');
eq(FE.popupCandidates(popBadState, 'default', 'q', false), null, '非法状态名不产生候选');

/* ---- 8. keyType 未识别值按未设置处理（文档：treated as unset） ---- */
eq(vNew(lay({ ref: 'rime.a', keyType: 'BOGUS' })).errors, [], '未知 keyType 不报错（按未设置处理）');
eq(FE.KEY_TYPES.join(','), 'LETTER,FUNCTION,ACTION', 'keyType 取值集合与文档一致');
eq(FE.ICONS.join(','), 'backspace,shift,enter,return', '图标名集合与文档一致');

/* ================================================================
 * 文件夹导入：多文件包（definitions.json + layouts/ + popups/）
 * ================================================================ */
console.log('== 文件夹导入：多文件包识别 ==');

/* ---- 1. 文件类型判别 ---- */
eq(FE.classifyFoxyFile('{"type":"foxy.keyboard-layout","layouts":{}}', 'x.json').kind, 'layout', '显式 type 判为布局');
eq(FE.classifyFoxyFile('{"type":"foxy.popup-profile","schemas":{}}', 'x.json').kind, 'popup', '显式 type 判为弹出菜单');
eq(FE.classifyFoxyFile('{"type":"foxy.definitions","keys":{}}', 'x.json').kind, 'definitions', '显式 type 判为共享定义');
eq(FE.classifyFoxyFile('{"keys":{"a":{"ref":"rime.a"}}}', 'pkg/definitions.json').kind, 'definitions', '无 type 时按文件名 definitions.json 识别');
eq(FE.classifyFoxyFile('{"layouts":{"default":{"sections":[]}}}', 'pkg/layouts/foo.json').kind, 'layout', '无 type 时按 layouts/ 目录识别');
eq(FE.classifyFoxyFile('{"schemas":{"default":{}}}', 'pkg/popups/foo.json').kind, 'popup', '无 type 时按 popups/ 目录识别');
eq(FE.classifyFoxyFile('{ 坏 JSON', 'x.json').kind, 'unknown', '坏 JSON 归为无法识别');
ok(FE.classifyFoxyFile('{ 坏 JSON', 'x.json').error !== null, '无法识别时带出错误原因');

/* ---- 2. 共享定义合并（布局自身覆盖共享） ---- */
const sharedDefs = {
  type: 'foxy.definitions',
  keys: { 'qwerty.q': { ref: 'rime.q' }, 'nav.x': { ref: 'rime.1' } },
  actions: { 'act.a': { type: 'key', key: 'A' } },
  macros: { 'mac.a': [{ action: 'act.a' }] }
};
const thinLayout = {
  type: 'foxy.keyboard-layout',
  keys: {
    'local.k': { ref: 'qwerty.q' },
    'nav.x': { ref: 'rime.2', longPress: { popupKey: 'sym.a' } }
  },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'local.k' }]] }] } }
};
const mergedRes = FE.mergeDefinitions(thinLayout, sharedDefs);
eq(Object.keys(mergedRes.profile.keys).length, 3, '共享键并入后共 3 个键定义');
eq(mergedRes.profile.keys['nav.x'].ref, 'rime.2', '本地同名定义覆盖共享定义');
eq(mergedRes.report.overridden, ['keys.nav.x'], '覆盖项被记录');
eq(mergedRes.profile.layouts.default.sections[0].rows[0][0].ref, 'local.k', '原布局结构保持不变');
ok(!thinLayout.keys['local.k'].hasOwnProperty('x') && thinLayout.actions === undefined, '合并不改动入参');
eq(FE.validateProfile(mergedRes.profile).errors, [], '合并后可校验通过');
ok(FE.validateProfile(FE.normalizeProfile(thinLayout)).errors.some(e => e.indexOf('qwerty.q') >= 0),
  '对照：未合并时 qwerty.q 无法解析（这正是单文件导入报错的根源）');

/* ---- 3. popupKey 递归收集 与 弹出菜单文件匹配 ---- */
const layWithPopup = {
  keys: { 'k.a': { ref: 'rime.a', longPress: { popupKey: 'sym.a' } } },
  layouts: {
    default: {
      sections: [{ type: 'rows', rows: [[{ ref: 'k.a', override: { longPress: { popupKey: 'sym.b' } } }]] }]
    }
  }
};
eq(FE.collectPopupKeys(layWithPopup).sort(), ['sym.a', 'sym.b'], '递归收集 popupKey（含放置点 override）');
const popBoth = { type: 'foxy.popup-profile', schemas: { default: { 'sym.a': { normal: ['@'] }, 'sym.b': { normal: ['#'] } } } };
const mSame = FE.matchPopupFile(layWithPopup, [
  { name: 'other.json', path: 'p/other.json', data: popBoth, text: '' },
  { name: 'k.json', path: 'p/k.json', data: popBoth, text: '' }
], 'k.json');
eq(mSame.entry.name, 'k.json', '覆盖数并列时优先同名词弹出菜单');
eq(mSame.covered, 2, '覆盖数统计正确');
eq(mSame.missing, [], '无缺失 popupKey');
eq(FE.matchPopupFile({ keys: {}, layouts: {} }, [{ name: 'p.json', path: 'p.json', data: popBoth, text: '' }]), null,
  '布局未使用 popupKey 时不关联弹出菜单');

/* ---- 4. 文件夹导入计划 ---- */
const planE = FE.planFolderImport([
  { name: 'definitions.json', path: 'pkg/definitions.json', text: JSON.stringify(sharedDefs) },
  { name: 'a.json', path: 'pkg/layouts/a.json', text: JSON.stringify(thinLayout) },
  { name: 'p.json', path: 'pkg/popups/p.json', text: JSON.stringify(popBoth) },
  { name: 'readme.txt', path: 'pkg/readme.txt', text: 'not json' }
]);
eq(planE.summary, {
  layouts: 1, popups: 1, definitions: 1, definitionsProfiles: 1,
  toolbars: 0, themes: 0, symbols: 0, assets: 1, unknown: 0
}, '文件夹分类统计正确（非 JSON 归入资源，不再直接丢弃）');
eq(planE.assets[0].name, 'readme.txt', '非 JSON 文件被登记为资源');
eq(planE.layouts[0].name, 'a.json', '布局文件被识别');
ok(planE.definitions !== null, 'definitions.json 被识别');
const builtE = FE.buildProfileFromPlan(planE, planE.layouts[0].path);
eq(FE.validateProfile(builtE.profile).errors, [], 'buildProfileFromPlan 产出可校验通过的 profile');
eq(builtE.popupMatch.entry.name, 'p.json', '自动关联到弹出菜单文件');
ok(FE.planFolderImport([{ name: 'x.json', path: 'x.json', text: '{}' }]).errors.length > 0, '无布局文件时报错');

/* ---- 4b. 工具栏文件、共享定义 profile 与非 JSON 资源（2026-11-16 skill） ---- */
const tbDoc = {
  type: 'foxy.toolbar', version: 1,
  toolbars: { main: ['schema', '编辑', 'custom_13'], expanded: [] },
  buttons: {
    schema: { id: 'schema', label: '方案', icon: '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><path d="M1 1h10v10H1z"/></svg>' },
    '编辑': { id: '编辑', label: '编辑', icon: 'svg:<svg xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/></svg>' },
    custom_13: { id: 'custom_13', label: '右' }
  },
  containers: {}
};
eq(FE.classifyFoxyFile(JSON.stringify(tbDoc), 'toolbars/default.json').kind, 'toolbar', 'foxy.toolbar 被识别为工具栏文件');
eq(FE.classifyFoxyFile(JSON.stringify({ type: 'foxy.keyboard-theme' }), 'themes/dark.json').kind, 'theme', 'foxy.keyboard-theme 被识别为主题文件');
eq(FE.classifyFoxyFile(JSON.stringify({ toolbars: { main: [] } }), 'toolbars/legacy.json').kind, 'toolbar', '无 type 但放在 toolbars/ 目录也认作工具栏');
const defsA = { type: 'foxy.definitions', icons: { 'my.a': 'svg:<svg/>' } };
const defsB = { type: 'foxy.definitions', icons: { 'my.b': 'svg:<svg/>' } };
const planT = FE.planFolderImport([
  { name: 'a.json', path: 'pkg/layouts/a.json', text: JSON.stringify(thinLayout) },
  { name: 'default.json', path: 'pkg/definitions/default.json', text: JSON.stringify(defsA) },
  { name: 'alt.json', path: 'pkg/definitions/alt.json', text: JSON.stringify(defsB) },
  { name: 'default.json', path: 'pkg/toolbars/default.json', text: JSON.stringify(tbDoc) },
  { name: '字体图标.otf', path: 'pkg/字体图标.otf', text: null },
  { name: '字体图标.jpg', path: 'pkg/字体图标.jpg', text: null }
]);
eq(planT.summary.toolbars, 1, '工具栏文件进计划');
eq(planT.summary.definitionsProfiles, 2, '两份共享定义各算一个 profile');
eq(planT.definitions.path, 'pkg/definitions/default.json', '多份共享定义默认取 default.json');
eq(planT.summary.assets, 2, '字体与图片记为资源');
eq(planT.summary.unknown, 0, '工具栏与资源都不再算无法识别');
const altBuilt = FE.buildProfileFromPlan(planT, 'pkg/layouts/a.json', 'pkg/definitions/alt.json');
eq(altBuilt.definitions.path, 'pkg/definitions/alt.json', 'buildProfileFromPlan 按指定 profile 取共享定义');
ok(altBuilt.profile.icons['my.b'] != null, '选中的共享定义图标被合并');
const tbModel = FE.toolbarModelFromFile(tbDoc);
eq(tbModel.config.main, ['schema', '编辑', 'custom_13'], '工具栏按钮表按原顺序读出');
eq(Object.keys(tbModel.icons).length, 2, '有图标的按钮进 icons');
eq(tbModel.labels['custom_13'], '右', 'label 表包含非内置按钮');
eq(tbModel.unknownIds, ['编辑', 'custom_13'], '非内置按钮 id 单独列出');
eq(FE.toolbarModelFromFile({ type: 'foxy.toolbar', toolbars: { main: [], expanded: [] } }).config, { main: [], expanded: [] }, '显式空按钮表保留为空，不回落内置按钮');
eq(FE.toolbarModelFromFile({ type: 'foxy.toolbar' }).config, {main:[],expanded:[]}, '声明类型的空工具栏可载入而不凭空写入顺序');
/* 裸 <svg> 载荷：App 端容错（f52.java 先找前缀、没有就原样返回），编辑器只警告不报错 */
const bareV = FE.validateProfile({
  icons: { 'my.分词': '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h4v4H0z"/></svg>' },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ label: 'a', tap: { type: 'text', text: 'a' } }]] }] } }
});
eq(bareV.errors, [], '裸 svg 载荷不再判为错误');
ok(bareV.warnings.some(function (w) { return String(w).indexOf('没有 svg:/xml: 前缀') >= 0; }), '裸 svg 载荷给一条补前缀的警告');
ok(FE.isBareIconMarkup('<?xml version="1.0"?><svg/>') && FE.isBareIconMarkup('  <svg/>'), 'isBareIconMarkup 认裸 <svg> 与 <?xml>');
ok(!FE.isBareIconMarkup('foxy.heart') && !FE.isBareIconMarkup('svg:<svg/>'), 'isBareIconMarkup 不把图标名与前缀载荷当裸标记');

/* ---- 4c. 2026-11-16 skill：modifierStates、remove 掩码、宏按键引用、内边距与插件命令 ---- */
/* 1. modifierStates：状态判定与外观覆盖（只改 icon / label，不改手势动作） */
const msKey = {
  modifier: 'SHIFT', icon: 'shift', label: '⇧',
  modifierStates: { off: { label: 'S' }, oneshot: { icon: 'my.on' }, locked: { icon: null, label: '⇪' } }
};
eq(FE.modifierStateOf(msKey, { shift: false }), 'off', '未激活时取 off 槽');
eq(FE.modifierStateOf(msKey, { modifiers: { SHIFT: true } }), 'oneshot', '激活时取 oneshot 槽');
eq(FE.modifierStateOf(msKey, { modifiers: { SHIFT: true }, modifierLocks: { SHIFT: true } }), 'locked', '锁定时取 locked 槽');
eq(FE.modifierStateOf({ modifier: 'SHIFT' }, { shift: true }), null, '没有 modifierStates 时不套用状态外观');
eq(FE.modifierStateOf({ modifierStates: { off: { label: 'x' } } }, { shift: false }), null, '没有 modifier 的键不使用状态外观');
eq(FE.modifierStateAppearance(msKey, { shift: false }), { state: 'off', label: 'S' }, 'off 槽只覆盖 label');
eq(FE.modifierStateAppearance(msKey, { shift: true }), { state: 'oneshot', icon: 'my.on' }, 'oneshot 槽覆盖 icon');
eq(FE.modifierStateAppearance(msKey, { shift: true, modifierLocks: { SHIFT: true } }), { state: 'locked', icon: null, label: '⇪' }, 'locked 槽 icon:null 保留 null，label 覆盖');
eq(FE.modifierStateAppearance({ modifier: 'SHIFT', modifierStates: { oneshot: null } }, { shift: true }), null, '槽为 null 时不覆盖（清空继承）');
eq(FE.modifierStateAppearance({ modifier: 'SHIFT', modifierStates: { oneshot: {} } }, { shift: true }), null, '空槽不覆盖');
/* 编译层：状态外观在变体与 override 之后生效 */
const msProfile = {
  keys: { 'k.shift': msKey },
  icons: { 'my.on': 'svg:<svg xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/></svg>' },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.shift' }]] }] } }
};
const msComp = FE.compileLayout(msProfile, 'default', { status: { composing: false, ascii_mode: false, disabled: false } });
eq(msComp.sections[0].rows[0].keys[0].stateLabel, 'S', '未激活时键面用 off 槽的 label');
eq(msComp.sections[0].rows[0].keys[0].icon, 'shift', '未激活且槽没给 icon 时保留原图标');
const msCompOn = FE.compileLayout(msProfile, 'default', { status: { modifiers: { SHIFT: true } } });
eq(msCompOn.sections[0].rows[0].keys[0].icon, 'my.on', '激活时键面换成 oneshot 槽的图标');
eq(msCompOn.sections[0].rows[0].keys[0].stateLabel, undefined, 'oneshot 槽没给 label 时不覆盖标签');
const msCompLock = FE.compileLayout(msProfile, 'default', { status: { modifiers: { SHIFT: true }, modifierLocks: { SHIFT: true } } });
eq(msCompLock.sections[0].rows[0].keys[0].icon, null, 'locked 槽 icon:null 时不画图标');
eq(msCompLock.sections[0].rows[0].keys[0].stateLabel, '⇪', 'locked 槽的 label 覆盖键面文字');

/* 2. 变体抑制 remove:true：屏蔽同结构的继承变体，不删除键 */
const maskProfile = {
  keys: {
    'k.base': {
      label: 'a', tap: { type: 'text', text: 'a' },
      variants: [
        { when: { rime: { composing: true } }, label: '组合' },
        { when: { rime: { ascii_mode: true } }, label: '西文' }
      ]
    }
  },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.base' }]] }] } }
};
const maskScope = { keys: maskProfile.keys };
const composingStatus = { composing: true, ascii_mode: false, disabled: false };
eq(FE.evalPlacement({ ref: 'k.base' }, composingStatus, maskScope).eff.label, '组合', '未加掩码时继承变体生效');
const maskV = [{ when: { rime: { composing: true } }, remove: true }];
const maskedEff = FE.evalPlacement({ ref: 'k.base', variants: maskV }, composingStatus, maskScope).eff;
eq(maskedEff.label, 'a', 'remove:true 屏蔽同结构的继承变体');
eq('remove' in maskedEff, false, 'remove 不会 merge 进解析结果');
eq(FE.evalPlacement({ ref: 'k.base', variants: maskV }, { composing: false, ascii_mode: true, disabled: false }, maskScope).eff.label, '西文',
  '掩码只屏蔽同结构的那一条，其它变体照常生效');
eq(FE.evalPlacement({ ref: 'k.base', override: { variants: maskV } }, composingStatus, maskScope).eff.label, 'a',
  '掩码写在 override.variants 里同样生效');
eq(FE.structKeyOf({ a: 1, b: 2 }), FE.structKeyOf({ b: 2, a: 1 }), '结构键与键序无关');
ok(FE.structKeyOf({ rime: { composing: true } }) !== FE.structKeyOf({ rime: { ascii_mode: true } }), '不同条件的结构键不同');
ok(FE.isVariantMask({ when: { rime: { composing: true } } }), 'legacy「仅条件」写法也识别为掩码');
ok(!FE.isVariantMask({ when: { rime: { composing: true } }, label: 'x' }), '带外观字段的不是掩码');
ok(!FE.isVariantMask({ when: { rime: { composing: true } }, remove: false }), 'remove:false 不是掩码');
eq(FE.collectVariantMasks([maskV]).hasOwnProperty(FE.structKeyOf({ rime: { composing: true } })), true, '掩码按结构键收集');

/* 3. 掩码与状态外观的校验 */
const maskInDef = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' }, variants: maskV } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
ok(maskInDef.errors.some(function (m) { return String(m).indexOf('remove 只能用在布局里的按键上') >= 0; }), '按键定义里的 remove 被拒绝');
const maskBad = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' } } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a', variants: [{ remove: true, label: 'x' }] }]] }] } }
});
ok(maskBad.errors.some(function (m) { return String(m).indexOf('必须同时给出 when 条件') >= 0; }), 'remove:true 缺 when 报错');
const maskExtra = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' } } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a', variants: [{ when: { rime: { composing: true } }, remove: true, label: 'x' }] }]] }] } }
});
ok(maskExtra.errors.some(function (m) { return String(m).indexOf('只能包含 when 与 remove') >= 0; }), '掩码带多余字段报错');
const msBad = vNew({
  keys: {
    'k.shift': {
      modifier: 'SHIFT', tap: { type: 'modifier', modifier: 'SHIFT', state: 'ONESHOT' },
      modifierStates: { bogus: { label: 'x' }, oneshot: { icon: 'no.such.icon' } }
    }
  },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.shift' }]] }] } }
});
ok(msBad.errors.some(function (m) { return String(m).indexOf('不是有效的状态槽') >= 0; }), '未知状态槽报错');
/* 未定义图标只提示不报错：SKILL.md 规定未知名字「不渲染图标」，App 照常加载；
 * 主题包的布局常把图标放在同级 definitions/default.json 里（蓝狐狸），单开布局时本就缺映射。 */
ok(msBad.warnings.some(function (m) { return String(m).indexOf('引用了未定义的图标') >= 0; }), '状态图标引用未定义图标只给警告');
ok(!msBad.errors.some(function (m) { return String(m).indexOf('引用了未定义的图标') >= 0; }), '未定义图标不再算错误（不影响保存/导出）');
const msWarnP = vNew({
  keys: { 'k.plain': { tap: { type: 'text', text: 'a' }, modifierStates: { off: { label: 'x' } } } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.plain' }]] }] } }
});
ok(msWarnP.warnings.some(function (m) { return String(m).indexOf('只对带 modifier 的键生效') >= 0; }), '没有 modifier 的键写 modifierStates 只给警告');
/* 键定义上的 icon 与布局按键上的 icon 走同一条解析链：未定义只是警告，
 * 因为主题包的布局常把 my.* 图标放在同级 definitions/default.json 里（蓝狐狸）。 */
const kdIcon = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' }, icon: 'my.转换' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
ok(kdIcon.warnings.some(function (m) { return String(m).indexOf('按键定义 “k.a”.icon 引用了未定义的图标') >= 0; }), '键定义里的未定义图标给警告');
ok(!kdIcon.errors.some(function (m) { return String(m).indexOf('未定义的图标') >= 0; }), '键定义里的未定义图标不算错误');
const kdIconOk = vNew({
  icons: { 'my.转换': 'svg:<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h8v8H0z"/></svg>' },
  keys: { 'k.a': { tap: { type: 'text', text: 'a' }, icon: 'my.转换' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
ok(!kdIconOk.warnings.some(function (m) { return String(m).indexOf('未定义的图标') >= 0; }), '图标在 profile.icons 里定义后不再警告');
const placeIcon = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' } } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a', icon: 'my.分词' }]] }] } }
});
ok(placeIcon.warnings.some(function (m) { return String(m).indexOf("icon 引用了未定义的图标") >= 0; }), '布局按键上的未定义图标给警告');
const kdIconBad = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' }, icon: '' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
ok(kdIconBad.warnings.some(function (m) { return String(m).indexOf('不能是空字符串') >= 0; }), '键定义 icon 为空串给警告');
eq(vNew({
  keys: {
    'k.shift': {
      modifier: 'SHIFT', icon: 'shift',
      tap: { type: 'modifier', modifier: 'SHIFT', state: 'ONESHOT' },
      modifierStates: { off: { label: 'S' }, oneshot: { icon: 'shift' }, locked: { icon: null, label: '⇪' } }
    }
  },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.shift' }]] }] } }
}).errors, [], '合法的 modifierStates 通过校验');

/* 4. 新增 app 命令与 js.<appId> 插件命令 */
['keyboard_layout', 'layout_profile', 'layout_picker'].forEach(function (c) {
  ok(FE.APP_COMMANDS.some(function (x) { return x[0] === c; }), '新增 app 命令 ' + c);
});
['paste', 'copy', 'cut', 'select_all'].forEach(function (c) {
  eq(vNew(lay({ ref: 'rime.a', longPress: { action: { type: 'app', command: c } } })).errors, [], '直接 app 命令 ' + c + ' 可用');
});
ok(FE.isPluginAppCommand('js.rewrite') && FE.isPluginAppCommand('js.my_app'), 'js.<appId> 识别为插件命令');
ok(!FE.isPluginAppCommand('js.') && !FE.isPluginAppCommand('foxy.copy'), 'js. 后必须跟 appId');
eq(vNew(lay({ ref: 'rime.a', longPress: { action: { type: 'app', command: 'js.rewrite' } } })).errors, [], '插件 app 命令不被判为非法');
ok(vNew(lay({ ref: 'rime.a', longPress: { action: { type: 'app', command: 'js.' } } })).errors.length > 0, '不完整的插件命令仍报错');

/* 5. 命名布局 override 的内边距（整数 dp 0–150） */
const padOk = vNew({
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ label: 'a', tap: { type: 'text', text: 'a' } }]] }],
    override: { sidePaddingDp: 12, sidePaddingLandscapeDp: 0, bottomPaddingDp: 150, bottomPaddingLandscapeDp: 40 } } }
});
eq(padOk.errors, [], '布局内边距 0–150 的整数通过校验');
const padBad = vNew({
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ label: 'a', tap: { type: 'text', text: 'a' } }]] }],
    override: { sidePaddingDp: 200, bottomPaddingDp: 12.5 } } }
});
eq(padBad.errors.length, 2, '越界与非整数内边距各报一条错误');
ok(padBad.errors.every(function (m) { return String(m).indexOf('必须是 0–150 的整数 dp') >= 0; }), '内边距错误文案可读');

/* 6. 宏步骤 { ref } 直接引用按键定义 */
const mkDraft = FE.macroStepToDraft({ ref: 'rime.a' });
eq(mkDraft.form, 'keyref', '宏步骤 {ref} 识别为按键引用形态');
eq(mkDraft.spec, { ref: 'rime.a' }, '按键引用形态把 ref 交给动作编辑器');
eq(FE.macroValueToStep('rime.a', 'keyref'), { ref: 'rime.a' }, '按键引用形态回写为 {ref}');
eq(FE.describeMacroStep({ ref: 'rime.a' }), '按键 rime.a', '按键引用步骤的摘要');
const mkBadP = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' } } },
  macros: { loop: [{ ref: 'no.such.key' }] },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
ok(mkBadP.errors.some(function (m) { return String(m).indexOf('引用的按键不存在') >= 0; }), '宏步骤引用不存在的按键报错');
const mkOkP = vNew({
  keys: { 'k.a': { tap: { type: 'text', text: 'a' } } },
  macros: { pair: [{ ref: 'k.a' }, { ref: 'k.a' }] },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.a' }]] }] } }
});
eq(mkOkP.errors, [], '宏步骤引用已有按键通过校验');



/* ---- 5. 导出还原：把未改动的共享定义剥回 definitions.json ---- */
const splitRes = FE.splitProfileForExport(builtE.profile, sharedDefs);
ok(splitRes.split.stripped.indexOf('keys.qwerty.q') >= 0, '未改动的共享键被剥离');
ok(splitRes.split.kept.indexOf('keys.local.k') >= 0, '布局自有定义保留在布局文件里');
ok(splitRes.split.kept.indexOf('keys.nav.x') >= 0, '本地改动过的定义保留（否则引用会断）');
eq(splitRes.layout.keys['qwerty.q'], undefined, '剥离后布局不再含共享键');
eq(FE.validateProfile(FE.mergeDefinitions(splitRes.layout, sharedDefs).profile).errors, [],
  '剥离后重新合并仍可校验通过（导出往返一致）');
ok(FE.serializeDefinitions(sharedDefs).indexOf('"type": "foxy.definitions"') >= 0, '导出的 definitions 带正确 type');

/* ---- 6. 真实工作区多文件包（布局/简易）：目录不属于 foxy-editor 仓库，存在才测 ---- */
const wsPkgDir = path.join(__dirname, '..', '..', '布局', '简易');
if (fs.existsSync(wsPkgDir)) {
  const walked = [];
  (function walk(d, prefix) {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p, prefix + '/' + ent.name);
      else if (/\.json$/i.test(ent.name)) {
        walked.push({ name: ent.name, path: '简易' + prefix + '/' + ent.name, text: fs.readFileSync(p, 'utf8') });
      }
    }
  })(wsPkgDir, '');
  const wsPlan = FE.planFolderImport(walked);
  eq(wsPlan.summary, { layouts: 2, popups: 2, definitions: 1, unknown: 0 }, '真实包 简易/ 分类正确');
  const wsBuilt = FE.buildProfileFromPlan(wsPlan, wsPlan.layouts.find(l => l.name === 'simple.json').path);
  eq(FE.validateProfile(wsBuilt.profile).errors, [], '真实包 简易/simple.json 合并后校验 0 错误');
  ok(wsBuilt.report.keys.length > 100, '真实包并入大量共享键（' + wsBuilt.report.keys.length + ' 个）');
  eq(wsBuilt.popupMatch.covered, wsBuilt.popupMatch.total, '真实包弹出菜单覆盖全部 popupKey');
  const leftBuilt = FE.buildProfileFromPlan(wsPlan, wsPlan.layouts.find(l => l.name === 'simple_left.json').path);
  eq(leftBuilt.popupMatch.entry.name, 'simple_left.json', '真实包左手版关联到同名弹出菜单');
  console.log('  （已用真实 布局/简易 多文件包验证：单文件导入 16211 错 → 合并后 0 错）');
} else {
  console.log('  （跳过：工作区 布局/简易 目录不存在）');
}

/* ================================================================
 * 动作与宏：把「一步就是一个 action」抽象到底的纯逻辑
 * 宏步骤 = 一个 actionExpression（字符串=引用动作名 / 对象=内联动作），
 * 编辑器不再另造「步骤类型」层；这里锁住往返稳定与只读兜底。
 * ================================================================ */
console.log('== 宏步骤 = 一个动作表达式 ==');

/* ---- 步骤 → 草稿：三种写法各自识别，且记住原写法 ---- */
const dStr = FE.macroStepToDraft('word.left');
eq(dStr.spec, 'word.left', '裸字符串步骤识别为引用');
eq(dStr.form, 'bare', '裸字符串写法被记住（往返不改写）');
ok(!dStr.readonly, '裸字符串可编辑');

const dWrap = FE.macroStepToDraft({ action: 'word.left' });
eq(dWrap.spec, 'word.left', '{action:名} 步骤识别为引用');
eq(dWrap.form, 'wrapped', '{action:名} 写法被记住');

const dInline = FE.macroStepToDraft({ type: 'key', key: 'BACKSPACE' });
eq(dInline.form, 'inline', '内联动作对象识别为 inline');
eq(dInline.spec.type, 'key', '内联动作原样交给动作编辑器');

const dNested = FE.macroStepToDraft({ action: { type: 'key', key: 'A' }, note: 'x' });
eq(dNested.form, 'inline', '{action:对象} 归一为内联动作（丢掉外层包装）');
eq(dNested.spec.type, 'key', '{action:对象} 取内层动作');

/* ---- 控件覆盖不到的写法：只读 + 给原因，绝不静默改写 ---- */
const dMacroCall = FE.macroStepToDraft({ macro: 'other' });
eq(dMacroCall.readonly, true, '{macro:名} 标记为只读（禁止嵌套宏）');
ok(dMacroCall.reason.indexOf('嵌套宏') >= 0, '只读原因说明嵌套宏会被丢弃');
eq(dMacroCall.raw, { macro: 'other' }, '只读项保留原始 JSON 供逃生口');
ok(FE.macroStepToDraft({ actions: [{ type: 'key', key: 'A' }] }).readonly, 'actions 数组写法归为只读');
ok(FE.macroStepToDraft(123).readonly, '非对象非字符串归为只读');
ok(FE.macroStepToDraft({}).readonly, '空对象归为只读（无法识别）');

/* ---- 草稿值 → 步骤：往返稳定 ---- */
eq(FE.macroValueToStep('a', 'bare'), 'a', '裸字符串改写后仍是裸字符串');
eq(FE.macroValueToStep('a', 'wrapped'), { action: 'a' }, 'wrapped 写法改写后仍是 {action:名}');
eq(FE.macroValueToStep({ type: 'key', key: 'A' }, 'inline'), { type: 'key', key: 'A' }, '内联动作原样写回');
eq(FE.macroValueToStep(null, 'bare'), null, '空值视为无效步骤');
eq(FE.macroValueToStep('', 'bare'), null, '空字符串视为无效步骤');

/* ---- 摘要 ---- */
eq(FE.describeMacroStep('word.left'), '引用 word.left', '引用步骤摘要');
eq(FE.describeMacroStep({ type: 'key', key: 'BACKSPACE' }), 'BACKSPACE', '内联步骤摘要走 actionDisplay');
ok(FE.describeMacroStep({ macro: 'm' }).indexOf('宏调用') >= 0, '嵌套宏摘要标出警告');
eq(FE.describeMacroSteps([]), '（空宏）', '空宏摘要');
eq(FE.describeMacroSteps(['a', 'b']), '引用 a → 引用 b', '两步摘要用箭头连接');
ok(FE.describeMacroSteps(['a', 'b', 'c', 'd']).indexOf('共 4 步') >= 0, '超过三步给出总步数');

/* ---- 重排（拖动与 ▲▼ 共用的数据层） ---- */
const mv = ['a', 'b', 'c'];
ok(FE.moveMacroStep(mv, 0, 2) === true, '重排返回 true');
eq(mv, ['b', 'c', 'a'], '把第 1 步移到末位');
ok(FE.moveMacroStep(mv, 1, 1) === false, '原地不动返回 false');
ok(FE.moveMacroStep(mv, 9, 0) === false, '越界的 from 返回 false');
const mvClamp = ['a', 'b'];
FE.moveMacroStep(mvClamp, 0, 99);
eq(mvClamp, ['b', 'a'], 'to 越界被夹到末位');
const mvNeg = ['a', 'b'];
FE.moveMacroStep(mvNeg, 1, -5);
eq(mvNeg, ['b', 'a'], 'to 为负数被夹到首位');
ok(FE.moveMacroStep(null, 0, 1) === false, '非数组输入安全返回 false');

/* ---- 动作编辑器支持「引用动作名」形态（宏步骤复用的正是它） ---- */
console.log('== 动作编辑器：引用 / 内联 / 上下文裁剪 ==');
/* 纯逻辑层验证：动作编辑器本身需要 DOM，这里用无 DOM 时的降级行为确认 API 存在；
 * 交互细节（类型下拉、写回 profile）由 test-ui.js 覆盖。 */
ok(typeof FE.macroStepToDraft === 'function', '宏步骤抽象已导出');
ok(typeof FE.macroValueToStep === 'function', '步骤回写函数已导出');
ok(FE.MACRO_STEP_KINDS === undefined, '旧的「步骤类型」二选一常量已移除（改由动作编辑器承载）');

/* ================================================================
 * 引用索引（「使用数」按钮与跳转的数据来源）
 * 纯逻辑，无 DOM：UI 段在 Node 下会提前 return，所以这些必须待在纯逻辑段。
 * ================================================================ */
console.log('== 引用索引：使用数与穿透解析 ==');

const riProfile = {
  type: 'foxy.keyboard-layout',
  keys: { 'k.a': { ref: 'rime.a' }, 'k.chain': { ref: 'k.a' } },
  actions: { a1: { type: 'key', key: 'BACKSPACE' }, a2: { type: 'key', key: 'LEFT' } },
  macros: { m1: [{ action: 'a1' }] },
  layouts: {
    default: {
      sections: [{ type: 'rows', rows: [[
        { ref: 'k.a', tap: { macro: 'm1' } },
        { ref: 'k.chain' }
      ]] }]
    },
    numpad: { sections: [{ type: 'grid', columns: 1, rows: 1, keys: [{ column: 0, row: 0, ref: 'k.a' }] }] }
  }
};
const riPopup = {
  type: 'foxy.popup-profile',
  schemas: { default: { q: { normal: [{ ref: 'k.a' }, { action: 'a2' }], shifted: [{ ref: 'k.chain' }] } } }
};
const riIdx = FE.buildRefIndex(riProfile, riPopup);

/* ---- 直接引用 + 穿透：按键定义 ---- */
const useKa = FE.usageOf(riIdx, 'key', 'k.a');
/* 直接 4 处：default 按键、numpad 网格键、弹出菜单候选、按键定义 k.chain 的 ref。
 * 另有 2 处来自穿透（k.chain 引用了 k.a，而 k.chain 被 default 键2 与弹出菜单
 * shifted 候选使用）—— 所以 6 才是对的，别按"肉眼数直接引用"去改这个数。 */
eq(useKa.count, 6, 'k.a 共 6 处（4 直接 + 2 由 k.chain 穿透）');
const kaLocated = useKa.items.filter(i => i.loc);
ok(kaLocated.length >= 3, '多数引用带可跳转坐标（' + kaLocated.length + ' 处）');
/* 定义内部的引用必须**带定义坐标**，弹窗才能给它「跳转」按钮。
 * 早期传 null 让「按键定义 k.chain」退化成不可点的只读行（用户点不动 = 缺陷），
 * 别改回 null。 */
eq(useKa.items.filter(i => !i.loc).length, 0, 'k.a 的引用全部可跳转（无只读条目）');
const kaDefItem = useKa.items.find(i => i.loc && i.loc.defKind === 'key' && i.loc.defName === 'k.chain');
ok(!!kaDefItem, '按键定义内部的引用带定义坐标（defKind/defName）');
eq(kaDefItem.label.indexOf('按键定义'), 0, '该条目文案仍标明来自按键定义');
eq(kaLocated.filter(i => i.loc.layout === 'numpad').length, 1, '含 numpad 网格键引用');
const kaRow = kaLocated.find(i => i.loc.layout === 'default' && i.loc.rowIndex != null);
eq(kaRow.loc.rowIndex, 0, '行内按键坐标含 rowIndex');
const useGrid = kaLocated.find(i => i.loc.layout === 'numpad');
eq(useGrid.loc.rowIndex, null, '网格键 rowIndex 为 null');
eq(useGrid.loc.group, 'grid', '网格键带 group=grid');
eq(FE.usageOf(riIdx, 'key', '不存在的键').count, 0, '未引用的名字计数为 0');

/* ---- 弹出菜单候选：可跳到弹出菜单页 ---- */
const popItem = kaLocated.find(i => i.loc.popupKey);
eq(popItem.loc.popupKey, 'q', '弹出菜单引用带 popupKey（供跳转）');
ok(!popItem.loc.layout, '弹出菜单引用没有布局坐标');

/* ---- 穿透解析：动作被宏用、宏被布局用 → 动作也应追到布局 ---- */
const useA1 = FE.usageOf(riIdx, 'action', 'a1');
ok(useA1.count >= 2, 'a1 既被宏步骤直接引用，也穿透到布局按键');
const a1MacroStep = useA1.items.find(i => i.loc && i.loc.defKind === 'macro' && i.loc.defName === 'm1');
ok(!!a1MacroStep, '宏步骤引用带定义坐标（可跳到该宏）');
const indirect = useA1.items.find(i => i.loc && i.loc.layout === 'default');
ok(!!indirect, 'a1 穿透到布局按键（可跳转）');
ok(indirect.via && indirect.via.join('').indexOf('宏 m1') >= 0, '穿透项标出经由链「宏 m1」');

/* ---- 穿透解析：按键定义链 ---- */
const useRimeA = FE.usageOf(riIdx, 'key', 'rime.a');
ok(useRimeA.items.some(i => i.loc && i.loc.defKind === 'key' && i.loc.defName === 'k.a'
  && i.label.indexOf('按键定义 k.a') >= 0), 'rime.a 被按键定义直接引用（带定义坐标）');
ok(useRimeA.items.some(i => i.loc && i.loc.layout === 'default'),
  'rime.a 穿透按键定义链追到布局按键');
ok(useRimeA.count < 60, '穿透有上限，条目数不会爆炸（实际 ' + useRimeA.count + '）');

/* ---- 穿透解析：弹出菜单里的动作名 ---- */
eq(FE.usageOf(riIdx, 'action', 'a2').count, 1, 'a2 仅被弹出菜单候选引用');
ok(!!FE.usageOf(riIdx, 'action', 'a2').items[0].loc.popupKey, '该引用可跳到弹出菜单');

/* ---- 引用环不会死循环 ---- */
const cyc = FE.buildRefIndex({
  actions: { x: { action: 'y' }, y: { action: 'x' } },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', tap: { action: 'x' } }]] }] } }
}, null);
ok(FE.usageOf(cyc, 'action', 'y').count < 60, '互相引用的动作不会无限膨胀');
ok(FE.usageOf(cyc, 'action', 'y').items.some(i => i.loc), '环中的动作仍能追到布局坐标');

/* ---- 空/异常输入安全 ---- */
eq(FE.buildRefIndex(null, null), { key: {}, action: {}, macro: {}, icons: {} }, '空输入返回空索引');
eq(FE.buildRefIndex({}, undefined).key, {}, '缺 popupProfile 不报错');

/* ================================================================
 * 「引用」查询（outgoingRefsOf）—— 按键定义用到了哪些动作与宏
 * 与 buildRefIndex（「被谁引用」）正好反向。用户要求：按键定义页的
 * 「使用」弹窗里要能看到自己引用的动作/宏条目，并可点击跳转。
 * ================================================================ */
console.log('== 引用查询：某条定义用到了哪些动作与宏 ==');
const ogProfile = {
  type: 'foxy.keyboard-layout',
  keys: {
    'k.plain': { ref: 'rime.a' },
    'k.usesA': { ref: 'rime.b', tap: { action: 'a1' }, longPress: { macro: 'm1' } },
    'k.swiper': { ref: 'rime.c', swipe: { up: { action: 'a2' } }, hold: { start: { action: 'a1' } } },
    'k.variant': { ref: 'rime.d', variants: [{ when: { rime: { composing: true } }, tap: { action: 'a2' } }] }
  },
  actions: { a1: { type: 'key', key: 'BACKSPACE' }, a2: { type: 'key', key: 'LEFT' } },
  macros: { m1: [{ action: 'a1' }] },
  layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'k.plain' }]] }] } }
};
eq(FE.outgoingRefsOf(ogProfile, 'key', 'k.plain'), [], '只 ref 内置键的定义没有外向引用');
/* 基础 ref 本身不进「引用」一节：它在条目上已以 `ref: xxx` badge 显示，
 * 且常指向内置键（不是「动作与宏」页的条目）。 */
ok(FE.outgoingRefsOf(ogProfile, 'key', 'k.usesA').every(o => o.name !== 'rime.b'),
  '基础 ref 不计入外向引用（避免与 badge 重复）');
const ogA = FE.outgoingRefsOf(ogProfile, 'key', 'k.usesA');
eq(ogA.map(o => o.kind + ':' + o.name), ['action:a1', 'macro:m1'], '手势里的动作名与宏名都被收集');
eq(ogA.find(o => o.name === 'a1').where, 'tap', '标出出现位置 tap');
eq(ogA.find(o => o.name === 'm1').where, 'longPress', '标出出现位置 longPress');
/* 同一目标只留一条（tap 与 hold 都引用 a1 时不该列两遍） */
const ogSw = FE.outgoingRefsOf(ogProfile, 'key', 'k.swiper');
eq(ogSw.filter(o => o.name === 'a1').length, 1, '同一目标去重（hold 与 tap 都引用 a1）');
ok(ogSw.some(o => o.where === 'swipe.up'), '标出 swipe 方向');
ok(ogSw.some(o => o.where === 'hold · start'), '标出 hold 的侧别');
ok(FE.outgoingRefsOf(ogProfile, 'key', 'k.variant').some(o => o.name === 'a2'),
  '变体里的动作引用也被收集');
eq(FE.outgoingRefsOf(ogProfile, 'macro', 'm1').map(o => o.kind + ':' + o.name), ['action:a1'],
  '宏的步骤引用也能查（供动作与宏页复用）');
eq(FE.outgoingRefsOf(ogProfile, 'action', 'a1'), [], '普通动作没有外向引用');
eq(FE.outgoingRefsOf(ogProfile, 'key', '不存在的键'), [], '名字不存在时返回空数组不抛错');
eq(FE.outgoingRefsOf(null, 'key', 'k.plain'), [], 'profile 为空安全返回');
/* 悬空引用仍要列出来（弹窗要标「不存在」），不能因目标缺失而丢掉 */
ok(FE.outgoingRefsOf({ keys: { k: { tap: { action: 'ghost' } } } }, 'key', 'k')
  .some(o => o.name === 'ghost'), '悬空引用照样列出（由调用方标「不存在」）');

/* ================================================================
 * 未保存改动的守卫（弹框关闭前确认）
 * 历史 bug：点遮罩/Esc 直接关闭，用户辛苦改的内容静默丢弃。
 * ================================================================ */
console.log('== 未保存改动的守卫 ==');
/* stableJson：与键序无关。重建表单会重排键序，若直接用 JSON.stringify，
 * 「没改」也会被判成「改了」→ 用户被白弹确认框。 */
eq(FE.stableJson({ a: 1, b: 2 }), FE.stableJson({ b: 2, a: 1 }), '键序不同视为相等');
ok(FE.stableJson({ a: 1 }) !== FE.stableJson({ a: 2 }), '值不同视为不等');
ok(FE.stableJson({ x: undefined }) !== FE.stableJson({ x: null }),
  'undefined（继承）与 null（显式清除）必须可区分');
eq(FE.stableJson({ x: undefined }), FE.stableJson({ x: undefined }), 'undefined 可稳定比较');
eq(FE.stableJson({ a: [{ y: 1, x: 2 }] }), FE.stableJson({ a: [{ x: 2, y: 1 }] }), '嵌套对象同样键序无关');
eq(FE.stableJson([1, 2]), '[1,2]', '数组序列化');
eq(FE.stableJson(undefined), FE.stableJson(undefined), '裸 undefined 可比较');

/* snapshotGuard：未改动时必须**同步**返回 true（而非 Promise）。
 * 若未改动也返回 Promise，「跳转」类操作会被推迟一帧 → 用户看到「点了没反应」
 * （这个坑曾被 test-ui 的「跳转到弹出菜单页」断言抓住）。 */
{
  const origConfirm = FE.uiConfirm;
  let asked = 0;
  FE.uiConfirm = function () { asked++; return Promise.resolve(true); };

  let v = { label: 'a' };
  const g = FE.snapshotGuard(function () { return v; });
  eq(g.hasBaseline(), false, 'guard 初始无基线');
  eq(g.onBeforeClose(), true, '还没 reset（表单未建好）时直接放行');

  g.reset();
  eq(g.hasBaseline(), true, 'reset 后有基线');
  eq(g.onBeforeClose(), true, '未改动时同步放行，返回 true 而非 Promise');
  eq(asked, 0, '未改动不弹确认框');

  v = { label: 'b' };
  const r = g.onBeforeClose();
  eq(typeof r.then, 'function', '有改动时返回 Promise（等用户确认）');
  eq(asked, 1, '有改动弹一次确认框');

  /* 再次调用（用户还在犹豫）应再问一次，而不是静默放行 */
  g.onBeforeClose();
  eq(asked, 2, '再次请求关闭会再问一次');

  /* 用户选择「继续编辑」→ Promise 解析为 false（不放行）。
   * ⚠️ 这里只断言 Promise 本身，**不要**在 .then 里写断言：test-core.js 是纯同步的，
   * 末尾 process.exit 会在微任务执行前退出，那样的断言永远不会运行（假绿灯）。
   * 「点取消/确认后的真实放行行为」由 test-ui.js 的 async 用例覆盖。 */
  FE.uiConfirm = function () { return Promise.resolve(false); };
  const rCancel = g.onBeforeClose();
  eq(typeof rCancel.then, 'function', '取消路径也返回 Promise');

  FE.uiConfirm = origConfirm;
}
/* 守卫自身抛错不应把用户锁死在对话框里（宁可放行） */
{
  const g = FE.snapshotGuard(function () { throw new Error('boom'); });
  g.reset();
  eq(g.onBeforeClose(), true, '快照函数抛错时放行，不卡住用户');
}

/* ================================================================
 * 主题文件（foxy.keyboard-theme）
 * 字段面按基线 §1.2：28 色 + keyTypes 3 类 × 10 字段（26 色 + App 新拆出的两个 symbolTabHighlight*）。
 * 历史假设错在两处：keyTypes 不是 2 类（漏 LETTER）、每类不是 4 字段
 * （漏 border/shadow/hintUp/Down/Left/Right）—— 漏了就会被静默丢弃。
 * ================================================================ */
console.log('== 主题：字段面与默认值 ==');
eq(FE.THEME_COLOR_FIELDS.length, 34, '新版 33 个颜色字段及 1 个旧版兼容字段');
eq(FE.THEME_COLOR_FIELDS[0], 'keyboardColor', '字段首位是 keyboardColor');
eq(FE.THEME_COLOR_FIELDS[31], 'symbolTabHighlightTextColor', 'symbolTabHighlightTextColor 排在 voiceWaveColor 之后');
eq(FE.THEME_COLOR_FIELDS[32], 'symbolTabHighlightColor', 'symbolTabHighlightColor 与之相邻');
eq(FE.THEME_COLOR_FIELDS[33], 'accentColor', '字段末位是 accentColor');
eq(FE.THEME_KEY_TYPE_NAMES, ['LETTER', 'FUNCTION', 'ACTION'], 'keyTypes 三类含 LETTER');
eq(FE.THEME_KEYTYPE_FIELDS.length, 10, '每类 keyType 10 个字段');
eq(FE.THEME_KEYTYPE_FIELDS, ['text', 'background', 'pressed', 'border', 'shadow',
  'hint', 'hintUp', 'hintDown', 'hintLeft', 'hintRight'], 'keyType 字段名与顺序');

console.log('== 主题：颜色解析宽容度 ==');
eq(FE.normalizeThemeColor('#FFF'), '#FFFFFFFF', '#RGB 补成 #FFRRGGBB');
eq(FE.normalizeThemeColor('#8F00'), '#88FF0000', '#ARGB 的 alpha 与通道按位复制');
eq(FE.normalizeThemeColor('#52f7bd'), '#FF52F7BD', '#RRGGBB 补 FF 并大写');
eq(FE.normalizeThemeColor('#80abcdef'), '#80ABCDEF', '#AARRGGBB 原样（仅大写）');
eq(FE.normalizeThemeColor('  #FFF7F5CB  '), '#FFF7F5CB', '首尾空白被容忍');
eq(FE.normalizeThemeColor('#FFFFF'), null, '5 位视为非法');
eq(FE.normalizeThemeColor('red'), null, '颜色名视为非法');
eq(FE.normalizeThemeColor(''), null, '空串非法');
eq(FE.normalizeThemeColor(null), null, 'null 非法（不抛错）');

console.log('== 主题：新建初值取内置默认色 ==');
{
  const t = FE.themeNewProfile();
  eq(t.type, 'foxy.keyboard-theme', '新建主题 type 正确');
  eq(t.name, '', '新建主题 name 为空（由用户填）');
  eq(t.light.keyboardColor, '#FFFAFAFA', 'light 槽 keyboardColor 取内置默认');
  eq(t.dark.keyboardColor, '#FF2D2D2D', 'dark 槽 keyboardColor 取内置默认');
  /* 四个方向提示色在内置默认里是 null（继承 keyHintTextColor），必须留空 */
  eq(t.light.keyHintTextTopColor, null, 'light 上提示色留空（继承 keyHintTextColor）');
  eq(t.dark.keyHintTextRightColor, null, 'dark 右提示色留空');
  eq(t.light.keyHintTextColor, '#FF808080', 'light 基础提示色有值');
  ok(t.light.keyTypes && t.light.keyTypes.FUNCTION, '内置默认含 FUNCTION 分组');
  ok(!t.light.keyTypes.LETTER, '内置默认不含 LETTER（走回落链到全局字段）');
  /* ⭐ 内置默认 keyTypes 的**取值**必须与 App 一致 —— 它们是「新建主题」初值，
   * 也是「未导入主题」时预览的 keyTypes 级兜底，写错就直接表现为预览与手机不符。
   * 期望值由 `xw0.java:159`(dark) / `xw0.java:190`(light) 的 u40 构造参数解码而来
   * （u40 合成构造器的位掩码给的是字段下标：bit0→text / bit1→background /
   *  bit2→pressed / bit5→hint，置位 = null = 继承该槽位全局色）。 */
  eq(t.dark.keyTypes.FUNCTION, { background: '#FF373737', pressed: '#33FFFFFF', hint: '#FFB8B8B8' },
    '★ 内置默认 dark.FUNCTION 与 App 一致（先前 background 误写成 #FF3A3A3A）');
  eq(t.dark.keyTypes.ACTION,
    { text: '#FFFFFFFF', background: '#FF5E97F6', pressed: '#FF4A85E4', hint: '#B3FFFFFF' },
    '★ 内置默认 dark.ACTION 与 App 一致（先前 pressed/hint 取值错误）');
  eq(t.light.keyTypes.FUNCTION, { background: '#FFE1E1E1', pressed: '#1F000000', hint: '#FF808080' },
    '★ 内置默认 light.FUNCTION 与 App 一致（先前 background 误写成 #FFE4E4E4）');
  eq(t.light.keyTypes.ACTION,
    { text: '#FFFFFFFF', background: '#FF4285F4', pressed: '#FF3B78E7', hint: '#B3FFFFFF' },
    '★ 内置默认 light.ACTION 与 App 一致（先前 pressed/hint 取值错误）');
  /* ⚠️ 内置默认**只显式给这些字段**，其余必须**缺省**（= 继承槽位全局色）。
   * 多写 text/border/shadow 即便当前值恰好与继承值相同也是错的：
   * 一旦 App 调整内置默认色，多写的值就会与手机分叉。 */
  ok(t.light.keyTypes.ACTION.border === undefined && t.light.keyTypes.ACTION.shadow === undefined,
    '★ 内置默认不自行填 border/shadow（缺省 = 继承该槽位全局色）');
  ok(t.dark.keyTypes.FUNCTION.text === undefined,
    '★ 内置默认 dark.FUNCTION 不自行填 text（App 端为 null，继承 keyTextColor）');
  /* 不能是共享引用：改一份不该污染另一份 */
  const t2 = FE.themeNewProfile();
  t2.light.keyboardColor = '#00000000';
  eq(FE.themeNewProfile().light.keyboardColor, '#FFFAFAFA', '两次新建互不影响（深拷贝）');
}

console.log('== 主题：归一化（缺 type 不补、非法值不丢、字段不丢） ==');
{
  /* 缺 type：归一化**不许补**，否则校验器看不见「App 不会扫描」这个硬问题 */
  const noType = FE.normalizeThemeProfile({ name: 'x', light: {} });
  eq(noType.type, undefined, '缺 type 时归一化不补造');
  ok(FE.validateThemeProfile(noType).errors.some(m => m.indexOf('type 缺失') >= 0),
    '缺 type 被校验器报错');

  /* 只给 4 个字段的样本（照 春.json 子集）：其余字段不补造、已有的不丢 */
  const sample = {
    type: 'foxy.keyboard-theme', name: '春',
    light: {
      keyboardColor: '#FFF7F5CB', keyBackgroundColor: '#FFFFFFFF',
      keyHintTextColor: '#FF808080',
      keyTypes: { FUNCTION: { text: '#FFE8BE6C', background: '#FF3D6847', pressed: '#1F000000', hint: '#FFE8BE6C' } }
    }
  };
  const n = FE.normalizeThemeProfile(JSON.parse(JSON.stringify(sample)));
  eq(n.light.keyboardColor, '#FFF7F5CB', '已有字段保留');
  eq(Object.keys(n.light.keyTypes.FUNCTION).length, 4, '只给的 4 个 keyType 字段仍是 4 个（不补造）');
  eq(n.light.keyTypes.FUNCTION.hint, '#FFE8BE6C', 'keyType 的 hint 保留');
  /* 往返：序列化后 4 个字段一个都不少 */
  const rt = JSON.parse(FE.serializeThemeProfile(n));
  eq(Object.keys(rt.light.keyTypes.FUNCTION).sort(), ['background', 'hint', 'pressed', 'text'],
    '4 字段样本往返不丢字段');

  /* 非法颜色：归一化**原样留着**（丢掉它就再也看不到自己哪写错了） */
  const bad = FE.normalizeThemeProfile({ type: 'foxy.keyboard-theme', light: { keyboardColor: '#12345' } });
  eq(bad.light.keyboardColor, '#12345', '非法颜色值归一化时原样保留');
  ok(FE.validateThemeProfile(bad).errors.some(m => m.indexOf('keyboardColor') >= 0),
    '非法颜色被校验器报错');

  /* 槽位 / keyTypes 不是对象时补成 {}（否则后续读取会抛） */
  const weird = FE.normalizeThemeProfile({ type: 'foxy.keyboard-theme', light: 'nope', dark: { keyTypes: 3 } });
  ok(FE.isPlainObject(weird.light), '槽位类型错时补成对象（不抛）');
  ok(FE.isPlainObject(weird.dark.keyTypes), 'keyTypes 类型错时补成对象');

  /* 未知字段保留（那是用户的数据） */
  const extra = FE.normalizeThemeProfile({ type: 'foxy.keyboard-theme', light: { myCustom: '#FF000000' } });
  eq(JSON.parse(FE.serializeThemeProfile(extra)).light.myCustom, '#FF000000', '未知字段往返保留');
}

console.log('== 主题：10 字段完整往返 ==');
{
  /* ⚠️ 两个槽位都要给：App 的 `uk.c` 用 `getJSONObject("light"/"dark")` 读取，
   * 缺键会抛异常并被 `uk.e` 吞掉 → 整份主题失效（见 validateThemeProfile）。 */
  const full = {
    type: 'foxy.keyboard-theme', name: 'full',
    light: { keyTypes: {} }, dark: { keyTypes: {} }
  };
  FE.THEME_KEY_TYPE_NAMES.forEach(kt => {
    const g = {};
    FE.THEME_KEYTYPE_FIELDS.forEach((f, i) => { g[f] = '#' + (10000000 + i * 1111).toString(16).padStart(8, '0').toUpperCase(); });
    full.light.keyTypes[kt] = g;
  });
  const norm = FE.normalizeThemeProfile(JSON.parse(JSON.stringify(full)));
  const out = JSON.parse(FE.serializeThemeProfile(norm));
  eq(Object.keys(out.light.keyTypes), ['LETTER', 'FUNCTION', 'ACTION'], '三类 keyType 按权威顺序输出');
  FE.THEME_KEY_TYPE_NAMES.forEach(kt => {
    eq(Object.keys(out.light.keyTypes[kt]), FE.THEME_KEYTYPE_FIELDS, kt + ' 的 10 字段顺序与集合正确');
  });
  eq(FE.validateThemeProfile(norm).errors, [], '完整主题无错误');
}

console.log('== 主题：校验只断能确证的事 ==');
{
  const ok1 = { type: 'foxy.keyboard-theme', name: 'x', light: {}, dark: {} };
  const v1 = FE.validateThemeProfile(ok1);
  eq(v1.errors, [], '合法但极简的主题无错误（宁可少报）');
  ok(v1.warnings.length > 0, '缺字段 / 缺 LETTER 只给提示，不给错误');

  const v2 = FE.validateThemeProfile({ type: 'foxy.layout', name: 'x' });
  ok(v2.errors.some(m => m.indexOf('foxy.keyboard-theme') >= 0), 'type 错误被报出');

  const v3 = FE.validateThemeProfile({ type: 'foxy.keyboard-theme', name: '', light: { keyboardColor: 'zzz' }, dark: {} });
  /* name 空 + 颜色非法 = 2 条错误（name 空是**硬错误**：App 端全空白 name 直接判主题无效，
   * uk.java:159-162 的 `lu0.I` + 扫描条件 uk.java:25-39） */
  ok(v3.errors.some(m => m.indexOf('keyboardColor') >= 0), '颜色非法报错');
  ok(v3.errors.some(m => m.indexOf('name') >= 0), '★ name 为空**报错误**（不是提示）');
  eq(v3.errors.length, 2, 'name 空 + 颜色非法 = 2 条错误');

  /* keyTypes 缺 LETTER / 含未识别键名 → 提示而非错误 */
  const v4 = FE.validateThemeProfile({
    type: 'foxy.keyboard-theme', name: 'y', dark: {},
    light: { keyTypes: { LETTER: { text: '#FF000000' }, NOPE: { text: '#FF000000' } } }
  });
  eq(v4.errors, [], 'keyTypes 缺分组 / 含怪名都不算错误');
  ok(v4.warnings.some(m => m.indexOf('NOPE') >= 0), '未识别的键类型名被提示');
  ok(v4.warnings.some(m => m.indexOf('FUNCTION') >= 0), '缺 FUNCTION 分组被提示');

  /* 非对象槽位是硬错误（App 解析会出错） */
  const v5 = FE.validateThemeProfile({ type: 'foxy.keyboard-theme', name: 'z', light: [], dark: {} });
  ok(v5.errors.some(m => m.indexOf('light') >= 0), '槽位不是对象 → 错误');

  /* ⭐ 槽位**缺失**是硬错误（不是"回退内置默认"）。
   * App `uk.c:100/104` 用 `getJSONObject("light"/"dark")`，缺键抛 JSONException，
   * 被 `uk.e:164-166` 的 catch 吞掉 → 返回 null → `uk.a:64-70` 该主题**整份被跳过**，
   * 根本不出现在主题列表里。所以用户少写一个槽位 = 主题在手机上完全不生效。 */
  const v6 = FE.validateThemeProfile({ type: 'foxy.keyboard-theme', name: 'w', light: {} });
  ok(v6.errors.some(m => m.indexOf('dark') >= 0 && m.indexOf('失效') >= 0),
    '★ dark 槽位缺失 → 报错误（整份主题在 App 端失效，不会回退内置默认）');
  const v7 = FE.validateThemeProfile({ type: 'foxy.keyboard-theme', name: 'w', dark: {} });
  ok(v7.errors.some(m => m.indexOf('light') >= 0 && m.indexOf('失效') >= 0),
    '★ light 槽位缺失 → 同样报错误');
}

console.log('== 主题：序列化顺序 ==');
{
  const txt = FE.serializeThemeProfile({ name: 'n', type: 'foxy.keyboard-theme', light: {} });
  ok(txt.indexOf('"type"') < txt.indexOf('"name"'), 'type 排在 name 之前');
  ok(txt.indexOf('"name"') < txt.indexOf('"light"'), 'name 排在槽位之前');
  ok(/\n  "/.test(txt), 'JSON 缩进 2 空格');
}

console.log('== 主题：预览取值与优先级 ==');
{
  const savedTheme = FE.state.themeProfile;
  const savedSlot = FE.state.themeSlot;
  try {
    /* ⭐ 未导入主题：**回退 App 内置默认主题**（用户要求：预览默认用 App 内置默认
     * 主题的深浅色，而不是编辑器自己那套预置色）。
     * 改前这两条断言的是 null（"不写任何内联色"）—— 那是旧口径，已随需求反转。
     * 依据：App 端用户没自定义时用的就是内置默认主题（xw0.java:158-160/189-191）。 */
    FE.state.themeProfile = null;
    FE.state.themeSlot = 'light';
    const biLight = FE.themeKeyColors('LETTER');
    ok(biLight != null, '未导入主题时按内置默认取色（不再返回 null）');
    eq(biLight.background, '#FFFFFFFF', '内置默认 light 的键底 = keyBackgroundColor');
    eq(biLight.text, '#FF212121', '内置默认 light 的键字 = keyTextColor');
    eq(FE.themeKeyboardColor(true), '#FFEEEEEE',
      '内置默认 light 的键盘底（border 开 → altKeyboardColor）');
    FE.state.themeSlot = 'dark';
    const biDark = FE.themeKeyColors('LETTER');
    eq(biDark.background, '#FF464646', '内置默认 dark 的键底（深浅两套槽位各自生效）');
    eq(FE.themeKeyboardColor(true), '#FF333333', '内置默认 dark 的键盘底');
    FE.state.themeSlot = 'light';

    /* color-source 的 themeSlot() 仍返回 null —— 它表示"**没有导入主题**"这个语义
     * （供 UI 提示 / 校验判断），**不要**也加内置回退，否则界面说不清当前有没有主题。 */
    eq(FE.colorThemeSlot('light'), null, 'color-source.themeSlot 仍返回 null（语义是"未导入"）');
    eq(FE.resolveRole('background', { keyType: 'LETTER' }, {}).value, null,
      '未传 includeBuiltin 时解析链仍为 null（编辑面明确区分内置与用户主题）');

    /* 导入一份：全局 28 色 + FUNCTION 覆盖 + 方向提示色空（继承） */
    FE.state.themeProfile = FE.normalizeThemeProfile({
      type: 'foxy.keyboard-theme', name: 't',
      light: {
        keyBackgroundColor: '#FF111111', keyTextColor: '#FFEEEEEE',
        keyPressedColor: '#FF222222', keyBorderColor: '#FF333333', keyShadowColor: '#FF444444',
        keyHintTextColor: '#FF555555',
        altKeyboardColor: '#FF666666', keyboardColor: '#FF777777',
        keyTypes: { FUNCTION: { background: '#FF888888', text: '#FF999999' } }
      }
    });
    FE.state.themeSlot = 'light';

    const lt = FE.themeKeyColors('LETTER');
    eq(lt.background, '#FF111111', 'LETTER 取全局 keyBackgroundColor');
    eq(lt.hintUp, '#FF555555', '方向提示色缺省回落 keyHintTextColor');
    eq(lt.hintRight, '#FF555555', '四向提示色都回落');

    const fn = FE.themeKeyColors('FUNCTION');
    eq(fn.background, '#FF888888', 'keyTypes 覆盖全局字段（③ 高于 ④）');
    eq(fn.text, '#FF999999', 'keyTypes 的 text 同样覆盖');
    eq(fn.pressed, '#FF222222', 'keyTypes 未给的字段回落全局');
    /* keyTypes 的 hint 未给 → 方向提示仍回落全局 hint */
    eq(fn.hintUp, '#FF555555', 'keyTypes 不给 hint 时方向提示仍回落全局');

    /* ⭐ 分组**整体缺失**时保留**内置分组**，而不是回落全局 28 色。
     * 依据 App `uk.java:121-137`：每个键类型分组整组重建 u40，再 putAll 到
     * "内置默认 keyTypes"的副本上 —— 没写的分组仍是内置分组。
     * 所以只定义了 FUNCTION 的主题里，ACTION 键在手机上是**内置蓝**
     * （light 槽 #FF4285F4），不是全局 keyBackgroundColor。
     * ⚠️ 旧断言期望 #FF111111（回落全局）——那是错的，已按 App 语义更正。 */
    eq(FE.themeKeyColors('ACTION').background, '#FF4285F4',
      '★ 未定义的 ACTION 分组回落到**内置分组**（不是全局 28 色）');
    /* 对照：分组**存在但字段缺**才回落全局（uk.java:121 的 u40 字段为 null → §1.4 回落链）。
     * 上面 fn.pressed 已断过这条（FUNCTION 给了 text/background 但没给 pressed → 全局）。 */
    eq(fn.hintUp, '#FF555555', '分组存在但 hint 缺 → 该字段回落全局 hint');

    /* 键边框开关：为真用 altKeyboardColor，为假回落 keyboardColor（基线 §1.4） */
    eq(FE.themeKeyboardColor(true), '#FF666666', 'key_border_enabled=true 用 altKeyboardColor');
    eq(FE.themeKeyboardColor(false), '#FF777777', 'key_border_enabled=false 回落 keyboardColor');

    /* 槽位缺 dark → 回退内置默认（基线 §1.3 的槽为空回退） */
    FE.state.themeSlot = 'dark';
    eq(FE.themeKeyColors('LETTER').background, '#FF464646', 'dark 槽缺失时回退内置默认主题');

    /* 槽位切换是两套独立配色，不是"深色外观" */
    FE.state.themeProfile.light.keyBackgroundColor = '#FFAAAAAA';
    FE.state.themeSlot = 'light';
    eq(FE.themeKeyColors('LETTER').background, '#FFAAAAAA', 'light 槽独立取值');
    FE.state.themeSlot = 'dark';
    eq(FE.themeKeyColors('LETTER').background, '#FF464646', 'light 改动不影响 dark 槽');
  } finally {
    FE.state.themeProfile = savedTheme;
    FE.state.themeSlot = savedSlot;
  }
}

console.log('== 主题：方向提示色的逐层回落 ==');
{
  /* 对齐 App 端 m00.java:265-291 的回落链，**逐层**：
   *   keyTypes[方向] → keyTypes.hint → 槽位[方向] → 槽位.hint
   * ⚠️ 关键在于 `keyTypes.hint` **优先于「槽位自己的方向色」**。
   * 这条最反直觉：直觉上"更具体的槽位方向色"该赢，实际 App 端是先取 keyTypes.hint。 */
  const savedTheme2 = FE.state.themeProfile;
  const savedSlot2 = FE.state.themeSlot;
  try {
    FE.state.themeProfile = FE.normalizeThemeProfile({
      type: 'foxy.keyboard-theme', name: 'chain',
      light: {
        keyHintTextColor: '#FF555555',      /* 槽位 hint */
        keyHintTextTopColor: '#FF660000',   /* 槽位方向色 */
        keyTypes: {
          FUNCTION: { hint: '#FF770000' },   /* keyTypes.hint，无方向色 */
          ACTION: { hintUp: '#FF880000' }    /* keyTypes 方向色 */
        }
      }
    });
    FE.state.themeSlot = 'light';

    /* ① keyTypes 给了方向色 → 用它（最高优先） */
    eq(FE.themeKeyColors('ACTION').hintUp, '#FF880000', 'keyTypes 方向色最优先');
    /* ② keyTypes 只给 hint、槽位另有方向色 → 取 keyTypes.hint（不是槽位方向色！） */
    eq(FE.themeKeyColors('FUNCTION').hintUp, '#FF770000',
      'keyTypes.hint 优先于槽位方向色（易做反的一条）');
    eq(FE.themeKeyColors('FUNCTION').hint, '#FF770000', 'keyTypes.hint 本身也生效');
    /* ③ keyTypes 方向与 hint 都没给 → 回落槽位方向色 */
    eq(FE.themeKeyColors('ACTION').hintDown, '#FF555555',
      'keyTypes 无 hint 时越过槽位方向色回落槽位 hint');
    /* ④ 该键类型无 keyTypes 分组 → 槽位方向色优先于槽位 hint */
    eq(FE.themeKeyColors('LETTER').hintUp, '#FF660000', '无 keyTypes 时用槽位方向色');
    eq(FE.themeKeyColors('LETTER').hintDown, '#FF555555', '槽位方向色缺失时回落槽位 hint');
  } finally {
    FE.state.themeProfile = savedTheme2;
    FE.state.themeSlot = savedSlot2;
  }
}


/* ================================================================
 * 对齐新版 skill：自定义图标（顶层 icons）/ drag 手势 / 条件组合
 * ================================================================ */
console.log('== 对齐新版 skill：icons / drag / 条件组合 ==');
(function () {
  const HEART = 'svg:<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.4-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.6-8 11-8 11z"/></svg>';
  const scopeWith = (icons) => ({ profile: { icons: icons } });

  /* ---- 1. 自定义图标：内置名 / icons 映射 / 内联载荷 / 未知 ---- */
  eq(FE.ICONS.join(','), 'backspace,shift,enter,return', '内置图标名仍是四个');
  ok(FE.isBuiltinIcon('enter') && !FE.isBuiltinIcon('foxy.heart'), 'isBuiltinIcon 只认内置名');
  ok(FE.isInlineIcon('svg:<svg/>') && FE.isInlineIcon('xml:<x/>'), 'isInlineIcon 认 svg: / xml:');
  ok(!FE.isInlineIcon('foxy.heart'), 'isInlineIcon 不把图标名当载荷');

  const sc = scopeWith({ 'foxy.heart': HEART });
  ok(FE.iconSvgOf('backspace', sc).indexOf('<svg') === 0, '内置名解析为内置 SVG');
  ok(FE.iconSvgOf('foxy.heart', sc).indexOf('<path') > 0, 'icons 映射的名字解析为映射里的载荷');
  ok(FE.iconSvgOf(HEART, sc) != null, '键上直接写 svg: 载荷也能渲染');
  eq(FE.iconSvgOf('no.such.icon', sc), null, '未知图标名不渲染（文档：renders without an icon）');
  eq(FE.iconSvgOf(null, sc), null, '无 icon 字段不渲染');
  eq(FE.iconNames(sc).join(','), 'foxy.heart', 'iconNames 列出映射里的名字');
  eq(FE.iconNames(null).length, 0, '没有 profile 时 iconNames 为空');

  /* 载荷清洗：脚本与内联事件必须被剥掉（icons 可来自导入的 definitions.json） */
  const dirty = FE.iconMarkupFromPayload('svg:<svg onload="alert(1)"><script>bad()</script><path d="M0 0"/></svg>');
  ok(dirty.indexOf('onload') < 0 && dirty.indexOf('script') < 0, 'icons 载荷里的脚本与内联事件被清掉');
  ok(dirty.indexOf('<path') > 0, 'icons 载荷的图形内容保留');
  eq(FE.iconMarkupFromPayload('foxy.heart'), null, '非内联载荷无法渲染');
  eq(FE.iconMarkupFromPayload('svg:   '), null, '空前缀载荷无法渲染');

  /* 顶层 icons 校验 */
  const iconErrors = (icons) => FE.validateProfile(FE.normalizeProfile({
    icons: icons, layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] } }
  })).errors;
  ok(iconErrors('x').length === 1, 'icons 不是对象被检出');
  ok(iconErrors({ '': HEART }).some(e => e.indexOf('空名字') >= 0), 'icons 空名字被检出');
  ok(iconErrors({ a: 'foxy.other' }).some(e => e.indexOf('svg:') >= 0), 'icons 载荷缺前缀被检出');
  ok(iconErrors({ a: 3 }).some(e => e.indexOf('字符串') >= 0), 'icons 载荷非字符串被检出');
  eq(iconErrors({ 'foxy.heart': HEART }), [], '合法 icons 通过校验');
  eq(FE.validateProfile(FE.normalizeProfile({
    layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', icon: 'no.such.icon' }]] }] } }
  })).errors, [], '未知图标名不报错（渲染时按无图标处理）');

  /* ---- 2. drag 手势 ---- */
  ok(FE.GESTURE_FIELDS.indexOf('drag') >= 0, 'GESTURE_FIELDS 含 drag');
  ok(FE.GESTURE_SLOTS.indexOf('drag') >= 0, 'GESTURE_SLOTS 含 drag');
  eq(FE.DRAG_DIRS.join(','), 'up,down,left,right', 'drag 四向与 swipe 一致');
  eq(FE.DRAG_FEEDBACKS.join(','), 'none,vibrate,key', 'drag 反馈取值与文档一致');
  /* 新 skill 里 drag 用到的两个 app 命令 */
  ok(FE.APP_COMMANDS.some(c => c[0] === 'editor_select_step'), 'editor_select_step 已加入 APP_COMMANDS');
  ok(FE.APP_COMMANDS.some(c => c[0] === 'delete_selection'), 'delete_selection 已加入 APP_COMMANDS');

  const dragNode = {
    ref: 'rime.a',
    drag: {
      step: 12, feedback: 'key',
      left: { action: { type: 'app', command: 'editor_select_step', argument: 'left' } },
      right: { action: { type: 'app', command: 'editor_select_step', argument: 'right' } },
      end: { action: { type: 'app', command: 'delete_selection' } }
    }
  };
  const dragProfile = FE.normalizeProfile({
    layouts: { d: { sections: [{ type: 'rows', rows: [[dragNode]] }] } }
  });
  eq(FE.validateProfile(dragProfile).errors, [], '带四向与松手的 drag 通过校验');
  const dScope = FE.scopeFrom(dragProfile);
  const di = FE.dragInfo(dragNode.drag, FE.NEUTRAL_STATUS, 0, dScope);
  eq(di.step, 12, 'dragInfo 读出 step');
  eq(di.feedback, 'key', 'dragInfo 读出 feedback');
  ok(di.directions.left && di.directions.left.action.display.indexOf('editor_select_step') >= 0,
    'dragInfo 解析出左向动作');
  ok(di.end && di.end.action.display.indexOf('delete_selection') >= 0, 'dragInfo 解析出松手动作');
  eq(FE.dragInfo({}, FE.NEUTRAL_STATUS, 0, dScope).feedback, 'vibrate', 'feedback 缺省为 vibrate');
  eq(FE.dragInfo({}, FE.NEUTRAL_STATUS, 0, dScope).step, null, 'step 未写时为 null（取光标步长设置）');

  /* drag 的 null 语义：整体 null 删手势，方向 null 只删该方向（与 swipe 同规则） */
  const dragBase = () => ({ ref: 'rime.a', drag: { step: 5, left: 'a1' } });
  const afterAll = FE.mergePatch(dragBase(), { drag: null });
  ok(afterAll.drag === undefined, 'drag:null 删除整个 drag 手势');
  const afterDir = FE.mergePatch(dragBase(), { drag: { left: null } });
  ok(afterDir.drag && afterDir.drag.left === undefined, '方向 null 只删该方向');
  eq(afterDir.drag.step, 5, '方向 null 不影响其它 drag 字段');
  const afterMerge = FE.mergePatch(dragBase(), { drag: { right: 'a2' } });
  eq(afterMerge.drag.left, 'a1', 'drag 按方向合并保留原有方向');
  eq(afterMerge.drag.right, 'a2', 'drag 按方向合并写入新方向');

  const dragErrors = (drag) => FE.validateProfile(FE.normalizeProfile({
    layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', drag: drag }]] }] } }
  })).errors;
  ok(dragErrors({ step: 0 }).some(e => e.indexOf('step') >= 0), 'step 为 0 被检出');
  ok(dragErrors({ step: -3 }).some(e => e.indexOf('step') >= 0), 'step 为负数被检出');
  ok(dragErrors({ feedback: 'bogus' }).some(e => e.indexOf('feedback') >= 0), 'feedback 非法值被检出');
  eq(dragErrors({ feedback: 'none' }), [], 'feedback=none 合法');

  /* 引用索引与编译层都要能下探 drag（否则「使用数」与预览提示会漏） */
  const dragRefs = FE.buildRefIndex(FE.normalizeProfile({
    actions: { a1: { type: 'key', key: 'LEFT' } },
    layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', drag: { left: 'a1', end: 'a1' } }]] }] } }
  }), null);
  ok(FE.usageOf(dragRefs, 'action', 'a1').count >= 2, 'drag 的方向与松手动作都计入引用次数');

  const compiledDrag = FE.compileLayout(dragProfile, 'd', {});
  const cItem = compiledDrag.sections[0].rows[0].keys[0];
  ok(cItem.drag != null, '编译产物带上 drag');
  eq(cItem.drag.step, 12, '编译产物保留 step');
  ok(cItem.drag.dirs && cItem.drag.dirs.left, '编译产物保留各方向动作');
  ok(cItem.drag.end != null, '编译产物保留松手动作');

  /* ---- 3. 变体条件：option / value / options / all_of / any_of / none_of ---- */
  const T = true, F = false, N = undefined;
  eq(FE.condResult({ composing: true }, { composing: true }), T, '布尔叶子：成立');
  eq(FE.condResult({ composing: true }, { composing: false }), F, '布尔叶子：不成立');
  eq(FE.condResult({ option: 'full_shape' }, { options: { full_shape: true } }), T,
    'option 隐含 value:true');
  eq(FE.condResult({ option: 'full_shape', value: false }, { options: { full_shape: true } }), F,
    'option + value:false 反选');
  eq(FE.condResult({ option: 'full_shape' }, FE.NEUTRAL_STATUS), F,
    '常开选项未开启时为假');
  eq(FE.condResult({ option: 'not.declared' }, FE.NEUTRAL_STATUS), N,
    '未声明的选项名是中性（不是 false）');
  eq(FE.condResult({ options: { traditional: true } }, { options: { traditional: true } }), T,
    'options 映射简写');
  eq(FE.condResult({ value: true }, FE.NEUTRAL_STATUS), F, '只写 value 不写 option 非法（不匹配）');
  eq(FE.condResult({ bogus: 1 }, FE.NEUTRAL_STATUS), F, '未知条件关键字永不匹配');
  eq(FE.condResult({}, FE.NEUTRAL_STATUS), T, '空条件对象恒成立');

  eq(FE.condResult({ all_of: [{ composing: false }, { ascii_mode: false }] }, FE.NEUTRAL_STATUS), T,
    'all_of 全真');
  eq(FE.condResult({ all_of: [{ composing: false }, { ascii_mode: true }] }, FE.NEUTRAL_STATUS), F,
    'all_of 有假即假');
  eq(FE.condResult({ all_of: [{ option: 'not.declared' }, { composing: false }] }, FE.NEUTRAL_STATUS), N,
    'all_of 里未声明选项被忽略（中性）');
  eq(FE.condResult({ all_of: [{ option: 'not.declared' }] }, FE.NEUTRAL_STATUS), N,
    'all_of 全是未知仍为中性');
  eq(FE.condResult({ any_of: [{ composing: true }, { ascii_mode: false }] }, FE.NEUTRAL_STATUS), T,
    'any_of 有一真即真');
  eq(FE.condResult({ any_of: [{ composing: true }, { ascii_mode: true }] }, FE.NEUTRAL_STATUS), F,
    'any_of 全假为假');
  /* 文档：any_of 在其它条件能决定结果时忽略未知项。任一成立即成立（中性不能把 true 拖成中性）。 */
  eq(FE.condResult({ any_of: [{ option: 'not.declared' }, { composing: false }] }, FE.NEUTRAL_STATUS), T,
    'any_of 里未知项不影响其它成立项');
  eq(FE.condResult({ none_of: [{ composing: true }] }, FE.NEUTRAL_STATUS), T,
    'none_of 子项不成立时成立');
  eq(FE.condResult({ none_of: [{ composing: false }] }, FE.NEUTRAL_STATUS), F,
    'none_of 子项成立时取反为假');
  eq(FE.condResult({ none_of: [{ option: 'not.declared' }, { composing: false }] }, FE.NEUTRAL_STATUS), F,
    'none_of 里未知项不改变被拒绝的结论');
  eq(FE.condResult({ composing: false, all_of: [{ ascii_mode: false }] }, FE.NEUTRAL_STATUS), T,
    '同一对象内字段 AND');

  /* variantMatches 只认 true：全未知的组算不满足 */
  eq(FE.variantMatches({ rime: { option: 'not.declared' } }, FE.NEUTRAL_STATUS), false,
    '全未知条件组不匹配');
  eq(FE.variantMatches({ rime: { composing: false } }, FE.NEUTRAL_STATUS), true, '条件成立时匹配');
  eq(FE.variantMatches(null, FE.NEUTRAL_STATUS), true, '无条件变体恒匹配');

  /* 条件摘要：选项与组合不能渲染成 [object Object] */
  const sumText = FE.condSummaryText({ rime: { composing: true, option: 'full_shape', all_of: [{ option: 'x' }] } });
  ok(sumText.indexOf('[object Object]') < 0, '条件摘要不含 [object Object]');
  ok(sumText.indexOf('full_shape') >= 0, '条件摘要列出选项名');
  eq(FE.condSummaryText(null), '（无条件）', '无条件时摘要为「（无条件）」');
  /* condOptionNames 收的是条件对象本身（不是 {rime:...} 包裹层） */
  const optNames = FE.condOptionNames({ all_of: [{ option: 'a' }, { options: { b: true } }] });
  eq(optNames.b, true, 'condOptionNames 递归收集组合里的选项名（options 映射）');
  eq(optNames.a, true, 'condOptionNames 递归收集组合里的选项名（option）');

  /* 条件校验 */
  /* actions 是顶层键，不能塞进 layouts 里（否则会被当成一个名叫 actions 的布局） */
  const condErrors = (when) => FE.validateProfile(FE.normalizeProfile({
    actions: { a1: { type: 'key', key: 'A' } },
    layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', variants: [{ when: when, tap: 'a1' }] }]] }] } }
  })).errors;
  eq(condErrors({ rime: { option: 'full_shape' } }), [], 'option 条件通过校验');
  eq(condErrors({ rime: { all_of: [{ composing: true }] } }), [], 'all_of 条件通过校验');
  ok(condErrors({ rime: { value: true } }).some(e => e.indexOf('option') >= 0), 'value 缺 option 被检出');
  ok(condErrors({ rime: { all_of: [] } }).some(e => e.indexOf('all_of') >= 0), '空组合数组被检出');
  ok(condErrors({ rime: { bogus: true } }).some(e => e.indexOf('bogus') >= 0), '未知条件关键字被警告/报错');

  /* 校验结果带 optionNames：预览工具栏据此列出开关 */
  const withOptions = FE.validateProfile(FE.normalizeProfile({
    actions: { a1: { type: 'key', key: 'A' } },
    layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a', variants: [{ when: { rime: { option: 'zenkaku' } }, tap: 'a1' }] }]] }] } }
  }));
  ok(withOptions.optionNames && withOptions.optionNames.indexOf('zenkaku') >= 0,
    '校验结果收集到用过的选项名（供预览开关）');

  /* ---- 4. definitions.json 的 icons 合并 ---- */
  const merged = FE.mergeDefinitions(
    FE.normalizeProfile({ icons: { own: HEART }, layouts: { d: { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] } } }),
    { icons: { 'foxy.heart': HEART, own: 'svg:<svg></svg>' }, keys: { 'x.k': { ref: 'rime.b' } } }
  );
  ok(merged.profile.icons['foxy.heart'] != null, 'definitions.json 的 icons 被合并进来');
  eq(merged.profile.icons.own, HEART, '布局自己的同名图标优先（不被 definitions 覆盖）');
  ok(Array.isArray(merged.report.icons) && merged.report.icons.length >= 1, '导入报告记录共享图标数');
})();


/* ================================================================
 * 对齐 2026-10 的 modifier 语义：SHIFT / CTRL / ALT / META 四值
 *   - key / override / 变体上的 modifier 字段（此前完全没校验）
 *   - modifier 动作的 modifier 取值
 *   - 预览状态位按「该键自己声明的修饰键」判定（不再写死 SHIFT）
 *   - status.shift 作为 SHIFT 的历史镜像继续有效
 * ================================================================ */
(function () {
  eq(FE.MODIFIERS.join(','), 'SHIFT,CTRL,ALT,META', 'MODIFIERS 是四值枚举');
  ok(FE.isModifierName('alt'), 'modifier 名大小写不敏感');
  ok(FE.isModifierName(' Meta '), 'modifier 名容忍首尾空白');
  ok(!FE.isModifierName('HYPER'), 'HYPER 不是合法 modifier');
  ok(!FE.isModifierName(''), '空串不是合法 modifier');

  const keyModErrors = (tree) => FE.validateProfile(FE.normalizeProfile(tree)).errors;
  const layoutWith = (node) => ({ layouts: { d: { sections: [{ type: 'rows', rows: [[node]] }] } } });

  eq(keyModErrors(layoutWith({ ref: 'rime.a', modifier: 'ALT' })), [], '键级 modifier:ALT 通过校验');
  eq(keyModErrors(layoutWith({ ref: 'rime.a', modifier: 'meta' })), [], '键级 modifier 大小写不敏感');
  eq(keyModErrors(layoutWith({ ref: 'rime.a', modifier: null })), [], '键级 modifier:null（取消修饰键）合法');
  ok(keyModErrors(layoutWith({ ref: 'rime.a', modifier: 'HYPER' })).some(e => e.indexOf('HYPER') >= 0),
    '键级 modifier:HYPER 被检出');
  ok(keyModErrors(layoutWith({ ref: 'rime.a', modifier: 3 })).some(e => e.indexOf('modifier') >= 0),
    '键级 modifier 非字符串被检出');
  ok(keyModErrors(layoutWith({ ref: 'rime.a', override: { modifier: 'NOPE' } })).some(e => e.indexOf('NOPE') >= 0),
    'override.modifier 同样被校验');
  ok(keyModErrors(layoutWith({ ref: 'rime.a', variants: [{ when: { rime: { composing: true } }, modifier: 'BAD' }] }))
    .some(e => e.indexOf('BAD') >= 0), '变体的 modifier 同样被校验');

  /* modifier 动作：ALT/META 与 SHIFT/CTRL 同级 */
  const modActionErrors = (mod) => keyModErrors(layoutWith({
    ref: 'rime.a', tap: { type: 'modifier', modifier: mod, state: 'LOCKED' }
  }));
  eq(modActionErrors('ALT'), [], 'modifier 动作支持 ALT');
  eq(modActionErrors('meta'), [], 'modifier 动作支持 META（大小写不敏感）');
  ok(modActionErrors('HYPER').some(e => e.indexOf('HYPER') >= 0), 'modifier 动作 HYPER 被检出');

  /* 预览状态位：按 key 自己声明的修饰键点亮，含 SHIFT 历史镜像 */
  const altKey = { modifier: 'ALT' };
  const altOn = FE.keyStateOpts(altKey, { modifiers: { SHIFT: false, CTRL: false, ALT: true, META: false } }, false);
  ok(altOn.modifierActive, 'ALT 键在 Alt 开启时进入 modifierActive');
  ok(!FE.keyStateOpts(altKey, { modifiers: { ALT: false } }, false).modifierActive, 'Alt 关闭时不激活');
  ok(!FE.keyStateOpts(altKey, { modifiers: { ALT: true } }, true).modifierActive, 'pressed 时不报 modifierActive');
  ok(FE.keyStateOpts({ modifier: 'SHIFT' }, { shift: true }, false).modifierActive,
    '只有 status.shift 时 SHIFT 键仍激活（历史调用口径）');
  ok(!FE.keyStateOpts({ modifier: 'CTRL' }, { shift: true }, false).modifierActive,
    'Shift 开启不点亮 CTRL 键');
  ok(!FE.keyStateOpts({}, { modifiers: { SHIFT: true, ALT: true } }, false).modifierActive,
    '没有 modifier 字段的键永不激活');
  ok(FE.statusModifierOn({ modifiers: { META: true } }, 'meta'), 'statusModifierOn 读 modifiers 表');
  ok(FE.statusModifierOn({ shift: true }, 'SHIFT'), 'statusModifierOn 兼容 status.shift');
  ok(!FE.statusModifierOn({ shift: true }, 'ALT'), 'status.shift 不影响其它修饰键');
})();
/* 注：主题文档进入撤销栈 / 草稿的行为属 app.js 的 **UI 段**
 * （core 环境里 FE.mutate / FE.snapshotState 不存在），
 * 相关断言放在 test-ui.js 的「主题页」区块。 */

/* ---------------- 工具栏预览（toolbar-preview.js，纯逻辑） ---------------- */
console.log('== 工具栏预览 ==');
{
  eq(FE.TOOLBAR_DEFAULT.main.length, 8, '新版默认主工具栏 8 个按钮');
  eq(FE.TOOLBAR_DEFAULT.expanded.length, 4, '默认展开工具栏 4 个按钮');
  eq(FE.TOOLBAR_DEFAULT.main[4], 'text_services', '剪贴板后是文本处理');
  eq(FE.TOOLBAR_DEFAULT.main[0], 'schema', '主工具栏第一项是方案');
  eq(FE.TOOLBAR_DEFAULT.expanded[0], 'theme', '展开工具栏第一项是主题');
  ok(Object.keys(FE.TOOLBAR_BUTTONS).length >= 12, '内置按钮表至少 12 项');
  eq(FE.TOOLBAR_BUTTONS.clipboard.label, '剪贴板', '剪贴板中文名');
  eq(FE.TOOLBAR_BUTTONS.hide_keyboard.label, '收起键盘', '收起键盘中文名');

  /* 单行全列表（用户口径 m08645）：main 在前、expanded 追加，去重保序、跳过空值 */
  eq(FE.toolbarAllIds(FE.TOOLBAR_DEFAULT),
    ['schema', 'deploy', 'settings', 'clipboard', 'text_services', 'keyboard_tools', 'rime_switches',
     'hide_keyboard', 'size', 'one_hand', 'split_keyboard'],
    '总览合并两个配置组；语音样本不属于默认导出的工具栏');
  eq(FE.toolbarAllIds({ main: ['a', 'b', 'c'], expanded: ['d', 'a', 'e'] }),
    ['a', 'b', 'c', 'd', 'e'], '重复 id 只保留首次出现（作者常把同一按钮放进两组）');
  eq(FE.toolbarAllIds({}), [], '空配置 → 空列表（不崩）');
  eq(FE.toolbarAllIds({ main: ['', null, 'x'], expanded: ['y'] }), ['x', 'y'],
    '空值/缺键跳过，不产出空 chip');
  eq(FE.toolbarAllIds(), FE.toolbarAllIds(FE.TOOLBAR_DEFAULT), '不传配置时按默认组合');
  /* App 里 keyboard_tools 与 theme 是同一按钮（at0.java:1440 / :1447-1450：同 label、同图标、
   * 同点击绑定 r5.a），主组与展开组互斥显示；合并成一行必须只剩一枚，否则出现两个「主题」 */
  eq(FE.TOOLBAR_SAME_BUTTON, { theme: 'keyboard_tools' }, 'theme 与 keyboard_tools 是同一按钮');
  eq(FE.toolbarAllIds({ main: ['keyboard_tools'], expanded: ['theme'] }), ['keyboard_tools'],
    '主组已有时展开组的 theme 不再重复出现');
  eq(FE.toolbarAllIds({ main: ['theme'], expanded: ['keyboard_tools'] }), ['theme'],
    '只有展开组给了 theme 时保留 theme（先出现者胜，不丢按钮）');
  eq(FE.toolbarAllIds({ main: ['theme'], expanded: ['size'] }), ['theme', 'size'],
    '没有同义入口时 theme 正常保留');

  /* 文件名 → 按钮 id：必须精确匹配，成对图标靠「激活」后缀区分 */
  eq(FE.toolbarIconMatch('设置.svg'), { id: 'settings', active: false }, '设置.svg → settings');
  eq(FE.toolbarIconMatch('分体激活.svg'), { id: 'split_keyboard', active: true }, '分体激活 → split_keyboard 激活态');
  eq(FE.toolbarIconMatch('语音激活2.svg'), { id: 'voice', active: true }, '语音激活2 → voice 激活态');
  eq(FE.toolbarIconMatch('剪切板.svg'), { id: 'clipboard', active: false }, '剪切板（异体字）也能命中');
  eq(FE.toolbarIconMatch('删除.svg'), null, '删除不在内置按钮表 → null');
  eq(FE.toolbarIconMatch('星球.svg'), null, '星球不在内置按钮表 → null');
  /* 成对图标不能混为一谈：激活态必须落到 activeIcon 而不是覆盖 icon */
  eq(FE.toolbarIconMatch('分体.svg').active, false, '分体.svg 是非激活态');
  eq(FE.toolbarIconMatch('尺寸激活.svg').id, 'size', '尺寸激活 → size');

  /* 内置矢量：keyboard_tools 复用主题图标（r71.f0 的 iconRes = R.drawable.ic_tool_theme） */
  ok(!!FE.TOOLBAR_BUILTIN_SVG.settings, '内置 settings 矢量存在');
  ok(!!FE.TOOLBAR_BUILTIN_SVG.split_keyboard, '内置 split_keyboard 矢量存在');
  ok(!!FE.TOOLBAR_BUILTIN_SVG.keyboard_tools, 'keyboard_tools 有内置图标（不是纯文字 chip）');
  eq(FE.TOOLBAR_BUILTIN_SVG.keyboard_tools, FE.TOOLBAR_BUILTIN_SVG.theme,
    'keyboard_tools 的图标与 theme 相同（实机复用 ic_tool_theme）');
  ok(FE.TOOLBAR_BUILTIN_SVG.settings.indexOf('currentColor') >= 0, '内置矢量用 currentColor 跟随主题色');
  eq(FE.TOOLBAR_BUILTIN_SVG.settings.indexOf('<svg'), 0, '内置矢量是完整 svg 标记');

  /* 尺寸常量（mf.java：40dp 行高、18sp 文字、12dp 圆角、3dp 间距、10/2dp 内边距） */
  eq(FE.TOOLBAR_SPEC.rowHeightDp, 40, '工具栏行高 40dp');
  eq(FE.TOOLBAR_SPEC.cornerDp, 12, '工具栏圆角 12dp');
  eq(FE.TOOLBAR_SPEC.gapDp, 3, 'chip 间距 3dp');
  eq(FE.TOOLBAR_SPEC.fontSp, 18, '纯文字 chip 字号 18sp');
  eq(FE.TOOLBAR_SPEC.padXDp, 10, 'chip 水平内边距 10dp');
  eq(FE.TOOLBAR_SPEC.padYDp, 2, 'chip 垂直内边距 2dp');
}

/* 染色判定（hk0.w 等价）：自带实色 → 原样渲染；单色 → 可染色 */
console.log('== 工具栏图标染色判定（hk0.w 等价） ==');
{
  const doc = (inner) => 'svg:<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + inner + '</svg>';
  /* 纯 currentColor / none / 无颜色 → 可染色（true） */
  ok(FE.iconTintable(doc('<path fill="currentColor" d="M0 0h24v24H0z"/>')), 'currentColor → 可染色');
  ok(FE.iconTintable(doc('<path fill="none" stroke="currentColor" d="M0 0h24v24H0z"/>')), 'none + currentColor 描边 → 可染色');
  ok(FE.iconTintable(doc('<path d="M0 0h24v24H0z"/>')), '不含颜色属性 → 可染色');
  ok(FE.iconTintable(':'), '非 svg 载荷 → 按可染色处理（不崩）');
  ok(FE.iconTintable(doc('<rect fill="transparent" width="2" height="2"/>')), 'transparent → 可染色');
  ok(FE.iconTintable(doc('<path style="" fill="url(#g)" d="M0 0"/>')), 'url(#gradient) → 可染色（不当作实色）');
  /* 具名色 / hex / rgb → 自带实色（false，颜色原样） */
  ok(!FE.iconTintable(doc('<path fill="#3a5470" d="M0 0h24v24H0z"/>')), '6 位 hex → 自带实色');
  ok(!FE.iconTintable(doc('<path fill="#f80" d="M0 0h24v24H0z"/>')), '3 位 hex → 自带实色');
  ok(!FE.iconTintable(doc('<path fill="#FF000080" d="M0 0h24v24H0z"/>')), '8 位 hex（带 alpha）→ 自带实色');
  ok(!FE.iconTintable(doc('<path fill="rgb(1,2,3)" d="M0 0h24v24H0z"/>')), 'rgb() → 自带实色');
  ok(!FE.iconTintable(doc('<path stroke="tomato" d="M0 0h24v24H0z"/>')), '具名色 stroke → 自带实色');
  /* 只要有一处实色就不能染色（混色图标按原样渲染最保险） */
  ok(!FE.iconTintable(doc('<path fill="currentColor" d="M0 0"/><path fill="#fff" d="M1 1h2"/>')), '混有实色 → 整体按自带实色');
}

/* 导入工具栏图标：精确映射到 id，成对图标分别落 icon / activeIcon */
console.log('== 导入工具栏图标 ==');
{
  const svgOn = 'svg:<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M0 0h24v24H0z"/></svg>';
  FE.state.toolbarIcons = null;
  const rep = FE.importToolbarIcons([
    { name: '工具栏图标/设置.svg', text: svgOn },
    { name: '工具栏图标/设置激活.svg', text: svgOn },
    { name: '工具栏图标/删除.svg', text: svgOn },
    { name: '工具栏图标/坏.svg', text: 'not a svg at all' }
  ]);
  eq(rep.ok, ['settings'], '只有「设置」命中内置按钮');
  eq(rep.unmatched.sort(), ['删除.svg', '坏.svg'], '删除/坏 归到未匹配（不报错）');
  ok(!!FE.state.toolbarIcons.settings.icon, '设置.svg 存进 icon');
  ok(!!FE.state.toolbarIcons.settings.activeIcon, '设置激活.svg 存进 activeIcon（两态分开）');
  eq(FE.toolbarIconCount(), 1, '已导入按钮数按 id 计');
  /* 成对图标取用 */
  eq(FE.toolbarIconOf('settings', false).from, 'theme', '非激活态取主题自带图标');
  eq(FE.toolbarIconOf('settings', true).from, 'theme', '激活态取主题自带 activeIcon');
  eq(FE.toolbarIconOf('theme', false).from, 'builtin', '未导入的按钮回落内置矢量');
  eq(FE.toolbarIconOf('theme', true).from, 'builtin', '未导入按钮的激活态也回落内置矢量');
  /* 别名回落：主题包只给「主题2.svg」时，keyboard_tools 也要用同一枚图标。
   * 依据 r71.java:645-648 f0()：keyboard_tools 的 iconRes 就是 ic_tool_theme、
   * 显示名也取 R.string.tool_theme —— 实机两者本来就是同一个标识。 */
  const rep2 = FE.importToolbarIcons([{ name: '主题2.svg', text: svgOn }]);
  eq(rep2.ok, ['theme'], '主题2.svg 映射到 theme');
  eq(FE.toolbarIconOf('keyboard_tools', false).from, 'theme',
    'keyboard_tools 借 theme 的主题图标（两态不再一内置一主题）');
  eq(FE.toolbarIconOf('keyboard_tools', false).markup, FE.toolbarIconOf('theme', false).markup,
    'keyboard_tools 与 theme 取到同一份图标载荷');
  /* theme 自己有主题图标时，别名不覆盖它自己的 */
  eq(FE.toolbarIconOf('theme', false).from, 'theme', 'theme 仍取自己的图标');
  FE.clearToolbarIcons();
  eq(FE.toolbarIconCount(), 0, '清除后图标数为 0');
  eq(FE.toolbarIconOf('settings', false).from, 'builtin', '清除后回到内置矢量');
  eq(FE.toolbarIconOf('keyboard_tools', false).markup, FE.TOOLBAR_BUILTIN_SVG.keyboard_tools,
    '清除后 keyboard_tools 也回到内置矢量（不再借用）');
}

/* ---------------- 符号字体覆盖度（font-preview.js，纯逻辑） ---------------- */
console.log('== 符号字体覆盖度 ==');
{
  /* 合成最小 sfnt：1 张 cmap 表 + 1 个 format 4 子表，覆盖 A-E 与「全」 */
  function buildFont(pairs) {
    const segs = pairs.map(function (p) { return [p[0], p[1], (p[2] - p[0]) & 0xffff]; });
    segs.push([0xffff, 0xffff, 0]);
    const n = segs.length, segX2 = n * 2;
    const subLen = 14 + segX2 * 4 + 2;
    const cmapLen = 4 + 8 + subLen;
    const buf = Buffer.alloc(12 + 16 + cmapLen, 0);
    buf.writeUInt32BE(0x00010000, 0);
    buf.writeUInt16BE(1, 4);
    buf.writeUInt32BE(12, 12);
    buf.write('cmap', 12, 'latin1');
    buf.writeUInt32BE(12 + 16, 20);
    buf.writeUInt32BE(cmapLen, 24);
    const c = 12 + 16;
    buf.writeUInt16BE(0, c);
    buf.writeUInt16BE(1, c + 2);
    buf.writeUInt16BE(3, c + 4); buf.writeUInt16BE(1, c + 6); buf.writeUInt32BE(12, c + 8);
    const s = c + 12;
    buf.writeUInt16BE(4, s);
    buf.writeUInt16BE(subLen, s + 2);
    buf.writeUInt16BE(0, s + 4);
    buf.writeUInt16BE(segX2, s + 6);
    let o = s + 14;
    segs.forEach(function (g) { buf.writeUInt16BE(g[1], o); o += 2; });
    o += 2;
    segs.forEach(function (g) { buf.writeUInt16BE(g[0], o); o += 2; });
    segs.forEach(function (g) { buf.writeUInt16BE(g[2], o); o += 2; });
    segs.forEach(function () { buf.writeUInt16BE(0, o); o += 2; });
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  }
  const cov = FE.parseFontCoverage(buildFont([[0x41, 0x45, 0x10], [0x5168, 0x5168, 0x20]]));
  ok(cov instanceof Set, 'parseFontCoverage 返回 Set');
  eq(cov ? cov.size : -1, 6, 'format4 解析出 6 个码位');
  ok(cov.has(0x41) && cov.has(0x45) && cov.has(0x5168), '码位范围与单点都正确');
  eq(FE.parseFontCoverage(new ArrayBuffer(4)), null, '过短的 buffer → null（不崩）');
  eq(FE.parseFontCoverage(null), null, 'null → null（不崩）');
  let threw = false;
  try { FE.parseFontCoverage(buildFont([[0x41, 0x41, 1]]).slice(0, 40)); }
  catch (e) { threw = true; }
  ok(!threw, '截断的字体不抛错（解析失败返回 null）');

  /* 布局用到的字符：只算「实机会出字」的键与手势提示 */
  const svgOn = 'svg:<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M0 0h24v24H0z"/></svg>';
  const savedProfile = FE.state.profile, savedLayout = FE.state.layoutName,
        savedCompiled = FE.state.compiled, savedStatus = FE.state.status;
  FE.state.status = FE.NEUTRAL_STATUS || { composing: false, ascii_mode: false, disabled: false, shift: false };
  FE.state.compiled = null;
  FE.state.layoutName = 'default';
  FE.state.profile = FE.normalizeProfile({
    keys: {},
    layouts: { default: { sections: [{ type: 'rows', rows: [[
      { label: 'A', swipe: { up: { label: '全' } } },
      { label: 'B', icon: svgOn }
    ]]}]}}
  });
  const used = FE.layoutUsedChars();
  eq(used, ['A', '全'], '只收无图标键的文字 + 手势提示文本（图标键跳过）');
  const rep2 = FE.fontCoverageReport(cov);
  eq(rep2.chars, ['A', '全'], '覆盖度报告复用同一字符集');
  eq(rep2.covered, ['A', '全'], 'A 与「全」都被合成字体覆盖');
  eq(rep2.missing, [], '无缺字');
  const rep3 = FE.fontCoverageReport(null);
  eq(rep3.ok, false, '无覆盖度时 ok=false');
  eq(rep3.missing, ['A', '全'], '无覆盖度时全部算缺失（提示实机会回退系统字体）');

  /* 全图标布局：没有需要字形的文字 */
  FE.state.compiled = null;
  FE.state.profile = FE.normalizeProfile({
    keys: {},
    layouts: { default: { sections: [{ type: 'rows', rows: [[{ label: 'x', icon: svgOn }, { label: 'y', icon: svgOn }]] }] } }
  });
  eq(FE.layoutUsedChars(), [], '全图标布局没有需要字形的文字');

  FE.state.profile = savedProfile; FE.state.layoutName = savedLayout;
  FE.state.compiled = savedCompiled; FE.state.status = savedStatus;
}

console.log('== Foxy 0.0.1-20f1709：符号类型与主题背景 ==');
{
  const groups = [{ names: { zh: '长颜文字', en: 'Faces' }, symbols: ['(づ￣ ³￣)づ', '(╯°□°）╯︵ ┻━┻', '保留\n原文'] }];
  for (const kind of ['symbols', 'emoji', 'kaomoji']) {
    const raw = { type: 'foxy.' + kind, multiLine: true, groups };
    eq(FE.symbolKindFromType(raw.type), kind, kind + ' 显式类型可识别');
    eq(FE.validateSymbolProfile(kind, raw).errors, [], kind + ' 新格式校验通过');
    eq(JSON.parse(FE.serializeSymbolProfile(FE.normalizeSymbolProfile(kind, raw))), raw, kind + ' 新格式完整往返');
    const legacy = JSON.parse(FE.serializeSymbolProfile({ multiLine: true, groups }, kind));
    eq(legacy, raw, kind + ' 无 type 的旧对象导出时补正确类型');
    const oldArray = JSON.parse(FE.serializeSymbolProfile(groups, kind));
    eq(oldArray.type, raw.type, kind + ' 顶层数组迁移保留目标类别');
    eq(oldArray.multiLine, false, kind + ' 顶层数组保持旧版 multiLine=false');
    eq(oldArray.groups, groups, kind + ' 迁移不改原始文本与空白');
  }
  ok(FE.validateSymbolProfile('emoji', { type: 'foxy.kaomoji', groups }).errors.length > 0, '类别错配可检测');
  ok(FE.validateSymbolProfile('symbols', { type: null, groups }).errors.length > 0, '显式空 type 不能伪装成旧格式');
  ok(FE.validateSymbolProfile('symbols', { type: 'foxy.keyboard-layout', groups }).errors.length > 0, '非符号类型不会被吞掉');
  for (const pair of [['Copy', 'copy'], ['Cut', 'cut'], ['Paste', 'paste'], ['SelectAll', 'select_all']]) {
    eq(FE.BUILTIN_KEYS['foxy.' + pair[0]].tap, { type: 'app', command: pair[1] }, pair[0] + ' 使用 App 原生编辑动作');
    const profile = FE.normalizeProfile({ type: 'foxy.keyboard-layout', layouts: { default: { sections: [
      { type: 'rows', rows: [[{ label: pair[0], tap: { type: 'app', command: pair[1] } }]] }
    ] } } });
    eq(FE.validateProfile(profile).errors, [], pair[1] + ' 可写入布局');
  }
  const background = {
    wholeKeyboardImage: 'backgrounds/整张.png', wholeKeyboardImageTransform: { scale: 1.5, offsetX: -0.25, offsetY: 0.2 },
    keyboardBackgroundImage: 'backgrounds/按键.png', keyboardBackgroundScale: 'CONTAIN',
    keyboardBackgroundTransform: { scale: 2, offsetX: 0.3, offsetY: -0.4 },
    candidateBarImage: 'backgrounds/候选.png', candidateBarImageScale: 'fill',
    candidateBarImageTransform: { scale: 1, offsetX: 0, offsetY: 0 }, backgroundBlurRadius: 12.5
  };
  const rawTheme = { type: 'foxy.keyboard-theme', name: '新版', light: background, dark: { keyboardColor: '#FF000000' } };
  const theme = FE.normalizeThemeProfile(JSON.parse(JSON.stringify(rawTheme)));
  const savedTheme = JSON.parse(FE.serializeThemeProfile(theme));
  eq(Object.keys(savedTheme.light).sort(), Object.keys(background).sort(), '背景参数没有丢失或添加');
  for (const field of Object.keys(background)) eq(savedTheme.light[field], background[field], field + ' 完整往返');
  const validation = FE.validateThemeProfile(theme);
  eq(validation.errors, [], '新版背景字段校验无错误');
  ok(!validation.warnings.some(m => /未识别字段/.test(m)), '背景参数不会误报为不支持的颜色');
  eq(FE.themeImageTransform({ scale: 99, offsetX: -99, offsetY: '2' }), { scale: 4, offsetX: -2, offsetY: 2 }, '图片裁剪与 App 使用相同限值');
  eq(FE.themeImageTransform({ scale: 'bad', offsetY: false }), { scale: 1, offsetX: 0, offsetY: 0 }, '无效裁剪值使用 App 默认值');
  eq(FE.themeBackgroundBlur(null), 10, '默认模糊半径为 10');
  eq(FE.themeBackgroundBlur(99), 25, '模糊半径上限为 25');
  const bad = { type: 'foxy.keyboard-theme', name: '无效背景', light: { backgroundBlurRadius: -1, keyboardBackgroundScale: 'zoom',
    wholeKeyboardImage: 1, candidateBarImageTransform: [] }, dark: {} };
  const badValidation = FE.validateThemeProfile(bad);
  eq(badValidation.errors, [], 'App 可回退的背景值只提示，不阻止整份主题');
  for (const field of ['backgroundBlurRadius', 'keyboardBackgroundScale', 'wholeKeyboardImage', 'candidateBarImageTransform']) {
    ok(badValidation.warnings.some(m => m.includes(field)), field + ' 错误有明确提示');
  }
}

console.log('== bdb2285 原生布局与候选 ==');
{
  for (const [directory, embedded] of [['layouts', FE.DEFAULT_PROFILE_TEXT], ['popups', FE.DEFAULT_POPUP_TEXT]]) {
    eq(embedded, fs.readFileSync(path.join(__dirname, '..', 'builtins', directory, 'default.json'), 'utf8').replace(/\r\n?/g, '\n'), directory + ' 内置数据与离线打包内容一致');
  }
  const rows = ref => ({sections: [{type:'rows', rows:[[{ref}]]}]});
  const document = {layouts: {default: rows('rime.a'), luna: rows('rime.b'), '朙月': rows('rime.c'), numpad: rows('rime.d')}};
  const status = {schemaId:'luna', schemaName:'朙月', ascii_mode:false};
  eq(FE.compileLayout(document, 'default', {status}).resolvedName, 'luna', '方案 ID 优先');
  eq(FE.compileLayout(document, 'default', {status:{schemaId:'absent', schemaName:'朙月'}}).resolvedName, '朙月', '没有同 ID 布局时匹配方案名称');
  eq(FE.compileLayout(document, 'default', {status:{schemaName:'absent'}}).resolvedName, 'default', '没有匹配方案时用 default');
  eq(FE.compileLayout(document, 'numpad', {status}).resolvedName, 'numpad', '显式布局不被方案抢占');
  eq(FE.compileLayout(document, 'missing', {status}).resolvedName, 'luna', '显式布局不存在时尝试方案 ID');
  eq(FE.compileLayout(document, 'default', {status, noVariants:true}).resolvedName, 'default', '结构编辑固定于选中的布局');
  document.layouts.luna.variants = [{when:{rime:{ascii_mode:true}}, layout:'default'}];
  eq(FE.compileLayout(document, 'default', {status:{...status, ascii_mode:true}}).resolvedName, 'default', '方案初选后变体指回 default 不再次按方案路由');
  document.layouts.luna.override = {sidePaddingDp:5, bottomPaddingDp:9};
  document.layouts.luna.split = Object.assign(rows('rime.e'), {override:{bottomPaddingDp:0}});
  const original = JSON.stringify(document);
  const split = FE.compileLayout(document, 'default', {status, split:true});
  eq(split.sections[0].rows[0].keys[0].placement.ref, 'rime.e', '先选方案，再取该方案 split');
  eq(split.fragment.override, {sidePaddingDp:5, bottomPaddingDp:0}, 'split 几何继承基础 override，保留本地零覆盖');
  eq(JSON.stringify(document), original, '编译和覆盖合并不改动原始布局');
  document.layouts.luna.split.sections = [{type:'grid',columns:1,rows:1,keys:[{ref:'rime.e',column:1,row:0}]}];
  const fallback = FE.compileLayout(document, 'default', {status, split:true});
  ok(fallback.ok && !fallback.split && fallback.issues.some(issue => issue.code === 'invalid-split'), '无效 split 回退常规，不隐藏原文件校验错误');
  eq(fallback.sections[0].rows[0].keys[0].placement.ref, 'rime.b', '回退仍来自已解析的方案布局');

  const base = {locked:{label:'L',icon:'shift'}, off:{icon:'return'}, oneshot:{label:'S'}};
  const local = {keys:{modifier:{ref:'foxy.Shift',modifierStates:base}}, layouts:{default:rows('modifier')}};
  const effective = FE.evalPlacement({ref:'modifier',override:{modifierStates:{locked:{icon:null},off:null}}, modifierStates:{oneshot:{icon:'enter'}}}, FE.NEUTRAL_STATUS, FE.scopeFrom(local)).eff.modifierStates;
  eq(effective, {locked:{label:'L',icon:null},oneshot:{label:'S',icon:'enter'}}, '修饰状态跨引用、override 与直接字段逐槽合并，null 只删指定槽或图标');
  eq(base.off, {icon:'return'}, '修改状态不污染共享键');
  eq(FE.mergePatch({colors:{states:{pressed:{text:'#123456'}}}}, {colors:{states:{pressed:null}}}).colors.states.pressed, null, 'null 清空颜色状态，不恢复旧颜色');

  const popup = {schemas:{default:{q:{shifted:['D']}, x:['default-array']}, luna:{q:['q','Q'],x:{normal:['x']}}}};
  eq(FE.popupCandidates(popup,'luna','q',true), ['q','Q'], '方案裸数组不被 default.shifted 抢占');
  eq(FE.popupCandidates(popup,'luna','x',true), ['default-array'], '默认组裸数组参与 shifted 回退');
  popup.schemas.luna.q = {shifted:null};
  eq(FE.popupCandidates(popup,'luna','q',true), null, '显式 null 禁止回退');
  eq(FE.popupCandidateSummary('Q'), '按键 “Q”', '单个可打印 ASCII 通过 Rime 发键');
  eq(FE.popupCandidateSummary('QQ'), '上屏 “QQ”', '多字符候选直接上屏');
  const refs = {schemas:{default:{q:[{action:'shared'},{macro:'sequence'},{ref:'accent'},{ref:'rime.q'}]}}};
  const defs = {actions:{shared:{type:'key',key:'A'}},macros:{sequence:['shared']},keys:{accent:{ref:'rime.a'}}};
  eq(FE.validatePopupProfile(refs,defs), {errors:[],warnings:[]}, '候选解析自己的共享定义，与布局内部名字无关');
  eq(JSON.parse(FE.serializePopupProfile(refs)).actions, undefined, '候选导出不内联共享定义');
  eq(FE.classifyFoxyFile('{"type":"foxy.future","layouts":{"default":{}}}', 'layouts/future.json').kind, 'unknown', '显式未知文件类型不参加宽松目录推测');
  const pkg = (path,data) => ({path, text:JSON.stringify(data)});
  const plan = FE.planFolderImport([pkg('layouts/p.json',{layouts:{default:rows('alias')}}),pkg('definitions/default.json',{keys:{alias:{ref:'source'},source:{ref:'rime.a',longPress:{popupKey:'from.shared'}},unused:{ref:'rime.b',longPress:{popupKey:'unused'}}}}),pkg('popups/p.json',{schemas:{default:{'from.shared':['a']}}})]);
  const matched = FE.buildProfileFromPlan(plan,'layouts/p.json').popupMatch;
  ok(matched && matched.covered === 1 && matched.total === 1 && matched.entry.path === 'popups/p.json', '只通过被引用的共享链匹配弹出菜单，不计无关共享键');
}

console.log('\n结果: ' + passed + ' 通过, ' + failed + ' 失败');
process.exit(failed ? 1 : 0);
