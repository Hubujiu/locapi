import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MCPActivity, readMCPActivities } from "../src/mcp-activity.mjs";

test("activity reads keep running rows and the newest 50 closed rows, and new work prunes old records", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "mcp-activity-retention-"));
  const directory = path.join(root, ".mcp-activities");
  await mkdir(directory);
  t.after(() => rm(root, { recursive: true, force: true }));
  const records = [];
  for (let index = 0; index < 51; index++) {
    const activity = new MCPActivity(root, { tool: "fixture", projectId: "p" });
    const file = path.join(directory, activity.record.id + ".json");
    await writeFile(
      file,
      JSON.stringify({ ...activity.record, status: "completed" }),
    );
    await utimes(file, 1000 + index, 1000 + index);
    records.push(activity.record.id);
  }
  const latest = await readMCPActivities(root);
  assert.deepEqual(
    latest.map((row) => row.id),
    records.slice(1).reverse(),
  );
  const running = await new MCPActivity(root, {
    tool: "fixture",
    projectId: "p",
  }).start();
  try {
    const rows = await readMCPActivities(root);
    assert.equal(rows[0].id, running.record.id);
    assert.equal(rows[0].status, "running");
    const files = await readdir(directory);
    for (const id of records.slice(1, 21))
      assert.equal(files.includes(id + ".json"), false);
    for (const id of records.slice(-30))
      assert.ok(rows.some((row) => row.id === id));
  } finally {
    await running.finish();
  }
});
