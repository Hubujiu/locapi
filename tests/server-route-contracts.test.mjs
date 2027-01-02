import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/server.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "locapi-routes-"));
  let app;
  t.after(async () => {
    try {
      await app?.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  app = await createApp({ root, port: 0 });
  const headers = {
    "content-type": "application/json",
    "x-local-token": app.token,
  };
  const projects = app.url + "/api/projects";
  const created = await fetch(projects, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Route contracts" }),
  });
  assert.ok(created.ok);
  const { id } = await created.json();
  const url = projects + "/" + id;
  const read = async () => {
    const res = await fetch(url, { headers });
    assert.equal(res.status, 200);
    return res.json();
  };
  const restart = async () => {
    await app.close();
    app = await createApp({ root, port: 0 });
    return app.store.get(id);
  };
  return { projects, url, headers, read, restart };
}

test("sample preserves schema dispatch, errors and project state", async (t) => {
  const { projects, url, headers, read } = await fixture(t);
  const before = await read();
  const sample = url + "/sample";
  const post = (data, endpoint = sample) =>
    fetch(endpoint, { method: "POST", headers, body: JSON.stringify(data) });
  const schema = { type: "integer", default: 17 };
  for (const [data, expected] of [
    [{}, ""],
    [{ schema: null }, ""],
    [{ schema: { type: "boolean", default: false } }, false],
    [{ schema: { type: "integer", default: 0 } }, 0],
    [{ schema }, 17],
    [{ schema, socketioExample: true }, 17],
    [
      {
        schema: { type: "string", "x-schema-mock": "fixed" },
        socketioExample: true,
      },
      "fixed",
    ],
  ]) {
    const res = await post(data);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^application\/json/);
    assert.deepEqual(await res.json(), { sample: expected });
  }
  const invalid = await post({
    schema: { type: "integer", default: "x" },
    socketioExample: true,
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /默认值/);
  for (const res of [
    await fetch(sample, { headers }),
    await post({}, url + "/sample-unknown"),
  ]) {
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: "API not found" });
  }
  assert.equal((await post({}, projects + "/missing/sample")).status, 404);
  const denied = await fetch(sample, { method: "POST", body: "{" });
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "Session token required" });
  const bad = await fetch(sample, { method: "POST", headers, body: "{" });
  assert.equal(bad.status, 400);
  assert.equal(typeof (await bad.json()).error, "string");
  assert.deepEqual(await read(), before);
});

test("execute rejects invalid options before sending and releases the run ID for reuse", async (t) => {
  const { url, headers, read } = await fixture(t);
  let hits = 0;
  const target = createServer((_req, res) => {
    hits++;
    res.end("中".repeat(262143));
  });
  await new Promise((resolve, reject) =>
    target.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const runId = "contract-reuse";
  const request = {
    method: "GET",
    url: "http://127.0.0.1:" + target.address().port,
  };
  const execute = (recognizeMock) =>
    fetch(url + "/execute", {
      method: "POST",
      headers: { ...headers, "x-locapi-frame": "1" },
      body: JSON.stringify({ request, runId, recognizeMock }),
    });
  const invalid = await execute("false");
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get("x-locapi-frame"), null);
  assert.deepEqual(await invalid.json(), {
    error: "请求 Mock 识别选项必须为布尔值",
  });
  assert.equal(hits, 0);
  assert.equal((await read()).history.length, 0);
  const result = await execute(false);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("x-locapi-frame"), null);
  const reply = await result.json();
  assert.equal(reply.runId, runId);
  assert.equal(reply.status, 200);
  assert.equal(reply.body, "中".repeat(262143));
  assert.equal(hits, 1);
  assert.deepEqual(
    (await read()).history.map((row) => row.runId),
    [runId],
  );
});

