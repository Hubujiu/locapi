import assert from "node:assert/strict";
import test from "node:test";
import { groupRecentHistory } from "../src/shared/recent-history-model.js";

test("local date groups use real timestamps, stable ties and an honest unknown fallback", () => {
  const now = new Date(2026, 10, 21, 13);
  const early = new Date(2026, 10, 21, 11).toISOString();
  const sameDay = { id: "early", createdAt: early };
  const later = {
    id: "late",
    createdAt: new Date(2026, 10, 21, 12).toISOString(),
  };
  const yesterday = {
    id: "previous",
    createdAt: new Date(2026, 10, 20, 12).toISOString(),
  };
  const tie = { id: "tie", createdAt: early };
  const invalid = { id: "invalid", createdAt: "unknown" };
  const groups = groupRecentHistory(
    [sameDay, yesterday, later, tie, invalid],
    now,
  );
  assert.deepEqual(
    groups.map((group) => group.label),
    ["今天", "2026-11-20", "未知日期"],
  );
  assert.deepEqual(
    groups[0].rows.map((row) => row.record.id),
    ["late", "early", "tie"],
  );
  assert.equal(groups[0].rows[1].time.iso, early);
  assert.equal(groups[2].rows[0].time, null);
});
