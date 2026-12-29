import { expect, open, test, type StubRequest } from "nsh/test";
import { origin, request, fixtureProject, server, launch } from "./workbench-helpers";

test("GraphQL named queries preserve exact bodies and clear the previous query response", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:GraphQL");
  await app.type("id:url", origin + "/graphql");
  await app.type("label:GraphQL query", "query First { first }");
  await app.press("id:send");
  await app.waitFor("text:200");
  await app.press("text:＋ 新建查询");
  await app.waitFor("text:自定义查询 2");
  expect(app.shows("text:200")).toBe(false);
  await app.type("label:GraphQL query", "query Second { second }");
  await app.press("label:查询操作 自定义查询 2");
  await app.press("text:重命名");
  await app.clear("label:查询名称");
  await app.type("label:查询名称", "本地查询");
  await app.press("text:应用");
  await app.press("text:自定义查询");
  expect(app.value("label:GraphQL query")).toBe("query First { first }");
  await app.press("text:本地查询");
  expect(app.value("label:GraphQL query")).toBe("query Second { second }");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  ).requests.find((r: any) => r.graphqlEditorVersion === 1);
  expect(saved.graphqlNamedQueries.items.length).toBe(2);
  expect(app.requests().filter((r) => r.url.endsWith("/execute")).length).toBe(
    1,
  );
});

test("a locally picked GraphQL type directory survives tab switches without contacting a server", async () => {
  const app = await launch(1080, 848);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:GraphQL");
  await app.press("text:Schema");
  const json = JSON.stringify({
    data: {
      __schema: {
        queryType: { name: "LocalQuery" },
        types: [
          { kind: "OBJECT", name: "LocalQuery" },
          { kind: "SCALAR", name: "String" },
        ],
      },
    },
  });
  app.onPick(() => [
    { name: "schema.json", data: new TextEncoder().encode(json) },
  ]);
  await app.press("text:打开本地 Schema JSON");
  await app.waitFor("text:LocalQuery · OBJECT");
  const invalidSchema = "文件不是受支持的 GraphQL Introspection JSON 类型目录。";
  app.onPick(() => [
    { name: "openapi.json", data: new TextEncoder().encode("{}") },
  ]);
  await app.press("text:打开本地 Schema JSON");
  await app.waitFor("text:" + invalidSchema);
  expect(app.shows("text:LocalQuery · OBJECT")).toBe(true);
  app.onPick(() => []);
  await app.press("text:打开本地 Schema JSON");
  expect(app.shows("text:" + invalidSchema)).toBe(true);
  app.onPick(() => [
    { name: "schema.json", data: new TextEncoder().encode(json) },
  ]);
  await app.press("text:打开本地 Schema JSON");
  await app.waitUntil(() => !app.shows("text:" + invalidSchema));
  await app.type("id:graphql-schema-filter", "no matching type");
  await app.waitFor("text:未找到匹配的字段或类型");
  expect(app.shows("text:LocalQuery · OBJECT")).toBe(false);
  await app.press("id:graphql-schema-clear-filter");
  await app.waitFor("text:LocalQuery · OBJECT");
  expect(app.value("id:graphql-schema-filter")).toBe("");
  await app.press("id:http-tab-first");
  await app.press(
    "id:workspace-tab-strip >> label:GraphQL 未命名 GraphQL 查询",
  );
  await app.setViewport(1366, 956);
  await app.waitFor("text:GraphQL Schema");
  expect(app.shows("text:Schema")).toBe(false);
  await app.waitFor("text:LocalQuery · OBJECT");
  await app.press("text:清除");
  await app.waitFor("text:暂无数据");
  expect(
    app
      .requests()
      .filter(
        (r) => r.url.endsWith("/graphql-schema") || r.url.endsWith("/execute"),
      ).length,
  ).toBe(0);
});

