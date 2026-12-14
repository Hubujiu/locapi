import { expect, open, test } from "nsh/test";

const origin = "http://127.0.0.1:4318";

function baseProject(overrides: Record<string, any> = {}) {
  return {
    id: "demo",
    revision: 1,
    configRevision: 1,
    _diskFingerprint: "fp-1",
    name: "默认项目",
    requests: [],
    settings: {},
    servers: [],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    documents: [],
    plans: [],
    cases: [],
    protocols: [
      {
        id: "sse-1",
        type: "sse",
        name: "AI 流式接口",
        url: "http://127.0.0.1:41000/stream",
        method: "POST",
      },
    ],
    history: [],
    dictionary: [],
    runs: [],
    ...overrides,
  };
}

test("Database SSH UI exposes combined password + private key option and submits both credentials with fingerprint", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  const testedPayloads: any[] = [];
  const fakeFingerprint = "SHA256:" + "A".repeat(43);

  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: {
        body: [{ id: "demo", name: "默认项目" }],
      },
      ["GET " + route]: () => ({ body: project }),
      ["GET " + route + "/database/capabilities"]: { body: {} },
      ["GET " + route + "/database/sessions"]: { body: { connections: [] } },
      ["POST " + route + "/database-test"]: (req) => {
        testedPayloads.push(JSON.parse(req.body!));
        return { body: { ok: true, message: "连接成功" } };
      },
    },
  });

  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.waitFor("text:数据库连接");
  await app.press("text:数据库连接");
  await app.waitFor("label:数据库类型");

  // Switch engine from SQLite to PostgreSQL so SSH tunnel option appears
  await app.press("label:数据库类型");
  await app.press("text:PostgreSQL");
  await app.waitFor("label:通过 SSH 连接");
  await app.press("label:通过 SSH 连接");

  // Switch SSH auth method to combined "密码 + 私钥"
  await app.waitFor("label:SSH 认证方式");
  await app.press("label:SSH 认证方式");
  await app.press("text:密码 + 私钥");

  // Verify BOTH SSH 密码 and SSH 私钥 + SSH 私钥口令 are present simultaneously
  await app.waitFor("label:SSH 密码");
  await app.waitFor("label:SSH 私钥");
  await app.waitFor("label:SSH 私钥口令");

  await app.type("label:主机", "db.internal");
  await app.type("label:端口", "5432");
  await app.type("label:SSH 主机", "bastion.internal");
  await app.type("label:SSH 用户名", "ops");
  await app.type("label:SSH 主机指纹", fakeFingerprint);
  await app.type("label:SSH 密码", "mfa-pass");
  await app.type("label:SSH 私钥", "FAKE-PEM-BODY");
  await app.type("label:SSH 私钥口令", "key-pass");

  await app.press("text:测试连接");
  await app.waitUntil(() => testedPayloads.length === 1);
  expect(testedPayloads[0].ssh).toEqual({
    host: "bastion.internal",
    port: 22,
    username: "ops",
    hostKeySHA256: fakeFingerprint,
    password: "mfa-pass",
    privateKey: "FAKE-PEM-BODY",
    passphrase: "key-pass",
  });
});

