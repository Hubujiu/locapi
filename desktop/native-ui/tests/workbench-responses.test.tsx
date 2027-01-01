import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, request, server, launch, openEnvironmentCookies } from "./workbench-helpers";

test("native debug Cookie library keeps failed edits and masks receipts while parameter toggles stay independent", async () => {
  const service = origin + "/api/projects/demo/cookies";
  const calls: any[] = [];
  let state = { enabled: false, revision: 3, domains: ["example.test"], cookies: [] as any[] },
    reject = true;
  const net = {
    ...server(),
    ["GET " + service + "?environmentId=dev"]: () => ({ body: state }),
    ["POST " + service]: (r: any) => {
      const op = JSON.parse(r.body);
      calls.push(op);
      if (
        op.expectedRevision !== state.revision ||
        (reject && op.operation === "set")
      ) {
        reject = false;
        return { status: 409, body: { error: "版本已变化，请重试" } };
      }
      state = {
        enabled: op.enabled ?? state.enabled,
        domains: state.domains,
        revision: state.revision + 1,
        cookies:
          op.operation === "set"
            ? [
                {
                  key: "review",
                  value: "private-example",
                  domain: "example.test",
                  path: "/",
                  hostOnly: true,
                },
              ]
            : op.operation === "clear"
              ? []
              : state.cookies,
      };
      return { body: state };
    },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: net,
  });
  await app.waitFor("id:param-cookies");
  await app.press("id:param-cookies");
  await app.press("label:启用新 Cookie 参数");
  await app.type("id:debug-cookies-key-0", "draft");
  await app.type("id:debug-cookies-value-0", "manual");
  await openEnvironmentCookies(app);
  await app.waitFor("id:cookie-toggle");
  await app.press("id:cookie-toggle");
  await app.press("label:向 example.test 添加 Cookie");
  await clearField(app, "id:cookie-line");
  await app.type("id:cookie-line", "review=private-example; Path=/");
  await app.press("id:cookie-set");
  await app.waitFor("text:版本已变化，请重试");
  expect(app.value("id:cookie-line")).toBe("review=private-example; Path=/");
  await app.press("id:cookie-set");
  await app.waitFor("label:编辑 Cookie review");
  expect(app.texts().includes("private-example")).toBe(false);
  await app.press("label:编辑 Cookie review");
  expect(app.value("id:cookie-line")).toContain("review=private-example");
  await app.press("id:cookie-cancel-edit");
  await app.press("label:删除 Cookie review");
  await chooseConfirmAction(app, "cancel");
  expect(calls.map((o) => [o.environmentId, o.expectedRevision])).toEqual([
    ["dev", 3],
    ["dev", 4],
    ["dev", 4],
  ]);
  await app.keyboard.press("escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(saved.requests[0].cookies).toEqual([
    { key: "draft", value: "manual", enabled: false },
  ]);
  expect(JSON.stringify(saved).includes("private-example")).toBe(false);
  expect(app.requests().filter((v) => v.url.endsWith("/execute")).length).toBe(
    0,
  );
});

test("native request auth preserves inactive method drafts but transmits and saves only the selected method", async () => {
  const app = await launch();
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.press("id:request-auth");
  await app.press("text:Basic auth");
  await app.type("id:auth-field-username", "reader");
  await app.type("id:auth-field-password", "example-only");
  await app.press("id:request-auth");
  await app.press("text:Bearer Token");
  await app.type("id:auth-field-token", "demo-token");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(saved.requests[0].auth).toEqual({
    type: "bearer",
    token: "demo-token",
  });
  expect(JSON.stringify(saved).includes("example-only")).toBe(false);
  await app.press("id:param-query");
  await app.press("id:param-auth");
  await app.press("id:request-auth");
  await app.press("text:Basic auth");
  expect(app.value("id:auth-field-username")).toBe("reader");
  expect(app.value("id:auth-field-password")).toBe("example-only");
  await app.press("id:request-auth");
  await app.press("text:无需认证");
  await app.press("id:send");
  await app.waitUntil(() =>
    app.requests().some((v) => v.url.endsWith("/execute")),
  );
  const sent = JSON.parse(
    app.requests().find((v) => v.url.endsWith("/execute"))!.body!,
  ).request;
  expect(sent.auth).toEqual({ type: "none" });
  expect(sent.inheritAuth).toBe(false);
});

