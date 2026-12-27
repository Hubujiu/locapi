import { formatMySQLTable } from "../../src/shared/mysql-ddl.js";
import { formatRawJSON } from "./raw-body-json";
import { inferResponseSchema } from "./mock-response-tools";
import type { Workspace } from "./workspace";

// Only indent element boundaries. Keep quoted attributes, text, CDATA,
// processing instructions and comments intact. Check the inferred sample
// again before writing a formatted value back to the editor.
export async function formatImportSample(
  w: Workspace,
  format: string,
  value: string,
) {
  if (format === "mysql") return formatMySQLTable(value);
  if (format !== "xml") return formatRawJSON(value, false);
  const original = await inferResponseSchema(w, "xml", value);
  const markup =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(?:[^>"']|"[^"]*"|'[^']*')*>/g;
  const parts: string[] = [];
  let depth = 0,
    end = 0,
    opening = false;
  for (const match of value.matchAll(markup)) {
    const tag = match[0],
      before = value.slice(end, match.index);
    const closing = tag.startsWith("</");
    if (closing) depth = Math.max(0, depth - 1);
    if (before.trim() || (opening && closing) || tag.startsWith("<![CDATA[")) {
      parts.push(before);
    } else if (parts.length) {
      parts.push("\n", "  ".repeat(depth));
    }
    parts.push(tag);
    opening = !/^<[!?/]/.test(tag) && !tag.endsWith("/>");
    if (opening) ++depth;
    end = match.index! + tag.length;
  }
  const result = parts.join("");
  const formatted = await inferResponseSchema(w, "xml", result);
  if (JSON.stringify(original) !== JSON.stringify(formatted)) {
    throw Error("格式化会改变 XML 内容，已保留原文。");
  }
  return result;
}
