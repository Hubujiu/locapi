import { randomUUID as id } from "node:crypto";
import {
  validateGlobalQueryAddEqual,
  validateSystemHeaders,
} from "./shared/global-parameters.js";
import { validateProjectWaits } from "./shared/project-operations.js";
import { checkedOperationLayout } from "./shared/operation-layout.js";
import { validateGraphQLVariableTemplate } from "./graphql-variable-template.mjs";
import { validateCookieObjectRequest } from "./openapi-cookie-objects.mjs";
import { validateHeaderObjectRequest } from "./openapi-header-objects.mjs";
import { validateHTTPPreWaitDefinition } from "./http-pre-wait.mjs";
import { postmanRawBodyPolicy } from "./postman-raw-body.mjs";
import {
  projectHistoryProjection,
  sameHistoryJSON,
} from "./request-definition-history.mjs";
import { collectionIdentifier } from "./postman-collection-scopes.mjs";
import { validatePathSerialization } from "./path-serialization.mjs";
import { validateResourceJSON } from "./api-resource-lifecycle.mjs";
import {
  normalizeImportedNativeTaskSource,
  validateRequestTaskSource,
} from "./imported-native-task-source.mjs";
import { normalizeNativeTaskRequest } from "./script-database-tasks.mjs";
import { normalizeNativeMockRoute } from "./native-mock-route.mjs";
import { normalizeNativeMock } from "./native-mock.mjs";
import { normalizeMockConfig } from "./mock-config.mjs";
import { normalizeRedirect } from "./http-redirect.mjs";
import { validateQueryArrayRequest } from "./openapi-query-arrays.mjs";
import { graphQLEditorVersion } from "./shared/graphql-editor.js";
import { normalizeGraphQLNamedQueries } from "./shared/graphql-named-queries.js";
import { validateMultipartPartMedia } from "./multipart-part-media.mjs";
import {
  validatePostmanOAuth2Project,
  postmanOAuth2Definition,
} from "./shared/postman-oauth2-model.js";
import { rejectHTTPProtocolScripts } from "./wire-script-context.mjs";
import { validateApipostTemplateRequest } from "./shared/apipost-function-template.js";
import { normalizeNativeInheritanceBinding } from "./native-inheritance.mjs";
import { normalizeImportedScriptTasks } from "./shared/imported-script-source.js";
import { normalizeScriptURLMode } from "./shared/script-dialect-model.js";
import { validateQueryRuntime } from "./script-url-runtime.mjs";
import { normalizeCookieEncoding } from "./request-cookies.mjs";
import { endpointMethods, isHTTPVersion } from "./shared/http-methods.js";
import { rawBodyFormats } from "./shared/http-body-family.js";
import { normalizeScriptDialect } from "./shared/script-dialect-model.js";
import { scriptStages } from "./shared/shared-scripts.js";
import { readCachedGraphQLSchema } from "./shared/graphql-schema-directory.js";
import { normalizeInterfaceTags } from "./shared/resource-view.js";
import { validateAuth } from "./shared/auth-model.js";

