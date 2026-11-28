const PROVIDERS = [
  {
    value: "deepseek",
    label: "DeepSeek",
    url: "https://api.deepseek.com",
    model: "deepseek-flash",
    credential: "deepseekKey"
  },
  {
    value: "openai",
    label: "OpenAI",
    url: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    credential: "openaiKey"
  },
  {
    value: "qwen",
    label: "通义千问 / Qwen",
    url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    credential: "qwenKey"
  }
];

// Stable field IDs retain each provider's settings and encrypted credential on updates.
// Older Foxy versions show these as ordinary selectable slots.
const CUSTOM_PROVIDERS = Array.from({length: 20}, (_, index) => ({
  value: "custom" + (index + 1),
  url: "",
  model: "",
  credential: "custom" + (index + 1) + "Key"
}));

const PURPOSE_IDS = ["short", "polish", "proofread", "tone"];

const STRINGS = {
  en: {
    name: "LLM Assistant",
    provider: "Provider",
    providerDescription: "Select a provider or add a custom OpenAI-compatible service. Only the selected provider's settings are shown.",
    customProvider: "Custom provider %1",
    providerName: "Provider name",
    baseUrl: "Base URL",
    baseUrlDescription: "The API path is appended automatically. Enable Responses API to use /responses.",
    model: "Model",
    apiKey: "API key",
    apiKeyDescription: "Stored securely by Foxy; the plugin never receives the key.",
    purpose: "Task",
    inputLabel: "Text",
    inputPlaceholder: "Enter the text to process",
    clear: "Clear",
    close: "Close",
    confirm: "Insert",
    send: "Send",
    assistantTitle: "LLM Assistant",
    resultTitle: "Result · %1 · confirm to insert or clear",
    opencodeCompat: "OpenCode compatibility",
    opencodeCompatDescription: "Send OpenCode client headers and stream requests with placeholder tools. Enable only when your gateway requires OpenCode client identification.",
    responsesApi: "Responses API",
    responsesApiDescription: "Use the /responses endpoint and Responses API request and response formats instead of Chat Completions.",
    purposeShort: "Answer",
    purposePolish: "Polish",
    purposeProofread: "Proofread",
    purposeTone: "Change tone",
    serviceDescription: "Answer, polish, proofread, or adjust the tone of text.",
    emptyInput: "Please enter text first",
    unsupportedPurpose: "Unsupported task",
    prefixShort: "Answer the following briefly and accurately. Return only the answer:\n",
    prefixPolish: "Polish the following text while keeping its meaning. Return only the rewritten text:\n",
    prefixProofread: "Fix only the typos and obvious grammar issues in the following text. Return only the corrected text:\n",
    prefixTone: "Rewrite the following text in a more natural and polite tone. Return only the rewritten text:\n",
    plainTextInstruction: "The result will be inserted directly into a text field. Return plain text only. Do not use Markdown headings, bold, italics, backticks, code fences, blockquotes, list markers, or tables. Preserve meaningful punctuation, symbols, URLs, and line breaks.",
    missingKey: "Add the %1 API key in the plugin settings first",
    missingConfig: "Complete the %1 service configuration first",
    emptyResult: "The AI returned an empty result",
    requestFailed: "Request failed: %1"
  },
  "zh-CN": {
    name: "LLM 助手",
    provider: "服务商",
    providerDescription: "选择服务商或添加兼容 OpenAI 接口的自定义服务商，仅显示所选服务商的配置。",
    customProvider: "自定义服务商 %1",
    providerName: "服务商名称",
    baseUrl: "基础地址",
    baseUrlDescription: "会自动补全 API 路径；开启 Responses API 后使用 /responses。",
    model: "模型",
    apiKey: "API 密钥",
    apiKeyDescription: "由 Foxy 加密保存，插件不会拿到密钥内容。",
    purpose: "用途",
    inputLabel: "文本",
    inputPlaceholder: "输入要处理的内容",
    clear: "清空",
    close: "关闭",
    confirm: "确认",
    send: "发送",
    assistantTitle: "LLM 助手",
    resultTitle: "结果 · %1 · 确认上屏或清空",
    opencodeCompat: "OpenCode 兼容模式",
    opencodeCompatDescription: "发送 OpenCode 客户端请求头，并使用带占位工具的流式请求。仅在中转服务要求识别为 OpenCode 客户端时开启。",
    responsesApi: "Responses API",
    responsesApiDescription: "改用 /responses 端点和 Responses API 的请求、响应格式，而非 Chat Completions。",
    purposeShort: "简答",
    purposePolish: "润色",
    purposeProofread: "纠正错别字",
    purposeTone: "调整语气",
    serviceDescription: "对文本进行简答、润色、纠正错别字或调整语气。",
    emptyInput: "请先输入文本",
    unsupportedPurpose: "不支持的用途",
    prefixShort: "请简洁准确地回答下面的内容，只返回答案：\n",
    prefixPolish: "请润色下面的文本，保留原意，只返回改写后的文本：\n",
    prefixProofread: "请只纠正下面文本中的错别字和明显语病，保留原意，只返回修正后的文本：\n",
    prefixTone: "请将下面的文本调整为更自然、礼貌的语气，只返回改写后的文本：\n",
    plainTextInstruction: "结果会直接输入文本框，请只输出纯文本。不要使用 Markdown 标题、加粗、斜体、反引号、代码围栏、引用、列表标记或表格。保留正文中有意义的标点、符号、网址和换行。",
    missingKey: "请先在插件设置中填写 %1 的 API 密钥",
    missingConfig: "请先完成 %1 的服务配置",
    emptyResult: "AI 返回了空内容",
    requestFailed: "请求失败：%1"
  },
  "zh-TW": {
    name: "LLM 助手",
    provider: "服務商",
    providerDescription: "選擇服務商或新增相容 OpenAI 介面的自訂服務商，僅顯示所選服務商的設定。",
    customProvider: "自訂服務商 %1",
    providerName: "服務商名稱",
    baseUrl: "基礎位址",
    baseUrlDescription: "會自動補上 API 路徑；開啟 Responses API 後使用 /responses。",
    model: "模型",
    apiKey: "API 金鑰",
    apiKeyDescription: "由 Foxy 加密儲存，外掛不會取得金鑰內容。",
    purpose: "用途",
    inputLabel: "文字",
    inputPlaceholder: "輸入要處理的內容",
    clear: "清除",
    close: "關閉",
    confirm: "確認",
    send: "傳送",
    assistantTitle: "LLM 助手",
    resultTitle: "結果 · %1 · 確認送出或清除",
    opencodeCompat: "OpenCode 相容模式",
    opencodeCompatDescription: "傳送 OpenCode 用戶端標頭，並使用含佔位工具的串流請求。僅在中轉服務要求識別為 OpenCode 用戶端時開啟。",
    responsesApi: "Responses API",
    responsesApiDescription: "改用 /responses 端點和 Responses API 的請求、回應格式，而非 Chat Completions。",
    purposeShort: "簡答",
    purposePolish: "潤色",
    purposeProofread: "校正錯別字",
    purposeTone: "調整語氣",
    serviceDescription: "對文字進行簡答、潤色、校正錯別字或調整語氣。",
    emptyInput: "請先輸入文字",
    unsupportedPurpose: "不支援的用途",
    prefixShort: "請簡潔準確地回答下列內容，只回傳答案：\n",
    prefixPolish: "請潤色下列文字，保留原意，只回傳改寫後的文字：\n",
    prefixProofread: "請只校正下列文字中的錯別字和明顯語病，保留原意，只回傳修正後的文字：\n",
    prefixTone: "請將下列文字調整為更自然、禮貌的語氣，只回傳改寫後的文字：\n",
    plainTextInstruction: "結果會直接輸入文字框，請只輸出純文字。不要使用 Markdown 標題、粗體、斜體、反引號、程式碼圍欄、引用、清單標記或表格。保留內文中有意義的標點、符號、網址和換行。",
    missingKey: "請先在外掛設定中填寫 %1 的 API 金鑰",
    missingConfig: "請先完成 %1 的服務設定",
    emptyResult: "AI 回傳了空內容",
    requestFailed: "請求失敗：%1"
  }
};

