import assert from "node:assert/strict";
import test from "node:test";
import {
  designExampleLanguage,
  designExampleTarget,
  designResponseHeaderRows,
  editDesignResponseHeader,
  prepareDesignExampleBody,
  responseSelection,
  scopedResponseExamples,
  supportsDesignExamples,
  writeDesignResponseHeaderRows,
} from "../src/shared/design-response-model.js";
import {
  appendResponseExamples,
  importResponseExamples,
} from "../src/openapi-response-examples.mjs";
import { previewWorkspaceMock } from "../src/mock-workspace-runtime.mjs";

const definitions = [
  {
    status: "200",
    description: "成功",
    content: { "application/json": { schema: { type: "object" } } },
  },
  {
    status: "404",
    description: "失败",
    content: {
      "text/plain": { schema: { type: "string" } },
      "application/json": { schema: false },
    },
  },
];

test("select by status identity and keep only an existing media choice", () => {
  const unchanged = structuredClone(definitions);
  const selected = responseSelection(definitions.toReversed(), {
    status: "404",
    media: "application/json",
  });
  assert.equal(selected.index, 0);
  assert.equal(selected.media, "application/json");
  assert.equal(
    responseSelection(definitions, { status: "404", media: "missing" }).media,
    "text/plain",
  );
  assert.deepEqual(definitions, unchanged);
});

test("bulk Header edits retain metadata and reject duplicate or reserved names", () => {
  const trace = { example: 10, schema: { type: "integer" }, "x-extra": true };
  const original = { headers: { "X-Trace": trace } };
  const rows = designResponseHeaderRows(original);
  const next = writeDesignResponseHeaderRows(original, [
    { ...rows[0], description: "追踪编号" },
    { key: "X-New", value: "abc" },
  ]);
  assert.deepEqual(next.headers["X-Trace"], {
    ...trace,
    description: "追踪编号",
  });
  assert.deepEqual(next.headers["X-New"], {
    schema: { type: "string" },
    example: "abc",
  });
  assert.equal(trace.description, undefined);
  for (const key of ["x-TRACE", "content-TYPE", "bad key", ""])
    assert.throws(
      () => writeDesignResponseHeaderRows(original, [...rows, { key }]),
      /响应头|Content-Type/,
    );
});

test("response Header edits preserve other header identities, media and raw contract data", () => {
  const trace = {
    schema: { type: "string", minLength: 2 },
    example: "abc",
    "x-flag": false,
  };
  const original = {
    ...definitions[1],
    headers: {
      "X-Trace": trace,
      "X-Other": { $ref: "#/components/headers/Example" },
    },
  };
  const updated = editDesignResponseHeader(original, "X-Trace", "x-trace", {
    ...trace,
    example: "xyz",
  });
  assert.equal(updated.headers["x-trace"].example, "xyz");
  assert.equal(original.headers["X-Trace"].example, "abc");
  assert.deepEqual(updated.headers["X-Other"], original.headers["X-Other"]);
  assert.deepEqual(updated.content, original.content);
  assert.throws(
    () => editDesignResponseHeader(original, null, "x-TRACE", trace),
    /同名响应头/,
  );
  assert.throws(
    () => editDesignResponseHeader(original, "X-Trace", "x-other", trace),
    /同名响应头/,
  );
  assert.throws(
    () => editDesignResponseHeader(original, null, "bad header", trace),
    /有效的响应头/,
  );
  assert.throws(
    () => editDesignResponseHeader(original, null, "Content-Type", trace),
    /媒体类型/,
  );
  assert.throws(
    () => editDesignResponseHeader(original, null, "X-Four", ["bad"]),
    /JSON 对象/,
  );
  assert.equal(
    editDesignResponseHeader(original, null, "__proto__", trace).headers
      .__proto__,
    trace,
  );
  assert.equal(
    Object.getPrototypeOf(
      editDesignResponseHeader(original, null, "__proto__", trace).headers,
    ),
    Object.prototype,
  );
});

