import {
  inferSchemaFromJSON,
  inferSchemaFromMySQL,
} from "../../src/shared/schema-inference.js";
import { schemaRows } from "../../src/shared/schema-edit-model.js";
import { formatFieldName } from "../../src/shared/field-naming.js";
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
  if (format === "schema") return readResponseSchema(source);
  if (format === "json") return inferSchemaFromJSON(source);
  if (format === "ddl") return inferSchemaFromMySQL(source);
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

const unavailableTypeNames = new Set(
  "any async await bigint boolean break case catch class const continue debugger declare default delete do else enum export extends false finally for function if implements import in instanceof interface let module namespace never new null number object package private protected public readonly return static string super switch symbol this throw true try type typeof undefined unknown var void while with yield".split(" "),
);

export type TypeScriptEnumStyle = "literal" | "enum" | "single-literal";

function uniqueTypeName(label: string, used: Set<string>) {
  const formatted = formatFieldName(label, "pascal").slice(0, 96);
  const base = /^[A-Za-z_$][$\w]*$/.test(formatted) ? formatted : "Value";
  let result = base;
  for (let suffix = 2; used.has(result); suffix++) result = base + suffix;
  used.add(result);
  return result;
}

export function responseTypeScript(
  schema: any,
  name: string,
  options: {
    useInterface?: boolean;
    readonly?: boolean;
    descriptions?: boolean;
    namedUnions?: boolean;
    enumStyle?: TypeScriptEnumStyle;
    camelProperties?: boolean;
  } = {},
) {
  if (!/^[$A-Z_a-z][$\w]*$/.test(name) || unavailableTypeNames.has(name))
    throw Error("请输入有效的 TypeScript 模型名称");
  let nodes = 0;
  const usedNames = new Set([name]);
  const definitions: string[] = [];
  const declared = new Map<object, string>();
  const literal = (value: unknown): string =>
    value === null || ["string", "number", "boolean"].includes(typeof value)
      ? JSON.stringify(value)
      : "unknown";
  function declare(node: any, fallback: string, render: (symbol: string) => string, root = false) {
    const existing = declared.get(node);
    if (existing) return existing;
    const symbol = root
      ? name
      : uniqueTypeName(typeof node.title === "string" && node.title.trim() ? node.title : fallback, usedNames);
    declared.set(node, symbol);
    definitions.push(render(symbol));
    return symbol;
  }
  function type(node: any, depth = 0, refs = new Set<string>(), hint = "Value"): string {
    if (++nodes > 2000 || depth > 25)
      throw Error("数据结构超过模型代码生成上限");
    if (node === false) return "never";
    if (!node || node === true || typeof node !== "object") return "unknown";
    if (typeof node.$ref === "string") {
      if (node.$ref === "#") return name;
      if (!node.$ref.startsWith("#/") || refs.has(node.$ref)) return "unknown";
      const target = node.$ref
        .slice(2)
        .split("/")
        .reduce((value: any, part: string) => {
          const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
          return value && Object.hasOwn(value, key) ? value[key] : undefined;
        }, schema);
      return type(target, depth + 1, new Set([...refs, node.$ref]), hint);
    }
    if (Object.hasOwn(node, "const")) return literal(node.const);
    if (Array.isArray(node.enum) && node.enum.length) {
      const values: unknown[] = [...new Set(node.enum as unknown[])];
      const strings = values.every((value): value is string => typeof value === "string");
      const asEnum = strings && (options.enumStyle === "enum" || (options.enumStyle === "single-literal" && values.length > 1));
      if (asEnum) {
        return declare(node, hint, (symbol) => {
          const members = new Set<string>();
          const lines = values.map((value) => "  " + uniqueTypeName(value as string, members) + " = " + literal(value) + ",");
          return "export enum " + symbol + " {\n" + lines.join("\n") + "\n}";
        }, depth === 0);
      }
      const rendered = values.map(literal).join(" | ");
      return options.namedUnions && depth > 0 && values.length > 1
        ? declare(node, hint, (symbol) => "export type " + symbol + " = " + rendered + ";")
        : rendered;
    }
    const union = node.oneOf || node.anyOf;
    const nested = (child: any) => type(child, depth + 1, refs, hint);
    if (Array.isArray(union) && union.length) {
      if (options.namedUnions && depth > 0 && union.length > 1)
        return declare(node, hint, (symbol) => "export type " + symbol + " = " + union.map(nested).join(" | ") + ";");
      return union.map(nested).join(" | ");
    }
    if (Array.isArray(node.allOf) && node.allOf.length)
      return node.allOf
        .map((part: any) => "(" + nested(part) + ")")
        .join(" & ");
    if (Array.isArray(node.type)) {
      const render = () => node.type.map((value: string) => nested({ ...node, type: value })).join(" | ");
      if (options.namedUnions && depth > 0 && node.type.length > 1)
        return declare(node, hint, (symbol) => "export type " + symbol + " = " + render() + ";");
      return render();
    }
    let result = "unknown";
    if (node.type === "object" || node.properties) {
      const pad = "  ".repeat(depth);
      const indent = pad + "  ";
      const lines = Object.entries(node.properties || {}).flatMap(([key, property]: [string, any]) => {
        const description: string = options.descriptions && typeof property?.description === "string"
          ? property.description.trim().replace(/\*\//g, "* /")
          : "";
        const line = indent + (options.readonly ? "readonly " : "") +
          JSON.stringify(options.camelProperties ? formatFieldName(key, "camel") : key) + (node.required?.includes(key) ? "" : "?") +
          ": " + type(property, depth + 1, refs, key) + ";";
        return description
          ? [indent + "/**", ...description.split(/\r?\n/).map((part) => indent + " * " + part), indent + " */", line]
          : [line];
      });
      result = lines.length
        ? "{\n" + lines.join("\n") + "\n" + pad + "}"
        : "Record<string, unknown>";
    } else if (node.type === "array") {
      result = Array.isArray(node.prefixItems)
        ? "[" + node.prefixItems.map(nested).join(", ") + "]"
        : "Array<" + nested(node.items) + ">";
    } else if (node.type === "integer" || node.type === "number") {
      result = "number";
    } else if (["string", "boolean", "null"].includes(node.type)) {
      result = node.type;
    }
    return node.nullable && result !== "null" ? result + " | null" : result;
  }
  const result = type(schema);
  if (declared.get(schema) === name && result === name) return definitions.join("\n\n") + "\n";
  const directObject = schema && !Array.isArray(schema.type) && (schema.type === "object" || schema.properties)
    && !["$ref", "const", "enum", "oneOf", "anyOf", "allOf"].some((key) => Object.hasOwn(schema, key));
  const declaration = options.useInterface && directObject && result.startsWith("{") && result.endsWith("}")
    ? "export interface " + name + " " + result
    : "export type " + name + " = " + result + ";";
  return [declaration, ...definitions].join("\n\n") + "\n";
}
