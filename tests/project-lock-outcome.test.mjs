import assert from "node:assert/strict";
import test from "node:test";
import {
  ProjectCommitUncertain,
  withProjectLock,
} from "../src/project-commit-outcome.mjs";

test("lock release preserves the operation outcome and distinguishes publication from a read or no-op", async () => {
  const primary = Error("write failed"),
    cleanup = Error("unlock failed");
  for (const published of [false, true]) {
    for (const operationFails of [false, true]) {
      for (const releaseFails of [false, true]) {
        let releases = 0;
        const task = withProjectLock(
          async () => {
            releases++;
            if (releaseFails) throw cleanup;
          },
          async (mark) => {
            if (published) mark("project");
            if (operationFails) throw primary;
            return "receipt";
          },
        );
        if (operationFails) await assert.rejects(task, (e) => e === primary);
        else if (releaseFails && published)
          await assert.rejects(
            task,
            (e) =>
              e instanceof ProjectCommitUncertain &&
              e.projectId === "project" &&
              e.cause === cleanup,
          );
        else if (releaseFails) await assert.rejects(task, (e) => e === cleanup);
        else assert.equal(await task, "receipt");
        assert.equal(releases, 1);
      }
    }
  }
});
