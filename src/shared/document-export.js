import { cornerRadius } from "./workbench-geometry.js";
import {
  documentationParameterRows,
  documentationResponses,
  exampleDescription,
  hasSchema,
} from "./request-documentation-model.js";
import { renderMarkdown } from "../markdown-renderer.mjs";
import { attributeHTML, attributeMarkdown } from "./attribute-view.js";
import { uiText, workbenchText } from "./workbench-language.js";
import { escapeHTML as escape } from "./html-escape.js";
import { readerFonts, readerFontStyles } from "./reader-fonts.js";
export { readerFonts, readerFontStyles };

const documentStyles = `
:root{color-scheme:light dark;--ink:#121d36;--paper:white;--base:#f2f5fb;--soft:#f5f8ff;--line:#dce5f2;--accent:#294dd1;--muted:#516383;--mint:#08735d;--tint:#e0f8f1;--radius:${cornerRadius}px}
@media(prefers-color-scheme:dark){
  :root{--ink:#f2f6ff;--paper:#1b2538;--base:#101522;--soft:#142038;--line:#324462;--accent:#a5bdff;--muted:#a9bbd8;--mint:#70ebc6;--tint:#133d41}
}
*{box-sizing:border-box}
body{font:15px/1.75 "Inter","PingFang SC","Microsoft YaHei UI","Noto Sans CJK SC",sans-serif;-webkit-font-smoothing:antialiased;color:var(--ink);background:var(--base);margin:0;overflow-wrap:anywhere}
header,main{max-width:1024px;margin:auto;padding:0 clamp(14px,4vw,32px)}
header{padding-top:clamp(24px,5vw,56px);display:flex;flex-direction:column}
header>p{order:-1;font-size:13px;letter-spacing:.045em;color:var(--accent);font-weight:650;margin:0}
h1{font-size:clamp(28px,4vw,40px);line-height:1.3;letter-spacing:-.035em;margin:6px 0 16px}
nav{display:flex;flex-wrap:wrap;gap:8px}
a{color:var(--accent);text-underline-offset:3px}
nav a{border:1px solid var(--line);padding:5px 12px;border-radius:calc(var(--radius) + 3px);font-size:14px;background:var(--paper);text-decoration:none}
nav a:hover{border-color:var(--accent)}
section{background:var(--paper);border:1px solid var(--line);border-radius:calc(var(--radius) + 10px);padding:clamp(16px,3vw,30px);margin:20px 0;box-shadow:0 4px 16px #182a5610;scroll-margin-top:18px}
section:target{border-color:var(--accent)}
h2{margin:0 0 14px;font-size:22px;line-height:1.4}
h3{font-size:16px;margin:24px 0 8px}
.method{float:right;margin-left:10px;color:var(--mint);font-weight:bold;background:var(--tint);border-radius:var(--radius);padding:2px 10px;font-size:13px}
pre,code{font-family:"Fira Code","PingFang SC","Microsoft YaHei UI",ui-monospace,monospace;font-feature-settings:"calt" 1,"liga" 1;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
section>code,pre{padding:14px;border-radius:calc(var(--radius) + 3px);display:block;background:var(--soft);border:1px solid var(--line)}
section>code{color:var(--accent)}
.markdown-content :not(pre)>code{background:var(--soft);border-radius:4px;padding:2px 4px}
.muted,blockquote{color:var(--muted)}
blockquote{border-left:3px solid var(--accent);padding-left:14px;margin-left:0}
img{max-width:100%;height:auto}
table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:14px}
th,td{padding:9px 12px;border-bottom:1px solid var(--line);text-align:left;overflow-wrap:anywhere}
th{color:var(--muted);background:var(--soft)}
tbody tr:hover{background:var(--soft)}
.doc-literal{white-space:pre-wrap}
.doc-table-scroll{max-width:100%;min-width:0;overflow-x:auto;border-radius:var(--radius)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.doc-parameter-table{min-width:720px;table-layout:fixed}
.doc-parameter-table th,.doc-parameter-table td:nth-child(4){white-space:nowrap}
@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}section,nav a{transition:border-color .18s}}
@media print{:root{--ink:black;--paper:white;--base:white;--soft:white;--line:#bbb;--accent:#223986;--muted:#353c49;--mint:#176455;--tint:white}section{box-shadow:none}nav{display:none}.doc-parameter-table{min-width:0}.doc-parameter-table th,.doc-parameter-table td:nth-child(4){white-space:normal}th,td{padding:4px}}
`;