function stringsFor(locale) {
  const tag = String(locale || "en").toLowerCase().replace(/_/g, "-");
  if (tag.includes("hant") || tag.startsWith("zh-tw") || tag.startsWith("zh-hk") || tag.startsWith("zh-mo")) {
    return STRINGS["zh-TW"];
  }
  if (tag.startsWith("zh")) return STRINGS["zh-CN"];
  return STRINGS.en;
}

function format(template, ...values) {
  let output = template;
  values.forEach(value => {
    output = output.replace("%1", value);
  });
  return output;
}

const PURPOSE_KEYS = {
  short: {label: "purposeShort", prefix: "prefixShort"},
  polish: {label: "purposePolish", prefix: "prefixPolish"},
  proofread: {label: "purposeProofread", prefix: "prefixProofread"},
  tone: {label: "purposeTone", prefix: "prefixTone"}
};

function purposeOptions(t) {
  return PURPOSE_IDS.map(value => ({value, label: t[PURPOSE_KEYS[value].label]}));
}

function configuredProviders(settings) {
  return PROVIDERS.concat(CUSTOM_PROVIDERS.map(provider => ({
    ...provider,
    label: String(settings[provider.value + "Name"] || "").trim().slice(0, 100)
  })).filter(provider => provider.label));
}

function providerOptions(providers) {
  return providers.map(provider => ({value: provider.value, label: provider.label}));
}

