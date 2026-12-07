import test from "node:test";

import assert from "node:assert/strict";

import { createProjectImportGuard } from "../src/shared/project-import-guard.js";

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

test("finishing an older restore cannot clear a newer import's save gate ownership", async () => {
  const guard = createProjectImportGuard(),
    old = guard.begin("a", "restore");
  old.finish();
  const current = guard.begin("b", "interfaces"),
    d = deferred();
  const save = current.saveDraft(() => d.promise);
  old.finish();
  assert.doesNotThrow(() => guard.assertCanSave("b"));
  d.resolve();
  await save;
  assert.throws(() => guard.assertCanSave("b"), /尚未完成/);
  current.finish();
});
