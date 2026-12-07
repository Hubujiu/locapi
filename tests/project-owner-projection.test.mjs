import test from "node:test";
import assert from "node:assert/strict";

import { projectOwnerResponse } from "../src/project-owner-projection.mjs";

test("owner project views omit only server-owned history, preserving edits and nested literal data", () => {
  const project = {
    id: "project",
    configRevision: 7,
    requests: [{ id: "api", body: { requestDefinitionHistory: "literal" } }],
    settings: { modified: true },
    requestDefinitionHistory: {
      version: 1,
      entries: [{ private: "old credential" }],
    },
  };
  const before = structuredClone(project);
  const view = projectOwnerResponse(project);
  assert.deepEqual(view, {
    id: "project",
    configRevision: 7,
    requests: project.requests,
    settings: project.settings,
  });
  assert.deepEqual(project, before);
  assert.equal(view.requests, project.requests);
  const wrapped = {
    result: { requestDefinitionHistory: "response literal" },
    project,
    other: true,
  };
  assert.deepEqual(projectOwnerResponse(wrapped), {
    ...wrapped,
    project: view,
  });
  assert.equal(wrapped.project, project);
  for (const value of [
    undefined,
    null,
    "text",
    [],
    { requests: [] },
    { requestDefinitionHistory: "schema literal" },
  ])
    assert.equal(projectOwnerResponse(value), value);
});
