import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";
import { clearField, origin, request, fixtureProject, server, launch, openManualImport } from "./workbench-helpers";

const unaryFixture = {
  id: "own-unary",
  name: "原生 RPC",
  target: "grpcs://localhost:9001",
  service: "demo.Echo",
  method: "Say",
  timeoutMs: 5000,
  proto:
    'syntax="proto3"; package demo; message Note {string text=1;} service Echo {rpc Say(Note) returns(Note); rpc Watch(Note) returns(stream Note);}',
};
const unaryInspection = {
  sha256: "f".repeat(64),
  services: [
    {
      name: "demo.Echo",
      methods: [
        { name: "Say", requestStream: false, responseStream: false },
        { name: "Watch", requestStream: false, responseStream: true },
      ],
    },
  ],
};
const grpcRoute = origin + "/api/projects/demo/grpc-";
async function unaryApp(routes = {}, definition: typeof unaryFixture | null = unaryFixture) {
  return open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server({ settings: { grpcDefinitions: definition ? [definition] : [] } }),
      ["POST " + grpcRoute + "schema"]: { body: unaryInspection },
      ["POST " + grpcRoute + "draft-run"]: (req: any) => ({
        body: { runId: JSON.parse(req.body).runId, status: { code: 0 }, messages: [{}], recordSaved: true },
      }),
      ...routes,
    },
  });
}

test("gRPC transport sits before the address, preserves the endpoint and sends the chosen scheme", async () => {
  const app = await unaryApp({}, null);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:gRPC");
  await app.press("id:project-form-submit");
  await app.press("id:grpc-manual");
  const transport = "id:grpc-transport", url = "id:protocol-url";
  await app.waitFor(transport);
  const selector = app.layout(transport)!, address = app.layout(url)!;
  expect(selector.x + selector.width <= address.x).toBe(true);
  expect(Math.abs(selector.y - address.y) < 5).toBe(true);
  await app.type(url, "grpc://[::1]:50051");
  await app.press(transport);
  expect(app.layout("role:option[gRPC]")!.y < app.layout("role:option[gRPC TLS]")!.y).toBe(true);
  await app.press("role:option[gRPC TLS]");
  expect(app.value(url)).toBe("grpcs://[::1]:50051");
  await app.press(transport);
  await app.press("role:option[gRPC]");
  expect(app.value(url)).toBe("grpc://[::1]:50051");
  await clearField(app, url);
  await app.type(url, "grpcs://demo.test:443");
  await app.press(transport);
  await app.press("role:option[gRPC]");
  expect(app.value(url)).toBe("grpc://demo.test:443");
  await app.press(transport);
  await app.press("role:option[gRPC TLS]");
  await app.type("label:Proto 定义", 'syntax="proto3"; package demo; service Echo { rpc Say(Note) returns(Note); } message Note { string text=1; }');
  await app.type("label:服务", "demo.Echo");
  await app.type("label:方法", "Say");
  await app.press("id:protocol-connect");
  await app.waitFor("text:gRPC 0 · OK");
  const calls = app.requests().filter((r) => r.url.endsWith("/grpc-draft-run"));
  expect(calls.length).toBe(1);
  expect(JSON.parse(calls[0].body!).draft.target).toBe("grpcs://demo.test:443");
});

test("gRPC calls the selected unary method without saving a draft or sending HTTP", async () => {
  const app = await unaryApp({}, null);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:gRPC");
  await app.press("id:project-form-submit");
  await app.press("id:grpc-manual");
  await app.type("id:protocol-url", "grpc://127.0.0.1:50051");
  await app.type(
    "label:Proto 定义",
    'syntax="proto3"; package demo; service Echo { rpc Say(Note) returns(Note); } message Note { string text=1; }',
  );
  await app.type("label:服务", "demo.Echo");
  await app.type("label:方法", "Say");
  await app.type("label:消息", '{"text":"原生"}');
  await app.keyboard.press("mod+enter");
  await app.waitFor("text:gRPC 0 · OK");
  const posts = app.requests().filter((r) => r.method === "POST" && !r.url.endsWith("/grpc-schema"));
  expect(posts.length).toBe(1);
  expect(posts[0].url.endsWith("/grpc-draft-run")).toBe(true);
  const data = JSON.parse(posts[0].body!);
  expect([data.draft.target, data.service, data.method, data.messages]).toEqual(
    ["grpc://127.0.0.1:50051", "demo.Echo", "Say", [{ text: "原生" }]],
  );
});

