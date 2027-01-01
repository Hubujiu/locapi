import { newMultipartTextRow } from "../../src/shared/debug-pair-model.js";
import { formatFieldName } from "../../src/shared/field-naming.js";
import {
  formFileRepresentation,
  formTextExample,
} from "../../src/shared/form-field-types.js";
import { inferSchemaFromJSON } from "../../src/shared/schema-inference.js";
import type { RecordData } from "./workspace";

const textValue = (value: any): string =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");
export const bulkValue = (entry: RecordData) =>
  textValue(formTextExample(entry));
const escapeValue = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\r/g, "\\r").replace(/\n/g, "\\n");
const unescapeText = (value: string, isKey = false) =>
  value.replace(/\\([\\rn:])/g, (escape, letter) =>
    letter === "r"
      ? "\r"
      : letter === "n"
        ? "\n"
        : letter === ":"
          ? isKey
            ? ":"
            : escape
          : "\\",
  );
const keyValueLine = /^((?:\\.|[^:\\])*):(.*)$/;

export function serializeFormRows(rows: RecordData[], format: string) {
  if (format === "raw")
    return JSON.stringify(
      Object.fromEntries(rows.map((entry) => [entry.key, bulkValue(entry)])),
      null,
      2,
    );
  if (format === "described")
    return JSON.stringify(
      rows.map((entry) => ({
        key: entry.key,
        value: bulkValue(entry),
        description: entry.description ?? "",
      })),
      null,
      2,
    );
  return rows
    .map(
      (entry) =>
        `${escapeValue(entry.key).replace(/:/g, "\\:")}:${escapeValue(bulkValue(entry))}`,
    )
    .join("\n");
}

export function parseFormRows(
  source: string,
  format: string,
  previous: RecordData[],
  createRow: (key: string) => RecordData | null = newMultipartTextRow,
) {
  const input = source.trim() && format !== "pairs" ? JSON.parse(source) : null;
  let entries: RecordData[] = [];
  if (format === "pairs") {
    entries = source.split(/\r?\n/).flatMap((line, index) => {
      if (!line.trim()) return [];
      const pair = keyValueLine.exec(line);
      if (!pair) throw Error(`第 ${index + 1} 行应为「参数名:参数值」`);
      return [
        {
          key: unescapeText(pair[1].trim(), true),
          value: unescapeText(pair[2]),
        },
      ];
    });
  } else if (source.trim() && format === "raw") {
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw Error("请输入 JSON 对象");
    entries = Object.entries(input).map(([key, value]) => ({ key, value }));
  } else if (source.trim()) {
    if (!Array.isArray(input)) throw Error("请输入由参数对象组成的 JSON 数组");
    entries = input.map((entry, index) => {
      if (
        !entry ||
        typeof entry.key !== "string" ||
        (entry.description !== undefined &&
          typeof entry.description !== "string")
      )
        throw Error(`第 ${index + 1} 项需包含参数名，描述须为文本`);
      return entry;
    });
  }

  const byName = new Map<string, RecordData[]>();
  for (const entry of previous) {
    const matches = byName.get(entry.key) ?? [];
    matches.push(entry);
    byName.set(entry.key, matches);
  }
  return entries.flatMap(({ key, value, description }) => {
    const matches = byName.get(key) ?? [];
    // The object preview uses the last occurrence of a repeated parameter.
    const original = format === "raw" ? matches.pop() : matches.shift();
    const newRow = original ?? createRow(key);
    if (!newRow) throw Error("参数名不能为空");
    const row: RecordData = { ...newRow };
    const text = textValue(value);
    if (formFileRepresentation(row)) {
      if (text !== "") throw Error(`请在表格中为文件参数「${key}」选择文件`);
    } else if (!original || text !== bulkValue(original)) {
      row.value = text;
      if (!original && value !== undefined && typeof value !== "string") {
        const { example, ...schema } = inferSchemaFromJSON(text);
        row.schema = schema;
      }
    }
    if (description !== undefined && description !== (row.description ?? ""))
      row.description = description;
    return format === "raw" ? [...matches, row] : [row];
  });
}

export function renameFormRows(
  rows: RecordData[],
  naming: string,
): RecordData[] {
  if (naming === "original") return rows;
  const names = new Map<string, string>();
  return rows.map((entry) => {
    const key = formatFieldName(entry.key, naming);
    const previous = names.get(key);
    if (previous !== undefined && previous !== entry.key)
      throw Error(`转换后参数名「${key}」重复，请更换命名方式`);
    names.set(key, entry.key);
    if (key === entry.key) return entry;
    const next: RecordData = { ...entry, key };
    delete next.schemaDefined;
    return next;
  });
}

export function formCodeSchema(rows: RecordData[]) {
  const properties = new Map<string, RecordData>();
  const required = new Set<string>();
  for (const entry of rows) {
    if (!entry.key) continue;
    if (entry.required === true) required.add(entry.key);
    if (properties.has(entry.key)) continue;
    let schema = entry.schema ?? { type: "string" };
    if (formFileRepresentation(entry))
      schema = { ...schema, type: "string", format: "binary" };
    if (entry.description)
      schema = { ...schema, description: entry.description };
    properties.set(entry.key, schema);
  }
  return {
    type: "object",
    properties: Object.fromEntries(properties),
    required: [...required],
  };
}

// Spreadsheet paste uses tabs between cells and CRLF between records.
export function formRowsTSV(rows: RecordData[]) {
  const cell = (value: string) => {
    const safe = /^[\s\uFEFF]*[=+@-]/.test(value) && !/^-\d+(\.\d+)?$/.test(value)
      ? "'" + value : value;
    return /["\t\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  return rows.map(row =>
    [String(row.key ?? ""), bulkValue(row), String(row.description ?? "")].map(cell).join("\t"),
  ).join("\r\n");
}
