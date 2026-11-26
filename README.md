# 小狐狸 see me：Foxy 键盘布局可视化编辑器

> 在线使用：<https://sandyyur.github.io/foxy-see-me/>
>
> 也可以直接双击本目录的 `index.html` 离线使用，无需安装、无需联网。

这是一个给小狐狸 Foxy 输入法使用的纯前端可视化编辑器。你可以在浏览器中加载布局或相关 Foxy 文件，实时预览按键、手势、颜色和弹出菜单，完成编辑后导出 Foxy 可以直接读取的 JSON。交互方式参考 [f5a-see-me](https://github.com/SandyYuR/f5a-see-me)，数据格式以 Foxy 的规范为准。

## 快速上手

1. 打开 `index.html`，或访问上面的在线地址。
2. 在对应功能页的文件操作区选择「加载示例」或「导入 JSON」。布局、弹出菜单、主题、工具栏和符号各有文件入口；主题套件的整文件夹导入与包内布局切换见[主题套件与工具栏](docs/theme-package-import.md)。
3. 点击预览按键，在右侧属性面板修改；手机选键后展开底部面板，并固定显示当前键的草稿预览。在下方行区段或网格中点击按键，则打开大弹窗。两个入口都在「应用」或「保存」后提交，取消会丢弃本次字段修改和移动。
4. 点击「导出 JSON」，把文件放到 Foxy 对应的目录。若此文件还有未应用的 JSON，会先提示处理方式；可以返回继续编辑、应用后导出，或明确导出已应用内容。

布局文件通常放在：

```text
<外部存储>/foxy/frontend/layouts/<文件名>.json
```

Android 的精确路径是：

```text
Android/data/com.fxliang.foxy/files/foxy/frontend/layouts/
```

弹出菜单、共享定义、主题、工具栏和符号文件分别使用 Foxy 的 `frontend/popups/`、`frontend/definitions/<profile>.json`、`frontend/themes/`、`frontend/toolbars/`、`frontend/symbols/`、`frontend/emoji/`、`frontend/kaomoji/`。共享定义有自己的 profile 选择器，与键盘布局 profile 相互独立；本地 profile 里的同名定义会覆盖共享定义。把布局放入对应目录后，在 Foxy 设置中选择它。

标题说明右侧的绿色「草稿已保存到浏览器」表示本地缓存写入成功。刷新后会恢复文件、工具栏顺序与显示名、导入的工具栏 SVG、当前页签、按键与手势草稿，以及各文件页未应用的 JSON 文本；恢复草稿不会自动应用到导出文件。字体二进制不缓存，刷新后需重新选择字体或套件文件夹。存储失败会改为错误提示。缓存属于当前浏览器和当前站点，清理浏览器数据会删除它，重要修改仍应分别导出。

右侧属性窗默认显示，桌面未选键时分栏收起且不可编辑，手机只显示简短提示；手动关闭后，点击预览按键可重新打开。切换横屏／分体会清空选择并暂存草稿，不关闭窗口。各功能页的主分栏仍默认展开，各自记忆手动开合状态；手机的功能页导航位于预览上方。从按键定义列表打开属性窗后，应用或取消会返回原列表位置。

保存提示后的「还原默认」可一键回到网页初次打开的状态；「撤回还原」能恢复上一次还原前的文件与草稿。

更多说明见[编辑工作区与草稿恢复](docs/workspace-editing.md)。

## 当前功能

- 布局实时预览：支持 Shift / Ctrl / Alt / Meta 修饰键模拟、组字、ASCII、停用、选项开关、组合条件和变体切换，以及分体和横屏状态。
- 键盘编辑：调整按键、手势（含 `drag` 连续拖动）、自定义图标、颜色、圆角、水平/垂直间距和引用关系；修饰键还能给未激活 / 激活 / 锁定三种状态分别设置图标与标签（`modifierStates`）。
- 分层属性面板：常用字段与四向手势优先显示，明确当前放置或共享定义的修改范围；原始 JSON、颜色与变体按需展开。
- 草稿预览与统一应用：切换按键、布局或功能页前处理未应用修改；一次应用对应一次撤销，取消不更改独立 popup 文件。
- 多选与部分粘贴：在预览下方进入多选，选一个键“复制外观与手势”，再选择目标“仅粘贴外观”或“仅粘贴手势”；确认前可比较效果，整批可一次撤销。外观限配色与字号，附加手势不包含点击动作。
- 复制整行：行右侧一键在下方插入副本，保留行属性及按键配置；支持分体，使用统一撤销栈。
- 网格与分体预览：按实际键节点渲染，适配窄屏与长文本。
- 弹出菜单编辑：布局与 popup 分别导入、编辑和导出。
- 动作与宏编辑：使用图形化动作控件（含 `switch_layout_once` 临时层），文字动作保留多行内容与首尾空白，保留不能安全转换的原始 JSON。
- 引用索引与使用数：查看定义被哪些键、动作和宏引用，并点击定位。
- 主题套件整文件夹导入：按当前包内布局配对共享定义、popup、配色、工具栏、SVG 与字体；同批导入「水彩 / 蓝狐狸」这类兄弟子包时，切换布局会同时切换资源，不把另一子包的定义或外观混入。兼容标准 `frontend/layouts/` 与上级共享目录；多份共享定义可在当前布局的候选中切换。功能键 SVG 按确切文件名或布局内同引用的完整 SVG 证据补齐，随布局导出并可脱离资源目录重载。
- 主题文件编辑：对齐 Foxy `0.0.1-20f1709` 的颜色字段，支持候选高亮文字／注释／序号、预编辑高亮及水波纹色；可编辑整张键盘、按键区、候选栏的背景图片路径、缩放、偏移和模糊参数。
- 独立工具栏编辑：在「工具栏」页导入 `foxy.toolbar`，加入或移除按钮、调整顺序、修改显示名，再单独导出工具栏 JSON。导出保留源文件的动作、`containers`、未展示按钮、其他分组与未知字段。
- 键盘上方工具栏预览：按 `main` 后接 `expanded` 拼成一行，去掉重复或同义入口，装不下可横向滑动；其他工具栏分组与 `containers` 保留在文件中但不绘制，也不执行 App 动作。工具栏 JSON 可提供常态 / 激活态图标，主题页还能按明确文件名补充 SVG；实色图标原样渲染，单色图标跟随主题文字色与强调色。
- 符号字体预览：导入 `.otf` / `.ttf` 后用于键面和手势提示，并按字体 cmap 报告当前布局的缺字（实机会回退系统字体）。字体和预览开关只影响浏览器预览；工具栏 SVG 不随布局或配色 JSON 打包，当前工具栏图标配置可随独立工具栏 JSON 导出。
- 符号面板编辑：支持新版 `foxy.symbols` / `foxy.emoji` / `foxy.kaomoji` 类型标记，兼容旧文件；预览和编辑列表的文字均自动缩小、单行完整显示，每行可选一项或六项。
- 符号草稿与撤销：三类未应用 JSON 分别缓存，切换类别即时更新预览；文件导入、示例载入和 JSON 应用均可撤销与重做。
- 宽松 JSON 导入：检查并修复注释、尾逗号等可识别问题，导出仍保持严格 JSON。
- 响应式界面：提供手机竖屏布局、触摸拖动、浮动撤销/重做/回顶按钮。
- 触屏拖动手柄：普通键块可以用来滚动页面，手柄负责排列；网格移动与交换在写入前检查完整占位。

## 文档导航

- [文档索引](docs/README.md)：按用户、代理和维护者列出全部入口。
- [主题套件、工具栏与资源恢复](docs/theme-package-import.md)：整文件夹导入、双子包资源配对、工具栏编辑与导出、SVG / 字体、缓存边界及蓝狐狸功能键 SVG 的对应依据。
- [新版 App 对齐记录](docs/app-alignment-20f1709.md)：符号单行缩字、文件类型、编辑命令与主题新增字段的源码依据和验证。
- [项目历史与决策记录](docs/history/project-history.md)：原始任务、长期决策、功能演进、修复背景、实测数据和测试基线。
- [代理修改指南](AGENT.md)：代理改代码前必须遵守的硬约束和验证流程。
- [格式规范与 Schema](skills/)：`SKILL.md`、布局 / popup / definitions 的 JSON Schema，以及 [Foxy JavaScript 插件指南](skills/Foxy%20JavaScript%20Plugin%20Guide.md)（旧版，讲 `voice.asr`）、[插件 API 参考](skills/js-plugin-README.md)（新版，含 `foxy.app.register` 前台 App 能力）与示例插件 `qwen-asr.js`、`doubao_asr.js`、`llm-assistant.js`。这些插件由 Foxy App 的 QuickJS 运行时加载，编辑器本身不执行、也不模拟插件行为。

## 格式与范围

- 布局保存时会按 Foxy 的优先级处理定义链、`override` 和直接字段；`null` 的语义也按 Foxy 解析器处理。
- 布局颜色、主题 `keyTypes` 颜色和主题全局颜色按明确的优先级合并，布局每键颜色高于主题颜色。
- 主题编辑只处理独立主题文件；Foxy App 的全局主题选择、跟随系统等设置不属于本工具。
- `modifier` 取值为 SHIFT / CTRL / ALT / META（大小写不敏感），可以在键、`override` 和变体上用 `"modifier": null` 显式改回普通键；声明了 `modifier` 的键长按会隐式锁定该修饰键，写了 `hold` 手势则关闭这个回退，没有 `modifier` 的原始键长按只发本键。
- 键的 `icon` 除内置的 backspace / shift / enter / return 外，还可以引用顶层 `icons` 映射里的名字，或直接写 `svg:` / `xml:` 内联载荷；`svg:` / `xml:` 前缀可以省略（App 端也接受裸 `<svg …>` 载荷），编辑器只给一条提示。
- `modifierStates` 只对带 `modifier` 的键生效，槽位是 `off` / `oneshot` / `locked`，每槽可写 `icon` 与 `label`；它只改外观，不改修饰键行为。图标优先于标签，`icon: null` 才显示该状态的标签，`label: null` 清成空串；`"locked": null` 移除该状态的覆盖，`"modifierStates": null` 清掉全部继承。没有这个字段时老布局的呈现不变。
- 布局里的按键（含 `override.variants`）可以用 `{ "when": …, "remove": true }` 屏蔽一条继承来的变体而不删键；条件按结构比较，写法不同但逻辑等价的 `when` 不能互换。按键定义与命名布局变体里没有可屏蔽的继承变体，编辑器会报错。
- 宏步骤可以写 `{ "ref": "rime.a" }` 直接引用按键定义；裸字符串仍是动作名，`{ "action": 名 }` 是动作引用。引用按名字保留、执行时解析，编辑器不会把它展平。
- 布局 `override` 的内边距字段是 `sidePaddingDp` / `sidePaddingLandscapeDp` / `bottomPaddingDp` / `bottomPaddingLandscapeDp`，整数 dp 0–150，省略时走常规设置。
- 变体条件支持 `option` / `value` / `options` 与 `all_of` / `any_of` / `none_of` 组合；编辑器不知道活动 schema 声明了哪些开关，只能把条件里出现过的选项名做成预览开关；条件里一个选项名都没有时（默认 profile 就是这种）整组隐藏，因为那时的勾选不影响任何渲染。
- 符号、emoji、颜文字外部文件需要在 Foxy 设置的符号布局中显式选中，同名文件不会自动覆盖内置数据。
- `symbols`、`emoji`、`kaomoji` 作为 `switch_layout` / `switch_layout_once` 目标时会被识别为符号面板，因此不要把这三个名字用作自定义布局名。
- `switch_layout_once` 是临时层：切到目标布局后，下一次有效输入（按键、宏、选词或上屏文本）完成即自动回到切换前的布局；再次切换会替换返回目标，唤起键盘或回到基础布局则取消这次返回。它的字段与 `switch_layout` 相同，编辑器只负责写对类型，不模拟返回时机。
- `app` 命令除内置清单外，还接受 `paste` / `copy` / `cut` / `select_all` 与已安装插件注册的 `js.<appId>`（例如 `js.rewrite`）。插件 ID 是运行期事实，编辑器只按格式放行，不校验插件是否安装。

## 开发与测试

项目不需要构建步骤。修改后在 `foxy-editor/` 目录运行：

```bash
node test/test-core.js
node test/test-ui.js
```

如果改过主题套件或多文件导入：

```bash
node test/test-package-import.js
```

如果改过示例：

```bash
node tools/build-examples.js
```

如果改过颜色解析：

```bash
node test/test-color-source.js
```

新增或修改示例、解析规则或导出逻辑后，还应运行：

```bash
node test/check-real-files.js
```

所有代理约束、当前测试基线、DOM 桩边界和同步命令见 [`AGENT.md`](AGENT.md)。项目历史中的取舍和旧问题见 [`docs/history/project-history.md`](docs/history/project-history.md)。
