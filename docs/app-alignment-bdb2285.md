# Foxy 0.0.1-bdb2285：对齐记录与验收

基准是工作区 `foxy_re/target.apk`（SHA-256 `f86c4c711daf386eba4558ce30e5e8ba2fb7d8d988e8381de7bd0b028e1d7959`）。核对了 APK 的 assets、Java、缺失方法对应的恢复源码／smali，以及工作区提供的布局和插件资料。此次只修改网页编辑器，不修改、安装或重新打包 APK。

| 在编辑器中做什么 | 对齐内容 | 核对来源（相对 `foxy_re`） |
| --- | --- | --- |
| 首次打开，或单独载入内置布局、弹出菜单 | 布局与 popup 来自 APK 原件；默认字母长按有候选。加载布局不替换独立编辑的 popup。基础请求 `default` 按方案 ID、显示名、`default` 匹配；分体缺片段时回落到常规片段。 | `sources/resources/assets/frontend/`、`sources/resources/assets/layout-ai/editing.md` |
| 比较竖屏、横屏、分体、网格和修饰键 | 按屏幕比例及原生上下限分配总高度，再分配区段和行轨道；布局／分体的边距和高度覆盖会落到预览。一次激活与锁定分开显示；默认隐藏编辑器角标。 | [键区预览算法、源码与设备假设](keyboard-preview-bdb2285.md) |
| 编辑按键、手势与动作 | 校对 201 个内置键；支持按键、滑动、长按及启用按键反馈的拖动方向音效。可配置按键音／振动开关、剪贴板分组、指定设置页以及 `js.<appId>`。 | `restored/gi.java`、`h3.java`、`u30.java`、`zs0.java`，APK 内 `editing.md` |
| 首次打开符号、Emoji、颜文字 | 按需加载对应 APK 数据（62／10／19 组）。显式空文件和已存在的独立草稿不被内置数据替换。 | `sources/resources/assets/symbols/{symbols,emoji,kaomoji}.json` |
| 查看主题背景、图标 | 在「主题 → 背景图片」选择包含所填相对路径的目录，也可随套件导入。整张键盘与两个分区分别绘制，缺图时提示；尺寸、缩放、偏移和边界取自原生绘制算法，模糊由浏览器近似。常用静态 Android Vector 可预览，原 XML 保留；依赖 Android 资源、动画等无法绘制时回落文字。 | `sources/sources/defpackage/{ot0,lt0,c,p12}.java`、`smali/p12.smali`、`res/drawable/ic_key_*` 与 `ic_tool_*` |
| 编辑与预览工具栏 | 默认主栏 8 项，含文本处理；键盘工具展开组 4 项。主栏首尾可固定，中央独立滚动；可在预览中查看原位展开或弹出容器。总览才合并两个组，其额外语音样本不导出。普通按钮动作与布局动作不是同一格式；文本服务的采集／处理／结果图标分别读取 `activeIcon`、`processingIcon`、`resultIcon`。 | `sources/sources/defpackage/{r02,ld2,ie2,ne2,uh0}.java`、`restored/{mu1,ge2}.java`、`ToolbarConfigActivity.java` |

## 工作流

- 七个功能标签等距排列在预览下缘。聚焦页签后用方向键、Home、End 切换；预览键可用 Enter 或空格打开，关闭属性窗后返回原键。未应用的按键草稿仍受现有离开守卫保护。
- 「本页定位」展开目标分区并移动焦点；旁边的当前文件提示区分未应用 JSON、已应用内容和最近一次下载。状态模拟收起时也显示已启用项，「清除按键状态」不改布局、方案或撤销历史。
- 工具栏页既能新建按钮、选模板编辑点按／长按，也能直接编辑整个 JSON。JSON 草稿可刷新恢复，未应用时导出会询问；旧数组按钮表可显式转换成 App 支持的字典，无法无损转换时提示手动修正。
- 插件仅作为配置资料和命令目标；最新 API、示例和旧版入口见[离线资料索引](../skills/README.md)。网页不会运行 QuickJS、访问插件服务或索取凭据。

## 如何核验

在仓库目录运行 `node test/test-core.js`、`node test/test-ui.js`、`node test/conformance-adapter.js`、`node test/check-real-files.js`。新增真实浏览器回归：

| 命令 | 检查什么 |
| --- | --- |
| `node tools/native-preview-smoke.js` | 实际测量行、网格、键面主区、边距、锁定状态、横屏与覆盖 |
| `node tools/layout-source-smoke.js` | 内置文件与独立恢复、方案匹配、分体回退、正确编辑目标 |
| `node tools/action-navigation-smoke.js` | 键盘导航、草稿守卫、动作、音效与 APK 原始 Vector 在两处的实际绘制 |
| `node tools/toolbar-button-smoke.js` | 新建按钮、点按／长按、插件模板、未知字段和撤销 |
| `node tools/workbench-alignment-smoke.js` | 固定栏、容器、状态图标、JSON 导出守卫、当前文件与分区定位、真实图片和桌面／手机视口 |
| `node tools/symbol-default-smoke.js` | 首次访问三类符号、按需加载、显式空文件及旧版空缓存恢复 |

首次打开假设代表屏幕为 **360 × 800 dp、字体缩放 100%**，方案模拟取 APK 默认列表的 `pinyin_simp`。使用其他方案时可改 ID 和显示名；工具栏开关文案使用 APK 两个内置方案的样本。网页不接管系统输入、Rime 候选、剪贴板、音量或振动。字体栅格化、导航栏、设备设置和真实插件执行需另做设备验收。以上验证不等于 Android 实机截图已经逐像素相同。
