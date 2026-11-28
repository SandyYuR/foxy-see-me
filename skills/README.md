# Foxy 离线资料

[布局格式](SKILL.md)和同目录的三个 `foxy-*.schema.json` 用于查阅布局、弹出菜单与共享定义。Schema 是上游原文，不涵盖新版 App 的所有扩展；源码对齐记录和测试在编辑器仓库中。

[插件 API 参考](js-PLUGINS+README.md)及下列五份脚本来自同一批资料。它们是供 Foxy App 导入的示例，不由网页加载或执行；网络与凭据由 App 按插件声明授权。

| 文件 | 功能 |
| --- | --- |
| [qwen-asr.js](qwen-asr.js) | 通义千问语音识别 |
| [doubao-asr.js](doubao-asr.js) | 豆包 V3 语音识别 |
| [tencent-asr.js](tencent-asr.js) | 腾讯云语音识别 |
| [llm-assistant.js](llm-assistant.js) | 前台 LLM 助手及 `text.assist` 服务 |
| [bilibili-translate.js](bilibili-translate.js) | Bilibili 翻译前台应用与 `text.translate` 服务 |

[旧版插件指南](Foxy%20JavaScript%20Plugin%20Guide.md)和[旧版豆包示例](doubao_asr.js)保留原有链接。两个豆包脚本有相同插件 ID，只选一个导入。上游文档另外提到的 Tencent Translate 不在本次资料目录中。

在仓库根目录运行 `node tools/sync-skills.js --check`，可对照工作区的 `../.dsh/skills` 检查 10 份现行文件；也可在命令末尾指定其他资料目录。`--write` 更新列入清单的本地副本，不扫描或执行插件。文档仅调整离线相对路径并标记缺失示例，Schema 和脚本只统一换行。
