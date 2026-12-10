// Run against an ESM bundle of src/openapi-schema-export.mjs.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { normalizeOpenAPI30Schemas: convert } = await import(pathToFileURL(process.argv[2]));
const payload = { get: { responses: { 200: { content: { json: { schema: false } } } } } };
const invalid = { get: { parameters: [{ schema: { unsupported: "opaque" } }] } };
const tests = {
  paths() {
    for (const data of [payload, invalid, null, false, [false]]) {
      const result = convert({ paths: { "x-map": data } });
      assert.deepEqual(result.paths["x-map"], data);
    }
  },
  responses() {
    const data = { content: { json: { schema: { unsupported: true } } }, headers: { a: { schema: false } } };
    const op = { responses: { "x-details": data, 200: { content: { json: { schema: false } } } } };
    const out = convert({ paths: { "/": { get: op } } }).paths["/"].get.responses;
    assert.deepEqual(out["x-details"], data);
    assert.deepEqual(out[200].content.json.schema, { not: {} });
  },
  callbacks() {
    const callback = { "x-sample": invalid, "{$request.body#/url}": payload };
    const doc = { paths: { "/": { post: { callbacks: { notify: callback } } } }, components: { callbacks: { notify: callback } } };
    const out = convert(doc);
    for (const c of [out.paths["/"].post.callbacks.notify, out.components.callbacks.notify]) {
      assert.deepEqual(c["x-sample"], invalid);
      assert.deepEqual(c["{$request.body#/url}"].get.responses[200].content.json.schema, { not: {} });
    }
  },
  names() {
    const schemas = { "x-user": { properties: { "x-field": false } } };
    const responses = { "x-user": { headers: { "x-header": { schema: false } }, content: { "x-type": { schema: true } } } };
    const out = convert({ paths: {}, components: { schemas, responses } }).components;
    assert.deepEqual(out.schemas["x-user"].properties["x-field"], { not: {} });
    assert.deepEqual(out.responses["x-user"].headers["x-header"].schema, { not: {} });
    assert.deepEqual(out.responses["x-user"].content["x-type"].schema, {});
  },
  callbackNames() {
    const expr = "{$request.body#/url}";
    const callback = { [expr]: payload };
    const doc = { paths: { "/x-demo": { get: { callbacks: { "x-real": callback } } } }, components: { callbacks: { "x-real": callback } } };
    const out = convert(doc);
    for (const defs of [out.paths["/x-demo"].get.callbacks, out.components.callbacks])
      assert.deepEqual(defs["x-real"][expr].get.responses[200].content.json.schema, { not: {} });
  },
  detached() {
    const original = { paths: { "x-data": payload } };
    const out = convert(original);
    assert.deepEqual(out, original);
    out.paths["x-data"].get.responses[200].content.json.schema = true;
    assert.equal(original.paths["x-data"].get.responses[200].content.json.schema, false);
  },
  errors() {
    assert.throws(() => convert({ paths: { "/bad": invalid } }), /Schema/);
    let deep = false;
    for (let i = 0; i < 75; i++) deep = { items: deep };
    assert.throws(() => convert({ paths: {}, components: { schemas: { "x-real": deep } } }), /深度/);
    assert.throws(() => convert({ paths: {}, components: { schemas: Object.fromEntries(Array.from({length: 50001}, (_, i) => [i, true])) } }), /节点/);
  },
  literalStress() {
    let nested = false;
    for (let i = 0; i < 90; i++) nested = { items: nested };
    const data = { get: { parameters: [{schema: nested}] } };
    const paths = Object.fromEntries(Array.from({length: 300}, (_, i) => ["x-" + i, data]));
    const result = convert({paths}).paths;
    assert.equal(Object.keys(result).length, 300);
    assert.deepEqual(result["x-299"], data);
  },
};
const scores = {};
for (const [name, check] of Object.entries(tests)) {
  try {
    check();
    scores[name] = 1;
  } catch {
    scores[name] = 0;
  }
}
console.log(JSON.stringify(scores));
