/* 小狐狸 see me — Foxy 键盘布局可视化编辑器
 * popup-editor.js — 弹出菜单（foxy.popup-profile）编辑标签页
 *
 * 弹出菜单是独立于布局的 JSON 文件（<外部存储>/foxy/frontend/popups/<profile>.json），
 * 布局里的 longPress.popupKey 是它的查找键。状态回退：
 *   schema[state] -> schemas.default[state] -> schema.normal -> default.normal
 */
(function () {
'use strict';
var FE = (window.FE = window.FE || {});

/* ================================================================
 * 纯逻辑部分（Node 测试可直接使用）
 * ================================================================ */
FE.normalizePopupProfile = function (p) {
  if (!FE.isPlainObject(p)) p = {};
  if (!FE.isPlainObject(p.schemas) || !Object.keys(p.schemas).length) p.schemas = { default: {} };
  if (!FE.isPlainObject(p.actions)) p.actions = {};
  return p;
};

FE.popupSchemaName = function (p, requested) {
  var schemas = p && FE.isPlainObject(p.schemas) ? p.schemas : {};
  if (requested && FE.isPlainObject(schemas[requested])) return requested;
  if (FE.isPlainObject(schemas['default'])) return 'default';
  return Object.keys(schemas).find(function (n) { return FE.isPlainObject(schemas[n]); }) || 'default';
};

FE.serializePopupProfile = function (p) {
  var out = FE.deepClone(p);
  if (out.type == null) out.type = 'foxy.popup-profile';
  var ordered = {};
  if (out.type != null) ordered.type = out.type;
  if (out.author != null) ordered.author = out.author;
  for (var k in out) {
    if (k === 'type' || k === 'author') continue;
    if (Object.prototype.hasOwnProperty.call(out, k)) ordered[k] = out[k];
  }
  return JSON.stringify(ordered, null, 2);
};

/* 候选 → 显示文本 */
FE.popupCandidateLabel = function (c) {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  if (FE.isPlainObject(c)) {
    if (c.label != null) return String(c.label);
    if (typeof c.action === 'string') return c.action;
    if (FE.isPlainObject(c.action)) return FE.actionDisplay(c.action);
    if (c.macro != null) return '宏 ' + c.macro;
    if (c.ref != null) return String(c.ref);
  }
  return JSON.stringify(c);
};

/* 候选的动作摘要（tooltip 用） */
FE.popupCandidateSummary = function (c) {
  if (c == null) return '';
  if (typeof c === 'string') return (/^[\x20-\x7e]$/.test(c) ? '按键 ' : '上屏 ') + '“' + c + '”';
  if (FE.isPlainObject(c)) {
    if (typeof c.action === 'string') return '动作 ' + c.action;
    if (FE.isPlainObject(c.action)) return FE.actionDisplay(c.action);
    if (Array.isArray(c.actions)) return c.actions.length + ' 个动作';
    if (c.macro != null) return '宏 ' + c.macro + '（definitions.json）';
    if (c.ref != null) return '共享键 ' + c.ref + '（definitions.json）';
  }
  return JSON.stringify(c);
};

/* 候选是否为对象形式 */
FE.popupCandidateKind = function (c) {
  if (typeof c === 'string') return 'text';
  if (FE.isPlainObject(c)) {
    if (typeof c.action === 'string') return 'action-name';
    if (FE.isPlainObject(c.action)) return 'action';
    if (Array.isArray(c.actions)) return 'actions';
    if (c.macro != null) return 'macro';
    if (c.ref != null) return 'ref';
  }
  return 'unknown';
};

/* 校验弹出菜单 profile */
function popupDefinitions(profile, shared, section) {
  return Object.assign(Object.create(null), shared && FE.isPlainObject(shared[section]) ? shared[section] : {},
    profile && FE.isPlainObject(profile[section]) ? profile[section] : {});
}

FE.validatePopupProfile = function (pp, shared) {
  var errors = [], warnings = [];
  function err(m) { errors.push(m); }
  function warn(m) { warnings.push(m); }
  if (!FE.isPlainObject(pp)) { err('弹出菜单不是 JSON 对象'); return { errors: errors, warnings: warnings }; }
  if (pp.type != null && pp.type !== 'foxy.popup-profile') {
    err('type 必须为 "foxy.popup-profile"，当前为 ' + JSON.stringify(pp.type));
  }
  var schemas = FE.isPlainObject(pp.schemas) ? pp.schemas : {};
  var schemaNames = Object.keys(schemas);
  /* 文档/schema：schemas 必须含 default 分组（状态回退链的最终来源） */
  if (!schemaNames.length) err('schemas 不能为空');
  else if (!FE.isPlainObject(schemas['default'])) {
    err('schemas 必须包含 default 分组（它是状态回退链的最终来源）');
  }
  var actions = popupDefinitions(pp, shared, 'actions');
  var macros = popupDefinitions(pp, shared, 'macros');
  var keys = popupDefinitions(pp, shared, 'keys');
  Object.keys(pp.actions || {}).forEach(function (an) {
    if (FE.validateAction) FE.validateAction(actions[an], '弹出菜单动作 “' + an + '”', err, null);
  });

  /* 校验一个候选数组；baseWhere 为该数组的定位前缀 */
  function checkCandList(list, baseWhere) {
    if (!Array.isArray(list)) { err(baseWhere + ' 必须是数组'); return; }
    list.forEach(function (c, ci) {
      var where = baseWhere + '[' + ci + ']';
      if (c == null) { err(where + ' 候选不能为 null'); return; }
      if (typeof c !== 'string' && !FE.isPlainObject(c)) { err(where + ' 候选必须是字符串或对象'); return; }
      if (FE.isPlainObject(c)) {
        if (typeof c.action === 'string' && !actions[c.action]) err(where + ' 引用动作名不存在: ' + c.action);
        if (FE.isPlainObject(c.action) && FE.validateAction) FE.validateAction(c.action, where + '.action', err, null);
        /* actions 数组形式（文档：Object items may use action, actions, macro, or ref） */
        if (c.actions != null) {
          if (!Array.isArray(c.actions)) err(where + ' 的 actions 必须是数组');
          else if (FE.validateAction) c.actions.forEach(function (a, ai) { FE.validateAction(a, where + '.actions[' + ai + ']', err, null); });
        }
        if (c.action == null && c.actions == null && c.macro == null && c.ref == null) err(where + ' 对象候选缺少 action / actions / macro / ref');
        if (c.macro != null && !Object.prototype.hasOwnProperty.call(macros, c.macro)) {
          if (shared) err(where + ' 找不到宏：' + c.macro);
          else warn(where + ' 未载入定义宏 “' + c.macro + '” 的共享文件');
        }
        if (c.ref != null && !Object.prototype.hasOwnProperty.call(keys, c.ref) && !Object.prototype.hasOwnProperty.call(FE.BUILTIN_KEYS, c.ref)) {
          if (shared) err(where + ' 找不到共享键：' + c.ref);
          else warn(where + ' 未载入定义按键 “' + c.ref + '” 的共享文件');
        }
      }
    });
  }

  schemaNames.forEach(function (sn) {
    var s = schemas[sn];
    if (!FE.isPlainObject(s)) { err('schema “' + sn + '” 不是对象'); return; }
    Object.keys(s).forEach(function (pk) {
      var entry = s[pk];
      var base = 'schema “' + sn + '” 按键 “' + pk + '”';
      /* 裸数组简写：整个候选列表即 normal 状态（schema 里 candidateArray 是 keyCandidates 的一种） */
      if (Array.isArray(entry)) { checkCandList(entry, base); return; }
      if (!FE.isPlainObject(entry)) { err(base + ' 不是对象（必须是候选数组或 { normal, shifted } 对象）'); return; }
      /* schema 里该对象 additionalProperties:false —— 只认 normal / shifted */
      Object.keys(entry).forEach(function (st) {
        if (st !== 'normal' && st !== 'shifted') {
          err(base + ' 含不支持的状态 “' + st + '”（仅支持 normal / shifted）');
        }
      });
      ['normal', 'shifted'].forEach(function (st) {
        if (entry[st] === undefined || entry[st] === null) return; /* null = 显式清除 */
        checkCandList(entry[st], base + ' 的 ' + st);
      });
    });
  });
  return { errors: errors, warnings: warnings };
};

/* 查找候选（状态回退：schema[state] → default[state] → schema.normal → default.normal） */
FE.popupCandidates = function (pp, schemaName, popupKey, shifted) {
  var schemas = (pp && FE.isPlainObject(pp.schemas)) ? pp.schemas : {};
  var s = schemas[schemaName];
  var d = schemas['default'];
  if (s && s[popupKey] !== undefined && !FE.isPlainObject(s[popupKey])) return Array.isArray(s[popupKey]) ? s[popupKey] : null;
  function stateOf(holder, st) {
    if (!holder) return undefined;
    var e = holder[popupKey];
    if (Array.isArray(e)) return e;
    if (!FE.isPlainObject(e)) return undefined;
    return e[st];
  }
  var st = shifted ? 'shifted' : 'normal';
  var v = stateOf(s, st);
  if (v === undefined) v = stateOf(d, st);
  if (v === undefined && st === 'shifted') {
    v = stateOf(s, 'normal');
    if (v === undefined) v = stateOf(d, 'normal');
  }
  return Array.isArray(v) ? v : null;
};

/* ================================================================
 * UI 部分
 * ================================================================ */
if (typeof document === 'undefined' || typeof window === 'undefined' ||
    !document.getElementById('popup-keys')) {
  return;
}
var state = FE.state;
var h = FE.h, clearEl = FE.clearEl, $ = FE.$;

function pmutate(fn) { FE.mutate(fn); }

/* 取某 popupKey 在某 schema 下的"整键编辑体"（供标签页卡片与按键对话框共用）。
 * 返回 { host, hasAny }：host 是装好 normal/shifted 两行编辑器的容器；
 * schema 缺此键时 host 只装提示行并带"一键创建"按钮。
 * opts.onChanged(): 发生增删改后回调（调用方可据此刷新外层，如重建对话框表单）。 */
function buildPopupKeyEditor(schemaName, pk, opts) {
  opts = opts || {};
  var P = pp();
  schemaName = FE.popupSchemaName(P, schemaName);
  var schema = P.schemas[schemaName];
  var host = h('div', { class: 'popup-key-editor' });
  var usedRefs = collectLayoutPopupKeys()[pk];
  var usedLabels = FE.popupUsageLabels(usedRefs);
  /* 标题行：键名 + 布局使用处 + 预览跳转 */
  host.appendChild(h('div', { class: 'section-head' },
    h('span', { class: 'section-title' },
      h('code', null, pk),
      usedLabels.length ? h('span', { class: 'def-badges', title: usedLabels.join('\n') }, ' · 布局使用 ' + usedLabels.length + ' 处') : null),
    h('span', { class: 'section-tools' },
      h('button', {
        type: 'button', class: 'icon-button', title: '查看这个键的弹出效果', 'aria-label': '预览 ' + pk + ' 的弹出效果',
        onclick: function () {
          state.popupSelKey = pk;
          renderPopupPreview();
          var preview = $('popup-preview');
          preview.parentNode.open = true;
          if (FE.cancelScrollRestore) FE.cancelScrollRestore();
          var selector = preview.querySelector('select');
          if (selector && selector.focus) selector.focus({ preventScroll: true });
          if (preview.parentNode.scrollIntoView) preview.parentNode.scrollIntoView({ block: 'start' });
        }
      }, '👁'))));
  var entry = schema ? schema[pk] : null;
  if (!entry) {
    host.appendChild(h('div', { class: 'status warn' },
      '当前 schema（' + schemaName + '）未定义该键，弹出时按回退链查找。'));
    host.appendChild(h('button', {
      type: 'button', class: 'mini-button',
      onclick: function () {
        pmutate(function () { pp().schemas[schemaName][pk] = { normal: [] }; });
        if (typeof opts.onChanged === 'function') opts.onChanged();
      }
    }, '在此 schema 下创建空键'));
    return { host: host, hasAny: false };
  }
  ['normal', 'shifted'].forEach(function (st) {
    host.appendChild(stateRow(P, schemaName, pk, st));
  });
  return { host: host, hasAny: true };
}
FE.buildPopupKeyEditor = buildPopupKeyEditor;

function pp() {
  if (!state.popupProfile) state.popupProfile = FE.normalizePopupProfile({});
  else state.popupProfile = FE.normalizePopupProfile(state.popupProfile);
  return state.popupProfile;
}

/* popup schema 允许 `"q": [ ... ]` 作为 normal 候选的简写。
 * UI 写路径不能把 normal/shifted 属性挂到数组上：JSON.stringify 会直接丢掉
 * 这些非索引属性。normal 继续原地使用裸数组，写 shifted 时再升级为对象。 */
function popupStateArray(entry, st) {
  if (Array.isArray(entry)) return st === 'normal' ? entry : null;
  if (FE.isPlainObject(entry) && Array.isArray(entry[st])) return entry[st];
  return null;
}
function ensurePopupStateArray(schema, pk, st) {
  var entry = schema[pk];
  if (Array.isArray(entry)) {
    if (st === 'normal') return entry;
    entry = { normal: entry };
    schema[pk] = entry;
  }
  if (!FE.isPlainObject(entry)) {
    entry = {};
    schema[pk] = entry;
  }
  if (!Array.isArray(entry[st])) entry[st] = [];
  return entry[st];
}
function removePopupStateArray(schema, pk, st) {
  var entry = schema[pk];
  if (Array.isArray(entry)) {
    if (st === 'normal') entry.length = 0;
    return;
  }
  if (FE.isPlainObject(entry)) delete entry[st];
}

function setPopupStatus(msg, kind) {
  var el = $('popup-status');
  if (!el) return;
  clearEl(el);
  el.className = 'status ' + (kind || '');
  el.append(msg || '');
}

/* ---------------- 布局联动：收集布局中使用的 popupKey ----------------
 * 返回 `{ popupKey: [{ label, loc }] }`。
 * loc 供「使用数」弹窗跳转：布局按键给布局坐标（locateIssue 用），
 * 按键定义给 { defKind:'key', defName }（jumpToDef 用）。
 * ⚠️ 值从「字符串数组」升级成「对象数组」是为了支持跳转；调用方要 labels
 * 时用 FE.popupUsageLabels(used[pk])，别再直接 join。 */
FE.popupUsageLabels = function (refs) {
  return (Array.isArray(refs) ? refs : []).map(function (r) {
    return r && r.label != null ? String(r.label) : String(r);
  });
};

function collectLayoutPopupKeys() {
  var found = {};
  var profile = state.profile;
  if (!profile) return found;
  function add(pk, label, loc) {
    if (found[pk] === undefined) found[pk] = [];
    found[pk].push({ label: label, loc: loc });
  }
  function popupKeysOf(c) {
    var out = [];
    if (!FE.isPlainObject(c)) return out;
    if (FE.isPlainObject(c.longPress) && c.longPress.popupKey != null && c.longPress.popupKey !== '') out.push(c.longPress.popupKey);
    if (FE.isPlainObject(c.override)) out = out.concat(popupKeysOf(c.override));
    if (Array.isArray(c.variants)) c.variants.forEach(function (v) { out = out.concat(popupKeysOf(v)); });
    return out;
  }
  /* 按键定义：挂在定义自身（含变体里写的 longPress） */
  Object.keys(profile.keys || {}).forEach(function (kn) {
    var kd = profile.keys[kn];
    popupKeysOf(kd).forEach(function (lp) { add(lp, '按键定义 ' + kn, { defKind: 'key', defName: kn }); });
  });
  function walkSections(sections, layoutName, isSplit) {
    (Array.isArray(sections) ? sections : []).forEach(function (s, si) {
      if (!FE.isPlainObject(s)) return;
      function take(k, ki, rowIdx, group, where) {
        var ev = FE.evalPlacement(k, FE.NEUTRAL_STATUS);
        var lp = (ev.eff && FE.isPlainObject(ev.eff.longPress)) ? ev.eff.longPress.popupKey : null;
        if (lp == null || lp === '') return;
        add(lp, where, {
          layout: layoutName, isSplit: !!isSplit,
          sectionIndex: si, rowIndex: rowIdx, keyIndex: ki, group: group
        });
      }
      if (s.type === 'rows') {
        FE.rowsOfSection(s).forEach(function (row, ri) {
          row.keys.forEach(function (k, ki) {
            take(k, ki, ri, 'rows', layoutName + ' 区段' + si + ' 行' + ri + ' 键' + ki);
          });
        });
      } else if (s.type === 'grid' && Array.isArray(s.keys)) {
        s.keys.forEach(function (k, ki) {
          take(k, ki, null, 'grid', layoutName + ' 区段' + si + ' 网格键' + ki);
        });
      }
    });
  }
  Object.keys(profile.layouts || {}).forEach(function (ln) {
    var L = profile.layouts[ln];
    if (!FE.isPlainObject(L)) return;
    walkSections(L.sections, ln, false);
    if (FE.isPlainObject(L.split)) walkSections(L.split.sections, ln, true);
  });
  return found;
}

/* ---------------- 渲染 ---------------- */
function renderPopupTab() {
  renderPopupToolbar();
  renderPopupKeys();
  renderPopupPreview();
  renderPopupJson();
  renderPopupValidation();
}

function renderPopupToolbar() {
  var author = $('popup-author');
  if (author && document.activeElement !== author) {
    author.value = pp().author != null ? String(pp().author) : '';
  }
  var sel = $('popup-schema');
  if (!sel) return;
  clearEl(sel);
  Object.keys(pp().schemas).forEach(function (sn) {
    sel.appendChild(h('option', { value: sn }, sn));
  });
  if (!pp().schemas[state.popupSchema]) state.popupSchema = FE.popupSchemaName(pp(), state.popupSchema);
  sel.value = state.popupSchema;
}

/* 搜索匹配文本 = popupKey + 各候选的显示标签。
 * 所以「搜 q」能命中键名，「搜 ā」能命中把它作为候选的那个键。 */
function popupMatchText(pk, entry) {
  var parts = [pk];
  function take(list) {
    (Array.isArray(list) ? list : []).forEach(function (c) {
      parts.push(FE.popupCandidateLabel(c));
      parts.push(FE.popupCandidateSummary(c));
    });
  }
  if (Array.isArray(entry)) take(entry);
  else if (FE.isPlainObject(entry)) { take(entry.normal); take(entry.shifted); }
  return parts.join(' ');
}

/* 「使用数」的数据源：哪些布局/按键定义用了这个 popupKey。
 * 与 buildRefIndex 无关（popupKey 不是 ref），所以直接由 collectLayoutPopupKeys
 * 的 refs 拼出弹窗要的形状，并给 collapsibleDefItem 传 usageKind:null +
 * onUsage —— 见 app.js 里那段注释。 */
function popupUsageOf(refs) {
  var items = (Array.isArray(refs) ? refs : []).map(function (r) {
    return { label: r.label, loc: r.loc };
  });
  return { count: items.length, items: items };
}

function renderPopupKeys() {
  var host = $('popup-keys');
  if (!host) return;
  /* 候选 chip 跟随键盘主题（与布局编辑同套规则）：host 打类，见 app.js syncEditorTheme */
  if (FE.syncEditorTheme) FE.syncEditorTheme();
  else { host.classList.remove('theme-dark', 'theme-light'); host.classList.add(FE.state.theme === 'light' ? 'theme-light' : 'theme-dark'); }
  clearEl(host);
  var P = pp();
  var schema = P.schemas[state.popupSchema];
  if (!schema) { state.popupSchema = FE.popupSchemaName(P, state.popupSchema); schema = P.schemas[state.popupSchema] || {}; }
  var used = collectLayoutPopupKeys();
  var all = Object.keys(schema).sort();
  var filter = FE.defFilterValue('popup-filter');
  var names = FE.defMatch(all, filter, function (pk) { return popupMatchText(pk, schema[pk]); });
  FE.appendMatchHint(host, names.length, all.length, filter, 'popupKey');

  /* 与按键定义 / 动作宏三页同构：默认**全部折叠**，展开态记在
   * state.openPopupKeys，重渲染后保持用户当前的视图。
   * 懒建由 collapsibleDefItem 负责 —— 气泡示例有 26+ 个键、每键两个状态行，
   * 全量建出来会白烧 CPU（同 §动作与宏 的性能陷阱）。 */
  var openSet = FE.ensureOpenSet('openPopupKeys');
  names.forEach(function (pk) {
    var refs = used[pk];
    host.appendChild(popupKeyCard(P, state.popupSchema, pk, refs, openSet));
  });
  if (!names.length && !filter) {
    host.appendChild(h('div', { class: 'status' }, '这个方案还没有弹出键。可在上方添加，也可补齐布局用到的键。'));
  }

  /* 从布局使用处一键补齐缺失的键（过滤时不显示，避免与筛选结果混淆） */
  var missing = filter ? [] : Object.keys(used).filter(function (k) { return !schema[k]; });
  if (missing.length) {
    host.appendChild(h('div', { class: 'popup-missing' },
      h('details', { class: 'module-more' }, h('summary', { class: 'st-warn' }, '查看布局用到的 ' + missing.length + ' 个缺失键'),
        h('div', { class: 'status' }, missing.join('、'))),
      h('button', {
        class: 'mini-button', onclick: function () {
          pmutate(function () {
            missing.forEach(function (k) { schema[k] = { normal: [] }; });
          });
        }
      }, '一键补齐')));
  }
}

function popupKeyCard(P, schemaName, pk, refs, openSet) {
  var usage = popupUsageOf(refs);
  return FE.collapsibleDefItem(pk, null, openSet, {
    extraClass: 'popup-key-card',
    section: 'popupKeys',
    summaryTitle: '展开并配置弹出菜单键「' + pk + '」',
    usageKind: null,          /* 数据源不是 refIndex，别挂 data-* */
    usageTitle: '查看哪些布局用到了这个 popupKey',
    usage: usage,
    onUsage: function () {
      FE.showUsageDialog('弹出菜单键 “' + pk + '” 的使用情况', popupUsageOf(refs));
    },
    confirmDelete: '删除 popupKey “' + pk + '”？',
    onDelete: async function () {
      var ok = await FE.uiConfirm('删除 popupKey “' + pk + '”？', { title: '删除按键', danger: true, okLabel: '删除' });
      if (!ok) return;
      pmutate(function () { delete pp().schemas[schemaName][pk]; });
    },
    build: function (body) {
      body.appendChild(buildPopupKeyEditor(schemaName, pk, {}).host);
    }
  });
}

function stateRow(P, schemaName, pk, st) {
  var entry = P.schemas[schemaName] && P.schemas[schemaName][pk];
  if (!entry) return h('div', { class: 'status error' }, '当前 schema 中不存在该键');
  var arr = popupStateArray(entry, st);
  var row = h('div', { class: 'popup-state-row' });
  row.appendChild(h('span', { class: 'popup-state-name', title: st === 'normal' ? '常规状态候选' : 'Shift 状态候选（缺省回退到 normal）' },
    st === 'normal' ? '常规' : 'Shift'));
  var chips = h('div', { class: 'chip-box popup-cands' });
  if (arr === null) {
    chips.appendChild(h('span', { class: 'status' }, '（未定义，回退' + (st === 'shifted' ? '到常规' : '自 default schema') + '）'));
  } else if (!arr.length) {
    chips.appendChild(h('span', { class: 'status' }, '（空）'));
  } else {
    arr.forEach(function (c, ci) {
      chips.appendChild(candidateChip(P, schemaName, pk, st, ci, c, arr));
    });
  }
  chips.appendChild(h('button', {
    class: 'chip chip-add', title: '添加候选',
    onclick: function () { openCandidateDialog(P, schemaName, pk, st, -1, null); }
  }, '+'));
  row.appendChild(chips);
  if (arr !== null) {
    row.appendChild(h('button', {
      class: 'mini-button', title: '删除整个 ' + st + ' 候选列表',
      onclick: function () {
        pmutate(function () { removePopupStateArray(pp().schemas[schemaName], pk, st); });
      }
    }, '清空'));
  } else {
    row.appendChild(h('button', {
      class: 'mini-button', title: '添加 ' + st + ' 候选列表',
      onclick: function () {
        pmutate(function () { ensurePopupStateArray(pp().schemas[schemaName], pk, st); });
      }
    }, '启用'));
  }
  return row;
}

function candidateChip(P, schemaName, pk, st, ci, c, arr) {
  var kind = FE.popupCandidateKind(c);
  var kindBadge = kind === 'text' ? '' : ({ 'action-name': '动作', 'action': '动作', 'macro': '宏', 'ref': '引用' })[kind] || '';
  var chip = h('div', {
    class: 'chip popup-cand' + (kind === 'text' ? '' : ' chip-fn'),
    title: FE.popupCandidateSummary(c),
    onclick: function () {
      if (FE.pointerDragSuppressClick && FE.pointerDragSuppressClick()) return;   /* 刚拖动完，不当作点击 */
      openCandidateDialog(P, schemaName, pk, st, ci, c);
    }
  },
    h('span', { class: 'chip-label' }, FE.popupCandidateLabel(c) || '？'),
    kindBadge ? h('span', { class: 'chip-badges' }, kindBadge) : null,
    h('span', { class: 'cand-idx' }, String(ci + 1)));
  /* 拖动排序（与布局 chip 同一套手感）：同一 popupKey 下常规/Shift 两行之间可互拖，
   * 落到另一候选前；`+` 添加键不认（它没有 __candLoc）。顺序调整直接拖动，不再设 ◀ ▶ 按钮 */
  chip.__candLoc = { schema: schemaName, pk: pk, st: st, ci: ci };
  if (FE.attachPointerDrag) {
    try {
      FE.attachPointerDrag(chip, {
        dropTarget: function (x, y) { return candDropTarget(x, y, schemaName, pk); },
        onDrop: function (target) { performCandDrop({ schema: schemaName, pk: pk, st: st, ci: ci }, target); }
      });
    } catch (e) { /* 拖动基座异常不影响点击编辑 */ }
  }
  return chip;
}

/* 候选拖动落点：命中同一 popupKey 下的另一候选 → 插入其前（含跨常规/Shift 行）。
 * 只认带 __candLoc 且 schema/pk 相同的 chip；`+` 添加键与别处的不认。 */
function candDropTarget(x, y, schemaName, pk) {
  if (!FE.elemFromPoint || !FE.findAncestor) return null;
  var from = FE.elemFromPoint(x, y);
  if (!from) return null;
  var chip = FE.findAncestor(from, function (n) { return n.__candLoc != null; });
  if (chip && chip.__candLoc.schema === schemaName && chip.__candLoc.pk === pk) {
    return { kind: 'before', loc: chip.__candLoc, el: chip, markClass: 'drop-before' };
  }
  return null;
}

/* 执行候选拖动：从源数组取出插入目标位置。跨行时目标索引要按目标数组算；
 * 同行且从前往后拖时扣除取出的一位（与 performChipDrop 同一套换算）。 */
function performCandDrop(from, target) {
  if (!target || target.kind !== 'before') return;
  var to = target.loc;
  if (to.schema !== from.schema || to.pk !== from.pk) return;
  if (to.st === from.st && to.ci === from.ci) return;
  pmutate(function () {
    var schema = pp().schemas[from.schema];
    if (!FE.isPlainObject(schema)) return;
    var entry = schema[from.pk];
    if (!FE.isPlainObject(entry) && !Array.isArray(entry)) return;
    var src = popupStateArray(entry, from.st), dst = popupStateArray(entry, to.st);
    if (!Array.isArray(src) || !Array.isArray(dst)) return;
    var item = src.splice(from.ci, 1)[0];
    if (item === undefined) return;
    var idx = to.ci;
    if (to.st === from.st && from.ci < to.ci) idx = to.ci - 1;
    idx = Math.max(0, Math.min(idx, dst.length));
    dst.splice(idx, 0, item);
  });
}
FE.performCandDrop = performCandDrop;

/* ---------------- 候选编辑对话框 ---------------- */
function openCandidateDialog(P, schemaName, pk, st, ci, cand, cached) {
  var isNew = ci < 0;
  var kind0 = isNew ? 'text' : FE.popupCandidateKind(cand);
  /* 可比较快照（纯读取，不触发校验弹窗）：类型 + 各分支的编辑内容。
   * ⚠️ 返回**原始值**，不要自己 FE.stableJson —— 守卫内部会序列化，
   * 重复序列化（双重编码）会让「没改」被判成「改了」，把用户拦在确认框里。
   * actions 分支要连 JSON 片段编辑器的**原文**一起比：用户改的是文本，
   * 要等点「保存」才写回 draft.actionsArr，只比 draft 会漏判。 */
  var guard = FE.snapshotGuard(function () {
    return {
      kind: kindSel.value,
      text: draft.text,
      label: draft.label,
      action: actionEditor ? actionEditor.getValue() : null,
      actions: draft.actionsArr,
      actionsRaw: actionsEditor ? actionsEditor.getValue() : null,
      actionName: draft.actionName,
      macro: draft.macro,
      ref: draft.ref
    };
  });
  var modal = FE.openModal({
    title: (isNew ? '添加' : '编辑') + '候选 · ' + pk + ' / ' + (st === 'normal' ? '常规' : 'Shift'),
    wide: true,
    onBeforeClose: guard.onBeforeClose
  });
  modal.el.__draftSnapshot=function(){return {kind:'popup-candidate',schema:schemaName,pk:pk,st:st,ci:ci,cand:cand,fields:FE.readEditorFields(modal.body)};};
  var draft = { kind: kind0, text: '', label: '', actionObj: null, actionName: '', macro: '', ref: '', actionsArr: null, extra: {} };
  if (!isNew) {
    if (kind0 === 'text') draft.text = String(cand);
    else {
      draft.label = cand.label != null ? String(cand.label) : '';
      if (kind0 === 'action-name') draft.actionName = String(cand.action);
      if (kind0 === 'action') draft.actionObj = FE.deepClone(cand.action);
      if (kind0 === 'actions') draft.actionsArr = FE.deepClone(cand.actions);
      if (kind0 === 'macro') draft.macro = String(cand.macro);
      if (kind0 === 'ref') draft.ref = String(cand.ref);
       Object.keys(cand).forEach(function (k) {
         if (['label', 'action', 'actions', 'macro', 'ref'].indexOf(k) < 0) draft.extra[k] = FE.deepClone(cand[k]);
       });
    }
  }

  var kindSel = h('select', { class: 'mini-select' });
  [['text', '字符串简写'], ['action', '动作对象'], ['actions', '动作序列（actions 数组）'], ['action-name', '动作名（actions 里定义的）'], ['macro', '宏调用（definitions.json）'], ['ref', '共享键引用（definitions.json）']]
    .forEach(function (o) { kindSel.appendChild(h('option', { value: o[0] }, o[1])); });
  kindSel.value = draft.kind;

  var area = h('div', { class: 'gesture-area' });
  var actionEditor = null;
  var actionsEditor = null;
  function buildArea() {
    clearEl(area);
    var k = kindSel.value;
    if (k === 'text') {
      var ti = h('input', { type: 'text', class: 'mini-input wide', value: draft.text, placeholder: '如 ā 或 1' });
      ti.addEventListener('input', function () { draft.text = ti.value; });
      area.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '文本'), ti));
      area.appendChild(h('div', { class: 'status' }, '单个可打印 ASCII 字符发给输入方案作为按键；其他字符串直接上屏。'));
    } else {
      var li = h('input', { type: 'text', class: 'mini-input wide', value: draft.label, placeholder: '显示文本（留空则用动作摘要）' });
      li.addEventListener('input', function () { draft.label = li.value; });
      area.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '显示文本'), li));
      if (k === 'action') {
        actionEditor = FE.buildActionEditor(draft.actionObj, { allowRef: true });
        area.appendChild(h('div', { class: 'form-row' }, actionEditor.el));
      } else if (k === 'actions') {
        /* 动作序列：用 JSON 片段编辑器（体检 + 一键修复），保证 actions 数组可编辑/往返 */
        actionsEditor = FE.buildJsonSnippetEditor({
          value: JSON.stringify(draft.actionsArr && draft.actionsArr.length ? draft.actionsArr : [{ type: 'key', key: 'A' }], null, 2),
          applyOnBlur: true,
          applyAfterFix: true,
          onApply: function (v) { draft.actionsArr = Array.isArray(v) ? v : null; }
        });
        area.appendChild(h('div', { class: 'form-row' }, actionsEditor.el));
        area.appendChild(h('div', { class: 'status' }, '按顺序执行的动作对象数组，例如 [{"type":"key","key":"A","meta":["CTRL"]}]。'));
      } else if (k === 'action-name') {
        var sel = h('select', { class: 'mini-select wide' });
        var available = popupDefinitions(pp(), state.folderDefs, 'actions');
        var acts = Object.keys(available);
        if (draft.actionName && acts.indexOf(draft.actionName) === -1) acts.push(draft.actionName);
        if (!acts.length) sel.appendChild(h('option', { value: '' }, '（尚无动作定义，可在下方 actions JSON 中添加）'));
        acts.forEach(function (n) { sel.appendChild(h('option', { value: n }, n + ' · ' + (available[n] ? FE.actionDisplay(available[n]) : '未解析'))); });
        sel.value = draft.actionName || acts[0] || '';
        draft.actionName = sel.value;
        sel.addEventListener('change', function () { draft.actionName = sel.value; });
        area.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '动作'), sel));
      } else if (k === 'macro') {
        var mi = h('input', { type: 'text', class: 'mini-input wide', value: draft.macro, placeholder: '宏名称（definitions.json）' });
        mi.addEventListener('input', function () { draft.macro = mi.value; });
        area.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '宏'), mi));
      } else if (k === 'ref') {
        var ri = h('input', { type: 'text', class: 'mini-input wide', value: draft.ref, placeholder: '共享键名称（definitions.json）' });
        ri.addEventListener('input', function () { draft.ref = ri.value; });
        area.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '共享键'), ri));
      }
    }
  }
  kindSel.addEventListener('change', buildArea);
  buildArea();

  /* 首轮 UI 建好后记基线 */
  guard.reset();

  modal.body.appendChild(h('div', { class: 'form-row form-inline' }, h('label', { class: 'mini-label' }, '类型'), kindSel));
  modal.body.appendChild(area);
  if(cached)FE.restoreEditorFields(modal.body,cached.fields);

  if (!isNew) {
    modal.toolbar.appendChild(h('button', {
      type: 'button', class: 'danger',
      onclick: function () {
        pmutate(function () {
          var arr = ensurePopupStateArray(pp().schemas[schemaName], pk, st);
          if (arr[ci] !== undefined) arr.splice(ci, 1);
        });
        modal.close();
      }
    }, '删除候选'));
  }
  /* 「取消」走守卫：有改动先确认 */
  modal.toolbar.appendChild(h('button', { type: 'button', onclick: function () { modal.requestClose(); } }, '取消'));
  modal.toolbar.appendChild(h('button', {
    type: 'button', class: 'primary',
    onclick: function () {
      var k = kindSel.value;
      var value;
      if (k === 'text') {
        if (draft.text === '') { FE.uiAlert('请输入文本'); return; }
        value = draft.text;
      } else if (k === 'action') {
        var act = actionEditor ? actionEditor.getValue() : null;
        if (!act) { FE.uiAlert('请配置动作'); return; }
        value = draft.label !== '' ? { label: draft.label, action: act } : { action: act };
      } else if (k === 'actions') {
        if (actionsEditor) actionsEditor.apply();
        if (!Array.isArray(draft.actionsArr) || !draft.actionsArr.length) { FE.uiAlert('请配置至少一个动作（JSON 数组）'); return; }
        value = draft.label !== '' ? { label: draft.label, actions: draft.actionsArr } : { actions: draft.actionsArr };
      } else if (k === 'action-name') {
        if (!draft.actionName) { FE.uiAlert('请选择动作'); return; }
        value = draft.label !== '' ? { label: draft.label, action: draft.actionName } : { action: draft.actionName };
      } else if (k === 'macro') {
        if (!draft.macro) { FE.uiAlert('请输入宏名称'); return; }
        value = draft.label !== '' ? { label: draft.label, macro: draft.macro } : { macro: draft.macro };
      } else {
        if (!draft.ref) { FE.uiAlert('请输入共享键名称'); return; }
        value = draft.label !== '' ? { label: draft.label, ref: draft.ref } : { ref: draft.ref };
       if (value && FE.isPlainObject(value)) {
         Object.keys(draft.extra || {}).forEach(function (name) {
           if (!Object.prototype.hasOwnProperty.call(value, name)) value[name] = FE.deepClone(draft.extra[name]);
         });
       }
      }
      pmutate(function () {
        var schema = pp().schemas[schemaName];
         if (value && FE.isPlainObject(value)) {
           Object.keys(draft.extra || {}).forEach(function (name) {
             if (!Object.prototype.hasOwnProperty.call(value, name)) value[name] = FE.deepClone(draft.extra[name]);
           });
         }
        var arr = ensurePopupStateArray(schema, pk, st);
        if (isNew) arr.push(value);
        else if (arr[ci] !== undefined) arr[ci] = value;
      });
      modal.close();
    }
  }, '保存'));
}