test("native gRPC saves only its definition and preserves both drafts after a rejected write", async () => {
  const path = origin + "/api/projects/demo";
  const target = "grpc://127.0.0.1:50051";
  const editedTarget = "grpc://127.0.0.1:50052";
  const httpDraft = origin + "/unsaved-http";
  const definition = {
    id: "grpc-save",
    name: "gRPC save fixture",
    target,
    proto: 'syntax="proto3"; package demo; service Echo { rpc Say(Note) returns(Note); } message Note { string text=1; }',
    service: "demo.Echo",
    method: "Say",
  };
  let disk = {
    ...fixtureProject({ configRevision: 1, _diskFingerprint: "grpc-original" }),
    settings: { grpcDefinitions: [definition] },
  };
  let rejectSave = true;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    network: {
      ...server(disk),
      ["GET " + path]: () => ({ body: disk }),
      ["PUT " + path]: (request: StubRequest) => {
        if (rejectSave)
          return {
            status: 409,
            body: { error: "gRPC CAS stale", commit_outcome: "not_committed" },
          };
        disk = {
          ...JSON.parse(request.body!),
          revision: 2,
          configRevision: 2,
          _diskFingerprint: "grpc-saved",
        };
        return { body: disk };
      },
    },
  });
  const writes = () => app.requests().filter((r) => r.method === "PUT");

  await app.waitFor("id:url");
  await clearField(app, "id:url");
  await app.type("id:url", httpDraft);
  await app.press("id:tree-grpc-grpc-save");
  await clearField(app, "id:protocol-url");
  await app.type("id:protocol-url", editedTarget);
  await app.press("id:protocol-save");
  await app.waitFor("text:gRPC CAS stale");
  expect(writes().length).toBe(1);
  expect(disk.settings.grpcDefinitions[0].target).toBe(target);
  expect(app.value("id:protocol-url")).toBe(editedTarget);

  rejectSave = false;
  await app.press("id:protocol-save");
  await app.waitFor("text:已保存到本地");
  expect(writes().length).toBe(2);
  for (const write of writes()) {
    expect(write.url).toBe(path);
    const payload = JSON.parse(write.body!);
    expect(payload.configRevision).toBe(1);
    expect(payload._diskFingerprint).toBe("grpc-original");
    expect(payload.requests).toEqual([request]);
    expect(payload.settings.grpcDefinitions[0].target).toBe(editedTarget);
  }
  expect(disk.settings.grpcDefinitions[0].target).toBe(editedTarget);
  await app.press("id:http-tab-first");
  expect(app.value("id:url")).toBe(httpDraft);
});

test("native unary reflection uses two explicit requests and saves only its own definition", async () => {
  const app = await unaryApp({
    ["POST " + grpcRoute + "reflection"]: (req: any) => {
      const input = JSON.parse(req.body);
      return {
        body: {
          runId: input.runId,
          complete: true,
          status: { code: 0 },
          ...(input.service
            ? {
                mode: "service-schema",
                schema: { nested: {} },
                ...unaryInspection,
              }
            : {
                mode: "service-list",
                services: [{ name: "demo.Echo" }],
                schema: null,
              }),
        },
      };
    },
  });
  await app.waitFor("id:url");
  await clearField(app, "id:url");
  await app.type("id:url", origin + "/other-draft");
  await app.press("id:tree-grpc-own-unary");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
  await app.press("text:连接设置");
  for (const field of ["ca", "cert", "key"])
    await app.type("id:grpc-unary-" + field, "fixture-" + field);
  await app.type(
    "id:grpc-unary-metadata",
    '[{"key":"x-example","value":"fixture-value"}]',
  );
  await app.press("id:grpc-reflect-list");
  await app.waitUntil(() => app.enabled("id:grpc-reflect-schema"));
  const inputs = () =>
    app
      .requests()
      .filter((r) => r.url === grpcRoute + "reflection")
      .map((r) => JSON.parse(r.body!));
  expect(inputs().length).toBe(1);
  expect(
    inputs()[0].target === unaryFixture.target && !inputs()[0].service,
  ).toBe(true);
  await app.press("id:grpc-reflect-schema");
  await app.waitFor("text:Say");
  const captured = inputs();
  expect(captured.length).toBe(2);
  expect(
    captured[1].service === "demo.Echo" &&
      captured[0].runId !== captured[1].runId,
  ).toBe(true);
  expect(
    captured.every(
      (v) =>
        v.tls.key === "fixture-key" && v.metadata[0].value === "fixture-value",
    ),
  ).toBe(true);
  await app.press("id:protocol-save");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const writes = app.requests().filter((r) => r.method === "PUT");
  expect(writes.length).toBe(1);
  const disk = JSON.parse(writes[0].body!);
  expect(disk.requests[0].url === request.url).toBe(true);
  expect(disk.settings.grpcDefinitions[0].schema).toEqual({ nested: {} });
  expect("proto" in disk.settings.grpcDefinitions[0]).toBe(false);
  expect(
    JSON.stringify(disk).includes("fixture-key") ||
      JSON.stringify(disk).includes("fixture-value"),
  ).toBe(false);
  expect(
    app
      .requests()
      .some(
        (r) => r.url.endsWith("/grpc-run") || r.url.endsWith("/grpc-draft-run"),
      ),
  ).toBe(false);
  await app.press("id:http-tab-first");
  expect(app.value("id:url") === origin + "/other-draft").toBe(true);
  await app.press("id:tree-grpc-own-unary");
  await app.press("text:连接设置");
  expect(app.value("id:grpc-unary-key")).toBe("");
  expect(app.value("id:grpc-unary-metadata")).toBe("");
});

