import test from "node:test";
import assert from "node:assert/strict";
import { runPlan, snapshotPlan } from "../src/core.mjs";
import {
  applyVisualControls,
  visualControlValues,
} from "../src/shared/plan-control-model.js";
import { stepRowSources } from "../src/shared/plan-step-rows.js";

const producer = {
  id: "producer",
  request: {
    method: "POST",
    url: "https://example.invalid/orders",
    bodyType: "json",
    body: '{"records":[{"value":"first"},{"value":"last"}]}',
    query: [{ key: "page", value: "3" }],
    headers: [{ key: "X-Order", value: "priority" }],
    cookies: [{ key: "channel", value: "direct" }],
    path: [{ key: "region", value: "eu" }],
  },
};
const loop = (source, path = "") => ({
  id: "loop",
  type: "repeat",
  maxRows: 3,
  rowsFrom: { scope: "step", stepId: "producer", source, path },
  steps: [
    {
      id: "check",
      request: {
        url: "https://example.invalid/check",
        headers: [{ key: "X-Sample", value: "{{ $key }}:{{value}}" }],
      },
    },
  ],
});
const fixture = {
  status: 200,
  duration: 1,
  body: '{"items":[{"value":"new"},{"value":"old"}]}',
  headers: {
    "x-page": "7",
    "set-cookie": ["lang=de; Path=/", "version=v1; Path=/"],
  },
};
const options = { allowRuntimeRows: true };
const samples = {
  responseBody: ["$.items", ["new", "old"]],
  responseHeader: ["X-Page", ["7"]],
  responseCookie: ["version", ["v1"]],
  code: ["", ["200"]],
  url: ["", [producer.request.url]],
  path: ["region", ["eu"]],
  query: ["page", ["3"]],
  requestBody: ["$.records", ["first", "last"]],
  requestHeader: ["x-order", ["priority"]],
  requestCookie: ["channel", ["direct"]],
};

for (const source of Object.keys(stepRowSources)) {
  test(
    "loop reads " +
      stepRowSources[source] +
      " from the preceding HTTP exchange",
    async () => {
      const [path, expected] = samples[source];
      const step = loop(source, path);
      const fields = visualControlValues(step);
      assert.equal(fields["root:dataSource"], "step");
      assert.deepEqual(applyVisualControls(step, fields), step);
      const sent = [];
      const run = await runPlan(
        { steps: [producer, step] },
        {},
        async (request) => {
          if (request.url.endsWith("/check"))
            sent.push(request.headers[0].value);
          return structuredClone(fixture);
        },
        options,
      );
      assert.equal(
        run.status,
        "passed",
        run.runtimeRowsFailure?.message || run.results?.[0]?.error,
      );
      assert.deepEqual(
        sent,
        expected.map((v, i) => i + ":" + v),
      );
      assert.deepEqual(run.snapshot.steps[1].rowsFrom, step.rowsFrom);
    },
  );
}

test("step rows reject missing, disabled, nested and later sources before any HTTP call", async () => {
  const step = loop("responseBody", "$.items");
  for (const steps of [
    [step],
    [step, producer],
    [{ ...producer, enabled: false }, step],
    [producer, { type: "repeat", id: "outer", count: 1, steps: [step] }],
    [producer, loop("unknown")],
    [producer, loop("responseHeader")],
    [producer, loop("responseBody", "$[")],
    [producer, loop("url", "unused")],
  ]) {
    let calls = 0;
    await assert.rejects(
      runPlan(
        { steps },
        {},
        async () => {
          calls++;
          return fixture;
        },
        options,
      ),
    );
    assert.equal(calls, 0);
  }
  assert.throws(() => snapshotPlan({ steps: [producer, step] }), /尚未启用/);
});

test("step rows validate the full result before running a child and never fall back to older evidence", async () => {
  for (const override of [
    { body: "{}" },
    { body: "invalid json" },
    { truncated: true },
    { status: 500 },
    { body: '{"items":[1,2,3,4]}' },
    { body: '{"items":[{"value":"ok"},{"constructor":1}]}' },
  ]) {
    let calls = 0;
    const run = await runPlan(
      { steps: [producer, loop("responseBody", "$.items")] },
      {},
      async () => {
        calls++;
        return { ...fixture, ...override };
      },
      options,
    );
    assert.equal(calls, 1);
    assert.equal(run.stopReason, "runtime-rows-error");
  }
});
