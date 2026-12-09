import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { startSSHFixture } from "./fixtures/ssh-server.mjs";
import { openDatabaseSSH, databaseSSHConfig } from "../src/database-ssh.mjs";
import { DatabaseSessions } from "../src/database-sessions.mjs";
import { captureSSE } from "../src/protocols.mjs";
import { ProtocolSessions } from "../src/protocol-sessions.mjs";
import { aggregateSSEEvents } from "../src/shared/sse-aggregation.js";

async function startEcho(t) {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.pipe(socket);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((r) => server.close(r));
  });
  return server.address().port;
}

async function startHttpServer(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  });
  return `http://127.0.0.1:${server.address().port}`;
}

async function waitUntil(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error("condition timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

test("Batch 4 · SSH combined auth connects and forwards against MFA servers requiring both password and private key in either order", async (t) => {
  const targetPort = await startEcho(t);

  for (const authOrder of [
    ["publickey", "password"],
    ["password", "publickey"],
  ]) {
    const fixture = await startSSHFixture({
      targets: [{ host: "db.mfa.local", port: targetPort }],
      requireBoth: true,
      authOrder,
    });
    t.after(() => fixture.close());

    // 1. Plain privateKey + password
    const tunnel1 = await openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: {
        ...fixture.ssh,
        privateKey: fixture.privateKey,
      },
    });
    try {
      const reply = once(tunnel1.stream, "data");
      tunnel1.stream.write("mfa-plain-" + authOrder.join(","));
      assert.equal(
        (await reply)[0].toString(),
        "mfa-plain-" + authOrder.join(","),
      );
    } finally {
      tunnel1.close();
      await tunnel1.closed;
    }

    // 2. Encrypted privateKey + passphrase + password
    const tunnel2 = await openDatabaseSSH({
      type: "mysql",
      host: "db.mfa.local",
      port: targetPort,
      ssh: {
        ...fixture.ssh,
        privateKey: fixture.encryptedPrivateKey,
        passphrase: "fixture-key-passphrase",
      },
    });
    try {
      const reply = once(tunnel2.stream, "data");
      tunnel2.stream.write("mfa-encrypted-" + authOrder.join(","));
      assert.equal(
        (await reply)[0].toString(),
        "mfa-encrypted-" + authOrder.join(","),
      );
    } finally {
      tunnel2.close();
      await tunnel2.closed;
    }

    assert.equal(fixture.stats.authenticated, 2);
    assert.equal(fixture.stats.forwarded.length, 2);
  }

  // 3. DatabaseSessions accepts combined SSH auth and never exposes password/key/passphrase
  const fixture = await startSSHFixture({ requireBoth: true });
  t.after(() => fixture.close());
  const sessions = new DatabaseSessions();
  t.after(() => sessions.close());
  const grant = sessions.register("proj-mfa", {
    name: "MFA PG",
    type: "postgres",
    host: "db.mfa.local",
    user: "pg",
    database: "app",
    ssh: {
      ...fixture.ssh,
      privateKey: fixture.encryptedPrivateKey,
      passphrase: "fixture-key-passphrase",
    },
  });
  assert.ok(grant.id);
  const listed = JSON.stringify(sessions.list("proj-mfa"));
  assert.equal(listed.includes("fixture-only-password"), false);
  assert.equal(listed.includes("fixture-key-passphrase"), false);
  assert.equal(listed.includes("PRIVATE KEY"), false);
});

