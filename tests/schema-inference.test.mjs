import test from "node:test";
import assert from "node:assert/strict";
import {
  appendInferredFields,
  inferSchemaFromJSON,
  nameInferredFields,
} from "../src/shared/schema-inference.js";
import { sampleFromSchema } from "../src/core.mjs";

test("model import names nested fields and appends new definitions without changing existing fields", () => {
  const input = inferSchemaFromJSON(
    '{"audit_id":7,"all_rows":[{"line_name":"a"}]}',
  );
  const named = nameInferredFields(input, "json", "camel");
  assert.deepEqual(named.example, { auditId: 7, allRows: [{ lineName: "a" }] });
  assert.deepEqual(named.properties.allRows.items.properties.lineName, {
    type: "string",
  });
  const current = {
    type: "object",
    properties: { auditId: { type: "string", minLength: 1 } },
    required: ["auditId"],
  };
  const merged = appendInferredFields(current, named);
  assert.deepEqual(merged.required, ["auditId"]);
  assert.deepEqual(merged.properties.auditId, current.properties.auditId);
  assert.deepEqual(Object.keys(merged.properties), ["auditId", "allRows"]);
  assert.equal(merged.example, undefined);
  assert.deepEqual(Object.keys(current.properties), ["auditId"]);
  assert.throws(
    () => appendInferredFields({ type: "string" }, named),
    /仅普通对象/,
  );
  const conflict = inferSchemaFromJSON('{"audit_id":1,"auditId":2}');
  assert.throws(() => nameInferredFields(conflict, "json", "camel"), /重复/);
});

test("JSON example inference preserves structure and example without inventing required fields", () => {
  const example = {
    id: 7,
    ratio: 1.5,
    name: "text",
    active: true,
    child: null,
    rows: [{ a: 1 }, { a: 2 }],
    empty: [],
  };
  const schema = inferSchemaFromJSON(JSON.stringify(example));
  assert.equal(schema.properties.id.type, "integer");
  assert.equal(schema.properties.ratio.type, "number");
  assert.equal(schema.properties.child.type, "null");
  assert.deepEqual(schema.properties.rows.items, {
    type: "object",
    properties: { a: { type: "integer" } },
  });
  assert.deepEqual(schema.properties.empty.items, {});
  assert.equal(schema.required, undefined);
  assert.deepEqual(sampleFromSchema(schema), example);
});
test("JSON inference retains heterogeneous array alternatives and safe literal property names", () => {
  const schema = inferSchemaFromJSON('[1,"text",null,true,1]');
  assert.deepEqual(
    schema.items.anyOf.map((x) => x.type),
    ["integer", "string", "null", "boolean"],
  );
  const special = inferSchemaFromJSON(
    '{"__proto__":{"polluted":true},"constructor":1}',
  );
  assert.equal(Object.hasOwn(special.properties, "__proto__"), true);
  assert.equal(special.properties.__proto__.type, "object");
  assert.equal({}.polluted, undefined);
  assert.deepEqual(inferSchemaFromJSON("null"), {
    type: "null",
    example: null,
  });
});
test("JSON inference rejects unsafe numbers and bounded-input violations without truncation", () => {
  for (const source of [
    "{",
    "9007199254740993",
    "1e400",
    '"' + "中".repeat(22000) + '"',
    "[".repeat(22) + "0" + "]".repeat(22),
    JSON.stringify(Array(2001).fill(0)),
  ])
    assert.throws(() => inferSchemaFromJSON(source));
  assert.throws(() => inferSchemaFromJSON({}), /文本/);
  assert.equal(
    inferSchemaFromJSON("9007199254740991").example,
    Number.MAX_SAFE_INTEGER,
  );
});

test("JSON inference accepts each exact structural limit and rejects the next input", () => {
  const variants = Array.from({ length: 16 }, (_, i) => ({
    ["key" + i]: null,
  }));
  assert.equal(
    inferSchemaFromJSON(JSON.stringify(variants)).items.anyOf.length,
    16,
  );
  assert.throws(
    () => inferSchemaFromJSON(JSON.stringify([...variants, {}])),
    /16种/,
  );
  assert.equal(
    inferSchemaFromJSON(JSON.stringify(Array(1999).fill(null))).example.length,
    1999,
  );
  assert.throws(
    () => inferSchemaFromJSON(JSON.stringify(Array(2000).fill(null))),
    /2000/,
  );
  const nested = (n) => "[".repeat(n) + "0" + "]".repeat(n);
  assert.doesNotThrow(() => inferSchemaFromJSON(nested(20)));
  assert.throws(() => inferSchemaFromJSON(nested(21)), /20层/);
  const sample = JSON.stringify("中" + "a".repeat(65531));
  assert.equal(Buffer.byteLength(sample), 65536);
  assert.equal(inferSchemaFromJSON(sample).example, JSON.parse(sample));
  assert.throws(() => inferSchemaFromJSON(sample + " "), /64KiB/);
  const inferred = inferSchemaFromJSON('{"name":"old"}');
  inferred.properties.name = { type: "integer", const: 42 };
  assert.deepEqual(sampleFromSchema(inferred), { name: "old" });
  delete inferred.example;
  assert.deepEqual(sampleFromSchema(inferred), { name: 42 });
});
