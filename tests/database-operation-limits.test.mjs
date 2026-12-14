import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSessions } from "../src/database-sessions.mjs";
import { runPlan, snapshotPlan } from "../src/core.mjs";

test("the process-wide session cap survives project switches and revocation releases exactly one slot", () => {
  const sessions = new DatabaseSessions();
  const grant = (project) =>
    sessions.register(project, {
      name: "fixture",
      type: "sqlite",
      filename: "fixture.db",
    });
  try {
    const first = grant("one");
    for (let i = 1; i < 20; i++) grant(i % 2 ? "one" : "two");
    assert.throws(() => grant("three"), /最多20/);
    assert.deepEqual(sessions.list("three"), []);
    sessions.revoke("one", first.id);
    const next = grant("three");
    assert.notEqual(next.id, first.id);
    assert.throws(() => grant("one"), /最多20/);
    sessions.close();
    assert.deepEqual(sessions.list("three"), []);
  } finally {
    sessions.close();
  }
});

test("disabling a query leaves an existing runtime value and its frozen snapshot intact", async () => {
  const operation = {
    type: "database",
    enabled: false,
    connectionId: "expired",
    sql: "SELECT 1",
    name: "stored",
    path: "$.rows[0].value",
    parameters: [],
  };
  const request = {
    url: "http://fixture.test/{{stored}}",
    before: [operation],
  };
  const plan = snapshotPlan({ steps: [{ request }] });
  operation.enabled = true;
  const sent = [];
  const run = await runPlan(plan, { stored: "kept" }, async (req) => {
    sent.push(req.url);
    return { status: 200, headers: {}, body: "" };
  });
  assert.equal(run.status, "passed");
  assert.equal(run.variables.stored, "kept");
  assert.deepEqual(sent, ["http://fixture.test/kept"]);
  assert.equal(plan.steps[0].request.before[0].enabled, false);
});

test("declarative database operations share exactly ten seconds within each phase", async (t) => {
  let clock = 0;
  t.mock.method(performance, "now", () => clock);
  const operation = {
    type: "database",
    connectionId: "fixture",
    sql: "SELECT 1",
    parameters: [],
    name: "n",
    path: "$.rows[0].n",
  };
  const plan = snapshotPlan({
    steps: [
      {
        request: {
          url: "http://fixture.test/",
          before: [operation, operation],
          after: [operation, operation],
        },
      },
    ],
  });
  let calls = 0;
  const run = (times) =>
    runPlan(
      plan,
      {},
      async () => {
        calls++;
        return { status: 200, headers: {}, body: "" };
      },
      {
        databaseQuery: async () => {
          clock += times.shift();
          return { rows: [{ n: 1 }] };
        },
      },
    );
  const exact = await run([5000, 5000, 5000, 5000]);
  assert.equal(exact.status, "passed");
  assert.equal(calls, 1);
  const over = await run([5000, 5001]);
  assert.equal(over.status, "failed");
  assert.match(over.results[0].error, /超时|10秒/);
  assert.equal(calls, 1);
});
