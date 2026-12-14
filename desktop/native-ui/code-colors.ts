import type { EditorDecoration, EditorToken } from "nsh/base";

const crystalTokens =
  /#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:class|include|require|property|alias|end|nil|true|false)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const elmTokens =
  /--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:module|exposing|import|as|type|alias|case|of|let|in|if|then|else|port)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const pikeTokens =
  /\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:class|enum|typedef|return|if|else|foreach|lambda|int|string|float|bool|mixed|array|mapping)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b/g;
const smithyTokens =
  /\/\/[^\n]*|"(?:\\.|[^"\\])*"|[@$][\w#]+|\b(?:namespace|structure|union|enum|map|list|document|string|long|double|boolean)\b|\b[A-Z][A-Za-z0-9_]*\b/g;

export function modelPreviewMarks(
  value: string,
  language: string,
): EditorDecoration[] | undefined {
  const pattern =
    language === "crystal"
      ? crystalTokens
      : language === "elm"
        ? elmTokens
        : language === "pike"
          ? pikeTokens
          : language === "smithy4a"
            ? smithyTokens
            : undefined;
  if (!pattern) return undefined;
  const decorations: EditorDecoration[] = [];
  const visibleSource = value.slice(0, 60_000);
  const lines = visibleSource.split("\n");
  for (let line = 0; line < lines.length; line++) {
    for (const match of lines[line].matchAll(pattern)) {
      const [word] = match;
      const head = word[0];
      const token: EditorToken =
        head === "#" ||
        word.startsWith("--") ||
        word.startsWith("//") ||
        word.startsWith("/*")
          ? "comment"
          : head === '"' || head === "'"
            ? "string"
            : /\d/.test(head)
              ? "number"
              : /[A-Z]/.test(head)
                ? "title"
                : "keyword";
      decorations.push({
        token,
        range: {
          start: { line, column: match.index },
          end: { line, column: match.index + word.length },
        },
      });
    }
  }
  return decorations;
}
