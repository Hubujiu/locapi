import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { credentials } from "@grpc/grpc-js";
import { createGrpcClient } from "../src/grpc.mjs";
import { compileGrpcSchema, normalizeGrpcSource } from "../src/grpc-schema.mjs";
import { normalizeGrpcScriptContext } from "../src/grpc-script-context.mjs";

test("vendored reflection interfaces and license match the installed upstream package", async () => {
  const source = new URL("../node_modules/@grpc/reflection/", import.meta.url);
  const vendor = new URL("../src/vendor/", import.meta.url);
  const pairs = ["v1", "v1alpha"].map((version) => [
    "build/proto/grpc/reflection/" + version + "/reflection.proto",
    "grpc-reflection-" + version + ".proto",
  ]);
  pairs.push(["LICENSE", "GRPC-REFLECTION-LICENSE.txt"]);
  for (const [upstream, copy] of pairs) {
    const [original, current] = await Promise.all([
      readFile(new URL(upstream, source), "utf8"),
      readFile(new URL(copy, vendor), "utf8"),
    ]);
    assert.equal(
      current.replaceAll("\r\n", "\n"),
      original.replaceAll("\r\n", "\n"),
    );
  }
});

test("gRPC source limits use UTF-8 bytes across all files and structural method counts", () => {
  const full = "界".repeat(21845) + "A";
  assert.equal(Buffer.byteLength(full), 65536);
  assert.equal(normalizeGrpcSource({ proto: full }).proto, full);
  assert.throws(() => normalizeGrpcSource({ proto: full + "A" }), /64KiB/);
  const files = { "a.proto": full, "b.proto": full, "c.proto": full };
  assert.doesNotThrow(() => normalizeGrpcSource({ proto: full, files }));
  assert.throws(
    () =>
      normalizeGrpcSource({ proto: full, files: { ...files, "d.proto": "A" } }),
    /256KiB/,
  );
  const extras = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [i + ".proto", "A"]),
  );
  assert.doesNotThrow(() => normalizeGrpcSource({ proto: "A", files: extras }));
  assert.throws(
    () =>
      normalizeGrpcSource({ proto: "A", files: { ...extras, "z.proto": "A" } }),
    /32/,
  );
  const schema = { value: "界".repeat(87377) + "A" };
  assert.equal(Buffer.byteLength(JSON.stringify(schema)), 262144);
  assert.doesNotThrow(() => normalizeGrpcSource({ schema }));
  assert.throws(
    () => normalizeGrpcSource({ schema: { value: schema.value + "A" } }),
    /256KiB/,
  );
  const methodSource = (n) =>
    'syntax="proto3"; message N {} service S {' +
    Array.from({ length: n }, (_, i) => "rpc R" + i + "(N) returns(N);").join(
      " ",
    ) +
    "}";
  assert.equal(compileGrpcSchema(methodSource(1000)).methods.size, 1000);
  assert.throws(() => compileGrpcSchema(methodSource(1001)), /1000/);
});

test("gRPC schema cache retains eight compilations and retires the oldest", () => {
  const source = (n) =>
    'syntax="proto3"; message N {} service S' + n + " {rpc Say(N) returns(N);}";
  const first = compileGrpcSchema(source(0));
  for (let i = 1; i < 8; i++) compileGrpcSchema(source(i));
  assert.equal(compileGrpcSchema(source(0)), first);
  compileGrpcSchema(source(8));
  assert.notEqual(compileGrpcSchema(source(0)), first);
});

test("real grpc-js channels disable environment proxying and automatic retries", (t) => {
  const client = createGrpcClient(
    { target: "127.0.0.1:1" },
    credentials.createInsecure(),
  );
  t.after(() => client.close());
  const { options } = client.getChannel().internalChannel;
  assert.equal(options["grpc.enable_http_proxy"], 0);
  assert.equal(options["grpc.enable_retries"], 0);
});

test("gRPC script envelopes count an entire message graph and bound every identity", () => {
  const context = (messages) => ({
    protocol: "grpc",
    phase: "before",
    request: {
      target: "local",
      service: "S",
      method: "R",
      timeoutMs: 100,
      messages,
    },
  });
  const nested = (depth) =>
    Array.from({ length: depth }).reduce((value) => ({ value }), "x");
  assert.doesNotThrow(() => normalizeGrpcScriptContext(context([nested(63)])));
  assert.throws(
    () => normalizeGrpcScriptContext(context([nested(64)])),
    /超限/,
  );
  const list = Array(9997).fill(0);
  const exact = context([{ list }, { list: [...list, 0] }]);
  assert.doesNotThrow(() => normalizeGrpcScriptContext(exact));
  exact.request.messages[1].list.push(0);
  assert.throws(() => normalizeGrpcScriptContext(exact), /超限/);
  for (const field of ["target", "service", "method"]) {
    const value = context([{}]);
    value.request[field] = "X".repeat(2048);
    assert.doesNotThrow(() => normalizeGrpcScriptContext(value));
    value.request[field] += "X";
    assert.throws(() => normalizeGrpcScriptContext(value), /超限/);
  }
});