test("native SSE composes edited request fields, persists the definition once and keeps connection credentials temporary", async () => {
  const app = await launch(1363, 1023);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:Event Stream Request");
  await app.waitFor("id:sse-workspace");
  await app.type("id:protocol-url", origin + "/orders/{id}?existing=yes");
  await app.press("id:sse-method");
  await app.press("id:sse-method-PUT");
  await app.press("id:body-family-raw");
  await app.type("id:sse-body", '{"note":"雪"}');
  await app.press("id:sse-panel-body");
  await app.keyboard.press("ArrowLeft");
  await app.press("id:sse-path-text");
  await app.type("id:sse-path", "id=east wing");
  await app.press("id:sse-panel-query");
  await app.press("id:sse-query-text");
  await app.type("id:sse-query", "page=2");
  await app.press("id:sse-panel-headers");
  await app.press("id:sse-headers-text");
  await app.type("id:sse-headers", "X-Fixture: one");
  await app.press("id:sse-panel-cookies");
  await app.press("id:sse-cookies-text");
  await app.type("id:sse-cookies", "fixture=temporary cookie");
  await app.press("id:sse-panel-auth");
  await app.press("id:sse-auth-type");
  await app.press("text:Bearer Token");
  await app.type("id:auth-field-token", "temporary-token");
  await app.press("id:sse-panel-before");
  await app.type("id:sse-before", 'console.log("local preflight");');
  await app.press("id:sse-panel-after");
  await app.type("id:sse-after", 'console.log("local review");');
  await app.keyboard.press("mod+enter");
  await app.waitFor("text:关闭连接");
  expect(app.enabled("id:protocol-url")).toBe(false);
  const posts = () =>
    app
      .requests()
      .filter(
        (r) => r.method === "POST" && r.url.includes("protocol-sessions"),
      );
  const address = origin + "/orders/east%20wing?existing=yes&page=2";
  const scripts = {
    version: 1,
    before: 'console.log("local preflight");',
    after: 'console.log("local review");',
  };
  expect(JSON.parse(posts()[0].body!)).toEqual({
    type: "sse",
    url: address,
    method: "PUT",
    bodyType: "json",
    body: '{"note":"雪"}',
    headers: {
      authorization: "Bearer temporary-token",
      cookie: "fixture=temporary%20cookie",
      "x-fixture": "one",
    },
    protocolScripts: scripts,
  });
  await app.press("id:protocol-connect");
  await app.waitFor("text:已结束");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.press("id:sse-save");
  await app.waitFor("text:项目设置已保存");
  const saves = app.requests().filter((r) => r.method === "PUT");
  expect(saves.length).toBe(1);
  const saved = JSON.parse(saves[0].body!);
  const definition = saved.protocols[0];
  expect([
    definition.url,
    definition.method,
    definition.bodyType,
    definition.body,
  ]).toEqual([address, "PUT", "json", '{"note":"雪"}']);
  expect(saved.settings.wireTabEditors[definition.id]).toEqual({
    before: scripts.before,
    after: scripts.after,
  });
  expect(saves[0].body!.includes("temporary")).toBe(false);
  expect(saves[0].body!.includes("X-Fixture")).toBe(false);
  await app.press("id:protocol-connect");
  await app.waitUntil(() => posts().length === 3);
  const reopened = JSON.parse(posts()[2].body!);
  expect(reopened.definitionId).toBe(definition.id);
  expect(reopened.url).toBe(undefined);
  expect(reopened.protocolScripts).toEqual(scripts);
});

