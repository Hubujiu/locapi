import { isDeepStrictEqual } from "node:util";
import { validateHeaderName, validateHeaderValue } from "node:http";
import urlParser from "postman-url-encoder/parser/index.js";
import { normalizeRequest } from "./request-definition.mjs";
import { validateMultipartPartMedia } from "./multipart-part-media.mjs";
import { postmanRawBodyPolicy } from "./postman-raw-body.mjs";
import { projectHistoryProjection } from "./request-definition-history.mjs";
import { folderDisplayName } from "./shared/folder-tree.js";

export const POSTMAN_DEFINITION_FORMAT = "postman-collection-v2.1";
const fail = () => {
  throw Error("Postman Collection 定义包含本出口不能保真的配置");
};
const empty = (v) =>
  v === undefined ||
  (Array.isArray(v)
    ? v.length === 0
    : v && typeof v === "object"
      ? Object.keys(v).length === 0
      : v === "");
const text = (v, max = 65536) => {
  if (
    typeof v !== "string" ||
    !v.isWellFormed() ||
    Buffer.byteLength(v) > max ||
    /[\0]/.test(v)
  )
    fail();
  return v;
};
const placeholders = /\{\{([A-Za-z_][A-Za-z0-9_.-]*)\}\}/g;
function template(value, max) {
  const literal = text(value, max);
  if (literal.replace(placeholders, "placeholder").includes("{{")) fail();
  return literal;
}

function pair(row, extra = []) {
  if (
    Object.keys(row).some(
      (key) =>
        !["key", "value", "enabled", "description", ...extra].includes(key),
    ) ||
    (row.enabled !== undefined && typeof row.enabled !== "boolean")
  )
    fail();
  const key = template(row.key, 8192);
  if (!key) fail();
  return {
    key,
    value: template(row.value),
    ...(row.enabled === false ? { disabled: true } : {}),
    ...(row.description ? { description: text(row.description) } : {}),
  };
}

function requestURL(source) {
  const raw = text(source.url, 1024 * 1024);
  if (!raw && !source.query?.length && !source.path?.length) return raw;
  const knownPath = new Map();
  for (const row of source.path || []) {
    const field = pair(row);
    // Postman substitutes path values directly into the path segment.
    if (
      field.disabled ||
      knownPath.has(field.key) ||
      !/^[A-Za-z0-9_.~-]+$/.test(field.value) ||
      field.value === "." ||
      field.value === ".."
    )
      fail();
    knownPath.set(field.key, field);
  }
  const boundPath = new Set();
  const queryAt = raw.indexOf("?");
  const postmanURL = raw.replace(
    /\/\{([A-Za-z0-9_-]+)\}(?=\/|\.|\?|$)/g,
    (_segment, key, index) => {
      if (
        (queryAt !== -1 && index > queryAt) ||
        !knownPath.has(key) ||
        boundPath.has(key)
      )
        fail();
      boundPath.add(key);
      return "/:" + key;
    },
  );
  if (boundPath.size !== knownPath.size) fail();
  // A leading variable can supply the base URL. Keep it as a placeholder and
  // validate the literal suffix independently of the environment.
  const candidate = postmanURL.replace(
    /^\{\{[A-Za-z_][A-Za-z0-9_.-]*\}\}(?=\/|$)/,
    "https://placeholder.invalid",
  );
  if (/[{}\s\\\x00-\x1f\x7f]|%(?![0-9a-fA-F]{2})/.test(candidate)) fail();
  const path = /^https?:\/\/[^/?#]+([^?#]*)/i.exec(candidate)?.[1];
  const colonSegments = path
    ?.split("/")
    .filter((segment) => segment.startsWith(":"));
  if (
    colonSegments?.length !== boundPath.size ||
    colonSegments.some(
      (segment) => !boundPath.has(segment.slice(1).split(".")[0]),
    )
  )
    fail();
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    fail();
  }
  if (parsed.username || parsed.password || candidate.includes("#")) fail();
  if (!source.query?.length && !knownPath.size) return raw;
  if (queryAt !== -1) fail();
  const { protocol, host, port, path: pathParts } = urlParser.parse(postmanURL);
  const query = (source.query || []).map((row) => pair(row));
  const rawQuery = query
    .filter((field) => !field.disabled)
    .map(({ key, value }) => new URLSearchParams([[key, value]]).toString())
    .join("&")
    .replace(/%7B%7B([A-Za-z_][A-Za-z0-9_.-]*)%7D%7D/g, "{{$1}}");
  return {
    raw: postmanURL + (rawQuery ? "?" + rawQuery : ""),
    host,
    ...(protocol ? { protocol } : {}),
    ...(port ? { port } : {}),
    ...(pathParts ? { path: pathParts } : {}),
    ...(query.length ? { query } : {}),
    ...(knownPath.size ? { variable: [...knownPath.values()] } : {}),
  };
}

