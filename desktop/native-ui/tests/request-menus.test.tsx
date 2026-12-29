import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";

const origin = "http://127.0.0.1:4318";
const route = origin + "/api/projects/demo";
function launch(width = 1366, reject = false, height = 840, inherited = false, requestFields = {}, plans: Record<string, unknown>[] = []) {
  const inheritance = (parentId: string) => ({
    folders: [
      { sourceId: "11", path: "原目录", parentId: "0", name: "原目录" },
      { sourceId: "12", path: "归档", parentId: "0", name: "归档" },
    ],
    bindings: [{ requestId: "first", sourceId: "50", parentId }],
  });
  let project = {
    id: "demo", name: "本地项目", revision: 1, configRevision: 1, _diskFingerprint: "fp1",
    requests: [{
      id: "first", name: "保存测试", method: "POST", url: origin + "/orders",
      folder: "原目录", bodyType: "json", body: '{"id":1}',
      ...(inherited ? { nativeInheritance: { sourceId: "50" } } : {}),
      headers: [], query: [], cookies: [], form: [], examples: [],
      ...requestFields,
    }, {
      id: "second", name: "已发布订单", method: "GET", url: origin + "/archived",
      folder: "归档", statusId: "ready", bodyType: "none", body: "",
      headers: [], query: [], cookies: [], form: [], examples: [],
    }],
    folders: ["订单", "订单/详情", "订单/详情 (2)", "归档"],
    settings: {
      folderDisplayNames: { "订单/详情 (2)": "详情" },
      ...(inherited ? { nativeInheritance: inheritance("11") } : {}),
    },
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    documents: [{ id: "doc", title: "订购文档", markdown: "订单" }],
    plans, cases: [], protocols: [], history: [], dictionary: [], runs: [],
  };
  return open("./workbench-fixture.tsx", {
    width, height, platform: "windows", reducedMotion: true,
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: { body: [{ id: "demo", name: "本地项目" }] },
      ["GET " + origin + "/api/mcp/config"]: { body: { enabled: false, activities: [] } },
      ["GET " + route]: () => ({ body: project }),
      ["POST " + route + "/dynamic-preview"]: { body: { value: "2024-03-01" } },
      ["GET " + route + "/recent-saved-definitions"]: () => ({
        body: {
          projectId: project.id, configRevision: project.configRevision,
          tracked: 1, untracked: 0,
          rows: [{ requestId: "first", method: "POST", name: "保存测试", version: 1,
            currentCreatedAt: "2025-01-10T09:00:00Z" }],
          folders: project.folders.includes("归档")
            ? [{ path: "归档", name: "归档", currentCreatedAt: "2025-01-10T10:00:00Z" }]
            : [],
        },
      }),
      ["POST " + route + "/api-resource-trash"]: (request: StubRequest) => {
        const { targetIds } = JSON.parse(request.body!);
        const revision = project.revision + 1;
        project = {
          ...project, revision, configRevision: revision, _diskFingerprint: "fp" + revision,
          requests: project.requests.filter((item) => item.folder !== "归档"),
          folders: project.folders.filter((path) => path !== "归档"),
          ...{ apiResourceTrash: { batches: [{ id: "batch", selectedTargetIds: targetIds }] } },
        };
        return { body: project };
      },
      ["POST " + route + "/mock-preview"]: {
        body: { status: 200, headers: { "content-type": "application/json" }, body: "{}" },
      },
      ["POST " + route + "/curl"]: (request: StubRequest) => ({
        body: { curl: "curl " + JSON.parse(request.body!).request.url },
      }),
      ["GET " + route + "/cookies?environmentId=dev"]: {
        body: { enabled: false, captureEnabled: false, revision: 1, domains: [], cookies: [] },
      },
      ["POST " + route + "/native-inheritance-edit"]: (request: StubRequest) => {
        const { operation } = JSON.parse(request.body!);
        const revision = project.revision + 1;
        project = {
          ...project, revision, configRevision: revision, _diskFingerprint: "fp" + revision,
          settings: { ...project.settings, nativeInheritance: inheritance(operation.parentId) },
          requests: project.requests.map((item) => item.id === operation.requestId
            ? { ...item, folder: operation.parentId === "12" ? "归档" : "" }
            : item),
        };
        return { body: project };
      },
      ["PUT " + route]: (request: StubRequest) => {
        if (reject) return { status: 400, body: { error: "保存失败", rejectedBeforeCommit: true } };
        const revision = project.revision + 1;
        project = {
          ...JSON.parse(request.body!), revision, configRevision: revision,
          _diskFingerprint: "fp" + revision,
        };
        return { body: project };
      },
    },
  });
}
const saves = (app: Awaited<ReturnType<typeof open>>) =>
  app.requests().filter((entry) => entry.method === "PUT")
    .map((entry) => JSON.parse(entry.body!));

