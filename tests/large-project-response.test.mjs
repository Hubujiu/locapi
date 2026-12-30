import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { responsePage } from "../src/shared/response-json.js";
import {
  openRequestIndex,
  waitForRequestIndex,
} from "../src/request-index.mjs";
import { responseDownloads } from "../src/response-downloads.mjs";

test("response pages retain Unicode and cover the full source", () => {
  const text = ("x".repeat(65535) + "😀中文").repeat(6);
  const pages = responsePage(text, 0).pages;
  const parts = Array.from(
    { length: pages },
    (_, i) => responsePage(text, i).text,
  );
  assert.ok(parts.every((part) => part.isWellFormed() && part.length <= 65537));
  assert.equal(parts.join(""), text);
  assert.equal(responsePage("small", 8).index, 0);
});
test("request summaries invalidate modified rows and tolerate cache corruption", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "request-index-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, "api.json");
  const row = {
    id: "a",
    method: "GET",
    name: "test",
    url: "https://example.org/",
  };
  const text = JSON.stringify(row);
  await writeFile(source, text);
  const info = await stat(source);
  const open = () => openRequestIndex(root, root);
  const index = await open();
  index.add("a", info, text, row);
  const secret = { ...row, id: "b", body: "private" };
  index.add("b", info, JSON.stringify(secret), secret);
  await index.publish();
  await new Promise((resolve) => setTimeout(resolve, 70));
  const saved = await open();
  assert.equal(saved.lookup("a", info), text);
  assert.equal(saved.lookup("b", info), undefined);
  await writeFile(source, text + " ");
  assert.equal(saved.lookup("a", await stat(source)), undefined);
  const name = (await readdir(root)).find((file) =>
    file.startsWith(".request-index-"),
  );
  await writeFile(path.join(root, name), "corrupt");
  assert.equal((await open()).lookup("a", info), undefined);
});
test("temporary downloads honor abort and bounded disk use", async () => {
  const downloads = responseDownloads();
  const control = new AbortController();
  control.abort();
  await assert.rejects(
    downloads.receive([Buffer.from("test")], control.signal),
    { name: "AbortError" },
  );
  const chunk = Buffer.alloc(1024 * 1024);
  await assert.rejects(downloads.receive(Array(129).fill(chunk)), /128 MiB/);
  await downloads.close();
});