test("native SSE preserves a stored form body while changing methods and recovers compact toolbar focus", async () => {
  const original = "name=first&name=second%0Aline";
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 430,
    height: 760,
    network: server({
      protocols: [
        {
          id: "form-stream",
          type: "sse",
          name: "表单流",
          url: origin + "/events",
          method: "POST",
          bodyType: "urlencoded",
          body: original,
        },
      ],
    }),
  });
  await app.waitFor("id:tree-sse-form-stream");
  await app.press("id:tree-sse-form-stream");
  await app.waitFor("id:sse-body");
  expect(app.value("id:sse-body")).toBe("name=first\nname=second\nline");
  const save = app.layout("id:sse-save")!;
  const send = app.layout("id:protocol-connect")!;
  expect(save.x + save.width < 430 && !save.clipped).toBe(true);
  expect(send.x + send.width < 430 && !send.clipped).toBe(true);
  await app.press("id:sse-method");
  await app.press("id:sse-method-GET");
  expect(app.shows("id:sse-body")).toBe(false);
  await app.press("id:sse-method");
  await app.press("id:sse-method-POST");
  expect(app.value("id:sse-body")).toBe("name=first\nname=second\nline");
  await app.press("id:sse-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((entry) => entry.method === "PUT");
  expect(JSON.parse(writes[0].body!).protocols[0].body).toBe(original);
  expect(app.requests().every((entry) => entry.method !== "POST")).toBe(true);
});

test("native SSE keeps the chosen event while responses arrive and captures an example only on request", async () => {
  const event = (id: string, message: string) => ({
    id,
    direction: "received",
    data: `event: ${id}\ndata: {"message":"${message}"}\n\n`,
    sse: { id, event: id },
    at: "2026-12-01T12:23:01.000Z",
  });
  const initial = event("first", "初始事件"),
    incoming = event("later", "后续事件");
  const snapshot = {
    id: "native-wire",
    type: "sse",
    projectId: "demo",
    state: "open",
    status: 200,
    scriptLogs: ["记录事件"],
    responseHeaders: [
      ["content-type", "text/event-stream"],
      ["set-cookie", "fixture=one"],
    ],
  };
  let events = [initial],
    offline = false;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/protocol-sessions"]: () => ({
        body: { ...snapshot, events },
      }),
      ["GET " + origin + "/api/projects/demo/protocol-sessions/native-wire"]:
        () =>
          offline
            ? { status: 503, body: { error: "会话读回暂时不可用" } }
            : { body: { ...snapshot, events } },
    },
  });
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:Event Stream Request");
  await app.type("id:protocol-url", origin + "/receipt");
  await app.press("id:protocol-connect");
  await app.waitFor("id:sse-event-first");
  expect(app.accessibility("id:sse-event-first")?.description).toContain("事件数据 26 B");
  await app.press("id:sse-event-first");
  offline = true;
  await app.waitFor("text:待核对");
  expect(app.value("id:sse-event-code")).toContain("初始事件");
  events = [initial, incoming];
  offline = false;
  await app.waitFor("id:sse-event-later");
  expect(app.shows("text:会话读回暂时不可用")).toBe(false);
  expect(String(app.accessibility("id:sse-event-first")?.pressed)).toBe("true");
  expect(app.value("id:sse-event-code")).toContain("初始事件");
  expect(app.value("id:sse-event-code")).not.toContain("后续事件");
  await app.press("id:sse-aggregate-view");
  expect(app.value("id:sse-event-code")).toBe(
    '{"message":"初始事件"}{"message":"后续事件"}',
  );
  await app.press("id:sse-response-headers");
  await app.waitFor("text:text/event-stream");
  await app.press("id:sse-response-cookies");
  await app.waitFor("text:fixture=one");
  expect(app.shows("text:text/event-stream")).toBe(false);
  await app.press("id:sse-response-actual");
  expect(JSON.parse(app.value("id:sse-actual")!).url).toBe(origin + "/receipt");
  await app.press("id:sse-response-console");
  expect(app.value("id:sse-console")).toBe("记录事件");
  await app.press("id:sse-response-examples");
  await app.press("id:sse-example-capture");
  expect(app.value("id:sse-example-content-0")).toBe(
    initial.data + "\n\n" + incoming.data,
  );
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.press("id:sse-save");
  await app.waitFor("text:项目设置已保存");
  const saves = app.requests().filter((entry) => entry.method === "PUT");
  expect(saves.length).toBe(1);
  const saved = JSON.parse(saves[0].body!);
  expect(saved.settings.wireTabEditors[saved.protocols[0].id].examples).toEqual(
    [initial.data + "\n\n" + incoming.data],
  );
  await app.press("id:sse-response-result");
  await app.setViewport(430, 760);
  await app.waitUntil(() => {
    const feed = app.layout("id:sse-event-list"),
      details = app.layout("id:sse-event-code");
    return (
      !!feed &&
      !!details &&
      details.y > feed.y &&
      details.x + details.width < 430
    );
  });
  const chunk = (id: string, content: string) => ({
    ...event(id, content),
    data: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
  });
  events = [
    initial,
    incoming,
    chunk("chunk-a", "Audit"),
    chunk("chunk-b", " flow"),
    { ...event("end", ""), data: "data: [DONE]\n\n" },
  ];
  await app.waitFor("id:sse-event-end");
  const raw = app.value("id:sse-event-code");
  expect(raw).toContain("[DONE]");

  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-openai");
  expect(app.value("id:sse-event-code")).toBe("Audit flow");
  await app.press("id:sse-aggregate-copy");
  await app.waitUntil(() => app.clipboard() === "Audit flow");

  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-path");
  await app.waitFor("text:请输入要提取的 JSON 路径");
  expect(app.accessibility("id:sse-aggregate-copy")?.disabled).toBe(true);
  await app.type("id:sse-aggregate-path", "$['constructor']");
  await app.waitFor("text:请输入有效的 JSON 路径");
  expect(app.value("id:sse-event-code")).toBe("");
  await app.clear("id:sse-aggregate-path");
  await app.type("id:sse-aggregate-path", "$.missing");
  await app.waitFor("text:当前事件中没有匹配的文本");
  await app.clear("id:sse-aggregate-path");
  await app.type("id:sse-aggregate-path", "$.message");
  expect(app.value("id:sse-event-code")).toBe("初始事件后续事件");

  await app.press("id:sse-aggregate-format");
  await app.keyboard.press("Escape");
  expect(app.value("id:sse-event-code")).toBe("初始事件后续事件");
  await app.press("id:sse-aggregate-format");
  await app.press("id:sse-aggregate-format-raw");
  expect(app.value("id:sse-event-code")).toBe(raw);
  expect(app.requests().filter((entry) => entry.method === "PUT")).toHaveLength(1);
});

