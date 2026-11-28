/* 小狐狸 see me — 包导入与缺失图标回归测试（Node 环境）
 * 用法: node test/test-package-import.js
 * 仅加载真实纯逻辑模块；fixtures 全部在内存合成，不读取本机主题目录。
 * SVG、二进制 File 占位、同名兄弟包、标准目录及祖先 definitions 均独立构造。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* 与 test-core.js 一样不提供 document，使 app.js 跳过浏览器 UI 初始化。
 * 独立 context 避免测试依赖其它套件的 FE、state 或全局变量。 */
const context = vm.createContext({ console });
context.window = context;
function load(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
  vm.runInContext(code, context, { filename: file, timeout: 5000 });
}
['data.js', 'default-profile.js', 'app.js', 'folder-import.js', 'toolbar-preview.js'].forEach(load);
const FE = context.FE;
let passed = 0, failed = 0;
function ok(cond, message) {
  if (cond) passed++;
  else { failed++; console.error('  ✗ FAIL: ' + message); }
}
function eq(actual, expected, message) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  ok(a === b, message + ' — 期望 ' + b + ' 实际 ' + a);
}
function test(name, run) {
  try { run(); }
  catch (error) { failed++; console.error('  ✗ FAIL: ' + name + ' — ' + error.stack); }
}
function entry(filePath, data) {
  return { path: filePath, name: filePath.split(/[\\/]/).pop(), text: JSON.stringify(data) };
}
function svg(marker) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" data-fixture="' + marker + '"><path fill="currentColor" d="M0 0h8v8H0z"/></svg>';
}
function layout(placement) {
  return {
    type: 'foxy.keyboard-layout',
    keys: { 'fixture.key': { ref: 'rime.a', label: 'a' } },
    layouts: { default: { sections: [{ type: 'rows', rows: [[placement || { ref: 'fixture.key' }]] }] } }
  };
}
function definitions(label) {
  return { type: 'foxy.definitions', keys: { 'scope.key': { ref: 'rime.a', label } } };
}
function paths(entries) { return entries.map(item => item.path).sort(); }

