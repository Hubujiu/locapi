import { escapeHTML } from "./html-escape.js";
export function highlightJSON(source) {
  const expression =
    /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b/g;
  let html = "",
    offset = 0;
  for (const match of String(source).matchAll(expression)) {
    html += escapeHTML(source.slice(offset, match.index));
    const token = match[0];
    const type = token.startsWith('"')
      ? /^\s*:/.test(source.slice(match.index + token.length))
        ? "key"
        : "string"
      : /^-?\d/.test(token)
        ? "number"
        : "literal";
    html += `<span class="syntax-${type}">${escapeHTML(token)}</span>`;
    offset = match.index + token.length;
  }
  return html + escapeHTML(source.slice(offset));
}
