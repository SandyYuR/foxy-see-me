# AGENT.md：foxy-editor 代理前置规则

本文件是 `foxy-editor/` 的改动前前置注入词。它只保留代理立即需要执行的当前规则；历史背景、旧实现和取舍证据见 [`docs/history/project-history.md`](docs/history/project-history.md)。

## 1. 开始前必须知道

- 这是 Foxy 的纯前端、零构建、零运行时依赖编辑器；`index.html` 必须可以直接用 `file://` 打开。
- 格式规则以 `skills/SKILL.md` 和 `skills/*.schema.json` 为准，不要凭 UI 直觉修改 Foxy 语义。
- 当前 App 对齐版本是 `0.0.1-20f1709`。已核实的符号类型、文字缩放、原生编辑命令与主题字段差异见 [对齐记录](docs/app-alignment-20f1709.md)；这些新版差异以源码记录为准，不改写上游 Schema。
- 不要把本工具扩展成 Foxy App 的全局设置页。主题文件可以编辑，但全局主题选择、跟随系统等设置不在范围内。
- 不要用 f5a-see-me 的数据格式替换 Foxy 格式；只借鉴交互方式。
- 宽松 JSON 导入是当前能力：检查、修复并提示；导出保持严格 JSON。
- 项目历史中的旧数字和旧实现只用于追溯，不能覆盖当前源码、测试和本文件的现行规则。

## 2. 两份文件必须同步

同一份 `AGENT.md` 存在于：

- `<工作区根>/AGENT.md`：整个工作区的便捷副本；
- `<工作区根>/foxy-editor/AGENT.md`：仓库内权威副本。

两份必须逐字节相同。只编辑仓库内副本，然后在 `foxy-editor/` 目录运行：

```bash
node tools/check-agent-sync.js --write
node tools/check-agent-sync.js
```

根目录副本不属于 `foxy-editor` 仓库，不能单独编辑后当作项目改动。

## 3. 当前验证门槛

改任何代码、示例、解析逻辑或 UI 后，至少运行：

```bash
node test/test-core.js
node test/test-ui.js
```

当前基线是 core 964、UI 1709，两个套件都必须 0 失败。工作区重构将旧弹窗展示断言改为面板断言，移除了候选嵌入立即提交的旧断言；`node test/test-workspace.js` 共 40 项事务回归。Foxy 数据契约门禁：

```bash
node test/conformance-adapter.js   # conformance v1 共 46 项检查，必须全过
```

`conformance/` 是 Foxy 作者提供的可执行数据契约（`conformance/README.md`）：给定输入 JSON，Foxy 端的编译结果必须与 `cases/<case>/expected.json` 逐字段一致。它是 Foxy 语义的权威判据，`skills/SKILL.md` 与它冲突时以契约为准。改过解析、变体、手势、网格或校验逻辑后必须重跑。

涉及对话框控件、下拉选中态或保存写回时，DOM 桩之外还要跑真实浏览器冒烟（本机 Edge / Chrome headless + CDP，零依赖）：

```bash
node tools/macro-ref-smoke.js   # 宏调用 / 动作名「显示即已选」两条入口路径都写对 {macro: 名称}；动作编辑器写 switch_layout_once 不被降级成 switch_layout；导出的 JSON 能原样载回（once 保留、校验零错误）
node tools/workspace-smoke.js   # 属性面板、刷新缓存、无效草稿、手机视口与真实触摸事件
node tools/inspector-feedback-smoke.js # 45 项：常驻面板、等高、滚动、模式切换、大弹窗、还原和分栏缓存迁移
node tools/interface-copy-smoke.js # 19 项：用户文案、主题说明与七个标签页默认展开
node tools/editor-consistency-smoke.js # 53 项：统一提交校验、草稿移动、六类 JSON 导出、列表返回与手机当前键预览
node tools/batch-editor-smoke.js # 33 项：多选、部分粘贴预览/取消/应用、整行复制、手机触摸与短视口
node tools/app-alignment-smoke.js # 新版符号类型、单行缩字与响应式尺寸、背景参数、原生命令、导出和刷新恢复
node tools/editor-review-smoke.js # 54 项：符号撤销、分类型 JSON 草稿和旧缓存、异步导入、文字空白、连续参数编辑及手机文字草稿
node tools/theme-package-smoke.js # 77 项：水彩/蓝狐狸实包配对切换、工具栏保真/下载/撤销/刷新、功能键 SVG 完整入 icons 与布局下载重载、真正缺图时文本回落；可传包目录路径
```

