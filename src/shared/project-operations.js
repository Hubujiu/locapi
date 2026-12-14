import { assertionOperatorLabels } from "./assertion-state.js";

export const projectWaitType = "project-wait";
const stages = ["before", "after", "assertions", "extract"];

export function validateProjectWaits(rows = []) {
  let total = 0;
  for (const operation of rows) {
    if (operation?.type !== projectWaitType) continue;
    if (
      typeof operation.enabled !== "boolean" ||
      !Number.isInteger(operation.milliseconds) ||
      operation.milliseconds < 0 ||
      operation.milliseconds > 10000
    )
      throw Error("等待时长须为 0 至 10000 毫秒的整数");
    if (operation.enabled) total += operation.milliseconds;
  }
  if (total > 10000) throw Error("每阶段启用的等待累计不能超过 10000 毫秒");
}

export function validateProjectOperations(value = {}) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !stages.includes(key)) ||
    new TextEncoder().encode(JSON.stringify(value)).length > 262144
  )
    throw Error("全局执行操作配置无效或超过 256 KiB");
  for (const [stage, rows] of Object.entries(value)) {
    if (
      !Array.isArray(rows) ||
      rows.length > 100 ||
      rows.some(
        (item) => !item || typeof item !== "object" || Array.isArray(item),
      )
    )
      throw Error("每类全局执行操作最多 100 项");
    if (stage === "before" || stage === "after") {
      if (
        rows.some((item) => ![projectWaitType, "database"].includes(item.type))
      )
        throw Error("全局执行操作类型无效");
      validateProjectWaits(rows);
    } else if (
      rows.some(
        (item) =>
          item.enabled !== undefined && typeof item.enabled !== "boolean",
      )
    ) {
      throw Error("全局执行操作启用状态必须为布尔值");
    } else if (
      stage === "assertions" &&
      rows.some(
        (item) =>
          typeof item.target !== "string" ||
          !item.target.trim() ||
          !Object.hasOwn(assertionOperatorLabels, item.op),
      )
    ) {
      throw Error("断言目标或运算符无效");
    } else if (
      stage === "extract" &&
      rows.some(
        (item) =>
          typeof item.name !== "string" ||
          !item.name.trim() ||
          ["__proto__", "prototype", "constructor"].includes(item.name) ||
          (item.group !== undefined &&
            (!Number.isInteger(item.group) ||
              item.group < 0 ||
              item.group > 99)),
      )
    ) {
      throw Error("提取变量名或正则捕获组无效");
    }
  }
}

export function inheritProjectOperations(settings, request) {
  const operations = settings?.globalOperations;
  if (
    !operations ||
    settings.nativeInheritance ||
    request.sharedScriptsSnapshot === true ||
    request.inheritSharedScripts === false
  )
    return request;
  validateProjectOperations(operations);
  for (const stage of stages) {
    const rows = operations[stage]?.filter((row) => row.enabled !== false);
    if (rows?.length)
      request[stage] = [...structuredClone(rows), ...(request[stage] || [])];
  }
  return request;
}