FE.restorePopupCandidate=function(saved){
  var profile=pp(),schema=profile.schemas[saved.schema];
  if(!schema)return false;
  var values=popupStateArray(schema[saved.pk],saved.st);
  var current=saved.ci<0?null:values&&values[saved.ci];
  if(FE.stableJson(current)!==FE.stableJson(saved.cand))return false;
  openCandidateDialog(profile,saved.schema,saved.pk,saved.st,saved.ci,current,saved);return true;
};
/* ---------------- 气泡预览 ---------------- */
function renderPopupPreview() {
  var host = $('popup-preview');
  if (!host) return;
  var previous = host.querySelector('details');
  clearEl(host);
  var P = pp();
  var used = collectLayoutPopupKeys();
  var schema = P.schemas[state.popupSchema] || P.schemas['default'];
  var allKeys = Object.keys(schema).sort();
  Object.keys(used).sort().forEach(function (k) { if (allKeys.indexOf(k) < 0) allKeys.push(k); });
  if (!allKeys.length) {
    host.appendChild(h('div', { class: 'status' }, '没有可预览的 popupKey。'));
    return;
  }
  if (!state.popupSelKey || allKeys.indexOf(state.popupSelKey) < 0) state.popupSelKey = allKeys[0];
  var pk = state.popupSelKey;

  var keySel = h('select', { class: 'mini-select' });
  allKeys.forEach(function (k) { keySel.appendChild(h('option', { value: k }, k + (used[k] ? '（布局在用）' : ''))); });
  keySel.value = pk;
  keySel.addEventListener('change', function () { state.popupSelKey = keySel.value; renderPopupPreview(); });

  var shiftChk = h('input', { type: 'checkbox', class: 'pp-shift' });
  shiftChk.checked = state.popupShifted;
  shiftChk.addEventListener('change', function () { state.popupShifted = shiftChk.checked; renderPopupPreview(); });

  host.appendChild(h('div', { class: 'toolbar' },
    h('label', { class: 'mini-label' }, '按键', keySel),
    h('label', { class: 'mini-label check' }, shiftChk, ' Shift 状态')));

  /* 模拟按键的显示标签：找布局里第一个使用该 popupKey 的按键，
   * 按预览 Shift 开关套 shiftedLabel / 大小写。
   * 布局未使用该键时回退用 popupKey 本身，此时同样套单字符大写规则
   * （Unicode 感知：г→Г；无大小写概念的如 ג/ا 原样返回），
   * 否则 Shift 开关只切气泡、不切按键（见 Shift 下仍显示小写问题）。
   * 注意：只动这个模拟按键的标签；上方候选气泡与下方说明保持原逻辑。 */
  var mockEff = findMockEff(pk);
  var mockLabel = pk;
  if (mockEff) {
    var raw = null;
    try { raw = FE.rawLabelOf(mockEff, FE.NEUTRAL_STATUS); } catch (e) { raw = null; }
    if (raw == null) raw = pk;
    mockLabel = String(raw);
  }
  if (state.popupShifted) {
    if (mockEff && typeof mockEff.shiftedLabel === 'string') mockLabel = mockEff.shiftedLabel;
    else mockLabel = shiftSingleChar(mockLabel);
  }

  var cands = FE.popupCandidates(P, state.popupSchema, pk, state.popupShifted);
  /* 弹出效果预览**全链路跟随主题**（依据 foxy/foxy-render-spec.md §7）：
   *
   * 此前这里只有 kb-dark/kb-light 两档硬编码 CSS，主题里 popup 系与 candidate 系字段
   * 在预览中「零消费」—— 于是「改了主题、键盘预览变了、弹出菜单预览没变」，
   * 两者并排可见不一致。现在按 App 端语义逐元素取主题色：
   *
   *   · 舞台底   = 键盘容器底色（m00.f：key_border_enabled ? altKeyboardColor : keyboardColor）
   *   · 气泡底/字 = popupBackgroundColor / popupTextColor（App 的按键气泡，pt.java:30/39）
   *   · 候选字    = candidateTextColor；候选底 = candidateBackgroundColor
   *   · 首选候选   = candidateHighlightColor 作高亮底（App 里高亮/选中用它，sc.java:1074）
   *   · 空提示    = candidateCommentColor（次要文字）
   *
   * ⚠️ `popupBorderColor` **刻意不画边框**：App 端未找到该字段的消费点
   *   （spec §7.3），为它画框会与手机显示不一致。
   *
   * ⭐ 未导入主题时按 **App 内置默认主题**取色（传 includeBuiltin:true）——
   *   用户要求：预览默认用 App 内置默认主题的深浅色，而不是编辑器自己那套预置色。
   *   App 端没自定义时用的就是内置默认（xw0.java:158-160/189-191），所以这样才像手机。
   * 实时性：主题切换由 pt-theme 联动 renderPopupTab；改按键 colors 经
   *   renderAll→renderPopupTab，均立即反映。 */
  var themeCls = (state.theme === 'light') ? 'kb-light' : 'kb-dark';
  var keyType = (mockEff && mockEff.keyType) ? String(mockEff.keyType).toLowerCase() : 'letter';

  /* 主题字段 → CSS 色串；取不到时返回 null（调用方跳过写样式，交由 CSS 兜底） */
  function themeCss(field) {
    if (!FE.resolveThemeField) return null;
    var r = FE.resolveThemeField(field, { includeBuiltin: true });
    return (r && r.value) ? FE.colorToCss(r.value) : null;
  }
  /* 舞台底：优先用「键盘容器底色」（含 key_border_enabled 联动），
   * 取不到再退回 keyboardColor，最后交给 CSS 类。 */
  var stageBg = null;
  if (FE.resolveKeyboardColor) {
    var kbCol = FE.resolveKeyboardColor(state.keyBorderEnabled, { includeBuiltin: true });
    if (kbCol && kbCol.value) stageBg = FE.colorToCss(kbCol.value);
  }
  if (!stageBg) stageBg = themeCss('keyboardColor');

  var stage = h('div', { class: 'pp-stage ' + themeCls });
  if (stageBg) stage.style.background = stageBg;

  var bubble = h('div', { class: 'pp-bubble' });
  var bubbleBg = themeCss('popupBackgroundColor');
  if (bubbleBg) bubble.style.background = bubbleBg;
  var bubbleFg = themeCss('popupTextColor');
  if (bubbleFg) bubble.style.color = bubbleFg;

  if (!cands || !cands.length) {
    var emptyEl = h('span', { class: 'pp-empty-hint' }, used[pk] ? '（弹出菜单未定义该键的候选）' : '（未定义候选）');
    var emptyFg = themeCss('candidateCommentColor');
    if (emptyFg) emptyEl.style.color = emptyFg;
    bubble.appendChild(emptyEl);
  } else {
    cands.forEach(function (c, idx) {
      var candEl = h('span', {
        class: 'pp-cand' + (idx === 0 ? ' pp-cand-first' : ''),
        title: (idx === 0 ? '首选（大）· ' : '') + FE.popupCandidateSummary(c)
      }, FE.popupCandidateLabel(c) || '？');
      /* 首选用高亮底，其余用候选底；候选字统一用 candidateTextColor */
      var candBg = (idx === 0)
        ? (themeCss('candidateHighlightColor') || themeCss('candidateBackgroundColor'))
        : themeCss('candidateBackgroundColor');
      if (candBg) candEl.style.background = candBg;
      var candFg = themeCss('candidateTextColor');
      if (candFg) candEl.style.color = candFg;
      bubble.appendChild(candEl);
    });
  }
  var keyMock = h('div', { class: 'pp-key kt-' + keyType }, mockLabel);
  /* 该 popupKey 对应布局按键的 colors 覆盖直接套到模拟按键上
   * （与键盘预览同款语义：全局主题 → keyType → 键 colors）。 */
  if (mockEff && FE.applyKeyColors) {
    try { FE.applyKeyColors(keyMock, mockEff, false, state.status); } catch (e) { /* 忽略着色失败 */ }
  }
  var wrap = h('div', { class: 'pp-wrap' }, bubble, keyMock);
  stage.appendChild(wrap);
  host.appendChild(stage);
  var sources = h('details', { class: 'module-more', open: previous && previous.open }, h('summary', null, '候选顺序与按键颜色来源'));
  sources.appendChild(h('div', { class: 'status' }, '状态回退：' + (state.popupShifted ? '当前方案 Shift → 默认方案 Shift → ' : '') + '当前方案常规 → 默认方案常规。' +
    (used[pk] ? '布局使用 ' + used[pk].length + ' 处。' : '布局未使用该键。')));
  host.appendChild(sources);

  /* ---------------- 模拟按键的颜色引用来源 ----------------
   * 用户要求：「弹出菜单那边的按键颜色引用」不能只是写死颜色值，
   * 要真正全链路与主题配置对应。这里把模拟按键每个角色色的**生效值与来源**列出来，
   * 让用户看清「这个颜色是布局按键自己给的，还是主题哪一级给的」。
   *
   * ⚠️ 与按键编辑对话框的区别：**这里只读、不可编辑** ——
   *   模拟按键的颜色属于**布局文件**（该 popupKey 对应的那个布局按键），
   *   要改请到布局页编辑那个按键（下面给跳转按钮）。
   *   而 popup 文件本身**没有**颜色字段（foxy.popup-profile 不含 colors）。 */
  if (FE.resolveKeyColors) {
    var srcBox = h('div', { class: 'pp-color-src status' });
    if (!mockEff) {
      srcBox.appendChild(h('div', null,
        '布局未使用该 popupKey → 无法确定它的键类型与颜色，按键按 LETTER 兜底显示。'));
    } else {
      var st = FE.keyStateOpts ? FE.keyStateOpts(mockEff, state.status, false) : {};
      var res = FE.resolveKeyColors(mockEff, st);
      var rows = [
        ['background', '背景'], ['text', '文字'],
        ['border', '边框'], ['shadow', '阴影']
      ];
      var lines = rows.map(function (r) {
        var info = res.roles[r[0]];
        if (!info || info.value == null) return r[1] + '：未定义（Foxy 端不绘制）';
        return r[1] + '：' + info.value + '　← ' +
          FE.colorSourceLabel(info.source, info.detail);
      });
      if (res.textFromAccent) {
        lines.push('（当前 Shift 激活 → 文字色改用主题 accentColor）');
      }
      srcBox.appendChild(h('div', null, '模拟按键的颜色来源（只读，改主题或改布局按键即同步）：'));
      lines.forEach(function (t) { srcBox.appendChild(h('div', { class: 'pp-color-line' }, t)); });
      srcBox.appendChild(h('button', {
        type: 'button', class: 'mini-button',
        title: '到布局编辑页编辑这个按键的颜色',
        onclick: function () {
          /* 跳到布局页并选中该按键。
           * `used[pk]` 的元素形如 `{label, loc}`，`loc` 就是 FE.jumpToUsage
           * 直接吃的那个对象（布局坐标，或 {defKind, defName} 的定义坐标）——
           * 见 collectLayoutPopupKeys 的 add()。别自己拼 loc，会跳错地方。 */
          var hit = used[pk] && used[pk].length ? used[pk][0] : null;
          if (hit && hit.loc && FE.jumpToUsage) {
            try { FE.jumpToUsage(hit.loc); return; } catch (e) { /* 落回下面的兜底 */ }
          }
          if (FE.activateTab) FE.activateTab('tab-layout');
        }
      }, '到布局页改这个按键的颜色…'));
    }
    sources.appendChild(srcBox);
  }
}

