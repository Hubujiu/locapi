import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../src/runtime.mjs";
import { readProject, writeProject } from "../src/project-files.mjs";
import {
  openRequestIndex,
  waitForRequestIndex,
} from "../src/request-index.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "incremental-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root);
  const { id } = await store.create("history");
  const dir = store.directory(id);
  const file = path.join(dir, "history", "requests.json");
  const records = path.join(dir, "history", "request-records");
  const manifest = async () => JSON.parse(await readFile(file, "utf8"));
  return { root, store, id, dir, file, records, manifest };
}
const entry = (id) => ({
  id,
  response: { status: 200, body: "x".repeat(1024 * 1024) },
});
test("history migrates, reuses immutable rows, prunes evicted rows and detects damage", async (t) => {
  const { root, store, id, records, manifest } = await fixture(t);
  await store.append(id, "history", { id: "legacy" });
  assert.ok(Array.isArray(await manifest()));
  await store.append(id, "history", entry("large"));
  const {
    records: [key],
  } = await manifest();
  const file = path.join(records, key + ".json");
  const before = await stat(file, { bigint: true });
  await store.append(id, "history", { id: "next" }, 2);
  assert.equal((await manifest()).records[1], key);
  assert.equal((await stat(file, { bigint: true })).ino, before.ino);
  assert.equal((await stat(file, { bigint: true })).mtimeNs, before.mtimeNs);
  assert.equal((await readdir(records)).length, 2);
  assert.deepEqual((await new Store(root).get(id)).history, [
    { id: "next" },
    entry("large"),
  ]);
  await writeFile(file, "{}");
  await assert.rejects(store.get(id), /损坏/);
  await assert.rejects(new Store(root).get(id), /损坏/);
});
test("recovery validates referenced records before applying the journal", async (t) => {
  const { dir, id, store, manifest, file, records } = await fixture(t);
  await store.append(id, "history", entry("a"));
  const project = await store.get(id);
  const packed = await manifest();
  const journal = path.join(dir, ".transaction.json");
  await writeFile(journal, JSON.stringify({ ...project, history: packed }));
  await writeFile(file, "[]");
  assert.deepEqual((await readProject(dir, id)).history, project.history);
  await writeFile(journal, JSON.stringify({ ...project, history: packed }));
  await rm(path.join(records, packed.records[0] + ".json"));
  await assert.rejects(readProject(dir, id), /ENOENT/);
  assert.deepEqual(await manifest(), packed);
});
test("cancellation before publication preserves the old history", async (t) => {
  const { store, id, dir, records } = await fixture(t);
  await store.append(id, "history", entry("old"));
  const p = await store.get(id);
  const old = await readdir(records);
  p.history.unshift(entry("new"));
  await assert.rejects(
    writeProject(dir, p, {
      previousHistory: p.history.slice(1),
      beforePublish() {
        throw Error("cancel");
      },
    }),
    /cancel/,
  );
  assert.deepEqual(await readdir(records), old);
  assert.deepEqual((await store.get(id)).history, [entry("old")]);
});
test("index work yields before publication and rejects an external change", async (t) => {
  const { root, dir } = await fixture(t);
  const index = await openRequestIndex(root, dir);
  const file = path.join(dir, "test.json");
  const text = JSON.stringify({ id: "one", url: "https://example.org" });
  await writeFile(file, text);
  index.schedule(
    [{ id: "one", key: "requests", info: await stat(file) }],
    [text],
  );
  const before = await readdir(root);
  assert.ok(!before.some((n) => n.startsWith(".request-index-")));
  await writeFile(file, text + " ");
  await waitForRequestIndex(dir);
  assert.equal(
    (await openRequestIndex(root, dir)).lookup("one", await stat(file)),
    undefined,
  );
});

test("streamed history preserves exact JSON bytes across surrogate and escape boundaries", async (t) => {
  const { store, id, records, manifest } = await fixture(t);
  const row = {
    id: "unicode",
    request: { body: "a".repeat(262143) + "😀" + '\n"\\\ud800' },
    response: { body: "你好".repeat(530000), omit: undefined, empty: NaN },
  };
  await store.append(id, "history", row);
  const key = (await manifest()).records[0];
  const text = await readFile(path.join(records, key + ".json"), "utf8");
  assert.equal(text === JSON.stringify(row), true);
  assert.deepEqual((await store.get(id)).history[0], JSON.parse(text));
});

test("legacy summaries survive restart but never replace validated history", async (t) => {
  const { root, store, id, manifest, file, records } = await fixture(t);
  await store.append(id, "history", entry("old"));
  const data = await manifest();
  delete data.summaries;
  await writeFile(file, JSON.stringify(data));
  await new Store(root).workspaceView(id);
  const second = await new Store(root).workspaceView(id);
  assert.equal(second.history[0]._recordKey, data.records[0]);
  await writeFile(path.join(records, ".legacy-summary"), "broken");
  assert.equal(
    (await new Store(root).workspaceView(id)).history[0].response.body.length,
    1048576,
  );
  await writeFile(path.join(records, data.records[0] + ".json"), "bad");
  await assert.rejects(new Store(root).get(id), /损坏/);
});

