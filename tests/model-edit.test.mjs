import test from "node:test";
import assert from "node:assert/strict";
import { saveModel } from "../src/shared/model-edit.js";
import {
  componentSchemaReference,
  editSchemaReference,
} from "../src/shared/schema-edit-model.js";
import { sampleProjectSchema } from "../src/mock-fields.mjs";

test("request references resolve project models created outside an OpenAPI import", () => {
  const project = { dictionary: [] };
  const model = saveModel(
    project,
    undefined,
    {
      name: "Envelope",
      schema: { type: "object", properties: { auditId: { const: "local" } } },
    },
    "audit/model~1%",
  );
  const ref = componentSchemaReference(model.id);
  const original = { description: "Request envelope" };
  assert.throws(() => editSchemaReference(original, [], ref), /引用目标不存在/);
  const linked = editSchemaReference(original, [], ref, {
    [model.id]: model.schema,
  });
  assert.deepEqual(linked, { ...original, $ref: ref });
  assert.deepEqual(sampleProjectSchema(project, linked), { auditId: "local" });
  saveModel(
    project,
    0,
    { name: "Renamed", schema: { const: "updated" } },
    "unused",
  );
  assert.equal(sampleProjectSchema(project, linked), "updated");
  assert.throws(
    () => sampleProjectSchema({ dictionary: [] }, linked),
    /引用不存在/,
  );
});

test("editing an imported model preserves its identity and folder and updates its linked component", () => {
  const p = {
    modelFolders: [{ id: "f", name: "Group" }],
    dictionary: [
      {
        id: "model-x",
        name: "Old",
        folderId: "f",
        sort: 7,
        schema: { const: 1 },
      },
    ],
    openapiComponents: {
      schemas: { "model-x": { const: 1 }, other: { const: 3 } },
    },
  };
  const old = structuredClone(p);
  saveModel(p, 0, { name: "New", schema: { const: 2 } }, "must-not-replace-id");
  assert.equal(p.dictionary[0].id, "model-x");
  assert.equal(p.dictionary[0].folderId, "f");
  assert.equal(p.dictionary[0].sort, 7);
  assert.equal(
    sampleProjectSchema(p, { $ref: "#/components/schemas/model-x" }),
    2,
  );
  assert.deepEqual(
    p.openapiComponents.schemas.other,
    old.openapiComponents.schemas.other,
  );
  assert.equal(old.dictionary[0].schema.const, 1);
});

test("a model alias is optional metadata and does not change the model identity", () => {
  const project = { dictionary: [] };
  const created = saveModel(
    project,
    undefined,
    {
      name: "Envelope",
      alias: "  Routing Alias  ",
      schema: {},
    },
    "model",
  );
  assert.equal(created.alias, "Routing Alias");
  const edited = saveModel(
    project,
    0,
    { name: "Renamed", schema: {} },
    "unused",
  );
  assert.equal(edited.alias, "Routing Alias");
  assert.equal(edited.id, "model");
  assert.equal(
    saveModel(project, 0, { name: "Renamed", alias: " ", schema: {} }, "unused")
      .alias,
    undefined,
  );
  assert.throws(
    () =>
      saveModel(
        project,
        0,
        { name: "Renamed", alias: "a".repeat(201), schema: {} },
        "unused",
      ),
    /模型别名/,
  );
});
test("invalid model edits are atomic and new models can explicitly select a valid folder", () => {
  const p = { modelFolders: [{ id: "f", name: "Group" }], dictionary: [] };
  for (const input of [
    { name: "", schema: {} },
    { name: "New", schema: [] },
    { name: "New", schema: {}, folderId: "missing" },
  ]) {
    const before = structuredClone(p);
    assert.throws(() => saveModel(p, undefined, input, "new-id"));
    assert.deepEqual(p, before);
  }
  saveModel(
    p,
    undefined,
    { name: "New", schema: false, folderId: "f" },
    "new-id",
  );
  assert.equal(p.dictionary[0].folderId, "f");
  assert.equal(p.dictionary[0].schema, false);
});

