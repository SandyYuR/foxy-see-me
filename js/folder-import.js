/* 小狐狸 see me — Foxy 键盘布局可视化编辑器
 * folder-import.js — 文件夹批量导入：识别共享定义、布局、弹出菜单、工具栏与主题资源
 *
 * 背景（见 skills/SKILL.md 的 Related Foxy JSON Files / Shared Definitions）：
 *   Foxy 运行时的布局包是**跨文件**的，一个包里可能同时有
 *     <外部存储>/foxy/frontend/definitions/<profile>.json  共享 keys/actions/macros/icons
 *     <外部存储>/foxy/frontend/layouts/<profile>.json       布局文件（可只定义少量键）
 *     <外部存储>/foxy/frontend/popups/<profile>.json        弹出菜单文件
 *     <外部存储>/foxy/frontend/toolbars/<profile>.json      工具栏按钮表（foxy.toolbar）
 *     <外部存储>/foxy/frontend/themes/<profile>.json        主题配色（foxy.keyboard-theme）
 *   布局文件里引用的名字大量来自共享定义，单文件导入必然满屏 “ref 无法解析”。
 *   本模块把整个文件夹读进来，按运行时规则合并成自包含 profile，并把工具栏、主题、
 *   符号/表情与字体图片等资源一并识别出来交给上层。
 *
 * 纯逻辑，无 DOM 依赖：Node 测试可直接加载（test-core.js / test-ui.js）。
 * 加载顺序要求：在 app.js 之后（复用 FE.sanitizeJsonText）。
 */
