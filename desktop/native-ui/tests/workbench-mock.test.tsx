import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, modelCodeRequests, request, server, launch } from "./workbench-helpers";

test("native Mock validates examples and opens a separate debug draft without changing the source", async () => {
  const api = {
    ...request,
    method: "PATCH",
    url: "https://example.test/order",
    query: [
      { key: "example", value: "old", enabled: true },
      { key: "keep", value: "yes", enabled: true },
    ],
    examples: [
      {
        name: "original",
        status: 201,
        body: "ready",
        headers: { "X-Order": "1" },
        imported: "retained",
      },
    ],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [api] }),
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  expect(app.value("id:mock-url")).toBe(origin + "/mock/demo/first");
  await app.press("id:mock-edit-0");
  await clearField(app, "label:示例名称");
  await app.type("label:示例名称", "可用");
  await clearField(app, "label:示例状态码");
  await app.type("label:示例状态码", "700");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:响应状态须为100至599的整数");
  await clearField(app, "label:示例状态码");
  await app.type("label:示例状态码", "202");
  await clearField(app, "label:示例延迟");
  await app.type("label:示例延迟", "15");
  await app.keyboard.press("mod+s");
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);
  await app.press("id:mock-use-0");
  await app.waitFor("id:send");
  expect(app.value("id:url")).toBe(origin + "/mock/demo/first?example=0");
  const writes = () =>
    app
      .requests()
      .filter((x) => x.method === "PUT")
      .map((x) => JSON.parse(x.body!).requests);
  expect(writes()[0]).toHaveLength(1);
  expect(writes()[0][0].url).toBe(api.url);
  expect(writes()[0][0].examples[0]).toEqual({
    ...api.examples[0],
    name: "可用",
    status: 202,
    delayMs: 15,
  });
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
  const afterSave = writes().at(-1);
  const source = afterSave.find((entry: any) => entry.id === api.id);
  const target = afterSave.find((entry: any) => entry.id !== api.id);
  expect(afterSave).toHaveLength(2);
  expect(source.url).toBe(api.url);
  expect(source.query).toEqual(api.query);
  expect(target.url).toBe(origin + "/mock/demo/first?example=0");
  expect(target.query).toEqual([
    { ...api.query[0], enabled: false },
    api.query[1],
  ]);
  expect(target.method).toBe("PATCH");
  expect(app.requests().some((x) => x.url.endsWith("/execute"))).toBe(false);
  await app.press("id:http-tab-first");
  expect(app.value("id:url")).toBe(api.url);
});

test("native Mock saves conditional branches and previews the fallback independently", async () => {
  const endpoint = "POST " + origin + "/api/projects/demo/mock-preview";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      [endpoint]: { body: { status: 200, body: '{"checked":true}', headers: { "content-type": "application/json" } } },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  expect(app.shows("id:send")).toBe(false);
  await app.waitFor("id:mock-preview-body");
  expect(app.shows("id:mock-condition-type-0")).toBe(false);
  await app.press("id:mock-add-branch");
  await app.press("id:mock-condition-type-0");
  await app.press("text:Query");
  await app.press("id:mock-save");
  await app.waitFor("text:请补齐触发条件的参数类型、参数名和运算符");
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);

  await app.type("id:mock-condition-name-0", "role");
  await app.press("id:mock-condition-op-0");
  await app.press("text:等于");
  await app.type("id:mock-condition-value-0", "admin");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!);
  expect(saved.requests[0].mockConfig.rules[0].conditions).toEqual([
    { path: '$.query["role"]', op: "eq", value: "admin" },
  ]);
  const branchId = saved.requests[0].mockConfig.rules[0].id;
  const branch = "id:mock-branch-" + branchId + " >> ";
  const status = branch + "label:返回HTTP状态码";
  await app.press("id:mock-expectation-" + branchId);
  await app.press("text:新建响应期望");
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press(branch + "label:期望设置");
  await clearField(app, status);
  await app.type(status, "404");
  expect(app.value(status)).toBe("404");
  expect(app.shows(branch + "label:返回延迟")).toBe(true);
  await app.press("id:mock-tab-settings");
  await app.press("label:配置智能字段 Mock");
  await app.waitFor("label:新建字段规则");
  expect(app.requests().some((x) => x.url.endsWith("/execute"))).toBe(false);
});