test("native unary cancellation waits for original status and never replays a lost receipt", async () => {
  let calls = 0;
  const app = await unaryApp({
    ["POST " + grpcRoute + "run"]: (req: any) =>
      ++calls === 1
        ? {
            delay: 1300,
            body: {
              runId: JSON.parse(req.body).runId,
              status: { code: 0 },
              messages: [{}],
              recordSaved: false,
            },
          }
        : { status: 503, body: { error: "fixture" } },
    ["POST " + origin + "/api/cancel"]: { body: { cancelled: true } },
  });
  await app.waitFor("id:tree-grpc-own-unary");
  await app.press("id:tree-grpc-own-unary");
  await app.press("id:protocol-connect");
  await app.waitFor("id:grpc-unary-cancel");
  await app.press("id:grpc-unary-cancel");
  const body = (url: string) =>
    JSON.parse(app.requests().find((r) => r.url === url)!.body!);
  expect(
    body(origin + "/api/cancel").id === body(grpcRoute + "run").runId,
  ).toBe(true);
  await app.waitFor("text:gRPC 0 · OK");
  await app.waitFor("text:执行记录未保存");
  await app.press("id:grpc-unary-receipt");
  await app.waitFor("text:/recordSaved/");
  await app.press("id:grpc-unary-receipt");
  await app.press("id:protocol-connect");
  await app.waitFor("text:调用结果未知，请核对执行记录");
  expect(calls).toBe(2);
});

test("native unary refuses a streaming method when the user skips parsing", async () => {
  const app = await unaryApp({}, { ...unaryFixture, method: "Watch" });
  await app.waitFor("id:tree-grpc-own-unary");
  await app.press("id:tree-grpc-own-unary");
  await app.keyboard.press("mod+enter");
  await app.waitFor("text:流式方法请使用交互式流");
  expect(app.requests().some((r) => r.url.endsWith("/grpc-run"))).toBe(false);
});

test("native gRPC stream shares the uncertain-project gate until the owner reloads", async () => {
  const app = await unaryApp({
    ["POST " + origin + "/api/projects/demo/import"]: { status: 503, body: { error: "收据丢失" } },
    ["POST " + grpcRoute + "creation-intents"]: { status: 400, body: { error: "测试已收到创建意图" } },
  }, { ...unaryFixture, method: "Watch" });
  await openManualImport(app);
  await app.type("id:manual-import-text", "{}");
  await app.press("id:manual-import-submit");
  await app.waitFor("text:/收据丢失.*重新加载/");
  await app.keyboard.press("Escape");
  async function stream() {
    await app.press("id:tree-grpc-own-unary");
    if (!app.shows("id:grpc-stream-start")) await app.press("id:grpc-mode-stream");
    await app.waitFor("text:服务端流");
    await app.press("id:grpc-stream-start");
  }
  const intents = () => app.requests().filter((r) => r.url === grpcRoute + "creation-intents").length;
  await stream();
  await app.waitFor("text:/请重新加载原项目/");
  expect(intents()).toBe(0);
  await app.press("label:重新加载项目");
  await app.waitFor("id:tree-grpc-own-unary");
  await stream();
  await app.waitFor("text:测试已收到创建意图");
  expect(intents()).toBe(1);
});

test("native unary late replies preserve newer input and distinguish uncertain history", async () => {
  const app = await unaryApp({
    ["POST " + grpcRoute + "reflection"]: (req: any) => ({
      delay: 900,
      body: { runId: JSON.parse(req.body).runId, complete: true, mode: "service-list",
        services: [{ name: "demo.Echo" }], schema: null, status: { code: 0 } },
    }),
    ["POST " + grpcRoute + "draft-run"]: (req: any) => ({
      delay: 900,
      body: { runId: JSON.parse(req.body).runId, status: { code: 0 }, messages: [{}],
        recordSaved: false, persistenceOutcome: { code: "PROJECT_COMMIT_UNCERTAIN" } },
    }),
  });
  await app.waitFor("id:tree-grpc-own-unary");
  await app.press("id:tree-grpc-own-unary");
  await app.press("id:grpc-reflect-list");
  await app.type("label:Proto 定义", " ");
  await app.waitUntil(() => app.enabled("id:grpc-reflect-list"));
  expect(app.enabled("id:grpc-reflect-schema")).toBe(false);
  await app.press("id:protocol-connect");
  await app.waitFor("id:grpc-unary-cancel");
  await app.type("label:消息", "{}");
  await app.waitFor("text:调用结果未知，请核对执行记录");
  expect(app.value("label:消息")).toBe("{}");
  await app.press("id:protocol-connect");
  await app.waitFor("text:执行记录保存结果未知，请重新加载核对");
  expect(app.shows("text:gRPC 0 · OK")).toBe(true);
  expect(app.shows("text:执行记录未保存")).toBe(false);
  expect(app.requests().filter((r) => r.url === grpcRoute + "draft-run").length).toBe(2);
  await app.press("text:连接设置");
  expect(app.shows("text:/请求、响应和错误详情会写入执行记录/")).toBe(true);
  await app.type("id:grpc-unary-key", "fixture-key");
  await app.press("id:grpc-mode-stream");
  await app.press("text:连接设置");
  expect(app.shows("text:/请求、响应和错误详情会写入执行记录/")).toBe(true);
  await app.press("id:grpc-mode-call");
  await app.press("text:连接设置");
  expect(app.value("id:grpc-unary-key")).toBe("");
});