test("WebSocket connects, sends UTF-8 once and stops the chosen native session", async () => {
  const wirePath = origin + "/api/projects/demo/protocol-sessions/native-wire";
  const received = { id: "r1", direction: "received", data: "audit-ready" };
  const sent = { id: "s1", direction: "sent", data: "收到 🌱" };
  let events = [received];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + wirePath]: () => ({ body: { id: "native-wire", state: "open", events } }),
      ["POST " + wirePath + "/send"]: () => {
        events = [...events, sent];
        return { body: { id: "native-wire", state: "open", events } };
      },
    },
  });
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:WebSocket");
  await app.type("id:protocol-url", "ws://127.0.0.1:8081/echo");
  await app.press("id:protocol-connect");
  await app.waitFor("text:断开连接");
  await app.type("label:消息", "收到 🌱");
  await app.press("id:protocol-send");
  await app.waitFor("id:ws-event-search");
  await app.press("id:ws-event-direction");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-received");
  await app.keyboard.press("Escape");
  await app.keyboard.press("Escape");
  await app.waitFor("text:audit-ready");
  expect(app.shows("id:websocket-events >> text:收到 🌱")).toBe(false);
  await app.type("id:ws-event-search", "missing");
  await app.waitFor("text:没有匹配的消息");
  await app.clear("id:ws-event-search");
  await app.waitFor("text:audit-ready");
  await app.press("id:protocol-connect");
  await app.waitFor("text:已结束");
  const posts = app
    .requests()
    .filter((r) => r.method === "POST" && r.url.includes("protocol-sessions"));
  expect(
    posts.map((r) => [r.url.split("/").at(-1), JSON.parse(r.body!)]),
  ).toEqual([
    [
      "protocol-sessions",
      { type: "websocket", url: "ws://127.0.0.1:8081/echo" },
    ],
    ["send", { message: "收到 🌱" }],
    ["stop", {}],
  ]);
});