console.log('== 包导入：SVG 文本与同批兄弟资源隔离 ==');
const packages = [
  { name: '水彩', id: 'water' },
  { name: '蓝狐狸', id: 'blue' }
].map(spec => {
  const root = '主题集合/' + spec.name;
  const iconText = svg(spec.id);
  const file = { name: '符号.otf', size: 4, fixture: spec.id };
  const shared = {
    type: 'foxy.definitions',
    keys: {
      'package.key': { ref: 'rime.a', label: spec.name, icon: 'package.icon' },
      'package.override': { ref: 'rime.a', label: '共享' }
    },
    actions: { 'package.action': { type: 'text', text: spec.name } },
    macros: { 'package.macro': [{ action: 'package.action' }] },
    icons: { 'package.icon': 'svg:' + iconText }
  };
  shared.keys['only.' + spec.id] = { ref: 'rime.b' };
  shared.actions['only.' + spec.id] = { type: 'text', text: spec.id };
  shared.macros['only.' + spec.id] = [{ action: 'only.' + spec.id }];
  shared.icons['only.' + spec.id] = 'svg:' + iconText;
  const profile = {
    type: 'foxy.keyboard-layout',
    keys: { 'package.override': { ref: 'rime.c', label: '布局私有', longPress: { popupKey: 'same.popup' } } },
    layouts: { default: { sections: [{ type: 'rows', rows: [[{ ref: 'package.key' }, { ref: 'package.override' }]] }] } }
  };
  const entries = [
    entry(root + '/default.json', profile),
    entry(root + '/definitions/default.json', shared),
    entry(root + '/themes/default.json', { type: 'foxy.keyboard-theme', fixture: spec.id }),
    entry(root + '/toolbars/default.json', { type: 'foxy.toolbar', toolbars: { main: [spec.id], expanded: [] }, buttons: {} }),
    entry(root + '/popups/default.json', { type: 'foxy.popup-profile', schemas: { default: { 'same.popup': { normal: [spec.name] } } } }),
    { path: root + '/icons/方案.SVG', text: iconText },
    { path: root + '/fonts/符号.otf', file }
  ];
  return { ...spec, root, iconText, file, entries };
});
/* 刻意反转输入；不能靠第一份文件或文件名（两个包均为 default.json）碰巧通过。 */
const input = packages.flatMap(spec => spec.entries).reverse();
const inputBefore = JSON.stringify(input);
const plan = FE.planFolderImport(input);
test('资产保存', () => {
  eq(plan.errors, [], '合成兄弟包均可识别');
  eq(plan.summary.layouts, 2, '识别两个同名布局文件');
  eq(plan.summary.definitionsProfiles, 2, '兄弟共享定义分别登记');
  eq(plan.summary.assets, 4, '两个 SVG 和两个二进制资源全部登记');
  eq(JSON.stringify(input), inputBefore, '规划不修改输入条目');
  packages.forEach(spec => {
    const asset = plan.assets.find(item => item.path === spec.root + '/icons/方案.SVG');
    ok(!!asset, spec.name + ' SVG 资源存在');
    eq(asset && asset.text, spec.iconText, spec.name + ' SVG text 原样保留');
    eq(asset && asset.ext, '.svg', spec.name + ' SVG 扩展名忽略大小写');
    const binary = plan.assets.find(item => item.path === spec.root + '/fonts/符号.otf');
    ok(binary && binary.file === spec.file, spec.name + ' 二进制 File 引用保留');
    eq(binary && binary.text, null, spec.name + ' 二进制资源不伪造 text');
  });
});
const planBefore = JSON.stringify(plan);
packages.forEach(spec => test(spec.name + ' 资源和定义隔离', () => {
  const other = packages.find(item => item !== spec);
  const selected = spec.root + '/default.json';
  const resources = FE.resourcesForLayout(plan, selected);
  eq(resources.root, spec.root, spec.name + ' 平铺布局使用自身目录作为包根');
  ['themes', 'toolbars', 'popups'].forEach(kind => {
    eq(paths(resources[kind]), [spec.root + '/' + kind + '/default.json'], spec.name + ' 只匹配自身 ' + kind);
  });
  eq(paths(resources.definitionsList), [spec.root + '/definitions/default.json'], spec.name + ' 共享定义不包含兄弟包');
  eq(paths(resources.assets), [spec.root + '/fonts/符号.otf', spec.root + '/icons/方案.SVG'].sort(), spec.name + ' 资产不包含兄弟包');
  eq(resources.warnings, [], spec.name + ' 不把兄弟资源当成多份可选项');
  const built = FE.buildProfileFromPlan(plan, selected);
  eq(built.entry.path, selected, spec.name + ' 构建所选布局');
  eq(built.definitions.path, spec.root + '/definitions/default.json', spec.name + ' 构建时自动选自身共享定义');
  eq(built.profile.keys['package.key'].label, spec.name, spec.name + ' 同名共享键未串包');
  eq(built.profile.actions['package.action'].text, spec.name, spec.name + ' 同名共享动作未串包');
  eq(built.profile.icons['package.icon'], 'svg:' + spec.iconText, spec.name + ' 同名共享图标未串包');
  eq(built.profile.keys['package.override'].label, '布局私有', spec.name + ' 布局自身定义仍覆盖共享项');
  ['keys', 'actions', 'macros', 'icons'].forEach(kind => {
    ok(Object.prototype.hasOwnProperty.call(built.profile[kind], 'only.' + spec.id), spec.name + ' 保留自己的 ' + kind);
    ok(!Object.prototype.hasOwnProperty.call(built.profile[kind], 'only.' + other.id), spec.name + ' 不合并兄弟 ' + kind);
  });
  eq(built.popupMatch && built.popupMatch.entry.path, spec.root + '/popups/default.json', spec.name + ' 同名 popup 也在包内配对');
  eq(FE.validateProfile(built.profile).errors, [], spec.name + ' 构建结果校验无错误');
  /* 模拟从兄弟布局切换过来时遗留的共享定义选择，不能绕过当前包的候选范围。 */
  const stale = FE.buildProfileFromPlan(plan, selected, other.root + '/definitions/default.json');
  eq(stale.definitions.path, spec.root + '/definitions/default.json', spec.name + ' 显式兄弟 defsPath 回落本包默认定义');
  eq(stale.profile.keys['package.key'].label, spec.name, spec.name + ' 过期 defsPath 不覆盖本包同名键');
  eq(stale.profile.actions['package.action'].text, spec.name, spec.name + ' 过期 defsPath 不覆盖本包同名动作');
  eq(stale.profile.icons['package.icon'], 'svg:' + spec.iconText, spec.name + ' 过期 defsPath 不覆盖本包同名图标');
  ['keys', 'actions', 'macros', 'icons'].forEach(kind => {
    ok(!Object.prototype.hasOwnProperty.call(stale.profile[kind], 'only.' + other.id), spec.name + ' 显式兄弟 defsPath 不合并兄弟 ' + kind);
  });
  eq(JSON.stringify(plan), planBefore, spec.name + ' 资源筛选与构建不修改导入计划');
}));
test('缺少本地定义不借用兄弟包', () => {
  const isolated = FE.planFolderImport([
    entry('集合/独立/default.json', layout()),
    entry('集合/兄弟/definitions/default.json', definitions('兄弟'))
  ]);
  eq(FE.resourcesForLayout(isolated, '集合/独立/default.json').definitions, null, '没有本包定义时不退回全局第一份定义');
  const built = FE.buildProfileFromPlan(isolated, '集合/独立/default.json');
  eq(built.definitions, null, 'buildProfileFromPlan 不继承兄弟默认 definitions');
  ok(!built.profile.keys['scope.key'], '兄弟独有键没有被偷偷合入');
  const stale = FE.buildProfileFromPlan(isolated, '集合/独立/default.json', '集合/兄弟/definitions/default.json');
  eq(stale.definitions, null, '无本包或祖先定义时，显式兄弟 defsPath 也不能成为回退');
  ok(!stale.profile.keys['scope.key'], '无可用定义时显式选择也不合入兄弟独有键');
  eq(FE.validateProfile(stale.profile).errors, [], '拒绝兄弟定义不影响本来完整的独立布局');
});

