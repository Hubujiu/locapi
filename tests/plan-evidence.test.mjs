import test from "node:test";
import assert from "node:assert/strict";
import { snapshotPlan, runPlan } from "../src/core.mjs";

test("pre-script assertions remain observable on failure and subsequent steps continue", async () => {
  let sends = 0;
  const plan = snapshotPlan({
    steps: [
      {
        name: "blocked",
        request: {
          url: "http://localhost",
          beforeScript:
            'pm.test("required token",()=>pm.expect(false).to.equal(true));console.log("before failure");',
        },
      },
      {
        name: "next",
        request: {
          url: "http://localhost",
          beforeScript: 'pm.test("ready",()=>{});',
          assertions: [{ target: "status", op: "eq", value: 200 }],
          afterScript: 'pm.test("after",()=>{});',
        },
      },
    ],
  });
  const run = await runPlan(plan, {}, async () => {
    sends++;
    return { status: 200, body: "{}", headers: {} };
  });
  assert.equal(sends, 1);
  assert.equal(run.status, "failed");
  assert.equal(run.results[0].requestUnresolved, true);
  assert.equal(run.results[0].assertions[0].name, "required token");
  assert.equal(run.results[0].assertions[0].passed, false);
  assert.equal(run.results[0].assertions[0].phase, "before");
  assert.equal(run.results[0].logs[0].message, "before failure");
  assert.equal(run.results[1].status, "passed");
  assert.deepEqual(
    run.results[1].assertions.map((a) => a.phase),
    ["before", "response", "after"],
  );
});