按改动范围追加：

```bash
node test/test-color-source.js   # 改过 color-source.js 或颜色链路
node test/check-real-files.js    # 改过示例、解析、导出或格式对齐
node tools/build-examples.js     # 改过 examples/ 或示例打包映射
```

颜色测试当前基线为 129；真实文件体检当前覆盖 49 个文件且必须 0 错。涉及拖动、取色、对话框关闭、滚动恢复、真实触摸或视口溢出时，测试桩通过不够，还要在真实浏览器中补验。

批量操作逻辑回归：`node test/test-batch.js` 共 49 项，覆盖继承字段替换、引用保留、行/网格/分体、整批撤销、过期计划与整行复制约束。

主题套件回归：`node test/test-package-import.js` 419 项（资源隔离、共享定义、功能键 SVG 绑定与往返、缺图警告）、`node test/test-toolbar.js` 15 项（工具栏保真与编辑事务）、`node test/test-font-import.js` 8 项（字体异步覆盖与失败恢复）。

## 4. 数据与架构不变量

- 唯一状态源是 `FE.state`；新增状态字段要放在统一 state 定义中并说明用途。
- 数据变更必须走 `mutate(fn)`，由它负责快照、执行、`afterChange()`、重校验和刷新。
- layout 与 popup 的撤销快照要一起恢复；不要为 popup 或符号面板另建互相独立的历史栈。
- 纯逻辑函数通过 `FE.xxx` 导出；跨文件调用用 `if (FE.xxx)` 保护加载顺序。
- 渲染和编辑器消费 `FE.compileSections(sections, status, scope)` / `FE.compileLayout(profile, layoutName, opts)` 的编译产物，不要在新渲染处自行解析或调用 `evalPlacement`。
- 解析类函数显式接收并向下传递 `scope`，不要临时覆盖全局 `state.profile`。
- DOM 使用项目已有的 `h`、`clearEl` 和模块模式；新增节点同时更新 `test/dom-stub.js` 的 `buildSkeleton()`。
- 新增脚本模块时同步 `index.html` 的 `<script>` 顺序、`test/test-core.js` 和 `test/test-ui.js` 的 `load()` 列表。
- 按键表单位于 `key-editor.js`，手势表单位于 `gesture-editor.js`，编辑会话位于 `edit-session.js`，面板与缓存位于 `workspace.js`。`key-dialog.js` 保留通用窗口、动作编辑器、选择器与状态变体。`workspace.js` 必须在各可选编辑模块之后加载。
- 顶栏的绿色草稿提示与副标题同一行右侧；布局、popup、主题、工具栏、符号的导入/导出保留各自模块入口，不提升布局文件为全局入口。
- 未应用会话不进入正式文档；取消不能遗留子控件的立即提交。候选在独立 popup 页编辑。自动保存同时保留未应用文本，恢复期间禁止初始化写入覆盖旧缓存；缓存恢复不等于应用。
- 属性窗默认显示，桌面未选键时内部各分栏收起且禁用；关闭状态与选择状态独立。预览键打开右侧面板，下方行区段/网格键打开大对话框。手机空面板随页面排列且隐藏禁用分栏，功能页导航在预览上方；选键才用底部浮层，并在滚动表单之外保留当前键草稿预览。
- 属性面板与大对话框都通过 `FE.createKeySession` 校验和提交。大对话框的移动先暂存，保存时与字段修改一起写入一次撤销记录，取消不得改变文档。定义列表打开属性窗时确保编辑标题可见，关闭后恢复列表位置与对应定义焦点。
- 七类文件导出都经过 `FE.guardFileExport` 检查未应用 JSON；只能在明确选择已应用内容或 JSON 应用成功后下载。文件状态必须区分未应用草稿与已应用内容的下载状态。
- `batch-editor.js` 的多选仅面向放置位置；复制内容与选择属于页面临时状态，不导出、不缓存、不接管系统剪贴板。文档改变清空选择，切换布局/片段/功能页退出多选，导入新布局清空复制来源。手机显式多选与 Ctrl/Command 点击共用同一逻辑，多选时禁用排列拖动。
- 部分粘贴先生成显式 profile 计划、校验并展示影响范围，确认后检查版本再通过一次 `FE.mutate` 提交；取消不修改文档。外观只含 `textSize`/`hintTextSize`/`colors`，附加手势只含 `swipe`/`doubleTap`/`longPress`/`hold`/`drag`，不能写入 `tap`/`modifier` 或几何字段。先在目标 override 中清空对应继承字段，再写直接值，保持 `drag.ref` 等引用语义；不改共享定义、目标变体或独立 popup。
- 复制整行保留数组/对象形式与行元数据，使用统一事务和布局校验；禁止绕开 `text_editor` 单行约束。新增模块仍须同步 DOM 桩和测试加载列表。
- 横屏/分体等预览模式切换不关闭面板；失效选择清空并暂存草稿，重新选择原键时恢复。普通控件焦点变化不能当作取消按键选择。
- 属性面板的字段重建保留滚动和分栏开合状态；页面主分栏的开合缓存使用固定标识（workspace v2），不能按全页 details 顺序恢复，否则右侧动态分栏会污染七个功能页。
- 七个功能页主分栏默认展开，保持用户手动开合。旧 workspace v1 的 openDetails 顺序数组只丢弃界面开合部分，不丢文档或草稿。
- 还原默认由 `workspace-reset.js` 在备份成功后仅清理本编辑器的两个存储键，保留撤回入口。用户可见文案保留操作与作用范围，源码定位、渲染常量等放到文档或代码注释。