console.log('== 包导入：标准 frontend/layouts 与祖先共享定义 ==');
test('标准 frontend 目录与默认项排序', () => {
  const root = '标准/foxy/frontend';
  const selected = root + '/layouts/alpha.json';
  const standard = FE.planFolderImport([
    entry(selected, layout({ ref: 'scope.key' })),
    entry(root + '/definitions/default.json', definitions('默认')),
    entry(root + '/definitions/alpha.json', definitions('同名')),
    entry(root + '/definitions/other.json', definitions('其它')),
    entry('标准/definitions/default.json', definitions('祖先')),
    entry('标准/旁支/definitions/default.json', definitions('旁支')),
    entry(root + '/themes/default.json', { type: 'foxy.keyboard-theme' }),
    entry(root + '/toolbars/default.json', { type: 'foxy.toolbar', toolbars: { main: [], expanded: [] } }),
    { path: root + '/icons/方案.svg', text: svg('standard') }
  ]);
  const resources = FE.resourcesForLayout(standard, selected);
  eq(resources.root, root, 'layouts 上一级 frontend 是标准包根');
  eq(resources.definitions.path, root + '/definitions/alpha.json', '同包同名 definitions 优先于 default 和祖先');
  eq(resources.definitionsList.length, 4, '可选列表保留本包三份与祖先一份，排除旁支');
  eq(resources.themes[0].path, root + '/themes/default.json', '标准目录主题配对');
  eq(resources.toolbars[0].path, root + '/toolbars/default.json', '标准目录工具栏配对');
  eq(resources.assets[0].text, svg('standard'), '标准目录仍保留 SVG text');
  eq(FE.buildProfileFromPlan(standard, selected).profile.keys['scope.key'].label, '同名', '标准布局构建合并同名共享定义');
  const explicit = FE.buildProfileFromPlan(standard, selected, root + '/definitions/other.json');
  eq(explicit.definitions.path, root + '/definitions/other.json', '显式共享定义选择继续有效');
  eq(explicit.profile.keys['scope.key'].label, '其它', '显式选择只合并该份定义');
  const explicitAncestor = FE.buildProfileFromPlan(standard, selected, '标准/definitions/default.json');
  eq(explicitAncestor.definitions.path, '标准/definitions/default.json', '本包存在 definitions 时仍可显式选择可用祖先定义');
  eq(explicitAncestor.profile.keys['scope.key'].label, '祖先', '显式祖先选择优先于自动匹配的本包同名定义');
});
test('嵌套包继承祖先 definitions', () => {
  const selected = '祖先/frontend/子包/layouts/default.json';
  const ancestor = FE.planFolderImport([
    entry(selected, layout({ ref: 'scope.key' })),
    entry('祖先/frontend/definitions/other.json', definitions('其它祖先')),
    entry('祖先/frontend/definitions/default.json', definitions('祖先默认')),
    entry('祖先/frontend/邻包/definitions/default.json', definitions('兄弟默认'))
  ]);
  const resources = FE.resourcesForLayout(ancestor, selected);
  eq(resources.root, '祖先/frontend/子包', '嵌套 layouts 保留实际子包根');
  eq(resources.definitions.path, '祖先/frontend/definitions/default.json', '无本包定义时取祖先 default.json');
  eq(paths(resources.definitionsList), ['祖先/frontend/definitions/default.json', '祖先/frontend/definitions/other.json'], '祖先候选不夹带邻包 definitions');
  const built = FE.buildProfileFromPlan(ancestor, selected);
  eq(built.profile.keys['scope.key'].label, '祖先默认', '构建合并祖先默认定义');
  eq(FE.validateProfile(built.profile).errors, [], '祖先定义可解析布局引用');
  const explicitAncestor = FE.buildProfileFromPlan(ancestor, selected, '祖先/frontend/definitions/other.json');
  eq(explicitAncestor.definitions.path, '祖先/frontend/definitions/other.json', '嵌套包可显式选择祖先的非默认定义');
  eq(explicitAncestor.profile.keys['scope.key'].label, '其它祖先', '显式祖先选择不会被默认定义覆盖');
});

