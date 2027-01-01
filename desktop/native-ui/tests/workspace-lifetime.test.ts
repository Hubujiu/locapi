import { expect, test } from "nsh/test";
import { createWorkspaceLifetime } from "../workspace/lifetime";
import { createProjectCaches } from "../workspace/project-caches";

test("workspace switches invalidate outstanding receipts without affecting another window", () => {
  const first = createWorkspaceLifetime();
  const second = createWorkspaceLifetime();
  const initial = first.generation;
  const pending = first.beginProjectSwitch();
  expect(pending).toBe(initial + 1);
  expect(first.beginProjectSwitch()).toBe(pending + 1);
  expect(first.disposed).toBe(false);
  const last = first.generation;
  first.dispose();
  expect(first.disposed).toBe(true);
  expect(first.generation).toBe(last + 1);
  first.dispose();
  expect(first.generation).toBe(last + 1);
  expect(second.generation).toBe(0);
  expect(second.disposed).toBe(false);
});

test("workspace project reset clears shared draft references only in the owning window", () => {
  const a = createProjectCaches();
  const b = createProjectCaches();
  const selections = a.exampleSelections;
  selections.set("same", "first");
  b.exampleSelections.set("same", "second");
  a.inactiveAuth.set("same", new Map());
  a.scriptViews.set("same", { folded: true });
  a.unsentSections.set("same", "body");
  a.responseEncodings.set("same", "utf8");
  a.designResponseViews.set("same", {});
  a.loadDrafts.set("same", {});
  a.clearEditorDrafts();
  expect(a.exampleSelections === selections).toBe(true);
  expect(selections.size).toBe(0);
  expect(a.inactiveAuth.size).toBe(0);
  expect(a.scriptViews.size).toBe(0);
  expect(a.unsentSections.size).toBe(0);
  expect(a.responseEncodings.size).toBe(0);
  expect(a.designResponseViews.size).toBe(0);
  expect(a.loadDrafts.size).toBe(0);
  expect(b.exampleSelections.get("same")).toBe("second");
});
