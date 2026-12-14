import assert from "node:assert/strict";
import test from "node:test";
import { normalizeOpenAPI30Schemas } from "../src/openapi-schema-export.mjs";

test("extension payloads remain detached data in Paths, Responses and Callback Objects", () => {
  const sample = { get: { parameters: [{ schema: { sampleOnly: true } }] } };
  const response = { headers: { "x-real-header": { schema: false } } };
  const operation = { responses: { 200: response, "x-example": response } };
  const callback = {
    "x-example": sample,
    "{$request.body#/url}": { post: operation },
  };
  const input = {
    paths: {
      "x-example": sample,
      "/items": { get: { ...operation, callbacks: { "x-real": callback } } },
    },
    components: {
      callbacks: { "x-real": callback },
      schemas: { "x-schema": false },
    },
  };
  const out = normalizeOpenAPI30Schemas(input);
  assert.deepEqual(out.paths["x-example"], sample);
  for (const result of [
    out.components.callbacks,
    out.paths["/items"].get.callbacks,
  ]) {
    assert.deepEqual(result["x-real"]["x-example"], sample);
    const replies = result["x-real"]["{$request.body#/url}"].post.responses;
    assert.deepEqual(replies["x-example"], response);
    assert.deepEqual(replies[200].headers["x-real-header"].schema, { not: {} });
  }
  assert.deepEqual(out.components.schemas["x-schema"], { not: {} });
  out.paths["x-example"].get.parameters.length = 0;
  assert.equal(sample.get.parameters.length, 1);
});

test("literal extensions count towards the exporter entry budget", () => {
  const paths = Object.fromEntries(
    Array.from({ length: 50000 }, (_, i) => [`x-${i}`, {}]),
  );
  assert.throws(() => normalizeOpenAPI30Schemas({ paths }), /节点/);
});