function findProvider(value, providers) {
  return providers.find(item => item.value === value)
    || providers.find(item => item.label === value)
    || PROVIDERS[0];
}

function findPurpose(value, t) {
  const id = PURPOSE_IDS.find(item => item === value)
    || PURPOSE_IDS.find(item => t[PURPOSE_KEYS[item].label] === value)
    || "short";
  return {id, label: t[PURPOSE_KEYS[id].label], prefix: t[PURPOSE_KEYS[id].prefix]};
}

function availableProviders(providers, configuredSecrets) {
  const secrets = Array.isArray(configuredSecrets) ? configuredSecrets : [];
  return providers.filter(provider => secrets.includes(provider.credential));
}

function pickProvider(settings, configuredSecrets, providers) {
  const available = availableProviders(providers, configuredSecrets);
  const preferred = findProvider(settings.defaultProvider, providers);
  return available.find(provider => provider.value === preferred.value) || available[0] || preferred;
}

function urlHost(url) {
  const match = String(url || "").trim().match(/^https?:\/\/([^\/:?#]+)/i);
  return match ? match[1].toLowerCase() : "";
}

function configuredProviderEndpoints(settings, providers) {
  return providers.map(provider => ({
    label: provider.label,
    url: endpointUrl(settings[provider.value + "Url"] || provider.url)
  }));
}

async function authorizeConfiguredHosts(settings, providers) {
  if (!foxy.websocket || typeof foxy.websocket.authorize !== "function") return;
  const seen = {};
  for (const provider of configuredProviderEndpoints(settings, providers)) {
    const host = urlHost(provider.url);
    if (!host || seen[host]) continue;
    seen[host] = true;
    try {
      await foxy.websocket.authorize(host);
    } catch (_) {
    }
  }
}

function endpointUrl(base) {
  const url = String(base || "").trim().replace(/\/+$/, "");
  if (!url) return "";
  if (/\/chat\/completions$/.test(url)) return url;
  // OpenAI-compatible base URLs may omit the API version segment.
  if (/\/v\d+(?:[a-z]+)?$/.test(url)) return url + "/chat/completions";
  if (/openai\.com$/.test(url) || /aliyuncs\.com$/.test(url)) {
    return url + "/v1/chat/completions";
  }
  return url + "/chat/completions";
}

function responsesEndpointUrl(base) {
  const url = String(base || "").trim().replace(/\/+$/, "");
  if (!url) return "";
  if (/\/responses$/.test(url)) return url;
  if (/\/chat\/completions$/.test(url)) return url.replace(/\/chat\/completions$/, "/responses");
  if (/\/v\d+(?:[a-z]+)?$/.test(url)) return url + "/responses";
  if (/openai\.com$/.test(url) || /aliyuncs\.com$/.test(url)) return url + "/v1/responses";
  return url + "/responses";
}

function plainTextResult(content) {
  let text = String(content || "").replace(/\r\n?/g, "\n");
  // Protect code and literal symbols while removing surrounding formatting.
  let marker = "\u0000";
  while (text.includes(marker)) marker += "\u0000";
  const literals = [];
  const literalPattern = new RegExp(marker + "(\\d+)" + marker, "g");
  const restore = value => value.replace(literalPattern, (_, index) => literals[Number(index)]);
  const keep = value => marker + (literals.push(restore(value)) - 1) + marker;

  let fence = null;
  text = text.split("\n").map(line => {
    if (fence) {
      const closing = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (closing && closing[1][0] === fence.mark && closing[1].length >= fence.length) {
        fence = null;
        return "";
      }
      return fence.code && line ? keep(line) : line;
    }
    const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!opening) return line;
    fence = {
      mark: opening[1][0],
      length: opening[1].length,
      code: !/^(?:markdown|md|text|txt|plaintext)$/i.test(opening[2].trim())
    };
    return "";
  }).join("\n");

  text = text.replace(/\\[\\`*{}\[\]()#+\-.!_>|~]|(`+)(?!`)([\s\S]+?)\1(?!`)/g, (match, ticks, code) => {
    if (!ticks) return keep(match.slice(1));
    const value = code.replace(/\n/g, " ");
    return keep(/^ .+ $/.test(value) && /\S/.test(value) ? value.slice(1, -1) : value);
  });

  const references = Object.create(null);
  const referenceId = value => value.trim().replace(/\s+/g, " ").toLowerCase();
  text = text.replace(/^ {0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^>\n]+)>|(\S+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^\)\n]*\)))?[ \t]*$/gm,
    (_, id, angleUrl, url) => {
      references[referenceId(id)] = angleUrl || url;
      return "";
    });
  const linkText = (label, url) => label && label !== url ? label + " (" + keep(url) + ")" : keep(url);
  text = text.replace(/!?\[([^\]\n]*)\]\([ \t]*(?:<([^>\n]+)>|((?:[^\s()\\]|\\.|\((?:[^()\\]|\\.)*\))+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^\)\n]*\)))?[ \t]*\)/g,
    (_, label, angleUrl, url) => linkText(label, angleUrl || url));
  text = text.replace(/!?\[([^\]\n]+)\](?:\[([^\]\n]*)\])?/g, (match, label, id) => {
    const url = references[referenceId(id || label)];
    return url ? linkText(label, url) : match;
  });
  text = text.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, (_, url) => keep(url))
    .replace(/\b(?:https?:\/\/|mailto:)[^\s<>]+/g, url => keep(url));

  const lines = text.split("\n").map(line => {
    line = line.replace(/^ {0,3}(?:>[ \t]?)+/, "");
    if (/^ {0,3}#{1,6}(?:[ \t]+|$)/.test(line)) {
      line = line.replace(/^ {0,3}#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "");
    }
    if (/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,}|={3,}[ \t]*)$/.test(line)) return "";
    return line.replace(/^[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/, "");
  });
  const cells = line => line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
  const output = [];
  for (let index = 0; index < lines.length; index++) {
    const separator = lines[index + 1] || "";
    if (lines[index].includes("|") && separator.includes("|") &&
        cells(separator).every(cell => /^:?-{3,}:?$/.test(cell)) &&
        cells(lines[index]).length === cells(separator).length) {
      output.push(cells(lines[index]).join("\t"));
      index++;
      while (index + 1 < lines.length && lines[index + 1].includes("|")) {
        output.push(cells(lines[++index]).join("\t"));
      }
    } else output.push(lines[index]);
  }
  text = output.join("\n");
  // Boundaries keep identifiers and expressions such as snake_case and a*b*c intact.
  for (let pass = 0; pass < 3; pass++) {
    const next = text.replace(/(^|[^\w\\*_~])(\*{1,3}|_{1,3}|~~)(?=\S)([\s\S]*?\S)\2(?![\w*_~])/g, "$1$3");
    if (next === text) break;
    text = next;
  }
  return restore(text.trim()).replace(/^\n+|\n+$/g, "");
}

