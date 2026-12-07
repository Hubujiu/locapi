import test from "node:test";
import assert from "node:assert/strict";
import {
  assertionCounts,
  assertionState,
} from "../src/shared/assertion-state.js";
test("skips remain distinct from passes, and a contradictory failure is never hidden", () => {
  assert.deepEqual(
    assertionCounts([
      { passed: true },
      { passed: false },
      { passed: true, skipped: true },
      { passed: false, skipped: true },
    ]),
    { passed: 1, failed: 2, skipped: 1 },
  );
  assert.equal(assertionState({ passed: false, skipped: true }), "failed");
});
