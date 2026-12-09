import { createHash } from "node:crypto";
import {
  validateResourceDocument,
  validateResourceFolder,
} from "./api-resource-lifecycle.mjs";
import { validateMockResponse } from "./shared/response-example.js";

export const EXTRA_IMPORT_FORMATS = Object.freeze([
  "apifox",
  "yapi",
  "har",
  "insomnia",
  "apidoc",
  "apizza",
  "eolink",
]);

const HTTP_METHODS = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
  "TRACE",
]);
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_ITEMS = 2000;
const MAX_DEPTH = 24;

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function stableId(prefix, seed) {
  return (
    prefix +
    "-" +
    createHash("sha256").update(String(seed)).digest("hex").slice(0, 16)
  );
}

function safeMethod(value, fallback = "GET") {
  const upper = String(value || fallback)
    .trim()
    .toUpperCase();
  if (!HTTP_METHODS.has(upper)) throw Error("不支持的 HTTP 方法: " + upper);
  return upper;
}

function sanitizeSegment(value) {
  const cleaned = String(value ?? "")
    .replaceAll("/", "／")
    .replaceAll("\0", "")
    .trim();
  if (
    !cleaned ||
    cleaned === "." ||
    cleaned === ".." ||
    FORBIDDEN_KEYS.has(cleaned)
  )
    return "";
  return cleaned.slice(0, 120);
}

function joinFolder(parent, segment) {
  const part = sanitizeSegment(segment);
  if (!part) return parent || "";
  const full = parent ? `${parent}/${part}` : part;
  validateResourceFolder(full);
  return full;
}

function stripSimpleHtml(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<\/?[^>]+>/g, "")
    .trim();
}

function safeHttpBaseUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().replace(/\/$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    )
      return trimmed;
  } catch {
    /* ignore non-HTTP URLs */
  }
  return "";
}

function expressPathToTemplate(rawPath) {
  return String(rawPath || "/").replace(
    /\/:([A-Za-z_][A-Za-z0-9_-]*)/g,
    "/{$1}",
  );
}

