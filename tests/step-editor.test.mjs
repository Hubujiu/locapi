import test from "node:test";
import assert from "node:assert/strict";
import { applyStepEdits } from "../src/shared/step-snapshot-model.js";
import { rawBodyFormats } from "../src/shared/http-body-family.js";
import { sources, scopes } from "../src/shared/request-extraction-model.js";
import { runPlan, snapshotPlan } from "../src/core.mjs";

test("plan format edits keep typed headers and only remove an automatically chosen media type", () => {
  const source = {
    name: "source",
    request: { body: "untouched", bodyType: "json", headers: [] },
  };
  for (const { value, media } of rawBodyFormats) {
    const next = applyStepEdits(source, { name: "next", rawFormat: value }, {});
    assert.equal(next.request.bodyType, value === "json" ? "json" : "raw");
    assert.equal(next.request.body, source.request.body);
    if (value !== "json") {
      assert.equal(next.request.headers[0].value, media);
      const form = applyStepEdits(
        next,
        { name: "form", bodyType: "form-data" },
        {},
      );
      assert.deepEqual(form.request.headers, []);
      assert.equal(Object.hasOwn(form.request, "rawFormat"), false);
      const manual = applyStepEdits(
        next,
        { name: "json", bodyType: "json", rawFormat: "json" },
        {
          headers: [
            {
              key: "Content-Type",
              value: "application/custom",
              index: 0,
              enabled: true,
            },
          ],
        },
      );
      assert.equal(manual.request.headers[0].value, "application/custom");
    }
  }
  assert.deepEqual(source.request.headers, []);
});

test("each plan extraction choice survives editing, with typed status and size available to the next step", async () => {
  const source = {
    name: "before",
    request: {
      method: "POST",
      url: "http://fixture.test",
      headers: [{ key: "X-Order", value: "demo" }],
      bodyType: "json",
      body: '{"id":17}',
    },
  };
  const edit = (extract) =>
    applyStepEdits(source, { name: "extract" }, {}, { extract });
  assert.equal(sources.length, 11);
  for (const { value: scope } of scopes)
    for (const { value: source } of sources) {
      const step = edit([{ name: "x", source, scope, path: "test" }]);
      assert.equal(step.request.extract[0].source, source);
      assert.equal(step.request.extract[0].scope, scope);
    }
  assert.throws(
    () => edit([{ name: "x", source: "unknown", scope: "runtime" }]),
    /提取来源/,
  );
  const step = edit(
    [
      ["code", "status", ""],
      ["bytes", "size", ""],
      ["order", "requestHeader", "x-order"],
      ["id", "requestBody", "$.id"],
    ].map(([name, source, path]) => ({ name, source, path, scope: "runtime" })),
  );
  const seen = [];
  const plan = snapshotPlan({
    steps: [
      step,
      {
        request: {
          url: "http://fixture.test/{{code}}/{{bytes}}/{{order}}/{{id}}",
        },
      },
    ],
  });
  await runPlan(plan, {}, async (request) => {
    seen.push(request.url);
    return { status: 204, size: 0, headers: {}, duration: 2, body: "" };
  });
  assert.equal(seen[1], "http://fixture.test/204/0/demo/17");
  assert.equal(source.request.extract, undefined);
});

test("step form and transport edits preserve metadata and do not mutate the saved source", () => {
  const step = {
    name: "source",
    request: {
      form: [
        {
          key: "file",
          type: "file",
          filename: "old.bin",
          requiresFile: true,
          value: "",
          description: "keep",
        },
        { key: "text", type: "text", value: "old", schema: { type: "string" } },
      ],
      tls: { ca: "old", note: "preserve" },
      timeout: 15000,
      httpVersion: "1.1",
    },
  };
  const next = applyStepEdits(
    step,
    {
      name: "edited",
      timeout: "3000",
      httpVersion: "2",
      proxy: "http://127.0.0.1:8080",
      tls: {
        ca: "fixture-ca",
        proxyCa: "fixture-proxy-ca",
        cert: "fixture-cert",
        key: "fixture-key",
        passphrase: "fixture-pass",
      },
    },
    {
      form: [
        {
          index: 0,
          key: "file",
          type: "file",
          filename: "new.bin",
          requiresFile: false,
          value: "AAH/",
          enabled: true,
        },
        { index: 1, key: "text", type: "text", value: "new", enabled: false },
      ],
    },
  );
  assert.equal(next.request.form[0].description, "keep");
  assert.equal(next.request.form[0].filename, "new.bin");
  assert.equal(next.request.form[0].value, "AAH/");
  assert.equal(next.request.form[0].requiresFile, false);
  assert.deepEqual(next.request.form[1].schema, { type: "string" });
  assert.equal(next.request.form[1].enabled, false);
  assert.equal(next.request.timeout, 3000);
  assert.equal(next.request.httpVersion, "2");
  assert.equal(next.request.proxy, "http://127.0.0.1:8080");
  assert.equal(next.request.tls.note, "preserve");
  assert.equal(next.request.tls.key, "fixture-key");
  assert.equal(next.request.tls.proxyCa, "fixture-proxy-ca");
  assert.equal(step.request.form[0].requiresFile, true);
  assert.equal(step.request.tls.ca, "old");
  assert.throws(
    () => applyStepEdits(step, { name: "edited", timeout: "0" }, {}),
    /超时/,
  );
  assert.throws(
    () => applyStepEdits(step, { name: "edited", httpVersion: "3" }, {}),
    /协议/,
  );
  assert.throws(
    () =>
      applyStepEdits(
        step,
        { name: "edited" },
        {
          form: [
            { index: -1, key: "f", type: "unknown", value: "", enabled: true },
          ],
        },
      ),
    /表单/,
  );
});