/* Shift 下单字符“大写化”（Unicode 感知，不止 a-z）。
 * 有 shiftedLabel 时调用方优先用 shiftedLabel；这里处理无显式值时的回退：
 * 单个字符且 toUpperCase 能变就变（如 г→Г、ß→SS），无大小写概念的
 * （如希伯来文 ג、阿拉伯文 ا、数字符号）原样返回。 */
function shiftSingleChar(label) {
  var s = String(label == null ? '' : label);
  if (!s) return s;
  var chars = Array.from(s);
  if (chars.length !== 1) return s;
  var up = chars[0].toUpperCase();
  return up !== chars[0] ? up : s;
}
FE.popupShiftSingleChar = shiftSingleChar;

function findMockLabel(pk) {
  var eff = findMockEff(pk);
  if (!eff) return null;
  try { return FE.rawLabelOf(eff, FE.NEUTRAL_STATUS) || null; }
  catch (e) { return null; }
}

/* 供弹出预览用的“第一个使用该 popupKey 的按键 eff”（不应用 Shift，由调用方定） */
function findMockEff(pk) {
  var profile = state.profile;
  if (!profile) return null;
  var best = null;
  function walkSections(sections) {
    return (Array.isArray(sections) ? sections : []).some(function (s) {
      if (!FE.isPlainObject(s)) return false;
      var keys = [];
      if (s.type === 'rows') FE.rowsOfSection(s).forEach(function (row) { keys = keys.concat(row.keys); });
      else if (s.type === 'grid' && Array.isArray(s.keys)) keys = s.keys;
      return keys.some(function (k) {
        var ev = FE.evalPlacement(k, FE.NEUTRAL_STATUS);
        var lp = (ev.eff && FE.isPlainObject(ev.eff.longPress)) ? ev.eff.longPress.popupKey : null;
        if (String(lp) === String(pk)) { best = ev.eff || best; return true; }
        return false;
      });
    });
  }
  Object.keys(profile.layouts || {}).some(function (ln) {
    var L = profile.layouts[ln];
    if (!FE.isPlainObject(L)) return false;
    return walkSections(L.sections) || (FE.isPlainObject(L.split) && walkSections(L.split.sections));
  });
  return best;
}