test("native OAuth applies a requested grant to the current method and can cancel the pending PIN flow", async () => {
  const url = origin + "/api";
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server({
        requests: [
          {
            ...request,
            auth: {
              type: "oauth2",
              clientId: "review",
              grantType: "client_credentials",
            },
          },
          {
            ...request,
            id: "oauth1-oob",
            name: "OAuth1 OOB",
            auth: {
              type: "oauth1",
              requestTokenEndpoint: origin + "/oauth1/request",
            },
          },
        ],
      }),
      ["POST " + url + "/oauth/token"]: {
        body: { accessToken: "new-example", refreshToken: "refresh-example" },
      },
      ["POST " + url + "/oauth1/start"]: {
        body: { id: "test-flow", authorizationUrl: origin + "/authorize" },
      },
      ["POST " + url + "/oauth1/cancel"]: { body: { ok: true } },
      ["GET " + url + "/oauth1/status/test-flow"]: {
        body: { status: "pending" },
      },
      ["POST " + url + "/oauth1/complete"]: {
        body: { accessToken: "pin-access", tokenSecret: "pin-secret" },
      },
      ["POST " + url + "/oauth/start"]: {
        body: {
          id: "pkce-flow",
          authorizationUrl: origin + "/authorize?state=ephemeral",
          redirectUri: origin + "/callback",
        },
      },
      ["GET " + url + "/oauth/status/pkce-flow"]: {
        body: { status: "completed", result: { accessToken: "pkce-access" } },
      },
    },
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.press("id:auth-grant");
  await app.waitUntil(() => app.value("id:auth-field-token") === "new-example");
  expect(app.value("id:auth-field-refreshToken")).toBe("refresh-example");
  expect(
    app
      .requests()
      .some((v) => v.method === "PUT" || v.url.endsWith("/execute")),
  ).toBe(false);
  await app.press("text:OAuth1 OOB");
  await app.waitFor("id:auth-more-toggle");
  await app.press("id:auth-more-toggle");
  await app.press("id:auth-grant");
  await chooseConfirmAction(app, "begin");
  await app.waitFor("label:Verifier / PIN");
  await app.press("label:打开服务授权页面");
  await app.waitUntil(() => app.openedUrls().length === 1);
  expect(app.openedUrls()).toEqual([origin + "/authorize"]);
  await app.keyboard.press("escape");
  await app.waitUntil(() =>
    app.requests().some((v) => v.url.endsWith("/oauth1/cancel")),
  );
  expect(app.requests().some((v) => v.url.endsWith("/oauth1/complete"))).toBe(
    false,
  );
  await app.press("id:auth-grant");
  await chooseConfirmAction(app, "begin");
  await app.waitFor("label:Verifier / PIN");
  await app.type("label:Verifier / PIN", "345321");
  await app.press("label:交换访问令牌");
  await app.waitUntil(
    () => app.value("id:auth-field-accessToken") === "pin-access",
  );
  expect(app.value("id:auth-field-tokenSecret")).toBe("pin-secret");
  expect(
    JSON.parse(
      app.requests().find((v) => v.url.endsWith("/oauth1/complete"))!.body!,
    ),
  ).toEqual({ id: "test-flow", verifier: "345321" });
  await app.press("text:创建用户 >> nth=0");
  await app.waitFor("label:授权方式");
  await app.press("label:授权方式");
  await app.press("text:Authorization Code");
  await app.press("id:auth-grant");
  await app.waitFor("label:回调地址");
  expect(app.value("label:回调地址")).toBe(origin + "/callback");
  await app.press("label:检查授权结果");
  await app.waitUntil(() => app.value("id:auth-field-token") === "pkce-access");
  expect(
    app
      .requests()
      .some((v) => v.method === "PUT" || v.url.endsWith("/execute")),
  ).toBe(false);
});

test("a delayed native OAuth grant cannot write into a changed authentication method", async () => {
  const app = await open("./workbench-fixture.tsx", {
    clock: {},
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        requests: [
          { ...request, auth: { type: "oauth2", clientId: "before" } },
        ],
      }),
      ["POST " + origin + "/api/oauth/token"]: {
        delay: 1300,
        body: { accessToken: "expired-grant" },
      },
    },
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.press("id:auth-grant");
  await clearField(app, "id:auth-field-clientId");
  await app.type("id:auth-field-clientId", "after");
  await app.wait(1500);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const auth = JSON.parse(app.requests().find((v) => v.method === "PUT")!.body!)
    .requests[0].auth;
  expect(auth).toEqual({ type: "oauth2", clientId: "after" });
});

