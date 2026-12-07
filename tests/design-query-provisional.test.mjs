import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportOpenAPI, normalizeRequest } from "../src/core.mjs";
import { Store } from "../src/runtime.mjs";
import { appendRequestQuery } from "../src/query-serialization.mjs";
import {
  changedProvisionalQuery,
  designQueryTypes,
  provisionalQueryRow,
} from "../src/shared/design-query-model.js";

test("a named provisional scalar round-trips through local project persistence and OpenAPI without wire coercion", async () => {
  const root = await mkdtemp(join(tmpdir(), "query-provisional-"));
  try {
    const store = new Store(root);
    const project = await store.create("synthetic query");
    const request = normalizeRequest({
      id: "request",
      name: "one",
      url: "http://127.0.0.1:1/sample",
    });
    const pending = { type: "integer", required: true, enabled: false };
    assert.equal(provisionalQueryRow("  ", pending), null);
    assert.equal(changedProvisionalQuery(pending), true);
    assert.deepEqual(request.query, []);
    assert.deepEqual((await store.get(project.id)).requests, []);
    const row = provisionalQueryRow("field", pending);
    row.value = "001";
    assert.equal(appendRequestQuery(new URL(request.url), [row]).search, "");
    request.query.push(row);
    request.query.push({ ...row, key: "enabledField", enabled: true });
    project.requests.push(request);
    await store.save(project);
    const reopened = await new Store(root).get(project.id);
    assert.deepEqual(reopened.requests[0].query, [
      {
        key: "field",
        value: "001",
        schema: { type: "integer" },
        required: true,
        enabled: false,
      },
      {
        key: "enabledField",
        value: "001",
        schema: { type: "integer" },
        required: true,
        enabled: true,
      },
    ]);
    assert.equal(
      appendRequestQuery(new URL(request.url), reopened.requests[0].query)
        .search,
      "?enabledField=001",
    );
    assert.deepEqual(exportOpenAPI(reopened).paths["/sample"].get.parameters, [
      {
        name: "enabledField",
        in: "query",
        required: true,
        description: "",
        schema: { type: "integer" },
        example: "001",
      },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("unnamed query settings offer four scalar types and only become rows after naming", () => {
  const schemas = new Map([
    ["string", undefined],
    ["number", { type: "number" }],
    ["integer", { type: "integer" }],
    ["boolean", { type: "boolean" }],
  ]);
  assert.deepEqual(designQueryTypes, [...schemas.keys()]);
  for (const [type, schema] of schemas) {
    const options = { type, enabled: false, required: true };
    assert.equal(provisionalQueryRow("   ", options), null);
    assert.deepEqual(provisionalQueryRow("count", options), {
      key: "count",
      value: "",
      enabled: false,
      required: true,
      ...(schema ? { schema } : {}),
    });
  }
});