function parseJsonSafe(text) {
  if (typeof text !== "string" || !text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function safeExample(name, status, body, headers = {}) {
  const code = Number.isInteger(Number(status)) ? Number(status) : 200;
  if (code < 100 || code > 599) return null;
  const cleanHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const lower = String(k || "")
      .trim()
      .toLowerCase();
    if (!lower || lower.startsWith(":") || FORBIDDEN_KEYS.has(lower)) continue;
    cleanHeaders[lower] = String(v ?? "");
  }
  const example = {
    name: String(name || `响应 ${code}`).slice(0, 200),
    status: code,
    body: typeof body === "string" ? body : JSON.stringify(body ?? ""),
    ...(Object.keys(cleanHeaders).length ? { headers: cleanHeaders } : {}),
  };
  try {
    validateMockResponse(example, { allowInformational: true });
    return example;
  } catch {
    return null;
  }
}

function normalizeInsomniaTemplates(text) {
  if (typeof text !== "string") return "";
  return text.replace(
    /\{\{\s*(?:_\.)?([A-Za-z0-9_.-]+)\s*\}\}/g,
    (_, key) => `{{${key}}}`,
  );
}

function isYApiCategory(item) {
  return (
    isObject(item) &&
    typeof item.name === "string" &&
    Array.isArray(item.list) &&
    item.list.every(
      (entry) =>
        isObject(entry) &&
        (typeof entry.path === "string" ||
          typeof entry.query_path?.path === "string"),
    )
  );
}

function isApidocEntry(item) {
  return (
    isObject(item) &&
    typeof item.type === "string" &&
    HTTP_METHODS.has(item.type.trim().toUpperCase()) &&
    typeof item.url === "string" &&
    item.url.trim().length > 0 &&
    (typeof item.group === "string" ||
      typeof item.title === "string" ||
      typeof item.name === "string" ||
      typeof item.filename === "string" ||
      isObject(item.parameter) ||
      isObject(item.success) ||
      Array.isArray(item.query) ||
      Array.isArray(item.body))
  );
}

export function detectExtraImportFormat(doc) {
  if (Array.isArray(doc)) {
    if (!doc.length) return null;
    if (doc.every(isYApiCategory)) return "yapi";
    if (doc.every(isApidocEntry)) return "apidoc";
    return null;
  }
  if (!isObject(doc)) return null;
  if (isObject(doc.project_info) && Array.isArray(doc.categorys))
    return "apizza";
  if (
    isObject(doc.projectInfo) &&
    (Array.isArray(doc.apiGroupList) || Array.isArray(doc.apiList))
  )
    return "eolink";
  if (
    typeof doc.apifoxProject === "string" ||
    doc.$schema?.app === "apifox" ||
    Array.isArray(doc.apiCollection)
  )
    return "apifox";
  if (isObject(doc.log) && Array.isArray(doc.log.entries)) return "har";
  if (
    (doc._type === "export" && Array.isArray(doc.resources)) ||
    (Number.isInteger(doc.__export_format) && Array.isArray(doc.resources)) ||
    (typeof doc.type === "string" &&
      doc.type.startsWith("collection.insomnia.rest/") &&
      Array.isArray(doc.collection))
  )
    return "insomnia";
  if (
    Array.isArray(doc.api_data) &&
    doc.api_data.length > 0 &&
    doc.api_data.every(isApidocEntry)
  )
    return "apidoc";
  if (
    Array.isArray(doc.data) &&
    doc.data.length > 0 &&
    doc.data.every(isApidocEntry) &&
    (doc.project === undefined || isObject(doc.project))
  )
    return "apidoc";
  if (
    typeof doc.name === "string" &&
    Array.isArray(doc.list) &&
    doc.list.length > 0 &&
    doc.list.every(
      (entry) =>
        isObject(entry) &&
        (typeof entry.path === "string" ||
          typeof entry.query_path?.path === "string") &&
        typeof entry.method === "string",
    )
  )
    return "yapi";
  return null;
}

export function isExtraImportDocument(doc) {
  return detectExtraImportFormat(doc) !== null;
}

function emptyBundle(format) {
  return {
    format,
    requests: [],
    folders: [],
    documents: [],
    dictionary: [],
    openapiComponents: { schemas: {} },
    environments: [],
    servers: [],
    globalVariables: {},
  };
}

function importApifoxAuth(auth) {
  if (
    !isObject(auth) ||
    !auth.type ||
    auth.type === "noauth" ||
    auth.type === "none"
  )
    return {
      auth: { type: "none" },
      inheritAuth: auth?.type === "noauth" ? false : undefined,
    };
  const type = String(auth.type).toLowerCase();
  if (type === "bearer") {
    const token =
      typeof auth.bearer === "string"
        ? auth.bearer
        : (auth.bearer?.token ?? auth.token ?? "");
    return { auth: { type: "bearer", token: String(token) } };
  }
  if (type === "basic") {
    return {
      auth: {
        type: "basic",
        username: String(auth.basic?.username ?? auth.username ?? ""),
        password: String(auth.basic?.password ?? auth.password ?? ""),
      },
    };
  }
  if (type === "apikey") {
    const cfg = auth.apikey || auth.apiKey || auth;
    return {
      auth: {
        type: "apiKey",
        key: String(cfg.key || "X-API-Key"),
        value: String(cfg.value ?? ""),
        in: cfg.in === "query" ? "query" : "header",
      },
    };
  }
  if (type === "digest") {
    const cfg = auth.digest || auth;
    return {
      auth: {
        type: "digest",
        username: String(cfg.username ?? ""),
        password: String(cfg.password ?? ""),
      },
    };
  }
  return { auth: { type: "none" } };
}

function importApifox(doc, { normalizeRequest }) {
  if (!Array.isArray(doc.apiCollection))
    throw Error("Apifox 文件缺少有效的 apiCollection 数组");
  const out = emptyBundle("apifox");
  const folders = new Set();
  const serverIdMap = new Map();
  const rawServers = Array.isArray(doc.projectSetting?.servers)
    ? doc.projectSetting.servers
    : Array.isArray(doc.servers)
      ? doc.servers
      : [];
  const registerServer = (rawId, rawName) => {
    const key = String(rawId || "default");
    if (serverIdMap.has(key)) return serverIdMap.get(key);
    const mappedId = stableId("apifox-srv", `${doc.info?.name || ""}\0${key}`);
    const name = String(rawName || (key === "default" ? "默认服务" : key))
      .trim()
      .slice(0, 200);
    serverIdMap.set(key, mappedId);
    out.servers.push({ id: mappedId, name: name || "Apifox 服务" });
    return mappedId;
  };
  for (const srv of rawServers) {
    if (isObject(srv)) registerServer(srv.id || srv.name, srv.name || srv.id);
  }
  if (Array.isArray(doc.environments)) {
    for (const [idx, env] of doc.environments.entries()) {
      if (!isObject(env)) continue;
      const variables = {};
      for (const list of [env.variables, env.parameters]) {
        if (!Array.isArray(list)) continue;
        for (const row of list) {
          if (
            isObject(row) &&
            typeof row.name === "string" &&
            row.name.trim() &&
            !FORBIDDEN_KEYS.has(row.name.trim())
          ) {
            variables[row.name.trim()] = String(
              row.value ?? row.initialValue ?? row.example ?? "",
            );
          }
        }
      }
      const serverUrls = {};
      if (isObject(env.baseUrls)) {
        for (const [srvKey, rawUrl] of Object.entries(env.baseUrls)) {
          const valid = safeHttpBaseUrl(rawUrl);
          if (!valid) continue;
          const mappedId = registerServer(srvKey, srvKey);
          serverUrls[mappedId] = valid;
        }
      }
      const fallbackBase = safeHttpBaseUrl(env.baseUrl);
      if (fallbackBase) {
        variables.baseUrl ??= fallbackBase;
        if (out.servers.length === 0) registerServer("default", "默认服务");
        for (const srv of out.servers) {
          serverUrls[srv.id] ??= fallbackBase;
        }
      }
      out.environments.push({
        id: stableId("apifox-env", `${env.id || idx}\0${env.name || ""}`),
        name: String(env.name || `Apifox 环境 ${idx + 1}`)
          .trim()
          .slice(0, 200),
        variables,
        ...(Object.keys(serverUrls).length ? { serverUrls } : {}),
      });
    }
  }
  if (Array.isArray(doc.globalVariables)) {
    for (const row of doc.globalVariables) {
      if (
        isObject(row) &&
        typeof row.name === "string" &&
        row.name.trim() &&
        !FORBIDDEN_KEYS.has(row.name.trim())
      ) {
        out.globalVariables[row.name.trim()] = String(row.value ?? "");
      }
    }
  } else if (isObject(doc.globalVariables)) {
    for (const [k, v] of Object.entries(doc.globalVariables)) {
      if (k.trim() && !FORBIDDEN_KEYS.has(k.trim()))
        out.globalVariables[k.trim()] = String(v ?? "");
    }
  }

  const defaultServerId = out.servers[0]?.id || "";
  const mapParams = (list) =>
    (Array.isArray(list) ? list : [])
      .filter((p) => isObject(p) && typeof p.name === "string" && p.name.trim())
      .map((p) => ({
        key: p.name.trim(),
        value: String(p.example ?? p.value ?? ""),
        enabled: p.enable !== false && p.disabled !== true,
        required: p.required === true,
        description: String(p.description || ""),
      }));

  const walkApis = (nodes, folder = "", inheritedAuth, depth = 0) => {
    if (depth > MAX_DEPTH) throw Error("Apifox 目录层级过深");
    for (const node of nodes || []) {
      if (!isObject(node)) continue;
      const effectiveAuth =
        isObject(node.auth) && Object.keys(node.auth).length
          ? node.auth
          : inheritedAuth;
      if (isObject(node.api)) {
        if (out.requests.length >= MAX_ITEMS)
          throw Error(`Apifox 导入接口数量超过上限 (${MAX_ITEMS})`);
        const api = node.api;
        const method = safeMethod(api.method || "GET");
        const rawPath = String(api.path || "/").trim();
        const isAbs = /^https?:\/\//i.test(rawPath);
        const boundServiceId = isAbs
          ? ""
          : api.serverId && serverIdMap.has(String(api.serverId))
            ? serverIdMap.get(String(api.serverId))
            : defaultServerId;
        const normalizedPath = isAbs
          ? rawPath
          : expressPathToTemplate(
              rawPath.startsWith("/") ? rawPath : "/" + rawPath,
            );
        const url = isAbs
          ? rawPath
          : boundServiceId
            ? normalizedPath
            : `{{baseUrl}}${normalizedPath}`;
        const params = isObject(api.parameters) ? api.parameters : {};
        const reqBody = isObject(api.requestBody) ? api.requestBody : {};
        const mime = String(reqBody.type || "none").toLowerCase();
        let bodyType = "none";
        let body = "";
        let form = [];
        let schema = {};
        if (mime.includes("json")) {
          bodyType = "json";
          if (isObject(reqBody.jsonSchema))
            schema = structuredClone(reqBody.jsonSchema);
          body =
            typeof reqBody.example === "string"
              ? reqBody.example
              : reqBody.example !== undefined
                ? JSON.stringify(reqBody.example, null, 2)
                : "";
        } else if (mime.includes("x-www-form-urlencoded")) {
          bodyType = "urlencoded";
          form = mapParams(reqBody.parameters).map((f) => ({
            ...f,
            type: "text",
          }));
        } else if (mime.includes("form-data") || mime.includes("multipart")) {
          bodyType = "form-data";
          form = (Array.isArray(reqBody.parameters) ? reqBody.parameters : [])
            .filter(
              (p) => isObject(p) && typeof p.name === "string" && p.name.trim(),
            )
            .map((p) => ({
              key: p.name.trim(),
              value:
                p.type === "file" ? "" : String(p.example ?? p.value ?? ""),
              enabled: p.enable !== false,
              type: p.type === "file" ? "file" : "text",
              requiresFile: p.type === "file",
              description: String(p.description || ""),
            }));
        } else if (
          mime &&
          mime !== "none" &&
          typeof reqBody.example === "string"
        ) {
          bodyType = "raw";
          body = reqBody.example;
        }
        const responses = [];
        const responseById = new Map();
        if (Array.isArray(api.responses)) {
          for (const resp of api.responses) {
            if (!isObject(resp)) continue;
            const status = String(resp.code ?? resp.status ?? 200);
            const media =
              resp.contentType === "xml"
                ? "application/xml"
                : resp.contentType === "html"
                  ? "text/html"
                  : resp.contentType === "raw"
                    ? "text/plain"
                    : "application/json";
            responseById.set(String(resp.id ?? status), {
              status,
              media,
              name: resp.name,
            });
            responses.push({
              status,
              description: String(resp.name || ""),
              content: {
                [media]: {
                  schema: isObject(resp.jsonSchema)
                    ? structuredClone(resp.jsonSchema)
                    : {},
                },
              },
              headers: {},
            });
          }
        }
        const examples = [];
        if (Array.isArray(api.responseExamples)) {
          for (const ex of api.responseExamples) {
            if (!isObject(ex)) continue;
            const meta = responseById.get(String(ex.responseId ?? "")) || {
              status: "200",
              media: "application/json",
            };
            const built = safeExample(
              ex.name || meta.name || `响应 ${meta.status}`,
              Number(meta.status) || 200,
              ex.data ?? ex.body ?? "",
              { "content-type": meta.media },
            );
            if (built) examples.push(built);
          }
        }
        const authResult = importApifoxAuth(
          isObject(api.auth) && Object.keys(api.auth).length
            ? api.auth
            : effectiveAuth,
        );
        out.requests.push(
          normalizeRequest({
            name: String(
              node.name || api.name || rawPath || "未命名接口",
            ).slice(0, 200),
            folder,
            method,
            url,
            ...(boundServiceId ? { serviceId: boundServiceId } : {}),
            description: String(api.description || node.description || ""),
            query: mapParams(params.query),
            path: mapParams(params.path),
            headers: mapParams(params.header),
            cookies: mapParams(params.cookie),
            auth: authResult.auth,
            ...(authResult.inheritAuth === false ? { inheritAuth: false } : {}),
            bodyType,
            body,
            form,
            schema,
            responses,
            examples,
            importNotes: ["从 Apifox 原生 JSON 文件导入。"],
          }),
        );
      }
      if (Array.isArray(node.items)) {
        const isRootWrapper =
          depth === 0 &&
          ["root", "根目录"].includes(
            String(node.name || "")
              .trim()
              .toLowerCase(),
          );
        const nextFolder = isRootWrapper
          ? folder
          : joinFolder(folder, node.name);
        if (nextFolder) folders.add(nextFolder);
        walkApis(node.items, nextFolder, effectiveAuth, depth + 1);
      }
    }
  };
  walkApis(doc.apiCollection);

  const walkDocs = (nodes, folder = "", depth = 0) => {
    if (depth > MAX_DEPTH) return;
    for (const node of nodes || []) {
      if (!isObject(node)) continue;
      if (typeof node.content === "string") {
        const docItem = {
          id: stableId(
            "apifox-doc",
            `${node.id || out.documents.length}\0${folder}\0${node.name || ""}`,
          ),
          title: String(node.name || "未命名文档").slice(0, 200),
          content: node.content,
          folder,
        };
        validateResourceDocument(docItem);
        out.documents.push(docItem);
      }
      if (Array.isArray(node.items)) {
        const isRootWrapper =
          depth === 0 &&
          ["root", "根目录"].includes(
            String(node.name || "")
              .trim()
              .toLowerCase(),
          );
        const nextFolder = isRootWrapper
          ? folder
          : joinFolder(folder, node.name);
        if (nextFolder) folders.add(nextFolder);
        walkDocs(node.items, nextFolder, depth + 1);
      }
    }
  };
  if (Array.isArray(doc.docCollection)) walkDocs(doc.docCollection);

  const seenSchemaIds = new Set();
  const walkSchemas = (nodes, depth = 0) => {
    if (depth > MAX_DEPTH) return;
    for (const node of nodes || []) {
      if (!isObject(node)) continue;
      const schemaObj = isObject(node.schema?.jsonSchema)
        ? node.schema.jsonSchema
        : isObject(node.jsonSchema)
          ? node.jsonSchema
          : null;
      if (schemaObj && typeof node.name === "string" && node.name.trim()) {
        const baseName = node.name.trim().slice(0, 180);
        let schemaId = baseName.replace(/[^A-Za-z0-9_.-]/g, "_") || "Model";
        if (FORBIDDEN_KEYS.has(schemaId) || seenSchemaIds.has(schemaId))
          schemaId = stableId(
            "apifox-model",
            `${baseName}\0${out.dictionary.length}`,
          );
        seenSchemaIds.add(schemaId);
        const cloned = structuredClone(schemaObj);
        out.dictionary.push({
          id: schemaId,
          name: baseName,
          description: String(
            node.description || node.schema?.description || "",
          ),
          schema: cloned,
        });
        out.openapiComponents.schemas[schemaId] = structuredClone(cloned);
      }
      if (Array.isArray(node.items)) walkSchemas(node.items, depth + 1);
    }
  };
  if (Array.isArray(doc.schemaCollection)) walkSchemas(doc.schemaCollection);

  out.folders = [...folders].sort();
  if (!out.requests.length && !out.documents.length && !out.dictionary.length)
    throw Error("Apifox 文件中未发现可导入的接口、文档或模型");
  return out;
}

function importYApi(doc, { normalizeRequest }) {
  const categories = Array.isArray(doc) ? doc : [doc];
  if (!categories.length || !categories.every(isYApiCategory))
    throw Error("YApi 文件格式无效，需要包含分类及 list 数组");
  const out = emptyBundle("yapi");
  const folders = new Set();
  for (const category of categories) {
    const folder = joinFolder("", category.name);
    if (folder) folders.add(folder);
    for (const item of category.list) {
      if (out.requests.length >= MAX_ITEMS)
        throw Error(`YApi 导入接口数量超过上限 (${MAX_ITEMS})`);
      const rawPath = String(item.path || item.query_path?.path || "/").trim();
      const method = safeMethod(item.method || "GET");
      const isAbs = /^https?:\/\//i.test(rawPath);
      const url = isAbs
        ? rawPath
        : `{{baseUrl}}${expressPathToTemplate(rawPath.startsWith("/") ? rawPath : "/" + rawPath)}`;
      const query = (Array.isArray(item.req_query) ? item.req_query : [])
        .filter(
          (q) => isObject(q) && typeof q.name === "string" && q.name.trim(),
        )
        .map((q) => ({
          key: q.name.trim(),
          value: String(q.example ?? q.value ?? ""),
          enabled: true,
          required:
            q.required === "1" || q.required === 1 || q.required === true,
          description: String(q.desc || ""),
        }));
      const pathParams = (Array.isArray(item.req_params) ? item.req_params : [])
        .filter(
          (p) => isObject(p) && typeof p.name === "string" && p.name.trim(),
        )
        .map((p) => ({
          key: p.name.trim(),
          value: String(p.example ?? ""),
          enabled: true,
          required: true,
          description: String(p.desc || ""),
        }));
      const headers = (Array.isArray(item.req_headers) ? item.req_headers : [])
        .filter(
          (h) => isObject(h) && typeof h.name === "string" && h.name.trim(),
        )
        .map((h) => ({
          key: h.name.trim(),
          value: String(h.value ?? h.example ?? ""),
          enabled: true,
          required:
            h.required === "1" || h.required === 1 || h.required === true,
          description: String(h.desc || ""),
        }));
      const contentTypeHeader = headers
        .find((h) => h.key.toLowerCase() === "content-type")
        ?.value.toLowerCase();
      const rawBodyType = String(item.req_body_type || "").toLowerCase();
      let bodyType = "none";
      let body = "";
      let form = [];
      let schema = {};
      if (rawBodyType === "json") {
        bodyType = "json";
        if (item.req_body_is_json_schema) {
          const parsedSchema = parseJsonSafe(item.req_body_other);
          if (isObject(parsedSchema)) schema = parsedSchema;
          else body = String(item.req_body_other || "");
        } else {
          body = String(item.req_body_other || "");
        }
      } else if (rawBodyType === "form") {
        const rows = Array.isArray(item.req_body_form)
          ? item.req_body_form
          : [];
        const multipart =
          contentTypeHeader?.includes("multipart/form-data") ||
          rows.some((r) => r?.type === "file");
        bodyType = multipart ? "form-data" : "urlencoded";
        form = rows
          .filter(
            (r) => isObject(r) && typeof r.name === "string" && r.name.trim(),
          )
          .map((r) => ({
            key: r.name.trim(),
            value: r.type === "file" ? "" : String(r.example ?? r.value ?? ""),
            enabled: true,
            type: r.type === "file" ? "file" : "text",
            requiresFile: r.type === "file",
            description: String(r.desc || ""),
          }));
      } else if (rawBodyType === "raw" && item.req_body_other) {
        bodyType = "raw";
        body = String(item.req_body_other);
      }
      const responses = [];
      const examples = [];
      if (typeof item.res_body === "string" && item.res_body.trim()) {
        const media =
          String(item.res_body_type || "json").toLowerCase() === "raw"
            ? "text/plain"
            : "application/json";
        if (item.res_body_is_json_schema) {
          const parsed = parseJsonSafe(item.res_body);
          if (isObject(parsed)) {
            responses.push({
              status: "200",
              description: "成功响应",
              content: { [media]: { schema: parsed } },
              headers: {},
            });
          }
        } else {
          const ex = safeExample("成功响应", 200, item.res_body, {
            "content-type": media,
          });
          if (ex) examples.push(ex);
        }
      }
      out.requests.push(
        normalizeRequest({
          name: String(item.title || rawPath || "未命名接口").slice(0, 200),
          folder,
          method,
          url,
          description: String(
            item.markdown || stripSimpleHtml(item.desc) || "",
          ),
          query,
          path: pathParams,
          headers,
          bodyType,
          body,
          form,
          schema,
          responses,
          examples,
          importNotes: ["从 YApi 原生 JSON 文件导入。"],
        }),
      );
    }
  }
  out.folders = [...folders].sort();
  if (!out.requests.length) throw Error("YApi 文件中未发现可导入的接口");
  return out;
}

function importHar(doc, { normalizeRequest }) {
  if (!isObject(doc.log) || !Array.isArray(doc.log.entries))
    throw Error("HAR 文件缺少有效的 log.entries 数组");
  const out = emptyBundle("har");
  const skippedHeaders = new Set([
    "host",
    "content-length",
    "cookie",
    "connection",
    "transfer-encoding",
  ]);
  for (const [index, entry] of doc.log.entries.entries()) {
    if (!isObject(entry) || !isObject(entry.request))
      throw Error(`HAR 第 ${index + 1} 条记录缺少 request 对象`);
    if (out.requests.length >= MAX_ITEMS)
      throw Error(`HAR 导入接口数量超过上限 (${MAX_ITEMS})`);
    const req = entry.request;
    const method = safeMethod(req.method || "GET");
    let parsedUrl;
    try {
      parsedUrl = new URL(String(req.url || ""));
    } catch {
      throw Error(`HAR 第 ${index + 1} 条记录 URL 无效`);
    }
    if (!["http:", "https:"].includes(parsedUrl.protocol))
      throw Error(`HAR 第 ${index + 1} 条记录仅支持 HTTP/HTTPS URL`);
    const queryRows =
      Array.isArray(req.queryString) && req.queryString.length
        ? req.queryString
            .filter((q) => isObject(q) && typeof q.name === "string")
            .map((q) => ({
              key: q.name,
              value: String(q.value ?? ""),
              enabled: true,
            }))
        : [...parsedUrl.searchParams.entries()].map(([k, v]) => ({
            key: k,
            value: v,
            enabled: true,
          }));
    const cleanUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
    const headers = (Array.isArray(req.headers) ? req.headers : [])
      .filter(
        (h) =>
          isObject(h) &&
          typeof h.name === "string" &&
          h.name.trim() &&
          !h.name.startsWith(":") &&
          !skippedHeaders.has(h.name.trim().toLowerCase()),
      )
      .map((h) => ({
        key: h.name.trim(),
        value: String(h.value ?? ""),
        enabled: true,
      }));
    const cookies = (Array.isArray(req.cookies) ? req.cookies : [])
      .filter((c) => isObject(c) && typeof c.name === "string" && c.name.trim())
      .map((c) => ({
        key: c.name.trim(),
        value: String(c.value ?? ""),
        enabled: true,
      }));
    let bodyType = "none";
    let body = "";
    let form = [];
    if (isObject(req.postData)) {
      const mime = String(req.postData.mimeType || "").toLowerCase();
      if (mime.includes("x-www-form-urlencoded")) {
        bodyType = "urlencoded";
        if (Array.isArray(req.postData.params) && req.postData.params.length) {
          form = req.postData.params
            .filter((p) => isObject(p) && typeof p.name === "string")
            .map((p) => ({
              key: p.name,
              value: String(p.value ?? ""),
              enabled: true,
              type: "text",
            }));
        } else if (typeof req.postData.text === "string") {
          form = [...new URLSearchParams(req.postData.text).entries()].map(
            ([k, v]) => ({ key: k, value: v, enabled: true, type: "text" }),
          );
        }
      } else if (mime.includes("multipart/form-data")) {
        bodyType = "form-data";
        form = (Array.isArray(req.postData.params) ? req.postData.params : [])
          .filter((p) => isObject(p) && typeof p.name === "string")
          .map((p) => {
            const isFile = Boolean(p.fileName);
            return {
              key: p.name,
              value: isFile ? "" : String(p.value ?? ""),
              enabled: true,
              type: isFile ? "file" : "text",
              requiresFile: isFile,
              ...(isFile ? { filename: String(p.fileName) } : {}),
            };
          });
      } else if (mime.includes("json") || mime.includes("+json")) {
        bodyType = "json";
        body = String(req.postData.text ?? "");
      } else if (typeof req.postData.text === "string" && req.postData.text) {
        bodyType = "raw";
        body = req.postData.text;
      }
    }
    const examples = [];
    if (isObject(entry.response) && Number.isInteger(entry.response.status)) {
      const content = isObject(entry.response.content)
        ? entry.response.content
        : {};
      if (
        typeof content.text === "string" &&
        content.encoding !== "base64" &&
        Buffer.byteLength(content.text) <= 2 * 1024 * 1024
      ) {
        const respHeaders = {};
        for (const h of Array.isArray(entry.response.headers)
          ? entry.response.headers
          : []) {
          if (
            isObject(h) &&
            typeof h.name === "string" &&
            !h.name.startsWith(":")
          )
            respHeaders[h.name.toLowerCase()] = String(h.value ?? "");
        }
        if (content.mimeType && !respHeaders["content-type"])
          respHeaders["content-type"] = String(content.mimeType);
        const ex = safeExample(
          `HAR ${entry.response.status}`,
          entry.response.status,
          content.text,
          respHeaders,
        );
        if (ex) examples.push(ex);
      }
    }
    out.requests.push(
      normalizeRequest({
        name: `${method} ${parsedUrl.pathname || "/"}`.slice(0, 200),
        folder: "",
        method,
        url: cleanUrl,
        query: queryRows,
        headers,
        cookies,
        bodyType,
        body,
        form,
        examples,
        importNotes: ["从 HAR 1.2 归档导入。"],
      }),
    );
  }
  if (!out.requests.length) throw Error("HAR 文件中未发现可导入的请求记录");
  return out;
}

function flattenEnvVariables(data, prefix = "", target = {}, depth = 0) {
  if (!isObject(data) || depth > 8) return target;
  for (const [k, v] of Object.entries(data)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (!key || FORBIDDEN_KEYS.has(k) || FORBIDDEN_KEYS.has(key)) continue;
    if (v === null || v === undefined) continue;
    if (
      typeof v === "string" ||
      typeof v === "number" ||
      typeof v === "boolean"
    )
      target[key] = String(v);
    else if (isObject(v)) flattenEnvVariables(v, key, target, depth + 1);
  }
  return target;
}

function mapInsomniaAuth(auth) {
  if (
    !isObject(auth) ||
    auth.disabled === true ||
    !auth.type ||
    auth.type === "none"
  )
    return { type: "none" };
  const type = String(auth.type).toLowerCase();
  if (type === "bearer")
    return {
      type: "bearer",
      token: normalizeInsomniaTemplates(String(auth.token ?? "")),
    };
  if (type === "basic")
    return {
      type: "basic",
      username: normalizeInsomniaTemplates(String(auth.username ?? "")),
      password: normalizeInsomniaTemplates(String(auth.password ?? "")),
    };
  if (type === "apikey")
    return {
      type: "apiKey",
      key: String(auth.key || "X-API-Key"),
      value: normalizeInsomniaTemplates(String(auth.value ?? "")),
      in:
        auth.addTo === "queryParams" || auth.in === "query"
          ? "query"
          : "header",
    };
  if (type === "digest")
    return {
      type: "digest",
      username: normalizeInsomniaTemplates(String(auth.username ?? "")),
      password: normalizeInsomniaTemplates(String(auth.password ?? "")),
    };
  return { type: "none" };
}

function mapInsomniaBody(bodyObj) {
  if (!isObject(bodyObj)) return { bodyType: "none", body: "", form: [] };
  const mime = String(bodyObj.mimeType || "").toLowerCase();
  if (mime.includes("x-www-form-urlencoded")) {
    return {
      bodyType: "urlencoded",
      body: "",
      form: (Array.isArray(bodyObj.params) ? bodyObj.params : [])
        .filter((p) => isObject(p) && typeof p.name === "string")
        .map((p) => ({
          key: p.name,
          value: normalizeInsomniaTemplates(String(p.value ?? "")),
          enabled: p.disabled !== true,
          type: "text",
        })),
    };
  }
  if (mime.includes("multipart/form-data")) {
    return {
      bodyType: "form-data",
      body: "",
      form: (Array.isArray(bodyObj.params) ? bodyObj.params : [])
        .filter((p) => isObject(p) && typeof p.name === "string")
        .map((p) => {
          const isFile = p.type === "file" || Boolean(p.fileName);
          return {
            key: p.name,
            value: isFile
              ? ""
              : normalizeInsomniaTemplates(String(p.value ?? "")),
            enabled: p.disabled !== true,
            type: isFile ? "file" : "text",
            requiresFile: isFile,
            ...(isFile && p.fileName
              ? { filename: String(p.fileName).split(/[\\/]/).at(-1) }
              : {}),
          };
        }),
    };
  }
  if (mime.includes("json") || mime.includes("+json")) {
    return {
      bodyType: "json",
      body: normalizeInsomniaTemplates(String(bodyObj.text ?? "")),
      form: [],
    };
  }
  if (typeof bodyObj.text === "string" && bodyObj.text) {
    return {
      bodyType: "raw",
      body: normalizeInsomniaTemplates(bodyObj.text),
      form: [],
    };
  }
  return { bodyType: "none", body: "", form: [] };
}

function importInsomnia(doc, { normalizeRequest }) {
  const out = emptyBundle("insomnia");
  const folders = new Set();

  // Insomnia v5 YAML format
  if (
    typeof doc.type === "string" &&
    doc.type.startsWith("collection.insomnia.rest/") &&
    Array.isArray(doc.collection)
  ) {
    const walkV5 = (items, folder = "", depth = 0) => {
      if (depth > MAX_DEPTH) throw Error("Insomnia 目录层级过深");
      for (const item of items || []) {
        if (!isObject(item)) continue;
        if (Array.isArray(item.children)) {
          const next = joinFolder(folder, item.name);
          if (next) folders.add(next);
          walkV5(item.children, next, depth + 1);
          continue;
        }
        if (typeof item.url === "string") {
          const bodyMapped = mapInsomniaBody(item.body);
          const url = normalizeInsomniaTemplates(item.url.trim());
          out.requests.push(
            normalizeRequest({
              name: String(item.name || url || "未命名接口").slice(0, 200),
              folder,
              method: safeMethod(item.method || "GET"),
              url:
                /^https?:\/\//i.test(url) || url.includes("{{")
                  ? url
                  : `{{baseUrl}}${url.startsWith("/") ? url : "/" + url}`,
              description: String(
                item.meta?.description || item.description || "",
              ),
              headers: (Array.isArray(item.headers) ? item.headers : [])
                .filter((h) => isObject(h) && typeof h.name === "string")
                .map((h) => ({
                  key: h.name,
                  value: normalizeInsomniaTemplates(String(h.value ?? "")),
                  enabled: h.disabled !== true,
                })),
              query: (Array.isArray(item.parameters) ? item.parameters : [])
                .filter((q) => isObject(q) && typeof q.name === "string")
                .map((q) => ({
                  key: q.name,
                  value: normalizeInsomniaTemplates(String(q.value ?? "")),
                  enabled: q.disabled !== true,
                })),
              auth: mapInsomniaAuth(item.authentication),
              ...bodyMapped,
              importNotes: ["从 Insomnia 原生导出文件导入。"],
            }),
          );
        }
      }
    };
    walkV5(doc.collection);
    if (isObject(doc.environments)) {
      const baseVars = flattenEnvVariables(doc.environments.data);
      if (Object.keys(baseVars).length || doc.environments.name) {
        out.environments.push({
          id: stableId("insomnia-env", doc.environments.name || "base"),
          name: String(doc.environments.name || "Base Environment").slice(
            0,
            200,
          ),
          variables: baseVars,
        });
      }
      for (const [idx, sub] of (
        doc.environments.subEnvironments || []
      ).entries()) {
        if (!isObject(sub)) continue;
        out.environments.push({
          id: stableId("insomnia-env", `${sub.name || idx}\0sub`),
          name: String(sub.name || `Insomnia 环境 ${idx + 1}`).slice(0, 200),
          variables: { ...baseVars, ...flattenEnvVariables(sub.data) },
        });
      }
    }
    out.folders = [...folders].sort();
    if (!out.requests.length && !out.environments.length)
      throw Error("Insomnia 文件中未发现可导入的请求或环境");
    return out;
  }

  // Insomnia v4 JSON / YAML format
  if (!Array.isArray(doc.resources))
    throw Error("Insomnia 导出文件缺少 resources 数组");
  const byId = new Map();
  for (const res of doc.resources) {
    if (isObject(res) && typeof res._id === "string") byId.set(res._id, res);
  }
  const folderFor = (parentId) => {
    const segments = [];
    const seen = new Set();
    let current = parentId;
    while (current && !seen.has(current)) {
      seen.add(current);
      const node = byId.get(current);
      if (!node || node._type === "workspace") break;
      if (node._type === "request_group") {
        const seg = sanitizeSegment(node.name);
        if (seg) segments.unshift(seg);
      }
      current = node.parentId;
    }
    const full = segments.join("/");
    if (full) {
      validateResourceFolder(full);
      folders.add(full);
    }
    return full;
  };
  const resolveEnvData = (env) => {
    const chain = [];
    const seen = new Set();
    let current = env;
    while (current && !seen.has(current._id)) {
      seen.add(current._id);
      chain.unshift(current);
      const parent = byId.get(current.parentId);
      current = parent && parent._type === "environment" ? parent : null;
    }
    const merged = {};
    for (const item of chain) flattenEnvVariables(item.data, "", merged);
    return merged;
  };
  for (const res of doc.resources) {
    if (!isObject(res)) continue;
    if (res._type === "request_group") {
      folderFor(res._id);
    } else if (res._type === "environment") {
      const vars = resolveEnvData(res);
      out.environments.push({
        id: stableId(
          "insomnia-env",
          res._id || res.name || out.environments.length,
        ),
        name: String(res.name || "Insomnia 环境").slice(0, 200),
        variables: vars,
      });
    } else if (res._type === "request") {
      if (out.requests.length >= MAX_ITEMS)
        throw Error(`Insomnia 导入接口数量超过上限 (${MAX_ITEMS})`);
      const folder = folderFor(res.parentId);
      const rawUrl = normalizeInsomniaTemplates(String(res.url || "").trim());
      const url =
        /^https?:\/\//i.test(rawUrl) || rawUrl.includes("{{")
          ? rawUrl
          : `{{baseUrl}}${rawUrl.startsWith("/") ? rawUrl : "/" + rawUrl}`;
      const bodyMapped = mapInsomniaBody(res.body);
      out.requests.push(
        normalizeRequest({
          name: String(res.name || rawUrl || "未命名接口").slice(0, 200),
          folder,
          method: safeMethod(res.method || "GET"),
          url,
          description: String(res.description || ""),
          headers: (Array.isArray(res.headers) ? res.headers : [])
            .filter(
              (h) => isObject(h) && typeof h.name === "string" && h.name.trim(),
            )
            .map((h) => ({
              key: h.name.trim(),
              value: normalizeInsomniaTemplates(String(h.value ?? "")),
              enabled: h.disabled !== true,
            })),
          query: (Array.isArray(res.parameters) ? res.parameters : [])
            .filter(
              (q) => isObject(q) && typeof q.name === "string" && q.name.trim(),
            )
            .map((q) => ({
              key: q.name.trim(),
              value: normalizeInsomniaTemplates(String(q.value ?? "")),
              enabled: q.disabled !== true,
            })),
          path: (Array.isArray(res.pathParameters) ? res.pathParameters : [])
            .filter(
              (p) => isObject(p) && typeof p.name === "string" && p.name.trim(),
            )
            .map((p) => ({
              key: p.name.trim(),
              value: normalizeInsomniaTemplates(String(p.value ?? "")),
              enabled: true,
            })),
          auth: mapInsomniaAuth(res.authentication),
          ...bodyMapped,
          importNotes: ["从 Insomnia v4 原生文件导入。"],
        }),
      );
    }
  }
  out.folders = [...folders].sort();
  if (!out.requests.length && !out.environments.length)
    throw Error("Insomnia 文件中未发现可导入的请求或环境");
  return out;
}

function apidocSchemaType(rawType) {
  const lower = String(rawType || "string")
    .trim()
    .toLowerCase();
  if (lower.endsWith("[]") || lower.includes("array")) return "array";
  if (lower === "integer" || lower === "int") return "integer";
  if (lower === "number" || lower === "float" || lower === "double")
    return "number";
  if (lower === "boolean" || lower === "bool") return "boolean";
  if (lower === "object") return "object";
  return "string";
}

function buildApidocSchema(fields) {
  const properties = {};
  const required = [];
  for (const field of fields) {
    const key = String(field.field || "").trim();
    if (!key || key.includes(".") || FORBIDDEN_KEYS.has(key)) continue;
    const type = apidocSchemaType(field.type);
    properties[key] = {
      type,
      ...(field.description
        ? { description: stripSimpleHtml(field.description) }
        : {}),
      ...(field.defaultValue !== undefined
        ? { default: field.defaultValue }
        : {}),
    };
    if (field.optional === false) required.push(key);
  }
  return Object.keys(properties).length
    ? {
        type: "object",
        properties,
        ...(required.length ? { required } : {}),
      }
    : {};
}

function parseApidocExampleContent(content, defaultStatus = 200) {
  if (typeof content !== "string") return { status: defaultStatus, body: "" };
  const trimmed = content.trim();
  const match = trimmed.match(
    /^HTTP\/[0-9.]+\s+(\d{3})[^\r\n]*\r?\n([\s\S]*)$/i,
  );
  if (match) {
    return {
      status: Number(match[1]) || defaultStatus,
      body: match[2].trim(),
    };
  }
  return { status: defaultStatus, body: trimmed };
}

function flattenApidocFieldGroups(container) {
  if (!isObject(container?.fields)) return [];
  const rows = [];
  for (const group of Object.values(container.fields)) {
    if (Array.isArray(group)) rows.push(...group.filter(isObject));
  }
  return rows;
}

function importApidoc(doc, { normalizeRequest }) {
  const entries = Array.isArray(doc)
    ? doc
    : Array.isArray(doc.api_data)
      ? doc.api_data
      : Array.isArray(doc.data)
        ? doc.data
        : null;
  if (!entries || !entries.length || !entries.every(isApidocEntry))
    throw Error("Apidoc 文件格式无效，需要 api_data.json 数组");
  const projectMeta = isObject(doc.api_project)
    ? doc.api_project
    : isObject(doc.project)
      ? doc.project
      : null;
  const projectBase = safeHttpBaseUrl(projectMeta?.url);
  const out = emptyBundle("apidoc");
  const folders = new Set();
  for (const item of entries) {
    if (out.requests.length >= MAX_ITEMS)
      throw Error(`Apidoc 导入接口数量超过上限 (${MAX_ITEMS})`);
    const folder = joinFolder("", item.groupTitle || item.group || "");
    if (folder) folders.add(folder);
    const method = safeMethod(item.type);
    const rawUrl = String(item.url).trim();
    const isAbs = /^https?:\/\//i.test(rawUrl);
    const templatedPath = isAbs
      ? rawUrl
      : expressPathToTemplate(rawUrl.startsWith("/") ? rawUrl : "/" + rawUrl);
    const url = isAbs
      ? rawUrl
      : `${projectBase || "{{baseUrl}}"}${templatedPath}`;
    const pathNames = new Set(
      [...templatedPath.matchAll(/\{([A-Za-z_][A-Za-z0-9_-]*)\}/g)].map(
        (m) => m[1],
      ),
    );
    const headers = flattenApidocFieldGroups(item.header)
      .filter((f) => typeof f.field === "string" && f.field.trim())
      .map((f) => ({
        key: f.field.trim(),
        value: String(f.defaultValue ?? ""),
        enabled: true,
        required: f.optional === false,
        description: stripSimpleHtml(f.description),
      }));
    const rawParams = flattenApidocFieldGroups(item.parameter);
    const explicitQuery = Array.isArray(item.query)
      ? item.query.filter(isObject)
      : [];
    const explicitBody = Array.isArray(item.body)
      ? item.body.filter(isObject)
      : [];
    const pathParams = [];
    const seenPath = new Set();
    const query = [];
    const bodyFields = [...explicitBody];

    for (const q of explicitQuery) {
      if (typeof q.field !== "string" || !q.field.trim()) continue;
      query.push({
        key: q.field.trim(),
        value: String(q.defaultValue ?? ""),
        enabled: true,
        required: q.optional === false,
        description: stripSimpleHtml(q.description),
      });
    }
    const queryLikeMethod = ["GET", "DELETE", "HEAD", "OPTIONS"].includes(
      method,
    );
    for (const f of rawParams) {
      if (typeof f.field !== "string" || !f.field.trim()) continue;
      const fieldName = f.field.trim();
      if (pathNames.has(fieldName)) {
        seenPath.add(fieldName);
        pathParams.push({
          key: fieldName,
          value: String(f.defaultValue ?? ""),
          enabled: true,
          required: true,
          description: stripSimpleHtml(f.description),
        });
      } else if (queryLikeMethod && !explicitBody.length) {
        query.push({
          key: fieldName,
          value: String(f.defaultValue ?? ""),
          enabled: true,
          required: f.optional === false,
          description: stripSimpleHtml(f.description),
        });
      } else {
        bodyFields.push(f);
      }
    }
    for (const name of pathNames) {
      if (!seenPath.has(name)) {
        pathParams.push({
          key: name,
          value: "",
          enabled: true,
          required: true,
        });
      }
    }
    let bodyType = "none";
    let body = "";
    let schema = {};
    const paramExamples = Array.isArray(item.parameter?.examples)
      ? item.parameter.examples.filter(isObject)
      : [];
    if (bodyFields.length) {
      bodyType = "json";
      schema = buildApidocSchema(bodyFields);
      const sample = {};
      for (const f of bodyFields) {
        if (
          typeof f.field !== "string" ||
          !f.field.trim() ||
          f.field.includes(".")
        )
          continue;
        const type = apidocSchemaType(f.type);
        if (f.defaultValue !== undefined)
          sample[f.field.trim()] = f.defaultValue;
        else if (type === "integer" || type === "number")
          sample[f.field.trim()] = 0;
        else if (type === "boolean") sample[f.field.trim()] = true;
        else if (type === "array") sample[f.field.trim()] = [];
        else if (type === "object") sample[f.field.trim()] = {};
        else sample[f.field.trim()] = "";
      }
      if (Object.keys(sample).length) body = JSON.stringify(sample, null, 2);
    }
    if (paramExamples.length) {
      const first = paramExamples[0];
      const text = String(first.content || "").trim();
      if (text) {
        const isJson =
          String(first.type || "").toLowerCase() === "json" ||
          parseJsonSafe(text) !== undefined;
        bodyType = isJson ? "json" : "raw";
        body = text;
      }
    }
    const examples = [];
    for (const [list, fallbackCode] of [
      [item.success?.examples, 200],
      [item.error?.examples, 400],
    ]) {
      for (const ex of Array.isArray(list) ? list : []) {
        if (!isObject(ex) || typeof ex.content !== "string") continue;
        const parsed = parseApidocExampleContent(ex.content, fallbackCode);
        const media =
          String(ex.type || "").toLowerCase() === "json" ||
          parseJsonSafe(parsed.body) !== undefined
            ? "application/json"
            : "text/plain";
        const built = safeExample(
          ex.title || `响应 ${parsed.status}`,
          parsed.status,
          parsed.body,
          { "content-type": media },
        );
        if (built) examples.push(built);
      }
    }
    const responses = [];
    const successFields = flattenApidocFieldGroups(item.success);
    if (successFields.length) {
      const respSchema = buildApidocSchema(successFields);
      if (Object.keys(respSchema).length) {
        responses.push({
          status: "200",
          description: "成功响应",
          content: { "application/json": { schema: respSchema } },
          headers: {},
        });
      }
    }
    out.requests.push(
      normalizeRequest({
        name: String(item.title || item.name || rawUrl).slice(0, 200),
        folder,
        method,
        url,
        description: stripSimpleHtml(item.description),
        headers,
        path: pathParams,
        query,
        bodyType,
        body,
        schema,
        responses,
        examples,
        importNotes: ["从 Apidoc 原生 JSON 文件导入。"],
      }),
    );
  }
  out.folders = [...folders].sort();
  return out;
}

function exportRows(rows, key, value, description) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) throw Error("接口参数列表无效");
  return rows
    .filter(
      (item) =>
        isObject(item) && typeof item[key] === "string" && item[key].trim(),
    )
    .map((item) => ({
      key: item[key],
      value: String(item[value] ?? ""),
      description: String(item[description] ?? ""),
      enabled: ![true, 1, "1"].includes(item.checked),
      required: [true, 1, "1"].includes(item.require),
    }));
}