test("Mock adds branches below the list and drag reorders the saved match priority", async () => {
  const app = await launch(1188, 1050);
  await app.waitFor("id:url");
  await app.press("label:Mock");
  expect(app.layout("id:mock-add-branch")!.y).toBeGreaterThan(app.layout("id:mock-branch-fallback")!.y);
  expect(app.shows("text:默认")).toBe(true);
  await app.press("id:mock-add-branch");
  expect(app.shows("text:else if")).toBe(false);
  await app.press("id:mock-add-branch");
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const savedOrder = () => JSON.parse(app.requests().filter((x) => x.method === "PUT").at(-1)!.body!).requests[0].mockConfig.rules;
  const [original, added] = savedOrder();
  const id = added.id;
  const firstHandle = "id:mock-drag-" + original.id;
  const first = app.layout(firstHandle)!;
  const second = app.layout("id:mock-drag-" + id)!;
  expect(second.y).toBeGreaterThan(first.y);
  expect(app.layout("id:mock-branch-fallback")!.y).toBeGreaterThan(second.y);
  await app.drag("id:mock-drag-" + id, { x: 0, y: first.y - second.y });
  expect(app.layout("id:mock-drag-" + id)!.y).toBeLessThan(app.layout(firstHandle)!.y);
  await app.press("id:mock-save");
  expect(savedOrder()[0].id).toBe(id);
  const moved = app.layout("id:mock-drag-" + id)!;
  const fallback = app.layout("id:mock-branch-fallback")!;
  await app.drag("id:mock-drag-" + id, { x: 0, y: fallback.y - moved.y + 20 });
  expect(app.layout("id:mock-drag-" + id)!.y).toBeLessThan(app.layout(firstHandle)!.y);
  await app.hover("id:mock-branch-" + id);
  await app.press("id:mock-delete-branch-" + id);
  await app.hover("id:mock-branch-" + original.id);
  await app.press("id:mock-delete-branch-" + original.id);
  expect(app.shows("text:默认")).toBe(true);
  expect(app.shows("id:mock-condition-type-0")).toBe(false);
});

