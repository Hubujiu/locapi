import { expect, test } from "nsh/test";
import { createCaseActions } from "../case-actions";
import type { RecordData, Workspace } from "../workspace";

function cell<T>(initial: T) {
  let value = initial;
  return Object.assign(() => value, {
    set(next: T) {
      value = next;
    },
  });
}

function deferred() {
  let finish!: () => void;
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

function session(hasDraft: boolean) {
  const item = {
    id: "case",
    name: "Saved case",
    sourceRequestId: "request",
    request: { url: "http://127.0.0.1/fixture", method: "POST" },
    functions: [],
  };
  const holdSave = deferred();
  const holdExecution = deferred();
  const calls: Array<{ path: string; method: string; body: RecordData }> = [];
  let saves = 0;
  let saving = false;
  let dirty = hasDraft;
  const workspace = {
    project: () => ({ id: "project", cases: [item] }),
    projectPath: () => "/projects/project",
    caseSession: () => ({
      evidence: cell<RecordData>({}),
      batch: cell<RecordData | null>(null),
      reportVersion: cell(0),
    }),
    running: cell(""),
    caseRun: cell<unknown>(null),
    lifecycle: () => false,
    environment: () => "fixture",
    checkDraft() {},
    saving: () => saving,
    dirty: () => dirty,
    async save() {
      saves++;
      saving = true;
      await holdSave.promise;
      dirty = false;
      saving = false;
    },
    async api(path: string, method: string, body: RecordData) {
      calls.push({ path, method, body });
      await holdExecution.promise;
      return { status: 200, outcome: "passed" };
    },
    async refreshCaseRun() {},
  };
  return {
    actions: createCaseActions(
      workspace as unknown as Workspace,
      "project",
      item.sourceRequestId,
      () => true,
    ),
    calls,
    holdSave,
    holdExecution,
    saves: () => saves,
  };
}

test("duplicate single-case clicks during a pending draft save send once", async () => {
  const h = session(true);
  const first = h.actions.run(["case"], true);
  const second = h.actions.run(["case"], true).catch((error: Error) => error);
  expect(h.saves()).toBe(1);
  expect(h.calls).toEqual([]);
  h.holdSave.finish();
  h.holdExecution.finish();
  await first;
  expect((await second) instanceof Error).toBe(true);
  expect(h.calls.map(({ path, method }) => [path, method])).toEqual([
    ["/projects/project/execute", "POST"],
    ["/projects/project/case-reports", "POST"],
  ]);
  expect(h.calls[0].body.request).toMatchObject({
    name: "Saved case",
    serviceSnapshot: true,
  });
  expect(h.calls[1].body).toMatchObject({
    source: "case-single",
    items: [{ caseId: "case", outcome: "passed", status: 200 }],
  });
});

test("single-case dispatch rechecks the shared gate after preflight", async () => {
  const h = session(false);
  const first = h.actions.run(["case"], true);
  const second = h.actions.run(["case"], true);
  await Promise.resolve();
  expect(h.calls).toHaveLength(1);
  h.holdExecution.finish();
  await Promise.all([first, second]);
  expect(h.calls.map(({ path }) => path)).toEqual([
    "/projects/project/execute",
    "/projects/project/case-reports",
  ]);
});