test("native WebSocket keeps separate messages and sends only the chosen binary frame with connection options", async () => {
  const app = await launch(1363, 1023);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:WebSocket");
  await app.type("id:protocol-url", "ws://127.0.0.1:8081/echo?fixture=1");
  await app.type("id:ws-message-text", "备选文本");
  await app.press("id:ws-message-add");
  await app.press("id:ws-message-format");
  await app.press("id:ws-message-format-Binary");
  await app.press("id:ws-message-encoding");
  await app.press("id:ws-message-encoding-Hex");
  await app.type("id:ws-message-text", "00ff");
  await app.press("id:ws-panel-headers");
  await app.press("id:ws-headers-text");
  await app.type("id:ws-headers", "X-Fixture: temporary");
  await app.press("id:ws-panel-query");
  await app.press("id:ws-query-text");
  await app.type("id:ws-query", "topic=orders");
  await app.press("id:ws-panel-cookies");
  await app.press("id:ws-cookies-text");
  await app.type("id:ws-cookies", "fixture=runtime cookie");
  await app.press("id:ws-panel-settings");
  await app.type("id:ws-subprotocols", "fixture.v1, trace.v2");
  await app.press("id:protocol-connect");
  await app.waitFor("text:已连接");
  await app.press("id:ws-panel-message");
  expect(app.value("id:ws-message-text")).toBe("00ff");
  await app.press("id:protocol-send");
  await app.press("id:ws-message-0");
  expect(app.value("id:ws-message-text")).toBe("备选文本");
  await app.press("id:ws-response-actual");
  expect(app.texts().some((entry) => entry.includes("fixture.v1"))).toBe(true);
  await app.press("id:protocol-connect");
  await app.waitFor("text:已结束");
  const calls = app.requests().filter((entry) => entry.method === "POST");
  const url = "ws://127.0.0.1:8081/echo?fixture=1&topic=orders";
  expect(calls.map((entry) => JSON.parse(entry.body!))).toEqual([
    {
      type: "websocket",
      url,
      headers: { "x-fixture": "temporary", cookie: "fixture=runtime%20cookie" },
      protocols: ["fixture.v1", "trace.v2"],
    },
    { message: { encoding: "hex", data: "00ff" } },
    {},
  ]);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.press("id:ws-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((entry) => entry.method === "PUT");
  expect(writes.length).toBe(1);
  const saved = JSON.parse(writes[0].body!);
  const definition = saved.protocols[0];
  expect(definition.url).toBe(url);
  expect(definition.message).toBe("备选文本");
  expect(saved.settings.wireTabEditors[definition.id]).toEqual({
    subprotocols: "fixture.v1, trace.v2",
    messages: [
      { name: "消息", format: "Text", body: "备选文本" },
      { name: "消息 2", format: "Hex", body: "00ff" },
    ],
  });
  expect(writes[0].body!.includes("temporary")).toBe(false);
  expect(writes[0].body!.includes("runtime cookie")).toBe(false);
  await app.press("label:关闭 未命名WS连接");
  await app.press("id:tree-websocket-" + definition.id);
  await app.press("id:ws-message-1");
  expect(app.value("id:ws-message-text")).toBe("00ff");
  expect(app.shows("id:ws-message-format >> text:Binary")).toBe(true);
  expect(app.shows("id:ws-message-encoding >> text:Hexadecimal")).toBe(true);
});

test("compact tab actions omit protocol tools and keep tab actions available", async () => {
  const app = await launch(430, 760);
  await app.waitFor("id:tab-actions");
  await app.waitUntil(() => {
    const menu = app.layout("id:tab-actions");
    return !!menu && !menu.clipped && menu.x + menu.width < 430;
  });
  expect(app.shows("id:protocol-tools-menu")).toBe(false);
  await app.press("id:tab-actions");
  await app.waitFor("id:workspace-action-close-all");
  for (const tool of ["capture", "socketio", "grpc"])
    expect(app.shows("id:protocol-tool-" + tool)).toBe(false);
  await app.keyboard.press("Escape");
  expect(app.requests().every(({ method }) => method === "GET")).toBe(true);
});

test("the compact HTTP address and action rows retain full controls across resize", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:url");
  const savedURL = app.value("id:url");
  const address = () => app.layout("id:url-viewport")!;
  const method = () => app.layout("id:method")!;
  const send = () => app.layout("id:send")!;
  const save = () => app.layout("id:save")!;
  await app.setViewport(430, 740);
  await app.waitUntil(
    () =>
      address()?.height >= 32 &&
      !!send() &&
      send().y > address().y + address().height,
  );
  expect(method().height >= 32 && !method().clipped).toBe(true);
  expect(!address().clipped && address().x + address().width < 430).toBe(true);
  expect(app.layout("id:url")!.width >= address().width).toBe(true);
  expect(
    !send().clipped && !save().clipped && save().x + save().width < 430,
  ).toBe(true);
  await app.press("id:method");
  await app.keyboard.press("escape");
  expect(app.value("id:url")).toBe(savedURL);
  await app.setViewport(1188, 848);
  await app.waitUntil(() => Math.abs(send().y - address().y) <= 4);
  expect(address().height).toBe(36);
  await app.waitUntil(() => !app.layout("id:url")!.clipped);
  expect(app.requests().every(({ method }) => method === "GET")).toBe(true);
});