console.log('== 合集：独立父布局、嵌套子包与弹出菜单歧义 ==');
function popup(keys) {
  return { type: 'foxy.popup-profile', schemas: { default: Object.fromEntries(keys.map(key => [key, [key]])) } };
}
test('合集同时包含独立父布局、带标注的 layouts 和标准 frontend 包', () => {
  const roots = ['合集/', ''];
  roots.forEach(prefix => {
    const top = prefix + '独立.json', sub = prefix + '子包', standard = prefix + '另包';
    const annotated = sub + '/layouts【大字】/方案.json', nested = standard + '/frontend/layouts/beta.json';
    const own = layout({ ref: 'rime.a', longPress: { popupKey: '1' } });
    const source = [entry(top, own), entry(annotated, own), entry(nested, own),
      entry(sub + '/definitions.json', definitions('子包')), entry(sub + '/popups/数字.json', popup(['1'])),
      entry(sub + '/themes/light.json', { type: 'foxy.keyboard-theme' }),
      entry(sub + '/toolbars/tools.json', { type: 'foxy.toolbar' }), entry(sub + '/symbols/list.json', { type: 'foxy.symbols' }),
      { path: sub + '/art/icon.svg', text: svg('private') }, { path: standard + '/fonts/符号.ttf' },
      entry(standard + '/definitions/default.json', definitions('标准包祖先')), entry(prefix + '数字.json', popup(['1']))];
    const plan = FE.planFolderImport(source.reverse()), parent = FE.buildProfileFromPlan(plan, top, sub + '/definitions.json');
    ['definitionsList', 'themes', 'toolbars', 'symbols', 'assets'].forEach(kind => eq(parent.resources[kind], [], '父布局不读取嵌套的 ' + kind));
    eq(parent.definitions, null, '过期选择也不能使子包定义进入父布局');
    eq(parent.popupMatch.entry.path, prefix + '数字.json', '父布局保留自己的菜单且不借子包');
    const child = FE.buildProfileFromPlan(plan, annotated);
    eq(child.resources.root, sub, '带括号注记的 layouts 与同包资源共根');
    eq(child.definitions.path, sub + '/definitions.json', '子包自己的旧式 definitions 仍可使用');
    eq(child.popupMatch.entry.path, sub + '/popups/数字.json', '子包不借父目录散放的菜单');
    eq(FE.buildProfileFromPlan(plan, nested).definitions.path, standard + '/definitions/default.json', 'frontend 内布局仍可使用包中的祖先标准目录');
  });
});
test('共享目录按文件类别和直接父目录判断，不能被合集的根名欺骗', () => {
  const current = 'themes/one/pack/layouts/default.json', shared = 'themes/one/definitions/alternate.json';
  const options = FE.resourcesForLayout(FE.planFolderImport([entry(current, layout()),
    entry('themes/misc/definitions/default.json', definitions('旁支')), entry('themes/one/other.json', definitions('非标准祖先')),
    entry('themes/definitions/default.json', definitions('远祖')), entry(shared, definitions('近祖'))]), current);
  eq(options.definitions.path, shared, '近祖的真实共享目录优先于更远的同名定义');
  eq(paths(options.definitionsList), ['themes/definitions/default.json', shared], '名字像标准目录的总目录不使旁支成为共享');
});
test('匹配顺序是包位置、名称证据、覆盖键数；部分覆盖如实返回', () => {
  const profile = layout({ ref: 'rime.a', longPress: { popupKey: '1' } });
  profile.keys['fixture.key'].longPress = { popupKey: '2' };
  const target = '集合/子包/layouts/版式·圆点.json';
  const source = [entry(target, profile), entry('集合/子包/popups/圆点.json', popup(['1'])),
    entry('集合/子包/popups/其它.json', popup(['1','2'])), entry('集合/popups/版式·圆点.json', popup(['1','2'])),
    entry('集合/子包/popups/无关.json', popup(['z']))];
  const match = FE.buildProfileFromPlan(FE.planFolderImport(source), target).popupMatch;
  eq(match.entry.path, '集合/子包/popups/圆点.json', '本包有分隔符的对应名字优先于祖先同名和无关的大菜单');
  eq([match.covered, match.total, match.missing], [1,2,['2']], '可靠来源也不伪称全覆盖');
  eq(match.candidates.length, 3, '选择器不含完全不匹配的候选');
  const none = FE.buildProfileFromPlan(FE.planFolderImport([source[0],source[4]]),target).popupMatch;
  eq([none.entry,none.candidates.length,none.covered,none.missing.slice().sort()], [null,0,0,['1','2']], '没有命中时仍可报告缺失键');
});
test('多个文件覆盖相同数字不能按顺序猜；显式配对后缀可区分', () => {
  const profile = layout({ ref: 'rime.a', longPress: { popupKey: '1' } });
  const menus = ['first','second'].map(name => ({ name:name+'.json',path:'pkg/popups/'+name+'.json',data:popup(['1']) }));
  [menus, menus.slice().reverse()].forEach(entries => {
    const match = FE.matchPopupFile(profile, entries, 'shared.json');
    eq(match.entry, null, '并列不选第一份文件');
    eq(paths(match.candidates.map(candidate => candidate.entry)), paths(menus), '保留所有能由用户选择的候选');
  });
  const paired = [{name:'示范-popup.json',path:'示范-popup.json',data:popup(['1'])},menus[0]];
  eq(FE.matchPopupFile(profile, paired, '附示范-layout.json').entry.name, '示范-popup.json', '互补角色后缀与完整中文词尾可关联');
  const coincidental = [{name:'net-popup.json',path:'net-popup.json',data:popup(['1'])},menus[0]];
  eq(FE.matchPopupFile(profile, coincidental, 'planet-layout.json').entry, null, '不把英文单词内的末尾子串当作独立名字');
});

console.log('== 工具栏：buttons 字典、数组与显式空组 ==');
test('省略冗余 id 的按钮字典', () => {
  const doc = {
    type: 'foxy.toolbar', toolbars: { main: ['custom.water', 'schema'], expanded: ['custom.blue'] },
    buttons: {
      'custom.water': { label: '水彩', icon: '  svg:' + svg('water') + '  ', activeIcon: 'svg:' + svg('water-active') },
      'custom.blue': { label: '蓝狐狸', activeIcon: 'xml:' + svg('blue-active') }
    }
  };
  const before = JSON.stringify(doc);
  const model = FE.toolbarModelFromFile(doc);
  eq(model.config, doc.toolbars, 'main / expanded 顺序原样保留');
  eq(model.labels['custom.water'], '水彩', '字典键用作缺失的按钮 id');
  eq(model.icons['custom.water'].icon, 'svg:' + svg('water'), '字典图标载荷去外层空白');
  eq(model.icons['custom.water'].activeIcon, 'svg:' + svg('water-active'), '激活图标单独保留');
  eq(model.icons['custom.blue'].icon, null, '只有 activeIcon 时不伪造常态图标');
  eq(model.icons['custom.blue'].activeIcon, 'xml:' + svg('blue-active'), 'activeIcon 独立可用');
  eq(model.unknownIds, ['custom.water', 'custom.blue'], '自定义按钮列出而不误报内置 schema');
  eq(JSON.stringify(doc), before, '解析不修改工具栏输入');
});
test('按钮数组', () => {
  const model = FE.toolbarModelFromFile({
    type: 'foxy.toolbar', toolbars: { main: ['one'], expanded: ['two', 'one'] },
    buttons: [
      { id: 'one', label: '一', icon: 'svg:' + svg('one') },
      { id: 'two', label: '二', activeIcon: 'svg:' + svg('two') },
      { label: '无 id 不能拿数组下标当 ID', icon: 'svg:' + svg('ignored') }, null
    ]
  });
  eq(model.labels, { one: '一', two: '二' }, '数组按显式 id 读取并忽略缺 id 项');
  eq(Object.keys(model.icons).sort(), ['one', 'two'], '数组图标不产生数字索引按钮');
  eq(model.unknownIds, ['one', 'two'], '重复引用的自定义按钮只报告一次');
});
[
  { main: [], expanded: [] },
  { main: [], expanded: ['schema'] },
  { main: ['schema'], expanded: [] },
  { main: [] },
  { expanded: [] }
].forEach(bars => test('显式空工具栏组 ' + JSON.stringify(bars), () => {
  const model = FE.toolbarModelFromFile({ type: 'foxy.toolbar', toolbars: bars, buttons: {} });
  ok(model !== null, '显式空组必须返回模型：' + JSON.stringify(bars));
  eq(model && model.config, { main: bars.main || [], expanded: bars.expanded || [] }, '空组保留，不回落默认工具栏');
}));
test('工具栏缺结构与无效 id', () => {
  eq(FE.toolbarModelFromFile(null), null, '非对象不作为工具栏模型');
  eq(FE.toolbarModelFromFile({ type: 'foxy.toolbar', buttons: {} }).config, {main:[],expanded:[]}, '仅按钮定义的新版文件：保存空列表，实机显示使用默认顺序');
  const model = FE.toolbarModelFromFile({ toolbars: { main: ['schema', null, '', 1], expanded: [] } });
  eq(model.config, { main: ['schema'], expanded: [] }, '无效 id 不污染按钮列表');
});

