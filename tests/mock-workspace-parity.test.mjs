import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createApp } from "../src/server.mjs";
import { previewWorkspaceMock } from "../src/mock-workspace-runtime.mjs";
import {
  compileMockRules,
  mockConditionPath,
} from "../src/shared/mock-workspace-model.js";
import { workspaceMockURL } from "../src/shared/mock-target.js";
import { prepareDesignExampleBody } from "../src/shared/design-response-model.js";
import {
  appendResponseExamples,
  importResponseExamples,
} from "../src/openapi-response-examples.mjs";

test("Base64 response examples preserve wire bytes through Mock and OpenAPI", async (t) => {
  const media = "application/octet-stream";
  const definition = {
    status: "201",
    description: "Binary sample",
    content: { [media]: {} },
  };
  const body = "AP9BCg==";
  for (const malformed of ["AP9BCg", "AP9BCg= ", "AP9BCh==", "===="])
    assert.throws(
      () =>
        prepareDesignExampleBody(
          definition,
          media,
          false,
          undefined,
          malformed,
        ),
      /Base64/,
    );
  const example = prepareDesignExampleBody(
    definition,
    media,
    false,
    undefined,
    body,
  );
  const annotation = {
    201: { description: definition.description, content: { [media]: {} } },
  };
  appendResponseExamples(annotation, [example]);
  const imported = importResponseExamples(annotation).examples[0];
  assert.equal(imported.bodyEncoding, "base64");
  assert.equal(imported.body, body);

  const root = await mkdtemp(join(tmpdir(), "workbench-binary-example-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const project = await app.store.create("Binary response audit");
  project.settings.mockWorkspace = {
    includeId: true,
    priority: "example",
    status: "expected",
    engine: "mockjs",
  };
  project.requests = [
    {
      id: "binary",
      name: "Binary",
      method: "GET",
      url: "https://example.test/binary",
      responses: [definition],
      examples: [
        example,
        { name: "Legacy text", status: 202, headers: example.headers, body },
        { ...example, status: 204 },
      ],
      mockConfig: {
        enabled: true,
        address: "inherit",
        ipRestricted: false,
        addresses: [],
        rules: [],
        fallback: { kind: "definition", status: "201", media },
      },
    },
  ];
  const saved = await app.store.save(project);
  const url = workspaceMockURL(app.url, saved, saved.requests[0]);
  const at = (index) => {
    const target = new URL(url);
    target.searchParams.set("example", String(index));
    return target;
  };
  for (const target of [url, at(0)]) {
    const response = await fetch(target);
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("content-type"), media);
    assert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      Buffer.from([0, 255, 65, 10]),
    );
  }
  const legacy = await fetch(at(1));
  assert.equal(await legacy.text(), body);
  const noContent = await fetch(at(2));
  assert.equal(noContent.status, 204);
  assert.equal((await noContent.arrayBuffer()).byteLength, 0);
  const unlinked = {
    kind: "custom",
    name: "Binary",
    status: 201,
    media,
    body,
    bodyEncoding: "base64",
  };
  saved.requests[0].mockConfig.fallback = unlinked;
  await app.store.save(saved);
  const detached = await fetch(url);
  assert.equal(detached.status, 201);
  assert.equal(detached.headers.get("content-type"), media);
  assert.deepEqual(
    Buffer.from(await detached.arrayBuffer()),
    Buffer.from([0, 255, 65, 10]),
  );
});

test("Mock field controls apply literal rules, saved model references and project functions", async () => {
  const project = {
    dictionary: [
      {
        id: "account",
        schema: { type: "object", properties: { enabled: { const: true } } },
      },
    ],
    settings: {
      functions: [
        { name: "double", kind: "transform", body: "return text * 2;" },
      ],
    },
  };
  const response = {
    kind: "custom",
    name: "结果",
    status: 200,
    media: "application/json",
    schema: {
      type: "object",
      properties: {
        count: { type: ["integer", "null"], example: 1, "x-schema-mock": "9" },
        computed: {
          type: "integer",
          "x-local-mock-function": { name: "double", value: 4 },
        },
        user: { $ref: "#/components/schemas/account" },
      },
    },
  };
  const result = await previewWorkspaceMock(
    project,
    { responses: [], examples: [] },
    response,
  );
  assert.deepEqual(JSON.parse(result.body), {
    count: 9,
    computed: 8,
    user: { enabled: true },
  });
});

