import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/server.mjs";
import { executeRequest } from "../src/runtime.mjs";
import { httpTimingRows } from "../src/shared/http-timing-view.js";
import { captureOnceResponseExample } from "../src/shared/http-debug-example-model.js";
import {
  generateJavaScriptModel,
  generateModelFiles,
  generatePythonModel,
} from "../desktop/model-code-languages.mjs";

async function listen(server, host = "127.0.0.1") {
  await new Promise((resolve) => server.listen(0, host, resolve));
  return server.address().port;
}

async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

async function startWorkbench(dataDir) {
  const app = await createApp({ dataDir, host: "127.0.0.1", port: 0 });
  const api = async (urlPath, method = "GET", body) => {
    const res = await fetch(`${app.url}${urlPath}`, {
      method,
      headers: {
        "x-local-token": app.token,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  };
  return { app, base: app.url, api };
}

test("Batch 2 · network-timing reports real HTTP/HTTPS phases, IP literal skip, non-TLS skip, DNS lookup, and connection reuse", async (t) => {
  const httpServer = http.createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(200, {
        "content-type": "application/json",
        connection: req.headers.connection || "keep-alive",
      });
      res.write('{"part":1,');
      setTimeout(() => {
        res.end('"part2":2}');
      }, 25);
    }, 35);
  });
  const httpPort = await listen(httpServer);
  t.after(() => closeServer(httpServer));

  const [cert, key] = await Promise.all([
    readFile(path.resolve("tests/fixtures/localhost.crt")),
    readFile(path.resolve("tests/fixtures/localhost.key")),
  ]);
  const httpsServer = https.createServer({ cert, key }, (req, res) => {
    setTimeout(() => {
      res.writeHead(200, {
        "content-type": "text/plain",
        connection: "keep-alive",
      });
      res.write("tls-");
      setTimeout(() => {
        res.end("ok");
      }, 20);
    }, 25);
  });
  const httpsPort = await listen(httpsServer);
  t.after(() => closeServer(httpsServer));

  // 1. Fresh HTTP to IP literal (127.0.0.1): DNS is not_applicable(ip_literal), connect measured, TLS not_applicable(no_tls), TTFB & download measured
  const freshHttp = await executeRequest({
    method: "GET",
    url: `http://127.0.0.1:${httpPort}/slow`,
    headers: [],
    query: [],
    timeout: 5000,
    keepAlive: true,
  });
  assert.equal(freshHttp.status, 200);
  assert.ok(freshHttp.timing, "expected timing payload");
  assert.equal(freshHttp.timing.protocol, "1.1");
  assert.equal(freshHttp.timing.reusedConnection, false);
  assert.equal(freshHttp.timing.phases.dns.status, "not_applicable");
  assert.equal(freshHttp.timing.phases.dns.reason, "ip_literal");
  assert.equal(freshHttp.timing.phases.connect.status, "measured");
  assert.ok(freshHttp.timing.phases.connect.durationMs >= 0);
  assert.equal(freshHttp.timing.phases.tls.status, "not_applicable");
  assert.equal(freshHttp.timing.phases.tls.reason, "no_tls");
  assert.equal(freshHttp.timing.phases.ttfb.status, "measured");
  assert.ok(
    freshHttp.timing.phases.ttfb.durationMs >= 15,
    `expected ttfb >= 15ms, got ${freshHttp.timing.phases.ttfb.durationMs}`,
  );
  assert.equal(freshHttp.timing.phases.download.status, "measured");
  assert.ok(
    freshHttp.timing.phases.download.durationMs >= 10,
    `expected download >= 10ms, got ${freshHttp.timing.phases.download.durationMs}`,
  );
  assert.equal(freshHttp.duration, freshHttp.timing.totalMs);
  assert.ok(
    freshHttp.timing.totalMs >=
      freshHttp.timing.phases.ttfb.durationMs +
        freshHttp.timing.phases.download.durationMs -
        5,
    "totalMs should cover measured phases",
  );

  // 2. Second HTTP request to same IP with keepAlive: DNS and connect reported as reused
  const reusedHttp = await executeRequest({
    method: "GET",
    url: `http://127.0.0.1:${httpPort}/slow-reused`,
    headers: [],
    query: [],
    timeout: 5000,
    keepAlive: true,
  });
  assert.equal(reusedHttp.status, 200);
  assert.equal(reusedHttp.timing.reusedConnection, true);
  assert.equal(reusedHttp.timing.phases.dns.status, "reused");
  assert.equal(reusedHttp.timing.phases.connect.status, "reused");
  assert.equal(reusedHttp.timing.phases.tls.status, "not_applicable");
  assert.equal(reusedHttp.timing.phases.ttfb.status, "measured");
  assert.equal(reusedHttp.timing.phases.download.status, "measured");

  // 3. Fresh HTTP to localhost hostname (keepAlive: false): DNS measured
  const hostnameHttp = await executeRequest({
    method: "GET",
    url: `http://localhost:${httpPort}/dns`,
    headers: [],
    query: [],
    timeout: 5000,
    keepAlive: false,
  });
  assert.equal(hostnameHttp.status, 200);
  assert.equal(hostnameHttp.timing.phases.dns.status, "measured");
  assert.ok(hostnameHttp.timing.phases.dns.durationMs >= 0);
  assert.equal(hostnameHttp.timing.phases.connect.status, "measured");
  assert.equal(hostnameHttp.timing.phases.tls.status, "not_applicable");

  // 4. Fresh HTTPS to 127.0.0.1: TLS handshake measured; second keepAlive request reuses TLS & TCP
  const freshHttps = await executeRequest({
    method: "GET",
    url: `https://127.0.0.1:${httpsPort}/secure`,
    headers: [],
    query: [],
    timeout: 5000,
    keepAlive: true,
    tls: { ca: cert.toString("utf8") },
  });
  assert.equal(freshHttps.status, 200);
  assert.equal(freshHttps.body, "tls-ok");
  assert.equal(freshHttps.timing.protocol, "1.1");
  assert.equal(freshHttps.timing.reusedConnection, false);
  assert.equal(freshHttps.timing.phases.dns.status, "not_applicable");
  assert.equal(freshHttps.timing.phases.connect.status, "measured");
  assert.equal(freshHttps.timing.phases.tls.status, "measured");
  assert.ok(freshHttps.timing.phases.tls.durationMs >= 0);
  assert.equal(freshHttps.timing.phases.ttfb.status, "measured");
  assert.equal(freshHttps.timing.phases.download.status, "measured");

  const reusedHttps = await executeRequest({
    method: "GET",
    url: `https://127.0.0.1:${httpsPort}/secure-reused`,
    headers: [],
    query: [],
    timeout: 5000,
    keepAlive: true,
    tls: { ca: cert.toString("utf8") },
  });
  assert.equal(reusedHttps.status, 200);
  assert.equal(reusedHttps.timing.reusedConnection, true);
  assert.equal(reusedHttps.timing.phases.dns.status, "reused");
  assert.equal(reusedHttps.timing.phases.connect.status, "reused");
  assert.equal(reusedHttps.timing.phases.tls.status, "reused");
  assert.equal(reusedHttps.timing.phases.ttfb.status, "measured");

  // 5. Presentation helper formats all phase states cleanly
  const freshRows = httpTimingRows(freshHttp.timing);
  assert.equal(
    freshRows.find((r) => r.key === "dns").valueText,
    "未发生（IP 直连）",
  );
  assert.equal(
    freshRows.find((r) => r.key === "tls").valueText,
    "未发生（无 TLS）",
  );
  const reusedRows = httpTimingRows(reusedHttps.timing);
  assert.equal(
    reusedRows.find((r) => r.key === "connect").valueText,
    "未发生（复用连接）",
  );
  assert.equal(
    reusedRows.find((r) => r.key === "tls").valueText,
    "未发生（复用连接）",
  );
});