function requestAuth(auth = { type: "none" }) {
  const { type, ...fields } = auth;
  if (type === "none" && empty(fields)) return { type: "noauth" };
  const keys = {
    basic: ["username", "password"],
    bearer: ["token"],
    apiKey: ["key", "value", "in"],
  }[type];
  if (
    !Array.isArray(keys) ||
    Object.keys(fields).some((key) => !keys.includes(key))
  )
    fail();
  if (type === "apiKey" && !["header", "query"].includes(auth.in)) fail();
  const outputType = type === "apiKey" ? "apikey" : type;
  return {
    type: outputType,
    [outputType]: keys.map((key) => ({
      key,
      value: template(fields[key]),
      type: "string",
    })),
  };
}

function requestBody(source, headers) {
  const body = template(source.body ?? "", 4 * 1024 * 1024);
  const form = source.form || [];
  const contentType = headers.find(
    (h) => !h.disabled && h.key.toLowerCase() === "content-type",
  );
  const media = postmanRawBodyPolicy(source);
  if (source.bodyType === "none" && !body && !form.length && !media) return;
  if (["GET", "HEAD"].includes(source.method)) fail();
  if (source.bodyType === "json" && !form.length && !media) {
    const raw = body || "{}";
    if (!raw.includes("{{")) {
      try {
        JSON.parse(raw);
      } catch {
        fail();
      }
    }
    return { mode: "raw", raw, options: { raw: { language: "json" } } };
  }
  if (source.bodyType === "raw" && !form.length) {
    if (!media && (!contentType?.value || /[{}]/.test(contentType.value)))
      fail();
    const language = media?.language || "text";
    if (language === "json") fail();
    return {
      mode: "raw",
      raw: body,
      ...(language === "default" ? {} : { options: { raw: { language } } }),
    };
  }
  if (body || media) fail();
  if (source.bodyType === "urlencoded" || source.bodyType === "form-data") {
    const multipart = source.bodyType === "form-data";
    if (multipart && contentType) fail();
    validateMultipartPartMedia(source);
    const mode = multipart ? "formdata" : "urlencoded";
    return {
      mode,
      [mode]: form.map((row) => {
        if (
          (row.type !== undefined && row.type !== "text") ||
          (row.requiresFile !== undefined && row.requiresFile !== false)
        )
          fail();
        return {
          ...pair(row, [
            "type",
            "requiresFile",
            ...(multipart ? ["contentType"] : []),
          ]),
          type: "text",
          ...(row.contentType ? { contentType: row.contentType } : {}),
        };
      }),
    };
  }
  fail();
}