test("the desktop list defers large project detail and reopening validates external edits", async (t) => {
  const { Store } = await import("../src/runtime.mjs");
  const { normalizeRequest } = await import("../src/core.mjs");
  const root = await mkdtemp(path.join(tmpdir(), "request-store-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root);
  const project = await store.create("large");
  project.requests = Array.from({ length: 256 }, (_, i) =>
    normalizeRequest({ name: "api" + i, url: "https://example.org/" + i }),
  );
  await store.save(project);
  const reader = new Store(root);
  assert.equal(
    (await reader.list({ includeDescription: true }))[0].name,
    "large",
  );
  const indexes = async () =>
    (await readdir(root)).filter((file) => file.startsWith(".request-index-"));
  assert.equal((await indexes()).length, 0);
  const loaded = await reader.get(project.id);
  await waitForRequestIndex(reader.directory(project.id));
  assert.equal((await indexes()).length, 1);
  assert.equal((await new Store(root).get(project.id)).requests.length, 256);
  const first = loaded.requests[0];
  const file = path.join(root, project.id, "apis", first.id + ".json");
  await writeFile(file, JSON.stringify({ ...first, name: "external" }));
  assert.equal(
    (await new Store(root).get(project.id)).requests[0].name,
    "external",
  );
  await rm(file);
  await assert.rejects(new Store(root).get(project.id), /ENOENT/);
});

test("live JSON pages carry escapes and nesting without altering duplicate fields or large integers", async () => {
  const { liveJSONView } = await import("../src/shared/response-json.js");
  const wire =
    '{"a":"' +
    "x".repeat(65529) +
    '\\"😀' +
    "x".repeat(260000) +
    '","a":9007199254740993,"tail":[{},[],true]}';
  const view = liveJSONView(wire);
  const last = view.page(999);
  assert.equal(last.index, last.pages - 1);
  const all = Array.from(
    { length: last.pages },
    (_, i) => view.page(i).text,
  ).join("");
  assert.equal(all === view.full(), true);
  assert.ok(all.includes("9007199254740993"));
  assert.equal(all.split('"a":').length, 3);
  assert.ok(all.includes('\n    "tail": [\n        {},'));
  assert.equal(all.replace(/\s/g, "") === wire, true);
  assert.equal(liveJSONView(wire.slice(1)), null);
});

test("streaming JSON recognizes strict grammar across every split, including incomplete escapes, numbers and nesting", async () => {
  const { incrementalJSON } = await import("../src/response-json-preview.mjs");
  const cases = [
    "",
    " ",
    "{",
    "[]}",
    "{}[]",
    "[true,]",
    "[false,,null]",
    "[{}]]",
    "{,}",
    '{"x",2}',
    '{"y":}',
    '{"y":1,}',
    "{true:0}",
    '{"x":0,"x":1,"a":[null,false,true,{},[]]}',
    '{"a":[-1.43e+52,0,-0,1.25E-03]}',
    " 3.4e+1\t\n",
    "00",
    "01",
    "-.1",
    "-",
    "2.",
    "1e",
    "1e-",
    "1.e2",
    "+1",
    "[1 2]",
    "null false",
    "trUe",
    "null",
    "/\u000a",
    '"abc\\x"',
    '"foo\nbar"',
    '"\\uACd"',
    '"a\\u12cg"',
    '"\\u00AAa"',
    '"\\r\\t\\b\\f\\/\\n\\"\\\\"',
    ' {"嵌套":["😀","\\ud83d\\ude01"]} ',
    "\ufeff[1]",
    "[\u00a0]",
    '{"key":/*c*/0}',
  ];
  for (const text of cases) {
    let valid = true;
    try {
      JSON.parse(text);
    } catch {
      valid = false;
    }
    for (let i = 0; i <= text.length; i++) {
      const parser = incrementalJSON();
      parser.push(text.slice(0, i));
      parser.push(text.slice(i));
      assert.equal(parser.complete(), valid, JSON.stringify([text, i]));
    }
  }
});
test("background validation yields, rejects damaged tails, cancels, and formats random-access pages exactly", async () => {
  const { prepareJSONPreview } = await import(
    "../src/response-json-preview.mjs"
  );
  const { liveJSONView, formatJSONSlice } = await import(
    "../src/shared/response-json.js"
  );
  const raw =
    '{"a":"' +
    "x".repeat(65529) +
    '\\"😀' +
    "a\\\\\\t\\u1234😀".repeat(33000) +
    '","k":[1.2e3,true,null],"k":9007199254740993}';
  const controller = new AbortController();
  const pending = prepareJSONPreview(raw, controller.signal);
  setImmediate(() => controller.abort());
  assert.equal(await pending, undefined);
  assert.equal(await prepareJSONPreview(raw.slice(0, -1)), false);
  const invalid = liveJSONView(raw.slice(0, -1), false);
  assert.equal(invalid, null);
  const preview = await prepareJSONPreview(raw);
  assert.ok(preview.first.includes('\n    "a": '));
  const viewer = liveJSONView(raw, preview),
    local = liveJSONView(raw);
  for (let i = preview.states.length - 1; i >= 0; i--) {
    const { text, state } = viewer.input(i) ?? {};
    if (i) assert.ok(formatJSONSlice(text, state).text === local.page(i).text);
    assert.ok(viewer.page(i).text === local.page(i).text);
  }
  assert.ok(viewer.full() === local.full());
  assert.equal(JSON.parse(viewer.full()).k, JSON.parse(raw).k);
});

test("a dense tail uses bounded pages without re-parsing or changing JSON", async () => {
  const { prepareJSONPreview } = await import(
    "../src/response-json-preview.mjs"
  );
  const { liveJSONView, renderLimit } = await import(
    "../src/shared/response-json.js"
  );
  const nested = "[".repeat(15) + "1" + "]".repeat(15);
  const raw = JSON.stringify("a".repeat(4093) + "😀" + "b".repeat(270000));
  const text = "[" + raw + "," + Array(1950).fill(nested).join(",") + "]";
  const metadata = await prepareJSONPreview(text);
  assert.equal(metadata.dense, true);
  const view = liveJSONView(text, metadata);
  assert.equal(view.page(0).pages, metadata.states.length);
  const output = [];
  for (let i = 0; i < metadata.states.length; i++) {
    const page = view.page(i).text;
    assert.ok(page.length <= renderLimit && page.isWellFormed());
    output.push(page);
  }
  assert.ok(output.join("") === liveJSONView(text).full());
  assert.ok(JSON.stringify(JSON.parse(output.join(""))) === text);
});