## 5. Foxy 语义与校验

- 字段优先级固定为：定义链 < `override` < 直接字段。
- 保存时按现有约定扁平化 `override`，不要改变解析结果。
- `null` 按 Foxy 语义处理：它可能清空标签、恢复默认权重或清除颜色；`tap: null` 保留继承的点击动作。
- `drag: null` 删除整条拖动手势；`swipe` 与 `drag` 的方向置 `null` 只删该方向，其余方向保留。
- 变体条件按三态求值（真 / 假 / 中性），不要退化成布尔：未在活动 schema 声明的选项名是中性，未知条件关键字才是不匹配。求值入口是 `FE.condResult`，摘要入口是 `FE.condSummaryText`。
- `modifier` 是 SHIFT / CTRL / ALT / META 四值枚举（大小写不敏感），既是 `key.action` 里 `type: "modifier"` 的 `modifier`，也是键/override/变体上的 `modifier` 字段；后者显式 `null` 表示「这个位置不是修饰键」。取值来源只有 `FE.MODIFIERS` + `FE.canonicalModifierName`（另有 `FE.isModifierName`），不要另抄一份数组。
- 声明了 `modifier` 的键长按会隐式锁定该修饰键，不写 `longPress` 也成立；写了显式 `hold` 手势则关闭该回退。没有 `modifier` 的原始键（如 `rime.Alt_L`）长按只发本键、不参与锁定。编辑器不建模按压时长，因此这条语义不产生校验规则（`hold` 与 `longPress` 仍互斥报错），只在键对话框给提示。
- 预览的修饰键模拟表是 `state.status.modifiers`（四值布尔）；`status.shift` 是历史字段，决定 `shiftedLabel` / 弹出候选，并作为 SHIFT 的镜像。判定某键是否进入 `modifierActive` 一律走 `FE.keyStateOpts` + `FE.statusModifierOn`，不要在任何渲染处写死 `'SHIFT'`。
- `switch_layout_once` 与 `switch_layout` 字段完全相同（`layout`），语义是临时层：下一次有效输入后自动回到切换前的布局。凡是按 `switch_layout` 分支处理动作的地方都要同时覆盖它——`FE.actionDisplay` 摘要、`FE.validateAction` 校验（`js/app.js:1124` 内部函数，导出名是 `FE.validateAction`，不是 `checkAction`）、布局重命名时的 `walkAllActions` 引用改写、`FE.buildActionEditor` 的类型选项与 `getValue`（返回时保留原 type，不要降级成 `switch_layout`）。动作类型白名单只有 `js/app.js` 的兜底报错与 `js/key-dialog.js` 的类型选项表两处。注意 `skills/*.schema.json` 是上游产物，其 `type` enum 尚未包含 `switch_layout_once`，不要自行扩枚举。这样不会挡住保存/加载：编辑器没有 schema 驱动的校验链（不加载 `*.schema.json`、无 ajv / fetch / `$ref` 解析），校验一律走自研的 `FE.validateAction`（`js/app.js:1124`）与 `FE.validateProfile`（`js/app.js:1265`）。
- `modifierStates` 只对带 `modifier` 的键有意义（含 `foxy.Shift`）：状态槽是 `off` / `oneshot` / `locked`（`FE.MODIFIER_STATE_SLOTS`），每槽只允许 `icon` 与 `label`（`FE.MODIFIER_STATE_FIELDS`）。它只改外观，不改修饰键行为与手势；状态外观在变体与 `override` 之后生效；`icon` 优先于 `label`，`icon: null` 才显示该状态的 label，`label: null` 清成空串；`"locked": null` 移除该状态继承的自定义，`"modifierStates": null` 清全部继承；没有这个字段时老布局行为不变（含内置 Shift 锁定图标）。求值入口是 `FE.modifierStateOf` / `FE.modifierStateAppearance`，键面覆盖在 `compileKeyItem` 里写 `item.stateLabel`（空串也算覆盖，渲染处用 `item.stateLabel !== undefined` 判断）。编辑器在键编辑器里给三个横向槽（Default / Modifier active / Modifier locked），只写草稿，点「应用」才进文档。
- 变体抑制用 `remove: true`：只在 placement（含 `override.variants`）里有效，用来屏蔽一条**继承**变体而不删键。条件按结构比较（`FE.structKeyOf`），写法不同但逻辑等价的 `when` 不可互换；legacy「只有 `when` 一个键」的写法也按掩码处理（`FE.isVariantMask`）。掩码只能有 `when` 与 `remove`，`remove` 必须是 `true`；`FE.applyVariants` 跳过掩码项与被掩码命中的继承项，`mergePatch` 不把 `remove` 合进 eff。按键定义与命名布局变体里写 `remove` 要报错（前者没有可屏蔽的继承变体，后者不是命名布局变体特性）。
- 宏步骤可以直接引用按键定义：`{ "ref": "rime.a" }`（`FE.macroStepToDraft` 的 `form: 'keyref'`，反向是 `FE.macroValueToStep`）。裸字符串仍是动作名、`{ "action": 名 }` 是动作引用、内联对象是动作本身；引用按名字保留、执行时解析，不要在解析布局时展平。动作编辑器的 `keyref` 形态由 `opts.allowKeyRef` 打开（只有宏步骤传），按键名用带 datalist 的文本框而不是下拉，因为引用可以指向共享定义里的键。
- 布局 `override` 的内边距字段是 `sidePaddingDp` / `sidePaddingLandscapeDp` / `bottomPaddingDp` / `bottomPaddingLandscapeDp`（`FE.LAYOUT_PADDING_FIELDS`），整数 dp 0–150（`FE.LAYOUT_PADDING_MAX`），省略走常规设置回落；输入框清空就删字段，`override` 空了整个删掉。
- `app` 命令除 `FE.APP_COMMANDS` 表里的名字，还接受插件注册的 `js.<appId>`（`FE.isPluginAppCommand`，形如 `js.rewrite`）与 `paste` / `copy` / `cut` / `select_all`；校验入口是 `FE.appCommandExists`，不要另写正则或白名单。`keyboard_layout` / `layout_profile` / `layout_picker` 已在命令表里。
- 键的 `icon` 只有 backspace / shift / enter / return 是内置名；其余名字先查 profile 顶层 `icons`，再看是否 `svg:` / `xml:` 内联载荷；查不到就不画图标（回落文本），不要报错。
- 预览工具栏的选项开关组（`#pt-options`，由 `FE.renderPreviewOptionToggles` 生成）只列「常开选项 `FE.ALWAYS_ON_OPTIONS` + `FE.validateProfile().optionNames` 里出现过的名字」。条件里一个选项名都没有时**整组隐藏**：那时勾选改的是没人读的键，摆出来只会像坏了。勾选只写 `state.status.options[n] = true`，取消勾选直接删键（不留 `false`），经 `FE.optionState` / `FE.condResult` 影响按键与布局变体；不写进导出的 JSON，也不参与校验。
- `FE.validateProfile` 的 `errors` / `warnings` 字符串数组是兼容 API，不能删除或改类型。
- `issues` 是与旧数组等长的结构化结果，保留 `level`、`message`、`path`、`code` 和点击定位坐标。
- 新校验规则必须同时提供稳定 code 和定位信息；合并 issue 时不能丢坐标。
- 导入使用 `FE.inspectJsonText`、`FE.sanitizeJsonText`、`fixJsonText` 的既有路径；修复失败要如实报告。