test("native response examples keep invalid JSON, restore an unsaved preset and require a matching save receipt", async () => {
  const stored = {
    name: "原响应",
    status: 200,
    body: '{"code":1}',
    headers: { "content-type": "application/json" },
    delayMs: 9,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, examples: [stored] }] }),
  });
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.waitFor("id:debug-example-body");
  await app.hover("id:debug-example-body");
  await app.press("id:example-more");
  await app.press("id:response-example-array");
  expect(JSON.parse(app.value("label:响应示例 JSON")!)).toEqual([stored]);
  await app.type("label:响应示例 JSON", "\n");
  await app.keyboard.press("escape");
  await clearField(app, "id:debug-example-body");
  await app.type("id:debug-example-body", "{");
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  expect(
    app
      .requests()
      .some((v) => v.method === "PUT" || v.url.endsWith("/execute")),
  ).toBe(false);
  await app.press("id:response-实时响应");
  await app.press("id:response-响应示例");
  expect(app.value("id:debug-example-body")).toBe("{");
  expect(app.accessibility("id:save-project")?.description).toBe("未保存");
  await app.press("label:撤回正文修改");
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  expect(app.value("id:debug-example-body")).toBe(stored.body);
  const initialHeight = app.layout("id:debug-example-body")!.height;
  expect(initialHeight).toBeGreaterThanOrEqual(160);
  await app.drag("id:example-resize", { x: 0, y: 48 });
  expect(app.layout("id:debug-example-body")!.height).toBe(initialHeight + 48);
  await app.press("id:example-choice-failure");
  await app.type("id:debug-example-body", "Missing");
  await app.waitFor("id:example-choice-1");
  await app.clear("id:debug-example-body");
  await app.waitFor("id:example-choice-failure");
  expect(app.shows("id:example-choice-1")).toBe(false);
  await app.type("id:debug-example-body", "Not found");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const rows = JSON.parse(app.requests().find((v) => v.method === "PUT")!.body!)
    .requests[0].examples;
  expect(rows).toEqual([
    stored,
    {
      name: "失败",
      status: 404,
      body: "Not found",
      headers: { "content-type": "text/plain" },
    },
  ]);
  await app.clear("id:debug-example-body");
  expect(app.shows("id:example-choice-1")).toBe(true);
  await app.press("id:example-edit");
  await app.waitFor("id:example-name");
  await clearField(app, "id:example-name");
  await app.type("id:example-name", "保存的失败");
  await app.keyboard.press("mod+s");
  await app.waitFor("label:保存的失败");
  expect(app.requests().filter((v) => v.method === "PUT").length).toBe(1);
  await app.waitFor("id:example-name", { state: "gone" });
  await app.press("id:example-add");
  await app.waitFor("id:example-name");
  await app.type("id:example-name", "忽略");
  await app.keyboard.press("escape");
  expect(app.shows("id:example-choice-2")).toBe(false);
});