console.log('== 图标：unknown-icon 包含名字、定位且只警告 ==');
test('共享主题只可使用该主题目录的位图，不跨包借用 SVG 和字体', () => {
  const plan = {themes:[{name:'default.json',path:'shared/themes/default.json'}], assets:[
    {path:'shared/themes/art/paper.png'}, {path:'shared/themes/font.ttf'}, {path:'shared/other/art/paper.png'}
  ]};
  const selection = FE.resourcesForLayout(plan, 'shared/one/layouts/numpad.json');
  eq(paths(selection.themeImageAssets), ['shared/themes/art/paper.png'], '共享主题图片仍按所选主题范围筛选');
  eq(selection.assets, [], '普通套件资源仍保持隔离');
});
const sites = [
  { name: '按键定义', definition: true, put(p, patch) { Object.assign(p.keys['fixture.key'], patch); } },
  { name: '定义变体', definition: true, put(p, patch) { p.keys['fixture.key'].variants = [{ when: { rime: { ascii_mode: true } }, ...patch }]; } },
  { name: '布局放置', put(p, patch) { Object.assign(p.layouts.default.sections[0].rows[0][0], patch); } },
  { name: '布局 override', put(p, patch) { p.layouts.default.sections[0].rows[0][0].override = patch; } },
  { name: '布局变体', put(p, patch) { p.layouts.default.sections[0].rows[0][0].variants = [{ when: { rime: { ascii_mode: true } }, ...patch }]; } },
  { name: 'override 变体', put(p, patch) { p.layouts.default.sections[0].rows[0][0].override = { variants: [{ when: { rime: { ascii_mode: true } }, ...patch }] }; } }
];
function unknownIcon(profile, name, label, definition) {
  const before = JSON.stringify(profile);
  const result = FE.validateProfile(profile);
  eq(result.errors, [], label + ' 缺失图标不产生错误');
  const issue = result.issues.find(item => item.code === 'unknown-icon' && item.message.includes(name));
  ok(!!issue, label + ' 的 unknown-icon issue 包含具体名字 ' + name);
  ok(result.warnings.some(message => message.includes(name)), label + ' 的兼容 warnings 包含具体名字 ' + name);
  ok(issue && issue.level === 'warn', label + ' issue 级别是 warn');
  if (definition) {
    ok(issue && issue.defKind === 'key' && issue.defName === 'fixture.key', label + ' issue 带按键定义定位');
  } else {
    ok(issue && issue.layout === 'default' && issue.sectionIndex === 0 && issue.rowIndex === 0 && issue.keyIndex === 0, label + ' issue 带放置位置坐标');
  }
  eq(result.issues.length, result.errors.length + result.warnings.length, label + ' 字符串数组和结构化 issues 保持一致');
  eq(JSON.stringify(profile), before, label + ' 校验不修改布局');
}
sites.forEach((site, index) => {
  test(site.name + ' 图标', () => {
    const profile = layout();
    const name = 'missing.site.' + index;
    site.put(profile, { icon: name });
    unknownIcon(profile, name, site.name, site.definition);
  });
  test(site.name + ' 手势图标', () => {
    const profile = layout();
    const name = 'missing.site.gesture.' + index;
    site.put(profile, { swipe: { up: { ref: 'rime.b', icon: name } } });
    unknownIcon(profile, name, site.name + ' 上滑手势', site.definition);
  });
});
const gesturePaths = [
  ['tap'], ['doubleTap'], ['longPress'], ['hold'],
  ['swipe', 'up'], ['swipe', 'down'], ['swipe', 'left'], ['swipe', 'right'],
  ['drag', 'up'], ['drag', 'down'], ['drag', 'left'], ['drag', 'right'], ['drag', 'end']
];
gesturePaths.forEach(parts => test('手势 ' + parts.join('.'), () => {
  const profile = layout();
  const name = 'missing.gesture.' + parts.join('.');
  let target = profile.layouts.default.sections[0].rows[0][0];
  parts.slice(0, -1).forEach(part => { target[part] = {}; target = target[part]; });
  target[parts[parts.length - 1]] = { ref: 'rime.b', icon: name };
  unknownIcon(profile, name, parts.join('.'), false);
}));
test('修饰键状态的未定义图标', () => {
  const profile = layout();
  profile.keys['fixture.key'] = { ref: 'foxy.Shift', modifierStates: { locked: { icon: 'missing.modifier.locked' } } };
  unknownIcon(profile, 'missing.modifier.locked', '修饰键 locked 状态', true);
});

