import test from "node:test";
import assert from "node:assert/strict";
import { importIntoProject } from "../src/core.mjs";
import { freezeServiceBinding } from "../src/environments.mjs";
import { nativeInheritanceFixture as source } from "./fixtures/native-inheritance.mjs";

const empty = (id = "target") => ({
  id,
  name: id,
  requests: [],
  folders: [],
  environments: [],
  servers: [],
  globalVariables: {},
  settings: {},
  plans: [],
  cases: [],
  documents: [],
});

test("preserve enforces the serialized source and per-kind row boundaries at the import entry", () => {
  const sourceLimit = 4 * 1024 * 1024;
  const document = source();
  const inactive = document.global.global_param.auth.basic;
  inactive.password = "雪";
  inactive.password += "x".repeat(
    sourceLimit - Buffer.byteLength(JSON.stringify(document)),
  );
  const normal = empty();
  importIntoProject(normal, document, { inheritanceMode: "preserve" });
  assert.equal(normal.requests.length, 1);
  inactive.password += "x";
  const untouched = empty();
  assert.throws(
    () =>
      importIntoProject(untouched, document, { inheritanceMode: "preserve" }),
    /4194304/,
  );
  assert.deepEqual(untouched, empty());

  for (const [native, stored] of [
    ["header", "headers"],
    ["query", "query"],
    ["cookie", "cookies"],
    ["body", "form"],
  ]) {
    const input = source();
    input.apis[1].method = "POST";
    input.apis[1].request.body = { mode: "urlencoded", parameter: [] };
    const parameter = Array.from({ length: 100 }, (_, i) => ({
      key: "field-" + i,
      value: String(i),
      is_checked: 1,
    }));
    input.global.global_param[native] = { parameter };
    const accepted = empty();
    importIntoProject(accepted, input, { inheritanceMode: "preserve" });
    assert.equal(
      accepted.settings.nativeInheritance.projectLayer[stored].length,
      100,
    );
    parameter.push({ key: "one-too-many", value: "", is_checked: 1 });
    assert.throws(
      () =>
        importIntoProject(untouched, input, { inheritanceMode: "preserve" }),
      /100/,
    );
    assert.deepEqual(untouched, empty());
  }
});

test("native header replacement folds case while query and cookie preserve case and sibling order", () => {
  const document = source();
  const row = (key, value) => ({ key, value, is_checked: 1 });
  for (const kind of ["header", "query", "cookie"]) {
    document.global.global_param[kind] = { parameter: [row("Key", "project")] };
    document.apis[0].request[kind] = { parameter: [row("sibling", "folder")] };
    document.apis[1].request[kind] = { parameter: [row("key", "own")] };
  }
  const target = empty();
  importIntoProject(target, document, { inheritanceMode: "preserve" });
  const resolved = freezeServiceBinding(target, target.requests[0]);
  const pairs = (rows) => rows.map(({ key, value }) => [key, value]);
  assert.deepEqual(pairs(resolved.headers), [
    ["sibling", "folder"],
    ["key", "own"],
  ]);
  for (const rows of [resolved.query, resolved.cookies])
    assert.deepEqual(pairs(rows), [
      ["Key", "project"],
      ["sibling", "folder"],
      ["key", "own"],
    ]);
});