test("the HTTP address reveals only scrollable directions and keeps pasted text in view", async () => {
  const url = origin + "/projects/" + "orders/".repeat(32) + "latest";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "windows",
    reducedMotion: true,
    network: server({ requests: [{ ...request, url }] }),
  });
  const left = "id:url-scroll-left";
  const right = "id:url-scroll-right";
  const field = () => app.layout("id:url")!;
  const viewport = () => app.layout("id:url-viewport")!;
  await app.waitFor(right);
  for (const selector of ["id:method", "label:HTTP 版本", "id:send", "id:save"]) {
    const control = app.layout(selector)!;
    expect(control.y + control.height / 2).toBe(viewport().y + viewport().height / 2);
  }
  expect(app.shows(left)).toBe(false);
  expect(app.viewStyle(right)?.opacity).toBe(0);
  await app.hover("id:url-viewport");
  expect(app.viewStyle(right)?.opacity).toBe(1);
  await app.press(right);
  await app.waitFor(left);
  expect(app.shows(right)).toBe(true);
  expect(field().x).toBeLessThan(viewport().x);
  await app.press(left);
  await app.waitFor(left, { state: "gone" });
  expect(field().x).toBe(viewport().x);
  expect(app.value("id:url")).toBe(url);
  await app.clear("id:url");
  await app.type("id:url", "/short");
  await app.waitFor(right, { state: "gone" });
  expect(app.shows(left)).toBe(false);
  await app.clear("id:url");
  await app.paste("id:url", { text: url });
  await app.waitFor(left);
  const atEnd = () => Math.abs(field().x + field().width - viewport().x - viewport().width) < 1;
  await app.waitUntil(atEnd);
  expect(app.shows(right)).toBe(false);
  await app.setViewport(650, 750);
  await app.waitUntil(() => viewport().width < 300 && atEnd());
  expect(app.value("id:url")).toBe(url);
  expect(app.requests().every(({ method }) => method === "GET")).toBe(true);
});