export function normalizeRequest(r = {}) {
  validateSystemHeaders(r.systemHeaders);
  const rawPolicy = postmanRawBodyPolicy(r);
  const editorVersion = graphQLEditorVersion(r);
  const namedQueries = normalizeGraphQLNamedQueries(r);
  const cache = Object.getOwnPropertyDescriptor(r, "graphqlSchemaCache");
  if (cache) {
    if (
      !cache.enumerable ||
      !Object.hasOwn(cache, "value") ||
      editorVersion !== 1
    )
      throw Error("GraphQL Schema 缓存无效");
    validateResourceJSON(cache.value);
    readCachedGraphQLSchema(cache.value);
  }
  rejectHTTPProtocolScripts(r);
  validatePostmanOAuth2Project({ requests: [r] });
  validatePathSerialization(r);
  const nativeInheritance = normalizeNativeInheritanceBinding(
    r.nativeInheritance,
  );
  if (
    r.nativeMock !== undefined &&
    r.nativeMockRoute !== undefined &&
    r.nativeMock.sourceTargetId !== r.nativeMockRoute.sourceTargetId
  )
    throw Error("Mock路由与响应来源接口不一致");
  if (r.nativeMock !== undefined && r.mockRules?.length)
    throw Error("原版Mock与普通Mock规则不能混用");
  validateRequestTaskSource(r);
  validateApipostTemplateRequest(r);
  const urlMode = normalizeScriptURLMode(r.scriptURLMode);
  if (r.scriptURLRuntime !== undefined && urlMode !== "sdk")
    throw Error("URL状态仅可用于SDK模式");
  if (r.queryAddEqual !== undefined && typeof r.queryAddEqual !== "boolean")
    throw Error("Query等号选项必须为布尔值");
  if (
    r.openapiExampleBindingsVersion !== undefined &&
    r.openapiExampleBindingsVersion !== 1
  )
    throw Error("响应示例绑定版本暂不支持");
  validateAuth(r.auth);
  scriptStages(r, "before");
  scriptStages(r, "after");
  if (!r || typeof r !== "object" || Array.isArray(r))
    throw Error("接口定义必须是对象");
  for (const key of [
    "query",
    "headers",
    "path",
    "cookies",
    "form",
    "assertions",
    "extract",
    "before",
    "after",
    "examples",
    "responses",
  ]) {
    if (
      r[key] !== undefined &&
      (!Array.isArray(r[key]) ||
        r[key].some(
          (item) => !item || typeof item !== "object" || Array.isArray(item),
        ))
    )
      throw Error(key + " 必须是对象数组");
  }
  validateHTTPPreWaitDefinition(r);
  for (const row of r.query || [])
    validateGlobalQueryAddEqual(row.queryAddEqual);
  validateProjectWaits(r.before);
  validateProjectWaits(r.after);
  validateQueryArrayRequest(r);
  validateHeaderObjectRequest(r);
  validateCookieObjectRequest(r);
  validateMultipartPartMedia(r);
  validateGraphQLVariableTemplate(r);
  for (const key of ["auth", "tls", "attributes", "bodyDynamic"])
    if (
      r[key] !== undefined &&
      (!r[key] || typeof r[key] !== "object" || Array.isArray(r[key]))
    )
      throw Error(key + " 必须是对象");
  if (
    r.id !== undefined &&
    (typeof r.id !== "string" || !/^[a-zA-Z0-9_.-]{1,200}$/.test(r.id))
  )
    throw Error("接口 ID 无效");
  if (r.httpVersion !== undefined && !isHTTPVersion(r.httpVersion))
    throw Error("不支持的HTTP协议版本");
  const method = String(r.method || "GET").toUpperCase();
  if (!endpointMethods.includes(method)) throw Error("不支持的 HTTP 方法");
  if (r.folder !== undefined && typeof r.folder !== "string")
    throw Error("目录名称必须为字符串");
  const url = String(r.url || "");
  if (
    url &&
    !/^https?:\/\//.test(url) &&
    !url.includes("{{") &&
    !(
      (r.serviceId || r.folder) &&
      !/^[a-z][a-z0-9+.-]*:/i.test(url) &&
      !url.startsWith("//")
    )
  )
    throw Error("仅支持 HTTP/HTTPS URL");
  const redirect = normalizeRedirect(r.redirect);
  const tags = normalizeInterfaceTags(r.tags);
  return {
    ...(nativeInheritance === undefined ? {} : { nativeInheritance }),
    ...(redirect === undefined ? {} : { redirect }),
    id: r.id || id(),
    name: String(r.name || "未命名接口"),
    sourceOperationId: String(r.sourceOperationId || ""),
    ...(r.postmanCollectionId === undefined
      ? {}
      : {
          postmanCollectionId: collectionIdentifier(r.postmanCollectionId),
        }),
    serviceId: String(r.serviceId || ""),
    serviceSnapshot: r.serviceSnapshot === true,
    parametersSnapshot: r.parametersSnapshot === true,
    ...(r.systemHeaders === undefined
      ? {}
      : { systemHeaders: { ...r.systemHeaders } }),
    authSnapshot: r.authSnapshot === true,
    sharedScriptsSnapshot: r.sharedScriptsSnapshot === true,
    inheritSharedScripts: r.inheritSharedScripts !== false,
    sharedBeforeScripts: structuredClone(r.sharedBeforeScripts || []),
    sharedAfterScripts: structuredClone(r.sharedAfterScripts || []),
    inheritAuth: r.inheritAuth !== false,
    inheritGlobalParameters: r.inheritGlobalParameters !== false,
    httpVersion: r.httpVersion ?? "1.1",
    folder: r.folder || "",
    description: r.description || "",
    importNotes: Array.isArray(r.importNotes)
      ? r.importNotes.slice(0, 20).map((note) => String(note).slice(0, 2000))
      : [],
    statusId: String(r.statusId || ""),
    ...(tags === undefined ? {} : { tags }),
    attributes: r.attributes || {},
    method,
    url,
    query: r.query || [],
    queryAddEqual: r.queryAddEqual !== false,
    headers: r.headers || [],
    path: r.path || [],
    cookies: r.cookies || [],
    cookieEncoding: normalizeCookieEncoding(r.cookieEncoding),
    auth:
      postmanOAuth2Definition(r.auth) !== undefined
        ? { type: "oauth2", postmanOAuth2: postmanOAuth2Definition(r.auth) }
        : { ...(r.auth || {}), type: r.auth?.type ?? "none" },
    bodyType: r.bodyType || "none",
    ...(r.bodyType === "raw" &&
    rawBodyFormats.some(
      ({ value }) => value !== "json" && value === r.rawFormat,
    )
      ? { rawFormat: r.rawFormat }
      : {}),
    ...(editorVersion === undefined
      ? {}
      : { graphqlEditorVersion: editorVersion }),
    ...(namedQueries === undefined
      ? {}
      : { graphqlNamedQueries: namedQueries }),
    ...(cache ? { graphqlSchemaCache: structuredClone(cache.value) } : {}),
    ...(rawPolicy ? { postmanRawBody: rawPolicy } : {}),
    body:
      typeof r.body === "string"
        ? r.body
        : r.body == null
          ? ""
          : JSON.stringify(r.body),
    bodyDynamic: r.bodyDynamic || {},
    ...(Object.hasOwn(r, "graphqlVariableTemplate")
      ? { graphqlVariableTemplate: structuredClone(r.graphqlVariableTemplate) }
      : {}),
    form: r.form || [],
    assertions: r.assertions || [],
    extract: r.extract || [],
    before: r.before || [],
    ...checkedOperationLayout(r.operationLayout),
    scriptDialect: normalizeScriptDialect(r.scriptDialect),
    ...(r.useApipostScriptURL === true && r.scriptURLMode === undefined
      ? { useApipostScriptURL: true }
      : {}),
    ...(urlMode === "sdk"
      ? {
          scriptURLMode: "sdk",
          ...(r.scriptURLRuntime !== undefined
            ? { scriptURLRuntime: validateQueryRuntime(r.scriptURLRuntime) }
            : {}),
        }
      : {}),
    ...(r.importedNativeTaskSource === undefined
      ? {}
      : {
          importedNativeTaskSource: normalizeImportedNativeTaskSource(
            r.importedNativeTaskSource,
          ),
        }),
    ...(r.importedScriptTasks === undefined
      ? {}
      : {
          importedScriptTasks: normalizeImportedScriptTasks(
            r.importedScriptTasks,
          ),
        }),
    ...(r.nativeTasks === undefined
      ? {}
      : { nativeTasks: normalizeNativeTaskRequest(r) }),
    beforeScript: r.beforeScript || "",
    afterScript: r.afterScript || "",
    after: r.after || [],
    examples: r.examples || [],
    ...(r.nativeMockRoute === undefined
      ? {}
      : { nativeMockRoute: normalizeNativeMockRoute(r.nativeMockRoute) }),
    ...(r.nativeMock === undefined
      ? {}
      : { nativeMock: normalizeNativeMock(r.nativeMock) }),
    mockRules: r.mockRules || [],
    ...(r.mockConfig === undefined
      ? {}
      : { mockConfig: normalizeMockConfig(r.mockConfig) }),
    schema: r.schema ?? {},
    responses: r.responses || [],
    openapiOperation: r.openapiOperation || {},
    ...(r.openapiExampleBindingsVersion === 1
      ? {
          openapiExampleBindingsVersion: 1,
          openapiExampleSources: structuredClone(r.openapiExampleSources || []),
        }
      : {}),
    proxy: r.proxy || "",
    tls: r.tls || {},
    timeout: Math.min(60000, Math.max(100, Number(r.timeout) || 15000)),
    ...("deletedAt" in r ? { deletedAt: r.deletedAt } : {}),
  };
}

export function normalizeHistoricalRequest(request) {
  const selected = projectHistoryProjection(request, {
    maxBytes: Number.MAX_SAFE_INTEGER,
  });
  const normalized = normalizeRequest(selected);
  for (const key of Object.keys(selected)) {
    if (!Object.hasOwn(normalized, key))
      throw Error("历史定义含当前不能无损恢复的字段：" + key);
    if (
      !sameHistoryJSON(selected[key], normalized[key], {
        maxBytes: Number.MAX_SAFE_INTEGER,
      })
    )
      throw Error("历史定义不能按当前规则无损恢复：" + key);
  }
  return normalized;
}
