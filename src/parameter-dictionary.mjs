import { parseMySQLColumns } from "./shared/mysql-ddl.js";
import { randomUUID } from "node:crypto";
import { formatFieldName } from "./shared/field-naming.js";
import {
  dictionaryParameterTypes,
  normalizeDictionaryHints,
} from "./shared/dictionary-schema.js";
const unsafe = new Set(["__proto__", "prototype", "constructor"]);
export function normalizeParameterEntry(input) {
  if (
    !input ||
    typeof input.key !== "string" ||
    !input.key.trim() ||
    input.key.length > 200 ||
    unsafe.has(input.key)
  )
    throw Error("字典参数名无效");
  const type = input.type || "string";
  if (!dictionaryParameterTypes.includes(type)) throw Error("字典参数类型无效");
  if (input.enum !== undefined && !Array.isArray(input.enum))
    throw Error("枚举值必须是数组");
  const hints = normalizeDictionaryHints(input.hints);
  return {
    id: input.id || randomUUID(),
    key: input.key.trim(),
    type,
    description: String(input.description || ""),
    note: String(input.note || ""),
    ...(input.default !== undefined ? { default: input.default } : {}),
    ...(input.example !== undefined ? { example: input.example } : {}),
    ...(input.enum !== undefined ? { enum: input.enum } : {}),
    ...(hints ? { hints } : {}),
    ...(input.required !== undefined
      ? { required: input.required === true }
      : {}),
  };
}
export function parseParameterImport(source, format, naming = "original") {
  if (typeof source !== "string" || Buffer.byteLength(source) > 1024 * 1024)
    throw Error("字典导入最多1MiB");
  if (format === "json") {
    const value = JSON.parse(source);
    if (Array.isArray(value)) return value.map(normalizeParameterEntry);
    if (!value || typeof value !== "object")
      throw Error("字典JSON必须为对象或数组");
    return Object.entries(value).map(([key, value]) =>
      normalizeParameterEntry(
        typeof value === "string"
          ? { key, description: value }
          : { key, ...value },
      ),
    );
  }
  if (format === "kv") {
    if (!["original", "camel", "pascal", "snake"].includes(naming))
      throw Error("未知字典字段命名方式");
    return source
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.trim().startsWith("//"))
      .map((line) => {
        const index = line.search(/[:：]/);
        if (index < 1) throw Error("key-value每行需要 参数名:说明");
        return normalizeParameterEntry({
          key: formatFieldName(line.slice(0, index).trim(), naming),
          description: line.slice(index + 1).trim(),
        });
      });
  }
  if (format !== "mysql") throw Error("未知字典导入格式");
  return parseMySQLColumns(source).map(normalizeParameterEntry);
}
export function parameterDefinitionsFromRequests(requests, requestIds) {
  if (
    !Array.isArray(requestIds) ||
    !requestIds.length ||
    requestIds.some((id) => typeof id !== "string" || !id)
  ) {
    throw Error("请选择已保存的接口。");
  }
  const saved = new Map(
    requests
      .filter((request) => !request.deletedAt)
      .map((request) => [request.id, request]),
  );
  const entries = [];
  for (const id of new Set(requestIds)) {
    const request = saved.get(id);
    if (!request) throw Error("所选接口已变化，请重新选择。");
    const groups = [
      request.query,
      request.path,
      request.headers,
      request.cookies,
    ];
    if (request.bodyType === "form-data" || request.bodyType === "urlencoded")
      groups.push(request.form);
    for (const rows of groups) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        const key = typeof row?.key === "string" ? row.key.trim() : "";
        if (
          !key ||
          key.length > 200 ||
          unsafe.has(key) ||
          row.enabled === false
        )
          continue;
        const type = row.schema?.type ?? row.type;
        entries.push({
          key,
          type: dictionaryParameterTypes.includes(type) ? type : "string",
          description: row.description || row.schema?.description,
          ...(row.required === true ? { required: true } : {}),
        });
      }
    }
  }
  return entries;
}

export async function mysqlDictionaryMetadata(
  sessions,
  projectId,
  { connectionId, table },
  signal,
) {
  const connection = sessions
    .list(projectId)
    .find((item) => item.id === connectionId);
  if (connection?.type !== "mysql")
    throw Error("请选择当前项目中的 MySQL 会话连接。");
  if (table === undefined) {
    const result = await sessions.query(
      projectId,
      {
        connectionId,
        sql: "SELECT TABLE_NAME AS name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
        parameters: [],
      },
      signal,
    );
    if (result.truncated) throw Error("数据库表超过预览上限。");
    return result.rows.map((row) => row.name);
  }
  if (typeof table !== "string" || !table || table.length > 256)
    throw Error("请选择有效的数据库表。");
  const result = await sessions.query(
    projectId,
    {
      connectionId,
      sql: `SELECT c.COLUMN_NAME AS name, c.DATA_TYPE AS kind, c.COLUMN_TYPE AS declaration,
      c.IS_NULLABLE AS nullable, c.COLUMN_DEFAULT AS defaultValue, c.COLUMN_COMMENT AS description,
      c.EXTRA AS extra FROM INFORMATION_SCHEMA.COLUMNS c
      JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = ? AND t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY c.ORDINAL_POSITION`,
      parameters: [table],
    },
    signal,
  );
  if (result.truncated) throw Error("数据库字段超过预览上限。");
  return result.rows.map((row) => {
    const kind = String(row.kind);
    const type = /^tinyint\(1\)(?:\s|$)/i.test(row.declaration)
      ? "boolean"
      : /^(?:tinyint|smallint|mediumint|int|bigint)$/.test(kind)
        ? "integer"
        : /^(?:float|double|decimal)$/.test(kind)
          ? "number"
          : kind === "json"
            ? "object"
            : "string";
    const value = row.defaultValue;
    const entry = {
      key: row.name,
      type,
      required: row.nullable === "NO",
      description: row.description,
    };
    if (value === null) return entry;
    if (/DEFAULT_GENERATED/i.test(row.extra) || type === "object") {
      entry.note = "默认表达式未求值: " + value;
    } else if (type === "boolean" && /^[01]$/.test(value)) {
      entry.default = String(value) === "1";
    } else if (type === "integer" || type === "number") {
      const numeric = Number(value);
      if (
        Number.isFinite(numeric) &&
        (type !== "integer" || Number.isSafeInteger(numeric))
      )
        entry.default = numeric;
      else entry.note = "默认值未转换: " + value;
    } else if (type === "string") {
      entry.default = String(value);
    }
    return entry;
  });
}

export function previewParameterImport(
  entries,
  existing = [],
  naming = "original",
) {
  if (!["original", "camel", "pascal", "snake"].includes(naming))
    throw Error("未知字典字段命名方式");
  const selected = new Map(),
    score = (entry) =>
      ["description", "note", "default", "example", "enum"].reduce(
        (total, key) =>
          total + (entry[key] !== undefined && entry[key] !== "" ? 1 : 0),
        0,
      );
  for (const input of entries) {
    const entry = normalizeParameterEntry({
        ...input,
        key: formatFieldName(input.key, naming),
        id: randomUUID(),
      }),
      identity = entry.key + "\0" + entry.type;
    if (!selected.has(identity) || score(entry) > score(selected.get(identity)))
      selected.set(identity, entry);
  }
  const existingSet = new Set(existing.map((old) => old.key + "\0" + old.type));
  return [...selected.values()].map((entry) => ({
    entry,
    duplicate: existingSet.has(entry.key + "\0" + entry.type),
  }));
}