test("native TCP keeps its client and method linked through one scoped save", async () => {
  const app = await launch(1363, 1023);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:TCP客户端");
  await app.clear("label:定义名称");
  await app.type("label:定义名称", "本地 TCP 客户端");
  await app.type("id:protocol-url", "127.0.0.1");
  await app.type("label:端口", "9001");
  await app.press("id:tcp-folder");
  await app.press("id:tcp-folder-示例接口");
  await app.clear("id:tcp-timeout");
  await app.type("id:tcp-timeout", "8.5");
  await app.press("id:tcp-completion");
  await app.press("id:tcp-completion-delimiter");
  await app.clear("id:tcp-delimiter");
  await app.type("id:tcp-delimiter", "0D0A");
  await app.type("id:tcp-description", "# 本地 TCP 接入说明");
  await app.press("id:wire-new-method");
  await app.waitFor("id:tcp-parent");
  expect(app.value("id:protocol-url")).toBe("127.0.0.1");
  expect(app.value("label:端口")).toBe("9001");
  await app.press("id:tcp-panel-settings");
  expect(app.value("id:tcp-timeout")).toBe("8.5");
  expect(app.value("id:tcp-delimiter")).toBe("0D0A");
  expect(app.shows("id:tcp-description")).toBe(false);
  await app.clear("label:定义名称");
  await app.type("label:定义名称", "消息查询");
  await app.clear("id:tcp-timeout");
  await app.type("id:tcp-timeout", "2");
  expect(app.requests().every((entry) => entry.method === "GET")).toBe(true);
  await app.press("id:protocol-save");
  await app.waitFor("text:项目设置已保存");
  const calls = app.requests().filter((entry) => entry.method !== "GET");
  expect(calls.length).toBe(1);
  const saved = JSON.parse(calls[0].body!);
  const [parent, method] = saved.protocols;
  expect([parent.name, method.name, parent.duration, method.duration]).toEqual([
    "本地 TCP 客户端",
    "消息查询",
    8500,
    2000,
  ]);
  expect([
    parent.folder,
    method.folder,
    parent.delimiterHex,
    method.delimiterHex,
  ]).toEqual(["示例接口", "示例接口", "0d0a", "0d0a"]);
  expect(saved.settings.tcpWorkspaces).toEqual({
    [parent.id]: { description: "# 本地 TCP 接入说明" },
    [method.id]: { parentId: parent.id },
  });
  await app.press("id:tcp-parent");
  expect(app.value("id:tcp-description")).toBe("# 本地 TCP 接入说明");
  await app.press("id:tcp-method-" + method.id);
  expect(app.value("id:tcp-timeout")).toBe("2");
  await app.setViewport(430, 760);
  const save = app.layout("id:protocol-save")!;
  expect(save.x + save.width < 430 && !save.clipped).toBe(true);
});

test("native TCP preserves a standalone legacy method without inventing a client", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: server({
      protocols: [
        {
          id: "legacy-tcp",
          type: "tcp",
          name: "旧方法",
          url: "127.0.0.1",
          port: 9001,
          completion: "end",
          duration: 1750,
          message: "preserved legacy message",
        },
      ],
    }),
  });
  await app.waitFor("id:tree-tcp-legacy-tcp");
  await app.press("id:tree-tcp-legacy-tcp");
  await app.waitFor("id:protocol-save");
  expect(app.shows("id:wire-new-method")).toBe(false);
  await app.press("id:tcp-panel-settings");
  expect(app.value("id:tcp-timeout")).toBe("1.75");
  await app.press("id:protocol-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((entry) => entry.method === "PUT");
  expect(writes.length).toBe(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.protocols.length).toBe(1);
  expect(saved.protocols[0].message).toBe("preserved legacy message");
  expect(saved.settings.tcpWorkspaces["legacy-tcp"]).toBe(undefined);
});

