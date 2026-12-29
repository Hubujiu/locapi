import {
  inferSchemaFromJSON,
  inferSchemaFromMySQL,
} from "../../src/shared/schema-inference.js";
import { schemaRows } from "../../src/shared/schema-edit-model.js";
import type { RecordData, Workspace } from "./workspace";

export function readResponseSchema(source: string) {
  if (new TextEncoder().encode(source).length > 1024 * 1024)
    throw Error("响应数据结构最多 1 MiB");
  const schema = JSON.parse(source);
  if (
    typeof schema !== "boolean" &&
    (!schema || Array.isArray(schema) || typeof schema !== "object")
  )
    throw Error("数据结构必须是 JSON Schema 对象或布尔值");
  schemaRows(schema);
  return schema;
}

export async function inferResponseSchema(
  w: Workspace,
  format: string,
  source: string,
) {
  if (format === "schema" || format === "json-schema") return readResponseSchema(source);
  if (format === "json") return inferSchemaFromJSON(source);
  if (format === "ddl" || format === "mysql") return inferSchemaFromMySQL(source);
  const schema = await w.desktop?.inferXMLSchema?.(source);
  if (schema === undefined) throw Error("XML 解析服务不可用");
  return schema;
}

export function mergeResponseSchema(existing: any, incoming: any) {
  if (existing?.type !== "object" || incoming?.type !== "object")
    return incoming;
  const { example: _oldExample, ...base } = existing;
  const { example: _incomingExample, ...addition } = incoming;
  const properties = new Map(Object.entries(base.properties || {}));
  for (const [name, field] of Object.entries(addition.properties || {})) {
    const old = properties.get(name) as RecordData | undefined;
    const next = field as RecordData;
    properties.set(
      name,
      old?.type === "object" && next?.type === "object"
        ? mergeResponseSchema(old, next)
        : field,
    );
  }
  return {
    ...base,
    ...addition,
    properties: Object.fromEntries(properties),
    ...(base.required || addition.required
      ? {
          required: [
            ...new Set([
              ...(base.required || []),
              ...(addition.required || []),
            ]),
          ],
        }
      : {}),
  };
}
