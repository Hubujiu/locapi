import { isIP } from "node:net";
import { jsonPathSegments } from "./json-path.mjs";
import { nativeMockOperations, nativeRegex } from "./native-mock.mjs";
import { validateMockResponse } from "./shared/response-example.js";
import { isResponseMediaType } from "./shared/response-media.js";

const record = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
const text = (value, limit) =>
  typeof value === "string" && value.isWellFormed() && value.length <= limit;
const status = (value) =>
  Number.isInteger(value) && value >= 200 && value <= 599;
const media = (value) => text(value, 256) && isResponseMediaType(value);
const keys = (value, allowed) =>
  record(value) && Object.keys(value).every((key) => allowed.includes(key));

export function normalizeMockProjectSettings(value) {
  if (
    !keys(value, ["includeId", "priority", "status", "engine"]) ||
    typeof value.includeId !== "boolean" ||
    !["schema", "example"].includes(value.priority) ||
    !["fixed", "expected"].includes(value.status) ||
    value.engine !== "mockjs"
  )
    throw Error("项目 Mock 设置无效");
  return structuredClone(value);
}

export function normalizeMockExpectation(value) {
  if (!record(value)) throw Error("返回期望格式无效");
  if (value.kind === "auto" && keys(value, ["kind"])) return value;
  if (
    value.kind === "definition" &&
    keys(value, ["kind", "status", "media"]) &&
    typeof value.status === "string" &&
    /^[2-5]\d\d$/.test(value.status) &&
    media(value.media)
  )
    return value;
  if (
    value.kind === "example" &&
    keys(value, ["kind", "index"]) &&
    Number.isSafeInteger(value.index) &&
    value.index >= 0
  )
    return value;
  if (
    value.kind !== "custom" ||
    !keys(value, [
      "kind",
      "name",
      "status",
      "sourceStatus",
      "headers",
      "media",
      "delayMs",
      "schema",
      "body",
      "bodyEncoding",
      "serialization",
    ]) ||
    !text(value.name, 200) ||
    !value.name.trim() ||
    !status(value.status) ||
    (value.sourceStatus !== undefined && !status(value.sourceStatus)) ||
    !media(value.media) ||
    (value.schema === undefined
      ? typeof value.body !== "string"
      : value.body !== undefined) ||
    (value.schema !== undefined &&
      !record(value.schema) &&
      typeof value.schema !== "boolean") ||
    (value.bodyEncoding !== undefined &&
      (value.schema !== undefined || value.serialization !== undefined)) ||
    (value.serialization !== undefined &&
      !["scalar-text", "raw-xml"].includes(value.serialization))
  )
    throw Error("自定义返回期望格式无效");
  validateMockResponse({
    ...value,
    bodyEncoding: undefined,
    body: value.body ?? "",
  });
  if (value.bodyEncoding !== undefined)
    validateMockResponse({
      status: value.status,
      body: value.body,
      bodyEncoding: value.bodyEncoding,
      headers: { "content-type": value.media },
    });
  return value;
}

export function normalizeMockConfig(value) {
  if (
    !keys(value, [
      "enabled",
      "address",
      "ipRestricted",
      "addresses",
      "rules",
      "fallback",
    ]) ||
    typeof value.enabled !== "boolean" ||
    !["inherit", "id", "path"].includes(value.address) ||
    typeof value.ipRestricted !== "boolean" ||
    !Array.isArray(value.addresses) ||
    value.addresses.length > 100 ||
    value.addresses.some(
      (item) => typeof item !== "string" || !isIP(item) || item.includes("%"),
    ) ||
    (value.ipRestricted && !value.addresses.length) ||
    Buffer.byteLength(JSON.stringify(value)) > 1048576
  )
    throw Error("接口 Mock 设置无效。IP 限制需要有效的 IPv4 或 IPv6 地址");
  if (value.fallback !== undefined) normalizeMockExpectation(value.fallback);
  if (value.rules === undefined) return structuredClone(value);
  if (!Array.isArray(value.rules) || value.rules.length > 100)
    throw Error("Mock 分支最多 100 条");
  const ids = new Set();
  let regexes = 0;
  for (const rule of value.rules) {
    if (
      !keys(rule, [
        "kind",
        "id",
        "name",
        "enabled",
        "conditions",
        "response",
      ]) ||
      !text(rule.id, 200) ||
      !rule.id ||
      ids.has(rule.id) ||
      !text(rule.name, 200) ||
      typeof rule.enabled !== "boolean" ||
      (rule.kind !== undefined && !["legacy", "native"].includes(rule.kind)) ||
      !Array.isArray(rule.conditions) ||
      rule.conditions.length > 50
    )
      throw Error("Mock 分支格式无效");
    ids.add(rule.id);
    normalizeMockExpectation(rule.response);
    for (const condition of rule.conditions) {
      if (rule.kind === "legacy") {
        if (
          !keys(condition, ["target", "op", "value"]) ||
          !text(condition.target, 1000) ||
          !["eq", "neq", "contains", "exists"].includes(condition.op)
        )
          throw Error("已有 Mock 条件格式无效");
        continue;
      }
      if (
        !keys(condition, ["path", "op", "value"]) ||
        !text(condition.path, 1000) ||
        !/^\$\.(headers|query|body)(?:\.|\[)/.test(condition.path) ||
        !nativeMockOperations.has(condition.op) ||
        !(
          condition.value === null ||
          typeof condition.value === "boolean" ||
          Number.isFinite(condition.value) ||
          text(condition.value, 65536)
        )
      )
        throw Error("请填写 Mock 条件的参数类型、参数名、运算符和参数值");
      jsonPathSegments(condition.path);
      if (condition.op === "regularmatch") {
        nativeRegex(condition.value);
        if (rule.enabled && ++regexes > 16)
          throw Error("启用的 Mock 正则最多 16 项");
      }
    }
  }
  return structuredClone(value);
}

function canonicalIP(value) {
  if (value?.startsWith("::ffff:") && isIP(value.slice(7)) === 4)
    return value.slice(7);
  if (isIP(value || "") !== 6) return value;
  const canonical = new URL("http://[" + value + "]").hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/.exec(canonical);
  if (!mapped) return canonical;
  const high = parseInt(mapped[1], 16),
    low = parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

export function allowMockAddress(config, clientAddress) {
  return (
    !config?.ipRestricted ||
    config.addresses.some(
      (address) => canonicalIP(address) === canonicalIP(clientAddress),
    )
  );
}
