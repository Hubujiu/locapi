import {
  hasHeaderSerialization,
  encodeHeaderObject,
} from "./openapi-header-objects.mjs";
import { validateHeaderName, validateHeaderValue } from "node:http";
import { systemHeaderRows } from "./shared/global-parameters.js";
// Do not turn ambiguous framing/authentication fields into repeated wire fields.
const singleton = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "content-type",
  "authorization",
  "proxy-authorization",
  "connection",
  "upgrade",
  "expect",
  "trailer",
  "te",
  "user-agent",
  "referer",
  "from",
  "if-modified-since",
  "if-unmodified-since",
  "max-forwards",
]);
export function requestHeaderMap(rows = [], authType = "none") {
  if (!Array.isArray(rows)) throw Error("请求头必须为数组");
  const headers = Object.create(null);
  for (const row of rows) {
    if (row.enabled === false || !row.key) continue;
    const key = String(row.key).toLowerCase(),
      value = hasHeaderSerialization(row)
        ? encodeHeaderObject(row)
        : String(row.value ?? "");
    validateHeaderName(key);
    validateHeaderValue(key, value);
    if (Object.hasOwn(headers, key)) {
      if (
        singleton.has(key) ||
        (authType === "aws" &&
          [
            "x-amz-date",
            "x-amz-security-token",
            "x-amz-content-sha256",
            "cookie",
            "set-cookie",
          ].includes(key))
      )
        throw Error("不允许重复的控制/单值请求头: " + key);
      if (authType === "edgegrid")
        throw Error("此签名认证的重复请求头尚未验证，请明确合并值");
      if (Array.isArray(headers[key])) headers[key].push(value);
      else headers[key] = [headers[key], value];
    } else headers[key] = value;
  }
  return headers;
}

export function generatedHTTP1Headers(request, prepared) {
  if (typeof request.getHeader !== "function") return undefined;
  const generated = {};
  const host = request.getHeader("host");
  if (typeof host === "string" && !Object.hasOwn(prepared, "host"))
    generated.host = host;
  // Node exposes Host through getHeader. Implicit framing and connection
  // fields are added during serialization and are absent from getHeaders.
  const serialized = request._header;
  if (typeof serialized === "string") {
    const lines =
      /\r\n(connection|content-length|transfer-encoding):[ \t]*([^\r\n]*)/gi;
    for (const [, name, value] of serialized.matchAll(lines)) {
      const key = name.toLowerCase();
      if (!Object.hasOwn(prepared, key)) generated[key] = value;
    }
  }
  return Object.keys(generated).length ? generated : undefined;
}

export function applySystemRequestHeaders(definition, headers) {
  if (!definition.systemHeaders) return;
  const explicit = new Set(
    (definition.headers || []).map((row) =>
      String(row.key ?? "").toLowerCase(),
    ),
  );
  for (const { key, value, enabled } of systemHeaderRows(
    { systemHeaders: definition.systemHeaders },
    definition.httpVersion,
  )) {
    const name = key.toLowerCase();
    if (name !== "connection" && enabled && !explicit.has(name))
      headers[name] = value;
  }
}

export function systemConnectionHeader(
  definition,
  headers,
  version = definition.httpVersion,
) {
  if (
    !definition.systemHeaders ||
    version === "2" ||
    Object.hasOwn(headers, "connection")
  )
    return undefined;
  return definition.systemHeaders.Connection === false ||
    definition.headers?.some(
      (row) =>
        row.enabled === false &&
        String(row.key ?? "").toLowerCase() === "connection",
    )
    ? false
    : "keep-alive";
}
