import { jsonPathSegments } from "./json-path.mjs";
import { stepRowField, stepRowSources } from "./shared/plan-step-rows.js";

export function validateStepRowSource({ stepId, source, path }) {
  if (
    typeof stepId !== "string" ||
    !stepId ||
    stepId.length > 200 ||
    !stepId.isWellFormed() ||
    typeof source !== "string" ||
    !Object.hasOwn(stepRowSources, source) ||
    typeof path !== "string" ||
    !path.isWellFormed() ||
    path.length > 2048
  )
    throw Error("前序步骤数据源无效");
  const field = stepRowField(source);
  if (field === "json") jsonPathSegments(path || "$");
  if (field === "name" && (!path.trim() || /[\r\n\0]/.test(path)))
    throw Error("请填写提取参数名");
  if (field === "none" && path !== "") throw Error("该数据源无需提取参数");
}

function member(pairs, name, header = false) {
  const match = (key) =>
    header ? key?.toLowerCase() === name.toLowerCase() : key === name;
  if (Array.isArray(pairs))
    return pairs.find((row) => row.enabled !== false && match(row.key))?.value;
  return Object.entries(pairs || {}).find(([key]) => match(key))?.[1];
}

function readPair(request, response, source, path) {
  switch (source) {
    case "responseHeader":
      return member(response.headers, path, true);
    case "responseCookie": {
      const raw = member(response.headers, "set-cookie", true);
      for (const cookie of Array.isArray(raw) ? raw : [raw]) {
        if (typeof cookie !== "string") continue;
        const pair = cookie.split(";", 1)[0];
        const i = pair.indexOf("=");
        if (i > 0 && pair.slice(0, i).trim() === path)
          return pair.slice(i + 1).trim();
      }
      return undefined;
    }
    case "code":
      return response.status;
    case "url":
      return request.url;
    case "path":
      return member(request.path, path);
    case "query": {
      const value = member(request.query, path);
      if (value !== undefined) return value;
      const query = request.url.split("#", 1)[0];
      const at = query.indexOf("?");
      return at < 0
        ? undefined
        : (new URLSearchParams(query.slice(at + 1)).get(path) ?? undefined);
    }
    case "requestHeader":
      return member(request.headers, path, true);
    case "requestCookie":
      return member(request.cookies, path);
    default:
      throw Error("未知的前序步骤数据源");
  }
}

// Only the completed HTTP result from this execution is eligible. Do not
// consult saved examples, another run, a cookie jar or project variables.
export function stepRows(step, results, jsonPath) {
  const { stepId, source, path } = step.rowsFrom;
  const record = results.find((item) => item.stepId === stepId);
  if (record?.status !== "passed" || !record.request || !record.response)
    throw Error("前序 HTTP 步骤未成功完成");
  const { request } = record,
    response = record.scriptResponse || record.response;
  let value;
  if (stepRowField(source) === "json") {
    const body = source === "responseBody" ? response.body : request.body;
    if (
      (source === "responseBody" && response.truncated) ||
      (typeof body === "string" && Buffer.byteLength(body) > 4 * 1024 * 1024)
    )
      throw Error("前序步骤正文过大或已截断");
    try {
      value = jsonPath(
        typeof body === "string" ? JSON.parse(body) : body,
        path || "$",
      );
    } catch {
      throw Error("前序步骤正文或 JSONPath 无效");
    }
  } else {
    value = readPair(request, response, source, path);
    if (typeof value === "string" && /^\s*[\[{]/.test(value)) {
      if (Buffer.byteLength(value) > 4 * 1024 * 1024)
        throw Error("前序步骤参数过大");
      try {
        value = JSON.parse(value);
      } catch {
        /* A text parameter is a single value. */
      }
    }
  }
  if (value === undefined) throw Error("前序步骤中没有匹配的提取值");
  const rows = Array.isArray(value) ? value : [value];
  if (rows.length > step.maxRows) throw Error("前序步骤数据超过最大行数");
  return rows.map((item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? item
      : { value: item },
  );
}
