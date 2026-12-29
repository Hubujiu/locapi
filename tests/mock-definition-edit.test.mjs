import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMockConfig } from "../src/mock-config.mjs";
import { previewWorkspaceMock } from "../src/mock-workspace-runtime.mjs";
import { editLinkedMockDefinition } from "../src/shared/mock-definition-edit.js";

const json = "application/json";
const xml = "application/xml";
const html = "text/html";
const selection = { kind: "definition", status: "200", media: json };
const project = {
  settings: { mockWorkspace: { priority: "schema", status: "expected" } },
};
const draft = {
  name: "已创建",
  status: 201,
  media: xml,
  delayMs: 28,
  headers: { "X-Demo": { schema: { type: "string" }, example: "ok" } },
  body: "<ok/>",
};
const rule = (id, response) => ({
  id,
  enabled: true,
  name: id,
  conditions: [],
  response,
});
const fixture = () => ({
  responses: [
    {
      status: "200",
      description: "成功",
      content: {
        [json]: {
          schema: { type: "object", properties: {} },
          "x-origin": "kept",
        },
        [html]: { example: "<p>unchanged</p>" },
      },
    },
    { status: "400", description: "请求无效" },
  ],
  mockConfig: {
    enabled: true,
    ipRestricted: false,
    address: "path",
    addresses: [],
    fallback: { ...selection },
    rules: [
      rule("one", { ...selection }),
      rule("two", { ...selection, media: html }),
      rule("three", { kind: "auto" }),
    ],
  },
});

test("linked Mock edits move response and OpenAPI references together and keep sibling formats", async () => {
  const request = fixture();
  request.openapiExampleBindingsVersion = 1;
  const source = { status: "200", mediaType: json, name: "primary" };
  request.openapiExampleSources = [source];
  request.examples = [
    {
      name: "primary",
      openapiExampleSource: source,
      status: 200,
      headers: { "Content-Type": json },
      body: "{}",
    },
  ];
  const copy = structuredClone(request);
  const media = "application/vnd.demo+json";
  const patch = editLinkedMockDefinition(request, selection, {
    ...draft,
    media,
    schema: { type: "string", example: "ok" },
    body: undefined,
  });
  assert.deepEqual(request, copy);
  const config = normalizeMockConfig(patch.mockConfig);
  const updated = { kind: "definition", status: "201", media };
  assert.deepEqual(config.fallback, updated);
  assert.deepEqual(
    config.rules.map((item) => item.response),
    [updated, { ...updated, media: html }, { kind: "auto" }],
  );
  assert.equal(config.address, "path");
  const response = patch.responses[0];
  assert.equal(response.description, draft.name);
  assert.equal(response["x-local-mock-delay-ms"], 28);
  assert.deepEqual(response.headers, draft.headers);
  assert.equal(response.content[media]["x-origin"], "kept");
  assert.equal(response.content[json], undefined);
  assert.deepEqual(response.content[html], copy.responses[0].content[html]);
  assert.deepEqual(patch.responses[1], copy.responses[1]);
  assert.deepEqual(patch.openapiExampleSources[0], {
    ...source,
    status: "201",
    mediaType: media,
  });
  assert.deepEqual(
    patch.examples[0].openapiExampleSource,
    patch.openapiExampleSources[0],
  );
  assert.equal(patch.examples[0].status, 201);
  assert.equal(patch.examples[0].headers["Content-Type"], media);
});

test("automatic selection stays attached when changing the only JSON definition to XML", async () => {
  const request = fixture();
  delete request.mockConfig;
  const saved = {
    ...request,
    ...editLinkedMockDefinition(request, selection, draft),
  };
  const config = normalizeMockConfig(saved.mockConfig);
  const result = await previewWorkspaceMock(project, saved, config.fallback);
  assert.equal(result.headers["content-type"], xml);
  assert.equal(new Headers(result.headers).get("X-Demo"), "ok");
  assert.equal(result.body, draft.body);
  assert.equal(result.status, 201);
  assert.equal(result.delayMs, 28);
});

test("automatic branch edits do not pin other automatic branches or the default response", () => {
  const request = fixture();
  request.mockConfig.fallback = { kind: "auto" };
  const patch = editLinkedMockDefinition(request, selection, draft, "three");
  const config = normalizeMockConfig(patch.mockConfig);
  assert.deepEqual(config.fallback, { kind: "auto" });
  assert.deepEqual(config.rules[2].response, {
    kind: "definition",
    status: "201",
    media: xml,
  });
  const same = editLinkedMockDefinition(
    request,
    selection,
    { ...draft, media: json, body: "{}" },
    "three",
  );
  assert.deepEqual(same.mockConfig.rules[2].response, { kind: "auto" });
});

test("a legacy response stays flat after editing its format", async () => {
  const request = {
    responses: [
      { status: "200", contentType: json, schema: { type: "object" } },
    ],
  };
  const saved = {
    ...request,
    ...editLinkedMockDefinition(request, selection, draft),
  };
  assert.equal(saved.responses[0].contentType, xml);
  assert.equal(saved.responses[0].content, undefined);
  const result = await previewWorkspaceMock(
    project,
    saved,
    saved.mockConfig.fallback,
  );
  assert.equal(result.body, draft.body);
});

test("conflicting response identities and incompatible media fail before changing the draft", () => {
  const request = fixture();
  const before = structuredClone(request);
  for (const [changes, error] of [
    [{ status: 400 }, /响应状态已存在/],
    [{ media: html }, /Content-Type 已存在/],
    [{ media: "not a type" }, /Content-Type/],
    [{ status: 103 }, /状态/],
    [{ delayMs: 5001 }, /延迟/],
  ])
    assert.throws(
      () =>
        editLinkedMockDefinition(request, selection, { ...draft, ...changes }),
      error,
    );
  assert.deepEqual(request, before);
  request.responses[0].content[json].example = { keep: true };
  assert.throws(
    () => editLinkedMockDefinition(request, selection, draft),
    /含有示例/,
  );
  assert.deepEqual(request.responses[0].content[json].example, { keep: true });
});