test("native response evidence distinguishes an unsent request, network evidence and a post-script view", async () => {
  const absentExample = {
    ...request,
    headers: [{ key: "Draft-Only", value: "hidden", enabled: true }],
  };
  const sent = {
    status: 201,
    body: "wire",
    redirectTrace: [
      { status: 307, url: "http://127.0.0.1/start", method: "POST" },
      { status: 308, url: "http://127.0.0.1/middle", method: "POST" },
      { status: 201, url: "http://127.0.0.1/received?auditWord=local-audit", method: "POST" },
    ],
    request: {
      method: "POST",
      url: "http://127.0.0.1/received?auditWord=local-audit",
      headers: {
        cookie: "auditClient=local-demo",
        "x-audit": ["one", "two"],
        "content-length": 14,
      },
      transportHeaders: { host: "127.0.0.1", connection: "keep-alive" },
      body: JSON.stringify({ audit: true }),
    },
    headers: { "set-cookie": ["a=1; Path=/; HttpOnly", "b=2"], "x-joined": "x,y" },
    logs: ["one log"],
    subrequests: [{ method: "GET", status: 204 }],
    scriptResponse: { status: 207, body: "projected" },
    assertions: [
      { target: "status", op: "eq", value: 201, actual: 201, passed: true },
      {
        name: "旧记录",
        target: "status",
        op: "eq",
        value: 200,
        actual: 201,
        passed: false,
        skipped: true,
        error: "断言失败",
      },
      { name: "未运行的断言", passed: true, skipped: true },
    ],
    extracted: { id: "7" },
    size: 4,
    duration: 2,
  };
  const limited = {
    status: 308,
    request: { ...sent.request, url: sent.redirectTrace[1].url },
    redirectFailure: { reason: "hops", trace: sent.redirectTrace.slice(0, 2) },
    error: "HTTP redirect failed: hops",
  };
  const outcomes = [sent, { ...sent, error: "无法提取 $.missing" }, limited];
  let sends = 0;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server({ requests: [absentExample] }),
      ["POST " + origin + "/api/projects/demo/execute"]: () => ({
        // Keep the wire order of headers, including repeated values.
        headers: { "content-type": "application/json" },
        body: JSON.stringify(outcomes[sends++]),
      }),
    },
  });
  await app.waitFor("id:response-实际请求");
  await app.press("id:response-响应头");
  await app.waitFor("text:暂无数据");
  expect(app.shows("id:wire-header-key-0")).toBe(false);
  await app.press("id:response-实际请求");
  await app.waitFor("text:未定义请求头");
  expect(app.shows("id:unsent-header-key-0")).toBe(false);
  await app.press("id:unsent-query");
  await app.waitFor("text:未定义 URL 参数");
  await app.press("id:unsent-path");
  await app.waitFor("text:未定义路径参数");
  expect(app.shows("text:Draft-Only")).toBe(false);
  await app.press("id:unsent-header");
  await app.keyboard.press("End");
  await app.waitFor("text:未定义请求体");
  await app.press("id:response-Cookie");
  await app.waitFor("text:HttpOnly");
  await app.press("id:response-实际请求");
  await app.waitFor("text:未定义请求体");
  await app.press("id:send");
  await app.waitFor("text:201");
  await app.press("id:response-实际请求");
  await app.waitFor("text:" + sent.request.url);
  expect(app.shows("text:" + sent.redirectTrace[0].url)).toBe(false);
  await app.press("id:response-redirect-trace");
  await app.waitFor("text:" + sent.redirectTrace[0].url);
  expect(app.texts()).toContain(sent.redirectTrace[1].url);
  await app.press("id:response-redirect-trace");
  await app.waitFor("text:" + sent.redirectTrace[0].url, { state: "gone" });
  await app.waitFor("id:actual-header-value-5");
  expect(app.texts()).toContain(sent.request.body);
  expect(Array.from({ length: 6 }, (_, index) => app.value("id:actual-header-value-" + index)))
    .toEqual(["auditClient=local-demo", "one", "two", "14", "127.0.0.1", "keep-alive"]);
  await app.type("id:actual-header-value-1", "-temporary");
  await app.press("id:response-actual-view");
  await app.waitFor("id:response-actual-raw");
  expect(JSON.parse(app.value("id:response-actual-raw")!)).toEqual(sent.request);
  await app.press("id:response-actual-view");
  await app.waitFor("text:" + sent.request.url);
  await app.press("id:response-响应头");
  await app.waitFor("id:wire-header-value-2");
  expect(app.value("id:wire-header-value-2")).toBe("x,y");
  expect(app.value("id:wire-header-value-1")).toBe("b=2");
  await app.press("id:response-Cookie");
  await app.waitFor("id:response-cookie-view");
  expect(app.texts()).toContain("a");
  expect(app.texts()).toContain("/");
  expect(app.texts()).toContain("✓");
  await app.press("id:response-cookie-view");
  await app.waitFor("id:response-cookie-raw");
  expect(JSON.parse(app.value("id:response-cookie-raw")!)).toEqual(sent.headers["set-cookie"]);
  await app.press("id:response-cookie-view");
  await app.waitFor("text:HttpOnly");
  await app.press("id:response-more-views");
  await app.press("id:response-脚本视图");
  await app.waitFor("text:projected");
  expect(app.texts().join(" ")).toContain("207");
  await app.press("id:response-more-views");
  await app.press("id:response-脚本子请求");
  await app.waitFor("id:response-evidence-脚本子请求");
  expect(JSON.parse(app.value("id:response-evidence-脚本子请求")!)).toEqual(sent.subrequests);
  await app.press("id:response-控制台");
  await app.waitFor("text:one log");
  await app.press("id:response-console-view");
  await app.waitFor("id:response-evidence-控制台");
  expect(JSON.parse(app.value("id:response-evidence-控制台")!)).toEqual(sent.logs);
  await app.press("id:response-more-views");
  await app.press("id:response-断言结果");
  await app.waitFor("text:状态码 · 等于");
  await app.waitFor("text:实际值 201");
  await app.waitFor("text:旧记录");
  await app.waitFor("text:未运行的断言");
  await app.waitFor("text:跳过项未执行");
  expect(app.texts()).toContain("通过 1 · 失败 1 · 跳过 1");
  await app.press("id:response-assertions-view");
  await app.waitFor("id:response-assertions-raw");
  expect(JSON.parse(app.value("id:response-assertions-raw")!)).toEqual(sent.assertions);
  await app.press("id:response-assertions-view");
  await app.waitFor("text:状态码 · 等于");
  const status = "id:http-response-status";
  const successTone = app.viewStyle(status)?.backgroundColor;
  expect(successTone).toBeDefined();
  await app.press("id:send");
  await app.waitFor("text:无法提取 $.missing");
  expect(app.viewStyle(status)?.backgroundColor).toBe(successTone);
  await app.press("id:send");
  await app.waitFor("text:已达到自动重定向次数上限");
  await app.press("id:response-实际请求");
  await app.press("id:response-redirect-trace");
  await app.waitFor("text:" + sent.redirectTrace[0].url);
  expect(app.shows("text:" + sent.request.url)).toBe(false);
});