test("Mock default and response editor reveal actions on hover and persist structured edits", async () => {
  const api = {
    ...request,
    responses: [{
      status: "200",
      description: "成功",
      content: { "application/json": { schema: { type: "object", properties: { id: { type: "integer" } } } } },
    }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 900, platform: "linux",
    network: {
      ...server({ requests: [api] }),
      ["POST " + origin + "/api/projects/demo/mock-preview"]: {
        body: { status: 200, body: '{"id":1}', headers: { "content-type": "application/json" } },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  const edit = "id:mock-response-edit-fallback";
  expect(app.viewStyle(edit)?.opacity).toBe(0);
  await app.hover("id:mock-response-panel-fallback");
  expect(app.viewStyle(edit)?.opacity).toBe(1);
  await app.press(edit);
  await app.waitFor("id:mock-response-editor");
  expect(app.viewStyle("id:mock-response-raw")?.opacity).toBeLessThan(1);
  await app.hover("id:mock-response-editor-body");
  await app.press("id:mock-response-raw");
  await clearField(app, "id:mock-response-raw-input");
  await app.type("id:mock-response-raw-input", '{"type":"object","properties":{"active":{"type":"boolean"}}}');
  await app.press("id:share-window >> label:确定");
  await app.hover("id:mock-response-editor-body");
  await app.press("id:mock-response-code");
  await app.waitFor("id:mock-model-code");
  await app.waitUntil(() => !!app.value("id:mock-model-code"));
  expect(modelCodeRequests(app).at(-1)).toMatchObject({
    schemaMode: true, format: "typescript", name: "MockResponse",
    schema: { properties: { active: { type: "boolean" } } },
  });
  expect(app.layout("id:mock-model-code")!.height).toBeGreaterThan(300);
  await app.press("id:share-window >> label:取消");
  await app.hover("id:mock-response-editor-body");
  await app.press("id:mock-response-preview");
  await app.waitFor("id:mock-response-editor-preview");
  expect(app.layout("id:mock-response-editor-preview")!.height).toBeGreaterThan(300);
  await app.press("id:share-window >> label:关闭");
  await app.hover("id:mock-response-editor-body");
  await app.press("id:mock-response-import");
  await app.type("id:mock-response-import-source", '{"total":2}');
  await app.press("id:mock-response-import-preview");
  await app.waitFor("label:导入预览");
  await app.press("id:share-window >> label:确定");
  await app.press("id:share-window >> label:确定");
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!).requests[0];
  expect(saved.responses[0].content["application/json"].schema.properties).toEqual({
    active: { type: "boolean" }, total: { type: "integer" },
  });
  await app.hover("id:mock-response-panel-fallback");
  await app.press("id:mock-response-unlink-fallback");
  await app.press("id:mock-save");
  expect(JSON.parse(app.requests().filter((x) => x.method === "PUT").at(-1)!.body!).requests[0].mockConfig.fallback.kind).toBe("custom");
});

test("Mock form shares the schema, Header and expectation inputs and saves edited headers", async () => {
  const api = {
    ...request,
    responses: [{
      status: "200",
      description: "成功",
      content: { "application/json": { schema: { type: "object", properties: {} } } },
    }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 900, platform: "windows",
    network: {
      ...server({ requests: [api] }),
      ["POST " + origin + "/api/projects/demo/mock-preview"]: {
        body: { status: 200, body: "{}", headers: { "content-type": "application/json" } },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  await app.waitFor("id:mock-structure-table >> text:根节点");
  await app.hover("id:mock-response-panel-fallback");
  await app.press("id:mock-response-unlink-fallback");
  await app.press("id:mock-expectation-fallback-headers");
  await app.waitFor("id:response-header-parameter-table");
  await app.type("id:response-header-name", "X-Mock");
  await app.type("id:response-header-value-0", "shared");
  await app.press("id:mock-expectation-fallback-settings");
  await app.waitFor("id:mock-settings-form");
  await clearField(app, "id:mock-settings-delay");
  await app.type("id:mock-settings-delay", "25");
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const fallback = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!).requests[0].mockConfig.fallback;
  expect(fallback.headers["X-Mock"]).toBe("shared");
  expect(fallback.delayMs).toBe(25);
});

test("binary Mock preview and unlink preserve the Base64 representation", async () => {
  const media = "application/octet-stream";
  const sample = {
    name: "Binary",
    status: 201,
    headers: { "content-type": media },
    body: "0000",
    bodyEncoding: "base64",
  };
  const api = {
    ...request,
    examples: [sample],
    mockConfig: {
      enabled: true,
      address: "inherit",
      ipRestricted: false,
      addresses: [],
      rules: [],
      fallback: { kind: "example", index: 0 },
    },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 960,
    height: 640,
    platform: "windows",
    network: {
      ...server({ requests: [api] }),
      ["POST " + origin + "/api/projects/demo/mock-preview"]: { body: sample },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:/^Mock$/");
  await app.waitFor("text:application/octet-stream · Base64 · 3 B");
  expect(app.value("id:mock-preview-body")).toBe("0000");
  expect(app.value("id:mock-base64-body")).toBe("0000");
  await app.hover("id:mock-response-panel-fallback");
  await app.press("id:mock-response-unlink-fallback");
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!).requests[0];
  expect(saved.mockConfig.fallback).toMatchObject({
    kind: "custom",
    media,
    body: "0000",
    bodyEncoding: "base64",
  });
  expect(saved.examples[0]).toEqual(sample);
});

test("Mock schema fields expose row controls and commit neighboring fields and source edits", async () => {
  const api = { ...request, responses: [{
    status: "200", description: "成功",
    content: { "application/json": { schema: { type: "object", properties: {
      id: { type: "integer" }, user: { type: "object", properties: {} },
    } } } },
  }] };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 900, platform: "linux", clock: {}, network: {
      ...server({ requests: [api] }),
      ["POST " + origin + "/api/projects/demo/mock-preview"]: { body: { status: 200, body: "{}", headers: {} } },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  await app.hover("id:mock-response-panel-fallback");
  await app.press("id:mock-response-edit-fallback");
  await app.waitFor("id:mock-response-editor");
  const scope = "id:mock-response-editor >> ";
  const path = '["properties","id"]';
  await app.press(scope + "id:mock-field-required-" + path);
  await app.press(scope + "id:mock-field-nullable-" + path);
  await app.press(scope + "label:添加相邻节点");
  await app.type("label:新字段名称", "count");
  await app.press("id:mock-new-field-apply");
  const countPath = '["properties","count"]';
  await app.press(scope + "id:mock-field-type-" + countPath);
  await app.press("label:integer");
  await app.press(scope + "id:mock-field-settings-" + countPath);
  await app.press("label:编辑源码");
  await app.waitUntil(() => app.value("id:mock-field-source")?.includes("integer") === true);
  await clearField(app, "id:mock-field-source");
  await app.type("id:mock-field-source", '{"type":"integer","description":"总数","x-schema-mock":"9"}');
  await app.waitUntil(() => app.value("id:mock-field-source")?.includes("总数") === true);
  await app.press("id:mock-field-settings-apply");
  const countRow = scope + "id:mock-schema-row-" + countPath;
  await app.hover(countRow);
  await app.press(countRow + " >> label:添加动态值");
  await app.press("label:固定值");
  await app.type("label:固定 JSON 值", "11");
  await app.press("label:应用固定值");
  const countGrip = scope + "id:mock-field-grip-" + countPath;
  const idGrip = scope + "id:mock-field-grip-" + path;
  await app.hover(countRow);
  await app.drag(countGrip, { x: 0, y: app.layout(idGrip)!.y - app.layout(countGrip)!.y - 5 });
  expect(app.layout(countGrip)!.y).toBeLessThan(app.layout(idGrip)!.y);
  await app.hover(scope + 'id:mock-schema-row-["properties","user"]');
  await app.press(scope + 'id:mock-field-delete-["properties","user"]');
  await app.press("id:share-window >> label:确定");
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!).requests[0];
  const schema = saved.responses[0].content["application/json"].schema;
  expect(Object.keys(schema.properties)).toEqual(["count", "id"]);
  expect(schema.required).toEqual(["id"]);
  expect(schema.properties.id.type).toEqual(["integer", "null"]);
  expect(schema.properties.count).toEqual({ type: "integer", description: "总数", "x-schema-mock": "11" });
});

test("native load settings keep CSV in the request session, validate limits and dispatch only the explicitly confirmed duration run", async () => {
  const network = {
    ...server(),
    ["POST " + origin + "/api/projects/demo/load"]: {
      body: {
        count: 1,
        passed: 1,
        stopReason: "count-limit",
        elapsed: 15,
        timingSamples: 1,
        p50: 3,
        p95: 3,
        results: [{ index: 0, status: 200 }],
      },
    },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network,
  });
  await app.waitFor("id:url");
  await app.press("label:一键压测");
  expect(app.shows("id:send")).toBe(false);
  await clearField(app, "id:url");
  await app.type("id:url", origin + "/load-only");
  await app.press("label:调试");
  expect(app.value("id:url")).toBe(request.url);
  await app.press("label:一键压测");
  expect(app.value("id:url")).toBe(origin + "/load-only");
  await app.press("id:load-refresh");
  expect(app.value("id:url")).toBe(request.url);
  await clearField(app, "id:load-count");
  await app.type("id:load-count", "101");
  await app.press("id:load-start");
  await app.waitFor("text:并发数须为 1 至 10 的整数，轮次 × 并发数最多为 100 次请求");
  await clearField(app, "id:load-count");
  await app.type("id:load-count", "1");
  await clearField(app, "id:load-concurrency");
  await app.type("id:load-concurrency", "2");
  await app.press("id:load-mode-duration");
  expect(app.shows("id:load-count")).toBe(false);
  await clearField(app, "id:load-duration");
  await app.type("id:load-duration", "2");
  const csv = "id,name\n1,退款";
  app.onPick(() => [
    { name: "orders.csv", data: new TextEncoder().encode(csv) },
  ]);
  await app.press("id:load-file");
  await app.press("id:load-csv-edit");
  expect(app.value("id:load-csv")).toBe(csv);
  app.onPick(() => [
    { name: "bad.csv", data: new TextEncoder().encode("id,id\n1,2") },
  ]);
  await app.press("id:load-file");
  await app.waitFor("text:压测CSV变量名为空、重复或无效");
  expect(app.value("id:load-csv")).toBe(csv);
  await app.press("label:Mock");
  await app.press("label:一键压测");
  await app.press("id:load-csv-edit");
  expect(app.value("id:load-csv")).toBe(csv);
  await app.press("id:load-logging");
  await app.press("id:load-start");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().some((x) => x.url.endsWith("/load"))).toBe(false);
  await app.press("id:load-start");
  await chooseConfirmAction(app, "run");
  await app.waitFor("id:load-report");
  await app.press("id:load-log-toggle");
  await app.waitFor("id:load-records");
  const sends = app
    .requests()
    .filter((x) => x.url.endsWith("/load"))
    .map((x) => JSON.parse(x.body!));
  expect(sends.length).toBe(1);
  expect(sends[0]).toMatchObject({
    mode: "duration",
    durationSeconds: 2,
    concurrency: 2,
    count: 100,
    logs: true,
    environmentId: "dev",
    dataCSV: csv,
    request: { id: "first" },
  });
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
  await app.press("label:调试");
  await app.press("label:一键压测");
  await app.waitFor("id:load-report");
  await app.press("id:load-log-toggle");
  await app.waitFor("id:load-records");
  expect(app.requests().filter((x) => x.url.endsWith("/load")).length).toBe(1);
  await app.press("id:load-mode-count");
  expect(app.value("id:load-count")).toBe("1");
  await app.press("id:load-start");
  await chooseConfirmAction(app, "run");
  await app.waitFor("id:load-report");
  const rounds = app.requests().filter((x) => x.url.endsWith("/load")).at(-1)!;
  expect(JSON.parse(rounds.body!)).toMatchObject({ mode: "count", count: 2, concurrency: 2 });
  await app.setViewport(715, 766);
  expect(app.layout("id:load-file")?.clipped).toBe(false);
  expect(app.layout("id:load-csv-edit")?.clipped).toBe(false);
});

test("native load cancellation reports interrupted requests separately from failures", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 766,
    platform: "linux",
    clock: {},
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/load"]: {
        delay: 450,
        body: {
          count: 1,
          passed: 0,
          stopReason: "cancelled",
          elapsed: 420,
          results: [{ index: 0, interrupted: true, duration: 50 }],
        },
      },
      ["POST " + origin + "/api/cancel"]: { body: { cancelled: true } },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:/^一键压测$/");
  await app.press("id:load-start");
  await chooseConfirmAction(app, "run");
  await app.press("id:load-stop");
  await app.wait(500);
  await app.waitFor("text:手动停止");
  expect(app.requests().some((r) => r.url.endsWith("/cancel"))).toBe(true);
  expect(app.shows("id:load-metric-中断请求数 >> text:1")).toBe(true);
  expect(app.shows("id:load-metric-失败请求数 >> text:0")).toBe(true);
  expect(app.shows("id:load-metric-错误率 >> text:—")).toBe(true);
  expect(app.shows("id:load-metric-最大响应时间（ms） >> text:—")).toBe(true);
});

test("native case drawer creates and edits a frozen snapshot, moves it into a folder and cancellation leaves it intact", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/execute"]: {
        body: { status: 200, body: "case preview", logs: [] },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:接口用例");
  expect(app.shows("id:url")).toBe(false);
  await app.press("id:new-case-tile");
  await app.waitFor("id:case-editor-drawer");
  await app.waitFor("id:case-request-editor >> id:debug-headers-parameter-table");
  expect(app.shows("id:case-snapshot")).toBe(false);
  expect(app.shows("id:response-响应示例")).toBe(false);
  await app.type("id:debug-headers-key-0", "X-Case");
  await app.type("id:debug-headers-value-0", "isolated");
  await app.press("id:send");
  await app.waitFor("id:http-response-status >> text:200");
  const preview = JSON.parse(app.requests().find((entry) => entry.url.endsWith("/execute"))!.body!);
  expect(preview.request.headers[0].value).toBe("isolated");
  expect(app.requests().some((entry) => entry.url.endsWith("/cases"))).toBe(false);
  await app.press("id:case-snapshot-toggle");
  await app.waitFor("id:case-snapshot");
  await clearField(app, "id:case-name");
  await app.type("id:case-name", "原生订单");
  await clearField(app, "id:case-snapshot");
  await app.type("id:case-snapshot", "{");
  await app.keyboard.press("mod+s");
  expect(app.requests().some((x) => x.url.endsWith("/cases"))).toBe(false);
  await app.clear("id:case-snapshot");
  await app.type(
    "id:case-snapshot",
    JSON.stringify({ ...request, url: origin + "/frozen" }),
  );
  await app.keyboard.press("mod+s");
  await app.waitFor("text:用例已保存");
  await app.waitFor("id:case-editor-drawer", { state: "gone" });
  const save = JSON.parse(
    app.requests().find((x) => x.url.endsWith("/cases"))!.body!,
  );
  await app.press("label:添加分组");
  const writesBeforeGroup = app.requests().filter((r) => r.method === "PUT").length;
  await app.keyboard.press("mod+s");
  await app.waitFor("text:分组名称须为 1 至 200 个字符");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(writesBeforeGroup);
  await app.type("id:case-name", "Orders");
  expect(app.shows("text:分组名称须为 1 至 200 个字符")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitFor("text:Orders");
  const groupId = JSON.parse(app.requests().filter((entry) => entry.method === "PUT").at(-1)!.body!).caseFolders[0].id;
  const groupRow = "id:case-group-" + groupId;
  await app.waitFor(groupRow);
  expect(app.shows("text:空用例分组")).toBe(false);
  expect(app.viewStyle("id:case-group-edit-" + groupId)?.opacity).toBe(0);
  await app.hover(groupRow);
  expect(app.viewStyle("id:case-group-edit-" + groupId)?.opacity).toBe(1);
  await app.press("id:case-group-add-" + groupId);
  await app.press("id:case-snapshot-toggle");
  expect(app.shows("id:case-folder >> text:Orders")).toBe(true);
  await app.keyboard.press("Escape");
  await app.waitFor("id:case-editor-drawer", { state: "gone" });
  await app.press("id:case-group-toggle-" + groupId);
  await app.setViewport(715, 766);
  await app.press("label:选择用例 原生订单");
  expect(app.layout("label:删除所选")?.clipped).toBe(false);
  await app.press("label:移动所选");
  await app.press("id:case-folder");
  await app.keyboard.press("End");
  await app.keyboard.press("Enter");
  expect(app.shows("id:case-folder >> text:Orders")).toBe(true);
  await app.keyboard.press("mod+s");
  await app.waitFor("id:share-window", { state: "gone" });
  const writes = () =>
    app
      .requests()
      .filter((x) => x.method === "PUT")
      .map((x) => JSON.parse(x.body!));
  expect(writes().at(-1).cases[0].folderId).toBe(
    writes().at(-1).caseFolders[0].id,
  );
  expect(app.shows("text:原生订单")).toBe(false);
  await app.press("label:全选用例");
  await app.press("label:选择分组 Orders");
  expect(app.shows("label:运行所选")).toBe(true);
  await app.press("id:case-group-toggle-" + groupId);
  await app.hover("id:case-row-" + save.id);
  await app.press("id:edit-case-" + save.id);
  await app.press("id:case-snapshot-toggle");
  expect(JSON.parse(app.value("id:case-snapshot")!).url).toBe(
    origin + "/frozen",
  );
  await clearField(app, "id:case-name");
  await app.type("id:case-name", "草稿");
  await app.keyboard.press("escape");
  await app.waitFor("id:case-editor-drawer", { state: "gone" });
  await app.hover("id:case-row-" + save.id);
  await app.press("id:delete-case-" + save.id);
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("text:原生订单")).toBe(true);
  expect(app.requests().filter((x) => x.url.endsWith("/execute")).length).toBe(1);
  await app.setViewport(1188, 848);
  await app.press("label:调试");
  expect(app.value("id:url")).toBe(request.url);
});

test("native batch runs frozen cases in display order using their own functions, retains failed evidence and stops on a call error", async () => {
  const row = (id: string, sort: number, folderId = "") => ({
    id,
    sort,
    folderId,
    sourceRequestId: "first",
    name: id,
    request: { ...request, url: origin + "/" + id },
    functions: [{ name: "f" + id }],
  });
  const rows = [row("never", 2, "f"), row("two", 2), row("one", 1)];
  let runs = 0;
  const network = {
    ...server({
      cases: rows,
      caseFolders: [{ id: "f", name: "Nested", sourceRequestId: "first" }],
    }),
    ["POST " + origin + "/api/projects/demo/execute"]: () =>
      ++runs === 1
        ? {
            body: {
              status: 409,
              outcome: "failed",
              failed: true,
              body: "frozen evidence",
            },
          }
        : { status: 500, body: { error: "fixture unavailable" } },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 520,
    height: 650,
    platform: "linux",
    network,
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:接口用例");
  await app.press("id:run-all-cases");
  await app.waitFor("text:/已停止（调用错误）/");
  const sends = () =>
    app
      .requests()
      .filter((x) => x.url.endsWith("/execute"))
      .map((x) => JSON.parse(x.body!));
  expect(
    sends().map((v) => [
      v.request.name,
      v.request.url,
      v.functions[0].name,
      v.environmentId,
      v.request.serviceSnapshot,
    ]),
  ).toEqual([
    ["one", origin + "/one", "fone", "dev", true],
    ["two", origin + "/two", "ftwo", "dev", true],
  ]);
  expect(app.shows("text:/本批次未运行/")).toBe(true);
  await app.press("id:case-result-one");
  await app.waitFor("text:响应正文");
  expect(app.shows("text:frozen evidence")).toBe(true);
  await app.press("label:完整执行证据 JSON");
  await app.waitFor('text:/"status": 409/');
  await app.press("id:compact-request-mode");
  await app.press("text:一键压测");
  await app.press("id:compact-request-mode");
  await app.press("text:接口用例");
  expect(app.shows("text:/frozen evidence/")).toBe(true);
  expect(sends().length).toBe(2);
});

test("request mode tabs move keyboard focus, reveal the chosen mode at minimum width and leave the request idle", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 590,
    platform: "linux",
    network: server(),
  });
  await app.waitFor("id:url");
  await app.waitFor("id:request-mode-highlight");
  await app.press("label:接口用例");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("id:load-start");
  await app.keyboard.press("End");
  await app.waitFor("id:mock-save");
  await app.keyboard.press("Home");
  await app.waitFor("id:design-tab-headers");
  await app.setViewport(430, 590);
  await app.press("id:compact-request-mode");
  await app.press("text:调试");
  await app.waitFor("id:param-body");
  expect(
    app
      .requests()
      .some(
        (x) =>
          x.method === "PUT" ||
          x.url.endsWith("/load") ||
          x.url.endsWith("/execute"),
      ),
  ).toBe(false);
});

