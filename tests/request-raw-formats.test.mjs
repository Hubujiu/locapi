import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { importIntoProject, normalizeRequest } from "../src/core.mjs";
import { exportApipost } from "../src/apipost-export.mjs";
import { Store, executeRequest } from "../src/runtime.mjs";
import {
  applyBodyEdit,
  rawBodyFormat,
  rawBodyFormats,
  rawFormatPatch,
} from "../src/shared/http-body-family.js";
import {
  designParameterTabs,
  requestParameterItems,
} from "../src/shared/http-request-tab-model.js";

const formats = [
  ["json", "JSON", "application/json"],
  ["xml", "XML", "application/xml"],
  ["javascript", "JavaScript", "application/javascript"],
  ["plain", "Text", "text/plain"],
  ["html", "HTML", "text/html"],
];
const initial = {
  name: "Raw",
  method: "POST",
  url: "http://example.test/raw",
  bodyType: "json",
  body: '{"name":"样本"}',
};
const choose = (r, format) =>
  normalizeRequest(applyBodyEdit(r, rawFormatPatch(r, format)));
const header = { key: "Content-Type", value: "text/custom", enabled: true };

test("the five Raw choices preserve the body and change only managed header rows", () => {
  assert.deepEqual(
    rawBodyFormats.map(({ value, label, media }) => [value, label, media]),
    formats,
  );
  let r = normalizeRequest(initial);
  for (const [format, , media] of [...formats, ...formats.toReversed()]) {
    const before = structuredClone(r);
    const next = choose(r, format);
    assert.deepEqual(r, before);
    assert.equal(next.body, initial.body);
    assert.equal(rawBodyFormat(next), format);
    assert.deepEqual(
      next.headers.map((row) => row.value),
      format === "json" ? [] : [media],
    );
    r = next;
  }
  assert.equal(
    rawBodyFormat({
      bodyType: "raw",
      headers: [{ ...header, value: "application/soap+xml; charset=utf-8" }],
    }),
    "xml",
  );
  assert.equal(
    rawBodyFormat({
      bodyType: "raw",
      headers: [{ ...header, value: "text/javascript" }],
    }),
    "javascript",
  );
  const xml = choose(initial, "xml");
  const form = applyBodyEdit(xml, { bodyType: "urlencoded" });
  assert.deepEqual(form.headers, []);
  assert.equal("rawFormat" in form, false);
  for (const row of [
    header,
    { ...header, key: "content-TYPE" },
    { ...xml.headers[0], value: "application/vendor+xml" },
    { ...xml.headers[0], enabled: false },
    { ...header, key: "{{mediaHeader}}" },
    { ...header, value: "{{userMedia}}" },
  ]) {
    const manual = { ...xml, headers: [row] };
    assert.deepEqual(choose(manual, "html").headers, [row]);
    assert.deepEqual(applyBodyEdit(manual, { bodyType: "none" }).headers, [
      row,
    ]);
  }
  assert.throws(() => rawFormatPatch(initial, "unsupported"), /Raw/);
});

test("Raw selections survive Apipost export/import, including empty typed bodies", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "native-raw-formats-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new Store(root);
  const project = await store.create("Raw formats");
  project.requests = formats.flatMap(([format]) =>
    [initial.body, ""].map((body, index) =>
      choose(
        {
          ...initial,
          name: format + index,
          url: initial.url + "/" + format + "/" + index,
          body,
        },
        format,
      ),
    ),
  );
  const definition = exportApipost(project);
  assert.deepEqual(
    definition.apis.map((node) => node.request.body.mode),
    formats.flatMap(([format]) => [format, format]),
  );
  const restored = await store.create("Read back");
  importIntoProject(restored, definition);
  const snapshot = (r) => [
    r.bodyType,
    rawBodyFormat(r),
    r.body,
    r.headers.map((h) => h.value),
  ];
  assert.deepEqual(
    restored.requests.map(snapshot),
    project.requests.map(snapshot),
  );
});

test("Raw and imported Postman formats send one matching content type on the wire", async (t) => {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    req.setEncoding("utf8");
    for await (const bytes of req) body += bytes;
    seen.push([req.headersDistinct["content-type"], body]);
    res.end("ok");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port + "/raw";
  for (const postman of [false, true]) {
    let r = {
      ...initial,
      url,
      ...(postman
        ? { bodyType: "raw", postmanRawBody: { version: 1, language: "text" } }
        : {}),
    };
    for (const [format, , media] of [...formats, formats[0]]) {
      r = choose(r, format);
      if (postman)
        assert.equal(
          r.postmanRawBody.language,
          format === "plain" ? "text" : format,
        );
      assert.equal((await executeRequest(r)).body, "ok");
      assert.deepEqual(seen.shift(), [[media], initial.body]);
    }
    r = choose({ ...r, headers: [header] }, "html");
    assert.equal((await executeRequest(r)).body, "ok");
    assert.deepEqual(seen.shift(), [[header.value], initial.body]);
  }
  assert.equal(seen.length, 0);
});

test("design and debug indicate effective authentication, excluding explicit opt-outs", () => {
  const project = { settings: { auth: { type: "basic" } } };
  const req = {
    ...initial,
    folder: "a/b",
    headers: [{ key: "X" }, { key: " " }],
    query: [{ key: "q" }],
    path: [{ key: "id" }],
  };
  assert.deepEqual(
    designParameterTabs(req, project).map(([, label]) => label),
    ["Header (1)", "Query (1)", "Path (1)", "Body (1)", "认证"],
  );
  for (const [changes, configured] of [
    [{}, true],
    [{ inheritAuth: false }, false],
    [{ authSnapshot: true }, false],
    [{ inheritAuth: false, auth: { type: "basic" } }, true],
  ]) {
    const request = { ...req, ...changes };
    const design = designParameterTabs(request, project).find(
      ([k]) => k === "auth",
    );
    const debug = requestParameterItems(request, true, undefined, project).find(
      ({ key }) => key === "auth",
    );
    assert.equal(!!design[2], configured);
    assert.equal(!!debug.status, configured);
  }
});