test("startup defers legacy history, coalesces immediate Recent and never reuses a pending list as data", async (t) => {
  const { waitForHistorySummary } = await import("../src/request-records.mjs");
  const { root, store, id, manifest, file, dir, records } = await fixture(t);
  for (const x of ["first", "last"])
    await store.append(id, "history", entry(x));
  const data = await manifest();
  delete data.summaries;
  await writeFile(file, JSON.stringify(data));
  const reader = new Store(root);
  const pending = {};
  const p = await reader.workspaceView(id, undefined, pending);
  assert.equal(typeof pending.buildHistory, "function");
  assert.deepEqual(p.history, []);
  const ready = waitForHistorySummary(dir);
  const recent = await reader.workspaceView(id);
  assert.deepEqual(
    recent.history.map((x) => x.id),
    ["last", "first"],
  );
  await ready;
  const index = JSON.parse(
    await readFile(path.join(records, ".legacy-summary"), "utf8"),
  );
  assert.deepEqual(
    index.rows.map((x) => x.id),
    ["last", "first"],
  );
  assert.equal(index.rows[0].response.body, undefined);
  const cached = await new Store(root).workspaceView(id, undefined, {});
  assert.equal(cached.history[0]._recordKey, data.records[0]);
  const all = await reader.get(id);
  assert.equal(all.history[0].response.body.length, 1048576);
});
test("stale or damaged data cannot publish a background history projection", async (t) => {
  const { waitForHistorySummary } = await import("../src/request-records.mjs");
  const { root, store, id, manifest, file, dir, records } = await fixture(t);
  await store.append(id, "history", entry("stale"));
  const data = await manifest();
  delete data.summaries;
  await writeFile(file, JSON.stringify(data));
  const reader = new Store(root);
  await reader.workspaceView(id, undefined, {});
  await writeFile(file, "[]");
  await waitForHistorySummary(dir);
  assert.ok(!(await readdir(records)).includes(".legacy-summary"));
  assert.deepEqual((await reader.get(id)).history, []);
  await writeFile(file, JSON.stringify(data));
  await writeFile(path.join(records, data.records[0] + ".json"), "broken");
  await new Store(root).workspaceView(id, undefined, {});
  await waitForHistorySummary(dir);
  assert.ok(!(await readdir(records)).includes(".legacy-summary"));
  await assert.rejects(new Store(root).get(id), /已损坏/);
});

async function delayedHistory(t) {
  const { waitForHistorySummary } = await import("../src/request-records.mjs");
  const { root, store, id, dir, file, records, manifest } = await fixture(t);
  const project = await store.get(id);
  project.history = Array.from({ length: 16 }, (_, i) => ({
    id: "old-" + i,
    response: { status: 200 },
  }));
  await writeProject(dir, project);
  const legacy = await manifest();
  delete legacy.summaries;
  await writeFile(file, JSON.stringify(legacy));
  const frame = Promise.withResolvers();
  const waiting = Promise.withResolvers();
  const reader = new Store(root);
  const pending = {
    firstWorkspaceFrame: {
      then(resolve) {
        waiting.resolve();
        frame.promise.then(resolve);
      },
    },
  };
  const view = await reader.workspaceView(id, undefined, pending);
  assert.deepEqual(view.history, []);
  const built = waitForHistorySummary(dir);
  t.after(() => frame.resolve());
  await waiting.promise;
  assert.ok(!(await readdir(records)).includes(".legacy-summary"));
  return { reader, id, frame, built, records };
}
test("a long legacy scan starts after the first frame and publishes a complete projection", async (t) => {
  const { reader, id, frame, built, records } = await delayedHistory(t);
  frame.resolve();
  await built;
  const index = JSON.parse(
    await readFile(path.join(records, ".legacy-summary"), "utf8"),
  );
  assert.equal(index.rows.length, 16);
  assert.equal((await reader.workspaceView(id)).history[15].id, "old-15");
});
test("opening Recent releases a queued history scan before the window signal", async (t) => {
  const { reader, id, built } = await delayedHistory(t);
  const view = await reader.workspaceView(id);
  assert.equal(view.history.length, 16);
  assert.equal(view.history[0].response.status, 200);
  await built;
});
test("a replacement history cancels publication even while waiting for a frame", async (t) => {
  const { reader, id, built, records, frame } = await delayedHistory(t);
  await reader.append(id, "history", { id: "new" }, 3);
  await built;
  frame.resolve();
  assert.ok(!(await readdir(records)).includes(".legacy-summary"));
  assert.deepEqual(
    (await reader.get(id)).history.map((row) => row.id),
    ["new", "old-0", "old-1"],
  );
});