test("native debug checks keep typed JSON and pending capture groups with their surviving rule", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          assertions: [
            { target: "status", op: "eq", value: 200, comment: "legacy" },
          ],
          extract: [{ name: "first" }, { name: "second" }, { name: "third" }],
        },
      ],
    }),
  });
  await app.waitFor("id:param-after");
  for (const key of ["examples", "assertions", "extract"])
    expect(app.shows("id:param-" + key)).toBe(false);
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-assertions");
  await app.waitFor("id:assert-target-1");
  await app.press("id:assertions-remove-1");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-extract");
  await app.waitFor("id:extract-name-3");
  await app.press("id:extract-remove-3");
  await clearField(app, "id:assert-value-0");
  await app.type("id:assert-value-0", '{"ok":true}');
  await app.press("id:extract-tool-0");
  await app.waitFor("id:path-input");
  await clearField(app, "id:path-input");
  await app.type("id:path-input",'{"rows":[{"name":"Ada"}]}');
  await app.type("id:path-expression","$.rows[0].name");
  expect(app.value("id:path-result")).toBe('"Ada"');
  await app.keyboard.press("escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await clearField(app, "id:extract-group-2");
  await app.type("id:extract-group-2", "122");
  await app.type("id:extract-group-1", "-5");
  await app.press("id:extract-remove-0");
  expect(app.value("id:extract-group-0")).toBe("-5");
  expect(app.value("id:extract-group-1")).toBe("122");
  await app.press("id:param-headers");
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  expect(
    app
      .requests()
      .filter((v) => v.method === "PUT" || v.url.endsWith("/execute")).length,
  ).toBe(0);
  await app.press("id:param-after");
  await clearField(app, "id:extract-group-0");
  await app.type("id:extract-group-0","2");
  await clearField(app, "id:extract-group-1");
  await app.type("id:extract-group-1","3");
  expect(app.value("id:extract-group-0")).toBe("2");
  expect(app.value("id:extract-group-1")).toBe("3");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const stored = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  ).requests[0];
  expect(stored.extract).toEqual([
    { name: "second", group: 2 },
    { name: "third", group: 3 },
  ]);
  expect(stored.assertions).toEqual([
    { target: "status", op: "eq", value: { ok: true }, comment: "legacy" },
  ]);
});