test("A loop accepts fixed rows and can select only earlier runtime outputs from the plan", async () => {
  const request = { name: "订单", method: "GET", url: origin + "/items", headers: [], bodyType: "none" };
  const plan = { id: "rows", name: "循环测试", environmentId: "dev", statusPolicy: "strict200",
    steps: [
      { id: "source", name: "读订单", request: { ...request, extract: [
        { name: "items", source: "json", scope: "runtime", path: "$.items" },
        { name: "private", source: "json", scope: "local", path: "$.items" },
      ] } },
      { id: "loop", name: "循环", type: "repeat", count: 3, steps: [{ id:"inside", request }] },
      { id: "later", name: "后续", request: { ...request, extract: [{ name: "late", source: "json", path: "$" }] } },
    ] };
  const app = await launch(1366, false, 956, false, {}, [plan]);
  await app.waitUntil(() => app.enabled("id:top-plans"));
  await app.press("id:top-plans");
  await app.press("label:选择计划 循环测试");
  await app.press("label:编辑循环/条件");
  await app.waitFor("label:是否使用测试数据");
  await app.press("label:是否使用测试数据");
  await app.waitFor("id:plan-rows-root");
  await app.clear("id:plan-rows-root");
  await app.type("id:plan-rows-root", '[{"id":1},{"id":2}]');
  await app.press("id:share-window >> label:编辑 JSON");
  await app.waitFor("id:plan-step-json");
  const fixed = JSON.parse(app.value("id:plan-step-json")!);
  expect(fixed.count).toBe(2);
  expect(fixed.rows).toEqual([{ id:1 }, { id:2 }]);
  await app.press("id:share-window >> label:返回表单");
  await app.press("label:数据源");
  await app.press("role:option[运行时变量]");
  await app.press("id:plan-previous-output");
  expect(app.shows("role:option[读订单 · private]")).toBe(false);
  expect(app.shows("role:option[后续 · late]")).toBe(false);
  await app.press("role:option[读订单 · items]");
  await app.clear("label:最大行数（1–100）");
  await app.type("label:最大行数（1–100）", "12");
  await app.press("id:share-window >> label:编辑 JSON");
  await app.waitFor("id:plan-step-json");
  const runtime = JSON.parse(app.value("id:plan-step-json")!);
  expect(runtime.rowsFrom).toEqual({ scope:"runtime", name:"items" });
  expect(runtime.maxRows).toBe(12);
  expect(runtime.count).toBe(undefined);
  expect(runtime.rows).toBe(undefined);
  expect(runtime.steps[0].id).toBe("inside");
  await app.press("id:share-window >> label:返回表单");
  await app.press("label:数据源");
  await app.press("role:option[前序步骤]");
  await app.press("id:plan-row-step");
  expect(app.shows("role:option[3. 后续]")).toBe(false);
  await app.press("role:option[1. 读订单]");
  await app.press("id:plan-row-source");
  const sources = ["Response Body", "Response Header", "Response Cookie", "Code", "URL", "路径变量",
    "Request Query", "Request Body", "Request Header", "Request Cookie"];
  for (const source of sources) expect(app.shows("role:option[" + source + "]")).toBe(true);
  await app.press("role:option[Code]");
  expect(app.shows("id:plan-row-path")).toBe(false);
  await app.press("id:plan-row-source");
  await app.press("role:option[Response Header]");
  await app.type("id:plan-row-path", "X-Orders");
  await app.press("id:plan-row-source");
  await app.press("role:option[Response Body]");
  expect(app.value("id:plan-row-path")).toBe("");
  await app.type("id:plan-row-path", "$.items");
  await app.press("id:share-window >> label:编辑 JSON");
  const step = JSON.parse(app.value("id:plan-step-json")!);
  expect(step.rowsFrom).toEqual({ scope: "step", stepId: "source", source: "responseBody", path: "$.items" });
  expect(step.maxRows).toBe(12);
  await app.press("id:share-window >> label:返回表单");
  expect(app.value("id:plan-row-path")).toBe("$.items");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("A plan snapshot uses the debug formats, all assertion operators and all extraction sources without changing its API", async () => {
  const request = {
    name: "来源接口", method: "POST", url: origin + "/orders", headers: [], query: [], form: [],
    bodyType: "json", body: '{"value":24}',
    extract: [{ name: "code", source: "json", path: "$.value" }],
    assertions: [{ target: "status", op: "eq", value: 200 }],
  };
  const plan = { id: "p1", name: "选项测试", environmentId: "dev", statusPolicy: "strict200",
    steps: [{ id: "s1", name: "请求快照", request }] };
  const app = await launch(1366, false, 956, false, {}, [plan]);
  await app.waitUntil(() => app.enabled("id:top-plans"));
  await app.press("id:top-plans");
  await app.press("label:选择计划 选项测试");
  await app.press("label:编辑");
  await app.waitFor("id:plan-body-type");
  const choose = async (id: string, values: string[], selected: string) => {
    await app.press("id:" + id);
    const y = values.map((v) => app.layout("role:option[" + v + "]")!.y);
    expect(y.every((a, i) => !i || a > y[i - 1])).toBe(true);
    await app.press("role:option[" + selected + "]");
  };
  await choose("plan-body-type", ["none","form-data","urlencoded","binary","msgpack","raw"], "raw");
  await choose("plan-raw-format", ["JSON","XML","JavaScript","Text","HTML"], "XML");
  await app.press("id:share-window >> label:断言");
  await choose("plan-assertions-op-0", ["等于","不等于","小于","小于或等于","大于","大于或等于","包含","不包含","等于空","不等于空","存在","不存在","正则匹配","属于集合","不属于集合"], "大于或等于");
  await app.press("id:share-window >> label:变量提取");
  await choose("plan-extract-scope-0", ["临时变量","环境变量","全局变量","本请求"], "临时变量");
  await choose("plan-extract-source-0", ["Response JSON","Response XML","Response Text","Response Header","Response Cookie","响应码","响应时间","响应大小 (B)","Request Header","Request Body","文本正则"], "响应码");
  expect(app.shows("id:share-window >> label:JSONPath表达式")).toBe(false);
  await app.press("id:share-window >> label:编辑 JSON");
  await app.waitFor("id:plan-step-json");
  const step = JSON.parse(app.value("id:plan-step-json")!).request;
  expect([step.bodyType, step.rawFormat, step.body]).toEqual(["raw","xml",request.body]);
  expect(step.headers[0].value).toBe("application/xml");
  expect(step.assertions[0].op).toBe("gte");
  expect([step.extract[0].source,step.extract[0].path]).toEqual(["status","$.value"]);
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("A date transform in the form popover saves its format and offset on the selected field", async () => {
  const app = await launch(1366, false, 956, false, {
    bodyType: "form-data", body: "", form: [{ key: "date", value: "", enabled: true }],
  });
  await app.waitFor("id:debug-form-value-0");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  await app.press("id:debug-form-dynamic-fixed");
  await app.type("id:form-fixed-input", "2024-02-29T23:30:00Z");
  await app.press("label:添加处理函数");
  await app.press("id:share-window >> label:format");
  await app.press("id:share-window >> label:添加");
  await app.waitFor("id:form-transform-0");
  await app.press("id:form-transform-0-arg-0");
  await app.press("role:option[YYYY-MM-DD]");
  await app.press("id:form-transform-0-arg-1");
  await app.press("role:option[+02:00]");
  await app.press("label:插入");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => saves(app).length === 1);
  const saved = saves(app)[0].requests[0].form[0].dynamic;
  const spec = saved.values?.v1 ?? saved;
  expect(spec.formTransforms).toEqual([
    { kind: "builtin", name: "format", args: ["YYYY-MM-DD", "+02:00"] },
  ]);
});

test("HTTP and global extractors expose the same sources and preserve edited paths when switching", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-extract");
  const source = "id:extract-source-0";
  const choose = async (id: string) => {
    await app.press(source);
    await app.press("role:option[" + id + "]");
  };
  await choose("Request Header");
  const path = "id:extract-path-0";
  await app.clear(path);
  await app.type(path, "X-Example");
  await choose("响应大小 (B)");
  expect(app.enabled(path)).toBe(false);
  await choose("Request Header");
  expect(app.value(path)).toBe("X-Example");
  await app.press("id:extract-scope-0");
  await app.press("role:option[本请求]");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => saves(app).length === 1);
  const entry = saves(app)[0].requests[0].extract[0];
  expect([entry.source, entry.path, entry.scope]).toEqual(["requestHeader", "X-Example", "local"]);
  await app.press("id:open-environment-manager");
  await app.press("label:全局参数");
  await app.press("id:global-parameter-afterScript");
  await app.press("id:add-global-operation");
  await app.press("id:add-global-operation-extract");
  const global = "id:global-extract-source-0";
  await app.press(global);
  for (const option of ["Response JSON", "Response XML", "Response Text", "Response Header", "Response Cookie", "响应码", "响应时间", "响应大小 (B)", "Request Header", "Request Body", "文本正则"])
    expect(app.shows("role:option[" + option + "]")).toBe(true);
  await app.press("role:option[Request Body]");
  expect(app.shows(global + " >> text:Request Body")).toBe(true);
});

test("Recently saved folders appear at their own time and open the directory, never a request preview", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:page-recent");
  await app.press("id:page-recent");
  const folder = "id:recent-saved-row-folder:归档";
  await app.waitFor(folder);
  const bounds = (id: string) => {
    const box = app.layout(id)!;
    return [box.x, box.y, box.width, box.height];
  };
  expect(bounds("id:recent-search-box")).toEqual([1040, 60, 310, 32]);
  expect(bounds("id:recent-group-更早之前")).toEqual([66, 108, 1284, 36]);
  expect(bounds(folder)).toEqual([66, 156, 1284, 60]);
  expect(bounds("id:recent-saved-row-first")[1]).toBe(216);
  await app.press("id:recent-group-更早之前");
  expect(app.shows(folder)).toBe(false);
  await app.press("id:recent-group-更早之前");
  expect(bounds("id:recent-saved-row-first")[1]).toBe(216);
  await app.type("id:recent-search", "归档");
  expect(app.shows("id:recent-saved-row-first")).toBe(false);
  await app.press(folder);
  await app.waitFor("id:directory-settings-tab");
  expect(app.requests().some((entry) => entry.url.includes("definition-history/version"))).toBe(false);
});