test("recursive folder scopes require trust confirmation, persist across reopen and can be disabled", async () => {
  const network = server();
  async function settings() {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      network,
    });
    await app.waitFor("id:page-settings");
    await app.press("id:page-settings");
    await app.press("id:settings-nav-more");
    await app.press("id:settings-nav-parameters");
    await app.waitFor("label:目录递归继承");
    return app;
  }
  const app = await settings();
  await app.press("label:目录递归继承");
  const warning = await waitConfirmDialog(app);
  expect(warning.message).toContain("信任");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.press("label:目录递归继承");
  await chooseConfirmAction(app, "enable");
  await app.press("text:保存配置");
  await app.waitUntil(() =>
    app.requests().some((entry) => entry.method === "PUT"),
  );
  const enabled = app.requests().find((entry) => entry.method === "PUT")!;
  expect(JSON.parse(enabled.body!).settings.recursiveFolderScopes).toBe(true);
  const reopened = await settings();
  await reopened.press("label:目录递归继承");
  expect(reopened.shows("id:confirm-dialog")).toBe(false);
  await reopened.press("text:保存配置");
  await reopened.waitUntil(() =>
    reopened.requests().some((entry) => entry.method === "PUT"),
  );
  const disabled = reopened.requests().find((entry) => entry.method === "PUT")!;
  expect(JSON.parse(disabled.body!).settings.recursiveFolderScopes).toBe(false);
});

test("Redis SET confirmation identifies a single target, expiry loss and the one-call grant", async () => {
  const route = origin + "/api/projects/demo/database";
  const app = await open("./workbench-fixture.tsx", {
    width: 900,
    height: 980,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [],
      },
      ["POST " + route]: { body: { applied: true, acknowledged: true } },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("text:数据库连接");
  await app.press("label:数据库类型");
  await app.press("text:Redis");
  await app.waitFor("id:db-host");
  await clearField(app, "id:db-host");
  await app.type("id:db-host", "redis.fixture");
  await clearField(app, "id:db-database");
  await app.type("id:db-database", "4");
  await clearField(app, "id:db-sql");
  await app.type("id:db-sql", '["SET","order:42","sample"]');
  const grant = "label:仅本次允许 Redis SET（单键）";
  await app.press(grant);
  await app.press("label:验证 TLS");
  expect(app.shows("text:执行只读查询")).toBe(true);
  await app.press("label:验证 TLS");
  await app.press(grant);
  await app.press("id:db-query");
  const redisPrompt = await waitConfirmDialog(app);
  expect(redisPrompt.message).toContain("redis.fixture:6379/4");
  expect(redisPrompt.message).toContain('目标键 "order:42"');
  expect(redisPrompt.message).toContain("移除已有过期时间");
  expect(redisPrompt.message).toContain("不能回滚");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().filter((r) => r.url === route)).toHaveLength(0);
  await app.press(grant);
  await app.press("id:db-query");
  await chooseConfirmAction(app, "write");
  await app.waitFor("id:db-result");
  expect(app.shows("text:执行只读查询")).toBe(true);
  const sent = app.requests().filter((r) => r.url === route);
  expect(sent).toHaveLength(1);
  const body = JSON.parse(sent[0].body!);
  expect(body.allowWrite).toBe(true);
  expect(JSON.parse(body.sql)).toEqual(["SET", "order:42", "sample"]);
});

test("native send keeps repeated ordinary header rows and the selected Hawk credentials", async () => {
  const headers = [
    { key: "X-Repeat", value: "first", enabled: true },
    { key: "x-repeat", value: "second", enabled: true },
    { key: "X-Repeat", value: "disabled", enabled: false },
  ];
  const auth = {
    type: "hawk",
    id: "local-fixture",
    key: "fixture-key",
    algorithm: "sha256",
    payloadHash: "enabled",
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ requests: [{ ...request, headers, auth }] }),
      ["POST " + origin + "/api/projects/demo/execute"]: {
        body: { status: 200, outcome: "passed" },
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitUntil(() =>
    app.requests().some((entry) => entry.url.endsWith("/execute")),
  );
  const posted = JSON.parse(
    app.requests().find((entry) => entry.url.endsWith("/execute"))!.body!,
  ).request;
  expect(posted.headers.map((r: any) => [r.key, r.value, r.enabled])).toEqual(
    headers.map((r) => [r.key, r.value, r.enabled]),
  );
  expect(posted.auth.type).toBe("hawk");
  expect(posted.auth.id).toBe(auth.id);
  expect(posted.auth.key).toBe(auth.key);
});

