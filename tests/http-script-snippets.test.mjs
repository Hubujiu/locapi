import assert from "node:assert/strict";
import test from "node:test";

import { scriptSnippetInsertion } from "../src/shared/http-script-snippet-model.js";

test("insert after the selection-end line without splitting its token or deleting earlier text", () => {
  const first = 'const greeting = "retained";';
  const sample = first + "\n// bottom";
  const midToken = first.indexOf("retained") + 3;
  const insertion = scriptSnippetInsertion(sample, midToken, "snippet();");
  assert.deepEqual(insertion, {
    start: first.length,
    end: first.length,
    replacement: "\nsnippet();",
  });
  assert.equal(
    sample.slice(0, insertion.start) +
      insertion.replacement +
      sample.slice(insertion.end),
    first + "\nsnippet();\n// bottom",
  );
  assert.deepEqual(scriptSnippetInsertion("", 0, "snippet();"), {
    start: 0,
    end: 0,
    replacement: "snippet();",
  });
  assert.deepEqual(
    scriptSnippetInsertion(first, midToken, "snippet();"),
    insertion,
  );
  assert.equal(
    scriptSnippetInsertion(first + "\r\n// keep", midToken, "snippet();")
      .replacement,
    "\r\nsnippet();",
  );
});