function importProjectJSON(doc, format, normalizeRequest) {
  const out = emptyBundle(format);
  const apizza = format === "apizza";
  const folders = new Set();
  const label = apizza ? "Apizza" : "Eolink";
  const eolinkMethods = [
    "POST",
    "GET",
    "PUT",
    "DELETE",
    "HEAD",
    "OPTIONS",
    "PATCH",
  ];
  let count = 0;
  function walk(items, parent, depth) {
    if (depth > MAX_DEPTH || !Array.isArray(items))
      throw Error(label + " 项目目录无效");
    for (const item of items) {
      if (++count > MAX_ITEMS || !isObject(item))
        throw Error(label + " 项目内容无效或超出导入上限");
      const base = apizza ? item : item.baseInfo;
      const url = apizza ? base?.url : base?.apiURI;
      if (typeof url !== "string" || !url.trim()) {
        const lists = apizza
          ? [item.api_list, item.sub_categorys]
          : [item.apiList, item.apiGroupChildList];
        if (
          isObject(item.baseInfo) ||
          Object.hasOwn(item, "url") ||
          !lists.some(Array.isArray)
        )
          throw Error(label + " 文件包含无效的接口或目录");
        const folder = joinFolder(
          parent,
          (apizza ? item.name : item.groupName) || "未命名目录",
        );
        if (folder) folders.add(folder);
        for (const list of lists)
          if (list != null) walk(list, folder, depth + 1);
        continue;
      }
      const headerRows = apizza
        ? exportRows(item.header_params, "key", "value", "desc")
        : exportRows(
            item.headerInfo,
            "headerName",
            "headerValue",
            "headerDesc",
          );
      const query = apizza
        ? exportRows(item.query_params, "key", "value", "desc")
        : exportRows(item.urlParam, "paramKey", "paramInfo", "paramName");
      const eolinkType = String(base.apiRequestParamType ?? "");
      const type = apizza
        ? base.body_type
        : { 0: "form-data", 1: "raw" }[eolinkType];
      const body = apizza ? base.body_raw : base.apiRequestRaw;
      const mime =
        headerRows.find((row) => row.key.toLowerCase() === "content-type")
          ?.value || "";
      const bodyType =
        type === "raw"
          ? mime.includes("json") ||
            (!mime && parseJsonSafe(body) !== undefined)
            ? "json"
            : "raw"
          : type === "x-www-form-urlencoded"
            ? "urlencoded"
            : type === "form-data"
              ? "form-data"
              : "none";
      const params = apizza ? item.body_params : item.requestInfo;
      const form =
        bodyType === "form-data" || bodyType === "urlencoded"
          ? (params ?? []).flatMap((param) => {
              const [pair] = apizza
                ? exportRows([param], "key", "value", "desc")
                : exportRows([param], "paramKey", "paramInfo", "paramName");
              if (!pair) return [];
              const file =
                bodyType === "form-data" &&
                (apizza
                  ? param.rtype === "File"
                  : String(param.paramType) === "1");
              return [
                {
                  ...pair,
                  type: file ? "file" : "text",
                  ...(file ? { value: "", requiresFile: true } : {}),
                },
              ];
            })
          : [];
      const examples = apizza
        ? []
        : [
            ["成功", base.apiSuccessStatusCode ?? 200, base.apiSuccessMock],
            ["失败", base.apiFailureStatusCode ?? 400, base.apiFailureMock],
          ].flatMap(([name, status, content]) => {
            if (content == null || content === "") return [];
            const example = safeExample(name, status, content);
            return example ? [example] : [];
          });
      const path = expressPathToTemplate(url.trim());
      out.requests.push(
        normalizeRequest({
          name: (apizza ? item.name : base.apiName) || path,
          method: safeMethod(
            apizza
              ? item.method
              : eolinkMethods[base.apiRequestType] || base.apiRequestType,
          ),
          url: path.startsWith("/") ? "{{baseUrl}}" + path : path,
          folder: parent,
          description: apizza
            ? item.description
            : base.apiNoteRaw || base.apiNote,
          headers: headerRows,
          query,
          bodyType,
          body:
            type === "raw"
              ? typeof body === "string"
                ? body
                : JSON.stringify(body ?? "")
              : "",
          form,
          examples,
        }),
      );
    }
  }
  walk(apizza ? doc.categorys : (doc.apiGroupList ?? doc.apiList), "", 0);
  out.folders = [...folders].sort();
  if (!apizza && Array.isArray(doc.env)) {
    for (const [index, env] of doc.env.entries()) {
      if (!isObject(env)) throw Error("Eolink 环境无效");
      const name = String(env.envName || "未命名环境").slice(0, 200);
      const variables = Object.fromEntries(
        exportRows(env.globalVariable, "paramKey", "paramValue", "paramName")
          .filter(({ key }) => !FORBIDDEN_KEYS.has(key))
          .map(({ key, value }) => [key, value]),
      );
      const base = safeHttpBaseUrl(env.frontURI);
      if (base) variables.baseUrl = base;
      out.environments.push({
        id: stableId(
          "eolink-env",
          `${doc.projectInfo.projectID ?? doc.projectInfo.projectName}:${index}:${name}`,
        ),
        name,
        variables,
      });
    }
  }
  return out;
}

export function importExtraFormat(doc, { format, normalizeRequest } = {}) {
  const detected = detectExtraImportFormat(doc);
  if (format && EXTRA_IMPORT_FORMATS.includes(format) && detected !== format)
    throw Error(`文件内容与所选 ${format.toUpperCase()} 格式不匹配`);
  const effective =
    format && EXTRA_IMPORT_FORMATS.includes(format) ? format : detected;
  if (!effective) throw Error("无法识别导入文件格式");
  switch (effective) {
    case "apifox":
      return importApifox(doc, { normalizeRequest });
    case "yapi":
      return importYApi(doc, { normalizeRequest });
    case "har":
      return importHar(doc, { normalizeRequest });
    case "insomnia":
      return importInsomnia(doc, { normalizeRequest });
    case "apidoc":
      return importApidoc(doc, { normalizeRequest });
    case "apizza":
    case "eolink":
      return importProjectJSON(doc, effective, normalizeRequest);
    default:
      throw Error("不支持的导入格式: " + effective);
  }
}
