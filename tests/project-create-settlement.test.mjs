import assert from "node:assert/strict";
import test from "node:test";

import { validateCreatedProject } from "../src/shared/project-creation-model.js";
import { validateProjectRegistry } from "../src/shared/project-creation-model.js";

test("creation requires a new identified receipt and a healthy registry match", () => {
  const value = {
    id: "created-id",
    name: "新项目",
    requests: [],
    environments: [{}],
    configRevision: 1,
    _diskFingerprint: "fingerprint",
  };
  const registered = new Set(["prior-id"]);
  assert.deepEqual(validateCreatedProject(value, { name: "" }, registered), {
    id: value.id,
    name: value.name,
  });
  for (const patch of [
    { id: "prior-id" },
    { id: "bad/id" },
    { name: "other" },
    { requests: [{}] },
    { archived: true },
    { description: "unexpected" },
    { configRevision: 0 },
    { _diskFingerprint: "" },
  ]) {
    assert.throws(
      () =>
        validateCreatedProject(
          { ...value, ...patch },
          { name: "" },
          registered,
        ),
      /回执/,
    );
  }
  const row = { id: value.id, name: value.name };
  assert.deepEqual(validateProjectRegistry([row], value), [row]);
  for (const invalid of [
    [row, row],
    [],
    [{ ...row, error: "unavailable" }],
    [{ ...row, archived: true }],
  ]) {
    assert.throws(() => validateProjectRegistry(invalid, value), /项目列表/);
  }
});
