import test from "node:test";
import assert from "node:assert/strict";
import * as model from "../src/shared/scoped-export-model.js";

const projectFixture = () => ({
  id: "p",
  name: "Source",
  configRevision: 1,
  requests: [
    { id: "a", name: "Selected", folder: "root/child" },
    { id: "b", name: "Unselected" },
  ],
});
function receipt(input, project) {
  return {
    projectId: project.id,
    format: input.format,
    configRevision: project.configRevision,
    documentBytes: 2,
    options: { modelNameMode: "namespaced", databaseMode: null },
    scope: {
      digest: "a".repeat(64),
      requested: input.selection.resources,
      included: [
        ...input.selection.resources,
        { kind: "globals", id: "configuration" },
      ],
      dependencies: [{ kind: "globals", id: "configuration" }],
      omitted: ["history", "plans"],
    },
    warnings: ["Exact server warning <static credentials>"],
  };
}
test("resource inventory has inferred ancestor folders, live models and indivisible bundles, never credential values", () => {
  const project = {
    ...projectFixture(),
    requests: [...projectFixture().requests, { id: "dead", deletedAt: "now" }],
    dictionary: [{ id: "model", name: "Model" }],
    openapiComponents: { schemas: { extra: {} } },
    postmanCollections: { items: [] },
    settings: {
      grpcDefinitions: [{ id: "g", secret: "SECRET" }],
      password: "SECRET",
    },
  };
  const resources = model.scopedExportResources(project);
  assert(resources.some((r) => r.kind === "folder" && r.id === "root"));
  assert(resources.some((r) => r.kind === "model" && r.id === "extra"));
  assert(resources.some((r) => r.kind === "collection-bundle"));
  assert(!resources.some((r) => r.id === "dead"));
  assert(!JSON.stringify(resources).includes("SECRET"));
});
test("malformed preview / changed document or warnings fail closed", () => {
  const input = {
    format: "apipost",
    selection: { resources: [{ kind: "api", id: "a" }] },
  };
  const project = projectFixture(),
    p = receipt(input, project);
  model.assertScopedExportPreview(p, input, project);
  for (const patch of [
    { projectId: "wrong" },
    { configRevision: 2 },
    { document: {} },
    { warnings: [] },
    { scope: { ...p.scope, dependencies: [] } },
  ])
    assert.throws(() =>
      model.assertScopedExportPreview({ ...p, ...patch }, input, project),
    );
  for (const patch of [
    { document: { extra: "data" } },
    { warnings: ["changed"] },
    { scope: { ...p.scope, digest: "b".repeat(64) } },
  ])
    assert.throws(() =>
      model.assertScopedExportResult({ ...p, document: {}, ...patch }, p),
    );
});
test("Postman omissions stay explicit and invalid format options reject", () => {
  const project = projectFixture();
  const input = {
    format: "postman-collection-v2.1",
    selection: { resources: [{ kind: "api", id: "a" }] },
  };
  const p = {
    ...receipt(input, project),
    omittedConfiguration: {
      environments: [{ kind: "environment", id: "env" }],
      globalVariables: true,
      independentlyReplayable: false,
    },
  };
  model.assertScopedExportPreview(p, input, project);
  for (const patch of [
    { options: null },
    { options: { modelNameMode: "preserve", databaseMode: null } },
    {
      omittedConfiguration: {
        ...p.omittedConfiguration,
        independentlyReplayable: true,
      },
    },
    {
      omittedConfiguration: {
        ...p.omittedConfiguration,
        environments: [{ kind: "api", id: "env" }],
      },
    },
  ])
    assert.throws(() =>
      model.assertScopedExportPreview({ ...p, ...patch }, input, project),
    );
});
test("deleted model is not resurrected in choices by its backing schema", () => {
  const resources = model.scopedExportResources({
    ...projectFixture(),
    dictionary: [{ id: "dead", deletedAt: "now" }],
    openapiComponents: { schemas: { dead: {} } },
  });
  assert(!resources.some((r) => r.kind === "model" && r.id === "dead"));
});