test("Design examples respect status, media, and managed versus raw inline definitions", () => {
  const list = [
    { status: 200 },
    { status: 404, headers: { "Content-Type": "text/plain" } },
    { status: 404 },
    {
      status: 404,
      headers: {
        "Content-Type": "application/json",
        "content-type": "text/plain",
      },
    },
  ];
  assert.deepEqual(
    scopedResponseExamples(list, "404", "application/json").map(
      (row) => row.index,
    ),
    [2],
  );
  const response = {
    status: "404",
    content: {
      "application/json": { example: null },
      "text/plain": {},
      "application/problem+json": {},
    },
  };
  assert.equal(
    supportsDesignExamples(response, "application/json", false),
    false,
  );
  assert.equal(
    supportsDesignExamples(response, "application/json", true),
    true,
  );
  assert.equal(supportsDesignExamples(response, "text/plain", true), true);
  assert.equal(
    supportsDesignExamples(response, "application/problem+json", false),
    true,
  );
  assert.equal(
    supportsDesignExamples(
      { ...response, status: "4XX" },
      "application/json",
      true,
    ),
    false,
  );
});

test("edited XML stays exact through scoped examples, Mock preview, and OpenAPI round-trip", async () => {
  const media = "application/problem+xml; charset=utf-8";
  const xml = "<error>\n  <message>未找到 &amp; 保留空格</message>\n</error>\n";
  const response = {
    status: "404",
    description: "Missing",
    content: {
      [media]: {},
      "application/xml": {},
      "text/html": {},
      "application/octet-stream": {},
    },
  };
  assert.equal(supportsDesignExamples(response, "text/html", false), true);
  assert.equal(
    supportsDesignExamples(response, "application/octet-stream", false),
    true,
  );
  const binary = prepareDesignExampleBody(
    response,
    "application/octet-stream",
    false,
    undefined,
    "AP8=",
  );
  assert.equal(binary.bodyEncoding, "base64");
  assert.equal(binary.body, "AP8=");
  assert.throws(
    () =>
      prepareDesignExampleBody(
        response,
        "application/octet-stream",
        false,
        undefined,
        "raw bytes",
      ),
    /Base64/,
  );
  const example = prepareDesignExampleBody(
    response,
    media,
    false,
    undefined,
    xml,
  );
  const examples = [
    example,
    {
      status: 404,
      headers: { "Content-Type": "application/xml" },
      body: "<other/>",
    },
  ];
  assert.deepEqual(
    scopedResponseExamples(examples, "404", media).map((v) => v.index),
    [0],
  );
  assert.throws(
    () =>
      prepareDesignExampleBody(
        response,
        "application/xml",
        false,
        example,
        xml,
      ),
    /示例不属于当前响应/,
  );
  const preview = await previewWorkspaceMock(
    {},
    { examples, responses: [response] },
    { kind: "example", index: 0 },
  );
  assert.equal(preview.status, 404);
  assert.equal(preview.headers["content-type"], media);
  assert.equal(preview.body, xml);
  const exported = { 404: structuredClone(response) };
  appendResponseExamples(exported, examples);
  const reopened = importResponseExamples(exported).examples.find(
    (v) => v.headers["content-type"] === media,
  );
  assert.equal(reopened.body, xml);
});

test("JSON recognition does not flatten parameterized profile identity", () => {
  const plain = "application/problem+json";
  const profile =
    'application/problem+json; profile="https://example.invalid/errors"';
  const response = { status: "404", content: { [plain]: {}, [profile]: {} } };
  assert.equal(supportsDesignExamples(response, profile, false), true);
  assert.equal(designExampleLanguage("text/plain; note=json"), "text");
  const examples = [
    { status: 404, headers: { "content-type": plain } },
    { status: 404, headers: { "Content-Type": profile } },
  ];
  assert.deepEqual(
    scopedResponseExamples(examples, 404, plain).map((x) => x.index),
    [0],
  );
  assert.deepEqual(
    scopedResponseExamples(examples, 404, profile).map((x) => x.index),
    [1],
  );
});

test("inline example targeting is explicit for same-name rows and stable under reordering", () => {
  const one = { name: "Fixture" };
  const two = { name: "Fixture" };
  const rows = [
    { example: one, index: 4 },
    { example: two, index: 7 },
  ];
  assert.deepEqual(designExampleTarget(rows), { key: "" });
  assert.deepEqual(designExampleTarget(rows.toReversed(), one), {
    example: one,
    index: 4,
    key: "4",
  });
  assert.deepEqual(designExampleTarget(rows, { ...one }), { key: "" });
  assert.deepEqual(designExampleTarget(rows, "new"), { key: "new" });
  assert.deepEqual(designExampleTarget([]), { key: "new" });
});
