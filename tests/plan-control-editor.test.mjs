import test from "node:test";
import assert from "node:assert/strict";
import { snapshotPlan, runPlan } from "../src/core.mjs";
import { validatePlanCondition } from "../src/plan-condition.mjs";
import { applyVisualControls } from "../src/shared/plan-control-model.js";
import { visualControlValues } from "../src/shared/plan-control-model.js";

import { conditionOps } from "../src/shared/plan-control-model.js";
const group = () => ({
  id: "g",
  type: "repeat",
  count: 2,
  steps: [
    {
      id: "if",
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
test("no-op visual collection preserves agent extensions, absent fields, IDs and frozen nested graph", () => {
  const raw = group();
  raw.agentFuture = { opaque: [1, { x: "preserve" }] };
  raw.steps[0].steps[0].future = { custom: true };
  const before = structuredClone(raw);
  assert.deepEqual(applyVisualControls(raw, visualControlValues(raw)), before);
  assert.deepEqual(raw, before);
  const frozen = snapshotPlan({ steps: [group()] }).steps[0];
  assert.deepEqual(
    applyVisualControls(frozen, visualControlValues(frozen)),
    frozen,
  );
});
test("explicit patches only change selected count, interval, nested name and enabled status", () => {
  const raw = group();
  raw.future = { payload: "keep" };
  const before = structuredClone(raw);
  const out = applyVisualControls(raw, {
    "root:count": "3",
    "root:intervalMs": "50",
    "0:name": "Human branch",
    "0.0:enabled": false,
  });
  assert.equal(out.count, 3);
  assert.equal(out.intervalMs, 50);
  assert.equal(out.steps[0].name, "Human branch");
  assert.equal(out.steps[0].steps[0].enabled, false);
  assert.deepEqual(out.future, raw.future);
  assert.deepEqual(
    out.steps[0].steps[0].request,
    raw.steps[0].steps[0].request,
  );
  assert.deepEqual(raw, before);
  delete out.future;
  assert.doesNotThrow(() => snapshotPlan({ steps: [out] }));
});
for (const op of Object.keys(conditionOps))
  test(`visual ${op} writes the exact backend condition contract`, () => {
    const raw = group();
    const text = ["contains", "notContains"].includes(op);
    const out = applyVisualControls(raw, {
      "0:op": op,
      "0:left.kind": text ? "text" : "number",
      "0:left.value": text ? "prefix-tail" : "3",
      "0:right.kind": text ? "text" : "number",
      "0:right.value": text ? "tail" : "2",
    });
    assert.doesNotThrow(() => validatePlanCondition(out.steps[0].condition));
    assert.doesNotThrow(() => snapshotPlan({ steps: [out] }));
  });
test("explicit variable scopes and boolean/null literals retain their types", () => {
  for (const scope of ["globals", "environment", "runtime", "iterationData"]) {
    const out = applyVisualControls(group(), {
      "0:left.kind": scope,
      "0:left.value": "ready",
      "0:right.kind": "false",
    });
    assert.deepEqual(out.steps[0].condition.left, { scope, name: "ready" });
    assert.deepEqual(out.steps[0].condition.right, { literal: false });
    validatePlanCondition(out.steps[0].condition);
  }
  const out = applyVisualControls(group(), {
    "0:left.kind": "null",
    "0:right.kind": "null",
  });
  assert.equal(out.steps[0].condition.left.literal, null);
});
test("repeat until is only added or removed by explicit toggle; untouched children survive", () => {
  const raw = group();
  const out = applyVisualControls(raw, { "root:untilEnabled": true });
  assert.deepEqual(out.untilCondition, {
    op: "eq",
    left: { literal: true },
    right: { literal: true },
  });
  assert.deepEqual(out.steps, raw.steps);
  snapshotPlan({ steps: [out] });
  const removed = applyVisualControls(out, { "root:untilEnabled": false });
  assert.equal(Object.hasOwn(removed, "untilCondition"), false);
  assert.deepEqual(removed, raw);
});

test("invalid numeric/type/source edits reject without changing source", () => {
  for (const patch of [
    { "root:count": "0" },
    { "root:count": "101" },
    { "root:count": "1.5" },
    { "root:intervalMs": "-1" },
    { "root:intervalMs": "10001" },
    { "0:left.kind": "number", "0:left.value": "" },
    { "0:left.kind": "number", "0:left.value": "1e999" },
    {
      "0:left.kind": "text",
      "0:left.value": "3",
      "0:right.kind": "number",
      "0:right.value": "3",
    },
    { "0:left.kind": "runtime", "0:left.value": "__proto__" },
    { "0:left.kind": "text", "0:left.value": "" },
    { "0:op": "contains" },
  ]) {
    const raw = group(),
      before = structuredClone(raw);
    assert.throws(() => applyVisualControls(raw, patch));
    assert.deepEqual(raw, before);
  }
});

test("unsupported condition or data-row fields are preserved rather than projected", () => {
  const raw = group();
  raw.steps[0].condition.agentRule = { version: 2 };
  raw.rows = [{ key: 1 }, { key: 2 }];
  assert.equal(Object.hasOwn(visualControlValues(raw), "root:count"), false);
  const edited = applyVisualControls(raw, {
    "root:name": "Renamed",
    "0:op": "neq",
    "root:count": "8",
  });
  assert.equal(edited.count, 2);
  assert.deepEqual(edited.steps, raw.steps);
  assert.deepEqual(edited.rows, raw.rows);
  const runtime = {
    ...group(),
    rowsFrom: { scope: "runtime", name: "rows" },
    maxRows: 10,
    maxRowBytes: 1234,
  };
  delete runtime.count;
  const next = applyVisualControls(runtime, { "root:intervalMs": "20" });
  assert.deepEqual(next.rowsFrom, runtime.rowsFrom);
  assert.equal(next.maxRows, 10);
  assert.equal(Object.hasOwn(next, "count"), false);
});

test("a loop can move between count, inline objects and runtime data without mixing definitions", async () => {
  const initial = {
    id: "rows",
    type: "repeat",
    count: 2,
    steps: [{ id: "row", request: { url: "http://fixture.test/row" } }],
  };
  const fixed = applyVisualControls(initial, {
    "root:useData": true,
    "root:dataRows": '[{"n":1},{"n":2},{"n":3}]',
  });
  assert.equal(fixed.count, 3);
  assert.deepEqual(snapshotPlan({ steps: [fixed] }).steps[0].rows, fixed.rows);
  assert.deepEqual(
    applyVisualControls(fixed, visualControlValues(fixed)),
    fixed,
  );
  const runtime = applyVisualControls(fixed, {
    "root:dataSource": "runtime",
    "root:rowVariable": "items",
    "root:maxRows": "5",
    "root:maxRowBytes": "256",
  });
  assert.deepEqual(runtime.rowsFrom, { scope: "runtime", name: "items" });
  assert.equal(runtime.maxRowBytes, 256);
  assert.equal(runtime.maxRows, 5);
  assert.equal(Object.hasOwn(runtime, "count"), false);
  assert.equal(Object.hasOwn(runtime, "rows"), false);
  const restored = applyVisualControls(runtime, {
    "root:useData": false,
    "root:dataCount": "2",
  });
  assert.deepEqual(restored, initial);
  assert.equal(visualControlValues(runtime)["root:maxRows"], "5");
  const producer = {
    id: "produce",
    request: {
      url: "http://fixture.test/list",
      extract: [{ name: "items", source: "json", path: "$.items" }],
    },
  };
  const requests = [];
  await runPlan(
    { steps: [producer, runtime] },
    {},
    async (request) => {
      requests.push(request.url);
      return {
        status: 200,
        duration: 0,
        headers: {},
        body: '{"items":[{"id":1},{"id":2}]}',
      };
    },
    { allowRuntimeRows: true, variableScopes: { runtime: {} } },
  );
  assert.deepEqual(requests, [
    "http://fixture.test/list",
    "http://fixture.test/row",
    "http://fixture.test/row",
  ]);
});

test("loop editor rejects unsafe or invalid rows and never silently drops an early exit condition", () => {
  const raw = group(),
    before = structuredClone(raw);
  for (const data of [
    "[]",
    "[1]",
    "[null]",
    "{}",
    "invalid",
    '[{"__proto__":{}}]',
    JSON.stringify(Array(101).fill({})),
  ])
    assert.throws(() =>
      applyVisualControls(raw, { "root:useData": true, "root:dataRows": data }),
    );
  const fields = {
    "root:useData": true,
    "root:dataSource": "runtime",
    "root:rowVariable": "items",
  };
  for (const changes of [
    { "root:rowVariable": "" },
    { "root:maxRows": "101" },
    { "root:maxRowBytes": "0" },
    { "root:rowVariable": "constructor" },
  ])
    assert.throws(() => applyVisualControls(raw, { ...fields, ...changes }));
  const until = applyVisualControls(raw, { "root:untilEnabled": true });
  assert.throws(() => applyVisualControls(until, fields), /提前结束/);
  const next = applyVisualControls(until, {
    ...fields,
    "root:untilEnabled": false,
  });
  assert.equal(Object.hasOwn(next, "untilCondition"), false);
  assert.deepEqual(next.rowsFrom, { scope: "runtime", name: "items" });
  assert.deepEqual(raw, before);
});
