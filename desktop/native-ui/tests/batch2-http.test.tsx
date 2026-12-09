import { expect, open, test } from "nsh/test";

const origin = "http://127.0.0.1:4318";

function baseProject(overrides: Record<string, any> = {}) {
  return {
    id: "demo",
    revision: 1,
    configRevision: 1,
    _diskFingerprint: "fp-1",
    name: "默认项目",
    requests: [
      {
        id: "r1",
        name: "订单详情",
        method: "GET",
        url: "http://127.0.0.1:41000/orders/1",
        headers: [],
        query: [],
        cookies: [],
        form: [],
        examples: [],
        responses: [
          {
            status: "200",
            description: "成功",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["orderId", "customer", "total"],
                  properties: {
                    orderId: { type: "string" },
                    customer: {
                      type: "object",
                      required: ["name", "address"],
                      properties: {
                        name: { type: "string" },
                        address: {
                          type: "object",
                          properties: {
                            city: { type: "string" },
                          },
                        },
                      },
                    },
                    total: { $ref: "#/components/schemas/Money" },
                  },
                },
              },
            },
          },
        ],
      },
    ],
    openapiComponents: {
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
    settings: {},
    servers: [],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    documents: [],
    plans: [],
    cases: [],
    protocols: [],
    history: [],
    dictionary: [],
    runs: [],
    ...overrides,
  };
}

test("one-shot 发送并保存响应 saves only that response while preserving after-send preference, and shows HTTP phase timing breakdown", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  let executeCount = 0;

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
      ["POST " + route + "/execute"]: () => {
        executeCount++;
        const reused = executeCount > 1;
        return {
          body: {
            status: 200,
            statusText: "OK",
            duration: reused ? 32 : 88,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ call: executeCount, saved: !reused }),
            request: {
              method: "GET",
              url: "http://127.0.0.1:41000/orders/1",
              headers: { host: "127.0.0.1:41000" },
            },
            timing: {
              totalMs: reused ? 32 : 88,
              protocol: "1.1",
              reusedConnection: reused,
              phases: {
                dns: reused
                  ? { status: "reused", durationMs: null, reason: "reused_socket" }
                  : { status: "not_applicable", durationMs: null, reason: "ip_literal" },
                connect: reused
                  ? { status: "reused", durationMs: null, reason: "reused_socket" }
                  : { status: "measured", durationMs: 6, reason: null },
                tls: { status: "not_applicable", durationMs: null, reason: "no_tls" },
                ttfb: { status: "measured", durationMs: reused ? 20 : 52, reason: null },
                download: { status: "measured", durationMs: reused ? 12 : 30, reason: null },
              },
            },
          },
        };
      },
    },
  });

  await app.waitFor("id:send");
  // 1. Trigger one-shot "发送并保存响应" from split-button menu
  await app.press("label:发送选项");
  await app.waitFor("label:发送并保存响应");
  await app.press("label:发送并保存响应");

  // Verify timing pill appears and opens breakdown with exact phase statuses
  await app.waitFor("id:http-response-timing");
  await app.press("id:http-response-timing");
  await app.waitFor("id:http-timing-breakdown");
  await app.waitFor("text:未发生（IP 直连）");
  await app.waitFor("text:未发生（无 TLS）");
  await app.waitFor("text:6 ms");
  await app.waitFor("text:52 ms");
  await app.waitFor("text:30 ms");
  await app.press("id:http-response-timing");

  // Verify 实际请求 tab also renders timing evidence
  await app.press("text:实际请求");
  await app.waitFor("id:http-actual-timing");
  await app.press("text:实时响应");

  // Verify one response example was saved ("成功")
  await app.press("text:响应示例 (1)");
  await app.waitFor("id:example-choice-0 >> text:成功");
  expect(JSON.parse(app.value("id:debug-example-body")!)).toEqual({
    call: 1,
    saved: true,
  });
  expect(app.storage()["native.pref.after-send-example"]).toBe(undefined);

  // 2. Normal send afterwards must NOT auto-save a second example and shows reused timing
  await app.press("id:send");
  await app.waitFor("text:32 ms");
  await app.press("id:http-response-timing");
  await app.waitFor("text:未发生（复用连接）");
  await app.press("id:http-response-timing");

  await app.waitFor("text:响应示例 (1)");
  expect(app.shows("text:响应示例 (2)")).toBe(false);
  expect(executeCount).toBe(2);
});

