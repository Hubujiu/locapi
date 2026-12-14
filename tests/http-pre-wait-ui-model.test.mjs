import assert from "node:assert/strict";
import test from "node:test";
import { addHTTPPreWait } from "../src/shared/http-pre-wait-model.js";
import { createHTTPPreWaitDrafts } from "../src/shared/http-pre-wait-model.js";
import { supportsHTTPPreWait } from "../src/shared/http-pre-wait-model.js";

const fixture = () => ({ before: [] });

test("post wait edits and budget checks are independent from pre waits", () => {
  const r = fixture();
  addHTTPPreWait(r);
  const op = { type: "project-wait", enabled: true, milliseconds: 10 };
  r.after = [op, { ...op }];
  const drafts = createHTTPPreWaitDrafts();
  assert.equal(drafts.edit(r, op, "10000"), false);
  assert.equal(drafts.pending([r]), true);
  assert.equal(op.milliseconds, 10);
  assert.equal(drafts.edit(r, op, "9990"), true);
  assert.equal(drafts.pending([r]), false);
  assert.equal(r.before[0].milliseconds, 1000);
});

test("invalid lexical draft never overwrites canonical data, remains linked across reorder, and can clear", () => {
  const r = fixture(),
    other = fixture();
  addHTTPPreWait(r);
  addHTTPPreWait(r);
  const [wait, second] = r.before;
  const drafts = createHTTPPreWaitDrafts();
  assert.equal(drafts.edit(r, wait, "1250"), true);
  for (const raw of ["1.5", "1e3", "-1", "10001", " 1", ""]) {
    assert.equal(drafts.edit(r, wait, raw), false);
    assert.equal(drafts.read(wait).raw, raw);
    assert.equal(drafts.pending([r]), true);
    assert.equal(drafts.pending([other]), false);
    assert.equal(wait.milliseconds, 1250);
  }
  r.before.reverse();
  assert.equal(drafts.pending([r]), true);
  assert.equal(drafts.clear(wait), true);
  assert.equal(drafts.pending([r]), false);
  assert.equal(drafts.edit(r, wait, "9500"), false);
  assert.match(drafts.read(wait).message, /累计/);
  drafts.toggle(r, wait, false);
  assert.equal(drafts.edit(r, wait, "9500"), true);
  assert.equal(wait.milliseconds, 9500);
  assert.equal(wait.enabled, false);
  assert.throws(() => drafts.toggle(r, wait, true), /累计/);
  assert.equal(wait.enabled, false);
  assert.equal(second.enabled, true);
});

test("native/imported, GraphQL and SDK requests never acquire an ordinary wait", () => {
  for (const policy of [
    { nativeTasks: {} },
    { importedNativeTaskSource: {} },
    { importedScriptTasks: [] },
    { nativeInheritance: {} },
    { graphqlVariableTemplate: "" },
    { graphqlEditorVersion: 1 },
    { scriptURLMode: "sdk" },
    { headers: [{ dynamic: { source: "apipost-header-function" } }] },
  ]) {
    const r = { ...fixture(), ...policy };
    assert.equal(supportsHTTPPreWait(r), false);
    assert.throws(() => addHTTPPreWait(r), /不支持普通前置等待/);
    assert.deepEqual(r.before, []);
  }
});

test("ordinary draft addition is genuine, exact and bounded", () => {
  const r = fixture();
  assert.equal(addHTTPPreWait(r), 0);
  assert.deepEqual(r.before, [
    { type: "wait", waitVersion: 1, milliseconds: 1000, enabled: true },
  ]);
  r.before[0].milliseconds = 10000;
  assert.throws(() => addHTTPPreWait(r), /累计/);
  assert.equal(r.before.length, 1);
});