function errorCodeHTML(codes = [], text = uiText) {
  if (!codes.length) return "";
  return (
    `<section class="card error-code-document"><h2>${escape(text("状态码 / 错误码"))}</h2><table><thead><tr><th>${escape(text("代码"))}</th><th>${escape(text("说明"))}</th></tr></thead><tbody>` +
    codes
      .map(
        (item) =>
          "<tr><td><code>" +
          escape(item.code) +
          "</code></td><td>" +
          escape(item.label).replace(/\n/g, "<br>") +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></section>"
  );
}
function errorCodeMarkdown(codes = []) {
  if (!codes.length) return "";
  const cell = (value) =>
    escape(value)
      .replace(/([\\`*_{}\[\]()#+.!|])/g, "\\$1")
      .replace(/\r?\n/g, " / ");
  return (
    "\n\n## 状态码 / 错误码\n\n| 代码 | 说明 |\n| --- | --- |\n" +
    codes
      .map((item) => "| " + cell(item.code) + " | " + cell(item.label) + " |")
      .join("\n") +
    "\n"
  );
}
const markdownText = (value) =>
  escape(value)
    .replace(/([\\`*_{}\[\]()#+.!|>~-])/g, "\\$1")
    .replace(/\r\n|\r|\n/g, "<br>");
const groups = [
  ["query", "Query 参数"],
  ["path", "Path 参数"],
  ["headers", "Header 参数"],
];
const columns = ["参数", "示例", "类型 / 必填 / Schema", "状态", "说明"];
const chineseText = workbenchText.bind(null, "zh-CN");
function codeBlock(value, language = "") {
  const text = String(value ?? "");
  const length = (expression) => {
    let size = 3;
    for (const match of text.matchAll(expression))
      size = Math.max(size, match[0].length + 1);
    return size;
  };
  const ticks = length(/`+/g),
    tildes = length(/~+/g);
  const fence = ticks <= tildes ? "`".repeat(ticks) : "~".repeat(tildes);
  return (
    fence +
    language +
    "\n" +
    text +
    (!text || text.endsWith("\n") ? "" : "\n") +
    fence +
    "\n"
  );
}
const parameterRows = (parameters, form = false, text = chineseText) =>
  documentationParameterRows(parameters, form, text);
function tableHTML(rows, text) {
  if (!rows.length)
    return '<p class="muted">' + escape(text("无表单项")) + "</p>";
  return (
    '<div class="doc-table-scroll" role="region" aria-label="' +
    escape(text("参数表，可横向滚动")) +
    '" tabindex="0"><table class="doc-parameter-table"><colgroup><col style="width:16%"><col style="width:34%"><col style="width:24%"><col style="width:8%"><col style="width:18%"></colgroup><thead><tr>' +
    columns.map((c) => "<th>" + escape(text(c)) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" +
          row
            .map(
              (value) => '<td class="doc-literal">' + escape(value) + "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function tableMarkdown(rows) {
  if (!rows.length) return "无表单项\n";
  return (
    "| " +
    columns.join(" | ") +
    " |\n| " +
    columns.map(() => "---").join(" | ") +
    " |\n" +
    rows
      .map((row) => "| " + row.map(markdownText).join(" | ") + " |")
      .join("\n") +
    "\n"
  );
}
export function requestDocumentationHTML(
  request,
  headingLevel = 3,
  text = uiText,
) {
  if (!Number.isInteger(headingLevel) || headingLevel < 1 || headingLevel > 6)
    throw Error("文档标题层级无效");
  const heading = (text) =>
    `<h${headingLevel}>${escape(text)}</h${headingLevel}>`;
  const paragraph = (caption, fields) =>
    "<p>" + escape(text(caption, fields)) + "</p>";
  let result = groups
    .map(([kind, label]) =>
      request[kind]?.length
        ? heading(text(label)) +
          tableHTML(parameterRows(request[kind], false, text), text)
        : "",
    )
    .join("");
  if (request.scriptURLMode === "sdk")
    result =
      paragraph(
        "SDK URL对象模式：脚本可修改URL集合；此处展示请求定义，不是执行后的请求。cURL仅支持无前置脚本或操作的请求定义；OpenAPI仅支持无前置处理、无运行时状态的静态URL定义；Path须为一一对应的完整命名段，Query名称须唯一；其余请使用项目备份。",
      ) + result;
  if (request.queryAddEqual === false)
    result =
      paragraph("空值 Query 参数不添加等号；URL 中已有查询保持原样。") + result;
  if (["apipost", "apipost-name"].includes(request.cookieEncoding))
    result =
      paragraph(
        "Cookie参数编码：{parts}避免重复编码；不改写显式Cookie请求头或Cookie管理器内容。",
        {
          parts: text(
            request.cookieEncoding === "apipost" ? "名称和值" : "仅名称",
          ),
        },
      ) + result;
  const type = request.bodyType ?? "none";
  if (type !== "none")
    result +=
      heading(text("请求体") + " · " + type) +
      (["form-data", "urlencoded"].includes(type)
        ? tableHTML(parameterRows(request.form || [], true, text), text)
        : "<pre>" + escape(request.body) + "</pre>");
  if (hasSchema(request.schema))
    result +=
      heading(text("请求结构")) +
      "<pre>" +
      escape(JSON.stringify(request.schema, null, 2)) +
      "</pre>";
  const definitions = documentationResponses(request);
  result +=
    heading(text("响应定义")) +
    ((Array.isArray(definitions) ? definitions.length : definitions)
      ? "<pre>" + escape(JSON.stringify(definitions, null, 2)) + "</pre>"
      : '<p class="muted">' + escape(text("未配置响应结构")) + "</p>");
  for (const example of request.examples || []) {
    result += heading((example.name ?? "") + " · " + (example.status ?? ""));
    const description = exampleDescription(request, example);
    if (description)
      result += '<p class="doc-literal">' + escape(description) + "</p>";
    if (example.headers && Object.keys(example.headers).length)
      result +=
        paragraph("示例响应 Header") +
        "<pre>" +
        escape(JSON.stringify(example.headers, null, 2)) +
        "</pre>";
    if (example.delayMs !== undefined)
      result += paragraph("Mock 延迟：{ms} ms（非服务时延保证）", {
        ms: example.delayMs,
      });
    result += "<pre>" + escape(example.body) + "</pre>";
  }
  return result;
}
function requestDocumentationMarkdown(request) {
  let result = groups
    .map(([kind, label]) =>
      request[kind]?.length
        ? "### " +
          label +
          "\n\n" +
          tableMarkdown(parameterRows(request[kind])) +
          "\n"
        : "",
    )
    .join("");
  if (request.scriptURLMode === "sdk")
    result =
      "SDK URL对象模式：脚本可修改URL集合；此处展示请求定义，不是执行后的请求。cURL仅支持无前置脚本或操作的请求定义；OpenAPI仅支持无前置处理、无运行时状态的静态URL定义；Path须为一一对应的完整命名段，Query名称须唯一；其余请使用项目备份。\n\n" +
      result;
  if (request.queryAddEqual === false)
    result = "空值 Query 参数不添加等号；URL 中已有查询保持原样。\n\n" + result;
  if (["apipost", "apipost-name"].includes(request.cookieEncoding))
    result =
      "Cookie参数编码：" +
      (request.cookieEncoding === "apipost" ? "名称和值" : "仅名称") +
      "避免重复编码；不改写显式Cookie请求头或Cookie管理器内容。\n\n" +
      result;
  const type = request.bodyType ?? "none";
  if (type !== "none")
    result +=
      "### 请求体 · " +
      markdownText(type) +
      "\n\n" +
      (["form-data", "urlencoded"].includes(type)
        ? tableMarkdown(parameterRows(request.form || [], true))
        : codeBlock(request.body, type === "json" ? "json" : "")) +
      "\n";
  if (hasSchema(request.schema))
    result +=
      "### 请求结构\n\n" +
      codeBlock(JSON.stringify(request.schema, null, 2), "json") +
      "\n";
  const definitions = documentationResponses(request);
  result +=
    "### 响应定义\n\n" +
    ((Array.isArray(definitions) ? definitions.length : definitions)
      ? codeBlock(JSON.stringify(definitions, null, 2), "json") + "\n"
      : "未配置响应结构\n\n");
  for (const example of request.examples || []) {
    result +=
      "### " +
      markdownText(example.name) +
      " · " +
      markdownText(example.status) +
      "\n\n";
    const description = exampleDescription(request, example);
    if (description) result += markdownText(description) + "\n\n";
    if (example.headers && Object.keys(example.headers).length)
      result +=
        "示例响应 Header\n\n" +
        codeBlock(JSON.stringify(example.headers, null, 2), "json") +
        "\n";
    if (example.delayMs !== undefined)
      result +=
        "Mock 延迟：" +
        markdownText(example.delayMs) +
        " ms（非服务时延保证）\n\n";
    result += codeBlock(example.body) + "\n";
  }
  return result;
}
export function exportDocumentation(
  project,
  format = "markdown",
  options = {},
) {
  const requests = project.requests.filter((request) => !request.deletedAt);
  const protocols = project.shareProtocols || [];
  if (format === "markdown")
    return (
      "# " +
      markdownText(project.name) +
      errorCodeMarkdown(project.settings?.statusCodes || []) +
      "\n\n" +
      (project.documents || [])
        .map(
          (document) =>
            "## " +
            markdownText(document.title) +
            attributeMarkdown(project, document, options.attributeKeys) +
            "\n\n" +
            document.content,
        )
        .join("\n\n") +
      "\n\n" +
      requests
        .map(
          (request) =>
            "## " +
            markdownText(request.name) +
            attributeMarkdown(project, request, options.attributeKeys) +
            "\n\n" +
            markdownText(request.method) +
            " " +
            markdownText(request.url) +
            "\n\n" +
            (request.description || "") +
            "\n\n" +
            requestDocumentationMarkdown(request),
        )
        .join("\n\n") +
      (protocols.length
        ? "\n\n" +
          protocols
            .map(
              (item) =>
                "## " +
                markdownText(item.name) +
                "\n\n" +
                markdownText(item.label) +
                " " +
                markdownText(item.url) +
                "\n\n" +
                (item.description || ""),
            )
            .join("\n\n")
        : "")
    );
  const language = options.language === "en" ? "en" : "zh-CN";
  const text = workbenchText.bind(null, language);
  const content =
    errorCodeHTML(project.settings?.statusCodes || [], text) +
    (project.documents || [])
      .map(
        (document) =>
          `<section><h2>${escape(document.title)}</h2>${attributeHTML(project, document, options.attributeKeys, text)}<div class="markdown-content">${renderMarkdown(document.content)}</div></section>`,
      )
      .join("") +
    requests
      .map(
        (request, index) =>
          `<section id="request-${index}"><span class="method">${escape(request.method)}</span><h2>${escape(request.name)}</h2>${attributeHTML(project, request, options.attributeKeys, text)}<code>${escape(request.url)}</code><div class="markdown-content">${renderMarkdown(request.description)}</div>${requestDocumentationHTML(request, 3, text)}</section>`,
      )
      .join("") +
    protocols
      .map(
        (item, index) =>
          `<section id="protocol-${index}"><span class="method">${escape(item.label)}</span><h2>${escape(item.name)}</h2><code>${escape(item.url)}</code><div class="markdown-content">${renderMarkdown(item.description)}</div></section>`,
      )
      .join("");
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${options.localReader ? "; font-src 'self'" : ""}"><title>${escape(project.name)} · ${escape(text("API 文档"))}</title><style>${options.localReader ? readerFontStyles : ""}${documentStyles}</style><header><h1>${escape(project.name)}</h1><p>${escape(text("离线 API 文档 · Locapi"))}</p><nav>${requests.map((request, index) => `<a href="#request-${index}">${escape(request.name)}</a>`).join("")}</nav></header><main>${content}</main></html>`;
}
