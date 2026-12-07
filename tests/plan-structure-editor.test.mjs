import test from "node:test";
import assert from "node:assert/strict";
import { snapshotPlan } from "../src/core.mjs";

import { parsePlanStepJSON } from "../src/shared/plan-step-types.js";
const group = () => ({
  id: "loop",
  type: "repeat",
  count: 2,
  steps: [
    {
      id: "condition",
      type: "if",
      condition: {
        op: "eq",
        left: { literal: true },
        right: { literal: true },
      },
      steps: [
        {
          id: "leaf",
          request: { method: "GET", url: "http://127.0.0.1:1/no-call" },
        },
      ],
    },
  ],
});

test("advanced edits retain every child and condition while changing repeat count", () => {
  const before = group(),
    edit = structuredClone(before);
  edit.count = 3;
  const result = parsePlanStepJSON(before, JSON.stringify(edit));
  assert.equal(result.count, 3);
  assert.deepEqual(result.steps, before.steps);
  assert.equal(before.count, 2);
  assert.equal(snapshotPlan({ steps: [result] }).steps[0].count, 3);
});
test("invalid advanced edits reject without changing original", () => {
  const step = group(),
    before = structuredClone(step);
  for (const text of [
    "{",
    "null",
    "[]",
    "1",
    JSON.stringify({ ...step, id: "changed" }),
    JSON.stringify({ ...step, type: "http" }),
    " ".repeat(4194305),
  ])
    assert.throws(() => parsePlanStepJSON(step, text));
  assert.deepEqual(step, before);
});