test("native database grant discloses result destinations, and request edits preserve frozen plans and cases", async () => {
  const operation = (name: string) => ({
    type: "database",
    connectionId: "live",
    sql: "SELECT 1",
    name,
    path: "$.rows[0].value",
    parameters: [],
  });
  const first = operation("firstValue");
  const second = operation("lastValue");
  const source = { ...request, before: [first, second] };
  const plan = { id: "p", name: "frozen", steps: [{ request: source }] };
  const item = { id: "c", name: "frozen case", request: source };
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ requests: [source], plans: [plan], cases: [item] }),
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
      ["GET " + lane + "/database-connections"]: {
        body: [{ id: "live", name: "会话只读", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("label:下移操作 1");
  await app.press("label:停用 >> nth=0");
  await app.press("id:db-select-1");
  await app.press("label:编辑 / 重新绑定");
  await app.waitFor("id:operation-db-parameters");
  await app.type("id:operation-db-parameters", "{}");
  await app.press("label:取消");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press("id:db-select-1");
  await app.press("label:编辑 / 重新绑定");
  await app.waitFor("id:operation-db-parameters");
  expect(app.value("id:operation-db-parameters")).toBe("[]");
  await app.press("label:取消");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press("label:移除操作 >> nth=1");
  await chooseConfirmAction(app, "cancel");
  expect(app.value("id:db-result-name-1")).toBe("firstValue");
  await app.press("label:移除操作 >> nth=1");
  await chooseConfirmAction(app, "remove");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!);
  expect(saved.requests[0].before).toEqual([{ ...second, enabled: false }]);
  expect(saved.plans[0].steps[0].request.before).toEqual([first, second]);
  expect(saved.cases[0].request.before).toEqual([first, second]);
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("text:数据库连接");
  await app.type("id:db-filename", "/tmp/fixture.db");
  await app.press("text:授权为本项目会话连接");
  await app.press("text:确认授权");
  const authPrompt = await waitConfirmDialog(app);
  await chooseConfirmAction(app, "cancel");
  for (const target of ["变量", "HTTP 请求", "历史", "重启后失效"]) {
    expect(authPrompt.message).toContain(target);
  }
  expect(app.requests().filter((x) => x.method === "POST")).toHaveLength(0);
});

test("native AWS signing explains how repeated fields are transmitted", async () => {
  const { authNotes } = await import("../../../src/shared/auth-field-model.js");
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, auth: { type: "aws" } }] }),
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  expect(authNotes.aws).toContain("按顺序规范化空白并以逗号合并后签名发送");
  await app.waitFor("text:" + authNotes.aws);
});

test("native JWT Bearer form groups advanced fields under more and toggles header/query controls", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, auth: { type: "jwt" } }] }),
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.waitFor("id:auth-field-addTokenTo");
  await app.waitFor("id:auth-field-algorithm");
  await app.waitFor("id:auth-field-secret");
  await app.waitFor("id:auth-field-isSecretBase64Encoded");
  await app.waitFor("id:auth-field-payload");
  expect(app.shows("id:auth-field-headerPrefix")).toBe(false);
  expect(app.shows("id:auth-field-header")).toBe(false);
  await app.press("id:auth-field-isSecretBase64Encoded");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-headerPrefix");
  await app.waitFor("id:auth-field-header");
  expect(app.shows("id:auth-field-queryParamKey")).toBe(false);
  expect(app.shows("text:Locapi会自动为其中某些字段生成默认值，除非指定了值")).toBe(true);
  const { authNotes } = await import("../../../src/shared/auth-field-model.js");
  expect(app.shows("text:" + authNotes.jwt)).toBe(false);
  await app.press("id:auth-field-addTokenTo");
  await app.press("text:Query Param");
  await app.waitFor("id:auth-field-queryParamKey");
  expect(app.shows("id:auth-field-headerPrefix")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(saved.requests[0].auth).toEqual({
    type: "jwt",
    isSecretBase64Encoded: true,
    addTokenTo: "queryParam",
  });
});

test("native Digest auth supports disable-retry policy and optional advanced fields under more", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, auth: { type: "digest" } }] }),
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.waitFor("id:auth-field-disableRetryRequest");
  await app.waitFor("id:auth-field-username");
  await app.waitFor("id:auth-field-password");
  expect(app.shows("id:auth-field-realm")).toBe(false);
  expect(app.shows("id:auth-field-algorithm")).toBe(false);
  await app.press("id:auth-field-disableRetryRequest");
  await app.type("id:auth-field-username", "Mufasa");
  await app.type("id:auth-field-password", "secret");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-realm");
  await app.waitFor("id:auth-field-nonce");
  await app.waitFor("id:auth-field-algorithm");
  await app.waitFor("id:auth-field-qop");
  await app.waitFor("id:auth-field-nc");
  await app.waitFor("id:auth-field-cnonce");
  await app.waitFor("id:auth-field-opaque");
  await app.type("id:auth-field-realm", "testrealm@example.com");
  await app.type("id:auth-field-nonce", "abc123");
  await app.press("id:auth-field-algorithm");
  await app.press("text:SHA-256");
  await app.type("id:auth-field-qop", "auth-int");
  await app.type("id:auth-field-nc", "00000001");
  await app.type("id:auth-field-cnonce", "0a4f113b");
  await app.type("id:auth-field-opaque", "op1");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(saved.requests[0].auth).toEqual({
    type: "digest",
    username: "Mufasa",
    password: "secret",
    realm: "testrealm@example.com",
    nonce: "abc123",
    qop: "auth-int",
    nc: "00000001",
    cnonce: "0a4f113b",
    opaque: "op1",
    challengePolicy: { algorithm: "SHA-256", retry: false },
  });
});

