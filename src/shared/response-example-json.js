import { createScanner, SyntaxKind } from "jsonc-parser";

// Keep the original tokens (including large integers) in the response sent by
// Mock. Comments belong only to the editable source in the local project.
function withoutComments(source) {
  const scanner = createScanner(source);
  const parts = [];
  let cursor = 0;
  for (let kind; (kind = scanner.scan()) !== SyntaxKind.EOF; ) {
    if (scanner.getTokenError()) throw Error("JSON 响应示例正文无效");
    if (
      kind !== SyntaxKind.LineCommentTrivia &&
      kind !== SyntaxKind.BlockCommentTrivia
    )
      continue;
    // Separate adjacent tokens so that e.g. 1/**/2 cannot become 12.
    parts.push(source.slice(cursor, scanner.getTokenOffset()), " ");
    cursor = scanner.getPosition();
  }
  return parts.join("") + source.slice(cursor);
}

export function jsonExampleContent(source) {
  try {
    JSON.parse(source);
    return { body: source };
  } catch {
    try {
      const body = withoutComments(source);
      JSON.parse(body);
      return { body, bodyJsonc: source };
    } catch {
      throw Error("JSON 响应示例正文无效");
    }
  }
}

export function exampleEditorBody(example) {
  const body = example?.body ?? "";
  const source = example?.bodyJsonc;
  // An imported project or a bulk edit can replace the response independently.
  if (typeof source === "string") {
    try {
      if (withoutComments(source) === body) return source;
    } catch {
      // Ignore malformed editor metadata and show the actual response.
    }
  }
  return body;
}
