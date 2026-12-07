import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { validateHeaderName, validateHeaderValue } from "node:http";
import { prepareLiteralHTTPExport, toCurl } from "./core.mjs";
import { literalCodeClients } from "./request-code-clients.mjs";
import {
  multipartCodeLimit,
  multipartSnippet,
} from "./request-code-multipart.mjs";
import { requestCodeTargets } from "./shared/request-code-targets.js";
const require = createRequire(import.meta.url);
let snippetzMod;
const loadSnippetz = () =>
  (snippetzMod ??= require("@scalar/snippetz").snippetz());

const supported = new Set(
  requestCodeTargets.map(({ target, client }) => target + "/" + client),
);
const unsafeHeaders = new Set([
  "connection",
  "content-length",
  "expect",
  "host",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);
const browserHeaders = new Set([
  "accept-charset",
  "accept-encoding",
  "access-control-request-headers",
  "access-control-request-method",
  "cookie",
  "cookie2",
  "date",
  "dnt",
  "keep-alive",
  "origin",
  "permissions-policy",
  "referer",
  "via",
]);
const javaImports = {
  asynchttp: "import org.asynchttpclient.*;",
  nethttp: "import java.net.http.*;",
  okhttp: "import okhttp3.*;",
  unirest: "import kong.unirest.core.*;",
};

function javaSource(client, code) {
  // Keep snippets portable to Java compilers using a legacy source encoding.
  return (
    javaImports[client] +
    "\n\n" +
    code.replace(
      /[^\x00-\x7f]/g,
      (unit) => "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0"),
    )
  );
}

// Encode the literal body, never parse JSON or interpolate it as Python source.
function pythonBytes(text) {
  return (
    'b"' +
    Array.from(Buffer.from(text, "utf8"), (byte) =>
      byte >= 0x20 && byte <= 0x7e && byte !== 0x22 && byte !== 0x5c
        ? String.fromCharCode(byte)
        : "\\x" + byte.toString(16).padStart(2, "0"),
    ).join("") +
    '"'
  );
}

function pythonCode(client, method, url, rows, text, multipart) {
  const literal = multipart
    ? `base64.b64decode("${multipart.base64}")`
    : text === undefined
      ? undefined
      : pythonBytes(text);
  const imports = multipart ? ["import base64"] : [];
  const headers = Object.fromEntries(
    rows.map(({ name, value }) => [name, value]),
  );
  if (client === "requests")
    return [
      ...imports,
      "import requests",
      "",
      "response = requests.request(",
      `    ${JSON.stringify(method)}, ${JSON.stringify(url.href)},`,
      ...(rows.length ? [`    headers=${JSON.stringify(headers)},`] : []),
      ...(literal === undefined ? [] : [`    data=${literal},`]),
      ")",
      "print(response.text)",
    ].join("\n");
  return [
    ...imports,
    "import http.client",
    "",
    `conn = http.client.${url.protocol === "https:" ? "HTTPSConnection" : "HTTPConnection"}(${JSON.stringify(url.host)})`,
    ...(literal === undefined ? [] : ["", `payload = ${literal}`]),
    ...(rows.length ? ["", `headers = ${JSON.stringify(headers)}`] : []),
    "",
    `conn.request(${JSON.stringify(method)}, ${JSON.stringify(url.pathname + url.search)}${literal === undefined ? "" : ", body=payload"}${rows.length ? ", headers=headers" : ""})`,
    "",
    "response = conn.getresponse()",
    "print(response.read().decode())",
    "",
    "conn.close()",
  ].join("\n");
}

export function assertCodeTarget(target, client) {
  if (
    typeof target !== "string" ||
    typeof client !== "string" ||
    !supported.has(target + "/" + client)
  )
    throw Error("暂不支持此代码生成目标");
}

function result(target, client, code, multipart) {
  const limit = multipart ? multipartCodeLimit : 1024 * 1024;
  if (
    typeof code !== "string" ||
    !code.trim() ||
    code.includes("\0") ||
    Buffer.byteLength(code) > limit
  )
    throw Error("生成的代码无效或超过 " + limit / (1024 * 1024) + " MiB");
  return {
    target,
    client,
    code,
    warnings: [
      "代码可能包含认证信息，请勿公开分享。",
      "示例不运行前后置脚本；超时、重定向、代理、TLS 和客户端默认请求头可能与工作台不同。",
    ],
  };
}