test("Recently saved folders are recycled only after confirmation with a versioned subtree operation", async () => {
  const app = await launch();
  await app.waitFor("id:page-recent");
  await app.press("id:page-recent");
  const folder = "id:recent-saved-row-folder:归档";
  const trash = () => app.requests().filter((entry) => entry.url.endsWith("/api-resource-trash"));
  await app.waitFor(folder);
  for (const choice of ["cancel", "move"]) {
    await app.hover(folder);
    await app.press("id:recent-saved-trash-folder:归档");
    await chooseConfirmAction(app, choice);
    if (choice === "cancel") expect(trash().length).toBe(0);
  }
  await app.waitFor(folder, { state: "gone" });
  expect(trash().length).toBe(1);
  expect(JSON.parse(trash()[0].body!)).toEqual({ configRevision: 1, targetIds: ["folder:归档"] });
  expect(saves(app).length).toBe(0);
});

test("The desktop toolbar actions and Body radios use the reference positions with the existing controls", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:body-family-raw");
  const positioned = (id: string, cx: number, cy: number, tolerance: number) => {
    const box = app.layout("id:" + id)!;
    expect(box.clipped).toBe(false);
    expect(Math.abs(box.x + box.width / 2 - cx)).toBeLessThanOrEqual(tolerance);
    expect(Math.abs(box.y + box.height / 2 - cy)).toBeLessThanOrEqual(tolerance);
  };
  for (const [key, cx] of [
    ["request-description", 1167], ["request-share", 1223],
    ["request-versions", 1277], ["curl-preview", 1307], ["duplicate", 1337],
  ] as const) positioned(key, cx, 110, 4);
  for (const [key, x] of [
    ["none", 470], ["form-data", 537], ["urlencoded", 633], ["binary", 737],
    ["msgpack", 809], ["raw", 898],
  ] as const) {
    const radio = app.layout("id:body-family-" + key)!;
    expect(radio.x).toBe(x);
    expect(Math.abs(radio.y + radio.height / 2 - 250)).toBeLessThanOrEqual(1);
  }
  await app.waitUntil(() => app.layout("id:raw-helper-toggle")?.width === 46);
  expect(app.shows("id:delete")).toBe(false);
  await app.hover("id:tree-request-first");
  await app.press("id:tree-more-http/first");
  expect(app.shows("id:tree-action-trash")).toBe(true);
});