test("HTTP response schema opens multi-language model generator with $ref support and exports code", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();

  const app = await open("./batch2-http-fixture.tsx", {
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
    },
  });

  await app.waitFor("text:设计 >> nth=0");
  await app.press("text:设计 >> nth=0");
  await app.hover("id:design-response-body-card");
  await app.waitFor("id:design-response-code");
  await app.press("id:design-response-code");
  await app.waitFor("id:design-response-code-format");

  // TypeScript default renders nested response fields and resolves $ref to Money
  await app.waitFor("id:design-response-model-code");
  await app.waitUntil(() => !!app.value("id:design-response-model-code"));
  expect(app.value("id:design-response-model-code")).toContain("orderId");
  expect(app.value("id:design-response-model-code")).toContain("currency");

  // Switch to Python and verify schema with project $ref components reached generator
  await app.press("id:design-response-code-format");
  await app.press("text:Python");
  await app.waitUntil(() =>
    (app.value("id:design-response-model-code") || "").includes("total: Money"),
  );
  expect(JSON.parse(app.storage()["batch2-model-code-request"]!).schema.components.schemas.Money).toBeTruthy();

  // Switch to Go and export code file
  await app.press("id:design-response-code-format");
  await app.press("text:Go");
  await app.waitUntil(() =>
    (app.value("id:design-response-model-code") || "").includes("type ResponseModel struct"),
  );
  expect(JSON.parse(app.storage()["batch2-model-code-request"]!).schema.components.schemas.Money).toBeTruthy();
  await app.press("id:design-response-code-download");
  await app.waitUntil(() => Boolean(app.storage()["batch2-saved-file"]));
  const saved = JSON.parse(app.storage()["batch2-saved-file"]!);
  expect(saved.name).toBe("ResponseModel.go");
  expect(saved.text).toContain("type ResponseModel struct");
});

test("CookieLibrary toggles response capture independently while auto-send remains disabled", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  let jar = { enabled: false, captureEnabled: false, revision: 0, cookies: [] as any[] };
  const postPayloads: any[] = [];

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
      ["GET " + route + "/cookies?environmentId=dev"]: () => ({ body: jar }),
      ["POST " + route + "/cookies"]: (req) => {
        const body = JSON.parse(req.body!);
        postPayloads.push(body);
        if (body.operation === "configure") {
          jar = {
            ...jar,
            ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
            ...(body.captureEnabled !== undefined
              ? { captureEnabled: body.captureEnabled }
              : {}),
            revision: jar.revision + 1,
          };
        }
        return { body: jar };
      },
    },
  });

  await app.waitFor("text:Cookie >> nth=0");
  await app.press("text:Cookie >> nth=0");
  await app.waitFor("text:Cookie管理器");
  await app.press("text:Cookie管理器");
  await app.waitFor("id:cookie-toggle");
  await app.waitFor("id:cookie-capture-toggle");
  await app.waitFor("text:状态：已关闭 · 0/500");
  await app.waitFor("text:响应收录：已关闭");

  // Enable ONLY response capture
  await app.press("id:cookie-capture-toggle");
  await app.waitFor("text:响应收录：已开启");
  await app.waitFor("text:状态：已关闭 · 0/500");
  expect(postPayloads.length).toBe(1);
  expect(postPayloads[0].operation).toBe("configure");
  expect(postPayloads[0].captureEnabled).toBe(true);
  expect(postPayloads[0].enabled).toBeUndefined();
});