/* ---------------- JSON 视图 ---------------- */
var popupJsonDirty = false;
FE.readPopupJsonDraft=function(){var e=$('popup-json');return popupJsonDirty&&e?e.value:null;};
FE.restorePopupJsonDraft=function(text){var e=$('popup-json');if(typeof text==='string'&&e){e.value=text;popupJsonDirty=true;}};
function renderPopupJson() {
  var ta = $('popup-json');
  if (!ta) return;
  if (document.activeElement === ta) return;
  if (popupJsonDirty) return;
  ta.value = FE.serializePopupProfile(pp());
}
function setPopupJsonStatus(msg, kind) {
  var el = $('popup-json-status');
  if (!el) return;
  clearEl(el);
  el.className = 'status ' + (kind || '');
  el.append(msg || '');
}

/* ---------------- 校验与布局联动报告 ---------------- */
function renderPopupValidation() {
  var v = FE.validatePopupProfile(pp(), state.folderDefs);
  var used = collectLayoutPopupKeys();
  var schema = pp().schemas[state.popupSchema] || {};
  var missingInPopup = Object.keys(used).filter(function (k) { return !schema[k]; });
  var parts = [];
  if (v.errors.length) parts.push(h('span', { class: 'st-error' }, '✗ ' + v.errors.length + ' 个错误'));
  if (v.warnings.length) parts.push(h('span', { class: 'st-warn' }, ' ⚠ ' + v.warnings.length + ' 个提示'));
  if (!v.errors.length && !v.warnings.length) parts.push(h('span', { class: 'st-ok' }, '✓ 弹出菜单校验通过'));
  parts.push(' · ' + Object.keys(pp().schemas).length + ' 个方案 · ' + Object.keys(schema).length + ' 个键');
  parts.push(' · 布局使用 ' + Object.keys(used).length + ' 个键');
  if (missingInPopup.length) parts.push(h('span', { class: 'st-warn' }, ' · ' + missingInPopup.length + ' 个未定义'));
  var host = $('popup-validation');
  if (host) {
    var previous = host.querySelector('details');
    clearEl(host);
    host.appendChild(h('span', null, parts));
    if (v.errors.length) host.appendChild(h('div', { class: 'st-error' }, v.errors[0]));
    if (v.errors.length < 2 && !v.warnings.length) return;
    var det = h('details', { class: 'module-more', open: previous && previous.open });
    det.appendChild(h('summary', null, v.errors.length ? '其余校验详情' : '查看提示'));
    var list = h('ul', { class: 'meta-list' });
    v.errors.slice(1).forEach(function (m) { list.appendChild(h('li', { class: 'st-error' }, m)); });
    v.warnings.forEach(function (m) { list.appendChild(h('li', { class: 'st-warn' }, m)); });
    det.appendChild(list);
    host.appendChild(det);
  }
}