test("The import source grid, destination and upload surface keep their desktop positions", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-import");
  await app.waitFor("id:manual-import-file");
  const bounds = (id: string) => {
    const box = app.layout("id:" + id)!;
    expect(box.clipped).toBe(false);
    return [box.x, box.y, box.width, box.height];
  };
  expect(bounds("import-source-interfaces")).toEqual([358, 152, 178, 52]);
  expect(bounds("import-source-yapi-file")).toEqual([1134, 152, 178, 52]);
  expect(bounds("import-source-apipost-file")).toEqual([358, 224, 178, 52]);
  expect(bounds("import-source-eolink-file")).toEqual([746, 296, 178, 52]);
  expect(bounds("import-destination")).toEqual([358, 368, 972, 88]);
  expect(bounds("manual-import-file")).toEqual([358, 578, 972, 220]);
});

test("Long methods leave visible space for the interface name on a compact tree", async () => {
  const app = await launch(430, false, 812, false, { method: "PROPFIND" });
  await app.waitFor("id:tree-badge-http/first");
  const badge = app.layout("id:tree-badge-http/first")!;
  const name = app.layout("id:tree-title-http/first")!;
  expect(badge.clipped).toBe(false);
  expect(name.x - badge.x - badge.width).toBeGreaterThanOrEqual(6);
  expect(name.width).toBeGreaterThanOrEqual(28);
  expect(app.accessibility("id:open-all-interfaces")?.label).toBe("打开全部接口列表");
});

test("Event streams keep the raw draft when switching format and suppress the body on HEAD", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:Event Stream Request");
  await app.waitFor("id:sse-workspace");
  await app.type("id:protocol-url", origin + "/stream");
  await app.press("id:sse-method");
  await app.press("id:sse-method-PROPFIND");
  await app.press("id:body-family-raw");
  await app.press("id:raw-body-format");
  await app.press("role:option[JavaScript]");
  await app.type("id:sse-body", "draft");
  await app.press("id:sse-method");
  await app.press("id:sse-method-HEAD");
  expect(app.shows("id:sse-body")).toBe(false);
  await app.press("id:sse-method");
  await app.press("id:sse-method-VIEW");
  await app.press("id:raw-body-format");
  await app.press("role:option[HTML]");
  await app.press("id:sse-save");
  await app.waitFor("text:项目设置已保存");
  const saved = saves(app)[0].protocols[0];
  expect([saved.method, saved.bodyType, saved.body]).toEqual(["VIEW", "html", "draft"]);
  expect(app.requests().some((entry) => entry.url.includes("protocol-sessions"))).toBe(false);
});

test("Case and load workspaces keep their desktop controls aligned without starting a run", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:send");
  const bounds = (id: string) => {
    const box = app.layout("id:" + id)!;
    expect(box.clipped).toBe(false);
    return [box.x, box.y, box.width, box.height];
  };
  expect(bounds("send").slice(0, 2)).toEqual([1156, 138]);
  await app.press("label:接口用例");
  await app.waitFor("id:new-case-tile");
  expect(bounds("case-workspace-navigation").slice(0, 3)).toEqual([462, 138, 178]);
  expect(bounds("case-default-pool")).toEqual([470, 182, 154, 32]);
  expect(bounds("new-case-tile")).toEqual([832, 465, 160, 160]);
  expect(bounds("new-folder-tile")).toEqual([1010, 465, 160, 160]);
  await app.press("id:case-sidebar-toggle");
  expect(app.shows("id:case-test-data")).toBe(false);
  await app.press("id:case-sidebar-toggle");
  await app.press("label:一键压测");
  await app.waitFor("id:load-start");
  expect(bounds("load-start")).toEqual([1160, 138, 70, 40]);
  expect(bounds("load-refresh")).toEqual([1238, 138, 112, 40]);
  expect(bounds("load-concurrency")[0]).toBe(761);
  expect(bounds("load-count")[2]).toBe(120);
  await app.press("id:load-mode-duration");
  expect(bounds("load-duration")[2]).toBe(120);
  await app.setViewport(800, 650);
  bounds("load-refresh");
  bounds("load-start");
  expect(app.requests().some((r) => r.url.endsWith("/load"))).toBe(false);
});

test("HTTP methods show eight desktop choices initially and expose all fifteen in reference order", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:method");
  await app.press("id:method");
  const methods = ["POST", "GET", "PUT", "PATCH", "DELETE", "COPY", "HEAD", "OPTIONS",
    "LINK", "UNLINK", "PURGE", "LOCK", "UNLOCK", "PROPFIND", "VIEW"];
  await app.waitFor("role:option[POST]");
  const first = app.layout("role:option[POST]")!;
  for (const [index, name] of methods.entries()) {
    const row = app.layout("role:option[" + name + "]")!;
    expect(row.y - first.y).toBe(index * 32);
    expect(row.clipped).toBe(index >= 8);
  }
  await app.keyboard.press("End");
  await app.keyboard.press("ArrowUp");
  await app.keyboard.press("Enter");
  await app.waitFor("id:method >> text:PROPFIND");
  for (const width of [1366, 800, 430]) {
    await app.setViewport(width, 840);
    expect(app.layout("id:method >> text:PROPFIND")!.width).toBeGreaterThanOrEqual(70);
  }
});

