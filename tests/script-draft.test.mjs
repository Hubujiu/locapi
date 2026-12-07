import test from "node:test";
import assert from "node:assert/strict";
import {
  createScriptDraft,
  scriptDraftPatch,
} from "../src/shared/script-draft.js";

test("applying a draft produces an edit to just one stage; dismissal and no-op edits change nothing", () => {
  const project = { id: "project" };
  const request = {
    id: "request",
    beforeScript: "before",
    afterScript: "after",
  };
  const draft = createScriptDraft(project, request, "before");
  assert.equal(draft.text, "before");
  assert.equal(
    scriptDraftPatch(draft, project, request, "before", "before"),
    null,
  );
  const patch = scriptDraftPatch(
    draft,
    project,
    request,
    "before",
    "throw Error('inert')",
  );
  assert.deepEqual(patch, { beforeScript: "throw Error('inert')" });
  assert.deepEqual(request, {
    id: "request",
    beforeScript: "before",
    afterScript: "after",
  });
  assert.equal({ ...request, ...patch }.afterScript, "after");
});

test("a same-ID replacement, a different phase or modified original source cannot receive the draft", () => {
  const project = { id: "p" },
    request = { id: "r", beforeScript: "original" };
  const draft = createScriptDraft(project, request, "before");
  for (const [owner, target, phase] of [
    [{ ...project }, request, "before"],
    [project, { ...request }, "before"],
    [project, request, "after"],
  ])
    assert.throws(
      () => scriptDraftPatch(draft, owner, target, phase, "edit"),
      /已变更/,
    );
  request.beforeScript = "newer";
  assert.throws(
    () => scriptDraftPatch(draft, project, request, "before", "edit"),
    /已变更/,
  );
  assert.equal(request.beforeScript, "newer");
});

test("the draft supports an empty script, rejects invalid stages and rejects non-text inputs", () => {
  const project = {},
    request = {};
  assert.throws(() => createScriptDraft(project, request, "body"), /阶段/);
  const empty = createScriptDraft(project, request, "after");
  assert.equal(empty.text, "");
  assert.equal(scriptDraftPatch(empty, project, request, "after", ""), null);
  assert.throws(
    () => scriptDraftPatch(empty, project, request, "after", {}),
    /文本/,
  );
  const existing = { afterScript: "previous" };
  assert.deepEqual(
    scriptDraftPatch(
      createScriptDraft(project, existing, "after"),
      project,
      existing,
      "after",
      "",
    ),
    { afterScript: "" },
  );
});