(function () {
'use strict';
var FE = (window.FE = window.FE || {});

function isPlainObject(o) { return Object.prototype.toString.call(o) === '[object Object]'; }
function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function deepClone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

/* 路径归一化：统一分隔符、去掉前导 "./"、转小写便于匹配目录名 */
function normPath(p) {
  var s = String(p == null ? '' : p).replace(/\\/g, '/');
  s = s.replace(/^\.\//, '');
  while (s.indexOf('/') === 0) s = s.slice(1);
  return s;
}
function baseName(p) {
  var s = normPath(p);
  var i = s.lastIndexOf('/');
  return i < 0 ? s : s.slice(i + 1);
}
function parent(path) { var normalized = normPath(path); return normalized.slice(0, Math.max(0, normalized.lastIndexOf('/'))); }
function inside(path, directory) { return !directory || normPath(path).indexOf(directory + '/') === 0; }
function scopeRank(path, root) {
  if (root == null) return 0;
  if (inside(path, root)) return 1 + (root ? root.split('/').length : 0);
  var ancestor = parent(parent(path));
  return ancestor ? ancestor.split('/').length : 0;
}
/* 目录名是否出现（如 layouts / popups），用于按 Foxy 约定目录判定类型 */
function inDir(path, dir) {
  var s = '/' + normPath(path).toLowerCase() + '/';
  return s.indexOf('/' + dir + '/') >= 0;
}

/* ================================================================
 * 一、单文件分类
 * ================================================================ */

/* 显式 type → 内部种类名。App 侧用同一套字符串判定文件类型
 * （foxy_re 的 defpackage/t90.java：layout / popup / theme / definitions / toolbar / symbols / emoji / kaomoji）。 */
var TYPE_KINDS = {
  'foxy.keyboard-layout': 'layout',
  'foxy.popup-profile': 'popup',
  'foxy.definitions': 'definitions',
  'foxy.toolbar': 'toolbar',
  'foxy.keyboard-theme': 'theme',
  'foxy.symbols': 'symbols',
  'foxy.emoji': 'emoji',
  'foxy.kaomoji': 'kaomoji'
};

/* 判定一份 JSON 文本属于哪种 Foxy 格式。
 * 依据优先级：显式 type > 目录约定 > 结构特征。
 * 返回 { kind, data, error }；
 * kind ∈ layout / popup / definitions / toolbar / theme / symbols / emoji / kaomoji / unknown */
FE.classifyFoxyFile = function (text, path) {
  var parsed;
  try {
    var fixed = FE.sanitizeJsonText ? FE.sanitizeJsonText(text) : String(text);
    parsed = JSON.parse(fixed);
  } catch (e) {
    return { kind: 'unknown', data: null, error: e.message };
  }
  if (!isPlainObject(parsed)) {
    return { kind: 'unknown', data: null, error: '根节点必须是 JSON 对象' };
  }
  var t = parsed.type;
  if (t != null && (typeof t !== 'string' || !hasOwn(TYPE_KINDS, t))) {
    return { kind: 'unknown', data: parsed, error: '不支持的 Foxy 文件类型：' + JSON.stringify(t) };
  }
  var kind = t != null && hasOwn(TYPE_KINDS, t) ? TYPE_KINDS[t] : null;
  if (kind == null) {
    var hasLayouts = isPlainObject(parsed.layouts) && Object.keys(parsed.layouts).length > 0;
    var hasSchemas = isPlainObject(parsed.schemas);
    if (baseName(path).toLowerCase() === 'definitions.json') kind = 'definitions';
    else if (inDir(path, 'definitions')) kind = 'definitions';
    else if (inDir(path, 'layouts')) kind = hasLayouts ? 'layout' : 'unknown';
    else if (inDir(path, 'popups')) kind = 'popup';
    else if (inDir(path, 'toolbars')) kind = 'toolbar';
    else if (inDir(path, 'themes')) kind = 'theme';
    else if (inDir(path, 'symbols')) kind = 'symbols';
    else if (inDir(path, 'emoji')) kind = 'emoji';
    else if (inDir(path, 'kaomoji')) kind = 'kaomoji';
    else if (hasLayouts && !hasSchemas) kind = 'layout';
    else if (hasSchemas && !hasLayouts) kind = 'popup';
    else if (!hasLayouts && !hasSchemas && isPlainObject(parsed.toolbars)) kind = 'toolbar';
    else if (!hasLayouts && !hasSchemas &&
      (isPlainObject(parsed.keys) || isPlainObject(parsed.actions) || isPlainObject(parsed.macros))) {
      kind = 'definitions';
    } else kind = 'unknown';
  }
  if (kind === 'unknown') {
    return { kind: kind, data: parsed, error: '无法判断文件类型（缺 type，且不符合 layouts / popups / definitions / toolbars / themes 特征）' };
  }
  return { kind: kind, data: parsed, error: null };
};

/* ================================================================
 * 二、合并共享定义（对齐 Foxy 运行时语义）
 * ================================================================ */

/* 布局/弹出菜单自身的定义**覆盖**共享 definitions 中的同名项：
 * 文档原文 “Layout and popup profiles merge their own definitions over the shared names.”
 * 返回 { profile, report }；profile 为合并后的新对象（不改动入参）。 */
FE.mergeDefinitions = function (profile, definitions) {
  var out = deepClone(profile || {});
  var report = { keys: [], actions: [], macros: [], icons: [], overridden: [], skipped: [] };
  if (!isPlainObject(definitions)) return { profile: out, report: report };

  /* icons 也参与合并：文档写明自定义图标名来自 "top-level icons map"，
   * 且 definitions 里的 icons 与布局自己的 icons 同样合并、同名以布局为准。 */
  ['keys', 'actions', 'macros', 'icons'].forEach(function (section) {
    var shared = isPlainObject(definitions[section]) ? definitions[section] : {};
    var own = isPlainObject(out[section]) ? out[section] : {};
    var merged = {};
    var k;
    for (k in shared) if (hasOwn(shared, k)) { merged[k] = deepClone(shared[k]); report[section].push(k); }
    for (k in own) if (hasOwn(own, k)) {
      /* 布局自己定义了同名项：以布局为准，并记录一次覆盖 */
      if (hasOwn(merged, k)) report.overridden.push(section + '.' + k);
      merged[k] = own[k];
    }
    if (Object.keys(merged).length) out[section] = merged;
  });
  return { profile: out, report: report };
};

/* ================================================================
 * 三、递归收集 popupKey（用于自动关联弹出菜单文件）
 * ================================================================ */

/* 布局文件里 popupKey 可能出现在 keys 定义或任意布局的放置点上，故整树扫描 */
FE.collectPopupKeys = function (profile, keyDefinitions) {
  var found = Object.create(null), visited = Object.create(null);
  (function walk(node) {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (keyDefinitions && typeof node.ref === 'string' && hasOwn(keyDefinitions, node.ref) && !visited[node.ref]) {
      visited[node.ref] = true;
      walk(keyDefinitions[node.ref]);
    }
    for (var k in node) {
      if (!hasOwn(node, k)) continue;
      var v = node[k];
      if (k === 'popupKey' && typeof v === 'string' && v) found[v] = true;
      else walk(v);
    }
  })(profile);
  return Object.keys(found);
};

/* 弹出菜单文件里已定义的 popupKey 集合（跨全部 schema） */
FE.collectPopupSchemaKeys = function (popupProfile) {
  var out = Object.create(null);
  var schemas = isPlainObject(popupProfile) && isPlainObject(popupProfile.schemas) ? popupProfile.schemas : {};
  for (var s in schemas) {
    if (!hasOwn(schemas, s)) continue;
    var grp = schemas[s];
    if (!isPlainObject(grp)) continue;
    for (var k in grp) if (hasOwn(grp, k)) out[k] = true;
  }
  return Object.keys(out);
};

function popupNameRank(layoutName, popupName) {
  var layout = baseName(layoutName).toLowerCase().replace(/\.json$/, '');
  var popup = baseName(popupName).toLowerCase().replace(/\.json$/, '');
  if (!layout || !popup) return 0;
  if (layout === popup) return 4;
  var layoutStem = layout.replace(/[-_. ]layout$/, ''), popupStem = popup.replace(/[-_. ]popup$/, '');
  if (!layoutStem || !popupStem) return 0;
  if (layoutStem === popupStem) return 3;
  if (layoutStem.split(/[\s\p{P}\p{S}]+/u).indexOf(popupStem) !== -1) return 2;
  return layout !== layoutStem && popup !== popupStem && /^\p{Script=Han}{2,}$/u.test(popupStem) && layoutStem.endsWith(popupStem) ? 1 : 0;
}
FE.matchPopupFile = function (layoutProfile, popupEntries, layoutName, keyDefinitions, root) {
  var used = FE.collectPopupKeys(layoutProfile, keyDefinitions);
  if (!used.length) return null;
  var candidates = [];
  for (var i = 0; i < popupEntries.length; i++) {
    var e = popupEntries[i];
    var have = Object.create(null);
    FE.collectPopupSchemaKeys(e.data).forEach(function (k) { have[k] = true; });
    var hit = 0, missing = [];
    used.forEach(function (k) { if (have[k]) hit++; else missing.push(k); });
    if (hit === 0) continue;
    candidates.push({ entry: e, covered: hit, missing: missing, nameRank: popupNameRank(layoutName, e.name), scope: scopeRank(e.path, root) });
  }
  if (!candidates.length) return { entry: null, covered: 0, total: used.length, missing: used, candidates: [] };
  function compare(first, second) {
    return second.scope - first.scope || second.nameRank - first.nameRank || second.covered - first.covered;
  }
  candidates.sort(compare);
  var best = candidates[0], ambiguous = candidates.length > 1 && compare(best, candidates[1]) === 0;
  return { entry: ambiguous ? null : best.entry, covered: best.covered, total: used.length,
    missing: ambiguous ? [] : best.missing, candidates: candidates };
};

/* ================================================================
 * 四、文件夹导入计划
 * ================================================================ */

/* 把一批文件条目整理成导入计划。
 * entries: [{ name, path, text, file }]（来自 <input webkitdirectory> 的 File 列表；
 *          JSON / SVG 带 text，二进制资源留 file 引用给上层处理）
 * 返回 {
 *   definitions, definitionsList, layouts, popups, toolbars, themes, symbols,
 *   assets, unknown, errors, warnings, summary
 * }
 * 纯函数：不触碰 DOM，便于测试。 */
FE.planFolderImport = function (entries) {
  var plan = {
    definitions: null, definitionsList: [], layouts: [], popups: [],
    toolbars: [], themes: [], symbols: [], assets: [],
    unknown: [], errors: [], warnings: []
  };
  var list = Array.isArray(entries) ? entries : [];
  for (var i = 0; i < list.length; i++) {
    var e = list[i] || {};
    var path = e.path || e.name || '';
    var bn = baseName(path);
    if (!/\.json$/i.test(bn)) {
      /* 非 JSON：主题包里的字体、图片、预览图等资源。这里只登记，
       * 具体怎么用由上层决定（字体交给主题页的符号字体链路，图片目前只计数）。 */
      plan.assets.push({
        path: normPath(path), name: bn,
        ext: (bn.match(/\.[^.]+$/) || [''])[0].toLowerCase(),
        file: e.file || null,
        text: typeof e.text === 'string' ? e.text : null
      });
      continue;
    }
    var res = FE.classifyFoxyFile(e.text, path);
    var item = { path: normPath(path), name: bn, data: res.data, text: e.text, file: e.file || null };
    if (res.error && res.kind === 'unknown') {
      plan.unknown.push({ path: item.path, name: bn, error: res.error });
      plan.errors.push(bn + '：' + res.error);
      continue;
    }
    if (res.kind === 'layout') plan.layouts.push(item);
    else if (res.kind === 'popup') plan.popups.push(item);
    else if (res.kind === 'definitions') plan.definitionsList.push(item);
    else if (res.kind === 'toolbar') plan.toolbars.push(item);
    else if (res.kind === 'theme') plan.themes.push(item);
    else if (res.kind === 'symbols' || res.kind === 'emoji' || res.kind === 'kaomoji') plan.symbols.push(item);
    else plan.unknown.push({ path: item.path, name: bn, error: '未知类型 ' + res.kind });
  }
  function byPath(a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; }
  ['layouts', 'popups', 'definitionsList', 'toolbars', 'themes', 'symbols', 'assets'].forEach(function (k) {
    plan[k].sort(byPath);
  });
  /* 共享定义可以有多份：frontend/definitions/*.json 各自是一个 profile（见 SKILL.md）。
   * 默认优先 default.json，其次路径最浅者（最接近 frontend/ 根，与运行时读取位置一致）；
   * 其余留给「共享定义」下拉切换。 */
  if (plan.definitionsList.length) {
    var defs = plan.definitionsList, def = null;
    for (var d = 0; d < defs.length; d++) {
      if (/^default\.json$/i.test(defs[d].name)) { def = defs[d]; break; }
    }
    if (!def) {
      def = defs[0];
      for (var d2 = 1; d2 < defs.length; d2++) {
        if (defs[d2].path.split('/').length < def.path.split('/').length) def = defs[d2];
      }
    }
    plan.definitions = def;
  }
  if (!plan.layouts.length) plan.errors.push('文件夹内没有找到布局文件（foxy.keyboard-layout）');
  plan.summary = {
    layouts: plan.layouts.length,
    popups: plan.popups.length,
    definitions: plan.definitions ? 1 : 0,
    definitionsProfiles: plan.definitionsList.length,
    toolbars: plan.toolbars.length,
    themes: plan.themes.length,
    symbols: plan.symbols.length,
    assets: plan.assets.length,
    unknown: plan.unknown.length
  };
  return plan;
};

/* 按所选布局的包根目录配对资源。layouts/*.json 的包根是 layouts 上一级，
 * 其它布局用所在目录；兄弟主题的文件绝不自动合并。标准目录下的祖先级共享
 * definitions / themes / toolbars 仍可回落，默认项先选 default.json。 */
FE.resourcesForLayout = function (plan, layoutPath) {
  function layoutRoot(path) {
    var directory = parent(path);
    return /^layouts(?:\s*[\[【（(].*)?$/i.test(baseName(directory)) ? parent(directory) : directory;
  }
  var root = layoutRoot(layoutPath || '');
  var foreignRoots = new Set();
  function markRoot(directory) {
    if (directory && directory !== root && !inside(root, directory)) foreignRoots.add(directory);
  }
  (plan.layouts || []).forEach(function (entry) {
    var directory = layoutRoot(entry.path);
    markRoot(directory);
    if (baseName(directory).toLowerCase() === 'frontend') markRoot(parent(directory));
  });
  function foreign(path) {
    for (var directory = parent(path); directory; directory = parent(directory)) {
      if (foreignRoots.has(directory)) return true;
    }
    return false;
  }
  function eligible(entry, kind) {
    if (foreign(entry.path)) return false;
    if (inside(entry.path, root)) return true;
    if (kind === 'assets') return false;
    var directory = parent(entry.path), folder = baseName(directory).toLowerCase();
    if (kind === 'symbols' ? !/^(symbols|emoji|kaomoji)$/.test(folder) : folder !== (kind === 'definitionsList' ? 'definitions' : kind)) return false;
    return inside(root, parent(directory));
  }
  var out = { root: root, warnings: [] };
  ['definitionsList', 'popups', 'toolbars', 'themes', 'symbols', 'assets'].forEach(function (kind) {
    out[kind] = (plan[kind] || []).filter(function (entry) { return eligible(entry, kind); });
    out[kind].sort(function (a, b) {
      var local = scopeRank(b.path, root) - scopeRank(a.path, root);
      if (local) return local;
      var sameName = baseName(layoutPath || '').toLowerCase();
      function rank(e) { return e.name.toLowerCase() === sameName ? 0 : (/^default\.json$/i.test(e.name) ? 1 : 2); }
      return rank(a) - rank(b) || a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path);
    });
  });
  out.definitions = out.definitionsList[0] || null;
  if (out.themes.length && !inside(out.themes[0].path, root)) {
    var themeRoot = parent(out.themes[0].path);
    out.themeImageAssets = (plan.assets || []).filter(function (entry) {
      return inside(entry.path, themeRoot) && !foreign(entry.path) && /\.(png|jpe?g|webp|gif|bmp)$/i.test(entry.path);
    });
  }
  ['toolbars', 'themes'].forEach(function (kind) {
    if (out[kind].length > 1) out.warnings.push('当前布局对应多份' + (kind === 'themes' ? '配色' : '工具栏') + '，使用 ' + out[kind][0].path);
  });
  return out;
};

/* 功能键素材与工具栏资源分开处理。文件名进入 my.<文件名> 供图标选择器使用；
 * 同名引用优先；别名只由同一引用处的显式内联 SVG 与资源全文一致的证据补齐。
 * 只补缺失定义，不为未声明的 Shift / 中英状态自动添加外观或修改动作。 */
FE.mergeFunctionKeyIcons = function (profile, resources) {
  var out = deepClone(profile || {}), icons = isPlainObject(out.icons) ? out.icons : {};
  var report = { imported: [], bindings: [], warnings: [] }, files = Object.create(null);
  var wanted = Object.create(null);
  function refs(value) {
    if (!value || typeof value !== 'object') return;
    Object.keys(value).forEach(function (key) {
      if (key === 'icon' && typeof value[key] === 'string') wanted[value[key]] = true;
      else refs(value[key]);
    });
  }
  refs(out);
  ((resources && resources.assets) || []).forEach(function (asset) {
    if (!/\.svg$/i.test(asset.path || '') || !inDir(asset.path, '功能键')) return;
    var file = baseName(asset.path), key = file.toLowerCase();
    if (!files[key]) files[key] = [];
    files[key].push(asset);
  });
  var available = Object.create(null);
  Object.keys(files).sort().forEach(function (key) {
    var choices = files[key];
    if (choices.length !== 1) {
      report.warnings.push('功能键图标有同名文件，未自动配对：' + choices.map(function (a) { return a.path; }).join('、'));
      return;
    }
    var asset = choices[0];
    var markup = FE.iconMarkupFromPayload ? FE.iconMarkupFromPayload(asset.text || '') : null;
    if (!markup) { report.warnings.push('功能键 SVG 无法读取：' + asset.path); return; }
    available[key] = { path: asset.path, payload: 'svg:' + markup };
    var id = 'my.' + baseName(asset.path).replace(/\.svg$/i, '');
    if (!hasOwn(icons, id)) {
      Object.defineProperty(icons, id, { value: available[key].payload, enumerable: true, configurable: true, writable: true });
      report.imported.push({ name: id, path: asset.path });
    }
  });
  /* 旧包同一引用常在放置位置重复内联 SVG。只用该显式图形与资源全文一致的
   * 证据补名字，不根据目录名、键的用途或相似图形猜测别名。冲突则不补。 */
  function signature(value) {
    var raw = typeof value === 'string' ? value.replace(/<\?xml[\s\S]*?\?>/gi, '') : '';
    var markup = FE.iconMarkupFromPayload && FE.iconMarkupFromPayload(raw);
    return markup ? markup.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim() : null;
  }
  var witnesses = Object.create(null);
  function witness(value) {
    if (!value || typeof value !== 'object') return;
    var definition = typeof value.ref === 'string' && out.keys && hasOwn(out.keys, value.ref) ? out.keys[value.ref] : null;
    if (isPlainObject(definition) && typeof definition.icon === 'string' && !hasOwn(icons, definition.icon)) {
      var inline = hasOwn(value, 'icon') ? value.icon : (isPlainObject(value.override) ? value.override.icon : null);
      var sig = signature(inline);
      if (sig) {
        var prior = witnesses[definition.icon];
        witnesses[definition.icon] = prior && prior !== sig ? false : (prior === false ? false : sig);
      }
    }
    Object.keys(value).forEach(function (key) { witness(value[key]); });
  }
  witness(out.layouts);
  var signatures = Object.create(null);
  Object.keys(available).forEach(function (key) { signatures[key] = signature(available[key].payload); });
  Object.keys(wanted).sort().forEach(function (name) {
    if (hasOwn(icons, name)) return;
    var exact = available[(name + '.svg').toLowerCase()] || available[(name.replace(/^my\./, '') + '.svg').toLowerCase()];
    var match = Object.keys(available).filter(function (key) { return witnesses[name] && signatures[key] === witnesses[name]; })[0];
    var asset = exact || (match ? available[match] : null);
    if (!asset) return;
    Object.defineProperty(icons, name, { value: asset.payload, enumerable: true, configurable: true, writable: true });
    report.bindings.push({ name: name, path: asset.path, rule: exact ? 'filename' : 'inline-reference' });
  });
  if (Object.keys(icons).length) out.icons = icons;
  return { profile: out, report: report };
};

/* 选中某个布局文件，合并共享定义，产出可直接装入编辑器的 profile。
 * defsPath 指定用哪一份共享定义（definitions/*.json 多 profile 时由 UI 选择），
 * 省略则用计划里的默认项。
 * 返回 { entry, profile, report, definitions, popupMatch } */
FE.buildProfileFromPlan = function (plan, layoutPath, defsPath) {
  var target = null;
  for (var i = 0; i < plan.layouts.length; i++) {
    if (plan.layouts[i].path === layoutPath) { target = plan.layouts[i]; break; }
  }
  if (!target) target = plan.layouts[0];
  if (!target) return null;
  var resources = FE.resourcesForLayout(plan, target.path);
  var defsEntry = resources.definitions || null;
  if (defsPath) {
    var dl = resources.definitionsList || [];
    for (var j = 0; j < dl.length; j++) {
      if (dl[j].path === defsPath) { defsEntry = dl[j]; break; }
    }
  }
  var merged = FE.mergeDefinitions(target.data, defsEntry ? defsEntry.data : null);
  var functions = FE.mergeFunctionKeyIcons(merged.profile, resources);
  merged.profile = FE.normalizeProfile ? FE.normalizeProfile(functions.profile) : functions.profile;
  return {
    entry: target,
    profile: merged.profile,
    resources: resources,
    report: merged.report,
    functionIcons: functions.report,
    definitions: defsEntry,
    popupMatch: FE.matchPopupFile(target.data, resources.popups, target.name, merged.profile.keys, resources.root)
  };
};

/* 生成一句人类可读的识别结果摘要（状态栏用） */
FE.describePlan = function (plan) {
  var s = plan.summary;
  var parts = ['识别到 ' + s.layouts + ' 个布局文件'];
  if (s.definitionsProfiles) parts.push(s.definitionsProfiles + ' 份共享定义');
  if (s.popups) parts.push(s.popups + ' 个弹出菜单文件');
  if (s.toolbars) parts.push(s.toolbars + ' 个工具栏文件');
  if (s.themes) parts.push(s.themes + ' 个主题文件');
  if (s.symbols) parts.push(s.symbols + ' 个符号/表情文件');
  if (s.assets) parts.push(s.assets + ' 个资源文件');
  if (s.unknown) parts.push(s.unknown + ' 个无法识别');
  return parts.join(' · ');
};

/* ================================================================
 * 五、工具栏文档（foxy.toolbar）→ 预览模型
 * ================================================================ */

/* 把 foxy.toolbar 文档解析成工具栏预览能直接用的模型。
 * 结构（见 SKILL.md / foxy_re 的 f12.java）：
 *   { type:'foxy.toolbar', version, toolbars:{ main:[id…], expanded:[id…] },
 *     buttons:{ <id>: { id, label, icon, activeIcon? } }, containers:{…} }
 * icon / activeIcon 是**与图标映射同形式**的载荷（svg: / xml: 前缀或裸标记）。
 * 返回 { config, icons, labels, unknownIds, warnings }；没有可用的按钮表返回 null。 */
FE.toolbarModelFromFile = function (data) {
  var model = FE.readToolbarModel && FE.readToolbarModel(data);
  if (!model) return null;
  var main = model.main, expanded = model.expanded, unknownIds = [], warnings = [];
  var icons = Object.create(null);
  Object.keys(model.icons).forEach(function (id) {
    var bag = icons[id] = {};
    FE.TOOLBAR_ICON_FIELDS.forEach(function (field) { bag[field] = (model.icons[id][field] || '').trim() || null; });
  });
  var known = FE.TOOLBAR_BUTTONS || {};
  main.concat(expanded).forEach(function (id) {
    if (!hasOwn(known, id) && unknownIds.indexOf(id) < 0) unknownIds.push(id);
  });
  if (Array.isArray(data.buttons)) warnings.push('按钮数组按旧格式读取；新版 Foxy 的 buttons 应为以 ID 为键的对象。');
  return {
    config: { main: main, expanded: expanded },
    icons: icons,
    labels: model.labels,
    unknownIds: unknownIds,
    warnings: warnings
  };
};

/* ================================================================
 * 六、导出还原（把共享定义剥回 definitions.json）
 * ================================================================ */

/* 合并导入后编辑器持有的是自包含 profile。导出时把**未改动**的共享定义剥离，
 * 还原成运行时那套「薄布局 + definitions.json」结构；被用户改动过的项则保留在
 * 布局文件里（否则引用会断）。
 * 返回 { layoutText, definitionsText, split: {kept, stripped} }；无共享定义时
 * definitionsText 为 null。 */
function semanticJson(value) {
  if (Array.isArray(value)) return '[' + value.map(semanticJson).join(',') + ']';
  if (isPlainObject(value)) return '{' + Object.keys(value).sort().map(function (k) {
    return JSON.stringify(k) + ':' + semanticJson(value[k]);
  }).join(',') + '}';
  return JSON.stringify(value);
}
FE.splitProfileForExport = function (profile, definitions) {
  if (!isPlainObject(definitions)) {
    return { layout: deepClone(profile), definitions: null, split: { kept: [], stripped: [] } };
  }
  var out = deepClone(profile);
  var kept = [], stripped = [];
  /* icons 与 keys/actions/macros 同样处理：与共享定义逐字节一致就剥离，
   * 否则视为本地自定义图标保留在布局里。 */
  ['keys', 'actions', 'macros', 'icons'].forEach(function (section) {
    var shared = isPlainObject(definitions[section]) ? definitions[section] : {};
    var own = isPlainObject(out[section]) ? out[section] : {};
    for (var k in own) {
      if (!hasOwn(own, k)) continue;
      if (!hasOwn(shared, k)) { kept.push(section + '.' + k); continue; }
      /* 与共享定义逐字节一致 → 来自 definitions，剥离；否则视为本地改动，保留 */
      if (semanticJson(own[k]) === semanticJson(shared[k])) {
        delete own[k];
        stripped.push(section + '.' + k);
      } else kept.push(section + '.' + k);
    }
    if (isPlainObject(out[section]) && Object.keys(out[section]).length === 0) delete out[section];
  });
  return { layout: out, definitions: deepClone(definitions), split: { kept: kept, stripped: stripped } };
};

/* 导出时恢复 definitions 文件的规范结构（保留原始 author 等字段） */
FE.serializeDefinitions = function (definitions) {
  var out = deepClone(definitions || {});
  if (out.type == null) out.type = 'foxy.definitions';
  var ordered = {};
  if (out.type != null) ordered.type = out.type;
  if (out.author != null) ordered.author = out.author;
  ['keys', 'actions', 'macros', 'icons'].forEach(function (s) { if (out[s] != null) ordered[s] = out[s]; });
  for (var k in out) {
    if (hasOwn(out, k) && !hasOwn(ordered, k)) ordered[k] = out[k];
  }
  return JSON.stringify(ordered, null, 2);
};

/* app.js 首屏在本模块之前执行，恢复包草稿后在此补画识别面板。 */
if (FE.renderFolderOps) FE.renderFolderOps();
})();