test("saved Mock branches, previews, path routing and access settings use the same expectations", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "workbench-mock-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const project = await app.store.create("Mock workspace");
  project.settings.mockWorkspace = {
    includeId: false,
    priority: "schema",
    status: "expected",
    engine: "mockjs",
  };
  const reference = {
    kind: "definition",
    status: "422",
    media: "application/json",
  };
  const request = {
    id: "mock-branch",
    name: "lookup",
    method: "POST",
    url: "https://example.test/用户/{id}",
    examples: [
      {
        name: "sample",
        status: 422,
        headers: { "content-type": "application/json" },
        body: '{"source":"example"}',
      },
    ],
    responses: [
      {
        status: "422",
        description: "Rejected",
        content: {
          "application/json": { schema: { const: { source: "schema" } } },
        },
      },
    ],
    mockConfig: {
      enabled: true,
      address: "inherit",
      ipRestricted: true,
      addresses: ["127.0.0.1"],
      rules: compileMockRules([
        {
          id: "empty",
          name: "未填写条件的分支",
          enabled: true,
          conditions: [],
          response: {
            kind: "custom",
            name: "未匹配",
            status: 418,
            media: "text/plain",
            body: "unexpected",
          },
        },
        {
          id: "initial",
          name: "reject",
          enabled: true,
          conditions: [
            {
              group: "headers",
              name: "X-Trace",
              op: "includes",
              value: "test",
            },
            { group: "body", name: "user.count", op: "gte", value: "4" },
            {
              path: mockConditionPath("query", "access.level"),
              op: "exist",
              value: null,
            },
          ],
          response: reference,
        },
      ]),
      fallback: {
        kind: "custom",
        name: "Default",
        status: 201,
        media: "text/plain",
        headers: { "X-Mock": "fallback" },
        body: "local",
        delayMs: 1,
      },
    },
  };
  project.requests = [request];
  let saved = await app.store.save(project);
  const url = workspaceMockURL(app.url, saved, saved.requests[0]).replace(
    /(?:%7B|\{)id(?:%7D|\})/i,
    "123",
  );
  const send = (query = "", count = 4) =>
    fetch(url + query, {
      method: "POST",
      headers: { "content-type": "application/json", "x-trace": "test-1" },
      body: JSON.stringify({ user: { count } }),
    });
  let response = await send("?access.level=1");
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), { source: "schema" });
  response = await send("?access.level=1", 3);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("x-mock"), "fallback");
  assert.equal(await response.text(), "local");
  assert.equal((await fetch(url)).status, 404);

  const token = new URLSearchParams(new URL(app.launchUrl).hash.slice(1)).get(
    "token",
  );
  const preview = await fetch(
    app.url + "/api/projects/" + project.id + "/mock-preview",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-local-token": token },
      body: JSON.stringify({ request, response: reference }),
    },
  );
  assert.equal(preview.status, 200);
  assert.deepEqual(JSON.parse((await preview.json()).body), {
    source: "schema",
  });

  saved.settings.mockWorkspace = {
    ...saved.settings.mockWorkspace,
    priority: "example",
    status: "fixed",
  };
  saved = await app.store.save(saved);
  response = await send("?access.level=1");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { source: "example" });
  saved.requests[0].mockConfig.addresses = ["192.0.2.1"];
  saved = await app.store.save(saved);
  assert.equal((await send()).status, 403);
  saved.requests[0].mockConfig.enabled = false;
  await app.store.save(saved);
  assert.equal((await send()).status, 404);
});
