import assert from "node:assert/strict";
import test from "node:test";

import { prepareDesignQueryType } from "../src/shared/design-query-model.js";
import { appendRequestQuery } from "../src/query-serialization.mjs";

test("switching scalar type cannot drop incompatible format, constraints or examples", () => {
  for (const schema of [
    { type: "string", format: "uuid" },
    { type: "string", minLength: 2 },
    { type: "string", example: "zero" },
    { type: "number", enum: [1, 0.5] },
  ]) {
    const source = { key: "n", schema };
    const before = structuredClone(source);
    assert.throws(
      () => prepareDesignQueryType(source, "integer"),
      /使用「定义」/,
    );
    assert.deepEqual(source, before);
  }
  const source = {
    key: "n",
    value: "42",
    required: true,
    description: "retained",
    schema: { type: "number", minimum: 0, enum: [0, 42], title: "Keep" },
  };
  assert.equal(prepareDesignQueryType(source, "number"), null);
  const next = { ...source, schema: prepareDesignQueryType(source, "integer") };
  assert.deepEqual(next.schema, { ...source.schema, type: "integer" });
  assert.equal(next.description, source.description);
  assert.equal(next.value, source.value);
  assert.equal(
    appendRequestQuery(new URL("http://127.0.0.1/"), [source]).search,
    "?n=42",
  );
  assert.equal(
    appendRequestQuery(new URL("http://127.0.0.1/"), [next]).search,
    "?n=42",
  );
  assert.equal(
    appendRequestQuery(new URL("http://127.0.0.1/"), [
      { ...next, enabled: false },
    ]).search,
    "",
  );
});
