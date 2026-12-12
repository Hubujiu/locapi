import { assertModelSchema } from "./model-edit.js";
import { copyProjectData } from "./project-data-copy.js";
import { parseDynamicEdits } from "./dynamic-value-model.js";
import { formTemplateParts, formTemplateSource } from "./form-dynamic-model.js";

export const globalParameterKinds = ["headers", "query", "cookies", "form"];
export const systemHeaderDefaults = Object.freeze({
  Accept: "*/*",
  "Accept-Encoding": "gzip, deflate, br",
  "User-Agent": "LocalAPIWorkbench/1.0",
  Connection: "keep-alive",
});

export function systemHeaderRows(settings, httpVersion) {
  return Object.entries(systemHeaderDefaults).map(([key, value]) => ({
    key,
    value,
    enabled:
      settings?.systemHeaders?.[key] !== false &&
      (httpVersion !== "2" || key !== "Connection"),
  }));
}

export function validateSystemHeaders(value) {
  if (
    value !== undefined &&
    (!value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.entries(value).some(
        ([key, enabled]) =>
          !Object.hasOwn(systemHeaderDefaults, key) ||
          typeof enabled !== "boolean",
      ))
  )
    throw Error("系统 Header 配置无效");
}
export const directoryParameterTypes = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
  "null",
  "any",
];
export function validateGlobalQueryAddEqual(value) {
  if (value !== undefined && typeof value !== "boolean")
    throw Error("全局 Query 等号选项必须为布尔值");
}

export function queryRowAddsEqual(row, fallback = true) {
  return (row.queryAddEqual ?? fallback) !== false;
}

function validateGlobalDynamicSpec(spec) {
  if (
    !spec ||
    !["fixed", "variable", "mock", "faker"].includes(spec.source) ||
    (spec.functions !== undefined &&
      (!Array.isArray(spec.functions) ||
        spec.functions.length > 10 ||
        spec.functions.some(
          (name) =>
            typeof name !== "string" || !name.trim() || name.includes(","),
        )))
  )
    throw Error("全局参数动态值无效");
  parseDynamicEdits({
    enabled: true,
    source: spec.source,
    value: spec.source === "fixed" ? JSON.stringify(spec.value) : spec.value,
    type: spec.type,
    seed: spec.seed,
    functions: spec.functions?.join(","),
    formTransforms: spec.formTransforms,
  });
}

function validateGlobalDynamic(row, kind) {
  const spec = row.dynamic;
  if (kind !== "form" || spec?.source !== formTemplateSource) {
    validateGlobalDynamicSpec(spec);
    return;
  }
  const values = spec.values;
  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values) ||
    Object.keys(values).length > 100
  )
    throw Error("全局表单动态值定义无效");
  for (const definition of Object.values(values))
    validateGlobalDynamicSpec(definition);
  for (const { id } of formTemplateParts(row.value))
    if (id && !Object.hasOwn(values, id))
      throw Error("全局表单动态值定义不存在: " + id);
}

export function validateGlobalParameters(value = {}, { folder = false } = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("全局参数必须是对象");
  if (Object.keys(value).some((key) => !globalParameterKinds.includes(key)))
    throw Error("全局参数仅支持 Header、Query、Cookie 和表单文本");
  if (new TextEncoder().encode(JSON.stringify(value)).length > 65536)
    throw Error("全局参数最多 64 KiB");
  return Object.fromEntries(
    globalParameterKinds.map((kind) => {
      const rows = value[kind] ?? [];
      if (!Array.isArray(rows) || rows.length > 100)
        throw Error("每类全局参数最多 100 条");
      const seen = new Set();
      return [
        kind,
        rows.map((row) => {
          if (
            !row ||
            typeof row !== "object" ||
            Array.isArray(row) ||
            Object.keys(row).some(
              (key) =>
                !(key === "dynamic" && !folder) &&
                ![
                  "key",
                  "value",
                  "enabled",
                  "description",
                  "required",
                  "schema",
                ].includes(key),
            )
          )
            throw Error("全局参数字段无效");
          if (
            typeof row.key !== "string" ||
            !row.key.trim() ||
            row.key.length > 200 ||
            /[\r\n\0]/.test(row.key) ||
            typeof row.value !== "string"
          )
            throw Error("全局参数名和值必须为文本，名称不可为空");
          if (
            row.description !== undefined &&
            (typeof row.description !== "string" ||
              row.description.length > 10000)
          )
            throw Error("参数说明必须为最多10000字符的文本");
          if (row.required !== undefined && typeof row.required !== "boolean")
            throw Error("参数必填标识必须为布尔值");
          if (row.schema !== undefined) {
            assertModelSchema(row.schema);
            if (
              folder &&
              (typeof row.schema !== "object" ||
                Object.keys(row.schema).some((key) => key !== "type") ||
                (row.schema.type !== undefined &&
                  !directoryParameterTypes.includes(row.schema.type)))
            )
              throw Error("目录参数类型无效");
          }
          if (row.enabled !== undefined && typeof row.enabled !== "boolean")
            throw Error("参数启用状态必须为布尔值");
          if (row.dynamic !== undefined) validateGlobalDynamic(row, kind);
          if (
            kind === "headers" &&
            (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(row.key) ||
              /[\r\n\0]/.test(row.value))
          )
            throw Error("Header 名称或值无效");
          if (
            kind === "cookies" &&
            (/[\s;=,]/.test(row.key) || /[\r\n\0;]/.test(row.value))
          )
            throw Error("Cookie 名称或值无效");
          const key = kind === "headers" ? row.key.toLowerCase() : row.key;
          if (seen.has(key)) throw Error("全局参数名重复：" + row.key);
          seen.add(key);
          return {
            key: row.key,
            value: row.value,
            enabled: row.enabled !== false,
            ...(row.schema !== undefined
              ? { schema: copyProjectData(row.schema) }
              : {}),
            ...(row.dynamic !== undefined
              ? { dynamic: copyProjectData(row.dynamic) }
              : {}),
            ...(row.description !== undefined
              ? { description: row.description }
              : {}),
            ...(row.required !== undefined ? { required: row.required } : {}),
          };
        }),
      ];
    }),
  );
}

export function validateFolderParameters(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("目录参数必须是对象");
  if (
    Object.keys(value).length > 100 ||
    new TextEncoder().encode(JSON.stringify(value)).length > 262144
  )
    throw Error("目录参数最多100个目录、总计256KiB");
  return Object.fromEntries(
    Object.entries(value).map(([name, parameters]) => {
      if (
        !name.trim() ||
        name.length > 500 ||
        /[\r\n\0]/.test(name) ||
        ["__proto__", "prototype", "constructor"].includes(name)
      )
        throw Error("目录参数名称无效");
      return [name, validateGlobalParameters(parameters, { folder: true })];
    }),
  );
}
export function renameFolderParameters(value, previous, next) {
  validateFolderParameters(value);
  const result = structuredClone(value || {});
  if (next === previous) return result;
  if (next !== null && Object.hasOwn(result, next))
    throw Error("目标目录参数已存在");
  const parameters = Object.hasOwn(result, previous)
    ? result[previous]
    : undefined;
  delete result[previous];
  if (next !== null && parameters)
    Object.defineProperty(result, next, {
      value: parameters,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  validateFolderParameters(result);
  return result;
}