function requestItem(source) {
  const defaults = normalizeRequest({ id: source.id });
  const represented = new Set([
    "id",
    "name",
    "description",
    "folder",
    "method",
    "url",
    "query",
    "path",
    "headers",
    "auth",
    "bodyType",
    "body",
    "form",
    "postmanRawBody",
  ]);
  for (const [key, value] of Object.entries(source)) {
    if (represented.has(key)) continue;
    if (
      [
        "inheritAuth",
        "inheritGlobalParameters",
        "inheritSharedScripts",
      ].includes(key) &&
      typeof value === "boolean"
    )
      continue;
    // These local identities have no behavior and are not exported.
    if (["createdAt", "updatedAt"].includes(key)) {
      text(value);
      continue;
    }
    if (
      !Object.hasOwn(defaults, key) ||
      !isDeepStrictEqual(value, defaults[key])
    )
      fail();
  }
  const method = text(source.method, 32);
  if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method)) fail();
  const headers = [];
  const names = new Set();
  for (const row of source.headers || []) {
    const field = pair(row);
    const { key, value } = field;
    if (/[{}]/.test(key)) fail();
    try {
      validateHeaderName(key);
      validateHeaderValue(key, value.replace(placeholders, "placeholder"));
    } catch {
      fail();
    }
    const name = key.toLowerCase();
    if (
      names.has(name) ||
      [
        "host",
        "content-length",
        "transfer-encoding",
        "trailer",
        "connection",
        "upgrade",
        "expect",
      ].includes(name)
    )
      fail();
    names.add(name);
    headers.push(field);
  }
  const body = requestBody(source, headers);
  const request = {
    method,
    url: requestURL(source),
    header: headers,
    auth: requestAuth(source.auth),
    ...(body ? { body } : {}),
    ...(source.description ? { description: text(source.description) } : {}),
  };
  return {
    name: text(source.name, 8192),
    request,
  };
}

// This exporter never executes or resolves definitions. It is independent from
// cURL/code-example literal-body preparation and multipart export paths.
export function exportPostmanDefinition(project) {
  const p = projectHistoryProjection(project, {
    maxBytes: 32 * 1024 * 1024,
    maxDepth: 64,
    maxNodes: 200000,
  });
  const allowed = new Set([
    "id",
    "version",
    "name",
    "description",
    "createdAt",
    "updatedAt",
    "archived",
    "requests",
    "folders",
    "environments",
    "globalVariables",
    "settings",
    "documents",
    "cases",
    "caseFolders",
    "dictionary",
    "modelFolders",
    "protocols",
    "openapiComponents",
    "servers",
    "parameterDictionary",
  ]);
  for (const [key, value] of Object.entries(p)) {
    if (!allowed.has(key)) fail();
    if (
      [
        "documents",
        "cases",
        "caseFolders",
        "dictionary",
        "modelFolders",
        "protocols",
        "servers",
        "parameterDictionary",
      ].includes(key) &&
      !empty(value)
    )
      fail();
  }
  if (
    p.openapiComponents &&
    Object.values(p.openapiComponents).some((v) => !empty(v))
  )
    fail();
  if (
    Object.keys(p.settings || {}).some(
      (key) => !["folderDisplayNames", "folderDescriptions"].includes(key),
    )
  )
    fail();
  const root = [],
    folders = new Map([["", root]]),
    declared = new Set(p.folders || []);
  function ensureFolder(folder) {
    if (folders.has(folder)) return folders.get(folder);
    text(folder, 8192);
    const parts = folder.split("/");
    if (parts.some((x) => !x || x === "." || x === "..")) fail();
    let prefix = "";
    for (const part of parts) {
      const parent = prefix;
      prefix = prefix ? prefix + "/" + part : part;
      if (!folders.has(prefix)) {
        const item = [];
        const name = text(folderDisplayName(prefix, p.settings, part), 8192);
        const descriptions = p.settings?.folderDescriptions;
        const description =
          descriptions && Object.hasOwn(descriptions, prefix)
            ? text(descriptions[prefix])
            : "";
        folders
          .get(parent)
          .push({ name, item, ...(description ? { description } : {}) });
        folders.set(prefix, item);
      }
    }
    return folders.get(folder);
  }
  for (const request of p.requests || []) {
    if (request.folder && !declared.has(request.folder)) fail();
    ensureFolder(request.folder || "").push(requestItem(request));
  }
  for (const folder of declared) ensureFolder(folder);
  return {
    info: {
      name: text(p.name, 8192),
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      ...(p.description ? { description: text(p.description) } : {}),
    },
    item: root,
  };
}
