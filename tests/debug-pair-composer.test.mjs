import test from "node:test";
import assert from "node:assert/strict";

import { debugPairFromKey } from "../src/shared/debug-pair-model.js";
import { ownsDebugPairComposer } from "../src/shared/debug-pair-model.js";

test("composer exists only in the matching Debug Header, Query or Cookie view", () => {
  assert(ownsDebugPairComposer("headers", "apis", "debug", "headers"));
  assert(ownsDebugPairComposer("query", "apis", "debug", "query"));
  assert(ownsDebugPairComposer("cookies", "apis", "debug", "cookies"));
  for (const args of [
    ["path", "apis", "debug", "path"],
    ["cookies", "apis", "design", "cookies"],
    ["cookies", "apis", "debug", "cookies", { graphqlEditorVersion: 1 }],
    ["query", "apis", "design", "query"],
    ["query", "settings", "debug", "query"],
    ["query", "apis", "debug", "headers"],
  ])
    assert.equal(ownsDebugPairComposer(...args), false);
});

test("only a nonblank name yields a real row; literal spelling is retained", () => {
  for (const empty of ["", " \t", undefined, 43])
    assert.equal(debugPairFromKey(empty), null);
  assert.deepEqual(debugPairFromKey("X-Mixed"), {
    key: "X-Mixed",
    value: "",
    enabled: true,
  });
  assert.equal(debugPairFromKey(" a+b ").key, " a+b ");
});
