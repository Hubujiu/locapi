import assert from "node:assert/strict";
import test from "node:test";
import { mcpTopStatus } from "../src/shared/mcp-activity-model.js";

test("loading, off, enabled, failed and shared activities are different truthful statuses", () => {
  const off = { enabled: false, activities: [] };
  assert.equal(mcpTopStatus(null).kind, "loading");
  assert.deepEqual(mcpTopStatus(off), { kind: "off", text: "MCP · 未开启" });
  assert.equal(mcpTopStatus({ ...off, enabled: true }).kind, "enabled");
  assert.equal(
    mcpTopStatus({ ...off, enabled: true }, true).kind,
    "unavailable",
  );
  assert.deepEqual(
    mcpTopStatus({
      ...off,
      activities: [{ status: "running" }, { status: "done" }],
    }),
    {
      kind: "running",
      text: "MCP · 1 个任务运行中",
    },
  );
});