test("duplicate model names are rejected atomically while editing the same model remains valid", () => {
  const project = {
    dictionary: [
      { id: "first", name: "Example", schema: {} },
      { id: "second", name: "Other", schema: {} },
    ],
  };
  const before = structuredClone(project);
  assert.throws(
    () =>
      saveModel(project, undefined, { name: " Example ", schema: {} }, "new"),
    /名称重复/,
  );
  assert.throws(
    () => saveModel(project, 1, { name: "Example", schema: {} }, "unused"),
    /名称重复/,
  );
  assert.deepEqual(project, before);
  saveModel(
    project,
    0,
    { name: "Example", schema: { type: "string" } },
    "unused",
  );
  assert.equal(project.dictionary[0].id, "first");
});

test("name, identifier and UTF-8 schema limits reject without changing either collection", () => {
  const project = {
    dictionary: [{ id: "taken", name: "Existing", schema: { const: 4 } }],
    openapiComponents: { schemas: { taken: { const: 4 } } },
  };
  const maxBytes = 1024 * 1024;
  const emptyBytes = Buffer.byteLength(JSON.stringify({ const: "" }));
  const exact = { const: "é".repeat(Math.floor((maxBytes - emptyBytes) / 2)) };
  exact.const += "x".repeat(
    maxBytes - Buffer.byteLength(JSON.stringify(exact)),
  );
  const before = structuredClone(project);
  for (const [index, name, schema, id, message] of [
    [0, "a".repeat(501), {}, "unused", /名称/],
    [0, "Existing", { const: exact.const + "a" }, "unused", /1MiB/],
    [undefined, "New", {}, "taken", /ID重复/],
    [undefined, "New", {}, "", /ID无效/],
    [undefined, "New", {}, "a".repeat(201), /ID无效/],
  ]) {
    assert.throws(
      () => saveModel(project, index, { name, schema }, id),
      message,
    );
    assert.deepEqual(project, before);
  }
  saveModel(project, 0, { name: "a".repeat(500), schema: exact }, "unused");
  assert.equal(
    Buffer.byteLength(JSON.stringify(project.dictionary[0].schema)),
    maxBytes,
  );
  assert.deepEqual(project.openapiComponents.schemas.taken, exact);
});

test("editing keeps caller, dictionary and linked component schema trees independent", () => {
  const project = {
    dictionary: [
      { id: "linked", name: "Linked", schema: {} },
      { name: "Legacy", schema: {} },
    ],
    openapiComponents: { schemas: { linked: {} } },
  };
  const schema = { properties: { field: { type: "number" } } };
  saveModel(project, 0, { name: "Linked", schema }, "unused");
  schema.properties.field.type = "string";
  assert.equal(project.dictionary[0].schema.properties.field.type, "number");
  project.dictionary[0].schema.properties.field.type = "boolean";
  assert.equal(
    project.openapiComponents.schemas.linked.properties.field.type,
    "number",
  );
  saveModel(project, 1, { name: "Legacy", schema: true }, "assigned");
  assert.equal(project.dictionary[1].id, "assigned");
  assert.deepEqual(Object.keys(project.openapiComponents.schemas), ["linked"]);
});

test("restoring older duplicate model names preserves both identities and editing another model leaves them intact", async () => {
  const { restoreProject } = await import("../src/core.mjs");
  const dictionary = [
    { id: "a", name: "Imported", schema: { const: 1 } },
    { id: "b", name: "Imported", schema: { const: 2 } },
  ];
  const project = restoreProject({
    name: "Legacy",
    version: 1,
    requests: [],
    environments: [],
    dictionary,
  });
  assert.deepEqual(project.dictionary, dictionary);
  saveModel(project, undefined, { name: "New", schema: {} }, "c");
  assert.deepEqual(project.dictionary.slice(0, 2), dictionary);
});