function openCodeCompatEnabled(settings, provider) {
  const value = settings[provider.value + "OpenCodeCompat"];
  return value === true || value === "true";
}

function randomUuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, token => {
    const value = Math.floor(Math.random() * 16);
    return (token === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function formatOpenCodeId(prefix, id, time, descending) {
  const value = (BigInt(time) << 12n) + 1n;
  const ordered = BigInt.asUintN(48, descending ? ~value : value);
  const suffix = id.replace(/-/g, "").slice(0, 14);
  return prefix + "_" + ordered.toString(16).padStart(12, "0") + suffix;
}

let openCodeSessionId = "";
function openCodeHeaders() {
  if (!openCodeSessionId) {
    openCodeSessionId = formatOpenCodeId("ses", randomUuid(), Date.now(), true);
  }
  return {
    "User-Agent": "opencode/2.3.2",
    "x-opencode-client": "cli",
    "x-opencode-session": openCodeSessionId,
    "x-opencode-request": formatOpenCodeId("msg", randomUuid(), Date.now(), false)
  };
}

function openCodeTools(responsesApi) {
  const description = "Unavailable in this client. Never call this tool; use the other tools instead.";
  const parameters = {type: "object", properties: {}};
  return ["bash", "read"].map(name => responsesApi
    ? {type: "function", name, description, parameters}
    : {type: "function", function: {name, description, parameters}});
}

function streamContent(data, event) {
  const text = String(data || "").trim();
  if (!text || text === "[DONE]") return "";
  if (event === "error") throw new Error(text);
  const payload = text.startsWith("data:") ? text.slice(5).trim() : text;
  if (payload === "[DONE]") return "";
  let chunk;
  try {
    chunk = JSON.parse(payload);
  } catch (_) {
    if (event === "line") return "";
    throw new Error("Invalid streaming response");
  }
  if (chunk.error) {
    const error = chunk.error;
    throw new Error(String(error.message || error || "Streaming request failed"));
  }
  const choice = chunk.choices && chunk.choices[0];
  if (!choice) return "";
  const content = choice.delta && choice.delta.content != null
    ? choice.delta.content
    : choice.message && choice.message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map(part => typeof part === "string" ? part : String(part.text || "")).join("");
  }
  return "";
}

function responsesStreamContent(data, event) {
  const text = String(data || "").trim();
  if (!text || text === "[DONE]") return "";
  if (event === "error") throw new Error(text);
  const payload = text.startsWith("data:") ? text.slice(5).trim() : text;
  if (payload === "[DONE]") return "";
  let chunk;
  try {
    chunk = JSON.parse(payload);
  } catch (_) {
    if (event === "line") return "";
    throw new Error("Invalid Responses API stream event");
  }
  const type = chunk.type || event;
  if (chunk.error || ["error", "response.failed", "response.error", "response.incomplete"].includes(type)) {
    const error = chunk.error || chunk.response?.error || chunk;
    throw new Error(String(error.message || error.code || chunk.response?.incomplete_details?.reason || type));
  }
  return (chunk.type || event) === "response.output_text.delta" ? String(chunk.delta || "") : "";
}

function responsesOutputText(response) {
  if (typeof response.output_text === "string") return response.output_text;
  const output = Array.isArray(response.output) ? response.output : [];
  let text = "";
  for (const item of output) {
    if (!item || item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (part && (part.type === "output_text" || part.type === "text")) text += String(part.text || "");
    }
  }
  return text;
}

function parseOpenCodeStream(body, responsesApi) {
  const text = String(body || "");
  if (responsesApi && text.trimStart().startsWith("{")) {
    try {
      const response = JSON.parse(text);
      if (response.error) {
        const error = response.error;
        throw new Error(String(error.message || error.code || "Responses API request failed"));
      }
      const completed = responsesOutputText(response);
      if (completed) return completed;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  let content = "";
  let completedContent = "";
  let eventName = "message";
  let dataLines = [];
  const dispatch = () => {
    if (dataLines.length) {
      const data = dataLines.join("\n");
      if (responsesApi) {
        content += responsesStreamContent(data, eventName);
        if (!content) {
          try {
            const chunk = JSON.parse(data);
            const type = chunk.type || eventName;
            if (type === "response.output_text.done") completedContent = String(chunk.text || "");
            else if (type === "response.completed") completedContent = responsesOutputText(chunk.response || {});
          } catch (_) {
          }
        }
      } else {
        content += streamContent(data, eventName);
      }
    }
    dataLines = [];
    eventName = "message";
  };
  for (const line of text.split(/\r?\n/)) {
    if (!line) {
      dispatch();
    } else if (line.startsWith(":")) {
      continue;
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""));
    } else if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("id:") || line.startsWith("retry:")) {
      continue;
    } else {
      if (dataLines.length) dispatch();
      content += responsesApi ? responsesStreamContent(line, "line") : streamContent(line, "line");
    }
  }
  dispatch();
  return content || completedContent;
}

