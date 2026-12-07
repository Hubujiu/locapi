import test from "node:test";

import assert from "node:assert/strict";

import {
  createNativeRequestLifecycle,
  nativeRequestLifecycleOperation,
} from "../src/shared/native-request-lifecycle.js";
import {
  validateNativeInheritanceProject,
  editNativeInheritance,
  assertNativeInheritanceIdentity,
} from "../src/native-inheritance.mjs";
import { assertAPIResourceTrashIdentity } from "../src/api-resource-restore.mjs";
const layer = () => ({
  auth: { mode: "none" },
  headers: [],
  query: [],
  cookies: [],
  form: [],
});
function fixture() {
  const p = {
    id: "fixture",
    name: "synthetic",
    configRevision: 1,
    requests: [
      {
        id: "r1",
        name: "one",
        method: "GET",
        url: "http://127.0.0.1/never-called",
        folder: "Group",
        auth: { type: "none" },
        headers: [],
        query: [],
        cookies: [],
        form: [],
        nativeInheritance: {
          sourceProjectId: "source",
          sourceId: "api",
          authMode: "none",
        },
      },
    ],
    folders: ["Group"],
    settings: {
      nativeInheritance: {
        version: 1,
        sourceProjectId: "source",
        projectLayer: layer(),
        folders: [
          {
            sourceId: "folder",
            parentId: "0",
            name: "Group",
            path: "Group",
            layer: layer(),
          },
        ],
        bindings: [{ requestId: "r1", sourceId: "api", parentId: "folder" }],
      },
    },
    plans: [],
    cases: [],
    history: [],
    runs: [],
    documents: [],
    protocols: [],
  };
  validateNativeInheritanceProject(p);
  return p;
}
function harness(p = fixture()) {
  let disk = structuredClone(p);
  const state = {
    project: structuredClone(p),
    dirty: false,
    editVersion: 0,
    busy: false,
    saving: false,
  };
  const controller = createNativeRequestLifecycle(),
    calls = [],
    confirmations = [];
  const options = {
    requestId: "r1",
    restore: false,
    getState: () => state,
    collect() {},
    confirm(m) {
      confirmations.push(m);
      return true;
    },
    async save() {
      controller.assertCanSave(state.project.id);
      disk = structuredClone(state.project);
      disk.configRevision++;
      state.project = structuredClone(disk);
      state.dirty = false;
    },
    async post(path, method, input) {
      calls.push({ path, method, input });
      assert.equal(input.configRevision, disk.configRevision);
      const ctx = {
        deletedAt: "2026-11-12T00:00:00.000Z",
        batchId: "batch-one",
        nativeTrash: input.operation.type === "recycle-folder",
      };
      const next = editNativeInheritance(disk, input.operation, ctx);
      assertNativeInheritanceIdentity(disk, next, input.operation, ctx);
      assertAPIResourceTrashIdentity(disk, next);
      next.configRevision++;
      disk = next;
      return structuredClone(next);
    },
    apply(next) {
      state.project = next;
      state.dirty = false;
    },
  };
  return {
    state,
    controller,
    options,
    calls,
    confirmations,
    get disk() {
      return disk;
    },
    run(restore = false) {
      return controller.run({ ...options, restore });
    },
  };
}
test("native delete/restore uses explicit revisioned commands; no optimistic mutation", async () => {
  const h = harness();
  assert.equal(await h.run(), true);
  assert(h.state.project.requests[0].deletedAt);
  assert.equal(h.calls[0].input.configRevision, 1);
  assert.deepEqual(h.calls[0].input.operation, {
    type: "recycle-requests",
    requestIds: ["r1"],
  });
  assert.equal(await h.run(true), true);
  assert.equal(h.state.project.requests[0].deletedAt, undefined);
  assert.equal(h.calls[1].input.configRevision, 2);
});
test("dirty draft saved first and command uses returned revision without losing values", async () => {
  const h = harness();
  h.state.project.requests[0].name = "unsaved";
  h.state.dirty = true;
  await h.run();
  assert.equal(h.disk.requests[0].name, "unsaved");
  assert.equal(h.calls[0].input.configRevision, 2);
  assert.equal(h.confirmations.length, 2);
});
test("declining lifecycle or draft save makes no command and preserves draft", async () => {
  for (const declineAt of [1, 2]) {
    const h = harness();
    h.state.dirty = true;
    h.state.project.requests[0].name = "draft";
    let n = 0;
    h.options.confirm = () => ++n !== declineAt;
    assert.equal(await h.run(), false);
    assert.equal(h.calls.length, 0);
    assert.equal(h.state.project.requests[0].name, "draft");
    assert.equal(h.state.dirty, true);
  }
});
test("save failure or new edits during save prevent lifecycle command", async () => {
  for (const failure of [true, false]) {
    const h = harness();
    h.state.dirty = true;
    h.options.save = async () => {
      if (failure) throw Error("disk write failed");
      h.state.editVersion++;
      h.state.dirty = true;
    };
    await assert.rejects(h.run());
    assert.equal(h.calls.length, 0);
    assert.equal(h.state.dirty, true);
  }
});
test("revision conflict/lost response require explicit reload and block later ordinary save", async () => {
  for (const message of ["项目已有其他修改，请重新加载", "connection lost"]) {
    const h = harness();
    const before = structuredClone(h.state.project);
    h.options.post = async () => {
      throw Error(message);
    };
    await assert.rejects(h.run(), /未确认/);
    assert.deepEqual(h.state.project, before);
    assert.throws(() => h.controller.assertCanSave("fixture"), /重新加载/);
    await assert.rejects(h.run(), /重新加载/);
    h.controller.acknowledgeReload("fixture", h.controller.reloadCheckpoint());
    assert.doesNotThrow(() => h.controller.assertCanSave("fixture"));
  }
});
test("pending double click and ordinary save blocked; late draft kept and future save blocked", async () => {
  const h = harness();
  let release;
  const original = h.options.post;
  h.options.post = async (...args) => {
    await new Promise((r) => (release = r));
    return original(...args);
  };
  const first = h.run();
  await assert.rejects(h.run(), /尚未完成/);
  assert.throws(() => h.controller.assertCanSave("fixture"), /尚未完成/);
  h.state.project.requests[0].name = "newer";
  h.state.dirty = true;
  h.state.editVersion++;
  release();
  await assert.rejects(first, /服务器已完成/);
  assert(h.disk.requests[0].deletedAt);
  assert.equal(h.state.project.requests[0].deletedAt, undefined);
  assert.equal(h.state.project.requests[0].name, "newer");
  assert.throws(() => h.controller.assertCanSave("fixture"), /重新加载/);
  assert.equal(h.calls.length, 1);
});
test("success arriving after project switch preserves other project and blocks source save", async () => {
  const h = harness();
  let release;
  const original = h.options.post;
  h.options.post = async (...args) => {
    await new Promise((r) => (release = r));
    return original(...args);
  };
  const first = h.run();
  h.state.project = { ...fixture(), id: "other" };
  release();
  await assert.rejects(first, /服务器已完成/);
  assert.equal(h.state.project.id, "other");
  assert.throws(() => h.controller.assertCanSave("fixture"), /重新加载/);
  assert.doesNotThrow(() => h.controller.assertCanSave("other"));
});
test("recycled folder member restores entire confirmed batch, never single request", async () => {
  const p = fixture();
  p.requests.push({
    ...structuredClone(p.requests[0]),
    id: "r2",
    nativeInheritance: {
      sourceProjectId: "source",
      sourceId: "api2",
      authMode: "none",
    },
  });
  p.settings.nativeInheritance.bindings.push({
    requestId: "r2",
    sourceId: "api2",
    parentId: "folder",
  });
  validateNativeInheritanceProject(p);
  const op = { type: "recycle-folder", sourceId: "folder" },
    ctx = {
      deletedAt: "2026-11-12T00:00:00.000Z",
      batchId: "batch-one",
      nativeTrash: true,
    };
  const recycled = editNativeInheritance(p, op, ctx);
  assertNativeInheritanceIdentity(p, recycled, op, ctx);
  assertAPIResourceTrashIdentity(p, recycled);
  const intent = nativeRequestLifecycleOperation(recycled, "r1", true);
  assert.deepEqual(intent.operation, {
    type: "restore-folder",
    batchId: "batch-one",
  });
  assert.match(intent.confirmation, /Group/);
  assert.match(intent.confirmation, /2 个接口/);
  const canceled = harness(recycled);
  canceled.options.confirm = () => false;
  await canceled.run(true);
  assert.equal(canceled.calls.length, 0);
  const h = harness(recycled);
  await h.run(true);
  assert(h.state.project.requests.every((r) => !r.deletedAt));
  assert.deepEqual(h.state.project.folders, ["Group"]);
  assert.deepEqual(h.calls[0].input.operation, intent.operation);
});
test("backend plain-save protection remains intact for the original GUI mutations", () => {
  const p = fixture(),
    changed = structuredClone(p);
  changed.requests[0].deletedAt = "2026-11-12T00:00:00.000Z";
  assert.throws(
    () => assertNativeInheritanceIdentity(p, changed),
    /普通保存不能切换回收状态/,
  );
  const op = { type: "recycle-requests", requestIds: ["r1"] },
    ctx = { deletedAt: changed.requests[0].deletedAt };
  const archived = editNativeInheritance(p, op, ctx),
    restored = structuredClone(archived);
  delete restored.requests[0].deletedAt;
  assert.throws(
    () => assertNativeInheritanceIdentity(archived, restored),
    /普通保存不能切换回收状态/,
  );
});

test("native-trash single-request history is retained when restoring through explicit graph action", async () => {
  const p = fixture(),
    op = { type: "recycle-requests", requestIds: ["r1"] },
    ctx = {
      deletedAt: "2026-11-12T00:00:00.000Z",
      nativeTrash: true,
      batchId: "native-batch",
    };
  const archived = editNativeInheritance(p, op, ctx);
  assertAPIResourceTrashIdentity(p, archived);
  const h = harness(archived),
    history = structuredClone(archived.apiResourceTrash);
  await h.run(true);
  assert.deepEqual(h.state.project.apiResourceTrash, history);
  assert.equal(h.state.project.requests[0].deletedAt, undefined);
});