test("Mock keeps return options in the header and edits a linked format only through its editor", async () => {
  const app = await launch(1366, false, 956, false, {
    responses: [{ status: "200", description: "成功", content: {
      "application/json": { schema: { type: "object", properties: {} } },
    } }],
  });
  await app.waitFor("label:Mock");
  await app.press("label:Mock");
  const header = "id:mock-expectation-fallback", panel = "id:mock-response-panel-fallback";
  await app.waitFor(panel);
  expect(app.layout("id:mock-url")!.y).toBe(138);
  expect(app.layout("id:mock-save")!.x + app.layout("id:mock-save")!.width).toBe(1350);
  expect(app.layout(header)!.y - app.layout("id:mock-branch-fallback")!.y).toBeLessThan(12);
  expect(app.layout(panel)!.y).toBe(335);
  await app.press("id:mock-fallback-toggle");
  await app.waitFor(panel, { state: "gone" });
  expect(app.shows(header)).toBe(true);
  await app.press("id:mock-fallback-toggle");
  await app.press("id:mock-expectation-fallback-settings");
  await app.waitFor("id:mock-settings-media-presets");
  expect(app.accessibility("role:combobox[返回内容格式]")?.disabled).toBe(true);
  await app.hover(panel);
  await app.press("id:mock-response-edit-fallback");
  await app.waitFor("id:mock-response-editor-body");
  await app.press("id:mock-editor-tab-settings");
  await app.waitFor("id:mock-editor-settings-status");
  expect(app.layout("id:share-window-frame")!.y).toBe(100);
  expect(app.layout("id:share-window-frame")!.width).toBe(820);
  const media = "id:mock-editor-settings-media-presets";
  await app.press(media);
  await app.waitFor("role:option[Binary]");
  let previous = 0;
  for (const label of ["JSON", "XML", "HTML", "Binary", "纯文本", "自定义…"]) {
    const option = app.layout("role:option[" + label + "]")!;
    expect(option.y).toBeGreaterThan(previous);
    previous = option.y;
  }
  await app.press("role:option[XML]");
  await app.clear("id:mock-editor-settings-status");
  await app.type("id:mock-editor-settings-status", "201");
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:mock-response-editor", { state: "gone" });
  await app.waitFor(header + " >> text:成功 (201)");
  expect(saves(app)).toHaveLength(0);
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  const request = saves(app)[0].requests[0];
  expect(request.mockConfig.fallback).toEqual({ kind: "definition", status: "201", media: "application/xml" });
  expect(Object.keys(request.responses[0].content)).toEqual(["application/xml"]);
  expect(request.responses[0].status).toBe("201");
});

test("Mock address setting follows the project or explicitly enables or disables the ID", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("label:Mock");
  await app.press("label:Mock");
  await app.press("id:mock-tab-settings");
  const field = "id:mock-address-mode";
  await app.waitFor(field);
  expect(app.layout("id:mock-enabled")!.y).toBeLessThan(app.layout("id:mock-ip-restrict")!.y);
  expect(app.layout("id:mock-ip-restrict")!.y).toBeLessThan(app.layout(field)!.y);
  await app.press(field);
  const labels = ["跟随项目 Mock 设置", "自定义设置：开启", "自定义设置：关闭"];
  await app.waitFor("role:option[" + labels[2] + "]");
  const ys = labels.map((name) => app.layout("role:option[" + name + "]")!.y);
  expect(ys[0] < ys[1] && ys[1] < ys[2]).toBe(true);
  await app.press("role:option[" + labels[2] + "]");
  await app.setViewport(520, 712);
  expect(app.layout(field)!.clipped).toBe(false);
  await app.press("id:mock-save");
  await app.waitFor("text:已保存到本地");
  expect(saves(app)[0].requests[0].mockConfig.address).toBe("path");
});

test("HTTP row menu copies, shares and moves only its own row while another request is being edited", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:url");
  await app.type("id:url", "/local-draft");
  const draft = app.value("id:url");
  const openRow = async () => {
    await app.hover("id:tree-request-second");
    await app.press("id:tree-more-http/second");
    await app.waitFor("id:tree-action-share");
  };
  await openRow();
  let y = 0;
  for (const [key, label] of [
    ["share", "分享"], ["curl", "复制为cURL"], ["move", "移动至"],
    ["copy", "复制"], ["clone", "克隆"], ["trash", "删除"],
  ]) {
    const option = "id:tree-action-" + key;
    expect(app.accessibility(option)?.label).toBe(label);
    expect(app.layout(option)!.y).toBeGreaterThan(y);
    y = app.layout(option)!.y;
  }
  await app.press("id:tree-action-curl");
  await app.waitUntil(() => app.clipboard() === "curl " + origin + "/archived");
  const curl = app.requests().find((r) => r.url === route + "/curl")!;
  expect(JSON.parse(curl.body!).environmentId).toBe("dev");
  await openRow();
  await app.press("id:tree-action-copy");
  await app.waitUntil(() => !!app.clipboard()?.startsWith("{"));
  const copied = JSON.parse(app.clipboard()!);
  expect(copied.requests.map((r: { id: string }) => r.id)).toEqual(["second"]);
  expect(copied.folders).toEqual([]);
  await openRow();
  await app.press("id:tree-action-share");
  await app.waitFor("id:share-window");
  await app.waitFor("id:share-window >> text:已发布订单");
  await app.waitUntil(() => app.enabled("id:share-copy"));
  // The existing share editor creates a local share from the saved row.
  expect(saves(app)).toHaveLength(1);
  expect(saves(app)[0].settings.documentShares[0].refs).toEqual(["http:second"]);
  expect(saves(app)[0].requests[0].url).toBe(origin + "/orders");
  await app.keyboard.press("Escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await openRow();
  await app.press("id:tree-action-move");
  await app.waitFor("id:directory-move-destination >> text:归档");
  await app.press("id:directory-move-destination");
  expect(app.shows("id:directory-move-destination-订单/详情 (2) >> text:订单/详情 · 订单/详情 (2)")).toBe(true);
  await app.press("id:directory-move-destination-订单");
  expect(saves(app)).toHaveLength(1);
  await app.press("id:project-form-submit");
  await app.waitFor("text:已移动接口");
  expect(saves(app)).toHaveLength(2);
  expect(saves(app)[1].requests[0].url).toBe(origin + "/orders");
  expect(saves(app)[1].requests[1].folder).toBe("订单");
  expect(app.value("id:url")).toBe(draft);
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
});