test("SSEResponse aggregates Gemini, Claude, Ollama, OpenAI, and custom JSON path streams while preserving raw events and reporting end/error status", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  const makeWireEvent = (id: string, eventName: string, payload: string) => ({
    id,
    direction: "received",
    at: new Date().toISOString(),
    data: `event: ${eventName}\nid: ${id}\ndata: ${payload}`,
    sse: { event: eventName, id },
    truncated: false,
  });

  let streamKind: "gemini" | "claude" | "ollama" | "openai" = "gemini";
  const streams: Record<string, any[]> = {
    gemini: [
      makeWireEvent(
        "g1",
        "message",
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Hello " }] } }],
        }),
      ),
      makeWireEvent(
        "g2",
        "message",
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "Gemini" }] }, finishReason: "STOP" },
          ],
        }),
      ),
      makeWireEvent(
        "g3",
        "error",
        JSON.stringify({
          error: { status: "RESOURCE_EXHAUSTED", message: "Quota hit" },
        }),
      ),
    ],
    claude: [
      makeWireEvent(
        "c1",
        "content_block_delta",
        JSON.stringify({
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Hi " },
        }),
      ),
      makeWireEvent(
        "c2",
        "content_block_delta",
        JSON.stringify({
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Claude" },
        }),
      ),
      makeWireEvent(
        "c3",
        "message_delta",
        JSON.stringify({
          type: "message_delta",
          delta: { stop_reason: "end_turn" },
        }),
      ),
      makeWireEvent(
        "c4",
        "message_stop",
        JSON.stringify({ type: "message_stop" }),
      ),
    ],
    ollama: [
      makeWireEvent(
        "o1",
        "message",
        JSON.stringify({ message: { role: "assistant", content: "Local " }, done: false }),
      ),
      makeWireEvent(
        "o2",
        "message",
        JSON.stringify({ message: { role: "assistant", content: "Ollama" }, done: true, done_reason: "stop" }),
      ),
    ],
    openai: [
      makeWireEvent(
        "oa1",
        "message",
        JSON.stringify({ choices: [{ delta: { content: "Compat" }, finish_reason: "stop" }], custom: { msg: "FieldVal" } }),
      ),
      makeWireEvent("oa2", "message", "[DONE]"),
    ],
  };

  let sessionCounter = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: {
        body: [{ id: "demo", name: "默认项目" }],
      },
      ["GET " + route]: () => ({ body: project }),
      ["POST " + route + "/protocol-sessions"]: () => {
        const sid = "sess-" + ++sessionCounter;
        return {
          body: {
            id: sid,
            type: "sse",
            state: "closed",
            status: 200,
            createdAt: new Date(Date.now() - 20).toISOString(),
            finishedAt: new Date().toISOString(),
            events: streams[streamKind],
          },
        };
      },
      ["GET " + route + "/protocol-sessions/*"]: () => ({
        body: {
          id: "sess-" + sessionCounter,
          type: "sse",
          state: "closed",
          status: 200,
          createdAt: new Date(Date.now() - 20).toISOString(),
          finishedAt: new Date().toISOString(),
          events: streams[streamKind],
        },
      }),
    },
  });

  await app.waitFor("text:AI 流式接口");
  await app.press("text:AI 流式接口");
  await app.waitFor("text:发送");

  // 1. Gemini stream
  streamKind = "gemini";
  await app.press("text:发送");
  await app.waitFor("id:sse-aggregate-view");
  await app.press("id:sse-aggregate-view");
  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-gemini");
  expect(app.value("id:sse-event-code")).toBe("Hello Gemini");
  await app.waitFor("text:流已结束（STOP）");
  await app.waitFor("text:/RESOURCE_EXHAUSTED: Quota hit/");
  // Raw events stay intact in event detail view
  await app.press("id:sse-event-g1");
  expect(app.value("id:sse-event-code")).toContain('"candidates"');

  // 2. Claude stream
  streamKind = "claude";
  await app.press("text:发送");
  await app.waitFor("id:sse-event-c4");
  await app.press("id:sse-aggregate-view");
  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-claude");
  expect(app.value("id:sse-event-code")).toBe("Hi Claude");
  await app.waitFor("text:流已结束（end_turn）");

  // 3. Ollama stream
  streamKind = "ollama";
  await app.press("text:发送");
  await app.waitFor("id:sse-event-o2");
  await app.press("id:sse-aggregate-view");
  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-ollama");
  expect(app.value("id:sse-event-code")).toBe("Local Ollama");
  await app.waitFor("text:流已结束（stop）");

  // 4. OpenAI + Custom JSON path regression
  streamKind = "openai";
  await app.press("text:发送");
  await app.waitFor("id:sse-event-oa2");
  await app.press("id:sse-aggregate-view");
  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-openai");
  expect(app.value("id:sse-event-code")).toBe("Compat");
  await app.waitFor("text:流已结束（stop）");

  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-path");
  await app.type("id:sse-aggregate-path", "$.custom.msg");
  expect(app.value("id:sse-event-code")).toBe("FieldVal");
});