test("Batch 2 · cookie-capture independently captures response cookies without auto-sending and persists across restart", async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "law-batch2-cookie-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const receivedCookies = [];
  const target = http.createServer((req, res) => {
    receivedCookies.push(req.headers.cookie ?? null);
    if (req.url === "/login") {
      res.writeHead(200, {
        "content-type": "application/json",
        "set-cookie": [
          "sid=captured_123; Path=/; HttpOnly",
          "theme=dark; Path=/",
        ],
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, {
      "content-type": "application/json",
      "set-cookie": "ignored_cookie=nope; Path=/",
    });
    res.end(
      JSON.stringify({ ok: true, sawCookie: req.headers.cookie ?? null }),
    );
  });
  const targetPort = await listen(target);
  t.after(() => closeServer(target));

  let wb = await startWorkbench(dataDir);
  t.after(() => wb.app.close());

  const created = await wb.api("/api/projects", "POST", {
    name: "Cookie Capture Project",
  });
  assert.equal(created.status, 201);
  const project = created.data;
  const devEnvId = project.environments[0].id;
  const stagingEnvId = "staging-env";
  const updated = await wb.api(`/api/projects/${project.id}`, "PUT", {
    ...project,
    environments: [
      ...project.environments,
      { id: stagingEnvId, name: "Staging", variables: {} },
    ],
  });
  assert.equal(updated.status, 200);

  // Pre-seed a cookie in dev environment
  const initialJar = await wb.api(
    `/api/projects/${project.id}/cookies?environmentId=${encodeURIComponent(devEnvId)}`,
  );
  assert.equal(initialJar.status, 200);
  assert.equal(initialJar.data.enabled, false);
  assert.equal(initialJar.data.captureEnabled, false);

  const seeded = await wb.api(`/api/projects/${project.id}/cookies`, "POST", {
    environmentId: devEnvId,
    operation: "set",
    url: `http://127.0.0.1:${targetPort}/`,
    cookie: "preseed=do_not_send; Path=/",
    expectedRevision: initialJar.data.revision,
  });
  assert.equal(seeded.status, 200);
  assert.equal(seeded.data.cookies.length, 1);

  // Enable ONLY captureEnabled (auto-send enabled stays false)
  const configured = await wb.api(
    `/api/projects/${project.id}/cookies`,
    "POST",
    {
      environmentId: devEnvId,
      operation: "configure",
      enabled: false,
      captureEnabled: true,
      expectedRevision: seeded.data.revision,
    },
  );
  assert.equal(configured.status, 200);
  assert.equal(configured.data.enabled, false);
  assert.equal(configured.data.captureEnabled, true);

  // Send request through product /execute endpoint
  const exec1 = await wb.api(`/api/projects/${project.id}/execute`, "POST", {
    environmentId: devEnvId,
    request: {
      id: "req-login",
      name: "Login",
      method: "GET",
      url: `http://127.0.0.1:${targetPort}/login`,
      headers: [],
      query: [],
    },
  });
  assert.equal(exec1.status, 200);
  assert.equal(exec1.data.status, 200);
  // Target server MUST NOT receive any automatically attached Cookie header
  assert.equal(receivedCookies[0], null);

  // Restart workbench server completely and verify persistence + environment isolation
  await wb.app.close();
  wb = await startWorkbench(dataDir);

  const afterRestartDev = await wb.api(
    `/api/projects/${project.id}/cookies?environmentId=${encodeURIComponent(devEnvId)}`,
  );
  assert.equal(afterRestartDev.status, 200);
  assert.equal(afterRestartDev.data.enabled, false);
  assert.equal(afterRestartDev.data.captureEnabled, true);
  const devCookies = Object.fromEntries(
    afterRestartDev.data.cookies.map((c) => [c.key, c.value]),
  );
  assert.equal(devCookies.preseed, "do_not_send");
  assert.equal(devCookies.sid, "captured_123");
  assert.equal(devCookies.theme, "dark");

  const afterRestartStaging = await wb.api(
    `/api/projects/${project.id}/cookies?environmentId=${encodeURIComponent(stagingEnvId)}`,
  );
  assert.equal(afterRestartStaging.status, 200);
  assert.equal(afterRestartStaging.data.enabled, false);
  assert.equal(afterRestartStaging.data.captureEnabled, false);
  assert.equal(afterRestartStaging.data.cookies.length, 0);

  // Reverse combination: enabled=true, captureEnabled=false sends cookies but ignores new Set-Cookie
  const sendOnly = await wb.api(`/api/projects/${project.id}/cookies`, "POST", {
    environmentId: devEnvId,
    operation: "configure",
    enabled: true,
    captureEnabled: false,
    expectedRevision: afterRestartDev.data.revision,
  });
  assert.equal(sendOnly.status, 200);
  assert.equal(sendOnly.data.enabled, true);
  assert.equal(sendOnly.data.captureEnabled, false);

  const exec2 = await wb.api(`/api/projects/${project.id}/execute`, "POST", {
    environmentId: devEnvId,
    request: {
      id: "req-check",
      name: "Check",
      method: "GET",
      url: `http://127.0.0.1:${targetPort}/check`,
      headers: [],
      query: [],
    },
  });
  assert.equal(exec2.status, 200);
  assert.match(receivedCookies[1] || "", /sid=captured_123/);
  assert.match(receivedCookies[1] || "", /preseed=do_not_send/);

  const finalDev = await wb.api(
    `/api/projects/${project.id}/cookies?environmentId=${encodeURIComponent(devEnvId)}`,
  );
  assert.equal(
    finalDev.data.cookies.some((c) => c.key === "ignored_cookie"),
    false,
    "response Set-Cookie must not be captured when captureEnabled is false",
  );
});

test("Batch 2 · http-response-code generates multi-language models from nested HTTP response schema with $ref", async () => {
  const responseSchema = {
    type: "object",
    required: ["orderId", "customer", "items", "total"],
    properties: {
      orderId: { type: "string" },
      status: { type: "string", enum: ["pending", "paid", "shipped"] },
      customer: {
        type: "object",
        required: ["name", "address"],
        properties: {
          name: { type: "string" },
          address: {
            type: "object",
            required: ["city", "zip"],
            properties: {
              city: { type: "string" },
              zip: { type: "string" },
            },
          },
        },
      },
      items: {
        type: "array",
        items: {
          type: "object",
          required: ["sku", "qty", "price"],
          properties: {
            sku: { type: "string" },
            qty: { type: "integer" },
            price: { $ref: "#/components/schemas/Money" },
          },
        },
      },
      total: { $ref: "#/components/schemas/Money" },
    },
    components: {
      schemas: {
        Money: {
          title: "Money",
          type: "object",
          required: ["currency", "amount"],
          properties: {
            currency: { type: "string" },
            amount: { type: "number" },
          },
        },
      },
    },
  };

  const py = await generatePythonModel({
    schema: responseSchema,
    name: "OrderResponse",
    options: {
      version: "3.7",
      classesOnly: false,
      pythonNames: true,
      pydantic: true,
    },
  });
  assert.match(py, /class OrderResponse\(BaseModel\)/);
  assert.match(py, /class Address\(BaseModel\)/);
  assert.match(py, /class Money\(BaseModel\)/);
  assert.match(py, /currency/);

  const js = await generateJavaScriptModel({
    schema: responseSchema,
    name: "OrderResponse",
    options: {
      acronyms: "pascal",
      converters: "top-level",
      input: "json",
      validate: true,
      ignoreUnknown: false,
    },
  });
  assert.match(js, /toOrderResponse/);
  assert.match(js, /"currency"/);

  const goFiles = await generateModelFiles({
    format: "go",
    schema: responseSchema,
    name: "OrderResponse",
    options: {
      packageName: "orders",
      tags: "json",
      mode: "full",
      split: false,
      omitEmpty: true,
    },
  });
  assert.equal(goFiles.length, 1);
  assert.match(goFiles[0].name, /\.go$/);
  assert.match(goFiles[0].text, /package orders/);
  assert.match(goFiles[0].text, /type OrderResponse struct/);
  assert.match(goFiles[0].text, /type Address struct/);
  assert.match(goFiles[0].text, /Currency\s+string/);

  const rustFiles = await generateModelFiles({
    format: "rust",
    schema: responseSchema,
    name: "OrderResponse",
    options: {
      density: "dense",
      visibility: "public",
      edition: "2018",
      debug: true,
      clone: true,
      equality: false,
      skipNone: true,
      comments: false,
    },
  });
  assert.equal(rustFiles.length, 1);
  assert.match(rustFiles[0].name, /\.rs$/);
  assert.match(rustFiles[0].text, /pub struct OrderResponse/);
  assert.match(rustFiles[0].text, /pub struct Address/);
  assert.match(rustFiles[0].text, /pub currency: String/);

  const javaFiles = await generateModelFiles({
    format: "java",
    schema: responseSchema,
    name: "OrderResponse",
    options: {
      packageName: "com.example.orders",
      array: "list",
      dates: "java8",
      acronyms: "pascal",
      typesOnly: true,
      lombok: false,
      annotations: true,
    },
  });
  assert.ok(
    javaFiles.length >= 3,
    "expected multiple Java model classes for nested types",
  );
  assert.ok(javaFiles.some((f) => f.name === "OrderResponse.java"));
  assert.ok(javaFiles.some((f) => f.name === "Address.java"));
  assert.ok(javaFiles.some((f) => f.name === "Money.java"));
});

test("Batch 2 · send-save-example saves one-shot response without overwriting existing examples or touching preferences", () => {
  const req = { id: "r1", examples: [] };
  const idx1 = captureOnceResponseExample(req, {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: '{"ok":true}',
  });
  assert.equal(idx1, 0);
  assert.equal(req.examples.length, 1);
  assert.equal(req.examples[0].name, "成功");
  assert.equal(req.examples[0].status, 200);
  assert.equal(
    req.examples[0].headers["content-type"],
    "application/json; charset=utf-8",
  );

  // Second one-shot capture creates a distinct example instead of overwriting the first
  const idx2 = captureOnceResponseExample(req, {
    status: 200,
    headers: { "content-type": "application/json" },
    body: '{"ok":true,"v":2}',
  });
  assert.equal(idx2, 1);
  assert.equal(req.examples.length, 2);
  assert.equal(req.examples[0].body, '{"ok":true}');
  assert.equal(req.examples[1].name, "成功 (200)");

  // Error HTTP status gets failure label
  const idx3 = captureOnceResponseExample(req, {
    status: 422,
    headers: { "content-type": "application/json" },
    body: '{"error":"invalid"}',
  });
  assert.equal(idx3, 2);
  assert.equal(req.examples[2].name, "失败");
  assert.equal(req.examples[2].status, 422);

  // Network error / cancelled / binary responses return -1 without mutating examples
  assert.equal(captureOnceResponseExample(req, { error: "ECONNREFUSED" }), -1);
  assert.equal(
    captureOnceResponseExample(req, { status: 200, cancelled: true, body: "" }),
    -1,
  );
  assert.equal(
    captureOnceResponseExample(req, {
      status: 200,
      body: "",
      rawBodyBase64: "AAAA",
    }),
    -1,
  );
  assert.equal(req.examples.length, 3);
});