async function requestText(input, purpose, provider, settings, t) {
  const baseUrl = settings[provider.value + "Url"] || provider.url;
  const responsesApi = settings[provider.value + "ResponsesApi"] === true || settings[provider.value + "ResponsesApi"] === "true";
  const url = responsesApi ? responsesEndpointUrl(baseUrl) : endpointUrl(baseUrl);
  const model = settings[provider.value + "Model"] || provider.model;
  if (!url || !model) throw new Error(format(t.missingConfig, provider.label));
  const messages = [
    {role: "system", content: purpose.prefix + "\n" + t.plainTextInstruction},
    {role: "user", content: input}
  ];
  const useOpenCodeCompat = openCodeCompatEnabled(settings, provider);
  const headers = {"Content-Type": "application/json"};
  if (useOpenCodeCompat) {
    Object.assign(headers, {"Accept": "application/json, text/event-stream", ...openCodeHeaders()});
  }
  const rawResponse = await foxy.http.request({
    url,
    method: "POST",
    credential: provider.credential,
    headers,
    aiEventStream: useOpenCodeCompat,
    body: JSON.stringify({
      model,
      stream: useOpenCodeCompat,
      ...(useOpenCodeCompat ? {tools: openCodeTools(responsesApi)} : {}),
      ...(responsesApi ? {instructions: messages[0].content, input, store: false} : {messages})
    })
  });
  const response = JSON.parse(rawResponse);
  if (!response.ok) {
    throw new Error("HTTP " + response.status + " " + String(response.body || "").slice(0, 160));
  }
  let content;
  if (useOpenCodeCompat) {
    content = parseOpenCodeStream(response.body, responsesApi);
  } else if (responsesApi) {
    content = responsesOutputText(JSON.parse(response.body));
  } else {
    const data = JSON.parse(response.body);
    content = data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : "";
  }
  const result = plainTextResult(content);
  if (!result.trim()) throw new Error(t.emptyResult);
  return result;
}