test("native debug projected query edits and toggles preserve exact URL spelling across save and explicit send", async () => {
  const url = origin + "/echo?tag=A%2Bb&flag&tag=B#frag";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          url,
          query: [{ key: "table", value: "", enabled: true }],
        },
      ],
    }),
  });
  await app.waitFor("id:param-query");
  await app.press("id:param-query");
  await app.waitFor("id:literal-value-0");
  await clearField(app, "id:literal-value-0");
  await app.type("id:literal-value-0", "%");
  await app.press("id:send");
  expect(app.requests().filter((v) => v.url.endsWith("/execute")).length).toBe(
    0,
  );
  await clearField(app, "id:literal-value-0");
  await app.type("id:literal-value-0", "A%2Fb");
  await app.press("label:启用 URL 查询项 1：tag");
  await app.press("label:保留 URL 查询空值的等号");
  expect(app.value("id:url")).toBe(origin + "/echo?flag=&tag=B#frag");
  await app.press("label:空值 Query 参数添加等号");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((v) => v.method === "PUT"));
  const payload = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(payload.literalQueryEditor.entries[0].rows).toEqual([
    { token: "tag=A%2Fb", enabled: false },
    { token: "flag=", enabled: true },
    { token: "tag=B", enabled: true },
  ]);
  expect(payload.requests[0].query).toEqual([
    { key: "table", value: "", enabled: true },
  ]);
  expect(payload.requests[0].queryAddEqual).toBe(false);
  await app.press("id:send");
  await app.waitUntil(() =>
    app.requests().some((v) => v.url.endsWith("/execute")),
  );
  expect(
    JSON.parse(app.requests().find((v) => v.url.endsWith("/execute"))!.body!)
      .request.url,
  ).toBe(payload.requests[0].url);
  await clearField(app, "id:url");
  await app.type("id:url", origin + "/changed");
  await app.keyboard.press("mod+s");
  await app.waitUntil(
    () => app.requests().filter((v) => v.method === "PUT").length === 2,
  );
  expect(
    JSON.parse(app.requests().filter((v) => v.method === "PUT")[1].body!)
      .literalQueryEditor.entries,
  ).toEqual([]);
});