## 6. 预览与网格护栏

- `FE.MAX_GRID_CELLS = 4000` 按实际要创建的 DOM 节点数保护，不按网格面积或旧阈值截断。
- 网格轨道使用 `minmax(0, …fr)`，键标签单行；间距和字号随格子尺寸缩放，不写死固定值。
- `rowHeights.length` 必须等于 `rows.length`，否则 Foxy 可能丢弃整个布局。
- 行读取使用 `FE.rowsOfSection`、`getRowKeys(section, ri)` 和归一化结果；不要假设每行都是数组。
- 分体和横屏是不同模式：`splitMode` 编译 split，`landscapeMode` 只加宽正常 sections，两者互斥。
- 分体尺寸使用 `portraitW` 与 `unit = portraitW / 10`；不要在 JS 与 CSS 两边重复乘宽度。
- 不给 `.kb` 宽度加 transition；切换模式后按现有 rAF/重新测量流程取尺寸。

## 7. 对话框、控件和历史

- `close()` 只做已获许可后的内部关闭；用户主动关闭必须用 `requestClose()`；跳转类动作使用 `leaveThen(fn)`。
- 新编辑类对话框接入 `FE.snapshotGuard` 和 draft 改动检测；无改动时 `onBeforeClose` 同步返回 `true`。
- 使用 `FE.uiAlert`、`FE.uiConfirm`、`FE.uiPrompt`，不要调用浏览器原生提示框。
- `FE.buildActionEditor(spec, opts)` 是按键、popup、动作和宏共用的动作编辑器，不重复造步骤控件。
- `text / commit` 的 text 与 `commit_text` 的 argument 使用多行文字控件，必须保留首尾空白、纯空白和换行；未改内容保留原始 CRLF。不要对文字载荷 trim。恢复旧表单时仅允许 `action-text-input` 从原 INPUT/text 草稿迁移，保留其它字段的 tag/type 检查。
- 控件局部修改走 `opts.commit` / `commitActionEdits()`，只静默写回、压历史、重校验和刷新 JSON；结构变化才走 `mutate()`。
- `beginGesture()` / `endGesture()` 将连续取色合并为一次历史；颜色行的 apply 必须幂等。
- jscolor 的 Foxy `#AARRGGBB` 写 CSS 前转为 CSS `#RRGGBBAA`；颜色控件重建后重新安装 picker。
- 「界面上看起来已选中的」必须等于「保存出去的值」：下拉一渲染就必然显示某项，所以重建字段区的函数要在渲染时把首项回写进内部状态（`if (!macroName && names.length) macroName = names[0];`），保存时以 DOM 显示值为准（`area._macroSel.value`）。只在 `change` 里更新内部变量会造成「显示已选、状态为空」，用户撞上「请选择宏」却无从下手；宏调用与动作名两条来源都要按此写，`js/popup-editor.js` 的 `sel.value = draft.actionName || acts[0] || ''; draft.actionName = sel.value;` 是同一范式。
- 手势对话框重建字段区前先作废旧控件引用（`area._actSel = null; area._macroSel = null;`）；`FE.snapshotGuard` 快照要按当前来源过滤（`modeSel.value === 'macro' ? macroName : null`），否则切过去再切回来会被判成有未保存改动。