test("native OAuth1, Hawk, AWS, NTLM, EdgeGrid and ASAP forms align advanced controls under more", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, auth: { type: "oauth1" } }] }),
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.waitFor("id:auth-field-placement");
  await app.waitFor("id:auth-field-signatureMethod");
  expect(app.shows("id:auth-grant")).toBe(false);
  await app.press("id:auth-field-signatureMethod");
  for (const method of [
    "HMAC-SHA1",
    "HMAC-SHA256",
    "HMAC-SHA512",
    "RSA-SHA1",
    "RSA-SHA256",
    "RSA-SHA512",
    "PLAINTEXT",
  ]) {
    expect(app.shows("text:" + method)).toBe(true);
  }
  await app.press("text:RSA-SHA256");
  await app.waitFor("id:auth-field-privateKey");
  expect(app.shows("id:auth-field-consumerSecret")).toBe(false);
  await app.press("id:auth-field-signatureMethod");
  await app.press("text:HMAC-SHA1");
  await app.waitFor("id:auth-field-consumerSecret");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-includeBodyHash");
  await app.waitFor("id:auth-field-includeEmptyParams");
  expect(app.value("id:auth-field-version")).toBe("1.0");
  await app.press("id:auth-field-placement");
  await app.press("text:Request Headers");
  await app.press("id:auth-field-includeBodyHash");
  await app.press("id:auth-field-includeEmptyParams");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(saved.requests[0].auth.parameterPolicy).toEqual({
    placement: "header",
    includeBodyHash: false,
    includeEmptyParams: false,
    headerEncoding: "percent",
  });

  await app.press("id:request-auth");
  await app.press("text:OAuth 2.0");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-refreshTokenUrl");
  await app.waitFor("id:oauth2-more-tab-auth");
  await app.type("id:oauth2-param-key-0", "prompt");
  await app.type("id:oauth2-param-value-0", "consent");
  await app.press("id:oauth2-more-tab-token");
  await app.waitFor("id:oauth2-param-sendin-0");
  await app.type("id:oauth2-param-key-0", "audience");
  await app.type("id:oauth2-param-value-0", "https://api.example");
  await app.press("id:oauth2-more-tab-refresh");
  await app.waitFor("text:在添加或更新参数时，需要生成并使用新的访问令牌以应用更改。");

  await app.press("id:request-auth");
  await app.press("text:NTLM Authentication [Beta]");
  await app.waitFor("id:auth-field-disableRetryRequest");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-domain");
  await app.waitFor("id:auth-field-workstation");

  await app.press("id:request-auth");
  await app.press("text:Hawk authentication");
  await app.waitFor("id:auth-field-id");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-payloadHash");

  await app.press("id:request-auth");
  await app.press("text:AWS Signature");
  await app.waitFor("id:auth-field-addAuthDataToQuery");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-region");
  await app.waitFor("id:auth-field-service");

  await app.press("id:request-auth");
  await app.press("text:Akamai EdgeGrid");
  await app.waitFor("id:auth-field-accessToken");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-baseURL");

  await app.press("id:request-auth");
  await app.press("text:ASAP(Atlassian)");
  await app.waitFor("id:auth-field-alg");
  await app.press("id:auth-more-toggle");
  await app.waitFor("id:auth-field-claims");
  await app.waitFor("id:auth-field-ttlSeconds");
});

test("native DDL preview explains an unevaluated default before the user saves it", async () => {
  const note = "默认表达式未求值: CURRENT_TIMESTAMP";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/dictionary-preview"]: {
        body: [
          { entry: { id: "stamp", key: "modified", type: "string", note }, duplicate: false },
          { entry: { id: "flag", key: "active", type: "boolean", required: true, default: false }, duplicate: false },
        ],
      },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-import");
  await app.press("label:从数据库导入");
  await app.press("label:输入建表SQL(DDL)");
  await app.type("label:字典来源", "CREATE TABLE t(modified TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
  await app.waitFor("label:导入 modified");
  expect(app.shows("text:" + note)).toBe(true);
  expect(app.shows("text:false")).toBe(true);
  expect(app.shows("text:boolean · 必填")).toBe(true);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.press("id:share-confirm");
  await app.waitUntil(() => app.requests().some((entry) => entry.method === "PUT"));
  const stored = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(stored.parameterDictionary[0].note).toBe(note);
  expect(stored.parameterDictionary[0].default).toBe(undefined);
  expect(stored.parameterDictionary[1].default).toBe(false);
});