console.log('== 图标：合法内置、内联与共享映射不误报 ==');
test('合并定义使缺失图标警告消失', () => {
  const profile = layout();
  profile.keys['fixture.key'].icon = 'shared.named.icon';
  const warning = FE.validateProfile(profile);
  ok(warning.issues.some(item => item.code === 'unknown-icon'), '对照：单独布局产生缺图标警告');
  const merged = FE.mergeDefinitions(profile, { type: 'foxy.definitions', icons: { 'shared.named.icon': 'svg:' + svg('shared') } }).profile;
  const valid = FE.validateProfile(merged);
  eq(valid.errors, [], '合并图标定义后仍无错误');
  eq(valid.issues.filter(item => item.code === 'unknown-icon'), [], '共享 icons 被解析后不再报告 unknown-icon');
});
['backspace', 'shift', 'enter', 'return', 'svg:' + svg('inline'), 'xml:' + svg('xml'), svg('bare'), 'known.map'].forEach((icon, index) => test('合法图标 ' + index, () => {
  const profile = layout();
  profile.icons = { 'known.map': 'svg:' + svg('map') };
  profile.keys['fixture.key'].icon = icon;
  const placed = profile.layouts.default.sections[0].rows[0][0];
  placed.override = { icon, swipe: { up: { ref: 'rime.b', icon } } };
  const result = FE.validateProfile(profile);
  eq(result.errors, [], '合法图标 ' + index + ' 不产生错误');
  eq(result.issues.filter(item => item.code === 'unknown-icon'), [], '合法图标 ' + index + ' 在按键、override、手势中不误报警');
}));