test("Tree status filter uses project defaults, composes with type and search and resets on locate", async () => {
  const app = await launch();
  const trigger = "id:tree-status-filter", first = "id:tree-request-first";
  const second = "id:tree-request-second", doc = "id:sidebar-document-doc";
  await app.waitFor(first);
  expect(app.shows(doc)).toBe(true);
  expect(app.layout(trigger)!.x).toBeGreaterThan(app.layout("id:tree-search")!.x);
  expect(app.layout("id:add-request")!.x).toBeGreaterThan(app.layout(trigger)!.x);
  await app.press(trigger);
  let previous = 0;
  for (const [id, label] of [
    ["all-statuses", "全部"], ["developing", "开发中"], ["ready", "已完成"],
    ["needs-changes", "需修改"], ["deprecated", "已废弃"],
  ]) {
    const option = trigger + "-" + id;
    expect(app.accessibility(option)?.label).toBe(label);
    expect(app.layout(option)!.y).toBeGreaterThan(previous);
    previous = app.layout(option)!.y;
  }
  await app.press(trigger + "-developing");
  await app.waitFor(second, { state: "gone" });
  expect(app.shows(first)).toBe(true);
  expect(app.shows(doc)).toBe(false);
  expect(app.shows("id:tree-folder-归档")).toBe(false);
  await app.press(trigger);
  await app.press(trigger + "-ready");
  await app.waitFor(second);
  expect(app.shows(first)).toBe(false);
  await app.press("id:tree-type");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-document");
  await app.keyboard.press("Escape");
  await app.waitFor("id:directory-filter-option-1-document", { state: "gone" });
  await app.keyboard.press("Escape");
  await app.waitFor("id:directory-filter-menu", { state: "gone" });
  await app.waitFor("text:没有匹配的项目内容。");
  await app.press("id:tree-type");
  await app.waitFor("id:directory-filter-clear");
  await app.press("id:directory-filter-clear");
  await app.keyboard.press("Escape");
  await app.waitFor(second);
  expect(app.shows(first)).toBe(false);
  await app.type("id:tree-search", "orders");
  await app.waitFor("text:没有匹配的项目内容。");
  await app.press("id:locate-request");
  await app.waitFor(first);
  expect(app.shows(doc)).toBe(true);
  expect(app.value("id:tree-search")).toBe("");
  expect(app.accessibility(trigger)?.description).toBe("全部");
  expect(saves(app)).toHaveLength(0);
});

test("Compact tree status options work by keyboard without clipping the search field", async () => {
  const app = await launch(600);
  const trigger = "id:tree-status-filter";
  await app.waitFor(trigger);
  for (const id of ["tree-search", "tree-status-filter", "add-request", "tree-type", "sidebar-expand"])
    expect(app.layout("id:" + id)?.clipped).toBe(false);
  expect(app.layout("id:tree-search")!.width).toBeGreaterThan(50);
  await app.press(trigger);
  await app.waitFor(trigger + "-ready");
  await app.keyboard.press("Escape");
  await app.waitFor(trigger + "-ready", { state: "gone" });
  await app.keyboard.press("ArrowDown");
  await app.waitFor(trigger + "-ready");
  await app.press(trigger + "-ready");
  expect(app.accessibility(trigger)?.description).toBe("已完成");
  expect(app.shows("id:tree-request-first")).toBe(false);
});

test("Save menu filters displayed paths, distinguishes duplicate names and saves to root", async () => {
  const app = await launch();
  const trigger = "label:保存选项", search = "id:save-folder-search";
  await app.waitFor(trigger);
  await app.press(trigger);
  await app.waitFor(search);
  expect(app.layout(search)!.y).toBeGreaterThan(app.layout(trigger)!.y);
  expect(app.layout("id:save-folder-root")!.y).toBeGreaterThan(app.layout(search)!.y);
  expect(app.accessibility("id:save-folder-path-原目录")?.checked).toBe("true");
  await app.type(search, "详情");
  await app.waitFor("id:save-folder-root", { state: "gone" });
  const target = "id:save-folder-path-订单/详情 (2)";
  await app.waitFor(target);
  expect(app.accessibility(target)?.label).toBe("订单/详情 · 订单/详情 (2)");
  await app.waitUntil(() => {
    const result = app.layout(target), input = app.layout(search);
    return !!result && !!input && !result.clipped && result.y < input.y + 80;
  });
  await app.press(target);
  await app.waitFor("text:已保存到本地");
  expect(saves(app)).toHaveLength(1);
  expect(saves(app)[0].requests[0].folder).toBe("订单/详情 (2)");
  expect(saves(app)[0].folders.includes("原目录")).toBe(true);
  await app.press(trigger);
  await app.waitFor(search);
  expect(app.value(search)).toBe("");
  await app.type(search, "Missing");
  await app.waitFor("text:没有匹配的目录选项");
  await app.keyboard.press("Escape");
  await app.waitFor(search, { state: "gone" });
  expect(saves(app)).toHaveLength(1);
  await app.press(trigger);
  await app.press("id:save-folder-root");
  await app.waitUntil(() => saves(app).length === 2);
  expect(saves(app)[1].requests[0].folder).toBe("");
});