test("native dictionary Key-Value preview skips blank input with reduced motion", async () => {
  const previewUrl = origin + "/api/projects/demo/dictionary-preview";
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    reducedMotion: true,
    network: {
      ...server(),
      ["POST " + previewUrl]: {
        body: [{ entry: { id: "fixture", key: "auditCode", type: "string" }, duplicate: false }],
      },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-import");
  await app.keyboard.press("mod+s");
  await app.type("label:字典来源", "   ");
  await app.keyboard.press("mod+s");
  expect(app.requests().filter((entry) => entry.url === previewUrl)).toHaveLength(0);
  await app.type("label:字典来源", "auditCode: Code");
  await app.waitFor("label:导入 auditCode");
  expect(app.requests().filter((entry) => entry.url === previewUrl)).toHaveLength(1);
});

test("native dictionary JSON import keeps malformed and empty input on the source screen", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/dictionary-preview"]: { body: [] },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-import");
  await app.press("label:Raw-Json格式");
  await clearField(app, "label:字典来源");
  await app.type("label:字典来源", '{"audit":');
  await app.waitFor("text:JSON 格式有误，请检查引号、逗号和括号。");
  expect(app.requests().filter((entry) => entry.url.endsWith("/dictionary-preview"))).toHaveLength(0);
  await clearField(app, "label:字典来源");
  await app.type("label:字典来源", "{}");
  expect(app.shows("text:JSON 格式有误，请检查引号、逗号和括号。")).toBe(false);
  await app.waitFor("text:未找到可导入的字段。");
  expect(app.shows("label:字典来源")).toBe(true);
  expect(app.shows("id:share-confirm")).toBe(true);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

test("native dictionary request extraction retains selections hidden by a filter", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: {
      ...server({ requests: [
        { ...request, name: "North source" },
        { ...request, id: "second", name: "South source", method: "PATCH" },
      ] }),
      ["POST " + origin + "/api/projects/demo/dictionary-preview"]: {
        body: [{ entry: { id: "imported", key: "region", type: "string" }, duplicate: false }],
      },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-import");
  await app.press("label:已有API获取");
  await app.press("label:选择接口 North source");
  await app.press("id:import-request-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-PATCH");
  await app.keyboard.press("Escape");
  await app.keyboard.press("Escape");
  expect(app.shows("label:选择接口 North source")).toBe(false);
  await app.type("label:搜索已保存接口", "South");
  await app.press("label:全选搜索结果");
  await app.waitFor("text:已选择 2 项");
  await app.press("label:一键获取字段");
  await app.waitFor("label:导入 region");
  const preview = app.requests().find((entry) => entry.url.endsWith("/dictionary-preview"))!;
  expect(JSON.parse(preview.body!)).toEqual({ requestIds: ["first", "second"], format: "requests" });
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.waitFor("label:搜索已保存接口");
  await app.waitFor("text:已选择 2 项");
  expect(app.value("label:搜索已保存接口")).toBe("South");
  await app.keyboard.press("End");
  await app.keyboard.press("x");
  await app.waitUntil(() => app.value("label:搜索已保存接口") === "Southx");
});

test("native dictionary empty database menu keeps table disabled and creates via the shared dialog", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    reducedMotion: true,
    network: {
      ...server(),
      ["GET " + lane + "/database-connections"]: { body: [] },
      ["POST " + lane + "/database-connections"]: {
        body: {
          id: "demo-db",
          type: "mysql",
          name: "Audit",
          description: "测试说明",
        },
      },
      ["DELETE " + lane + "/database-connections"]: { body: { ok: true } },
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-database");
  await app.waitFor("text:暂无数据");
  expect(app.shows("text:配置连接")).toBe(false);
  await app.press("id:grant-new");
  await app.waitFor("id:grant-name");
  await app.press("label:SSH");
  await app.waitFor("text:通过 SSH 连接");
  await app.press("label:常规");
  await app.type("id:grant-name", "Audit");
  await app.type("label:说明", "测试说明");
  await app.type("id:db-host", "db.test");
  await app.press("id:share-confirm");
  await chooseConfirmAction(app, "grant");
  await app.waitFor("id:grant-name", { state: "gone" });
  await app.waitFor("text:测试说明");
  const created = app
    .requests()
    .find(
      (r) => r.method === "POST" && r.url.endsWith("/database-connections"),
    );
  expect(JSON.parse(created!.body!)).toMatchObject({
    type: "mysql",
    name: "Audit",
    description: "测试说明",
    host: "db.test",
  });
  await app.press("label:撤销 Audit");
  await chooseConfirmAction(app, "revoke");
  await app.waitFor("text:暂无数据");
  expect(app.shows("text:测试说明")).toBe(false);
  await app.press("id:dictionary-nav-dictionary");
  await app.press("id:dictionary-import");
  await app.press("label:从数据库导入");
  await app.waitUntil(() => app.enabled("label:选择 MySQL 会话连接"));
  expect(app.enabled("label:选择要导入字段的数据库表")).toBe(false);
  await app.press("label:选择 MySQL 会话连接");
  await app.waitFor("text:暂无数据");
  expect(
    app.requests().some((r) => r.url.endsWith("/dictionary-database")),
  ).toBe(false);
});

test("native dictionary MySQL import selects a connection and table before committing preview rows", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + lane + "/database-connections"]: {
        body: [{ id: "mysql", name: "Audit MySQL", type: "mysql" }, { id: "redis", name: "Cache", type: "redis" }],
      },
      ["POST " + lane + "/dictionary-database"]: (req: StubRequest) => {
        const choice = JSON.parse(req.body!);
        expect(choice.connectionId).toBe("mysql");
        if (!choice.table) return { body: ["audit_fields"] };
        expect(choice.table).toBe("audit_fields");
        return { body: [{ entry: { id: "code", key: "audit_live_code", type: "integer", default: 7 }, duplicate: false }] };
      },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-import");
  await app.press("label:从数据库导入");
  await app.press("label:选择 MySQL 会话连接");
  expect(app.shows("text:Cache")).toBe(false);
  await app.press("text:Audit MySQL");
  await app.press("label:选择要导入字段的数据库表");
  await app.press("text:audit_fields");
  await app.waitFor("text:7");
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
  await app.press("id:share-confirm");
  await app.waitFor("label:编辑 audit_live_code");
  const write = app.requests().find((entry) => entry.method === "PUT")!;
  expect(JSON.parse(write.body!).parameterDictionary[0].default).toBe(7);
});