/* ---------------- 载入/保存 ---------------- */
FE.loadPopupProfileText = function (text, fileName, opts) {
  var p;
  try { p = JSON.parse(FE.sanitizeJsonText(text)); } catch (e) {
    state.lastParseError = e.message;
    setPopupStatus('弹出菜单 JSON 解析失败: ' + e.message, 'error');
    return false;
  }
  if (p && p.type != null && p.type !== 'foxy.popup-profile') {
    var typeMsg = 'type 应为 foxy.popup-profile，当前为 ' + JSON.stringify(p.type);
    state.lastParseError = typeMsg;
    setPopupStatus('这不是弹出菜单文件（' + typeMsg + '）', 'error');
    return false;
  }
  if (!FE.isPlainObject(p)) {
    state.lastParseError = '弹出菜单根节点必须是 JSON 对象';
    setPopupStatus(state.lastParseError, 'error');
    return false;
  }
  if (!Object.prototype.hasOwnProperty.call(p, 'schemas')) {
    state.lastParseError = '这不是弹出菜单文件：缺少 schemas。';
    setPopupStatus(state.lastParseError, 'error');
    return false;
  }
  p = FE.normalizePopupProfile(p);
  function install() {
    state.popupProfile = p;
    if (fileName) {
      state.popupFileName = fileName;
      state.folderPopupPath = (opts && opts.folderPath) || null;
    }
    state.popupSchema = FE.popupSchemaName(p, 'default');
    state.popupSelKey = null;
    popupJsonDirty = false;
  }
  if (opts && opts.deferChange) install(); else FE.mutate(install);
  return true;
};