test("native response Cookie keeps duplicate paths and centers empty results in a narrow window", async () => {
  const cookieLines = [
    "audit_scope=root; Path=/; HttpOnly; SameSite=Lax",
    "audit_scope=nested; Path=/audit; Expires=Wed, 09 Dec 2026 12:00:00 GMT",
    "audit_flagged=secure; Path=/; Secure; SameSite=None",
  ];
  let sends = 0;
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 715,
    height: 848,
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: () => ({
        body: {
          status: 200,
          body: "{}",
          headers: ++sends === 1 ? { "set-cookie": cookieLines } : {},
        },
      }),
    },
  });
  await app.waitFor("id:response-Cookie");
  await app.press("id:response-Cookie");
  const emptyIsCentered = () => {
    const scroll = app.layout("label:响应 Cookie 表格滚动区");
    const message = app.layout("text:暂无 Cookie");
    if (!scroll || !message) return false;
    const scrollCenter = scroll.x + scroll.width / 2;
    const messageCenter = message.x + message.width / 2;
    return Math.abs(scrollCenter - messageCenter) < 2;
  };
  await app.waitUntil(emptyIsCentered);
  await app.press("id:send");
  await app.waitFor("id:response-cookie-view");
  expect(app.texts().filter((value) => value === "audit_scope")).toHaveLength(2);
  expect(app.texts()).toContain("/audit");
  expect(app.layout("text:audit_flagged")!.height).toBe(
    app.layout("text:root")!.height,
  );
  expect(app.layout("text:HttpOnly")!.height).toBe(
    app.layout("text:Secure")!.height,
  );
  await app.press("id:response-cookie-view");
  await app.waitFor("id:response-cookie-raw");
  expect(JSON.parse(app.value("id:response-cookie-raw")!)).toEqual(cookieLines);
  await app.press("id:send");
  await app.waitUntil(emptyIsCentered);
  expect(app.shows("id:response-cookie-view")).toBe(false);
});

