import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifyCoreWeightSources } from "../scripts/verify-core-weight-sources.mjs";

test("reconstruct exact pinned file-process maxima including failures and partial streams", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "weight-sources-"));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const file = "tests/a.test.mjs";
  const complete = {
    type: "test:complete",
    file,
    name: file,
    status: "passed",
    durationMs: 1,
  };
  const fixture = async (runId, rows) => {
    const dir = join(directory, String(runId));
    await mkdir(dir);
    const bytes = rows.map((row) => JSON.stringify(row)).join("\r\n") + "\r\n";
    const stream = "core.progress.jsonl";
    await writeFile(join(dir, stream), bytes);
    return {
      runId,
      file: stream,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  };
  const sources = [
    await fixture(1, [complete]),
    await fixture(2, [
      {
        ...complete,
        status: "failed",
        name: "tests\\a.test.mjs",
        durationMs: 1.0001,
      },
      { ...complete, name: "nested case", durationMs: 99 },
      { ...complete, type: "test:summary", durationMs: 999 },
      { type: "test:dequeue", file: "tests/unfinished.test.mjs" },
    ]),
  ];
  const table = { sources, weights: { [file]: 1001 } };
  assert.deepEqual(await verifyCoreWeightSources(directory, table), {
    files: 1,
    observations: 2,
  });
  await assert.rejects(
    verifyCoreWeightSources(directory, { ...table, weights: { [file]: 1000 } }),
    /Published weights differ/,
  );
  await writeFile(join(directory, "2", sources[1].file), "\n", { flag: "a" });
  await assert.rejects(
    verifyCoreWeightSources(directory, table),
    /digest mismatch/,
  );
});
