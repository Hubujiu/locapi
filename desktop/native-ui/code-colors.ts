import { jsonTokens } from "../../src/shared/code-format.js";
import type { EditorDecoration, EditorToken } from "nsh/base";

const crystalTokens = /#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:class|include|require|property|alias|end|nil|true|false)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const elmTokens = /--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:module|exposing|import|as|type|alias|case|of|let|in|if|then|else|port)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const pikeTokens = /\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:class|enum|typedef|return|if|else|foreach|lambda|int|string|float|bool|mixed|array|mapping)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const rubyTokens = /#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:module|class|include|require|attribute|def|self|begin|rescue|return|raise|if|elsif|else|do|end|nil|true|false)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const smithyTokens = /\/\/[^\n]*|"(?:\\.|[^"\\])*"|[@$][\w#]+|\b(?:namespace|structure|union|enum|map|list|document|string|long|double|boolean)\b|\b[A-Z][A-Za-z0-9_]*\b/g;
const scalaTokens = /\/\/[^\n]*|\/\*[^\n]*|"(?:\\.|[^"\\])*"|\b(?:package|import|case|class|enum|object|type|derives|given|using|def|val|var|extends|override|implicit|match|if|then|else|throw|new|null|true|false|end)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const swiftTokens = /\/\/[^\n]*|\/\*[^\n]*|"(?:\\.|[^"\\])*"|[@#]\w+|\b(?:import|struct|class|extension|enum|case|let|var|func|init|convenience|protocol|typealias|public|private|final|throws|try|return|guard|if|else|nil|true|false)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;

export function modelPreviewMarks(value: string, language: string): EditorDecoration[] | undefined {
  const pattern = language === "crystal" ? crystalTokens
    : language === "elm" ? elmTokens
      : language === "pike" ? pikeTokens
        : language === "ruby" ? rubyTokens
          : language === "smithy4a" ? smithyTokens
            : language === "scala3" ? scalaTokens
              : language === "swift" ? swiftTokens : undefined;
  if (!pattern) return undefined;
  const decorations: EditorDecoration[] = [];
  const visibleSource = value.slice(0, 60_000);
  const lines = visibleSource.split("\n");
  for (let line = 0; line < lines.length; line++) {
    for (const match of lines[line].matchAll(pattern)) {
      const [word] = match;
      const head = word[0];
      const token: EditorToken = (head === "#" && language !== "swift") || word.startsWith("--") || word.startsWith("//") || word.startsWith("/*") ? "comment"
        : head === '"' || head === "'" ? "string"
          : /\d/.test(head) ? "number"
            : /[A-Z]/.test(head) ? "title" : "keyword";
      decorations.push({
        token,
        range: { start: { line, column: match.index }, end: { line, column: match.index + word.length } },
      });
    }
  }
  return decorations;
}

function* markupTokens(value: string) {
  for (const item of value.matchAll(
    /<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\/?[A-Za-z][^<>]{0,2000}>/g,
  ))
    yield {
      start: item.index!,
      end: item.index! + item[0].length,
      type: "key",
    };
}
export function codeMarks(
  value: string,
  pane: "debug" | "design" | "response",
  markup = false,
) {
  const debug = pane === "debug";
  const marks = [];
  const hues = {
    key: ["#9f2d52", "#f472b6"],
    string: [debug ? "#1d4ed8" : "#0f766e", "#6ee7b7"],
    number: [debug ? "#0e9f76" : "#6d28d9", "#c4b5fd"],
    literal: [pane === "design" ? "#0369a1" : "#1d4ed8", "#7dd3fc"],
  };
  let offset = 0,
    line = 0,
    column = 0;
  function point(pos: number) {
    const parts = value.slice(offset, pos).split("\n");
    offset = pos;
    line += parts.length - 1;
    column =
      parts.length === 1
        ? column + parts[0].length
        : parts[parts.length - 1].length;
    return { line, column };
  }
  for (const t of markup ? markupTokens(value) : jsonTokens(value)) {
    const [light, dark] = hues[t.type as keyof typeof hues];
    marks.push({
      range: { start: point(t.start), end: point(t.end) },
      class: "text-[" + light + "] dark:text-[" + dark + "]",
    });
  }
  return marks;
}