test("Save menu keeps the original folder and draft on rejected writes", async () => {
  const app = await launch(800, true);
  await app.waitFor("id:url");
  await app.type("id:url", "/draft");
  const draftURL = app.value("id:url");
  expect(draftURL?.includes("/draft")).toBe(true);
  await app.press("label:保存选项");
  await app.press("id:save-folder-path-归档");
  await app.waitUntil(() => saves(app).length === 1);
  await app.waitFor("label:保存选项");
  await app.press("label:保存选项");
  await app.waitFor("id:save-folder-path-原目录");
  expect(app.accessibility("id:save-folder-path-原目录")?.checked).toBe("true");
  expect(saves(app)[0].requests[0].url).toBe(draftURL);
  expect(app.value("id:url")).toBe(draftURL);
  expect(app.shows("id:request-save-pending")).toBe(true);
});

test("HTTP version and Raw menus keep the desktop order and persist the chosen wire format", async () => {
  const app = await launch();
  await app.waitFor("id:http-version");
  await app.press("id:http-version");
  const ordered = (names: string[]) => {
    const rows = names.map((name) => app.layout("role:option[" + name + "]")!);
    expect(rows.every((item) => !!item && !item.clipped)).toBe(true);
    expect(rows.every((item, i) => !i || item.y > rows[i - 1].y)).toBe(true);
  };
  ordered(["Auto", "http/1.1", "http/2"]);
  await app.press("role:option[Auto]");
  await app.press("id:raw-body-format");
  ordered(["JSON", "XML", "JavaScript", "Text", "HTML"]);
  await app.press("role:option[XML]");
  await app.press("id:raw-body-format");
  await app.press("role:option[JavaScript]");
  await app.press("id:save");
  await app.waitFor("text:已保存到本地");
  const draft = saves(app)[0].requests[0];
  expect(draft.httpVersion).toBe("auto");
  expect(draft.body).toBe('{"id":1}');
  expect(draft.bodyType).toBe("raw");
  expect(draft.rawFormat).toBe("javascript");
  expect(draft.headers.map((item: any) => item.value)).toEqual(["application/javascript"]);
  await app.press("text:设计");
  await app.press("id:design-tab-body");
  expect(app.shows("id:raw-body-format >> text:JavaScript")).toBe(true);
  await app.press("id:design-body-example");
  expect(app.value("id:design-body-code")).toBe('{"id":1}');
  expect(app.shows("id:http-version >> text:Auto")).toBe(true);
  expect(app.requests().some((entry) => entry.url.endsWith("/execute"))).toBe(false);
});

test("The desktop endpoint and response stay aligned across body and parameter tabs", async () => {
  const app = await launch(1366, false, 956);
  const bounds = (name: string) => app.layout("id:" + name)!;
  await app.waitFor("id:body-code");
  const position = (name: string) => {
    const { x, y, width, height } = bounds(name);
    return [x, y, width, height];
  };
  expect(position("workspace-tree-sidebar").slice(0, 3)).toEqual([50, 48, 396]);
  expect(position("add-request")).toEqual([401, 56, 32, 32]);
  expect(position("request-send-action")).toEqual([1156, 138, 93, 40]);
  expect(position("request-save-action")).toEqual([1257, 138, 93, 40]);
  const divider = () => bounds("request-response-divider").y + 4;
  expect(divider()).toBe(549);
  expect(bounds("response-layout").y).toBeGreaterThan(bounds("response-实时响应").y + 200);
  await app.press("id:response-layout");
  const menu = app.layout("label:上下分屏")!;
  expect(menu.x + menu.width).toBeLessThan(bounds("response-layout").x);
  expect(menu.y).toBeLessThan(app.layout("label:左右分屏")!.y);
  await app.keyboard.press("Escape");
  for (const id of ["headers", "query", "auth", "cookies", "body"]) {
    await app.press("id:param-" + id);
    expect(divider()).toBe(549);
  }
  await app.drag("id:request-response-divider", { x: 0, y: -25 });
  await app.waitUntil(() => divider() === 524);
  await app.press("id:param-headers");
  expect(divider()).toBe(524);
  await app.press("id:param-body");
  expect(divider()).toBe(524);
});

test("Compact mode hides only navigation and always leaves a way back to the full workbench", async () => {
  const app = await launch();
  const mode = "id:navigation-mode";
  const rail = "id:page-apis", tree = "id:workspace-tree-sidebar";
  await app.waitFor(mode);
  const width = app.layout(tree)!.width;
  const verifyRail = () => {
    const ids = ["recent", "apis", "docs", "dictionary", "settings", "git", "trash"];
    const buttons = ids.map((id) => app.layout("id:page-" + id)!);
    expect(buttons.every((b, i) => b.x === buttons[0].x && b.width > 0 && !b.clipped &&
      (!i || b.y >= buttons[i - 1].y + buttons[i - 1].height))).toBe(true);
  };
  verifyRail();
  await app.press(mode);
  await app.waitFor(rail, { state: "gone" });
  expect(app.layout(tree)!.x).toBe(0);
  expect(app.layout(tree)!.width).toBe(width);
  expect(app.accessibility(mode)?.label).toBe("普通模式");
  expect(app.shows("id:workspace-footer >> id:appearance-settings")).toBe(true);
  await app.waitUntil(() => JSON.parse(app.storage()["native.preferences"] || "{}")["hide-navigation"] === "on");
  await app.setViewport(600, 640);
  await app.waitFor(rail);
  expect(app.shows("id:workbench-topbar >> id:appearance-settings")).toBe(true);
  await app.setViewport(1366, 840);
  await app.waitFor(rail, { state: "gone" });
  await app.press(mode);
  await app.waitFor(rail);
  verifyRail();
  await app.press("id:page-settings");
  await app.waitFor("id:settings-nav-import");
  await app.press(rail);
  await app.waitFor(tree);
  expect(app.layout(tree)!.x).toBeGreaterThan(0);
  expect(app.value("id:url")).toBe(origin + "/orders");
  expect(app.shows("id:request-save-pending")).toBe(false);
  expect(saves(app)).toHaveLength(0);
});