## 8. 文件、引用和示例

- 布局、popup、definitions、theme、symbol 数据要区分文件类型；不要把 `symbols`、`emoji`、`kaomoji` 当布局名。
- 多文件导入通过 `FE.planFolderImport(entries)` / `FE.buildProfileFromPlan(plan, layoutPath, defsPath)` 规划，definitions 合并不修改输入对象。plan 识别 `foxy.toolbar` / `foxy.keyboard-theme` / `foxy.symbols` / `foxy.emoji` / `foxy.kaomoji`（类型枚举与 App 的 `t90.java` 一致），非 JSON 文件进 `plan.assets`，多份共享定义进 `plan.definitionsList`（默认 `default.json`，`defsPath` 可切换）。
- `foxy.toolbar` 是独立可编辑文件：`toolbar-editor.js` 调整 main / expanded 顺序与显示名，`FE.exportToolbarText()` 独立导出；原文与基线存在 `state.toolbarRaw`，`FE.toolbarDocFromStore` 只更新有变化的字段，保留字典/数组按钮表、原始 SVG、动作、containers、其他分组与未知字段。配置、名称、SVG 的变更走统一 mutate / snapshot / restore / autosave；激活态仅预览、不进入文档历史。
- 常驻「导入主题文件夹」读取 JSON 与 SVG 文本、保留字体 File；布局切换通过 `FE.resourcesForLayout` 限定同包及祖先标准目录的共享 JSON，禁止借用兄弟包；definitions 下拉也仅列可用范围。切包清旧配色/工具栏/字体，再装配新资源；字体导入过期结果返回 stale，不允许旧异步读取覆盖新选择。
- 工具栏 JSON 中的 icon / activeIcon 优先，散装 SVG 仅按 `FE.toolbarIconMatch` 精确映射补缺。功能键目录的 SVG 由 `FE.mergeFunctionKeyIcons` 合入 profile.icons：已有本地/共享定义或显式清空优先；命名绑定只接受确切文件名或同 ref 放置位置内联 SVG 的完整内容一致证据，不能按包目录名、用途或相似图形猜测。冲突不绑定，不改动作/变体/未声明状态；图标随布局导出和草稿保存。真正未知图标逐项警告并回落文字。资源范围、导出与恢复边界见 `docs/theme-package-import.md`。
- 图标载荷的 `svg:` / `xml:` 前缀可有可无（App 端 `f52.java` 也是先找前缀、没有就原样用）。编辑器用 `FE.isBareIconMarkup` 认裸 `<svg …` / `<?xml …`，校验只 warn 不 err，图标对话框保存时自动补 `svg:` 前缀。
- 单文件、示例或 JSON 导入后清空 `state.folderPlan`、`state.folderDefs`、`state.folderLayoutPath`、`state.folderHint`。
- 导出分包使用 `FE.splitProfileForExport()`；未改共享项回到 definitions，改动项留在布局文件。
- `FE.buildRefIndex(profile, popupProfile)` 必须覆盖 key、action、macro、icons 四类；对象就地修改后显式 `invalidateRefIndex()`。
- 顶层 `icons` 与 `definitions.json` 的 `icons` 一起走 `FE.mergeDefinitions` / `FE.splitProfileForExport`，不要另开一条合并路径。
- 示例既是用户入口也是测试语料。修改 `examples/` 后先跑 `node tools/build-examples.js`，再跑 core、UI 和真实文件体检。
- `tools/build-examples.js` 要保留 layout、popup、theme、symbol 的分类映射；不要用会误伤颜文字的正则删除字符串内 `//`。

