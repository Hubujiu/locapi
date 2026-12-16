import assert from "node:assert/strict";
import test from "node:test";
import { cliTopStatus } from "../src/shared/cli-activity-model.js";

test("loading, off, enabled, failed and shared activities are different truthful statuses", () => {
  const off = { enabled: false, activities: [] };
  assert.equal(cliTopStatus(null).kind, "loading");
  assert.deepEqual(cliTopStatus(off), { kind: "off", text: "CLI · 未开启" });
  assert.equal(cliTopStatus({ ...off, enabled: true }).kind, "enabled");
  assert.equal(
    cliTopStatus({ ...off, enabled: true }, true).kind,
    "unavailable",
  );
  assert.deepEqual(
    cliTopStatus({
      ...off,
      activities: [{ status: "running" }, { status: "done" }],
    }),
    {
      kind: "running",
      text: "CLI · 1 个任务运行中",
    },
  );
});