test("native TCP sends one framed method and persists only the selected response example and editor", async () => {
  const definition = {
    id: "tcp-method",
    type: "tcp",
    name: "报文查询",
    url: "127.0.0.1",
    port: 9001,
    duration: 2500,
    completion: "delimiter",
    delimiterHex: "0d0a",
  };
  const body = '{"fields":["HELLO","WORLD"],"delimiter":"|","trailing":true}';
  const script = 'console.log("framed-method");';
  const out = '{"ok":true}\r\n';
  const dispatch = origin + "/api/projects/demo/protocol";
  const untouched = { after: "keep this other editor" };
  const incoming = server({
    protocols: [definition],
    settings: { wireTabEditors: { other: untouched } },
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...incoming,
      ["POST " + dispatch]: (req: any) => ({
        body: {
          body: out,
          size: 13,
          runId: JSON.parse(req.body).runId,
          recordSaved: true,
          recordId: "tcp-receipt",
          framing: { matched: true, trailingSize: 4 },
          scriptLogs: [{ level: "log", message: "framed-method" }],
        },
      }),
    },
  });
  await app.waitFor("id:tree-tcp-tcp-method");
  await app.press("id:tree-tcp-tcp-method");
  await app.press("id:tcp-family-delimited");
  await app.press("id:tcp-format-mode");
  await app.clear("id:tcp-message-body");
  await app.type("id:tcp-message-body", body);
  await app.press("id:tcp-panel-after");
  await app.type("id:tcp-after", script);
  await app.press("id:tcp-send");
  await app.waitFor("text:已结束");
  expect(app.value("id:tcp-result-body")).toContain('"ok": true');
  expect(app.texts().some((entry) => entry.includes("4 B 尾随数据"))).toBe(
    true,
  );
  await app.press("id:tcp-response-console");
  expect(app.value("id:tcp-console")).toContain("framed-method");
  await app.press("id:tcp-response-actual");
  const actual = JSON.parse(app.value("id:tcp-actual")!);
  expect(actual.message).toEqual({ format: "delimited", ...JSON.parse(body) });
  await app.press("id:tcp-response-examples");
  await app.press("id:tcp-example-save");
  expect(app.value("id:tcp-example-content-0")).toContain('{"ok":true}');
  const operations = app.requests().filter((entry) => entry.method !== "GET");
  expect(operations.map(({ method, url }) => [method, url])).toEqual([
    ["POST", dispatch],
  ]);
  const sent = JSON.parse(operations[0].body!);
  expect(sent).toEqual({
    ...actual,
    name: definition.name,
    runId: sent.runId,
    protocolScripts: { version: 1, before: "", after: script },
  });
  expect(typeof sent.runId).toBe("string");
  await app.press("id:protocol-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((entry) => entry.method === "PUT");
  expect(writes.length).toBe(1);
  const owner = JSON.parse(writes[0].body!);
  expect(owner.protocols).toEqual([
    { ...definition, folder: "", message: actual.message },
  ]);
  expect(owner.settings.wireTabEditors).toEqual({
    other: untouched,
    "tcp-method": { after: script, examples: [out] },
  });
  await app.press("label:关闭 报文查询");
  await app.press("id:tree-tcp-tcp-method");
  expect(app.accessibility("id:tcp-family-delimited")?.checked).toBe("true");
  await app.press("id:tcp-format-mode");
  expect(JSON.parse(app.value("id:tcp-message-body")!)).toEqual(
    JSON.parse(body),
  );
});

test("opening a saved session uses its stored handshake and selected environment", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      protocols: [
        {
          id: "saved-stream",
          name: "项目事件流",
          type: "sse",
          url: "http://127.0.0.1/events",
          templateMode: "variables",
          handshake: { requiredHeaders: ["x-demo"] },
          method: "POST",
          body: "{{value}}",
          bodyType: "text",
        },
      ],
    }),
  });
  await app.waitFor("text:项目事件流");
  await app.press("text:项目事件流");
  await app.press("id:sse-panel-headers");
  await app.press("id:sse-headers-text");
  await app.type("id:sse-headers", "x-demo: test");
  await app.press("id:protocol-connect");
  await app.waitFor("text:接收中");
  const call = app
    .requests()
    .find((r) => r.method === "POST" && r.url.endsWith("/protocol-sessions"))!;
  expect(JSON.parse(call.body!)).toEqual({
    definitionId: "saved-stream",
    environmentId: "dev",
    headers: { "x-demo": "test" },
  });
});