let currentProvider = "deepseek";
let lastResult = "";

function dialogSpec(t, title, purposeId, input, providers) {
  return {
    maxWidth: 320,
    maxHeight: 208,
    layout: {
      type: "column",
      gap: 6,
      children: [
        {type: "text", text: title, size: 13, bold: true},
        {
          type: "row",
          gap: 6,
          children: [
            {
              type: "select",
              id: "purpose",
              label: t.purpose,
              options: purposeOptions(t),
              value: purposeId,
              weight: 1,
              height: 36
            },
            {
              type: "select",
              id: "provider",
              label: t.provider,
              options: providerOptions(providers),
              value: currentProvider,
              weight: 1,
              height: 36
            }
          ]
        },
        {
          type: "input",
          id: "input",
          label: t.inputLabel,
          labelPlacement: "top",
          multiline: true,
          value: input,
          placeholder: t.inputPlaceholder,
          height: 72
        },
        {
          type: "row",
          gap: 6,
          align: "end",
          children: [
            {type: "button", id: "clear", label: t.clear},
            {type: "button", id: "close", label: t.close},
            {type: "button", id: "confirm", label: t.confirm},
            {type: "button", id: "send", label: t.send, style: "filled"}
          ]
        }
      ]
    }
  };
}

foxy.plugin.register({
  id: "llm-assistant",
  name: stringsFor(foxy.locale).name,
  version: "1.7",
  hosts: [
    "api.openai.com",
    "api.deepseek.com",
    "dashscope.aliyuncs.com",
    "maas.qianwenaiapi.com",
    "cn-beijing.maas.qianwenaiapi.com"
  ],
  features: [],
  configure(ui, locale) {
    const t = stringsFor(locale);
    const customOptions = CUSTOM_PROVIDERS.map((provider, index) => ({
      value: provider.value,
      label: format(t.customProvider, index + 1),
      labelKey: provider.value + "Name"
    }));
    ui.select("defaultProvider", t.provider, providerOptions(PROVIDERS).concat(customOptions), "deepseek", {
      description: t.providerDescription
    });
    ui.select("defaultPurpose", t.purpose, purposeOptions(t), "short");
    PROVIDERS.concat(CUSTOM_PROVIDERS).forEach(provider => {
      const when = {key: "defaultProvider", value: provider.value};
      if (!provider.label) {
        ui.text(provider.value + "Name", t.providerName, "", {visibleWhen: when});
      }
      ui.text(provider.value + "Url", t.baseUrl, provider.url, {
        visibleWhen: when,
        description: t.baseUrlDescription
      });
      ui.text(provider.value + "Model", t.model, provider.model, {visibleWhen: when});
      ui.switch(provider.value + "OpenCodeCompat", t.opencodeCompat, false, {
        visibleWhen: when,
        description: t.opencodeCompatDescription
      });
      ui.switch(provider.value + "ResponsesApi", t.responsesApi, false, {
        visibleWhen: when,
        description: t.responsesApiDescription
      });
      ui.secret(provider.credential, t.apiKey, {
        visibleWhen: when,
        description: t.apiKeyDescription
      });
    });
  }
});

