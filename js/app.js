/* 小狐狸 see me — Foxy 键盘布局可视化编辑器
 * app.js — 状态管理、引用解析引擎、变体合并、校验器、预览渲染与编辑器 UI
 *
 * 文件分为两部分：
 *   1. 纯逻辑部分（无 DOM 依赖，Node 测试可直接加载）
 *   2. UI 部分（浏览器中初始化）
 */
(function () {
'use strict';
var FE = (window.FE = window.FE || {});

/* ================================================================
 * 一、通用工具
 * ================================================================ */
function isPlainObject(o) { return Object.prototype.toString.call(o) === '[object Object]'; }
function deepClone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function omit(obj, keys) {
  var out = {};
  if (!isPlainObject(obj)) return out;
  outer: for (var k in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
    for (var j = 0; j < keys.length; j++) if (k === keys[j]) continue outer;
    out[k] = obj[k];
  }
  return out;
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
FE.isPlainObject = isPlainObject;
FE.deepClone = deepClone;
FE.omit = omit;
FE.clamp = clamp;

/* `switch_layout` / `switch_layout_once` 的**保留布局名**（基线 foxy-app-baseline.md §2.4）。
 *
 * 下游 `cv.I(String)` 按字符串分派时**优先把这三个名字当作符号 / emoji / 颜文字面板**，
 * 即使该动作来自 `switch_layout` 也一样（`cv.java:821-873`、`fo.java:587-597`）。
 * 后果：用户**无法**通过 `switch_layout` 打开一个名字恰好叫 symbols/emoji/kaomoji
 * 的自定义布局 —— 请求会被符号面板分支截胡（基线 §2.4 已确认此副作用）。
 *
 * 因此这份清单两处都用：
 *   · 校验 `switch_layout` / `switch_layout_once` 时**豁免**"目标不存在"（这三个名字合法，指面板而非布局）；
 *   · 布局**新建 / 复制 / 重命名**时**直接拦下**并说明原因 —— 否则用户能造出一份
 *     永远打不开的布局，且要到手机上才发现。 */
FE.RESERVED_LAYOUT_NAMES = ['symbols', 'emoji', 'kaomoji'];

/* ================================================================
 * 二、编辑器状态
 * ================================================================ */
var NEUTRAL_STATUS = { composing: false, ascii_mode: false, disabled: false };
var previewSwitchStates = { ascii_mode: ['中文', '西文'], full_shape: ['半角', '全角'], ascii_punct: ['。，', '．，'] };
FE.previewSwitchStates = previewSwitchStates;
var state = {
  profile: null,          // 当前布局 profile（foxy.keyboard-layout JSON）
  fileName: 'foxy-layout.json',
  folderPlan: null,       // 「导入文件夹」的识别结果（FE.planFolderImport 产物）
  folderDefs: null,       // 该文件夹里的共享 definitions.json（导出时用于还原分包）
  folderLayoutPath: null, // 当前正在编辑的包内布局文件路径
  folderDefsPath: null,   // 该文件夹里选用的共享定义路径（definitions/*.json 多 profile 时）
  folderPopupPath: null,
  folderToolbar: null,    // 该文件夹里的工具栏文件（foxy.toolbar）识别结果，供预览用
  folderHint: null,       // 需补选文件夹时的提示文案（null = 不提示，由 renderFolderOps 派生渲染）
  layoutName: null,       // 当前正在编辑/预览的命名布局
  /* 预览的「键盘状态」模拟。shift 是历史字段（决定 shiftedLabel / 弹出候选），
   * 同时镜像 modifiers.SHIFT；modifiers 是本轮按规范扩出来的四修饰键模拟表
   * （SHIFT/CTRL/ALT/META，对应 key.modifier 的合法取值）。 */
  status: { composing: false, ascii_mode: false, disabled: false, shift: false, schemaId: 'pinyin_simp', schemaName: '袖珍简化字拼音',
    modifiers: { SHIFT: false, CTRL: false, ALT: false, META: false } },
  statusSample: '袖珍简化字拼音',
  theme: 'light',
  includeType: true,
  sel: null,              // 选中按键 {s, r, k}
  batchMode: false,       // 显式多选模式，手机与桌面共用；仅本次页面会话
  batchKeys: [],          // 同一布局片段的放置坐标，不修改共享定义
  batchTarget: null,      // {layoutName, split}：批量操作的作用范围
  batchContext: null,     // 选择时的文档版本与预览范围，改变后清除旧坐标
  keyClipboard: null,     // 当前文件内复制的外观/附加手势，不使用系统剪贴板
  batchMessage: '',       // 批量操作反馈，不导出或缓存
  editSession: null,      // 当前按键编辑会话；草稿不写入 Foxy 文档
  editorController: null, // 挂载的编辑器及离开守卫，不序列化 DOM
  inspectorOpen: true,    // 面板外壳独立于按键选择；默认显示空面板
  suspendedEdits: [],     // 模式变化或取消选择时暂存的未应用按键草稿
  recoveredEdit: null,    // 刷新后待用户恢复的未应用会话
  saveStatus: 'idle',     // idle / saved / error，浏览器存储结果
  savedAt: null,
  exportBaselines: {},    // 各文件最近生成下载的序列化值，不含预览状态
  recoveredWorkspace: null, // 当前页签、未应用文本与编辑表单的恢复数据
  recoveredForms: [],    // 无法自动重开的高级窗口输入，保留为可复制的本地恢复记录
  cacheRestoring: false, // 恢复过程中不覆盖持久化草稿
  recoveredJson: null,    // 未应用 JSON 文本，独立于已应用 profile
  documentRevision: 0,    // 提交/撤销后递增，防止会话向旧位置写回
  validation: { errors: [], warnings: [] },
  compiled: null,         // 预览的编译产物（FE.compileLayout 结果，随时可重建）
  history: [],
  future: [],
  splitMode: false,       // 分体键盘：预览与区段编辑作用于 split 片段
  /* 横屏预览（工具栏「横屏」复选）：容器加宽到分体宽度、按键按 flex 拉宽，
   * 但**仍渲染当前常规布局**，不切到 split 片段 —— 这是它与 splitMode 的唯一区别。
   * 用来查看同一套布局在宽屏下的观感（键会被拉得很宽），无需先造一份 split 片段。 */
  landscapeMode: false,
  portraitW: null,      // 当前视口中常规键盘的实际宽度；预览隐藏时沿用上次测量值
  previewHeightPct: 29,
  previewMainLabelPct: 56,
  previewAnnotations: false,
  popupProfile: null,     // 弹出菜单 profile（foxy.popup-profile JSON，由 popup-editor.js 管理）
  popupFileName: 'popups.json',
  popupSchema: 'default', // 弹出菜单当前编辑的 schema
  popupSelKey: null,      // 弹出菜单预览选中的 popupKey
  popupShifted: false,    // 弹出菜单预览使用 shifted 候选
  /* 「动作与宏」页的展开状态：默认全部折叠，只记展开中的名字。
   * 用对象（集合语义）而非数组，避免重复与顺序无谓地影响渲染。
   * 新建的条目会自动加入这里，因此新建后默认展开、方便立即编辑。 */
  openActions: null,
  openMacros: null,
  /* 弹出菜单页的键卡片展开态（与动作/宏同理：默认全部折叠，只记展开中的）。
   * 由 popup-editor.js 通过 FE.ensureOpenSet('openPopupKeys') 使用。 */
  openPopupKeys: null,
  /* 主题文档（foxy.keyboard-theme JSON，由 theme-editor.js 管理）。
   * 未导入时必须是 null —— 预览要按"没有主题"走原有硬编码配色，
   * 强造空对象会让预览认为"有主题但字段全空"，行为与从前不同。 */
  themeProfile: null,
  themeFileName: 'theme.json',
  themeSlot: 'light',     // 主题的两套配色槽位（light/dark），**不是** state.theme 那个预览深浅开关
  openThemeGroups: null,  // 主题页 keyTypes 分组的展开态
  /* 键边框开关（基线 §1.3 的 key_border_enabled，默认 true）。
   * ⚠️ 这是 App 的全局设置，**不写进主题 JSON**；这里只为让预览的键盘底色
   * 精确建模（为真用 altKeyboardColor，为假回落 keyboardColor，§1.4）。 */
  keyBorderEnabled: true,
  /* 键描边开关（基线 §1.3 的 key_stroke_enabled，默认 false）。
   * 与 keyBorderEnabled 组合出**三种**画法（`v40.smali` 的 `b()` 已逐分支确证）：
   *   B &&  C → `setStroke(1dp, keyBorderColor)`         描边
   *   B && !C → LayerDrawable[阴影层 + 纯色键面]          **没有 keyBorderColor 边框**（App 默认）
   *   !B      → 纯色圆角块                               无边框无阴影
   * ⚠️ 只有 **B && C** 才画 keyBorderColor 边框 —— 早先"只要 B 就画"是错的
   * （那会在 App 默认外观上凭空多出一圈边框）。 */
  keyStrokeEnabled: false,
  /* ---- 滑动提示开关（App「设置 → 主题效果」；SharedPreferences `foxy_theme`）----
   * 与边框/描边同类：都是 App **全局设置**，**不写进任何 Foxy 文件**。
   * 消费点 `v40.java:515-548`（`i()` 方法）：
   *   `if (xw0.g(ctx)) { if (xw0.f(ctx, dir)) { …显示提示… } }`
   * 即**两级**判定 —— 总开关 `show_swipe_hints`（`xw0.java:180-182`，默认 true）
   * 先拦住一切；总开关开着才逐方向看 `show_swipe_hints_{side,up,down}`
   * （`xw0.java:162-178`，默认各 true）。
   * ⚠️ 方向与键名的映射（`xw0.java:166-176` + `fv0.java:16-23`）：
   *   LEFT(0) / RIGHT(1) → `side`（**左滑右滑共用一个开关**）；UP(2) → `up`；DOWN(3) → `down`。 */
  swipeHints: true,      // show_swipe_hints，默认 true
  swipeHintUp: true,     // show_swipe_hints_up，默认 true
  swipeHintDown: true,   // show_swipe_hints_down，默认 true
  swipeHintSide: true,   // show_swipe_hints_side，默认 true（控制左滑 + 右滑）
  /* ---- 按键外观三项（App「设置 → 键盘外观」的对应项，foxy-render-spec.md §2.7）----
   * App 存在 SharedPreferences `foxy_size`，纵/横屏各一份；编辑器只做**纵屏**那套
   * （预览就是竖屏口径），不写进任何 Foxy 文件 —— 它们纯属预览建模。
   * ⚠️ 取值范围与默认值都有双重佐证，别随手改：
   *   圆角 0–24 默认 6（c50.java:16 滑块；a60.e 校验 <0||>=25 无效；设置页回落 6）
   *   水平 0–16 默认 3（同上；a60.f；回落 3）
   *   垂直 0–16 默认 4（同上；a60.g；回落 4） */
  keyCornerRadiusDp: 6,
  keyGapHorizontalDp: 3,
  keyGapVerticalDp: 4,
  /* 符号 / emoji / 颜文字 catalog 文档（由 symbol-editor.js 管理）。
   * ⚠️ 事实来源是**复数槽**：一个编辑器同时可能编辑三类 catalog，
   * 单数 `symbolProfile` 只是「当前类别」的镜像（symbol-editor 自己维护）。
   * 撤销栈 / 草稿必须存复数槽，否则切过类别就会只存到当前那一类、撤销等于没生效。
   * 未导入时保持 null —— 与主题同理，不要强造空对象。 */
  symbolProfiles: null,   // { kind: profile }
  symbolFileNames: null,  // { kind: 导出文件名 }
  symbolLegacy: null,     // { kind: 是否来自旧格式（顶层数组）}
  symbolProfile: null,    // 当前类别的镜像（与 symbolProfiles[kind] 同一对象）
  symbolKind: 'symbols',  // symbols / emoji / kaomoji
  symbolJsonDrafts: null, // { kind: 未应用 JSON 文本 }，随工作区缓存保存，不写入文档或撤销快照
  openSymbolGroups: null,
  /* 符号面板预览里选中的分组下标（0 起）。仅预览用，不影响 catalog 数据。
   * 之所以存在 state 里：点预览里的分组要能保持选中（重渲染会重建 DOM）。 */
  symbolPreviewGroup: 0,
  /* 当前激活的页签 id。renderPreview 用它决定"渲染键盘还是符号面板"
   * —— App 端符号面板是**整块替换键盘**的（foxy-render-spec.md §8），
   * 不是叠在键盘上的浮层，所以必须是渲染分支而不是附加层。
   * 由 activateTab / boot 维护，初值即 index.html 里默认激活的那个。 */
  activeTab: 'tab-layout',
  /* 「校验详情」折叠块的展开态。renderMeta 每次重渲染都会重建这个 <details>，
   * 所以展开状态必须存在 state 里，否则点条目跳转（会触发 renderAll）
   * 就会把它收起。 */
  metaDetailsOpen: null,
  /* text_editor 预览只在 UI 中派生，不写入布局草稿；结构无效时记录是否显示了 App 内置编辑行。 */
  textEditorPreviewFallback: false,
  textEditorPreviewFrameUnits: null,
  /* ---- 键盘上方工具栏预览（toolbar-preview.js）----
   * App 的工具栏是**键盘正上方**独立的一行（os.java，FrameLayout），不是键面的一部分。
   * 这些字段纯属预览建模，**不写进主题 JSON / 布局 JSON**（与边框/描边开关同一策略）：
   *   previewToolbar          是否在预览里画工具栏（默认画，能让主题作者看到效果）
   *   toolbarIcons            导入的图标 { 按钮id: {icon, activeIcon} }，为空则回落内置矢量
   *   previewFontFamily       导入的符号字体 family 名（挂到 --kb-preview-font）
   *   previewFontName         字体文件名（状态行展示用）
   *   previewFontCoverage     该字体覆盖的码位集合（解析失败为 null，表示"无法解析覆盖度"）
   *   previewFontFontFace     注册到 document.fonts 的 FontFace（清除时 unload） */
  previewToolbar: true,
  toolbarIcons: null,
  /* 工具栏按钮表与显示名：默认走 FE.TOOLBAR_DEFAULT / FE.TOOLBAR_BUTTONS，
   * 导入 foxy.toolbar 后换成源文档的按钮与名称，可在工具栏页独立编辑和导出。 */
  toolbarConfig: null,
  toolbarLabels: null,
  toolbarRaw: null,       // 独立 foxy.toolbar 原文与编辑模型
  toolbarPreviewActive: {}, // 工具栏页的临时激活态，不导出
  toolbarPreviewView: 'main',
  toolbarServiceSlot: 'icon',
  toolbarJsonDraft: null,
  previewThemeImages: null,
  folderResources: null,  // 当前包内布局实际配对的资源与提示
  previewFontFamily: null,
  previewFontName: null,
  previewFontCoverage: null,
  previewFontFontFace: null,
  /* 引用索引缓存（「使用数」用）。按 profile/popupProfile 的**对象引用**比对，
   * 但 mutate 多为就地改属性、引用不变，所以数据变更处必须显式
   * 调 invalidateRefIndex()，只靠引用比对会让计数停在旧值。 */
  _refIdxCache: null
};
FE.state = state;

function syncPreviewModeControls() {
  if (typeof $ !== 'function') return;
  var split = $('pt-split'), landscape = $('pt-landscape');
  if (split) split.checked = state.splitMode;
  if (landscape) landscape.checked = state.landscapeMode;
}
function setSplitModeState(value) {
  if(state.splitMode!==!!value&&FE.suspendKeyEditor)FE.suspendKeyEditor();
  state.splitMode = !!value;
  if (state.splitMode) state.landscapeMode = false;
  syncPreviewModeControls();
  return state.splitMode;
}
function setLandscapeModeState(value) {
  if(state.landscapeMode!==!!value&&FE.suspendKeyEditor)FE.suspendKeyEditor();
  state.landscapeMode = !!value;
  if (state.landscapeMode) state.splitMode = false;
  syncPreviewModeControls();
  return state.landscapeMode;
}
FE.setSplitMode = setSplitModeState;
FE.setLandscapeMode = setLandscapeModeState;
FE.NEUTRAL_STATUS = NEUTRAL_STATUS;

/* ================================================================
 * 三、引用解析引擎
 * ================================================================ */
function userKeys() { return (state.profile && isPlainObject(state.profile.keys)) ? state.profile.keys : {}; }

/* ---------------- 定义作用域 ----------------
 * 解析器默认读 state.profile（浏览器主路径行为不变）。需要解析「一份尚未装入 state 的
 * profile」的场合（如校验、离线体检）可显式传入 scope，从而不再临时改写全局 state——
 * 后者会让 validateProfile 不可重入、不可并发。 */
function scopeFrom(profile) {
  var p = isPlainObject(profile) ? profile : {};
  return {
    profile: p,
    keys: isPlainObject(p.keys) ? p.keys : {},
    actions: isPlainObject(p.actions) ? p.actions : {},
    macros: isPlainObject(p.macros) ? p.macros : {}
  };
}
FE.scopeFrom = scopeFrom;

function lookupDef(name, scope) {
  var keys = scope ? scope.keys : userKeys();
  if (Object.prototype.hasOwnProperty.call(keys, name)) return keys[name];
  if (FE.BUILTIN_KEYS && FE.BUILTIN_KEYS[name]) return FE.BUILTIN_KEYS[name];
  return null;
}
FE.lookupDef = lookupDef;

/* 将补丁字段合并到目标（处理 swipe / hintTextSize / colors 的按方向/角色合并） */
function mergePatch(target, patch) {
  for (var k in patch) {
    if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
    /* remove 只用于变体抑制掩码，不是外观字段：绝不能 merge 进 eff，
     * 否则掩码本身会变成一个带 remove:true 的键外观。 */
    if (k === 'ref' || k === 'when' || k === 'variants' || k === 'remove') continue;
    var v = patch[k];
    if (k === 'tap' && v === null) continue;           // tap:null 保留继承的点击动作
    /* 文档 null 语义：label 清空为空字符串；weight/height 恢复解析器默认 1 */
    if (v === null && k === 'label') { target.label = ''; continue; }
    if (v === null && (k === 'weight' || k === 'height')) { target[k] = 1; continue; }
    if (k === 'drag' && v === null) { delete target.drag; continue; }   // drag:null 删除整个拖动手势
    if (k === 'swipe') {
      var base = (target.swipe && isPlainObject(target.swipe)) ? deepClone(target.swipe) : {};
      if (v === null) base = {};
      else if (isPlainObject(v)) {
        for (var d in v) { if (v[d] === null) delete base[d]; else base[d] = deepClone(v[d]); }
      }
      target.swipe = base;
    } else if (k === 'drag') {
      /* drag 与 swipe 同规则：整体 null 删除、方向 null 只删该方向；
       * 其余字段（step / feedback / end 家族 / label / hint / popup / ref）逐个合并。 */
      var dbase = (target.drag && isPlainObject(target.drag)) ? deepClone(target.drag) : {};
      if (isPlainObject(v)) {
        for (var dk in v) {
          if (!Object.prototype.hasOwnProperty.call(v, dk)) continue;
          if (v[dk] === null) delete dbase[dk];
          else dbase[dk] = deepClone(v[dk]);
        }
      }
      if (Object.keys(dbase).length) target.drag = dbase; else delete target.drag;
    } else if (k === 'hintTextSize') {
      if (isPlainObject(v) && isPlainObject(target.hintTextSize)) {
        var ht = deepClone(target.hintTextSize);
        for (var hd in v) { if (v[hd] === null) delete ht[hd]; else ht[hd] = v[hd]; }
        target.hintTextSize = ht;
      } else {
        target.hintTextSize = deepClone(v);
      }
    } else if (k === 'modifierStates' && isPlainObject(v) && isPlainObject(target.modifierStates)) {
      var states = deepClone(target.modifierStates);
      Object.keys(v).forEach(function (slot) {
        if (v[slot] === null) delete states[slot];
        else if (isPlainObject(v[slot]) && isPlainObject(states[slot])) states[slot] = Object.assign({}, states[slot], deepClone(v[slot]));
        else states[slot] = deepClone(v[slot]);
      });
      target.modifierStates = states;
    } else if (k === 'colors' && isPlainObject(v) && isPlainObject(target.colors)) {
      var col = deepClone(target.colors);
      for (var r in v) {
        if (r === 'states' && isPlainObject(v.states)) {
          var st = isPlainObject(col.states) ? deepClone(col.states) : {};
          Object.keys(v.states).forEach(function (sn) {
            if (isPlainObject(st[sn]) && isPlainObject(v.states[sn])) st[sn] = Object.assign({}, st[sn], deepClone(v.states[sn]));
            else st[sn] = deepClone(v.states[sn]);
          });
          col.states = st;
        } else col[r] = deepClone(v[r]);
      }
      target.colors = col;
    } else {
      target[k] = deepClone(v);
    }
  }
  return target;
}
FE.mergePatch = mergePatch;

/* ---------------- 变体条件求值 ----------------
 * 条件对象的求值结果是三态：true / false / **neutral**（undefined）。
 *   - 布尔叶子 composing / ascii_mode / disabled 直接与状态比较；
 *   - 选项叶子 option（隐含 value:true）/ value / options 映射：选项名**未被声明**时为中性，
 *     只有 schema 的 switches 声明过的（或常开的 full_shape/simplification/traditional/
 *     ascii_punct）才参与比较 —— 与 Foxy 的 neutral 规则一致；
 *   - 组合 all_of / any_of / none_of 递归求值：子项里只要有一个 false 就 false；
 *     没有 false 但混着中性 → 中性；全为 true 才 true；
 *   - 同一条件对象内的各字段 AND：任一 false 即 false，否则有中性则中性；
 *   - 未知条件关键字永不匹配（直接 false）。
 * 顶层 variantMatches 只认 true —— 全未知的条件组算「不满足」。 */
var COND_TRUE = true, COND_FALSE = false, COND_NEUTRAL = undefined;

function hasOwnProp(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

/* 当前可用的选项状态：常开选项先铺成 false，再叠加 status.options（预览开关/导入的 switches） */
function optionState(status) {
  var out = {};
  for (var i = 0; i < FE.ALWAYS_ON_OPTIONS.length; i++) out[FE.ALWAYS_ON_OPTIONS[i]] = false;
  var src = (status && isPlainObject(status.options)) ? status.options : null;
  if (src) {
    for (var k in src) if (hasOwnProp(src, k)) out[k] = !!src[k];
  }
  return out;
}
FE.optionState = optionState;

function condResult(c, status) {
  if (!isPlainObject(c)) return COND_FALSE;
  var st = status || NEUTRAL_STATUS;
  var opts = optionState(st);
  var conds = Object.keys(c);
  if (!conds.length) return COND_TRUE;
  var leaves = [];
  for (var i = 0; i < conds.length; i++) {
    var key = conds[i];
    if (FE.STATUS_CONDS.indexOf(key) >= 0) {
      leaves.push(!!c[key] === !!st[key] ? COND_TRUE : COND_FALSE);
    } else if (key === 'options') {
      if (!isPlainObject(c.options)) return COND_FALSE;
      for (var on in c.options) {
        if (!hasOwnProp(c.options, on)) continue;
        if (!hasOwnProp(opts, on)) { leaves.push(COND_NEUTRAL); continue; }
        leaves.push(!!c.options[on] === opts[on] ? COND_TRUE : COND_FALSE);
      }
    } else if (key === 'option' || key === 'value') {
      /* 两项在下面统筹处理：value 必须与 option 同时出现（schema 的 allOf 约束） */
      continue;
    } else if (FE.STATUS_GROUPS.indexOf(key) >= 0) {
      leaves.push(groupResult(key, c[key], st));
    } else {
      return COND_FALSE;                       // 未知条件关键字不匹配
    }
  }
  if (hasOwnProp(c, 'option')) {
    if (typeof c.option !== 'string' || !c.option) return COND_FALSE;
    var want = hasOwnProp(c, 'value') ? !!c.value : true;
    if (!hasOwnProp(opts, c.option)) leaves.push(COND_NEUTRAL);
    else leaves.push(opts[c.option] === want ? COND_TRUE : COND_FALSE);
  } else if (hasOwnProp(c, 'value')) {
    return COND_FALSE;                         // 只写 value 不写 option：非法
  }
  return andResults(leaves);
}

function andResults(list) {
  var neutral = false;
  for (var i = 0; i < list.length; i++) {
    if (list[i] === COND_FALSE) return COND_FALSE;
    if (list[i] === COND_NEUTRAL) neutral = true;
  }
  return neutral ? COND_NEUTRAL : COND_TRUE;
}

function groupResult(kind, list, status) {
  if (!Array.isArray(list) || !list.length) return COND_FALSE;
  var hasTrue = false, hasFalse = false, hasNeutral = false;
  for (var i = 0; i < list.length; i++) {
    var v = condResult(list[i], status);
    if (v === COND_TRUE) hasTrue = true;
    else if (v === COND_FALSE) hasFalse = true;
    else hasNeutral = true;
  }
  if (kind === 'all_of') {
    if (hasFalse) return COND_FALSE;
    return hasNeutral ? COND_NEUTRAL : COND_TRUE;
  }
  if (kind === 'any_of') {
    if (hasTrue) return COND_TRUE;
    return hasNeutral ? COND_NEUTRAL : COND_FALSE;
  }
  /* none_of：子项全不成立才成立；有中性且没有成立项时按中性（其它条件决定结果） */
  if (hasTrue) return COND_FALSE;
  return hasNeutral ? COND_NEUTRAL : COND_TRUE;
}

/* 条件对象（when.rime 或布局变体的 when.rime）三态求值 */
FE.condResult = condResult;

/* ---------------- 条件对象的显示归一化（求值三态，显示两态） ----------------
 * 运行时求值是三态（true / false / neutral，见上），但**手改条件的人只见到两态**：
 * 真 / 假 / 忽略（不写字段）。Foxy 的规则是「未知选项名 = 中性，不决定结果」，
 * 而编辑器读不到 schema 的 switches 声明 —— 若把未声明的选项一律显示成"假"，
 * 用户看到的就与运行时相反（写的是"关"，预览却走了真分支）。
 *
 * 处理原则（**不要为了显示好看去改判定**）：
 *   · 求值仍走 FE.condResult 原样三态；
 *   · 显示时用 `!!` 把中性摊成假，并在摘要里标出该项其实是「未知 / 中性」；
 *   · 条件编辑器（对话框 / 布局变体行）只允许写布尔叶子与 option+value，
 *     要写组合请编辑 JSON —— 那是低频用法，图形化反而会把人绕晕。 */

/* 单个条件项 → 显示用的布尔值（中性按假算） */
function condShownValue(c, status) {
  return !!condResult(c, status);
}

/* 条件对象 → 一组 {key, label, kind, value, raw, optionName?}，供面板按需渲染。
 * kind: 'bool'（composing/ascii_mode/disabled）/
 *       'option'（option + value，或 options 映射里的一项）/
 *       'group'（all_of / any_of / none_of）
 * 顺序固定：布尔叶子 → 选项叶子 → 组合。JSON 键序不影响显示。 */
function condSummaryList(c, status) {
  var out = [];
  if (!isPlainObject(c)) return out;
  var st = status || NEUTRAL_STATUS;
  FE.STATUS_CONDS.forEach(function (k) {
    if (!hasOwnProp(c, k)) return;
    var one = {};
    one[k] = !!c[k];
    out.push({ key: k, kind: 'bool', label: k, value: condShownValue(one, st), raw: !!c[k] });
  });
  if (typeof c.option === 'string' && c.option) {
    var want = hasOwnProp(c, 'value') ? !!c.value : true;
    var byOption = { option: c.option, value: want };
    out.push({
      key: 'option', kind: 'option', label: c.option,
      value: condShownValue(byOption, st), raw: want, optionName: c.option
    });
  } else if (isPlainObject(c.options)) {
    for (var on in c.options) {
      if (!hasOwnProp(c.options, on)) continue;
      var m = {}; m[on] = !!c.options[on];
      out.push({
        key: 'options.' + on, kind: 'option', label: on,
        value: condShownValue({ options: m }, st), raw: !!c.options[on], optionName: on
      });
    }
  }
  FE.STATUS_GROUPS.forEach(function (g) {
    if (!hasOwnProp(c, g)) return;
    var lst = Array.isArray(c[g]) ? c[g] : [];
    var byGroup = {}; byGroup[g] = lst;
    out.push({ key: g, kind: 'group', label: g + '(' + lst.length + ')', value: condShownValue(byGroup, st), raw: lst });
  });
  return out;
}

/* 一行条件摘要（键列表 / 变体卡片 / 布局变体行共用）：
 * 布尔写 k=真/假，选项写 名=真/假，组合写 组名(条数)✓/✗。不可回写，只为人读。 */
function condSummaryText(when) {
  if (!when || !isPlainObject(when.rime)) return '（无条件）';
  var parts = condSummaryList(when.rime, null).map(function (it) {
    if (it.kind === 'group') return it.label + (it.value ? ' ✓' : ' ✗');
    return it.label + '=' + (it.value ? '真' : '假');
  });
  if (!parts.length) return '（无条件）';
  return parts.join(' 且 ');
}

/* 条件对象（**含组合内部递归**）里出现过的所有选项名。
 * 校验时收集一份，喂给预览工具栏当开关；编辑器读不到 schema 的 switches，
 * 只能"用户写了什么就列什么"。 */
function condOptionNames(c, out) {
  out = out || {};
  if (!isPlainObject(c)) return out;
  if (typeof c.option === 'string' && c.option) out[c.option] = true;
  if (isPlainObject(c.options)) {
    for (var k in c.options) if (hasOwnProp(c.options, k)) out[k] = true;
  }
  FE.STATUS_GROUPS.forEach(function (g) {
    if (Array.isArray(c[g])) c[g].forEach(function (sub) { condOptionNames(sub, out); });
  });
  return out;
}

FE.condSummaryList = condSummaryList;
FE.condSummaryText = condSummaryText;
FE.condOptionNames = condOptionNames;


function variantMatches(when, status) {
  if (!when || !isPlainObject(when.rime)) return true;
  return condResult(when.rime, status) === COND_TRUE;
}
FE.variantMatches = variantMatches;

/* 变体条件的「结构键」：键序无关、值按 JSON 规范化。
 * 抑制掩码（remove:true）只屏蔽**结构相同**的继承变体 —— SKILL.md 明确
 * 「逻辑等价但写法不同不可互换」，所以这里不做任何语义归一（不排序数组、
 * 不合并 all_of/any_of、不忽略 null）。 */
function structKeyOf(value) {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (Array.isArray(value)) return '[' + value.map(structKeyOf).join(',') + ']';
  if (isPlainObject(value)) {
    var ks = Object.keys(value).sort();
    return '{' + ks.map(function (k) { return JSON.stringify(k) + ':' + structKeyOf(value[k]); }).join(',') + '}';
  }
  return JSON.stringify(value);
}
FE.structKeyOf = structKeyOf;

/* 变体抑制掩码：显式 remove:true，或只有 when 一个键的 legacy「仅条件」写法。
 * 它不改变键的外观，只把同结构的继承变体从匹配列表里摘掉（不删除键本身）。 */
function isVariantMask(v) {
  if (!isPlainObject(v)) return false;
  if (v.remove === true) return true;
  if (hasOwnProp(v, 'remove')) return false;
  var ks = Object.keys(v);
  return ks.length === 1 && ks[0] === 'when';
}
FE.isVariantMask = isVariantMask;

/* 收集若干变体数组里的掩码结构键。放置位的直接变体与 override 变体
 * 合并生效（掩码写在任一处都能屏蔽继承来的同结构变体）。 */
function collectVariantMasks(lists, out) {
  out = out || {};
  (lists || []).forEach(function (list) {
    if (!Array.isArray(list)) return;
    list.forEach(function (v) {
      if (isVariantMask(v) && isPlainObject(v.when)) out[structKeyOf(v.when)] = true;
    });
  });
  return out;
}
FE.collectVariantMasks = collectVariantMasks;

function applyVariants(eff, variants, status, seen, scope, masks) {
  if (!Array.isArray(variants) || !variants.length) return eff;
  var match = null;
  for (var i = 0; i < variants.length; i++) {
    var v = variants[i];
    if (!v || isVariantMask(v)) continue;
    if (masks && masks[structKeyOf(v.when)]) continue;
    if (variantMatches(v.when, status)) match = v;
  }
  if (!match) return eff;
  var patch = omit(match, ['when']);
  if (typeof match.ref === 'string' && match.ref) {
    var sub = evalKeyRef(match.ref, status, seen, scope, masks);
    var eff2 = sub.eff;
    mergePatch(eff2, omit(patch, ['ref']));
    return eff2;
  }
  mergePatch(eff, patch);
  return eff;
}
FE.applyVariants = applyVariants;

/* 解析用户按键定义引用链：name → ... → 内置/终点
 * scope 可选：省略时读 state.profile（浏览器主路径），显式传入则完全独立于全局状态。 */
function evalKeyRef(refName, status, seen, scope, masks) {
  seen = seen || {};
  var node = lookupDef(refName, scope);
  var result = { eff: {}, chain: [], unresolved: null, cycle: null };
  if (!node) { result.unresolved = refName; return result; }
  if (seen[refName]) { result.cycle = refName; return result; }
  seen[refName] = true;
  result.chain.push(refName);
  if (node.ref != null) {
    if (typeof node.ref !== 'string') { result.unresolved = String(node.ref); return result; }
    var sub = evalKeyRef(node.ref, status, seen, scope, masks);
    result.eff = sub.eff;
    result.chain = sub.chain.concat(result.chain);
    if (sub.unresolved) result.unresolved = sub.unresolved;
    if (sub.cycle) result.cycle = sub.cycle;
  }
  mergePatch(result.eff, omit(node, ['ref', 'variants']));
  result.eff = applyVariants(result.eff, node.variants, status, seen, scope, masks);
  return result;
}
FE.evalKeyRef = evalKeyRef;

/* 解析一个放置（placement）为有效按键对象。
 * 优先级（Foxy 文档）：定义链(含定义变体) < override 变体与字段 < 直接放置字段(含放置变体)。
 * 注意：早期文档写的是「直接字段 < override」，现已反转为直接字段优先。 */
FE.evalPlacement = function (placement, status, scope) {
  status = status || NEUTRAL_STATUS;
  var out = { eff: {}, chain: [], unresolved: null, cycle: null, placement: placement || {} };
  /* 抑制掩码先收集：它要作用到**继承来的定义变体**上，所以必须在解析引用链
   * 之前就准备好（掩码写在放置位自身或其 override 里都算）。 */
  var masks = isPlainObject(placement)
    ? collectVariantMasks([placement.override && placement.override.variants, placement.variants])
    : {};
  if (isPlainObject(placement) && typeof placement.ref === 'string' && placement.ref) {
    var sub = evalKeyRef(placement.ref, status, null, scope, masks);
    out.eff = sub.eff;
    out.chain = sub.chain;
    out.unresolved = sub.unresolved;
    out.cycle = sub.cycle;
  }
  if (isPlainObject(placement)) {
    if (isPlainObject(placement.override)) {
      mergePatch(out.eff, omit(placement.override, ['variants']));
      out.eff = applyVariants(out.eff, placement.override.variants, status, null, scope, masks);
    }
    mergePatch(out.eff, omit(placement, ['ref', 'override', 'variants']));
    out.eff = applyVariants(out.eff, placement.variants, status, null, scope, masks);
  }
  return out;
};

/* 修饰键状态外观（SKILL.md「Modifier State Appearance」）。
 * 只对**带 modifier 的键**生效，且只改 icon / label，不改修饰键行为或手势动作。
 * 状态判定：锁定（status.modifierLocks 模拟）> 激活（status.modifiers）> 未激活。 */
function modifierStateOf(eff, status) {
  if (!isPlainObject(eff) || !isPlainObject(eff.modifierStates)) return null;
  var name = FE.canonicalModifierName(eff.modifier);
  if (!name) return null;            /* 没有 modifier 的键不使用这些状态外观 */
  var locks = status && status.modifierLocks;
  if (locks && typeof locks === 'object' && locks[name]) return 'locked';
  return FE.statusModifierOn(status, name) ? 'oneshot' : 'off';
}
FE.modifierStateOf = modifierStateOf;

/* 该键在当前状态下要套用的外观覆盖：{ state, icon?, label? }；无覆盖返回 null。
 * 省略的状态保留现有呈现（槽不存在就不覆盖），所以老布局行为不变。 */
function modifierStateAppearance(eff, status) {
  var st = modifierStateOf(eff, status);
  if (!st) return null;
  var slot = eff.modifierStates[st];
  if (!isPlainObject(slot)) return null;
  var out = { state: st };
  if (hasOwnProp(slot, 'icon')) out.icon = slot.icon === null ? null : slot.icon;
  if (hasOwnProp(slot, 'label')) out.label = slot.label === null ? '' : String(slot.label);
  if (!hasOwnProp(out, 'icon') && !hasOwnProp(out, 'label')) return null;
  return out;
}
FE.modifierStateAppearance = modifierStateAppearance;

/* ---------------- 动作与手势解析 ---------------- */
FE.actionDisplay = function (a) {
  if (a == null) return '无';
  if (!isPlainObject(a)) return String(a);
  if (a.__builtin) return '内置动作 ' + a.__builtin;
  switch (String(a.type || '').toLowerCase()) {
    case 'key': {
      var meta = a.meta ? (Array.isArray(a.meta) ? a.meta : [a.meta]) : [];
      var parts = meta.map(function (m) {
        return FE.canonicalMetaName ? FE.canonicalMetaName(m) : String(m).toUpperCase();
      });
      var p = parts.join('+');
      return (p ? p + '+' : '') + String(a.key || '?');
    }
    case 'modifier': return '修饰 ' + a.modifier + (a.state ? ' · ' + a.state : '');
    case 'text': return '文本 “' + a.text + '”';
    case 'commit': return '上屏 “' + a.text + '”';
    case 'switch_layout': return '切换布局 ' + a.layout;
    /* 临时层：切过去，下一次有效输入后自动回到原布局（SKILL.md「switch_layout_once」）。
     * 摘要必须和 switch_layout 分开读，否则用户看不出这一层是会自己弹回来的。 */
    case 'switch_layout_once': return '临时切换布局 ' + a.layout;
    case 'app': return '命令 ' + a.command + (a.argument ? ' ' + a.argument : '');
    default: return '动作 ' + JSON.stringify(a);
  }
};

/* 动作规格 → { actions:[...], display, unresolved? } 或 null
 * 支持字符串(actions 名)、数组、{macro}、{action}/{actions}、直接动作对象
 * scope 可选：省略时读 state.profile，显式传入则完全独立于全局状态。 */
FE.resolveActionSpec = function (spec, scope) {
  if (spec == null) return null;
  if (typeof spec === 'string') {
    var actions = scope ? scope.actions : ((state.profile && isPlainObject(state.profile.actions)) ? state.profile.actions : {});
    var a = actions[spec];
    if (a != null) return { actions: [deepClone(a)], display: '动作 ' + spec, kind: 'action-name', name: spec };
    return { actions: [], display: '未解析动作 ' + spec, unresolved: spec, kind: 'action-name', name: spec };
  }
  if (Array.isArray(spec)) {
    return { actions: spec.map(deepClone), display: spec.length ? spec.length + ' 个动作' : '空动作列表', kind: 'list' };
  }
  if (isPlainObject(spec)) {
    if (spec.macro != null) {
      var macros = scope ? scope.macros : ((state.profile && isPlainObject(state.profile.macros)) ? state.profile.macros : {});
      var m = macros[spec.macro];
      var disp = '宏 ' + spec.macro + (Array.isArray(m) ? '（' + m.length + ' 步）' : '');
      var r = { actions: [deepClone(spec)], display: m ? disp : '未解析宏 ' + spec.macro, kind: 'macro', name: spec.macro };
      if (!m) r.unresolved = spec.macro;
      return r;
    }
    if (spec.action != null) return FE.resolveActionSpec(spec.action, scope);
    if (spec.actions != null) return FE.resolveActionSpec(spec.actions, scope);
    if (spec.type != null) return { actions: [deepClone(spec)], display: FE.actionDisplay(spec), kind: 'direct' };
  }
  return null;
};

/* 有效点击手势信息：{action, label, ownLabel, hint, popup}
 * ownLabel 区分「tap 对象里直接写的 label」与「经 tap.ref 从被引用按键继承的 label」：
 * 前者优先级最高，后者低于外层的 key/variant label（见 Foxy 文档 label 优先级规则）。 */
FE.tapInfo = function (eff, status, depth, scope) {
  depth = depth || 0;
  if (depth > 12 || !isPlainObject(eff)) return null;
  var t = eff.tap;
  if (t == null) return null;
  if (typeof t === 'string') {
    var r = FE.resolveActionSpec(t, scope);
    return r ? { action: r, label: null, ownLabel: false, popup: undefined } : null;
  }
  if (!isPlainObject(t)) return null;
  if (typeof t.ref === 'string' && isPlainObject(t.override)) t = Object.assign({}, t.override, t);
  var hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  if (t.ref != null) {
    if (typeof t.ref !== 'string') return null;
    var sub = FE.evalPlacement({ ref: t.ref }, status, scope);
    var nested = FE.tapInfo(sub.eff, status, depth + 1, scope);
    var label, ownLabel = hasOwn(t, 'label');
    if (ownLabel) label = (t.label == null) ? '' : t.label;   /* tap 自带 label（含 null 清空）最高 */
    else if (nested && nested.label != null && nested.label !== '') label = nested.label;
    else label = rawLabelOf(sub.eff, status, depth + 1, scope);
    var act = nested ? nested.action : null;
    if (hasOwn(t, 'action') || hasOwn(t, 'actions')) {
      var spec = hasOwn(t, 'action') ? t.action : t.actions;
      act = (spec === null) ? FE.resolveActionSpec([], scope) : FE.resolveActionSpec(spec, scope);
    } else if (typeof t.macro === 'string') act = FE.resolveActionSpec({ macro: t.macro }, scope);
    var hint = hasOwn(t, 'hint') ? ((t.hint == null) ? '' : t.hint)
      : (nested && nested.hint !== undefined ? nested.hint : undefined);
    var popup = hasOwn(t, 'popup') ? ((t.popup === null) ? false : t.popup)
      : (nested ? nested.popup : undefined);
    return { action: act, label: label, ownLabel: ownLabel, hint: hint, popup: popup };
  }
  var act2 = FE.resolveActionSpec(
    t.action != null ? t.action :
    (t.actions != null ? t.actions :
      (t.macro != null ? t : (t.type != null ? t : null))), scope
  );
  if (hasOwn(t, 'action') && t.action === null) act2 = FE.resolveActionSpec([], scope);
  if (hasOwn(t, 'actions') && t.actions === null) act2 = FE.resolveActionSpec([], scope);
  return {
    action: act2,
    label: hasOwn(t, 'label') ? ((t.label == null) ? '' : t.label) : null,
    ownLabel: hasOwn(t, 'label'),
    /* undefined = 未指定（回退 label）；'' = 显式 null 清空 */
    hint: hasOwn(t, 'hint') ? ((t.hint == null) ? '' : t.hint) : undefined,
    popup: hasOwn(t, 'popup') ? ((t.popup === null) ? false : t.popup) : undefined
  };
};

/* 主标签原始值（不应用 Shift 状态）。
 * Foxy 文档优先级：tap 对象自带 label > 外层 key/variant label > 被引用 tap 的 label。
 * 外层 label 显式为 null 时按「清空为空字符串」处理，不再回退到被引用按键的标签。 */
function rawLabelOf(eff, status, depth, scope) {
  depth = depth || 0;
  if (depth > 12 || !isPlainObject(eff)) return null;
  var ti = FE.tapInfo(eff, status, depth + 1, scope);
  if (ti && ti.ownLabel) return (ti.label == null) ? '' : String(ti.label);
  if (eff.label === null) return '';
  if (eff.label != null) return String(eff.label);
  if (ti && ti.label != null && String(ti.label) !== '') return String(ti.label);
  return null;
}
FE.rawLabelOf = rawLabelOf;

/* 手势对象 → {label, action, hint, popup, repeat, popupKey, start, end, raw}
 * null 语义（Foxy 文档）：label/hint 清空为空串、popup 变 false、action/actions 变空列表。 */
FE.gestureInfo = function (g, status, depth, scope) {
  if (g == null) return null;
  if (typeof g === 'string') {
    return { raw: g, action: FE.resolveActionSpec(g, scope), label: null };
  }
  /* 手势槽位也允许直接写成「动作数组」（drag 的每个方向常用这种形式）：
   * 与字符串动作名一样，没有自己的 label / hint / popup，只有动作列表。 */
  if (Array.isArray(g)) {
    return { raw: g, action: FE.resolveActionSpec(g, scope), label: null };
  }
  if (!isPlainObject(g)) return null;
  depth = depth || 0;
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var out = { raw: g };
  if (typeof g.ref === 'string' && isPlainObject(g.override)) g = Object.assign({}, g.override, g);
  var refLabel = null, refHint, refPopup;
  if (g.ref != null && typeof g.ref === 'string') {
    var sub = FE.evalPlacement({ ref: g.ref }, status, scope);
    var nestedTap = FE.tapInfo(sub.eff, status, depth + 1, scope);
    out.action = nestedTap ? nestedTap.action : null;
    refLabel = (nestedTap && nestedTap.label != null && String(nestedTap.label) !== '')
      ? String(nestedTap.label) : rawLabelOf(sub.eff, status, depth + 1, scope);
    refHint = nestedTap ? nestedTap.hint : undefined;
    refPopup = nestedTap ? nestedTap.popup : undefined;
    if (isPlainObject(sub.eff.hold)) out.inheritedHold = sub.eff.hold;
  } else {
    out.action = FE.resolveActionSpec(
      g.action != null ? g.action :
      (g.actions != null ? g.actions :
        (g.macro != null || g.type != null ? g : null)), scope
    );
    refHint = undefined;
    refPopup = undefined;
  }
  if (has(g, 'label')) out.label = (g.label == null) ? '' : g.label;
  else out.label = refLabel;
  if (has(g, 'hint')) out.hint = (g.hint == null) ? '' : g.hint;
  else if (refHint !== undefined) out.hint = refHint;
  if (has(g, 'popup')) out.popup = (g.popup === null) ? false : g.popup;
  else out.popup = refPopup;
  /* 手势引用可用 action/actions 覆盖被引用手势的动作；null 表示空动作列表 */
  if (has(g, 'action') || has(g, 'actions')) {
    var spec = has(g, 'action') ? g.action : g.actions;
    out.action = (spec == null) ? FE.resolveActionSpec([], scope) : FE.resolveActionSpec(spec, scope);
  } else if (g.ref && typeof g.macro === 'string') out.action = FE.resolveActionSpec({ macro: g.macro }, scope);
  if (has(g, 'soundEffect')) out.soundEffect = FE.soundEffectName(g.soundEffect);
  if (g.repeat != null) out.repeat = g.repeat;
  if (g.popupKey != null) out.popupKey = g.popupKey;
  /* hold 的两侧可写成 start/end，也可写成 action/actions + endAction/endActions：
   * 后者是「起始侧用 action(s)、结束侧用 endAction(s)」，省略的一侧沿用被引用的 hold。 */
  var holdShaped = has(g, 'start') || has(g, 'end') || has(g, 'endAction') || has(g, 'endActions');
  if (has(g, 'start')) out.start = (g.start == null) ? null : g.start;
  else if ((has(g, 'action') || has(g, 'actions')) && holdShaped) {
    out.start = has(g, 'action') ? g.action : g.actions;
  } else if (out.inheritedHold && out.inheritedHold.start != null) out.start = out.inheritedHold.start;
  if (has(g, 'end')) out.end = (g.end == null) ? null : g.end;
  else if (has(g, 'endAction')) out.end = (g.endAction == null) ? null : g.endAction;
  else if (has(g, 'endActions')) out.end = (g.endActions == null) ? null : g.endActions;
  else if (out.inheritedHold && out.inheritedHold.end != null) out.end = out.inheritedHold.end;
  /* drag 专有字段：step（dp）/ feedback（none|vibrate|key）。其余方向与 end 家族
   * 复用上面的手势解析，由 FE.dragInfo 逐方向展开。 */
  if (has(g, 'step')) out.step = (g.step == null) ? null : g.step;
  if (has(g, 'feedback')) out.feedback = (g.feedback == null) ? null : g.feedback;
  return out;
};

/* drag 手势 → { directions:{up,down,left,right}, end, step, feedback, label, hint, popup, raw, ref }
 * 语义要点（SKILL「Continuous drag」）：
 *   - 四个方向各自一个「每步动作」，与 swipe 一样支持 ref 继承与 null 删除；
 *   - end / endAction / endActions 三种写法等价，都是「松手跑一次」的动作；
 *   - step 以 dp 计，缺省取 App 的光标移动步长设置；feedback 缺省 vibrate；
 *   - drag:null 删除整个拖动手势，方向 null 只删该方向。 */
FE.dragInfo = function (g, status, depth, scope) {
  if (!isPlainObject(g)) return null;
  depth = depth || 0;
  if (depth > 12) return null;
  var out = { raw: g, directions: {}, step: null, feedback: 'vibrate', label: null, hint: undefined, popup: undefined };
  if (typeof g.ref === 'string' && g.ref) {
    var sub = FE.evalPlacement({ ref: g.ref }, status, scope);
    var base = (sub.eff && isPlainObject(sub.eff.drag)) ? sub.eff.drag : null;
    if (base) {
      var bi = FE.dragInfo(base, status, depth + 1, scope);
      if (bi) {
        out.directions = bi.directions;
        out.step = bi.step;
        out.feedback = bi.feedback;
        out.label = bi.label;
        out.hint = bi.hint;
        out.popup = bi.popup;
        out.end = bi.end;
      }
    }
    out.ref = g.ref;
  }
  for (var i = 0; i < FE.DRAG_DIRS.length; i++) {
    var d = FE.DRAG_DIRS[i];
    if (!Object.prototype.hasOwnProperty.call(g, d)) continue;
    if (g[d] == null) { delete out.directions[d]; continue; }
    var gi = FE.gestureInfo(g[d], status, depth + 1, scope);
    if (gi) out.directions[d] = gi;
  }
  /* end / endAction / endActions 三种写法等价；显式 null 表示清空（不回退到引用继承）。
   * 必须在合并 ref 继承之后处理，才能覆盖被引用 drag 的松手动作。 */
  var own = function (k) { return Object.prototype.hasOwnProperty.call(g, k); };
  if (own('end')) out.end = (g.end == null) ? null : FE.gestureInfo(g.end, status, depth + 1, scope);
  else if (own('endAction')) out.end = (g.endAction == null) ? null : FE.gestureInfo(g.endAction, status, depth + 1, scope);
  else if (own('endActions')) out.end = (g.endActions == null) ? null : FE.gestureInfo(g.endActions, status, depth + 1, scope);
  else if (out.end === undefined) out.end = null;
  if (Object.prototype.hasOwnProperty.call(g, 'step')) out.step = (g.step == null) ? null : g.step;
  if (typeof g.feedback === 'string' && FE.DRAG_FEEDBACKS.indexOf(g.feedback.toLowerCase()) >= 0) out.feedback = g.feedback.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(g, 'label')) out.label = (g.label == null) ? '' : g.label;
  if (Object.prototype.hasOwnProperty.call(g, 'hint')) out.hint = (g.hint == null) ? '' : g.hint;
  if (Object.prototype.hasOwnProperty.call(g, 'popup')) out.popup = (g.popup === null) ? false : g.popup;
  return out;
};

/* ================================================================
 * 四、区段 / 行 / 网格计算
 * ================================================================ */
FE.rowsOfSection = function (section) {
  var rows = Array.isArray(section.rows) ? section.rows : [];
  var n = rows.length;
  var defH = n > 0 ? 5 / n : 5;
  return rows.map(function (r) {
    if (Array.isArray(r)) return { heightUnits: defH, width: null, totalWeight: null, keys: r, objectForm: false, raw: r };
    if (isPlainObject(r)) return {
      heightUnits: (typeof r.height === 'number' && isFinite(r.height) && r.height > 0) ? r.height : defH,
      width: (typeof r.width === 'number' && r.width >= 0 && r.width <= 1) ? r.width : null,
      totalWeight: (typeof r.totalWeight === 'number' && isFinite(r.totalWeight) && r.totalWeight > 0) ? r.totalWeight : null,
      keys: Array.isArray(r.keys) ? r.keys : [],
      objectForm: true, raw: r
    };
    return { heightUnits: defH, width: null, totalWeight: null, keys: [], objectForm: false, raw: r };
  });
};

/* 行宽分配已并入 compileSections（见「四之二」）：flex 权重取解析后的有效
 * weight（含定义链），"auto" 按 totalWeight 分剩余。这里不再保留独立函数，
 * 避免两套口径漂移。 */

/* 网格编辑器的渲染护栏：**上限作用于真正生成 DOM 的单元格数**（按键起点 +
 * 未被跨距键覆盖的空格），不是网格面积。
 *
 * 历史：这里原本是 `ry * cols + cx >= 400`，按网格序号截断。对大跨距键盘是错的 ——
 * 48×15 = 720 格里，跨距键覆盖掉 526 格，实际只需 194 个节点，却被砍掉 58 个按键，
 * 使这些键在编辑器里根本无法点击/编辑。键盘面积大 ≠ 渲染量大，所以护栏必须按
 * 节点数计。4000 远高于任何正常布局（最密的真实键盘也就数百格），只拦病态输入
 * （如 columns: 10000）。可在控制台改 FE.MAX_GRID_CELLS 后重渲染。 */
FE.MAX_GRID_CELLS = 4000;

/* 行内键间隙（px）：槽位对齐口径下从槽内扣，键数不同的行同权重点依然对齐。
 *
 * ⚠️ 已被 §2.7 的「按键水平间隙」设置取代（见 FE.keyAppearance / FE.kbDp）。
 * 保留导出只为兼容外部引用，**渲染不再读它**。 */
FE.ROW_GAP = 5;

/* ================================================================
 * 按键外观（圆角 / 水平间隙 / 垂直间隙）—— 对应 App「设置 → 键盘外观」
 * 权威依据：foxy-render-spec.md §2.7（c50.java:16 / a60.java / 设置页默认值）
 * ================================================================ */

/* dp → 预览 px。
 * 键盘预览的 unit = portraitW / 10，等价于"360dp 宽屏"，故 1dp = unit / 36。
 * 与 symbol-preview.js 的 FE.symbolPreviewDp 同一口径（面板与键盘同尺度）。 */
FE.kbDp = function (dp, unit) {
  var u = (typeof unit === 'number' && unit > 0) ? unit : 38;
  return dp * (u / 36);
};

/* 三项设置的合法范围与默认值（**别改**，与 App 双重佐证）：
 *   圆角 0–24 默认 6；水平 0–16 默认 3；垂直 0–16 默认 4。
 * 越界/非法值一律回落默认（App 端 `a60.e/f/g` 判定非法后也回落默认）。 */
FE.KEY_APPEARANCE_SPEC = {
  cornerRadius: { key: 'keyCornerRadiusDp', min: 0, max: 24, def: 6 },
  gapHorizontal: { key: 'keyGapHorizontalDp', min: 0, max: 16, def: 3 },
  gapVertical: { key: 'keyGapVerticalDp', min: 0, max: 16, def: 4 },
  mainLabel: { key: 'previewMainLabelPct', min: 40, max: 80, def: 56 }
};

function appearanceValue(spec) {
  var v = Number(state[spec.key]);
  if (!isFinite(v) || v < spec.min || v > spec.max) return spec.def;
  return v;
}

/* 当前方向 → 逐方向开关的 state 键名。
 * 映射依据 `xw0.java:166-176`（`fv0` 序号）+ `fv0.java:16-23` 的枚举顺序：
 *   LEFT(0) / RIGHT(1) → swipeHintSide（**左滑与右滑共用一个「侧滑」开关**）
 *   UP(2)              → swipeHintUp
 *   DOWN(3)            → swipeHintDown
 * ⚠️ 这里接收的是**布局侧的方向名**（up/down/left/right），与 App 内部的
 * UP/DOWN/LEFT/RIGHT 语义一致，只是大小写不同（见 foxy-render-spec.md §1.2 的提醒）。 */
var SWIPE_HINT_KEY = { up: 'swipeHintUp', down: 'swipeHintDown', left: 'swipeHintSide', right: 'swipeHintSide' };

/* 某方向的滑动提示是否该显示（App 的**两级**判定，`v40.java:515-548`）。
 *   ① 总开关 `show_swipe_hints`（xw0.g，默认 true）为假 → 全部不显示；
 *   ② 再看该方向的开关（xw0.f，默认 true）。
 * 未知方向名一律按"不显示"处理（宁可少画，不要凭猜画出来）。 */
FE.swipeHintVisible = function (dir) {
  if (state.swipeHints === false) return false;
  var key = SWIPE_HINT_KEY[dir];
  if (!key) return false;
  return state[key] !== false;
};

/* 当前生效的三项外观值（dp）。 */
FE.keyAppearance = function () {
  var sp = FE.KEY_APPEARANCE_SPEC;
  return {
    cornerDp: appearanceValue(sp.cornerRadius),
    gapHDp: appearanceValue(sp.gapHorizontal),
    gapVDp: appearanceValue(sp.gapVertical)
  };
};

/* 键面的圆角 px：App 是 `clamp(cornerRadiusDp×density, 0, min(faceW, faceH)/2)`
 * （v40.java:397-404）。这里按**已知的键面尺寸**夹一下：大圆角在小键上会被夹住，
 * 否则会圆成胶囊、与手机不一致。faceW/faceH 传 null 表示未知（不夹）。 */
FE.keyCornerPx = function (cornerDp, unit, faceW, faceH) {
  var r = FE.kbDp(cornerDp, unit);
  if (typeof faceW === 'number' && typeof faceH === 'number' &&
      isFinite(faceW) && isFinite(faceH)) {
    var half = Math.max(0, Math.min(faceW, faceH) / 2);
    if (isFinite(half)) r = Math.min(r, half);
  }
  return Math.max(0, r);
};

FE.heightPctToK = function (pct) {
  var percent = Number(pct);
  return (isFinite(percent) ? clamp(percent, 10, 90) : 29) * 800 / 100 / 180;
};
FE.PREVIEW_HEIGHT_K = FE.heightPctToK(29);

FE.previewGeometry = function (compiled, unit, width, landscape, globalPct) {
  var override = compiled && compiled.fragment && compiled.fragment.override || {};
  var units = compiled && compiled.totalUnits > 0 ? compiled.totalUnits : 5;
  var height = Number(override[landscape ? 'keyboardHeightPercentLandscape' : 'keyboardHeightPercent']);
  var hasHeight = isFinite(height) && height >= 0.1 && height <= 0.9;
  if (!hasHeight) height = (globalPct >= 10 && globalPct <= 90 ? Number(globalPct) : 29) / 100;
  function padding(field, fallback) {
    var value = override[field];
    var numeric = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()));
    return FE.kbDp(numeric && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 150 ? Number(value) : fallback, unit);
  }
  var side = padding(landscape ? 'sidePaddingLandscapeDp' : 'sidePaddingDp', 4);
  var bottom = padding(landscape ? 'bottomPaddingLandscapeDp' : 'bottomPaddingDp', 0);
  var screen = FE.kbDp(800, unit);
  var minimum = FE.kbDp(180, unit);
  var available = Math.max(minimum, screen - FE.kbDp(128, unit) - bottom);
  var frame = clamp(5 * Math.round(screen * height / 5), minimum, Math.min(FE.kbDp(600, unit), available));
  return { height: frame, perUnit: frame / units, width: Math.max(0, width - 2 * side),
    side: side, bottom: bottom, hasHeight: hasHeight, percent: height * 100 };
};

/* 网格预览的几何：间隙必须随列/行数缩放，**不能固定 5px**。
 *
 * 固定间隙在列数多时是致命的：48 列时 .kb 内容宽约 414px，47 个 5px 间隙合计
 * 235px（吃掉 57% 宽度），单元格被压到 3.73px，而字号仍有 18px（= 键宽的 4.8 倍），
 * 文字溢出键框、整块预览糊成一团 —— 这就是「大网格把预览撑爆」的原因。
 *
 * 这里让间隙总和不超过可用宽/高的 10%，并回传单元格实际尺寸供渲染推导字号。
 * 小网格（如 5 列的 numpad）算出来仍是 5px，外观完全不变。 */
FE.gridMetrics = function (columns, rows, unit, totalUnits, frame) {
  var cols = (Number.isInteger(columns) && columns > 0) ? columns : 1;
  var rws = (Number.isInteger(rows) && rows > 0) ? rows : 1;
  var u = (typeof unit === 'number' && unit > 0) ? unit : 38;
  var units = (typeof totalUnits === 'number' && totalUnits > 0) ? totalUnits : 5;
  var contentW = frame ? frame.width : Math.max(0, u * 10 - 2 * FE.kbDp(4, u));
  var contentH = frame ? units * frame.perUnit : Math.max(1, units * u);
  /* 上限 5px 保持小网格原样；下限 0.35px 防止格子被间隙吃成负数 */
  var colGap = Math.min(5, Math.max(0.35, contentW * 0.10 / Math.max(1, cols - 1)));
  var rowGap = Math.min(5, Math.max(0.35, contentH * 0.10 / Math.max(1, rws - 1)));
  return {
    columns: cols, rows: rws,
    colGap: colGap, rowGap: rowGap,
    contentW: contentW, contentH: contentH,
    cellW: (contentW - (cols - 1) * colGap) / cols,
    cellH: (contentH - (rws - 1) * rowGap) / rws
  };
};

/* 网格 rowHeights 的**可采用值**：长度必须恰好等于 rows、且每项都是 > 0 的数。
 *
 * 依据 App 端解析器（`fo.java:1501` / CFR 版 `fo.java:1601-1608`）：
 *     intValue2 > 0 && intValue3 > 0 && arrayList7.size() == intValue3
 * 再加上逐项 `floatValue() <= 0.0f → break`。任一不满足就**不构建该网格**，
 * 区段变成 null；而 sections 里只要有 null，**整个布局解析失败**返回 null
 * （`fo.java:1758-1766` + `1796`）——即 profile 在 Foxy 端根本不出现在选择器里。
 *
 * 所以这里只做「能不能用」的判定，不做修补：非法一律返回 null，由调用方
 * 回落到 App 的默认口径（每行 5/rows）。**不要**在这里截断/补全数组 ——
 * 那会把用户写的非法值静默改成另一种语义（见 AGENT.md D5/D7）。
 *
 * 参数收 (raw, rows) 而非整个 section，是为了能被纯逻辑测试直接驱动。 */
FE.effectiveRowHeights = function (raw, rows) {
  var n = (Number.isInteger(rows) && rows > 0) ? rows : 1;
  if (!Array.isArray(raw) || raw.length !== n) return null;
  var out = [];
  for (var i = 0; i < n; i++) {
    /* 不用 Number(raw[i]) 的宽松转换：null/''/[] 都会变成 0 而被误判为「数值」，
     * 但 App 端的 h() 只接受能 Float.parseFloat 的字符串/数值，其余返回 null 并**跳过**，
     * 列表随即短于 rows → 同样整个布局失败。这里直接按「必须是有限正数」判。 */
    var v = raw[i];
    if (typeof v !== 'number' && typeof v !== 'string') return null;
    var num = Number(v);
    if (!isFinite(num) || num <= 0) return null;
    out.push(num);
  }
  return out;
};

FE.gridDims = function (section) {
  var rws = (Number.isInteger(section.rows) && section.rows > 0) ? section.rows : 1;
  var raw = Array.isArray(section.rowHeights) ? section.rowHeights : null;
  return {
    columns: (Number.isInteger(section.columns) && section.columns > 0) ? section.columns : 1,
    rows: rws,
    /* 原始值：编辑器输入框必须显示用户**实际写的**内容，否则改不了（见 gridSectionCard）。 */
    rowHeights: raw,
    /* 可采用值：渲染与高度计算只认它；为 null 表示回落默认口径。 */
    effectiveRowHeights: FE.effectiveRowHeights(raw, rws)
  };
};

/* ⭐ 网格轨道模板必须写 `minmax(0, …fr)`，**不能直接写 `Nfr`**。
 *
 * 这是用户反馈「numpad 预览显示异常」的真正原因（与 rowHeights 长度无关，见下）：
 * CSS 里 `1fr` 是 `minmax(auto, 1fr)` 的简写，而 `auto` 作最小值时表示
 * **该格内容的 min-content 尺寸**。于是"文字折行"会反过来撑高行高：
 * numpad 里「计算模式 / 日期输入 / 日期计算 / 数字转换」这些 4 字标签在
 * 键宽内折成两行，那 4 行的 min-content 高度变成 2 倍键高，`1fr` **压不下去**，
 * 整块网格比容器高出一大截 —— 后几行被挤出容器、压在下方图例上。
 *
 * 实测（414px 宽预览，修复前）：5 行键面高 85.2/85.2/85.2/85.2/42.6px，
 * **10 个键溢出容器**（前 4 行正好是第 5 行的 2 倍，与"哪几行标签折行"完全对应）；
 * 改成 `minmax(0, …)` 后 5 行均为 51.6px、溢出 0 个。
 *
 * `minmax(0, …)` 把最小值钉成 0，轨道就**只由模板决定**，与格内文字无关 ——
 * 这才是 App 的口径：`fo.smali` 里行高是 `5.0f / rows`（或 rowHeights 按比例），
 * 纯几何、不看文字；文字放不下时由 TextView 自己裁切，绝不反过来改行高。
 *
 * 抽成纯函数是为了能在 core 测试里直接断言（DOM 桩量不到真实几何）。 */
FE.gridColTemplate = function (columns) {
  var c = (Number.isInteger(columns) && columns > 0) ? columns : 1;
  return 'repeat(' + c + ', minmax(0, 1fr))';
};

FE.gridRowTemplate = function (heights, rows) {
  var n = (Number.isInteger(rows) && rows > 0) ? rows : 1;
  /* 长度不等于行数时（含 null）一律回落等分：调用方传进来的应是
   * FE.effectiveRowHeights 的结果，这里再兜一道，防将来新路径绕过。 */
  if (Array.isArray(heights) && heights.length === n) {
    return heights.map(function (x) { return 'minmax(0, ' + (Number(x) || 1) + 'fr)'; }).join(' ');
  }
  return 'repeat(' + n + ', minmax(0, 1fr))';
};

/* 网格横向滚动条的几何：给定画布可视宽 / 内容宽 / 轨道宽，算滑块宽与可滑距离。
 * 抽成纯函数是为了能在 DOM 桩里断言（桩量不到真实尺寸，见 dom-stub.js 的
 * getBoundingClientRect 恒返回 0）。滑块下限定为 44px —— 它是个触摸目标，
 * 太细手指抓不住；但不超过轨道宽，否则「可滑距离」会算成负数。 */
FE.gridScrollMetrics = function (viewW, contentW, trackW) {
  var v = Math.max(0, viewW || 0);
  var c = Math.max(0, contentW || 0);
  var t = Math.max(0, trackW || 0);
  var maxScroll = Math.max(0, c - v);
  /* 留 1px 容差：亚像素舍入会产生「只差 0.5px」的假可滚动 */
  if (maxScroll <= 1 || t <= 0) {
    return { maxScroll: maxScroll, thumbW: t, usable: 0, scrollable: false };
  }
  var thumbW = Math.min(t, Math.max(44, t * v / c));
  var usable = Math.max(0, t - thumbW);
  return { maxScroll: maxScroll, thumbW: thumbW, usable: usable, scrollable: usable > 0 };
};

FE.layoutHeightUnits = function (L, scope, status) {
  if (!isPlainObject(L) || !Array.isArray(L.sections)) return 0;
  var total = 0;
  L.sections.forEach(function (s) {
    if (!isPlainObject(s)) return;
    if (s.type === 'rows') {
      FE.rowsOfSection(s).forEach(function (row) {
        total += row.keys.reduce(function (maxHeight, key) {
          var effective = scope ? FE.evalPlacement(key, status || NEUTRAL_STATUS, scope).eff : key || {};
          return Math.max(maxHeight, typeof effective.height === 'number' && effective.height > 0 ? effective.height : row.heightUnits);
        }, 0);
      });
    } else if (s.type === 'grid') {
      /* 只认可采用值：非法 rowHeights 在 App 端会让**整个布局**解析失败，
       * 按用户实际会看到的高度（默认 5 单位）算才与手机一致。 */
      var eff = FE.effectiveRowHeights(s.rowHeights, s.rows);
      if (eff) eff.forEach(function (x) { total += x; });
      else total += 5;
    }
  });
  return total;
};

/* 布局级状态变体：返回实际应渲染的布局名 */
/* Variant chain resolution with cycle information. The editor preview keeps
 * using resolvePreviewLayout() (which falls back to the repeated layout), while
 * compileLayout() rejects chains that actually cycle for the current status,
 * matching Foxy's parser. */
FE.resolvePreviewLayoutInfo = function (profile, name, status, seen) {
  var layouts = (profile && isPlainObject(profile.layouts)) ? profile.layouts : {};
  if (!seen) {
    seen = Object.create(null);
    if (status && (name === 'default' || !hasOwnProp(layouts, name))) {
      if (status.schemaId && hasOwnProp(layouts, status.schemaId)) name = status.schemaId;
      else if (status.schemaName && hasOwnProp(layouts, status.schemaName)) name = status.schemaName;
    }
  }
  if (seen[name]) return { name: name, cycle: true };
  seen[name] = true;
  var L = hasOwnProp(layouts, name) && layouts[name];
  if (!isPlainObject(L)) return { name: name, cycle: false };
  if (Array.isArray(L.variants)) {
    var target = null;
    for (var i = 0; i < L.variants.length; i++) {
      var v = L.variants[i];
      if (v && typeof v.layout === 'string' && variantMatches(v.when, status)) target = v.layout;
    }
    if (target) {
      return FE.resolvePreviewLayoutInfo(profile, target, status, seen);
    }
  }
  return { name: name, cycle: false };
};

FE.resolvePreviewLayout = function (profile, name, status, seen) {
  return FE.resolvePreviewLayoutInfo(profile, name, status, seen).name;
};

/* ================================================================
 * 五、校验器
 * ================================================================ */
/* 已安装插件注册的前台 app 命令：js.<appId>。
 * 编辑器读不到设备上装了哪些插件，所以只按命名规则放行（SKILL.md 要求
 * 「不要臆造插件 ID 或假设插件已安装」—— 放行不等于保证能执行）。 */
function isPluginAppCommand(command) {
  return typeof command === 'string' && /^js\.[a-z0-9][a-z0-9._-]{0,63}$/i.test(command);
}
FE.isPluginAppCommand = isPluginAppCommand;

function appCommandExists(command) {
  if (isPluginAppCommand(command)) return true;
  return typeof command === 'string' && FE.APP_COMMANDS.some(function (entry) { return entry[0] === command.toLowerCase(); });
}
FE.appCommandExists = appCommandExists;

/* ---------------- 变体条件（when.rime）校验 ----------------
 * 与 FE.condResult 的求值口径严格对应：未知关键字报错（Foxy 端永远不匹配），
 * value 必须与 option 同时出现（schema 的 allOf 约束），选项名允许自定义
 * （编辑器读不到活动 schema 的 switches 声明，无法判断「未声明的选项」是错还是中性）。 */
function validateCondition(c, where, err, warnFn, reportOptions) {
  if (!isPlainObject(c)) { err(where + ' 必须是条件对象'); return; }
  var keysList = Object.keys(c);
  if (!keysList.length) { err(where + ' 是空条件对象（永远不会匹配任何状态）'); return; }
  if (hasOwnProp(c, 'value') && !hasOwnProp(c, 'option')) err(where + ' 的 value 必须与 option 同时出现');
  if (hasOwnProp(c, 'option') && (typeof c.option !== 'string' || !c.option)) err(where + ' 的 option 必须是非空字符串');
  if (hasOwnProp(c, 'value') && typeof c.value !== 'boolean') err(where + ' 的 value 必须是布尔');
  for (var i = 0; i < keysList.length; i++) {
    var key = keysList[i];
    if (FE.STATUS_CONDS.indexOf(key) >= 0) {
      if (typeof c[key] !== 'boolean') err(where + '.' + key + ' 必须是布尔');
    } else if (key === 'option') {
      if (reportOptions && typeof c.option === 'string') reportOptions(c.option);
    } else if (key === 'value') {
      /* 上面已校验 */
    } else if (key === 'options') {
      if (!isPlainObject(c.options)) { err(where + '.options 必须是「选项名 → 布尔」对象'); continue; }
      for (var on in c.options) {
        if (!hasOwnProp(c.options, on)) continue;
        if (typeof c.options[on] !== 'boolean') err(where + '.options.' + on + ' 必须是布尔');
        if (reportOptions && on) reportOptions(on);
      }
    } else if (FE.STATUS_GROUPS.indexOf(key) >= 0) {
      if (!Array.isArray(c[key]) || !c[key].length) { err(where + '.' + key + ' 必须是非空数组'); continue; }
      for (var j = 0; j < c[key].length; j++) {
        validateCondition(c[key][j], where + '.' + key + '[' + j + ']', err, warnFn, reportOptions);
      }
    } else {
      err(where + ' 含未知条件关键字: ' + key + '（Foxy 端该条件永远不匹配）');
    }
  }
}
FE.validateCondition = validateCondition;

/* 校验一个直接动作；profile 可省略（popup profile 没有命名布局上下文）。 */
function validateAction(action, where, err, profile) {
  if (!isPlainObject(action)) { err(where + ' 必须是动作对象'); return; }
  var t = action.type;
  if (typeof t !== 'string' || !t) { err(where + ' 缺少动作 type'); return; }
  t = t.toLowerCase();
  if (t === 'key') {
    if (typeof action.key !== 'string' || !action.key) err(where + ' 的 key 动作缺少 key');
    else if (!hasOwnProp(FE.ALL_KEYCODES, action.key.toUpperCase())) err(where + ' 使用了不支持的 KeyCode: ' + action.key);
    if (action.meta != null) {
      var meta = Array.isArray(action.meta) ? action.meta : [action.meta];
      meta.forEach(function (m) {
        if (['SHIFT', 'CTRL', 'ALT', 'META'].indexOf(
          FE.canonicalMetaName ? FE.canonicalMetaName(m) : String(m).toUpperCase()) < 0) {
          err(where + ' 使用了不支持的 meta: ' + m);
        }
      });
    }
  } else if (t === 'modifier') {
    var modifierName = FE.canonicalModifierName
      ? FE.canonicalModifierName(action.modifier)
      : action.modifier;
    if (!modifierName || FE.MODIFIERS.indexOf(modifierName) < 0) {
      err(where + ' 使用了不支持的 modifier: ' + action.modifier);
    }
    if (action.state != null && FE.MODIFIER_STATES.indexOf(String(action.state).toUpperCase()) < 0) {
      err(where + ' 使用了不支持的 modifier state: ' + action.state);
    }
  } else if (t === 'text' || t === 'commit') {
    if (typeof action.text !== 'string') err(where + ' 的 ' + t + ' 动作缺少字符串 text');
  } else if (t === 'switch_layout' || t === 'switch_layout_once') {
    /* 两种切换共用同一套字段与判据：switch_layout_once 只是多一层「下次有效输入后
     * 自动返回原布局」的语义（SKILL.md:1289-1300），目标解析与保留名豁免完全相同。
     * 用 t 拼错误文案，报错时才看得出是哪一种写错了。 */
    if (typeof action.layout !== 'string' || !action.layout) err(where + ' 的 ' + t + ' 动作缺少 layout');
    /* symbols/emoji/kaomoji 既是 app 命令名，实测也可作为 switch_layout 目标
     * （多个官方示例如此使用），因此豁免"目标不存在"检查。 */
    else if (profile && isPlainObject(profile.layouts) && !profile.layouts[action.layout] && FE.RESERVED_LAYOUT_NAMES.indexOf(action.layout) < 0) {
      err(where + ' 的 ' + t + ' 目标不存在: ' + action.layout);
    }
  } else if (t === 'app') {
    var command = typeof action.command === 'string' ? action.command.toLowerCase() : '';
    if (typeof action.command !== 'string' || !action.command) err(where + ' 的 app 动作缺少 command');
    else if (!appCommandExists(action.command)) err(where + ' 使用了不支持的 app command: ' + action.command);
    else if (action.argument != null && typeof action.argument !== 'string') err(where + ' 的 ' + command + ' 命令的 argument 必须是字符串', {code: 'app-argument-type'});
    else if (['select_schema', 'select_switch_option', 'toggle_switch', 'toggle_toolbar_container', 'editor_select_step'].indexOf(command) >= 0 && !(action.argument || '').trim()) {
      err(where + ' 的 ' + command + ' 命令缺少字符串 argument', {code: 'app-argument-required'});
    } else if (command === 'select_switch_option') {
      var separator = action.argument.indexOf('=');
      if (separator < 0 || !action.argument.slice(0, separator).trim() || !action.argument.slice(separator + 1).trim())
        err(where + ' 的 select_switch_option 需要 argument 为 开关名=选项', {code: 'app-switch-option'});
    } else if (command === 'editor_select_step' && FE.APP_ARGUMENT_CHOICES.editor_select_step.indexOf(action.argument.toLowerCase()) < 0) {
      err(where + ' 的 editor_select_step 需要方向 left / right / up / down', {code: 'app-selection-direction'});
    }
  } else {
    err(where + ' 使用了不支持的动作 type: ' + t);
  }
}
FE.validateAction = validateAction;

/* key / override / 变体上的 modifier 字段（规范：SHIFT/CTRL/ALT/META，大小写不敏感；
 * 显式 null 表示「这个位置不是修饰键」，用于把继承来的 foxy.Shift 变回普通键）。
 * 这个字段此前完全没校验 —— 写成 "HYPER" 或数字会一路带到预览里静默失效。 */
function checkKeyModifier(obj, where, err, code) {
  if (!isPlainObject(obj)) return;
  if (!hasOwnProp(obj, 'modifier')) return;
  var v = obj.modifier;
  if (v === null) return;
  if (typeof v !== 'string') {
    err(where + ' 的 modifier 必须是字符串或 null', { code: code || 'bad-modifier' });
    return;
  }
  if (!FE.isModifierName(v)) {
    err(where + ' 的 modifier 不在枚举内: ' + JSON.stringify(v) + '（可用 ' + FE.MODIFIERS.join(' / ') + '，大小写不敏感）',
      { code: code || 'bad-modifier' });
  }
}

/* 变体抑制掩码（SKILL.md「Suppressing an Inherited Key Variant」）：
 * 结构是 { when, remove: true }，只屏蔽**结构相同**的继承变体，不删除键。
 * legacy 写法「只有 when」也识别（见 isVariantMask），新 JSON 建议显式 remove:true。
 * 返回 true 表示这是掩码 —— 调用方据此跳过外观/手势校验（掩码没有外观）。 */
function checkVariantMask(v, where, err) {
  if (!isVariantMask(v)) return false;
  if (hasOwnProp(v, 'remove') && typeof v.remove !== 'boolean') {
    err(where + ' 的 remove 必须是布尔值', { code: 'variant-mask-bad-remove' });
  }
  if (v.remove === true && !isPlainObject(v.when)) {
    err(where + ' 的 remove:true 必须同时给出 when 条件', { code: 'variant-mask-no-when' });
    return true;
  }
  Object.keys(v).forEach(function (k) {
    if (k !== 'when' && k !== 'remove') {
      err(where + ' 是变体抑制掩码，只能包含 when 与 remove，多余字段: ' + k,
        { code: 'variant-mask-extra-fields' });
    }
  });
  return true;
}
FE.checkVariantMask = checkVariantMask;

/* 修饰键状态外观（SKILL.md「Modifier State Appearance」）：
 * modifierStates 只对带 modifier 的键生效，槽位 off/oneshot/locked，
 * 每槽只能写 icon / label；icon 可以是内置名、icons 映射里的名字或内联载荷。 */
/* 图标名解析链：内置名 → 内联载荷（svg:/xml: 或无前缀标记）→ profile/共享 icons 映射。
 * 都不命中时 SKILL.md 规定「不渲染图标、回落文本」，App 也照常加载，所以这里只回一个
 * 描述问题的字符串给调用方决定级别，不自己报错。 */
function iconNameProblem(name, scope) {
  if (name == null) return null;
  if (typeof name !== 'string') return '必须是字符串';
  if (!name) return '不能是空字符串（要清空图标请写 null）';
  if (FE.isBuiltinIcon(name)) return null;
  if (FE.isInlineIcon(name) || FE.isBareIconMarkup(name)) {
    return FE.iconMarkupFromPayload(name) ? null : FE.isAndroidIconMarkup(name) ? '的 Android 图形不能静态预览，保留原文并回落到文字' : '的载荷内容为空或无有效标记';
  }
  if (hasOwnProp(iconMapOf(scope), name)) return null;
  /* 主题包的布局常把 my.* 图标放在同级的 definitions/default.json 里（蓝狐狸就是这样），
   * 布局单独打开时本来就没有那份映射 —— 只警告，才能照常保存与导出。 */
  return '引用了未定义的图标: ' + name + '（预览回落文本；自定义图标名须在 profile 或共享 icons 映射里定义）';
}
/* 键定义与布局按键上的 icon：只查第一层（按键本身），手势里的 icon 由 checkGesture 管。 */
function checkKeyIcon(obj, where, warnFn, scope) {
  if (!isPlainObject(obj) || !hasOwnProp(obj, 'icon')) return;
  var p = iconNameProblem(obj.icon, scope);
  if (p) warnFn(where + '.icon ' + p, { code: 'unknown-icon' });
}
function checkModifierStates(obj, where, err, warnFn, effModifier, scope) {
  if (!isPlainObject(obj) || !hasOwnProp(obj, 'modifierStates')) return;
  var ms = obj.modifierStates;
  var w = where + ' 的 modifierStates';
  if (ms === null) return;                    /* null = 清空继承来的状态外观 */
  if (!isPlainObject(ms)) { err(w + ' 必须是对象或 null', { code: 'bad-modifier-states' }); return; }
  if (!FE.canonicalModifierName(effModifier)) {
    warnFn(w + ' 只对带 modifier 的键生效；该键没有 modifier，这些外观会被忽略',
      { code: 'modifier-states-without-modifier' });
  }
  Object.keys(ms).forEach(function (slot) {
    var sw = w + '.' + slot;
    if (FE.MODIFIER_STATE_SLOTS.indexOf(slot) < 0) {
      err(sw + ' 不是有效的状态槽（可用 ' + FE.MODIFIER_STATE_SLOTS.join(' / ') + '）',
        { code: 'bad-modifier-state-slot' });
      return;
    }
    var val = ms[slot];
    if (val === null) return;                 /* null = 移除该状态继承的外观 */
    if (!isPlainObject(val)) { err(sw + ' 必须是对象或 null', { code: 'bad-modifier-state' }); return; }
    Object.keys(val).forEach(function (f) {
      if (FE.MODIFIER_STATE_FIELDS.indexOf(f) < 0) {
        warnFn(sw + ' 的字段 ' + f + ' 不会被使用（只支持 ' + FE.MODIFIER_STATE_FIELDS.join(' / ') + '）',
          { code: 'unknown-modifier-state-field' });
      }
    });
    if (hasOwnProp(val, 'icon')) {
      var ic = val.icon;
      if (ic === null) return;                /* null = 该状态不画图标，回落到 label */
      if (typeof ic !== 'string') { err(sw + '.icon 必须是字符串或 null', { code: 'bad-icon' }); return; }
      if (!ic) { err(sw + '.icon 不能是空字符串（要清空图标请写 null）', { code: 'bad-icon' }); return; }
      if (FE.ICONS.indexOf(ic) >= 0) return;
      if (FE.isInlineIcon(ic) || FE.isBareIconMarkup(ic)) {
        if (!FE.iconMarkupFromPayload(ic)) {
          if (FE.isAndroidIconMarkup(ic)) warnFn(sw + '.icon 的 Android 图形不能静态预览，已保留原文', {code:'unpreviewable-icon'});
          else err(sw + '.icon 的载荷内容为空或无有效标记', { code: 'bad-icon' });
        }
        return;
      }
      if (!hasOwnProp(iconMapOf(scope), ic)) {
        /* 这是**警告**不是错误：SKILL.md 规定未定义的名字「不渲染图标」、回落文本，
         * App 也照常加载。主题包的布局常把 my.* 图标放在同级的 definitions/default.json
         * 里（蓝狐狸就是这样），布局单独打开时本来就没有那份映射 —— 判成错误会让人
         * 以为文件坏了；级别定成 warn 才能照常保存与导出。 */
        warnFn(sw + '.icon 引用了未定义的图标: ' + ic + '（预览回落文本；自定义图标名须在 profile 或共享 icons 映射里定义）',
          { code: 'unknown-icon' });
      }
    }
    if (hasOwnProp(val, 'label') && val.label !== null && typeof val.label !== 'string') {
      err(sw + '.label 必须是字符串或 null', { code: 'bad-label' });
    }
  });
}
FE.checkModifierStates = checkModifierStates;

function refNameOf(placement) {
  return (isPlainObject(placement) && typeof placement.ref === 'string') ? placement.ref : '内联按键';
}

function checkGestureRefs(container, where, err, profile, scope, warnFn) {
  warnFn = warnFn || function () {};
  var acts = scope ? scope.actions : ((state.profile && isPlainObject(state.profile.actions)) ? state.profile.actions : {});
  var macros = scope ? scope.macros : ((state.profile && isPlainObject(state.profile.macros)) ? state.profile.macros : {});
  function checkSound(source, path, supported) {
    if (!isPlainObject(source) || source.soundEffect == null) return;
    if (!supported) warnFn(path + ' 的 soundEffect 在此位置不生效', {code: 'unused-sound-effect'});
    else if (!FE.soundEffectName(source.soundEffect)) warnFn(path + ' 的 soundEffect 未识别，Foxy 将自动选择音效', {code: 'unknown-sound-effect'});
  }
  function checkExpression(expression, path) {
    if (Array.isArray(expression)) {
      expression.forEach(function (part, index) { checkExpression(part, path + '[' + index + ']'); });
    } else if (typeof expression === 'string') {
      if (!hasOwnProp(acts, expression)) err(path + ' 引用动作名不存在: ' + expression, {code: 'gesture-action-ref'});
    } else if (isPlainObject(expression) && expression.action != null) {
      checkExpression(expression.action, path + '.action');
    } else if (isPlainObject(expression) && expression.ref != null) {
      if (typeof expression.ref !== 'string' || !lookupDef(expression.ref, scope)) err(path + '.ref 引用无法解析: ' + expression.ref, {code: 'gesture-key-ref'});
    } else if (isPlainObject(expression) && expression.macro != null) {
      if (!hasOwnProp(macros, expression.macro)) err(path + ' 引用宏不存在: ' + expression.macro, {code: 'gesture-macro-ref'});
    } else validateAction(expression, path, err, profile);
  }
  checkSound(container, where, true);
  function checkOne(g, gw, supportsSound) {
    if (g == null) return;
    if (isPlainObject(g) && typeof g.ref === 'string' && isPlainObject(g.override)) g = Object.assign({}, g.override, g);
    checkSound(g, gw, supportsSound);
    if (isPlainObject(g) && typeof g.ref === 'string' && !lookupDef(g.ref, scope)) err(gw + '.ref 引用无法解析: ' + g.ref);
    if (typeof g === 'string') {
      if (!acts[g]) err(gw + ' 引用动作名不存在: ' + g);
      return;
    }
    /* 动作数组形式（drag 方向槽位常用）：逐项按动作校验，整体合法 */
    if (Array.isArray(g)) {
      checkExpression(g, gw);
      return;
    }
    if (!isPlainObject(g)) { err(gw + ' 的手势结构无效'); return; }

    if (g.macro != null) {
      if (!macros[g.macro]) err(gw + ' 引用宏不存在: ' + g.macro);
    }
    if (g.action != null) checkExpression(g.action, gw + '.action');
    if (g.actions != null) {
      if (!Array.isArray(g.actions)) err(gw + '.actions 必须是数组');
      else checkExpression(g.actions, gw + '.actions');
    }
    if (g.type != null) validateAction(g, gw, err, profile);
    /* 手势里直接写的 icon（变体 / override 常用）引用未定义名字时同样只提示不报错：
     * 图标映射可能来自同级的共享定义文件（见 checkModifierStates 处的说明）。 */
    checkKeyIcon(g, gw, warnFn, scope);
    if (g.start != null) checkExpression(g.start, gw + '.start');
    if (g.end != null) checkExpression(g.end, gw + '.end');
    if (g.endAction != null) checkExpression(g.endAction, gw + '.endAction');
    /* endActions 是数组形式（hold 结束侧的动作序列） */
    if (g.endActions != null) {
      if (!Array.isArray(g.endActions)) err(gw + '.endActions 必须是数组');
      else checkExpression(g.endActions, gw + '.endActions');
    }
  }
  ['tap', 'doubleTap', 'longPress', 'hold'].forEach(function (f) { checkOne(container[f], where + ' 的 ' + f, f === 'longPress'); });
  if (isPlainObject(container.swipe)) FE.SWIPE_DIRS.forEach(function (d) { checkOne(container.swipe[d], where + ' 的 swipe.' + d, true); });
  checkDrag(container.drag, where + ' 的 drag');
  /* drag：方向槽位与 end 家族都走同一套手势校验，另外单独校验 step / feedback 的取值 */
  function checkDrag(dg, dw) {
    if (dg == null) return;
    if (!isPlainObject(dg)) { err(dw + ' 必须是对象'); return; }
    checkSound(dg, dw, false);
    FE.DRAG_DIRS.forEach(function (d) { checkOne(dg[d], dw + '.' + d, true); });
    if (dg.end != null) checkOne(dg.end, dw + '.end');
    if (dg.endAction != null) checkOne(dg.endAction, dw + '.endAction');
    if (dg.endActions != null) {
      if (!Array.isArray(dg.endActions)) err(dw + '.endActions 必须是数组');
      else checkExpression(dg.endActions, dw + '.endActions');
    }
    if (dg.step != null && (typeof dg.step !== 'number' || !isFinite(dg.step) || dg.step <= 0)) {
      err(dw + '.step 必须是大于 0 的数字（单位 dp）');
    }
    /* feedback 大小写不敏感（Foxy 契约允许 "KEY" / "Vibrate" 等写法；
     * 原值仍按用户输入保留，导出与回显不做强制归一化）。 */
    if (dg.feedback != null && (typeof dg.feedback !== 'string' || FE.DRAG_FEEDBACKS.indexOf(dg.feedback.toLowerCase()) < 0)) {
      err(dw + '.feedback 只能是 ' + FE.DRAG_FEEDBACKS.join(' / ') + '：' + dg.feedback, {code: 'drag-feedback'});
    }
  }
}

FE.validateProfile = function (profile) {
  var errors = [], warnings = [], issues = [];
  /* 定位上下文：进入区段/行/按键时设置，err/warn 自动带上坐标，
   * 这样 UI 能「点击错误 → 跳转并选中该键」。字符串版 errors/warnings 保持原样。 */
  var ctx = null;
  function addIssue(level, msg, loc) {
    if (level === 'error') errors.push(msg); else warnings.push(msg);
    /* loc 只覆盖它显式给出的键，其余坐标沿用当前 ctx：
     * 否则在 checkPlacement 里写 err(msg, {code:'no-tap'}) 会把区段/行/键坐标整块丢掉。 */
    var src = null;
    if (ctx && loc) src = Object.assign({}, ctx, loc);
    else src = loc || ctx;
    var it = { level: level, message: msg, path: (src && src.path) || '配置' };
    if (src) {
      if (src.code) it.code = src.code;
      if (src.layout != null) it.layout = src.layout;
      if (src.isSplit) it.isSplit = true;
      if (src.section != null) it.sectionIndex = src.section;
      if (src.row != null) it.rowIndex = src.row;
      if (src.key != null) it.keyIndex = src.key;
      if (src.group) it.group = src.group;
      /* 定义坐标：按键定义 / 动作 / 宏内部的问题**没有**布局坐标，
       * 只能靠这两个字段让校验条目也可点击跳到定义列表。
       * 早期不传它们 → issueLocatable 判 false → 渲染成不可点的纯文本行，
       * 用户在「校验详情」里点了没反应（用户报告的缺陷），别把这行删掉。 */
      if (src.defKind && src.defName) { it.defKind = src.defKind; it.defName = src.defName; }
    }
    issues.push(it);
  }
  function err(msg, loc) { addIssue('error', msg, loc); }
  function warn(msg, loc) { addIssue('warn', msg, loc); }
  /* 变体条件里出现过的选项名：收集起来给预览工具栏当开关用（未声明的选项在
   * Foxy 端是中性，编辑器读不到 schema switches，只能按「用户写了就列出来」处理）。 */
  var optionNames = {};
  function reportOptionName(name) { if (name) optionNames[name] = true; }
  /* 在给定定位上下文中执行 fn，结束后恢复（支持嵌套：区段 → 行 → 按键） */
  function inCtx(next, fn) {
    var prev = ctx;
    ctx = next;
    try { return fn(); } finally { ctx = prev; }
  }

  /* 显式作用域：解析器（lookupDef / evalPlacement / resolveActionSpec）全部走 scope，
   * 不再临时改写 state.profile。因此 validateProfile 现在可重入、可并发，
   * 也能校验一份尚未装入编辑器状态的 profile（如 check-real-files）。 */
  var scope = scopeFrom(profile);
  {
    if (!isPlainObject(profile)) { err('配置不是 JSON 对象'); return { errors: errors, warnings: warnings, issues: issues }; }
    if (profile.type != null && profile.type !== 'foxy.keyboard-layout') {
      err('type 字段必须为 "foxy.keyboard-layout"，当前为 ' + JSON.stringify(profile.type));
    }
    if (!isPlainObject(profile.layouts) || Object.keys(profile.layouts).length === 0) {
      err('layouts 必须是非空对象');
    }
    /* 顶层 icons：自定义图标名 → 内联 SVG/XML 载荷（文档：键的 icon 可以引用这里，
     * definitions.json 里的 icons 与布局自己的同名合并、以布局为准）。
     * 这里只查形状，不解析 SVG —— 渲染时 iconSvgOf 会做清洗并回落到文本标签。 */
    if (profile.icons != null) {
      if (!isPlainObject(profile.icons)) {
        err('icons 必须是「图标名 → 内联 svg:/xml: 载荷」对象');
      } else {
        Object.keys(profile.icons).forEach(function (n) {
          var v = profile.icons[n];
          if (!n) err('icons 含空名字');
          else if (typeof v !== 'string') err('icons.' + n + ' 必须是字符串');
          else if (!FE.isInlineIcon(v) && !FE.isBareIconMarkup(v)) err('icons.' + n + ' 必须以 svg: 或 xml: 开头（自定义图标载荷）');
          else if (!FE.iconMarkupFromPayload(v)) {
            if (FE.isAndroidIconMarkup(v)) warn('icons.' + n + ' 的 Android 图形不能静态预览，已保留原文', {code:'unpreviewable-icon',path:'icons.' + n});
            else err('icons.' + n + ' 的载荷内容为空或无有效标记');
          }
          /* 无前缀的裸标记 App 端能解析（f52.java 只在有前缀时剥），
           * 所以按内联载荷接受，只提示补前缀，不判非法。 */
          else if (!FE.isInlineIcon(v)) warn('icons.' + n + ' 没有 svg:/xml: 前缀，已按内联载荷处理（建议补前缀）');
        });
      }
    }

    var keys = isPlainObject(profile.keys) ? profile.keys : {};
    var layoutNames = isPlainObject(profile.layouts) ? Object.keys(profile.layouts) : [];

    /* ---- 按键定义 ---- */
    var color = {};
    function visitKeyRef(n, path) {
      if (color[n] === 2) return;
      if (color[n] === 1) { err('按键引用链存在循环: ' + path.join(' → ') + ' → ' + n); return; }
      color[n] = 1;
      var d = keys[n];
      if (isPlainObject(d) && typeof d.ref === 'string') visitKeyRef(d.ref, path.concat([n]));
      color[n] = 2;
    }
    for (var kn in keys) {
      if (!Object.prototype.hasOwnProperty.call(keys, kn)) continue;
      /* 每条按键定义都在**自己的定位上下文**里检查：条目内部的问题于是自动带上
       * defKind/defName，校验详情里的条目才能点击跳到该定义（见 addIssue）。
       * inCtx 是同步执行的，所以闭包读到的 kn 就是当前这一轮的键名。 */
      inCtx({ path: '按键定义 “' + kn + '”', defKind: 'key', defName: kn }, function () {
      var kd = keys[kn];
      if (!isPlainObject(kd)) { err('按键定义 “' + kn + '” 不是对象'); return; }
      if (kd.ref != null && typeof kd.ref !== 'string') err('按键定义 “' + kn + '” 的 ref 必须是字符串');
      else if (typeof kd.ref === 'string' && !lookupDef(kd.ref, scope)) err('按键定义 “' + kn + '” 的 ref 无法解析: ' + kd.ref);
      if (kd.ref === kn) err('按键定义 “' + kn + '” 引用了自身');
      if (kd.hold != null && kd.longPress != null) err('按键定义 “' + kn + '” 同时定义了 hold 与 longPress');
      checkGestureRefs(kd, '按键定义 “' + kn + '”', err, profile, scope, warn);
      checkKeyModifier(kd, '按键定义 “' + kn + '”', err);
      checkKeyIcon(kd, '按键定义 “' + kn + '”', warn, scope);
      /* 状态外观只对带 modifier 的键生效：用解析后的有效 modifier 判断，
       * 免得把从 ref 继承来的 modifier 误报成「没有 modifier」。 */
      var kdEffMod = evalKeyRef(kn, NEUTRAL_STATUS, null, scope).eff.modifier;
      checkModifierStates(kd, '按键定义 “' + kn + '”', err, warn, kdEffMod, scope);
      if (Array.isArray(kd.variants)) {
        kd.variants.forEach(function (v, vi) {
          if (!isPlainObject(v)) { err('按键定义 “' + kn + '” 的变体 ' + vi + ' 不是对象'); return; }
          checkKeyModifier(v, '按键定义 “' + kn + '” 变体 ' + vi, err);
          checkKeyIcon(v, '按键定义 “' + kn + '” 变体 ' + vi, warn, scope);
          /* 变体抑制只对「布局里的按键」有意义：按键定义没有可屏蔽的继承来源。 */
          if (v.remove === true) err('按键定义 “' + kn + '” 变体 ' + vi + ' 的 remove 只能用在布局里的按键上（按键定义没有可屏蔽的继承变体）', { code: 'variant-mask-not-in-placement' });
          checkModifierStates(v, '按键定义 “' + kn + '” 变体 ' + vi, err, warn, kdEffMod, scope);
          if (typeof v.ref === 'string' && !lookupDef(v.ref, scope)) err('按键定义 “' + kn + '” 变体 ' + vi + ' 的 ref 无法解析: ' + v.ref);
          if (v.when != null && !isPlainObject(v.when)) err('按键定义 “' + kn + '” 变体 ' + vi + ' 的 when 必须是对象');
          else if (isPlainObject(v.when)) validateCondition(v.when.rime, '按键定义 “' + kn + '” 变体 ' + vi + ' 的条件', err, warn, reportOptionName);
          checkGestureRefs(v, '按键定义 “' + kn + '” 变体 ' + vi, err, profile, scope, warn);
        });
      }
      });
    }
    /* 引用链循环：错误挂在**起点键**的定义上，至少能跳到参与循环的某个定义
     * （循环往往横跨多条定义，没有唯一的"出错键"）。 */
    for (var kn2 in keys) if (Object.prototype.hasOwnProperty.call(keys, kn2)) {
      inCtx({ path: '按键定义 “' + kn2 + '”', defKind: 'key', defName: kn2 }, function () { visitKeyRef(kn2, []); });
    }

    /* ---- 命名布局 ---- */
    layoutNames.forEach(function (ln) {
      var L = profile.layouts[ln];
      if (!isPlainObject(L)) { err('布局 “' + ln + '” 不是对象'); return; }
      if (Array.isArray(L.variants)) {
        L.variants.forEach(function (v, vi) {
          if (isPlainObject(v) && v.remove === true) err('布局 “' + ln + '” 的变体 ' + vi + ' 不能用 remove：变体抑制只适用于布局里的按键（placement），不是命名布局变体特性', { code: 'variant-mask-not-in-layout' });
          if (!isPlainObject(v) || typeof v.layout !== 'string') err('布局 “' + ln + '” 的变体 ' + vi + ' 缺少 layout 字段');
          else if (!(v.layout in profile.layouts)) err('布局 “' + ln + '” 的变体指向不存在的布局: ' + v.layout);
          if (isPlainObject(v)) {
            if (!isPlainObject(v.when)) err('布局 “' + ln + '” 的变体 ' + vi + ' 缺少 when 条件对象');
            else validateCondition(v.when.rime, '布局 “' + ln + '” 的变体 ' + vi + ' 的条件', err, warn, reportOptionName);
          }
        });
        /* 布局变体循环检测 */
        var lcolor = {};
        function visitLayout(n, path) {
          if (lcolor[n] === 2) return;
          if (lcolor[n] === 1) { err('布局变体存在循环: ' + path.join(' → ') + ' → ' + n); return; }
          lcolor[n] = 1;
          var LL = profile.layouts[n];
          if (isPlainObject(LL) && Array.isArray(LL.variants)) {
            LL.variants.forEach(function (v) {
              if (isPlainObject(v) && typeof v.layout === 'string' && v.layout in profile.layouts) visitLayout(v.layout, path.concat([n]));
            });
          }
          lcolor[n] = 2;
        }
        visitLayout(ln, []);
      }
      if (isPlainObject(L.override)) {
        ['keyboardHeightPercent', 'keyboardHeightPercentLandscape'].forEach(function (f) {
          var v = L.override[f];
          if (v != null && (typeof v !== 'number' || v < 0.1 || v > 0.9)) {
            warn('布局 “' + ln + '” 的 ' + f + ' 建议在 0.1–0.9 之间，当前为 ' + JSON.stringify(v));
          }
        });
        /* 命名布局 override 的内边距（SKILL.md）：整数 dp，0–150，
         * 竖屏/横屏各一套左右与底部间距；省略走常规设置回落。 */
        FE.LAYOUT_PADDING_FIELDS.forEach(function (f) {
          var v = L.override[f];
          if (v == null) return;
          if (typeof v !== 'number' || !isFinite(v) || Math.floor(v) !== v || v < 0 || v > FE.LAYOUT_PADDING_MAX) {
            err('布局 “' + ln + '” 的 ' + f + ' 必须是 0–' + FE.LAYOUT_PADDING_MAX + ' 的整数 dp，当前为 ' + JSON.stringify(v),
              { code: 'bad-layout-padding' });
          }
        });
      }
      if (!Array.isArray(L.sections) || !L.sections.length) {
        err('布局 “' + ln + '” 缺少有效的 sections');
      } else {
        validateSectionsArr(L.sections, ln, false);
      }

      /* ---- 分体片段（split） ---- */
      if (L.split !== undefined) {
        if (!isPlainObject(L.split)) {
          err('布局 “' + ln + '” 的 split 必须是对象');
        } else if (!Array.isArray(L.split.sections) || !L.split.sections.length) {
          err('布局 “' + ln + '” 的 split 片段缺少有效的 sections');
        } else {
          validateSectionsArr(L.split.sections, ln, true);
          var unSplit = FE.layoutHeightUnits(L, scope), usSplit = FE.layoutHeightUnits(L.split, scope);
          if (Math.abs(unSplit - usSplit) > 0.01) {
            warn('布局 “' + ln + '” 常规(' + (Math.round(unSplit * 100) / 100) +
              ') 与分体(' + (Math.round(usSplit * 100) / 100) + ')高度单位不一致');
          }
        }
      }

      /* ---- 文本编辑布局（text_editor）：必须恰好一个 rows 区段、恰好一行 ---- */
      if (ln === 'text_editor') {
        var tSecs = Array.isArray(L.sections) ? L.sections : [];
        var tRowsSecs = tSecs.filter(function (s) { return isPlainObject(s) && s.type === 'rows'; });
        if (tSecs.length !== 1 || tRowsSecs.length !== 1) {
          err('布局 “text_editor” 必须恰好包含一个 rows 区段，当前为 ' + tSecs.length +
            ' 个区段；Foxy 会回退到内置编辑行');
        } else {
          var tRows = FE.rowsOfSection(tRowsSecs[0]);
          if (tRows.length !== 1) {
            err('布局 “text_editor” 的 rows 区段必须恰好包含一行，当前为 ' + tRows.length +
              ' 行；Foxy 会回退到内置编辑行');
          }
        }
      }
    });

    /* 校验一个 sections 数组（常规或分体片段共用） */
    function validateSectionsArr(sections, ln, isSplit) {
      var pfx = '布局 “' + ln + '”' + (isSplit ? ' 分体片段' : '');
      sections.forEach(function (s, si) {
        inCtx({ path: pfx + ' 区段 ' + si, layout: ln, isSplit: !!isSplit, section: si }, function () {
        if (!isPlainObject(s)) { err(pfx + ' 的区段 ' + si + ' 不是对象', { code: 'section-not-object', path: pfx + ' 区段 ' + si, layout: ln, isSplit: !!isSplit, section: si }); return; }
        if (s.type === 'rows') {
          FE.rowsOfSection(s).forEach(function (row, ri) {
            inCtx({ path: pfx + ' 区段 ' + si + ' 行 ' + ri, layout: ln, isSplit: !!isSplit, section: si, row: ri, group: 'rows' }, function () {
            var hasAuto = false, fixedSum = 0;
            row.keys.forEach(function (k) {
              var ev = isPlainObject(k) ? FE.evalPlacement(k, NEUTRAL_STATUS, scope) : null;
              var w = isPlainObject(k) && k.weight != null
                ? k.weight
                : (ev && ev.eff && ev.eff.weight != null ? ev.eff.weight : 1);
              if (w === 'auto') {
                hasAuto = true;
              } else {
                var wn = Number(w);
                if (!isFinite(wn) || wn <= 0) {
                  err(pfx + ' 区段 ' + si + ' 行 ' + ri + ' 的 weight 必须是大于 0 的有限数或 "auto"', { code: 'bad-weight' });
                } else {
                  fixedSum += wn;
                }
              }
            });
            var hasTotalWeight = typeof row.totalWeight === 'number' && isFinite(row.totalWeight) && row.totalWeight > 0;
            if (hasAuto && !hasTotalWeight) {
              err(pfx + ' 区段 ' + si + ' 行 ' + ri + ' 使用了 weight:"auto" 但未提供有效 totalWeight', { code: 'auto-without-totalweight' });
            } else if (hasAuto && row.totalWeight <= fixedSum + 1e-9) {
              err(pfx + ' 区段 ' + si + ' 行 ' + ri + ' 的 totalWeight(' + row.totalWeight + ') 不足以分配 auto 权重', { code: 'totalweight-too-small' });
            }
            row.keys.forEach(function (k, ki) {
              checkPlacement(k, pfx, si, '行 ' + ri + ' 按键 ' + ki, { code: null, path: pfx + ' 区段 ' + si + ' 行 ' + ri + ' 按键 ' + ki, layout: ln, isSplit: !!isSplit, section: si, row: ri, key: ki, group: 'rows' });
            });
            });
          });
        } else if (s.type === 'grid') {
          var cols = s.columns, rws = s.rows;
          if (!Number.isInteger(cols) || cols < 1) err(pfx + ' 区段 ' + si + ' 的 columns 无效', { code: 'bad-grid-columns' });
          if (!Number.isInteger(rws) || rws < 1) err(pfx + ' 区段 ' + si + ' 的 rows 无效', { code: 'bad-grid-rows' });
          /* rowHeights 的三条硬约束**都是 App 端的布局级致命条件**：长度必须等于
           * rows、每项必须是 > 0 的数，否则该网格不构建 → 区段为 null →
           * 整个布局解析失败（fo.java:1501/1601-1608 + 1796）。
           * 早期这里只判「是不是数组」，于是 `columns:5, rows:5, rowHeights:[4.8]`
           * 这类文件**零错误零警告**地通过校验，而它在手机上根本不显示 ——
           * 用户看到的只有编辑器里那团错乱的预览，拿不到任何线索。 */
          if (s.rowHeights != null && !Array.isArray(s.rowHeights)) {
            err(pfx + ' 区段 ' + si + ' 的 rowHeights 必须是数组', { code: 'bad-rowheights' });
          } else if (Array.isArray(s.rowHeights)) {
            /* rows 无效时已在上面报过错，这里用 rowHeights 自身长度当 n，
             * 只判「每项是否为正数」，避免对同一处重复报两条。 */
            var rhArr = s.rowHeights;
            var rhN = (Number.isInteger(rws) && rws > 0) ? rws : rhArr.length;
            if (rhN > 0 && rhArr.length !== rhN) {
              err(pfx + ' 区段 ' + si + ' 的 rowHeights 有 ' + rhArr.length +
                ' 项，必须恰好等于 rows（' + rhN + ' 项）；Foxy 会因此丢弃整个网格区段，' +
                '进而导致布局 “' + ln + '” 解析失败', { code: 'rowheights-length-mismatch' });
            } else if (rhArr.length && FE.effectiveRowHeights(rhArr, rhArr.length) === null) {
              err(pfx + ' 区段 ' + si + ' 的 rowHeights 每一项都必须是大于 0 的数；' +
                'Foxy 会因此丢弃整个网格区段，进而导致布局 “' + ln + '” 解析失败',
                { code: 'rowheights-not-positive' });
            }
          }
          var C = Number.isInteger(cols) ? cols : 1, R = Number.isInteger(rws) ? rws : 1;
          var occ = {};
          (Array.isArray(s.keys) ? s.keys : []).forEach(function (k, ki) {
            var gkey = { path: pfx + ' 区段 ' + si + ' 网格按键 ' + ki, layout: ln, isSplit: !!isSplit, section: si, key: ki, group: 'grid' };
            if (!isPlainObject(k)) { err(pfx + ' 区段 ' + si + ' 网格按键 ' + ki + ' 不是对象', Object.assign({}, gkey, { code: 'key-not-object' })); return; }
            /* 网格坐标：column/row 为正名，col 是文档认可的别名；跨距同理 colSpan/col 别名。
             * 别名缺失会让合法布局被误判为「缺少整数 column/row」。 */
            var c = Number.isInteger(k.column) ? k.column : k.col;
            var r = k.row;
            var csRaw = k.columnSpan != null ? k.columnSpan : k.colSpan;
            var cs = csRaw != null ? csRaw : 1, rs = k.rowSpan != null ? k.rowSpan : 1;
            var label = refNameOf(k);
            if (!Number.isInteger(c) || !Number.isInteger(r)) { err(pfx + ' 网格按键 ' + label + ' 缺少整数 column/row', Object.assign({}, gkey, { code: 'grid-missing-cell' })); }
            else {
              if (cs < 1 || rs < 1) err(pfx + ' 网格按键 ' + label + ' 的跨距必须 ≥1', Object.assign({}, gkey, { code: 'grid-bad-span' }));
              if (c < 0 || r < 0 || c + cs > C || r + rs > R) err(pfx + ' 网格按键 ' + label + ' 超出网格范围', Object.assign({}, gkey, { code: 'grid-out-of-range' }));
              var limC = Math.min(c + cs, C), limR = Math.min(r + rs, R);
              for (var y = Math.max(0, r); y < limR; y++) {
                for (var x = Math.max(0, c); x < limC; x++) {
                  var id = x + ',' + y;
                  if (occ[id] != null) err(pfx + ' 网格按键 ' + label + ' 与 ' + occ[id] + ' 在单元格 (' + id + ') 重叠', Object.assign({}, gkey, { code: 'grid-overlap' }));
                  else occ[id] = label;
                }
              }
            }
            checkPlacement(k, pfx, si, '网格按键 ' + label, gkey);
          });
          if (Number.isInteger(cols) && cols > 0 && Number.isInteger(rws) && rws > 0) {
            var holes = [];
            for (var gy = 0; gy < R; gy++) for (var gx = 0; gx < C; gx++) {
              if (occ[gx + ',' + gy] == null) holes.push('(' + gx + ',' + gy + ')');
            }
            /* 文档只要求网格不重叠、不越界，并未要求铺满；空格子会渲染为留白，
             * 属合法（如异形回车、留白布局）。这里给提示而非错误，避免误报。 */
            if (holes.length) warn(pfx + ' 区段 ' + si + ' 网格有 ' + holes.length + ' 个空单元格（将渲染为留白）: ' + holes.slice(0, 8).join('、') + (holes.length > 8 ? '…' : ''), { code: 'grid-holes' });
          }
        } else {
          err(pfx + ' 区段 ' + si + ' 的 type 必须是 rows 或 grid', { code: 'bad-section-type' });
        }
        });
      });
    }

    function checkPlacement(k, pfx, si, where, kctx) {
      if (!isPlainObject(k)) { err(pfx + ' ' + where + ' 不是对象', Object.assign({}, kctx, { code: 'key-not-object' })); return; }
      var full = pfx + ' ' + where;
      /* 该按键内的所有问题都带上 kctx（区段/行/键坐标），供 UI 跳转定位 */
      inCtx(kctx, function () {
      if (k.ref != null && typeof k.ref !== 'string') err(full + ' 的 ref 必须是字符串', { code: 'bad-ref-type' });
      else if (typeof k.ref === 'string' && k.ref && !lookupDef(k.ref, scope)) err(full + ' 的 ref 无法解析: ' + k.ref, { code: 'unresolved-ref' });
      var ev = FE.evalPlacement(k, NEUTRAL_STATUS, scope);
       var baseStateProblems = {
         'unresolved-ref': !!ev.unresolved,
         'ref-cycle': !!ev.cycle,
         'no-tap': ev.eff.tap == null,
         'hold-longpress': ev.eff.hold != null && ev.eff.longPress != null
       };
       var stateProblemsReported = {};
      if (ev.unresolved) err(full + ' 引用链无法解析: ' + ev.unresolved, { code: 'unresolved-ref' });
      if (ev.cycle) err(full + ' 引用链存在循环: ' + ev.cycle, { code: 'ref-cycle' });
      if (ev.eff.tap == null) err(full + '（' + refNameOf(k) + '）解析后缺少点击动作 tap', { code: 'no-tap' });
      if (ev.eff.hold != null && ev.eff.longPress != null) err(full + '（' + refNameOf(k) + '）同时定义了 hold 与 longPress', { code: 'hold-longpress' });
      checkGestureRefs(k, full, err, profile, scope, warn);
      checkKeyModifier(k, full, err);
      checkKeyIcon(k, full, warn, scope);
      var placeEffMod = ev.eff.modifier;
      checkModifierStates(k, full, err, warn, placeEffMod, scope);
      if (Array.isArray(k.variants)) k.variants.forEach(function (v, vi) {
        if (!isPlainObject(v)) { err(full + ' 的变体 ' + vi + ' 不是对象', { code: 'variant-not-object' }); return; }
        checkKeyModifier(v, full + ' 变体 ' + vi, err);
        checkKeyIcon(v, full + ' 变体 ' + vi, warn, scope);
        checkVariantMask(v, full + ' 变体 ' + vi, err);
        checkModifierStates(v, full + ' 变体 ' + vi, err, warn, placeEffMod, scope);
        if (typeof v.ref === 'string' && !lookupDef(v.ref, scope)) err(full + ' 变体 ' + vi + ' 的 ref 无法解析: ' + v.ref, { code: 'unresolved-ref' });
        if (v.when != null && !isPlainObject(v.when)) err(full + ' 变体 ' + vi + ' 的 when 必须是对象', { code: 'variant-not-object' });
        else if (isPlainObject(v.when)) validateCondition(v.when.rime, full + ' 变体 ' + vi + ' 的条件', err, warn, reportOptionName);
        checkGestureRefs(v, full + ' 变体 ' + vi, err, profile, scope, warn);
      });
      if (isPlainObject(k.override)) {
        checkGestureRefs(k.override, full + ' override', err, profile, scope, warn);
        checkKeyIcon(k.override, full + ' override', warn, scope);
        checkKeyModifier(k.override, full + ' override', err);
        checkModifierStates(k.override, full + ' override', err, warn, placeEffMod, scope);
        if (Array.isArray(k.override.variants)) k.override.variants.forEach(function (v, vi) {
          if (!isPlainObject(v)) { err(full + ' override 变体 ' + vi + ' 不是对象', { code: 'variant-not-object' }); return; }
          checkKeyIcon(v, full + ' override 变体 ' + vi, warn, scope);
          checkKeyModifier(v, full + ' override 变体 ' + vi, err);
          checkVariantMask(v, full + ' override 变体 ' + vi, err);
          checkModifierStates(v, full + ' override 变体 ' + vi, err, warn, placeEffMod, scope);
          if (typeof v.ref === 'string' && !lookupDef(v.ref, scope)) err(full + ' override 变体 ' + vi + ' 的 ref 无法解析: ' + v.ref, { code: 'unresolved-ref' });
          if (v.when != null && !isPlainObject(v.when)) err(full + ' override 变体 ' + vi + ' 的 when 必须是对象', { code: 'variant-not-object' });
          else if (isPlainObject(v.when)) validateCondition(v.when.rime, full + ' override 变体 ' + vi + ' 的条件', err, warn, reportOptionName);
          checkGestureRefs(v, full + ' override 变体 ' + vi, err, profile, scope, warn);
        });
      }
      /* 三个布尔状态共 8 种组合，逐一验证最终引用、tap 与手势冲突。 */
      for (var mask = 0; mask < 8; mask++) {
        var st = { composing: !!(mask & 1), ascii_mode: !!(mask & 2), disabled: !!(mask & 4) };
        var sev = FE.evalPlacement(k, st, scope);
        var suffix = '（状态 composing=' + st.composing + ', ascii_mode=' + st.ascii_mode + ', disabled=' + st.disabled + '）';
                 function reportStateProblem(code, message) {
           if (baseStateProblems[code] || stateProblemsReported[code]) return;
           stateProblemsReported[code] = true;
           err(full + suffix + message, { code: code, state: st });
         }
         if (sev.unresolved) reportStateProblem('unresolved-ref', ' 引用链无法解析: ' + sev.unresolved);
         if (sev.cycle) reportStateProblem('ref-cycle', ' 引用链存在循环: ' + sev.cycle);
         if (sev.eff.tap == null) reportStateProblem('no-tap', ' 解析后缺少点击动作 tap');
         if (sev.eff.hold != null && sev.eff.longPress != null) reportStateProblem('hold-longpress', ' 同时定义了 hold 与 longPress');



      }
      });
    }

    /* ---- 顶层动作（同样带定义坐标，让条目可点击跳到该动作） ---- */
    var topActions = isPlainObject(profile.actions) ? profile.actions : {};
    Object.keys(topActions).forEach(function (an) {
      inCtx({ path: '动作 “' + an + '”', defKind: 'action', defName: an }, function () {
        validateAction(topActions[an], '动作 “' + an + '”', err, profile);
      });
    });

    /* ---- 高度单位兼容性 ---- */
    if (layoutNames.length > 1) {
      var unitsArr = layoutNames.map(function (ln) { return FE.layoutHeightUnits(profile.layouts[ln], scope); });
      var mn = Math.min.apply(null, unitsArr), mx = Math.max.apply(null, unitsArr);
      if (mx - mn > 0.01) {
        warn('各布局总高度单位不一致（同一单位在不同布局中的行高可能不同）：' +
          layoutNames.map(function (ln, i) { return ln + '=' + (Math.round(unitsArr[i] * 100) / 100); }).join('、'));
      }
    }

    /* ---- 宏（每条宏一个定位上下文，条目可点击跳到该宏） ---- */
    var macros = isPlainObject(profile.macros) ? profile.macros : {};
    for (var mn2 in macros) {
      if (!Object.prototype.hasOwnProperty.call(macros, mn2)) continue;
      inCtx({ path: '宏 “' + mn2 + '”', defKind: 'macro', defName: mn2 }, function () {
      if (!Array.isArray(macros[mn2])) { err('宏 “' + mn2 + '” 必须是数组'); return; }
      macros[mn2].forEach(function (step, i) {
        var where = '宏 “' + mn2 + '” 步骤 ' + i;
        /* 宏步骤的第四种写法：{ "ref": "rime.a" } 直接引用按键定义。
         * 引用按名字保留、执行时才解析（不在解析布局时展平），所以这里只查名字存在。 */
        var keyRefStep = isPlainObject(step) && typeof step.ref === 'string' && step.ref
          && step.action == null && step.macro == null && step.type == null;
        var target = isPlainObject(step) && typeof step.action === 'string' ? step.action : (typeof step === 'string' ? step : null);
        if (keyRefStep) {
          if (!lookupDef(step.ref, scope)) err(where + ' 引用的按键不存在: ' + step.ref);
          Object.keys(step).forEach(function (k) {
            if (k !== 'ref') err(where + ' 的按键引用只能包含 ref 字段，多余字段: ' + k);
          });
        } else if (target) {
          if (!(isPlainObject(profile.actions) && profile.actions[target])) err(where + ' 引用动作名不存在: ' + target);
        } else if (isPlainObject(step) && isPlainObject(step.action)) {
          validateAction(step.action, where + '.action', err, profile);
        } else if (isPlainObject(step) && step.macro != null) {
          if (!(isPlainObject(profile.macros) && profile.macros[step.macro])) err(where + ' 引用宏不存在: ' + step.macro);
        } else if (isPlainObject(step) && step.type != null) {
          validateAction(step, where, err, profile);
        } else {
          err(where + ' 结构无效');
        }
      });
      });
    }
  }
  /* errors/warnings 保持字符串数组（历史 API 与既有断言不变）；
   * issues 为等长的结构化版本，带 code 与区段/行/键坐标，供 UI 跳转定位。
   * optionNames 是变体条件里出现过的选项名（排序后），供预览栏生成开关。 */
  return {
    errors: errors, warnings: warnings, issues: issues,
    optionNames: Object.keys(optionNames).sort()
  };
};

/* ================================================================
 * 六、profile 归一化与序列化
 * ================================================================ */
FE.normalizeProfile = function (p) {
  if (!isPlainObject(p)) p = {};
  if (!isPlainObject(p.keys)) p.keys = {};
  if (!isPlainObject(p.layouts)) p.layouts = {};
  if (!isPlainObject(p.actions)) p.actions = {};
  if (!isPlainObject(p.macros)) p.macros = {};
  return p;
};

FE.serializeProfile = function (p, includeType) {
  var out = deepClone(p);
  if (includeType !== false && out.type == null) out.type = 'foxy.keyboard-layout';
  if (includeType === false) delete out.type;
  /* 把 type 移到最前，author 随后 */
  var ordered = {};
  if (out.type != null) ordered.type = out.type;
  if (out.author != null) ordered.author = out.author;
  for (var k in out) {
    if (k === 'type' || k === 'author') continue;
    if (Object.prototype.hasOwnProperty.call(out, k)) ordered[k] = out[k];
  }
  return JSON.stringify(ordered, null, 2);
};

/* ---------------- 宽松 JSON 诊断与修复 ----------------
 * 手工编辑的布局文件常见问题：UTF-8 BOM、多余尾逗号、注释、单引号字符串、
 * 未加引号的键名、全角标点。inspectJsonText 报告问题（类型/次数/行号/字符位置）
 * 并给出修复后的文本；sanitizeJsonText 是其简化封装，只返回修复后的文本。
 * 扫描是"字符串感知"的：字符串内部的内容一律原样保留。 */
var FULLWIDTH_MAP = {
  '\uFF0C': ',',  /* ， */
  '\uFF1A': ':',  /* ： */
  '\uFF1B': ';',  /* ； */
  '\u201C': '"',  /* “ */
  '\u201D': '"',  /* ” */
  '\u2018': '"',  /* ‘ */
  '\u2019': '"',  /* ’ */
  '\uFF3B': '[',  /* ［ */
  '\uFF3D': ']',  /* ］ */
  '\uFF5B': '{',  /* ｛ */
  '\uFF5D': '}',  /* ｝ */
  '\u3000': ' '   /* 全角空格 */
};

FE.inspectJsonText = function (text) {
  var original = String(text);
  var src = original;
  var bomOffset = 0;
  var bomFound = src.charCodeAt(0) === 0xFEFF;
  if (bomFound) { src = src.slice(1); bomOffset = 1; }
  var n = src.length, i = 0, line = 1;
  var out = [];
  var found = { trailingComma: [], lineComment: [], blockComment: [], singleQuote: [], unquotedKey: [], fullwidth: [] };
  function record(kind, pos) { found[kind].push({ line: line, pos: pos + bomOffset }); }

  while (i < n) {
    var c = src.charAt(i);

    if (c === '\n') { line++; out.push(c); i++; continue; }

    /* 双引号字符串（顺带把全角引号规范化为双引号）
     * 规则：ASCII " 开启的字符串只由 ASCII " 闭合，内部的全角引号视为内容保留；
     *       全角引号开启的字符串由全角引号或 ASCII " 闭合。 */
    if (c === '"' || c === '\u201C' || c === '\u201D') {
      var openedAscii = (c === '"');
      if (!openedAscii) record('fullwidth', i);
      out.push('"');
      i++;
      while (i < n) {
        var d = src.charAt(i);
        if (d === '\\') {
          out.push(d);
          var nx = src.charAt(i + 1);
          if (nx) { out.push(nx); if (nx === '\n') line++; i += 2; } else i++;
          continue;
        }
        if (d === '\n') { line++; out.push(d); i++; continue; }
        if (openedAscii ? (d === '"') : (d === '"' || d === '\u201C' || d === '\u201D')) {
          if (!openedAscii && d !== '"') record('fullwidth', i);
          out.push('"');
          i++;
          break;
        }
        out.push(d); i++;
      }
      continue;
    }

    /* 单引号字符串 → 双引号（同上规则） */
    if (c === "'" || c === '\u2018' || c === '\u2019') {
      var singleAscii = (c === "'");
      record('singleQuote', i);
      if (!singleAscii) record('fullwidth', i);
      i++;
      var buf = '';
      while (i < n) {
        var d2 = src.charAt(i);
        if (d2 === '\\') {
          var e2 = src.charAt(i + 1);
          if (e2 === "'" || e2 === '\u2018' || e2 === '\u2019') { buf += "'"; i += 2; continue; }
          if (e2 === '"') { buf += '\\"'; i += 2; continue; }
          if (e2 === '\\') { buf += '\\\\'; i += 2; continue; }
          if (e2 === 'n') { buf += '\\n'; i += 2; continue; }
          if (e2 === 't') { buf += '\\t'; i += 2; continue; }
          if (e2 === 'r') { buf += '\\r'; i += 2; continue; }
          buf += '\\' + (e2 || ''); i += 2; continue;
        }
        if (d2 === '"') { buf += '\\"'; i++; continue; }
        if (d2 === '\n') line++;
        if (singleAscii ? (d2 === "'") : (d2 === "'" || d2 === '\u2018' || d2 === '\u2019')) { i++; break; }
        buf += d2; i++;
      }
      out.push('"' + buf + '"');
      continue;
    }

    /* 注释 */
    if (c === '/' && src.charAt(i + 1) === '/') {
      record('lineComment', i);
      while (i < n && src.charAt(i) !== '\n') i++;
      continue;
    }
    if (c === '/' && src.charAt(i + 1) === '*') {
      record('blockComment', i);
      i += 2;
      var keptNewline = false;
      while (i < n && !(src.charAt(i) === '*' && src.charAt(i + 1) === '/')) {
        if (src.charAt(i) === '\n') { line++; out.push('\n'); keptNewline = true; } /* 保留换行以维持行号 */
        i++;
      }
      i += 2;
      /* 单行块注释至少留下空白，防止相邻 token 被静默拼接。 */
      if (!keptNewline) out.push(' ');
      continue;
    }

    /* } / ] 前的多余尾逗号 */
    if (c === ',') {
      var j = i + 1;
      while (j < n && /\s/.test(src.charAt(j))) j++;
      if (j < n && (src.charAt(j) === '}' || src.charAt(j) === ']')) {
        record('trailingComma', i);
        i++;
        continue;
      }
      out.push(c); i++; continue;
    }

    /* 全角结构标点（全角逗号同样参与尾逗号判定） */
    if (FULLWIDTH_MAP[c] != null) {
      if (FULLWIDTH_MAP[c] === ',') {
        var mj = i + 1;
        while (mj < n && /\s/.test(src.charAt(mj))) mj++;
        if (mj < n && (src.charAt(mj) === '}' || src.charAt(mj) === ']')) {
          record('fullwidth', i);
          record('trailingComma', i);
          i++;
          continue;
        }
      }
      record('fullwidth', i);
      out.push(FULLWIDTH_MAP[c]);
      i++;
      continue;
    }

    /* 未加引号的键名（identifier 后跟冒号） */
    if (/[A-Za-z_$]/.test(c)) {
      var k = i;
      while (k < n && /[A-Za-z0-9_$]/.test(src.charAt(k))) k++;
      var m = k;
      while (m < n && /\s/.test(src.charAt(m))) m++;
      if (src.charAt(m) === ':') {
        record('unquotedKey', i);
        out.push('"' + src.slice(i, k) + '"');
        i = k;
        continue;
      }
    }

    out.push(c); i++;
  }

  var issues = [];
  if (bomFound) {
    issues.push({ kind: 'bom', label: '文件开头的 UTF-8 BOM 字符', count: 1, lines: [1], positions: [0], fixable: true });
  }
  [
    ['trailingComma', '多余尾逗号（对象/数组最后一项之后）'],
    ['lineComment', '行注释 //（JSON 不支持）'],
    ['blockComment', '块注释 /* */（JSON 不支持）'],
    ['singleQuote', '单引号字符串（JSON 只接受双引号）'],
    ['unquotedKey', '未加引号的键名'],
    ['fullwidth', '全角标点/引号（，： “” 等）']
  ].forEach(function (pair) {
    var arr = found[pair[0]];
    if (!arr.length) return;
    issues.push({
      kind: pair[0], label: pair[1], count: arr.length,
      lines: arr.map(function (x) { return x.line; }),
      positions: arr.map(function (x) { return x.pos; }),
      fixable: true
    });
  });

  var fixedText = out.join('');
  var total = issues.reduce(function (a, b) { return a + b.count; }, 0);
  var report = {
    issues: issues,
    total: total,
    fixedText: fixedText,
    changed: fixedText !== original,
    parseOk: false,
    parseError: null
  };
  try { JSON.parse(fixedText); report.parseOk = true; }
  catch (e) { report.parseError = e.message; }
  return report;
};

/* 宽松 JSON 文本清理（仅返回修复后的文本） */
FE.sanitizeJsonText = function (text) {
  return FE.inspectJsonText(text).fixedText;
};

/* 按方向的提示字号查找：方向名大小写不敏感（Foxy 文档：Direction names are case-insensitive）。
 * 放在 UI 段之前导出，纯逻辑测试（无 DOM）也能直接断言。 */
function hintSizeOf(hts, dir) {
  if (typeof hts === 'number') return hts;
  if (!isPlainObject(hts)) return null;
  if (typeof hts[dir] === 'number') return hts[dir];
  for (var hk in hts) {
    if (!Object.prototype.hasOwnProperty.call(hts, hk)) continue;
    if (hk.toLowerCase() === dir && typeof hts[hk] === 'number') return hts[hk];
  }
  return null;
}
FE.hintSizeOf = hintSizeOf;

/* 引用索引（纯逻辑，无 DOM）：上面这些是「使用数」按钮与跳转的数据来源。
 * 放在纯逻辑段是为了让 test-core.js 能直接断言（UI 段在 Node 下会提前 return）。 */
/* ================================================================
 * 引用索引（「使用数」按钮的数据来源）
 *
 * 返回 { key: {名: [项]}, action: {名: [项]}, macro: {名: [项]} }，
 * 每项 = { label, loc }：
 *   · loc 形如 { layout, isSplit, sectionIndex, rowIndex, keyIndex, group }
 *     → 可跳到布局里的该按键（交给 locateIssue）
 *   · loc 形如 { popupKey } → 可跳到弹出菜单页的该键
 *   · loc 形如 { defKind: 'key'|'action'|'macro', defName }
 *     → 可跳到定义列表里的那条定义（引用发生在按键/动作/宏定义内部）
 *   · loc 为 null → 只读展示（保留给「确实无处可跳」的来源）
 *
 * ⚠️ **必须单遍扫描**：按键定义页要给每个条目显示使用数，
 * 若对每个名字都全量走一遍配置，代价是 O(条目数 × 配置大小)——
 * 真实布局包有 200+ 按键定义，那样点开页面就会明显卡顿。
 * 所以这里一次走完、把所有名字的引用一起收集起来。
 * ================================================================ */
function buildRefIndex(profile, popupProfile) {
  profile = isPlainObject(profile) ? profile : {};
  var idx = { key: {}, action: {}, macro: {}, icons: {} };
  var GESTURES = FE.GESTURE_SLOTS;
  /* hold 的起始/结束侧有 start/end 与 action/endAction(s) 两种写法 */
  var HOLD_SIDES = ['start', 'end', 'endAction', 'endActions'];

  function push(kind, name, label, loc) {
    if (typeof name !== 'string' || !name) return;
    var bucket = idx[kind][name] || (idx[kind][name] = []);
    bucket.push({ label: label, loc: loc || null });
  }

  /* 从动作表达式里收集引用：字符串=动作名，{macro}=宏名，{action/actions}=递归 */
  function specRefs(spec, label, loc, depth) {
    if (spec == null || depth > 6) return;
    if (typeof spec === 'string') { push('action', spec, label, loc); return; }
    if (Array.isArray(spec)) {
      spec.forEach(function (s) { specRefs(s, label, loc, depth + 1); });
      return;
    }
    if (!isPlainObject(spec)) return;
    if (typeof spec.macro === 'string') push('macro', spec.macro, label, loc);
    if (spec.action != null && spec.action !== '') specRefs(spec.action, label, loc, depth + 1);
    if (Array.isArray(spec.actions)) specRefs(spec.actions, label, loc, depth + 1);
  }

  function gestureRefs(g, label, loc) {
    if (g == null) return;
    /* 按键定义的引用形态是手势上的 ref */
    if (isPlainObject(g) && typeof g.ref === 'string') push('key', g.ref, label + ' · ref', loc);
    specRefs(g, label, loc, 0);
    if (isPlainObject(g)) {
      HOLD_SIDES.forEach(function (k) {
        if (g[k] != null) specRefs(g[k], label + ' · ' + k, loc, 0);
      });
    }
  }

  function nodeRefs(node, base, loc, depth) {
    if (!isPlainObject(node) || depth > 6) return;
    if (typeof node.ref === 'string') push('key', node.ref, base, loc);
    /* 自定义图标（顶层 icons 的名字）也是一条引用：只统计**直接写在这个节点上**的 icon。
     * 经 ref 继承来的图标不计入 —— 那属于被引用定义自己的说法，否则同一个定义
     * 会被它的每个使用者重复计一次，「使用 N」就失去意义了。 */
    if (typeof node.icon === 'string' && node.icon && !FE.isBuiltinIcon(node.icon) &&
      !FE.isInlineIcon(node.icon) && !FE.isBareIconMarkup(node.icon)) {
      push('icons', node.icon, base, loc);
    }
    GESTURES.forEach(function (slot) { gestureRefs(node[slot], base + ' · ' + slot, loc); });
    if (isPlainObject(node.swipe)) {
      FE.SWIPE_DIRS.forEach(function (d) { gestureRefs(node.swipe[d], base + ' · swipe.' + d, loc); });
    }
    /* drag 的四个方向各不相同（swipe 是四向映射的同形写法，drag 也是），
     * 松手动作（end/endAction/endActions）已由 gestureRefs 的 HOLD_SIDES 覆盖。 */
    if (isPlainObject(node.drag)) {
      FE.DRAG_DIRS.forEach(function (d) { gestureRefs(node.drag[d], base + ' · drag.' + d, loc); });
    }
    (Array.isArray(node.variants) ? node.variants : []).forEach(function (v, i) {
      if (isPlainObject(v)) nodeRefs(v, base + ' · 变体' + (i + 1), loc, depth + 1);
    });
    if (isPlainObject(node.override)) nodeRefs(node.override, base + ' · override', loc, depth + 1);
  }

  function walkSections(sections, layoutName, isSplit) {
    (Array.isArray(sections) ? sections : []).forEach(function (s, si) {
      if (!isPlainObject(s)) return;
      var secTag = '区段' + (si + 1);
      var layoutTag = layoutName + (isSplit ? '（分体）' : '');
      if (s.type === 'rows') {
        FE.rowsOfSection(s).forEach(function (row, ri) {
          row.keys.forEach(function (k, ki) {
            nodeRefs(k, layoutTag + ' ' + secTag + ' 行' + (ri + 1) + ' 键' + (ki + 1),
              { layout: layoutName, isSplit: !!isSplit, sectionIndex: si, rowIndex: ri, keyIndex: ki }, 0);
          });
        });
      } else if (s.type === 'grid' && Array.isArray(s.keys)) {
        s.keys.forEach(function (k, ki) {
          nodeRefs(k, layoutTag + ' ' + secTag + ' 网格键' + (ki + 1),
            { layout: layoutName, isSplit: !!isSplit, sectionIndex: si, rowIndex: null, keyIndex: ki, group: 'grid' }, 0);
        });
      }
    });
  }

  /* 定义之间也可以互相引用：动作 → 动作/宏，宏步骤 → 动作，按键定义 → 按键/动作/宏。
   * 这些引用**带定义坐标**（defKind + defName），于是「使用数」弹窗里
   * 「按键定义 k.a」这类条目也能点开跳到那条定义 —— 早期传 null 让它们
   * 退化成不可点的只读行，用户点不动，是明确的缺陷，不要改回 null。 */
  Object.keys(profile.actions || {}).forEach(function (an) {
    specRefs(profile.actions[an], '动作定义 ' + an, { defKind: 'action', defName: an }, 0);
  });
  Object.keys(profile.macros || {}).forEach(function (mn) {
    var arr = profile.macros[mn];
    (Array.isArray(arr) ? arr : []).forEach(function (step, si) {
      specRefs(step, '宏 ' + mn + ' 步骤' + (si + 1), { defKind: 'macro', defName: mn }, 0);
    });
  });
  Object.keys(profile.keys || {}).forEach(function (kn) {
    nodeRefs(profile.keys[kn], '按键定义 ' + kn, { defKind: 'key', defName: kn }, 0);
  });
  Object.keys(profile.layouts || {}).forEach(function (ln) {
    var L = profile.layouts[ln];
    if (!isPlainObject(L)) return;
    walkSections(L.sections, ln, false);
    if (isPlainObject(L.split)) walkSections(L.split.sections, ln, true);
  });

  /* 弹出菜单是独立文件：候选可用 action 名 / macro 名 / ref 共享键引用 */
  if (isPlainObject(popupProfile) && isPlainObject(popupProfile.schemas)) {
    Object.keys(popupProfile.schemas).forEach(function (sn) {
      var grp = popupProfile.schemas[sn];
      if (!isPlainObject(grp)) return;
      Object.keys(grp).forEach(function (pk) {
        var entry = grp[pk];
        var lists = [];
        if (Array.isArray(entry)) lists.push(['', entry]);
        else if (isPlainObject(entry)) {
          ['normal', 'shifted'].forEach(function (st) {
            if (Array.isArray(entry[st])) lists.push([st + ' ', entry[st]]);
          });
        }
        lists.forEach(function (pair) {
          pair[1].forEach(function (c, ci) {
            if (!isPlainObject(c)) return;
            var tag = '弹出菜单 ' + sn + '.' + pk + ' ' + pair[0] + '候选' + (ci + 1);
            if (typeof c.ref === 'string') push('key', c.ref, tag, { popupKey: pk });
            specRefs(c, tag, { popupKey: pk }, 0);
          });
        });
      });
    });
  }

  /* ---- 传递闭包：把「带布局坐标的使用处」沿引用链传到被引用者 ----
   * 「这个动作被哪些布局使用」常常隔着几层（布局 → 宏 → 动作 → 动作）。
   * 上面只记录相邻一层的直接引用，且定义内部引用的 loc 为 null ——
   * 不补这一遍，只被宏用到的动作会显示「被引用 0 处」，是错的。
   * 结果里附 via（经由链），对话框展示时能说明"为什么它也算被用到"。 */
  (function propagate() {
    var MAX_ITEMS = 200;      // 单个名字的条目上限，防病态配置把弹窗撑爆
    var MAX_VIA = 4;
    var deps = {};            // 'kind:name' → [[kind, name], ...]

    function collectSpec(spec, out, depth) {
      if (spec == null || depth > 6) return;
      if (typeof spec === 'string') { out.push(['action', spec]); return; }
      if (Array.isArray(spec)) { spec.forEach(function (s) { collectSpec(s, out, depth + 1); }); return; }
      if (!isPlainObject(spec)) return;
      if (typeof spec.macro === 'string') out.push(['macro', spec.macro]);
      if (spec.action != null && spec.action !== '') collectSpec(spec.action, out, depth + 1);
      if (Array.isArray(spec.actions)) collectSpec(spec.actions, out, depth + 1);
    }
    function collectNode(node, out, depth) {
      if (!isPlainObject(node) || depth > 6) return;
      if (typeof node.ref === 'string') out.push(['key', node.ref]);
      GESTURES.forEach(function (slot) { collectSpec(node[slot], out, depth + 1); });
      if (isPlainObject(node.swipe)) {
        FE.SWIPE_DIRS.forEach(function (d) { collectSpec(node.swipe[d], out, depth + 1); });
      }
      HOLD_SIDES.forEach(function (k) { if (node[k] != null) collectSpec(node[k], out, depth + 1); });
      /* drag 的方向与松手动作不在 GESTURES/HOLD_SIDES 的扫描面上（它们挂在
       * node.drag 里面），必须单独下探，否则「使用数」会漏掉连续拖动的每步动作。 */
      if (isPlainObject(node.drag)) {
        FE.DRAG_DIRS.forEach(function (d) { collectSpec(node.drag[d], out, depth + 1); });
        FE.DRAG_END_SLOTS.forEach(function (s) { if (node.drag[s] != null) collectSpec(node.drag[s], out, depth + 1); });
      }
      (Array.isArray(node.variants) ? node.variants : []).forEach(function (v) { collectNode(v, out, depth + 1); });
      if (isPlainObject(node.override)) collectNode(node.override, out, depth + 1);
    }
    /* 同一目标只留一条依赖，避免重复传播把条目数放大 */
    function addDeps(kind, name, list) {
      var seen = {}, out = [];
      list.forEach(function (d) {
        if (!d) return;
        var k = d[0] + ':' + d[1];
        if (seen[k]) return;
        seen[k] = 1;
        out.push(d);
      });
      if (out.length) deps[kind + ':' + name] = out;
    }

    Object.keys(profile.actions || {}).forEach(function (an) {
      var out = []; collectSpec(profile.actions[an], out, 0); addDeps('action', an, out);
    });
    Object.keys(profile.macros || {}).forEach(function (mn) {
      var out = [];
      (Array.isArray(profile.macros[mn]) ? profile.macros[mn] : []).forEach(function (st) { collectSpec(st, out, 0); });
      addDeps('macro', mn, out);
    });
    Object.keys(profile.keys || {}).forEach(function (kn) {
      var out = []; collectNode(profile.keys[kn], out, 0); addDeps('key', kn, out);
    });

    var KIND_TAG = { macro: '宏', key: '按键定义', action: '动作' };
    var changed = true, guard = 0;
    /* 迭代到不动点；有环也安全（下面按 label+loc 去重） */
    while (changed && guard++ < 8) {
      changed = false;
      Object.keys(deps).forEach(function (key) {
        var ci = key.indexOf(':');
        var kind = key.slice(0, ci), name = key.slice(ci + 1);
        var items = (idx[kind] && idx[kind][name]) || [];
        var located = items.filter(function (it) { return it.loc; });
        if (!located.length) return;
        deps[key].forEach(function (d) {
          var bucket = idx[d[0]][d[1]] || (idx[d[0]][d[1]] = []);
          located.forEach(function (src) {
            if (bucket.length >= MAX_ITEMS) return;
            /* label 保持原样（不层层叠加前缀），另用 via 说明经由链 */
            var sig = src.label + '|' + JSON.stringify(src.loc);
            if (bucket.some(function (t) { return t.sig === sig; })) return;
            var via = [KIND_TAG[kind] + ' ' + name].concat(src.via || []).slice(0, MAX_VIA);
            bucket.push({ label: src.label, loc: src.loc, via: via, sig: sig, indirect: true });
            changed = true;
          });
        });
      });
    }
  })();

  return idx;
}
FE.buildRefIndex = buildRefIndex;

function usageOf(index, kind, name) {
  var bucket = (index && index[kind] && index[kind][name]) || [];
  return {
    count: bucket.length,
    places: bucket.map(function (i) { return i.label; }),
    items: bucket
  };
}
FE.usageOf = usageOf;

/* 某条定义**向外**引用了谁 —— 「使用数」弹窗里「引用」一节的来源，
 * 与「被谁引用」正好反向。
 *
 * 只收**动作与宏**（`kind === 'key'` 的 ref 不收）：按键定义的基础 `ref`
 * 已经在条目上以 `ref: xxx` badge 显示了，而手势里直接引用的动作名 / 宏名
 * 才是「动作与宏」页里的条目 —— 需要能在弹窗里看到并跳过去。
 *
 * 返回 `[{ kind: 'action'|'macro', name, where }]`，where 是出现位置
 * （`tap` / `swipe.down` / `hold · end` / `变体2 · tap`…）。
 * 同一目标只留首次出现（否则 tap+hold 都引用 a1 会列出两条一样的）。 */
function outgoingRefsOf(profile, kind, name) {
  profile = isPlainObject(profile) ? profile : {};
  var out = [], seen = {};
  var GESTURES = FE.GESTURE_SLOTS;
  var HOLD_SIDES = ['start', 'end', 'endAction', 'endActions'];

  function add(k, n, where) {
    if (typeof n !== 'string' || !n) return;
    var sig = k + ':' + n;
    if (seen[sig]) return;
    seen[sig] = 1;
    out.push({ kind: k, name: n, where: where || '' });
  }
  function join(where, seg) { return where ? (where + ' · ' + seg) : seg; }

  function specRefs(spec, where, depth) {
    if (spec == null || depth > 6) return;
    if (typeof spec === 'string') { add('action', spec, where); return; }
    if (Array.isArray(spec)) { spec.forEach(function (s) { specRefs(s, where, depth + 1); }); return; }
    if (!isPlainObject(spec)) return;
    if (typeof spec.macro === 'string') add('macro', spec.macro, where);
    if (spec.action != null && spec.action !== '') specRefs(spec.action, where, depth + 1);
    if (Array.isArray(spec.actions)) specRefs(spec.actions, where, depth + 1);
  }
  /* hold 的两侧是动作对象（start/end 或 action/endAction(s)），要单独下探 */
  function gestureRefs(g, where, depth) {
    if (g == null) return;
    specRefs(g, where, depth);
    if (isPlainObject(g)) {
      HOLD_SIDES.forEach(function (h) {
        if (g[h] != null) specRefs(g[h], join(where, h), depth + 1);
      });
    }
  }
  function nodeRefs(node, where, depth) {
    if (!isPlainObject(node) || depth > 6) return;
    GESTURES.forEach(function (slot) { gestureRefs(node[slot], join(where, slot), depth + 1); });
    if (isPlainObject(node.swipe)) {
      FE.SWIPE_DIRS.forEach(function (d) { gestureRefs(node.swipe[d], join(where, 'swipe.' + d), depth + 1); });
    }
    if (isPlainObject(node.drag)) {
      FE.DRAG_DIRS.forEach(function (d) { gestureRefs(node.drag[d], join(where, 'drag.' + d), depth + 1); });
      FE.DRAG_END_SLOTS.forEach(function (s) { if (node.drag[s] != null) specRefs(node.drag[s], join(where, 'drag.' + s), depth + 1); });
    }
    (Array.isArray(node.variants) ? node.variants : []).forEach(function (v, i) {
      if (isPlainObject(v)) nodeRefs(v, join(where, '变体' + (i + 1)), depth + 1);
    });
    if (isPlainObject(node.override)) nodeRefs(node.override, join(where, 'override'), depth + 1);
  }

  /* ⚠️ **动作没有外向引用 —— 不要为它加分支**：动作对象是单一直接动作
   * （type/key/modifier/text/switch_layout/switch_layout_once/app），结构上没有 action/actions/macro
   * 这类"指他"字段，所以动作只能被引用、不可能引用别人（用户明确指出的领域规则）。
   * 硬给它跑一遍只会得到空数组，让弹窗对动作显示一句「它没有引用任何条目」的噪音。
   * 有外向引用的是：按键定义（手势里引用动作/宏）与宏（步骤里引用动作）。 */
  if (kind === 'key') nodeRefs(isPlainObject(profile.keys) ? profile.keys[name] : null, '', 0);
  else if (kind === 'macro') {
    var arr = isPlainObject(profile.macros) ? profile.macros[name] : null;
    (Array.isArray(arr) ? arr : []).forEach(function (st, i) { specRefs(st, '步骤' + (i + 1), 0); });
  }
  return out;
}
FE.outgoingRefsOf = outgoingRefsOf;

/* 单次查询（一次性全量扫一遍）。页面渲染请改用 currentRefIndex 复用索引。 */
function countKeyUsage(name) { return usageOf(currentRefIndex(), 'key', name); }
FE.countKeyUsage = countKeyUsage;

/* 同一轮渲染里复用索引：按键定义页与动作/宏列表都要「使用数」，
 * 每处各扫一遍配置是 3 倍无谓开销（真实布局包 200+ 定义）。
 * 缓存以 profile / popupProfile 的**对象引用**为键，并在每次数据变更后清空
 * （见 afterChange / commitActionEdits）—— 因为 mutate 常是就地改属性、
 * 引用不变，只按引用比对会让数字停在旧值。 */
function currentRefIndex() {
  var p = state.profile, pp = state.popupProfile;
  var m = state._refIdxCache;
  if (m && m.profile === p && m.popup === pp) return m.idx;
  var idx = buildRefIndex(p, pp);
  state._refIdxCache = { profile: p, popup: pp, idx: idx };
  return idx;
}
FE.currentRefIndex = currentRefIndex;

/* 数据变更后作废引用索引缓存。mutate 多为就地改属性（引用不变），
 * 所以不能只靠对象引用比对——漏了这一句，「使用数」会停在旧值。 */
function invalidateRefIndex() { state._refIdxCache = null; }
FE.invalidateRefIndex = invalidateRefIndex;

/* ================================================================
 * 四之二、布局编译（纯数据中间层）
 * ================================================================ */
/* 把 profile + 布局名 + 状态编译成纯数据快照。渲染器与编辑器都消费这份快照，因此：
 *   1. 每个键的引用解析/手势解析只做一次——此前预览、chip、网格单元格各自 evalPlacement
 *      一遍，大布局每次重渲染要重复解析数百次；
 *   2. 渲染只读编译产物，不再逐处解析（tooltip/标签/提示都在编译期算好）。
 * 本函数不产生任何 DOM，可在 Node 中直接断言。
 * 入口：FE.compileSections(sections, status, scope) 与 FE.compileLayout(profile, name, opts)。 */
function compileKeyItem(placement, loc, status, scope) {
  var ev = FE.evalPlacement(placement, status, scope);
  var eff = ev.eff;
  var item = {
    placement: placement, eff: eff,
    chain: ev.chain, unresolved: ev.unresolved, cycle: ev.cycle,
    s: loc.s, r: loc.r, k: loc.k, group: loc.group,
    ref: (isPlainObject(placement) && typeof placement.ref === 'string') ? placement.ref : null,
    /* 宽度权重：放置位直接字段优先于解析结果 */
    weight: (isPlainObject(placement) && placement.weight != null) ? placement.weight
      : (eff.weight != null ? eff.weight : 1),
    height: (typeof eff.height === 'number' && eff.height > 0) ? eff.height : 1,
    keyType: eff.keyType || null,
    icon: eff.icon || null,
    modifier: eff.modifier || null,
    spacer: !!eff.spacer,
    isBroken: !!(ev.unresolved || ev.cycle),
    isStatusLabel: eff.statusLabel != null,
    hints: {},        /* 四向滑动提示：{ text, display, label } */
    summaries: {}     /* 手势动作摘要：{ display, label, popupKey? } */
  };
  /* 主标签原始值（未应用 Shift）；渲染时按状态决定最终显示 */
  item.label = rawLabelOf(eff, status, 0, scope);
  item.shiftedLabel = (typeof eff.shiftedLabel === 'string') ? eff.shiftedLabel : null;
  /* 修饰键状态外观在变体与 placement override **之后**生效（SKILL.md 明确顺序）。
   * 图标优先于标签：槽里给了 icon 就走图标分支，icon:null 才回落到该状态的 label。 */
  var msApp = modifierStateAppearance(eff, status);
  if (msApp) {
    if (hasOwnProp(msApp, 'icon')) { eff.icon = msApp.icon; item.icon = msApp.icon; }
    if (hasOwnProp(msApp, 'label')) item.stateLabel = msApp.label;
  }

  function summarize(g) {
    var gi = FE.gestureInfo(g, status, 0, scope);
    if (!gi) return null;
    return {
      firstAction: gi.action && gi.action.actions && gi.action.actions[0],
      display: gi.action ? gi.action.display : '',
      label: (gi.label != null && String(gi.label) !== '') ? String(gi.label) : null,
      popupKey: gi.popupKey != null ? String(gi.popupKey) : null
    };
  }

  item.summaries.tap = summarize(eff.tap);
  /* 与旧 tooltip 行为一致：手势存在就给摘要行（即使动作未能解析） */
  ['doubleTap', 'longPress', 'hold'].forEach(function (f) {
    if (eff[f] == null) return;
    item.summaries[f] = summarize(eff[f]) || { display: '', label: null, popupKey: null };
  });
  /* 四向滑动提示：文字优先级 hint > label（hint 显式 null 视为清空，不回退） */
  if (isPlainObject(eff.swipe)) {
    FE.SWIPE_DIRS.forEach(function (d) {
      var g = eff.swipe[d];
      if (g == null) return;
      var gi = FE.gestureInfo(g, status, 0, scope);
      var txt = '';
      if (gi) {
        if (gi.hint !== undefined) txt = String(gi.hint);
        else if (gi.label != null) txt = String(gi.label);
      }
      if (!txt) return;
      item.hints[d] = {
        text: txt,
        firstAction: gi && gi.action && gi.action.actions && gi.action.actions[0],
        display: gi && gi.action ? gi.action.display : '',
        label: (gi && gi.label != null && String(gi.label) !== '') ? String(gi.label) : null
      };
    });
  }
  /* drag 连续拖动：每步动作按方向记录，松手动作单独一条。
   * 摘要形状与其它手势一致，tooltip 与定义列表徽标复用同一份数据。 */
  if (eff.drag != null) {
    var di = FE.dragInfo(eff.drag, status, 0, scope);
    if (di) {
      item.drag = { dirs: {}, step: di.step, feedback: di.feedback, label: di.label, hint: di.hint };
      FE.DRAG_DIRS.forEach(function (d) {
        var gi2 = di.directions[d];
        if (!gi2) return;
        item.drag.dirs[d] = {
          display: gi2.action ? gi2.action.display : '',
          label: (gi2.label != null && String(gi2.label) !== '') ? String(gi2.label) : null
        };
      });
      if (di.end) item.drag.end = {
        display: di.end.action ? di.end.action.display : '',
        label: (di.end.label != null && String(di.end.label) !== '') ? String(di.end.label) : null
      };
    }
  }
  /* 徽标标签：长按（蓝）、按住（橙） */
  if (item.summaries.longPress && item.summaries.longPress.label) item.lpLabel = item.summaries.longPress.label;
  if (item.summaries.hold && item.summaries.hold.label) item.holdLabel = item.summaries.hold.label;
  /* 长按弹出菜单键（键下方 ⌄ 徽标） */
  if (isPlainObject(eff.longPress) && eff.longPress.popupKey != null && eff.longPress.popupKey !== '') {
    item.popupKey = String(eff.longPress.popupKey);
  }
  return item;
}

/* 编译一个 sections 数组（常规布局、split 片段、编辑器当前区段共用同一实现）。
 * 返回 { sections, totalUnits }，键项带 s/k 坐标，与源数组索引一一对应。 */
FE.compileSections = function (sections, status, scope) {
  status = status || NEUTRAL_STATUS;
  var out = { sections: [], totalUnits: 0 };
  (Array.isArray(sections) ? sections : []).forEach(function (s, si) {
    /* 非法/未知区段压入占位项：保持 sections[i] 与源码索引对齐，
     * 区段编辑器与「点击错误定位」都依赖这个对应关系。 */
    if (!isPlainObject(s)) { out.sections.push({ type: null, sectionIndex: si, invalid: true }); return; }
    if (s.type === 'rows') {
      var rows = [], total = 0;
      FE.rowsOfSection(s).forEach(function (row, ri) {
        var maxKH = 0;
        var items = row.keys.map(function (kk, ki) {
          var it = compileKeyItem(kk, { s: si, r: ri, k: ki, group: 'rows' }, status, scope);
          if (!(typeof it.eff.height === 'number' && it.eff.height > 0)) it.height = row.heightUnits;
          maxKH = Math.max(maxKH, it.height);
          return it;
        });
        /* flex 权重 = 解析后的有效 weight（含定义链），与 App 的
         * base < override < 直接字段优先级一致；"auto" 按 totalWeight 分剩余。 */
        var effWs = items.map(function (it) {
          var pw = isPlainObject(it.placement) ? it.placement.weight : null;
          if (pw != null) return pw;
          return (it.weight != null ? it.weight : 1);
        });
        var hasTotal = typeof row.totalWeight === 'number' && isFinite(row.totalWeight) && row.totalWeight > 0;
         var fixedSum = 0, autoCount = 0;


        effWs.forEach(function (w) {
           if (w === 'auto') autoCount++;
           else { var wn = Number(w); if (isFinite(wn) && wn > 0) fixedSum += wn; }
         });
        var autoVal = hasTotal && autoCount ? Math.max(0, row.totalWeight - fixedSum) / autoCount : 1;
        items.forEach(function (it, ki) {
          it.grow = effWs[ki] === 'auto' ? autoVal : (isFinite(Number(effWs[ki])) && Number(effWs[ki]) > 0 ? Number(effWs[ki]) : 0);
        });
        rows.push({ heightUnits: maxKH, defaultHeightUnits: row.heightUnits, width: row.width, totalWeight: row.totalWeight, keys: items, rowIndex: ri });
        total += maxKH;
      });
      out.sections.push({ type: 'rows', sectionIndex: si, rows: rows, heightUnits: total, keys: null });
      out.totalUnits += total;
    } else if (s.type === 'grid') {
      var dims = FE.gridDims(s);
      /* 高度单位只按**可采用**的 rowHeights 累加；非法时回落 App 的默认口径
       * （每行 5/rows，合计 5）。这样「编辑器显示的高度」与「手机上的高度」
       * 始终一致，也让 layoutHeightUnits 的跨布局一致性警告不会因非法值失真。 */
      var gUnits = dims.effectiveRowHeights
        ? dims.effectiveRowHeights.reduce(function (a, b) { return a + b; }, 0) : 5;
      /* 用 map 而非 push：保留与源 keys 数组一致的索引（含 null 占位），
       * 编辑器与定位功能都依赖 items[i] 与 section.keys[i] 一一对应。 */
      var gItems = (Array.isArray(s.keys) ? s.keys : []).map(function (kk, gi) {
        if (!isPlainObject(kk)) return null;
        var it = compileKeyItem(kk, { s: si, r: null, k: gi, group: 'grid' }, status, scope);
        it.column = Number.isInteger(kk.column) ? kk.column : (Number.isInteger(kk.col) ? kk.col : 0);
        it.row = Number.isInteger(kk.row) ? kk.row : 0;
        var csP = kk.columnSpan != null ? kk.columnSpan : kk.colSpan;
        it.columnSpan = csP != null ? csP : 1;
        it.rowSpan = kk.rowSpan != null ? kk.rowSpan : 1;
        return it;
      });
      out.sections.push({
        type: 'grid', sectionIndex: si, columns: dims.columns, rows: dims.rows,
        /* 编译产物只带**可采用**的行高：渲染是唯一消费者，而非法值必须按 App
         * 的默认口径渲染（否则预览会显示一个手机上根本不存在的键盘）。
         * 原始值留在源 section 里，编辑器输入框读它。 */
        rowHeights: dims.effectiveRowHeights, totalUnits: gUnits, keys: gItems
      });
      out.totalUnits += gUnits;
    } else {
      out.sections.push({ type: null, sectionIndex: si, invalid: true });
    }
  });
  return out;
};

FE.compileLayout = function (profile, layoutName, opts) {
  opts = opts || {};
  var status = opts.status || NEUTRAL_STATUS;
  var scope = opts.scope || scopeFrom(profile);
  var out = {
    ok: true, layoutName: layoutName, resolvedName: layoutName, split: false,
    status: status, sections: [], totalUnits: 0, hasSplit: false, issues: []
  };
  if (!isPlainObject(profile) || !isPlainObject(profile.layouts)) {
    out.ok = false; out.issues.push({ code: 'missing-layout', message: '配置没有 layouts' });
    return out;
  }
  /* 布局级状态变体先解析，再决定取常规片段还是 split 片段。
   * opts.noVariants：不解析变体，编译 layoutName 本身——区段编辑器编辑的是当前布局的
   * sections 数组，若这里跟着变体跳到别的布局，键索引会与编辑目标错位。 */
  var resolved = opts.noVariants
    ? { name: layoutName, cycle: false }
    : FE.resolvePreviewLayoutInfo(profile, layoutName, status);
  var resolvedName = resolved.name;
  out.resolvedName = resolvedName;
  if (resolved.cycle) {
    out.ok = false;
    out.issues.push({ code: 'variant-cycle', message: '布局变体存在循环: ' + layoutName });
    return out;
  }
  var L = hasOwnProp(profile.layouts, resolvedName) && profile.layouts[resolvedName];
  if (!isPlainObject(L)) {
    out.ok = false; out.issues.push({ code: 'missing-layout', message: '找不到布局 ' + resolvedName });
    return out;
  }
  out.hasSplit = isPlainObject(L.split);
  var frag = L;
  if (opts.split) {
    var usable = out.hasSplit && Array.isArray(L.split.sections) && L.split.sections.length > 0;
    if (usable && !opts.noVariants) {
      var validation = opts.validation || FE.validateProfile(profile);
      usable = !validation.issues.some(function (issue) {
        return issue.level === 'error' && issue.layout === resolvedName && issue.isSplit;
      });
    }
    if (usable) {
      out.split = true;
      frag = Object.assign({}, L.split);
      if (isPlainObject(L.override) || isPlainObject(frag.override)) frag.override = Object.assign({}, L.override, frag.override);
    } else {
      out.issues.push({ code: out.hasSplit ? 'invalid-split' : 'no-split', message: '没有可用的分体片段，显示常规布局' });
      if (opts.noVariants) { out.ok = false; return out; }
    }
  }
  out.fragment = frag;
  var compiled = FE.compileSections(frag.sections, status, scope);
  out.sections = compiled.sections;
  out.totalUnits = compiled.totalUnits;
  return out;
};

/* 遍历编译结果中的所有键项（渲染/统计/检查器共用同一份产物） */
FE.eachCompiledKey = function (compiled, cb) {
  (compiled && compiled.sections ? compiled.sections : []).forEach(function (sec) {
    if (sec.type === 'rows') {
      sec.rows.forEach(function (row) { row.keys.forEach(function (k) { cb(k, sec, row); }); });
    } else if (sec.type === 'grid') {
      (sec.keys || []).forEach(function (k) { cb(k, sec, null); });
    }
  });
};

var ICONS_SVG = {
  backspace: '<svg viewBox="0 0 24 24" class="kb-icon"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M21.3191 4.63407C20.5538 3.88938 19.5855 3.55963 18.3866 3.40278C17.2186 3.24997 15.7251 3.24999 13.8342 3.25H11.1058C10.0228 3.24999 9.15832 3.24999 8.45039 3.31591C7.71946 3.38398 7.09979 3.52598 6.51512 3.84132C5.92948 4.15718 5.47496 4.59515 5.02578 5.16537C4.59197 5.7161 4.13289 6.43088 3.55968 7.32338L2.83702 8.44855C2.35887 9.19299 1.96846 9.80083 1.7023 10.3305C1.42424 10.8839 1.25 11.411 1.25 12C1.25 12.589 1.42424 13.1161 1.7023 13.6695C1.96845 14.1992 2.35886 14.807 2.83699 15.5514L3.55969 16.6766C4.1329 17.5691 4.59197 18.2839 5.02578 18.8346C5.47496 19.4048 5.92948 19.8428 6.51512 20.1587C7.09979 20.474 7.71947 20.616 8.45039 20.6841C9.15831 20.75 10.0228 20.75 11.1058 20.75H13.8341C15.725 20.75 17.2186 20.75 18.3866 20.5972C19.5855 20.4404 20.5538 20.1106 21.3191 19.3659C22.0872 18.6185 22.4299 17.6679 22.5924 16.4917C22.75 15.3511 22.75 13.8943 22.75 12.0577V11.9422C22.75 10.1056 22.75 8.64883 22.5924 7.50827C22.4299 6.33205 22.0872 5.38153 21.3191 4.63407Z"/><path fill="currentColor" d="M11.0303 8.96967C10.7374 8.67678 10.2625 8.67678 9.96965 8.96967C9.67676 9.26256 9.67676 9.73744 9.96965 10.0303L11.9393 12L9.96967 13.9697C9.67678 14.2626 9.67678 14.7374 9.96967 15.0303C10.2626 15.3232 10.7374 15.3232 11.0303 15.0303L13 13.0607L14.9696 15.0303C15.2625 15.3232 15.7374 15.3232 16.0303 15.0303C16.3232 14.7374 16.3232 14.2625 16.0303 13.9697L14.0606 12L16.0303 10.0304C16.3232 9.73746 16.3232 9.26258 16.0303 8.96969C15.7374 8.6768 15.2625 8.6768 14.9696 8.96969L13 10.9394L11.0303 8.96967Z"/></svg>',
  shift: '<svg viewBox="0 0 24 24" class="kb-icon" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.28 17.90V12H4.48C3.40 12 2.89 10.66 3.70 9.94L10.43 3.95C11.33 3.16 12.67 3.16 13.57 3.95L20.30 9.94C21.11 10.66 20.60 12 19.52 12H16.72V17.90C16.72 19.20 15.66 20.26 14.36 20.26H9.64C8.34 20.26 7.28 19.20 7.28 17.90Z"/></svg>',
  enter: '<svg viewBox="0 0 56 56" class="kb-icon"><path transform="translate(28 28) scale(.88) translate(-28 -28)" fill="currentColor" d="M19.2811 49.5156C20.5233 49.5156 21.3436 48.6719 21.3436 47.4531C21.3436 46.8438 21.1561 46.3984 20.7811 46.0234L14.0311 39.4375 9.578 35.6406 15.0858 35.875H44.992C50.4529 35.875 52.7267 33.3672 52.7267 28.0703V14.2188C52.7267 8.7578 50.4529 6.4844 44.992 6.4844H31.8671C30.578 6.4844 29.7342 7.4219 29.7342 8.5703C29.7342 9.7188 30.578 10.6562 31.8671 10.6562H44.992C47.4764 10.6562 48.5545 11.7344 48.5545 14.2188V28.0703C48.5545 30.625 47.4764 31.7031 44.992 31.7031L15.0858 31.7031 9.578 31.9375 14.0311 28.1406 20.7811 21.5547C21.1561 21.1797 21.3436 20.7109 21.3436 20.1016C21.3436 18.9062 20.5233 18.0391 19.2811 18.0391C18.7655 18.0391 18.1561 18.2969 17.7577 18.6953L3.9764 32.2188C3.5077 32.664 3.2733 33.2031 3.2733 33.7891C3.2733 34.3516 3.5077 34.914 3.9764 35.3594L17.7577 48.8828C18.1561 49.2813 18.7655 49.5156 19.2811 49.5156Z"/></svg>'
};
var lockedShiftSvg = ICONS_SVG.shift.replace('</svg>', '<path d="M5.5 22h13"/></svg>');
ICONS_SVG.return = ICONS_SVG.enter;
/* 取图标映射（顶层 icons）。scope 可显式传入尚未装入 state 的 profile。 */
function iconMapOf(scope) {
  var p = scope ? scope.profile : state.profile;
  if (!isPlainObject(p) || !isPlainObject(p.icons)) return {};
  return p.icons;
}
FE.iconMapOf = iconMapOf;

/* 内联 svg:/xml: 图标载荷 → 可直接 innerHTML 的标记。
 * 编辑器打开的是本地文件，但 icons 也可能来自导入的 definitions.json，
 * 因此仍按「不执行任何脚本」的最小白名单清洗一次：丢掉 <script> 与
 * 内联事件属性（on*），其余原样保留（SVG 自带的 fill/stroke 颜色优先）。 */
function iconMarkupFromPayload(payload) {
  var s = String(payload == null ? '' : payload).trim();
  var lower = s.toLowerCase();
  var i = -1;
  for (var k = 0; k < FE.INLINE_ICON_PREFIXES.length; k++) {
    if (lower.indexOf(FE.INLINE_ICON_PREFIXES[k]) === 0) { i = FE.INLINE_ICON_PREFIXES[k].length; break; }
  }
  /* 无前缀的裸载荷（实际文件里常见，如蓝狐狸的 my.分词）：App 的解析器
   * 先剥前缀再规范化，没有前缀时按标记本身处理，这里保持一致。 */
  if (i < 0 && FE.isBareIconMarkup(s)) i = 0;
  if (i < 0 || !s.slice(i).trim()) return null;
  var out = FE.iconXmlBody(s);
  if (/^<vector(?=[\s/>])/.test(out)) return FE.vectorPreviewSvg ? FE.vectorPreviewSvg(out) : null;
  if (!/^<svg(?=[\s/>])/i.test(out)) return null;
  out = out.replace(/<script[\s\S]*?<\/script\s*>/gi, '');
  out = out.replace(/<script[^>]*\/?>/gi, '');
  out = out.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, '');
  if (!out.trim()) return null;
  /* 统一挂上 kb-icon，保证尺寸/取色规则与内置图标一致 */
  if (!/class\s*=/.test(out)) out = out.replace(/^<svg/i, '<svg class="kb-icon"');
  return out;
}
FE.iconMarkupFromPayload = iconMarkupFromPayload;

/* icon 取值 → SVG 标记（null = 不渲染图标，回落到文本标签）
 * 解析顺序：内置名 → icons 映射（值本身可以是 svg: 载荷）→ 内联 svg:/xml: 载荷。
 * 未知名字按 Foxy 规则「不渲染图标」。 */
function iconSvgOf(icon, scope) {
  if (typeof icon !== 'string' || !icon) return null;
  var builtin = icon.trim().toLowerCase();
  if (hasOwnProp(ICONS_SVG, builtin)) return ICONS_SVG[builtin];
  var map = iconMapOf(scope);
  if (Object.prototype.hasOwnProperty.call(map, icon)) {
    var mapped = iconMarkupFromPayload(map[icon]);
    if (mapped) return mapped;
  }
  return iconMarkupFromPayload(icon);
}
FE.iconSvgOf = iconSvgOf;

/* ================================================================
 * ================================================================
 *  UI 部分（浏览器）
 * ================================================================
 * ================================================================ */
if (typeof document === 'undefined' || typeof window === 'undefined' ||
    !document.getElementById('preview-kb')) {
  return;
}

var LS_KEY = 'foxy-layout-editor-draft-v1';
var SITE_THEME_KEY = 'foxy-editor-site-theme';   /* 网页配色：auto / light / dark，默认 auto */
FE.DRAFT_STORAGE_KEY=LS_KEY;
FE.SITE_THEME_STORAGE_KEY=SITE_THEME_KEY;
var $ = function (id) { return document.getElementById(id); };

/* ---------------- 网页配色（整站明暗主题） ----------------
 * 与键盘预览的 state.theme（只管键盘那块）无关：这里管的是整站。
 * 三档：auto（默认，跟随 prefers-color-scheme）/ light / dark。
 * 落到 <html> 的 site-auto / site-light / site-dark 三类上，CSS 按类覆盖变量；
 * auto 档本身无覆盖，靠媒体查询自动跟系统（系统切换时无需 JS 介入）。
 * 选择进 localStorage（与布局草稿分 key 存，互不干扰）；读到非法值回退 auto。 */
function siteThemeMode() {
  var v = null;
  try { v = localStorage.getItem(SITE_THEME_KEY); } catch (e) { v = null; }
  if (v === 'light' || v === 'dark' || v === 'auto') return v;
  return 'auto';
}
function applySiteTheme(mode) {
  var root = (typeof document !== 'undefined' && document.documentElement) || null;
  if (root && root.classList) {
    root.classList.remove('site-auto', 'site-light', 'site-dark');
    root.classList.add(mode === 'light' ? 'site-light' : mode === 'dark' ? 'site-dark' : 'site-auto');
  }
  /* 三图标按钮的高亮与 aria-pressed 跟随当前档 */
  [['site-theme-auto', 'auto'], ['site-theme-light', 'light'], ['site-theme-dark', 'dark']].forEach(function (pair) {
    var b = $(pair[0]);
    if (!b || !b.classList) return;
    var on = (mode === pair[1]);
    if (on) b.classList.add('active'); else b.classList.remove('active');
    if (b.setAttribute) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function setSiteTheme(mode) {
  if (mode !== 'light' && mode !== 'dark') mode = 'auto';
  try { localStorage.setItem(SITE_THEME_KEY, mode); } catch (e) { /* 忽略存储失败 */ }
  applySiteTheme(mode);
}
function initSiteTheme() {
  applySiteTheme(siteThemeMode());
  var auto = $('site-theme-auto'), light = $('site-theme-light'), dark = $('site-theme-dark');
  if (auto) auto.addEventListener('click', function () { setSiteTheme('auto'); });
  if (light) light.addEventListener('click', function () { setSiteTheme('light'); });
  if (dark) dark.addEventListener('click', function () { setSiteTheme('dark'); });
}
FE.siteThemeMode = siteThemeMode;
FE.setSiteTheme = setSiteTheme;
FE.applySiteTheme = applySiteTheme;

/* ---------------- DOM 构建辅助 ---------------- */
function h(tag, attrs) {
  var el = document.createElement(tag);
  if (attrs) {
    for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      /* null/undefined/false 均跳过：布尔属性（selected 等）设为 "false" 仍视为存在 */
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'style' && isPlainObject(v)) Object.assign(el.style, v);
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
  }
  for (var i = 2; i < arguments.length; i++) {
    appendKids(el, arguments[i]);
  }
  return el;
}
function appendKids(el, kid) {
  if (kid == null || kid === false) return;
  if (Array.isArray(kid)) { kid.forEach(function (x) { appendKids(el, x); }); return; }
  if (kid.nodeType) el.appendChild(kid);
  else el.appendChild(document.createTextNode(String(kid)));
}
function clearEl(el) { while (el.firstChild) el.removeChild(el.firstChild); }

/* ---------------- 历史与变更 ---------------- */
function snapshot() {
  /* 历史快照同时保存文档与影响预览的槽位/模式状态。 */
  return JSON.stringify({
    layout: state.profile,
    popup: state.popupProfile || null,
    popupFileName: state.popupFileName,
    folderPopupPath: state.folderPopupPath,
    toolbar: { raw: state.toolbarRaw, config: state.toolbarConfig, labels: state.toolbarLabels, icons: state.toolbarIcons, source: state.folderToolbar },
    theme: state.themeProfile || null,
    symbol: {
      profiles: state.symbolProfiles || null,
      fileNames: state.symbolFileNames || null,
      legacy: state.symbolLegacy || null,
      kind: state.symbolKind || null
    },
    themeSlot: state.themeSlot,
    themeMode: state.theme,
    splitMode: !!state.splitMode,
    landscapeMode: !!state.landscapeMode
  });
}
function pushHistory() {
  state.history.push(snapshot());
  if (state.history.length > 100) state.history.shift();
  state.future = [];
}
function mutate(fn) {
  if (state.editorController && !state.editorController.committing && FE.leaveKeyEditor) { FE.leaveKeyEditor(function(){mutate(fn);}); return; }
  pushHistory();
  fn();
  afterChange();
}
function restoreSnapshot(s) {
  var o;
  try { o = JSON.parse(s); } catch (e) { return false; }
  var snapSlot = o.themeSlot === 'dark' ? 'dark' : (o.themeSlot === 'light' ? 'light' : null);
   var snapTheme = o.themeMode === 'dark' ? 'dark' : (o.themeMode === 'light' ? 'light' : snapSlot);
   if (snapSlot) state.themeSlot = snapSlot;
   if (snapTheme) state.theme = snapTheme;
   state.splitMode = o.splitMode === true;
   state.landscapeMode = o.landscapeMode === true && !state.splitMode;
   var themeCtl = $('pt-theme');
   if (themeCtl) themeCtl.value = state.theme;
   syncPreviewModeControls();
   state.profile = FE.normalizeProfile(o.layout || {});
  state.popupProfile = o.popup != null ? o.popup : null;
  if (typeof o.popupFileName === 'string') state.popupFileName = o.popupFileName;
  state.folderPopupPath = o.folderPopupPath || null;
  if (state.popupProfile != null && FE.normalizePopupProfile) {
    state.popupProfile = FE.normalizePopupProfile(state.popupProfile);
  }
  /* 主题与符号：**保持 null 语义**（未导入 = null）。若为 null 时强造空对象，
   * 「未导入主题 → 预览与现在完全一致」这条回归保证就会破功：
   * 预览会以为存在一份字段全空的主题，进而把兜底色算成"缺失"。 */
  state.themeProfile = (o.theme != null && FE.normalizeThemeProfile) ? FE.normalizeThemeProfile(o.theme) : null;
  /* 符号按**复数槽**整组恢复：三类 catalog 各自独立。单数 symbolProfile 只是
   * 当前类别的镜像，撤销后必须由 profiles[kind] 重新指过去，
   * 否则界面读到的还是撤销前那个对象（撤销"看似生效、实则没换"）。 */
  var sym = o.symbol;
  if (sym != null && !Array.isArray(sym) && typeof sym === 'object') {
    state.symbolProfiles = FE.isPlainObject(sym.profiles) ? sym.profiles : null;
    state.symbolFileNames = FE.isPlainObject(sym.fileNames) ? sym.fileNames : null;
    state.symbolLegacy = FE.isPlainObject(sym.legacy) ? sym.legacy : null;
    var kinds = (FE.SYMBOL_KINDS || []).map(function (k) { return k.id; });
    if (typeof sym.kind === 'string' && (!kinds.length || kinds.indexOf(sym.kind) >= 0)) {
      state.symbolKind = sym.kind;
    }
    state.symbolProfile = FE.isPlainObject(state.symbolProfiles)
      ? (state.symbolProfiles[state.symbolKind] || null) : null;
  } else {
    /* 旧快照（只有单数 symbolProfile）或"未导入"：都退回 null 语义，
     * 让 symbol-editor 下次进入时按自己的懒建逻辑重建当前类别。 */
    state.symbolProfiles = null;
    state.symbolFileNames = null;
    state.symbolLegacy = null;
    state.symbolProfile = null;
  }
  var toolbar = o.toolbar || {};
  state.toolbarRaw = toolbar.raw || null;
  state.toolbarConfig = toolbar.config || null;
  state.toolbarLabels = toolbar.labels || null;
  state.toolbarIcons = toolbar.icons || null;
  state.folderToolbar = toolbar.source || null;
  if (FE.resetToolbarPreviewState) FE.resetToolbarPreviewState();
  state.jsonDirty = false;
  var names = Object.keys(state.profile.layouts);
  if (!state.profile.layouts[state.layoutName]) {
    state.layoutName = state.profile.layouts['default'] ? 'default' : (names[0] || null);
  }
  if (state.popupProfile && !state.popupProfile.schemas[state.popupSchema]) state.popupSchema = 'default';
  state.sel = null;
  afterChange();
  return true;
}
function undo() {
  if (state.editorController && FE.leaveKeyEditor) { FE.leaveKeyEditor(undo); return; }
  if (!state.history.length) return;
  state.future.push(snapshot());
  restoreSnapshot(state.history.pop());
}
function redo() {
  if (state.editorController && FE.leaveKeyEditor) { FE.leaveKeyEditor(redo); return; }
  if (!state.future.length) return;
  state.history.push(snapshot());
  restoreSnapshot(state.future.pop());
}
function afterChange() {
  state.documentRevision++;
  state.validation = FE.validateProfile(state.profile);
  invalidateRefIndex();
  autosave();
  /* 数据驱动的整体重渲染会重建列表（clearEl 再 append），而此刻被点掉的按钮
   * 往往正是焦点元素：它一被移除，浏览器交回焦点并滚回文档顶部，
   * 表现为「加/删一条动作或宏就被扔回该分栏顶部」。这里包一层记录/恢复。 */
  var snap = captureScroll();
  renderAll();
  restoreScroll(snap);
}
FE.mutate = mutate;
FE.afterChange = afterChange;
FE.renderAll = function () { renderAll(); };
/* 只重画预览（+ 撤销按钮态），**不重建表单**。
 * 主题页取色面板拖动时用它：整体重渲染会把正在拖动的那块表单连同
 * jscolor 面板一起拆掉，手感直接断掉。 */
FE.renderPreviewOnly = function () { renderPreview(); updateUndoButtons(); };
/* 历史快照的外部入口：供主题 / 符号页做「一次手势 = 一条历史」的手势分组
 * （取色拖动会连发几十次回调，逐次压栈会把撤销栈冲爆）。 */
FE.snapshotState = snapshot;
FE.pushHistorySnapshot = function (snap) {
  if (typeof snap !== 'string') return;
  state.history.push(snap);
  if (state.history.length > 100) state.history.shift();
  state.future = [];
};
FE.downloadJson = downloadJson;
FE.syncEditorTheme = syncEditorTheme;

/* ---------------- 页面滚动位置保持 ----------------
 * 重建列表时先 clearEl 再 append，中间那一刻文档变矮；再加上「焦点元素被移除」
 * 引发的滚动是**推迟到本次任务之后**的，所以只做同步恢复不够，还要补一帧。
 * 补帧会与「有意的滚动」打架（如 locateIssue 定位到某个键），
 * 因此用序号做失效判断：期间发生任何有意滚动都会 cancel 掉待恢复的快照。 */
var scrollRestoreSeq = 0;

function pageScroller() {
  if (typeof document === 'undefined') return null;
  return document.scrollingElement || document.documentElement || document.body || null;
}
function captureScroll() {
  var el = pageScroller();
  if (!el) return null;
  return { el: el, top: el.scrollTop || 0, left: el.scrollLeft || 0 };
}
function restoreScroll(snap) {
  if (!snap || !snap.el) return;
  snap.el.scrollTop = snap.top;
  snap.el.scrollLeft = snap.left;
  var seq = ++scrollRestoreSeq;
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(function () {
    /* 期间若发生过有意滚动（seq 变了），就不要再把位置拽回来 */
    if (seq !== scrollRestoreSeq) return;
    var el = pageScroller();
    if (!el) return;
    el.scrollTop = snap.top;
    el.scrollLeft = snap.left;
  });
}
/* 有意滚动前调用：作废尚未执行的那一帧恢复 */
function cancelScrollRestore() { scrollRestoreSeq++; }
FE.captureScroll = captureScroll;
FE.restoreScroll = restoreScroll;
FE.cancelScrollRestore = cancelScrollRestore;

/* ---------------- 网格画布横向滚动位置保持 ----------------
 * 与上面的「页面滚动」是两回事，别混：那个记的是 document.scrollingElement
 * （纵向为主），这里记的是每个 .gedit-wrap 自己的 scrollLeft。
 *
 * 为什么必须单独做：网格编辑器每次重渲染都 clearEl 再重建，.gedit-wrap 是
 * **全新节点**，scrollLeft 天然归零。用户把大网格横滚到右侧、拖一个按键
 * （或仅仅点一下打开编辑框），一松手就被丢回最左边 —— 而他要改的键就在右侧，
 * 于是得反复重新滚过去。触发路径不止一条（拖动 performGridDrop → mutate →
 * afterChange → renderAll；单击按键 → renderSectionsEditor），所以恢复逻辑
 * 收口在 renderSectionsEditor 里，一处覆盖全部。
 *
 * 认领靠 __gridSec（区段序号）——节点被换掉了，只能靠标记认出「这是哪个网格」。
 * 区段被增删导致序号错位时最多认领失败，不会错认到别的网格上（序号对不上就跳过）。 */
function captureGridScroll() {
  var out = [];
  var wraps = document.querySelectorAll('.gedit-wrap');
  for (var i = 0; i < wraps.length; i++) {
    if (wraps[i].__gridSec == null) continue;
    out.push({ si: wraps[i].__gridSec, left: wraps[i].scrollLeft || 0 });
  }
  return out;
}
function restoreGridScroll(snaps) {
  if (!snaps || !snaps.length) return;
  var wraps = document.querySelectorAll('.gedit-wrap');
  snaps.forEach(function (s) {
    if (!s.left) return;
    for (var i = 0; i < wraps.length; i++) {
      if (wraps[i].__gridSec !== s.si) continue;
      wraps[i].scrollLeft = s.left;
      /* 程序化设 scrollLeft 不一定派发 scroll 事件（DOM 桩就不会），
       * 显式对齐一次滑块，否则滚动条滑块会停在旧位置、与画布脱节。 */
      if (typeof wraps[i].__gridSync === 'function') wraps[i].__gridSync();
      break;
    }
  });
}
FE.captureGridScroll = captureGridScroll;
FE.restoreGridScroll = restoreGridScroll;

function autosave() {
  if(state.cacheRestoring) return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      profile: state.profile, layoutName: state.layoutName, fileName: state.fileName,
      pendingEdit: FE.serializeEditSession ? FE.serializeEditSession() : state.recoveredEdit,
      workspace: FE.captureWorkspace ? FE.captureWorkspace() : state.recoveredWorkspace,
      folderDefs:state.folderDefs,folderLayoutPath:state.folderLayoutPath,folderPlan:state.folderPlan,
      pendingJson: state.jsonDirty && $('json-editor') ? $('json-editor').value : null,
      exportBaselines: state.exportBaselines,
      popupProfile: state.popupProfile || null, popupFileName: state.popupFileName,
      /* 主题随草稿一起存。存 null 表示"未导入"，恢复时仍为 null。 */
      themeProfile: state.themeProfile || null, themeFileName: state.themeFileName,
       themeSlot: state.themeSlot,

      /* 符号存**复数槽**：三类 catalog 与各自文件名都要留着，
       * 只存当前类别的单数镜像会让另外两类在刷新后凭空消失。 */
      symbolProfiles: state.symbolProfiles || null,
      symbolFileNames: state.symbolFileNames || null,
      symbolLegacy: state.symbolLegacy || null,
      symbolKind: state.symbolKind,
      splitMode: state.splitMode, landscapeMode: state.landscapeMode, includeType: state.includeType,
      previewHeightPct: state.previewHeightPct,
      previewMainLabelPct: state.previewMainLabelPct,
      previewAnnotations: state.previewAnnotations,
      /* 按键外观三项（纯预览设置，不进 Foxy 文件）：跟草稿一起存，
       * 否则每次刷新都要重拖一遍。越界值在读取处回落默认。 */
      keyCornerRadiusDp: state.keyCornerRadiusDp,
      keyGapHorizontalDp: state.keyGapHorizontalDp,
      keyGapVerticalDp: state.keyGapVerticalDp,
      /* 全局开关四项（同样纯预览建模，不进 Foxy 文件）：
       * key_border_enabled / key_stroke_enabled / show_swipe_hints 及三个方向。
       * 存的是"用户当前选择"，读取时用 `!== false` 还原（缺省即 App 默认 true）。 */
      keyBorderEnabled: state.keyBorderEnabled !== false,
      keyStrokeEnabled: state.keyStrokeEnabled === true,
      swipeHints: state.swipeHints !== false,
      swipeHintUp: state.swipeHintUp !== false,
      swipeHintDown: state.swipeHintDown !== false,
      swipeHintSide: state.swipeHintSide !== false,
      /* 工具栏预览（toolbar-preview.js）：开关 + 导入的图标。
       * 字体**不存**：二进制没法进 localStorage，刷新后要重新导入（状态行会提示）。 */
      previewToolbar: state.previewToolbar !== false,
      toolbarIcons: state.toolbarIcons || null,
      toolbarConfig: state.toolbarConfig || null,
      toolbarLabels: state.toolbarLabels || null,
      toolbarRaw: state.toolbarRaw || null,
      folderToolbar: state.folderToolbar || null,
      folderDefsPath: state.folderDefsPath || null,
      folderPopupPath: state.folderPopupPath || null
    }));
    state.saveStatus = 'saved';
    state.savedAt = Date.now();
  } catch (e) { state.saveStatus = 'error'; }
  if (FE.renderSaveStatus) FE.renderSaveStatus();
}

function applyProfileText(text, opts) {
  opts = opts || {};
  var p;
  try { p = JSON.parse(FE.sanitizeJsonText(text)); } catch (e) {
    state.lastParseError = e.message;
    setOpStatus('JSON 解析失败: ' + e.message + '（已自动清理 BOM 与多余尾逗号后仍无法解析，请检查语法）', 'error');
    return false;
  }
  if (!isPlainObject(p)) {
    state.lastParseError = '配置根节点必须是 JSON 对象';
    setOpStatus(state.lastParseError, 'error');
    return false;
  }
  if ((p.type != null && p.type !== 'foxy.keyboard-layout') || !hasOwnProp(p, 'layouts')) {
    state.lastParseError = '这不是布局文件：需要 layouts，类型应为 foxy.keyboard-layout。';
    setOpStatus(state.lastParseError, 'error');
    return false;
  }
  p = FE.normalizeProfile(p);
  state.profile = p;
  if (opts.fileName) state.fileName = opts.fileName;
  if (FE.resetBatchEditor) FE.resetBatchEditor();
  /* 单文件导入 / 示例 / JSON 页应用：均为「自包含单文件」语义，
   * 清掉文件夹导入上下文与补全提示，避免导出时按旧包剥离定义而错拆、提示残留。 */
  state.folderPlan = null;
  state.folderDefs = null;
  state.folderDefsPath = null;
  state.folderPopupPath = null;
  state.folderResources = null;
  state.folderToolbar = null;
  state.folderLayoutPath = null;
  state.folderHint = null;
  state.jsonDirty = false;
  var names = Object.keys(p.layouts);
  state.layoutName = (opts.layoutName && p.layouts[opts.layoutName]) ? opts.layoutName
    : (p.layouts[state.layoutName] ? state.layoutName : null);
  if (!state.layoutName) state.layoutName = p.layouts['default'] ? 'default' : (names[0] || null);
  state.sel = null;
  if (!opts.keepHistory) { state.history = []; state.future = []; }
  afterChange();
  return true;
}
FE.applyProfileText = applyProfileText;

function setOpStatus(msg, kind) {
  var el = $('op-status');
  clearEl(el);
  el.className = 'status ' + (kind || '');
  el.append(msg || '');
  if (msg && (kind === 'error' || kind === 'warn')) revealDetails(el);
}

function setJsonStatus(msg, kind) {
  var el = $('json-status');
  if (!el) return;
  clearEl(el);
  el.className = 'status ' + (kind || '');
  el.append(msg || '');
}

/* ---------------- JSON 问题提醒 / 一键修复 ---------------- */
function issueLineText(it) {
  if (!it.lines || !it.lines.length) return '';
  var shown = it.lines.slice(0, 6);
  var txt = shown.join('、');
  if (it.lines.length > shown.length) txt += ' 等';
  return '（第 ' + txt + ' 行）';
}

function formatIssueList(issues) {
  return issues.map(function (it) {
    return it.label + ' ×' + it.count + issueLineText(it);
  }).join('；');
}

/* 渲染问题面板：notice 非空时显示一条结果提示 */
function renderJsonIssues(report, notice) {
  var host = $('json-issues');
  if (!host) return;
  clearEl(host);
  if (notice) {
    host.className = 'json-issues ok';
    host.append('✓ ' + notice);
    return;
  }
  if (!report) { host.className = 'json-issues'; return; }
  if (!report.issues.length) {
    if (report.parseOk) {
      host.className = 'json-issues ok';
      host.append('✓ JSON 语法检查通过，未发现可修复问题');
    } else {
      host.className = 'json-issues error';
      host.append('✗ JSON 无法解析: ' + (report.parseError || '未知错误') + '（未发现可自动修复的问题，请检查括号/引号是否配对）');
    }
    return;
  }
  host.className = 'json-issues warn';
  host.appendChild(h('div', null, '⚠ 检测到 ' + report.total + ' 处可修复问题：' + formatIssueList(report.issues)));
  if (!report.parseOk) {
    host.appendChild(h('div', { class: 'st-error' }, '修复这些问题后仍无法解析：' + (report.parseError || '')));
  }
  var actions = h('div', { class: 'json-issues-actions' });
  actions.appendChild(h('button', {
    class: 'mini-button primary',
    onclick: function () { fixJsonText(true); }
  }, '一键修复并应用'));
  actions.appendChild(h('button', {
    class: 'mini-button',
    onclick: function () { fixJsonText(false); }
  }, '仅修复文本'));
  var first = report.issues[0];
  if (first && first.positions && first.positions.length) {
    actions.appendChild(h('button', {
      class: 'mini-button',
      onclick: function () { locateJsonIssue(first.positions[0]); }
    }, '定位到第 ' + first.lines[0] + ' 行'));
  }
  host.appendChild(actions);
}

/* 把光标跳到指定字符位置（并粗略滚动到可见处）；taEl 省略时作用于 JSON 主编辑区 */
function locateJsonIssue(pos, taEl) {
  var ta = taEl || $('json-editor');
  if (!ta) return;
  revealDetails(ta);
  var text = String(ta.value);
  var start = Math.max(0, pos - 40);
  var end = Math.min(text.length, pos + 40);
  if (typeof ta.focus === 'function') ta.focus();
  if (typeof ta.setSelectionRange === 'function') {
    try { ta.setSelectionRange(start, end); } catch (e) { /* 忽略 */ }
  }
  var lineNo = text.slice(0, pos).split('\n').length;
  if (typeof ta.scrollTop === 'number' || ta.scrollTop === undefined) {
    try { ta.scrollTop = Math.max(0, (lineNo - 3) * 18); } catch (e2) { /* 忽略 */ }
  }
}

/* ================================================================
 * 通用 JSON 片段编辑器：编辑 + 实时体检 + 一键修复
 * 动作（actions）/ 宏（macros）/ 按键"原始 JSON"三处共用，行为与主 JSON 页一致。
 * opts: { value, rows, placeholder, onApply(value|null, report), applyOnBlur, applyAfterFix }
 * 返回 { el, getValue(), check(), fix(), apply() }
 * ================================================================ */
FE.buildJsonSnippetEditor = function (opts) {
  opts = opts || {};
  var ta = h('textarea', { class: 'json-editor small', rows: opts.rows || 4, spellcheck: 'false' });
  ta.value = opts.value != null ? String(opts.value) : '';
  if (opts.placeholder) ta.setAttribute('placeholder', opts.placeholder);
  var notice = h('div', { class: 'json-issues small' });
  var status = h('div', { class: 'status' });
  var root = h('div', { class: 'snippet-editor' }, ta, notice, status);
  var timer = null;
  var api = { el: root };

  function analyze() {
    var text = String(ta.value);
    if (text.trim() === '') return { report: null, value: null, error: null, empty: true };
    var report = FE.inspectJsonText(text);
    var value = null, error = null;
    if (report.parseOk) {
      try { value = JSON.parse(report.fixedText); } catch (e) { error = e.message; }
    } else error = report.parseError;
    return { report: report, value: value, error: error, empty: false };
  }

  function render(a) {
    clearEl(notice);
    if (a.empty) {
      notice.className = 'json-issues small';
      status.className = 'status';
      status.textContent = '';
      return;
    }
    if (a.report.issues.length) {
      notice.className = 'json-issues small warn';
      notice.appendChild(h('div', null, '⚠ ' + a.report.total + ' 处可修复问题：' + formatIssueList(a.report.issues)));
      if (!a.report.parseOk) {
        notice.appendChild(h('div', { class: 'st-error' }, '修复后仍无法解析：' + (a.report.parseError || '')));
      }
      var actions = h('div', { class: 'json-issues-actions' });
      actions.appendChild(h('button', {
        type: 'button', class: 'mini-button primary',
        onclick: function () { api.fix(); }
      }, '一键修复'));
      var first = a.report.issues[0];
      if (first.positions && first.positions.length) {
        actions.appendChild(h('button', {
          type: 'button', class: 'mini-button',
          onclick: function () { locateJsonIssue(first.positions[0], ta); }
        }, '定位到第 ' + first.lines[0] + ' 行'));
      }
      notice.appendChild(actions);
      status.className = 'status warn';
      status.textContent = a.report.parseOk ? '可一键修复' : '修复后仍无法解析';
    } else if (a.error) {
      notice.className = 'json-issues small error';
      notice.append('✗ JSON 无法解析: ' + a.error + '（未发现可自动修复的问题）');
      status.className = 'status error';
      status.textContent = 'JSON 无效';
    } else {
      notice.className = 'json-issues small ok';
      notice.append('✓ JSON 语法检查通过');
      status.className = 'status';
      status.textContent = '';
    }
  }

  api.getValue = function () { return ta.value; };
  api.check = function () { var a = analyze(); render(a); return a; };

  api.fix = function () {
    var a = analyze();
    if (!a.report || !a.report.issues.length) return false;
    var n = a.report.total, summary = formatIssueList(a.report.issues);
    ta.value = a.report.fixedText;
    var after = analyze();
    render(after);
    if (after.error) {
      status.className = 'status error';
      status.textContent = '已修复 ' + n + ' 处问题，但仍无法解析: ' + after.error;
      return false;
    }
    status.className = 'status ok';
    status.textContent = '已修复 ' + n + ' 处问题：' + summary;
    if (opts.applyAfterFix === true) api.apply();
    return true;
  };

  api.apply = function () {
    var a = analyze();
    if (a.empty) {
      if (opts.onApply) opts.onApply(null, null);
      status.className = 'status warn';
      status.textContent = '内容为空（该项将被删除）';
      return true;
    }
    if (a.error) {
      render(a);
      status.className = 'status error';
      status.textContent = 'JSON 无效: ' + a.error +
        (a.report && a.report.total ? '（可点击「一键修复」）' : '');
      return false;
    }
    if (opts.onApply) opts.onApply(a.value, a.report);
    render(a);
    status.className = 'status ok';
    status.textContent = a.report.total ? ('已应用（自动修复 ' + a.report.total + ' 处问题）') : '已应用';
    return true;
  };

  ta.addEventListener('input', function () {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; render(analyze()); }, 250);
  });
  if (opts.applyOnBlur !== false) {
    ta.addEventListener('blur', function () { api.apply(); });
  }
  api.check();
  return api;
};

/* 检查 JSON 编辑区内容并刷新问题面板 */
function checkJsonText() {
  var ta = $('json-editor');
  if (!ta) return null;
  var report = FE.inspectJsonText(ta.value);
  renderJsonIssues(report);
  return report;
}
FE.checkJsonText = function () { return checkJsonText(); };

/* 一键修复：applyAfter=true 时修复后直接应用 */
function fixJsonText(applyAfter) {
  var ta = $('json-editor');
  if (!ta) return;
  var rep = FE.inspectJsonText(ta.value);
  if (!rep.issues.length) {
    setJsonStatus(rep.parseOk ? '没有检测到需要修复的问题' : ('无法自动修复：' + (rep.parseError || '')), rep.parseOk ? 'ok' : 'error');
    renderJsonIssues(rep);
    return;
  }
  var n = rep.total;
  var summary = formatIssueList(rep.issues);
  state.jsonDirty = true;
  ta.value = rep.fixedText;
  var after = FE.inspectJsonText(ta.value);
  if (applyAfter) {
    if (applyProfileText(ta.value)) {
      state.jsonDirty = false;
      setOpStatus('已修复 ' + n + ' 处 JSON 问题并应用', 'ok');
      setJsonStatus('✓ 已修复 ' + n + ' 处问题并应用', 'ok');
      renderJsonIssues(FE.inspectJsonText(ta.value), '已修复 ' + n + ' 处问题并应用：' + summary);
    } else {
      setJsonStatus('已修复 ' + n + ' 处问题，但仍无法解析: ' + (state.lastParseError || ''), 'error');
      renderJsonIssues(FE.inspectJsonText(ta.value));
    }
  } else {
    if (!after.parseOk) {
      /* 修完了却还解析不了：必须明确告知，而不是给个"已修复"的假绿灯 */
      renderJsonIssues(after);
      if (after.issues.length) setJsonStatus('已修复 ' + n + ' 处问题，但仍有 ' + after.total + ' 处可修复问题', 'warn');
      else setJsonStatus('已修复 ' + n + ' 处问题，但仍无法解析: ' + (after.parseError || ''), 'error');
    } else {
      setJsonStatus('已修复 ' + n + ' 处问题（尚未应用，点击「应用」后生效）', 'ok');
      renderJsonIssues(after, '已修复 ' + n + ' 处问题：' + summary + '（尚未应用）');
    }
  }
}
FE.fixJsonText = fixJsonText;

var jsonCheckTimer = null;
function scheduleJsonCheck() {
  if (jsonCheckTimer) clearTimeout(jsonCheckTimer);
  jsonCheckTimer = setTimeout(function () { jsonCheckTimer = null; checkJsonText(); }, 250);
}

/* 切换标签页（供导入失败时跳转到 JSON 页等场景复用） */
function activateTab(id, focusTab) {
  var panel = $(id);
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs .tab'));
  var target = tabs.find(function (button) { return button.dataset.tab === id; });
  if (!panel || !target) return;
  if (state.activeTab !== id && state.editorController && !state.editorController.committing && FE.leaveKeyEditor) {
    var previous = tabs.find(function (button) { return button.dataset.tab === state.activeTab; });
    if (focusTab && previous) previous.focus({preventScroll: true});
    FE.leaveKeyEditor(function () { activateTab(id, focusTab); });
    return;
  }
  tabs.forEach(function (b) {
    var on = b.dataset.tab === id;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.setAttribute('tabindex', on ? '0' : '-1');
  });
  document.querySelectorAll('.tabpanel').forEach(function (p) { p.classList.remove('active'); });
  panel.classList.add('active');
  /* 记下当前页签：renderPreview 据此决定渲染键盘还是**符号面板**
   * （App 端符号面板整块替换键盘，见 foxy-render-spec.md §8）。 */
  var prevTab = state.activeTab;
  state.activeTab = id;
  if (FE.renderPageNavigator) FE.renderPageNavigator();
  if (id === 'tab-keys') renderKeysTab();
  if (id === 'tab-popup' && FE.renderPopupTab) FE.renderPopupTab();
  if (id === 'tab-theme' && FE.renderThemeTab) FE.renderThemeTab();
  if (id === 'tab-toolbar' && FE.renderToolbarTab) FE.renderToolbarTab();
  if (id === 'tab-symbols' && FE.renderSymbolsTab) FE.renderSymbolsTab();
  /* 预览区在「符号面板」页与其它页显示**不同东西**，所以跨这条边界时要重画。
   * 判定用"两个页签是否都在/都不在符号页"，避免同区内来回切做无谓重渲染。 */
  var wasSym = (prevTab === 'tab-symbols');
  var isSym = (id === 'tab-symbols');
  if (wasSym !== isSym) {
    syncPreviewPanelChrome();
    renderPreview();
  }
  if (prevTab !== id && FE.syncBatchContext && FE.refreshBatchSelection) {
    FE.syncBatchContext(); FE.refreshBatchSelection();
  }
  if (focusTab) target.focus();
  if (prevTab !== id && (id === 'tab-layout' || id === 'tab-keys' || id === 'tab-actions')) renderJsonTab();
}
FE.activateTab = activateTab;

/* 预览面板的「外壳」随页签切换：
 *   · 标题：布局页写「布局预览…」，符号页写「符号面板预览…」；
 *   · 键盘状态开关组（Shift/组字/ASCII/停用/分体/状态标签/高度）整组隐藏 ——
 *     这些只对布局有意义，摆在符号面板上方纯属噪音；
 *   · 角标图例同样只对键盘有意义，一并隐藏；
 *   · **四个几何滑杆（高度/圆角/水平间隙/垂直间隙）隐藏** —— 用户要求「那一行滑杆
 *     调整键盘的，就不要显示在符号键盘预览了」。理由也说得通：符号面板的尺寸是由
 *     布局高度与按键外观**推出来**的（见 symbol-preview.js），在符号页摆一排
 *     "改键盘几何"的滑杆既改不动符号面板的观感、又是噪音。
 *   · ⚠️ 但**深浅下拉 `#pt-theme` 保留**：符号面板底也跟它走（同一套 kb-light/kb-dark）。
 *     所以隐藏的是 `#pt-geom-sliders` 这个**滑杆包装层**，不是整行 —— 整行连同
 *     下拉一起隐藏，就把"符号页也要能切深浅"这件事弄丢了。
 * 未导入/未加载的容器一律跳过，不抛。 */
function syncPreviewPanelChrome() {
  var isSym = (state.activeTab === 'tab-symbols');
  var title = $('preview-panel-title');
  if (title) {
    title.textContent = isSym ? '符号面板预览' : '键盘预览';
    if (!isSym) title.appendChild(h('span', {class:'preview-touch-tip'}, '点键编辑'));
  }
  var grp = $('pt-state-group');
  if (grp) grp.hidden = isSym;
  if ($('preview-state-controls')) $('preview-state-controls').hidden = isSym;
  if ($('pt-state-summary')) $('pt-state-summary').hidden = isSym;
  /* 几何滑杆组（高度/三个外观滑杆）：符号页隐藏；深浅下拉不在这一层里，故保留。 */
  var sliders = $('pt-geom-sliders');
  if (sliders) sliders.hidden = isSym;
  var legend = document.querySelector('.preview-legend');
  if (legend) legend.hidden = isSym;
  var legendControl = document.querySelector('.preview-legend-details');
  if (legendControl) legendControl.hidden = isSym;
  var lt = $('layout-tabs');
  if (lt) lt.hidden = isSym;
  /* 工具栏在符号面板页**也必须显示**（用户口径：实机打开符号面板时工具栏不会消失，
   * 否则切页签时键盘面板高度会跳）。它的显隐只由「预览选项」里的开关决定，
   * 交给 FE.renderPreviewToolbar 自己管，这里不再按页签强制隐藏。 */
}
FE.syncPreviewPanelChrome = syncPreviewPanelChrome;

/* ---------------- 预览工具栏：选项开关 ----------------
 * Foxy 的变体条件除了 composing/ascii_mode/disabled 还有选项（option / options：
 * 平假名、ASCII 标点、简繁……），编辑器不知道活动 schema 声明了哪些开关，
 * 只能把「条件里出现过的选项名 + 常开选项」列成开关，让预览状态可调。
 * **条件里一个选项名都没有时整组隐藏**：那时的勾选不影响任何渲染结果。
 * 关掉的选项与未声明一样是中性：不写进条件里的时候不参与判定。 */
function renderPreviewOptionToggles(compiled) {
  var host = null;
  if (typeof document !== 'undefined') host = document.getElementById('pt-options');
  if (!host) return;
  var st = state.status;
  if (!isPlainObject(st.options)) st.options = {};
  var summary = $('pt-state-summary'), reset = $('pt-clear-states');
  if (summary && reset) {
    var active = FE.MODIFIERS.filter(function (name) { return FE.statusModifierOn(st, name); }).map(function (name) {
      return name + (st.modifierLocks && st.modifierLocks[name] ? ' 锁定' : '');
    });
    if (st.composing) active.push('组字');
    if (st.ascii_mode) active.push('ASCII');
    if (st.disabled) active.push('停用');
    Object.keys(st.options).forEach(function (name) { if (st.options[name]) active.push(name); });
    summary.textContent = active.length ? active.slice(0, 2).join(' · ') + (active.length > 2 ? ' +' + (active.length - 2) : '') : '';
    summary.title = active.join('、');
    reset.disabled = !active.length;
  }
  /* 先看「当前 profile 的条件里到底用到过哪些选项名」。一个都没有时整组隐藏 ——
   * 连四个常开选项也不列：那时勾选改的只是一个没人读的键，勾与不勾预览毫无变化，
   * 摆出来只会让人以为开关坏了（默认 profile 就是这种状态，0 处选项条件）。
   * 常开选项只在**确实有选项条件**时才有资格占位（它们不必由 schema 声明）。 */
  var used = ((state.validation && state.validation.optionNames) || []).slice();
  if (state.previewToolbar && state.toolbarPreviewView === 'container:rime_switches') used.push('full_shape', 'ascii_punct');
  if (compiled) FE.eachCompiledKey(compiled, function (item) {
    var source = item && item.eff && item.eff.statusLabel;
    if (isPlainObject(source)) source = source.source;
    if (typeof source === 'string' && source.indexOf('switch:') === 0 && source !== 'switch:ascii_mode' && hasOwnProp(previewSwitchStates, source.slice(7))) used.push(source.slice(7));
  });
  clearEl(host);
  if (!used.length) { host.hidden = true; return; }
  var names = {};
  FE.ALWAYS_ON_OPTIONS.forEach(function (n) { names[n] = true; });
  used.forEach(function (n) { names[n] = true; });
  var list = Object.keys(names).sort();
  host.hidden = false;
  host.appendChild(h('span', { class: 'mini-label' }, '选项'));
  list.forEach(function (n) {
    var cb = h('input', { type: 'checkbox' });
    cb.checked = !!st.options[n];
    cb.addEventListener('change', function () {
      /* 只把「勾上」写成 true，取消勾选直接删键：
       * optionState 对没写的名字返回 false，与显式 false 等价；删掉更接近
       * 「这个选项没被使用」的原状，也不会把中性语义莫名其妙固化成假。 */
      state.status.options = state.status.options || {};
      if (cb.checked) state.status.options[n] = true;
      else delete state.status.options[n];
      renderPreview();
    });
    host.appendChild(h('label', { class: 'check', title: '选项条件 ' + n + '（预览按此开关判定）' }, cb, ' ' + n));
  });
}
FE.renderPreviewOptionToggles = renderPreviewOptionToggles;


/* ---------------- 当前布局访问 ---------------- */
function curLayout() {
  return (state.profile && state.layoutName && state.profile.layouts[state.layoutName]) || null;
}
/* 当前编辑模式（常规 / 分体）下的 sections；split 模式且片段缺失时返回 [] */
function curSections() {
  var L = curLayout();
  if (!L) return [];
  if (state.splitMode) {
    if (!isPlainObject(L.split)) return [];
    return Array.isArray(L.split.sections) ? L.split.sections : [];
  }
  return Array.isArray(L.sections) ? L.sections : [];
}
/* 同 curSections，但确保容器存在（split 片段缺失时创建），用于增删类操作 */
function ensureCurSections() {
  var L = curLayout();
  if (!L) return null;
  if (state.splitMode) {
    if (!isPlainObject(L.split)) L.split = {};
    if (!Array.isArray(L.split.sections)) L.split.sections = [];
    return L.split.sections;
  }
  if (!Array.isArray(L.sections)) L.sections = [];
  return L.sections;
}
/* ================================================================
 * 预览渲染
 * ================================================================ */
/* 有效标签（应用 Shift 与状态标签示例）。
 * status / statusSample 由调用方传入，不再隐式读全局 state，便于任意状态渲染。 */
var previewKeyPairs = Object.create(null);
Object.keys(FE.BUILTIN_KEYS).forEach(function (name) {
  var key = FE.BUILTIN_KEYS[name], tap = key.tap;
  if (!tap || tap.type !== 'key' || !key.label || key.label.length !== 1) return;
  var pair = previewKeyPairs[tap.key] || (previewKeyPairs[tap.key] = {});
  pair[tap.meta && tap.meta.indexOf('SHIFT') >= 0 ? 'shift' : 'base'] = key.label;
});

function printableLabel(label, action, shifted) {
  if (!action || action.type !== 'key' || /^[A-Z]$/.test(label)) return label;
  var pair = previewKeyPairs[String(action.key).toUpperCase()];
  if (!pair || !pair.base || !pair.shift || label !== pair.base && label !== pair.shift) return label;
  var meta = Array.isArray(action.meta) ? action.meta : [action.meta];
  return shifted || meta.some(function (part) { return String(part).toUpperCase() === 'SHIFT'; }) ? pair.shift : pair.base;
}

function displayLabel(item, status) {
  var eff = item.eff;
  var source = typeof eff.statusLabel === 'string' ? eff.statusLabel : eff.statusLabel && eff.statusLabel.source;
  var schema = status.schemaName == null ? state.statusSample : status.schemaName;
  if (source === 'schema_name' && typeof schema === 'string' && schema.trim()) return schema;
  if (typeof source === 'string' && source.indexOf('switch:') === 0) {
    var name = source.slice(7);
    if (hasOwnProp(previewSwitchStates, name)) return previewSwitchStates[name][(name === 'ascii_mode' ? status.ascii_mode : optionState(status)[name]) ? 1 : 0];
  }
  if (status.shift && typeof eff.shiftedLabel === 'string') return eff.shiftedLabel;
  return eff.modifier ? item.label : printableLabel(item.label, item.summaries.tap && item.summaries.tap.firstAction, status.shift);
}

/* 提示字号：按方向查找（hintSizeOf 定义在纯逻辑段，方向名大小写不敏感）。
 *
 * ⚠️ 基准是 **12sp**（`r40.java:57` 的 hintTextSize 默认值），用 FE.kbDp 换算成预览 px
 * —— 预览 10 units 宽 = 360dp，故 1dp = unit/36（见 FE.kbDp 注释）。
 * 早先写 `unit * 0.24`（≈8.6dp）且缩放基准用 `n / 11`，两处都与 App 不符：
 * 0.24unit ≈ 8.6dp（应为 12dp），而布局给的 hintTextSize 默认就是 12，除数也该是 12。 */
function hintFontPx(eff, dir, unit) {
  var base = FE.kbDp(12, unit);
  var n = hintSizeOf(eff.hintTextSize, dir);
  var scale = (typeof n === 'number') ? n / 12 : 1;
  return Math.max(0, base * scale);
}

/* 键文字号：基准 **22sp**（`r40.java:57` 的 keyTextSize 默认值），可被布局每键
 * `textSize` 覆盖（`v40.java:426-435`）。除数是 22，与 App 的"覆盖值就是 sp 值"一致。 */
function keyFontPx(eff, unit) {
  var scale = (typeof eff.textSize === 'number') ? eff.textSize / 22 : 1;
  return Math.max(0, FE.kbDp(22, unit) * scale);
}

/* Foxy 布局颜色是 #AARRGGBB（alpha 在前），浏览器 CSS 的 8 位 hex 是
 * #RRGGBBAA（alpha 在后）。原样透传会让 R 通道吃掉 alpha（如 #FF52F7BD
 * 在网页上显示为不透明品红，而手机上是粉蓝），所以预览写入行内样式前
 * 必须把 8 位色转成 CSS 语义；6 位色两边一致，原样返回。
 * 非法值返回 null（调用方回落，即不写该行内样式）。 */
function foxyColorToCss(v) {
  if (typeof v !== 'string') return null;
  var m = v.trim().match(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (!m) return null;
  var hex = m[1];
  if (hex.length === 6) return '#' + hex;
  return '#' + hex.slice(2) + hex.slice(0, 2);
}

/* 阴影色 → CSS box-shadow。
 * ⚠️ App 端的阴影**不是模糊阴影**：它是 LayerDrawable 里叠在键面背后的第二层
 * 纯色圆角 drawable，比键面层**向下多伸出 keyShadowOffsetDp**（默认 1dp），
 * 水平与上方内缩相同（foxy-render-spec.md §2.5，v40.java:113-124）。
 * 视觉上就是「向下偏移 1dp 的实心圆角色块」，所以这里用 0 模糊、0 扩散的实心投影。
 * 早先是 '0 1px 2px'（带模糊），与手机观感不符 —— 别改回去。
 *
 * ⚠️ 偏移量必须**按 dp 换算**（`FE.kbDp(1, unit)`），不能写死 1px：预览 unit 随
 * 容器宽度变（分体/横屏时不同），写死会让偏移在不同宽度下与手机比例不一致。
 * `unit` 缺省时用当前预览口径（portraitW/10）兜底。 */
function shadowCss(color, unit) {
  var u = (typeof unit === 'number' && unit > 0)
    ? unit : (((state && state.portraitW) || 380) / 10);
  return '0 ' + (Math.round(FE.kbDp(1, u) * 100) / 100) + 'px 0 ' + color;
}

/* ---------------- 键盘配色的 CSS 变量（⭐ 主题生效时供多个面板共用） ----------------
 * 预览键盘、编辑区行块/网格画布、弹出菜单舞台是**三处独立的 DOM 子树**，
 * 只有「网页配色」的 theme-* 类被复制过去（见 syncEditorTheme）。主题 26 色生效后
 * 键盘预览变了、旁边这些面板不变，并排看就是两种底色。这里把它们统一挂到一套
 * CSS 自定义属性上，由本文件写到各自的 host：
 *   #preview-kb（键盘自身）、#layout-sections、#popup-keys（面板宿主，其后代
 *   含 .row-block / .gedit-wrap / .pp-stage）。
 * ⚠️ 未导入主题时变量**全部清空** → style.css 里一律写成 var(--kb-xxx, 原值)，
 * 回落原 CSS 色值，未导入主题的预览外观**逐像素不变**（回归保证，别破坏）。 */

/* DOM 桩的 StyleProxy 只支持属性赋值、没有 setProperty；真实浏览器反之。
 * 两条路都走一遍，保证 file:// 真机与测试环境行为一致（D3 / D4）。
 * ⚠️ 清空（value 为 null/空）时必须**删除**该变量，不能写成 `--x: ;`：
 * 空的自定义属性值是「合法空值」，`var(--x, fallback)` 会取到空值而**不回落**，
 * 于是属性声明变成 invalid-at-computed-value-time、退化为 unset（background 会变透明），
 * 未导入主题的「零变化」回归保证就被打破了。 */
function setCssVar(el, name, value) {
  if (!el || !el.style) return;
  try {
    if (value == null || value === '') {
      if (typeof el.style.removeProperty === 'function') el.style.removeProperty(name);
      else delete el.style[name];
      return;
    }
    if (typeof el.style.setProperty === 'function') el.style.setProperty(name, value);
    else el.style[name] = value;   /* 桩：StyleProxy 允许任意属性赋值 */
  } catch (e) { /* 变量写入失败不影响渲染 */ }
}

/* 当前键盘容器底的 CSS 色值。
 * ⭐ 未导入主题时返回**App 内置默认主题**的底色（themeSlotColors 已回退），
 * 所以这里不再有"null = 不写色"的分支 —— 预览始终按内置默认主题呈现（用户要求）。 */
function keyboardBgCss() {
  var kbColor = FE.themeKeyboardColor ? FE.themeKeyboardColor(state.keyBorderEnabled) : null;
  return kbColor ? foxyColorToCss(kbColor) : null;
}

/* 主题 accentColor → CSS 色。
 * ⭐ 传 includeBuiltin:true —— **预览一律按 App 内置默认主题兜底**（用户要求：
 * 预览默认用 App 内置默认主题的深浅色，而不是编辑器自己那套预置色）。
 * App 端本就是这样：用户没自定义时用的就是内置默认主题（xw0.java:158-160/189-191），
 * 编辑器旧的"未导入主题就完全不写色、走 CSS 预置色"反而不像手机。 */
function themeAccentCss() {
  if (!FE.resolveThemeField) return null;
  var r = FE.resolveThemeField('accentColor', { includeBuiltin: true });
  return (r && r.value) ? foxyColorToCss(r.value) : null;
}

/* 全部变量名（含各 keyType 变体），写入与清空共用同一份清单，避免漏清。 */
/* 全部变量名（含各 keyType 变体），写入与清空共用同一份清单，避免漏清。
 * ⚠️ 不再有 `--kb-key-border`：style.css 里从来没有消费点（边框色是行内
 * `borderColor` 写的），而边框是否可见由 keyBorderState().strokeOn 决定。
 * 留着它只会让人以为"写了个变量但没生效"。 */
var KB_CSS_VARS = ['--kb-bg', '--kb-inset', '--kb-icon-active',
  '--kb-key-bg', '--kb-key-fg', '--kb-key-shadow',
  '--kb-key-bg-fn', '--kb-key-fg-fn', '--kb-key-bg-action', '--kb-key-fg-action'];

/* 边框两开关 → 三种画法的**唯一判定入口**（规范 §2.4；`v40.smali` 的 `b()` 逐分支确证）。
 *
 *   B = keyBorderEnabled（默认 true）：键面是否**内缩**并用 altKeyboardColor 系底色
 *   C = keyStrokeEnabled（默认 false）：是否给键面 `setStroke(1dp, keyBorderColor)`
 *
 *   B &&  C → 描边（唯一会画 keyBorderColor 边框的情形）
 *   B && !C → LayerDrawable[**阴影层** + 纯色键面] —— **不画边框**（App 默认外观）
 *   !B      → 纯色圆角块（**无边框、也无阴影层**）
 *
 * 阴影层的存在条件取自 `v40.java:206`：`g4 = z3 ? shadowOffset : 0`，`z3 = B && !C`
 * —— 只有 B 开且 C 关时才叠阴影层；C 开走带描边的 InsetDrawable，没有阴影层。
 *
 * ⚠️ 抽成单一入口是必须的：预览的 box-shadow 有**两条**来源（applyKeyColors 写行内
 * 样式、applyKeyboardCssVars 写 `--kb-key-shadow` 变量），两处各判一次必然漂移 ——
 * 实测就漏掉了后者，表现为「按键边框关闭后键上仍有一圈向下偏移的实色块」
 * （那就是阴影层，看起来像边框）。 */
function keyBorderState() {
  var b = state.keyBorderEnabled !== false;
  var c = state.keyStrokeEnabled === true;
  return { borderB: b, strokeOn: b && c, shadowLayerOn: b && !c };
}

/* 边框**关闭**时，非 ACTION 键的底色 = 主题的 `keyboardColor`（与键盘容器同色）。
 *
 * 依据 `v40.java:218` / `m00.java:218`（同一处逻辑）：
 *   h = (键类型 == ACTION) ? m00.h(…, 14)          // ACTION 键走正常链
 *       : (B || z4)        ? m00.h(…, 2)
 *       : this.c.b;                                // ← c.b = keyboardColor
 * `z4` 在该分支恒为 false（无修饰键状态色），所以就是 **B=false → keyboardColor**。
 *
 * 效果：边框一关，普通键与键盘底**融为一体**（看起来"按键颜色没了"），
 * 只有 ACTION 键（回车、空格等）仍按 keyTypes 上色 —— 用户实机确认过这一条。
 *
 * ⚠️ 只作用于**没有自己背景色**的键：调用方把它垫在主题兜底层（③④），
 * 布局每键 `colors.background`（②）与状态色（①）仍会照常盖上去。 */
function borderOffKeyBgCss() {
  if (!FE.resolveThemeField) return null;
  var r = FE.resolveThemeField('keyboardColor', { includeBuiltin: true });
  return (r && r.value) ? foxyColorToCss(r.value) : null;
}

/* 该键类型是否 ACTION（决定边框关闭时是否沿用 keyTypes 底色）。
 * 键未写 `keyType` 时 App 端走的是**非 ACTION** 分支（`v40.java:215`
 * 的 `i30Var.e == t40.c` 对 null 判等为假），所以默认按非 ACTION 处理。 */
function isActionKeyType(keyType) {
  return String(keyType == null ? '' : keyType).toUpperCase() === 'ACTION';
}

/* 计算并写入「键盘配色」变量。bgCss 为 null（未导入主题）时全部清空。 */
function applyKeyboardCssVars(el, bgCss) {
  if (!el) return;
  var v = {};
  if (bgCss) {
    v['--kb-bg'] = bgCss;
    /* 主题底色上不再叠 CSS 类里那圈写死的内描边（style.css 的 .kb-* inset） */
    v['--kb-inset'] = 'none';
    /* 修饰键激活的图标改跟键文字色走（= 主题 accentColor，规范 §1.4） */
    v['--kb-icon-active'] = 'currentColor';
    var bs = keyBorderState();
    /* 边框关闭时 LETTER / FUNCTION 的底色基色改为 keyboardColor
     * （见 applyKeyColors 里 offBg 的注释，依据 v40.java:218）。
     * ACTION 仍用 keyTypes —— 这正是"回车键保持不变"那条。 */
    var offBg = bs.borderB ? null : borderOffKeyBgCss();
    if (FE.themeKeyColors) {
      var put = function (suffix, kt) {
        var c = FE.themeKeyColors(kt);
        if (!c) return;
        var isAction = isActionKeyType(kt);
        var bg = (offBg && !isAction) ? offBg
          : (c.background ? foxyColorToCss(c.background) : null);
        var fg = c.text ? foxyColorToCss(c.text) : null;
        var sh = c.shadow ? foxyColorToCss(c.shadow) : null;
        if (bg) v['--kb-key-bg' + suffix] = bg;
        if (fg) v['--kb-key-fg' + suffix] = fg;
        /* ⚠️ 阴影变量必须**按 shadowLayerOn 收口**，不能"有 shadow 色就写"：
         * 它在 style.css 里是 `box-shadow: var(--kb-key-shadow, <写死的默认投影>)`，
         * 而**空字符串会被 setCssVar 转成 removeProperty** → var() 回落到那个写死的
         * 默认投影，于是 B=false（应无阴影层）时键上仍有投影。必须显式写 `none`
         * 才能真正压掉回落值。 */
        v['--kb-key-shadow' + suffix] = bs.shadowLayerOn
          ? (sh ? shadowCss(sh) : '')      /* 无阴影色 → 清空，回落 CSS 默认 */
          : 'none';                         /* 该状态下本就没有阴影层 → 显式压掉 */
      };
      put('', 'LETTER');
      put('-fn', 'FUNCTION');
      put('-action', 'ACTION');
    }
  }
  KB_CSS_VARS.forEach(function (name) { setCssVar(el, name, v[name] || ''); });
}

/* 键面着色。status 显式传入（不再隐式读全局 state），使渲染可对任意状态进行。
 *
 * 优先级（基线 §1.5，**与直觉相反，务必照做**）：
 *   ① 布局 colors.states.*  >  ② 布局每键 colors  >  ③ 主题 keyTypes[键类型]
 *   >  ④ 主题 26 色全局默认
 * 即**布局每键覆盖胜过主题 keyTypes**。实现方式：先用 ③④（`FE.themeKeyColors`
 * 已把两层合成好）铺一层内联样式做兜底，再让 ②（eff.colors）逐项盖上去，
 * 最后按 ① 叠加运行时状态色。
 *
 * ⚠️ 未导入主题时 `FE.themeKeyColors` 返回 null → 一个内联颜色都不写，
 * 完全走原来的 CSS 类配色，预览与从前**逐像素一致**（回归保证，别破坏它）。 */
function applyKeyColors(el, eff, pressed, status) {
  status = status || state.status;
  var c = isPlainObject(eff.colors) ? eff.colors : null;
  /* ③④ 主题兜底（keyType 未指定按 LETTER；主题未导入则为 null） */
  var tc = (FE.themeKeyColors && eff.spacer !== true) ? FE.themeKeyColors(eff.keyType) : null;
  if (!c && !tc) return;
  var col = {};
  /* 边框两开关的三态判定 —— 走**唯一入口** keyBorderState()（定义见上方），
   * 不要在这里另算一遍：预览的阴影有两条来源（此处行内样式 + CSS 变量），
   * 各判一次必然漂移。 */
  var bs = keyBorderState();
  var strokeOn = bs.strokeOn;
  var shadowLayerOn = bs.shadowLayerOn;
  /* ⭐ 边框关闭时，**非 ACTION** 键的底色（含按下态）直接取 `keyboardColor`
   * —— 于是按键与键盘底融为一体（"按键颜色没有了"），只有 ACTION 键
   * （回车、空格等）仍按 keyTypes 上色。依据 `v40.java:218` / `:225`：
   *   h = ACTION ? m00.h(…, 14) : (B || z4) ? m00.h(…, 2) : this.c.b;   // 背景
   *   g = ACTION ? m00.c(…).c   : (B || z4) ? …           : this.c.b;   // 按下态
   * 这里的 `z4` 恒为 false，所以就是 B=false → keyboardColor。 */
  var offBg = (!bs.borderB && !isActionKeyType(eff.keyType)) ? borderOffKeyBgCss() : null;
  if (tc) {
    var tbg = offBg || (tc.background ? foxyColorToCss(tc.background) : null);
    if (tbg) col.background = tbg;
    var ttx = tc.text ? foxyColorToCss(tc.text) : null;
    if (ttx) col.color = ttx;
    var tbd = tc.border ? foxyColorToCss(tc.border) : null;
    if (tbd && strokeOn) { col.borderColor = tbd; el.classList.add('kb-key-hasborder'); }
    var tsh = tc.shadow ? foxyColorToCss(tc.shadow) : null;
    if (tsh && shadowLayerOn) col.boxShadow = shadowCss(tsh);
    /* 主题的按下色是**基础** pressed：布局若给了 colors.pressed 或 states.pressed，
     * 会在下面被覆盖（② 与 ① 都在 ④ 之上）。边框关闭时同样回落 keyboardColor。 */
    if (pressed) {
      var tpr = offBg || (tc.pressed ? foxyColorToCss(tc.pressed) : null);
      if (tpr) col.background = tpr;
    }
  }
  c = c || {};
  var bg = typeof c.background === 'string' ? foxyColorToCss(c.background) : null;
  if (bg) col.background = bg;
  var tx = typeof c.text === 'string' ? foxyColorToCss(c.text) : null;
  if (tx) col.color = tx;
  var bd = typeof c.border === 'string' ? foxyColorToCss(c.border) : null;
  if (bd && strokeOn) { col.borderColor = bd; el.classList.add('kb-key-hasborder'); }
  var sh = typeof c.shadow === 'string' ? foxyColorToCss(c.shadow) : null;
  if (sh && shadowLayerOn) col.boxShadow = shadowCss(sh);
  /* 基础 pressed 角色：手指按住该键时的背景色（优先级低于 states.pressed） */
  if (pressed && typeof c.pressed === 'string') {
    var pr = foxyColorToCss(c.pressed);
    if (pr) col.background = pr;
  }

  var stOpts = FE.keyStateOpts ? FE.keyStateOpts(eff, status, pressed) : { pressed: !!pressed };
  var modifierOn = FE.statusModifierOn(status, eff.modifier) || stOpts.modifierLocked;
  var stateName = FE.currentKeyState && FE.currentKeyState(stOpts);
  var current = stateName && c.states && c.states[stateName];
  var chain = isPlainObject(current) ? [current] : [];
  var stateShadow = null;
  var stateText = false;   /* 状态链里是否显式给了主文字色 */
  chain.forEach(function (st) {
    if (typeof st.background === 'string') {
      var sbg = foxyColorToCss(st.background);
      if (sbg) col.background = sbg;
    }
    if (typeof st.text === 'string') {
      var stx = foxyColorToCss(st.text);
      if (stx) { col.color = stx; stateText = true; }
    }
    if (typeof st.shadow === 'string') {
      var ssh = foxyColorToCss(st.shadow);
      if (ssh) stateShadow = ssh;
    }
    if (strokeOn && foxyColorToCss(st.border)) col.borderColor = foxyColorToCss(st.border);
  });
  /* ⭐ 修饰键激活/锁定的主文字色（规范 §1.4，v40.e:346-371）：
   *   states[PRESSED/MODIFIER_LOCKED/MODIFIER_ACTIVE].text 都无
   *   且 (modifierActive || modifierLocked) → **主题 accentColor**（不是 keyTextColor）。
   * 注意它是**覆盖**布局每键 colors.text 与主题 keyTextColor 的 —— 规范原文
   * 「都无且… → accentColor」，即这条只在状态显式给 text 时才让位。
   * accentColor 的取值走 color-source 的 resolveThemeField（唯一解析入口）。 */
  if (modifierOn && !stateText) {
    var accCss = themeAccentCss();
    if (accCss) col.color = accCss;
  }
  if (pressed || stOpts.modifierLocked || stateShadow) col.boxShadow = shadowLayerOn && stateShadow ? shadowCss(stateShadow) : 'none';
  var states = c.states || {};
  var stateBg = ['modifierActive', 'modifierLocked'].some(function (name) { return states[name] && foxyColorToCss(states[name].background); });
  el.classList.toggle('kb-key-image-through', !bs.borderB && !isActionKeyType(eff.keyType) && !bg && !stateBg && !modifierOn &&
    !(pressed && (c.pressed || (current && current.background))));

  Object.assign(el.style, col);
  applyHintColors(el, eff, stOpts);
}

/* 提示文字颜色：基础 hint 作用于全部四向，hintTop/hintBottom/hintLeft/hintRight 按边覆盖。
 * 单独抽出是因为滑动提示元素是在按键主体着色之后才 append 的，
 * buildPreviewKey 需要在挂完提示后再调用一次。
 * 主题兜底（③④）同样垫在最下面：布局的 hint / hintXxx 一旦给出就盖住主题值。 */
function applyHintColors(el, eff, opts) {
  if (!FE.resolveRole || eff.spacer) return;
  opts = Object.assign({ includeBuiltin: true }, opts || (FE.keyStateOpts && FE.keyStateOpts(eff, state.status, false)));
  var hintEdge = { up: 'hintTop', down: 'hintBottom', left: 'hintLeft', right: 'hintRight' };
  var hints = el.querySelectorAll('.kb-hint');
  for (var hi = 0; hi < hints.length; hi++) {
    var hel = hints[hi];
    var dir = null;
    for (var dj in hintEdge) {
      if (hel.classList.contains('kb-hint-' + dj)) { dir = dj; break; }
    }
    if (dir) hel.style.color = foxyColorToCss(FE.resolveRole(hintEdge[dir], eff, opts).value) || '';
  }
}

/* 键位 tooltip：直接由编译产物生成，不再逐次解析手势与动作 */
function itemTooltip(item, shift) {
  var lines = [];
  lines.push('引用: ' + (item.ref || '（内联按键）'));
  if (item.chain && item.chain.length) lines.push('解析链: ' + item.chain.join(' → '));
  var tap = item.summaries.tap;
  lines.push('点击: ' + (tap && tap.display ? tap.display : '（继承）'));
  FE.SWIPE_DIRS.forEach(function (d) {
    var hh = item.hints[d];
    if (!hh) return;
    lines.push('滑动' + ({ up: '上', down: '下', left: '左', right: '右' })[d] + ': ' +
      (hh.display || '') + (hh.label ? ' 「' + hh.label + '」' : ''));
  });
  ['longPress', 'hold', 'doubleTap'].forEach(function (f) {
    var s = item.summaries[f];
    if (!s) return;
    lines.push((f === 'longPress' ? '长按' : f === 'hold' ? '按住' : '双击') + ': ' +
      (s.display || '') + (s.label ? ' 「' + s.label + '」' : ''));
  });
  if (item.drag) {
    var dirCn = { up: '上', down: '下', left: '左', right: '右' };
    var dragParts = [];
    FE.DRAG_DIRS.forEach(function (d) {
      var dd = item.drag.dirs[d];
      if (!dd) return;
      dragParts.push(dirCn[d] + ' ' + (dd.display || '') + (dd.label ? ' 「' + dd.label + '」' : ''));
    });
    var dragLine = '拖动: ' + (dragParts.length ? dragParts.join(' · ') : '（无每步动作）');
    if (item.drag.end) {
      dragLine += ' · 松手 ' + (item.drag.end.display || '') +
        (item.drag.end.label ? ' 「' + item.drag.end.label + '」' : '');
    }
    var extra = [];
    if (item.drag.step != null) extra.push('步长 ' + item.drag.step + 'dp');
    if (item.drag.feedback) extra.push('反馈 ' + item.drag.feedback);
    if (extra.length) dragLine += '（' + extra.join('，') + '）';
    lines.push(dragLine);
  }
  if (item.popupKey) {
    var tipLine = '长按弹出: popupKey=' + item.popupKey;
    if (state.popupProfile && FE.popupCandidates) {
      var popupSchema = FE.popupSchemaName ? FE.popupSchemaName(state.popupProfile, state.status.schemaId || state.popupSchema) : 'default';
      var pc = FE.popupCandidates(state.popupProfile, popupSchema, item.popupKey, shift);
      tipLine += pc ? ' · ' + pc.length + ' 个候选' : ' · 弹出菜单未定义';
    }
    lines.push(tipLine);
  }
  if (item.unresolved) lines.push('⚠ 引用无法解析: ' + item.unresolved);
  return lines.join('\n');
}

/* 由编译产物渲染单个键：引用解析、手势摘要、提示文字都已在编译期算好。
 * 这里不再调用 evalPlacement，大布局重渲染时省掉数百次重复解析。 */
function buildKeyEl(item, unit, opts) {  opts = opts || {};
  var eff = item.eff;
  var status = state.status;
  var mainPercent = appearanceValue(FE.KEY_APPEARANCE_SPEC.mainLabel);
  var hintPercent = (100 - mainPercent) / 2;
  /* 字号上限：只有**网格预览**会传（见 buildGridSection）。
   * 格子比标准字号还小时必须缩字，否则 18px 的字落进 3.7×9.7px 的格子会上下压叠成墨块。
   * 行区段的键不传 → Infinity，行为与从前完全一致。 */
  var fontCap = (typeof opts.fontCap === 'number' && opts.fontCap > 0) ? opts.fontCap : Infinity;
  var capFont = function (px) { return Math.min(px, fontCap); };
  /* 提示/徽标的内缩也要随字号缩放：CSS 里是固定 top:3px / left:4px，格高只有十几
   * 像素时，上提示与下提示会直接压叠。**只在网格预览（fontCap 有限）时输出行内
   * 定位**，行区段不写任何定位 → 行布局外观零变化（见 test-ui 的行渲染断言）。 */
  var tight = isFinite(fontCap)
    ? { y: clamp(fontCap * 0.3, 0.5, 3), x: clamp(fontCap * 0.35, 0.5, 4) }
    : null;
  // 全链路只用一个 unit（竖屏口径）：行高、字号、图标、提示全部由此算。
  // 分体的"变宽"只靠容器 kb-split + flex 拉伸，绝不在这里乘系数。
  var interactive = !item.previewOnly && !item.spacer;
  var el = h(interactive ? 'button' : 'div', {
    type: interactive ? 'button' : null, id: interactive ? FE.previewKeyId(item) : null,
    'aria-hidden': item.spacer ? 'true' : null, 'aria-label': item.label || (item.placement && item.placement.ref) || '编辑按键',
    class: 'kb-key' + (item.keyType ? ' kt-' + String(item.keyType).toLowerCase() : '') +
      (item.isBroken ? ' kb-key-broken' : '') +
      (item.previewOnly ? ' kb-key-preview-only' : '') +
      (isSel(item.s, item.r, item.k) ? ' kb-key-sel' : ''),
    title: itemTooltip(item, status.shift)
  });
  if (item.spacer) el.classList.add('kb-spacer');
  el.style.flexGrow = String(opts.grow != null ? opts.grow : 0);
  el.style.flexBasis = '0';
  /* 按键圆角（App「键盘外观 → 按键圆角」，foxy-render-spec.md §2.7）：
   * App 是 clamp(cornerRadiusDp×density, 0, min(键面宽,键面高)/2)，大圆角在小键上
   * 会被夹住。这里用调用方给的键面估计尺寸（行区段传 faceH、网格传 cellW/H）夹一下；
   * 未给则不夹（沿用 CSS 的 6px 兜底，行为与从前一致）。
   * ⚠️ 只在 spacer 之外的正常键上写 —— spacer 是占位、不该有圆角。 */
  if (!item.spacer) {
    var cornerDp = FE.keyAppearance().cornerDp;
    var faceW = (typeof opts.faceW === 'number') ? opts.faceW : null;
    var faceH0 = (typeof opts.faceH === 'number') ? opts.faceH : null;
    el.style.borderRadius = FE.keyCornerPx(cornerDp, unit, faceW, faceH0) + 'px';
    if (keyBorderState().strokeOn) el.style.borderWidth = FE.kbDp(1, unit) + 'px';
  }
  applyKeyColors(el, eff, false, status);

  var iconSvg = eff.icon ? iconSvgOf(eff.icon, opts.scope) : null;
  if (iconSvg) {
    var wrap = h('span', { class: 'kb-icon-wrap' });
    var svg = iconSvg;
    if (String(eff.icon).trim().toLowerCase() === 'shift' && FE.canonicalModifierName(eff.modifier) === 'SHIFT') {
      var stateAppearance = modifierStateAppearance(eff, status);
      if (status.modifierLocks && status.modifierLocks.SHIFT && !(stateAppearance && hasOwnProp(stateAppearance, 'icon'))) svg = lockedShiftSvg;
      if (FE.statusModifierOn(status, 'SHIFT')) wrap.classList.add('kb-icon-active');
    }
    wrap.innerHTML = svg;
    if (FE.iconTintable && FE.iconTintable(svg)) wrap.classList.add('kb-icon-monochrome');
    var iw = Math.max(0, Math.floor(mainPercent / 100 * Math.min(opts.faceW, opts.faceH)));
    wrap.style.width = iw + 'px';
    wrap.style.height = iw + 'px';
    el.appendChild(wrap);
  } else {
    /* 修饰键状态外观可能给了该状态的 label（如 locked 的 ⇪）：
     * 它优先于 displayLabel 的 Shift 大写推导。 */
    var label = item.stateLabel !== undefined ? item.stateLabel : displayLabel(item, status);
    if (label !== '' && label != null) {
      var swipe = state.swipeHints === false ? {} : eff.swipe || {};
      el.appendChild(h('span', {
        class: 'kb-label',
        style: { fontSize: capFont(keyFontPx(eff, unit)) + 'px', maxWidth: swipe.left || swipe.right ? mainPercent + '%' : '100%',
          maxHeight: swipe.up || swipe.down ? mainPercent + '%' : '100%' }
      }, String(label).replace(/\r\n|[\r\n]/g, ' ')));
    }
  }

  /* 滑动提示：文字与动作摘要在编译期已算好。
   *
   * ⚠️ 显隐要按 App 的**两级开关**判定（`v40.java:515-548`）：
   *   ① 总开关 `show_swipe_hints` 为假 → **所有**方向的提示都不画；
   *   ② 总开关开着，再看逐方向开关 `show_swipe_hints_{up,down,side}`。
   * 方向 → 开关的映射见 `xw0.java:166-176`：left/right 共用 `side`。
   * 关掉的提示**不生成元素**（而不是隐藏），与 App 的 setVisibility(8) 观感一致
   * —— 位置不留白，避免与开启时的排版对比产生错觉。 */
  var hasHints = false;
  FE.SWIPE_DIRS.forEach(function (d) {
    var hh = item.hints[d];
    if (!hh) return;
    if (!FE.swipeHintVisible(d)) return;
    hasHints = true;
    var hs = { fontSize: capFont(hintFontPx(eff, d, unit)) + 'px' };
    var horizontal = d === 'left' || d === 'right';
    hs.maxWidth = horizontal ? hintPercent + '%' : '100%';
    hs.maxHeight = horizontal ? '100%' : hintPercent + '%';
    hs[{up:'top', down:'bottom', left:'left', right:'right'}[d]] = Math.min(FE.kbDp(horizontal ? 3 : 1, unit), (horizontal ? opts.faceW : opts.faceH) * hintPercent / 200) + 'px';
    el.appendChild(h('span', { class: 'kb-hint kb-hint-' + d, style: hs }, printableLabel(hh.text, hh.firstAction, status.shift).replace(/\r\n|[\r\n]/g, ' ')));
  });
  if (hasHints) {
    /* 提示元素刚挂上，此时再上色（applyKeyColors 调用时它们还不存在） */
    applyHintColors(el, eff);
  }
  /* 长按徽标（蓝） */
  if (state.previewAnnotations && item.lpLabel) {
    var lpStyle = { fontSize: capFont(hintFontPx(eff, 'up', unit)) + 'px' };
    if (tight) { lpStyle.top = tight.y + 'px'; lpStyle.right = tight.x + 'px'; }
    el.appendChild(h('span', { class: 'kb-badge-lp', style: lpStyle }, item.lpLabel));
  }
  /* 按住徽标（橙） */
  if (state.previewAnnotations && item.holdLabel) {
    var hdStyle = { fontSize: capFont(hintFontPx(eff, 'up', unit)) + 'px' };
    if (tight) { hdStyle.top = tight.y + 'px'; hdStyle.right = tight.x + 'px'; }
    el.appendChild(h('span', { class: 'kb-badge-lp kb-badge-hold', style: hdStyle }, item.holdLabel));
  }
  /* 长按弹出菜单徽标（键下方中央的 ⌄） */
  if (state.previewAnnotations && item.popupKey) {
    var pkTitle = '长按弹出菜单 popupKey: ' + item.popupKey;
    if (state.popupProfile && FE.popupCandidates) {
      var popupSchema = FE.popupSchemaName ? FE.popupSchemaName(state.popupProfile, state.status.schemaId || state.popupSchema) : 'default';
      var cands = FE.popupCandidates(state.popupProfile, popupSchema, item.popupKey, status.shift);
      pkTitle += cands ? '（' + cands.length + ' 个候选）' : '（当前弹出菜单未定义该键）';
    }
    var pkStyle = tight ? { bottom: tight.y + 'px' } : null;
    el.appendChild(h('span', { class: 'kb-badge-popup', title: pkTitle, style: pkStyle }, '⌄'));
  }

  function clearPressed() {
     el.classList.remove('pressed');
     applyKeyColors(el, eff, false, status);
   }
   el.addEventListener('pointerdown', function (e) {
     el.classList.add('pressed');
     applyKeyColors(el, eff, true, status);
     try { el.setPointerCapture(e.pointerId); } catch (err) {}
   });
   el.addEventListener('pointerup', clearPressed);
   el.addEventListener('pointerleave', clearPressed);
   el.addEventListener('pointercancel', clearPressed);
   el.addEventListener('lostpointercapture', clearPressed);


  if (interactive) {
    var target = {layoutName: state.compiled && state.compiled.resolvedName || state.layoutName,
      split: !!(state.compiled && state.compiled.split), location: {s:item.s,r:item.r,k:item.k}};
    if (FE.markBatchKey) FE.markBatchKey(el, target);
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      if (FE.handleBatchKeyClick && FE.handleBatchKeyClick(target, e)) return;
      if (FE.openKeyInspector) FE.openKeyInspector(Object.assign({ mode:'placement' }, target));
      else if (FE.openKeyDialog) FE.openKeyDialog({mode:'placement',placement:item.placement,location:{s:item.s,r:item.r,k:item.k}});
    });
  }
  return el;
}

function isSel(s, r, k) {
  var sel = state.sel;
  return !!sel && sel.s === s && sel.r === r && sel.k === k;
}
FE.previewKeyId = function (location) {
  return 'preview-key-' + location.s + '-' + (location.r == null ? 'grid' : location.r) + '-' + location.k;
};
// The inspector uses the same compiler and key renderer as the full keyboard.
FE.renderKeySample = function(host, placement, profile) {
  clearEl(host);
  var scope = FE.scopeFrom(profile);
  var compiled = FE.compileSections([{type: 'rows', rows: [[placement]]}], state.status, scope);
  var item = compiled.sections[0].rows[0].keys[0];
  var key = buildKeyEl(Object.assign({}, item, {previewOnly: true}), 42,
    {scope: scope, fontCap: 24, faceW: 84, faceH: 68});
  key.style.width = '84px'; key.style.height = '68px'; key.style.flexBasis = 'auto';
  key.classList.remove('kb-key-sel');
  host.className = 'inspector-sample-key kb-' + state.theme;
  host.appendChild(key);
};

/* text_editor 是 App 中的独立编辑容器：上方固定触控板，底部只放布局提供的一行按键。 */
function textEditorNormalMetrics(profile) {
  /* App 的 text_editor 容器沿用当前普通键盘的总高度，底部行则沿用普通键盘最后一行。
   * 编辑器没有 App 当前 schema 的运行时上下文，因此优先取 default；没有时取第一个普通布局。 */
  var fallback = { frameUnits: 5, bottomUnits: 1.25 };
  if (!profile || !isPlainObject(profile.layouts)) return fallback;
  var names = Object.keys(profile.layouts);
  var name = null;
  if (profile.layouts.default && profile.layouts.default !== profile.layouts.text_editor) name = 'default';
  if (!name) {
    for (var ni = 0; ni < names.length; ni++) {
      if (names[ni] !== 'text_editor') { name = names[ni]; break; }
    }
  }
  if (!name) return fallback;
  var normal = FE.compileLayout(profile, name, { status: state.status });
  if (!normal.ok || normal.resolvedName === 'text_editor' || !normal.sections.length) return fallback;
  var frameUnits = normal.totalUnits > 0 ? normal.totalUnits : fallback.frameUnits;
  var bottomUnits = null;
  for (var si = normal.sections.length - 1; si >= 0 && bottomUnits == null; si--) {
    var sec = normal.sections[si];
    if (sec.type === 'rows' && sec.rows && sec.rows.length) {
      bottomUnits = sec.rows[sec.rows.length - 1].heightUnits;
    } else if (sec.type === 'grid' && sec.rows > 0) {
      var rh = sec.rowHeights;
      bottomUnits = Array.isArray(rh) && rh.length === sec.rows
        ? Number(rh[rh.length - 1]) : sec.totalUnits / sec.rows;
    }
  }
  if (!(bottomUnits > 0)) bottomUnits = fallback.bottomUnits;
  return { frameUnits: frameUnits, bottomUnits: bottomUnits, compiled: normal };
}

function textEditorFallbackCompiled() {
  /* 与 ly0.setBottomKeys 的内置回退行保持同一组按键；这些键只用于预览，不能打开布局编辑对话框。 */
  var placements = [
    { ref: 'foxy.LayoutDefault', label: 'ABC', keyType: 'FUNCTION' },
    { ref: 'foxy.SelectAll', label: 'All', keyType: 'FUNCTION' },
    { ref: 'foxy.Cut', label: 'Cut', keyType: 'FUNCTION' },
    { ref: 'foxy.Copy', label: 'Copy', keyType: 'FUNCTION' },
    { ref: 'foxy.Paste', label: 'Paste', keyType: 'FUNCTION' },
    { ref: 'rime.BackSpace', label: 'Backspace', keyType: 'FUNCTION', icon: 'backspace',
      longPress: { repeat: true, action: { type: 'key', key: 'BACKSPACE' } } }
  ];
  var built = FE.compileSections([{ type: 'rows', rows: [placements] }], state.status, scopeFrom(state.profile));
  built.sections.forEach(function (sec) {
    if (sec.type !== 'rows') return;
    sec.rows.forEach(function (row) { row.keys.forEach(function (item) { item.previewOnly = true; }); });
  });
  return { sections: built.sections, totalUnits: built.totalUnits, fallback: true };
}

function textEditorPreviewData(compiled) {
  var sec = compiled && compiled.sections && compiled.sections.length === 1 ? compiled.sections[0] : null;
  var valid = !!(sec && sec.type === 'rows' && sec.rows && sec.rows.length === 1 &&
    sec.rows[0] && Array.isArray(sec.rows[0].keys) && sec.rows[0].keys.length > 0);
  return valid ? { compiled: compiled, fallback: false } : { compiled: textEditorFallbackCompiled(), fallback: true };
}

function buildTextEditorPreview(host, compiled, unit, bounds, metrics) {
  var data = textEditorPreviewData(compiled);
  state.textEditorPreviewFrameUnits = metrics.frameUnits;
  var framePx = bounds.height;
  var topPx = FE.kbDp(4, unit);
  var minPadPx = Math.max(46, FE.kbDp(20, unit));
  var wantedBottomPx = metrics.bottomUnits * bounds.perUnit;
  /* 极端的一行普通布局也不能把触控板压成 0；正常四行布局完全走 App 的底行比例。 */
  var bottomPx = Math.max(18, Math.min(wantedBottomPx, Math.max(18, framePx - topPx - minPadPx)));
  var frame = h('div', { class: 'kb-text-editor-frame' });
  frame.style.height = framePx + 'px';

  var padArea = h('div', { class: 'kb-text-editor-touchpad-area', role: 'img',
    'aria-label': '文本编辑光标触控区' });
  padArea.style.marginTop = topPx + 'px';
  var hintMain = h('span', { class: 'kb-text-editor-hint-main', style: {
    fontSize: clamp(FE.kbDp(15, unit), 10, 24) + 'px',
    position: 'absolute', left: '50%', top: 'calc(50% - ' + FE.kbDp(6, unit) + 'px)',
    transform: 'translate(-50%, -50%)'
  } }, '滑动移动光标');
  var hintSub = h('span', { class: 'kb-text-editor-hint-sub', style: {
    fontSize: clamp(FE.kbDp(12, unit), 9, 18) + 'px',
    position: 'absolute', left: '50%', top: 'calc(50% + ' + FE.kbDp(18, unit) + 'px)',
    transform: 'translate(-50%, -50%)'
  } }, '长按后滑动可选择文字');
  var pad = h('div', { class: 'kb-text-editor-touchpad', style: { position: 'relative' } }, hintMain, hintSub);
  pad.style.margin = FE.kbDp(8, unit) + 'px';
  pad.style.borderRadius = FE.kbDp(6, unit) + 'px';
  pad.style.padding = '0';
  function textEditorAlphaCss(css, alpha) {
    var m = String(css || '').match(/^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/);
    if (!m) return css;
    var hex = m[1];
    return 'rgba(' + parseInt(hex.slice(0, 2), 16) + ',' +
      parseInt(hex.slice(2, 4), 16) + ',' + parseInt(hex.slice(4, 6), 16) + ',' + (alpha / 255) + ')';
  }
  /* ky0 的触控板背景是 candidateBackgroundColor，提示文字是 toolTextColor；
   * includeBuiltin:true 让未导入或字段稀疏的主题仍按 App 内置主题回落。
   * Paint.setAlpha(90/65) 会覆盖颜色自身 alpha，因此这里将固定 alpha 合入 rgba，
   * 不再让 CSS opacity 与主题 alpha 重复相乘。 */
  if (FE.resolveThemeField) {
    var padBg = FE.resolveThemeField('candidateBackgroundColor', { includeBuiltin: true });
    var toolText = FE.resolveThemeField('toolTextColor', { includeBuiltin: true });
    if (padBg && padBg.value) pad.style.background = foxyColorToCss(padBg.value) || '';
    if (toolText && toolText.value) {
      var toolCss = foxyColorToCss(toolText.value) || '';
      pad.style.color = toolCss;
      hintMain.style.color = textEditorAlphaCss(toolCss, 90);
      hintSub.style.color = textEditorAlphaCss(toolCss, 65);
      hintMain.style.opacity = '1';
      hintSub.style.opacity = '1';
    }
  }
  padArea.appendChild(pad);
  frame.appendChild(padArea);

  var sourceSection = data.compiled.sections[0];
  var sourceRow = sourceSection && sourceSection.rows && sourceSection.rows[0];
  var bottom = h('div', { class: 'kb-text-editor-bottom' });
  bottom.style.height = bottomPx + 'px';
  bottom.style.flexBasis = bottomPx + 'px';
  if (sourceRow) {
    var bottomRow = Object.assign({}, sourceRow, {
      heightUnits: bottomPx / bounds.perUnit,
      width: null
    });
    bottom.appendChild(buildRowsSection({ type: 'rows', rows: [bottomRow] }, unit, bounds));
  }
  frame.appendChild(bottom);
  host.appendChild(frame);
  state.textEditorPreviewFallback = data.fallback;
  return data.compiled;
}

/* 以下三个 build* 都吃 FE.compileLayout 的编译产物（纯数据），不再自行解析引用。 */
function buildRowsSection(compiledSection, unit, frame) {
  var wrap = h('div', { class: 'kb-section' });
  compiledSection.rows.forEach(function (row) {
    var rowEl = h('div', { class: 'kb-row' });
    if (row.width != null) {
      rowEl.style.width = row.width === 0 ? '1px' : (row.width * 100) + '%';
      rowEl.style.marginLeft = 'auto';
      rowEl.style.marginRight = 'auto';
    }
    var rowHeight = row.heightUnits * frame.perUnit;
    rowEl.style.height = rowHeight + 'px';
    /* 槽位对齐（与 App 同口径）：槽按 weight 分整行宽（行内无 gap），键在槽内
     * 左右各留半个间隙。不同键数的行同权重点边界精确重合；若间隙参与 flex
     * 分配，键数少的行每份权重会多分到像素，对不齐。间隙集中在 FE.ROW_GAP，
     * 后面做可调间距时只改这一处。 */
    /* 间隙口径（foxy-render-spec.md §2.7）：App 是**每键四周内缩** gap
     * （`v40.setPadding(gapH, gapV, gapH, gapV)` + 背景 InsetDrawable 内缩），
     * 所以：
     *   · 相邻两键的**可见间隙 = 2 × gap**（各内缩一半）；
     *   · **行的首尾键也内缩 gap**（不是贴边）；
     *   · 键面高 = 行高 − 2 × gapV。
     * ⚠️ 早先只给"行内非首尾键"半个间隙（ROW_GAP/2），那是"相邻留空"口径，
     * 既少一半、首尾又不内缩 —— 与手机不一致。
     * 槽位分割必须**不受间隙影响**（槽按 weight 分整行宽），所以间隙放在
     * 槽内用 margin 实现，而不是让 flex gap 参与分配。 */
    var app = FE.keyAppearance();
    var gapH = FE.kbDp(app.gapHDp, unit);
    var gapV = FE.kbDp(app.gapVDp, unit);
    var totalGrow = row.keys.reduce(function (sum, item) { return sum + item.grow; }, 0);
    var rowWidth = frame.width * (row.width == null ? 1 : Math.min(row.width, 1));
    row.keys.forEach(function (item) {
      var slot = h('div', { class: 'kb-slot' });
      slot.style.flexGrow = String(item.grow != null ? item.grow : 0);
      slot.style.flexBasis = '0';
      slot.style.minWidth = '0';
      var keyEl = buildKeyEl(item, unit, {
        grow: 1, faceW: Math.max(0, (totalGrow ? rowWidth * item.grow / totalGrow : 0) - 2 * gapH),
        faceH: Math.max(0, rowHeight - 2 * gapV)
      });
      keyEl.style.flexGrow = '1';
      if (gapH > 0) {
        keyEl.style.marginLeft = gapH + 'px';
        keyEl.style.marginRight = gapH + 'px';
      }
      if (gapV > 0) {
        keyEl.style.marginTop = gapV + 'px';
        keyEl.style.marginBottom = gapV + 'px';
      }
      slot.appendChild(keyEl);
      rowEl.appendChild(slot);
    });
    wrap.appendChild(rowEl);
  });
  return wrap;
}

/* 网格预览的**实际生效间隙**（px）：按键外观配置值（×2，见下）；
 * 仅当间隙会把格子压到病态（总占用 > 可用宽的一半）时才回落到安全上限。
 * 抽成函数是为了**渲染与测试共用同一份口径** —— 别在两处各算一遍，
 * 否则测试钉的期望值和渲染实际值会悄悄漂开。
 *
 * 为什么 ×2：App 的 gap 是「每键四周内缩」（v40.setPadding + InsetDrawable），
 * 所以相邻两键的可见间隙 = 2 × gap。网格这里用 CSS `gap`（本身就表达"相邻间距"），
 * 故要写成 2 × 配置值，视觉口径才与行区段（用 margin 内缩）一致。
 *
 * ⚠️ 这里**不能**简单地 `min(配置, gridMetrics 的收缩值)`：gridMetrics 的
 * 10% 规则与 5px 上限是为「48 列这种病态网格」防崩塌用的，在小网格上它会把
 * 用户设的间隙吃掉 —— 例如 5 列 numpad 设垂直 16dp 时想要 ~54px，却被压到 10px，
 * 于是"调大了却没变化"，与手机不符（用户会以为设置没生效）。
 * 判据改为「配置值是否真的会让格子退化」：总间隙超过可用尺寸一半时才算病态。 */
FE.gridGaps = function (columns, rows, unit, totalUnits, frame) {
  var m = FE.gridMetrics(columns, rows, unit, totalUnits, frame);
  var app = FE.keyAppearance();
  var wantCol = Math.max(0, FE.kbDp(app.gapHDp, unit) * 2);
  var wantRow = Math.max(0, FE.kbDp(app.gapVDp, unit) * 2);
  var cols = Math.max(1, m.columns), rws = Math.max(1, m.rows);
  var colFits = cols < 2 || wantCol * (cols - 1) <= m.contentW * 0.5;
  var rowFits = rws < 2 || wantRow * (rws - 1) <= m.contentH * 0.5;
  return {
    colGap: colFits ? wantCol : Math.min(wantCol, m.colGap * 2),
    rowGap: rowFits ? wantRow : Math.min(wantRow, m.rowGap * 2),
    metrics: m,
    /* 供注释/测试区分：是否为病态网格（间隙被安全上限压过） */
    colCapped: !colFits, rowCapped: !rowFits
  };
};

function buildGridSection(compiledSection, unit, frame) {
  var el = h('div', { class: 'kb-grid' });
  /* 大网格的关键修复：间距与字号都必须随格子尺寸走。
   * 固定 5px 间距 + 固定 18px 字号在 48 列/15 行时会让格子仅 3.7×9.7px，
   * 字比格子还高（18px vs 9.7px）→ 文字上下重叠、整块预览糊成一团。 */
  var g = FE.gridGaps(compiledSection.columns, compiledSection.rows, unit, compiledSection.totalUnits, frame);
  var m = g.metrics;
  var colGap = g.colGap, rowGap = g.rowGap;
  el.style.boxSizing = 'border-box';
  /* ⚠️ 两条轨道模板都经 FE.gridColTemplate / gridRowTemplate 产出 `minmax(0, …fr)`。
   * 直接用 `Nfr` 会被"折行文字"反向撑大（见两个函数的注释）：这正是用户反馈的
   * 「numpad 预览显示异常」—— 5 行里凡标签折行的那 4 行被撑成 2 倍高，
   * 整块网格溢出容器、压在下方图例上。
   *
   * 行模板还兼作"轨道数 == 行数"的兜底：编译产物里的 rowHeights 已由
   * FE.effectiveRowHeights 保证「长度 == rows 且每项 > 0」或为 null，
   * 模板函数对不合规输入一律回落等分，避免任何路径漏掉校验。 */
  el.style.gridTemplateColumns = FE.gridColTemplate(compiledSection.columns);
  el.style.gridTemplateRows = FE.gridRowTemplate(compiledSection.rowHeights, compiledSection.rows);
  el.style.height = m.contentH + 'px';
  var cellW = m.contentW / m.columns;
  var rowEnds = [0];
  (compiledSection.rowHeights || []).forEach(function (height) { rowEnds.push(rowEnds[rowEnds.length - 1] + height); });
  (compiledSection.keys || []).forEach(function (item) {
    if (!item) return;
    var cspan = Math.max(1, item.columnSpan || 1);
    var rspan = Math.max(1, item.rowSpan || 1);
    var endRow = item.row + rspan;
    var spanHeight = rowEnds[endRow] != null && rowEnds[item.row] != null
      ? (rowEnds[endRow] - rowEnds[item.row]) * frame.perUnit : m.contentH * rspan / m.rows;
    var w = Math.max(0, cellW * cspan - colGap);
    var h = Math.max(0, spanHeight - rowGap);
    var fontCap = g.colCapped || g.rowCapped ? Math.max(1, Math.min(w, h) * 0.8) : Infinity;
    /* 网格里键面尺寸已知（格子宽高 × 跨距）→ 圆角按短边夹住，
     * 与 App 的 clamp(…, min(faceW,faceH)/2) 同口径。 */
    var keyEl = buildKeyEl(item, unit, {
      grow: '', fontCap: fontCap, faceW: w, faceH: h
    });
    keyEl.style.margin = (rowGap / 2) + 'px ' + (colGap / 2) + 'px';
    keyEl.style.gridColumn = (item.column + 1) + ' / span ' + cspan;
    keyEl.style.gridRow = (item.row + 1) + ' / span ' + rspan;
    keyEl.style.flexGrow = '';
    el.appendChild(keyEl);
  });
  return el;
}

/* 把编译产物渲染进容器（预览与将来的导出/对比渲染共用） */
/* #preview-toolbar 的节点引用（见 renderPreview 里的说明：符号面板分支会把它从文档里摘掉） */
var toolbarHostRef = null;

function finishPreviewSurface(host, toolbar) {
  if (FE.applyThemeImages) FE.applyThemeImages(host, toolbar);
  var menu = toolbar && toolbar.querySelector('.kbt-popup');
  if (menu) {
    var room = host.getBoundingClientRect().bottom - toolbar.getBoundingClientRect().bottom;
    if (room > 0) menu.style.maxHeight = Math.floor(room) + 'px';
  }
}

function renderCompiledInto(host, compiled, unit, frame) {
  (compiled.sections || []).forEach(function (sec) {
    if (sec.type === 'rows') host.appendChild(buildRowsSection(sec, unit, frame));
    else if (sec.type === 'grid') host.appendChild(buildGridSection(sec, unit, frame));
  });
}

function renderPreview() {
  if (FE.syncBatchContext) FE.syncBatchContext();
  if (FE.renderBatchTools) FE.renderBatchTools();
  var host = $('preview-kb');
  if (!host) return;
  if(FE.reconcileInspectorSelection)FE.reconcileInspectorSelection();
  if(FE.scheduleInspectorMeasure)FE.scheduleInspectorMeasure();
  /* 外壳（标题 / 键盘状态开关组 / 角标图例 / 布局 pill）先与当前页签对齐。
   * ⚠️ 必须放在**渲染入口**而不是只在 activateTab 里：renderAll / 窗口 resize /
   * details 展开 等路径都会直接调 renderPreview，若只在切页时同步，
   * 这些路径下就会出现「渲染的是符号面板、标题却写布局预览」的错配。幂等，重复调无害。 */
  syncPreviewPanelChrome();
  FE.MODIFIERS.forEach(function (modifier) {
    var lock = $('pt-lock-' + modifier.toLowerCase());
    if (lock) lock.checked = !!(state.status.modifierLocks && state.status.modifierLocks[modifier]);
  });
  /* 键盘上方的工具栏（toolbar-preview.js）：它是 **#preview-kb 的子节点**，
   * 也就是键盘面板的最上面一行（实机里工具栏与键面同底色同宽度，是同一块面板）。
   * ⚠️ clearEl(host) 会把它一起摘掉，所以这里要先取引用、清空后立刻挂回首位，
   * 否则每帧重绘后工具栏就消失了（符号页分支里 renderSymbolPreview 也会清空 host，
   * 那个分支不挂回 —— 符号面板上方本来就没有工具栏）。 */
  /* 节点可能正被上一轮的符号面板分支摘掉（renderSymbolPreview 会 clearEl(host)），
   * 那时 document 里查不到它；用一个模块级引用兜住，切回布局页才挂得回去。 */
  var toolbarHost = $('preview-toolbar') || toolbarHostRef;
  if (toolbarHost) toolbarHostRef = toolbarHost;
  clearEl(host);
  if (toolbarHost && toolbarHost.parentNode !== host) host.appendChild(toolbarHost);
  /* 先清空编译产物：提前返回的分支若留着上一次的结果，
   * renderMeta 的键数统计与后续消费 state.compiled 的逻辑会读到过期数据。 */
  state.compiled = null;
  state.textEditorPreviewFallback = false;
  state.textEditorPreviewFrameUnits = null;
  var textEditorMode = state.layoutName === 'text_editor';
  if (textEditorMode && state.splitMode) {
    /* App 的 text_editor 不走 split 片段，但 ly0 填满父容器；保留网页「横屏」宽度预览。 */
    state.splitMode = false;
    syncPreviewModeControls();
  }
  var symbolMode = state.activeTab === 'tab-symbols' && typeof FE.renderSymbolPreview === 'function';
  host.className = 'kb ' + (state.theme === 'light' ? 'kb-light' : 'kb-dark') +
    (textEditorMode && !symbolMode ? ' kb-text-editor' : '');
  var portraitWidth = host.clientWidth;
  if (portraitWidth > 0) state.portraitW = portraitWidth;
  else if (state.portraitW == null) state.portraitW = 380;
  var unit = state.portraitW / 10;
  if (!symbolMode && (state.splitMode || state.landscapeMode)) host.classList.add('kb-split');
  /* 键盘容器底色（基线 §1.4）：主题给了就用主题的，否则清掉行内背景、
   * 回到 .kb-dark / .kb-light 的 CSS 底色。
   * key_border_enabled 为真 → altKeyboardColor，为假 → 回落 keyboardColor。
   * 未导入主题时 themeKeyboardColor 返回 null → 这里不写内联样式，外观零变化。
   * ⚠️ 写入行内 background 时，.kb-dark/.kb-light 那圈**写死的内描边**
   * （style.css 的 box-shadow: inset ...）会留在主题底色上、多出一圈固定色，
   * 所以由 applyKeyboardCssVars 把 --kb-inset 置成 none（见该函数）。 */
  var kbCss = keyboardBgCss();
  if (kbCss) host.style.background = kbCss;
  else host.style.background = '';

  /* ---- 符号面板预览：切到「符号面板」页签时，把预览区换成符号面板 ----
   * App 端符号面板（`ly`）是**整块替换键盘区域**的横排面板，不是弹层
   * （foxy-render-spec.md §8）。所以这里不是"在键盘上加一层"，而是**改渲染分支**。
   * 只认 state.activeTab —— activateTab 会先切状态再重渲染，故不会有中间态。 */
  if (symbolMode) {
    if (!kbCss) host.style.background = '';
    /* **面板尺寸强制与布局预览相同**（用户明确要求）：
     * 高度取"常规布局的总单位数 × unit × 高度系数"，正是布局预览里各区段高度之和。
     * 这样两边一切换，预览盒子大小完全一致 —— 用户看符号面板时想判断的正是
     * "它在真机那块屏幕上会不会挤"，尺寸若不同就失去意义。
     * ⚠️ 用**常规**布局的 units（不看 splitMode/landscapeMode）：符号面板与
     * 分体无关，宽模式在符号页也不该被继承（本分支的 className 已不含 kb-split）。 */
    var symCompiled = FE.compileLayout(state.profile, state.layoutName, { status: state.status });
    var symFrame = FE.previewGeometry(symCompiled, unit, state.portraitW, false, state.previewHeightPct);
    var symRes = FE.renderSymbolPreview(host, {
      unit: unit,
      units: 1,
      heightK: (symFrame.height + symFrame.bottom) / unit
    });
    /* 符号面板上方**照样有工具栏**（用户口径：实机打开符号面板时工具栏不会消失）。
     * renderSymbolPreview 内部会 clearEl(host)，所以画完要把工具栏节点插回首位并重画一次，
     * 用同一个 unit —— 这样两页签的工具栏宽度/高度/位置完全一致，切换时键盘面板不跳动。
     * 面板高度是 units × unit × HK，和布局预览的区段总高同一口径，所以总高度也一致。 */
    if (toolbarHost) {
      if (host.firstChild !== toolbarHost) host.insertBefore(toolbarHost, host.firstChild || null);
      if (FE.renderPreviewToolbar) FE.renderPreviewToolbar(toolbarHost, unit);
    }
    state.compiled = null;
    if (symRes) {
      renderSymbolPreviewMeta(symRes);
    } else {
      renderMeta();
    }
    finishPreviewSurface(host, toolbarHost);
    return;
  }
  /* 同一套配色变量也挂给编辑区/弹出菜单宿主的祖先，供 .row-block / .gedit-wrap
   * 等面板共用（未导入主题时全部清空 → 各处回落原 CSS 值，零变化）。 */
  applyKeyboardCssVars(host, kbCss);
  [$('layout-sections'), $('popup-keys')].forEach(function (n) {
    applyKeyboardCssVars(n, kbCss);
  });
  if (FE.renderPreviewToolbar && toolbarHost) FE.renderPreviewToolbar(toolbarHost, unit);
  var L = curLayout();
  if (!L) {
    host.appendChild(h('div', { class: 'kb-empty' }, '当前没有布局，请在“布局编辑”中添加。'));
    renderMeta();
    return;
  }
  var width = host.clientWidth || state.portraitW;
  /* 一次性编译：引用解析与手势摘要在编译期完成，渲染只读结果 */
  var previewProfile = FE.editPreviewProfile ? FE.editPreviewProfile() : state.profile;
  var compiled = FE.compileLayout(previewProfile, state.layoutName, {
    split: !textEditorMode && state.splitMode, status: state.status, validation: previewProfile === state.profile ? state.validation : null
  });
  state.compiled = compiled;
  renderPreviewOptionToggles(compiled);
  var normalMetrics = textEditorMode ? textEditorNormalMetrics(previewProfile) : null;
  var bounds = FE.previewGeometry(normalMetrics ? normalMetrics.compiled : compiled, unit, width, state.landscapeMode, state.previewHeightPct);
  var keyArea = h('div', { class: 'kb-key-area', style: { padding: '0 ' + bounds.side + 'px ' + bounds.bottom + 'px' } });
  host.appendChild(keyArea);
  var heightControl = $('pt-height'), heightLabel = $('pt-height-val');
  if (heightControl) {
    heightControl.disabled = bounds.hasHeight;
    heightControl.value = String(Math.round(bounds.percent));
  }
  if (heightLabel) heightLabel.textContent = (Math.round(bounds.percent * 100) / 100) + '%' + (bounds.hasHeight ? '（布局指定）' : '');
  if (textEditorMode) {
    state.compiled = buildTextEditorPreview(keyArea, compiled, unit, bounds, normalMetrics);
  } else {
    renderCompiledInto(keyArea, compiled, unit, bounds);
  }
  if (!state.compiled.sections.length) {
    host.appendChild(h('div', { class: 'kb-empty' },
      state.splitMode ? '分体片段没有区段。' : '布局没有区段。'));
  }
  renderMeta();
  finishPreviewSurface(host, toolbarHost);
  if (FE.refreshInspectorSample) FE.refreshInspectorSample();
}

function renderMeta() {
  var meta = $('preview-meta');
  clearEl(meta);
  var L = curLayout();
  var parts = [];
  if (state.layoutName) {
    var resolvedName = state.compiled ? state.compiled.resolvedName : FE.resolvePreviewLayout(state.profile, state.layoutName, state.status);
    L = state.profile.layouts[resolvedName] || L;
    parts.push(h('b', null, state.layoutName));
    if (resolvedName !== state.layoutName) parts.push(' → 实际渲染 ' + resolvedName + '（方案或状态变体）');
    if (state.splitMode && state.compiled && state.compiled.split) {
      parts.push(h('span', { class: 'st-split' }, ' · 分体 split'));
      var usN = FE.layoutHeightUnits(L, scopeFrom(state.profile), state.status), usS = state.compiled.totalUnits;
      parts.push(' · 高度 ' + (Math.round(usS * 100) / 100) + ' 单位（常规 ' + (Math.round(usN * 100) / 100) + '）');
    } else {
      if (state.splitMode) parts.push(h('span', { class: 'st-warn' }, ' · 没有可用的分体片段，显示常规布局'));
      var metaHeightUnits = (state.layoutName === 'text_editor' && state.textEditorPreviewFrameUnits > 0)
        ? state.textEditorPreviewFrameUnits : (state.compiled ? state.compiled.totalUnits : FE.layoutHeightUnits(L));
      parts.push(' · 高度 ' + (Math.round(metaHeightUnits * 100) / 100) + ' 单位');
      /* 横屏预览：明确写出来，否则用户会以为"怎么键忽然变宽了/是不是切了分体"。
       * 强调**仍是常规布局**，与「分体」复选（会切到 split 片段）区分开。 */
      if (state.landscapeMode) {
        parts.push(h('span', { class: 'st-split' }, ' · 横屏宽屏预览（仍渲染常规布局，未切 split 片段）'));
      }
      if (state.layoutName === 'text_editor') {
        parts.push(h('span', { class: 'st-split' }, state.textEditorPreviewFallback
          ? ' · 文本编辑：结构无效，显示内置编辑行'
          : ' · 文本编辑：上方触控区 + 底部编辑行'));
      }
    }
    /* 键数直接由编译产物统计，避免再遍历一遍原始 sections */
    var keyCount = 0;
    (state.compiled ? state.compiled.sections : []).forEach(function (sec) {
      if (sec.type === 'rows') sec.rows.forEach(function (r) { keyCount += r.keys.length; });
      else if (sec.type === 'grid' && Array.isArray(sec.keys)) keyCount += sec.keys.length;
    });
    parts.push(' · ' + keyCount + ' 键');
  }
  var caption = state.layoutName ? keyCount + ' 键' : '无布局';
  if (state.layoutName && resolvedName !== state.layoutName) caption += ' · ' + resolvedName;
  if (state.splitMode && !(state.compiled && state.compiled.split)) caption += ' · 无分体布局';
  if (state.textEditorPreviewFallback) caption += ' · 使用内置编辑行';
  appendValidationDetails(meta, caption, parts);
}

/* 符号面板预览的状态行（对应 renderMeta 在键盘预览里的位置）。
 * 不显示布局信息 —— 符号面板与布局无关，硬塞布局高度/键数只会误导。
 *
 * ⚠️ 这里同时承载**面板的说明文字**：它刻意画在键盘预览区**之外**
 * （#preview-meta 在 .preview-stage 之后）。理由：键盘区只该呈现"手机的样貌"，
 * 说明文字挤进去既挡观感、又会把面板盒子撑高，破坏「尺寸 = 布局预览尺寸」。
 * 这与键盘预览把「角标说明」放进 .preview-legend（同样在键盘区外）是同一套做法。 */
function renderSymbolPreviewMeta(res) {
  var meta = $('preview-meta');
  if (!meta) return;
  clearEl(meta);
  var kindLabel = FE.symbolKindMeta ? FE.symbolKindMeta(state.symbolKind).label : state.symbolKind;
  var group = res && res.groups[res.selected];
  meta.textContent = kindLabel + (group ? ' · ' + (group.name || '未命名分组') + ' · ' + group.count + ' 项' : ' · 暂无分组');
  /* 符号页没有布局校验，故**不**调 appendValidationDetails
   * （那会把键盘布局的校验问题混进符号预览的状态行）。 */
}

/* defKind → profile 里的定义容器名。校验 issue 与引用索引共用这套名字。 */
var DEF_SECTION = { key: 'keys', action: 'actions', macro: 'macros' };
function defExists(defKind, defName) {
  var sec = DEF_SECTION[defKind];
  if (!sec || typeof defName !== 'string' || !defName) return false;
  var bucket = state.profile && state.profile[sec];
  if (!isPlainObject(bucket)) return false;
  var v = bucket[defName];
  /* ⚠️ 宏的值是**数组**（macros[name] = [step, ...]），按键/动作才是对象。
   * 一律用 isPlainObject 判断会把宏全判成"不存在"，于是宏的问题点不动 —— 别这么写。 */
  if (defKind === 'macro') return Array.isArray(v);
  return isPlainObject(v);
}

/* 该条问题能否定位。三种坐标源：
 *   · 布局坐标（layout / sectionIndex）→ 切布局并选中该键
 *   · 定义坐标（defKind / defName）→ 切到按键定义/动作与宏页并高亮该条目
 *     ⚠️ 按键定义、动作、宏内部的问题**没有**布局坐标，早期只认布局坐标，
 *     于是这些条目在「校验详情」里是不可点的纯文本行（用户报告的缺陷）。 */
function issueLocatable(it) {
  if (!it) return false;
  if (it.defKind && defExists(it.defKind, it.defName)) return true;
  if (it.layout && state.profile && isPlainObject(state.profile.layouts)
    && isPlainObject(state.profile.layouts[it.layout])) return true;
  return it.sectionIndex != null;
}

/* 点击校验条目 → 定位到出错处并**持续高亮**（亮到用户下次点击/按键）。
 * 坐标由 validateProfile 的结构化 issues 提供：
 *   · 定义坐标 → 交给 jumpToDef（按键定义 / 动作与宏页）
 *   · 布局坐标 → 切到对应布局 / 分体片段，选中目标键并滚动到它
 *
 * variant 决定落到布局按键上时的颜色，**默认 'err' 红**（本函数的主要调用方是
 * 校验详情，出错就该是红的）。「使用数」弹窗复用本函数时要显式传 'sel' 黄 ——
 * 那只是"带你到用过它的那个键"，不是出错（见 holdFlash 的注释）。 */
function locateIssue(it, variant) {
  if(state.editorController&&FE.leaveKeyEditor){FE.leaveKeyEditor(function(){locateIssue(it,variant);});return;}
  if (!it) return;
  if (it.defKind && it.defName) { jumpToDef(it.defKind, it.defName, { error: true }); return; }
  if (it.layout && state.profile && isPlainObject(state.profile.layouts) && state.profile.layouts[it.layout]) {
    state.layoutName = it.layout;
  }
  var L = curLayout();
  var wantSplit = !!it.isSplit;
  /* 只在布局确实有 split 片段时切到分体模式，否则会落到空 sections */
  FE.setSplitMode(!!(wantSplit && L && isPlainObject(L.split)));
  if (it.sectionIndex != null) {
    var isGrid = it.group === 'grid' || it.rowIndex == null;
    state.sel = {
      s: it.sectionIndex,
      r: isGrid ? null : it.rowIndex,
      k: it.keyIndex != null ? it.keyIndex : 0
    };
  } else {
    state.sel = null;
  }
  activateTab('tab-layout');
  renderAll();
  scrollToSelection(variant);
}

/* ---------------- 定位后的「持续高亮」 ---------------- *
 * 定位/新建后的高亮**一直亮着，直到用户下一次点击或按键**。
 *
 * 为什么不再用「一次跑完就淡出」的 animation（历史上是 .def-flash / .issue-flash，
 * 1.1–1.2s 就结束）：落点常在长列表里，高亮在用户还没扫到、还没看清跳到哪时就
 * 已经消失了（用户明确要求三处都改成持续）。CSS 动画**表达不了**「持续到用户
 * 操作」——时长写死就无从知道用户何时看到。
 *
 * 同一时刻只保留一处高亮：新的定位先撤掉上一处，否则翻几个列表会亮一排。
 * 释放用 capture 监听 pointerdown/keydown：定位本身是由 click（或按钮上的
 * Enter）触发的，那两个事件都已发生过，所以不会刚亮就被自己解除。 */
var flashHoldState = null;

function releaseFlashHold() {
  var s = flashHoldState;
  if (!s) return;
  flashHoldState = null;
  s.el.classList.remove('flash-hold');
  s.el.classList.remove('flash-hold-err');
  s.el.classList.remove('flash-hold-sel');
  document.removeEventListener('pointerdown', s.onRelease, true);
  document.removeEventListener('keydown', s.onRelease, true);
}

/* variant 决定颜色（`true` 是历史的 err 简写，保持兼容）：
 *   'err' / true → 红色：**出错**的落点（校验详情点过来的，列表条目与布局按键都用它）
 *   'sel'        → 黄色：布局里的按键，但只用于**非出错**的跳转
 *                  （「使用数」弹窗带你到用过它的那个键）
 *   其他/空      → 蓝色：新建条目 / 定义列表里的引用跳转目标
 *
 * ⚠️ 布局按键的颜色**按来源分**，不是一刀切（用户两次要求叠加的结果）：
 *   · 校验出错跳过来 → 红（它是"这里有错"，红才对）
 *   · 「使用数」跳过来 → 黄（它本就带选中黄框，红得突兀）
 * 两者都作用在同一个 `.chip-sel` 上，所以区分只能靠调用方传的 variant，
 * 别在 `scrollToSelection` 里写死一个颜色。 */
function holdFlash(el, variant) {
  releaseFlashHold();
  if (!el || !el.classList) return;
  el.classList.add('flash-hold');
  if (variant === 'sel') el.classList.add('flash-hold-sel');
  else if (variant === 'err' || variant === true) el.classList.add('flash-hold-err');
  var onRelease = function () { releaseFlashHold(); };
  flashHoldState = { el: el, onRelease: onRelease };
  document.addEventListener('pointerdown', onRelease, true);
  document.addEventListener('keydown', onRelease, true);
}
FE.holdFlash = holdFlash;
FE.releaseFlashHold = releaseFlashHold;

/* 滚动到某个定义列表条目并高亮。
 * 用途有二，都以**持续高亮**收尾（亮到用户下次点击/按键）：
 *   · 新建动作/宏/按键定义后 —— 条目追加在列表**末尾**，工具条在卡片顶部，
 *     不滚过去的话用户根本看不到刚建的东西；
 *   · 从「使用数」弹窗或校验详情跳过来 —— 落点在长列表里，闪一下会错过。
 * **不改数据结构**：JSON 键顺序保持插入序，只把视口挪过去（布局文件是喂给
 * Foxy 的，UI 操作不该顺手重排它的键序）。
 * 这是「有意的滚动」，所以先 cancelScrollRestore()，否则 afterChange 排下的那一帧
 * 会把位置拽回原处（与 locateIssue 同样的处理）。 */
function revealDetails(element) {
  for (var parent = element; parent && parent !== document.body; parent = parent.parentNode) {
    if (parent.tagName === 'DETAILS' && !parent.open) parent.open = true;
  }
}
FE.revealDetails = revealDetails;

function scrollToDefItem(name, hostId, opts) {
  var host = $(hostId);
  if (!host) return false;
  var items = host.querySelectorAll('.def-item');
  var target = null;
  for (var i = 0; i < items.length; i++) {
    var nm = items[i].querySelectorAll('.def-name')[0];
    if (nm && nm.textContent === name) { target = items[i]; break; }
  }
  if (!target) return false;
  /* 所在卡片若是收起的，先展开，否则滚过去也看不见 */
  var card = (target.closest && target.closest('details.card')) || null;
  revealDetails(target.parentNode);
  cancelScrollRestore();
  /* dom-stub 不实现 scrollIntoView，测试环境下静默跳过（与 scrollToSelection 一致） */
  if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
  else if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
  if (opts && opts.focus) {
    var focusTarget = target.tagName === 'DETAILS' ? target.querySelector('summary') : target;
    if (focusTarget && focusTarget.focus) focusTarget.focus({preventScroll:true});
  }
  holdFlash(target, !!(opts && opts.error));
  return true;
}
FE.scrollToDefItem = scrollToDefItem;

/* variant 决定高亮颜色（默认 'err' 红：本函数的主要调用方是校验定位）。
 * 「使用数」跳转走 jumpToUsage → 传 'sel' 黄（那不是出错，红光太突兀）。 */
function scrollToSelection(variant) {
  var sel = state.sel;
  if (!sel) return;
  var target = null, i, nodes;
  if (sel.r == null) {
    nodes = document.querySelectorAll('.gedit-cell');
    for (i = 0; i < nodes.length; i++) {
      var gk = nodes[i].__gridKey;
      if (gk && gk.si === sel.s && gk.gi === sel.k) { target = nodes[i]; break; }
    }
  } else {
    nodes = document.querySelectorAll('.chip');
    for (i = 0; i < nodes.length; i++) {
      var cl = nodes[i].__chipLoc;
      if (cl && cl.s === sel.s && cl.r === sel.r && cl.k === sel.k) { target = nodes[i]; break; }
    }
  }
  if (!target) return;
  var card = (target.closest && target.closest('details.card')) || null;
  revealDetails(target.parentNode);
  /* 这是「有意的滚动」：作废 afterChange 里尚未执行的那一帧位置恢复，
   * 否则刚定位到出错按键，又被拽回原来的滚动位置。 */
  cancelScrollRestore();
  /* dom-stub 不实现 scrollIntoView，测试环境下静默跳过 */
  if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
  else if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
  /* 布局里的按键也加持续高亮，颜色**按来源分**（见 holdFlash 的注释）：
   *   · 校验出错跳过来 → 红（'err'）：它是"这里有错"，红才对；
   *   · 「使用数」跳过来 → 黄（'sel'）：那只是带你到用过它的键，
   *     而按键本就被选中、自带黄框，用同色系光晕比红光自然得多。
   * 红会同时改 outline 颜色以压过黄框（CSS 那条 3 个类的规则）；
   * 黄则只需光晕叠在框外圈。点一下后摘掉光晕类 → 按键保持选中黄框。 */
  holdFlash(target, variant === 'sel' ? 'sel' : 'err');
}
FE.locateIssue = locateIssue;
FE.issueLocatable = issueLocatable;

function appendValidationDetails(meta, caption, layoutInfo) {
  var v = state.validation || {};
  var errs = v.errors || [], warns = v.warnings || [];
  var vparts = [];
  if (errs.length) vparts.push(h('span', { class: 'st-error' }, ' ✗ ' + errs.length + ' 个错误'));
  if (warns.length) vparts.push(h('span', { class: 'st-warn' }, ' ⚠ ' + warns.length + ' 个警告'));
  var issues = Array.isArray(v.issues) ? v.issues : null;
  if (!errs.length && !warns.length) vparts.push(h('span', { class: 'st-ok' }, ' ✓ 校验通过'));

  /* 「校验详情」的展开态必须**跨重渲染保持**：点条目跳转走的是
   * locateIssue → renderAll → renderMeta，而 renderMeta 会 clearEl 重建整个
   * meta（含这个 <details>）。不记住展开态的话，用户每点一条错误详情就被收起，
   * 想连着看下一条得重新展开（用户明确要求修掉）。 */
  var det = h('details', { class: 'meta-details', open: state.metaDetailsOpen ? 'open' : null });
  det.addEventListener('toggle', function () { state.metaDetailsOpen = !!det.open; });
  det.appendChild(h('summary', {title:'查看布局尺寸与校验详情'}, caption, ' ·', vparts));
  det.appendChild(h('div', {class:'preview-layout-info'}, layoutInfo));
  var list = h('ul', { class: 'meta-list' });
  if (issues && issues.length) {
    issues.forEach(function (it) {
      var cls = it.level === 'error' ? 'st-error' : 'st-warn';
      var li = h('li', { class: cls });
      if (issueLocatable(it)) {
        li.classList.add('issue-locatable');
        li.setAttribute('role', 'button');
        li.setAttribute('tabindex', '0');
        li.title = '点击定位到 ' + (it.path || '该位置');
        li.addEventListener('click', function () { locateIssue(it); });
        li.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); locateIssue(it); }
        });
      }
      li.appendChild(h('span', { class: 'issue-msg' }, it.message));
      if (it.path) li.appendChild(h('span', { class: 'issue-path', title: it.path }, it.path));
      list.appendChild(li);
    });
  } else {
    /* 回退：老式字符串数组（例如外部传入的校验结果） */
    errs.forEach(function (m) { list.appendChild(h('li', { class: 'st-error' }, m)); });
    warns.forEach(function (m) { list.appendChild(h('li', { class: 'st-warn' }, m)); });
  }
  if (list.firstChild) det.appendChild(list);
  meta.appendChild(det);
}

/* ================================================================
 * 布局编辑 Tab
 * ================================================================ */
function renderLayoutTab() {
  renderLayoutSelect();
  renderLayoutSettings();
  renderSectionsEditor();
  renderLayoutTabsPills();
}

function renderLayoutSelect() {
  var sel = $('layout-select');
  clearEl(sel);
  var names = state.profile ? Object.keys(state.profile.layouts) : [];
  names.forEach(function (n) {
    sel.appendChild(h('option', { value: n }, n));
  });
  if (!names.length) sel.appendChild(h('option', { value: '' }, '（无布局）'));
  sel.value = state.layoutName || '';
  var del = $('layout-del');
  if (del) del.disabled = names.length <= 0;
}

function renderLayoutTabsPills() {
  var host = $('layout-tabs');
  if (!host) return;
  clearEl(host);
  var names = state.profile ? Object.keys(state.profile.layouts) : [];
  function selectLayout(name) {
    function apply() { state.layoutName = name; state.sel = null; renderAll(); }
    if (FE.leaveKeyEditor) FE.leaveKeyEditor(apply); else apply();
  }
  if (names.length > 4) {
    var picker = h('select', {class:'mini-select preview-layout-picker', 'aria-label':'当前预览布局', title:'切换预览布局'});
    names.forEach(function (name) { picker.appendChild(h('option', {value:name}, name)); });
    picker.value = state.layoutName;
    picker.addEventListener('change', function () { var next = picker.value; picker.value = state.layoutName; selectLayout(next); });
    host.appendChild(picker);
    return;
  }
  names.forEach(function (n) {
    host.appendChild(h('button', {
      class: 'pill' + (n === state.layoutName ? ' active' : ''),
      'aria-pressed': n === state.layoutName ? 'true' : 'false',
      onclick: function () { selectLayout(n); }
    }, n));
  });
}

/* 布局内边距覆盖：override 字段名 ↔ 输入框 id（与 FE.LAYOUT_PADDING_FIELDS 一一对应）。
 * 竖屏/横屏各一套左右与底部间距；省略走常规设置回落。 */
var LAYOUT_PADDING_INPUTS = [
  ['sidePaddingDp', 'ls-pad-side'],
  ['sidePaddingLandscapeDp', 'ls-pad-side-landscape'],
  ['bottomPaddingDp', 'ls-pad-bottom'],
  ['bottomPaddingLandscapeDp', 'ls-pad-bottom-landscape']
];

function geometryFragment(layout) {
  return layout && (!state.splitMode ? layout : (isPlainObject(layout.split) ? layout.split : null));
}
function renderLayoutSettings() {
  var L = curLayout();
  var fragment = geometryFragment(L), ov = (fragment && isPlainObject(fragment.override)) ? fragment.override : {};
  var base = (state.splitMode && L && isPlainObject(L.override)) ? L.override : {};
  var scopeLabel = $('ls-geometry-scope');
  if (scopeLabel) scopeLabel.textContent = !state.splitMode ? '编辑常规布局的高度与边距' : (fragment ? '编辑分体片段；空值继承常规布局' : '请先创建分体片段，再编辑它的高度与边距');
  function syncGeometry(field, id, percent) {
    var input = $(id);
    if (!input) return;
    function shown(value) { return percent ? String(Math.round(value * 100)) : String(value); }
    input.disabled = !fragment;
    input.placeholder = base[field] != null ? '继承 ' + shown(base[field]) : '跟随全局';
    if (document.activeElement !== input) input.value = ov[field] != null ? shown(ov[field]) : '';
  }
  syncGeometry('keyboardHeightPercent','ls-height-p',true);
  syncGeometry('keyboardHeightPercentLandscape','ls-height-landscape',true);
  LAYOUT_PADDING_INPUTS.forEach(function (pair) {
    syncGeometry(pair[0],pair[1],false);
  });

  /* 布局变体 */
  var vhost = $('layout-variants');
  clearEl(vhost);
  var variants = (L && Array.isArray(L.variants)) ? L.variants : [];
  variants.forEach(function (v, vi) {
    var target = h('select', { class: 'mini-select' });
    Object.keys(state.profile.layouts).forEach(function (n) {
      target.appendChild(h('option', { value: n, selected: v.layout === n }, n));
    });
    target.onchange = function () {
      mutate(function () { curLayout().variants[vi].layout = target.value; });
    };
    /* 条件用与键变体同一套编辑器（buildConditionEditor），
     * 于是 option / options / 组合条件在布局变体上也能看能改；
     * 组合条件只读保留（改组合请走 JSON）。 */
    var condEd = FE.buildConditionEditor(v && v.when, { onChange: applyWhen });
    /* 条件改变的落点：把编辑器产出的 when 整体写回该变体。
     * 用 onChange 而不是在外层容器上接 change——DOM 桩的事件不冒泡。 */
    function applyWhen() {
      var when = condEd.getWhen();
      mutate(function () {
        var vv = curLayout().variants[vi];
        if (!vv) return;
        if (when) vv.when = when;
        else delete vv.when;
      });
    }
    var row = h('div', { class: 'variant-row' },
      condEd.el,
      h('div', { class: 'form-row form-inline' },
        '→ 使用', target,
        h('button', { class: 'icon-button', title: '删除此变体', onclick: function () { mutate(function () { curLayout().variants.splice(vi, 1); }); } }, '✕')));
    vhost.appendChild(row);
  });
  var addVariant = h('button', {
    class: 'mini-button', onclick: function () {
      mutate(function () {
        var l = curLayout();
        if (!l) return;
        if (!Array.isArray(l.variants)) l.variants = [];
        l.variants.push({ when: { rime: { composing: true } }, layout: Object.keys(state.profile.layouts)[0] || 'default' });
      });
    }
  }, '+ 添加布局变体');
  addVariant.disabled = !L;
  vhost.appendChild(addVariant);
}

/* ---------------- 区段编辑器 ---------------- */
/* 键盘主题类（theme-light/theme-dark）同步到编辑区 host：布局编辑、弹出菜单页、
 * 对话框（openModal 传 dlg 进来）里的 chip 共用同一套跟随规则（见 style.css），
 * 有 chip 的祖先都要打类。pt-theme 即时切换只切类、不重渲染，重渲染路径走各自 render。 */
function editorThemeClass() { return state.theme === 'light' ? 'theme-light' : 'theme-dark'; }
function applyEditorTheme(el) {
  if (!el || !el.classList) return;
  el.classList.remove('theme-dark', 'theme-light');
  el.classList.add(editorThemeClass());
}
function syncEditorTheme(extra) {
  [$( 'layout-sections'), $('popup-keys')].forEach(applyEditorTheme);
  if (extra) applyEditorTheme(extra);
}
function renderSectionsEditor() {
  var host = $('layout-sections');
  /* 重建前记下各网格画布的横向位置，建好后认领回去。**必须在这里做**：
   * 触发重渲染的路径不止一条（拖动 performGridDrop → mutate → afterChange →
   * renderAll；单击按键 → 直接调本函数；撤销/重做 → renderAll），收口在这一处
   * 才能一次覆盖全部，不必逐个调用方去打补丁。 */
  var gridScroll = captureGridScroll();
  clearEl(host);
  /* 布局编辑里可点击编辑的按键（chip / gedit-key）跟随预览键盘配色（state.theme） */
  syncEditorTheme();
  var L = curLayout();
  var hasSplit = !!(L && isPlainObject(L.split));

  /* 模式横幅：常规 / 分体（切换后等一帧重渲染，见分体开关注释） */
  function setSplitMode(v) {
    FE.setSplitMode(v);
    state.sel = null;
    renderAll();
    requestAnimationFrame(function () { renderPreview(); });
  }
  var banner = h('div', { class: 'split-banner' });
  banner.appendChild(h('button', {
    class: 'pill' + (!state.splitMode ? ' active' : ''),
    onclick: function () { setSplitMode(false); }
  }, '常规布局'));
  banner.appendChild(h('button', {
    class: 'pill' + (state.splitMode ? ' active' : '') + (hasSplit ? '' : ' pill-dim'),
    title: '分体键盘（split）片段：由 Foxy 的分体设置选择，不经 switch_layout 切换',
    onclick: function () { setSplitMode(true); }
  }, '分体布局 split'));
  if (state.splitMode && !hasSplit && L) {
    banner.appendChild(h('span', { class: 'status warn' }, '当前布局没有 split 片段'));
    banner.appendChild(h('button', {
      class: 'mini-button primary',
      title: '复制常规区段，并在每行中间插入 foxy.Spacer 占位（含 weight:"auto" 的行除外）',
      onclick: generateSplitFromNormal
    }, '从常规布局生成'));
    banner.appendChild(h('button', {
      class: 'mini-button',
      onclick: function () {
        mutate(function () {
          var l = curLayout();
          if (!l) return;
          l.split = { sections: [{ type: 'rows', rows: [[]] }] };
        });
      }
    }, '空白片段'));
  }
  if (state.splitMode && hasSplit) {
    var editScope = scopeFrom(state.profile);
    var usN = FE.layoutHeightUnits(L, editScope, state.status), usS = FE.layoutHeightUnits(L.split, editScope, state.status);
    banner.appendChild(h('span', {
      class: 'status' + (Math.abs(usN - usS) > 0.01 ? ' warn' : '')
    }, '高度 ' + (Math.round(usS * 100) / 100) + ' / 常规 ' + (Math.round(usN * 100) / 100) + ' 单位'));
    banner.appendChild(h('button', {
      class: 'mini-button',
      title: '用常规区段重新生成分体片段（覆盖现有分体内容）',
      onclick: generateSplitFromNormal
    }, '重新生成'));
    banner.appendChild(h('button', {
      class: 'mini-button danger',
      onclick: async function () {
        var ok = await FE.uiConfirm('删除分体片段？（可用撤销恢复）', { title: '删除分体片段', danger: true });
        if (!ok) return;
        mutate(function () { delete curLayout().split; });
      }
    }, '删除分体片段'));
  }
  host.appendChild(banner);

  if (state.splitMode && !hasSplit) {
    host.appendChild(h('div', { class: 'status' },
      'Foxy 不会自动拆分行；分体片段需要显式编写（用 foxy.Spacer 或权重留出中间空隙）。',
      h('div', null, '可「从常规布局生成」后，再把按键在两侧之间移动调整。')));
    restoreGridScroll(gridScroll);   /* 提前返回也要还原（此处通常无网格，留作一致） */
    return;
  }

  var sections = curSections();
  /* 一次性编译当前编辑片段：键的引用解析与手势摘要在编译期完成，
   * chip / 网格单元格只读结果（原来每渲染一个 chip 就 evalPlacement 一次）。 */
  var compiled = FE.compileSections(sections, state.status).sections;
  sections.forEach(function (s, si) {
    var csec = compiled[si];
    if (!isPlainObject(s) || !csec || csec.invalid) { host.appendChild(sectionCardBroken(si)); return; }
    if (s.type === 'rows') host.appendChild(rowsSectionCard(s, si, csec));
    else if (s.type === 'grid') host.appendChild(gridSectionCard(s, si, csec));
    else host.appendChild(sectionCardBroken(si));
  });
  host.appendChild(h('div', { class: 'toolbar' },
    h('button', { onclick: function () { addSection('rows'); } }, '+ 行区段'),
    h('button', { onclick: function () { addSection('grid'); } }, '+ 网格区段')
  ));
  /* 全部区段建好后一次性认领横向位置。放在最后：此刻节点已 append、
   * 浏览器能算出 scrollWidth，设 scrollLeft 才不会被夹到 0。 */
  restoreGridScroll(gridScroll);
}

/* 从常规区段生成分体片段：每行中间插入 foxy.Spacer（weight 2），
 * 含 weight:"auto" 的行（如空格行）与过短的行保持原样 */
function generateSplitFromNormal() {
  FE.setSplitMode(true);
  mutate(function () {
    var L = curLayout();
    if (!L) return;
    var normal = Array.isArray(L.sections) ? deepClone(L.sections) : [];
    normal.forEach(function (s) {
      if (!isPlainObject(s) || s.type !== 'rows' || !Array.isArray(s.rows)) return;
      s.rows = s.rows.map(function (r) {
        var isObj = isPlainObject(r);
        var keys = isObj ? (Array.isArray(r.keys) ? r.keys : []) : (Array.isArray(r) ? r : []);
        var hasAuto = keys.some(function (k) { return isPlainObject(k) && k.weight === 'auto'; });
        if (keys.length < 4 || hasAuto) return r;
        var mid = Math.ceil(keys.length / 2);
        var nr = keys.slice(0, mid)
          .concat([{ ref: 'foxy.Spacer', weight: 2 }])
          .concat(keys.slice(mid));
        if (isObj) {
          r.keys = nr;
          if (typeof r.totalWeight === 'number') r.totalWeight += 2;
          return r;
        }
        return nr;
      });
    });
    L.split = { sections: normal };
    state.splitMode = true;
  });
}
FE.generateSplitFromNormal = generateSplitFromNormal;

function sectionCardBroken(si) {
  return h('details', { class: 'card section-card', open: true },
    h('summary', null, '区段 ' + (si + 1) + '（结构无效）'),
    h('button', {
      class: 'danger', onclick: function () {
        mutate(function () { curSections().splice(si, 1); });
      }
    }, '删除此区段'));
}

function sectionHeader(si, label) {
  return h('div', { class: 'section-head' },
    h('span', { class: 'section-title' }, label),
    h('span', { class: 'section-tools' },
      h('button', { class: 'icon-button', title: '上移', onclick: function () { moveSection(si, -1); } }, '↑'),
      h('button', { class: 'icon-button', title: '下移', onclick: function () { moveSection(si, 1); } }, '↓'),
      h('button', { class: 'icon-button danger', title: '删除区段', onclick: function () { mutate(function () { curSections().splice(si, 1); }); } }, '🗑')
    ));
}

function moveSection(si, delta) {
  var arr = curSections();
  var nj = si + delta;
  if (nj < 0 || nj >= arr.length) return;
  mutate(function () {
    var tmp = arr[si];
    arr[si] = arr[nj];
    arr[nj] = tmp;
  });
}

function addSection(type) {
  mutate(function () {
    var arr = ensureCurSections();
    if (!arr) return;
    if (type === 'rows') arr.push({ type: 'rows', rows: [[]] });
    else arr.push({ type: 'grid', columns: 4, rows: 3, keys: [] });
  });
}

/* ---- 行区段卡片 ---- */
function rowsSectionCard(section, si, csec) {
  var card = h('details', { class: 'card section-card', open: true });
  card.appendChild(h('summary', null, '区段 ' + (si + 1) + ' · 行'));
  var body = h('div', { class: 'section-body' });
  body.appendChild(sectionHeader(si, '行区段'));
  var rows = section.rows;
  if (!Array.isArray(rows)) {
    body.appendChild(h('div', { class: 'status warn' }, 'rows 不是数组'));
    card.appendChild(body);
    return card;
  }
  rows.forEach(function (r, ri) {
    body.appendChild(rowEditor(section, si, ri, csec.rows[ri]));
  });
  body.appendChild(h('div', { class: 'toolbar' },
    h('button', {
      class: 'mini-button', onclick: function () {
        mutate(function () { section.rows.push([]); });
      }
    }, '+ 添加行')
  ));
  card.appendChild(body);
  return card;
}

function rowEditor(section, si, ri, crow) {
  var rows = section.rows;
  var raw = rows[ri];
  var isObj = isPlainObject(raw);
  /* 编译产物提供每个键项的解析结果；缺失时回退为就地编译（例如结构正在被编辑） */
  var items = (crow && crow.keys) || null;

  function getKeys() {
    var r = section.rows[ri];
    if (isPlainObject(r)) {
      if (!Array.isArray(r.keys)) r.keys = [];
      return r.keys;
    }
    /* 转为对象行 */
    var obj = { keys: Array.isArray(r) ? r : [] };
    section.rows[ri] = obj;
    return obj.keys;
  }
  function setRowProp(prop, value) {
    mutate(function () {
      var ks = getKeys();
      var r = section.rows[ri];
      if (value === '' || value == null) delete r[prop];
      else r[prop] = value;
    });
  }

  var head = h('div', { class: 'row-head' },
    h('span', { class: 'row-title' }, '行 ' + (ri + 1) + (isObj ? '' : '（数组）')),
    h('label', { class: 'mini-label' }, '宽度',
      numInput(isObj && raw.width != null ? raw.width : '', function (v) { setRowProp('width', v === '' ? null : parseFloat(v)); }, '0–1，如 0.9')),
    h('label', { class: 'mini-label' }, '高度',
      numInput(isObj && raw.height != null ? raw.height : '', function (v) { setRowProp('height', v === '' ? null : parseFloat(v)); }, '单位，默认 5/行数')),
    h('label', { class: 'mini-label' }, '总权重',
      numInput(isObj && raw.totalWeight != null ? raw.totalWeight : '', function (v) { setRowProp('totalWeight', v === '' ? null : parseFloat(v)); }, 'weight:auto 时必填')),
    h('span', { class: 'section-tools' },
      h('button', { class: 'mini-button', title: '在下方插入此行的副本', onclick: function () { if(FE.duplicateRow)FE.duplicateRow(si,ri); } }, '复制整行'),
      h('button', { class: 'icon-button', title: '上移行', onclick: function () { moveRow(si, ri, -1); } }, '↑'),
      h('button', { class: 'icon-button', title: '下移行', onclick: function () { moveRow(si, ri, 1); } }, '↓'),
      h('button', { class: 'icon-button danger', title: '删除行', onclick: function () { mutate(function () { section.rows.splice(ri, 1); }); } }, '✕')
    )
  );

  var chipBox = h('div', { class: 'chip-box' });
  chipBox.__boxLoc = { s: si, r: ri };   /* 供指针拖动识别“落到该行末尾” */
  (items || []).forEach(function (item) {
    if (!item) return;
    chipBox.appendChild(keyChip(item));
  });
  chipBox.appendChild(h('button', {
    class: 'chip chip-add',
    onclick: function () {
      addKeyToRow(si, ri);
    }
  }, '+ 键'));

  return h('div', { class: 'row-block' }, head, chipBox);
}

function getRowKeys(section, ri) {
  var r = section.rows[ri];
  if (isPlainObject(r)) {
    if (!Array.isArray(r.keys)) r.keys = [];
    return r.keys;
  }
  var obj = { keys: Array.isArray(r) ? r : [] };
  section.rows[ri] = obj;
  return obj.keys;
}

function numInput(value, oninput, title) {
  var inp = h('input', { type: 'number', step: 'any', class: 'mini-input', title: title || '' });
  inp.value = value != null && value !== '' ? String(value) : '';
  inp.addEventListener('change', function () { oninput(inp.value); });
  return inp;
}

function moveRow(si, ri, delta) {
  var section = curSections()[si];
  if (!section) return;
  var nj = ri + delta;
  if (nj < 0 || nj >= section.rows.length) return;
  mutate(function () {
    var tmp = section.rows[ri];
    section.rows[ri] = section.rows[nj];
    section.rows[nj] = tmp;
  });
}

/* ================================================================
 * 指针拖动（鼠标 + 触屏统一）
 * ----------------------------------------------------------------
 * 原生 HTML5 拖放（draggable + dragstart/drop）在移动端触摸时根本不触发，
 * 导致手机上无法拖动按键排序。这里改用 Pointer Events 统一实现，PC 与手机
 * 行为一致：按住并移动超过阈值即进入拖动，松手落到目标位置；未超过阈值则
 * 视为普通点击（打开编辑对话框）。
 * ================================================================ */
var lastPointerDragEnd = 0;
function pointerDragSuppressClick() { return (Date.now() - lastPointerDragEnd) < 250; }

function findAncestor(node, test) {
  while (node && node.nodeType === 1) {
    if (test(node)) return node;
    node = node.parentNode;
  }
  return null;
}

function elemFromPoint(x, y) {
  return (typeof document.elementFromPoint === 'function') ? document.elementFromPoint(x, y) : null;
}

function clearAllDropMarks() {
  ['.chip.drop-before', '.chip-box.drop-target', '.gedit-drop'].forEach(function (sel) {
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) {
      list[i].classList.remove('drop-before', 'drop-target', 'gedit-drop');
    }
  });
}

function buildDragGhost(el, x, y) {
  if (typeof el.cloneNode !== 'function') return null;
  var g = el.cloneNode(true);
  g.classList.add('drag-ghost');
  g.classList.remove('dragging', 'chip-sel', 'gedit-drop');
  g.style.position = 'fixed';
  g.style.left = x + 'px';
  g.style.top = y + 'px';
  g.style.margin = '0';
  g.style.width = (el.offsetWidth || 56) + 'px';
  g.style.height = (el.offsetHeight || 44) + 'px';
  g.style.pointerEvents = 'none';
  g.style.zIndex = '99999';
  g.style.opacity = '0.92';
  g.style.transform = 'translate(-50%, -50%)';
  if (document.body) document.body.appendChild(g);
  return g;
}
function moveDragGhost(g, x, y) {
  if (!g) return;
  g.style.left = x + 'px';
  g.style.top = y + 'px';
}

/* 通用指针拖动绑定。opts:
 *   dropTarget(x,y) → { el, markClass, ... } | null   命中目标（用于高亮与落点）
 *   onDrop(target)                                     松手时执行实际数据变更
 *   onStart()                                          进入拖动时（可选） */
function attachPointerDrag(el, opts) {
  var handle = h('span', {class:'drag-handle','aria-hidden':'true',title:'拖动排列'}, '⠿');
  el.appendChild(handle);
  el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', function (e) {
    if (state.batchMode || e.ctrlKey || e.metaKey) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'touch' && e.target !== handle) return;
    var startX = e.clientX, startY = e.clientY, pid = e.pointerId;
    var started = false, ghost = null;
    function onMove(ev) {
      if (ev.pointerId !== pid) return;
      if (!started) {
        if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 6) return;
        started = true;
        el.classList.add('dragging');
        ghost = buildDragGhost(el, ev.clientX, ev.clientY);
        try { el.setPointerCapture(pid); } catch (err) {}
        if (opts.onStart) opts.onStart();
      }
      if (ev.cancelable) ev.preventDefault();
      moveDragGhost(ghost, ev.clientX, ev.clientY);
      clearAllDropMarks();
      var t = opts.dropTarget(ev.clientX, ev.clientY);
      if (t && t.el && t.markClass) t.el.classList.add(t.markClass);
      if (opts.preview) opts.preview(t);
    }
    function onUp(ev) {
      if (ev.pointerId !== pid) return;
      var wasDragging = started;
      var t = started ? opts.dropTarget(ev.clientX, ev.clientY) : null;
      finish();
      if (wasDragging) { lastPointerDragEnd = Date.now(); opts.onDrop(t); }
    }
    function onCancel(ev) {
      if (ev.pointerId !== pid) return;
      finish();
    }
    function finish() {
      if (opts.preview) opts.preview(null);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onCancel, true);
      el.classList.remove('dragging');
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      clearAllDropMarks();
      try { el.releasePointerCapture(pid); } catch (err) {}
    }
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onCancel, true);
  });
}

/* 行 chip 落点解析：命中另一个 chip → 插入其前；命中行容器空白 → 追加到该行末尾。
 * 仅允许同一区段内移动（跨行自由排布，覆盖“删除再添加”的旧流程）。 */
function chipDropTarget(x, y, si) {
  var from = elemFromPoint(x, y);
  if (!from) return null;
  var chip = findAncestor(from, function (n) { return n.__chipLoc != null; });
  if (chip && chip.__chipLoc.s === si) {
    return { kind: 'before', loc: chip.__chipLoc, el: chip, markClass: 'drop-before' };
  }
  var box = findAncestor(from, function (n) { return n.__boxLoc != null; });
  if (box && box.__boxLoc.s === si) {
    return { kind: 'end', loc: box.__boxLoc, el: box, markClass: 'drop-target' };
  }
  return null;
}

function performChipDrop(from, target) {
  if (!target) return;
  if (target.kind === 'before') {
    var to = target.loc;
    if (to.s === from.s && to.r === from.r && to.k === from.k) return;
    mutate(function () {
      var section = curSections()[from.s];
      var src = getRowKeys(section, from.r);
      var item = src.splice(from.k, 1)[0];
      if (item === undefined) return;
      var dst = getRowKeys(section, to.r);
      var idx = (from.r === to.r && from.k < to.k) ? to.k - 1 : to.k;
      idx = clamp(idx, 0, dst.length);
      dst.splice(idx, 0, item);
      state.sel = { s: from.s, r: to.r, k: idx };
    });
  } else if (target.kind === 'end') {
    var to2 = target.loc;
    mutate(function () {
      var section = curSections()[from.s];
      var src = getRowKeys(section, from.r);
      var item = src.splice(from.k, 1)[0];
      if (item === undefined) return;
      var dst = getRowKeys(section, to2.r);
      dst.push(item);
      state.sel = { s: from.s, r: to2.r, k: dst.length - 1 };
    });
  }
}

/* 网格按键落点解析：命中空格 → 移动坐标；命中另一按键 → 交换坐标。 */
function gridDropTarget(x, y, si) {
  var from = elemFromPoint(x, y);
  if (!from) return null;
  var keyCell = findAncestor(from, function (n) { return n.__gridKey != null; });
  if (keyCell && keyCell.__gridKey.si === si) {
    return { kind: 'swap', gi: keyCell.__gridKey.gi, el: keyCell, markClass: 'gedit-drop' };
  }
  var empty = findAncestor(from, function (n) { return n.__gridEmpty != null; });
  if (empty && empty.__gridEmpty.si === si) {
    return { kind: 'move', x: empty.__gridEmpty.x, y: empty.__gridEmpty.y, el: empty, markClass: 'gedit-drop' };
  }
  return null;
}

function performGridDrop(si, gi, target) {
  if (!target) return;
  var plan = FE.planGridDrop ? FE.planGridDrop(curSections()[si], gi, target) : {ok:true,changed:true};
  if (!plan.ok) { if (plan.reason) setOpStatus(plan.reason, 'warn'); return; }
  if (!plan.changed) return;
  mutate(function () {
    var section = curSections()[si];
    if (!isPlainObject(section) || !Array.isArray(section.keys)) return;
    var k = section.keys[gi];
    if (!isPlainObject(k)) return;
    if (target.kind === 'move') {
      if (k.column == null && k.col != null) { delete k.column; k.col = target.x; }
      else { k.column = target.x; delete k.col; }
      k.row = target.y;
      state.sel = { s: si, r: null, k: gi };
    } else if (target.kind === 'swap') {
      var other = section.keys[target.gi];
      if (!isPlainObject(other) || other === k) return;
      var otherColAlias = other.column == null && other.col != null;
       var keyColAlias = k.column == null && k.col != null;
       var tc = Number.isInteger(other.column) ? other.column : other.col;
       var tr = other.row;
       var kc = Number.isInteger(k.column) ? k.column : k.col;
       var kr = k.row;
       if (otherColAlias) { delete other.column; other.col = kc; }
       else { other.column = kc; delete other.col; }
       other.row = kr;
       if (keyColAlias) { delete k.column; k.col = tc; }
       else { k.column = tc; delete k.col; }
       k.row = tr;


      state.sel = { s: si, r: null, k: gi };
    }
  });
}

/* ---- 按键 chip（吃编译产物，不再自行解析引用） ----
 * 颜色语义与预览同款：先按主题/keyType 定基础色（CSS 类），再把该键 colors
 * 覆盖以行内样式套上（applyKeyColors）。行内样式优先级高于类，所以有覆盖的
 * 键显示自定义色、无覆盖的键跟随主题——与预览 .kb-key 的叠加顺序一致。 */
function applyEditorKeyColors(el, item) {
  if (!el || !item || !item.eff) return;
  applyKeyColors(el, item.eff, false, state.status);
}
function keyChip(item) {
  var placement = item.placement;
  var loc = { s: item.s, r: item.r, k: item.k };
  var label = item.label || (item.icon ? '⚙' : '？');
  var chip = h('div', {
    class: 'chip' + (item.keyType === 'FUNCTION' || item.keyType === 'ACTION' ? ' chip-fn' : '') +
      (isSel(loc.s, loc.r, loc.k) ? ' chip-sel' : '') +
      (item.isBroken ? ' chip-broken' : ''),
    title: itemTooltip(item, state.status.shift),
    onclick: function (e) {
      if (pointerDragSuppressClick()) return;   /* 刚拖动完，不当作点击 */
      if (FE.handleBatchKeyClick && FE.handleBatchKeyClick({layoutName:state.layoutName,split:state.splitMode,location:loc},e)) return;
      if (FE.openStructureKeyDialog) FE.openStructureKeyDialog({mode:'placement',location:loc});
      else if (FE.openKeyDialog) FE.openKeyDialog({mode:'placement',placement:placement,location:loc});
    }
  });
  applyEditorKeyColors(chip, item);
  if (FE.markBatchKey) FE.markBatchKey(chip, {layoutName:state.layoutName,split:state.splitMode,location:loc});
  chip.__chipLoc = { s: loc.s, r: loc.r, k: loc.k };
  chip.appendChild(h('span', { class: 'chip-label' }, String(label).slice(0, 6)));
  chip.appendChild(h('span', { class: 'chip-sub' }, placement && placement.ref ? placement.ref : '内联'));
  var badges = [];
  if (isPlainObject(placement) && placement.weight != null) badges.push('w:' + placement.weight);
  if (isPlainObject(placement) && isPlainObject(placement.override) && Object.keys(placement.override).length) badges.push('OV');
  if (isPlainObject(placement) && placement.height != null) badges.push('h:' + placement.height);
  if (badges.length) chip.appendChild(h('span', { class: 'chip-badges' }, badges.join(' ')));
  attachPointerDrag(chip, {
    dropTarget: function (x, y) { return chipDropTarget(x, y, loc.s); },
    onDrop: function (target) { performChipDrop({ s: loc.s, r: loc.r, k: loc.k }, target); }
  });
  return chip;
}

function addKeyToRow(si, ri) {
  if (!FE.openKeyPicker) return;
  FE.openKeyPicker({
    title: '向行 ' + (ri + 1) + ' 添加按键',
    allowInline: true,
    onPick: function (name, inline) {
      mutate(function () {
        var section = curSections()[si];
        var keys = getRowKeys(section, ri);
        if (inline) keys.push({});
        else keys.push({ ref: name });
        state.sel = { s: si, r: ri, k: keys.length - 1 };
      });
      if (inline && FE.openKeyDialog) {
        var section = curSections()[si];
        var keys2 = getRowKeys(section, ri);
        FE.openKeyDialog({ mode: 'placement', placement: keys2[keys2.length - 1], location: { s: si, r: ri, k: keys2.length - 1 } });
      }
    }
  });
}

/* ---- 网格区段卡片 ---- */
function gridSectionCard(section, si, csec) {
  var card = h('details', { class: 'card section-card', open: true });
  card.appendChild(h('summary', null, '区段 ' + (si + 1) + ' · 网格'));
  var body = h('div', { class: 'section-body' });
  body.appendChild(sectionHeader(si, '网格区段'));

  var dims = FE.gridDims(section);
  var ctrls = h('div', { class: 'form-row form-inline' },
    h('label', { class: 'mini-label' }, '列',
      numInput(dims.columns, function (v) {
        mutate(function () {
          var n = parseInt(v, 10);
          if (!Number.isInteger(n) || n < 1) return;
          section.columns = n;
        });
      })),
    h('label', { class: 'mini-label' }, '行',
      numInput(dims.rows, function (v) {
        mutate(function () {
          var n = parseInt(v, 10);
          if (!Number.isInteger(n) || n < 1) return;
          section.rows = n;
        });
      })),
    h('label', { class: 'mini-label' }, '行高(单位,逗号分隔)',
      (function () {
        var inp = h('input', { type: 'text', class: 'mini-input wide', placeholder: '默认均分（总5单位）' });
        inp.value = Array.isArray(section.rowHeights) ? section.rowHeights.join(',') : '';
        inp.addEventListener('change', function () {
          mutate(function () {
            if (inp.value.trim() === '') delete section.rowHeights;
            else {
              var arr = inp.value.split(',').map(function (x) { return parseFloat(x.trim()); }).filter(function (x) { return isFinite(x) && x > 0; });
              if (arr.length) section.rowHeights = arr;
            }
          });
        });
        return inp;
      })())
  );
  body.appendChild(ctrls);
  body.appendChild(gridEditor(section, si, csec));
  card.appendChild(body);
  return card;
}

/* 网格横向滚动条 —— 「拖动排序」与「横向查看」必须各有入口，不能共用同一个触摸面。
 *
 * 背景：`.gedit-key` 上的 `touch-action: none` 是 attachPointerDrag 的前提
 * （AGENT.md §4.4 锁定「不要改回 HTML5 拖放」，位移阈值 6px 也依赖它接管指针），
 * 所以「在键上横滑」永远是拖动排序、绝不会滚动网格。对 `cc_grid_4` 这类
 * 48×15 全由跨距键铺满的网格（194 键 / **0 个空格**），整块画布就没有任何
 * 可起手的横向滚动面 —— 右侧的键在窄屏上根本够不到。
 *
 * 修法不是去动 touch-action（那会破坏拖动），而是给网格配一条**独立**滚动条：
 * 滑块只管横向移动，键只管拖动排序。轨道/滑块尺寸交给 FE.gridScrollMetrics
 * 纯函数算（DOM 桩量不到真实尺寸，靠它才能断言）；量不到时它返回
 * scrollable:false，滚动条自动隐藏，小网格外观不受影响。 */
function gridScrollbar(wrap) {
  var track = h('div', { class: 'gedit-scrollbar' });
  var thumb = h('div', { class: 'gedit-thumb' });
  track.appendChild(thumb);

  /* 量当前几何。**可滚动性只看画布（wrap）**，不看轨道自己 ——
   * 滚动条一旦隐藏（display:none），它的 clientWidth 恒为 0，若拿它当判据
   * 就成了「隐藏 → 判定不可滚动 → 永远保持隐藏」的死锁：切到别的标签页再
   * 切回来，滚动条再也出不来（实测过）。判据只用画布尺寸就不会自锁。 */
  function measure() {
    var viewW = wrap.clientWidth || 0;
    /* scrollWidth 在量不到时可能是 undefined（DOM 桩就没有这个属性），
     * 先归一成 0，否则下面的减法会算出 NaN。 */
    var contentW = wrap.scrollWidth || 0;
    if (!(viewW > 0) || contentW <= viewW + 1) {
      return { maxScroll: Math.max(0, contentW - viewW), thumbW: 0, usable: 0, scrollable: false };
    }
    /* 量轨道宽之前必须先让它显形：隐藏时量到的是 0，滑块会算成 0 宽 */
    track.hidden = false;
    return FE.gridScrollMetrics(viewW, contentW, track.clientWidth);
  }

  /* 画布滚动位置 → 滑块位置。用 translateX 而非 left：只走合成层，
   * 拖动过程中不引起重排。 */
  function sync() {
    var m = measure();
    if (!m.scrollable) { track.hidden = true; return; }
    thumb.style.width = m.thumbW + 'px';
    var ratio = m.maxScroll > 0 ? (wrap.scrollLeft / m.maxScroll) : 0;
    thumb.style.transform = 'translateX(' + (ratio * m.usable) + 'px)';
  }

  /* 拖滑块。换算用**按下那一刻**的 m 固定住，拖动才是线性的；
   * sync() 只负责把结果画出来。 */
  thumb.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var m = measure();
    if (!m.scrollable) return;
    if (e.cancelable) e.preventDefault();
    var pid = e.pointerId, startX = e.clientX, startLeft = wrap.scrollLeft;
    /* 捕获指针：手指/鼠标移出滑块甚至移出轨道时仍能继续拖动。
     * 与 attachPointerDrag 同样的写法（失败可忽略，document 上的捕获监听已能兜底）。 */
    try { thumb.setPointerCapture(pid); } catch (err) {}
    function onMove(ev) {
      if (ev.pointerId !== pid) return;
      if (ev.cancelable) ev.preventDefault();
      wrap.scrollLeft = startLeft + (m.usable > 0 ? (ev.clientX - startX) / m.usable : 0) * m.maxScroll;
      sync();
    }
    function onUp(ev) {
      if (ev.pointerId !== pid) return;
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onUp, true);
      try { thumb.releasePointerCapture(pid); } catch (err) {}
    }
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onUp, true);
  });

  /* 点轨道空白：把滑块中心挪到点击处（原生滚动条的习惯行为）。
   * 点滑块本身是拖动，交给上面的 pointerdown。 */
  track.addEventListener('click', function (e) {
    if (e.target === thumb) return;
    var m = measure();
    if (!m.scrollable) return;
    var r = track.getBoundingClientRect ? track.getBoundingClientRect() : null;
    if (!r) return;
    var x = e.clientX - r.left - m.thumbW / 2;
    var ratio = Math.min(1, Math.max(0, m.usable > 0 ? x / m.usable : 0));
    wrap.scrollLeft = ratio * m.maxScroll;
    sync();
  });

  /* 画布自身滚动（触摸板横滚、程序化滚动）也要带动滑块 */
  wrap.addEventListener('scroll', sync, { passive: true });
  /* 程序化设 scrollLeft 不保证派发 scroll（DOM 桩就不会），
   * 所以把 sync 挂到画布上，让「恢复滚动位置」的代码能显式对齐滑块。 */
  wrap.__gridSync = sync;

  /* 窗口缩放、卡片展开/折叠都会改变可视宽，滑块长度必须跟着重算 */
  if (typeof ResizeObserver === 'function') {
    var ro = new ResizeObserver(function () { sync(); });
    ro.observe(wrap);
    ro.observe(track);
  }
  /* 首帧同步要等布局完成（此刻元素刚建好、还没量到宽度） */
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync);
  else sync();

  return track;
}

function gridEditor(section, si, csec) {
  var dims = FE.gridDims(section);
  var cols = dims.columns, rws = dims.rows;
  var wrap = h('div', { class: 'gedit-wrap' });
  /* 标上区段号：重渲染会换掉整个节点，横向滚动位置靠它认领回来
   * （见 captureGridScroll / restoreGridScroll）。 */
  wrap.__gridSec = si;
  var grid = h('div', { class: 'gedit' });
  grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(34px, 1fr))';

  /* 单元格 → 按键索引 */
  var cellMap = {};
  var keysArr = Array.isArray(section.keys) ? section.keys : [];
  keysArr.forEach(function (k, gi) {
    if (!isPlainObject(k)) return;
    var c = Number.isInteger(k.column) ? k.column : (Number.isInteger(k.col) ? k.col : 0);
    var r = Number.isInteger(k.row) ? k.row : 0;
    var cs = k.columnSpan != null ? k.columnSpan : (k.colSpan != null ? k.colSpan : 1);
    var rs = k.rowSpan != null ? k.rowSpan : 1;
    for (var y = r; y < r + rs; y++) {
      for (var x = c; x < c + cs; x++) {
        if (y >= 0 && y < rws && x >= 0 && x < cols) cellMap[x + ',' + y] = { gi: gi, start: (x === c && y === r) };
      }
    }
  });

  /* 渲染护栏只统计**真正会生成 DOM 的单元格**（按键起点 + 未被跨距键覆盖的空格），
   * 不再按网格序号截断。旧写法是 `ry * cols + cx >= 400`:48×15 = 720 格里跨距键
   * 覆盖了 526 格,实际只需 194 个节点,却被砍掉 58 个按键(大跨距键盘在编辑器里
   * 根本编辑不到)。现在的阈值远高于任何正常布局,只拦病态输入(如 columns: 10000)。
   * 运行时可调:FE.MAX_GRID_CELLS */
  var cap = FE.MAX_GRID_CELLS;
  var rendered = 0, skipped = 0;
  for (var ry = 0; ry < rws; ry++) {
    for (var cx = 0; cx < cols; cx++) {
      var cellInfo = cellMap[cx + ',' + ry];
      /* 被跨距按键覆盖的格子:跨距键本身已占满该区域(占位格会与其重叠
       * 并因 DOM 靠后而绘制在上层,把键的下半/右半遮住),不再单独渲染。
       * 它不生成节点,也就不该占渲染额度。 */
      if (cellInfo && !cellInfo.start) continue;
      if (rendered >= cap) { skipped++; continue; }
      rendered++;
      (function (x, y, info) {
        var place = { gridColumn: String(x + 1), gridRow: String(y + 1) };
        if (info) {
          var item = csec.keys[info.gi];
          if (!item) return;
          var cs = item.columnSpan;
          var rs = item.rowSpan;
          if (cs > 1) place.gridColumn = (x + 1) + ' / span ' + cs;
          if (rs > 1) place.gridRow = (y + 1) + ' / span ' + rs;
          var cell = h('div', {
            class: 'gedit-cell gedit-key' + (isSel(si, null, info.gi) ? ' chip-sel' : '') + (item.isBroken ? ' chip-broken' : ''),
            title: itemTooltip(item, state.status.shift),
            style: place
          });
          cell.style.zIndex = '1';
          applyEditorKeyColors(cell, item);
          var label = item.label || (item.icon ? '⚙' : '？');
          cell.appendChild(h('span', { class: 'gedit-label' }, String(label).slice(0, 4)));
          cell.appendChild(h('span', { class: 'gedit-sub' }, item.ref || '内联'));
          if (cs > 1 || rs > 1) cell.appendChild(h('span', { class: 'gedit-span' }, cs + '×' + rs));
          cell.__gridKey = { si: si, gi: info.gi };
          (function (gi) {
            if (FE.markBatchKey) FE.markBatchKey(cell, {layoutName:state.layoutName,split:state.splitMode,location:{s:si,r:null,k:gi}});
            cell.addEventListener('click', function (e) {
              if (pointerDragSuppressClick()) return;   /* 刚拖动完，不当作点击 */
              if (FE.handleBatchKeyClick && FE.handleBatchKeyClick({layoutName:state.layoutName,split:state.splitMode,location:{s:si,r:null,k:gi}},e)) return;
              if (FE.openStructureKeyDialog) FE.openStructureKeyDialog({mode:'placement',location:{s:si,r:null,k:gi},grid:true});
              else if (FE.openKeyDialog) FE.openKeyDialog({mode:'placement',placement:keysArr[gi],location:{s:si,r:null,k:gi},grid:true});
            });
            attachPointerDrag(cell, {
              dropTarget: function (px, py) { return gridDropTarget(px, py, si); },
              preview: function(target) { if(FE.previewGridDrop)FE.previewGridDrop(si,gi,target); },
              onDrop: function (target) { performGridDrop(si, gi, target); }
            });
          })(info.gi);
          grid.appendChild(cell);
        } else {
          var emptyCell = h('div', {
            class: 'gedit-cell gedit-empty',
            style: place,
            title: '在 (' + x + ',' + y + ') 添加按键',
            onclick: function () {
              if (!FE.openKeyPicker) return;
              FE.openKeyPicker({
                title: '在网格 (' + x + ',' + y + ') 放置按键',
                allowInline: true,
                onPick: function (name, inline) {
                  mutate(function () {
                    if (!Array.isArray(section.keys)) section.keys = [];
                    var entry = inline ? { column: x, row: y } : { column: x, row: y, ref: name };
                    section.keys.push(entry);
                    state.sel = { s: si, r: null, k: section.keys.length - 1 };
                  });
                  if (inline && FE.openKeyDialog) {
                    FE.openKeyDialog({ mode: 'placement', placement: section.keys[section.keys.length - 1], location: { s: si, r: null, k: section.keys.length - 1 }, grid: true });
                  }
                }
              });
            }
          }, '+');
          emptyCell.__gridEmpty = { si: si, x: x, y: y };
          grid.appendChild(emptyCell);
        }
      })(cx, ry, cellInfo);
    }
  }
  wrap.appendChild(grid);
  /* 只在**真的被护栏截掉**时提示，且说清是节点数而不是网格面积。
   * 普通大网格（如 48×15 全靠跨距键撑开）不再误报。 */
  if (skipped > 0) {
    wrap.appendChild(h('div', { class: 'status warn' },
      '网格过大（' + cols + '×' + rws + '，' + (rendered + skipped) + ' 个可编辑格），' +
      '已渲染前 ' + rendered + ' 格，其余 ' + skipped + ' 格未渲染'));
  }
  /* 滚动条放在 wrap **外面**：wrap 自己会横向滚动，放里面就跟着内容一起滚走了。
   * 于是外面套一层 host，竖排 = 「可滚画布 + 固定滚动条」。 */
  var host = h('div', { class: 'gedit-host' });
  host.appendChild(wrap);
  host.appendChild(gridScrollbar(wrap));
  return host;
}

/* ================================================================
 * 按键定义 Tab
 * ================================================================ */
/* 搜索过滤：空串视为全部通过。matcher 返回该条目的可搜索文本（名称 + 引用/内容摘要），
 * 调用方负责把它拼全。过滤只做字符串比较，被匹配的子集才去 evalPlacement，
 * 所以边输入边过滤不会卡（200+ 条目也只是几百次字符串比较）。 */
function defFilterValue(inputId) {
  var el = $(inputId);
  return (el && el.value || '').trim().toLowerCase();
}
function defMatch(names, filter, matcher) {
  if (!filter) return names;
  return names.filter(function (n) { return String(matcher(n) || '').toLowerCase().indexOf(filter) >= 0; });
}
/* 过滤生效时在列表顶部显示「匹配 N / 总数 项」，让用户知道确实筛过 */
function appendMatchHint(host, shown, total, filter, what) {
  if (!filter) return;
  host.appendChild(h('div', { class: 'def-match-hint' },
    shown ? ('匹配 ' + shown + ' / ' + total + ' 项 · 关键字「' + filter + '」')
      : ('没有匹配的' + what + '（共 ' + total + ' 项）')));
}

/* ---------------- 搜索框接线（按键定义 / 动作 / 宏 / 弹出菜单 共用） ----------------
 * 输入时即时过滤（input 事件），右侧按钮再补一次显式触发 —— 手机输入法有时
 * 不派发 input，按钮保证一定能筛。空串时等价于「显示全部」。
 * clearId：框内右侧的 ✕ 清空按钮，**只在框里有字时可见**（空框上留个 ✕ 是干扰）。
 * 清空后主动重渲染并让输入框重新获得焦点 —— 用户点 ✕ 的意图是「重新输入」，
 * 焦点跑掉的话还得再点一次输入框。
 *
 * 放在模块作用域是为了让 popup-editor.js 也能复用（弹出菜单页要与其三页同构）；
 * 各写一份必然漂移。 */
var searchClearSyncers = [];
function wireSearch(inputId, btnId, render, clearId) {
  var inp = $(inputId), btn = $(btnId), clr = clearId ? $(clearId) : null;
  function syncClear() { if (clr) clr.hidden = !(inp && inp.value); }
  if (inp) inp.addEventListener('input', function () { syncClear(); render(); });
  if (inp) inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { stopEv(e); render(); }
  });
  if (btn) btn.addEventListener('click', function (e) { stopEv(e); render(); });
  if (clr && inp) clr.addEventListener('click', function (e) {
    stopEv(e);
    inp.value = '';
    syncClear();
    render();
    if (inp.focus) inp.focus();
  });
  syncClear();
  searchClearSyncers.push({ inputId: inputId, sync: syncClear });
}
FE.wireSearch = wireSearch;

/* 程序化改了某个搜索框的值之后（如 jumpToDef 清空过滤）要把 ✕ 的显隐对上 ——
 * 直接写 input.value 不会派发 input 事件，同步函数就永远不会跑。 */
function syncSearchClear(inputId) {
  searchClearSyncers.forEach(function (s) { if (s.inputId === inputId) s.sync(); });
}
FE.syncSearchClear = syncSearchClear;

function renderKeysTab() {
  var host = $('keys-list');
  if (!host) return;
  clearEl(host);
  var filter = defFilterValue('keys-filter');
  var keys = state.profile && isPlainObject(state.profile.keys) ? state.profile.keys : {};
  var all = Object.keys(keys);
  var names = defMatch(all, filter, function (n) {
    var kd = keys[n];
    return n + ' ' + (isPlainObject(kd) && typeof kd.ref === 'string' ? kd.ref : '');
  });
  appendMatchHint(host, names.length, all.length, filter, '按键定义');
  if (!names.length) {
    if (!filter) {
      host.appendChild(h('div', { class: 'status' }, '尚无按键定义。布局中的内联按键不会出现在这里。'));
    }
    return;
  }
  /* 引用索引只走一遍：条目多时（真实布局包 200+ 按键定义）
   * 逐个条目全量扫描会明显卡顿，见 buildRefIndex 的注释。 */
  var refIdx = currentRefIndex();

  names.forEach(function (n) {
    var kd = keys[n];
    if (!isPlainObject(kd)) return;
    var ev = FE.evalPlacement({ ref: n }, NEUTRAL_STATUS);
    var eff = ev.eff;
    var badges = [];
    if (kd.ref) badges.push('ref: ' + kd.ref);
    var gestures = [];
    if (eff.tap != null || kd.tap != null) gestures.push('点击');
    if (kd.swipe || eff.swipe) gestures.push('滑动' + Object.keys(isPlainObject(kd.swipe) ? kd.swipe : {}).length);
    if (kd.longPress) gestures.push('长按');
    if (kd.hold) gestures.push('按住');
    if (kd.doubleTap) gestures.push('双击');
    if (kd.drag != null || (eff && eff.drag != null)) gestures.push('拖动');
    var label = rawLabelOf(eff, NEUTRAL_STATUS) || (eff.icon ? '图标 ' + eff.icon : '');
    var used = usageOf(refIdx, 'key', n);

    function openEditor() {
      if (FE.openKeyInspector) FE.openKeyInspector({mode:'definition',name:n,fromDefinitionList:true});
      else if (FE.openKeyDialog) FE.openKeyDialog({mode:'definition',name:n});
    }
    /* 整行可点即进入编辑（与「动作与宏」一致的交互）——**不再单设「编辑」按钮**。
     * · 点击落在行内按钮（使用/删除）上时不触发 → clickedInteractive 排除；
     * · 键盘可达性：行自身 tabindex="0"，回车/空格打开。
     *   刻意**不加** role="button"：行内含有按钮，role=button 中嵌套交互元素是非法 ARIA；
     *   只要 tabindex + keydown 就能聚焦与触发，同时避开该问题。 */
    var row = h('div', {
      class: 'def-item def-row-click',
      title: '点击编辑这个按键定义',
      tabindex: '0',
      onclick: function (e) { if (!clickedInteractive(e, row)) openEditor(); },
      onkeydown: function (e) {
        /* 焦点落在行内按钮上时不要代劳，否则一次回车会同时触发按钮与整行 */
        if (e.target !== row) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          stopEv(e);
          openEditor();
        }
      }
    },
      h('div', { class: 'def-main' },
        h('code', { class: 'def-name' }, n),
        h('span', { class: 'def-label' }, label),
        h('span', { class: 'def-badges' }, [eff.keyType || '', badges.join(' '), gestures.join('·')].filter(Boolean).join(' · '))
      ),
      h('div', { class: 'def-tools' },
        h('button', {
          type: 'button', class: 'mini-button def-usage-btn',
          dataset: { usageKind: 'key', usageName: n },
          title: '查看被谁引用、以及它引用了哪些动作与宏',
          onclick: function (e) {
            stopEv(e);
            /* 点击时重算：列表不一定刚重建过，保证弹窗内容最新。
             * 同时给出「引用」一节：按键定义常以 tap:"my.action" / {macro:"m"}
             * 指向「动作与宏」页的条目，那些以前在界面上完全看不到。 */
            showUsageDialog('按键定义 “' + n + '” 的使用情况',
              usageOf(currentRefIndex(), 'key', n),
              outgoingRefsOf(state.profile, 'key', n));
          }
        }, '使用 ' + used.count),
        h('button', {
          type: 'button', class: 'danger mini-button',
          onclick: async function (e) {
            stopEv(e);
            var u = usageOf(currentRefIndex(), 'key', n);
            var msg = '删除按键定义 “' + n + '”？';
            if (u.count) msg += '\n它正被 ' + u.count + ' 处引用，删除后这些引用将无法解析。';
            var ok = await FE.uiConfirm(msg, { title: '删除按键定义', danger: true, okLabel: '删除' });
            if (ok) mutate(function () { delete state.profile.keys[n]; });
          }
        }, '删除')
      )
    );
    host.appendChild(row);
  });
}



/* ================================================================
 * 自定义图标列表（顶层 icons）
 * 键的 icon 除四个内置名外还能是这里的名字，所以这张表与「按键定义」并列放在同一页。
 * 表里每行：预览 + 名字 + 载荷摘要 + 编辑/改名/删除。
 * ================================================================ */
function renderIconsList() {
  var host = $('icons-list');
  if (!host) return;
  clearEl(host);
  var map = (state.profile && isPlainObject(state.profile.icons)) ? state.profile.icons : {};
  var names = Object.keys(map).sort();
  if (!names.length) {
    host.appendChild(h('div', { class: 'status' },
      '尚无自定义图标。键的 icon 可以是内置的 backspace / shift / enter / return，' +
      '也可以是这里的名字，或者直接写 svg:/xml: 载荷。'));
    return;
  }
  var refIdx = currentRefIndex();
  names.forEach(function (n) {
    var payload = String(map[n] == null ? '' : map[n]);
    var markup = FE.iconMarkupFromPayload(payload);
    var used = refIdx && refIdx.icons ? (refIdx.icons[n] || []) : [];
    var iconBox = h('span', { class: 'kb-icon-wrap icon-list-preview' });
    if (markup) iconBox.innerHTML = markup;
    else iconBox.textContent = '?';

    function openEditor() {
      if (!FE.openIconDialog) return;
      FE.openIconDialog({
        name: n, payload: payload, taken: map,
        onChange: function (newName, newPayload) {
          mutate(function () {
            var ic = state.profile.icons || (state.profile.icons = {});
            /* 改名：先删旧键再写新键，保持插入顺序稳定（对象键序在导出里会重排，故顺序不重要，
             * 但删+写能让「改名」在撤销栈里是一次可回退的整体改动）。 */
            if (newName !== n) delete ic[n];
            ic[newName] = newPayload;
          });
        }
      });
    }
    host.appendChild(h('div', {
      class: 'def-item def-row-click',
      title: '点击编辑这个自定义图标',
      tabindex: '0',
      onclick: function (e) { if (!clickedInteractive(e, this)) openEditor(); },
      onkeydown: function (e) {
        if (e.target !== this) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { stopEv(e); openEditor(); }
      }
    },
      h('div', { class: 'def-main' },
        iconBox,
        h('code', { class: 'def-name' }, n),
        h('span', { class: 'def-badges' },
          payload.length > 48 ? payload.slice(0, 48) + '…' : payload)),
      h('div', { class: 'def-tools' },
        h('button', {
          type: 'button', class: 'mini-button def-usage-btn',
          title: '查看哪些按键用了这个图标',
          onclick: function (e) {
            stopEv(e);
            /* 两个方向都给出：谁用了这个图标（按名字引用），载荷本身是什么 */
            showUsageDialog('自定义图标 “' + n + '” 的使用情况',
              { count: used.length, items: used },
              null);
          }
        }, '使用 ' + used.length),
        h('button', {
          type: 'button', class: 'danger mini-button',
          onclick: async function (e) {
            stopEv(e);
            var msg = '删除自定义图标 “' + n + '”？';
            if (used.length) msg += '\n它正被 ' + used.length + ' 处引用，删除后这些按键将不再显示图标。';
            var okDel = await FE.uiConfirm(msg, { title: '删除自定义图标', danger: true, okLabel: '删除' });
            if (okDel) mutate(function () { delete state.profile.icons[n]; });
          }
        }, '删除'))));
  });
}
FE.renderIconsList = renderIconsList;

/* ================================================================
 * 使用情况对话框（网页内建弹窗；可点击条目跳转到引用处）
 * ================================================================ */
/* 使用情况弹窗，两个方向都列：
 *   1. **被谁引用**（usage，来自 buildRefIndex）—— 谁用到它；
 *   2. **引用了谁**（outgoing，来自 outgoingRefsOf）—— 它用到了哪些动作/宏。
 * 第二条是用户要求补的：按键定义的 `tap: "my.action"` / `{macro:"m"}` 这类
 * 引用以前在界面上完全看不到，只能自己翻 JSON。
 * outgoing 不传（undefined）时不渲染第二节，兼容旧调用。 */
function showUsageDialog(title, usage, outgoing) {
  /* openModal 来自 key-dialog.js（本文件之后加载）；用户点击时才调用，届时已就绪 */
  if (typeof FE.openModal !== 'function') return null;
  var modal = FE.openModal({ title: title, wide: true });
  /* 两节都在时各自矮一点，免得弹窗总高超过屏幕 */
  var hasOut = Array.isArray(outgoing);
  var listCls = 'usage-list' + (hasOut ? ' usage-list-compact' : '');

  modal.body.appendChild(h('div', { class: 'usage-summary' },
    usage.count ? ('共被引用 ' + usage.count + ' 处') : '没有被任何地方引用'));

  if (!usage.count) {
    modal.body.appendChild(h('div', { class: 'status' },
      '当前配置里找不到对它的引用。删掉它不会影响现有布局。'));
  } else {
    modal.body.appendChild(h('div', { class: 'dialog-hint' },
      usage.items.some(function (i) { return i.loc; })
        ? '点击带「跳转」的条目会切到对应的布局或定义并选中它。'
        : '这些引用都没有可跳转的位置。'));
    var list = h('div', { class: listCls });
    usage.items.forEach(function (it) {
      if (!it.loc) {
        list.appendChild(h('div', { class: 'usage-item' }, it.label));
        return;
      }
      list.appendChild(h('button', {
        type: 'button', class: 'usage-item usage-jump',
        title: usageJumpHint(it.loc),
        onclick: function (e) {
          if (e && e.preventDefault) e.preventDefault();
          modal.close();
          jumpToUsage(it.loc);
        }
      }, it.label, h('span', { class: 'usage-jump-mark' }, '跳转 ↗')));
    });
    modal.body.appendChild(list);
  }

  /* ---- 第二节：它自己引用了哪些动作 / 宏 ---- */
  if (hasOut) {
    modal.body.appendChild(h('div', { class: 'usage-section-title' },
      '引用（它用到的动作与宏）'));
    if (!outgoing.length) {
      modal.body.appendChild(h('div', { class: 'status' },
        '它没有引用「动作与宏」页里的条目。'));
    } else {
      modal.body.appendChild(h('div', { class: 'dialog-hint' },
        '点击条目会切到「动作与宏」页并选中它。'));
      var olist = h('div', { class: listCls });
      outgoing.forEach(function (o) {
        var label = (o.kind === 'macro' ? '宏 “' : '动作 “') + o.name + '”';
        var where = o.where ? h('span', { class: 'usage-where' }, o.where) : null;
        /* 引用可能悬空（目标已被删）—— 此时不给跳转按钮，明确标出来，
         * 否则点了没反应会被当成 bug。校验详情里也有对应的报错条目。 */
        if (!defExists(o.kind, o.name)) {
          olist.appendChild(h('div', { class: 'usage-item' }, label, where,
            h('span', { class: 'usage-missing' }, '不存在')));
          return;
        }
        olist.appendChild(h('button', {
          type: 'button', class: 'usage-item usage-jump',
          title: usageJumpHint({ defKind: o.kind, defName: o.name }),
          onclick: function (e) {
            if (e && e.preventDefault) e.preventDefault();
            modal.close();
            jumpToDef(o.kind, o.name);
          }
        }, label, where, h('span', { class: 'usage-jump-mark' }, '跳转 ↗')));
      });
      modal.body.appendChild(olist);
    }
  }

  modal.toolbar.appendChild(h('button', {
    type: 'button', class: 'mini-button primary',
    onclick: function () { modal.close(); }
  }, '关闭'));
  return modal;
}
FE.showUsageDialog = showUsageDialog;

/* 「跳转」条目的悬停提示。三种坐标各有去处，别再统一写成「跳转到布局」——
 * 定义内部的引用会跳到定义列表，说成布局会误导。 */
function usageJumpHint(loc) {
  if (!loc) return '';
  if (loc.popupKey) return '跳转到弹出菜单页的该键';
  if (loc.defKind) {
    var t = { key: '按键定义', action: '动作', macro: '宏' }[loc.defKind] || '定义';
    return '跳转到' + t + ' “' + loc.defName + '”';
  }
  return '跳转到该布局的对应按键';
}

/* 跳到某条定义：切到对应标签页、展开（动作/宏默认折叠）并滚动高亮。
 * 定义坐标来自 buildRefIndex 的 defKind/defName，或校验 issue 的 defKind/defName。
 * opts.error 为真时高亮用红色（来自校验详情的「有问题」），否则蓝色。 */
function jumpToDef(kind, name, opts) {
  if (typeof name !== 'string' || !name) return;
  /* 清掉该页的搜索过滤：目标条目若被筛掉就不在 DOM 里，scrollToDefItem 会静默失败，
   * 用户看到的是「点了没反应」。清空过滤再渲染，保证一定滚得到。
   * ⚠️ 直接写 input.value **不会**派发 input 事件，所以 ✕ 清空按钮的显隐会停在
   * 旧状态（框已空却还挂着一个 ✕）—— 必须显式 syncSearchClear。 */
  var filterId = kind === 'macro' ? 'macros-filter' : (kind === 'action' ? 'actions-filter' : 'keys-filter');
  var fi = $(filterId);
  if (fi && fi.value) { fi.value = ''; syncSearchClear(filterId); }
  var flashOpts = { error: !!(opts && opts.error) };
  if (kind === 'action' || kind === 'macro') {
    /* 动作/宏默认折叠；先写展开集，重渲染后该条目直接是展开态 */
    ensureOpenSet(kind === 'macro' ? 'openMacros' : 'openActions')[name] = true;
    activateTab('tab-actions');
    renderAll();
    scrollToDefItem(name, kind === 'macro' ? 'macros-list' : 'actions-list', flashOpts);
    return;
  }
  activateTab('tab-keys');
  renderAll();
  scrollToDefItem(name, 'keys-list', flashOpts);
}
FE.jumpToDef = jumpToDef;

/* 跳到某个引用处：布局坐标交给 locateIssue（自带切布局/选中/滚动），
 * 弹出菜单交给它自己的编辑器（切到弹出菜单页并选中该键），
 * 定义坐标交给 jumpToDef（切页 + 展开 + 滚动）。
 *
 * 传 'sel' 让落到布局按键上的高亮是**黄色**：这是"带你到用过它的那个键"，
 * 不是出错，与校验详情跳过来的红色区分开（用户明确要求）。 */
function jumpToUsage(loc) {
  if (!loc) return;
  if (loc.popupKey) {
    if (FE.jumpToPopupEditor) FE.jumpToPopupEditor(loc.popupKey);
    return;
  }
  if (loc.defKind) { jumpToDef(loc.defKind, loc.defName); return; }
  locateIssue({
    layout: loc.layout, isSplit: loc.isSplit,
    sectionIndex: loc.sectionIndex, rowIndex: loc.rowIndex,
    keyIndex: loc.keyIndex, group: loc.group
  }, 'sel');
}
FE.jumpToUsage = jumpToUsage;

/* 事件小工具：整行可点击时，行内按钮不能被连带触发 */
function stopEv(e) {
  if (!e) return;
  if (e.preventDefault) e.preventDefault();
  if (e.stopPropagation) e.stopPropagation();
}

/* 就地刷新「使用 N」按钮上的数字。
 * 场景：静默写回（改某个动作/宏的内容）可能让**别的**名字的引用数变化，
 * 例如「把动作 X 改成引用动作 Y」→ Y 的使用数应 +1。
 * 这里不重建列表（重建会打断正在操作的控件、丢焦点），只改按钮文字。
 * 索引先作废再重算——mutate 多为就地改属性，缓存的对象引用不会变。 */
function refreshUsageLabels() {
  invalidateRefIndex();
  var idx = currentRefIndex();
  ['keys-list', 'actions-list', 'macros-list'].forEach(function (hostId) {
    var host = $(hostId);
    if (!host) return;
    host.querySelectorAll('.def-usage-btn').forEach(function (btn) {
      /* 读 dataset 而非 getAttribute：h() 的 dataset 选项走 Object.assign(el.dataset,…)，
       * 真实浏览器里它等价于写 data-* 属性，但 DOM 桩的 dataset 是普通对象、
       * 不反射成属性 —— 两处都读 dataset 才在浏览器与测试里行为一致。 */
      var kind = btn.dataset && btn.dataset.usageKind;
      var name = btn.dataset && btn.dataset.usageName;
      if (!kind || !name) return;
      btn.textContent = '使用 ' + usageOf(idx, kind, name).count;
    });
  });
}
FE.refreshUsageLabels = refreshUsageLabels;
/* 该事件的落点是否在交互控件上（按钮/输入等）——是则不应当作"点了整行"。
 * 真实浏览器里 click 会冒泡到行容器，故必须判断；DOM 桩不冒泡、恒为 false。 */
function clickedInteractive(e, root) {
  var n = e && e.target;
  while (n && n !== root) {
    var t = n.tagName;
    if (t === 'BUTTON' || t === 'A' || t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return true;
    n = n.parentNode;
  }
  return false;
}

/* ================================================================
 * 动作与宏 Tab
 * ================================================================ */
function renderActionsTab() {
  renderActionsList();
  renderMacrosList();
}
/* 跨文件调用（macro-editor.js 就绪后要补一次渲染，见该模块末尾） */
FE.renderActionsTab = renderActionsTab;

/* 「动作与宏」页的图形化编辑：控件改动静默写回。
 * 关键：**不能**调 afterChange()/renderAll() —— 那会重建整个列表，
 * 正在操作的下拉框会被销毁、选择丢失。这里只压历史 + 重校验 + 刷新 JSON 文本，
 * 卡片上的徽标由调用方就地更新。结构性改动（增删/换形状）才走 mutate()。 */
function commitActionEdits() {
  state.validation = FE.validateProfile(state.profile);
  /* 引用结构可能变了（如把动作改成引用另一个动作），「使用 N」数字要跟着更新。
   * 这里只改按钮文字、不重建列表——重建会打断正在操作的控件。
   * 只监听 change（非 input），所以每次用户操作最多多走一遍扫描，可接受。 */
  refreshUsageLabels();
  autosave();
  renderJsonTab();
  updateUndoButtons();
}

/* 值没变就不压历史，避免「只是重渲染一下」也留一个撤销点 */
function commitIfChanged(getCurrent, next) {
  if (JSON.stringify(next) === JSON.stringify(getCurrent)) return false;
  pushHistory();
  return true;
}

/* 展开状态集合（state.openActions / state.openMacros）：默认空 = 全部折叠 */
function ensureOpenSet(key) {
  if (!isPlainObject(state[key])) state[key] = {};
  return state[key];
}

/* 「动作与宏」的条目外壳：默认折叠，只展开 openSet 里记着的名字。
 *
 * 为什么用 <details> 而不自己管显隐：原生语义自带键盘可达性与「摘要即定位信息」，
 * 且展开/收起是浏览器行为、**不需要重渲染** —— 重渲染会重建内部编辑器，
 * 正在填的字段会丢。这里只额外用 toggle 事件把展开状态同步回 state，
 * 以便后续任何重渲染（增删、撤销、导入）都能保持用户当前的展开视图。
 *
 * ⚠️ **懒建（性能关键）**：编辑器由 opts.build(body) 在**首次展开时**才构建，
 * 收起时销毁。早期版本在渲染时就把每条目的编辑器都建好（折叠只是视觉收起），
 * 实测 29 动作 + 41 宏会让 DOM 从 ~1.4K 涨到 **~47.5K 节点**
 * （光 <option> 就 1.8 万个：每个「按键 key」内联编辑器都含 143 项的键码下拉），
 * 且每次 renderAll 都要重建这一整棵树 —— 打开页面就白烧 CPU。
 * **不要**改回「折叠也预先建好」。
 *
 * 新条目默认展开：由调用方在创建后主动写 openSet[name] = true。 */
function collapsibleDefItem(name, badge, openSet, opts) {
  opts = opts || {};
  var isOpen = !!openSet[name];
  var det = h('details', {
    class: 'def-item col def-gui def-collapsible' + (opts.extraClass ? ' ' + opts.extraClass : ''),
    open: isOpen ? 'open' : null
  });
  var built = false;

  /* 仅在需要时构建正文（编辑器），并按需销毁，避免长期占据大量节点 */
  function buildBody() {
    if (built) return;
    built = true;
    if (typeof opts.build === 'function') opts.build(det);
  }
  function dropBody() {
    if (!built) return;
    built = false;
    /* 只删正文，保留 <summary>（摘要行始终在） */
    while (det.children.length > 1) det.removeChild(det.lastChild);
  }

  det.addEventListener('toggle', function () {
    if (det.open) {
      openSet[name] = true;
      buildBody();
    } else {
      delete openSet[name];
      dropBody();
    }
  });

  /* 使用数按钮：与按键定义页同款，点开内建弹窗列出被哪些布局使用、可跳转。
   * opts.usage 由调用方传入（复用同一份 refIdx，避免每个条目重扫配置）。
   * 挂 def-usage-btn 与 data-* ：静默写回后由 refreshUsageLabels() 就地更新数字
   * （改某个动作可能影响别的名字的计数，但整列表重渲染会打断正在操作的控件）。 */
  var tools = h('span', { class: 'def-tools' });
  if (opts.usage) {
    /* 默认按「动作 / 宏」的引用索引给按钮。弹出菜单页会传
     * usageKind:null + onUsage —— 它的「被引用」是「哪些布局用了这个 popupKey」，
     * 数据源不是 refIndex；usageKind 为 null 时不挂 data-*，
     * refreshUsageLabels() 因此不会拿引用索引去覆写它的数字。 */
    var kind = opts.usageKind === undefined
      ? (opts.section === 'macros' ? 'macro' : 'action')
      : opts.usageKind;
    var onUsage = opts.onUsage || function () {
      /* 点击时重算：静默写回只更新按钮文字，弹窗内容要保证是最新的。
       * 动作没有外向引用（结构上没有指他字段），故只给宏传 outgoing。 */
      var fresh = usageOf(currentRefIndex(), kind, name);
      showUsageDialog((kind === 'macro' ? '宏 “' : '动作 “') + name + '” 的使用情况',
        fresh, kind === 'macro' ? outgoingRefsOf(state.profile, 'macro', name) : undefined);
    };
    tools.appendChild(h('button', {
      type: 'button', class: 'mini-button def-usage-btn',
      dataset: kind ? { usageKind: kind, usageName: name } : null,
      title: opts.usageTitle
        || (kind === 'macro' ? '查看被谁引用、以及它引用了哪些动作' : '查看它被谁引用'),
      onclick: function (e) {
        stopEv(e);   /* 在 <summary> 内：不阻止会连带展开/收起 */
        onUsage();
      }
    }, '使用 ' + opts.usage.count));
  }
  tools.appendChild(h('button', {
    type: 'button', class: 'danger mini-button',
    onclick: async function (e) {
      /* 删除按钮在 <summary> 内：必须阻止默认行为，否则点删除会连带展开/收起 */
      stopEv(e);
      /* 弹出菜单页传 onDelete：它的数据在 popupProfile 而非 state.profile[section] */
      if (typeof opts.onDelete === 'function') { await opts.onDelete(); return; }
      var ok = await FE.uiConfirm(opts.confirmDelete, { title: '删除确认', danger: true, okLabel: '删除' });
      if (!ok) return;
      /* 实时读取：撤销 / 导入会整块替换 profile，闭包快照不能当事实来源 */
      var live = isPlainObject(state.profile[opts.section]) ? state.profile[opts.section] : {};
      mutate(function () {
        delete live[name];
        delete openSet[name];
      });
    }
  }, '删除'));

  det.appendChild(h('summary', {
    class: 'def-summary',
    /* 悬停提示：与按键定义页的「点击编辑…」对齐（那边整行可点=进编辑，
     * 这边整行可点=展开/收起配置，提示要说清点下去会发生什么）。 */
    title: opts.summaryTitle || ((det.open ? '收起' : '展开') + '并配置「' + name + '」')
  },
    h('span', { class: 'def-summary-caret', 'aria-hidden': 'true' }, '▸'),
    h('code', { class: 'def-name' }, name),
    badge,
    tools));

  /* 渲染时就处于展开态（如刚新建、或上次就是展开的）：立即构建 */
  if (isOpen) buildBody();
  return det;
}

function renderActionsList() {
  var host = $('actions-list');
  if (!host) return;
  clearEl(host);
  var actions = state.profile && isPlainObject(state.profile.actions) ? state.profile.actions : {};
  var all = Object.keys(actions);
  /* 过滤文本 = 名字 + 动作内容摘要，所以「搜 select_all」或「搜 按键」都能命中 */
  var filter = defFilterValue('actions-filter');
  var names = defMatch(all, filter, function (n) {
    return n + ' ' + FE.actionDisplay(actions[n]);
  });

  /* buildActionDefEditor 来自 macro-editor.js，它排在 app.js 之后加载，
   * 而 boot() 在 app.js 加载时就跑过一次 —— 首次渲染时可能还没就绪。
   * 那时给出占位，加载完成后由 macro-editor.js 触发重渲染。 */
  if (typeof FE.buildActionDefEditor !== 'function') {
    if (all.length) host.appendChild(h('div', { class: 'status' }, '正在载入图形化编辑器…'));
    return;
  }

  appendMatchHint(host, names.length, all.length, filter, '动作');
  if (!names.length) {
    if (!filter) {
      host.appendChild(h('div', { class: 'status' },
        '尚无动作定义。动作是可复用的单个动作，可被按键以字符串形式引用，如 "tap": "my.action"。'));
    }
    return;
  }

  /* 默认全部折叠：条目多了才能一眼扫过去、快速定位。
   * 展开状态记在 state.openActions 里，重渲染后保持用户当前的视图。 */
  var openSet = ensureOpenSet('openActions');
  /* 使用数复用同一份引用索引（同 renderKeysTab，别逐条重扫配置） */
  var refIdx = currentRefIndex();

  names.forEach(function (n) {
    var badge = h('span', { class: 'def-badges' }, FE.actionDisplay(actions[n]));
    var item = collapsibleDefItem(n, badge, openSet, {
      section: 'actions',
      confirmDelete: '删除动作 “' + n + '”？引用它的地方会变成未解析引用。',
      usage: usageOf(refIdx, 'action', n),
      build: function (body) {
        var ed = FE.buildActionDefEditor(n, actions[n], {
          commit: function (spec) {
            if (!isPlainObject(spec)) return;
            /* 从 state.profile 取实时值：撤销 / 导入会整块替换 profile，
             * 闭包里的 actions 只是渲染那一刻的快照，不能当作事实来源。 */
            var live = isPlainObject(state.profile.actions) ? state.profile.actions : (state.profile.actions = {});
            if (!commitIfChanged(live[n], spec)) { badge.textContent = FE.actionDisplay(spec); return; }
            live[n] = spec;
            badge.textContent = FE.actionDisplay(spec);
            commitActionEdits();
          },
          onReplace: function (spec) {
            /* 形状可能完全变了（如从 key 变成 modifier）：整列表重建最稳妥。
             * 此刻用户刚关掉对话框，重建不会打断他正在操作的控件。 */
            mutate(function () { state.profile.actions[n] = spec; });
          }
        });
        body.appendChild(ed.el);
      }
    });
    host.appendChild(item);
  });
}

function renderMacrosList() {
  var host = $('macros-list');
  if (!host) return;
  clearEl(host);
  var macros = state.profile && isPlainObject(state.profile.macros) ? state.profile.macros : {};
  var all = Object.keys(macros);
  /* 过滤文本 = 名字 + 步骤摘要，所以「搜 宏名」或「搜某一步干了什么」都能命中 */
  var filter = defFilterValue('macros-filter');
  var names = defMatch(all, filter, function (n) {
    return n + ' ' + FE.describeMacroSteps(macros[n]);
  });

  if (typeof FE.buildMacroStepEditor !== 'function') {
    if (all.length) host.appendChild(h('div', { class: 'status' }, '正在载入图形化编辑器…'));
    return;
  }

  appendMatchHint(host, names.length, all.length, filter, '宏');
  if (!names.length) {
    if (!filter) {
      host.appendChild(h('div', { class: 'status' },
        '尚无宏。宏是有序的动作步骤序列，用 { "macro": "名称" } 在被按键调用。'));
    }
    return;
  }

  /* 同动作列表：默认全部折叠，展开状态记在 state.openMacros */
  var openSet = ensureOpenSet('openMacros');
  var refIdx = currentRefIndex();

  names.forEach(function (n) {
    var badge = h('span', { class: 'def-badges' }, FE.describeMacroSteps(macros[n]));
    var item = collapsibleDefItem(n, badge, openSet, {
      section: 'macros',
      confirmDelete: '删除宏 “' + n + '”？引用它的地方会变成未解析引用。',
      usage: usageOf(refIdx, 'macro', n),
      /* 懒建：宏的每一步都是一个内联动作编辑器，预先全建代价最大（详见 collapsibleDefItem） */
      build: function (body) {
        var ed = FE.buildMacroStepEditor(macros[n], {
          commit: function (steps) {
            if (!Array.isArray(steps)) return;
            /* 同上：实时读取，不依赖渲染时的快照 */
            var live = isPlainObject(state.profile.macros) ? state.profile.macros : (state.profile.macros = {});
            commitIfChanged(live[n], steps);
            live[n] = steps;
            badge.textContent = FE.describeMacroSteps(steps);
            commitActionEdits();
          }
        });
        body.appendChild(ed.el);
      }
    });
    host.appendChild(item);
  });
}

/* ================================================================
 * JSON Tab
 * ================================================================ */
function renderJsonTab() {
  var ta = $('json-editor');
  if (!ta) return;
  if (document.activeElement === ta) return;
  /* 用户手改过且尚未应用时，保留其文本不被覆盖 */
  if (state.jsonDirty) return;
  ta.value = FE.serializeProfile(state.profile, state.includeType);
  checkJsonText();
}

/* ================================================================
 * 总渲染
 * ================================================================ */
function renderAll() {
  renderPreview();
  renderLayoutTab();
  renderKeysTab();
  renderIconsList();
  renderActionsTab();
  renderJsonTab();
  renderOps();
  if (FE.renderSaveStatus) FE.renderSaveStatus();
  updateUndoButtons();
  if (FE.renderPopupTab) FE.renderPopupTab();
  /* 主题页与符号页（各自模块未加载时静默跳过，与 popup 同一套守卫写法） */
  if (FE.renderThemeTab) FE.renderThemeTab();
  if (FE.renderSymbolsTab) FE.renderSymbolsTab();
  if (FE.renderToolbarTab) FE.renderToolbarTab();
}

function renderOps() {
  var a = $('op-author'), t = $('op-type');
  if (a && document.activeElement !== a) a.value = state.profile && state.profile.author != null ? String(state.profile.author) : '';
  if (t) t.checked = state.includeType !== false;
  if (FE.renderFolderOps) renderFolderOps();
}

function updateUndoButtons() {
  /* 两处入口状态同步：顶栏右侧 / 浮动按钮（右上）。
   * 任一处的可用性都必须一致，否则用户会看到"这个能点、那个灰着"。 */
  var tu = $('top-undo'), tr = $('top-redo');
  if (tu) {
    tu.disabled = !state.history.length;
    tu.title = (state.history.length ? '撤销' : '没有可撤销的操作') + ' (Ctrl+Z)';
  }
  if (tr) {
    tr.disabled = !state.future.length;
    tr.title = (state.future.length ? '重做' : '没有可重做的操作') + ' (Ctrl+Y)';
  }
  var fu = $('float-undo'), fr = $('float-redo');
  if (fu) {
    fu.disabled = !state.history.length;
    fu.title = (state.history.length ? '撤销' : '没有可撤销的操作') + ' (Ctrl+Z)';
  }
  if (fr) {
    fr.disabled = !state.future.length;
    fr.title = (state.future.length ? '重做' : '没有可重做的操作') + ' (Ctrl+Y)';
  }
  /* 顺带刷新浮动工具的显隐：它只跟滚动位置有关，但每次渲染后对一次齐
   * 能保证「内容变化导致滚动位置被动改变」时状态也不错。成本是两次属性写入。 */
  updateFloatTools();
}

/* ---------------- 浮动工具（右上撤销/重做、右下回到顶部） ----------------
 * 为什么需要：编辑长列表时要改一处就得滑回顶部点撤销，很烦。
 *
 * 为什么**滚出顶栏后才显示**：顶栏右侧本来就有同款撤销/重做按钮，
 * 浮动版 fixed 在右上会与它们叠在一起。滚过顶栏后顶栏已滑出视口、
 * 用户够不到它了，这时浮出来才真正解决问题，且没有重叠。 */
var FLOAT_SHOW_AT = 120;   // ≈ 顶栏高度；滚过它顶栏按钮就点不到了

function updateFloatTools() {
  var el = pageScroller();
  var top = el ? (el.scrollTop || 0) : 0;
  var show = top > FLOAT_SHOW_AT;
  var group = $('float-undo-group'), toTop = $('float-top');
  if (group) group.hidden = !show;
  if (toTop) toTop.hidden = !show;
}
FE.updateFloatTools = updateFloatTools;

/* 回到顶部：刻意不用平滑滚动的锚点跳转，而是直接设 scrollTop ——
 * 一是不依赖 CSS scroll-behavior，二是测试里能立刻断言到结果。
 * 这是「有意的滚动」，所以先 cancelScrollRestore()，避免被上一轮
 * afterChange 排下的那一帧位置恢复又拽回原处。 */
function scrollPageToTop() {
  cancelScrollRestore();
  var el = pageScroller();
  if (!el) return;
  el.scrollTop = 0;
  el.scrollLeft = 0;
  updateFloatTools();
}
FE.scrollPageToTop = scrollPageToTop;

function downloadJson(text, name) {
  var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name || 'foxy-layout.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* 导出布局文本。若当前来自「导入文件夹」，把未被改动的共享定义剥离回
 * definitions.json，还原成运行时那套分包结构（薄布局 + definitions.json）。 */
function exportLayoutText() {
  if (state.folderDefs && state.folderPlan && FE.splitProfileForExport) {
    var r = FE.splitProfileForExport(state.profile, state.folderDefs);
    var n = r.split.stripped.length;
    return {
      text: FE.serializeProfile(r.layout, state.includeType),
      note: n
        ? '已导出 ' + state.fileName + '（剥离 ' + n + ' 项来自 definitions.json 的定义；' +
          '共享定义用「导出 definitions」还原）'
        : '已导出 ' + state.fileName + '（没有可剥离的共享定义）'
    };
  }
  return {
    text: FE.serializeProfile(state.profile, state.includeType),
    note: '已导出 ' + (state.fileName || 'foxy-layout.json')
  };
}

/* 读单个 File 为文本（Promise 封装，便于按序读取整个文件夹） */
function readFileText(file) {
  return new Promise(function (resolve) {
    var reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result)); };
    reader.onerror = function () { resolve(null); };
    try { reader.readAsText(file, 'utf-8'); } catch (e) { resolve(null); }
  });
}

/* 把识别结果装入编辑器：合并共享定义 → 自包含 profile → 自动关联弹出菜单 */
function loadFromFolderPlan(plan, layoutPath) {
  var built = FE.buildProfileFromPlan(plan, layoutPath, plan === state.folderPlan ? state.folderDefsPath : null);
  if (!built) { setOpStatus('该文件夹里没有可用的布局文件', 'error'); return false; }
  var match = built.popupMatch, popup = match && match.entry;
  if (match && plan === state.folderPlan && state.folderLayoutPath === built.entry.path) {
    var previous = match.candidates.find(function (candidate) { return candidate.entry.path === state.folderPopupPath; });
    if (previous) popup = previous.entry;
  }
  state.popupProfile = null;
  state.folderPopupPath = null;
  if (FE.loadPopupProfileText) {
    FE.loadPopupProfileText(popup ? popup.text : '{"schemas":{"default":{}}}', popup ? popup.name : 'popups.json',
      { deferChange: true, folderPath: popup && popup.path });
  }
  state.profile = FE.normalizeProfile(built.profile);
  if (FE.resetBatchEditor) FE.resetBatchEditor();
  state.folderPlan = plan;
  state.folderDefs = built.definitions ? built.definitions.data : null;
  state.folderDefsPath = built.definitions ? built.definitions.path : null;
  state.folderLayoutPath = built.entry.path;
  state.folderHint = null;   // 整包已识别，补全提示随之失效
  state.fileName = built.entry.name;
  state.layoutName = state.profile.layouts['default'] ? 'default'
    : (Object.keys(state.profile.layouts)[0] || null);
  state.sel = null;
  state.folderResources = FE.applyPackageResources ? FE.applyPackageResources(built.resources) : null;
  state.history = [];
  state.future = [];
  afterChange();
  return true;
}
FE.loadFromFolderPlan = loadFromFolderPlan;

/* 文件夹识别结果面板：包内布局下拉 + 共享定义/弹出菜单关联说明 */
function renderFolderOps() {
  var box = $('op-folder'), sel = $('op-folder-layout'), rep = $('op-folder-report');
  var defsBtn = $('op-export-defs');
  if (defsBtn) defsBtn.hidden = !state.folderDefs;
  /* 提示行由 state.folderHint 派生：加载示例 / JSON 页应用 / 整包导入后都会随之消失，
   * 不能直接改 DOM，否则会残留一条过期提示。 */
  var hintRow = $('op-folder-hint'), hintTxt = $('op-folder-hint-text');
  if (hintRow) hintRow.hidden = !state.folderHint;
  if (hintTxt) { clearEl(hintTxt); if (state.folderHint) hintTxt.append(state.folderHint); }
  if (!box || !sel) return;
  var plan = state.folderPlan;
  var defsSel = $('op-folder-defs'), defsRow = $('op-folder-defs-row');
  var popupSel = $('op-folder-popup'), popupRow = $('op-folder-popup-row');
  if (!plan || !plan.layouts.length || !FE.buildProfileFromPlan) {
    box.hidden = true;
    if (defsRow) defsRow.hidden = true;
    if (popupRow) popupRow.hidden = true;
    if (rep) clearEl(rep);
    return;
  }
  box.hidden = false;
  clearEl(sel);
  plan.layouts.forEach(function (it) {
    sel.appendChild(h('option', { value: it.path }, it.path));
  });
  sel.value = state.folderLayoutPath || (plan.layouts[0] && plan.layouts[0].path) || '';
  /* 共享定义多 profile 时给一个下拉：frontend/definitions/*.json 各自是一份 profile，
   * 与布局 profile 的选择器相互独立（见 SKILL.md）。只有一份时整行隐藏。 */
  var built = FE.buildProfileFromPlan(plan, state.folderLayoutPath, state.folderDefsPath);
  if (defsSel && defsRow) {
    var dl = built.resources.definitionsList;
    defsRow.hidden = dl.length <= 1;
    clearEl(defsSel);
    dl.forEach(function (it) { defsSel.appendChild(h('option', { value: it.path }, it.path)); });
    defsSel.value = built.definitions ? built.definitions.path : '';
  }
  var match = built.popupMatch, candidates = match ? match.candidates : [];
  var selected = candidates.find(function (candidate) { return candidate.entry.path === state.folderPopupPath; });
  if (popupSel && popupRow) {
    popupRow.hidden = !candidates.length || (candidates.length === 1 && !!selected);
    clearEl(popupSel);
    popupSel.appendChild(h('option', { value: '', disabled: true }, '尚未选用包内弹出菜单'));
    candidates.forEach(function (candidate) {
      popupSel.appendChild(h('option', { value: candidate.entry.path }, candidate.entry.path + '（' + candidate.covered + '/' + match.total + '）'));
    });
    popupSel.value = selected ? selected.entry.path : '';
  }
  if (!rep) return;
  var previous = rep.querySelector('.package-resource-details');
  var expanded = previous && previous.open && previous.dataset.source === state.folderLayoutPath;
  clearEl(rep);
  rep.className = 'status ' + (plan.errors.length || (match && (!selected || selected.missing.length)) ? 'warn' : 'ok');
  var parts = [FE.describePlan(plan)];
  if (state.folderToolbar) parts.push('工具栏 ' + state.folderToolbar.path + '（' + state.folderToolbar.count + ' 个图标）');
  if (state.folderResources && state.folderResources.theme.path) parts.push('配色 ' + state.folderResources.theme.path);
  if (built.definitions) parts.push('当前布局使用共享定义 ' + built.definitions.path);
  else if (plan.definitions) parts.push('当前布局未使用共享定义');
  if (built && built.report.keys.length) {
    parts.push('并入共享键 ' + built.report.keys.length +
      (built.report.overridden.length ? '（本地覆盖 ' + built.report.overridden.length + '）' : ''));
  }
  if (built && built.report.macros.length) parts.push('宏 ' + built.report.macros.length + ' 个');
  if (built && built.report.icons && built.report.icons.length) parts.push('共享图标 ' + built.report.icons.length + ' 个');
  if (built && built.functionIcons.imported.length) parts.push('功能键 SVG ' + built.functionIcons.imported.length + ' 个');
  if (selected) {
    parts.push('弹出菜单 ' + selected.entry.path + '（覆盖 ' + selected.covered + '/' + match.total + ' 个 popupKey）');
  }
  var detail = h('details', {class:'module-more package-resource-details', open:expanded ? 'open' : null},
    h('summary', null, '查看套件资源明细'), h('div', null, parts.join(' · ')));
  detail.dataset.source = state.folderLayoutPath;
  rep.appendChild(detail);
  if (built && built.functionIcons) {
    built.functionIcons.imported.concat(built.functionIcons.bindings).forEach(function (binding) {
      detail.appendChild(h('div', { class: 'dim' }, binding.name + ' ← ' + binding.path));
    });
    built.functionIcons.warnings.forEach(function (warning) { rep.append(h('div', { class: 'st-warn' }, warning)); });
  }
  if (match && !selected && candidates.length) {
    rep.append(h('div', { class: 'st-warn' }, !match.entry ? '多份弹出菜单同样匹配，未自动载入；请在「包内弹出菜单」中选择。' : '当前未选用包内弹出菜单。'));
  }
  if (match && !candidates.length) rep.append(h('div', { class: 'st-warn' }, '包内未找到可匹配的弹出菜单：' + match.missing.join('、')));
  if (selected && selected.missing.length) {
    rep.append(h('div', { class: 'st-warn' }, '弹出菜单里缺少这些 popupKey：' + selected.missing.join('、')));
  }
  plan.errors.forEach(function (e) { rep.append(h('div', { class: 'st-warn' }, '· ' + e)); });
  plan.warnings.forEach(function (w) { rep.append(h('div', { class: 'st-warn' }, '· ' + w)); });
  if (state.folderResources) {
    state.folderResources.warnings.concat(state.folderResources.assets.warnings).forEach(function (w) { rep.append(h('div', { class: 'st-warn' }, w)); });
  }
  var missingIcons = (state.validation.issues || []).filter(function (issue) { return issue.code === 'unknown-icon'; });
  if (missingIcons.length) rep.append(h('div', { class: 'st-warn' }, '有 ' + missingIcons.length + ' 处图标引用未定义，预览回落文字；请在校验详情查看名称与位置。'));
}
FE.renderFolderOps = renderFolderOps;

/* ================================================================
 * 顶部工具栏 / 标签页 / 事件绑定
 * ================================================================ */
function initTabs() {
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs .tab'));
  tabs.forEach(function (btn, index) {
    btn.addEventListener('click', function () { activateTab(btn.dataset.tab, true); });
    btn.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      var next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[next].click();
    });
  });
}

/* 布局命名保留名守卫（新建 / 复制 / 重命名共用）。
 *
 * 返回 true 表示**已拦下**（调用方应立即 return）。
 * 判据见 FE.RESERVED_LAYOUT_NAMES 的注释：这三个名字在 App 下游被符号面板截胡，
 * 同名自定义布局**永远打不开**，所以不该让用户造出来。
 * 名称比较用**精确匹配**（App 侧 `cv.I(String)` 就是按字面量分派，大小写敏感）。 */
function reservedLayoutNameGuard(name, verb) {
  if (FE.RESERVED_LAYOUT_NAMES.indexOf(name) < 0) return false;
  FE.uiAlert('“' + name + '” 是符号面板的保留名，无法' + verb + '同名布局。\n\n' +
    '原因：App 端 switch_layout 会优先把 symbols / emoji / kaomoji 当作符号 / emoji / ' +
    '颜文字面板打开（即使是自定义布局名也一样），同名布局**永远打不开**。\n' +
    '请换一个名字（例如 “my_' + name + '”）。',
  { title: '无法' + verb + '布局' });
  return true;
}

FE.reservedLayoutNameGuard = reservedLayoutNameGuard;

function initToolbar() {
  /* 布局选择 */
  $('layout-select').addEventListener('change', function () {
    var name=this.value; this.value=state.layoutName;
    function select(){state.layoutName=name||null;state.sel=null;renderAll();}
    if(FE.leaveKeyEditor) FE.leaveKeyEditor(select); else select();
  });
  $('layout-add').addEventListener('click', async function () {
    var name = await FE.uiPrompt({
      title: '新建布局', message: '新布局名称（如 luna_pinyin）：',
      placeholder: 'luna_pinyin', required: true
    });
    if (name == null) return;
    name = String(name).trim();
    if (!name) return;
    if (reservedLayoutNameGuard(name, '新建')) return;
    if (state.profile.layouts[name]) { FE.uiAlert('布局已存在：' + name, { title: '无法新建' }); return; }
    mutate(function () {
      state.profile.layouts[name] = { sections: [{ type: 'rows', rows: [[{ ref: 'rime.a' }]] }] };
      state.layoutName = name;
    });
  });
  $('layout-dup').addEventListener('click', async function () {
    var src = state.layoutName;
    if (!src) return;
    var name = await FE.uiPrompt({
      title: '复制布局', message: '复制 “' + src + '” 为新布局名称：',
      placeholder: src + '_copy', required: true
    });
    if (name == null) return;
    name = String(name).trim();
    if (!name) return;
    if (reservedLayoutNameGuard(name, '复制')) return;
    if (state.profile.layouts[name]) { FE.uiAlert('布局已存在：' + name, { title: '无法复制' }); return; }
    mutate(function () {
      state.profile.layouts[name] = deepClone(state.profile.layouts[src]);
      state.layoutName = name;
    });
  });
  $('layout-rename').addEventListener('click', async function () {
    var old = state.layoutName;
    if (!old) return;
    var name = await FE.uiPrompt({
      title: '重命名布局', message: '重命名布局 “' + old + '” 为：',
      value: old, required: true
    });
    if (name == null) return;
    name = String(name).trim();
    if (!name || name === old) return;
    if (reservedLayoutNameGuard(name, '重命名')) return;
    if (state.profile.layouts[name]) { FE.uiAlert('布局已存在：' + name, { title: '无法重命名' }); return; }
    mutate(function () {
      var layouts = state.profile.layouts;
      var entries = Object.keys(layouts).map(function (k) { return [k === old ? name : k, layouts[k]]; });
      state.profile.layouts = {};
      entries.forEach(function (e) { state.profile.layouts[e[0]] = e[1]; });
      /* 更新布局变体引用与 switch_layout 动作 */
      Object.keys(state.profile.layouts).forEach(function (ln) {
        var L = state.profile.layouts[ln];
        (Array.isArray(L.variants) ? L.variants : []).forEach(function (v) { if (v && v.layout === old) v.layout = name; });
      });
      /* 两种切换都要跟着改名：只改 switch_layout 会让 switch_layout_once 的引用
       * 指向一个已经不存在的旧名字，保存后变成"目标不存在"的错误。 */
      walkAllActions(function (a) {
        if (a && typeof a.type === 'string' && ['switch_layout', 'switch_layout_once'].indexOf(a.type.toLowerCase()) >= 0 && a.layout === old) a.layout = name;
      });
      state.layoutName = name;
    });
  });
  $('layout-del').addEventListener('click', async function () {
    var name = state.layoutName;
    if (!name) return;
    var ok = await FE.uiConfirm('删除布局 “' + name + '”？此操作不可逆（可用撤销恢复）。',
      { title: '删除布局', danger: true, okLabel: '删除' });
    if (!ok) return;
    mutate(function () {
      delete state.profile.layouts[name];
      var names = Object.keys(state.profile.layouts);
      state.layoutName = state.profile.layouts['default'] ? 'default' : (names[0] || null);
    });
  });

  /* ---------------- 文件操作 ----------------
   * 单一入口「导入 JSON」：既吃单个布局文件，也吃整个布局包。
   * 布局包是 Foxy 运行时的常态 —— 共享定义在 frontend/definitions.json，布局文件里
   * 只写自己特有的键，其余全靠引用共享定义。因此：
   *   · 一次选中多个文件（含 definitions.json + layouts/ + popups/）→ 当作整包合并；
   *   · 只选中 definitions.json → 自动接一步「选同文件夹」，把关联文件全部认出来；
   *   · 单文件布局导入后若仍有 ref 无法解析 → 就地提示补全。
   * 浏览器只把「用户选中的文件」交给网页、不提供其所在目录信息，所以补全必须再取
   * 一次文件夹授权，无法仅凭文件名反推同目录。 */
  /* 把 File 列表转成导入条目。**只有 JSON 读文本**：字体/图片是二进制，
   * 按文本读会得到乱码；它们保留 file 引用，由上层按扩展名处理。 */
  function filesToEntries(files) {
    return Promise.all(files.map(function (f) {
      /* SVG 也要文本：工具栏图标按文件名匹配后直接渲染（见 applySvgAssetsFromPlan）。
       * 字体与位图只登记 file，不读文本。 */
      if (!/\.json$/i.test(f.name || '') && !/\.svg$/i.test(f.name || '')) {
        return { name: f.name, path: f.webkitRelativePath || f.name, text: null, file: f };
      }
      return readFileText(f).then(function (text) {
        return text == null ? null : {
          name: f.name,
          path: f.webkitRelativePath || f.name,
          text: text,
          file: f
        };
      });
    })).then(function (list) { return list.filter(Boolean); });
  }

  /* 提示行：只改 state.folderHint，实际显隐由 renderFolderOps() 派生渲染。
   * 这样加载示例 / JSON 页应用 / 整包导入时提示会随新状态自动消失，不会残留。 */
  function showFolderHint(msg) {
    state.folderHint = msg || null;
    if (FE.renderFolderOps) renderFolderOps();
  }
  function hideFolderHint() {
    state.folderHint = null;
    if (FE.renderFolderOps) renderFolderOps();
  }

  /* 尽力自动接一步「选文件夹」。但必须清楚：**这不可靠** ——
   * 浏览器把「用户激活」消耗在第一次文件选择上了，紧接着程序化 click() 打开文件对话框
   * 常被静默拦掉（Chrome 的 user-activation 限制），所以外部表现就是「点了没反应」。
   * 因此它只是 best-effort：真正兜底的是提示行里那个高亮的「选择文件夹…」按钮。
   * 不要在提示文案里承诺「正在自动读取」—— 拦掉时就成了假承诺。 */
  function requestFolderPick() {
    var dirInput = $('op-import-dir-file');
    if (!dirInput) return;
    try { dirInput.click(); } catch (e) { /* 被拦掉则依赖提示行按钮 */ }
  }

  /* 工具栏是独立文档；布局包与单文件入口共用安装逻辑。 */
  function installToolbarEntry(tb) {
    if (!tb || !FE.toolbarModelFromFile || !FE.toolbarStoreFromDoc) return null;
    var model = FE.toolbarModelFromFile(tb.data);
    if (!model) return null;
    var bag = Object.create(null);
    Object.keys(model.icons).forEach(function (id) {
      var fields = {};
      FE.TOOLBAR_ICON_FIELDS.forEach(function (field) {
        var markup = FE.iconMarkupFromPayload(model.icons[id][field]);
        if (markup) fields[field] = markup;
      });
      if (Object.keys(fields).length) bag[id] = fields;
    });
    state.toolbarJsonDraft = null;
    state.toolbarConfig = model.config; state.toolbarLabels = model.labels; state.toolbarIcons = bag;
    state.toolbarRaw = FE.toolbarStoreFromDoc(tb.data, tb.name);
    state.folderToolbar = { name: tb.name, path: tb.path, count: Object.keys(bag).length, unknownIds: model.unknownIds };
    if (FE.resetToolbarPreviewState) FE.resetToolbarPreviewState();
    return state.folderToolbar;
  }
  function applyToolbarFromPlan(plan) {
    return installToolbarEntry(((plan && plan.toolbars) || [])[0]);
  }
  FE.applyToolbarFromPlan = applyToolbarFromPlan;
  function applyToolbarEntries(entries) {
    var entry = null;
    (entries || []).some(function (en) {
      if (!en || en.text == null) return false;
      var cls = FE.classifyFoxyFile(en.text, en.path || en.name || '');
      if (cls.kind !== 'toolbar' || !FE.toolbarModelFromFile(cls.data)) return false;
      entry = { data: cls.data, name: en.name || 'toolbar.json', path: en.path || en.name }; return true;
    });
    if (!entry) return { ok: false, message: '没有识别到有效的 Foxy 工具栏文档' };
    var report;
    mutate(function () { report = installToolbarEntry(entry); });
    return { ok: true, count: report.count, unknownIds: report.unknownIds, message: '' };
  }
  FE.applyToolbarEntries = applyToolbarEntries;

  /* 字体只取当前子包的一份；切包先清旧字体，避免异步回调或缺文件留下旧外观。 */
  function applyAssetsFromPlan(plan) {
    var out = { fonts: 0, images: 0, warnings: [] };
    var assets = (plan && plan.assets) || [];
    if (FE.setThemeImageFiles) {
      var theme = ((plan && plan.themes) || [])[0];
      var path = theme && theme.path || '';
      var directory = path.split('/').slice(0, -1).join('/');
      FE.setThemeImageFiles(theme ? (plan.themeImageAssets || assets) : [], directory);
    }
    var fonts = assets.filter(function (a) { return /^\.(otf|ttf|ttc|otc)$/i.test(a.ext); });
    out.images = assets.filter(function (a) { return /^\.(svg|jpg|jpeg|png|webp|gif)$/i.test(a.ext); }).length;
    if (FE.clearSymbolFont) FE.clearSymbolFont();
    if (fonts.length > 1) out.warnings.push('当前子包有多份字体，预览使用 ' + fonts[0].path);
    if (fonts.length && fonts[0].file && FE.importSymbolFontFile) {
      out.fonts = 1;
      var activePath = state.folderLayoutPath;
      FE.importSymbolFontFile(fonts[0].file).then(function (result) {
        if (state.folderLayoutPath !== activePath || !result || result.stale) return;
        if (!result.ok) { out.warnings.push('字体载入失败：' + (result.message || fonts[0].name)); if (FE.renderFolderOps) FE.renderFolderOps(); }
      }).catch(function (error) {
        if (state.folderLayoutPath === activePath) { out.warnings.push('字体载入失败：' + error.message); if (FE.renderFolderOps) FE.renderFolderOps(); }
      });
    } else if (fonts.length) out.warnings.push('字体需重新选择文件夹才能恢复预览：' + fonts[0].name);
    return out;
  }
  FE.applyAssetsFromPlan = applyAssetsFromPlan;
  function applyThemeFromPlan(plan) {
    var list = (plan && plan.themes) || [], pick = list[0];
    if (!pick || !FE.loadThemeProfileText) return { name: null, count: 0 };
    var ok = FE.loadThemeProfileText(pick.text, pick.name);
    if (!ok) return { name: null, count: list.length, error: '配色文件 ' + pick.path + ' 载入失败' };
    if (FE.refreshThemeNameHint) FE.refreshThemeNameHint();
    return { name: (state.themeProfile && state.themeProfile.name) || pick.name, path: pick.path, count: list.length };
  }
  FE.applyThemeFromPlan = applyThemeFromPlan;

  /* 散装 SVG 只按明确的工具栏文件名表匹配，且仅补 JSON 未提供的图标。
   * 不从文件名猜造布局的 my.* 映射。 */
  function applySvgAssetsFromPlan(plan) {
    var out = { count: 0, matched: [], unmatched: [], skipped: [] };
    if (!FE.importToolbarIcons || !FE.toolbarIconMatch) return out;
    var svgs = ((plan && plan.assets) || []).filter(function (a) { return a.ext === '.svg' && a.text; });
    svgs.sort(function (a, b) { return Number(/\/工具栏\//.test(b.path)) - Number(/\/工具栏\//.test(a.path)) || a.path.localeCompare(b.path); });
    var seen = {}, entries = [];
    svgs.forEach(function (a) {
      var match = FE.toolbarIconMatch(a.name);
      if (!match) { out.unmatched.push(a.path); return; }
      var field = match.active ? 'activeIcon' : 'icon', key = match.id + ':' + field;
      if (seen[key] || (state.toolbarIcons && state.toolbarIcons[match.id] && state.toolbarIcons[match.id][field])) return;
      seen[key] = true; entries.push({ name: a.name, text: a.text });
    });
    if (entries.length) { var report = FE.importToolbarIcons(entries); out.matched = report.ok; out.count = report.ok.length; out.skipped = report.skipped; }
    return out;
  }
  FE.applySvgAssetsFromPlan = applySvgAssetsFromPlan;
  FE.applyPackageResources = function (resources) {
    state.toolbarJsonDraft = null;
    state.toolbarRaw = null; state.toolbarConfig = null; state.toolbarLabels = null; state.toolbarIcons = null; state.folderToolbar = null;
    state.themeProfile = null; state.themeFileName = 'theme.json';
    if (FE.resetToolbarPreviewState) FE.resetToolbarPreviewState();
    var toolbar = applyToolbarFromPlan(resources);
    var theme = applyThemeFromPlan(resources);
    var icons = applySvgAssetsFromPlan(resources);
    var assets = applyAssetsFromPlan(resources);
    return { root: resources.root, toolbar: toolbar, theme: theme, icons: icons, assets: assets, warnings: resources.warnings.concat(theme.error ? [theme.error] : []) };
  };

  /* 用一整包文件装入编辑器；pickName 指定优先载入哪个布局 */
  function importPackage(entries, pickName) {
    var plan = FE.planFolderImport(entries);
    if (!plan.layouts.length) {
      setOpStatus('没有找到布局文件（foxy.keyboard-layout）：' + plan.errors.join('；'), 'error');
      return false;
    }
    var pick = null;
    if (pickName) {
      pick = plan.layouts.filter(function (it) { return it.name === pickName; })[0] || null;
    }
    if (!pick) pick = plan.layouts.filter(function (it) { return /^default\.json$/i.test(it.name); })[0];
    if (!pick) pick = plan.layouts[0];
    if (!loadFromFolderPlan(plan, pick.path)) return false;
    hideFolderHint();
    var rep = FE.inspectJsonText(pick.text);
    var note = rep.total ? '（该文件已自动修复 ' + rep.total + ' 处语法问题）' : '';
    var missing = state.validation.issues.filter(function (issue) { return issue.code === 'unknown-icon'; }).length;
    setOpStatus('已载入 ' + pick.name + note + (missing ? ' · ' + missing + ' 处图标缺少定义' : ''), missing || rep.total ? 'warn' : 'ok');
    setJsonStatus('✓ 已导入 ' + pick.name + (state.folderDefsPath ? '（已合并共享定义 ' + state.folderDefsPath + '）' : ''), 'ok');
    return true;
  }

  /* 读文件夹并把整包认出来（自动接续与按钮兜底共用） */
  function importFromDirectoryInput(input) {
    var files = input.files ? Array.prototype.slice.call(input.files) : [];
    input.value = '';
    if (!files.length) {
      setOpStatus('所选文件夹里没有文件', 'error');
      return;
    }
    /* 不再预过滤 .json：主题包里的字体（.otf/.ttf）与图片要一起认出来，
     * 否则「全部加载」永远缺资源。非 JSON 只登记不读文本。 */
    var jsonCount = files.filter(function (f) { return /\.json$/i.test(f.name || ''); }).length;
    var extra = files.length - jsonCount;
    setOpStatus('正在识别文件夹里的 ' + jsonCount + ' 个 JSON 文件' +
      (extra ? '与 ' + extra + ' 个资源文件' : '') + '…', '');
    filesToEntries(files).then(function (entries) {
      importPackage(entries);
    }).catch(function (e) {
      setOpStatus('读取文件夹失败: ' + (e && e.message ? e.message : e), 'error');
    });
  }

  $('op-import').addEventListener('click', function () { $('op-import-file').click(); });
  $('op-import-folder').addEventListener('click', function () { $('op-import-dir-file').click(); });
  $('op-import-file').addEventListener('change', function () {
    var files = this.files ? Array.prototype.slice.call(this.files) : [];
    this.value = '';
    if (!files.length) return;

    /* 多选：当作一个小型布局包处理 */
    if (files.length > 1) {
      filesToEntries(files).then(function (entries) { importPackage(entries); });
      return;
    }

    var file = files[0];
    readFileText(file).then(function (text) {
      if (text == null) { setOpStatus('读取 ' + file.name + ' 失败', 'error'); return; }
      var cls = FE.classifyFoxyFile(text, file.name);

      /* 选中的是 definitions.json：它自己不是布局，必须补同文件夹的布局与弹出菜单 */
      if (cls.kind === 'definitions') {
        var n = 0;
        ['keys', 'actions', 'macros'].forEach(function (s) {
          if (cls.data && isPlainObject(cls.data[s])) n += Object.keys(cls.data[s]).length;
        });
        setOpStatus('已识别 ' + file.name + '（' + n + ' 项共享定义）。'
          + '还需选择一次布局包所在的文件夹，才能读取同目录的布局与弹出菜单。', 'warn');
        showFolderHint('还需选择一次布局包所在的文件夹 ——「' + file.name + '」本身只是共享定义，'
          + '不是键盘布局，且浏览器不会透露所选文件所在目录，无法自动读取同目录的其他文件。'
          + '请点右侧「选择文件夹…」，选中它所在的文件夹，编辑器会自动识别其中的 layouts / popups 并完成合并。');
        requestFolderPick();
        return;
      }

      /* 选中的是弹出菜单文件：路由到弹出菜单页 */
      if (cls.kind === 'popup') {
        if (FE.loadPopupProfileText && FE.loadPopupProfileText(text, file.name)) {
          setOpStatus('已导入弹出菜单 ' + file.name, 'ok');
        }
        return;
      }

      /* 单文件布局入口只接受布局文档。显式非布局 type 即使恰好带有 layouts
       * 字段也不能落入 applyProfileText；unknown 同样只展示原文，避免把主题、
       * 符号 catalog 或其它 JSON 归一化成空布局并清空撤销栈。 */
      var explicitType = cls.data && cls.data.type != null ? String(cls.data.type) : '';
      if (cls.data != null && (cls.kind !== 'layout' || (explicitType && explicitType !== 'foxy.keyboard-layout'))) {
        var badRep = FE.inspectJsonText(text);
        var typeMsg = explicitType
          ? '文件类型为 ' + explicitType + '，不是 foxy.keyboard-layout'
          : (cls.error || '无法判断文件类型');
        var badExtra = badRep.total ? '（检测到 ' + badRep.total + ' 处可修复问题）' : '';
        /* 工具栏与主题不是「坏布局」：分别转交各自页签，别把原文塞进布局 JSON 卡片
         * 让人以为是语法错误（那时卡片里还会挂出一份与当前布局无关的 JSON）。 */
        if (cls.data != null && cls.kind === 'toolbar' && FE.applyToolbarEntries) {
          var tbRes = FE.applyToolbarEntries([{ name: file.name, path: file.name, text: text }]);
          if (tbRes && tbRes.ok) {
            setOpStatus('已导入工具栏 ' + file.name + '：载入 ' + tbRes.count + ' 个按钮图标'
              + (tbRes.unknownIds && tbRes.unknownIds.length
                ? '；' + tbRes.unknownIds.length + ' 个自定义按钮（' + tbRes.unknownIds.join('、') + '）' : '')
              + ' —— 可在「工具栏」页签里调整顺序与名称', 'ok');
            setJsonStatus('✓ 已导入工具栏 ' + file.name, 'ok');
          } else {
            setOpStatus('未导入工具栏 ' + file.name + '：' + ((tbRes && tbRes.message) || '没有可用的按钮表'), 'error');
          }
          return;
        }
        if (cls.data != null && cls.kind === 'theme' && FE.loadThemeProfileText) {
          if (FE.loadThemeProfileText(text, file.name)) {
            if (FE.refreshThemeNameHint) FE.refreshThemeNameHint();
            setOpStatus('已导入主题配色 ' + file.name + '，预览已按新配色重画（在「主题」页签里继续编辑）', 'ok');
          } else {
            setOpStatus('未导入主题 ' + file.name + '：' + (state.lastParseError || '主题 JSON 不合法'), 'error');
          }
          return;
        }
        var badTa = $('json-editor');
        if (badTa) { badTa.value = text; state.jsonDirty = true; }
        checkJsonText();
        setOpStatus('未导入 ' + file.name + '：' + typeMsg + badExtra + '；当前布局保持不变', 'error');
        setJsonStatus('✗ ' + file.name + ' 未作为布局应用：' + typeMsg + badExtra, 'error');
        return;
      }

      var rep = FE.inspectJsonText(text);
      if (applyProfileText(text, { fileName: file.name })) {
        if (rep.total) {
          /* 文件有问题但可自动修复：明确告知修了什么 */
          setOpStatus('已导入 ' + file.name + '：检测到并自动修复 ' + rep.total + ' 处问题 —— ' + formatIssueList(rep.issues), 'warn');
          setJsonStatus('导入 ' + file.name + ' 时自动修复 ' + rep.total + ' 处问题：' + formatIssueList(rep.issues), 'warn');
        } else {
          setOpStatus('已导入 ' + file.name, 'ok');
          setJsonStatus('✓ 已导入 ' + file.name + '，JSON 语法检查通过', 'ok');
        }
        /* 单文件常见于分包布局：引用解析不了是因为定义在同文件夹的 definitions.json */
        var unresolved = state.validation.issues.filter(function (it) {
          return it.code === 'unresolved-ref';
        });
        if (unresolved.length) {
          showFolderHint('这个文件有 ' + unresolved.length + ' 处引用无法解析（如 “'
            + unresolved[0].message.replace(/^.*?无法解析[:：]?\s*/, '').slice(0, 24)
            + '”）。若它的共享定义在 definitions.json 里，请点右侧「选择文件夹…」'
            + '选中该布局包所在的文件夹，即可自动合并共享定义。');
        } else {
          hideFolderHint();
        }
      } else {
        /* 无法解析：把原文放进布局 JSON 卡片（现位于布局编辑页底部），并展示问题 + 一键修复入口 */
        var ta = $('json-editor');
        if (ta) { ta.value = text; state.jsonDirty = true; }
        checkJsonText();
        var extra = rep.total ? '（检测到 ' + rep.total + ' 处可修复问题，可点击「一键修复并应用」）' : '';
        setOpStatus('无法直接读取 ' + file.name + '：' + (state.lastParseError || 'JSON 语法错误') + extra + ' 已把原文载入布局 JSON 卡片', 'error');
        setJsonStatus('✗ ' + file.name + ' 无法解析: ' + (state.lastParseError || '') + extra, 'error');
      }
    });
  });

  /* 文件夹补全（提示行按钮的手动兜底；自动触发走的也是这个 input） */
  $('op-import-dir-file').addEventListener('change', function () {
    importFromDirectoryInput(this);
  });
  $('op-folder-complete').addEventListener('click', function () {
    $('op-import-dir-file').click();
  });
  $('op-folder-load').addEventListener('click', function () {
    var sel = $('op-folder-layout');
    if (!sel || !sel.value) return;
    if (!loadFromFolderPlan(state.folderPlan, sel.value)) return;
    setOpStatus('已切换到包内布局 ' + sel.value, 'ok');
  });
  /* 切换共享定义 profile：用同一份布局重新合并，撤销栈按新文档重置 */
  var defsSelEl = $('op-folder-defs');
  if (defsSelEl) defsSelEl.addEventListener('change', function () {
    if (!state.folderPlan) return;
    state.folderDefsPath = this.value || null;
    if (!loadFromFolderPlan(state.folderPlan, state.folderLayoutPath)) return;
    setOpStatus('已改用共享定义 ' + (state.folderDefsPath || '（无）'), 'ok');
  });
  var folderPopup = $('op-folder-popup');
  if (folderPopup) folderPopup.addEventListener('change', async function () {
    var path = this.value, plan = state.folderPlan, layout = state.folderLayoutPath;
    this.value = state.folderPopupPath || '';
    if (!path || !plan || !FE.loadPopupProfileText) return;
    if (FE.readPopupJsonDraft && FE.readPopupJsonDraft() != null && !await FE.uiConfirm('切换后会替换尚未应用的弹出菜单 JSON。要继续吗？',
      { title: '切换包内弹出菜单', okLabel: '替换草稿' })) return;
    if (state.folderPlan !== plan || state.folderLayoutPath !== layout) return;
    var built = FE.buildProfileFromPlan(plan, layout, state.folderDefsPath);
    var candidate = built.popupMatch && built.popupMatch.candidates.find(function (item) { return item.entry.path === path; });
    if (candidate) FE.loadPopupProfileText(candidate.entry.text, candidate.entry.name, { folderPath: path });
  });
  $('op-export').addEventListener('click', function () {
    function run(){var res=exportLayoutText();downloadJson(res.text,state.fileName||'foxy-layout.json');if(FE.noteFileExport)FE.noteFileExport('layout');setOpStatus('已生成下载：'+(state.fileName||'foxy-layout.json'),'ok');}
    if(FE.guardLayoutExport)FE.guardLayoutExport(run);else run();
  });
  $('op-export-defs').addEventListener('click', function () {
    if (!state.folderDefs) { setOpStatus('当前不是文件夹导入，没有可导出的共享定义', 'warn'); return; }
    /* 文件名沿用识别时那份（legacy 的 definitions.json 或 definitions/default.json） */
    var defName = String(state.folderDefsPath || 'definitions.json').replace(/^.*[\\/]/, '') || 'definitions.json';
    var text = FE.serializeDefinitions(state.folderDefs);
    downloadJson(text, defName);
    setOpStatus('已导出 ' + defName + '（原样保留识别时的共享定义）', 'ok');
  });

  /* 示例（已打包进 js/examples-bundle.js，file:// 直开无需服务器）。
   * 列表由 EXAMPLE_META 动态生成，**只列布局类** —— 弹出菜单、符号、主题
   * 各归各页，混进布局下拉会在加载时解析失败（它们是不同文档类型）。
   * 用白名单（kind === 'layout'）而不是黑名单：将来再加文档类型时，
   * 默认就"不会被误列进来"，比逐个排除更安全。 */
  var ex = $('op-example');
  ex.appendChild(h('option', { value: '__builtin__' }, 'Foxy 内置默认布局'));
  if (FE.EXAMPLE_META) {
    Object.keys(FE.EXAMPLE_META).sort().forEach(function (n) {
      if (FE.EXAMPLE_META[n].kind !== 'layout') return;
      ex.appendChild(h('option', { value: n }, n));
    });
  }
  $('op-load-example').addEventListener('click', function () {
    var v = ex.value;
    if (!v) return;
    var text;
    if (v === '__builtin__') text = FE.DEFAULT_PROFILE_TEXT;
    else text = FE.EXAMPLE_FILES ? FE.EXAMPLE_FILES[v] : null;
    if (text == null) { setOpStatus('示例未找到: ' + v, 'error'); return; }
    /* 弹出菜单文件误入布局下拉时自动路由 */
    if (v !== '__builtin__' && FE.EXAMPLE_META && FE.EXAMPLE_META[v] && FE.EXAMPLE_META[v].kind === 'popup') {
      if (FE.loadPopupProfileText && FE.loadPopupProfileText(text, v)) return;
    }
    if (applyProfileText(text, { fileName: v === '__builtin__' ? 'default.json' : v })) {
      setOpStatus('已加载示例 ' + state.fileName, 'ok');
    }
  });

  var topUndo = $('top-undo'), topRedo = $('top-redo');
  if (topUndo) topUndo.addEventListener('click', undo);
  if (topRedo) topRedo.addEventListener('click', redo);
  /* 浮动版同款按钮：与顶栏共用 undo/redo，状态由 updateUndoButtons 统一同步 */
  var floatUndo = $('float-undo'), floatRedo = $('float-redo');
  if (floatUndo) floatUndo.addEventListener('click', undo);
  if (floatRedo) floatRedo.addEventListener('click', redo);
  var floatTopBtn = $('float-top');
  if (floatTopBtn) floatTopBtn.addEventListener('click', scrollPageToTop);

  /* author / type */
  var authorInp = $('op-author');
  authorInp.addEventListener('change', function () {
    mutate(function () {
      if (authorInp.value.trim() === '') delete state.profile.author;
      else state.profile.author = authorInp.value.trim();
    });
  });
  var typeChk = $('op-type');
  typeChk.addEventListener('change', function () {
    state.includeType = typeChk.checked;
    autosave();
    renderJsonTab();
    renderOps();
  });

  /* JSON tab */
  $('json-apply').addEventListener('click', function () {
    var ta = $('json-editor');
    var rep = FE.inspectJsonText(ta.value);
    if (applyProfileText(ta.value)) {
      setOpStatus('JSON 已应用', 'ok');
      if (rep.total) {
        setJsonStatus('✓ 已应用（自动修复 ' + rep.total + ' 处问题：' + formatIssueList(rep.issues) + '）', 'warn');
        renderJsonIssues(FE.inspectJsonText(ta.value), '已修复 ' + rep.total + ' 处问题并应用：' + formatIssueList(rep.issues));
      } else {
        setJsonStatus('✓ 已应用；校验结果见预览下方状态栏', 'ok');
      }
    } else {
      setJsonStatus('✗ 未应用（原文保留）。错误: ' + (state.lastParseError || '未知'), 'error');
      renderJsonIssues(rep); /* 展示问题列表与「一键修复」入口 */
    }
  });
  $('json-check').addEventListener('click', function () {
    var rep = checkJsonText();
    if (!rep) return;
    if (rep.issues.length) setJsonStatus('检测到 ' + rep.total + ' 处可修复问题，见上方提示（可一键修复）', 'warn');
    else if (rep.parseOk) setJsonStatus('✓ JSON 语法检查通过', 'ok');
    else setJsonStatus('✗ JSON 无法解析: ' + (rep.parseError || ''), 'error');
  });
  $('json-format').addEventListener('click', function () {
    var ta = $('json-editor');
    var rep = FE.inspectJsonText(ta.value);
    if (!rep.parseOk) {
      setJsonStatus('JSON 无效: ' + (rep.parseError || '') +
        (rep.total ? '（检测到 ' + rep.total + ' 处可修复问题，可先「一键修复」）' : ''), 'error');
      renderJsonIssues(rep);
      return;
    }
    ta.value = JSON.stringify(JSON.parse(rep.fixedText), null, 2);
    state.jsonDirty = true;
    if (rep.total) {
      setJsonStatus('已格式化并修复 ' + rep.total + ' 处问题（尚未应用）', 'ok');
      renderJsonIssues(FE.inspectJsonText(ta.value), '已修复 ' + rep.total + ' 处问题：' + formatIssueList(rep.issues) + '（尚未应用）');
    } else {
      setJsonStatus('已格式化（尚未应用）', 'ok');
      renderJsonIssues(FE.inspectJsonText(ta.value));
    }
  });
  $('json-copy').addEventListener('click', function () {
    var ta = $('json-editor');
    ta.select();
    try {
      document.execCommand('copy');
      setJsonStatus('已复制到剪贴板', 'ok');
    } catch (e) {
      setJsonStatus('复制失败，请手动选择复制', 'error');
    }
  });
  /* 编辑时自动检查（防抖），发现问题即时提醒 */
  var jsonTa = $('json-editor');
  jsonTa.addEventListener('input', function () {
    state.jsonDirty = true;
    scheduleJsonCheck();
    autosave();
  });

  /* 高度覆盖（一次性绑定，值由 renderLayoutSettings 同步） */
  var hp = $('ls-height-p'), hl = $('ls-height-landscape');
  function bindHeightInput(inp, field) {
    inp.addEventListener('change', function () {
      mutate(function () {
        var l = geometryFragment(curLayout());
        if (!l) return;
        var txt = inp.value.trim();
        if (txt === '') {
          if (isPlainObject(l.override)) { delete l.override[field]; if (!Object.keys(l.override).length) delete l.override; }
          return;
        }
        var pct = parseFloat(txt);
        if (!isFinite(pct)) return;
        pct = clamp(pct, 10, 90);
        if (!isPlainObject(l.override)) l.override = {};
        l.override[field] = Math.round(pct) / 100;
      });
    });
  }
  if (hp) bindHeightInput(hp, 'keyboardHeightPercent');
  if (hl) bindHeightInput(hl, 'keyboardHeightPercentLandscape');

  /* 内边距覆盖：整数 dp 0–150，空值删字段（override 空了就整个删掉）。 */
  function bindPaddingInput(inp, field) {
    inp.addEventListener('change', function () {
      mutate(function () {
        var l = geometryFragment(curLayout());
        if (!l) return;
        var txt = inp.value.trim();
        if (txt === '') {
          if (isPlainObject(l.override)) { delete l.override[field]; if (!Object.keys(l.override).length) delete l.override; }
          return;
        }
        var n = parseInt(txt, 10);
        if (!isFinite(n)) return;
        n = clamp(n, 0, FE.LAYOUT_PADDING_MAX);
        if (!isPlainObject(l.override)) l.override = {};
        l.override[field] = n;
      });
    });
  }
  LAYOUT_PADDING_INPUTS.forEach(function (pair) {
    var inp = $(pair[1]);
    if (inp) bindPaddingInput(inp, pair[0]);
  });

  /* 「按键定义」「动作与宏」与「弹出菜单」的列表共用同一套工具条接线。
   * wireSearch 已提到模块作用域（popup-editor.js 也要复用，见其定义处注释），
   * 这里不要再定义一份 —— 内部同名函数会遮蔽它，而那份不认识 ✕ 清空按钮。 */
  function wireAdd(inputId, btnId, opts) {
    var inp = $(inputId), btn = $(btnId), trigger = $(opts.section + '-create');
    if (!inp || !btn || !trigger) return;
    var fields = $(trigger.getAttribute('aria-controls')), filter = $(opts.section + '-filter');
    function showName(show) {
      fields.hidden = !show;
      trigger.setAttribute('aria-expanded', show ? 'true' : 'false');
      trigger.setAttribute('aria-label', (show ? '取消新建' : '新建') + opts.label);
      trigger.textContent = show ? '取消' : '新建';
      if (show) inp.focus(); else inp.value = '';
    }
    trigger.addEventListener('click', function () { showName(fields.hidden); });
    function doAdd() {
      var n = inp.value.trim();
      var bucket = isPlainObject(state.profile[opts.section]) ? state.profile[opts.section] : {};
      if (!n || bucket[n]) {
        FE.uiAlert(n ? opts.label + '已存在：' + n : '请输入' + opts.label + '名称').then(function () { if (!fields.hidden) inp.focus(); });
        return;
      }
      if (opts.openKey) ensureOpenSet(opts.openKey)[n] = true;
      if (filter && filter.value) { filter.value = ''; syncSearchClear(filter.id); }
      mutate(function () { state.profile[opts.section][n] = opts.initial(); });
      showName(false);
      scrollToDefItem(n, opts.scrollHost, {focus:true});
    }
    btn.addEventListener('click', function (e) { stopEv(e); doAdd(); });
    function nameKey(e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { stopEv(e); showName(false); trigger.focus(); }
      else if (e.key === 'Enter' && e.target === inp) { stopEv(e); doAdd(); }
    }
    inp.addEventListener('keydown', nameKey);
    btn.addEventListener('keydown', nameKey);
  }

  wireSearch('keys-filter', 'keys-search', renderKeysTab, 'keys-filter-clear');
  wireAdd('keys-new', 'keys-add', {
    section: 'keys', label: '按键定义', scrollHost: 'keys-list',
    initial: function () { return { ref: 'rime.Tab' }; }
  });

  (function wireIconsAdd() {
    var btn = $('icons-add');
    /* openIconDialog 来自 key-dialog.js（本文件之后加载）；initToolbar 在 boot() 时
     * 就跑过一遍，那时它还没定义。监听必须先挂上，可用性留到点击时再检查 ——
     * 绑定时早退会让按钮永远没有监听（曾因此「点了没反应」）。 */
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      stopEv(e);
      if (!FE.openIconDialog) return;
      var map = (state.profile && isPlainObject(state.profile.icons)) ? state.profile.icons : {};
      FE.openIconDialog({
        name: null, payload: 'svg:', taken: map,
        onChange: function (newName, newPayload) {
          mutate(function () {
            var ic = state.profile.icons || (state.profile.icons = {});
            ic[newName] = newPayload;
          });
          scrollToDefItem(newName, 'icons-list', {focus:true});
        }
      });
    });
  })();

  wireSearch('actions-filter', 'actions-search', renderActionsList, 'actions-filter-clear');
  wireAdd('actions-new', 'actions-add', {
    section: 'actions', openKey: 'openActions', label: '动作', scrollHost: 'actions-list',
    initial: function () { return { type: 'key', key: 'A' }; }
  });

  wireSearch('macros-filter', 'macros-search', renderMacrosList, 'macros-filter-clear');
  wireAdd('macros-new', 'macros-add', {
    section: 'macros', openKey: 'openMacros', label: '宏', scrollHost: 'macros-list',
    initial: function () { return [{ action: { type: 'key', key: 'BACKSPACE' } }]; }
  });

  /* 预览控件 */
  /* 修饰键模拟（四个）：键的 modifier 命中哪个枚举，就由对应开关点亮它的
   * modifierActive 状态色。Shift 额外镜像到历史字段 status.shift —— 后者还决定
   * shiftedLabel/弹出候选等语义（见 displayLabel、popupCandidates）。 */
  FE.MODIFIERS.forEach(function (m) {
    var el = $(m === 'SHIFT' ? 'pt-shift' : 'pt-' + m.toLowerCase());
    if (!el) return;
    el.addEventListener('change', function () {
      var on = !!this.checked;
      if (!state.status.modifiers) state.status.modifiers = {};
      state.status.modifiers[m] = on;
      if (!on && state.status.modifierLocks) delete state.status.modifierLocks[m];
      if (m === 'SHIFT') state.status.shift = on;
      renderPreview();
    });
    var lock = $('pt-lock-' + m.toLowerCase());
    if (lock) lock.addEventListener('change', function () {
      if (!state.status.modifierLocks) state.status.modifierLocks = {};
      if (this.checked) {
        state.status.modifierLocks[m] = true;
        if (!state.status.modifiers) state.status.modifiers = {};
        state.status.modifiers[m] = el.checked = true;
        if (m === 'SHIFT') state.status.shift = true;
      } else delete state.status.modifierLocks[m];
      autosave(); renderPreview();
    });
  });
  $('pt-composing').addEventListener('change', function () { state.status.composing = this.checked; renderPreview(); });
  if ($('pt-clear-states')) $('pt-clear-states').addEventListener('click', function () {
    Object.assign(state.status, NEUTRAL_STATUS, {shift:false, options:{}, modifiers:{}, modifierLocks:{}});
    ['composing', 'ascii', 'disabled'].concat(FE.MODIFIERS.map(function (name) { return name.toLowerCase(); })).forEach(function (name) {
      var input = $('pt-' + name); if (input) input.checked = false;
    });
    renderPreview(); autosave();
  });
  $('pt-ascii').addEventListener('change', function () { state.status.ascii_mode = this.checked; renderPreview(); });
  $('pt-disabled') && $('pt-disabled').addEventListener('change', function () { state.status.disabled = this.checked; renderPreview(); });
  /* 深浅键盘：**与主题页的槽位（light/dark）是同一个状态**，双向联动。
   * 语义上就是主题文件里的两套槽位，所以这里必须同时写 state.theme（决定键盘/编辑区
   * 的 CSS 档位）与 state.themeSlot（决定主题取哪套配色），两者本是一件事的两面。
   * 拆开写过一次，后果是"预览切了深色、主题页还在编辑浅色槽"，用户看到的值对不上。 */
  function setPreviewSlot(slot) {
    var s = (slot === 'dark') ? 'dark' : 'light';
    state.theme = s;
    state.themeSlot = s;
  }
  FE.setPreviewSlot = setPreviewSlot;
  $('pt-theme').addEventListener('change', function () {
    setPreviewSlot(this.value);
    renderPreview();
    /* 布局编辑与弹出菜单页按键即时跟随配色：只切父容器主题类，无需整块重渲染 */
    syncEditorTheme();
    if (FE.renderPopupTab) FE.renderPopupTab();
    /* 主题页若正在显示/已渲染，槽位表单也要跟着切（联动是双向的） */
    if (FE.syncThemeSlotUI) FE.syncThemeSlotUI();
    autosave();
  });
  $('pt-schema-id').addEventListener('input', function () { state.status.schemaId = this.value; renderPreview(); });
  $('pt-status-text').addEventListener('input', function () { state.status.schemaName = state.statusSample = this.value; renderPreview(); });
  /* 高度比滑杆：百分比 → 系数 → 只重渲染预览（宽/字不动）。值跟布局草稿一起持久化。 */
  (function () {
    var hr = $('pt-height'), hv = $('pt-height-val');
    function applyHeight(fromSlider) {
      var pct = hr ? Number(hr.value) : 29;
      if (!isFinite(pct)) pct = 29;
      FE.PREVIEW_HEIGHT_K = FE.heightPctToK(pct);
      state.previewHeightPct = pct;
      if (hv) hv.textContent = pct + '%';
      if (!fromSlider && hr) hr.value = String(pct);
      autosave();
      renderPreview();
    }
    if (hr) {
      hr.addEventListener('input', function () { applyHeight(true); });
      hr.addEventListener('change', function () { applyHeight(true); });
    }
    /* 草稿恢复： persisted 百分比回填滑杆（boot 时 state 已就绪，此处只做 UI 对齐） */
    if (state.previewHeightPct != null && hr) {
      hr.value = String(state.previewHeightPct);
      FE.PREVIEW_HEIGHT_K = FE.heightPctToK(state.previewHeightPct);
      if (hv) hv.textContent = state.previewHeightPct + '%';
    } else {
      FE.PREVIEW_HEIGHT_K = FE.heightPctToK(hr ? Number(hr.value) : 29);
      if (hv) hv.textContent = (hr ? hr.value : 29) + '%';
    }
    FE.applyPreviewHeight = applyHeight;
  })();
  /* 按键外观三项（圆角 / 水平间隙 / 垂直间隙）。
   * 对应 Foxy「设置 → 键盘外观」的同名设置，只影响**预览**建模，不写进任何文件。
   * 取值范围与默认值照 App（foxy-render-spec.md §2.7）：
   *   圆角 0–24 默认 6；水平 0–16 默认 3；垂直 0–16 默认 4。
   * ⚠️ 控件是**数字输入框**（不是滑杆）：这三项范围都窄，滑杆却固定占一长条横向空间，
   * 换成数字框后这一行能腾出位置给六个开关。故事件用 `input`（含上下箭头点击与手输）
   * 与 `change`（失焦/回车），并在写 state 前**夹回合法范围** —— App 端
   * `a60.e/f/g` 对越界值也是回落默认，这里夹紧更直观（用户敲 99 会看到它变回 24）。 */
  (function () {
    var binds = [
      ['pt-corner', 'pt-corner-unit', 'cornerRadius'],
      ['pt-gap-h', 'pt-gap-h-unit', 'gapHorizontal'],
      ['pt-gap-v', 'pt-gap-v-unit', 'gapVertical'],
      ['pt-main-label', 'pt-main-label-unit', 'mainLabel']
    ];
    function applyAppearance() {
      var spec = FE.KEY_APPEARANCE_SPEC;
      binds.forEach(function (b) {
        var el = $(b[0]);
        var sp = spec[b[2]];
        var v = appearanceValue(sp);
        if (el && String(el.value) !== String(v)) el.value = String(v);
      });
      autosave();
      renderPreview();
      /* ⚠️ **不要**在这里调 renderLayoutTab()：布局编辑区的 chip 与网格画布走的是
       * applyEditorKeyColors → applyKeyColors，**只管颜色、不消费几何**（圆角/间距
       * 由 CSS 的 .chip / .gedit-cell 固定），所以它们本来就不跟随这三项；
       * 而每次改数字都重建整个区段编辑器会明显卡顿。两者都不划算，故不调。 */
    }
    binds.forEach(function (b) {
      var el = $(b[0]);
      if (!el) return;
      var sp = FE.KEY_APPEARANCE_SPEC[b[2]];
      /* 范围由 index.html 的 min/max 给；这里再兜一层，防手改 HTML 后越界 */
      el.min = String(sp.min); el.max = String(sp.max);
      var commit = function () {
        var raw = el.value;
        /* ⚠️ 空串必须单独判：`Number('')` 是 **0**（不是 NaN），
         * 只写 `isFinite(raw)` 会把"清空输入框"当成"设成 0"，
         * 于是圆角被夹到 0 而不是回落默认值。 */
        var v = (raw == null || String(raw).trim() === '') ? sp.def : Number(raw);
        if (!isFinite(v)) v = sp.def;
        v = Math.max(sp.min, Math.min(sp.max, Math.round(v)));
        el.value = String(v);
        state[sp.key] = v;
        applyAppearance();
      };
      el.addEventListener('input', function () {
        if (sp.min === 0 || Number(el.value) >= sp.min && Number(el.value) <= sp.max) commit();
      });
      el.addEventListener('change', commit);
    });
    FE.applyKeyAppearance = applyAppearance;
    applyAppearance();
  })();
  /* 四个全局开关（按键边框 / 按键描边 / 滑动提示 / 上滑 / 下滑 / 侧滑）。
   * 都对应 Foxy「设置 → 主题效果」里的同名开关（SharedPreferences `foxy_theme`），
   * **不写进任何 Foxy 文件**，纯预览建模（依据见各自 state 字段的注释）。
   * 勾选后只重渲染预览 + 存草稿 —— 与那三项外观滑杆同一策略：
   * 这是"改预览怎么画"的旋钮，不是数据编辑，所以不进撤销栈。 */
  (function () {
    var toggles = [
      ['pt-border', 'keyBorderEnabled'],
      ['pt-stroke', 'keyStrokeEnabled'],
      ['pt-swipe-hints', 'swipeHints'],
      ['pt-hint-up', 'swipeHintUp'],
      ['pt-hint-down', 'swipeHintDown'],
      ['pt-hint-side', 'swipeHintSide'],
      ['pt-annotations', 'previewAnnotations']
    ];
    function applyToggles() {
      toggles.forEach(function (t) {
        var el = $(t[0]);
        if (el) el.checked = state[t[1]] !== false;
      });
      /* 逐方向开关在总开关关闭时失去意义 → 置灰并加说明（照 App 设置页的分组语义）。
       * 只改可用性，**不改值** —— 总开关重新打开时用户原来的选择要还在。 */
      var subOff = state.swipeHints === false;
      ['pt-hint-up', 'pt-hint-down', 'pt-hint-side'].forEach(function (id) {
        var el = $(id);
        if (!el) return;
        el.disabled = subOff;
        if (el.parentNode) el.parentNode.style.opacity = subOff ? '0.45' : '';
      });
      /* 「按键描边」在「按键边框」未勾选时**不可选**：描边只在 B && C 时才画
       * （`v40.smali` 的 `b()`：`z8 = B && C` 才 `setStroke`），边框关掉后
       * 描边开关没有任何可见效果，留着可勾会让人以为它还在起作用。
       * 同样**只改可用性、不改值** —— 重新勾上边框，用户原来的描边选择即恢复。 */
      var strokeEl = $('pt-stroke');
      if (strokeEl) {
        var borderOff = state.keyBorderEnabled === false;
        strokeEl.disabled = borderOff;
        if (strokeEl.parentNode) strokeEl.parentNode.style.opacity = borderOff ? '0.45' : '';
      }
      autosave();
      renderPreview();
    }
    toggles.forEach(function (t) {
      var el = $(t[0]);
      if (!el) return;
      el.addEventListener('change', function () {
        state[t[1]] = !!this.checked;
        applyToggles();
        /* 边框开关也影响键盘容器底色（altKeyboardColor ↔ keyboardColor），
         * 那是写进 CSS 变量的，renderPreview 会重算，这里无需额外处理。
         * 符号面板预览底也跟同一条规则走（symbol-preview.js 的 panelBgCss），
         * 但它只在符号页渲染；切页时会重渲染，故不必在此强制刷新。 */
      });
    });
    FE.applyGlobalToggles = applyToggles;
    applyToggles();
  })();
  function bindPreviewMode(id, setMode) {
    var input = $(id);
    if (!input) return;
    input.addEventListener('change', function () {
      var previousSplit = state.splitMode;
      setMode(input.checked);
      state.sel = null;
      renderPreview();
      if (state.splitMode !== previousSplit) renderLayoutTab();
      requestAnimationFrame(renderPreview);
    });
  }
  bindPreviewMode('pt-landscape', FE.setLandscapeMode);
  bindPreviewMode('pt-split', FE.setSplitMode);

  /* 预览 details 展开时重新测量 */
  var pd = document.querySelector('.preview-panel');
  if (pd) pd.addEventListener('toggle', function () { if (pd.open) renderPreview(); });

  /* 快捷键 */
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
  });

  /* 窗口尺寸变化 → 重渲染预览 */
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderPreview, 150);
  });

  /* 滚动 → 更新浮动工具显隐（右上撤销/重做、右下回到顶部）。
   * passive: true —— 这里只读 scrollTop、不 preventDefault，
   * 明确声明被动可让浏览器不必等回调返回即可继续滚动，避免卡顿。 */
  window.addEventListener('scroll', updateFloatTools, { passive: true });
  /* 页面加载时就对一次齐（例如刷新时浏览器恢复了上次的滚动位置） */
  updateFloatTools();
}

function walkAllActions(cb) {
  var profile = state.profile;
  function walkAction(a) {
    if (Array.isArray(a)) { a.forEach(walkAction); return; }
    if (!isPlainObject(a)) return;
    cb(a);
    if (isPlainObject(a.action)) walkAction(a.action);
    else if (Array.isArray(a.action)) a.action.forEach(walkAction);
    if (Array.isArray(a.actions)) a.actions.forEach(walkAction);
  }
  function walkGesture(g) {
    if (!isPlainObject(g)) return;
    if (g.type != null) walkAction(g);
    walkAction(g.start);
    walkAction(g.end);
    walkAction(g.endAction);
    walkAction(g.endActions);
    if (isPlainObject(g.action)) walkAction(g.action);
    else if (Array.isArray(g.action)) g.action.forEach(walkAction);
    if (Array.isArray(g.actions)) g.actions.forEach(walkAction);
  }
  function walkKeyContainer(c) {
    if (!isPlainObject(c)) return;
    ['tap', 'doubleTap', 'longPress', 'hold'].forEach(function (f) { walkGesture(c[f]); });
    if (isPlainObject(c.swipe)) FE.SWIPE_DIRS.forEach(function (d) { walkGesture(c.swipe[d]); });
    (Array.isArray(c.variants) ? c.variants : []).forEach(walkKeyContainer);
    if (isPlainObject(c.override)) walkKeyContainer(c.override);
  }
  function walkSections(sections) {
    (Array.isArray(sections) ? sections : []).forEach(function (s) {
      if (!isPlainObject(s)) return;
      if (s.type === 'rows') FE.rowsOfSection(s).forEach(function (row) { row.keys.forEach(walkKeyContainer); });
      else if (s.type === 'grid' && Array.isArray(s.keys)) s.keys.forEach(walkKeyContainer);
    });
  }
  Object.keys(profile.actions || {}).forEach(function (n) { walkAction(profile.actions[n]); });
  Object.keys(profile.macros || {}).forEach(function (n) {
    (Array.isArray(profile.macros[n]) ? profile.macros[n] : []).forEach(function (step) {
      if (isPlainObject(step) && isPlainObject(step.action)) walkAction(step.action);
      else if (isPlainObject(step) && step.type != null) walkAction(step);
    });
  });
  Object.keys(profile.keys || {}).forEach(function (n) { walkKeyContainer(profile.keys[n]); });
  Object.keys(profile.layouts || {}).forEach(function (ln) {
    var L = profile.layouts[ln];
    if (!isPlainObject(L)) return;
    walkSections(L.sections);
    if (isPlainObject(L.split)) walkSections(L.split.sections);
  });
}

/* ================================================================
 * 启动
 * ================================================================ */
/* 导出供对话框模块（key-dialog.js）使用 */
FE.h = h;
FE.clearEl = clearEl;
FE.$ = $;
/* 以下三项 + collapsibleDefItem / ensureOpenSet 供 popup-editor.js 复用：
 * 弹出菜单页要与按键定义/动作宏页**同构**（同样的搜索、同样的折叠条目外壳），
 * 各写一份必然漂移，所以共用 app.js 这套。 */
FE.defFilterValue = defFilterValue;
FE.defMatch = defMatch;
FE.appendMatchHint = appendMatchHint;
FE.collapsibleDefItem = collapsibleDefItem;
FE.ensureOpenSet = ensureOpenSet;
FE.stopEv = stopEv;
FE.showUsageDialog = showUsageDialog;
FE.scrollToDefItem = scrollToDefItem;
FE.curSections = curSections;
FE.getRowKeys = function (section, ri) { return getRowKeys(section, ri); };
/* 弹出菜单页的弹出效果预览复用：模拟按键直接套对应布局按键的 colors
 * 覆盖（与键盘预览同款语义，8 位色同样经 foxyColorToCss 转 CSS）。纯导出，不改逻辑。 */
FE.applyKeyColors = applyKeyColors;
FE.foxyColorToCss = foxyColorToCss;
/* 工具栏图标导入（toolbar-preview.js）与字体导入（font-preview.js）都要按文件读文本，
 * 这两处导出避免各自再造一个 FileReader 封装。 */
FE.readFileText = readFileText;
FE.autosaveDraft = autosave;

function placementContainer(loc) {
  /* 只读解析：不做数组行 → 对象行的转换，避免打开对话框时改动结构 */
  var section = curSections()[loc.s];
  if (!isPlainObject(section)) return null;
  if (loc.r == null) return Array.isArray(section.keys) ? section.keys : null;
  if (!Array.isArray(section.rows)) return null;
  var row = section.rows[loc.r];
  if (Array.isArray(row)) return row;
  if (isPlainObject(row)) {
    if (!Array.isArray(row.keys)) row.keys = [];
    return row.keys;
  }
  return null;
}
FE.placementContainer = placementContainer;

function movePlacement(loc, dr, dk) {
  var section = curSections()[loc.s];
  if (!isPlainObject(section) || loc.r == null) return null;
  var keys = getRowKeys(section, loc.r);
  if (dk !== 0) {
    var nk = loc.k + dk;
    if (nk < 0 || nk >= keys.length) return null;
    var tmp = keys[loc.k]; keys[loc.k] = keys[nk]; keys[nk] = tmp;
    return { s: loc.s, r: loc.r, k: nk };
  }
  if (dr !== 0) {
    var nr = loc.r + dr;
    if (nr < 0 || nr >= section.rows.length) return null;
    var item = keys.splice(loc.k, 1)[0];
    var dst = getRowKeys(section, nr);
    dst.push(item);
    return { s: loc.s, r: nr, k: dst.length - 1 };
  }
  return null;
}
FE.movePlacement = movePlacement;
/* 供测试：指针拖动的落点数据变更（目标解析依赖 elementFromPoint，另在浏览器内验证） */
FE.performChipDrop = performChipDrop;
FE.performGridDrop = performGridDrop;
/* 指针拖动基座供 popup-editor.js 复用：候选 chip 拖动排序与布局 chip 同一套手感
 * （6px 阈值 + ghost 跟随 + drop 高亮 + 拖后 250ms 内压住 click）。 */
FE.attachPointerDrag = attachPointerDrag;
FE.elemFromPoint = elemFromPoint;
FE.findAncestor = findAncestor;
FE.clearAllDropMarks = clearAllDropMarks;
FE.pointerDragSuppressClick = pointerDragSuppressClick;

function boot() {
  state.cacheRestoring=true;
  initTabs();
  initSiteTheme();   /* 网页配色先落类，避免首屏闪一下错误的主题 */
  initToolbar();
  var loaded = false;
  try {
    var draft = localStorage.getItem(LS_KEY);
    if (draft) {
      var d = JSON.parse(draft);
      if (d && isPlainObject(d.profile)) {
        state.profile = FE.normalizeProfile(d.profile);
        state.recoveredWorkspace=d.workspace||null;
        state.folderDefs=d.folderDefs||null;state.folderLayoutPath=d.folderLayoutPath||null;state.folderPlan=d.folderPlan||null;
        state.recoveredEdit = d.pendingEdit || null;
        state.recoveredJson = typeof d.pendingJson === 'string' ? d.pendingJson : null;
        state.exportBaselines = isPlainObject(d.exportBaselines) ? d.exportBaselines : {};
        state.fileName = d.fileName || 'foxy-layout.json';
        state.layoutName = (d.layoutName && d.profile.layouts[d.layoutName]) ? d.layoutName
          : (d.profile.layouts['default'] ? 'default' : Object.keys(d.profile.layouts)[0] || null);
        loaded = true;
      }
    }
  } catch (e) { /* 草稿损坏则回退 */ }
  if (!loaded) {
    var p = JSON.parse(FE.DEFAULT_PROFILE_TEXT);
    FE.normalizeProfile(p);
    state.profile = p;
    state.layoutName = 'default';
    state.fileName = 'default.json';
    state.popupProfile = JSON.parse(FE.DEFAULT_POPUP_TEXT);
    state.popupFileName = 'default.json';
  }
  /* 弹出菜单草稿与分体模式（popup-editor.js 随后加载时会再归一化） */
  try {
    var draft2 = localStorage.getItem(LS_KEY);
    if (draft2) {
      var d2 = JSON.parse(draft2);
      if (d2 && d2.popupProfile) {
        state.popupProfile = d2.popupProfile;
        state.popupFileName = d2.popupFileName || 'popups.json';
      }
      /* 主题 / 符号草稿：**只在草稿里确实有值时才赋值**，
       * 保持「未导入 = null」—— 否则刷新后一份没导入过的主题会凭空出现。 */
      if (d2 && d2.themeProfile) {
        state.themeProfile = d2.themeProfile;
        state.themeFileName = d2.themeFileName || 'theme.json';
      }
      if (d2 && (d2.themeSlot === 'light' || d2.themeSlot === 'dark')) {
        state.themeSlot = d2.themeSlot;
        /* 预览深浅档位与主题取色槽位由 setPreviewSlot 双写；恢复也必须
         * 双写，否则刷新后外壳仍停在默认 light 而颜色已来自 dark。 */
        state.theme = d2.themeSlot;
        var themeCtl = $('pt-theme');
        if (themeCtl) themeCtl.value = state.theme;
      }
      /* 符号按**复数槽**恢复：三类 catalog 各自独立。旧草稿（单数 symbolProfile）
       * 兼容迁移到 profiles 里，别让老用户的草稿白丢。 */
      if (d2 && FE.isPlainObject(d2.symbolProfiles)) {
        state.symbolProfiles = d2.symbolProfiles;
        state.symbolFileNames = FE.isPlainObject(d2.symbolFileNames) ? d2.symbolFileNames : null;
        state.symbolLegacy = FE.isPlainObject(d2.symbolLegacy) ? d2.symbolLegacy : null;
      } else if (d2 && d2.symbolProfile) {
        var legacyKind = d2.symbolKind || 'symbols';
        state.symbolProfiles = {};
        state.symbolProfiles[legacyKind] = d2.symbolProfile;
        state.symbolFileNames = {};
        if (d2.symbolFileName) state.symbolFileNames[legacyKind] = d2.symbolFileName;
      }
      if (d2 && d2.symbolKind) state.symbolKind = d2.symbolKind;
      state.splitMode = !!(d2 && d2.splitMode === true);
      state.landscapeMode = !!(d2 && d2.landscapeMode === true && !state.splitMode);
      syncPreviewModeControls();
      if (d2 && d2.includeType === false) state.includeType = false;
      if (d2 && isFinite(Number(d2.previewHeightPct))) {
        state.previewHeightPct = Math.max(10, Math.min(90, Number(d2.previewHeightPct)));
      }
      if (d2) state.previewAnnotations = d2.previewAnnotations === true;
      /* 按键外观三项：只接受**合法范围内**的值，越界/非法一律保持 state 里的默认
       * （与 App 端 `a60.e/f/g` 判定非法后回落默认同口径）；
       * 真正兜底在 FE.appearanceValue 里，这里只是不让脏值进 state。 */
      if (d2) {
        var apSpec = FE.KEY_APPEARANCE_SPEC;
        Object.keys(apSpec).forEach(function (k) {
          var sp = apSpec[k], v = Number(d2[sp.key]);
          if (isFinite(v) && v >= sp.min && v <= sp.max) state[sp.key] = v;
        });
        /* 全局开关四项（纯预览设置）：用 `!== false` 还原 —— 缺省即 App 默认 true，
         * 所以**只有草稿里明确写了 false 才算关**。旧草稿没有这几个键时自动保持默认开启。 */
        ['swipeHints', 'swipeHintUp', 'swipeHintDown', 'swipeHintSide'].forEach(function (k) {
          if (d2[k] === false) state[k] = false;
          else if (d2[k] === true) state[k] = true;
        });
        if (d2.keyBorderEnabled === false) state.keyBorderEnabled = false;
        else if (d2.keyBorderEnabled === true) state.keyBorderEnabled = true;
        if (d2.keyStrokeEnabled === true) state.keyStrokeEnabled = true;
        else if (d2.keyStrokeEnabled === false) state.keyStrokeEnabled = false;
        /* 工具栏预览（纯预览设置）：开关用 === true/false 还原，
         * 导入的图标是普通对象（清洗过的 SVG 标记），直接吃回来。
         * 旧草稿里的 previewToolbarExpanded 已废弃（不再有展开/收起两态），读到也忽略。 */
        if (d2.previewToolbar === false) state.previewToolbar = false;
        else if (d2.previewToolbar === true) state.previewToolbar = true;
        if (FE.isPlainObject(d2.toolbarIcons)) state.toolbarIcons = d2.toolbarIcons;
        if (FE.isPlainObject(d2.toolbarConfig)) state.toolbarConfig = d2.toolbarConfig;
        if (FE.isPlainObject(d2.toolbarLabels)) state.toolbarLabels = d2.toolbarLabels;
        if (FE.isPlainObject(d2.toolbarRaw)) state.toolbarRaw = d2.toolbarRaw;
        if (FE.isPlainObject(d2.folderToolbar)) state.folderToolbar = d2.folderToolbar;
        if (typeof d2.folderDefsPath === 'string') state.folderDefsPath = d2.folderDefsPath;
        if (typeof d2.folderPopupPath === 'string') state.folderPopupPath = d2.folderPopupPath;
      }
    }
  } catch (e2) { /* 忽略 */ }
  state.validation = FE.validateProfile(state.profile);
  /* 草稿恢复后对齐三项外观滑杆（initToolbar 已在其之前跑过一遍，值为默认）。
   * 复用 FE.applyKeyAppearance —— 它同时回填滑杆文字与重渲染，别在这里手写一遍。 */
  if (FE.applyKeyAppearance) FE.applyKeyAppearance();
  /* 全局开关的复选框同样要在草稿恢复后回填（initToolbar 跑在恢复之前，
   * 那时勾的是一律默认值）。复用 FE.applyGlobalToggles，别在这儿重写一遍回填与置灰。 */
  if (FE.applyGlobalToggles) FE.applyGlobalToggles();
  /* 草稿恢复后对齐高度滑杆：initToolbar 跑在恢复之前，滑杆还是默认值，
   * 这里按恢复出的百分比回填并换算 K（否则刷新后高度回到 31%）。 */
  try {
    var hhr = $('pt-height'), hhv = $('pt-height-val');
    if (state.previewHeightPct != null) {
      if (hhr) hhr.value = String(state.previewHeightPct);
      FE.PREVIEW_HEIGHT_K = FE.heightPctToK(state.previewHeightPct);
      if (hhv) hhv.textContent = state.previewHeightPct + '%';
    }
  } catch (e3) { /* 忽略 */ }
  /* 首屏对齐预览面板外壳：默认页签是「布局编辑」，但草稿恢复或将来改默认页时
   * 这里保证标题/开关组/图例与 state.activeTab 一致（幂等，重复调无害）。 */
  syncPreviewPanelChrome();
  renderAll();
  state.cacheRestoring=false;
}

boot();
})();