function initPopupTab() {
  /* 归一化（boot 只存了原始草稿） */
  state.popupProfile = FE.normalizePopupProfile(state.popupProfile || {});

  $('popup-import').addEventListener('click', function () { $('popup-import-file').click(); });
  $('popup-import-file').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      if (FE.loadPopupProfileText(String(reader.result), file.name)) {
        setPopupStatus('已导入 ' + file.name, 'ok');
      }
    };
    reader.readAsText(file, 'utf-8');
  });
  $('popup-export').addEventListener('click', function () {
    function run() {
      var text = FE.serializePopupProfile(pp());
      var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = state.popupFileName || 'popups.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      if(FE.noteFileExport)FE.noteFileExport('popup');
      setPopupStatus('已生成下载 ' + a.download, 'ok');
    }
    if (FE.guardFileExport) FE.guardFileExport('popup', run); else run();
  });

  /* 示例（弹出菜单类） */
  var ex = $('popup-example');
  if (ex) {
    clearEl(ex);
    ex.appendChild(h('option', { value: '' }, '选择弹出菜单示例…'));
    ex.appendChild(h('option', { value: '__builtin__' }, 'Foxy 内置默认弹出菜单'));
    if (FE.EXAMPLE_META) {
      Object.keys(FE.EXAMPLE_META).sort().forEach(function (n) {
        if (FE.EXAMPLE_META[n].kind !== 'popup') return;
        ex.appendChild(h('option', { value: n }, n));
      });
    }
    $('popup-load-example').addEventListener('click', function () {
      var v = ex.value;
      if (!v) { FE.uiAlert('请选择示例'); return; }
      var text = v === '__builtin__' ? FE.DEFAULT_POPUP_TEXT : (FE.EXAMPLE_FILES ? FE.EXAMPLE_FILES[v] : null);
      if (text == null) { setPopupStatus('示例未找到: ' + v, 'error'); return; }
      var name = v === '__builtin__' ? 'default.json' : v;
      if (FE.loadPopupProfileText(text, name)) setPopupStatus('已加载示例 ' + name, 'ok');
    });
  }

  var author = $('popup-author');
  author.addEventListener('change', function () {
    pmutate(function () {
      if (author.value.trim() === '') delete pp().author;
      else pp().author = author.value.trim();
    });
  });

  var schemaSel = $('popup-schema');
  schemaSel.addEventListener('change', function () {
    state.popupSchema = schemaSel.value || 'default';
    renderPopupTab();
  });
  $('popup-schema-add').addEventListener('click', async function () {
    var n = await FE.uiPrompt({
      title: '新建 schema', message: '新 schema 名称（如 luna_pinyin，default 为缺省）：',
      placeholder: 'luna_pinyin', required: true
    });
    if (n == null) return;
    n = String(n).trim();
    if (!n) return;
    if (pp().schemas[n]) { FE.uiAlert('schema 已存在：' + n, { title: '无法新建' }); return; }
    pmutate(function () { pp().schemas[n] = {}; });
    state.popupSchema = n;
  });
  $('popup-schema-del') && $('popup-schema-del').addEventListener('click', async function () {
    var n = state.popupSchema;
    if (n === 'default') { FE.uiAlert('不能删除 default schema', { title: '无法删除' }); return; }
    var ok = await FE.uiConfirm('删除 schema “' + n + '”？', { title: '删除 schema', danger: true, okLabel: '删除' });
    if (!ok) return;
    pmutate(function () {
      delete pp().schemas[n];
      state.popupSchema = 'default';
    });
  });

  /* JSON 应用 / 格式化 */
  var ta = $('popup-json');
  ta.addEventListener('input', function () { popupJsonDirty = true; });
  $('popup-json-apply').addEventListener('click', function () {
    var rep = FE.inspectJsonText(ta.value);
    if (FE.loadPopupProfileText(ta.value)) {
      popupJsonDirty = false;
      setPopupJsonStatus(rep.total
        ? '✓ 已应用（自动修复 ' + rep.total + ' 处问题：' + formatIssueListLocal(rep.issues) + '）'
        : '✓ 已应用', rep.total ? 'warn' : 'ok');
    } else {
      setPopupJsonStatus('✗ 未应用（原文保留）。错误: ' + (FE.state.lastParseError || ''), 'error');
    }
  });
  $('popup-json-format').addEventListener('click', function () {
    var rep = FE.inspectJsonText(ta.value);
    if (!rep.parseOk) {
      setPopupJsonStatus('JSON 无效: ' + (rep.parseError || '') +
        (rep.total ? '（检测到 ' + rep.total + ' 处可修复问题）' : ''), 'error');
      return;
    }
    ta.value = JSON.stringify(JSON.parse(rep.fixedText), null, 2);
    popupJsonDirty = true;
    setPopupJsonStatus(rep.total ? '已格式化并修复 ' + rep.total + ' 处问题（尚未应用）' : '已格式化（尚未应用）', 'ok');
  });

  /* 键列表搜索（与按键定义 / 动作宏三页共用同一套接线：即时过滤 + 按钮兜底 +
   * 框内 ✕ 清空）。wireSearch 在 app.js 模块作用域导出。 */
  if (FE.wireSearch) FE.wireSearch('popup-filter', 'popup-search', renderPopupKeys, 'popup-filter-clear');
  $('popup-add').addEventListener('click', function () {
    var input = $('popup-new'), key = input.value.trim();
    if (!key) { FE.uiAlert('请输入 popupKey'); return; }
    var schema = pp().schemas[state.popupSchema];
    if (schema[key]) { FE.uiAlert('该键已存在: ' + key); return; }
    $('popup-filter').value = '';
    if (FE.syncSearchClear) FE.syncSearchClear('popup-filter');
    FE.ensureOpenSet('openPopupKeys')[key] = true;
    pmutate(function () { schema[key] = { normal: [] }; });
    input.value = '';
    if (FE.scrollToDefItem) FE.scrollToDefItem(key, 'popup-keys', { hold: true });
  });
  $('popup-new').addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); $('popup-add').click(); }
  });

  renderPopupTab();
}
FE.renderPopupTab = renderPopupTab;

/* 供布局编辑器跳转：选中某 popupKey 并切到弹出菜单页。
 * 与 jumpToDef 同理，必须**清掉该页的过滤**并**展开目标卡片** ——
 * 键列表现在默认折叠、且可能正被搜索过滤，不清不展的话跳过来只看得到
 * 一排收起的摘要行（甚至连目标都被筛掉了），用户会以为「点了没反应」。 */
FE.jumpToPopupEditor = function (popupKey) {
  state.popupSelKey = popupKey || state.popupSelKey;
  if (popupKey) {
    var fi = $('popup-filter');
    if (fi && fi.value) { fi.value = ''; if (FE.syncSearchClear) FE.syncSearchClear('popup-filter'); }
    FE.ensureOpenSet('openPopupKeys')[popupKey] = true;
  }
  FE.activateTab('tab-popup');
  renderPopupTab();
  if (popupKey) FE.scrollToDefItem(popupKey, 'popup-keys', { hold: true });
};

function formatIssueListLocal(issues) {
  return issues.map(function (it) {
    var ls = it.lines.slice(0, 6).join('、');
    return it.label + ' ×' + it.count + (ls ? '（第 ' + ls + ' 行）' : '');
  }).join('；');
}

initPopupTab();
})();