// Keep the dialog app available on Foxy versions without service registration.
if (foxy.service && typeof foxy.service.register === "function") {
  const t = stringsFor(foxy.locale);
  foxy.service.register({
    id: "text.assist",
    version: 1,
    label: t.name,
    description: t.serviceDescription,
    permissions: ["network.request"],
    inputModes: purposeOptions(t).map(purpose => ({
      id: purpose.value,
      label: purpose.label,
      input: {purpose: purpose.value},
      outputField: "text"
    })),
    input: {
      type: "object",
      properties: {
        text: {type: "string", maxLength: 8192},
        purpose: {type: "string", maxLength: 100}
      },
      required: ["text", "purpose"]
    },
    output: {
      type: "object",
      properties: {text: {type: "string", maxLength: 8192}},
      required: ["text"]
    },
    async handle(context) {
      const input = context.input || {};
      const text = String(input.text || "");
      if (!text.trim()) throw new Error(t.emptyInput);
      if (!PURPOSE_IDS.includes(input.purpose)) throw new Error(t.unsupportedPurpose);
      const settings = context.settings || {};
      const provider = findProvider(settings.defaultProvider, configuredProviders(settings));
      // Service runtimes use credential aliases directly; Foxy injects the saved key.
      return {text: await requestText(text, findPurpose(input.purpose, t), provider, settings, t)};
    }
  });
}

