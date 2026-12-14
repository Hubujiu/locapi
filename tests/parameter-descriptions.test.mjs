import test from "node:test";
import assert from "node:assert/strict";
import { importIntoProject } from "../src/core.mjs";
import { exportApipost } from "../src/apipost-export.mjs";
import { modernApipostFixture } from "./fixtures/apipost-modern.mjs";
test("modern description-only library imports without inventing parameter types or values", () => {
  const source = modernApipostFixture();
  source.global.describe_library = [
    {
      id: "description-id",
      project_id: "fixture",
      key: "account_id",
      description: "账户标识",
    },
  ];
  const p = {
    requests: [],
    folders: [],
    environments: [],
    servers: [],
    globalVariables: {},
    settings: { statuses: [] },
  };
  importIntoProject(p, source);
  assert.deepEqual(p.settings.parameterDescriptions, [
    {
      key: "account_id",
      description: "账户标识",
      apipostSource: { projectId: "fixture", id: "description-id" },
    },
  ]);
  assert.equal(p.parameterDictionary, undefined);
});

test("description import conflicts and unsupported metadata are atomic", () => {
  for (const rows of [
    [{ key: "id", description: "changed" }],
    [{ key: "x", description: "a", extra: 1 }],
    [{ key: "x", description: "a", project_id: "foreign" }],
    [
      { key: "x", description: "a" },
      { key: "x", description: "b" },
    ],
  ]) {
    const p = {
      requests: [],
      folders: [],
      environments: [],
      servers: [],
      globalVariables: {},
      settings: {
        statuses: [],
        parameterDescriptions: [{ key: "id", description: "original" }],
      },
    };
    const before = structuredClone(p),
      source = modernApipostFixture();
    source.global.describe_library = rows;
    assert.throws(() => importIntoProject(p, source));
    assert.deepEqual(p, before);
  }
});
test("desktop export defaults the relative request service and retains description metadata", () => {
  const source = modernApipostFixture();
  const request = source.apis.find((row) => row.target_type === "api");
  request.server_id = "0";
  const fields = {
    default_value: "7",
    field_type: "string",
    param_id: "parameter-1",
    remarks: "",
    schema: { default: "7", type: "string", enum: ["7", "8"], examples: ["7"] },
    tmp_type: "new",
    value: "7",
  };
  source.global.describe_library = [
    { id: "d1", key: "count", description: "Count", ...fields },
  ];
  const project = {
    id: "audit",
    name: "Audit",
    requests: [],
    folders: [],
    environments: [],
    servers: [],
    globalVariables: {},
    settings: { statuses: [] },
  };
  importIntoProject(project, source);
  assert.equal(project.requests[0].url, request.url);
  assert.equal(project.requests[0].serviceId, project.servers[0].id);
  assert.deepEqual(
    project.settings.parameterDescriptions[0].apipostSource.fields,
    fields,
  );
  const [exported] = exportApipost(project).global.describe_library;
  for (const [name, value] of Object.entries(fields))
    assert.deepEqual(exported[name], value);
});

test("description rows and rendered choices are bounded inert data", async () => {
  const {
    validateParameterDescriptions,
    parameterDescriptionsPanel,
    parameterDescriptionChoices,
  } = await import("../src/shared/parameter-descriptions.js");
  const { mergeApipostDescriptions } = await import(
    "../src/apipost-descriptions.mjs"
  );
  for (const rows of [
    Array(2),
    [{ key: "x", description: "a".repeat(8001) }],
    Array.from({ length: 2001 }, (_, i) => ({
      key: String(i),
      description: "",
    })),
    Array.from({ length: 150 }, (_, i) => ({
      key: String(i),
      description: "a".repeat(8000),
    })),
  ])
    assert.throws(() => validateParameterDescriptions(rows));
  let calls = 0;
  const rows = [];
  Object.defineProperty(rows, "0", {
    enumerable: true,
    get() {
      calls++;
      return { key: "x", description: "" };
    },
  });
  assert.throws(() => mergeApipostDescriptions(rows, [], "fixture"));
  assert.equal(calls, 0);
  const malicious = [
    { key: "<x>", description: "</option><script>bad()</script>" },
  ];
  assert.ok(
    !parameterDescriptionsPanel({
      settings: { parameterDescriptions: malicious },
    }).includes("<script>"),
  );
  assert.ok(!parameterDescriptionChoices(malicious, "x").includes("<script>"));
  assert.match(parameterDescriptionChoices(malicious, "x"), /&lt;script&gt;/);
});

test("HTTP import and local backup restore retain description-only library", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createApp } = await import("../src/server.mjs");
  const root = await mkdtemp(join(tmpdir(), "parameter-descriptions-"));
  let app = await createApp({ root, port: 0 });
  t.after(async () => {
    if (app.server.listening)
      await new Promise((resolve) => app.server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const call = async (url, method = "GET", body) => {
    const r = await fetch(app.url + url, {
      method,
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(r.ok, true, await r.clone().text());
    return r.json();
  };
  const p = await call("/api/projects", "POST", { name: "Descriptions" }),
    source = modernApipostFixture();
  source.global.describe_library = [
    { key: "account_id", description: "Account" },
    { key: "empty" },
  ];
  const imported = await call("/api/projects/" + p.id + "/import", "POST", {
    document: source,
  });
  await new Promise((resolve) => app.server.close(resolve));
  app = await createApp({ root, port: 0 });
  const backup = await call("/api/projects/" + p.id + "/export"),
    copy = await call("/api/restore", "POST", { document: backup });
  assert.notEqual(copy.id, p.id);
  assert.deepEqual(
    copy.settings.parameterDescriptions,
    imported.settings.parameterDescriptions,
  );
  assert.equal(copy.settings.parameterDescriptions[1].description, "");
  assert.deepEqual(
    (await call("/api/projects/" + p.id)).settings.parameterDescriptions,
    imported.settings.parameterDescriptions,
  );
});
