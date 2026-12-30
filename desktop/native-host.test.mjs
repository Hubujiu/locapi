import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { formCode } from "./form-code.mjs";
import { generateModelFiles } from "./model-code-languages.mjs";
import { openNativeHost } from "./native-host.mjs";
import { openWorkbenchPreferences } from "./workbench-preferences.mjs";
import { localSession } from "./native-ui/session.js";

test("TypeScript schema code presents the model settings in preview order", async () => {
  const formats = await formCode({ schemaMode: true });
  const { options } = formats.find(({ value }) => value === "typescript");
  assert.deepEqual(
    options.map(({ key, initial }) => [key, initial]),
    [
      ["just-types", false],
      ["nice-property-names", false],
      ["explicit-unions", false],
      ["runtime-typecheck", true],
      ["prefer-unions", false],
      ["prefer-types", false],
      ["prefer-const-values", false],
      ["readonly", false],
      ["acronym-style", "pascal"],
      ["converters", "top-level"],
      ["raw-type", "json"],
      ["runtime-typecheck-ignore-unknown-properties", false],
    ],
  );

  const formFormats = await formCode({});
  const formOptions = formFormats.find(
    ({ value }) => value === "typescript",
  ).options;
  assert.ok(formOptions.some(({ key }) => key === "allOptional"));
  assert.ok(formOptions.some(({ key }) => key === "inferUuids"));

  const schema = {
    type: "object",
    properties: {
      entry: {
        type: "object",
        properties: { count: { type: "integer" } },
        additionalProperties: false,
      },
    },
    additionalProperties: false,
  };
  const generate = async (options) =>
    (
      await formCode({
        format: "typescript",
        schemaMode: true,
        name: "EmployeeInfo",
        schema,
        options,
      })
    )[0].text;
  const standard = await generate();
  assert.match(standard, /cast\(JSON\.parse\(json\),/);
  assert.doesNotMatch(standard, /static toEntry\(/);
  assert.match(standard, /transform\(val\[key\], additional,/);
  const customized = await generate({
    converters: "all-objects",
    "raw-type": "any",
    "runtime-typecheck-ignore-unknown-properties": true,
  });
  assert.match(customized, /static toEntry\(/);
  assert.match(customized, /return cast\(json,/);
  assert.doesNotMatch(customized, /transform\(val\[key\], additional,/);
});

test("model code renders all schema formats, defaults, and dropdown choices", async () => {
  const formats = await formCode({ schemaMode: true });
  assert.equal(formats.length, 27);
  const verifyChoice = (format, key, initial, choices) => {
    const option = formats
      .find(({ value }) => value === format)
      .options.find((entry) => entry.key === key);
    assert.equal(option.initial, initial, `${format}/${key}`);
    assert.deepEqual(
      option.choices.map(([value]) => value),
      choices,
      `${format}/${key}`,
    );
  };
  verifyChoice("cs", "framework", "NewtonSoft", [
    "NewtonSoft",
    "SystemTextJson",
  ]);
  verifyChoice("cs", "csharp-version", "6", ["5", "6"]);
  verifyChoice("cs", "features", "complete", [
    "complete",
    "attributes-only",
    "just-types-and-namespace",
    "just-types",
  ]);
  verifyChoice("c++", "source-style", "single-source", [
    "single-source",
    "multi-source",
  ]);
  for (const format of ["elm", "haskell", "java"])
    verifyChoice(format, "array-type", "array", ["array", "list"]);
  verifyChoice("kotlin", "framework", "klaxon", [
    "just-types",
    "jackson",
    "klaxon",
    "kotlinx",
  ]);
  verifyChoice("python", "python-version", "3.6", ["3.5", "3.6", "3.7"]);
  verifyChoice("rust", "density", "dense", ["normal", "dense"]);
  verifyChoice("rust", "visibility", "private", ["private", "crate", "public"]);
  verifyChoice("scala3", "framework", "just-types", [
    "just-types",
    "circe",
    "upickle",
  ]);
  verifyChoice("smithy4a", "framework", "just-types", ["just-types"]);
  verifyChoice("swift", "protocol", "none", ["none", "equatable", "hashable"]);

  const schema = {
    type: "object",
    properties: {
      http_api_id: { type: "string" },
      created: { type: "string", format: "date-time" },
      rows: {
        type: "array",
        items: {
          type: "object",
          properties: { count: { type: "integer" } },
          required: ["count"],
        },
      },
    },
    required: ["rows"],
    additionalProperties: false,
  };
  const generate = (format, options = {}) =>
    formCode({
      schemaMode: true,
      format,
      name: "EmployeeInfo",
      schema,
      options,
    });
  for (const { value: format, options } of formats) {
    assert.ok(
      (await generate(format)).some(({ text }) => text.trim()),
      format,
    );
    for (const { key, initial, choices } of options) {
      if (!choices) continue;
      assert.ok(
        choices.some(([choice]) => choice === initial),
        `${format}/${key} default`,
      );
      for (const [choice] of choices) {
        const files = await generate(format, { [key]: choice });
        assert.ok(
          files.some(({ text }) => text.trim()),
          `${format}/${key}=${choice}`,
        );
      }
    }
  }

  assert.match((await generate("cs"))[0].text, /using Newtonsoft\.Json;/);
  assert.doesNotMatch(
    (await generate("cs", { features: "just-types" }))[0].text,
    /^namespace /m,
  );
  assert.match(
    (await generate("cs", { features: "just-types-and-namespace" }))[0].text,
    /^namespace QuickType/m,
  );
  assert.match((await generate("kotlin"))[0].text, /import com\.beust\.klaxon/);
  assert.doesNotMatch(
    (await generate("kotlin", { framework: "just-types" }))[0].text,
    /import com\.beust\.klaxon/,
  );
  assert.match(
    (await generate("rust", { "edition-2018": false }))[0].text,
    /^extern crate serde;/m,
  );
  assert.match(
    (await generate("swift", { "swift-5-support": true, sendable: true }))[0]
      .text,
    /#if compiler\(>=5\.5\)/,
  );
});

test("model code exports the source JSON Schema and supports boolean schemas", async () => {
  const schema = {
    type: "object",
    additionalProperties: false,
    properties: { id: { type: "integer", minimum: 1 } },
  };
  const exportSchema = (value) =>
    formCode({
      schemaMode: true,
      format: "schema",
      name: "Response",
      schema: value,
    });
  const [file] = await exportSchema(schema);
  assert.equal(file.name, "Response.schema.json");
  assert.deepEqual(JSON.parse(file.text), schema);
  const [disabled] = await exportSchema(false);
  assert.equal(disabled.text, "false");
  const [typescript] = await formCode({
    schemaMode: true,
    format: "typescript",
    name: "Response",
    schema: false,
  });
  assert.equal(typescript.text, "export type Response = never;\n");
});

test("C, C# and C++ model files include their expected entry points", async () => {
  const schema = {
    type: "object",
    properties: {
      id: { type: "string" },
      result: { anyOf: [{ type: "string" }, { type: "integer" }] },
    },
    required: ["id"],
  };
  const generate = (format, options) =>
    generateModelFiles({ schema, name: "AuditEnvelope", format, options });

  const c = await generate("cjson", { "source-style": "multi-source" });
  assert.equal(c[0].name, "AuditEnvelope.h");
  assert.ok(c.some((file) => file.name === "AuditEnvelope.c"));

  const [csharp] = await generate("csharp", { framework: "SystemTextJson" });
  assert.match(csharp.text, /Settings = new JsonSerializerOptions\(/);
  await assert.rejects(
    generate("csharp", {
      framework: "SystemTextJson",
      "csharp-version": "6",
    }),
    /C# 8/,
  );
  const [types] = await generate("csharp", { features: "types" });
  assert.doesNotMatch(types.text, /^namespace\s/m);

  const cpp = await generate("cpp", {
    boost: false,
    "source-style": "multi-source",
  });
  assert.equal(cpp[0].name, "Generators.hpp");
  assert.match(cpp[0].text, /#include "AuditEnvelope.hpp"/);
  const cppTypes = await generate("cpp", {
    boost: false,
    "source-style": "multi-source",
    "just-types": true,
  });
  assert.equal(cppTypes[0].name, "AuditEnvelope.hpp");
  assert.match(cppTypes[0].text, /#include <string>/);
  assert.doesNotMatch(cppTypes[0].text, /using nlohmann::json/);
});

test("Crystal, Dart and Elixir preserve model export options and file names", async () => {
  const schema = {
    type: "object",
    properties: {
      "wire-id": { type: "string" },
      state: { enum: ["ready", "queued"] },
    },
    required: ["wire-id", "state"],
  };
  const generate = async (format, options) =>
    (
      await generateModelFiles({
        schema,
        name: "AuditEnvelope",
        format,
        options,
      })
    )[0];

  const crystal = await generate("crystal");
  assert.equal(crystal.name, "AuditEnvelope.cr");
  assert.match(crystal.text, /JSON::Field\(key: "wire-id"\)/);

  const dart = await generate("dart", {
    "use-freezed": true,
    "part-name": "WireAudit",
  });
  assert.equal(dart.name, "wire_audit.dart");
  assert.match(dart.text, /part 'wire_audit\.freezed\.dart'/);
  const oldDart = await generate("dart", { "null-safety": false });
  assert.match(oldDart.text, /^\/\/ @dart=2\.9\b/);
  assert.doesNotMatch(oldDart.text, /late Map<T, String>/);

  const elixir = await generate("elixir", {
    namespace: "Audit.Wire",
    "just-types": true,
  });
  assert.equal(elixir.name, "AuditEnvelope.ex");
  assert.match(elixir.text, /defmodule Audit\.Wire\.AuditEnvelope do/);
  assert.match(elixir.text, /@type t :: :queued \| :ready/);
  assert.doesNotMatch(elixir.text, /Jason\./);
});

test("Elm and Haskell export standalone modules and Flow exports checked converters", async () => {
  const schema = {
    type: "object",
    properties: {
      rows: {
        type: "array",
        items: {
          type: "object",
          properties: { wire_id: { type: "string" } },
          required: ["wire_id"],
        },
      },
      state: { enum: ["ready", "queued"] },
    },
    required: ["rows", "state"],
  };
  const generate = async (format, options) =>
    (
      await generateModelFiles({
        schema,
        format,
        options,
        name: "AuditEnvelope",
      })
    )[0];
  const elm = await generate("elm", {
    module: "Audit.Wire",
    "just-types": true,
  });
  assert.equal(elm.name, "Wire.elm");
  assert.match(elm.text, /^module Audit\.Wire exposing \(\.\.\)/);
  assert.match(elm.text, /import Array exposing \(Array\)/);
  const hs = await generate("haskell", {
    module: "Audit.Wire",
    "just-types": true,
  });
  assert.equal(hs.name, "Wire.hs");
  assert.match(hs.text, /module Audit\.Wire where/);
  assert.doesNotMatch(hs.text, /decodeTopLevel|instance FromJSON/);
  const hsFull = await generate("haskell");
  assert.match(hsFull.text, /parseText _ = fail/);
  const flow = await generate("flow", {
    readonly: true,
    converters: "all-objects",
  });
  assert.match(flow.text, /\+wire_id:/);
  assert.match(flow.text, /Object\.hasOwn\(/);
  assert.match(
    flow.text,
    /module\.exports = \{\n(?:[^}]*\n)?\s+to\w+,[^}]*\n\s+to\w+,/,
  );
  await assert.rejects(
    generate("flow", {
      "nice-property-names": true,
      "runtime-typecheck": false,
    }),
    /运行时转换/,
  );
});

test("Objective-C headers and implementation match and PHP and Pike retain model conversion", async () => {
  const schema = {
    type: "object",
    properties: {
      result: { anyOf: [{ type: "string" }, { type: "integer" }] },
      entry: {
        type: "object",
        properties: { count: { type: "integer" } },
        required: ["count"],
      },
    },
    required: ["entry"],
  };
  const generate = (format, options) =>
    generateModelFiles({
      schema,
      format,
      options,
      name: "AuditEnvelope",
    });
  const objc = await generate("objc", {
    "class-prefix": "API",
    functions: true,
  });
  assert.deepEqual(
    objc.map(({ name }) => name),
    ["APIAuditEnvelope.h", "APIAuditEnvelope.m"],
  );
  assert.match(objc[1].text, /#import "APIAuditEnvelope.h"/);
  assert.match(objc[1].text, /if \(error == NULL\) error = &localError/);
  const [php] = await generate("php", { "fast-get": true, "with-set": true });
  assert.match(php.text, /private int\|string\|null \$result/);
  assert.match(php.text, /\$obj->\{'result'\} \?\? null/);
  assert.doesNotMatch(php.text, /::validate\w+\(\$this->\w+, true\)/);
  const [pike] = await generate("pike");
  assert.equal(pike.name, "AuditEnvelope.pmod");
  assert.match(pike.text, /result\.entry = \w+_from_JSON\(json\["entry"\]\);/);
});

test("Scala 3 frameworks and Smithy generate named artifacts with intact field names", async () => {
  const schema = {
    type: "object",
    properties: {
      "wire-id": { type: "string" },
      matrix: {
        type: "array",
        items: { type: "array", items: { type: "integer" } },
      },
      result: { anyOf: [{ type: "string" }, { type: "integer" }] },
    },
    required: ["wire-id", "matrix"],
  };
  const generate = (format, options) =>
    generateModelFiles({
      schema,
      format,
      options,
      name: "AuditEnvelope",
    });
  const [types] = await generate("scala3", { package: "audit.wire" });
  assert.equal(types.name, "AuditEnvelope.scala");
  assert.match(types.text, /^package audit\.wire/m);
  assert.doesNotMatch(types.text, /derives/);
  const [circe] = await generate("scala3", { framework: "circe" });
  const [upickle] = await generate("scala3", { framework: "upickle" });
  assert.match(circe.text, /derives Encoder\.AsObject, Decoder/);
  assert.match(upickle.text, /derives OptionPickler\.ReadWriter/);
  const [smithy] = await generate("smithy4a", { package: "audit.wire" });
  assert.equal(smithy.name, "AuditEnvelope.smithy");
  assert.match(smithy.text, /@jsonName\("wire-id"\)\n    @required/);
  assert.match(smithy.text, /@alloy#untagged\nunion /);
  assert.match(
    smithy.text,
    /list _Collection1 \{\n    member: _Collection2\n\}/,
  );
  await assert.rejects(
    generate("smithy4a", { package: "audit..wire" }),
    /命名空间/,
  );
});

test("Swift exports separate sources, preserves wire keys, and guards legacy Sendable conformance", async () => {
  const schema = {
    type: "object",
    properties: {
      http_api_id: { type: "string" },
      state: { enum: ["ready", "queued"] },
    },
    required: ["http_api_id", "state"],
  };
  const files = await generateModelFiles({
    schema,
    name: "AuditEnvelope",
    format: "swift",
    options: {
      "multi-file-output": true,
      "type-prefix": "Wire",
      "coding-keys": false,
      "coding-keys-protocol": "CaseIterable",
      "optional-enums": true,
      "swift5-compatibility": true,
      sendable: true,
    },
  });
  assert.equal(files[0].name, "WireAuditEnvelope.swift");
  assert.match(files[0].text, /case httpAPIID = "http_api_id"/);
  assert.match(
    files[0].text,
    /enum CodingKeys: String, CodingKey, CaseIterable/,
  );
  assert.match(
    files[0].text,
    /#if compiler\(>=5\.5\)\nextension WireAuditEnvelope: Sendable/,
  );
  assert.equal(
    files.filter((file) => file.text.includes("struct OptionallyDecodable"))
      .length,
    1,
  );
});

test("desktop exports respect the user's destination and cancellation, and preferences survive restart", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "native-window-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = path.join(root, "export.bin"),
    settings = path.join(root, "preferences.json");
  const chosen = [];
  let cancel = true;
  const store = {
    get: async (id) => {
      assert.equal(id, "fixture");
      return {
        id,
        name: "本地测试",
        requests: [
          {
            id: "one",
            name: "已选接口",
            url: "http://localhost/one",
            method: "GET",
          },
          {
            id: "two",
            name: "其他接口",
            url: "http://localhost/two",
            method: "GET",
          },
        ],
        documents: [],
        settings: {
          documentShares: [
            {
              id: "55555555-5555-4555-8555-555555555555",
              name: "筛选文档",
              kind: "custom",
              period: "permanent",
              access: "public",
              updatedAt: Date.now(),
              expiresAt: null,
              refs: ["http:one"],
              attributes: [],
            },
          ],
        },
      };
    },
  };
  const host = await openNativeHost({
    store,
    preferences: await openWorkbenchPreferences(settings),
    fileDialogs: {
      pickDirectory: async () => null,
      pickSaveFile: async ({ defaultName }) => {
        chosen.push(defaultName);
        return cancel ? null : target;
      },
    },
  });
  t.after(() => host.close());
  const { url, token } = localSession(host.session);
  const call = (name, body, headers = {}) =>
    fetch(new URL("/api/desktop/" + name, url), {
      method: "POST",
      headers: { "x-native-token": token, ...headers },
      body,
    });
  assert.equal(
    (await call("directory", null, { "x-native-token": "" })).status,
    403,
  );
  assert.equal(
    (await call("directory", null, { Origin: "https://example.com" })).status,
    403,
  );
  const xml = await call(
    "infer-xml",
    JSON.stringify({
      source: '<order code="A"><item>one</item><item>two</item></order>',
    }),
  );
  assert.equal(xml.status, 200);
  const schema = await xml.json();
  assert.deepEqual(schema.example, {
    order: { $: { code: "A" }, item: ["one", "two"] },
  });
  const pythonOptions = {
    "python-version": "3.7",
    "pydantic-base-model": true,
  };
  const pythonArgs = {
    format: "python",
    schemaMode: true,
    name: "AuditModel",
    schema: {
      type: "object",
      properties: { wireField: { type: "string" } },
      required: ["wireField"],
    },
    options: pythonOptions,
  };
  const python = await call("form-code", JSON.stringify(pythonArgs));
  assert.equal(python.status, 200);
  const [{ text: pythonCode }] = await python.json();
  assert.match(pythonCode, /class AuditModel\(BaseModel\):/);
  assert.match(pythonCode, /return AuditModel\(wire_field=wire_field\)/);
  assert.match(pythonCode, /result\["wireField"\]/);
  const unsupportedPython = await call(
    "form-code",
    JSON.stringify({
      ...pythonArgs,
      options: { ...pythonOptions, "python-version": "3.5" },
    }),
  );
  assert.equal(unsupportedPython.status, 400);
  assert.notEqual(
    (
      await call(
        "infer-xml",
        JSON.stringify({ source: "<!DOCTYPE order><order/>" }),
      )
    ).status,
    200,
  );
  assert.equal(await (await call("directory")).json(), null);
  await writeFile(target, "previous");
  const data = Uint8Array.of(0, 128, 255, 10, 0);
  assert.equal(
    await (await call("save-file?name=..%2Fsample.bin", data)).json(),
    false,
  );
  assert.equal(await readFile(target, "utf8"), "previous");
  cancel = false;
  assert.equal(
    await (await call("save-file?name=sample.bin", data)).json(),
    true,
  );
  assert.deepEqual(await readFile(target), Buffer.from(data));
  assert.deepEqual(chosen, ["sample.bin", "sample.bin"]);
  const { downloadToken } = await store.responseDownloads.receive([
    Buffer.from("first"),
    Buffer.from("second"),
  ]);
  const args = JSON.stringify({ token: downloadToken });
  cancel = true;
  assert.equal(await (await call("save-response", args)).json(), false);
  assert.deepEqual(await readFile(target), Buffer.from(data));
  cancel = false;
  assert.equal(await (await call("save-response", args)).json(), true);
  assert.equal(await readFile(target, "utf8"), "firstsecond");
  assert.equal(
    (await call("save-response", JSON.stringify({ token: "unknown" }))).status,
    400,
  );
  assert.equal(await readFile(target, "utf8"), "firstsecond");
  const exported = await call(
    "export-document",
    JSON.stringify({
      id: "fixture",
      format: "markdown",
      request: {
        name: "接口草稿",
        method: "GET",
        url: "http://127.0.0.1/sample",
        description: "示例内容",
      },
    }),
  );
  assert.equal(await exported.json(), true);
  assert.equal(chosen.at(-1), "接口草稿.md");
  assert.match(await readFile(target, "utf8"), /示例内容/);
  const shared = await call(
    "export-project-docs",
    JSON.stringify({
      id: "fixture",
      share: "55555555-5555-4555-8555-555555555555",
      format: "html",
      language: "zh-CN",
    }),
  );
  assert.equal(await shared.json(), true);
  assert.equal(chosen.at(-1), "筛选文档.html");
  const html = await readFile(target, "utf8");
  assert.match(html, /已选接口/);
  assert.doesNotMatch(html, /其他接口/);
  assert.equal(
    (await call("preference", JSON.stringify({ key: "theme", value: "dark" })))
      .status,
    200,
  );
  assert.deepEqual(await (await call("preferences")).json(), { theme: "dark" });
  assert.deepEqual((await openWorkbenchPreferences(settings)).read(), {
    theme: "dark",
  });
  assert.deepEqual((await readdir(root)).sort(), [
    "export.bin",
    "preferences.json",
  ]);
});

test("directory imports read only the folder the user picked and reject changed or unrecognized entries", async (t) => {
  const { chooseImportDirectory } = await import(
    "./native-import-directory.mjs"
  );
  const { mkdir, symlink } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(tmpdir(), "native-apipost-project-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dialogs = { pickDirectory: async () => dir };
  assert.equal(
    await chooseImportDirectory({ pickDirectory: async () => null }),
    null,
  );
  await mkdir(path.join(dir, "apis"));
  await writeFile(path.join(dir, "project.json"), '{"name":"导入"}');
  await writeFile(path.join(dir, "apis", "one.json"), '{"name":"接口"}');
  const source = await chooseImportDirectory(dialogs);
  assert.equal(source.name, path.basename(dir));
  assert.equal(source.document.format, "apipost-offline-directory-v1");
  assert.deepEqual(source.document.files.map((f) => f.path).sort(), [
    "apis/one.json",
    "project.json",
  ]);
  assert.equal(
    source.document.files.find((f) => f.path === "project.json").text,
    '{"name":"导入"}',
  );
  await writeFile(path.join(dir, "outside.txt"), "unused");
  await assert.rejects(chooseImportDirectory(dialogs), /未支持/);
  await rm(path.join(dir, "outside.txt"));
  if (process.platform !== "win32") {
    await symlink(
      path.join(dir, "project.json"),
      path.join(dir, "apis", "two.json"),
    );
    await assert.rejects(chooseImportDirectory(dialogs), /未支持/);
  }
});

test("native picker sends headers while open, then delivers its single result or error", async (t) => {
  const pathResult = Promise.withResolvers(),
    opened = Promise.withResolvers();
  let count = 0;
  const host = await openNativeHost({
    preferences: { close: async () => {} },
    fileDialogs: {
      async pickDirectory() {
        if (++count === 1) {
          opened.resolve();
          return pathResult.promise;
        }
        throw Error("系统目录不可用");
      },
    },
  });
  t.after(() => host.close());
  const { url, token } = localSession(host.session),
    request = () =>
      fetch(url.origin + "/api/desktop/directory", {
        method: "POST",
        headers: {
          "x-native-token": token,
          "x-native-dialog": "1",
          "content-type": "application/json",
        },
        body: "{}",
      });
  const pending = request();
  await opened.promise;
  try {
    const response = await Promise.race([
      pending,
      new Promise((_, reject) => {
        const timer = setTimeout(
          () =>
            reject(Error("Native picker headers were delayed until selection")),
          2000,
        );
        timer.unref();
      }),
    ]);
    assert.equal(response.headers.get("x-native-dialog"), "1");
    pathResult.resolve("/chosen");
    assert.deepEqual(await response.json(), { value: "/chosen" });
  } finally {
    pathResult.resolve(null);
  }
  assert.deepEqual(await (await request()).json(), { error: "系统目录不可用" });
  assert.equal(count, 2);
});

test("parallel launcher connects the authenticated window to its ready service and shuts down", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "locapi-launch-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const window = path.join(dir, "window.mjs");
  await writeFile(
    window,
    `
   import assert from 'node:assert/strict';
   const host=new URL(process.env.LOCAL_API_NATIVE_HOST);
   const secret=new URLSearchParams(host.hash.slice(1)).get('token');
   const api=(route,input,key=secret)=>fetch(host.origin+'/api/desktop/'+route,{method:'POST',headers:{'x-native-token':key},body:JSON.stringify(input)});
   assert.equal((await api('preferences',{},'wrong')).status,403);
   const address=new URL(process.env.LOCAL_API_NATIVE_SESSION);
   assert.notEqual(host.origin,address.origin);
   const token=new URLSearchParams(address.hash.slice(1)).get('token');
   const response=await fetch(address.origin+'/api/session',{headers:{'x-local-token':token}});
   assert.equal(response.status,200);
   const start={depth:0,last:"",escape:false,quoted:false};
   const formatted=await api("json-page",{text:"[12]",state:start});
   assert.equal(await formatted.json(),"[\\n    12\\n]");
   assert.equal((await api("json-page",{text:"x".repeat(65538),state:start})).status,400);
   console.log('window connected');
 `,
  );
  const code =
    "import {launchWorkbench} from " +
    JSON.stringify(new URL("./native-launch.mjs", import.meta.url).href) +
    ";await launchWorkbench(process.execPath,undefined,{args:[" +
    JSON.stringify(window) +
    "]})";
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--input-type=module", "-e", code],
    {
      env: { ...process.env, LOCAL_API_DESKTOP_DATA: dir },
      timeout: 30000,
      windowsHide: true,
    },
  );
  assert.match(stdout, /window connected/);
});

test("the authenticated workspace signal or shutdown releases pending startup work", async (t) => {
  const start = () =>
    openNativeHost({ preferences: { close: async () => {} }, fileDialogs: {} });
  const host = await start();
  t.after(() => host.close());
  const { url, token } = localSession(host.session);
  const ready = (key) =>
    fetch(new URL("/api/desktop/workspace-ready", url), {
      method: "POST",
      headers: { "x-native-token": key },
      body: "{}",
    });
  let received = false;
  host.firstWorkspaceFrame.then(() => {
    received = true;
  });
  assert.equal((await ready("")).status, 403);
  assert.equal(received, false);
  assert.equal((await ready(token)).status, 200);
  await host.firstWorkspaceFrame;
  assert.equal(received, true);
  const hidden = await start();
  await hidden.close();
  await hidden.firstWorkspaceFrame;
});