## 9. 主题、符号和响应式界面

- 主题颜色优先级为：布局状态色 > 布局每键 `colors` > 主题 `keyTypes` > 主题全局色。
- 预览工具栏的边框、描边、滑动提示开关只影响预览，不写入主题 JSON；关闭阴影时显式写 `none`。
- 预览第一行的 Shift / Ctrl / Alt / Meta 是修饰键模拟开关（`#pt-shift` / `#pt-ctrl` / `#pt-alt` / `#pt-meta`），只影响当前声明了同名 `modifier` 的键；新增开关要同步 `test/dom-stub.js` 的状态组桩。
- `candidateBarColor` 按 `key_border_enabled` 决定是「候选栏/工具栏容器底色」还是「同键盘底色」；`accentColor` 是工具栏选中态。
- 符号面板选中分组的文字/背景分别走 `symbolTabHighlightTextColor` / `symbolTabHighlightColor`；新版 `mv.c` 缺省保留独立内置默认色，不再继承用户的工具栏/候选色。`FE.THEME_FIELD_FALLBACK` 仅用于缺键时 `waterRippleColor` / `preeditHighlightColor` 继承 `accentColor`，显式 null 则保留内置默认。
- 主题有 33 个有效颜色字段，另保留旧 `popupBorderColor`，故表单为 34 项；`FE.THEME_BACKGROUND_FIELDS` 是背景参数，不能作为未知颜色报警。三类背景配置位于 light/dark 槽，修改走 mutate，保留未知字段。
- 背景控件在同一主题对象与配色槽内就地回填数值，不能在每次 change 时重建；否则原生方向键步进和 Tab 会失焦。切换主题对象或槽位时才重建。
- 键盘上方工具栏预览由 `js/toolbar-preview.js` 画在 `#preview-toolbar`，而 `#preview-toolbar` **嵌在 `#preview-kb` 内部**、是键盘面板最上面那一行（实机同底色同宽度，单独成条会假造出宽度/底色差异）。它不自带宽度、圆角和底条；`renderPreview` 里 `clearEl(host)` 之后必须把它挂回首个子节点，**符号面板页同样要挂回并重画一次**（实机打开符号面板时工具栏不会消失，`app.js` 符号分支 `host.insertBefore(toolbarHost, host.firstChild)` + 再调一次 `FE.renderPreviewToolbar`，两页签用同一个 unit → 切换不跳变）。**不再有展开/收起两态**（用户口径 m08645）：`FE.toolbarAllIds(cfg)` 把 `main` + `expanded` 去重保序拼成**一条完整列表**（按 `FE.TOOLBAR_SAME_BUTTON` 的按钮身份去重：`theme` 与 `keyboard_tools` 是实机同一个按钮，同 label「主题」、同 `ic_tool_theme`、同点击 `r5.a`，见 `at0.java:1440` / `:1447-1450`；先出现者保留，默认留下主组的 `keyboard_tools`），全部按钮一次画在同一行里，**不会出现两个一模一样的主题按钮**；行尾**没有**展开/收起箭头，也不给它留 `padding-right`（留了会凭空多出可滚动量），所以工具栏高度与行数在任何操作下都不变；装不下时由轨道横向拖动查看。`keyboard_tools` 有图标（实机 `r71.f0` 复用 `ic_tool_theme`，显示名取 `tool_theme`=「主题」），不是纯文字 chip；主题包只给了「主题2.svg」时靠 `FE.TOOLBAR_ICON_ALIAS = { keyboard_tools: 'theme' }` 借用同一枚图标 —— **不允许一边主题图标一边内置调色板**，`theme` 自己有图标时别名不覆盖它。`rime_switches` 走**文字 chip**（实机 `iconRes = 0`，`at0.java:1533-1573`），文字取该 switch 的 `states` 项，**文案以 App 源码为准**：内置 `pinyin_simp.schema.yaml` / `stroke.schema.yaml` 里 `ascii_mode` 是 `reset: 0`、`states: [ 中文, 西文 ]`，故 `RIME_STATES = ['中文', '西文']`（写原字，不缩写不取首字）并按 `state.status.ascii_mode` 取值，跟着 `#pt-ascii` 复选框联动（`change` 已走 `renderPreview()`）；文字 chip 必须 `flex:0 0 auto` + `white-space:nowrap`，否则被 flex 压扁/裁切。
- 工具栏是**横向滚动轨道**：结构 `.kbt`（= `#preview-toolbar`，宽度=键盘面板宽）> `.kbt-track`（`overflow-x:auto`，唯一滚动视口）> `.kbt-row`（`width:max-content` + `min-width:100%` + `nowrap` + `space-around`）；chip 一律 `flex:0 0 auto` **不收缩**，宽度不够就横向滚，绝不压扁。两端渐隐层挂在 `.kbt` 上（`position:absolute`，**在轨道外**），滑动带不走它。拖动/滚轮交互在 `bindTrack()`：pointerdown/move/up 改 `scrollLeft`（`setPointerCapture` 必须 `typeof … === 'function'` 守卫，DOM 桩没有），拖动后置 `suppressClick` 吞掉误触 click，滚轮只在 `scrollWidth > clientWidth` 时接管（否则不抢页面纵向滚动）；滚动位置记在标量 `scrollMemo`（只有一条工具栏）。`expanded` 组在 App 默认 4 项后追加 `voice`（用户要求），整行仍 `nowrap` 单行。尺寸常量来自 `os.java` / `w20.java` / `mf.java`，dp 换算一律走 `FE.kbDp`。
- 工具栏按钮与主题图标用**显式文件名映射表**（`FE.toolbarIconMatch`）配对，不许按中文名模糊匹配——水彩包里有「分体 / 分体激活」这类成对图标，模糊匹配会把两态混成一张。
- 工具栏 chip 用不用激活图标只看 `FE.toolbarActiveSet()`（等价 `w20.java:279` 的 `os.k.contains(id)`）：全反编译里 `os.k` 只有 `size` / `one_hand` / `split_keyboard` 三处写入，其余按钮永不激活；**「显示出来」不等于「激活」**——把 `expanded` 组当 active 传下去会让主题的「*激活.svg」（水彩包画成「图标 + 一道粗斜杠」）全变成看似的禁用占位。
- 图标要不要被主题色染色由 `FE.iconTintable` 判定（等价 `hk0.w`）：全 svg 的 `fill` / `stroke` 都是 `currentColor` / `none` 才染色，出现任何实色就原样渲染。
- 符号字体预览由 `js/font-preview.js` 接管：`--kb-preview-font` 挂在 `.kb-label` / `.kb-hint` / `.kb-badge-lp` 上（App 端 KEY_MAIN 与 KEY_ALT 是两个槽，编辑器只有一个导入入口）。覆盖度按当前布局**实际用到的字符**比对并如实报告缺失（实机回退系统字体）；解析失败不能阻断渲染。
- 工具栏 SVG 随独立工具栏 JSON 导出，不进入布局或配色文件；字体、工具栏显隐与激活态仅用于预览。autosave 保存工具栏原文、配置、图标文本与显隐开关，不存字体二进制或 File 句柄；刷新后字体需重新选择。
- 符号事实来源是 `state.symbolProfiles[kind]`；snapshot、restore、autosave、boot 都处理复数槽位。
- 新版符号 `type` 为 `foxy.symbols / foxy.emoji / foxy.kaomoji`。导入优先按显式类型分流；兼容无 type 对象和顶层数组，导出补正确类型。`serializeSymbolProfile(profile, kind)` 在处理无类型旧槽时必须传 kind，不能把颜文字误写为 symbols。
- 符号导入、示例载入和 JSON 应用统一走 mutate，一次操作一条撤销记录，连同文件名与 legacy 标记一起恢复。异步读取无类型文件时使用选择文件当时的 kind；类型切换立即重画预览。
- 符号未应用 JSON 保存在 `state.symbolJsonDrafts[kind]`，随 `workspace.auxiliaryJson.symbols` 缓存，兼容旧 `symbol` 单值。类别切换不清草稿，恢复不自动应用；草稿不进入文档撤销快照。
- `multiLine` 只控制每行一格或六格，文本永远单行缩小。预览与编辑列表共用 `FE.symbolTextLabel / FE.watchSymbolText`，根据实际字体与可用空间测量，不能恢复换行或省略号截断；显示变换不修改原始文本。符号页每次按可见宽度重算 portraitW，隐藏时保留上一次有效值。
- 符号预览替换同一个 `#preview-kb`，左右列滚动容器设置 `min-height: 0`；内容挂载后再恢复类别 scrollTop。
- 搜索/新建工具条覆盖 keys、actions、macros、popup、symbol；重建列表时保持滚动位置。
- 列表重建的恢复帧使用 `scrollRestoreSeq`，任何有意滚动前调用 `FE.cancelScrollRestore()`。
- 移动端布局依赖 `style.css` 的两段 `@media (max-width: 640px)` 规则；改 CSS 时不能覆盖单列、大触摸目标和近全屏弹窗。

## 10. 标准工作流

```bash
cd foxy-editor
# 修改代码或文档
node test/test-core.js
node test/test-ui.js
node test/conformance-adapter.js
# 按改动范围运行 build-examples.js、test-color-source.js、check-real-files.js、tools/macro-ref-smoke.js
# 修改 AGENT.md 后同步并校验两份副本
node tools/check-agent-sync.js --write
node tools/check-agent-sync.js
```

改动前的最小检查：

- 格式语义变更：先读 `skills/SKILL.md` 与相关 Schema；
- DOM 变更：同步 DOM 桩与 UI 断言；
- 新模块：同步脚本顺序和两套测试的加载列表；
- 示例变更：重打包并做真实文件体检；
- 解析、渲染和数据变更：确认使用 `scope`、编译产物和 `mutate()`；
- 远程操作：不要自动 `git push`，推送由用户决定。