test("Batch 4 · SSH combined auth rejects wrong password, wrong private key, wrong passphrase, single-factor, and wrong host fingerprint", async (t) => {
  const targetPort = await startEcho(t);
  const fixture = await startSSHFixture({
    targets: [{ host: "db.mfa.local", port: targetPort }],
    requireBoth: true,
    authOrder: ["publickey", "password"],
  });
  t.after(() => fixture.close());

  const wrongKey = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
  }).privateKey;

  // 1. Wrong host fingerprint rejected BEFORE any auth attempt
  await assert.rejects(
    openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: {
        ...fixture.ssh,
        privateKey: fixture.privateKey,
        hostKeySHA256:
          "SHA256:" + Buffer.alloc(32, 7).toString("base64").replace(/=$/, ""),
      },
    }),
    /校验/,
  );
  assert.equal(fixture.stats.authenticationAttempts, 0);
  assert.equal(fixture.stats.forwarded.length, 0);

  // 2. Right privateKey + WRONG password fails
  await assert.rejects(
    openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: {
        ...fixture.ssh,
        password: "wrong-password",
        privateKey: fixture.privateKey,
      },
    }),
    /SSH/,
  );
  assert.equal(fixture.stats.authenticated, 0);
  assert.equal(fixture.stats.forwarded.length, 0);

  // 3. Right password + WRONG privateKey fails
  await assert.rejects(
    openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: {
        ...fixture.ssh,
        privateKey: wrongKey,
      },
    }),
    /SSH/,
  );
  assert.equal(fixture.stats.authenticated, 0);
  assert.equal(fixture.stats.forwarded.length, 0);

  // 4. Single-factor only (password only or key only) rejected by requireBoth server
  await assert.rejects(
    openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: fixture.ssh,
    }),
    /SSH/,
  );
  const keyOnly = { ...fixture.ssh, privateKey: fixture.privateKey };
  delete keyOnly.password;
  await assert.rejects(
    openDatabaseSSH({
      type: "postgres",
      host: "db.mfa.local",
      port: targetPort,
      ssh: keyOnly,
    }),
    /SSH/,
  );
  assert.equal(fixture.stats.authenticated, 0);
  assert.equal(fixture.stats.forwarded.length, 0);

  // 5. Invalid config combinations rejected synchronously
  assert.throws(
    () =>
      databaseSSHConfig({
        ...fixture.ssh,
        password: "",
        privateKey: fixture.privateKey,
      }),
    /组合认证密码不能为空/,
  );
  assert.throws(
    () =>
      databaseSSHConfig({
        ...fixture.ssh,
        privateKey: fixture.encryptedPrivateKey,
        passphrase: "wrong-passphrase",
      }),
    /私钥或口令无效/,
  );
});