// Produce code as text only. The caller must never execute generated code.
export function generateRequestCode(input, target, client, options = {}) {
  assertCodeTarget(target, client);
  const codeOptions = { ...options, codeMultipart: true };
  if (target === "shell" && client === "curl")
    return result(
      target,
      client,
      toCurl(input, codeOptions),
      input.bodyType === "form-data",
    );

  const { request, url, headers, multipart } = prepareLiteralHTTPExport(
    input,
    codeOptions,
  );
  if (url.username || url.password)
    throw Error("代码示例暂不支持 URL 内的认证信息");
  if (url.href.split("#", 1)[0].endsWith("?"))
    throw Error("代码示例暂不支持保留空查询分隔符");
  if (request.proxy || request.httpVersion !== "1.1")
    throw Error("代码示例暂不支持代理或指定 HTTP/2");
  if (request.auth.type === "digest")
    throw Error("代码示例暂不支持 Digest 认证");
  if (/[\x00-\x1f\x7f'"\\\u2028\u2029]/u.test(url.href))
    throw Error("代码生成器不能安全表达此 URL");
  if (request.auth.type === "basic")
    headers.authorization =
      "Basic " +
      Buffer.from(
        (request.auth.username || "") + ":" + (request.auth.password || ""),
        "utf8",
      ).toString("base64");
  const browser = target === "javascript";
  if (
    (browser || (target === "node" && client === "fetch")) &&
    ["CONNECT", "TRACE", "TRACK"].includes(request.method)
  )
    throw Error("此客户端不支持该 HTTP 方法");
  const rows = [];
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    if (
      unsafeHeaders.has(lower) ||
      Object.hasOwn(Object.prototype, name) ||
      name === "prototype"
    )
      throw Error("代码示例暂不支持控制传输的请求头");
    if (browser && (browserHeaders.has(lower) || /^(proxy-|sec-)/.test(lower)))
      throw Error(`浏览器不允许设置请求头 ${name}`);
    if (Array.isArray(value) && value.length !== 1)
      throw Error("代码示例暂不支持重复请求头");
    const rendered = String(Array.isArray(value) ? value[0] : value);
    validateHeaderName(name);
    validateHeaderValue(name, rendered);
    if (!rendered.isWellFormed()) throw Error("请求头包含无效 Unicode");
    if (
      target === "python" &&
      client === "python3" &&
      /: (?:true|false|null)(?=,|\n)/u.test(rendered)
    )
      throw Error("Python 生成器无法保真表达此请求头");
    rows.push({ name, value: rendered });
  }
  let text;
  if (request.bodyType === "urlencoded")
    text = new URLSearchParams(
      request.form
        .filter((v) => v.enabled !== false)
        .map((v) => [v.key, v.value]),
    ).toString();
  else if (!multipart && request.bodyType !== "none") text = request.body;
  if (text !== undefined && !text.isWellFormed())
    throw Error("代码示例正文包含无效 Unicode");
  if (
    (multipart || text !== undefined) &&
    ["GET", "HEAD"].includes(request.method)
  )
    throw Error("代码示例暂不支持 GET 或 HEAD 正文");
  if (
    Buffer.byteLength(JSON.stringify({ url: url.href, headers: rows, text })) >
    1024 * 1024
  )
    throw Error("代码生成输入超过 1 MiB");
  const { method } = request;
  if (target === "python")
    return result(
      target,
      client,
      pythonCode(client, method, url, rows, text, multipart),
      multipart,
    );
  const render = literalCodeClients.get(target + "/" + client);
  if (render)
    return result(
      target,
      client,
      render({ target, method, url, headers: rows, text, multipart }),
      multipart,
    );

  // A literal postData text must not take a client's parsed-JSON or form branch.
  // The effective Content-Type is already represented by the header rows.
  const scalarTarget = target === "javascript" ? "js" : target;
  const snippet = loadSnippetz();
  const payload = {
    method,
    url: url.href,
    headers: rows,
    queryString: [],
    ...(text === undefined ? {} : { postData: { text } }),
  };
  const code = multipart
    ? multipartSnippet(
        snippet.print,
        scalarTarget,
        client,
        payload,
        multipart.base64,
        "localapi-body-" + randomUUID(),
      )
    : snippet.print(scalarTarget, client, payload);
  return result(
    target,
    client,
    target === "java" && code ? javaSource(client, code) : code,
    multipart,
  );
}