console.log('== 功能键：资源登记、显式图形证据与导出保真 ==');
{
  const filenames = ['del', 'ent', 'F', 'shi', 'shi单击', 'shi锁定', '中英', '中英2', '分词', '大空格'];
  const pairs = [
    ['qwerty.shift', 'my.转换', 'shi', 'foxy.Shift'],
    ['qwerty.word', 'my.分词', '分词', 'rime.slash'],
    ['qwerty.backspace', 'my.退格', 'del', 'rime.BackSpace'],
    ['qwerty.layout', 'my.数字', 'F', 'foxy.LayoutNumpad'],
    ['qwerty.enter', 'my.回车', 'ent', 'rime.Return'],
    ['qwerty.lang', 'my.语言切换', '中英', 'rime.Shift_L']
  ];
  const owns = (object, name) => Object.prototype.hasOwnProperty.call(object || {}, name);
  /* 现有SVG处理器会附加预览class；图形、填色及其余属性仍逐字比较。 */
  function functionIconPayload(profile, name) {
    const value = (profile.icons || {})[name];
    return typeof value === 'string' ? value.replace(' class="kb-icon"', '') : value;
  }
  function functionProfile(inline) {
    const profile = layout();
    profile.keys = {};
    pairs.forEach(([id, name, , ref]) => { profile.keys[id] = { ref, icon: name, tap: { ref, popup: false } }; });
    profile.keys['qwerty.shift'].variants = [{ when: { rime: { composing: true } }, ref: 'rime.slash', icon: 'my.分词', modifier: null }];
    profile.keys['qwerty.layout'].tap = { action: { type: 'switch_layout', layout: 'numpad' }, popup: false };
    profile.keys['qwerty.lang'].variants = [{ when: { rime: { composing: true } }, label: "'", tap: { ref: 'rime.apostrophe' } }];
    profile.layouts.default.sections[0].rows = [pairs.map(([id, , file]) => inline ? { ref: id, icon: 'svg:' + svg(file) } : { ref: id })];
    profile.layouts.numpad = { sections: [{ type: 'rows', rows: [[{ ref: 'rime.KP_1' }]] }] };
    profile.actions = { 'fixture.action': { type: 'text', text: '保持原动作' } };
    profile.macros = { 'fixture.macro': [{ action: 'fixture.action' }] };
    return profile;
  }
  function functionAssets(root, names) {
    return (names || filenames).map(name => ({ path: root + '/功能键/' + name + '.svg', text: svg(name) }));
  }
  function functionPlan(root, profile, assets, defs) {
    const entries = [entry(root + '/layout.json', profile)].concat(assets || functionAssets(root));
    if (defs) entries.push(entry(root + '/definitions/default.json', defs));
    return FE.planFolderImport(entries);
  }
  test('十个资源登记与六个命名图标解析', () => {
    const root = '合成/任意名字', profile = functionProfile(true);
    const sourceBefore = JSON.stringify(profile), input = functionPlan(root, profile);
    const planBefore = JSON.stringify(input), built = FE.buildProfileFromPlan(input, root + '/layout.json');
    eq(built.functionIcons.imported.length, 10, '十个功能键 SVG 全部进入图标表');
    filenames.forEach(name => eq(functionIconPayload(built.profile, 'my.' + name), 'svg:' + svg(name), name + ' 资源完整保留'));
    pairs.forEach(([, name, file]) => eq(functionIconPayload(built.profile, name), 'svg:' + svg(file), name + ' 解析到对应 SVG'));
    const bindings = built.functionIcons.bindings.filter(item => item.rule === 'inline-reference');
    eq(bindings.map(item => item.name).sort(), pairs.filter(item => item[1] !== 'my.分词').map(item => item[1]).sort(), '五个非同名别名来自放置图形证据');
    eq(built.functionIcons.warnings, [], '唯一且有效的资源无需警告');
    eq(FE.validateProfile(built.profile).issues.filter(item => item.code === 'unknown-icon'), [], '六个引用均不再产生 unknown-icon');
    eq(JSON.stringify(profile), sourceBefore, '构建不修改源 profile');
    eq(JSON.stringify(input), planBefore, '构建不修改导入 plan');
    ['keys', 'layouts', 'actions', 'macros'].forEach(kind => eq(built.profile[kind], profile[kind], '导入只补 icons，不修改 ' + kind));
    ok(!owns(built.profile.keys['qwerty.shift'], 'modifierStates'), '存在单击和锁定资源也不新增 modifierStates');
    eq(built.profile.keys['qwerty.lang'].variants, profile.keys['qwerty.lang'].variants, '中英2资源不新增 ascii_mode 变体');
  });
  test('无放置证据不因蓝狐狸目录名自动绑定', () => {
    const profile = functionProfile(false), before = JSON.stringify(profile);
    const result = FE.mergeFunctionKeyIcons(profile, { root: '合成/蓝狐狸', assets: functionAssets('合成/蓝狐狸') });
    eq(result.report.imported.length, 10, '没有放置证据仍登记十个可选资源');
    pairs.filter(item => item[1] !== 'my.分词').forEach(([, name]) => ok(!owns(result.profile.icons, name), name + ' 没有证据时保持未定义'));
    eq(functionIconPayload(result.profile, 'my.分词'), 'svg:' + svg('分词'), '精确同名资源可直接解析分词');
    eq(JSON.stringify(profile), before, '未建立绑定也不修改源布局');
  });
  test('同名资源优先且允许放置 override 的明确证据', () => {
    const root = '合成/改名后', profile = functionProfile(false);
    profile.layouts.default.sections[0].rows[0][0].override = { icon: 'svg:' + svg('shi') };
    profile.layouts.default.sections[0].rows[0][2].override = { icon: 'svg:' + svg('del') };
    const result = FE.mergeFunctionKeyIcons(profile, { root, assets: functionAssets(root).concat([{ path: root + '/功能键/转换.svg', text: svg('exact-convert') }]) });
    eq(functionIconPayload(result.profile, 'my.转换'), 'svg:' + svg('exact-convert'), '精确同名转换.svg优先于shi内联证据');
    eq(functionIconPayload(result.profile, 'my.退格'), 'svg:' + svg('del'), '改目录名后override内联证据仍可建立绑定');
    ok(result.report.bindings.some(item => item.name === 'my.退格' && item.rule === 'inline-reference'), 'override绑定报告明确证据规则');
  });
  test('本地、共享定义及显式null优先于散装资源', () => {
    const root = '合成/优先级', profile = functionProfile(true);
    profile.icons = { 'my.转换': 'svg:' + svg('local-convert'), 'my.数字': 'svg:' + svg('local-number'), 'my.shi': null };
    const defs = { type: 'foxy.definitions', icons: { 'my.转换': 'svg:' + svg('shared-convert'), 'my.退格': 'svg:' + svg('shared-delete'), 'my.数字': 'svg:' + svg('shared-number'), 'my.回车': null, 'my.中英': 'svg:' + svg('shared-stem') } };
    const profileBefore = JSON.stringify(profile), defsBefore = JSON.stringify(defs);
    const input = functionPlan(root, profile, null, defs), planBefore = JSON.stringify(input);
    const built = FE.buildProfileFromPlan(input, root + '/layout.json');
    eq(built.profile.icons['my.转换'], profile.icons['my.转换'], '布局本地图标覆盖共享定义和资源');
    eq(built.profile.icons['my.数字'], profile.icons['my.数字'], '本地已有数字别名不被放置证据覆盖');
    eq(built.profile.icons['my.退格'], defs.icons['my.退格'], '共享别名不被散装del覆盖');
    eq(built.profile.icons['my.回车'], null, '共享显式null不被ent资源恢复');
    eq(built.profile.icons['my.shi'], null, '本地资源名显式null也不被恢复');
    eq(built.profile.icons['my.中英'], defs.icons['my.中英'], '共享同名资源定义优先');
    ['my.转换', 'my.数字', 'my.退格', 'my.回车'].forEach(name => ok(!built.functionIcons.bindings.some(item => item.name === name), name + ' 已存在时不报告新增绑定'));
    eq(JSON.stringify(profile), profileBefore, '优先级合并不改源profile');
    eq(JSON.stringify(defs), defsBefore, '优先级合并不改源definitions');
    eq(JSON.stringify(input), planBefore, '优先级合并不改导入plan');
  });
  test('同批兄弟包功能键资源不借用', () => {
    const root = '集合/当前', other = '集合/兄弟', profile = functionProfile(true);
    const ownAssets = functionAssets(root, filenames.filter(name => name !== 'ent'));
    const input = functionPlan(root, profile, ownAssets.concat(functionAssets(other, ['ent', '兄弟独有'])));
    const built = FE.buildProfileFromPlan(input, root + '/layout.json');
    ok(!owns(built.profile.icons, 'my.ent'), '缺少本包ent时不登记兄弟同图形资源');
    ok(!owns(built.profile.icons, 'my.回车'), '即便放置图形相同也不借兄弟资源建立别名');
    ok(!owns(built.profile.icons, 'my.兄弟独有'), '兄弟独有资源不进入当前图标表');
    eq(functionIconPayload(built.profile, 'my.退格'), 'svg:' + svg('del'), '拒绝兄弟资源不影响本包有证据的图标');
    ok(built.functionIcons.imported.every(item => item.path.startsWith(root + '/')), '导入报告只包含当前包路径');
  });
  test('重复文件名、无效载荷与非功能键目录不乱绑定', () => {
    const root = '合成/不完整', profile = functionProfile(true);
    const assets = functionAssets(root, ['shi', '分词']).concat([
      { path: root + '/功能键/轻/del.svg', text: svg('del') },
      { path: root + '/功能键/重/del.svg', text: svg('different-delete') },
      { path: root + '/功能键/ent.svg', text: '这里不是SVG' },
      { path: root + '/工具栏/F.svg', text: svg('F') },
      { path: root + '/功能键/伪装.png', text: svg('not-svg-extension') }
    ]);
    const result = FE.mergeFunctionKeyIcons(profile, { root, assets });
    ['my.del', 'my.退格', 'my.ent', 'my.回车', 'my.F', 'my.数字', 'my.伪装'].forEach(name => ok(!owns(result.profile.icons, name), name + ' 不从歧义、坏文件或其它目录构造'));
    eq(functionIconPayload(result.profile, 'my.转换'), 'svg:' + svg('shi'), '单个有效证据仍正常绑定');
    ok(result.report.warnings.some(message => message.includes('del.svg')), '重复文件名给出可定位警告');
    ok(result.report.warnings.some(message => message.includes('ent.svg')), '无效SVG给出可定位警告');
  });
  test('相冲突的内联证据保持未定义', () => {
    const root = '合成/证据冲突', profile = functionProfile(false);
    profile.layouts.default.sections[0].rows[0] = [
      { ref: 'qwerty.shift', icon: 'svg:' + svg('shi') },
      { ref: 'qwerty.shift', override: { icon: 'svg:' + svg('shi锁定') } }
    ];
    const result = FE.mergeFunctionKeyIcons(profile, { root, assets: functionAssets(root) });
    ok(!owns(result.profile.icons, 'my.转换'), '同一引用有两个不同图形时不选第一项');
    eq(functionIconPayload(result.profile, 'my.shi'), 'svg:' + svg('shi'), '冲突不丢失基础候选资源');
    eq(functionIconPayload(result.profile, 'my.shi锁定'), 'svg:' + svg('shi锁定'), '冲突不丢失另一候选资源');
    eq(result.profile.keys, profile.keys, '冲突不改定义动作或状态');
    eq(result.profile.layouts, profile.layouts, '冲突不改原始放置证据');
  });
  test('XML声明、注释和标签间空白不妨碍唯一图形证据', () => {
    const root = '合成/非主题名', profile = functionProfile(false);
    profile.layouts.default.sections[0].rows[0][0].icon = 'svg:' + svg('shi').replace('><path', '>\n  <!-- 同一图形 -->\n  <path');
    const assets = functionAssets(root, ['shi']).map(asset => ({ ...asset, text: '<?xml version="1.0" encoding="UTF-8"?>\n' + asset.text }));
    const result = FE.mergeFunctionKeyIcons(profile, { root, assets });
    ok(owns(result.profile.icons, 'my.转换'), '仅容器元数据和空白不同仍可匹配');
    ok(result.report.bindings.some(item => item.name === 'my.转换' && item.rule === 'inline-reference'), '改名包仍按图形证据绑定');
    eq(result.profile.keys, profile.keys, '图形归一化不写回原键');
    eq(result.profile.layouts, profile.layouts, '图形归一化不改原内联SVG');
  });
  test('功能键图标随布局导出重导入保留且不依赖外部SVG', () => {
    const root = '合成/可移植', profile = functionProfile(true);
    const defs = { type: 'foxy.definitions', icons: { 'shared.keep': 'svg:' + svg('shared') } };
    const built = FE.buildProfileFromPlan(functionPlan(root, profile, null, defs), root + '/layout.json');
    const before = JSON.stringify(built.profile), defsBefore = JSON.stringify(defs);
    const exported = FE.splitProfileForExport(built.profile, defs);
    const exportedPlan = FE.planFolderImport([entry('导出/layout.json', exported.layout), entry('导出/definitions/default.json', exported.definitions)]);
    const restored = FE.buildProfileFromPlan(exportedPlan, '导出/layout.json');
    eq(restored.profile.icons, built.profile.icons, '脱离原SVG目录后命名图标载荷完整保留');
    pairs.forEach(([, name, file]) => eq(functionIconPayload(restored.profile, name), 'svg:' + svg(file), name + ' 重导入仍对应原图形'));
    eq(restored.functionIcons.imported, [], '重导入无需重新导入功能键资源');
    ['keys', 'layouts', 'actions', 'macros'].forEach(kind => eq(restored.profile[kind], built.profile[kind], '导出重导入保留 ' + kind));
    eq(FE.validateProfile(restored.profile).issues.filter(item => item.code === 'unknown-icon'), [], '重导入图标引用仍完整');
    eq(JSON.stringify(built.profile), before, '导出不修改已装配profile');
    eq(JSON.stringify(defs), defsBefore, '导出不修改共享definitions');
  });
}

console.log('\n包导入测试: ' + passed + ' 通过，' + failed + ' 失败');
if (failed) process.exitCode = 1;