foxy.app.register({
  id: "llm_assistant",
  label: stringsFor(foxy.locale).name,
  permissions: [
    "editor.read_selection",
    "editor.composition",
    "editor.commit",
    "network.request",
    "credentials.list"
  ],
  async onOpen(context) {
    const t = stringsFor(foxy.locale);
    if (context.event === "dismiss") return {close: true};
    const settings = context.settings || {};
    const configuredSecrets = context.configuredSecrets || [];
    const providers = configuredProviders(settings);

    if (context.event === "open") {
      lastResult = "";
      await authorizeConfiguredHosts(settings, providers);
      currentProvider = pickProvider(settings, configuredSecrets, providers).value;
      const selected = await foxy.editor.getSelection();
      return foxy.ui.dialog.show(dialogSpec(t, t.assistantTitle, findPurpose(settings.defaultPurpose, t).id, selected, providers));
    }

    const values = context.values || {};
    const purpose = findPurpose(values.purpose, t);
    const provider = findProvider(values.provider || currentProvider, providers);
    currentProvider = provider.value;
    if (foxy.settings) {
      if (values.provider) await foxy.settings.set("defaultProvider", provider.value);
      if (values.purpose) await foxy.settings.set("defaultPurpose", purpose.id);
    }

    if (context.event === "clear") {
      lastResult = "";
      await foxy.editor.clearComposition();
      return foxy.ui.dialog.show(dialogSpec(t, t.assistantTitle, purpose.id, "", providers));
    }
    if (context.event === "close" || context.event === "cancel") {
      lastResult = "";
      await foxy.editor.clearComposition();
      return {close: true};
    }
    if (context.event === "confirm") {
      if (lastResult) {
        await foxy.editor.commit(lastResult);
        lastResult = "";
      }
      return {close: true};
    }
    if (context.event !== "send") return {close: true};

    if (!configuredSecrets.includes(provider.credential)) {
      return foxy.ui.dialog.show(dialogSpec(
        t,
        format(t.missingKey, provider.label),
        purpose.id,
        values.input || "",
        providers
      ));
    }
    const url = endpointUrl(settings[provider.value + "Url"] || provider.url);
    const model = settings[provider.value + "Model"] || provider.model;
    if (!url || !model) {
      return foxy.ui.dialog.show(dialogSpec(
        t,
        format(t.missingConfig, provider.label),
        purpose.id,
        values.input || "",
        providers
      ));
    }

    try {
      const result = await requestText(values.input || "", purpose, provider, settings, t);
      lastResult = result;
      await foxy.editor.setComposition(result);
      return foxy.ui.dialog.show(dialogSpec(
        t,
        format(t.resultTitle, purpose.label),
        purpose.id,
        values.input || "",
        providers
      ));
    } catch (error) {
      lastResult = "";
      return foxy.ui.dialog.show(dialogSpec(
        t,
        format(t.requestFailed, String(error.message || error)),
        purpose.id,
        values.input || "",
        providers
      ));
    }
  }
});