test("native visual schema keeps headings and actions in view, and applies typed deletion guards", async () => {
  const source = {
    type: "object",
    properties: {
      anchored: { type: "string", $anchor: "keep" },
      literal: { type: "string", examples: [{ $anchor: "data" }] },
      remaining: { type: "boolean" },
      pointer: { $ref: "#/allOf/1" },
    },
    allOf: [{ type: "object" }, { type: "object" }],
  };
  for (const width of [1188, 740]) {
    const app = await launch(width, 848);
    await app.waitFor("id:url");
    if (app.shows("id:compact-request-mode")) {
      await app.press("id:compact-request-mode");
      await app.press("text:设计");
    } else await app.press("label:设计");
    await app.press("id:design-tab-body");
    await app.hover("id:design-body-card");
    await app.press("id:design-request-schema-inline");
    await clearField(app, "id:request-schema-json");
    await app.type("id:request-schema-json", JSON.stringify(source));
    await app.hover("id:design-body-card");
    await app.press("id:visual-schema");
    const box = (id: string) => app.layout("id:" + id)!;
    const full = box("schema-tree-panel");
    const title = () => app.layout("id:share-window >> label:关闭")!;
    const footer = () => app.layout("id:share-window >> label:确定")!;
    const headingY = box("schema-tree-heading").y;
    expect(Math.abs(full.width - box("schema-content-panels").width) < 2).toBe(true);
    const firstRowY = app.layout("label:编辑 anchored")!.y;
    await app.scroll("id:schema-tree-rows", 200);
    expect(box("schema-tree-heading").y).toBe(headingY);
    expect(app.layout("label:编辑 anchored")!.y < firstRowY).toBe(true);
    await app.scroll("id:schema-tree-rows", -200);
    await app.press("label:删除 anchored");
    await app.waitFor("text:包含结构标识或锚点，请用JSON编辑删除");
    expect(app.shows("label:编辑 anchored")).toBe(true);
    await app.press("label:删除 allOf 分支 1");
    await app.waitFor("text:此字段被本地引用使用，请先在JSON中更新引用");
    await app.press("label:删除 literal");
    await app.press("label:组合 根结构");
    const tree = box("schema-tree-panel"), form = box("schema-form-panel");
    if (width >= 790) expect(tree.x + tree.width <= form.x).toBe(true);
    else expect(tree.y + tree.height <= form.y).toBe(true);
    await app.press("label:应用字段");
    await app.waitFor("label:删除 oneOf 分支 1");
    await app.press("label:编辑 remaining");
    const titleY = title().y, footerY = footer().y;
    await app.press("label:范围、格式与枚举");
    await app.type("label:字段说明", "保留");
    const action = app.layout("label:应用字段")!;
    expect(action.y + action.height <= footer().y).toBe(true);
    expect(title().y).toBe(titleY);
    expect(footer().y).toBe(footerY);
    if (width < 790) {
      await app.press("id:share-window >> label:关闭");
      expect(JSON.parse(app.value("id:request-schema-json")!)).toEqual(source);
      continue;
    }
    await app.press("id:share-window >> label:确定");
    await app.keyboard.press("mod+s");
    await app.waitFor("text:已保存到本地");
    const saved = JSON.parse(app.requests().filter(r => r.method === "PUT").at(-1)!.body!).requests[0].schema;
    expect(Object.hasOwn(saved.properties,"literal")).toBe(false);
    expect(saved.properties.anchored).toEqual(source.properties.anchored);
    expect(saved.properties.pointer).toEqual(source.properties.pointer);
    expect(saved.properties.remaining.description).toBe("保留");
    expect(saved.allOf).toEqual(source.allOf);
    expect(saved.oneOf).toEqual([{type:"string"}]);
  }
});