test("Batch 4 · SSE streaming aggregation supports Gemini, Claude, Ollama (NDJSON & SSE), OpenAI, and custom JSON path with end/error events and intact raw events", async (t) => {
  const baseUrl = await startHttpServer(t, (req, res) => {
    if (req.url === "/gemini-ok") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "thinking...", thought: true }, { text: "Hello " }] } }] })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "Gemini" }, { text: "!" }] }, finishReason: "STOP" }] })}\n\n`,
      );
      res.end();
      return;
    }
    if (req.url === "/gemini-err") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Partial" }] } }] })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } })}\n\n`,
      );
      res.end();
      return;
    }
    if (req.url === "/claude-ok") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "msg_1", role: "assistant" } })}\n\n`,
      );
      res.write(
        `event: content_block_start\ndata: ${JSON.stringify({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })}\n\n`,
      );
      res.write(`event: ping\ndata: {"type":"ping"}\n\n`);
      res.write(
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "secret" } })}\n\n`,
      );
      res.write(
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello " } })}\n\n`,
      );
      res.write(
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Claude" } })}\n\n`,
      );
      res.write(
        `event: content_block_stop\ndata: ${JSON.stringify({ type: "content_block_stop", index: 0 })}\n\n`,
      );
      res.write(
        `event: message_delta\ndata: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" } })}\n\n`,
      );
      res.write(
        `event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`,
      );
      res.end();
      return;
    }
    if (req.url === "/claude-err") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi" } })}\n\n`,
      );
      res.write(
        `event: error\ndata: ${JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })}\n\n`,
      );
      res.end();
      return;
    }
    if (req.url === "/ollama-chat-ndjson") {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.write(
        JSON.stringify({
          model: "llama3",
          message: { role: "assistant", content: "Hello " },
          done: false,
        }) + "\n",
      );
      res.write(
        JSON.stringify({
          model: "llama3",
          message: { role: "assistant", content: "Ollama" },
          done: false,
        }) + "\n",
      );
      res.write(
        JSON.stringify({
          model: "llama3",
          message: { role: "assistant", content: "" },
          done: true,
          done_reason: "stop",
        }) + "\n",
      );
      res.end();
      return;
    }
    if (req.url === "/ollama-gen-sse-err") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ model: "qwen", response: "Part1 ", done: false })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ model: "qwen", response: "Part2", done: true, done_reason: "length" })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ error: "model 'missing' not found" })}\n\n`,
      );
      res.end();
      return;
    }
    if (req.url === "/openai-ok") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Open" }, finish_reason: null }] })}\n\n`,
      );
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: "AI" }, finish_reason: "stop" }] })}\n\n`,
      );
      res.write(`data: [DONE]\n\n`);
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  // 1. Gemini (captureSSE + ProtocolSessions)
  const geminiCap = await captureSSE({ url: `${baseUrl}/gemini-ok` });
  assert.equal(geminiCap.events.length, 2);
  const geminiAgg = aggregateSSEEvents(geminiCap.events, { format: "gemini" });
  assert.equal(geminiAgg.text, "Hello Gemini!");
  assert.equal(geminiAgg.done, true);
  assert.equal(geminiAgg.finishReason, "STOP");
  assert.equal(geminiAgg.errors.length, 0);

  const geminiErrCap = await captureSSE({ url: `${baseUrl}/gemini-err` });
  const geminiErrAgg = aggregateSSEEvents(geminiErrCap.events, {
    format: "gemini",
  });
  assert.equal(geminiErrAgg.text, "Partial");
  assert.equal(geminiErrAgg.errors.length, 1);
  assert.match(
    geminiErrAgg.errors[0].message,
    /RESOURCE_EXHAUSTED.*Quota exceeded/,
  );

  // 2. Claude (via interactive ProtocolSessions to verify wire event metadata + raw event preservation)
  const sessions = new ProtocolSessions();
  t.after(() => sessions.close());
  const claudeSession = sessions.start({
    type: "sse",
    url: `${baseUrl}/claude-ok`,
  });
  await waitUntil(() => sessions.snapshot(claudeSession.id).state === "closed");
  const claudeReceived = sessions
    .snapshot(claudeSession.id)
    .events.filter((e) => e.direction === "received");
  assert.equal(claudeReceived.length, 9);
  assert.equal(claudeReceived[0].sse.event, "message_start");
  assert.equal(claudeReceived.at(-1).sse.event, "message_stop");
  const claudeAgg = aggregateSSEEvents(claudeReceived, { format: "claude" });
  assert.equal(claudeAgg.text, "Hello Claude");
  assert.equal(claudeAgg.done, true);
  assert.equal(claudeAgg.finishReason, "end_turn");
  assert.equal(claudeAgg.errors.length, 0);

  const claudeErrCap = await captureSSE({ url: `${baseUrl}/claude-err` });
  const claudeErrAgg = aggregateSSEEvents(claudeErrCap.events, {
    format: "claude",
  });
  assert.equal(claudeErrAgg.text, "Hi");
  assert.equal(claudeErrAgg.errors.length, 1);
  assert.equal(claudeErrAgg.errors[0].message, "overloaded_error: Overloaded");

  // 3. Ollama native NDJSON via interactive ProtocolSessions + captureSSE
  const ollamaSession = sessions.start({
    type: "sse",
    url: `${baseUrl}/ollama-chat-ndjson`,
  });
  await waitUntil(() => sessions.snapshot(ollamaSession.id).state === "closed");
  const ollamaReceived = sessions
    .snapshot(ollamaSession.id)
    .events.filter((e) => e.direction === "received");
  assert.equal(ollamaReceived.length, 3);
  const ollamaAgg = aggregateSSEEvents(ollamaReceived, { format: "ollama" });
  assert.equal(ollamaAgg.text, "Hello Ollama");
  assert.equal(ollamaAgg.done, true);
  assert.equal(ollamaAgg.finishReason, "stop");
  assert.equal(ollamaAgg.errors.length, 0);

  // Ollama /api/generate + error over SSE
  const ollamaGenCap = await captureSSE({
    url: `${baseUrl}/ollama-gen-sse-err`,
  });
  assert.equal(ollamaGenCap.events.length, 3);
  const ollamaGenAgg = aggregateSSEEvents(ollamaGenCap.events, {
    format: "ollama",
  });
  assert.equal(ollamaGenAgg.text, "Part1 Part2");
  assert.equal(ollamaGenAgg.done, true);
  assert.equal(ollamaGenAgg.finishReason, "length");
  assert.equal(ollamaGenAgg.errors.length, 1);
  assert.match(ollamaGenAgg.errors[0].message, /model 'missing' not found/);

  // 4. Regression: OpenAI, custom JSON path, and raw mode
  const openaiCap = await captureSSE({ url: `${baseUrl}/openai-ok` });
  assert.equal(openaiCap.events.length, 3);
  const openaiAgg = aggregateSSEEvents(openaiCap.events, { format: "openai" });
  assert.equal(openaiAgg.text, "OpenAI");
  assert.equal(openaiAgg.done, true);
  assert.equal(openaiAgg.finishReason, "stop");

  const rawAgg = aggregateSSEEvents(openaiCap.events, { format: "raw" });
  assert.match(rawAgg.text, /\[DONE\]/);

  const customEvents = [
    { event: "message", id: "1", data: '{"payload":{"text":"Alpha "}}' },
    { event: "message", id: "2", data: '{"payload":{"text":"Beta"}}' },
  ];
  const pathAgg = aggregateSSEEvents(customEvents, {
    format: "path",
    path: "$.payload.text",
  });
  assert.equal(pathAgg.text, "Alpha Beta");
  assert.equal(pathAgg.pathError, "");

  const badPathAgg = aggregateSSEEvents(customEvents, {
    format: "path",
    path: "$['constructor']",
  });
  assert.equal(badPathAgg.text, "");
  assert.equal(badPathAgg.pathError, "请输入有效的 JSON 路径");
});
