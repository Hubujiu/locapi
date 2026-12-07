import test from "node:test";

import assert from "node:assert/strict";

import { createProjectImportGuard } from "../src/shared/project-import-guard.js";

test("recovery guard does not clear old uncertainty or bypass pending mutation", () => {
  const guard = createProjectImportGuard();
  const first = guard.begin("p", "execution");
  first.requireReconciliation();
  assert.throws(() => guard.beginRecovery("p"));
  assert.throws(() => guard.beginRecovery("other"));
  first.finish();
  const recovery = guard.beginRecovery("p");
  assert.throws(() => guard.begin("p", "save"));
  assert.throws(() => guard.begin("other", "execution"));
  assert.throws(() => guard.reloadCheckpoint());
  recovery.finish();
  assert.throws(() => guard.assertCanSave("p"));
  assert.doesNotThrow(() => guard.assertCanSave("other"));
});