test("Empty plans retain a desktop sidebar and the connection guide opens without enabling MCP", async () => {
  const app = await launch(1366, false, 956);
  await app.waitUntil(() => app.enabled("id:top-plans"));
  await app.press("id:top-plans");
  await app.waitFor("id:plan-sidebar");
  const panel = app.layout("id:plan-workspace")!;
  const column = app.layout("id:plan-sidebar")!;
  expect([panel.x, panel.y, panel.width, panel.height, column.x, column.width]).toEqual([82, 181, 1252, 468, 82, 264]);
  expect(app.layout("id:plan-new")!.x).toBeLessThan(column.x + column.width);
  expect(app.shows("text:暂无执行计划")).toBe(true);
  await app.press("id:plan-mcp-guide");
  await app.waitFor("text:开启 MCP 服务");
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("Environment shortcuts open the selected environment and its cookie manager independently", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("id:open-environment-manager");
  await app.press("id:open-environment-manager");
  await app.waitFor("label:默认服务 前置 URL");
  expect(app.shows("id:cookie-toggle")).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  await app.press("id:open-cookie-manager");
  await app.waitFor("id:cookie-toggle");
  expect(app.shows("label:默认服务 前置 URL")).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  for (const width of [715, 600, 520, 480, 430, 420, 1366]) {
    await app.setViewport(width, 840);
    expect(app.layout("id:workspace-tab-strip")!.width).toBeGreaterThanOrEqual(100);
    for (const id of ["tab-list", "workspace-add", "tab-actions", "open-environment-manager", "environment", "open-cookie-manager"]) {
      const box = app.layout("id:" + id)!;
      expect(box.clipped).toBe(false);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  }
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("Design opens at the metadata, preserves implicit folders and stages an ordinary move until Save", async () => {
  const app = await launch(1366, false, 956);
  await app.waitFor("text:设计");
  await app.press("text:设计");
  const trigger = "id:design-request-folder";
  await app.waitFor(trigger);
  await app.wait(60);
  const folder = app.layout(trigger)!;
  expect([folder.x, folder.y, folder.width, folder.height, folder.clipped]).toEqual([462, 217, 434, 32, false]);
  await app.press(trigger);
  await app.press("role:option[归档]");
  await app.waitFor(trigger + " >> text:归档");
  expect(saves(app)).toHaveLength(0);
  await app.press("id:design-save");
  await app.waitUntil(() => saves(app).length === 1);
  expect(saves(app)[0].folders.includes("原目录")).toBe(true);
  expect(saves(app)[0].requests[0].folder).toBe("归档");
});

test("Design and Save both restrict inherited folders and move through the binding operation", async () => {
  const app = await launch(1366, false, 956, true);
  const moves = () => app.requests().filter((r) => r.url === route + "/native-inheritance-edit")
    .map((r) => JSON.parse(r.body!));
  await app.waitFor("text:设计");
  await app.press("text:设计");
  await app.press("id:design-request-folder");
  await app.waitFor("role:option[归档]");
  expect(app.shows("role:option[订单]")).toBe(false);
  await app.press("role:option[归档]");
  await app.waitFor("id:design-request-folder >> text:归档");
  await app.press("text:调试");
  await app.press("label:保存选项");
  await app.waitFor("id:save-folder-root");
  expect(app.shows("id:save-folder-path-订单")).toBe(false);
  await app.press("id:save-folder-root");
  await app.waitUntil(() => moves().length === 2);
  expect(moves()).toEqual([
    { configRevision: 1, operation: { type: "move-request", requestId: "first", parentId: "12" } },
    { configRevision: 2, operation: { type: "move-request", requestId: "first", parentId: "0" } },
  ]);
  expect(saves(app)).toHaveLength(0);
});

test("Design preview is inline, shows the live draft and restores the example editor on Escape", async () => {
  const app = await launch();
  await app.waitFor("id:request-name");
  await app.clear("id:request-name");
  await app.type("id:request-name", "Draft order");
  await app.press("text:设计");
  await app.press("id:design-tab-body");
  await app.press("id:design-body-example");
  await app.press("id:request-preview");
  await app.waitFor("id:design-preview >> text:Draft order");
  expect(app.shows("id:design-preview >> text:请求参数")).toBe(true);
  expect(app.shows("id:design-preview >> id:recent-preview-mock-table")).toBe(true);
  expect(app.shows("id:request-preview >> text:编辑")).toBe(true);
  expect(app.shows("id:design-save")).toBe(true);
  expect(app.layout("id:design-preview")!.height).toBeGreaterThan(500);
  await app.keyboard.press("Escape");
  await app.waitFor("id:design-preview", { state: "gone" });
  expect(app.value("id:design-body-code")).toBe('{"id":1}');
  expect(app.value("id:request-name")).toBe("Draft order");
  await app.press("id:request-preview");
  await app.press("id:request-preview");
  await app.waitFor("id:design-preview", { state: "gone" });
  expect(app.requests().some((entry) => entry.method !== "GET")).toBe(false);
});