test("native HTTP response separates an HTTP error, cancellation and transport diagnostics", async () => {
  const execute = origin + "/api/projects/demo/execute";
  const cancel = origin + "/api/cancel";
  const refused = "connect ECONNREFUSED 127.0.0.1:48758";
  const attempts = [
    {
      body: { status: 422, statusText: "Unprocessable Entity", body: "invalid input" },
    },
    {
      delay: 1400,
      body: { cancelled: true, error: "The operation was aborted" },
    },
    { body: { error: refused, logs: [] } },
  ];
  let calls = 0;
  let stopped = false;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + execute]: () => attempts[calls++],
      ["POST " + cancel]: () => {
        stopped = true;
        return { body: { ok: true } };
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("text:422");
  await app.press("id:send");
  await app.waitFor("id:http-response-pending");
  expect(app.shows("text:422")).toBe(false);
  await app.press("text:取消发送");
  await app.waitFor("text:请求已取消");
  expect(stopped).toBe(true);
  expect(app.shows("text:已取消")).toBe(true);
  expect(app.shows("text:请求失败")).toBe(false);
  expect(app.shows("text:The operation was aborted")).toBe(false);
  await app.press("id:send");
  await app.waitFor("text:请求失败");
  await app.press("id:response-控制台");
  await app.waitFor("text:暂无脚本日志");
  expect(app.shows("text:" + refused)).toBe(true);
  expect(app.shows("text:[]")).toBe(false);
});

