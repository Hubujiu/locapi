import {
  applyEdits,
  createScanner,
  format,
  parseTree,
  stripComments,
  type Node,
  type ParseError,
} from "jsonc-parser";
import { inferSchemaFromJSON } from "../../src/shared/schema-inference.js";
import type { RecordData } from "./workspace";

function readTree(source: string) {
  const errors: ParseError[] = [];
  const root = parseTree(source, errors);
  if (errors.length || !root) throw Error("请输入有效的 JSON 正文");
  return root;
}

export function formatRawJSON(source: string, compact: boolean) {
  if (!source.trim()) return source;
  readTree(source);
  if (!compact) {
    return applyEdits(
      source,
      format(source, undefined, {
        insertSpaces: true,
        tabSize: 2,
        eol: source.includes("\r\n") ? "\r\n" : "\n",
      }),
    );
  }
  const scanner = createScanner(source);
  const tokens: string[] = [];
  let newLine = false;
  for (scanner.scan(); scanner.getTokenLength() > 0; scanner.scan()) {
    const token = source.slice(scanner.getTokenOffset(), scanner.getPosition());
    if (!token.trim()) {
      if (/[\r\n]/.test(token)) newLine = true;
      continue;
    }
    // Keep standalone comments separate from the preceding field description.
    if (newLine && token.startsWith("/") && tokens.at(-1) !== "\n") tokens.push("\n");
    newLine = false;
    tokens.push(token);
    if (token.startsWith("//")) tokens.push("\n");
  }
  return tokens.join("");
}

export function rawBodySchema(source: string, existing: any) {
  if (typeof existing === "boolean" || Object.keys(existing ?? {}).length)
    return existing;
  if (!source.trim()) return { type: "object", properties: {} };
  readTree(source);
  const { example: _example, ...schema } = inferSchemaFromJSON(
    stripComments(source),
  );
  return schema;
}

type BodyField = {
  path: string;
  type: string;
  value: string;
  description: string;
};

export function rawBodyFields(source: string, schema: RecordData | undefined) {
  if (!source.trim()) return [];
  const fields: BodyField[] = [];
  const end = (node: Node) => node.offset + node.length;
  const comment =
    /^(?:[ \t]*,[ \t]*|[ \t]*)(?:\/\/([^\r\n]*)|\/\*([\s\S]*?)\*\/)/;
  function walk(node: Node, definition: any, path: string, depth: number) {
    if (depth > 32 || fields.length >= 500) return;
    if (node.type === "array") {
      for (const [index, child] of (node.children ?? []).entries()) {
        if (fields.length >= 500) break;
        walk(
          child,
          definition?.prefixItems?.[index] ?? definition?.items,
          `${path}[${index}]`,
          depth + 1,
        );
      }
      return;
    }
    for (const property of node.children ?? []) {
      if (property.type !== "property" || fields.length >= 500) break;
      const [key, value] = property.children!;
      const name = String(key.value);
      const fieldPath = /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name)
        ? (path ? path + "." : "") + name
        : path + `[${JSON.stringify(name)}]`;
      const properties = definition?.properties;
      const fieldSchema =
        properties && Object.hasOwn(properties, name)
          ? properties[name]
          : undefined;
      const inline = comment.exec(source.slice(end(value)));
      const display =
        value.type === "string"
          ? String(value.value) || '""'
          : source.slice(
              value.offset,
              Math.min(end(value), value.offset + 160),
            );
      fields.push({
        path: fieldPath,
        type: value.type,
        value: display.length > 150 ? display.slice(0, 150) + "…" : display,
        description: (
          inline?.[1] ??
          inline?.[2] ??
          (typeof fieldSchema?.description === "string"
            ? fieldSchema.description
            : "")
        ).trim(),
      });
      walk(value, fieldSchema, fieldPath, depth + 1);
    }
  }
  walk(readTree(source), schema, "", 0);
  return fields;
}
