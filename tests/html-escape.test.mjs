import assert from "node:assert/strict";
import test from "node:test";
import { escapeHTML } from "../src/shared/html-escape.js";
import { highlightJSON } from "../src/shared/code-format.js";

test("HTML interpolation preserves scalar and quoted-attribute spelling", () => {
  for (const [input, expected] of [
    [null, ""],
    [undefined, ""],
    [0, "0"],
    [false, "false"],
    ["中文 &amp;", "中文 &amp;amp;"],
    [`<&>"'`, "&lt;&amp;&gt;&quot;&#39;"],
  ])
    assert.equal(escapeHTML(input), expected);
  assert.equal(
    highlightJSON('"<&"'),
    '<span class="syntax-string">&quot;&lt;&amp;&quot;</span>',
  );
});