test("native response body keeps original bytes, offers inert formatted previews and captures only after confirmation", async () => {
  const wire = '{"big":9007199254740993,"big":17,"label":"甲"}';
  const viz =
    '<table><thead><tr><th>核对字段</th></tr></thead><tbody><tr><td>窗口记录</td></tr></tbody></table><script>unshown-code</script><img src="http://127.0.0.1:4318/unused-image"><a href="http://127.0.0.1:4318/unused-link">unshown-link</a>';
  const sent = {
    status: 202,
    body: wire,
    headers: { "content-type": "application/json" },
    duration: 4,
    size: new TextEncoder().encode(wire).length,
    textPreviewBytes: true,
    visualization: viz,
    assertions: [{ passed: true, name: "返回成功" }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: { body: sent },
      ["POST " + origin + "/api/http-response/decode"]: {
        body: { text: "decoded at display time" },
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("id:response-code");
  await app.press("id:response-view-raw");
  await app.press("label:复制响应正文");
  expect(app.clipboard()).toBe(wire);
  await app.press("id:response-view-pretty");
  await app.press("label:复制响应正文");
  expect(app.clipboard()!.includes("9007199254740993")).toBe(true);
  await app.press("id:response-inspection");
  await app.waitFor("text:返回成功");
  await app.press("id:response-inspection");
  await app.press("label:响应字符编码");
  await app.press("text:GBK");
  await app.waitFor("id:response-copy-decoded");
  await app.press("label:复制响应正文");
  expect(app.clipboard()).toBe(wire);
  await app.press("id:response-copy-decoded");
  expect(app.clipboard()).toBe("decoded at display time");
  await app.setViewport(716, 612);
  await app.waitUntil(() => (app.layout("id:response-code")?.y ?? 612) < 524);
  await app.press("id:response-inspection");
  await app.waitFor("text:返回成功");
  await app.press("id:response-inspection");
  await app.setViewport(1188, 848);
  await app.press("id:response-view-visualize");
  await app.waitFor("text:窗口记录");
  expect(app.texts()).toContain("核对字段");
  expect(app.texts().join(" ").includes("unshown-code")).toBe(false);
  expect(app.texts().join(" ").includes("unshown-link")).toBe(false);
  expect(app.openedUrls()).toEqual([]);
  expect(app.requests().some((v) => v.url.includes("unused-"))).toBe(false);
  await app.press("id:response-more-views");
  await app.press("id:response-可视化");
  await app.waitFor("text:窗口记录");
  await app.press("id:response-实时响应");
  await app.press("id:response-capture");
  await app.press("id:capture-choice-new");
  await app.waitFor("id:capture-section-body");
  await app.press("id:capture-body-example");
  expect(app.value("label:响应内容")).toBe(wire);
  await app.press("id:capture-section-settings");
  await clearField(app, "label:示例名称");
  await app.type("label:示例名称", "采集");
  await app.keyboard.press("mod+s");
  await app.waitFor("label:采集");
  expect(app.requests().some((v) => v.method === "PUT")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const stored = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  ).requests[0].examples;
  expect(stored[0].body).toBe(wire);
  expect(stored[0].name).toBe("采集");
  expect(stored[0].status).toBe(202);
});

test("native HTML response previews show merged table cells and scroll wide tables", async () => {
  const html =
    "<p>报表说明</p><table><caption>季度报表</caption><thead>" +
    '<tr><th rowspan="2">地区</th><th colspan="3">指标</th></tr>' +
    "<tr><th>销量</th><th>收入</th><th>占比</th></tr></thead><tbody>" +
    '<tr><td rowspan="0">东区</td><td>18</td><td colspan="2">已核对</td></tr>' +
    "<tr><td>12<script>unshown-script</script></td><td>72</td>" +
    '<td>80%<img src="http://127.0.0.1:4318/unused-image"></td></tr></tbody>' +
    '<tfoot><tr><td colspan="4">合计</td></tr></tfoot></table><p>报表结束</p>';
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "windows",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: {
        body: {
          status: 200,
          body: html,
          visualization: html,
          headers: { "content-type": "text/html" },
        },
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("id:response-code");
  await app.press("id:response-view-preview");
  await app.waitFor("text:季度报表");
  await app.waitFor("id:response-table-cell-4-0");
  const cell = (row: number, column: number) =>
    app.layout(`id:response-table-cell-${row}-${column}`)!;
  const heading = cell(0, 1);
  const secondRow = cell(1, 1);
  const vertical = cell(0, 0);
  const footer = cell(4, 0);
  expect(Math.abs(heading.x - secondRow.x) < 2).toBe(true);
  expect(heading.width > secondRow.width * 2.8).toBe(true);
  expect(
    Math.abs(vertical.y + vertical.height - secondRow.y - secondRow.height) < 2,
  ).toBe(true);
  expect(Math.abs(cell(2, 0).y + cell(2, 0).height - footer.y) < 2).toBe(true);
  expect(Math.abs(cell(3, 1).x - secondRow.x) < 2).toBe(true);
  expect(app.texts()).toContain("报表说明");
  expect(app.texts()).toContain("报表结束");
  expect(app.texts()).not.toContain("unshown-script");
  expect(
    app.requests().some((request) => request.url.includes("unused-image")),
  ).toBe(false);

  await app.setViewport(430, 740);
  await app.waitUntil(
    () =>
      app.layout("id:response-table-grid")!.width >
      app.layout("id:response-table-scroll")!.width,
  );
  await app.press("id:response-more-views");
  await app.press("id:response-可视化");
  await app.waitFor("id:response-table-cell-4-0");
  expect(cell(0, 1).width > cell(1, 1).width * 2.8).toBe(true);
});

test("native response layout follows window width and restores the saved split preference", async () => {
  const app = await launch();
  await app.waitFor("id:response-layout");
  await app.press("id:response-layout");
  await app.press("label:左右分屏");
  await app.waitUntil(
    () =>
      JSON.parse(app.storage()["native.preferences"] || "{}")[
        "response-layout"
      ] === "split",
  );
  const upper = () => app.layout("id:param-body")!,
    lower = () => app.layout("id:response-实时响应")!;
  await app.waitUntil(
    () => Math.abs(upper().y - lower().y) < 15 && lower().x > upper().x,
  );
  const grip = "id:request-response-divider";
  const gripBounds = () => app.layout(grip)!;
  const sideBefore = gripBounds();
  await app.drag(grip, { x: 64, y: 42 });
  await app.waitUntil(() => Math.abs(gripBounds().x - sideBefore.x - 64) < 2);
  expect(gripBounds().y).toBe(sideBefore.y);
  await app.press(grip);
  await app.keyboard.press("ArrowLeft");
  await app.waitUntil(() => Math.abs(gripBounds().x - sideBefore.x - 48) < 2);

  await app.setViewport(716, 612);
  await app.waitUntil(() => lower().y > upper().y + 60);
  await app.press("id:send");
  await app.waitFor("id:response-code");
  expect(app.layout("id:response-code")!.y).toBeLessThan(524);
  const stackedBefore = gripBounds();
  await app.drag(grip, { x: -60, y: -24 });
  await app.waitUntil(() => Math.abs(gripBounds().y - stackedBefore.y + 24) < 2);
  expect(gripBounds().x).toBe(stackedBefore.x);
  await app.press(grip);
  await app.keyboard.press("ArrowDown");
  await app.waitUntil(() => Math.abs(gripBounds().y - stackedBefore.y + 8) < 2);
  await app.keyboard.press("ArrowUp");
  await app.waitUntil(() => Math.abs(gripBounds().y - stackedBefore.y + 24) < 2);
  expect(
    app.requests().filter((request) => request.url.endsWith("/execute")),
  ).toHaveLength(1);

  await app.setViewport(430, 740);
  await app.waitUntil(() => lower().y > upper().y + 60);
  await app.press("id:response-layout");
  await app.keyboard.press("Escape");
  expect(
    JSON.parse(app.storage()["native.preferences"]!)["response-layout"],
  ).toBe("split");
  await app.setViewport(1188, 848);
  await app.waitUntil(() => Math.abs(upper().y - lower().y) < 15);
});
test("an older native response decoding receipt cannot replace a later encoding choice", async () => {
  const result = {
    status: 200,
    headers: { "content-type": "text/plain" },
    body: "original",
    size: 8,
    duration: 2,
    textPreviewBytes: true,
  };
  const app = await open("./workbench-fixture.tsx", {
    clock: {},
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: { body: result },
      ["POST " + origin + "/api/http-response/decode"]: {
        delay: 1100,
        body: { text: "obsolete" },
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("label:响应字符编码");
  await app.press("label:响应字符编码");
  await app.press("text:GBK");
  await app.press("label:响应字符编码");
  await app.press("text:UTF-8");
  await app.wait(1300);
  await app.press("label:复制响应正文");
  expect(app.clipboard()).toBe("original");
  expect(app.shows("label:响应字符编码 >> text:UTF-8")).toBe(true);
});
test("a captured GraphQL response updates its named query with the original body and validated schema", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:GraphQL");
  await app.type("id:url", origin + "/graphql");
  await app.type("label:GraphQL query", "{ hello }");
  await app.press("id:send");
  await app.waitFor("id:response-capture");
  await app.press("id:response-capture");
  await app.press("id:capture-choice-default");
  await app.waitFor("label:JSON 数据结构");
  await clearField(app, "label:JSON 数据结构");
  await app.type("label:JSON 数据结构", '{"type":"object"}');
  await app.press("id:capture-body-example");
  expect(app.value("label:响应内容")).toBe('{"ok":true}');
  await app.keyboard.press("mod+s");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests.find((x: any) => x.graphqlEditorVersion === 1);
  expect(saved.graphqlNamedQueries.items[0].response).toEqual({
    format: "JSON",
    body: '{"ok":true}',
    schema: { type: "object" },
  });
  expect(saved.examples).toEqual([]);
});

test("native response binary download hands the original octets to the desktop save picker", async () => {
  const app = await open("./binary-response-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: {
        body: {
          status: 206,
          headers: { "content-type": "application/octet-stream" },
          body: "display only",
          rawBodyBase64: "AP+A",
          codecError: "fixture codec",
          size: 3,
          duration: 2,
        },
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("label:下载原始二进制响应");
  expect(app.storage()["picked-response"]).toBe(undefined);
  await app.press("label:下载原始二进制响应");
  await app.waitUntil(() => !!app.storage()["picked-response"]);
  expect(JSON.parse(app.storage()["picked-response"]!)).toEqual({
    name: "response.bin",
    bytes: [0, 255, 128],
  });
});

test("large JSON page formatting ignores late replies after a switch to raw", async () => {
  const body = '["' + "x".repeat(270000) + '"]';
  const inside = { depth: 1, last: '"', quoted: true, escape: false };
  const sent = {
    status: 200,
    body,
    size: body.length,
    headers: { "content-type": "application/json" },
    jsonPreview: {
      first: "[\n    " + body.slice(1, 65536),
      states: [{ depth: 0, last: "", quoted: false, escape: false }, ...Array(4).fill(inside)],
    },
  };
  const pages: any[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: { body: sent },
      ["POST " + origin + "/api/desktop/json-page"]: (req) => {
        const input = JSON.parse(req.body!);
        pages.push(input);
        return { delay: 750, body: JSON.stringify(input.text) };
      },
    },
  });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("text:大响应分段显示 · 1 / 5");
  await app.press("text:下一页");
  await app.press("id:response-view-raw");
  await app.wait(850);
  expect(app.shows("text:大响应分段显示 · 1 / 5")).toBe(true);
  expect(pages.length).toBe(1);
  expect(pages[0].text.length).toBe(65536);
  expect(pages[0].state).toEqual(inside);
  await app.press("id:response-view-pretty");
  await app.press("text:下一页");
  await app.waitFor("text:大响应分段显示 · 2 / 5");
  expect(pages.length).toBe(2);
});