test("execute sends once and keeps desktop framing out of saved history", async (t) => {
  const { url, headers, read, restart } = await fixture(t);
  const seen = [];
  const text = "中".repeat(262144);
  const target = createServer((req, res) => {
    seen.push([req.method, req.url]);
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(text);
  });
  await new Promise((resolve, reject) =>
    target.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const request = {
    method: "GET",
    url: "http://127.0.0.1:" + target.address().port + "/echo?q=1",
  };
  const rejected = await fetch(url + "/execute", {
    method: "POST",
    headers,
    body: JSON.stringify({ request, runId: "" }),
  });
  assert.equal(rejected.status, 400);
  assert.deepEqual(await rejected.json(), { error: "运行标识无效或正在使用" });
  assert.deepEqual(seen, []);
  assert.equal((await read()).history.length, 0);
  const runs = [];
  for (const framed of [false, true]) {
    const res = await fetch(url + "/execute", {
      method: "POST",
      headers: framed ? { ...headers, "x-locapi-frame": "1" } : headers,
      body: JSON.stringify({ request }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-locapi-frame"), framed ? "1" : null);
    if (framed) {
      const wire = await res.text();
      const split = wire.indexOf("\n");
      const meta = JSON.parse(wire.slice(0, split));
      runs.push(meta.runId);
      assert.equal(meta.status, 200);
      assert.ok(!Object.hasOwn(meta, "body"));
      assert.equal(wire.slice(split + 1), text);
      assert.equal(
        Number(res.headers.get("content-length")),
        Buffer.byteLength(wire),
      );
    } else {
      const reply = await res.json();
      runs.push(reply.runId);
      assert.equal(reply.status, 200);
      assert.equal(reply.body, text);
    }
    const { history } = await read();
    assert.equal(history.length, framed ? 2 : 1);
    assert.equal(history[0].source, "manual");
    assert.equal(history[0].runId, runs.at(-1));
    assert.equal(history[0].response.body, text);
  }
  assert.deepEqual(seen, [
    ["GET", "/echo?q=1"],
    ["GET", "/echo?q=1"],
  ]);
  assert.ok(runs.every(Boolean));
  assert.notEqual(runs[0], runs[1]);
  const saved = await restart();
  assert.deepEqual(
    saved.history.map((row) => row.runId),
    runs.reverse(),
  );
  for (const row of saved.history) {
    assert.equal(row.response.body, text);
    assert.ok(row.response.timing.totalMs >= 0);
    assert.equal(row.response.timing.phases.tls.reason, "no_tls");
  }
});

test("gRPC schema and request example agree without changing the project", async (t) => {
  const { url, headers, read } = await fixture(t);
  const before = await read();
  const proto =
    'syntax = "proto3"; package demo; message Item { string name = 1; } service Catalog { rpc Get(Item) returns (Item); }';
  const post = (action, data) =>
    fetch(url + "/" + action, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    });
  const schema = await post("grpc-schema", { proto });
  assert.equal(schema.status, 200);
  const inspected = await schema.json();
  assert.equal(inspected.externalImports, false);
  assert.match(inspected.sha256, /^[0-9a-f]{64}$/);
  const input = { proto, service: "demo.Catalog", method: "Get" };
  const example = await post("grpc-request-example", input);
  assert.equal(example.status, 200);
  const data = await example.json();
  assert.equal(data.sha256, inspected.sha256);
  assert.equal(data.requestType, "demo.Item");
  assert.equal(typeof data.example.name, "string");
  const missing = await post("grpc-request-example", {
    ...input,
    method: "Missing",
  });
  assert.equal(missing.status, 400);
  assert.deepEqual(await missing.json(), { error: "gRPC方法不存在" });
  const invalid = await post("grpc-schema", { proto: "invalid" });
  assert.equal(invalid.status, 400);
  assert.equal(typeof (await invalid.json()).error, "string");
  assert.deepEqual(await read(), before);
});

test("project lookups preserve cache, method and path rules", async (t) => {
  const { url, headers } = await fixture(t);
  const get = (path, method = "GET") => fetch(url + path, { headers, method });
  const recent = await get("/recent-saved-definitions");
  assert.equal(recent.status, 200);
  assert.equal(recent.headers.get("cache-control"), "no-store");
  const denied = await get("/recent-saved-definitions", "POST");
  assert.equal(denied.status, 405);
  assert.equal(denied.headers.get("allow"), "GET");
  assert.equal((await get("/recent-saved-definitions?extra=1")).status, 400);
  const reports = await get("/load-reports");
  assert.equal(reports.headers.get("cache-control"), "no-store");
  assert.deepEqual(await reports.json(), { records: [] });
  assert.equal((await get("/load-reports/missing")).status, 404);
  assert.equal((await get("/load-reports?extra=1")).status, 400);
});

test("project previews parse inputs without saving definitions or history", async (t) => {
  const { url, headers, read } = await fixture(t);
  const before = await read();
  const preview = async (action, data, status = 200) => {
    const res = await fetch(url + "/" + action + "-preview", {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    });
    const result = await res.json();
    assert.equal(res.status, status, action + ": " + JSON.stringify(result));
    return result;
  };
  assert.deepEqual(await preview("error-codes", { source: "404:Missing" }), {
    codes: [{ code: 404, label: "Missing" }],
  });
  const rows = await preview("dictionary", {
    format: "json",
    source: '{"order_id":"Order"}',
    naming: "camel",
  });
  assert.equal(rows[0].entry.key, "orderId");
  assert.equal(rows[0].duplicate, false);
  assert.deepEqual(
    await preview("dynamic", { spec: { source: "fixed", value: "abc" } }),
    { value: "abc" },
  );
  assert.deepEqual(
    await preview("function", {
      function: { name: "double", body: "return args[0] * 2;" },
      value: 3,
    }),
    { value: 6, logs: [] },
  );
  assert.deepEqual(await preview("mock", {}, 400), {
    error: "Mock 预览缺少接口响应定义",
  });
  assert.deepEqual(await read(), before);
});

test("code and project exports keep their scopes and never execute the request", async (t) => {
  const { url, headers, read } = await fixture(t);
  const before = await read();
  const post = (action, data) =>
    fetch(url + "/" + action, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    });
  let sends = 0;
  const target = createServer((req, res) => {
    sends++;
    res.end();
  });
  await new Promise((resolve, reject) =>
    target.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const request = {
    url: "http://127.0.0.1:" + target.address().port + "/orders",
    method: "GET",
  };
  const curl = await (await post("curl", { request })).json();
  assert.ok(curl.curl.includes(request.url));
  const draft = await post("curl-draft", { document: curl.curl });
  assert.equal(draft.status, 200);
  assert.equal((await draft.json()).url, request.url);
  const input = { request, target: "node", client: "fetch" };
  const code = await (await post("code-generation", input)).json();
  assert.equal(code.client, input.client);
  assert.ok(code.code.includes(request.url));
  assert.equal(
    (await post("code-generation", { ...input, client: "unknown" })).status,
    400,
  );
  const get = (path) => fetch(url + path, { headers });
  assert.equal((await get("/export-preview")).status, 405);
  assert.equal((await post("export-selection/extra", {})).status, 404);
  assert.equal((await post("export-preview?unexpected=1", {})).status, 400);
  assert.equal((await get("/export?format=backup&format=native")).status, 400);
  const backup = await (await get("/export?format=backup")).json();
  assert.equal(backup.id, before.id);
  assert.deepEqual(backup.history, before.history);
  assert.equal(sends, 0);
  assert.deepEqual(await read(), before);
});

test("project update and history errors do not replace saved content", async (t) => {
  const { url, headers, read, restart } = await fixture(t);
  const change = (path, method, data) =>
    fetch(url + path, { method, headers, body: JSON.stringify(data) });
  const initial = await read();
  const updated = await change("", "PUT", { ...initial, name: "Saved" });
  assert.equal(updated.status, 200);
  const saved = await read();
  assert.equal(saved.name, "Saved");
  const invalid = await change("", "PUT", { ...saved, documents: [null] });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, "文档格式无效");
  const stale = await change("", "PUT", { ...initial, name: "Stale" });
  assert.equal(stale.status, 400);
  const unconfirmed = await change("/sent-history", "DELETE", {
    ids: ["missing"],
  });
  assert.equal(unconfirmed.status, 400);
  const outdated = await change("/sent-history", "DELETE", {
    ids: ["missing"],
    confirm: true,
    revision: saved.revision,
  });
  assert.equal(outdated.status, 409);
  const badImport = await change("/import-url", "POST", {
    url: "file:///invalid",
  });
  assert.equal(badImport.status, 400);
  assert.equal((await badImport.json()).import_rejected, true);
  const rejected = await change("/auto-imports", "PUT", {
    definitions: [],
    extra: true,
  });
  assert.equal(rejected.status, 400);
  assert.deepEqual(await read(), saved);
  assert.equal((await restart()).name, "Saved");
});

test("debug variable updates respect both fingerprints and session clearing", async (t) => {
  const { url, headers, read } = await fixture(t);
  const initial = await read();
  const get = async () =>
    (await fetch(url + "/debug-variables", { headers })).json();
  const update = (state, variables) =>
    fetch(url + "/debug-variables", {
      method: "PUT",
      headers,
      body: JSON.stringify({ ...state, variables }),
    });
  const state = await get();
  assert.equal((await update(state, { order: "one" })).status, 200);
  const current = await get();
  assert.equal(current.variables.order, "one");
  assert.equal((await update(state, { order: "two" })).status, 400);
  assert.equal(
    (await update({ ...current, fingerprint: "stale" }, {})).status,
    400,
  );
  assert.deepEqual(await get(), current);
  assert.equal(
    (await fetch(url + "/clear-session", { headers, method: "POST" })).status,
    200,
  );
  assert.deepEqual((await get()).variables, state.variables);
  assert.deepEqual(await read(), initial);
});

test("only backup restore accepts project input above the ordinary 12 MiB limit", async (t) => {
  const { projects, url, headers } = await fixture(t);
  const backup = await (await fetch(url + "/export", { headers })).json();
  const payload =
    JSON.stringify({ document: backup }) + " ".repeat(12 * 1024 * 1024);
  const options = { method: "POST", headers, body: payload };
  const rejected = await fetch(projects, options);
  assert.equal(rejected.status, 400);
  assert.deepEqual(await rejected.json(), { error: "输入超过 12 MiB" });
  const accepted = await fetch(new URL("/api/restore", projects), options);
  assert.equal(accepted.status, 201);
  const restored = await accepted.json();
  assert.ok(restored.id);
  assert.notEqual(restored.id, backup.id);
});

test("plan validation and save do not send; a run sends once and survives restart", async (t) => {
  const { url, headers, read, restart } = await fixture(t);
  const before = await read();
  const post = (path, data) =>
    fetch(url + path, { method: "POST", headers, body: JSON.stringify(data) });
  let received = 0;
  const target = createServer((req, res) => {
    received++;
    res.end("done");
  });
  await new Promise((resolve, reject) =>
    target.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => new Promise((resolve) => target.close(resolve)));
  const plan = {
    name: "one local request",
    projectConfigRevision: before.configRevision,
    steps: [
      {
        request: {
          method: "GET",
          url: "http://127.0.0.1:" + target.address().port + "/plan",
        },
      },
    ],
  };
  const validation = await post("/plans-validate", plan);
  assert.equal(validation.status, 200);
  assert.equal((await validation.json()).valid, true);
  assert.deepEqual(await read(), before);
  const saved = await post("/plans", plan);
  assert.equal(saved.status, 200);
  const definition = await saved.json();
  assert.ok(definition.id);
  assert.equal((await post("/plans-validate", plan)).status, 400);
  assert.equal(received, 0);
  const run = await post("/run", { planId: definition.id });
  assert.equal(run.status, 200);
  assert.equal((await run.json()).status, "passed");
  assert.equal(received, 1);
  const reopened = await restart();
  assert.equal(reopened.plans.length, 1);
  assert.equal(reopened.runs.length, 1);
  assert.equal(reopened.runs[0].source, "manual");
});

test("unmatched protocol and database methods still reach the API fallback", async (t) => {
  const { url, headers, read } = await fixture(t);
  const before = await read();
  for (const action of [
    "grpc-definitions",
    "socketio-definitions",
    "socketio-sessions",
    "database-connections",
  ]) {
    const r = await fetch(url + "/" + action, { headers, method: "PATCH" });
    assert.equal(r.status, 404, action);
    assert.deepEqual(await r.json(), { error: "API not found" });
  }
  const unknown = await fetch(url + "/socketio-sessions/missing/unknown", {
    headers,
    method: "POST",
    body: "{}",
  });
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "API not found" });
  for (const action of [
    "grpc-definitions",
    "socketio-definitions",
    "database-connections",
    "grpc-runs",
    "socketio-runs",
    "protocol-runs",
  ]) {
    const r = await fetch(url + "/" + action, { headers });
    assert.equal(r.status, 200, action);
    assert.deepEqual(await r.json(), []);
  }
  assert.deepEqual(await read(), before);
});

test("MCP configuration changes stay within the service instance", async (t) => {
  const first = await fixture(t),
    second = await fixture(t);
  const config = async (app, data) => {
    const response = await fetch(new URL("/api/mcp/config", app.url), {
      headers: app.headers,
      method: data ? "POST" : "GET",
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const id = (await first.read()).id;
  const other = await config(second);
  const grant = await config(first, {
    enabled: true,
    write: false,
    execute: true,
    projects: [id],
  });
  assert.equal(grant.enabled, true);
  assert.equal(grant.execute, false);
  assert.ok(grant.token);
  const disabled = await config(first, { enabled: false, projects: [] });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.token, "");
  assert.deepEqual(await config(second), other);
});

test("desktop framing counts UTF-16 code units and rejects unpaired surrogates", async () => {
  const { canFrameBody } = await import(
    "../src/shared/project-api-contract.js"
  );
  assert.equal(canFrameBody(undefined), false);
  assert.equal(canFrameBody("中".repeat(262143)), false);
  assert.equal(canFrameBody("😀".repeat(131072)), true);
  assert.equal(canFrameBody("a".repeat(262143) + "\ud800"), false);
  assert.equal(canFrameBody("\udfff" + "a".repeat(262143)), false);
});
