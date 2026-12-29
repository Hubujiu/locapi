import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";
import { parseDocument } from "../DocumentPreview";
import {
  directoryClipboardFixture,
  directoryListFixture,
} from "../../../tests/directory-list-fixture.js";
import { workspaceTreeFixture } from "../../../tests/workspace-tree-fixture.js";
import { sidebarRowGap } from "../../../src/shared/workbench-geometry.js";
import config from "../nsh.json";
const origin = "http://127.0.0.1:4318";
const formCodeRoute = origin + "/api/desktop/form-code";
const formCodeStub = (entry: StubRequest) => {
  const request = JSON.parse(entry.body!);
  if (!request.format)
    return { body: [
      { value: "cjson", label: "C (cJSON)", options: [] },
      { value: "typescript", label: "TypeScript", options: [
        { key: "just-types", label: "仅生成接口", initial: false },
        { key: "readonly", label: "使用只读类型成员", initial: false },
      ] },
      { value: "schema", label: "JSON Schema", options: [] },
    ] };
  if (request.name === "interface")
    return { status: 400, body: { error: "请输入有效的 TypeScript 模型名称" } };
  return { body: [{
    name: request.name + (request.format === "schema" ? ".schema.json" : ".txt"),
    text: request.format === "schema" ? JSON.stringify(request.schema) : JSON.stringify(request),
  }] };
};
const modelCodeRequests = (app: Awaited<ReturnType<typeof open>>) => app.requests()
  .filter((entry) => entry.url === formCodeRoute)
  .map((entry) => JSON.parse(entry.body!));
const request = {
  id: "first",
  name: "创建用户",
  method: "POST",
  url: origin + "/mock/user",
  bodyType: "json",
  body: '{\n  "id": 1,\n  "text": "&quot; <tag> & 数据"\n}',
  folder: "示例接口",
  headers: [],
  query: [],
  cookies: [],
  form: [],
  examples: [],
  assertions: [],
  extractors: [],
};
function fixtureProject(overrides = {}) {
  return {
    id: "demo",
    revision: 1,
    name: "默认项目",
    requests: [request],
    settings: {},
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
function server(overrides = {}) {
  let project: any = fixtureProject(overrides);
  return {
    ["POST " + formCodeRoute]: formCodeStub,
    ["GET " + origin + "/api/session"]: {
      body: {
        token: "a".repeat(64),
        instanceId: "local-fixture",
        version: "0.1.1",
      },
    },
    ["GET " + origin + "/api/projects"]: {
      body: [{ id: "demo", name: "默认项目" }],
    },
    ["GET " + origin + "/api/projects/demo"]: () => ({ body: project }),
    ["GET " + origin + "/api/projects/demo/location"]: {
      body: {
        directory: "/local/默认项目",
        path: "/local/默认项目/project.json",
      },
    },
    ["PUT " + origin + "/api/projects/demo"]: (req: any) => {
      const revision = project.revision + 1;
      project = {
        ...JSON.parse(req.body),
        revision,
        configRevision: revision,
        _diskFingerprint: String(revision),
        updatedAt: new Date().toISOString(),
      };
      return { body: project };
    },
    ["POST " + origin + "/api/projects/demo/cases"]: (req: any) => {
      const form = JSON.parse(req.body);
      const item = {
        ...form,
        createdAt: form.createdAt || "2026-01-01",
        request: { ...form.request, serviceSnapshot: true },
        functions: form.functions || [],
      };
      const revision = project.revision + 1;
      project = {
        ...project,
        cases: [...project.cases.filter((v: any) => v.id !== item.id), item],
        revision,
        configRevision: revision,
        _diskFingerprint: String(revision),
      };
      return { body: { item, project } };
    },
    ["GET " + origin + "/api/mcp/config"]: {
      body: { enabled: false, activities: [] },
    },
    ["POST " + origin + "/api/projects/demo/curl"]: {
      body: { curl: "curl --request POST http://127.0.0.1/mock/user" },
    },
    ["POST " + origin + "/api/projects/demo/code-generation"]: (req: StubRequest) => {
      const { target, client } = JSON.parse(req.body!);
      return {
        body: {
          target,
          client,
          code: target === "swift"
            ? "import Foundation\nlet (data, response) = try await URLSession.shared.data(for: request)"
            : "curl --request POST http://127.0.0.1/mock/user",
        },
      };
    },
    ["POST " + origin + "/api/projects/demo/protocol-sessions"]: {
      body: { id: "native-wire", state: "open", events: [] },
    },
    ["GET " + origin + "/api/projects/demo/protocol-sessions/native-wire"]: {
      body: { id: "native-wire", state: "open", events: [] },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/send"]: {
      body: {
        id: "native-wire",
        state: "open",
        events: [{ direction: "out", data: "收到 🌱" }],
      },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/stop"]: {
      body: { id: "native-wire", state: "closed" },
    },
    ["POST " + origin + "/api/projects/demo/grpc-draft-run"]: {
      body: {
        id: "fixture-grpc",
        status: { code: 0 },
        messages: [{ ok: true }],
      },
    },
    ["POST " + origin + "/api/projects/demo/execute"]: () => ({
      body: {
        status: 200,
        duration: 12,
        size: 11,
        body: '{"ok":true}',
        headers: [],
        assertions: [],
      },
    }),
  };
}
const launch = (width = 1188, height = 848) =>
  open("./workbench-fixture.tsx", {
    width,
    height,
    platform: "linux",
    network: server(),
  });

test("environment manager keeps invalid edits and closes once Save succeeds", async () => {
  const app = await launch();
  await app.waitFor("id:open-environment-manager");
  await app.press("id:open-environment-manager");
  const url = "label:默认服务 前置 URL";
  await app.waitFor(url);
  await app.type(url, "invalid");
  await app.press("id:share-confirm");
  expect(app.shows("id:environment-manager")).toBe(true);
  expect(app.value(url)).toBe("invalid");
  const writes = () => app.requests().filter((entry) => entry.method === "PUT");
  expect(writes()).toHaveLength(0);
  await app.clear(url);
  await app.type(url, "https://dev.example.test");
  await app.press("id:share-confirm");
  await app.waitFor("id:environment-manager", { state: "gone" });
  expect(writes()).toHaveLength(1);
});

test("environment manager saves scoped parameters, variables, and system Header defaults", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      parameterDictionary: [
        { id: "region", key: "region", type: "string", example: "initial", description: "区域" },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:open-environment-manager");
  await app.waitFor("id:environment-manager");
  await app.waitFor("label:默认服务 前置 URL");
  await app.type("label:默认服务 前置 URL", "https://api.example.test/v1");
  await app.type("id:environment-variable-name-0", "region");
  await app.type("id:environment-variable-value-0", "local");
  await app.press("label:全局变量");
  await app.type("id:environment-variable-name-0", "projectRegion");
  await app.type("id:environment-variable-value-0", "test");
  await app.press("label:全局参数");
  expect(app.shows("id:public-parameter-table")).toBe(false);
  await app.press("id:global-system-headers");
  await app.waitFor("id:public-parameter-table");
  await app.press("id:global-system-headers");
  await app.waitFor("id:public-parameter-table", { state: "gone" });
  await app.press("id:global-system-headers");
  await app.press("id:environment-manager >> label:Accept-Encoding");
  expect(app.viewStyle("id:global-param-delete-0")?.effectiveOpacity).toBe(0);
  await app.hover("id:global-param-row-0");
  expect(app.viewStyle("id:global-param-delete-0")?.effectiveOpacity).toBe(1);
  expect(app.viewStyle("id:global-param-description-library-0")?.effectiveOpacity).toBe(1);
  await app.press("label:定义参数 1");
  await app.waitFor("label:参数说明");
  await app.press("id:share-window >> label:取消");
  await app.press("id:global-param-key-0");
  await app.waitFor("id:debug-form-name-suggestions >> label:Accept");
  await app.type("id:global-param-key-0", "X-Region");
  await app.type("id:global-param-value-0", "{{region}}");
  await app.type("id:global-param-description-0", "Environment region");
  await app.press("id:global-parameter-query");
  await app.press("id:global-param-empty-value-equals");
  expect(app.shows("id:global-param-row-0 >> label:从字典添加")).toBe(false);
  await app.press("id:global-param-key-0");
  await app.press("label:从字典添加");
  await app.press("id:share-window >> label:应用");
  expect(app.value("id:global-param-key-0")).toBe("region");
  await app.press("id:global-param-type-0");
  await app.press("text:/^integer$/");
  await app.press("id:global-param-required-0");
  await app.clear("id:global-param-value-0");
  await app.type("id:global-param-value-0", "{{projectRegion}}");
  await app.press("id:global-param-enable-0");
  await app.press("id:global-parameter-form");
  expect(app.shows("id:generate-form-body")).toBe(false);
  await app.press("id:global-parameter-check-all");
  await app.hover("id:global-param-row-0");
  await app.press("id:debug-form-settings-0");
  await app.waitFor("id:mock-field-settings-popover");
  await app.keyboard.press("Escape");
  await app.type("id:global-param-key-0", "client");
  await app.type("id:global-param-value-0", "desktop");
  await app.hover("id:global-param-value-cell-0");
  await app.press("id:global-param-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  await app.type("id:form-fixed-input", "client-dynamic");
  await app.press("label:替换");
  await app.press("id:global-parameter-cookies");
  await app.type("id:global-param-key-0", "region");
  await app.type("id:global-param-value-0", "local");
  await app.hover("id:global-param-value-cell-0");
  await app.press("id:global-param-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  await app.type("id:form-fixed-input", "cookie-dynamic");
  await app.press("label:替换");
  await app.press("id:global-parameter-headers");
  expect(app.value("id:global-param-key-0")).toBe("X-Region");
  await app.press("label:保存并关闭");
  await app.waitFor("id:environment-manager", { state: "gone" });
  await app.waitFor("id:url");
  const saved = JSON.parse(
    app.requests().find((entry) => entry.method === "PUT")!.body!,
  );
  expect(saved.settings.systemHeaders).toEqual({ "Accept-Encoding": false });
  expect(saved.settings.globalParameters.headers).toEqual([
    {
      key: "X-Region",
      value: "{{region}}",
      description: "Environment region",
      enabled: true,
    },
  ]);
  expect(saved.settings.globalParameters.query).toEqual([
    {
      key: "region",
      value: "{{projectRegion}}",
      enabled: false,
      description: "区域",
      required: true,
      schema: { type: "integer" },
    },
  ]);
  expect(saved.settings.globalQueryAddEqual).toBe(false);
  expect(saved.settings.globalParameters.form).toEqual([
    { key: "client", value: "desktop", enabled: false, dynamic: { source: "fixed", value: "client-dynamic", functions: [] } },
  ]);
  expect(saved.settings.globalParameters.cookies).toEqual([
    { key: "region", value: "local", enabled: true, dynamic: { source: "fixed", value: "cookie-dynamic", functions: [] } },
  ]);
  expect(saved.globalVariables.projectRegion).toBe("test");
  expect(saved.environments[0].serverUrls[saved.settings.defaultServerId]).toBe(
    "https://api.example.test/v1",
  );
  expect(saved.environments[0].variables.region).toBe("local");
  expect(saved.requests[0].headers).toEqual([]);
});

test("a single environment can be dragged freely without changing the project", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:open-environment-manager");
  await app.press("id:open-environment-manager");
  const row = "id:environment-row-dev";
  const grip = "id:environment-drag-dev";
  await app.waitFor(row);
  const before = app.layout(row)!;
  for (const delta of [{ x: 65, y: -48 }, { x: 60, y: 0 }]) {
    await app.hover(row);
    expect(app.viewStyle(grip)?.effectiveOpacity).toBe(1);
    await app.drag(grip, delta);
    await app.wait(200);
    expect(app.layout(row)).toEqual(before);
    expect(app.value("id:environment-name")).toBe("默认环境");
  }
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("environment manager reveals row actions and persists drag insertion order", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      currentEnvironmentId: "dev",
      environments: [
        { id: "dev", name: "默认环境", variables: {} },
        { id: "qa", name: "测试环境", variables: {} },
        { id: "prod", name: "生产环境", variables: {} },
      ],
    }),
  });
  await app.waitFor("id:open-environment-manager");
  await app.press("id:open-environment-manager");
  const row = "id:environment-row-dev";
  const grip = "id:environment-drag-dev";
  const copy = "id:environment-copy-dev";
  await app.waitFor(row);
  const selected = app.viewStyle(row)?.backgroundColor;
  expect(selected).not.toBe(app.viewStyle("id:environment-row-qa")?.backgroundColor);
  for (const action of [grip, copy])
    expect(app.viewStyle(action)?.effectiveOpacity).toBe(0);
  await app.hover(row);
  for (const action of [grip, copy])
    expect(app.viewStyle(action)?.effectiveOpacity).toBe(1);
  await app.drag(grip, {
    x: 0,
    y: app.layout("id:environment-row-prod")!.y - app.layout(row)!.y,
  });
  expect(app.layout(row)!.y).toBeGreaterThan(app.layout("id:environment-row-prod")!.y);
  expect(app.viewStyle(row)?.backgroundColor).toBe(selected);
  await app.press("label:保存并关闭");
  await app.waitFor("id:environment-manager", { state: "gone" });
  const saved = JSON.parse(app.requests().filter((r) => r.method === "PUT").at(-1)!.body!);
  expect(saved.environments.map((env: any) => env.id)).toEqual(["qa", "prod", "dev"]);
  expect(saved.currentEnvironmentId).toBe("dev");
});

test("environment manager adds, edits and deletes variables, services and environments across saves", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      globalVariables: { keep: 42, obsolete: "old" },
      globalVariableDefinitions: {
        keep: { initialValue: 12, description: "保留 JSON 值" },
        obsolete: { initialValue: "old", description: "准备删除" },
      },
    }),
  });
  const openManager = () => app.press("id:open-environment-manager");
  const save = async () => {
    await app.press("label:保存并关闭");
    await app.waitFor("id:environment-manager", { state: "gone" });
    return JSON.parse(app.requests().filter((entry) => entry.method === "PUT").at(-1)!.body!);
  };
  const name = "id:environment-name";
  const variable = (field: string, index = 0) => "id:environment-variable-" + field + "-" + index;
  await app.waitFor("id:open-environment-manager");
  await openManager();
  await app.press("label:全局变量");
  await app.type("id:variable-search", "准备删除");
  await app.press("id:remove-variable-1");
  await app.press("id:add-variable");
  expect(app.value("id:variable-search")).toBe("");
  await app.type(variable("name", 1), "team");
  await app.type(variable("value", 1), "backend");
  await app.type(variable("description", 1), "团队");
  await app.press("label:新建环境");
  await app.clear(name);
  await app.type(name, "QA测试");
  const first = await save();
  const qa = first.environments.find((env: any) => env.name === "QA测试");
  expect(qa.variables).toEqual({});
  expect(first.globalVariables).toEqual({ keep: 42, team: "backend" });
  expect(first.globalVariableDefinitions.keep.initialValue).toBe(12);

  await openManager();
  await app.press("label:全局变量");
  expect(app.value(variable("description", 1))).toBe("团队");
  expect(app.value(variable("value", 1))).toBe("backend");
  await app.press("label:QA测试");
  await app.press("id:add-variable");
  await app.type(variable("name"), "region");
  await app.type(variable("value"), "local");
  await app.type(variable("description"), "环境专用");
  await app.press("id:add-environment-service");
  await app.type("id:service-name", "内部网关");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("label:服务操作 · 内部网关");
  await app.press("label:修改名称");
  await app.clear("id:service-name");
  await app.type("id:service-name", "测试网关");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.type("label:测试网关 前置 URL", "https://qa.example.test/");
  const copy = "id:environment-copy-" + qa.id;
  await app.hover("id:environment-row-" + qa.id);
  await app.press(copy);
  expect(app.value(name)).toBe("QA测试 副本");
  expect(app.value(variable("value"))).toBe("local");
  await app.clear(variable("value"));
  await app.type(variable("value"), "copy");
  const second = await save();
  const clone = second.environments.find((env: any) => env.name === "QA测试 副本");
  const service = second.servers.find((item: any) => item.name === "测试网关");
  expect(clone.variables.region).toBe("copy");
  expect(second.environments.find((env: any) => env.id === qa.id).variables.region).toBe("local");
  expect(clone.serverUrls[service.id]).toBe("https://qa.example.test");

  await openManager();
  await app.press("label:QA测试");
  expect(app.value(variable("description"))).toBe("环境专用");
  expect(app.value("label:测试网关 前置 URL")).toBe("https://qa.example.test");
  await app.press("id:remove-variable-0");
  await app.press("id:environment-service-menu-" + service.id);
  await app.press("label:删除服务");
  await chooseConfirmAction(app, "delete");
  await app.rightClick("id:environment-row-" + clone.id);
  await app.press("label:删除环境");
  await chooseConfirmAction(app, "delete");
  const third = await save();
  expect(third.environments.some((env: any) => env.id === clone.id)).toBe(false);
  expect(third.servers.some((item: any) => item.id === service.id)).toBe(false);
  expect(third.environments.find((env: any) => env.id === qa.id).variables).toEqual({});
  await openManager();
  await app.press("label:QA测试");
  expect(app.value(variable("name"))).toBe("");
  expect(app.shows("label:测试网关 前置 URL")).toBe(false);
  expect(app.shows("label:QA测试 副本")).toBe(false);
});

test("environment manager shares authentication and phase controls and reopens their saved settings", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/oauth/token"]: { body: { accessToken: "fixture-token" } },
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [{ id: "session", name: "Fixture DB", type: "sqlite" }],
      },
    },
  });
  const openGlobal = async () => {
    await app.press("id:open-environment-manager");
    await app.press("label:全局参数");
  };
  const add = async (type: string) => {
    await app.press("id:add-global-operation");
    await app.press("id:add-global-operation-" + type);
  };
  await app.waitFor("id:open-environment-manager");
  await openGlobal();
  await app.press("id:global-parameter-auth");
  await app.press("id:request-auth");
  await app.press("text:Basic auth");
  await app.type("id:auth-field-username", "fixture-user");
  await app.type("id:auth-field-password", "fixture-password");
  await app.press("id:request-auth");
  await app.press("text:OAuth 2.0");
  await app.press("id:auth-field-grantType");
  await app.press("text:Client Credentials");
  await app.press("id:auth-grant");
  await app.waitUntil(() => app.value("id:auth-field-token") === "fixture-token");
  await app.press("id:request-auth");
  await app.press("text:Basic auth");
  expect(app.value("id:auth-field-username")).toBe("fixture-user");
  await app.press("id:request-auth");
  await app.press("text:OAuth 2.0");
  expect(app.value("id:auth-field-token")).toBe("fixture-token");

  await app.press("id:global-parameter-beforeScript");
  await add("script");
  await app.type("id:global-script-code", "// global before");
  await app.press("label:启用全局脚本");
  await add("wait");
  await app.clear("id:global-wait-ms-0");
  await app.type("id:global-wait-ms-0", "20");
  await app.press("label:启用等待");
  await add("database");
  await app.waitFor("id:operation-db-sql");
  await app.clear("label:运行时变量名");
  await app.type("label:运行时变量名", "beforeResult");
  await app.press("id:share-window >> label:添加查询");
  await app.press("label:上移操作 2");
  await app.waitFor("id:global-wait-ms-1");
  await app.press("label:编辑 / 重新绑定");
  await app.clear("id:operation-db-sql");
  await app.type("id:operation-db-sql", "SELECT 7 AS value");
  await app.press("label:保存查询");
  await app.press("label:编辑声明式操作");
  await app.waitFor("label:声明式操作 JSON");
  await app.press("id:share-window >> label:应用");
  await app.waitFor("label:声明式操作 JSON", { state: "gone" });

  await app.press("id:global-parameter-afterScript");
  await add("script");
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", "// global after");
  await app.press("label:应用到全局参数");
  await app.waitFor("id:expanded-script-code", { state: "gone" });
  await add("database");
  await app.waitFor("id:operation-db-sql");
  await app.press("id:share-window >> label:添加查询");
  await add("assertions");
  await app.clear("id:assert-value-0");
  await app.type("id:assert-value-0", "201");
  await app.press("label:启用断言");
  await app.press("id:advanced-assertions");
  await app.waitFor("id:debug-rules-json");
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:debug-rules-json", { state: "gone" });
  await add("extract");
  await app.clear("id:extract-name-0");
  await app.type("id:extract-name-0", "resultToken");
  await add("wait");
  await app.waitFor("id:global-wait-ms-1");
  await app.clear("id:global-wait-ms-1");
  await app.type("id:global-wait-ms-1", "10001");
  await app.press("label:保存并关闭");
  await app.waitFor("text:等待时长须为 0 至 10000 毫秒的整数");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.clear("id:global-wait-ms-1");
  await app.type("id:global-wait-ms-1", "35");
  await app.press("label:保存并关闭");
  await app.waitFor("id:environment-manager", { state: "gone" });
  const saved = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(saved.settings.globalAuth).toEqual({ type: "oauth2", grantType: "client_credentials", token: "fixture-token" });
  expect(saved.settings.globalScripts).toEqual({
    beforeScript: "// global before",
    beforeEnabled: false,
    afterScript: "// global after",
  });
  expect(saved.settings.globalOperations.before[0]).toMatchObject({
    type: "database", connectionId: "session", name: "beforeResult", sql: "SELECT 7 AS value",
  });
  expect(saved.settings.globalOperations.before[1]).toMatchObject({
    type: "project-wait", milliseconds: 20, enabled: false,
  });
  expect(saved.settings.globalOperations.after[0]).toMatchObject({ type: "database", connectionId: "session" });
  expect(saved.settings.globalOperations.after[1]).toMatchObject({ type: "project-wait", milliseconds: 35 });
  expect(saved.settings.globalOperations.assertions).toEqual([{ target: "status", op: "eq", value: 201, enabled: false }]);
  expect(saved.settings.globalOperations.extract).toEqual([{ name: "resultToken", path: "$.token" }]);
  expect(saved.requests[0].auth).toBeUndefined();
  expect(saved.requests[0].beforeScript).toBeUndefined();
  expect(saved.requests[0].afterScript).toBeUndefined();

  await openGlobal();
  await app.press("id:global-parameter-auth");
  expect(app.value("id:auth-field-token")).toBe("fixture-token");
  await app.press("id:global-parameter-beforeScript");
  expect(app.value("id:global-script-code")).toBe("// global before");
  expect(app.value("id:global-wait-ms-1")).toBe("20");
  await app.press("id:global-parameter-afterScript");
  expect(app.value("id:global-script-code")).toBe("// global after");
  expect(app.value("id:global-wait-ms-1")).toBe("35");
  expect(app.value("id:extract-name-0")).toBe("resultToken");
  expect(app.value("id:assert-value-0")).toBe("201");
});

test("environment manager groups Cookies and applies changes to the selected domain immediately", async () => {
  const network = server();
  const route = origin + "/api/projects/demo/cookies";
  let jar = {
    enabled: false,
    captureEnabled: false,
    revision: 1,
    domains: ["example.test"],
    cookies: [
      {
        domain: "example.test",
        key: "session",
        path: "/",
        value: "private-root",
        hostOnly: true,
      },
      {
        domain: "example.test",
        key: "session",
        path: "/api",
        value: "private-api",
        hostOnly: true,
      },
    ],
  };
  const calls: any[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...network,
      ["GET " + route + "?environmentId=dev"]: () => ({ body: jar }),
      ["POST " + route]: (req) => {
        const op = JSON.parse(req.body!);
        calls.push(op);
        jar = { ...jar, revision: jar.revision + 1 };
        if (op.operation === "configure") jar.enabled = op.enabled;
        if (op.operation === "add-domain")
          jar.domains = [...jar.domains, op.domain];
        if (op.operation === "set")
          jar.cookies = [
            ...jar.cookies,
            {
              domain: new URL(op.url).hostname,
              key: "saved",
              path: "/",
              value: "private-save",
              hostOnly: true,
            },
          ];
        if (op.operation === "remove")
          jar.cookies = jar.cookies.filter(
            (c) =>
              c.domain !== op.domain || c.key !== op.key || c.path !== op.path,
          );
        if (op.operation === "remove-domain") {
          jar.domains = jar.domains.filter((domain) => domain !== op.domain);
          jar.cookies = jar.cookies.filter(
            (cookie) => cookie.domain !== op.domain,
          );
        }
        return { body: jar };
      },
    },
  });
  await app.press("id:open-environment-manager");
  await app.press("label:Cookie 管理器");
  await app.waitFor("text:session · /api");
  await app.waitFor("id:cookie-toggle");
  expect(app.shows("id:cookie-capture-toggle")).toBe(false);
  expect(app.shows("id:cookie-refresh")).toBe(false);
  expect(app.shows("id:cookie-clear")).toBe(false);
  expect(app.shows("text:private-api")).toBe(false);
  await app.hover("id:cookie-help");
  await app.waitFor("text:启用后，发送请求时会自动携带管理器中匹配的 Cookie。");
  expect(app.shows("id:cookie-capture-toggle")).toBe(false);
  await app.press("label:example.test");
  await app.waitFor("text:session · /api", { state: "gone" });
  await app.press("label:example.test");
  await app.press("label:编辑 Cookie session · /api");
  expect(app.shows("id:cookie-url")).toBe(false);
  expect(app.value("id:cookie-line")).toContain("session=private-api; Path=/api");
  await app.press("id:cookie-cancel-edit");
  await app.press("label:删除 Cookie session · /api");
  await chooseConfirmAction(app, "confirm");
  await app.waitFor("text:session · /api", { state: "gone" });
  await app.press("id:cookie-toggle");
  await app.type("id:cookie-domain-input", "other.test");
  await app.press("id:cookie-add-domain");
  await app.press("label:向 other.test 添加 Cookie");
  await app.waitFor("text:newCookie_1");
  expect(app.shows("id:cookie-url")).toBe(false);
  expect(app.value("id:cookie-line")).toMatch(/^newCookie_1=value; Path=\/; Expires=/);
  await app.press("id:cookie-cancel-edit");
  await app.waitFor("text:newCookie_1", { state: "gone" });
  expect(calls).toHaveLength(3);
  await app.press("label:向 other.test 添加 Cookie");
  await app.clear("id:cookie-line");
  await app.type("id:cookie-line", "saved=private-save; Path=/");
  await app.press("id:cookie-set");
  await app.waitFor("label:编辑 Cookie saved");
  await app.press("label:删除域名 other.test");
  await chooseConfirmAction(app, "confirm");
  await app.waitFor("label:other.test", { state: "gone" });
  await app.keyboard.press("Escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  expect(jar.enabled).toBe(true);
  expect(jar.captureEnabled).toBe(false);
  expect(calls.find(({ operation }) => operation === "set")).toMatchObject({
    url: "https://other.test/",
    cookie: "saved=private-save; Path=/",
  });
  expect(jar.cookies.map(({ domain, path }) => [domain, path])).toEqual([
    ["example.test", "/"],
  ]);
  expect(
    calls.map(({ operation, environmentId, expectedRevision }) => [
      operation,
      environmentId,
      expectedRevision,
    ]),
  ).toEqual([
    ["remove", "dev", 1],
    ["configure", "dev", 2],
    ["add-domain", "dev", 3],
    ["set", "dev", 4],
    ["remove-domain", "dev", 5],
  ]);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

async function openManualImport(app: Awaited<ReturnType<typeof open>>) {
  await app.press("id:add-request");
  await app.press("label:其他文件导入");
}

async function openProjectExport(app: Awaited<ReturnType<typeof open>>) {
  await app.press("id:page-settings");
  await app.press("id:settings-nav-export");
}
test("HTTP empty artwork and shortcuts yield to the response with reduced motion", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1380,
    height: 912,
    platform: "windows",
    reducedMotion: true,
    network: server(),
  });
  const art = "id:http-response-empty-art";
  await app.waitFor(art);
  expect(app.layout(art)!.clipped).toBe(false);
  expect(app.shows("text:Ctrl + Enter")).toBe(true);
  expect(app.shows("text:Ctrl + S")).toBe(true);
  await app.press("id:send");
  await app.waitFor("id:http-response-status >> text:200");
  expect(app.shows(art)).toBe(false);
  expect(app.shows("text:Ctrl + Enter")).toBe(false);
});

test("HTTP sends the untouched draft including quotes, entities and Unicode after changing tabs", async () => {
  const app = await launch();
  await app.waitFor("id:url");
  expect(app.layout("id:send")?.y).toBe(138);
  expect(app.layout("id:body-code")?.y).toBe(315);
  const row = (number: number) =>
    app.layout(`id:body-code >> text:/^${number}$/`)!.y;
  expect(row(3) - row(2)).toBe(20);
  expect(app.shows("id:format-json")).toBe(true);
  await app.press("id:param-headers");
  await app.press("id:param-body");
  await app.waitFor("id:body-code");
  await app.press("id:send");
  await app.waitFor("text:200");
  const submitted = app.requests().find((r) => r.url.endsWith("/execute"));
  expect(JSON.parse(submitted!.body!).request.body).toBe(request.body);
  expect(app.texts()).toContain("创建用户");
});

test("body selection follows the request tab even with identical text", async () => {
  const first = { ...request, body: "abcde" };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: server({
      requests: [first, { ...first, id: "second", name: "第二请求" }],
    }),
  });
  const body = "id:body-code";
  await app.waitFor(body);
  await app.paste(body, { text: "" });
  await app.keyboard.press("Home");
  await app.keyboard.press("Shift+ArrowRight");
  await app.press("id:tree-request-second");
  await app.waitFor("id:http-tab-second");
  await app.paste(body, { text: "" });
  await app.keyboard.press("End");
  await app.press("id:http-tab-first");
  await app.waitFor(body);
  await app.paste(body, { text: "X" });
  expect(app.value(body)).toBe("Xbcde");
  await app.press("id:http-tab-second");
  await app.paste(body, { text: "Y" });
  expect(app.value(body)).toBe("abcdeY");
});

test("smart paste formats a complete JSON body and offers a separate cURL draft", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: {
      ...server({ requests: [{ ...request, body: "" }] }),
      ["POST " + origin + "/api/projects/demo/curl-draft"]: () => ({
        body: {
          ...request,
          url: "https://example.test/imported",
          name: "粘贴请求",
        },
      }),
    },
  });
  const body = "id:body-code";
  await app.waitFor(body);
  await app.paste(body, { text: '{"id":9007199254740993}' });
  await app.waitUntil(
    () => app.value(body)?.includes('\n    "id": 9007199254740993') === true,
  );
  await app.keyboard.press("Control+z");
  expect(app.value(body)).toBe("");
  await app.paste(body, { text: "prefix" });
  await app.paste(body, { text: '{"x":1}' });
  expect(app.value(body)).toBe('prefix{"x":1}');
  await app.keyboard.press("Control+a");
  await app.paste(body, { text: '{"x":2}' });
  expect(app.value(body)).toContain('\n    "x": 2');
  await app.clear(body);
  const text = "curl https://example.test/imported";
  await app.paste(body, { text });
  await app.waitFor("id:paste-curl-cancel");
  await app.press("id:paste-curl-cancel");
  expect(app.value(body)).toBe("");
  await app.paste(body, { text });
  await app.press("id:paste-curl-text");
  expect(app.value(body)).toBe(text);
  await app.paste(body, { text });
  await app.press("id:paste-curl-draft");
  await app.waitUntil(
    () => app.value("id:url") === "https://example.test/imported",
  );
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
});

test("Raw Body hover tools extract comments, edit schema and find and format the same draft", async () => {
  const body = '{"account": 9007199254740993, // Account ID\n"name":"demo"}';
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: {
      ...server({ requests: [{ ...request, body }] }),
      ["POST " + origin + "/api/projects/demo/sample"]: () => ({ body: { sample: { name: "generated" } } }),
    },
  });
  await app.waitFor("id:body-code");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.waitFor("text:提取字段描述");
  expect(app.value("id:description-param-description-0")).toBe("Account ID");
  expect(app.value("id:description-param-value-0")).toBe("9007199254740993");
  await app.press("id:raw-body-reextract");
  await app.keyboard.press("Escape");
  expect(app.value("id:body-code")).toBe(body);

  await app.hover("id:body-code");
  await app.press("id:format-json");
  await app.waitUntil(() => app.value("id:body-code")?.includes('\n  "account": 9007199254740993, // Account ID') === true);
  await app.press("id:raw-body-more");
  await app.press("id:raw-body-find-menu");
  await app.type("id:raw-body-find-input", "demo");
  await app.waitFor("text:1 处匹配");
  await app.press("label:切换替换栏");
  await app.type("id:raw-body-replace-input", "updated");
  await app.press("label:全部替换");
  await app.keyboard.press("Escape");
  expect(app.value("id:body-code")).toContain('"name": "updated"');

  await app.clear("id:body-code");
  await app.type("id:body-code", '{"name": "updated"}');
  await app.hover("id:body-code");
  await app.press("id:raw-body-more");
  await app.press("id:raw-body-compact-menu");
  expect(app.value("id:body-code")).toBe('{"name":"updated"}');
  await app.hover("id:body-code");
  await app.press("id:raw-body-visual");
  await app.waitFor("id:schema-tree-panel >> text:name");
  await app.press("label:Raw 编辑");
  await app.waitFor("id:raw-body-schema-raw-input");
  await app.press("id:share-confirm");
  await app.press("label:预览");
  await app.waitFor("id:raw-body-schema-preview-output");
  await app.press("id:share-window >> label:关闭");
  await app.press("id:share-window >> label:生成代码");
  await app.waitFor("id:raw-body-schema-model-code");
  await app.press("id:share-window >> label:取消");
  await app.press("label:智能导入");
  await app.waitFor("text:智能导入");
  await app.waitFor("id:raw-body-schema-import-source");
  await app.keyboard.press("Escape");
  await app.press("label:保存 Schema");
  expect(app.value("id:body-code")).toBe('{"name":"updated"}');

  await app.hover("id:body-code");
  await app.press("id:raw-body-visual");
  await app.press("label:保存并生成参数值");
  await app.waitUntil(() => app.value("id:body-code")?.includes("generated") === true);
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.press("id:design-body-example");
  await app.waitFor("id:design-body-code");
  expect(app.value("id:design-body-code")).toContain("generated");
  await app.hover("id:design-body-code");
  await app.press("id:raw-body-visual");
  await app.waitFor("id:schema-tree-panel >> text:name");
  await app.keyboard.press("Escape");

  await app.setViewport(715, 620);
  await app.hover("id:design-body-code");
  await app.press("id:raw-body-more");
  await app.press("id:raw-body-descriptions-menu");
  await app.waitFor("text:提取字段描述");
  await app.keyboard.press("Escape");
  await app.press("id:expand-body");
  await app.waitFor("label:收起编辑器");
  expect(app.value("id:design-body-code")).toContain("generated");
  await app.keyboard.press("Escape");
  await app.waitFor("label:展开编辑器");
  expect(app.requests().some((entry) => entry.method === "PUT" || entry.url.endsWith("/execute"))).toBe(false);
});

test("the native GraphQL editor retains invalid input on its own tab and only submits the corrected envelope", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:GraphQL");
  await app.waitFor("label:GraphQL query");
  await app.type("id:url", origin + "/graphql");
  await app.type("label:GraphQL query", "query Hello { hello }");
  await app.press("text:Variables");
  await app.type("label:GraphQL variablesSource", "[");
  await app.press("id:send");
  expect(app.requests().filter((r) => r.url.endsWith("/execute")).length).toBe(
    0,
  );
  await app.press("id:http-tab-first");
  expect(app.shows("id:body-code")).toBe(true);
  await app.press(
    "id:workspace-tab-strip >> label:GraphQL 未命名 GraphQL 查询",
  );
  await app.waitFor("label:GraphQL variablesSource");
  expect(app.value("label:GraphQL variablesSource")).toBe("[");
  await app.clear("label:GraphQL variablesSource");
  await app.type("label:GraphQL variablesSource", '{"id":42}');
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = app.requests().find((r) => r.url.endsWith("/execute"))!;
  const data = JSON.parse(sent.body!).request;
  expect(data.method).toBe("POST");
  expect(JSON.parse(data.body)).toEqual({
    query: "query Hello { hello }",
    variables: { id: 42 },
  });
});

test("a picked binary body preserves every byte through the native picker, save and send", async () => {
  const app = await launch();
  await app.waitFor("id:send");
  app.onPick(() => [
    { name: "payload.bin", data: new Uint8Array([0, 1, 127, 128, 255]) },
  ]);
  await app.press("label:binary");
  await chooseConfirmAction(app, "change");
  await app.waitFor("label:上传文件");
  await app.waitFor("text:未选择文件");
  await app.press("label:上传文件");
  await app.waitFor("label:替换文件");
  await app.waitFor("text:payload.bin");
  expect(app.texts()).toContain("5 B");
  expect(app.picks()[0].maxSize).toBe(6 * 1024 * 1024);
  await app.press("id:save");
  await app.waitFor("text:已保存到本地");
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = JSON.parse(
    app.requests().find((r) => r.url.endsWith("/execute"))!.body!,
  ).request;
  expect([sent.bodyType, sent.body]).toEqual(["binary", "AAF/gP8="]);
});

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
  await app.clear(url);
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
  await app.clear("id:url");
  await app.type("id:url", httpDraft);
  await app.press("id:tree-grpc-grpc-save");
  await app.clear("id:protocol-url");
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

test("design mode opens a native document preview and never sends a request", async () => {
  const app = await launch();
  await app.waitFor("text:设计");
  await app.press("text:设计");
  await app.waitFor("id:request-preview");
  await app.keyboard.press("mod+enter");
  await app.press("id:request-preview");
  await app.waitFor("text:接口预览");
  await app.keyboard.press("Escape");
  await app.press("text:调试");
  expect(app.shows("id:send")).toBe(true);
  expect(app.requests().filter((r) => r.url.endsWith("/execute")).length).toBe(
    0,
  );
});

test("GraphQL design preview includes the active query without executing it", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:GraphQL");
  await app.type("id:url", origin + "/graphql");
  await app.type("label:GraphQL query", "query Audit { auditEcho }");
  await app.press("text:设计");
  await app.press("id:request-preview");
  await app.waitFor("id:graphql-design-query >> text:query Audit { auditEcho }");
  expect(app.requests().some((request) => request.url.endsWith("/execute"))).toBe(false);
});

test("code generation moves keyboard focus before selecting Swift and copies without sending", async () => {
  const app = await launch();
  await app.waitFor("id:curl-preview");
  await app.press("id:curl-preview");
  await app.waitFor("id:request-code-output");
  await app.press("id:request-code-copy");
  expect(app.clipboard()).toBe(
    "curl --request POST http://127.0.0.1/mock/user",
  );
  await app.setViewport(520, 420);
  await app.press("id:request-code-curl");
  await app.keyboard.press("End");
  await app.waitUntil(() => app.layout("id:request-code-swift-nsurlsession")?.clipped === false);
  expect(app.accessibility("id:request-code-curl")?.selected).toBe(true);
  expect(app.requests().filter((r) => r.url.endsWith("/code-generation")).length).toBe(1);
  await app.keyboard.press("Enter");
  await app.waitFor("id:request-code-output >> text:import Foundation");
  await app.press("id:request-code-copy");
  expect(app.clipboard()).toContain("URLSession.shared.data(for: request)");
  expect(app.requests().filter((r) => r.url.endsWith("/code-generation"))
    .map((r) => {
      const { target, client } = JSON.parse(r.body!);
      return target + "/" + client;
    })).toEqual(["shell/curl", "swift/nsurlsession"]);
  await app.keyboard.press("Escape");
  await app.waitFor("id:request-code-panel", { state: "gone" });
  await app.setViewport(1188, 848);
  await app.press("id:curl-preview");
  await app.waitFor("id:request-code-panel");
  await app.press("id:request-code-panel >> label:关闭");
  await app.waitFor("id:request-code-panel", { state: "gone" });
  await app.press("id:page-settings");
  await app.waitFor("id:project-basic-heading");
  await app.keyboard.press("mod+enter");
  expect(app.requests().filter((r) => r.url.endsWith("/execute")).length).toBe(
    0,
  );
});

test("reduced motion keeps shared drawers dismissible and reopenable", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "windows",
    reducedMotion: true,
    network: server(),
  });
  for (const [trigger, panel] of [
    ["curl-preview", "request-code-panel"],
    ["request-versions", "request-versions-panel"],
  ]) {
    const drawer = "id:" + panel;
    for (let attempt = 0; attempt < 2; attempt++) {
      await app.press("id:" + trigger);
      await app.waitFor(drawer);
      await app.press(drawer + " >> label:关闭");
      await app.waitFor(drawer, { state: "gone" });
    }
  }
  await app.press("id:request-status");
  await app.press("id:request-status-manage");
  await app.waitFor("id:request-status-panel");
  await app.press("id:request-status-panel >> label:关闭");
  await app.waitFor("id:request-status-panel", { state: "gone" });
  await app.press("label:接口用例");
  await app.press("id:new-case-tile");
  await app.waitFor("id:case-name");
  await app.press("id:case-editor-drawer >> label:关闭");
  await app.waitFor("id:case-name", { state: "gone" });
  await app.press("id:new-case-tile");
  await app.waitFor("id:case-name");
  expect(app.requests().some((call) => call.method === "PUT")).toBe(false);
});

test("request toolbar status and description update the saved request and sidebar", async () => {
  const app = await launch();
  await app.waitFor("id:request-status");
  await app.press("id:request-status");
  await app.press("id:request-status-manage");
  await app.waitFor("id:request-status-panel");
  const panel = app.layout("id:share-window-frame")!;
  const add = app.layout("id:new-interface-status")!;
  const close = app.layout("id:request-status-panel >> label:关闭")!;
  expect(panel.x + panel.width).toBe(1188 - 12);
  expect(panel.y + panel.height).toBe(848 - 12);
  expect(add.y).toBeLessThan(panel.y + 48);
  expect(close.y).toBeGreaterThanOrEqual(panel.y + panel.height - 48);
  await app.press("id:new-interface-status");
  await app.waitFor("id:interface-status-name");
  await app.press("id:request-status-panel >> label:关闭");
  await app.waitFor("id:request-status-panel", { state: "gone" });
  await app.press("id:request-status");
  await app.press("id:request-status-manage");
  await app.waitFor("id:request-status-panel");
  await app.keyboard.press("Escape");
  await app.waitFor("id:request-status-panel", { state: "gone" });
  await app.press("id:request-status");
  await app.press("id:request-status-ready");
  await app.waitFor("id:request-status >> text:已完成");
  expect(app.accessibility("id:tree-request-first")?.description).toBe("已完成");
  await app.press("id:request-description");
  await app.waitFor("id:request-description-input");
  await app.type("id:request-description-input", "## 用户接口");
  await app.waitFor("id:design-markdown-preview >> text:用户接口");
  await app.keyboard.press("Escape");
  await app.waitFor("id:request-description-panel", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const body = app.requests().filter((call) => call.method === "PUT").at(-1)!.body!;
  expect(JSON.parse(body).requests[0].statusId).toBe("ready");
  expect(JSON.parse(body).requests[0].description).toBe("## 用户接口");
});

test("interface status remains accessible with a compact request toolbar", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 652,
    height: 652,
    platform: "windows",
    network: server(),
  });
  await app.waitFor("id:compact-request-toolbar");
  const status = app.layout("id:request-status")!;
  expect(status.x + status.width).toBeLessThan(652);
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.waitFor("id:compact-request-mode >> text:设计");
  await app.press("id:compact-request-actions");
  await app.press("id:request-description");
  await app.waitFor("id:request-description-panel");
  await app.keyboard.press("Escape");
  await app.waitFor("id:request-description-panel", { state: "gone" });
  await app.press("id:request-status");
  await app.press("id:request-status-manage");
  await app.waitFor("id:request-status-panel");
});

test("interface status edits preserve the assigned id and validate the color", async () => {
  const initial = fixtureProject();
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...initial.requests[0], statusId: "audit" }],
      settings: { ...initial.settings, statuses: [
        { id: "default", name: "开发中", color: "#3858df", isDefault: true },
        { id: "audit", name: "开发中", color: "#e87b28" },
      ] },
    }),
  });
  await app.waitFor("id:request-status");
  await app.press("id:request-status");
  await app.waitFor("id:request-status-audit >> text:#e87b28");
  await app.press("id:request-status-manage");
  await app.press("id:edit-interface-status-audit");
  await app.clear("id:interface-status-color");
  await app.type("id:interface-status-color", "#zzzzzz");
  await app.press("id:interface-status-save");
  await app.waitFor("text:请输入 HEX 颜色，例如 #7354cc 或 #7354cc80");
  expect(app.requests().filter((call) => call.method === "PUT")).toHaveLength(0);
  await app.press("id:interface-status-palette");
  await app.press("id:interface-status-swatch-7354cc");
  await app.clear("id:interface-status-name");
  await app.type("id:interface-status-name", "Audit QA");
  await app.press("id:interface-status-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((call) => call.method === "PUT");
  expect(writes).toHaveLength(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.settings.statuses[1]).toEqual({ id: "audit", name: "Audit QA", color: "#7354cc" });
  expect(saved.requests[0].statusId).toBe("audit");
  await app.press("id:edit-interface-status-audit");
  await app.clear("id:interface-status-color");
  await app.type("id:interface-status-color", "#6032b169");
  await app.press("id:interface-status-save");
  await app.waitFor("text:项目设置已保存");
  const translucent = JSON.parse(app.requests().filter((call) => call.method === "PUT").at(-1)!.body!);
  expect(translucent.settings.statuses[1].color).toBe("#6032b169");
  expect(translucent.requests[0].statusId).toBe("audit");
});

test("request comparison searches both versions of a multiline body", async () => {
  const path = origin + "/api/projects/demo/definition-history";
  const version = { id: "original", version: 1, current: false };
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows", width: 1188, height: 848,
    network: {
      ...server(),
      ["GET " + path + "?requestId=first&limit=100"]: {
        body: {
          configRevision: 1, lineageId: "lineage", versions: [version], total: 1,
          current: { id: "current", version: 2, current: true },
        },
      },
      ["GET " + path + "/version?requestId=first&historyId=original&lineageId=lineage"]: {
        body: { ...version, definition: { ...request, body: '{"id": 0}' } },
      },
      ["GET " + path + "/version?requestId=first&historyId=current&lineageId=lineage"]: {
        body: { definition: request },
      },
    },
  });
  await app.waitFor("id:request-versions");
  await app.press("id:request-versions");
  await app.waitFor("label:查看版本 v1");
  await app.press("label:查看版本 v1");
  await app.waitFor("label:接口版本定义");
  await app.press("id:request-version-compare");
  const prefix = "id:request-version-diff-body";
  await app.waitFor(prefix + "-search");
  await app.type(prefix + "-search", '"id"');
  expect(app.texts()).toContain("旧版 1/2");
  await app.submit(prefix + "-search");
  expect(app.texts()).toContain("新版 2/2");
});

test("request version drawer compares saved snapshots, tags a version, and restores its definition", async () => {
  const initial = fixtureProject({ configRevision: 2, _diskFingerprint: "2" });
  let project: any = initial;
  let tag = "";
  const old = { ...request, name: "原接口名称" };
  const historyPath = origin + "/api/projects/demo/definition-history";
  const version = { id: "original", version: 1, createdAt: "2026-01-01T00:00:00Z", current: false };
  const another = { ...version, id: "another", version: 2 };
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 1188,
    height: 848,
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo"]: () => ({ body: project }),
      ["GET " + historyPath + "?requestId=first&limit=100"]: () => ({
        body: {
          configRevision: project.configRevision,
          lineageId: "lineage",
          current: { id: "current", version: project.configRevision + 1, current: true, tag: "" },
          versions: [another, { ...version, tag }],
          total: 2,
        },
      }),
      ["GET " + historyPath + "/version?requestId=first&historyId=original&lineageId=lineage"]: {
        body: { definition: old, ...version },
      },
      ["GET " + historyPath + "/version?requestId=first&historyId=current&lineageId=lineage"]: {
        body: { definition: request },
      },
      ["GET " + historyPath + "/version?requestId=first&historyId=another&lineageId=lineage"]: {
        body: { definition: Object.fromEntries(Object.entries(old).reverse()), ...another },
      },
      ["POST " + historyPath]: (req: StubRequest) => {
        const change = JSON.parse(req.body!);
        const revision = project.configRevision + 1;
        if (change.kind === "tag") tag = change.tag;
        project = {
          ...project,
          requests: change.kind === "restore" ? [old] : [request],
          revision,
          configRevision: revision,
          _diskFingerprint: String(revision),
        };
        return { body: { ...change, projectId: "demo", revision, configRevision: revision } };
      },
    },
  });
  await app.waitFor("id:request-versions");
  await app.press("id:request-versions");
  await app.waitFor("label:查看版本 v1");
  await app.press("label:查看版本 v1");
  await app.waitFor("label:接口版本定义");
  await app.press("id:request-version-compare");
  const changes = "id:request-version-changes";
  await app.waitFor(changes + " >> text:/原接口名称/");
  await app.waitFor(changes + " >> text:/创建用户/");
  expect(app.shows(changes + " >> text:请求URL")).toBe(false);
  await app.setViewport(520, 436);
  expect(app.layout("id:request-version-compare-from")?.clipped).toBe(false);
  expect(app.layout("id:request-version-compare-with")?.clipped).toBe(false);
  await app.press("id:request-version-compare-with");
  await app.press("role:option[v2]");
  await app.waitFor("text:两个版本的接口定义相同");
  expect(app.requests().some((call) => call.method === "POST")).toBe(false);
  await app.press("id:request-version-comparison >> label:关闭");
  await app.waitFor("id:request-version-comparison", { state: "gone" });
  await app.waitFor("label:接口版本定义");
  await app.setViewport(1188, 848);
  await app.press("text:返回列表");
  await app.press("id:request-version-tag-original");
  await app.type("id:request-version-tag", "baseline");
  await app.press("text:保存 Tag");
  await app.waitFor("text:baseline");
  await app.press("text:Tag 版本");
  expect(app.shows("label:查看版本 v1")).toBe(true);
  await app.press("label:查看版本 v1");
  await app.waitFor("label:接口版本定义");
  await app.press("text:恢复此版本");
  await chooseConfirmAction(app, "restore");
  await app.waitFor("text:已恢复接口版本");
  await app.keyboard.press("Escape");
  await app.waitFor("id:request-versions-panel", { state: "gone" });
  expect(app.value("id:request-name")).toBe(old.name);
  expect(app.requests().filter((call) => call.url === historyPath && call.method === "POST")
    .map((call) => JSON.parse(call.body!).kind)).toEqual(["tag", "restore"]);
});

test("request method colors agree across the tree, tab and picker in both themes", async () => {
  const app = await launch();
  await app.waitFor("id:method");
  const ink = (id: string, text: string) => app.spanStyle("id:" + id + " >> text:" + text).color;
  const checkMethod = (method: string) => {
    const color = ink("method", method);
    expect(ink("http-tab-first", method)).toBe(color);
    expect(ink("tree-badge-http/first", method)).toBe(color);
    return color;
  };
  const post = checkMethod("POST");
  await app.press("id:method");
  await app.press("role:option[GET]");
  await app.waitFor("id:method >> text:GET");
  const get = checkMethod("GET");
  expect(get).not.toBe(post);
  await app.press("id:theme");
  await app.waitUntil(() => ink("method", "GET") !== get);
  checkMethod("GET");
});

test("choosing an extended native HTTP method changes the outgoing request", async () => {
  const app = await launch();
  await app.waitFor("id:method");
  const trigger = app.layout("id:method")!;
  await app.press("id:method");
  await app.waitFor("role:option[POST]");
  const option = app.layout("role:option[POST]")!;
  const popupInset = 1 + 4; // Popup border and padding.
  expect(option.x - trigger.x).toBe(popupInset);
  expect(option.width).toBeLessThan(trigger.width);
  expect(option.width).toBeGreaterThanOrEqual(94);
  expect(option.y - (trigger.y + trigger.height)).toBe(8 + popupInset);
  expect(app.accessibility("role:combobox[HTTP 方法]")?.expanded).toBe(true);
  expect(app.layout("role:option[GET]")!.y).toBeGreaterThan(option.y);
  await app.hover("role:option[DELETE]");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  expect(app.accessibility("role:combobox[HTTP 方法]")?.expanded).toBe(false);
  await app.press("id:send");
  await app.waitFor("text:200");
  const submitted = app.requests().find((r) => r.url.endsWith("/execute"));
  expect(JSON.parse(submitted!.body!).request.method).toBe("COPY");
  await app.setColorScheme("dark");
  await app.press("id:method");
  await app.keyboard.press("End");
  await app.waitFor("role:option[VIEW]");
  await app.keyboard.press("ArrowUp");
  await app.keyboard.press("Enter");
  await app.waitFor("id:method >> text:PROPFIND");
  expect(app.shows("id:http-tab-first >> text:PROPFIND")).toBe(true);
  expect(app.shows("id:tree-badge-http/first >> text:PROPFIND")).toBe(true);
  expect(app.layout("id:method >> text:PROPFIND")?.clipped).toBe(false);
});

test("the project switcher opens within the viewport, filters and returns focus on Escape", async () => {
  const app = await launch();
  await app.waitFor("id:project-search-trigger");
  const trigger = app.layout("id:project-search-trigger")!;
  await app.press("id:project-search-trigger");
  await app.waitFor("id:project-name-search");
  const panel = app.layout("id:project-search-popup")!;
  expect(Math.abs(panel.x - Math.min(trigger.x, 1188 - 344 - 12))).toBeLessThan(
    1,
  );
  expect(panel.width).toBe(344);
  expect(panel.y - (trigger.y + trigger.height)).toBe(6);
  expect(app.accessibility("id:project-search-trigger")?.expanded).toBe(true);
  await app.setViewport(640, 680);
  await app.waitUntil(() => {
    const button = app.layout("id:project-search-trigger")!;
    const popup = app.layout("id:project-search-popup")!;
    const expectedX = Math.min(Math.max(12, button.x), 640 - 344 - 12);
    return Math.abs(expectedX - popup.x) < 1 && popup.width === 344;
  });
  const currentProjectLabels = app.count("text:默认项目");
  await app.hover("id:project-picker-row-demo");
  await app.wait(800);
  expect(app.count("text:默认项目")).toBe(currentProjectLabels);
  await app.type("id:project-name-search", "missing");
  await app.waitFor("id:project-search-empty");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-search-popup", { state: "gone" });
  expect(app.accessibility("id:project-search-trigger")?.expanded).toBe(false);
  expect(app.shows("id:url")).toBe(true);
});

test("the project switcher identifies same-name projects and filters by description or ID", async () => {
  const name = "Audit Workspace";
  const north = { id: "auditabc-north", name, description: "North\nworkspace" };
  const south = { id: "auditabc-south", name, description: "South workspace" };
  const app = await open("./workbench-fixture.tsx", {
    width: 640,
    height: 680,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/projects"]: {
        body: [{ id: "demo", name: "默认项目" }, north, south],
      },
      ["GET " + origin + "/api/projects/" + north.id]: {
        body: fixtureProject(north),
      },
    },
  });
  await app.waitFor("id:project-search-trigger");
  await app.press("id:project-search-trigger");
  const search = "id:project-name-search";
  const northRow = "id:project-picker-row-" + north.id;
  const southRow = "id:project-picker-row-" + south.id;
  await app.type(search, name);
  await app.waitFor(`${northRow} >> text:North workspace`);
  const northBox = app.layout(northRow)!;
  const southBox = app.layout(southRow)!;
  expect(southBox.y - (northBox.y + northBox.height)).toBe(sidebarRowGap);
  expect(app.accessibility(northRow)?.description).toBe(`North workspace · ID ${north.id}`);
  expect(app.shows(`${southRow} >> text:ID ${south.id}`)).toBe(true);

  await app.clear(search);
  await app.type(search, south.id);
  await app.waitFor(northRow, { state: "gone" });
  expect(app.shows(southRow)).toBe(true);

  await app.clear(search);
  await app.type(search, "North workspace");
  await app.waitFor(southRow, { state: "gone" });
  await app.press(northRow);
  await app.waitFor("id:project-search-popup", { state: "gone" });
  expect(app.requests().some(({ url }) => url.endsWith(`/projects/${north.id}`))).toBe(true);
});

test("the text import dialog keeps invalid input and opens unsent HTTP drafts over an active protocol", async () => {
  const sampleUrl = origin + "/audit-curl";
  const command = "curl --request POST " + sampleUrl + " \\" + "\n  --data audit";
  const app = await open("./workbench-fixture.tsx", {
    width: 430,
    height: 690,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/curl-draft"]: (req: StubRequest) =>
        JSON.parse(req.body!).document === command
          ? { body: { name: "导入样例", method: "POST", url: sampleUrl } }
          : { status: 400, body: { error: "无效的 cURL 命令" } },
    },
  });
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:WebSocket");
  await app.waitFor("id:ws-message-text");
  await app.press("id:add-request");
  await app.press("text:cURL导入");
  await app.waitFor("id:text-import-content");
  const importFrame = app.layout("id:project-form-frame")!;
  const importButton = app.layout("id:project-form-submit")!;
  expect(app.accessibility("id:project-form-submit")?.disabled).toBe(true);
  await app.type("id:text-import-content", "curl --unknown-option");
  await app.press("id:project-form-submit");
  await app.waitFor("text:无效的 cURL 命令");
  expect(app.value("id:text-import-content")).toBe("curl --unknown-option");
  expect(app.layout("id:project-form-frame")?.y).toBe(importFrame.y);
  expect(app.layout("id:project-form-submit")?.y).toBe(importButton.y);
  await app.clear("id:text-import-content");
  await app.type("id:text-import-content", command);
  await app.press("id:project-form-submit");
  await app.waitFor("id:text-import-content", { state: "gone" });
  await app.waitFor("text:导入样例");
  expect(app.value("id:url")).toBe(sampleUrl);
  await app.press("id:add-request");
  await app.press("text:粘贴接口/文本");
  await app.type("id:text-import-content", "audit unsupported text");
  await app.press("id:project-form-submit");
  await app.waitFor("text:请输入 cURL、HTTP URL 或单个接口的 JSON");
  expect(app.value("id:text-import-content")).toBe("audit unsupported text");
  await app.clear("id:text-import-content");
  await app.type("id:text-import-content", origin + "/audit-url");
  await app.press("id:project-form-submit");
  await app.waitFor("id:text-import-content", { state: "gone" });
  expect(app.value("id:url")).toBe(origin + "/audit-url");
  expect(
    app.requests().some((req) => req.url.endsWith("/execute") || req.method === "PUT"),
  ).toBe(false);
});

test("configuration grid stages status codes and keeps leading zeroes", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statusCodes");
  await app.type("id:status-code-0", "071");
  await app.type("id:status-description-0", "已校验");
  await app.waitFor("id:status-code-1");
  await app.press("id:settings-nav-basic");
  await app.press("id:settings-nav-statusCodes");
  expect(app.value("id:status-code-0")).toBe("071");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.press("id:save-status-codes");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!);
  expect(saved.settings.statusCodes).toEqual([{code:"071",label:"已校验",httpHint:false}]);
});

test("configuration grid filters the runtime Mock catalog without changing the project", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-mockFieldRules");
  await app.press("text:内置规则");
  await app.waitFor("text:@image('100x100')");
  await app.press("id:mock-page-3");
  await app.waitFor("text:@email('gmail.com')");
  await app.type("label:搜索匹配规则", "avatar");
  await app.waitFor("text:@image('100x100')");
  expect(app.shows("text:@email('gmail.com')")).toBe(false);
  expect(app.shows("id:new-mockFieldRules")).toBe(false);
  await app.press("text:自定义规则");
  await app.waitFor("id:new-mockFieldRules");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("configuration grid saves the same Mock policy as the request editor", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-mock");
  await app.press("label:Mock 地址中显示接口 ID");
  await app.press("label:响应示例值优先");
  await app.press("label:跟随期望状态码");
  await app.press("id:save-project-settings");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!);
  expect(saved.settings.mockWorkspace).toEqual({engine:"mockjs",includeId:false,priority:"example",status:"expected"});
});

test("the status code batch preview matches the input and keeps invalid or cancelled drafts off disk", async () => {
  const app = await launch();
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("label:状态码字典");
  await app.press("id:bulk-status-codes");
  await app.waitFor("id:bulk-status-source");
  await app.type("id:bulk-status-source", "001: 保留前缀\n200: 请求成功");
  await app.waitFor("id:bulk-status-preview >> text:/^001$/");
  expect(app.shows("id:bulk-status-preview >> text:请求成功")).toBe(true);
  await app.clear("id:bulk-status-source");
  await app.type("id:bulk-status-source", "001: 第一条\n001: 重复");
  await app.waitFor("id:bulk-status-error");
  expect(app.accessibility("id:project-form-submit")?.disabled).toBe(true);
  expect(app.shows("id:bulk-status-preview >> text:/^001$/")).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitFor("id:bulk-status-source", { state: "gone" });
  expect(app.requests().some((req) => req.method === "PUT")).toBe(false);
});

test("request split buttons open their options below the control", async () => {
  const app = await launch();
  for (const [id, title, action] of [
    ["send", "发送选项", "生成 cURL"],
    ["save", "保存选项", "保存整个项目"],
  ]) {
    const trigger = "label:" + title;
    const divider = app.layout("id:request-" + id + "-divider")!;
    const item = "role:menuitem[" + action + "]";
    await app.press(trigger);
    await app.waitFor(item);
    const main = app.layout("id:" + id)!;
    const arrow = app.layout(trigger)!;
    const option = app.layout(item)!;
    expect(divider.width).toBe(1);
    expect(divider.height).toBe(22);
    expect(divider.x).toBe(arrow.x - 1);
    expect(divider.y).toBeGreaterThan(main.y);
    expect(divider.y + divider.height).toBeLessThan(main.y + main.height);
    expect(main.y + main.height).toBeLessThan(option.y);
    expect(arrow.x + arrow.width - option.x - option.width).toBe(5);
    expect(option.width).toBeGreaterThanOrEqual(140);
    expect(option.clipped).toBe(false);
    expect(app.accessibility(trigger)?.expanded).toBe(true);
    await app.hover(item);
    await app.waitFor("id:dropdown-highlight");
    await app.keyboard.press(id === "send" ? "ArrowDown" : "ArrowUp");
    expect(app.count("id:dropdown-highlight")).toBe(1);
    await app.keyboard.press("Escape");
    await app.waitFor(item, { state: "gone" });
    expect(app.accessibility(trigger)?.expanded).toBe(false);
  }
});

test("request Save marks pending edits without changing its surface color", async () => {
  const app = await launch();
  await app.waitFor("id:save");
  const surface = "id:request-save-action";
  const pending = "id:request-save-pending";
  const divider = "id:request-save-divider";
  const neutral = app.viewStyle(surface)?.backgroundColor;
  const neutralDivider = app.viewStyle(divider)?.backgroundColor;
  expect(neutral).toBe("#ffffffff");
  expect(app.shows(pending)).toBe(false);

  await app.clear("id:url");
  await app.type("id:url", "http://127.0.0.1:4318/changed");
  await app.waitFor(pending);
  expect(app.viewStyle(surface)?.backgroundColor).toBe(neutral);
  expect(app.viewStyle(divider)?.backgroundColor).not.toBe(neutralDivider);
  await app.press("id:save");
  await app.waitFor(pending, { state: "gone" });
  expect(app.viewStyle(surface)?.backgroundColor).toBe(neutral);
  expect(app.viewStyle(divider)?.backgroundColor).toBe(neutralDivider);
});

test("the plan picker opens its search underneath the trigger", async () => {
  const app = await launch();
  await app.press("id:top-plans");
  await app.press("id:plan-new");
  await app.press("id:plan-picker");
  const search = "label:搜索计划接口";
  await app.waitFor(search);
  const trigger = app.layout("id:plan-picker")!;
  const field = app.layout(search)!;
  expect(field.x - trigger.x).toBe(7);
  expect(trigger.width - field.width).toBe(14);
  expect(field.y).toBeGreaterThan(trigger.y + trigger.height);
  await app.keyboard.press("Escape");
  await app.waitFor(search, { state: "gone" });
  await app.setViewport(714, 766);
  await app.press("id:plan-save");
  const error = "text:计划名称不能为空";
  await app.waitFor(error);
  expect(Math.abs(app.layout("id:plan-save")!.y - app.layout(error)!.y)).toBeLessThan(66);
  await app.press("id:plan-tab-runs");
  await app.waitFor(error, { state: "gone" });
  await app.press("id:plan-tab-plans");
  await app.type("id:plan-name", "Audit single request");
  await app.waitFor(error, { state: "gone" });
  await app.press("id:plan-picker");
  await app.waitFor(search);
  expect(app.layout(search)!.width).toBeGreaterThan(220);
  await app.press("label:选择接口 创建用户");
  await app.press("text:添加接口");
  const remove = "label:移除步骤 1";
  await app.waitFor(remove);
  const action = app.layout(remove)!;
  expect(action.x + action.width).toBeLessThan(714);
});

test("hover reveals folder actions and the API creation menu is anchored to the plus button", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  const addInFolder = "label:在 示例接口 中新建";
  expect(app.shows(addInFolder)).toBe(false);
  await app.hover("text:示例接口");
  expect(app.viewStyle(addInFolder)?.effectiveOpacity).toBe(1);
  await app.hover("id:add-request");
  expect(app.shows(addInFolder)).toBe(false);
  await app.press("id:add-request");
  await app.waitFor("id:new-request");
  const trigger = app.layout("id:add-request")!;
  await app.waitUntil(() => {
    const panel = app.layout("id:api-create-menu");
    return panel?.y === trigger.y + trigger.height + 12;
  });
  const panel = app.layout("id:api-create-menu")!;
  expect(panel.width).toBe(446);
  expect(panel.x + panel.width / 2).toBe(trigger.x + trigger.width / 2);
  expect(app.shows("text:Socket.IO")).toBe(true);
  await app.keyboard.press("Escape");
  await app.waitFor("id:api-create-menu", { state: "gone" });
  await app.press("id:sidebar-new");
  const sidebar = app.layout("id:workspace-tree-sidebar")!;
  await app.waitUntil(
    () => app.layout("id:api-create-menu")?.x === sidebar.x + sidebar.width - 3,
  );
  expect(app.layout("id:api-create-menu")!.y).toBeLessThan(100);
  await app.keyboard.press("Escape");
  await app.hover("text:示例接口");
  await app.press(addInFolder);
  const folderButton = app.layout(addInFolder)!;
  await app.waitUntil(() => app.layout("id:api-create-menu")?.y === folderButton.y - 6);
  await app.keyboard.press("Escape");
  await app.press("id:add-request");
  await app.press("id:new-request");
  await app.waitFor("id:url");
  expect(app.shows("id:api-create-menu")).toBe(false);
});

test("folder labels open native tabs while the independent disclosure control only toggles descendants", async () => {
  const app = await launch();
  await app.waitFor("id:send");
  await app.press("label:折叠或展开目录 示例接口");
  expect(app.shows("id:directory-heading")).toBe(false);
  await app.press("label:示例接口");
  await app.waitFor("id:directory-heading");
  await app.press("id:directory-settings-tab");
  await app.type("label:目录 Markdown 正文", "## 原生目录说明");
  await app.press("id:directory-description-preview");
  await app.waitFor("text:/原生目录说明/");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  );
  expect(saved.settings.folderDescriptions["示例接口"]).toBe("## 原生目录说明");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-request-first");
  await app.waitFor("id:send");
  await app.press("id:folder-tab-示例接口");
  await app.press("label:关闭 示例接口");
  await app.waitFor("id:send");
  expect(app.shows("id:folder-tab-示例接口")).toBe(false);
});

test("switching themes and opening settings at compact width keeps the workspace navigable", async () => {
  const app = await launch(920, 680);
  await app.waitFor("id:theme");
  await app.press("id:theme");
  await app.press("id:page-settings");
  await app.waitFor("id:project-basic-heading");
  expect(app.layout("id:project-basic-heading")!.hidden).toBe(false);
  await app.press("id:page-apis");
  await app.waitFor("id:url");
  expect(app.layout("id:send")!.clipped).toBe(false);
});

test("the minimum desktop viewport keeps sidebar controls and primary actions in bounds", async () => {
  const minimum = config.window.minSize;
  const app = await open("./workbench-fixture.tsx", {
    width: 1440,
    height: 960,
    platform: "windows",
    reducedMotion: true,
    storage: {
      "native.preferences": JSON.stringify({
        "api-sidebar-width": "370",
        "appearance-font-scale": "120",
        "workbench-language": "en",
      }),
    },
    network: server(),
  });
  const bounds = (id: string) => app.layout("id:" + id)!;
  const fits = (id: string) => {
    const box = bounds(id);
    return !!box && !box.clipped && box.width > 0 && box.height > 0 &&
      box.x >= 0 && box.y >= 0 && box.x + box.width <= minimum.width &&
      box.y + box.height <= minimum.height;
  };
  await app.waitFor("id:send");
  await app.waitUntil(() => bounds("workspace-tree-sidebar").width === 370);
  await app.press("id:add-request");
  await app.waitFor("id:api-create-menu");
  await app.setViewport(minimum.width, minimum.height);
  await app.waitUntil(() => fits("api-create-menu"));
  await app.keyboard.press("Escape");
  for (const id of ["page-trash", "tree-search", "tree-type", "add-request",
    "open-all-interfaces", "sidebar-refresh", "locate-request", "sidebar-expand",
    "url-viewport", "send", "save", "response-layout"]) {
    expect(fits(id)).toBe(true);
  }
  expect(bounds("url").width).toBeGreaterThanOrEqual(bounds("url-viewport").width);
  const sidebar = bounds("workspace-tree-sidebar");
  expect(bounds("tree-search").width).toBeGreaterThan(50);
  expect(bounds("sidebar-expand").x + bounds("sidebar-expand").width)
    .toBeLessThanOrEqual(sidebar.x + sidebar.width);
  expect(sidebar.width).toBeLessThan(370);
  await app.press("id:param-body");
  await app.waitUntil(() => fits("body-code") && bounds("body-code").height >= 34);
  expect(fits("compact-body-family")).toBe(true);
  expect(fits("raw-helper-toggle")).toBe(true);
  expect(fits("response-实时响应")).toBe(true);
  await app.press("id:raw-helper-toggle");
  await app.waitUntil(() => fits("raw-helper-panel") && bounds("raw-helper-panel").height >= 120);
  await app.keyboard.press("Escape");
  await app.waitFor("id:raw-helper-panel", { state: "gone" });
  await app.press("id:send");
  await app.waitUntil(() => fits("response-code") && bounds("response-code").height >= 30);
  expect(fits("response-capture")).toBe(true);
  expect(fits("response-inspection")).toBe(true);
  expect(bounds("response-inspection").y).toBe(bounds("response-capture").y);
  await app.press("id:request-response-divider");
  await app.keyboard.press("Home");
  expect(bounds("body-code").height).toBeGreaterThanOrEqual(24);
  await app.keyboard.press("End");
  expect(bounds("response-code").height).toBeGreaterThanOrEqual(24);

  await app.press("id:page-settings");
  await app.waitFor("id:settings-navigation");
  expect(fits("project-basic-heading")).toBe(true);
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.waitFor("id:dictionary-add");
  expect(fits("dictionary-add")).toBe(true);
  await app.press("id:top-plans");
  await app.waitFor("id:plan-new");
  expect(fits("plan-new")).toBe(true);
  await app.press("id:appearance-settings");
  await app.waitFor("id:appearance-close");
  expect(fits("appearance-close")).toBe(true);
  await app.press("id:appearance-close");
  await app.waitFor("id:appearance-dialog", { state: "gone" });
  await app.press("id:page-apis");
  for (const [protocol, action] of [
    ["Event Stream Request", "sse-save"],
    ["WebSocket", "ws-save"],
    ["Socket.IO", "socketio-save"],
    ["gRPC", "protocol-save"],
    ["TCP客户端", "wire-new-method"],
  ]) {
    await app.press("id:add-request");
    await app.press("id:api-create-menu >> label:" + protocol);
    if (protocol === "gRPC") {
      await app.waitFor("id:grpc-create-target");
      expect(fits("grpc-create-target")).toBe(true);
      await app.press("id:project-form-submit");
      await app.press("id:grpc-manual");
    }
    await app.waitFor("id:" + action);
    expect(fits(action)).toBe(true);
    expect(fits("protocol-url")).toBe(true);
  }
  await app.setViewport(1440, 960);
  await app.waitUntil(() => bounds("workspace-tree-sidebar").width === 370);
});

test("global animation effects show the system status and restore the default", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1100,
    height: 780,
    platform: "windows",
    reducedMotion: true,
    network: server(),
  });
  const systemHint =
    "text:在 Windows 的「设置 → 辅助功能 → 视觉效果」中开启动画效果。";
  const storedMotion = () =>
    JSON.parse(app.storage()["native.preferences"] || "{}")["appearance-tab-motion"];
  await app.press("id:appearance-settings");
  await app.waitFor("id:settings-motion >> text:跟随系统");
  await app.waitFor(systemHint);
  await app.press("id:settings-motion");
  await app.press("text:关闭动画");
  await app.waitFor("id:settings-motion >> text:关闭动画");
  await app.waitFor(systemHint, { state: "gone" });
  await app.waitUntil(() => storedMotion() === "off");
  await app.press("label:恢复默认设置");
  await app.waitFor("id:settings-motion >> text:跟随系统");
  await app.waitFor(systemHint);
  await app.waitUntil(() => storedMotion() === undefined);
});

test("compact global settings and response tabs remain usable at maximum font scale", async () => {
  const app = await open("./workbench-fixture.tsx", { width: 520, height: 420, platform: "linux", clock: {}, network: server() });
  await app.press("id:appearance-settings");
  await app.waitFor("id:settings-category");
  await app.press("label:增大字体");
  await app.waitFor("text:110%");
  await app.press("label:增大字体");
  await app.waitFor("text:120%");
  expect(app.layout("id:appearance-close")!.clipped).toBe(false);
  await app.press("id:settings-category");
  await app.press("text:版本信息");
  await app.waitFor("id:settings-category >> text:版本信息");
  await app.press("id:appearance-close");
  await app.waitFor("id:appearance-dialog", { state: "gone" });
  await app.waitFor("text:发送请求后查看响应");
  const responseTab = app.layout("id:response-实时响应")!;
  const responseEmpty = app.layout("id:http-response-empty")!;
  expect(responseEmpty.height).toBeGreaterThanOrEqual(18);
  expect(responseEmpty.y).toBeGreaterThanOrEqual(responseTab.y + responseTab.height);
  expect(app.shows("id:http-response-empty-art")).toBe(false);
  expect(app.layout("id:response-layout")!.clipped).toBe(false);
  await app.press("id:param-overflow");
  await app.press("id:param-more-before");
  await app.wait(100);
  await app.waitFor("id:param-before");
  expect(app.layout("id:param-before")!.clipped).toBe(false);
  await app.waitUntil(() => app.accessibility("id:param-before")?.selected === true);
  await app.wait(50);
  await app.keyboard.press("Home");
  await app.wait(100);
  await app.waitUntil(() => app.accessibility("id:param-headers")?.selected === true);
  expect(app.accessibility("id:param-headers")?.selected).toBe(true);
  expect(app.layout("id:param-headers")!.clipped).toBe(false);
  await app.press("id:param-overflow");
  await app.press("id:param-more-before");
  await app.wait(100);
  await app.waitUntil(() => app.accessibility("id:param-before")?.selected === true);
  await app.wait(50);
  await app.keyboard.press("End");
  await app.waitUntil(() => app.accessibility("id:param-after")?.selected === true);
  await app.wait(50);
  await app.keyboard.press("Home");
  await app.wait(100);
  await app.waitUntil(() => app.accessibility("id:param-headers")?.selected === true);
  await app.press("id:appearance-settings");
  await app.waitFor("text:120%");
  await app.press("text:恢复默认设置");
  await app.waitFor("text:100%");
});

test("global settings check public releases on demand and handle unavailable versions", async () => {
  const path = origin + "/api/workbench/updates";
  const replies = [
    { body: { version: "0.1.12" } },
    { body: { version: "0.1.1" } },
    { body: { version: null } },
    { status: 502, body: { error: "offline" } },
  ];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: { ...server(), ["GET " + path]: () => replies.shift()! },
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-version");
  await app.waitFor("id:check-updates");
  expect(app.requests().some((r) => r.url === path)).toBe(false);
  for (const message of ["发现新版本 0.1.12", "已是最新版本", "未找到公开发布的版本", "无法检查更新，请稍后重试"]) {
    await app.press("id:check-updates");
    await app.waitFor("text:" + message);
  }
  await app.press("id:notify-updates");
  expect(app.accessibility("id:notify-updates")?.checked).toBe("true");
  await app.press("label:恢复默认设置");
  expect(app.accessibility("id:notify-updates")?.checked).toBe("false");
});

test("global settings open clones in the background and apply XML to new requests", async () => {
  const app = await launch();
  await app.waitFor("id:duplicate");
  await app.press("id:duplicate");
  expect(app.value("id:request-name")).toBe("创建用户");
  await app.waitFor("label:创建用户 副本");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-extension");
  await app.press("label:新建接口默认请求方式");
  await app.press("role:option[application/xml]");
  await app.press("id:appearance-close");
  await app.press("id:add-request");
  await app.press("text:HTTP");
  await app.type("id:url", origin + "/xml");
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = JSON.parse(app.requests().find((r) => r.url.endsWith("/execute"))!.body!).request;
  expect(sent.bodyType).toBe("raw");
  expect(sent.headers[0].value).toBe("application/xml");
});

test("toolbar preferences change only new HTTP requests and Escape restores the draft and keyboard focus", async () => {
  const app = await launch();
  await app.waitFor("id:appearance-settings");
  expect(app.shows("id:workspace-footer >> label:精简模式")).toBe(true);
  expect(app.shows("id:workspace-footer >> id:appearance-settings")).toBe(true);
  await app.press("id:appearance-settings");
  await app.waitFor("id:appearance-content");
  const frame = app.layout("id:appearance-frame")!;
  expect([frame.x, frame.y]).toEqual([155, 125]);
  await app.press("label:增大字体");
  await app.waitFor("text:110%");
  await app.press("id:settings-tab-send");
  await app.clear("id:settings-timeout");
  await app.type("id:settings-timeout", "10");
  await app.keyboard.press("Enter");
  await app.waitFor("text:请输入 100 至 60000 毫秒的整数");
  await app.clear("id:settings-timeout");
  await app.type("id:settings-timeout", "3456");
  await app.keyboard.press("Enter");
  await app.waitFor("text:已应用默认超时");
  await app.press("label:减少重定向次数");
  await app.press("label:减少重定向次数");
  await app.press("label:请求自动重定向");
  await app.press("id:settings-tab-after");
  await app.press("label:发送后切换到实时响应");
  await app.keyboard.press("Escape");
  await app.waitFor("id:body-code");
  await app.keyboard.press("Enter");
  await app.waitFor("id:appearance-content");
  await app.keyboard.press("Escape");
  await app.waitFor("id:appearance-dialog", { state: "gone" });
  await app.press("id:add-request");
  await app.press("text:HTTP");
  await app.type("id:url", origin + "/new");
  await app.press("id:response-响应头");
  await app.press("id:send");
  await app.waitFor("text:200");
  const called = JSON.parse(
    app.requests().find((r) => r.url.endsWith("/execute"))!.body!,
  ).request;
  expect(called.scriptDialect).toBe("apipost8");
  expect(called.useApipostScriptURL).toBe(true);
  expect(called.inheritSharedScripts === false).toBe(false);
  expect([called.method, called.timeout, called.redirect.maxHops]).toEqual([
    "POST",
    3456,
    3,
  ]);
  await app.press("id:save");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  );
  expect(saved.requests.find((r: any) => r.id === request.id).body).toBe(
    request.body,
  );
  expect(saved.requests.find((r: any) => r.id === request.id).timeout).toBe(
    undefined,
  );
});

test("appearance language keeps entered request names and content intact", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 570,
    height: 650,
    platform: "linux",
    network: server({ requests: [{ ...request, name: "设置" }] }),
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("label:语言");
  await app.press("text:English / EN");
  await app.waitFor(
    "text:Some advanced screens and messages are available in Chinese.",
  );
  await app.press("id:appearance-close");
  expect(app.shows("label:Settings")).toBe(true);
  expect(app.shows("text:设置")).toBe(true);
});

test("a manual response can fill the selected native example slot without changing the HTTP body", async () => {
  const app = await launch();
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-after");
  await app.press("label:将响应保存为示例");
  await app.press("text:自动保存到成功示例");
  await app.press("id:appearance-close");
  await app.press("id:send");
  await app.waitFor("text:200");
  await app.press("id:save");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  );
  expect(saved.requests[0].body).toBe(request.body);
  expect(saved.requests[0].examples[0].body).toBe('{"ok":true}');
  expect(saved.requests[0].examples[0].name).toBe("成功");
});

test("native proxy changes are scoped to the confirmed settings revision and never put the password in a project", async () => {
  const path = origin + "/api/workbench/network";
  const original = {
    revision: 3,
    proxy: {
      mode: "off",
      host: "",
      port: "",
      http: true,
      https: false,
      auth: false,
      user: "",
      hasPassword: false,
    },
    ca: { enabled: false, name: "" },
    clients: [],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + path]: { body: original },
      ["POST " + path]: (request: any) => {
        const input = JSON.parse(request.body);
        return {
          body: {
            ...original,
            revision: 4,
            proxy: {
              ...original.proxy,
              mode: input.mode,
              host: input.host,
              port: input.port,
              user: input.user,
              auth: input.auth,
              hasPassword: Boolean(input.password),
            },
          },
        };
      },
    },
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-proxy");
  await app.waitFor("label:代理模式");
  await app.press("id:proxy-custom");
  await app.type("label:代理服务器", "127.0.0.1");
  await app.type("label:端口", "8080");
  await app.press("label:身份验证");
  await app.type("label:用户名", "fixture");
  await app.type("label:密码", "temporary-example");
  await app.press("id:proxy-save");
  await app.waitFor("text:保存");
  expect(app.shows("text:已保存")).toBe(false);
  const change = JSON.parse(
    app.requests().find((r) => r.method === "POST" && r.url === path)!.body!,
  );
  expect([
    change.action,
    change.mode,
    change.host,
    change.revision,
    change.password,
  ]).toEqual(["proxy", "custom", "127.0.0.1", 3, "temporary-example"]);
  expect(app.value("label:密码")).toBe("");
  expect(app.requests().filter((r) => r.method === "PUT")).toHaveLength(0);
});

test("Windows proxy radios save system and direct modes", async () => {
  const path = origin + "/api/workbench/network";
  const settings = {
    revision: 0,
    proxy: { mode: "off", host: "", port: "", http: true, https: false },
    ca: { enabled: false, name: "" },
    clients: [],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "windows",
    network: {
      ...server(),
      ["GET " + path]: { body: settings },
      ["POST " + path]: (request: any) => {
        const input = JSON.parse(request.body);
        settings.revision++;
        settings.proxy.mode = input.mode;
        return { body: settings };
      },
    },
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-proxy");
  await app.waitFor("label:代理模式");
  expect(app.shows("text:使用环境变量代理")).toBe(false);
  for (const mode of ["system", "off"]) {
    await app.press("id:proxy-" + mode);
    await app.waitFor("id:proxy-auth", {state: mode === "system" ? "shown" : "gone"});
  }
  const writes = app
    .requests()
    .filter((request) => request.method === "POST" && request.url === path)
    .map((request) => JSON.parse(request.body!));
  expect(writes).toEqual([
    { action: "proxy", mode: "system", revision: 0 },
    { action: "proxy", mode: "off", revision: 1 },
  ]);
});

test("the wide body editor expands from its corner, closes on Escape and retains send and save shortcuts", async () => {
  const app = await launch();
  await app.waitFor("id:expand-body");
  const button = app.layout("id:expand-body")!;
  const editor = app.layout("id:body-code")!;
  const collapsedHeight = editor.height;
  expect([button.x, button.y, button.width, button.height]).toEqual([
    editor.x + editor.width - 34, editor.y + 1, 26, 24,
  ]);
  await app.press("id:theme");
  await app.press("id:expand-body");
  expect(app.layout("id:body-code")!.height).toBeGreaterThan(450);
  await app.keyboard.press("Escape");
  expect(app.layout("id:body-code")!.height).toBe(collapsedHeight);
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  await app.keyboard.press("mod+enter");
  await app.waitFor("text:200");
  expect(app.requests().filter((r) => r.url.endsWith("/execute")).length).toBe(
    1,
  );
});

test("a response can be copied into the native body editor and sent from the preserved draft", async () => {
  const app = await open("./workbench-fixture.tsx", { width: 1188, height: 848, platform: "linux", clock: {}, network: server() });
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("text:200");
  await app.press("label:复制响应正文");
  const body = app.clipboard();
  expect(JSON.parse(body!)).toEqual({ ok: true });
  await app.press("id:expand-body");
  await app.wait(100);
  await app.keyboard.press("mod+a");
  await app.keyboard.press("mod+v");
  await app.press("id:expand-body");
  await app.press("id:param-headers");
  await app.press("id:param-body");
  await app.press("id:send");
  await app.waitUntil(
    () => app.requests().filter((r) => r.url.endsWith("/execute")).length === 2,
  );
  const sent = app
    .requests()
    .filter((r) => r.url.endsWith("/execute"))
    .at(-1);
  expect(JSON.parse(sent!.body!).request.body).toBe(body);
});

test("Markdown documents created from the sidebar can be edited, previewed and saved without HTML rendering", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:Markdown");
  await app.waitFor("label:Markdown 正文");
  const snippet = '{"count":12}';
  const markdown = "# 原生文档\n\n工作区说明\n\n```json\n" + snippet + "\n```";
  await app.type("label:Markdown 正文", markdown);
  await app.press("text:预览");
  await app.waitFor("id:document-preview");
  expect(app.shows("text:原生文档")).toBe(true);
  expect(app.value("id:document-preview >> label:json")).toBe(snippet);
  await app.press("id:document-preview >> label:复制代码");
  expect(app.clipboard()).toBe(snippet);
  await app.press("id:workspace-document-save");
  await app.waitFor("text:已保存到本地");
  const put = app.requests().find((r) => r.method === "PUT")!;
  expect(JSON.parse(put.body!).documents[0].content).toBe(markdown);
});

test("before and after actions keep their own scripts, preserve waits and send only on request", async () => {
  const app = await launch();
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("text:＋ 添加操作项");
  await app.press("text:等待");
  await app.waitFor("id:wait-ms-0");
  expect(app.value("id:wait-ms-0")).toBe("1000");
  await app.press("text:＋ 添加操作项");
  await app.press("text:自定义脚本");
  await app.waitFor("label:前置脚本");
  await app.type("label:前置脚本", "// 本地预处理");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-wait");
  await app.clear("id:wait-ms-0");
  await app.type("id:wait-ms-0", "25");
  await app.press("text:＋ 添加操作项");
  await app.press("text:自定义脚本");
  await app.waitFor("label:展开脚本编辑器");
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", "// 响应备注");
  await app.press("label:应用到接口");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press("id:param-before");
  expect(app.value("label:前置脚本")).toBe("// 本地预处理");
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
  await app.press("id:send");
  await app.waitFor("text:200");
  const data = JSON.parse(
    app.requests().find((r) => r.url.endsWith("/execute"))!.body!,
  ).request;
  expect([
    data.beforeScript,
    data.afterScript,
    data.before[0].milliseconds,
  ]).toEqual(["// 本地预处理", "// 响应备注", 1000]);
  expect(data.after).toEqual([{ type: "project-wait", enabled: true, milliseconds: 25 }]);
});

test("a native dictionary model can be saved and applied to a request in QuickJS", async () => {
  const app = await launch();
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.type("label:模型名称", "本地数据");
  await app.waitFor("id:dictionary-resource-tabs >> label:本地数据");
  await app.waitFor("id:dictionary-sidebar >> label:本地数据");
  await app.press("id:model-save");
  await app.waitFor("text:已保存到本地");
  await app.press("id:dictionary-all-models");
  await app.press("text:应用到当前接口");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().filter((r) => r.method === "PUT").at(-1)!.body!,
  );
  expect(saved.dictionary[0].name).toBe("本地数据");
  expect(!!saved.dictionary[0].createdAt).toBe(true);
  expect(saved.dictionary[0].updatedAt).toBe(saved.dictionary[0].createdAt);
  expect(saved.requests[0].schema).toEqual(saved.dictionary[0].schema);
});

test("native folder editing preserves sort through rename, description edit and explicit clear", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 932,
    platform: "windows",
    network: server({
      modelFolders: [
        {
          id: "folder",
          name: "Before",
          description: "Imported note",
          sort: 17,
        },
      ],
    }),
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  for (const description of [undefined, "Changed note", ""]) {
    await app.press("label:目录操作 " + (description === undefined ? "Before" : "After"));
    await app.press("role:menuitem[编辑目录]");
    const field =
      description === undefined ? "label:目录名称" : "label:目录说明";
    await app.clear(field);
    if (description !== "") await app.type(field, description ?? "After");
    await app.press("id:share-window >> label:保存");
    await app.waitFor("id:share-window", { state: "gone" });
    await app.keyboard.press("mod+s");
    await app.waitFor("text:已保存到本地");
    const writes = app.requests().filter((r) => r.method === "PUT");
    const folder = JSON.parse(writes[writes.length - 1].body!).modelFolders[0];
    expect([folder.id, folder.name, folder.sort, folder.description]).toEqual([
      "folder",
      "After",
      17,
      description ?? "Imported note",
    ]);
  }
});

test("dictionary sections share the workspace edges and keep every toolbar action visible when resized", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 932,
    platform: "windows",
    network: {
      ...server({
        parameterDictionary: [
          {
            id: "code",
            key: "reviewCode",
            type: "string",
            default: "A-01",
            description: "审核编号",
          },
        ],
        modelFolders: [
          { id: "orders", name: "订单目录" },
          { id: "returns", name: "退货目录", parentId: "orders" },
        ],
        dictionary: [
          {
            id: "order",
            name: "订单模型",
            folderId: "returns",
            schema: { type: "object" },
          },
          { id: "customer", name: "客户模型", schema: { type: "object" } },
        ],
      }),
      ["GET " + lane + "/database-connections"]: {
        body: [{ id: "local", name: "本地测试连接", description:"仅本地", type: "sqlite" }],
      },
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
    },
  });
  const bounds = (id: string) => app.layout("id:" + id)!;
  const right = ({ x, width }: { x: number; width: number }) => x + width;
  await app.waitFor("id:url");
  const sidebar = bounds("workspace-tree-sidebar"),
    frame = bounds("workspace-tabs-frame"),
    card = bounds("workspace-card");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.waitFor("label:编辑 reviewCode");
  const checkDictionaryEdges = () => {
    const bar = bounds("dictionary-resource-tabs");
    expect(bounds("dictionary-sidebar")).toEqual(sidebar);
    expect([bar.x, bar.y, bar.width, bar.height]).toEqual([
      frame.x,
      frame.y,
      frame.width,
      frame.height,
    ]);
  };
  checkDictionaryEdges();
  const search = bounds("dictionary-search-box"),
    add = bounds("dictionary-add");
  expect([search.x, right(add), add.y, add.height]).toEqual([
    right(sidebar) + 20,
    right(card) - 20,
    search.y,
    search.height,
  ]);
  expect(app.layout("text:参数描述")!.x).toBe(app.layout("text:审核编号")!.x);
  expect(app.layout("text:操作")!.x).toBe(
    app.layout("label:编辑 reviewCode")!.x,
  );
  await app.press("id:dictionary-tab-builtin");
  await app.waitFor("text:认证令牌");
  expect(bounds("dictionary-search-box").x).toBe(search.x);
  await app.press("id:dictionary-nav-database-manager");
  await app.waitFor("text:本地测试连接");
  expect(app.layout("text:数据库类型")!.x).toBe(app.layout("text:SQLite")!.x);
  expect(app.layout("text:说明")!.x).toBe(app.layout("text:仅本地")!.x);
  expect(app.shows("text:有效期")).toBe(false);
  checkDictionaryEdges();
  await app.press("id:grant-new");
  await app.waitFor("id:grant-name");
  await app.waitFor("id:db-host");
  await app.keyboard.press("escape");
  await app.waitFor("id:grant-name", { state: "gone" });
  checkDictionaryEdges();
  await app.type("id:dictionary-model-search", "退货目录");
  await app.waitFor("label:编辑模型 订单模型");
  expect(app.shows("label:编辑模型 客户模型")).toBe(false);
  await app.press("id:dictionary-all-models");
  await app.waitFor("label:编辑模型 客户模型");
  await app.press("label:编辑模型 订单模型");
  await app.waitFor("id:dictionary-resource-model-order");
  checkDictionaryEdges();
  await app.press("id:page-settings");
  await app.waitFor("id:project-settings-sidebar");
  expect(bounds("project-settings-sidebar")).toEqual(sidebar);
  await app.press("id:page-apis");
  await app.setViewport(1440, 960);
  await app.waitUntil(() => bounds("workspace-tree-sidebar").width === 396);
  const resized = bounds("workspace-tree-sidebar");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-nav-dictionary");
  await app.waitFor("id:dictionary-add");
  expect(bounds("dictionary-sidebar")).toEqual(resized);
  await app.setViewport(430, 760);
  await app.waitUntil(() => {
    const action = app.layout("id:dictionary-add");
    return !!action && !action.clipped && right(action) < 430;
  });
  expect(app.shows("id:dictionary-sidebar")).toBe(false);
  const compactSearch = bounds("dictionary-search-box");
  for (const id of [
    "dictionary-save-temporary",
    "dictionary-import",
    "dictionary-add",
  ]) {
    const button = bounds(id);
    expect(button.clipped).toBe(false);
    expect(button.y >= compactSearch.y).toBe(true);
    expect(right(button) <= right(bounds("dictionary-toolbar"))).toBe(true);
  }
  await app.press("id:dictionary-all-models");
  await app.waitFor("id:dictionary-model-search");
  expect(bounds("dictionary-model-search").clipped).toBe(false);
  await app.type("id:dictionary-model-search", "退货目录");
  await app.waitFor("label:编辑模型 订单模型");
  expect(app.shows("label:编辑模型 客户模型")).toBe(false);
  await app.press("id:dictionary-model-search-clear");
  await app.waitFor("label:编辑模型 客户模型");
  await app.type("id:dictionary-model-search", "无匹配的核对目录");
  await app.waitFor("text:无匹配的模型或目录");
  await app.keyboard.press("Escape");
  await app.waitFor("label:编辑模型 客户模型");
  expect(app.value("id:dictionary-model-search")).toBe("");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建模型目录]");
  await app.waitFor("label:目录名称");
  await app.press("id:share-confirm");
  await app.waitFor("text:请输入目录名称");
  const directoryError = app.layout("text:请输入目录名称")!;
  const directorySave = bounds("share-confirm");
  const directoryErrorBottom = directoryError.y + directoryError.height;
  expect(directoryError.height).toBeGreaterThan(0);
  expect(directoryErrorBottom).toBeLessThan(directorySave.y);
  expect(directorySave.y - directoryErrorBottom).toBeLessThan(40);
  await app.keyboard.press("Escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press("id:dictionary-resource-dictionary");
  await app.press("id:dictionary-add");
  await app.waitFor("id:dict-key");
  await app.press("id:share-confirm");
  await app.waitFor("text:参数名无效");
  const validation = app.layout("text:参数名无效")!;
  const confirm = bounds("share-confirm");
  expect(validation.height).toBeGreaterThan(0);
  expect(validation.y + validation.height <= confirm.y).toBe(true);
  expect(confirm.y - validation.y < 70).toBe(true);
});

test("parameter descriptions can be replaced or appended without changing the parameter key or value", async () => {
  const entry = {
    key: "auditMockTag",
    value: "local-audit",
    enabled: true,
    description: "已有前段。保留尾段。",
    schema: { type: "string" },
  };
  const description = "说明库回环验证字段";
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 766,
    platform: "linux",
    network: server({
      requests: [{ ...request, query: [entry] }],
      settings: { parameterDescriptions: [{ key: entry.key, description }] },
    }),
  });
  const chooseDescription = async () => {
    await app.press("id:parameter-description-library");
    await app.press(`text:${entry.key} · ${description}`);
  };
  await app.waitFor("id:param-query");
  await app.press("id:param-query");
  await app.press("label:定义参数 auditMockTag");
  await app.waitFor("id:parameter-description-append");
  expect(app.accessibility("id:parameter-description-append")?.disabled).toBe(true);
  await chooseDescription();
  await app.press("id:parameter-description-replace");
  expect(app.value("label:参数说明")).toBe(description);
  await app.keyboard.press("Escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.press("label:定义参数 auditMockTag");
  expect(app.value("label:参数说明")).toBe(entry.description);
  await chooseDescription();
  await app.press("id:parameter-description-append");
  expect(app.value("label:参数说明")).toBe(entry.description + description);
  await app.press("id:share-confirm");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!);
  expect(saved.requests[0].query[0]).toMatchObject({
    ...entry,
    description: entry.description + description,
  });
});

test("native database input remains local until a user confirms a write or a temporary grant", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 780,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/database-capabilities"]: {
        body: { sqlserverReadOnlyPreview: true },
      },
      ["GET " + lane + "/database-connections"]: { body: [] },
      ["POST " + lane + "/database"]: { body: { changed: 1 } },
      ["POST " + lane + "/database-connections"]: { body: { id: "ephemeral" } },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-navigation");
  await app.press("text:数据库连接");
  await app.type("id:db-filename", "/tmp/local-fixture.db");
  await app.clear("label:绑定参数 JSON");
  await app.type("label:绑定参数 JSON", "[1,");
  await app.press("id:db-query");
  await app.waitFor("text:绑定参数必须是有效的 JSON 数组");
  expect(app.requests().some((r) => r.method === "POST")).toBe(false);
  await app.clear("id:db-sql");
  await app.type("id:db-sql", "UPDATE example SET n = ?");
  await app.clear("label:绑定参数 JSON");
  await app.type("label:绑定参数 JSON", "[42]");
  await app.press("label:仅本次允许 SQLite 写入（单条 DML）");
  await app.press("id:db-query");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().filter((r) => r.method === "POST")).toHaveLength(0);
  expect(app.shows("text:执行只读查询")).toBe(true);
  await app.press("label:仅本次允许 SQLite 写入（单条 DML）");
  await app.press("id:db-query");
  await chooseConfirmAction(app, "write");
  await app.waitFor("id:db-result");
  expect(
    JSON.parse(
      app
        .requests()
        .find((r) => r.url.endsWith("/database") && r.method === "POST")!.body!,
    ),
  ).toEqual({
    type: "sqlite",
    filename: "/tmp/local-fixture.db",
    allowWrite: true,
    sql: "UPDATE example SET n = ?",
    parameters: [42],
  });
  await app.press("text:授权为本项目会话连接");
  await app.press("text:确认授权");
  await chooseConfirmAction(app, "cancel");
  expect(
    app
      .requests()
      .filter(
        (r) => r.url.endsWith("/database-connections") && r.method === "POST",
      ),
  ).toHaveLength(0);
  await app.press("text:管理会话连接");
  await app.press("text:返回数据库连接");
  expect(app.value("id:db-filename")).toBe("");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("cloning, cancelling removal and restoring a saved request preserves independent data", async () => {
  const app = await launch();
  await app.waitFor("id:duplicate");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-extension");
  await app.press("label:克隆后自动跳转至新标签");
  await app.press("id:appearance-close");
  await app.press("id:duplicate");
  expect(app.value("id:request-name")).toBe("创建用户 副本");
  expect(app.accessibility("label:创建用户 副本")?.selected).toBe(true);
  expect(app.accessibility("id:save")?.description).toBe("未保存");
  expect(app.count("id:workspace-tab-strip >> label:未保存")).toBe(1);
  expect(app.shows("id:unsaved-dot-http/first")).toBe(false);
  expect(app.shows("id:workspace-tree >> text:创建用户 副本")).toBe(false);
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitFor("id:workspace-tree >> text:创建用户 副本");
  expect(app.accessibility("id:save")?.description).toBe("保存");
  expect(app.shows("id:workspace-tab-strip >> label:未保存")).toBe(false);
  await app.press("id:delete");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("label:创建用户 副本")).toBe(true);
  await app.press("id:delete");
  await chooseConfirmAction(app, "ok");
  await app.press("id:page-trash");
  await app.waitFor("text:创建用户 副本");
  await app.press("text:恢复");
  await chooseConfirmAction(app, "ok");
  await app.waitFor("text:已恢复接口");
  await app.keyboard.press("Escape");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  ).requests;
  expect(saved.length).toBe(2);
  expect(saved[0].id === saved[1].id).toBe(false);
  expect(
    saved.map((entry: any) => [entry.body, Boolean(entry.deletedAt)]),
  ).toEqual([
    [request.body, false],
    [request.body, false],
  ]);
});

test("restoring a stored request from the centered recycle bin leaves an unrelated URL draft on screen", async () => {
  const removed = {
    ...request,
    id: "removed",
    name: "已回收接口",
    deletedAt: "2026-01-01T10:00:00Z",
  };
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: server({
      configRevision: 1,
      _diskFingerprint: "base",
      requests: [request, removed],
    }),
  });
  await app.waitFor("id:url");
  await app.clear("id:url");
  await app.type("id:url", "http://127.0.0.1/unsaved");
  await app.press("id:page-trash");
  await app.waitFor("text:已回收接口");
  const dialog = app.layout("id:native-panel")!;
  expect([dialog.x, dialog.width]).toEqual([194, 800]);
  expect(dialog.y + dialog.height).toBeLessThanOrEqual(848);
  expect(dialog.clipped).toBe(false);
  await app.press("text:恢复");
  await chooseConfirmAction(app, "ok");
  await app.waitFor("text:已恢复接口");
  const snapshot = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(snapshot.requests[0].url).toBe(request.url);
  expect(Boolean(snapshot.requests[1].deletedAt)).toBe(false);
  await app.keyboard.press("Escape");
  expect(app.value("id:url")).toBe("http://127.0.0.1/unsaved");
});

test("recycle bin counts and clears selected rows hidden by pagination or search", async () => {
  const samples = Array.from({ length: 12 }, (_, index) => ({
    ...request,
    id: "recycle-" + index,
    name: "Recycle " + String(index + 1).padStart(2, "0"),
    deletedAt: "2026-01-01T10:00:00Z",
  }));
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 716,
    height: 613,
    network: server({ requests: [request, ...samples] }),
  });
  await app.waitFor("id:url");
  await app.press("id:page-trash");
  await app.press("label:选择 Recycle 01");
  await app.press("label:下一页");
  await app.waitFor("text:已选 1 项 · 其中 1 项不在当前页");
  await app.press("label:选择 Recycle 11");
  await app.waitFor("text:已选 2 项 · 其中 1 项不在当前页");
  await app.press("label:恢复所选");
  await app.waitFor("text:/确认恢复所选 2 项资源.*其中 1 项不在当前页/s");
  await chooseConfirmAction(app, "cancel");
  await app.type("label:搜索回收站", "Recycle 12");
  await app.waitFor("text:已选 2 项 · 其中 2 项不在当前页");
  await app.press("label:全选本页");
  await app.waitFor("text:已选 3 项 · 其中 2 项不在当前页");
  await app.press("id:trash-clear-selection");
  await app.waitFor("text:已选 0 项");
  expect(app.accessibility("label:恢复所选")?.disabled).toBe(true);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

test("minimum window still exposes send, the active request and scrollable creation actions", async () => {
  const app = await launch(400, 460);
  await app.waitFor("id:send");
  const send = app.layout("id:send")!;
  expect(send.x + send.width).toBeLessThan(400);
  expect(send.width).toBeGreaterThan(30);
  await app.press("label:新建接口标签页");
  await app.waitFor("id:api-create-menu");
  const menu = app.layout("id:api-create-menu")!;
  expect(menu.x).toBeGreaterThan(0);
  expect(menu.x + menu.width).toBeLessThan(400);
  expect(menu.y + menu.height).toBeLessThan(461);
  await app.scroll("id:api-create-menu >> label:HTTP", 300);
  await app.press("label:其他文件导入");
  await app.waitFor("text:选择本地文件");
});

test("a long project title leaves room for every compact window action", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 400,
    height: 460,
    network: server({ name: "本地回归项目名称".repeat(12) }),
  });
  await app.waitFor("id:url");
  const ids = [
    "new-project",
    "project-search-trigger",
    "save-project",
    "theme",
    "appearance-settings",
  ];
  let right = 0;
  for (const id of ids) {
    const box = app.layout("id:" + id)!;
    expect(box.x).toBeGreaterThanOrEqual(right);
    expect(box.width).toBeGreaterThan(18);
    right = box.x + box.width;
  }
  expect(right).toBeLessThanOrEqual(400);
  const settings = app.layout("id:appearance-settings")!;
  expect(settings.y).toEqual(app.layout("id:theme")!.y);
  const workspace = app.layout("id:workspace-card")!;
  expect(workspace.y + workspace.height).toBeGreaterThan(450);
  await app.press("id:appearance-settings");
  await app.waitFor("text:外观");
});

test("lost gRPC creation response restores on a fresh native window using a read-only receipt", async () => {
  const def = {
    id: "chat",
    name: "恢复流",
    service: "fixture.Echo",
    method: "Chat",
    proto: "local",
    target: "grpc://localhost:3012",
  };
  const intentId = "11111111-1111-4111-8111-111111111111";
  const instanceId = "22222222-2222-4222-8222-222222222222";
  const session = {
    id: "stream-recovered",
    type: "grpc",
    definitionId: def.id,
    lifecycle: "active",
    requestState: "writable",
    streaming: { request: true, response: true },
    messages: [],
    requestMessages: [],
    recordSaved: false,
    receiptState: null,
  };
  const base = origin + "/api/projects/demo/grpc-";
  const network = {
    ...server({ settings: { grpcDefinitions: [def] } }),
    ["POST " + base + "schema"]: {
      body: {
        sha256: "1".repeat(64),
        services: [
          {
            name: def.service,
            methods: [
              { name: def.method, requestStream: true, responseStream: true },
            ],
          },
        ],
      },
    },
    ["POST " + base + "creation-intents"]: {
      body: { intentId, instanceId, definitionId: def.id, phase: "reserved" },
    },
    ["POST " + base + "sessions"]: {
      status: 503,
      body: { error: "创建回执丢失" },
    },
    ["GET " + base + "creation-intents/" + instanceId + "/" + intentId]: {
      body: {
        intentId,
        instanceId,
        definitionId: def.id,
        phase: "created",
        retry_safe: false,
        sessionId: session.id,
        session,
      },
    },
  };
  async function show(storage = {}, instance = "local-fixture") {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      reducedMotion: true,
      storage,
      network: {
        ...network,
        ["GET " + origin + "/api/session"]: {
          body: { version: "0.1.1", instanceId: instance },
        },
      },
    });
    await app.waitFor("text:恢复流");
    await app.press("text:恢复流");
    await app.press("id:grpc-mode-stream");
    await app.waitFor("text:双向流");
    return app;
  }
  const first = await show();
  await first.press("text:连接设置");
  await first.clear("id:grpc-stream-metadata");
  await first.type(
    "id:grpc-stream-metadata",
    '[{"key":"x-test","value":"private-metadata"}]',
  );
  await first.clear("id:grpc-stream-message");
  await first.type("id:grpc-stream-message", '{"text":"private-message"}');
  await first.press("id:grpc-stream-start");
  await first.waitFor("text:创建回执丢失");
  expect(first.enabled("id:grpc-stream-start")).toBe(false);
  const saved = first.storage();
  expect(JSON.stringify(saved)).toContain(intentId);
  expect(JSON.stringify(saved).includes("private-")).toBe(false);
  const second = await show(saved);
  expect(second.enabled("id:grpc-stream-start")).toBe(false);
  await second.press("id:grpc-stream-refresh");
  await second.waitFor("text:已连接");
  expect(
    second
      .requests()
      .filter((r) => r.url.startsWith(base) && !r.url.endsWith("schema"))
      .map((r) => r.method),
  ).toEqual(["GET"]);
  const restart = await show(saved, "another-service");
  expect(restart.enabled("id:grpc-stream-start")).toBe(true);
  expect(restart.enabled("id:grpc-stream-refresh")).toBe(false);
  expect(
    restart
      .requests()
      .some(
        (r) =>
          r.url.includes("creation-intents") || r.url.endsWith("grpc-sessions"),
      ),
  ).toBe(false);
});

test("recent HTTP preview folds details independently and retains selected tabs", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "windows",
    reducedMotion: true,
    network: server({
      history: [{
        id: "sent-sample",
        name: "历史折叠样本",
        createdAt: "2026-12-07T04:00:00.000Z",
        request: { ...request, headers: [{ key: "x-audit", value: "sample" }] },
        response: {
          status: 200,
          body: '{"sample":true}',
          headers: {
            "set-cookie": [
              "audit_history=batch; Path=/; HttpOnly",
              "audit_second=fixture; Path=/; Secure",
            ],
          },
          request: {
            method: request.method,
            url: request.url,
            body: request.body,
            headers: { "x-audit": "sample" },
            transportHeaders: { host: "127.0.0.1:4318", connection: "keep-alive" },
          },
        },
        logs: [],
      }],
    }),
  });
  await app.waitFor("id:page-recent");
  await app.press("id:page-recent");
  await app.press("id:recent-sent-tab");
  const row = "label:预览 历史折叠样本";
  await app.waitFor(row);
  await app.press(row);
  const sent = "id:recent-request-details";
  const received = "id:recent-response-details";
  const requestBody = "id:preview-tab-请求详情-1";
  const cookies = "id:preview-tab-响应详情-2";
  await app.waitFor("id:sent-request-header-value-1");
  expect(app.value("id:sent-request-header-value-1")).toBe("127.0.0.1:4318");
  expect(app.value("id:sent-request-header-value-2")).toBe("keep-alive");
  await app.press(requestBody);
  await app.press(cookies);
  await app.waitFor("text:audit_history");
  await app.waitFor("text:audit_second");
  await app.press("id:response-cookie-view");
  await app.waitFor("text:/audit_second=fixture/");
  await app.press("id:response-cookie-view");
  await app.waitFor("id:response-cookie-table");
  await app.press(sent);
  expect(app.accessibility(sent)?.expanded).toBe(false);
  expect(app.shows(requestBody)).toBe(false);
  expect(app.shows(cookies)).toBe(true);
  await app.press(received);
  expect(app.accessibility(received)?.expanded).toBe(false);
  expect(app.shows(cookies)).toBe(false);
  await app.press(received);
  await app.waitFor("text:audit_history");
  expect(app.accessibility(cookies)?.selected).toBe(true);
  await app.press(sent);
  await app.waitFor(requestBody);
  expect(app.accessibility(requestBody)?.selected).toBe(true);
  await app.press("id:preview-tab-响应详情-3");
  await app.waitFor("text:暂无数据");
  await app.press("id:recent-preview-close");
  await app.waitFor("id:recent-preview-frame", { state: "gone" });
  expect(app.requests().some((call) => call.method === "PUT")).toBe(false);
});

test("recent versions preview the stored definition and bulk removal stays in the draft until Save", async () => {
  const when = "2026-01-10T08:15:00.000Z";
  const definition = {
    ...request,
    description: "磁盘上的说明",
    url: "https://example.test/users",
    mockConfig: { address: "path" },
    bodyType: "json",
    body: '{"name":"liu","count":12}',
    schema: {
      type: "object",
      required: ["count"],
      properties: {
        count: { type: "integer", description: "数量说明" },
      },
    },
    examples: [{ name: "成功", status: 200, body: '{"result":"preview-ok"}' }],
  };
  const receipt = {
    projectId: "demo",
    configRevision: 1,
    tracked: 1,
    untracked: 0,
    rows: [
      {
        requestId: request.id,
        method: request.method,
        name: request.name,
        version: 1,
        currentCreatedAt: when,
      },
    ],
  };
  const base = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    reducedMotion: true,
    network: {
      ...server({ configRevision: 1, _diskFingerprint: "initial", requests: [
        { ...request, body: definition.body },
      ] }),
      ["GET " + base + "/recent-saved-definitions"]: { body: receipt },
      ["GET " +
      base +
      "/definition-history/version?requestId=first&historyId=current"]: () => ({
        body: {
          projectId: "demo",
          configRevision: 1,
          requestId: "first",
          version: 1,
          createdAt: when,
          definition,
        },
      }),
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-recent");
  await app.waitFor("label:预览 创建用户");
  const savedRow = "id:recent-saved-row-first";
  const rowPreview = "label:预览 创建用户";
  const debugAction = "id:recent-saved-debug-first";
  const idleBackground = app.viewStyle(savedRow)?.backgroundColor;
  expect(app.viewStyle(debugAction)?.opacity).toBe(0);
  await app.hover(rowPreview);
  expect(app.viewStyle(debugAction)?.opacity).toBe(1);
  expect(app.viewStyle(savedRow)?.backgroundColor).not.toBe(idleBackground);
  expect(app.viewStyle(rowPreview)?.backgroundColor).toBe(undefined);
  const tabs = app.layout("id:recent-tabs")!;
  expect([tabs.x, tabs.y, tabs.height]).toEqual([66, 64, 36]);
  const apiButton = app.layout("id:page-apis")!;
  expect(2 * apiButton.x + apiButton.width).toBe(
    app.layout("id:workspace-card")!.x,
  );
  await app.press("id:recent-sent-tab");
  expect(app.accessibility("id:recent-sent-tab")?.selected).toBe(true);
  await app.keyboard.press("Home");
  await app.waitFor("label:预览 创建用户");
  expect(app.accessibility("id:recent-saved-tab")?.selected).toBe(true);
  const bounds = app.layout(savedRow)!;
  await app.press(savedRow, {
    position: { x: bounds.width * 0.7, y: bounds.height / 2 },
  });
  await app.waitFor("text:磁盘上的说明");
  await app.waitFor("id:recent-preview-meta");
  await app.waitFor("text:/创建人：local/");
  await app.waitFor("text:/更新人：local/");
  await app.waitFor("text:/创建时间：/");
  await app.waitFor("text:/更新时间：/");
  await app.waitFor("text:开发中");
  await app.waitFor("id:recent-preview-body-schema >> text:count");
  await app.waitFor("id:recent-body-description-0 >> text:数量说明");
  const exampleCode = "id:recent-preview-example-code";
  await app.waitFor(exampleCode);
  expect(app.value(exampleCode)).toContain('"name": "liu"');
  expect(app.viewStyle(exampleCode)?.backgroundColor).toBe(
    app.viewStyle("id:recent-preview-body-schema")?.backgroundColor,
  );
  expect(app.viewStyle("id:recent-preview-example-title")?.backgroundColor).toBeDefined();
  const previewString = exampleCode + " >> text:/liu/";
  const previewNumber = exampleCode + " >> text:/12/";
  await app.waitUntil(() => app.spanStyle(previewString).color !== app.spanStyle(previewNumber).color);
  const previewColors = [app.spanStyle(previewString).color, app.spanStyle(previewNumber).color];
  await app.waitFor("text:/preview-ok/");
  await app.press("id:recent-preview-example-1");
  await app.waitFor("id:recent-preview-response-empty >> text:暂无数据");
  await app.waitFor("id:recent-preview-mock-table >> text:Mock 类型");
  await app.waitFor("id:recent-preview-mock-table >> text:本地 Mock");
  await app.waitFor("id:recent-preview-mock-table >> text:Mock 地址");
  expect(app.shows("id:recent-preview-mock-table >> text:云端 Mock")).toBe(false);
  await app.press("id:recent-preview-mock-copy");
  expect(app.clipboard()).toBe(origin + "/app/mock/workbench/demo/users");
  const activeBackground = app.viewStyle(savedRow)?.backgroundColor;
  expect(activeBackground).not.toBe(idleBackground);
  function expectPreviewInWorkspace() {
    const content = app.layout("id:recent-content-frame")!;
    const preview = app.layout("id:recent-preview-frame")!;
    expect(preview.width).toBe(Math.min(800, content.width));
    expect([preview.x + preview.width, preview.y, preview.height]).toEqual([
      content.x + content.width,
      content.y,
      content.height,
    ]);
  }
  expectPreviewInWorkspace();
  await app.setViewport(610, 680);
  expectPreviewInWorkspace();
  const structure = app.layout("id:recent-preview-schema-pane")!;
  const example = app.layout("id:recent-preview-example-pane")!;
  expect(example.x).toBe(structure.x);
  expect(example.y).toBeGreaterThanOrEqual(structure.y + structure.height);
  await app.hover("id:recent-search");
  await app.keyboard.press("escape");
  await app.waitFor("id:recent-preview-frame", { state: "gone" });
  await app.setViewport(1188, 848);
  expect(app.viewStyle(savedRow)?.backgroundColor).toBe(activeBackground);
  expect(app.viewStyle(debugAction)?.opacity).toBe(0);
  await app.press("id:page-recent");
  expect(app.viewStyle(savedRow)?.backgroundColor).toBe(idleBackground);
  definition.body = '{"count":17}';
  await app.press(rowPreview);
  await app.waitFor("text:磁盘上的说明");
  await app.waitFor("id:recent-body-value-0 >> text:17");
  expect(app.viewStyle(savedRow)?.backgroundColor).toBe(activeBackground);
  await app.press("id:recent-saved-tab");
  await app.waitFor("id:recent-preview-frame", { state: "gone" });
  expect(app.viewStyle(savedRow)?.backgroundColor).toBe(idleBackground);
  expect(app.viewStyle(debugAction)?.opacity).toBe(0);
  await app.hover(rowPreview);
  await app.press(debugAction);
  await app.waitFor("id:url");
  await app.press("id:param-body");
  await app.waitFor("id:body-code");
  await app.waitUntil(() => app.spanStyle("id:body-code >> text:/liu/").color === previewColors[0]);
  expect(app.spanStyle("id:body-code >> text:/12/").color).toBe(previewColors[1]);
  await app.press("id:page-recent");
  await app.waitFor("label:预览 创建用户");
  await app.press("label:选择 创建用户");
  expect(app.shows("id:recent-preview-frame")).toBe(false);
  await app.hover("id:recent-search");
  expect(app.viewStyle(debugAction)?.opacity).toBe(0);
  const selectedBackground = app.viewStyle(savedRow)?.backgroundColor;
  expect(selectedBackground).not.toBe(idleBackground);
  await app.hover(rowPreview);
  expect(app.viewStyle(savedRow)?.backgroundColor).toBe(selectedBackground);
  expect(app.viewStyle(rowPreview)?.backgroundColor).toBe(undefined);
  await app.press("id:recent-saved-trash-first");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("text:已选 1 项")).toBe(true);
  await app.press("text:批量删除");
  await chooseConfirmAction(app, "move");
  await app.waitFor("text:已移到回收站，请保存项目");
  expect(app.requests().filter((r) => r.method !== "GET").length).toBe(0);
  await app.press("id:save-project");
  await app.waitFor("text:已保存到本地");
  expect(
    !!JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!)
      .requests[0].deletedAt,
  ).toBe(true);
});

test("recent saved preview renders tags, custom attributes, auth guidance, read-only parameter tables, and response schema tree", async () => {
  const when = "2026-12-26T07:25:31.000Z";
  const settings = {
    attributes: [
      {
        key: "auditPriority",
        label: "auditPriority",
        type: "select",
        options: [{ value: "urgent", label: "Urgent" }],
      },
      {
        key: "auditCoverage",
        label: "auditCoverage",
        type: "multiselect",
        options: [
          { value: "functional", label: "Functional" },
          { value: "visual", label: "Visual" },
        ],
      },
    ],
  };
  const definition = {
    ...request,
    id: "rich",
    name: "订单创建接口",
    method: "POST",
    url: "/api/v1/orders/{orderId}",
    tags: ["核心接口", "v2"],
    attributes: {
      auditPriority: "urgent",
      auditCoverage: ["functional", "visual"],
    },
    description: "## 订单说明\n\n支持 **幂等** 校验。",
    auth: { type: "bearer", token: "tok_123" },
    inheritAuth: false,
    headers: [
      {
        key: "X-Trace-Id",
        value: "trace-001",
        required: true,
        description: "链路ID",
        schema: { type: "string" },
      },
      {
        key: "X-Optional",
        value: "",
        required: false,
        description: "",
        schema: { type: "string" },
      },
    ],
    path: [
      {
        key: "orderId",
        value: "ord_123",
        required: true,
        description: "订单编号",
        schema: { type: "string" },
      },
    ],
    bodyType: "form-data",
    form: [],
    responses: [
      {
        status: "200",
        description: "成功",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                auditResponseDeclared: {
                  type: "boolean",
                  description: "Audit response field",
                },
                auditResponseItems: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      auditResponseLeaf: {
                        type: "number",
                        description: "Audit nested response field",
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      {
        status: "404",
        description: "失败",
        content: {
          "application/json": { schema: { type: "object", properties: {} } },
        },
      },
    ],
    examples: [],
  };
  const base = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    reducedMotion: true,
    network: {
      ...server({
        configRevision: 1,
        _diskFingerprint: "initial",
        settings,
        requests: [definition],
      }),
      ["GET " + base + "/recent-saved-definitions"]: {
        body: {
          projectId: "demo",
          configRevision: 1,
          tracked: 1,
          untracked: 0,
          rows: [
            {
              requestId: definition.id,
              method: definition.method,
              name: definition.name,
              version: 1,
              currentCreatedAt: when,
            },
          ],
        },
      },
      ["GET " +
      base +
      "/definition-history/version?requestId=rich&historyId=current"]: {
        body: {
          projectId: "demo",
          configRevision: 1,
          requestId: "rich",
          version: 1,
          createdAt: when,
          definition,
        },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-recent");
  await app.waitFor("label:预览 订单创建接口");
  await app.press("label:预览 订单创建接口");
  await app.waitFor("id:recent-preview-tags >> text:核心接口");
  await app.waitFor("id:recent-preview-attributes >> text:/auditPriority：\\s*Urgent/");
  await app.waitFor("id:recent-preview-attributes >> text:Functional");
  await app.waitFor("id:recent-preview-attributes >> text:Visual");
  await app.waitFor("id:recent-preview-description >> text:订单说明");
  await app.waitFor("id:recent-preview-auth-detail >> text:Authorization");
  await app.waitFor("id:recent-preview-auth-detail >> text:/Bearer your_access_token/");
  await app.waitFor("text:Header请求参数");
  await app.waitFor("id:recent-headers-required-0 >> text:是");
  await app.waitFor("id:recent-headers-required-1 >> text:否");
  await app.waitFor("id:recent-headers-value-1 >> text:-");
  await app.waitFor("text:路径参数");
  await app.waitFor("text:Body请求参数（form-data）");
  await app.waitFor("id:recent-preview-response-schema-pane >> text:auditResponseDeclared");
  await app.waitFor("id:recent-preview-response-schema-pane >> text:array[object]");
  await app.waitFor("id:recent-preview-response-schema-pane >> text:auditResponseLeaf");
  expect(app.shows("id:recent-preview-response-example-pane")).toBe(false);
  await app.press("id:recent-preview-example-1");
  await app.waitFor("id:recent-preview-response-empty >> text:暂无数据");
});

test("recent saved sharing lets the user switch to custom sharing and open the share list", async () => {
  const id = "69efc06f-0813-48a0-ac81-1a70d74749ad";
  const base = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        configRevision: 1,
        settings: {
          documentShares: [
            {
              id,
              name: request.name,
              kind: "http",
              refs: ["http:first"],
              attributes: [],
              access: "public",
              period: "permanent",
              updatedAt: Date.now(),
              expiresAt: null,
            },
          ],
        },
      }),
      ["GET " + base + "/recent-saved-definitions"]: {
        body: {
          projectId: "demo",
          configRevision: 1,
          tracked: 1,
          untracked: 0,
          rows: [
            {
              requestId: request.id,
              name: request.name,
              method: request.method,
              version: 1,
              currentCreatedAt: "2026-01-10T08:15:00.000Z",
            },
          ],
        },
      },
    },
  });
  await app.waitFor("id:page-recent");
  await app.press("id:page-recent");
  await app.hover("id:recent-saved-row-first");
  await app.press("id:recent-saved-share-first");
  await app.waitUntil(() => app.enabled("id:share-copy"));
  expect(app.shows("id:share-name")).toBe(false);
  await app.press("text:自定义分享");
  await app.waitFor("id:share-name");
  await app.waitFor("text:选择接口");
  await app.keyboard.press("escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.hover("id:recent-saved-row-first");
  await app.press("id:recent-saved-share-first");
  await app.waitUntil(() => app.enabled("id:share-copy"));
  await app.press("id:share-period");
  await app.press("text:7天有效");
  await app.waitUntil(() => app.enabled("id:share-copy"));
  await app.press("text:分享列表");
  await app.waitFor("id:share-new");
  const writes = app.requests().filter((r) => r.method === "PUT");
  expect(writes.length).toBe(1);
  const share = JSON.parse(writes[0].body!).settings.documentShares[0];
  expect(share.refs).toEqual(["http:first"]);
  expect(share.period).toBe("7");
});

test("a changed saved-version receipt leaves unrelated drafts untouched and never opens stale content", async () => {
  const time = "2026-01-10T08:15:00.000Z",
    base = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 840,
    height: 670,
    platform: "linux",
    network: {
      ...server({ configRevision: 1 }),
      ["GET " + base + "/recent-saved-definitions"]: {
        body: {
          projectId: "demo",
          configRevision: 1,
          tracked: 1,
          untracked: 0,
          rows: [
            {
              requestId: "first",
              method: "POST",
              name: request.name,
              version: 1,
              currentCreatedAt: time,
            },
          ],
        },
      },
      ["GET " +
      base +
      "/definition-history/version?requestId=first&historyId=current"]: {
        body: {
          projectId: "demo",
          configRevision: 2,
          requestId: "first",
          version: 2,
          createdAt: time,
          definition: { ...request, description: "changed" },
        },
      },
    },
  });
  await app.waitFor("id:url");
  await app.clear("id:url");
  await app.type("id:url", "http://127.0.0.1/draft");
  await app.press("id:page-recent");
  await app.waitFor("label:预览 创建用户");
  expect(app.shows("label:选择 创建用户")).toBe(false);
  await app.press("label:预览 创建用户");
  await app.waitFor("text:已保存版本已变化，请重新读取。");
  expect(app.shows("text:changed")).toBe(false);
  await app.keyboard.press("escape");
  await app.press("id:page-apis");
  expect(app.value("id:url")).toBe("http://127.0.0.1/draft");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("project settings place the details beside the navigation and isolate metadata, cancellation and the Git action from an unsaved request", async () => {
  const app = await launch();
  await app.waitFor("id:url");
  await app.clear("id:url");
  await app.type("id:url", "http://127.0.0.1/unsaved");
  await app.press("id:page-git");
  await chooseConfirmAction(app, "copy");
  await app.waitUntil(() => app.clipboard() === "/local/默认项目");
  expect(app.value("id:url")).toBe("http://127.0.0.1/unsaved");
  await app.press("id:page-settings");
  await app.waitFor("id:project-identity");
  const sidebar = app.layout(
      "id:workspace-card >> id:project-settings-sidebar",
    )!,
    identity = app.layout("id:project-identity")!;
  expect(app.shows("id:workspace-card >> id:page-settings")).toBe(false);
  expect(!!app.viewStyle("id:project-settings-sidebar")?.backgroundColor).toBe(
    true,
  );
  expect([
    sidebar.x,
    sidebar.y,
    sidebar.width,
    identity.x,
    identity.y,
    identity.height,
  ]).toEqual([50, 48, 281, 355, 136, 48]);
  await app.press("id:project-edit-name");
  await app.waitFor("id:project-metadata-input");
  await app.clear("id:project-metadata-input");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  await app.type("id:project-metadata-input", "蓝灰色项目");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => !app.shows("id:project-form"));
  await app.waitFor("text:蓝灰色项目");
  const writes = app
    .requests()
    .filter((r) => r.method === "PUT" && r.url.endsWith("/projects/demo"));
  expect(writes.length).toBe(1);
  expect(JSON.parse(writes[0].body!).requests[0].url).toBe(request.url);
  await app.press("id:project-edit-description");
  await app.waitFor("id:project-metadata-input");
  await app.type("id:project-metadata-input", "不应落盘");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("id:project-form"));
  await app.press("id:page-apis");
  expect(app.value("id:url")).toBe("http://127.0.0.1/unsaved");
  await app.keyboard.press("mod+s");
  await app.waitUntil(
    () =>
      app
        .requests()
        .filter((r) => r.method === "PUT" && r.url.endsWith("/projects/demo"))
        .length === 2,
  );
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  );
  expect(saved.name).toBe("蓝灰色项目");
  expect(saved.description || "").toBe("");
  expect(saved.requests[0].url).toBe("http://127.0.0.1/unsaved");
});

test("interface attribute options edit display text without changing saved values", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 640,
    height: 555,
    platform: "windows",
    network: server({
      settings: {
        attributes: [{
          key: "priority",
          label: "Priority",
          type: "select",
          options: ["Normal", { value: "u", label: "Urgent" }],
        }],
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-navigation");
  await app.press("text:接口属性");
  await app.press("label:编辑");
  expect(app.value("label:选项值 1")).toBe("Normal");
  expect(app.value("label:选项值 2")).toBe("u");
  await app.drag("id:attribute-drag-1", { x: 0, y: -46 });
  expect(app.value("label:选项值 1")).toBe("u");
  expect(app.value("label:显示文本（选填） 1")).toBe("Urgent");
  await app.drag("id:attribute-drag-0", { x: 0, y: 46 });
  expect(app.value("label:选项值 1")).toBe("Normal");
  await app.clear("label:显示文本（选填） 2");
  await app.type("label:显示文本（选填） 2", "Urgent request");
  await app.press("label:添加选项");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  await app.press("label:移除选项 3");
  await app.waitUntil(() => !app.shows("id:project-form-error"));
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !app.shows("id:project-form"));
  const saved = JSON.parse(app.requests().find((request) => request.method === "PUT")!.body!);
  expect(saved.settings.attributes[0].options).toEqual(["Normal", { value: "u", label: "Urgent request" }]);
  await app.press("label:编辑");
  expect(app.value("label:显示文本（选填） 2")).toBe("Urgent request");
});

test("project resource navigation collapses and a function can be saved only for the tested native input and code", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ configRevision: 1, _diskFingerprint: "project-base" }),
      ["POST " + origin + "/api/projects/demo/function-preview"]: {
        body: { value: "示例", logs: [] },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-resources");
  expect(app.shows("id:settings-nav-functions")).toBe(false);
  await app.press("id:settings-nav-resources");
  await app.press("id:settings-nav-functions");
  await app.press("id:new-functions");
  await app.type("id:resource-input-name", "identity");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  await app.press("text:测试函数");
  await app.waitFor('text:"示例"');
  await app.clear("id:resource-input-body");
  await app.type("id:resource-input-body", "return text + '!';");
  await app.press("id:project-form-submit");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(0);
  await app.press("text:测试函数");
  await app.waitFor('text:"示例"');
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !app.shows("id:project-form"));
  const record = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  ).settings.functions[0];
  expect(record).toEqual({
    name: "fn_identity",
    kind: "transform",
    body: "return text + '!';",
  });
  await app.press("id:settings-nav-more");
  await app.press("id:settings-nav-parameterDescriptions");
  await app.press("id:new-parameterDescriptions");
  await app.type("id:resource-input-key", "city");
  await app.type("id:resource-input-description", "城市名称");
  await app.press("id:project-form-submit");
  await app.waitFor("text:城市名称");
  await app.press("id:settings-nav-mock");
  expect(app.shows("label:本地 Mock 选项")).toBe(false);
  await app.press("label:Mock 地址中显示接口 ID");
  await app.press("id:save-project-settings");
  const saved = JSON.parse(
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .at(-1)!.body!,
  );
  expect(saved.settings.mockWorkspace.includeId).toBe(false);
  expect(saved.settings.parameterDescriptions[0]).toEqual({
    key: "city",
    description: "城市名称",
  });
});

test("archiving can be cancelled, then confirmed once, and the replacement project keeps the archived project recoverable", async () => {
  const fixtures = server({
      configRevision: 1,
      _diskFingerprint: "archive-base",
    }),
    getProject = fixtures["GET " + origin + "/api/projects/demo"] as () => any;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...fixtures,
      ["GET " + origin + "/api/projects"]: () => ({
        body: [
          {
            id: "demo",
            name: "默认项目",
            archived: !!getProject().body.archived,
          },
          { id: "next", name: "另一个项目" },
        ],
      }),
      ["GET " + origin + "/api/projects/next"]: () => ({
        body: {
          ...getProject().body,
          id: "next",
          name: "另一个项目",
          archived: false,
          requests: [{ ...request, id: "next-api" }],
        },
      }),
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:project-more");
  await app.waitFor("id:project-archive");
  await app.press("id:project-archive");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(0);
  await app.press("id:project-more");
  await app.waitFor("id:project-archive");
  await app.press("id:project-archive");
  await chooseConfirmAction(app, "archive");
  await app.waitFor("id:url");
  await app.waitFor("text:另一个项目");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(1);
  expect(
    JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!).archived,
  ).toBe(true);
  await app.press("id:page-trash");
  await app.waitFor("text:默认项目");
});

test("a lost Socket.IO create receipt survives a native window restart without storing credentials or opening another connection", async () => {
  const definition = {
    id: "event-owner",
    name: "事件恢复",
    url: "http://127.0.0.1:3210/",
    path: "/socket.io/",
    events: [],
    version: 4,
    transport: "websocket",
  };
  const intentId = "33333333-3333-4333-8333-333333333333",
    instanceId = "44444444-4444-4444-8444-444444444444";
  const session = {
    id: "session-recovered",
    type: "socketio",
    state: "open",
    definition,
    events: [],
    listeningEvents: [],
    ownerSequence: 0,
    ownerSends: [],
  };
  const base = origin + "/api/projects/demo/socketio-";
  const network = {
    ...server({ settings: { socketioDefinitions: [definition] } }),
    ["POST " + base + "creation-intents"]: {
      body: {
        phase: "reserved",
        intentId,
        instanceId,
        definitionId: definition.id,
      },
    },
    ["POST " + base + "sessions"]: {
      status: 503,
      body: { error: "连接回执丢失" },
    },
    ["GET " + base + "creation-intents/" + instanceId + "/" + intentId]: {
      body: {
        phase: "created",
        intentId,
        instanceId,
        definitionId: definition.id,
        sessionId: session.id,
        session,
      },
    },
    ["GET " + base + "sessions/" + session.id]: { body: session },
  };
  async function show(storage = {}, instance = "local-fixture") {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      storage,
      reducedMotion: true,
      network: {
        ...network,
        ["GET " + origin + "/api/session"]: {
          body: { version: "0.1.1", instanceId: instance },
        },
      },
    });
    await app.waitFor("text:事件恢复");
    await app.press("text:事件恢复");
    await app.waitUntil(() => app.enabled("id:socketio-save"));
    return app;
  }
  const first = await show();
  await first.press("text:请求头");
  await first.press("id:socketio-headers-text");
  await first.clear("label:请求头（JSON 对象）");
  await first.paste("label:请求头（JSON 对象）", {
    text: '{"x-fixture":"private-header"}',
  });
  await first.press("text:发送消息");
  await first.type("label:消息", "private-payload");
  await first.press("id:protocol-connect");
  await first.waitFor("text:核对连接");
  const storage = first.storage(),
    raw = Object.entries(storage).find(([key]) =>
      key.startsWith("native.socketio.session."),
    )![1];
  expect(raw).toContain(intentId);
  expect(raw.includes("private-")).toBe(false);
  const restored = await show(storage);
  await restored.press("id:protocol-connect");
  await restored.waitFor("text:已连接");
  expect(
    restored
      .requests()
      .filter((r) => r.method === "POST" && r.url.startsWith(base)).length,
  ).toBe(0);
  expect(
    restored
      .requests()
      .filter((r) => r.method === "GET" && r.url.includes(intentId)).length,
  ).toBe(1);
  const restarted = await show(storage, "another-service");
  await restarted.waitFor("text:/本地服务已重启/");
  expect(restarted.shows("text:连接")).toBe(true);
  expect(restarted.requests().some((r) => r.url.startsWith(base))).toBe(false);
});

test("the selected protocol tab stays in view when the window narrows and the sidebar separator restores its keyboard width", async () => {
  const app = await launch();
  await app.waitFor("id:resize-sidebar");
  await app.press("id:resize-sidebar");
  await app.keyboard.press("right");
  await app.waitUntil(
    () =>
      JSON.parse(app.storage()["native.preferences"] || "{}")[
        "api-sidebar-width"
      ] === "293",
  );
  await app.keyboard.press("home");
  await app.waitUntil(
    () =>
      JSON.parse(app.storage()["native.preferences"] || "{}")[
        "api-sidebar-width"
      ] === "220",
  );
  await app.press("id:add-request");
  await app.press("text:Socket.IO");
  await app.waitFor("id:socketio-body");
  await app.setViewport(420, 490);
  const selected = () => app.layout("label:未命名Socket.IO会话"),
    strip = () => app.layout("id:workspace-tab-strip");
  await app.waitUntil(() => {
    const a = selected(),
      b = strip();
    return !!a && !!b && a.x >= b.x - 1 && a.x < b.x + b.width - 14;
  });
  await app.press("text:事件");
  await app.type("label:事件名 1", "sample-event");
  expect(app.value("label:事件名 1")).toBe("sample-event");
});

test("shared parameter tables edit plan snapshots without writing the request", async () => {
  const snapshot = {
    ...request,
    headers: [{ key: "X-Mode", value: "test", description: "original", enabled: true }],
    bodyType: "form-data", form: [{ key: "name", value: "Demo", type: "text", enabled: true }],
  };
  const plan = {
    id: "snapshot-plan", name: "快照参数", environmentId: "dev", statusPolicy: "strict200",
    steps: [{ id: "one", name: "快照", request: snapshot }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ plans: [plan], _diskFingerprint: "initial", configRevision: 1 }),
  });
  await app.waitFor("id:top-plans");
  await app.press("id:top-plans");
  await app.press("label:选择计划 快照参数");
  await app.press("label:编辑");
  await app.waitFor("label:快照请求 URL");
  await app.press("label:Header");
  await app.waitFor("id:plan-headers-value-0");
  await app.type("id:plan-headers-value-0", "-edit");
  await app.press("id:plan-headers-required-0");
  await app.type("id:plan-headers-key-1", "X-Test");
  await app.type("id:plan-headers-value-1", "42");
  await app.press("id:share-window >> label:编辑 JSON");
  await app.waitFor("id:plan-step-json");
  const step = JSON.parse(app.value("id:plan-step-json")!);
  expect(step.request.headers.length).toBe(2);
  expect(step.request.headers[0].description).toBe("original");
  expect(step.request.headers[0].value).toContain("-edit");
  expect(step.request.headers[0].required).toBe(true);
  expect(step.request.headers[1].value).toBe("42");
  expect(step.request.form).toEqual(snapshot.form);
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("a lost native plan receipt survives restart, reading history and cancellation without replay", async () => {
  const plan = {
    id: "plan-private",
    name: "一次执行",
    environmentId: "dev",
    statusPolicy: "strict200",
    steps: [
      {
        id: "step-one",
        name: "快照",
        request: { ...request, body: "private-payload" },
      },
    ],
  };
  const endpoint = origin + "/api/projects/demo/run";
  const net = {
    ...server({
      plans: [plan],
      _diskFingerprint: "initial",
      configRevision: 1,
    }),
    ["POST " + endpoint]: { status: 503, body: { error: "执行回执丢失" } },
    ["POST " + origin + "/api/cancel"]: { body: { ok: true } },
  };
  async function show(storage = {}) {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      network: net,
      storage,
      reducedMotion: true,
    });
    await app.waitFor("id:top-plans");
    await app.press("id:top-plans");
    await app.waitFor("label:选择计划 一次执行");
    await app.press("label:选择计划 一次执行");
    return app;
  }
  const first = await show();
  await first.press("id:plan-run");
  await first.waitFor("text:上一次执行的回执仍待核对");
  const payload = JSON.parse(
    first.requests().find((r) => r.url === endpoint)!.body!,
  );
  const store = first.storage(),
    key = "native.plan.run.demo",
    raw = store[key];
  expect(JSON.parse(raw).id).toBe(payload.runId);
  expect(raw.includes("private-payload")).toBe(false);
  const next = await show(store);
  await next.waitFor("label:核对执行记录");
  expect(next.enabled("id:plan-run")).toBe(false);
  await next.press("label:停止待核对的执行");
  await next.waitFor("text:已请求停止");
  expect(next.enabled("label:停止待核对的执行")).toBe(false);
  const stops = next.requests().filter((r) => r.url.endsWith("/cancel"));
  expect(stops.length).toBe(1);
  expect(JSON.parse(stops[0].body!).id).toBe(payload.runId);
  await next.press("label:核对执行记录");
  await chooseConfirmAction(next, "back");
  await next.waitFor("text:暂无执行记录");
  expect(next.storage()[key]).toBe(raw);
  await next.press("label:核对执行记录");
  await chooseConfirmAction(next, "checked");
  await next.waitUntil(() => !next.storage()[key]);
  expect(next.requests().filter((r) => r.url === endpoint).length).toBe(0);
});

test("an execution whose evidence could not be saved keeps its receipt unconfirmed", async () => {
  const plan = { id: "p", name: "存储验证", steps: [] };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ plans: [plan], _diskFingerprint: "a", configRevision: 1 }),
      ["POST " + origin + "/api/projects/demo/run"]: {
        body: {
          id: "evidence-a",
          planId: "p",
          planName: plan.name,
          results: [],
          status: "passed",
          recordSaved: false,
          recordId: null,
          persistenceError: "记录保存尚未确认",
        },
      },
    },
  });
  await app.waitFor("id:top-plans");
  await app.press("id:top-plans");
  await app.press("label:选择计划 存储验证");
  await app.press("id:plan-run");
  await app.waitFor("text:记录保存尚未确认");
  expect(JSON.parse(app.storage()["native.plan.run.demo"]).plan).toBe("p");
  await app.press("id:plan-tab-plans");
  expect(app.enabled("id:plan-run")).toBe(false);
  expect(app.requests().filter((r) => r.url.endsWith("/run")).length).toBe(1);
});

test("saving a captured dictionary definition keeps its HTTP draft local and it can be reused on another parameter", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: server({ configRevision: 1, _diskFingerprint: "1" }),
  });
  await app.waitFor("id:param-headers");
  await app.press("id:param-headers");
  await app.type("id:debug-headers-key-0", "x-review");
  await app.type("id:debug-headers-value-0", "draft-data");
  await app.press("label:定义参数 x-review");
  await app.type("label:参数说明", "用于本地验证");
  await app.press("id:share-window >> label:保存");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.waitFor("text:临时数据");
  await app.type("label:搜索自定义参数名称或描述", "不会命中");
  await app.waitFor("text:无匹配结果");
  expect(app.shows("text:临时数据")).toBe(false);
  await app.clear("label:搜索自定义参数名称或描述");
  await app.waitFor("text:临时数据");
  await app.press("label:保存临时数据");
  await app.waitFor("label:编辑 x-review");
  const write = app.requests().find((r) => r.method === "PUT")!;
  const payload = JSON.parse(write.body!);
  expect(payload.requests[0].headers).toEqual([]);
  expect(payload.parameterDictionary[0].example).toBe("draft-data");
  expect(payload.parameterDictionary[0].note).toBe("");
  await app.press("id:page-apis");
  await app.press("id:param-query");
  await app.press("id:debug-query-key-0");
  await app.press("label:从字典添加");
  await app.press("id:share-window >> label:应用");
  await app.waitFor("label:定义参数 x-review");
  expect(app.value("id:debug-query-value-0")).toBe("draft-data");
  await app.press("id:param-headers");
  expect(app.value("id:debug-headers-key-0")).toBe("x-review");
});

test("dictionary resource tabs activate from the keyboard and restore focus after returning from a draft", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: server(),
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-welcome-dictionary");
  await app.press("id:dictionary-nav-database-manager");
  await app.press("id:dictionary-nav-models");
  await app.waitFor("id:dictionary-all-models", { state: "gone" });
  expect(app.shows("id:grant-new")).toBe(true);
  expect(app.shows("id:workspace-tab-models")).toBe(false);
  await app.press("id:dictionary-nav-models");
  await app.waitFor("id:dictionary-all-models");
  expect(app.shows("id:grant-new")).toBe(true);
  await app.press("id:dictionary-all-models");
  await app.press("id:dictionary-resource-dictionary");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("id:grant-new");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("id:models-grid");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.type("label:模型名称", "Navigation sample");
  await app.press("label:返回数据模型");
  await app.waitFor("id:models-grid");
  await app.keyboard.press("End");
  await app.waitFor("label:模型名称");
  expect(app.value("label:模型名称")).toBe("Navigation sample");
  await app.keyboard.press("Home");
  await app.waitFor("id:dictionary-add");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("id:grant-new");
  await app.press("id:dictionary-resource-dictionary");
  await app.waitFor("id:dictionary-add");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("id:grant-new");
});

test("model tree tools refresh clean tabs, locate nested models and protect drafts", async () => {
  const lane = origin + "/api/projects/demo";
  const model = { id: "order", name: "Order", folderId: "child", schema: { type: "object" } };
  const data = fixtureProject({
    modelFolders: [{ id: "parent", name: "Parent" }, { id: "child", name: "Child", parentId: "parent" }],
    dictionary: [model],
  });
  let disk = data;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: { ...server(), ["GET " + lane]: () => ({ body: disk }) },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  const refresh = "id:models-refresh", locate = "id:models-locate", expand = "id:models-expand";
  const item = "id:dictionary-tree-model-order";
  await app.waitFor(item);
  expect(app.layout(refresh)!.x).toBeLessThan(app.layout(locate)!.x);
  expect(app.layout(locate)!.x).toBeLessThan(app.layout(expand)!.x);
  await app.press(expand);
  expect(app.shows(item)).toBe(false);
  await app.press(expand);
  await app.press(item);
  await app.waitFor("label:模型名称");
  await app.press(expand);
  await app.press("id:dictionary-nav-models");
  await app.press(locate);
  await app.waitFor(item);
  expect(app.accessibility(expand)?.expanded).toBe(true);
  disk = fixtureProject({ ...data, dictionary: [{ ...model, name: "Updated" }] });
  await app.press(refresh);
  await app.waitFor("text:已刷新模型列表");
  expect(app.value("label:模型名称")).toBe("Updated");
  const reads = app.requests().filter((r) => r.url === lane).length;
  await app.clear("label:模型名称");
  await app.type("label:模型名称", "Draft");
  await app.press(refresh);
  await app.waitFor("text:请先保存当前项目草稿，再刷新模型列表");
  expect(app.value("label:模型名称")).toBe("Draft");
  expect(app.requests().filter((r) => r.url === lane).length).toBe(reads);
});

test("all models keeps its page when the tree collapses and resets on search", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 900, platform: "windows",
    network: server({
      modelFolders: [{ id: "schemas", name: "schemas" }],
      dictionary: Array.from({ length: 11 }, (_, index) => ({
        id: "row" + index, name: "Item " + index, folderId: "schemas", schema: {},
      })),
    }),
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.waitFor("id:models-select-page");
  expect(app.layout("id:dictionary-all-models")!.y).toBeLessThan(app.layout("id:dictionary-tree-folder-schemas")!.y);
  await app.press("id:models-select-page");
  await app.waitFor("text:已选 10 项 · 清除");
  await app.press("id:models-page-next");
  await app.waitFor("label:编辑模型 Item 10");
  await app.press("id:dictionary-nav-models");
  await app.waitFor("id:dictionary-tree-folder-schemas", { state: "gone" });
  expect(app.shows("label:编辑模型 Item 10")).toBe(true);
  await app.type("id:models-search", "Item 4");
  await app.waitFor("label:编辑模型 Item 4");
  expect(app.enabled("id:models-page-next")).toBe(false);
  expect(app.shows("text:已选 10 项 · 清除")).toBe(false);
  await app.press("id:models-search-clear");
  await app.press("id:models-page-size");
  await app.press("id:models-page-size-20");
  await app.waitFor("label:编辑模型 Item 10");
  expect(app.enabled("id:models-page-next")).toBe(false);
});

test("model aliases combine with folder filters and name sort stays local to the list", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: server({
      modelFolders: [{ id: "schemas", name: "schemas" }],
      dictionary: [
        { id: "route", name: "Navigation", alias: "Routing Alias", schema: {} },
        { id: "alpha", name: "Alpha", schema: {} },
      ],
    }),
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("id:models-sort-name");
  expect(app.layout("label:编辑模型 Alpha")!.y).toBeLessThan(app.layout("label:编辑模型 Navigation")!.y);

  await app.type("id:dictionary-model-search", "Routing Alias");
  await app.waitFor("label:编辑模型 Navigation");
  expect(app.shows("label:编辑模型 Alpha")).toBe(false);
  await app.press("id:models-filter-folders");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-field-1");
  await app.press("id:directory-filter-field-1-folderId");
  await app.press("id:directory-filter-values-1");
  await app.type("id:directory-filter-option-search-1", "no matching directory");
  await app.waitFor("text:没有匹配的选项");
  await app.clear("id:directory-filter-option-search-1");
  await app.press("id:directory-filter-option-1-schemas");
  await app.keyboard.press("Escape");
  await app.waitFor("text:无匹配的模型或目录");
  await app.press("id:directory-filter-operator-1");
  await app.press("id:directory-filter-operator-1-exclude");
  await app.waitFor("label:编辑模型 Navigation");
  expect(app.shows("label:编辑模型 Alpha")).toBe(false);
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

test("a visual model draft survives leaving the dictionary and refuses to apply an unfinished field", async () => {
  const app = await launch();
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.type("label:模型名称", "model draft");
  await app.press("label:添加根字段");
  await app.type("label:新字段名称", "field");
  await app.press("id:model-save");
  await app.waitFor("text:请先确认或取消正在添加的字段");
  await app.press("id:page-apis");
  await app.press("id:page-dictionary");
  await app.press("label:数据模型");
  expect(app.value("label:新字段名称")).toBe("field");
  await app.press("label:确认");
  await app.press("label:模型保存选项");
  await app.press("text:仅应用到项目草稿");
  await app.waitFor("id:dictionary-resource-tabs >> label:model draft");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("dictionary creation menus open four editors and model tabs preserve independent drafts", async () => {
  const app = await launch();
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-create-bottom");
  await app.press("role:menuitem[新建模型目录]");
  await app.type("label:目录名称", "模型分组");
  await app.press("id:share-confirm");
  await app.press("id:dictionary-tab-create");
  await app.press("role:menuitem[新建数据字段]");
  await app.waitFor("label:新建字典参数");
  await app.keyboard.press("escape");
  await app.press("id:dictionary-tab-create");
  await app.press("role:menuitem[新建数据库连接]");
  await app.waitFor("text:连接配置");
  await app.waitFor("id:grant-name");
  await app.keyboard.press("escape");
  await app.waitFor("id:grant-name", { state: "gone" });
  await app.press("id:dictionary-all-models");
  await app.press("label:在 模型分组 新建数据模型");
  await app.type("label:模型名称", "模型甲");
  await app.press("id:dictionary-tab-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.type("label:模型名称", "模型乙");
  await app.press("id:dictionary-resource-tabs >> label:模型甲");
  expect(app.value("label:模型名称")).toBe("模型甲");
  await app.press("label:关闭 模型乙");
  await app.waitFor("label:放弃修改");
  await app.press("label:放弃修改");
  expect(app.shows("id:dictionary-resource-tabs >> label:模型乙")).toBe(false);
  await app.press("id:model-save");
  await app.waitFor("text:已保存到本地");
  await app.press("label:删除模型");
  await app.waitFor("label:删除数据模型");
  await app.press("label:删除");
  await app.waitUntil(() => app.requests().filter((item) => item.method === "PUT").length >= 2);
  const lastSave = app.requests().filter((item) => item.method === "PUT").at(-1)!;
  expect(JSON.parse(lastSave.body!).dictionary).toEqual([]);
  expect(app.shows("id:dictionary-sidebar >> label:模型甲")).toBe(false);
});

test("native request schema edits preserve constraints, cancel atomically and require explicit project save", async () => {
  const app = await launch();
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.hover("id:design-body-card");
  await app.press("id:design-request-schema-inline");
  await app.waitFor("id:request-schema-json");
  const initial = {
    type: "object",
    properties: { id: { type: "string", format: "uuid" } },
    additionalProperties: false,
  };
  await app.clear("id:request-schema-json");
  await app.type("id:request-schema-json", JSON.stringify(initial));
  await app.hover("id:design-body-card");
  await app.press("id:visual-schema");
  await app.press("label:加字段 根结构");
  await app.type("id:schema-field-name", "discarded");
  await app.keyboard.press("escape");
  expect(JSON.parse(app.value("id:request-schema-json")!)).toEqual(initial);
  await app.hover("id:design-body-card");
  await app.press("id:visual-schema");
  await app.press("label:加字段 根结构");
  await app.type("id:schema-field-name", "invoice");
  await app.press("label:应用字段");
  await app.waitFor("label:编辑 invoice");
  await app.press("label:编辑 invoice");
  await app.type("label:字段说明", "发票编号");
  await app.press("label:必填");
  await app.press("label:范围、格式与枚举");
  await app.type("label:最短长度", "3");
  await app.press("id:share-window >> label:确定");
  const schema = {
    ...initial,
    properties: {
      ...initial.properties,
      invoice: { type: "string", description: "发票编号", minLength: 3 },
    },
    required: ["invoice"],
  };
  expect(JSON.parse(app.value("id:request-schema-json")!)).toEqual(schema);
  expect(app.requests().some((v) => v.method === "PUT")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const project = JSON.parse(
    app.requests().find((v) => v.method === "PUT")!.body!,
  );
  expect(project.requests[0].schema).toEqual(schema);
});

test("invalid native request schema survives tab navigation and blocks saving or sending until withdrawn", async () => {
  const app = await launch();
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.hover("id:design-body-card");
  await app.press("id:design-request-schema-inline");
  const initial = JSON.parse(app.value("id:request-schema-json")!);
  await app.clear("id:request-schema-json");
  await app.type("id:request-schema-json", "{incomplete");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:请先修正或撤回请求 JSON Schema");
  await app.press("label:调试");
  await app.press("id:send");
  expect(
    app
      .requests()
      .some((v) => v.url.endsWith("/execute") || v.method === "PUT"),
  ).toBe(false);
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  expect(app.value("id:request-schema-json")).toBe("{incomplete");
  await app.press("label:撤回 Schema 编辑");
  expect(JSON.parse(app.value("id:request-schema-json")!)).toEqual(initial);
});

test("design Raw uses the shared schema actions and keeps its dictionary beside the example", async () => {
  const schema = { type: "object", properties: { id: { type: "integer" } } };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 900, platform: "windows",
    network: {
      ...server({
        requests: [{ ...request, schema, body: "{}" }],
        parameterDictionary: [
          { id: "count", key: "count", type: "integer", default: 7, note: "次数" },
          { id: "name", key: "name", type: "string", example: "name", note: "名称" },
        ],
      }),
      ["POST " + origin + "/api/projects/demo/sample"]: (entry: StubRequest) => {
        expect(JSON.parse(entry.body!).schema).toEqual(schema);
        return { body: { sample: { id: 1 } } };
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.waitFor("id:design-request-schema-table");
  const tools = ["raw", "preview", "code", "import"].map((kind) => "id:design-request-schema-" + kind);
  await app.hover("id:design-request-schema-table");
  for (const tool of tools) expect(app.viewStyle(tool)?.opacity).toBe(1);
  expect(app.shows("id:visual-schema")).toBe(false);
  await app.press(tools[1]);
  const sample = "id:design-request-schema-preview-output";
  await app.waitUntil(() => app.value(sample)?.includes('"id": 1') === true);
  const structure = "id:design-request-schema-preview-schema";
  await app.waitFor(structure + " >> text:integer");
  expect(app.layout(structure)!.x + app.layout(structure)!.width).toBeLessThan(app.layout(sample)!.x + 2);
  expect(app.shows("id:share-confirm")).toBe(false);
  await app.press("id:design-request-schema-preview-refresh");
  await app.waitUntil(() => app.requests().filter((entry) => entry.url.endsWith("/sample")).length === 2);
  await app.press("id:share-window >> label:关闭");
  await app.hover("id:design-request-schema-table");
  await app.press(tools[2]);
  const modelCode = "id:design-request-schema-model-code";
  await app.waitFor(modelCode);
  await app.waitUntil(() => !!app.value(modelCode));
  expect(modelCodeRequests(app).at(-1)).toMatchObject({
    schemaMode: true, format: "typescript", name: "RequestBody", schema,
  });
  const options = app.layout("id:design-request-schema-code-settings")!;
  expect(options.x + options.width).toBeLessThan(app.layout(modelCode)!.x);
  expect(app.layout(modelCode)!.height).toBeGreaterThan(300);
  await app.press("id:share-confirm");
  expect(app.clipboard()).toBe(app.value(modelCode));
  await app.press("id:share-window >> label:取消");
  await app.hover("id:design-request-schema-table");
  await app.press(tools[3]);
  await app.waitFor("id:design-request-schema-import-source");
  await app.type("id:design-request-schema-import-source", '{"imported":true}');
  await app.press("id:design-request-schema-import-preview");
  await app.waitFor("label:导入预览");
  await app.press("id:share-confirm");
  await app.waitFor("id:design-request-schema-table >> text:boolean");

  await app.press("id:design-body-example");
  await app.waitFor("id:raw-dictionary-footer");
  expect(app.value("id:design-body-code")).toBe("{}");
  const exampleTab = app.layout("id:design-body-example")!;
  const generate = app.layout("id:generate-raw-body")!;
  expect(Math.abs(generate.y - exampleTab.y)).toBeLessThan(7);
  expect(app.layout("id:raw-helper-panel")!.x).toBeGreaterThan(app.layout("id:design-body-code")!.x);
  await app.type("id:raw-dictionary-search", "次数");
  expect(app.shows("id:raw-entry-name")).toBe(false);
  await app.press("id:raw-entry-count");
  expect(JSON.parse(app.value("id:design-body-code")!)).toEqual({ count: 7 });
  await app.press("id:raw-dictionary-help");
  await app.waitFor("text:/点击条目即可将字段和值插入 JSON 正文/");
  await app.keyboard.press("Escape");
  await app.press("id:raw-open-dictionary");
  await app.waitFor("id:share-window >> text:字典库");
  await app.press("id:share-window >> label:关闭");
  await app.press("id:raw-tab-dynamic");
  await app.waitFor("id:raw-action-fixed");
  await app.press("id:raw-helper-toggle");
  await app.waitFor("id:raw-helper-panel", { state: "gone" });
  await app.press("id:design-body-schema");
  await app.press("id:design-body-example");
  expect(app.shows("id:raw-helper-panel")).toBe(false);
  expect(app.requests().some((entry) => entry.method === "PUT" || entry.url.endsWith("/execute"))).toBe(false);
});

test("native raw design tabs link a project model and generate its example only on demand", async () => {
  const reference = "#/components/schemas/audit-envelope";
  const model = {
    id: "audit-envelope",
    name: "AuditEnvelope",
    schema: { type: "object", properties: { auditId: { const: "local" } } },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 611,
    platform: "windows",
    network: {
      ...server({ dictionary: [model] }),
      ["POST " + origin + "/api/projects/demo/sample"]: (entry: StubRequest) => {
        expect(JSON.parse(entry.body!).schema).toEqual({ $ref: reference });
        return { body: { sample: { auditId: "local" } } };
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.press("id:design-tab-body");
  await app.waitFor("id:design-body-schema");
  expect(app.shows("id:design-body-code")).toBe(false);

  const table = "id:design-request-schema-table";
  await app.waitFor(table + " >> text:根节点");
  expect(app.shows("id:request-schema-json")).toBe(false);
  async function openPicker() {
    await app.press(table + " >> id:mock-field-type-[]");
    await app.press("id:schema-reference-type");
  }
  await openPicker();
  await app.type("id:schema-reference-search", "no model by this name");
  await app.waitFor("text:暂无匹配模型");
  await app.keyboard.press("escape");
  expect(app.shows(table + " >> text:object")).toBe(true);
  await openPicker();
  await app.type("id:schema-reference-search", "envelope");
  await app.press("id:schema-reference-model-audit-envelope");
  await app.waitFor("id:request-schema-model-preview >> text:auditId");
  expect(app.requests().some((entry) => entry.url.endsWith("/sample"))).toBe(false);
  await app.press("id:design-body-example");
  await app.waitFor("id:design-body-code");
  expect(app.shows("id:request-schema-json")).toBe(false);
  await app.press("id:generate-raw-body");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(saved.requests[0].schema).toEqual({ $ref: reference });
  expect(JSON.parse(saved.requests[0].body)).toEqual({ auditId: "local" });
});

test("Header, Query and Body share the parameter table while public Header visibility leaves the draft intact", async () => {
  const requestWithForm = {
    ...request,
    bodyType: "form-data",
    form: [{ key: "bodyField", value: "body value", type: "text", enabled: true }],
    headers: [{ key: "X-Override", value: "own value", enabled: true }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: server({
      requests: [requestWithForm],
      settings: {
        globalParameters: {
          headers: [{ key: "Accept", value: "application/json" }, { key: "x-override", value: "global value" }],
        },
        folderParameters: { [request.folder]: { headers: [{ key: "X-Folder", value: "folder value" }] } },
      },
    }),
  });
  await app.waitFor("id:url");
  const checkDraftActions = async (prefix: string, index: number) => {
    const row = "id:" + prefix + "-row-" + index;
    const description = "id:" + prefix + "-description-library-" + index;
    const remove = "id:" + prefix + "-delete-" + index;
    await app.hover("id:method");
    expect(app.shows(row + " >> label:从字典添加")).toBe(false);
    expect(app.viewStyle(description)?.effectiveOpacity).toBe(0);
    expect(app.viewStyle(remove)?.effectiveOpacity).toBe(0);
    await app.hover(row);
    expect(app.viewStyle(description)?.effectiveOpacity).toBe(1);
    expect(app.viewStyle(remove)?.effectiveOpacity).toBe(1);
  };
  await app.press("label:设计");
  await app.waitFor("id:design-headers-parameter-table");
  await app.waitFor("id:public-param-key-4");
  const inherited = Array.from({ length: 5 }, (_, i) => app.value("id:public-param-value-" + i));
  expect(inherited).toContain("application/json");
  expect(inherited).toContain("folder value");
  expect(inherited.includes("global value")).toBe(false);
  await app.press("id:request-public-toggle");
  await app.waitFor("id:public-parameter-table", { state: "gone" });
  expect(app.value("id:design-headers-value-0")).toBe("own value");
  expect(app.shows("id:project-settings-sidebar")).toBe(false);
  await app.press("id:request-public-toggle");
  await app.waitFor("id:public-param-key-3");
  expect(app.value("id:public-param-key-3")).toBe("Accept");

  const headerHeight = app.layout("id:design-headers-row-0")!.height;
  await app.press("id:design-tab-query");
  await app.waitFor("id:design-query-parameter-table");
  expect(app.layout("id:design-query-row-0")!.height).toBe(headerHeight);
  const equalsButton = "id:design-query-empty-value-equals";
  const equals = app.layout(equalsButton)!;
  const valueHeading = app.layout("id:design-query-parameter-table >> text:参数值")!;
  expect(equals.x + equals.width).toBeLessThan(valueHeading.x);
  const equalsHint = "text:参数值为空时自动添加等号";
  expect(app.shows(equalsHint)).toBe(false);
  await app.hover(equalsButton);
  await app.waitFor(equalsHint);
  await app.type("id:design-query-key-0", "limit");
  await app.type("id:design-query-value-0", "42");
  await app.hover("id:design-query-row-0");
  await app.press("id:design-query-complete");
  await app.waitFor("id:form-bulk-source");
  expect(app.value("id:form-bulk-source")).toContain("limit:42");
  await app.keyboard.press("Escape");
  await app.press("id:design-tab-body");
  await app.waitFor("id:debug-form-parameter-table");
  await checkDraftActions("debug-form", 1);
  expect(app.layout("id:debug-form-row-0")!.height).toBe(headerHeight);
  expect(app.value("id:debug-form-key-0")).toBe("bodyField");

  await app.press("label:调试");
  await app.press("id:param-headers");
  await app.waitFor("id:debug-headers-parameter-table");
  await checkDraftActions("debug-headers", 1);
  expect(app.value("id:debug-headers-value-0")).toBe("own value");
  await app.press("id:param-query");
  await app.waitFor("id:debug-query-parameter-table");
  await checkDraftActions("debug-query", 1);
  expect(app.value("id:debug-query-value-0")).toBe("42");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const payload = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(payload.requests[0].headers).toEqual(requestWithForm.headers);
  expect(payload.requests[0].form).toEqual(requestWithForm.form);
});

test("Query offers the full type list before and after naming a parameter", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-query");
  const picker = "id:design-query-type-0";
  await app.press(picker);
  for (const type of ["object", "array", "null", "any", "allOf", "anyOf", "oneOf"])
    await app.waitFor("role:option[" + type + "]");
  expect(app.layout("role:option[oneOf]")!.clipped).toBe(false);
  await app.press("role:option[any]");
  await app.type("id:design-query-key-0", "filter");
  await app.waitFor(picker + " >> text:any");
  await app.press(picker);
  await app.press("role:option[array]");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!);
  expect(saved.requests[0].query[0].schema).toEqual({ type: "array" });
});

test("native design parameters keep name entry focused and discard only untouched URL-generated path rows", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, path: [] }] }),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-path");
  await app.waitFor("id:design-path-parameter-table");
  expect(app.shows("label:＋ 添加参数")).toBe(false);
  expect(app.shows("id:design-path-key-0")).toBe(false);
  await app.press("id:design-tab-query");
  await app.press("label:待命名 Query 参数必填");
  await app.press("id:design-tab-headers");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:/待命名 Query 参数选项未保存/");
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);
  await app.press("id:design-tab-query");
  await app.type("id:design-query-key-0", "invoice");
  await app.type("id:design-query-key-0", "Number");
  await app.type("id:design-query-value-0", "0");
  await app.press("label:空值 Query 参数添加等号");
  await app.clear("id:url");
  await app.type("id:url", "/orders/{orderId}/items/{itemId}");
  await app.press("id:design-tab-path");
  await app.waitFor("id:design-path-value-1");
  await app.type("id:design-path-value-0", "42");
  await app.press("label:调试");
  await app.press("id:param-path");
  await app.waitFor("id:design-path-value-1");
  expect(app.shows("label:＋ 添加参数")).toBe(false);
  expect(app.value("id:design-path-value-0")).toBe("42");
  await app.press("label:设计");
  await app.clear("id:url");
  await app.type("id:url", "/orders");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.query).toEqual([
    { key: "invoiceNumber", value: "0", enabled: true, required: true },
  ]);
  expect(saved.queryAddEqual).toBe(false);
  expect(saved.path).toEqual([
    {
      key: "orderId",
      value: "42",
      enabled: true,
      required: true,
      schema: { type: "string" },
    },
  ]);
});

test("native Path keeps a saved placeholder read-only and restores its authored value when rebound", async () => {
  const savedUrl = origin + "/audit/{orderId}";
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 611,
    platform: "windows",
    network: server({
      requests: [
        {
          ...request,
          url: savedUrl,
          path: [
            {
              key: "orderId",
              value: "A42",
              enabled: true,
              required: true,
              schema: { type: "string" },
            },
            { key: "manual", value: "leave it" },
          ],
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.press("id:design-tab-path");
  const key = "id:design-path-key-0";
  const value = "id:design-path-value-0";
  expect(app.accessibility(key)?.disabled).toBe(true);
  expect(app.accessibility("id:design-path-key-1")?.disabled).toBe(false);
  await app.clear("id:url");
  await app.type("id:url", origin + "/audit/fixed/{partId}");
  expect(app.accessibility(key)?.disabled).toBe(false);
  expect(app.value(value)).toBe("A42");
  expect(app.value("id:design-path-key-2")).toBe("partId");
  expect(app.accessibility("id:design-path-key-2")?.disabled).toBe(true);
  await app.clear("id:url");
  await app.type("id:url", savedUrl);
  expect(app.accessibility(key)?.disabled).toBe(true);
  expect(app.value(value)).toBe("A42");
  expect(app.value("id:design-path-value-1")).toBe("leave it");
  expect(app.shows("id:design-path-key-2")).toBe(false);
});

test("response settings migrate bound examples and retain independent media, invalid raw buffers and headers until explicit save", async () => {
  const source = {
    status: "200",
    mediaType: "application/json",
    name: "sample",
  };
  const response = {
    status: "200",
    description: "OK",
    content: {
      "application/json": { schema: { type: "object", properties: {} } },
      "text/plain": { schema: { type: "string" } },
    },
    extensions: { source: "original" },
  };
  const api = {
    ...request,
    openapiExampleBindingsVersion: 1,
    openapiExampleSources: [source],
    responses: [response],
    examples: [
      {
        name: "example",
        status: 200,
        headers: { "content-type": "application/json" },
        body: "{}",
        openapiExampleSource: source,
      },
    ],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: server({ requests: [api] }),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-response-view-settings");
  await app.clear("id:response-settings-status");
  await app.type("id:response-settings-status", "201");
  await app.press("id:design-response-view-headers");
  expect(app.shows("id:response-settings-status")).toBe(true);
  await app.keyboard.press("mod+s");
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);
  await app.press("id:apply-response-settings");
  await app.wait(100);
  await app.press("id:design-response-view-headers");
  await app.waitFor("id:response-header-parameter-table");
  expect(app.shows("label:使用 JSON 添加响应头")).toBe(false);
  await app.type("id:response-header-name", "X-Order");
  await app.type("id:response-header-example", "order-1");
  await app.press("id:apply-response-header");
  expect(app.shows("id:response-definitions")).toBe(false);
  await app.type("id:response-header-name", "X-Draft");
  await app.press("label:调试");
  await app.press("id:send");
  expect(app.requests().some((x) => x.url.endsWith("/execute"))).toBe(false);
  await app.press("label:设计");
  expect(app.value("id:response-header-name")).toBe("X-Draft");
  await app.press("label:取消");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.responses[0]).toEqual({
    ...response,
    status: "201",
    headers: { "X-Order": { schema: { type: "string" }, example: "order-1" } },
  });
  expect(saved.examples[0].openapiExampleSource.status).toBe("201");
  expect(saved.examples[0].status).toBe(201);
  expect(saved.openapiExampleSources[0].status).toBe("201");
});

test("design and Mock use the same response schema table and preserve the active response scope", async () => {
  const alternative = {
    status: "409",
    description: "冲突",
    content: { "application/json": { schema: { type: "boolean" } } },
  };
  const textContent = { schema: { type: "string" } };
  const jsonContent = {
    schema: { type: "object", properties: { id: { type: "integer" } } },
    example: { id: 1 },
  };
  const api = {
    ...request,
    responses: [{
      status: "200",
      description: "成功",
      content: { "application/json": jsonContent, "text/plain": textContent },
    }, alternative],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 900, platform: "linux",
    network: {
      ...server({ requests: [api] }),
      ["POST " + origin + "/api/projects/demo/mock-preview"]: { body: { status: 200, body: '{"id":1}', headers: {} } },
    },
  });
  const table = "id:design-response-schema-table >> ";
  const field = '["properties","id"]';
  const added = '["properties","count"]';
  await app.waitFor("id:url");
  await app.press("label:设计");
  expect(app.shows("label:编辑结构")).toBe(false);
  expect(app.shows(table + "id:mock-field-required-[]")).toBe(false);
  expect(app.viewStyle("id:design-response-raw")?.opacity).toBeLessThan(1);
  await app.hover("id:design-response-body-card");
  expect(app.viewStyle("id:design-response-raw")?.opacity).toBe(1);
  expect(app.viewStyle("id:design-response-preview")?.opacity).toBe(1);
  expect(app.viewStyle("id:design-response-code")?.opacity).toBe(1);
  expect(app.viewStyle("id:design-response-import")?.opacity).toBe(1);
  await app.press(table + "id:mock-field-required-" + field);
  await app.press(table + "label:添加相邻节点");
  await app.type(table + "label:新字段名称", "count");
  await app.press("id:design-response-1");
  expect(app.value(table + "label:新字段名称")).toBe("count");
  await app.press("label:调试");
  await app.press("label:设计");
  expect(app.value(table + "label:新字段名称")).toBe("count");
  await app.press(table + "id:mock-new-field-apply");
  await app.press(table + "id:mock-field-nullable-" + added);
  await app.hover("id:design-response-body-card");
  await app.press("id:design-response-code");
  await app.waitFor("id:design-response-model-code");
  await app.waitUntil(() => !!app.value("id:design-response-model-code"));
  expect(modelCodeRequests(app).at(-1)).toMatchObject({
    schemaMode: true, format: "typescript", name: "ResponseModel",
  });
  expect(modelCodeRequests(app).at(-1).schema.properties.count).toBeTruthy();
  await app.press("id:share-window >> label:取消");
  await app.hover("id:design-response-body-card");
  await app.press("id:design-response-preview");
  await app.waitFor("id:design-response-preview-output");
  await app.press("id:share-window >> label:关闭");
  await app.press("label:Mock");
  expect(app.shows("id:mock-response-panel-fallback >> id:mock-schema-row-" + added)).toBe(true);
  await app.press("label:设计");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((x) => x.method === "PUT")!.body!).requests[0];
  expect(saved.responses[1]).toEqual(alternative);
  expect(saved.responses[0].content["text/plain"]).toEqual(textContent);
  expect(saved.responses[0].content["application/json"].example).toEqual(jsonContent.example);
  expect(saved.responses[0].content["application/json"].schema).toMatchObject({
    type: "object", required: ["id"],
    properties: { id: { type: "integer" }, count: { type: ["string", "null"] } },
  });
});

test("native response examples validate JSON and route edits only to the active status and media", async () => {
  const responses = ["200", "409"].map((status) => ({
    status,
    description: "s" + status,
    content: { "application/json": { schema: { type: "object" } } },
  }));
  const app = await open("./workbench-fixture.tsx", {
    width: 520,
    height: 580,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          responses,
          examples: [{ name: "conflict", status: 409, body: "{}" }],
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.press("label:示例");
  await app.type("id:design-example-body", "[");
  await app.press("id:apply-response-example");
  await app.waitFor("text:JSON 响应示例正文无效");
  await app.press("id:design-response-1");
  expect(app.value("id:design-example-body")).toBe("[");
  await app.clear("id:design-example-body");
  await app.type("id:design-example-body", '{"ok":true}');
  await app.press("id:apply-response-example");
  await app.press("id:design-response-1");
  expect(app.value("id:design-example-body")).toBe("{}");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.examples.map((v: any) => [v.status, v.body])).toEqual([
    [409, "{}"],
    [200, '{"ok":true}'],
  ]);
});

test("native XML response example edits and previews keep the exact body scoped to 404 and its media", async () => {
  const xml = "<error>\n  <message>未找到</message>\n</error>";
  const json = { name: "Success", status: 200, body: "{}" };
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 611,
    platform: "windows",
    network: server({
      requests: [
        {
          ...request,
          responses: [
            {
              status: "200",
              description: "Success",
              content: { "application/json": {} },
            },
            {
              status: "404",
              description: "Missing",
              content: { "application/xml": {}, "text/html": {} },
            },
          ],
          examples: [json],
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.press("id:design-response-1");
  await app.press("id:design-response-body-examples");
  await app.press("id:design-example-expand");
  await app.type("id:design-example-expanded-body", "<cancelled/>");
  await app.keyboard.press("escape");
  expect(app.value("id:design-example-body")).toBe("");
  await app.press("id:design-example-expand");
  await app.type("id:design-example-expanded-body", xml);
  await app.press("label:应用到正文");
  expect(app.value("id:design-example-body")).toBe(xml);
  await app.press("id:design-response-0");
  await app.waitFor("text:/示例正文有未应用的修改/");
  expect(app.value("id:design-example-body")).toBe(xml);
  await app.press("id:apply-response-example");
  await app.press("id:design-example-preview");
  await app.waitFor("text:404 · application/xml");
  expect(app.value("id:design-example-preview-output")).toBe(xml);
  await app.keyboard.press("escape");
  await app.press("id:design-response-0");
  expect(app.value("id:design-example-body")).toBe("{}");
  await app.press("id:design-response-1");
  await app.press("label:响应 Content-Type");
  await app.press("label:text/html");
  expect(app.value("id:design-example-body")).toBe("");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(saved.requests[0].examples).toEqual([
    json,
    { name: "响应示例", status: 404, headers: { "content-type": "application/xml" }, body: xml },
  ]);
});

test("design response expectations default to an editable JSON root and use an anchored creation form", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: server(),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.waitFor("id:design-response-0 >> text:成功 (200)");
  await app.waitFor("id:design-response-1 >> text:失败 (404)");
  await app.waitFor("id:design-response-schema-table >> text:object");
  expect(app.accessibility("id:design-response-view-body")?.selected).toBe(true);
  expect(app.accessibility("id:design-response-body-schema")?.selected).toBe(true);
  await app.scroll("id:design-canvas", 190);
  expect(app.layout("id:design-response-body-schema >> text:数据结构")?.clipped).toBe(false);
  expect(app.layout("id:design-response-body-examples >> text:示例")?.clipped).toBe(false);

  await app.press("id:new-response-schema");
  await app.waitFor("id:new-response-expectation");
  const trigger = app.layout("id:new-response-schema")!;
  const form = app.layout("id:new-response-expectation")!;
  expect(form.y + form.height).toBeLessThan(trigger.y);
  expect(form.width).toBeLessThan(321);
  expect(app.value("id:response-schema-description")).toBe("成功");
  await app.waitFor("id:response-schema-status-presets >> text:200");
  await app.waitFor("id:response-schema-media-presets >> text:JSON");
  await app.press("id:confirm-response-expectation");
  await app.waitFor("text:此响应状态已存在，请编辑已有响应");
  await app.keyboard.press("Escape");
  await app.waitFor("id:new-response-expectation", { state: "gone" });
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);

  await app.press("id:new-response-schema");
  await app.press("id:response-schema-status-presets");
  await app.press("label:/201.*已创建/");
  await app.press("id:response-schema-media-presets");
  await app.press("role:option[自定义…]");
  await app.clear("id:response-schema-media");
  await app.type("id:response-schema-media", "application/problem+json");
  await app.press("id:confirm-response-expectation");
  await app.waitFor("id:new-response-expectation", { state: "gone" });
  await app.waitFor("id:design-response-2 >> text:成功 (201)");
  expect(app.accessibility("id:design-response-2")?.selected).toBe(true);
  await app.waitFor("id:design-response-schema-table >> text:object");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(saved.requests[0].responses.map((response: { status: string }) => response.status)).toEqual(["200", "404", "201"]);
  expect(saved.requests[0].responses[2].content["application/problem+json"].schema.type).toBe("object");
});

test("design response model picker, settings and delete work in the selected expectation", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: server({
      modelFolders: [{ id: "schemas", name: "schemas" }],
      dictionary: [
        { id: "route", name: "Routing Alias", folderId: "schemas", schema: { type: "string" } },
        { id: "count", name: "Count model", schema: { type: "integer" } },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  expect(app.shows("id:delete-response-expectation")).toBe(false);
  await app.press("id:mock-field-type-[]");
  expect(app.layout("id:schema-reference-type")!.y).toBeLessThan(app.layout("label:string")!.y);
  await app.press("id:schema-reference-type");
  await app.waitFor("id:schema-reference-panel");
  await app.press("id:schema-reference-source-tab");
  await app.waitFor("id:schema-reference-source");
  await app.press("id:schema-reference-basic");
  await app.type("id:schema-reference-search", "Routing");
  await app.waitFor("id:schema-reference-folder-schemas");
  expect(app.shows("id:schema-reference-model-count")).toBe(false);
  await app.press("id:schema-reference-model-route");
  await app.waitFor("id:schema-reference-panel", { state: "gone" });

  await app.press("id:design-response-1");
  const remove = app.layout("id:delete-response-expectation")!;
  expect(remove.x + remove.width).toBeLessThan(app.layout("id:new-response-schema")!.x);
  await app.press("id:design-response-view-settings");
  const y = app.layout("id:response-settings-description")!.y;
  for (const id of ["status", "media-presets", "delay"])
    expect(app.layout("id:response-settings-" + id)!.y).toBe(y);
  await app.press("id:response-settings-media-presets");
  await app.press("role:option[纯文本]");
  await app.clear("id:response-settings-delay");
  await app.type("id:response-settings-delay", "350");
  await app.press("id:apply-response-settings");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  let saves = app.requests().filter((entry) => entry.method === "PUT");
  const current = JSON.parse(saves[0].body!).requests[0];
  expect(current.responses[0].content["application/json"].schema).toEqual({ $ref: "#/components/schemas/route" });
  expect(Object.keys(current.responses[1].content)).toEqual(["text/plain"]);
  expect(current.responses[1]["x-local-mock-delay-ms"]).toBe(350);
  await app.press("id:delete-response-expectation");
  await chooseConfirmAction(app, "delete");
  await app.waitFor("id:design-response-1", { state: "gone" });
  expect(app.shows("id:delete-response-expectation")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().filter((entry) => entry.method === "PUT").length === 2);
  saves = app.requests().filter((entry) => entry.method === "PUT");
  expect(JSON.parse(saves[1].body!).requests[0].responses.map((entry: { status: string }) => entry.status)).toEqual(["200"]);
});

test("native response presets and overflow keep HTML search and edits in the selected response", async () => {
  const statuses = [
    ["200", "Success documented for the audit", "application/json"],
    ["404", "Missing order with XML detail", "application/xml"],
    ["201", "Binary fixture from the audit", "application/octet-stream"],
  ];
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 611,
    platform: "windows",
    network: server({
      requests: [{
        ...request,
        responses: statuses.map(([status, description, media]) => ({
          status, description, content: { [media]: {} },
        })),
      }],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:设计");
  await app.press("id:new-response-schema");
  await app.press("id:response-schema-status-presets");
  await app.press("label:/415.*不支持的媒体类型/");
  await app.waitFor("id:response-schema-status-presets >> text:415");
  await app.press("id:response-schema-media-presets");
  await app.press("role:option[HTML]");
  await app.waitFor("id:response-schema-media-presets >> text:HTML");
  await app.clear("id:response-schema-description");
  await app.type("id:response-schema-description", "Audit HTML fallback");
  await app.press("id:confirm-response-expectation");
  await app.press("id:design-response-overflow");
  await app.press("role:option[Success documented for the audit (200)]");
  await app.press("id:design-response-overflow");
  await app.press("role:option[Audit HTML fallback (415)]");
  await app.press("id:design-response-body-examples");
  await app.type("id:design-example-body", "<article>Audit fallback</article>");
  await app.hover("id:design-response-body-card");
  await app.press("id:design-example-find");
  await app.type("id:design-example-find-input", "fallback");
  await app.waitFor("text:1 处匹配");
  await app.press("label:切换替换栏");
  await app.type("id:design-example-replace-input", "alternative");
  await app.press("label:全部替换");
  const updated = "<article>Audit alternative</article>";
  expect(app.value("id:design-example-body")).toBe(updated);
  await app.keyboard.press("escape");
  expect(app.shows("id:design-example-find-input")).toBe(false);
  expect(app.value("id:design-example-body")).toBe(updated);
  await app.press("id:apply-response-example");
  await app.press("id:design-example-preview");
  await app.waitFor("text:415 · text/html");
  expect(app.value("id:design-example-preview-output")).toBe(updated);
});

test("narrow binary example expansion keeps validation and draft state with reduced motion", async () => {
  const media = "application/octet-stream";
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 613,
    platform: "windows",
    reducedMotion: true,
    network: server({
      requests: [{
        ...request,
        responses: [{
          status: "201",
          description: "Binary",
          content: { [media]: {} },
        }],
        examples: [{
          name: "Binary",
          status: 201,
          headers: { "content-type": media },
          bodyEncoding: "base64",
          body: "AP9BCg==",
        }],
      }],
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:compact-request-mode");
  await app.press("text:/^设计$/");
  await app.press("id:design-response-body-examples");
  await app.press("id:design-example-expand");
  await app.waitFor("id:design-example-expanded-encoding");
  await app.clear("id:design-example-expanded-body");
  await app.type("id:design-example-expanded-body", "AP9BCh==");
  await app.waitFor("text:请输入有效的标准 Base64 正文");
  await app.press("id:share-confirm");
  expect(app.value("id:design-example-expanded-body")).toBe("AP9BCh==");
  await app.keyboard.press("escape");
  await app.waitFor("id:design-example-body");
  expect(app.value("id:design-example-body")).toBe("AP9BCg==");
  await app.press("id:design-example-expand");
  await app.clear("id:design-example-expanded-body");
  await app.type("id:design-example-expanded-body", "AA==");
  await app.press("id:share-confirm");
  await app.waitFor("text:1 B");
  expect(app.value("id:design-example-body")).toBe("AA==");
  await app.press("id:apply-response-example");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((entry) => entry.method === "PUT")!.body!,
  ).requests[0].examples[0];
  expect(saved).toMatchObject({ body: "AA==", bodyEncoding: "base64" });
});

test("design request options keep invalid typed attributes local and preserve historical TLS and multipart fields", async () => {
  const api = {
    ...request,
    timeout: 15000,
    bodyType: "form-data",
    form: [
      {
        key: "upload",
        type: "file",
        requiresFile: true,
        value: "",
        filename: "project.json",
        description: "existing",
      },
    ],
    tls: { ca: "ROOT", extra: "preserved" },
    attributes: { archived: "retained" },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [api],
      settings: {
        attributes: [
          { key: "contact", type: "email", label: "联系人邮箱", enabled: true },
          { key: "count", type: "number", label: "数量", enabled: true },
        ],
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.type("label:联系人邮箱", "bad@");
  await app.keyboard.press("mod+s");
  expect(app.requests().some((x) => x.method === "PUT")).toBe(false);
  await app.type("label:联系人邮箱", "example.test");
  await app.type("label:数量", "0");
  expect(app.shows("id:design-request-options")).toBe(false);
  await app.press("id:request-options-open");
  await app.waitFor("id:request-options-panel");
  await app.clear("label:超时（ms）");
  await app.type("label:超时（ms）", "2500");
  await app.type("label:客户端证书（PEM）", "CERT");
  await app.keyboard.press("Escape");
  await app.press("id:design-tab-body");
  await app.press("label:urlencoded");
  await app.waitFor("text:/URLencoded 不支持文件/");
  expect(app.shows("id:debug-form-key-0")).toBe(true);
  expect(app.shows("id:request-schema-json")).toBe(false);
  await app.press("id:design-extra-request-schema");
  await app.waitFor("id:design-request-schema-table");
  await app.press("id:design-tab-headers");
  await app.hover("id:public-parameter-panel");
  await app.press("id:request-public-settings");
  await app.waitFor("id:project-settings-sidebar");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.timeout).toBe(2500);
  expect(saved.attributes).toEqual({
    archived: "retained",
    contact: "bad@example.test",
    count: 0,
  });
  expect(saved.tls).toEqual({ ca: "ROOT", extra: "preserved", cert: "CERT" });
  expect(saved.form).toEqual(api.form);
  expect(saved.bodyType).toBe("form-data");
});

test("design metadata edits folders, tags, and configured attributes while keeping service binding in request options", async () => {
  const api = {
    ...request,
    tags: ["已有标签"],
    serviceId: "primary",
    attributes: { auditPriority: "priority", archived: "retained" },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 900,
    platform: "windows",
    network: server({
      requests: [api, { ...request, id: "second", name: "其他接口", tags: ["可选标签"] }],
      servers: [{ id: "primary", name: "默认服务" }, { id: "secondary", name: "备用服务" }],
      folders: ["示例接口", "目标目录"],
      settings: {
        attributes: [
          { key: "auditPriority", type: "select", label: "auditPriority", options: [{ value: "priority", label: "Synthetic audit prio" }] },
          { key: "auditCoverage", type: "select", label: "auditCoverage", options: [{ value: "full", label: "Full" }] },
          { key: "archived", type: "string", label: "已停用字段", enabled: false },
        ],
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.waitFor("id:design-request-folder >> text:示例接口");
  await app.waitFor("id:design-attribute-auditPriority >> text:Synthetic audit prio");
  expect(app.shows("id:request-option-service")).toBe(false);
  expect(app.shows("label:已停用字段")).toBe(false);

  await app.press("id:design-request-folder");
  await app.press("role:option[目标目录]");
  await app.press("id:design-request-tags-input");
  await app.press("label:可选标签");
  await app.type("id:design-request-tags-input", "自建标签");
  await app.keyboard.press("Enter");
  await app.waitFor("label:移除标签 自建标签");
  await app.press("label:移除标签 已有标签");
  await app.press("id:design-attribute-auditCoverage");
  await app.press("role:option[Full]");
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);

  expect(app.shows("id:design-request-options")).toBe(false);
  await app.press("id:request-options-open");
  await app.waitFor("id:request-options-panel");
  await app.waitFor("id:request-option-service >> text:默认服务");
  await app.press("id:request-option-service");
  await app.press("role:option[备用服务]");
  await app.keyboard.press("Escape");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const save = app.requests().find((entry) => entry.method === "PUT")!;
  const saved = JSON.parse(save.body!).requests[0];
  expect(saved.folder).toBe("目标目录");
  expect(saved.tags).toEqual(["可选标签", "自建标签"]);
  expect(saved.attributes).toEqual({ auditPriority: "priority", auditCoverage: "full", archived: "retained" });
  expect(saved.serviceId).toBe("secondary");
});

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
  await app.clear("label:示例名称");
  await app.type("label:示例名称", "可用");
  await app.clear("label:示例状态码");
  await app.type("label:示例状态码", "700");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:响应状态须为100至599的整数");
  await app.clear("label:示例状态码");
  await app.type("label:示例状态码", "202");
  await app.clear("label:示例延迟");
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
  await app.waitFor("text:已保存到本地");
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
  await app.waitFor("text:已保存到本地");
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
  await app.clear(status);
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
  await app.clear("id:mock-response-raw-input");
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
  await app.clear("id:mock-settings-delay");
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
  await app.clear("id:mock-field-source");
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
  await app.clear("id:url");
  await app.type("id:url", origin + "/load-only");
  await app.press("label:调试");
  expect(app.value("id:url")).toBe(request.url);
  await app.press("label:一键压测");
  expect(app.value("id:url")).toBe(origin + "/load-only");
  await app.press("id:load-refresh");
  expect(app.value("id:url")).toBe(request.url);
  await app.clear("id:load-count");
  await app.type("id:load-count", "101");
  await app.press("id:load-start");
  await app.waitFor("text:并发数须为 1 至 10 的整数，轮次 × 并发数最多为 100 次请求");
  await app.clear("id:load-count");
  await app.type("id:load-count", "1");
  await app.clear("id:load-concurrency");
  await app.type("id:load-concurrency", "2");
  await app.press("id:load-mode-duration");
  expect(app.shows("id:load-count")).toBe(false);
  await app.clear("id:load-duration");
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
  await app.clear("id:case-name");
  await app.type("id:case-name", "原生订单");
  await app.clear("id:case-snapshot");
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
  await app.clear("id:case-name");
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
  await app.clear("id:assert-value-0");
  await app.type("id:assert-value-0", '{"ok":true}');
  await app.press("id:extract-tool-0");
  await app.waitFor("id:path-input");
  await app.clear("id:path-input");
  await app.type("id:path-input",'{"rows":[{"name":"Ada"}]}');
  await app.type("id:path-expression","$.rows[0].name");
  expect(app.value("id:path-result")).toBe('"Ada"');
  await app.keyboard.press("escape");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.clear("id:extract-group-2");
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
  await app.clear("id:extract-group-0");
  await app.type("id:extract-group-0","2");
  await app.clear("id:extract-group-1");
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
  await app.clear("id:literal-value-0");
  await app.type("id:literal-value-0", "%");
  await app.press("id:send");
  expect(app.requests().filter((v) => v.url.endsWith("/execute")).length).toBe(
    0,
  );
  await app.clear("id:literal-value-0");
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
  await app.clear("id:url");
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

async function openEnvironmentCookies(app: Awaited<ReturnType<typeof launch>>) {
  await app.press("id:open-environment-manager");
  await app.press("label:Cookie 管理器");
}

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
  await app.clear("id:cookie-line");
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
  await app.clear("id:auth-field-clientId");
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
  await app.clear("id:debug-example-body");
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
  await app.clear("id:example-name");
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
        body: outcomes[sends++],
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
  await app.clear("label:示例名称");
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
  await app.clear("label:JSON 数据结构");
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

test("native multipart composer keeps exact names, bytes and selection until an explicit conversion or send", async () => {
  const app = await launch();
  await app.waitFor("id:send");
  await app.press("label:form-data");
  await app.waitFor("id:debug-form-key-0");
  await app.compose("id:debug-form-key-0", "biao");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.compose("id:debug-form-key-0", "");
  await app.type("id:debug-form-key-0", "标题 +");
  await app.type("id:debug-form-value-0", "甲 & 乙");
  await app.press("id:debug-form-type-1");
  await app.press("text:file");
  await app.waitFor("id:debug-form-file-1");
  app.onPick(() => [
    { name: "像素.bin", data: new Uint8Array([0, 255, 128, 13, 10]) },
  ]);
  await app.press("id:debug-form-file-1");
  await app.waitFor("text:像素.bin");
  await app.type("id:debug-form-key-1", "upload");
  expect(app.picks()[0].maxSize).toBe(6 * 1024 * 1024);
  expect(app.shows("text:AP+ADQo=")).toBe(false);
  await app.hover("id:debug-form-value-cell-1");
  await app.press("label:编辑动态值 upload");
  await app.waitFor("text:文件参数不能配置动态文本值");
  await app.press("label:urlencoded");
  await app.waitFor(
    "text:URLencoded 不支持文件或 multipart 分项内容类型，请先处理对应表单字段。",
  );
  await app.press("id:debug-form-type-1");
  await app.keyboard.press("home");
  await app.keyboard.press("down");
  await app.keyboard.press("enter");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("text:像素.bin")).toBe(true);
  expect(
    app
      .requests()
      .some((x) => x.url.endsWith("/execute") || x.method === "PUT"),
  ).toBe(false);
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  await app.waitFor("text:200");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  const sent = JSON.parse(
    app.requests().find((x) => x.url.endsWith("/execute"))!.body!,
  ).request;
  expect(saved.form).toEqual(sent.form);
  expect(sent.form).toEqual([
    { key: "标题 +", value: "甲 & 乙", enabled: true, type: "text" },
    {
      key: "upload",
      value: "AP+ADQo=",
      enabled: true,
      type: "file",
      filename: "像素.bin",
      requiresFile: false,
    },
  ]);
  await app.press("id:debug-form-type-1");
  await app.keyboard.press("home");
  await app.keyboard.press("down");
  await app.keyboard.press("enter");
  await chooseConfirmAction(app, "change");
  await app.press("label:urlencoded");
  await app.waitFor("label:URLencoded 参数");
  expect(app.value("id:debug-form-value-1")).toBe("");
  await app.type("id:debug-form-value-1", "复用");
  await app.press("label:启用全部表单参数");
  await app.keyboard.press("mod+s");
  await app.waitUntil(
    () => app.requests().filter((x) => x.method === "PUT").length === 2,
  );
  const converted = JSON.parse(
    app.requests().filter((x) => x.method === "PUT")[1].body!,
  ).requests[0];
  expect(converted.bodyType).toBe("urlencoded");
  expect(converted.form).toEqual([
    { key: "标题 +", value: "甲 & 乙", enabled: false, type: "text" },
    { key: "upload", value: "复用", enabled: false, type: "text" },
  ]);
});
test("legacy URLencoded file rows keep their bytes private while native form edits preserve metadata and mixed selection", async () => {
  const legacy = {
    key: "legacy",
    type: "text",
    filename: "archive.bin",
    value: "REVBREJFRUY=",
    enabled: false,
  };
  const text = {
    key: "name",
    value: "19",
    enabled: true,
    description: "保留",
    required: true,
    schema: { type: "string" },
    schemaDefined: false,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "urlencoded", form: [legacy, text] }],
    }),
  });
  await app.waitFor("id:debug-form-type-0");
  expect(app.shows("id:debug-form-value-0")).toBe(false);
  expect(app.texts().includes(legacy.value)).toBe(false);
  expect(app.shows("id:debug-form-file-0")).toBe(false);
  await app.press("label:启用全部表单参数");
  await app.clear("id:debug-form-key-1");
  await app.type("id:debug-form-key-1", "renamed");
  await app.type("id:debug-form-key-2", "   ");
  await app.press("label:添加表单参数");
  expect(app.shows("id:debug-form-key-3")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.form).toEqual([
    { ...legacy, enabled: true },
    {
      key: "renamed",
      value: "19",
      enabled: true,
      description: "保留",
      required: true,
      schema: { type: "string" },
    },
  ]);
});

test("editing example-only form values preserves their undeclared status until a definition is applied", async () => {
  const form = ["value", "manual", "chosen"].map((key) => ({
    key,
    value: "source",
    schemaDefined: false,
    enabled: true,
  }));
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "urlencoded", form }],
      parameterDictionary: [
        {
          id: "saved",
          key: "dictionary",
          type: "string",
          description: "saved",
          example: "from dictionary",
        },
      ],
    }),
  });
  await app.waitFor("id:debug-form-value-0");
  await app.clear("id:debug-form-value-0");
  await app.type("id:debug-form-value-0", "edited");
  await app.hover("id:debug-form-row-1");
  await app.rightClick("id:debug-form-row-1");
  await app.press("label:定义参数 manual");
  await app.press("id:share-window >> label:保存");
  await app.hover("id:debug-form-row-2");
  await app.rightClick("id:debug-form-row-2");
  await app.press("label:为参数 3 选择字典项");
  await app.press("id:share-window >> label:应用");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() =>
    app.requests().some((item) => item.method === "PUT"),
  );
  const saved = JSON.parse(
    app.requests().find((item) => item.method === "PUT")!.body!,
  ).requests[0].form;
  expect(
    saved.map((item: any) => [
      item.key,
      item.value,
      Object.hasOwn(item, "schemaDefined"),
    ]),
  ).toEqual([
    ["value", "edited", true],
    ["manual", "source", false],
    ["dictionary", "from dictionary", false],
  ]);
  expect(saved[0].schemaDefined).toBe(false);
});

test("native form drafts retain staged values, part media, definitions and dictionary descriptions on send", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        requests: [{ ...request, bodyType: "form-data", form: [] }],
        globalVariables: { currentUser: "user-123" },
        parameterDictionary: [
          {
            id: "saved",
            key: "otherName",
            type: "integer",
            description: "当前用户标识",
            example: 99,
          },
        ],
        settings: {
          parameterDescriptions: [{ key: "comment", description: "评论" }],
        },
      }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: {
        body: { value: 23 },
      },
    },
  });
  await app.waitFor("id:debug-form-key-0");
  expect(app.shows("label:multipart 参数 >> text:/^描述$/")).toBe(true);
  expect(app.shows("label:multipart 参数 >> text:/^操作$/")).toBe(false);
  await app.type("id:debug-form-value-0", "备用用户");
  await app.press("id:debug-form-media-0");
  await app.press("text:application/json");
  await app.hover("id:debug-form-row-0");
  await app.press("id:debug-form-required-0");
  await app.press("id:debug-form-description-library-0");
  await app.waitFor("id:debug-form-description-library-entry-0");
  expect(app.shows("id:share-window")).toBe(false);
  await app.press("id:debug-form-description-library-entry-0");
  await app.type("label:搜索描述", "otherName");
  await app.press("id:share-window >> label:应用描述");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  expect(app.shows("id:share-window")).toBe(false);
  await app.press("id:debug-form-dynamic-mock");
  await app.waitFor("id:form-mock-input");
  expect(app.shows("text:暂无数据")).toBe(true);
  expect(app.shows("id:form-mock-dropdown")).toBe(false);
  await app.press("label:返回动态值来源");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-variable");
  await app.waitFor("id:form-variable-input");
  expect(app.shows("id:form-variable-dropdown")).toBe(false);
  await app.press("id:form-variable-input");
  await app.waitFor("id:form-variable-details >> text:user-123");
  expect(app.shows("id:form-variable-dropdown >> label:$guid")).toBe(true);
  await app.type("id:form-variable-input", "CuRrEnT");
  expect(app.shows("id:form-variable-dropdown >> label:$guid")).toBe(false);
  expect(app.shows("id:form-variable-dropdown >> label:currentUser")).toBe(true);
  await app.press("text:currentUser");
  expect(app.shows("id:form-variable-dropdown")).toBe(false);
  await app.press("label:替换");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.type("id:debug-form-key-0", "user");
  await app.hover("id:debug-form-name-cell-0");
  await app.press("id:debug-form-settings-0");
  await app.type("id:mock-field-settings-popover >> label:最短长度", "3");
  await app.press("id:mock-field-settings-apply");
  await app.hover("id:debug-form-row-0");
  await app.press("id:debug-form-convert");
  await app.waitFor("id:debug-form-model-code");
  await app.waitUntil(() => !!app.value("id:debug-form-model-code"));
  expect(app.value("id:debug-form-model-code")).toContain("user");
  await app.press("id:debug-form-import");
  await app.type("label:转换来源", '{"comment":"你好","count":2}');
  await app.press("id:share-window >> label:追加参数");
  await app.press("id:debug-form-type-2");
  await app.press("text:integer");
  await app.press("id:debug-form-media-2");
  const mediaOption = "role:option[application/json]";
  await app.waitFor(mediaOption);
  const defaultWidth = app.layout(mediaOption)!.width;
  await app.press("text:自定义内容类型…");
  await app.type("label:分项内容类型", "text/csv; charset=utf-8");
  await app.press("id:share-window >> label:应用");
  await app.press("id:debug-form-media-2");
  await app.waitFor(mediaOption);
  expect(app.layout(mediaOption)!.width).toBe(defaultWidth);
  await app.keyboard.press("Escape");
  await app.waitFor(mediaOption, { state: "gone" });
  await app.hover("id:debug-form-value-cell-2");
  await app.press("id:debug-form-dynamic-2");
  await app.press("id:debug-form-dynamic-mock");
  await app.waitFor("id:form-mock-input");
  await app.press("label:选择 Mock 规则");
  await app.press("label:基本变量");
  await app.press("text:整数  @integer(1,100)");
  await app.waitFor("text:/^23$/");
  await app.press("label:插入");
  expect(app.value("id:debug-form-value-2")).toBe("2{{@value:v1}}");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-complete");
  expect(app.shows("label:从字典补全描述")).toBe(false);
  await app.press("label:Raw JSON 格式");
  expect(app.value("id:form-bulk-source")).toContain('"comment": "你好"');
  await app.press("label:带描述");
  expect(app.value("id:form-bulk-source")).toContain('"description": "当前用户标识"');
  await app.press("id:form-bulk-copy");
  await app.press("id:share-confirm");
  await app.rightClick("id:debug-form-row-1");
  await app.press("text:下移");
  expect(app.value("id:debug-form-key-1")).toBe("count");
  const firstGrip = "id:debug-form-grip-0";
  const lastGrip = "id:debug-form-grip-2";
  await app.drag(lastGrip, {
    x: 0,
    y: app.layout(firstGrip)!.y - app.layout(lastGrip)!.y,
  });
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  await app.waitFor("text:200");
  const saved = JSON.parse(
    app.requests().find((item) => item.method === "PUT")!.body!,
  ).requests[0];
  const sent = JSON.parse(
    app.requests().find((item) => item.url.endsWith("/execute"))!.body!,
  ).request;
  expect(sent.form).toEqual(saved.form);
  expect(saved.form).toEqual([
    {
      enabled: true,
      key: "comment",
      type: "text",
      value: "你好",
    },
    {
      enabled: true,
      key: "user",
      type: "text",
      value: "备用用户",
      contentType: "application/json",
      required: true,
      description: "当前用户标识",
      schema: { type: "string", minLength: 3 },
      dynamic: { source: "variable", value: "currentUser", functions: [] },
    },
    {
      enabled: true,
      key: "count",
      type: "text",
      value: "2{{@value:v1}}",
      schema: { type: "integer" },
      contentType: "text/csv; charset=utf-8",
      dynamic: {
        source: "form-template",
        values: {
          v1: {
            source: "mock",
            value: "@integer(1,100)",
            type: "integer",
            functions: [],
          },
        },
      },
    },
  ]);
});

test("native form shares column settings and row editing between design and debug", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 950,
    platform: "linux",
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [{ key: "kept", value: "", enabled: true }] }] }),
  });
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-row-0");
  expect(app.shows("id:generate-form-body")).toBe(false);
  const typeLabel = app.layout("id:debug-form-type-0 >> text:string")!;
  expect(typeLabel.clipped).toBe(false);
  expect(typeLabel.width).toBeGreaterThanOrEqual(56);
  await app.press("id:debug-form-type-0");
  await app.waitFor("role:option[boolean]");
  const longest = app.layout("role:option[boolean]")!;
  expect(longest.width).toBeGreaterThanOrEqual(80);
  expect(longest.width).toBeLessThan(104);
  expect(longest.height).toBeLessThan(30);
  await app.keyboard.press("Escape");
  await app.waitFor("role:option[boolean]", { state: "gone" });
  await app.hover("id:debug-form-row-0");
  const grip = "id:debug-form-grip-0";
  expect(app.viewStyle(grip)?.effectiveOpacity).toBeGreaterThan(0);
  await app.drag(grip, { x: 48, y: 52 });
  await app.wait(200);
  expect(app.value("id:debug-form-key-0")).toBe("kept");
  await app.press("id:request-form-columns");
  for (const column of ["type", "description", "media"]) {
    await app.press("id:request-form-column-" + column);
  }
  await app.keyboard.press("Escape");
  expect(app.shows("id:debug-form-type-0")).toBe(false);
  expect(app.shows("id:debug-form-description-0")).toBe(false);
  expect(app.shows("id:debug-form-media-0")).toBe(false);
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.waitFor("id:debug-form-key-0");
  expect(app.shows("id:debug-form-description-0")).toBe(false);
  await app.type("id:debug-form-value-0", "updated in design");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-delete-1");
  expect(app.shows("id:debug-form-key-1")).toBe(false);
  await app.press("id:request-form-add-row");
  await app.type("id:debug-form-key-1", "temporary");
  await app.hover("id:debug-form-row-1");
  await app.press("id:debug-form-delete-1");
  expect(app.value("id:debug-form-key-1")).toBe("");
  await app.press("label:调试");
  await app.waitFor("id:debug-form-key-0");
  expect(app.value("id:debug-form-value-0")).toBe("updated in design");
  expect(app.shows("id:debug-form-type-0")).toBe(false);
});

test("native form name suggests dictionary matches without changing the other fields", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, bodyType: "form-data", form: [] }],
      parameterDictionary: [
        { id: "account", key: "accountId", description: "账户标识", type: "integer" },
        { id: "trace", key: "traceId", description: "链路标识", type: "string" },
      ],
    }),
  });
  const name = "id:debug-form-key-0";
  const suggestions = "id:debug-form-name-suggestions";
  const type = "id:debug-form-type-0";
  await app.waitFor(name);
  expect(app.viewStyle("id:debug-form-required-0")?.effectiveOpacity).toBe(1);
  await app.type("id:debug-form-value-0", "keep me");
  await app.hover(name);
  const nameHighlight = app.viewStyle(name)?.backgroundColor;
  expect(app.shows(suggestions)).toBe(false);
  await app.press(name);
  await app.waitFor(suggestions + " >> label:traceId");

  await app.keyboard.press("a");
  await app.keyboard.press("c");
  await app.keyboard.press("x");
  expect(app.value(name)).toBe("acx");
  expect(app.shows("text:暂无匹配参数")).toBe(true);
  expect(app.shows("label:字典库")).toBe(true);
  await app.keyboard.press("Backspace");
  await app.keyboard.press("c");
  expect(app.value(name)).toBe("acc");
  await app.keyboard.press("ArrowLeft");
  await app.keyboard.press("Backspace");
  expect(app.value(name)).toBe("ac");
  await app.keyboard.press("c");
  expect(app.value(name)).toBe("acc");
  await app.waitFor(suggestions + " >> label:accountId");
  expect(app.shows(suggestions + " >> label:traceId")).toBe(false);
  await app.press(suggestions + " >> label:accountId");
  expect(app.value(name)).toBe("accountId");
  expect(app.value("id:debug-form-value-0")).toBe("keep me");
  expect(app.shows(suggestions)).toBe(false);
  await app.hover(type);
  expect(app.viewStyle(name)?.backgroundColor).not.toBe(nameHighlight);
  expect(app.viewStyle(type)?.backgroundColor).toBe(nameHighlight);
  await app.press(name);
  await app.press("label:字典库");
  await app.waitFor("id:share-window >> text:字典库");
  await app.press("id:dictionary-tab-builtin");
  await app.waitFor("id:dictionary-parameter-search");
  await app.press("id:dictionary-tab-custom");
  await app.press("id:dictionary-add");
  await app.waitFor("id:dict-key");
  await app.type("id:dict-key", "libraryNewParameter");
  await app.press("id:share-confirm");
  await app.waitFor("id:share-window >> text:libraryNewParameter");
  await app.press("id:share-window >> label:关闭");
  expect(app.value(name)).toBe("accountId");
  expect(app.value("id:debug-form-value-0")).toBe("keep me");
  await app.type("id:debug-form-key-1", "manualParameter");
  expect(app.value("id:debug-form-key-1")).toBe("manualParameter");
  expect(app.shows("text:暂无匹配参数")).toBe(true);
});

test("native form source menus lead each row with a tile washed in the source colour", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [] }] }),
  });
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  // The original's source menu: 57px rows, each led by a 32px tile.
  for (const [source, color] of [
    ["variable", "#8353b6"],
    ["mock", "#2778b8"],
    ["fixed", "#137e72"],
    ["function", "#ad4f83"],
  ]) {
    const tile = "id:debug-form-dynamic-tile-" + source;
    expect([app.layout(tile)!.width, app.layout(tile)!.height]).toEqual([32, 32]);
    expect(app.viewStyle(tile)?.backgroundColor).toBe(color + "1a");
    expect(app.layout("id:debug-form-dynamic-" + source)!.height).toBe(57);
  }
  expect(app.layout("id:debug-form-dynamic-menu")!.height).toBe(236);
  await app.keyboard.press("Escape");
  await app.wait(500);

  await app.press("id:debug-form-description-library-0");
  await app.waitFor("id:debug-form-description-library-entry-0");
  expect(app.shows("text:从字典库中选取描述")).toBe(true);
  expect(app.layout("id:debug-form-description-library-entry-0")!.height).toBe(57);
  expect(app.viewStyle("id:debug-form-description-library-entry-0-tile")?.backgroundColor).toBe("#0e9f761a");
  await app.keyboard.press("Escape");
  await app.wait(500);
  expect(app.shows("id:debug-form-description-library-entry-0")).toBe(false);
});

test("header and query rows share the form's dynamic-value menu and replace their value whole", async () => {
  const headerTemplate = "Bearer {{token|upper}}!";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        requests: [
          {
            ...request,
            headers: [
              { key: "X-Token", value: "abc", enabled: true },
              {
                key: "X-Sign",
                value: "",
                enabled: true,
                dynamic: { source: "apipost-header-function", value: headerTemplate, functions: [] },
              },
            ],
            query: [{ key: "page", value: "1", enabled: true }],
          },
        ],
      }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: {
        body: { value: "preview-sample" },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("text:/^Header/");
  await app.waitFor("id:debug-headers-key-0");
  await app.hover("id:debug-headers-value-cell-0");
  await app.press("id:debug-headers-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  expect(app.shows("id:share-window")).toBe(false);
  for (const source of ["variable", "mock", "fixed", "function"])
    expect(app.shows("id:debug-form-dynamic-" + source)).toBe(true);
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  // Only a form row's value may hold several dynamic parts.
  expect(app.shows("label:替换")).toBe(true);
  expect(app.shows("label:插入")).toBe(false);
  await app.type("id:form-fixed-input", "header-dynamic");
  await app.press("label:替换");

  // A stored Apipost function template stays editable under its own group's name.
  await app.hover("id:debug-headers-value-cell-1");
  await app.press("id:debug-headers-dynamic-1");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("label:编辑 ApiPost Header 函数模板");
  await app.waitFor("label:应用动态值");
  expect(app.shows("text:ApiPost Header 函数模板")).toBe(true);
  await app.keyboard.press("Escape");
  await app.wait(600);

  // Each group offers the template the runtime accepts for it.
  await app.press("text:/^Query/");
  await app.waitFor("id:debug-query-key-0");
  await app.hover("id:debug-query-value-cell-0");
  await app.press("id:debug-query-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.press("id:debug-form-dynamic-function");
  await app.waitFor("id:form-function-search");
  await app.press("label:选择自定义函数");
  await app.waitFor("id:form-function-menu");
  expect(app.shows("label:使用 ApiPost Query 函数模板")).toBe(true);
  expect(app.shows("label:使用 ApiPost 表单函数模板")).toBe(false);
  await app.keyboard.press("Escape");
  await app.wait(600);

  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.headers).toEqual([
    {
      key: "X-Token",
      value: "abc",
      enabled: true,
      dynamic: { source: "fixed", value: "header-dynamic", functions: [] },
    },
    {
      key: "X-Sign",
      value: "",
      enabled: true,
      dynamic: {
        source: "apipost-header-function",
        value: headerTemplate,
        functions: [],
      },
    },
  ]);
});

// The Windows host judges a popup's room by the display rather than the window, so the popup
// places itself: a narrow window puts the rows at its right edge.
async function popupKeepsToTheWindow(height: number, least: number) {
  const app = await open("./workbench-fixture.tsx", {
    width: 800,
    height,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          headers: Array.from({ length: 12 }, (_, i) => ({
            key: "X-Row-" + i,
            value: "v" + i,
            enabled: true,
          })),
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  await app.press("text:/^Header/");
  await app.waitFor("id:debug-headers-key-0");
  // The lowest row that shows whole, and at least which.
  let low = 0;
  for (let i = 1; i < 12; i++) {
    const cell = app.layout("id:debug-headers-value-cell-" + i);
    if (cell && cell.y + cell.height <= height - 8) low = i;
  }
  expect(low).toBeGreaterThanOrEqual(least);
  // What shows of the popup: its content, its 10px padding and 1px border out from it.
  const shown = (selector: string) => {
    const { x, y, width, height: tall } = app.layout(selector)!;
    return { left: x - 11, top: y - 11, right: x + width + 11, bottom: y + tall + 11 };
  };
  for (const index of [0, low]) {
    await app.hover("id:debug-headers-value-cell-" + index);
    await app.press("id:debug-headers-dynamic-" + index);
    await app.waitFor("id:debug-form-dynamic-menu");
    const trigger = app.layout("id:debug-headers-dynamic-" + index)!,
      middle = trigger.y + trigger.height / 2,
      below = height - 8 - trigger.y,
      above = trigger.y + trigger.height - 8,
      centred = 2 * Math.min(middle, height - middle) - 16;
    // How it hangs on the row: centred while the whole panel fits there, otherwise the
    // longer way round, from the row's top or from its bottom.
    const hang =
      centred >= 534 || centred >= Math.max(below, above)
        ? "centre"
        : below >= above
          ? "top"
          : "bottom";
    for (const [selector, part] of [
      ["id:debug-form-dynamic-menu", "menu"],
      ["id:debug-form-dynamic-details", "panel"],
    ] as const) {
      if (part === "panel") {
        await app.press("id:debug-form-dynamic-fixed");
        await app.waitFor("id:form-fixed-input");
      }
      const frame = shown(selector);
      // Left of the row, inside the window, and on its row.
      expect(frame.right).toBeLessThanOrEqual(trigger.x);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.top).toBeGreaterThanOrEqual(0);
      expect(frame.bottom).toBeLessThanOrEqual(height);
      if (hang === "centre")
        expect(Math.abs((frame.top + frame.bottom) / 2 - middle)).toBeLessThanOrEqual(1);
      else if (hang === "top")
        expect(Math.abs(frame.top - trigger.y)).toBeLessThanOrEqual(1);
      else expect(frame.bottom).toBeLessThanOrEqual(trigger.y + trigger.height + 1);
    }
    // The panel takes the room there is: its buttons stay within reach.
    const replace = app.layout("label:替换")!;
    expect(replace.y).toBeGreaterThanOrEqual(10);
    expect(replace.y + replace.height).toBeLessThanOrEqual(height - 10);
    await app.keyboard.press("Escape");
    await app.wait(600);
  }
}
test("the dynamic-value popup keeps to the window from a row near its edges", async () => {
  await popupKeepsToTheWindow(900, 3);
});
test("the dynamic-value popup fits the shortest window", async () => {
  // The first row alone shows whole there, right above the window's bottom edge.
  await popupKeepsToTheWindow(540, 0);
});

test("native form dynamic source and panel animate in both directions", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: server({ requests: [{ ...request, bodyType: "form-data", form: [] }] }),
  });
  const menu = "id:debug-form-dynamic-menu";
  const details = "id:debug-form-dynamic-details";
  const content = "id:debug-form-dynamic-content";
  const fixed = "id:form-fixed-input";
  await app.waitFor("id:debug-form-key-0");
  await app.hover("id:debug-form-value-cell-0");
  await app.press("id:debug-form-dynamic-0");
  const menuHeight = app.layout(menu)!.height;
  await app.press("id:debug-form-dynamic-fixed");
  expect(app.shows(details)).toBe(false);
  await app.waitFor(details);
  expect(app.layout(details)!.height).toBe(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.wait(80);
  expect(app.layout(details)!.height).toBeGreaterThan(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.waitFor(fixed);
  const expandedHeight = app.layout(details)!.height;
  expect(expandedHeight).toBeGreaterThan(menuHeight);
  await app.press("label:返回动态值来源");
  expect(app.layout(details)!.height).toBe(expandedHeight);
  expect(app.viewStyle(content)?.opacity).toBe(0);
  expect(app.shows(menu)).toBe(false);
  await app.wait(235);
  expect(app.layout(details)!.height).toBeLessThan(expandedHeight);
  expect(app.layout(details)!.height).toBeGreaterThan(menuHeight);
  expect(app.shows(fixed)).toBe(false);
  await app.waitUntil(() => !app.shows(details));
  expect(app.shows(menu)).toBe(false);
  await app.waitFor(menu);
  expect(app.layout(menu)!.height).toBe(menuHeight);
  await app.press("id:debug-form-dynamic-function");
  await app.keyboard.press("Escape");
  await app.wait(500);
  expect(app.shows(details)).toBe(false);
  expect(app.shows(menu)).toBe(false);

  await app.press("id:debug-form-dynamic-0");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor(fixed);
  await app.press("label:返回动态值来源");
  await app.keyboard.press("Escape");
  await app.wait(600);
  expect(app.shows(details)).toBe(false);
  expect(app.shows(menu)).toBe(false);
});

test("native form configures Faker, ordered fixed transforms and custom functions from the row", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "linux",
    network: {
      ...server({ requests: [{ ...request, bodyType: "form-data", form: ["faker", "fixed", "custom"].map((key) => ({ key, value: "base-", enabled: true })) }] }),
      ["POST " + origin + "/api/projects/demo/dynamic-preview"]: { body: { value: "preview-sample" } },
      ["POST " + origin + "/api/projects/demo/function-preview"]: (input: StubRequest) => ({ body: { value: JSON.parse(input.body!).value, logs: [] } }),
    },
  });
  await app.waitFor("id:debug-form-value-0");
  async function openSource(index: number, source: "mock" | "fixed" | "function") {
    await app.hover("id:debug-form-value-cell-" + index);
    await app.press("id:debug-form-dynamic-" + index);
    await app.press("id:debug-form-dynamic-" + source);
    await app.waitFor({
      mock: "id:form-mock-input",
      fixed: "id:form-fixed-input",
      function: "id:form-function-search",
    }[source]);
  }
  await openSource(0, "mock");
  await app.press("label:选择 Mock 规则");
  await app.press("label:Faker");
  await app.press("label:Airline");
  await app.press("label:$fakerjs.Airline.aircraftType");
  await app.waitFor("text:preview-sample");
  await app.press("label:替换");
  await openSource(1, "fixed");
  await app.type("id:form-fixed-input", "Alpha 001");
  await app.press("label:添加处理函数");
  await app.press("id:share-window >> label:upper");
  await app.press("id:share-window >> label:添加");
  await app.waitFor("id:form-transform-0");
  await app.press("label:添加处理函数");
  await app.press("id:share-window >> label:concat");
  await app.press("id:share-window >> label:添加");
  await app.type("id:form-transform-1 >> label:拼接文本", "!");
  await app.press("label:插入");
  expect(app.value("id:debug-form-value-1")).toBe("base-{{@value:v1}}");
  await openSource(2, "function");
  await app.press("label:选择自定义函数");
  await app.press("id:form-function-menu >> label:自定义函数管理");
  await app.press("id:new-functions");
  await app.type("id:resource-input-name", "echo");
  await app.type("id:resource-input-description", "返回原文");
  await app.type("id:resource-input-input", "验证值");
  await app.press("id:share-window >> label:测试函数");
  await app.waitFor("text:/^验证值$/");
  await app.press("id:share-confirm");
  await app.waitFor("id:share-window >> text:fn_echo");
  await app.press("id:share-window >> id:share-confirm");
  await app.waitFor("id:form-function-search");
  await app.press("label:选择自定义函数");
  await app.press("label:fn_echo");
  await app.type("id:form-function-input", "调用入参");
  await app.press("label:替换");
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = JSON.parse(app.requests().find((item) => item.url.endsWith("/execute"))!.body!).request;
  expect(sent.form.map((entry: any) => entry.dynamic)).toEqual([
    { source: "faker", value: "$fakerjs.Airline.aircraftType", functions: [] },
    { source: "form-template", values: { v1: { source: "fixed", value: "Alpha 001", functions: [], formTransforms: [
      { kind: "builtin", name: "upper", args: [] }, { kind: "builtin", name: "concat", args: ["!"] },
    ] } } },
    { source: "fixed", value: "调用入参", functions: ["fn_echo"] },
  ]);
});

test("native body family keyboard controls keep the raw subtype and follow the responsive split panel", async () => {
  const app = await launch();
  await app.waitFor("label:Raw 格式");
  await app.press("label:Raw 格式");
  await app.press("text:Text");
  await app.press("label:raw");
  expect(app.shows("label:Raw 格式 >> text:Text")).toBe(true);
  await app.press("id:response-layout");
  await app.press("label:左右分屏");
  await app.waitFor("id:split-body-family");
  await app.press("id:split-body-family");
  await app.keyboard.press("Home");
  await app.keyboard.press("Enter");
  await app.waitFor("text:当前请求未包含 Body");
  await app.press("id:split-body-family");
  await app.keyboard.press("Home");
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Enter");
  await app.waitFor("id:debug-form-key-0");
  await app.type("id:debug-form-key-0", "via-keyboard");
  expect(app.shows("label:请求正文类型 >> text:form-data")).toBe(true);
  await app.press("id:split-body-family");
  await app.press("text:urlencoded");
  await app.waitFor("label:URLencoded 参数");
  expect(app.value("id:debug-form-key-0")).toBe("via-keyboard");
  await app.setViewport(430, 740);
  await app.waitFor("id:compact-body-family >> text:urlencoded");
  expect(app.shows("id:split-body-family")).toBe(false);
  expect(app.value("id:debug-form-key-0")).toBe("via-keyboard");
  await app.setViewport(1188, 848);
  await app.waitFor("id:split-body-family");
  expect(app.shows("id:split-body-family >> text:urlencoded")).toBe(true);
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
});

test("native wait validation follows its row across reorder, tabs and removal and blocks premature save or send", async () => {
  const app = await launch();
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  for (let i = 0; i < 2; i++) {
    await app.press("id:add-request-operation");
    await app.press("label:等待");
  }
  await app.clear("id:wait-ms-0");
  await app.type("id:wait-ms-0", "invalid");
  await app.press("label:下移操作 1");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await app.press("id:param-after");
  await app.keyboard.press("mod+s");
  await app.press("id:send");
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
  await app.press("id:param-before");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await app.press("label:删除等待 >> nth=1");
  await chooseConfirmAction(app, "cancel");
  expect(app.value("id:wait-ms-1")).toBe("invalid");
  await app.clear("id:wait-ms-1");
  await app.type("id:wait-ms-1", "9500");
  await app.waitFor("text:启用的前置等待累计不能超过 10000 毫秒");
  await app.press("label:启用等待 >> nth=0");
  await app.clear("id:wait-ms-1");
  await app.type("id:wait-ms-1", "9500");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.before.map((v: any) => [v.enabled, v.milliseconds])).toEqual([
    [false, 1000],
    [true, 9500],
  ]);
});

test("native script snippets insert after the selected line with Unicode and CRLF, and expanded editors apply only to the open stage", async () => {
  const source = "// 🌱已有行\r\n// 保留第二行";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, beforeScript: source }] }),
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.type("id:script-code", "");
  await app.keyboard.press("mod+home");
  await app.press("id:script-snippet-local-set");
  const inserted = 'pm.variables.set("exampleKey", "exampleValue");';
  const edited = "// 🌱已有行\r\n" + inserted + "\r\n// 保留第二行";
  const editorText = edited.replace(/\r\n/g, "\n");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.keyboard.press("mod+z");
  expect(app.value("id:script-code")).toBe(source.replace(/\r\n/g, "\n"));
  await app.keyboard.press("mod+shift+z");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.keyboard.press("mod+z");
  expect(app.value("id:script-code")).toBe(source.replace(/\r\n/g, "\n"));
  await app.press("id:script-snippet-local-set");
  expect(app.value("id:script-code")).toBe(editorText);
  await app.press("id:script-snippets");
  expect(app.shows("id:script-snippet-local-get")).toBe(false);
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", " discard");
  await app.keyboard.press("escape");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(app.value("id:script-code")).toBe(editorText);
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:自定义脚本");
  await app.waitFor("label:展开脚本编辑器");
  await app.press("label:展开脚本编辑器");
  await app.type("id:expanded-script-code", "// result");
  await app.keyboard.press("mod+s");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(
    app
      .requests()
      .some((x) => x.method === "PUT" || x.url.endsWith("/execute")),
  ).toBe(false);
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  await app.waitFor("id:script-snippet-status-ok");
  expect(app.value("id:script-code")).toBe("// result");
  await app.press("id:param-before");
  expect(app.shows("id:script-snippet-local-get")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.afterScript).toBe("// result");
  expect(saved.beforeScript).toBe(edited);
});

test("native database operation forms require explicit rebind and keep data editing independent from query execution", async () => {
  const original = {
    type: "database",
    connectionId: "expired",
    sql: 'SELECT ? AS "row.value"',
    parameters: ["old"],
    name: "value",
    path: '$.rows[0]["row.value"]',
    enabled: false,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ requests: [{ ...request, before: [original] }] }),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [{ id: "current", name: "会话只读", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:db-select-0");
  await app.press("label:编辑 / 重新绑定");
  await app.waitFor("id:operation-db-connection");
  expect(app.value("id:operation-db-sql")).toBe(original.sql);
  expect(app.value("label:结果JSON路径")).toBe(original.path);
  await app.press("label:保存查询");
  await app.waitFor("text:请明确选择一个已授权的会话连接");
  await app.press("id:operation-db-connection");
  await app.press("text:会话只读 · sqlite");
  await app.clear("id:operation-db-parameters");
  await app.type("id:operation-db-parameters", "[9e99]");
  await app.press("label:保存查询");
  await app.waitFor(
    "text:数据库参数数字须有限且整数须安全；精确数字请使用字符串",
  );
  await app.clear("id:operation-db-parameters");
  await app.type("id:operation-db-parameters", '["001",true]');
  await app.press("label:保存查询");
  await app.waitFor("id:share-window", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.before).toEqual([
    { ...original, connectionId: "current", parameters: ["001", true] },
  ]);
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  await app.waitFor("id:db-select-0");
  await app.press("id:db-select-0");
  await app.waitFor("text:会话只读");
  await app.keyboard.press("Escape");
  await app.waitFor("id:db-manage", { state: "gone" });
  expect(app.requests().filter((x) => x.method === "POST")).toEqual([]);
});
test("a post-request database operation opens nested connection setup without leaving the editor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [],
      },
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
    },
  });
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  expect(app.shows("text:配置数据库连接")).toBe(false);
  await app.waitUntil(() => app.shows("id:db-select-0") && app.enabled("id:db-select-0"));
  await app.press("id:db-select-0");
  await app.waitFor("text:暂无数据");
  await app.press("id:db-manage");
  await app.waitFor("id:grant-new");
  await app.press("id:grant-new");
  await app.waitFor("id:db-host");
  await app.type("id:db-host","default.local");
  await app.press("id:db-profile-dev");
  await app.waitFor("label:使用默认配置");
  expect(app.shows("id:db-host")).toBe(false);
  await app.press("label:单独配置");
  await app.waitFor("id:db-host");
  expect(app.value("id:db-host")).toBe("default.local");
  await app.clear("id:db-host");
  await app.type("id:db-host","dev.local");
  await app.press("label:使用默认配置");
  await app.waitFor("id:db-host", {state:"gone"});
  await app.press("label:单独配置");
  await app.waitFor("id:db-host");
  expect(app.value("id:db-host")).toBe("dev.local");
  await app.press("id:db-profile-default");
  expect(app.value("id:db-host")).toBe("default.local");
  await app.press("id:db-profile-dev");
  expect(app.value("id:db-host")).toBe("dev.local");
  await app.press("label:SSH");
  await app.waitFor("label:通过 SSH 连接");
  await app.keyboard.press("Escape");
  await app.waitFor("id:grant-engine",{state:"gone"});
  await app.waitFor("id:grant-new");
  await app.press("label:关闭");
  await app.waitFor("id:db-select-0");
  expect(app.requests().filter((x) => ["POST", "PUT"].includes(x.method))).toEqual([]);
});
test("a native session-connection list resolving after a tab change cannot open a stale HTTP operation editor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        delay: 1100,
        body: [{ id: "current", name: "只读", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:add-request-operation");
  await app.press("label:数据库");
  await app.press("id:param-after");
  await app.wait(1500);
  expect(app.shows("id:operation-db-connection")).toBe(false);
  expect(
    app.requests().some((x) => x.method === "PUT" || x.method === "POST"),
  ).toBe(false);
});

test("saved Markdown shares the API tab strip, opens in preview and applies metadata only to its project draft", async () => {
  const initial = {
    id: "guide",
    title: "项目说明",
    content: "# 本地文档\r\n\r\n😀 notes",
    folder: "",
    statusId: "old",
    attributes: { owner: "本机", disabled: "保留", custom: "原样" },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      documents: [initial],
      settings: {
        statuses: [{ id: "ready", name: "已完成" }],
        attributes: [
          { key: "owner", type: "string", label: "负责人" },
          { key: "disabled", type: "string", label: "已停用", enabled: false },
        ],
      },
    }),
  });
  await app.waitFor("id:sidebar-document-guide");
  await app.press("id:sidebar-document-guide");
  await app.waitFor("id:document-preview");
  expect(app.shows("id:send")).toBe(false);
  expect(app.shows("id:workspace-document-text")).toBe(false);
  expect(app.shows("id:workspace-document-share")).toBe(true);
  await app.press("id:workspace-document-settings");
  await app.waitFor("id:document-settings-title");
  await app.clear("id:document-settings-title");
  await app.type("id:document-settings-title", "放弃");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.shows("label:关闭 项目说明")).toBe(true);
  await app.press("id:workspace-document-settings");
  await app.waitFor("id:document-settings-title");
  await app.clear("id:document-settings-title");
  await app.type("id:document-settings-title", "修改标题");
  await app.clear("label:负责人");
  await app.type("label:负责人", "组二");
  await app.keyboard.press("mod+s");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.requests().filter((r) => r.method === "PUT")).toEqual([]);
  await app.press("id:workspace-document-toggle");
  await app.waitFor("id:workspace-document-text");
  const tool = app.layout("id:document-tool-image")!,
    source = app.layout("id:workspace-document-source")!,
    preview = app.layout("id:workspace-document-preview")!;
  expect([tool.y, tool.width, tool.height]).toEqual([182, 36, 32]);
  expect(tool.x >= source.x && tool.x + tool.width <= preview.x + preview.width && !tool.clipped).toBe(true);
  expect(source.y).toBe(preview.y);
  await app.press("id:http-tab-first");
  await app.waitFor("id:send");
  await app.press("id:document-tab-guide");
  await app.waitFor("id:workspace-document-text");
  await app.setViewport(430, 740);
  const small = app.layout("id:workspace-document-source")!,
    lower = app.layout("id:workspace-document-preview")!;
  expect(lower.y >= small.y + small.height - 1).toBe(true);
  expect(app.layout("id:workspace-document-toolbar")!.height).toBe(32);
  expect(app.layout("id:workspace-tab-strip")!.width).toBeGreaterThanOrEqual(100);
  expect(app.shows("id:sidebar-document-guide")).toBe(true);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const data = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!)
    .documents[0];
  expect(data).toMatchObject({
    ...initial,
    title: "修改标题",
    attributes: { owner: "组二", disabled: "保留", custom: "原样" },
  });
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
  await app.press("label:关闭 修改标题");
  await app.waitFor("id:send");
});

test("new Markdown stays off the sidebar until saved and a cancelled close preserves its editor and project", async () => {
  const app = await launch();
  await app.waitFor("id:add-request");
  await app.press("id:add-request");
  await app.press("text:Markdown");
  await app.waitFor("id:workspace-document-text");
  await app.press("id:workspace-document-share");
  await app.waitFor("text:请先保存文档");
  await app.type("id:workspace-document-text", "未保存的正文");
  await app.press("label:关闭 未命名Markdown文档");
  await chooseConfirmAction(app, "cancel");
  await app.waitFor("id:workspace-document-text");
  expect(app.value("id:workspace-document-text")).toBe("未保存的正文");
  await app.press("label:关闭 未命名Markdown文档");
  await chooseConfirmAction(app, "close");
  await app.waitFor("id:send");
  expect(app.shows("label:关闭 未命名Markdown文档")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  expect(
    JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!).documents,
  ).toEqual([]);
});

test("Markdown inserts a format at a Unicode caret, undoes it and refuses non-image bytes", async () => {
  const body = "标题😀",
    saved = { id: "format", title: "格式", content: body };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ documents: [saved] }),
  });
  await app.waitFor("id:sidebar-document-format");
  await app.press("id:sidebar-document-format");
  await app.press("id:workspace-document-toggle");
  await app.waitFor("id:workspace-document-text");
  await app.clear("id:workspace-document-text");
  await app.type("id:workspace-document-text", body);
  await app.press("id:document-tool-bold");
  await app.waitUntil(
    () => app.value("id:workspace-document-text") === body + "**文字**",
  );
  await app.keyboard.press("mod+z");
  await app.waitUntil(() => app.value("id:workspace-document-text") === body);
  await app.keyboard.press("mod+shift+z");
  await app.waitUntil(
    () => app.value("id:workspace-document-text") === body + "**文字**",
  );
  app.onPick(() => [
    { name: "bad.png", type: "image/png", data: new Uint8Array([1, 2, 3]) },
  ]);
  await app.press("id:document-tool-image");
  await app.waitUntil(() => app.picks().length === 1);
  expect(app.picks()[0].maxSize).toBe(131072);
  await app.waitFor("text:/PNG文件头无效|仅支持PNG.JPEG图片/");
  expect(app.value("id:workspace-document-text")).toBe(body + "**文字**");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("Markdown preview admits offline raster images and explicit links within the document budget", () => {
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJwAAAABJRU5ErkJggg==";
  const content =
    "# Guide\n\n![本地图](" +
    png +
    ")\n\n![外部图](https://example.invalid/no-fetch) [站点](https://example.invalid/guide) [邮件](mailto:team@example.invalid) [路径](file:///tmp/example)\n\n<span>原样</span>";
  const parsed = JSON.stringify(parseDocument(content));
  expect(parsed.includes(png)).toBe(true);
  expect(parsed.includes("https://example.invalid/no-fetch")).toBe(false);
  expect(parsed.includes("外部图")).toBe(true);
  expect(parsed.includes('"url":"https://example.invalid/guide"')).toBe(true);
  expect(parsed.includes('"url":"mailto:team@example.invalid"')).toBe(true);
  expect(parsed.includes('"url":"file:')).toBe(false);
  expect(parsed.includes("<span>原样</span>")).toBe(true);
  expect(
    JSON.stringify(parseDocument("a".repeat(262145))).includes(
      "文档超过256KiB预览限制",
    ),
  ).toBe(true);
});

test("raw helper filters the applicable dictionary and adds one JSON field without sending or saving", async () => {
  const original = { ...request, body: '{"keep":"原样"}' };
  const dictionary = [
    {
      id: "dept",
      key: "department",
      type: "string",
      description: "分组标记",
      example: "R&D",
    },
    { id: "cnt", key: "count", type: "integer", note: "次数", default: 0 },
  ];
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: server({ requests: [original], parameterDictionary: dictionary }),
  });
  await app.waitFor("id:raw-helper-toggle");
  await app.press("id:raw-helper-toggle");
  await app.waitFor("id:raw-helper-panel");
  const box = app.layout("id:raw-helper-panel")!;
  expect([box.x, box.y, box.width]).toEqual([1051, 315, 296]);
  await app.press("id:theme");
  await app.waitFor("id:raw-tab-dictionary");
  expect(app.layout("id:raw-helper-panel")).toEqual(box);
  await app.type("label:搜索参数、备注或描述", "次数");
  expect(app.shows("id:raw-entry-dept")).toBe(false);
  await app.press("id:raw-entry-cnt");
  expect(
    app.requests().filter((r) => r.method === "PUT" || r.method === "POST"),
  ).toEqual([]);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const r = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!)
    .requests[0];
  expect(JSON.parse(r.body)).toEqual({ keep: "原样", count: 0 });
  await app.press("id:raw-entry-cnt");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(1);
  await app.press("id:raw-tab-dynamic");
  await app.waitFor("id:raw-action-fixed");
  await app.setViewport(880, 680);
  await app.waitFor("text:插入环境变量");
  expect(app.shows("id:raw-action-fixed")).toBe(false);
  await app.setViewport(1363, 1023);
  await app.waitFor("id:raw-action-fixed");
});

test("raw helper applies fixed and mock body tokens only on confirmation and keeps declared owners and existing specs", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          body: "",
          bodyDynamic: {
            old: {
              source: "fixed",
              value: "旧",
              functions: [],
              format: "json",
            },
          },
        },
      ],
    }),
  });
  await app.waitFor("id:raw-helper-toggle");
  await app.press("id:raw-helper-toggle");
  await app.press("id:raw-tab-dynamic");
  await app.press("id:raw-action-fixed");
  await app.waitFor("id:raw-preset-search");
  const box = app.layout("id:raw-preset-frame")!;
  // The content frame lies inside the dialog's one-point border on each side.
  expect([
    Math.round(box.x - 1),
    Math.round(box.y - 1),
    box.width + 2,
    box.height + 2,
  ]).toEqual([696, 210, 360, 536]);
  await app.type("id:raw-preset-search", '临时 "原文"');
  await app.submit("id:raw-preset-search");
  expect(app.shows("id:raw-helper-preset")).toBe(true);
  expect(app.value("label:固定值预览")).toBe(JSON.stringify('临时 "原文"'));
  await app.keyboard.press("escape");
  await app.waitFor("id:raw-helper-preset", { state: "gone" });
  expect(
    app.requests().filter((r) => r.method === "PUT" || r.method === "POST"),
  ).toEqual([]);
  await app.press("id:raw-action-fixed");
  await app.type("id:raw-preset-search", " 测试😀 ");
  const token = app.value("label:表达式")!;
  await app.press("id:raw-preset-confirm");
  await app.waitFor("id:raw-helper-preset", { state: "gone" });
  await app.press("id:raw-action-mock");
  await app.type("id:raw-preset-search", "日期");
  await app.press("label:日期（年-月-日）");
  const mock = app.value("label:表达式")!;
  await app.press("id:raw-preset-confirm");
  await app.waitFor("id:raw-helper-preset", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.body).toBe(token + mock);
  expect(saved.bodyDynamic[token!.slice(9, -2)]).toMatchObject({
    source: "fixed",
    value: " 测试😀 ",
    functions: [],
    format: "json",
  });
  expect(saved.bodyDynamic[mock!.slice(9, -2)]).toMatchObject({
    source: "mock",
    type: "string",
    value: "@date()",
    format: "json",
  });
  expect(saved.bodyDynamic.old.value).toBe("旧");
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
});

test("raw helper lists variable names with active scope and protects a pending insert after a layout change", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [{ ...request, body: "", postmanCollectionId: "own" }],
      globalVariables: { same: "hidden-global", global: "hidden-global" },
      environments: [
        { id: "dev", name: "本地", variables: { same: "hidden-env" } },
        { id: "other", name: "备用", variables: { otherEnv: "hidden-other" } },
      ],
      postmanCollections: {
        version: 1,
        items: [
          {
            id: "own",
            variables: { member: "hidden-collection", same: "hidden-shadowed" },
          },
          { id: "another", variables: { outsider: "hidden-other" } },
        ],
      },
    }),
  });
  await app.waitFor("id:raw-helper-toggle");
  await app.press("id:raw-helper-toggle");
  await app.press("id:raw-tab-dynamic");
  await app.press("id:raw-action-variable");
  await app.waitFor("id:raw-helper-preset");
  expect(app.shows("text:集合变量")).toBe(true);
  expect(app.shows("text:环境变量")).toBe(true);
  expect(app.shows("label:outsider")).toBe(false);
  expect(app.shows("label:otherEnv")).toBe(false);
  expect(app.shows("text:hidden-env")).toBe(false);
  await app.type("id:raw-preset-search", "memb");
  await app.press("label:member");
  await app.setViewport(720, 600);
  await app.press("id:raw-preset-confirm");
  await app.waitFor("text:/正文、环境或项目草稿已变化/");
  await app.keyboard.press("escape");
  await app.setViewport(1188, 848);
  await app.waitFor("id:raw-action-variable");
  await app.press("id:raw-action-variable");
  await app.press("label:same");
  await app.press("id:raw-preset-confirm");
  await app.waitFor("id:raw-helper-preset", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const data = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(data.requests[0].body).toBe("{{same}}");
  expect(data.requests[0].bodyDynamic).toBe(undefined);
});

test("raw helper previews a stored rule in its owner scope and removes only that rule on explicit confirmation", async () => {
  const old = "{{@value:old}}",
    keep = "{{@value:keep}}";
  const functions = [{ name: "trim", code: "return String(value).trim()" }];
  const spec = {
    source: "fixed",
    value: "before",
    functions: [],
    format: "json",
    vendor: { id: 41 },
  };
  const path = origin + "/api/projects/demo/dynamic-preview";
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: {
      ...server({
        settings: { functions },
        requests: [
          {
            ...request,
            postmanCollectionId: "own",
            body: "[" + [old, keep, old].join(",") + "]",
            bodyDynamic: { old: spec, keep: { ...spec, value: "keep" } },
          },
        ],
      }),
      ["POST " + path]: { body: { value: "预览结果" } },
    },
  });
  await app.waitFor("id:raw-helper-toggle");
  await app.press("id:raw-helper-toggle");
  await app.press("id:raw-tab-dynamic");
  await app.press("label:编辑 old");
  expect(app.value("label:动态值内容")).toBe('"before"');
  await app.clear("label:动态值内容");
  await app.type("label:动态值内容", "broken");
  await app.press("id:project-form-submit");
  await app.waitFor("text:固定动态值必须是有效JSON");
  await app.clear("label:动态值内容");
  await app.type("label:动态值内容", '"  after "');
  await app.type("label:处理函数", "trim");
  await app.press("label:预览");
  await app.waitFor('text:"预览结果"');
  const preview = app.requests().find((r) => r.url === path);
  expect(JSON.parse(preview!.body!)).toMatchObject({
    environmentId: "dev",
    postmanCollectionId: "own",
    functions,
    spec: { ...spec, value: "  after ", functions: ["trim"] },
  });
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.keyboard.press("mod+s");
  const writes = () => app.requests().filter((r) => r.method === "PUT");
  await app.waitUntil(() => writes().length === 1);
  const first = JSON.parse(writes()[0].body!).requests[0];
  expect(first.body).toBe("[" + [old, keep, old].join(",") + "]");
  expect(first.bodyDynamic.old).toEqual({
    ...spec,
    value: "  after ",
    functions: ["trim"],
  });
  await app.press("label:编辑 old");
  await app.press("label:移除动态值");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => writes().length === 2);
  const saved = JSON.parse(writes()[1].body!).requests[0];
  expect(saved.body).toBe("[," + keep + ",]");
  expect(saved.bodyDynamic).toEqual({ keep: { ...spec, value: "keep" } });
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
});

test("workspace tabs follow opening order across kinds, arrow keys move in that order and closing selects a neighbor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1550,
    height: 925,
    platform: "linux",
    network: server({
      documents: [
        { id: "guide", title: "Guide", content: "# Guide", folder: "" },
      ],
    }),
  });
  await app.waitFor("id:http-tab-first");
  await app.press("id:sidebar-document-guide");
  await app.press("label:新建接口标签页");
  await app.press("id:new-request");
  await app.press("label:示例接口");
  await app.waitFor("id:folder-tab-示例接口");
  const positions = [
    "id:http-tab-first",
    "id:document-tab-guide",
    "label:未命名接口",
    "id:folder-tab-示例接口",
  ].map((s) => app.layout(s)!.x);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  await app.press("id:folder-tab-示例接口");
  await app.keyboard.press("ArrowLeft");
  await app.waitFor("id:send");
  await app.keyboard.press("ArrowLeft");
  await app.waitFor("id:document-preview");
  await app.press("id:close-tab-doc/guide");
  await app.waitFor("id:send");
  expect(app.accessibility("label:未命名接口")?.selected).toBe(true);
  await app.press("id:tab-list");
  await app.waitFor("id:workspace-list-http/first");
  await app.press("id:workspace-list-http/first");
  await app.waitUntil(
    () => app.accessibility("id:http-tab-first")?.selected === true,
  );
  expect(app.requests().some((r) => ["PUT", "POST"].includes(r.method))).toBe(
    false,
  );
});

test("workspace tab menu closes when keyboard focus moves to the next toolbar control", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "windows",
    network: server({
      documents: [
        { id: "guide", title: "Guide", content: "# Guide", folder: "" },
      ],
    }),
  });
  await app.waitFor("id:http-tab-first");
  await app.press("id:sidebar-document-guide");
  await app.press("id:tab-list");
  await app.waitFor("id:workspace-list-http/first");
  await app.keyboard.press("Tab");
  await app.waitFor("id:workspace-list-http/first", { state: "gone" });
  expect(app.accessibility("id:tab-list")?.expanded).toBe(false);
  await app.press("id:tab-actions");
  await app.waitFor("id:workspace-action-close-all");
  await app.keyboard.press("shift+tab");
  await app.waitFor("id:workspace-action-close-all", { state: "gone" });
  expect(app.accessibility("id:tab-actions")?.expanded).toBe(false);

  await app.press("id:tab-list");
  await app.keyboard.press("Home");
  await app.keyboard.press("Enter");
  await app.waitUntil(
    () => app.accessibility("id:http-tab-first")?.selected === true,
  );
});

test("workspace tab close confirmation returns keyboard focus to the same draft", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "windows",
    network: server(),
  });
  await app.waitFor("id:http-tab-first");
  await app.press("label:新建接口标签页");
  await app.press("id:new-request");
  const url = "http://127.0.0.1:1/tab-close-check";
  await app.type("id:url", url);
  await app.press("label:关闭 未命名接口");
  await app.waitFor("id:confirm-dialog");
  await app.keyboard.press("Escape");
  await app.waitFor("id:confirm-dialog", { state: "gone" });
  expect(app.value("id:url")).toBe(url);
  await app.keyboard.press("Enter");
  await app.waitFor("id:confirm-dialog");
  await app.keyboard.press("Escape");
  await app.waitFor("id:confirm-dialog", { state: "gone" });
  expect(app.value("id:url")).toBe(url);
  expect(app.requests().some((r) => ["PUT", "POST"].includes(r.method))).toBe(
    false,
  );
});

test("workspace tab actions ask before discarding an unpublished HTTP draft and publish only the acknowledged save", async () => {
  const app = await launch(1363, 1023);
  await app.waitFor("id:http-tab-first");
  async function add() {
    await app.press("label:新建接口标签页");
    await app.press("id:new-request");
    await app.waitFor("label:未命名接口");
  }
  async function action(id: string) {
    await app.press("id:tab-actions");
    await app.waitFor("id:workspace-action-" + id);
    await app.press("id:workspace-action-" + id);
  }
  await add();
  await app.press("id:http-tab-first");
  await action("close-others");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("label:未命名接口")).toBe(true);
  await action("force-others");
  await app.waitFor("label:未命名接口", { state: "gone" });
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await add();
  await app.type("id:url", "http://127.0.0.1:1/demo");
  await action("save");
  await app.waitFor("text:已保存打开的标签");
  const writes = app.requests().filter((r) => r.method === "PUT");
  expect(writes.length).toBe(1);
  expect(JSON.parse(writes[0].body!).requests.map((r: any) => r.url)).toEqual([
    request.url,
    "http://127.0.0.1:1/demo",
  ]);
  await action("close-all");
  await app.waitFor("id:welcome-title");
  await app.keyboard.press("enter");
  await app.waitFor("id:new-request");
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(1);
  expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
});

test("workspace welcome lays out its four real setup steps at desktop and phone widths and opens settings without enabling MCP", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: server({ requests: [] }),
  });
  await app.waitFor("id:welcome-card");
  const wide = app.layout("id:welcome-card")!;
  expect([Math.round(wide.x), wide.width]).toEqual([595, 620]);
  for (const id of ["welcome-add", "welcome-import"]) {
    const action = app.layout("id:" + id)!;
    expect(id === "welcome-add" ? action.y + action.height < wide.y : action.y >= wide.y + wide.height).toBe(true);
  }
  expect(wide.height).toBeGreaterThan(0);
  expect(app.layout("id:welcome-import")!.clipped).toBe(false);
  await app.setViewport(430, 760);
  const small = app.layout("id:welcome-card")!;
  expect([small.x, small.width]).toEqual([223, 187]);
  for (const id of ["welcome-add", "welcome-import"]) {
    const action = app.layout("id:" + id)!;
    expect(action.x + action.width <= small.x + small.width).toBe(true);
    expect(id === "welcome-add" ? action.y + action.height < small.y : action.y >= small.y + small.height).toBe(true);
  }
  await app.press("id:welcome-mcp");
  await app.waitFor("text:开启 MCP 服务");
  expect(
    app
      .requests()
      .some((r) => ["PUT", "POST", "PATCH", "DELETE"].includes(r.method)),
  ).toBe(false);
});

test("manual import exposes three keyboard sources, the original dialog bounds and a read-only opening", async () => {
  const app = await launch(1363, 1023);
  await openManualImport(app);
  await app.waitFor("id:manual-import-dialog");
  const rect = app.layout("id:manual-import-header")!;
  const footer = app.layout("id:manual-import-footer")!;
  expect([
    rect.width,
    rect.height,
    footer.height,
    Math.round(footer.y + footer.height - rect.y),
  ]).toEqual([1020, 50, 66, 764]);
  await app.press("id:import-source-interfaces");
  await app.keyboard.press("ArrowRight");
  await app.waitFor("label:选择备份 JSON");
  await app.type("id:manual-import-text", "待保留的粘贴");
  await app.press("id:import-source-apipost-directory");
  await app.waitFor("label:选择本地项目目录");
  expect(app.shows("id:manual-import-text")).toBe(false);
  await app.press("id:import-source-interfaces");
  expect(app.value("id:manual-import-text")).toBe("待保留的粘贴");
  await app.keyboard.press("mod+Enter");
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("id:manual-import-dialog"));
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

test("manual import preserves the pasted source after rejection and opens the confirmed request", async () => {
  const path = origin + "/api/projects/demo/import",
    source = '{\r\n  "name": "本地 😀"\r\n}';
  const imported = {
    ...request,
    id: "imported",
    name: "导入的新接口",
    url: "http://127.0.0.1:1/from-import",
  };
  const network = server();
  const original = fixtureProject();
  let replies = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...network,
      ["POST " + path]: () => {
        replies++;
        return replies === 1
          ? {
              status: 400,
              body: { error: "格式尚未通过", import_rejected: true },
            }
          : {
              body: { ...original, requests: [request, imported], revision: 2 },
            };
      },
    },
  });
  await openManualImport(app);
  await app.press("id:manual-import-submit");
  await app.waitFor("text:请选择本地文件或粘贴内容");
  await app.type("id:manual-import-text", "invalid");
  await app.press("id:manual-import-submit");
  await app.waitFor("text:格式尚未通过");
  expect(app.value("id:manual-import-text")).toBe("invalid");
  await app.clear("id:manual-import-text");
  await app.paste("id:manual-import-text", { text: source });
  expect(replies).toBe(1);
  await app.press("id:manual-import-submit");
  await app.waitFor("id:http-tab-imported");
  expect(app.value("id:url")).toBe(imported.url);
  expect(
    app
      .requests()
      .filter((r) => r.url === path)
      .map((r) => JSON.parse(r.body!).document),
  ).toEqual(["invalid", source.replaceAll("\r\n", "\n")]);
  expect(
    app
      .requests()
      .some((r) => r.url.endsWith("/execute") || r.method === "PUT"),
  ).toBe(false);
});

test("manual import keeps the chosen file across source changes and never previews or imports on selection", async () => {
  const path = origin + "/api/projects/demo/import",
    text = "  file content 😀\n";
  const app = await open("./workbench-fixture.tsx", {
    width: 430,
    height: 760,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + path]: {
        status: 400,
        body: { error: "已收到文件", import_rejected: true },
      },
    },
  });
  await openManualImport(app);
  await app.waitFor("id:manual-import-dialog");
  await app.type("id:manual-import-text", "ignored paste");
  app.onPick(() => [
    {
      name: "选择.json",
      type: "application/json",
      data: new TextEncoder().encode(text),
    },
  ]);
  await app.press("id:manual-import-file");
  await app.waitFor("id:manual-preview-openapi");
  await app.waitFor("id:manual-preview-apipost");
  await app.press("id:import-source-restore");
  expect(app.shows("id:manual-preview-apipost")).toBe(false);
  await app.press("id:import-source-interfaces");
  expect(app.value("id:manual-import-text")).toBe("ignored paste");
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
  await app.press("id:manual-import-submit");
  await app.waitFor("text:已收到文件");
  expect(JSON.parse(app.requests().find((r) => r.url === path)!.body!)).toEqual(
    { document: text },
  );
});

test("manual import blocks an uncertain duplicate until an explicit project reload", async () => {
  const path = origin + "/api/projects/demo/import";
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server(),
      ["POST " + path]: { status: 503, body: { error: "收据丢失" } },
    },
  });
  const openAndType = async () => {
    await openManualImport(app);
    await app.type("id:manual-import-text", "{}");
    await app.press("id:manual-import-submit");
  };
  await openAndType();
  await app.waitFor("text:/收据丢失.*重新加载/");
  await app.keyboard.press("Escape");
  await openAndType();
  await app.waitFor("text:/请重新加载原项目/");
  expect(app.requests().filter((r) => r.url === path).length).toBe(1);
  await app.keyboard.press("Escape");
  await app.press("label:重新加载项目");
  await app.waitUntil(
    () =>
      app
        .requests()
        .filter(
          (r) => r.method === "GET" && r.url === origin + "/api/projects/demo",
        ).length >= 2,
  );
  await openAndType();
  await app.waitFor("text:/收据丢失/");
  expect(app.requests().filter((r) => r.url === path).length).toBe(2);
});

test("manual import validates backup JSON before posting and adopts only the fresh project identity", async () => {
  const network = server(),
    original = fixtureProject();
  const copy = {
    ...original,
    id: "copy",
    name: "恢复的副本",
    requests: [
      { ...request, id: "restored", url: "http://127.0.0.1:1/restored" },
    ],
  };
  let restored = false;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...network,
      ["GET " + origin + "/api/projects"]: () => ({
        body: restored ? [original, copy] : [original],
      }),
      ["POST " + origin + "/api/restore"]: () => {
        restored = true;
        return { body: copy };
      },
      ["GET " + origin + "/api/projects/copy"]: { body: copy },
    },
  });
  await openManualImport(app);
  await app.press("id:import-source-restore");
  await app.type("id:manual-import-text", "[");
  await app.press("id:manual-import-submit");
  await app.waitFor("id:manual-import-error");
  expect(restored).toBe(false);
  await app.clear("id:manual-import-text");
  await app.type("id:manual-import-text", JSON.stringify({ name: "备份 😀" }));
  await app.press("id:manual-import-submit");
  await app.waitFor("id:http-tab-restored");
  expect(app.value("id:url")).toBe(copy.requests[0].url);
  expect(
    JSON.parse(app.requests().find((r) => r.url.endsWith("/restore"))!.body!),
  ).toEqual({ document: { name: "备份 😀" } });
  expect(app.shows("id:manual-import-dialog")).toBe(false);
});

test("manual import discards a delayed file preview when the user replaces its source or closes the form", async () => {
  const endpoint = origin + "/api/projects/demo/import-preview";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: {
      ...server(),
      ["POST " + endpoint]: {
        delay: 1100,
        status: 400,
        body: { error: "旧文件的预览错误" },
      },
    },
  });
  let filename = "旧文件.json";
  app.onPick(() => [
    {
      name: filename,
      type: "application/json",
      data: new TextEncoder().encode("{}"),
    },
  ]);
  await openManualImport(app);
  await app.press("id:manual-import-file");
  await app.waitFor("id:manual-preview-openapi");
  await app.press("id:manual-preview-openapi");
  await app.waitUntil(() => app.requests().some((r) => r.url === endpoint));
  filename = "替换文件.json";
  await app.press("id:manual-import-file");
  await app.waitFor("text:替换文件.json");
  await app.wait(1300);
  expect(app.shows("text:旧文件的预览错误")).toBe(false);
  expect(app.shows("id:import-review-content")).toBe(false);
  await app.press("id:manual-preview-apipost");
  await app.waitUntil(
    () => app.requests().filter((r) => r.url === endpoint).length === 2,
  );
  await app.keyboard.press("Escape");
  await app.wait(1300);
  expect(app.shows("id:manual-import-dialog")).toBe(false);
  expect(app.shows("text:旧文件的预览错误")).toBe(false);
  expect(
    app
      .requests()
      .filter((r) => r.method !== "GET")
      .map((r) => r.url),
  ).toEqual([endpoint, endpoint]);
});

test("Apipost import distinguishes current conflicts from a changed selection", async () => {
  const route = origin + "/api/projects/demo";
  const sources = [
    { key: "api:one", kind: "api", sourceName: "已经存在", dependencies: [] },
    { key: "api:two", kind: "api", sourceName: "需要处理", dependencies: [] },
    { key: "api:three", kind: "api", sourceName: "可以导入", dependencies: [] },
  ];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ configRevision: 5 }),
      ["POST " + route + "/import-preview"]: (request) => {
        const { selection } = JSON.parse(request.body!);
        const blockers: { key: string; code: string }[] = [];
        const items = sources.map((item, index) => {
          if (selection.mode === "explicit" && !selection.keys.includes(item.key))
            return { ...item, action: "skip", reason: "not_selected" };
          if (index === 2) return { ...item, action: "create" };
          blockers.push({ key: item.key, code: "resource_conflict" });
          return { ...item, action: "block", reason: "resource_conflict" };
        });
        return {
          body: {
            version: 1,
            configRevision: 5,
            expiresAt: Date.now() + 60000,
            sourceDigest: "fixture",
            counts: { created: 1, updated: 0, reused: 0, skipped: 2 - blockers.length, trashed: 0 },
            items,
            blockers,
            warnings: [],
            noOp: false,
            token: "fixture",
            historyImpact: { createdLineages: 1, addedSnapshots: 0, prunedSnapshots: 0 },
          },
        };
      },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-import");
  await app.press("id:import-source-apipost-file");
  app.onPick(() => [
    {
      name: "audit-scope.json",
      type: "application/json",
      data: new TextEncoder().encode("{}"),
    },
  ]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:audit-scope.json");
  await app.press("id:manual-import-submit");
  await app.waitFor("text:/有 2 处阻止导入的冲突/");
  expect(app.shows("text:冲突")).toBe(true);
  expect(app.shows("text:待更新")).toBe(false);
  expect(app.accessibility("id:project-form-submit")?.disabled).toBe(true);
  await app.press("text:已经存在");
  await app.waitFor("text:待更新");
  await app.press("id:import-review-refresh");
  await app.waitFor("text:/有 1 处阻止导入的冲突/");
  expect(app.shows("text:未选")).toBe(true);
  expect(app.accessibility("id:project-form-submit")?.disabled).toBe(true);
  await app.press("text:需要处理");
  await app.press("id:import-review-refresh");
  await app.waitFor("text:新增");
  expect(app.accessibility("id:project-form-submit")?.disabled).toBe(false);
  expect(app.requests().filter((entry) => entry.url === route + "/import-apply")).toEqual([]);
});

test("project menu opens settings import with aligned sources and independent URL and file controls", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: server(),
  });
  await app.waitFor("id:new-project");
  await app.press("id:new-project");
  await app.waitFor("id:project-menu-import");
  await app.press("id:project-menu-import");
  await app.waitFor("id:settings-file-import");
  expect(app.shows("id:manual-import-dialog")).toBe(false);
  expect(app.shows("id:settings-nav-import")).toBe(true);
  expect(app.shows("id:manual-import-url")).toBe(false);
  const card = (mode: string) => app.layout("id:import-source-" + mode)!;
  const first = card("interfaces");
  const second = card("openapi-url");
  expect(first.y).toBe(second.y);
  expect(second.x).toBeGreaterThan(first.x);
  expect(card("yapi-file").x).toBeGreaterThan(card("apifox-file").x);
  expect(card("yapi-file").y).toBe(first.y);
  expect(card("apipost-file").x).toBe(first.x);
  expect(card("apipost-file").y).toBeGreaterThan(first.y);
  expect(card("eolink-file").x).toBe(card("postman-file").x);
  expect(card("eolink-file").y).toBe(card("apizza-file").y);
  expect(card("restore").x).toBe(card("apifox-file").x);
  await app.press("id:import-source-openapi-url");
  await app.waitFor("id:manual-import-url");
  expect(app.shows("id:manual-import-file")).toBe(false);
  await app.press("id:import-destination-new");
  await app.waitFor("id:settings-import-project-path");
  await app.press("id:import-path-basePath");
  await app.press("id:import-destination-current");
  expect(app.shows("id:settings-import-project-path")).toBe(false);
  await app.setViewport(715, 766);
  await app.press("id:import-source-postman-file");
  const grid = app.layout("id:import-source-grid")!;
  expect(card("eolink-file").x + card("eolink-file").width).toBeLessThanOrEqual(grid.x + grid.width);
  app.onPick(() => [
    {
      name: "broken-postman.json",
      type: "application/json",
      data: new TextEncoder().encode('{"info":'),
    },
  ]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:broken-postman.json");
  await app.press("id:manual-import-submit");
  await app.waitFor("text:Postman 文件的 JSON 格式无效，请检查后重新选择。");
  expect(app.shows("text:broken-postman.json")).toBe(true);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

test("settings file sources keep the system folder independent of the file and open Markdown as a local draft", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 430,
    height: 760,
    platform: "linux",
    network: server(),
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-navigation");
  await app.press("text:导入项目（手动）");
  await app.waitFor("id:settings-file-import");
  const pick = app.layout("id:manual-import-file")!;
  expect(pick.height).toBe(154);
  expect(pick.width).toBe(app.layout("id:import-source-grid")!.width);
  await app.press("id:import-source-markdown-file");
  const doc = "## 收藏 😀";
  app.onPick(() => [
    {
      name: "新文档.md",
      type: "text/markdown",
      data: new TextEncoder().encode(doc),
    },
  ]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:新文档.md");
  await app.press("id:import-source-apipost-file");
  expect(app.shows("id:import-source-apipost-directory")).toBe(false);
  await app.press("id:import-method-apipost-directory");
  await app.waitFor("text:未选择目录");
  expect(app.shows("id:import-source-apipost-file")).toBe(true);
  await app.press("id:import-method-apipost-file");
  await app.waitFor("text:选择 Apipost 导出的接口或项目 JSON，预览范围后确认导入。");
  await app.press("id:import-source-markdown-file");
  await app.waitFor("text:新文档.md");
  await app.press("id:manual-import-submit");
  await app.waitFor("id:workspace-document-text");
  expect(app.value("id:workspace-document-text")).toBe(doc);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

async function openNativeProjectForm(app: Awaited<ReturnType<typeof open>>) {
  await app.waitFor("id:new-project");
  await app.press("id:new-project");
  await app.press("id:project-menu-create");
  await app.waitFor("id:create-project-name");
}

test("native creation matches the blue form, sends name, directory and multiline description once, and verifies adoption", async () => {
  const endpoint = origin + "/api/projects";
  const input = {
    name: "新目录 😀",
    directory: "/local/自选 目录",
    description: "两行 & 空格\n第二行",
  };
  const created = fixtureProject({
    ...input,
    id: "created",
    requests: [],
    configRevision: 1,
    _diskFingerprint: "new-on-disk",
  });
  let posted = false;
  const old = { id: "demo", name: "默认项目" };
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + endpoint]: () => ({
        body: posted ? [old, { id: created.id, name: created.name }] : [old],
      }),
      ["POST " + endpoint]: () => {
        posted = true;
        return { status: 201, body: created };
      },
      ["GET " + endpoint + "/created"]: { body: created },
    },
  });
  await app.waitFor("id:url");
  await openNativeProjectForm(app);
  const rect = (id: string) => {
    const b = app.layout("id:" + id)!;
    return [b.x, b.y, b.width, b.height].map(Math.round);
  };
  expect(rect("create-project-name")).toEqual([402, 403, 560, 32]);
  expect(rect("create-project-path")).toEqual([402, 486, 440, 32]);
  expect(rect("create-project-pick")).toEqual([850, 486, 112, 32]);
  expect(rect("create-project-description")).toEqual([402, 570, 560, 71]);
  await app.drag("id:create-description-height", { x: 0, y: 48 });
  expect(rect("create-project-description")[3]).toBe(119);
  await app.drag("id:create-description-height", { x: 0, y: -150 });
  expect(rect("create-project-description")[3]).toBe(71);
  await app.type("id:create-project-name", input.name);
  await app.type("id:create-project-path", "relative/path");
  await app.press("id:create-project-submit");
  await app.waitFor("id:create-project-path-error");
  expect(app.value("id:create-project-path")).toBe("relative/path");
  expect(app.storage()["project-create-needs-review"]).toBe(undefined);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
  await app.clear("id:create-project-path");
  await app.type("id:create-project-path", input.directory);
  await app.waitFor("id:create-project-path-error", { state: "gone" });
  await app.type("id:create-project-description", input.description);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
  await app.keyboard.press("mod+s");
  await app.waitFor("id:welcome-title");
  await app.waitUntil(() => !app.shows("id:create-project-dialog"));
  expect(app.storage()["native.project"]).toBe(created.id);
  expect(app.storage()["project-create-needs-review"]).toBe(undefined);
  expect(
    app
      .requests()
      .filter((r) => r.method !== "GET")
      .map((r) => [r.url, JSON.parse(r.body!)]),
  ).toEqual([[endpoint, input]]);
});

test("an unconfirmed native creation survives form dismissal and a restarted window until a successful explicit registry review", async () => {
  const url = origin + "/api/projects",
    key = "project-create-needs-review";
  const app = await open("./workbench-fixture.tsx", {
    width: 430,
    height: 760,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + url]: {
        status: 200,
        body: fixtureProject({
          name: "新项目",
          id: "wrong-status",
          requests: [],
          configRevision: 1,
          _diskFingerprint: "valid-looking",
        }),
      },
    },
  });
  await app.waitFor("id:url");
  await openNativeProjectForm(app);
  await app.press("id:create-project-submit");
  await app.waitFor("id:create-project-review");
  expect(app.enabled("id:create-project-submit")).toBe(false);
  expect(app.storage()[key]).toBe("1");
  await app.keyboard.press("Escape");
  await app.waitFor("id:url");
  const restarted = await open("./workbench-fixture.tsx", {
    width: 430,
    height: 760,
    platform: "linux",
    network: server(),
    storage: app.storage(),
  });
  await restarted.waitFor("id:url");
  await openNativeProjectForm(restarted);
  await restarted.waitFor("id:create-project-review");
  await restarted.keyboard.press("mod+s");
  expect(restarted.storage()[key]).toBe("1");
  await restarted.press("id:create-project-review");
  await restarted.waitFor("label:已核对，开始新的创建");
  expect(restarted.enabled("id:create-project-submit")).toBe(false);
  await restarted.press("id:create-project-review");
  await restarted.waitUntil(() =>
    restarted.enabled("id:create-project-submit"),
  );
  expect(restarted.storage()[key]).toBe(undefined);
  expect(restarted.requests().filter((r) => r.method !== "GET")).toEqual([]);
  expect(app.requests().filter((r) => r.method === "POST").length).toBe(1);
});

test("a native creation receipt arriving after Escape cannot open a project in a later form or cause a second POST", async () => {
  const endpoint = origin + "/api/projects",
    old = { id: "demo", name: "默认项目" };
  const created = fixtureProject({
    id: "pending",
    name: "新项目",
    requests: [],
    configRevision: 1,
    _diskFingerprint: "created-on-disk",
  });
  const app = await open("./workbench-fixture.tsx", {
    width: 1100,
    height: 800,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + endpoint]: { body: [old] },
      ["POST " + endpoint]: { status: 201, body: created, delay: 1050 },
    },
  });
  await app.waitFor("id:url");
  await openNativeProjectForm(app);
  await app.press("id:create-project-submit");
  await app.waitUntil(() =>
    app.requests().some((r) => r.method === "POST" && r.url === endpoint),
  );
  expect(app.storage()["project-create-needs-review"]).toBe("1");
  await app.keyboard.press("Escape");
  await openNativeProjectForm(app);
  await app.waitFor("id:create-project-review");
  await app.keyboard.press("mod+s");
  expect(app.storage()["native.project"]).toBe("demo");
  expect(app.requests().filter((r) => r.method === "POST").length).toBe(1);
  expect(app.requests().some((r) => r.url.endsWith("/projects/pending"))).toBe(
    false,
  );
});

test("the native resource tree swaps row actions on hover and expands or refreshes the sidebar", async () => {
  const lane = origin + "/api/projects/demo";
  const folder = "示例接口";
  const child = "子目录";
  const data = fixtureProject({ folders: [folder + "/" + child] });
  let disk = data;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: { ...server(), ["GET " + lane]: () => ({ body: disk }) },
  });
  const row = "id:tree-request-first",
    status = "id:tree-status-http/first",
    more = "id:tree-more-http/first",
    folderAdd = "id:tree-add-" + folder,
    folderMore = "id:tree-more-folder/" + folder,
    refresh = "id:sidebar-refresh",
    locate = "id:locate-request",
    expand = "id:sidebar-expand";
  await app.waitFor(row);
  expect(app.layout("id:open-all-interfaces")!.x).toBe(app.layout(row)!.x);
  expect(app.layout(refresh)!.x).toBeLessThan(app.layout(locate)!.x);
  expect(app.layout(locate)!.x).toBeLessThan(app.layout(expand)!.x);
  await app.hover(locate);
  expect(app.shows(more)).toBe(false);
  expect(app.shows(folderAdd)).toBe(false);
  expect(app.shows(folderMore)).toBe(false);
  const dot = app.layout(status)!;
  await app.press(locate);
  await app.waitFor(more);
  await app.keyboard.press("Tab");
  expect(app.shows(status)).toBe(false);
  expect(app.shows(more)).toBe(true);
  await app.keyboard.press("Enter");
  await app.waitFor("id:tree-action-clone");
  await app.keyboard.press("Escape");
  await app.waitFor("id:tree-action-clone", { state: "gone" });
  await app.hover(row);
  await app.waitFor(more);
  expect(app.shows(status)).toBe(false);
  const actions = app.layout(more)!;
  expect(actions.x + actions.width / 2).toBe(dot.x + dot.width / 2);
  expect(actions.y + actions.height / 2).toBe(dot.y + dot.height / 2);
  const folderRow = "id:tree-row-folder/" + folder;
  const folderInk = () => app.spanStyle(folderRow + " >> text:" + folder).color;
  const idleInk = folderInk();
  const idleFill = app.viewStyle(folderRow)?.backgroundColor;
  await app.keyboard.press("Tab");
  await app.hover("id:tree-folder-" + folder);
  await app.waitFor(folderMore);
  const hoverInk = folderInk();
  expect(hoverInk).not.toBe(idleInk);
  expect(app.shows(folderAdd)).toBe(true);
  await app.hover(folderAdd);
  expect(app.shows(folderMore)).toBe(true);
  expect(folderInk()).toBe(hoverInk);
  expect(app.viewStyle(folderRow)?.backgroundColor).toBe(idleFill);
  await app.hover("id:tree-toggle-" + folder);
  expect(folderInk()).toBe(hoverInk);
  expect(app.viewStyle(folderRow)?.backgroundColor).toBe(idleFill);
  expect(app.shows(status)).toBe(true);
  expect(app.shows(more)).toBe(false);
  await app.hover(locate);
  expect(folderInk()).toBe(idleInk);
  expect(app.shows(folderAdd)).toBe(false);
  expect(app.shows(folderMore)).toBe(false);

  await app.press("id:tree-toggle-" + folder + "/" + child);
  await app.press("id:tree-toggle-" + folder);
  expect(app.shows(row)).toBe(false);
  await app.press(expand);
  await app.waitFor(row);
  expect(app.accessibility(expand)?.expanded).toBe(true);
  expect(app.accessibility("id:tree-toggle-" + folder + "/" + child)?.expanded).toBe(true);
  await app.press(expand);
  expect(app.accessibility(expand)?.expanded).toBe(false);
  expect(app.shows(row)).toBe(false);
  await app.press(expand);

  disk = { ...data, requests: [...data.requests, { ...request, id: "refreshed", name: "新保存的接口" }] };
  await app.press(refresh);
  await app.waitFor("id:tree-request-refreshed");
  const reads = app.requests().filter((entry) => entry.url === lane).length;
  await app.clear("id:request-name");
  await app.type("id:request-name", "未保存的名字");
  await app.press(refresh);
  await app.waitFor("text:请先保存当前项目草稿，再刷新接口列表");
  expect(app.value("id:request-name")).toBe("未保存的名字");
  expect(app.requests().filter((entry) => entry.url === lane).length).toBe(reads);
});

test("the native resource tree mouse drag reorders siblings and moves folders and APIs without a timed hold", async () => {
  const first = "id:tree-request-first", second = "id:tree-request-second";
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 900,
    platform: "linux",
    reducedMotion: true,
    network: server({
      folders: ["来源", "目标"],
      requests: [
        { ...request, folder: "来源" },
        { ...request, id: "second", name: "第二个接口", folder: "来源" },
      ],
    }),
  });
  await app.waitFor(first);
  const y = (selector: string) => app.layout(selector)!.y;
  const move = (from: string, to: string, dy = 0) => ({ x: 0, y: y(to) - y(from) + dy });
  await app.press(second);
  expect(app.value("id:request-name")).toBe("第二个接口");
  await app.dragAndHold(first, { x: 0, y: 0 });
  try {
    await app.wait(500);
    expect(app.shows("id:tree-drag-preview")).toBe(false);
  } finally {
    await app.drop();
  }
  await app.dragAndHold(first, { x: 8, y: 0 });
  try {
    await app.waitFor("id:tree-drag-preview", { timeout: 1200 });
  } finally {
    await app.drop();
  }
  expect(y(first)).toBeLessThan(y(second));
  await app.drag(first, move(first, second, 10));
  await app.waitUntil(() => y(first) > y(second));

  const source = "id:tree-folder-来源", target = "id:tree-folder-目标";
  await app.drag(source, move(source, target, 11));
  await app.waitUntil(() => y(source) > y(target));
  await app.press("id:tree-toggle-目标");
  await app.drag(source, move(source, target));
  const nested = "id:tree-folder-目标/来源";
  await app.waitFor(nested);
  expect(y(second)).toBeLessThan(y(first));

  await app.drag(target, move(target, nested));
  expect(app.shows(target)).toBe(true);
  expect(app.shows(nested)).toBe(true);
  await app.drag(first, move(first, target));
  await app.waitUntil(() => y(first) < y(nested));
  await app.drag(first, move(first, "id:sidebar-new"));
  await app.waitFor("text:已移动，请保存项目");
  await app.press("id:save-project");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(app.requests().find((entry) => entry.method === "PUT")!.body!);
  expect(saved.folders).toContain("目标/来源");
  expect(saved.requests.map(({ folder }: { folder: string }) => folder)).toEqual(["", "目标/来源"]);
  expect(saved.settings.workspaceTreeOrder).toEqual(["http/second", "http/first", "folder/目标", "folder/目标/来源"]);
});

async function filterTree(app: Awaited<ReturnType<typeof launch>>, kind: string, id: number) {
  await app.press("id:tree-type");
  if (app.enabled("id:directory-filter-clear")) await app.press("id:directory-filter-clear");
  if (kind !== "all") {
    await app.press("id:directory-filter-add");
    await app.press("id:directory-filter-values-" + id);
    await app.press("id:directory-filter-option-" + id + "-" + kind);
    await app.keyboard.press("Escape");
  }
  await app.keyboard.press("Escape");
}

test("the native resource tree preserves row spacing, collapsed folders and a located HTTP draft across types and sizes", async () => {
  const fixture = workspaceTreeFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server(fixture),
  });
  const doc = "id:sidebar-document-fixture-document",
    root = "id:tree-request-verification",
    child = "id:tree-request-create",
    toggle = "id:tree-toggle-示例接口",
    search = "id:tree-search";
  await app.waitFor(child);
  const coords = (selector: string) => {
    const { x, y, width, height } = app.layout(selector)!;
    return [x, y, width, height];
  };
  expect(app.shows("id:workspace-card >> id:workspace-tree-sidebar")).toBe(
    true,
  );
  expect(!!app.viewStyle("id:workspace-tree-sidebar")?.backgroundColor).toBe(
    true,
  );
  const entries = [doc, toggle, child, "id:tree-request-read", "id:tree-request-update",
    "id:tree-request-remove", "id:tree-sse-sse-sample", root];
  const checkRowSpacing = () => {
    const rows = entries.map((selector) => app.layout(selector)!);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].y - (rows[i - 1].y + rows[i - 1].height)).toBe(4);
    }
    expect(coords("id:sidebar-new")[1] - (rows.at(-1)!.y + rows.at(-1)!.height)).toBe(8);
  };
  checkRowSpacing();
  expect(coords(doc)).toEqual([62, 132, 371, 26]);
  const checkLeafSpacing = () => {
    const badge = app.layout("id:tree-badge-http/create")!,
      title = app.layout("id:tree-title-http/create")!,
      status = app.layout("id:tree-status-http/create")!;
    expect(title.x - (badge.x + badge.width)).toBeGreaterThanOrEqual(6);
    expect(status.x - (title.x + title.width)).toBeGreaterThanOrEqual(6);
    expect(title.width).toBeGreaterThan(0);
  };
  checkLeafSpacing();
  expect(app.shows("id:tree-folder-示例接口 >> text:(5)")).toBe(true);
  await app.press(toggle);
  expect(coords(root)[1] - (coords(toggle)[1] + coords(toggle)[3])).toBe(4);
  expect(app.shows(child)).toBe(false);
  await app.type(search, "/UPDATE");
  await app.waitFor("id:tree-request-update");
  expect(app.shows(child)).toBe(false);
  expect(app.shows(root)).toBe(false);
  await app.clear(search);
  await app.waitFor(root);
  expect(app.shows(child)).toBe(false);
  await app.press(toggle);
  await app.press(child);
  await app.clear("id:request-name");
  await app.type("id:request-name", "本地未保存草稿");
  await app.press(toggle);
  await filterTree(app, "document", 1);
  await app.waitFor(doc);
  expect(app.shows(root)).toBe(false);
  await app.type(search, "筛选遮住当前接口");
  await app.press("id:locate-request");
  await app.waitFor(child);
  expect(app.value(search)).toBe("");
  expect(app.value("id:request-name")).toBe("本地未保存草稿");
  expect(app.shows("id:tree-request-create >> text:本地未保存草稿")).toBe(true);
  await app.press("id:tree-sse-sse-sample");
  expect(app.value("id:protocol-url")).toBe(origin + "/sse");
  await app.press(doc);
  await app.waitFor("id:workspace-document-preview");
  await filterTree(app, "document", 2);
  await app.press("id:locate-request");
  await app.waitFor("id:workspace-document-preview");
  expect(app.shows(doc)).toBe(true);
  expect(app.shows(root)).toBe(false);
  await filterTree(app, "all", 0);
  await app.press("id:http-tab-create");
  expect(app.value("id:request-name")).toBe("本地未保存草稿");
  await app.setViewport(600, 780);
  await app.waitUntil(() => app.layout(child)?.x === 64);
  expect(coords(child)).toEqual([64, 208, 138, 36]);
  checkRowSpacing();
  checkLeafSpacing();
  expect(
    coords("id:tree-badge-http/create")[0] -
      coords("id:tree-badge-http/verification")[0],
  ).toBe(12);
  await app.press("id:resize-sidebar");
  await app.keyboard.press("ArrowRight");
  expect(coords(child)[2]).toBe(150);
  await app.setViewport(430, 760);
  await app.waitUntil(() => {
    const url = app.layout("id:url"),
      save = app.layout("id:save");
    return (
      !!url &&
      !!save &&
      save.y > url.y &&
      save.x + save.width < 430 &&
      !save.clipped
    );
  });
  expect(app.requests().filter((r) => r.method !== "GET").length).toBe(0);
});

test("the resource type menu opens on ArrowDown and lets Tab move on", async () => {
  const app = await launch(715, 611);
  await app.waitFor("id:tree-type");
  await app.press("id:tree-type");
  await app.waitFor("id:directory-filter-add");
  await app.keyboard.press("Escape");
  await app.waitFor("id:directory-filter-add", { state: "gone" });
  await app.keyboard.press("ArrowDown");
  await app.waitFor("id:directory-filter-add");
  await app.keyboard.press("Escape");
  await app.waitFor("id:directory-filter-add", { state: "gone" });
  await app.keyboard.press("Tab");
  expect(app.shows("id:directory-filter-add")).toBe(false);
});

test("the native resource tree searches nested display paths and gRPC targets without listing deletions", async () => {
  const fixture = {
    folders: ["opaque/leaf"],
    requests: [{ ...request, folder: "opaque/leaf" }],
    settings: {
      folderDisplayNames: { opaque: "管理资源", "opaque/leaf": "二级目录" },
      grpcDefinitions: [
        {
          id: "search-rpc",
          name: "本地服务",
          target: "127.0.0.1:4356",
          folder: "opaque/leaf",
        },
        {
          id: "gone-rpc",
          name: "已移除",
          target: "127.0.0.1:4356",
          folder: "opaque",
          deletedAt: "2025-01-01",
        },
      ],
      socketioDefinitions: [
        {
          id: "queue",
          name: "推送",
          url: "ws://127.0.0.1/queue",
          folder: "opaque/leaf",
        },
      ],
    },
  };
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: server(fixture),
  });
  const first = "id:tree-request-first",
    rpc = "id:tree-grpc-search-rpc",
    io = "id:tree-socketio-queue";
  await app.waitFor(first);
  expect(app.shows("id:tree-folder-opaque >> text:(3)")).toBe(true);
  await app.press("id:tree-toggle-opaque/leaf");
  await app.press("id:tree-toggle-opaque");
  await app.type("id:tree-search", "4356");
  await app.waitFor(rpc);
  expect(app.shows("id:tree-grpc-gone-rpc")).toBe(false);
  expect(app.shows(first)).toBe(false);
  expect(app.shows(io)).toBe(false);
  await app.clear("id:tree-search");
  expect(app.shows(rpc)).toBe(false);
  await app.type("id:tree-search", "管理资源/二级目录");
  await app.waitFor(first);
  expect(app.shows(rpc)).toBe(true);
  expect(app.shows(io)).toBe(true);
  await app.clear("id:tree-search");
  await app.press("id:locate-request");
  await app.waitFor(first);
  expect(app.shows(rpc)).toBe(true);
  await app.press("id:tree-folder-opaque/leaf");
  await app.waitFor("id:directory-settings-tab");
  await app.waitFor(first, { state: "gone" });
  await app.press("id:locate-request");
  await app.waitFor(first);
  expect(app.shows("id:directory-settings-tab")).toBe(true);
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("saved entries with the same ID in different protocol collections keep their own native tabs", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: server({
      protocols: [
        { id: "same", type: "sse", name: "事件订阅", url: origin + "/events" },
      ],
      settings: {
        grpcDefinitions: [
          {
            id: "same",
            name: "远程调用",
            target: "127.0.0.1:5300",
            proto: "",
            method: "",
          },
        ],
      },
    }),
  });
  await app.waitFor("id:tree-sse-same");
  await app.press("id:tree-sse-same");
  expect(app.value("id:protocol-url")).toBe(origin + "/events");
  await app.press("id:tree-grpc-same");
  await app.waitFor("id:grpc-mode-stream");
  expect(app.value("id:protocol-url")).toBe("127.0.0.1:5300");
  await app.press("id:wire-tab-sse/same-switch");
  expect(app.value("id:protocol-url")).toBe(origin + "/events");
  expect(app.shows("id:grpc-mode-stream")).toBe(false);
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("every native tree type isolates its collection and request actions stay on the chosen row", async () => {
  const types = ["sse", "websocket", "tcp", "grpc", "socketio"];
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      requests: [
        request,
        { ...request, id: "other", name: "另一个接口", method: "GET" },
      ],
      documents: [{ id: "guide", title: "说明", content: "内容" }],
      settings: {
        grpcDefinitions: [{ id: "g", name: "本机 RPC", target: "127.0.0.1:1" }],
        socketioDefinitions: [
          { id: "i", name: "推送", url: "http://127.0.0.1:1" },
        ],
      },
      protocols: types.slice(0, 3).map((type) => ({
        id: type,
        name: type,
        type,
        url: origin + "/" + type,
      })),
    }),
  });
  const groups = [
    ["http", "id:tree-request-first"],
    ["sse", "id:tree-sse-sse"],
    ["websocket", "id:tree-websocket-websocket"],
    ["tcp", "id:tree-tcp-tcp"],
    ["grpc", "id:tree-grpc-g"],
    ["socketio", "id:tree-socketio-i"],
    ["document", "id:sidebar-document-guide"],
  ];
  await app.waitFor("id:tree-type");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-extension");
  await app.press("label:克隆后自动跳转至新标签");
  await app.press("id:appearance-close");
  await app.press("id:tree-type");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  for (const [kind, row] of groups) {
    const option = "id:directory-filter-option-1-" + kind;
    await app.press(option);
    await app.waitFor(row);
    for (const [other, selector] of groups)
      expect(app.shows(selector)).toBe(other === kind);
    await app.press(option);
  }
  await app.keyboard.press("Escape");
  await app.press("id:directory-filter-clear");
  await app.keyboard.press("Escape");
  await app.press("label:更多操作：另一个接口");
  await app.waitFor("id:tree-action-clone");
  await app.keyboard.press("Escape");
  await app.waitFor("id:tree-action-clone", { state: "gone" });
  expect(app.value("id:request-name")).toBe(request.name);
  await app.press("id:tree-sse-sse");
  await app.waitFor("id:protocol-url");
  await app.press("label:更多操作：另一个接口");
  await app.press("id:tree-action-clone");
  await app.waitFor("text:已创建接口副本");
  expect(app.value("id:request-name")).toBe("另一个接口 副本");
  expect(
    app.accessibility("id:workspace-tab-strip >> label:另一个接口 副本")?.selected,
  ).toBe(true);
  expect(app.accessibility("id:save")?.description).toBe("未保存");
  expect(app.count("id:workspace-tab-strip >> label:未保存")).toBe(1);
  expect(app.shows("id:workspace-tree >> text:另一个接口 副本")).toBe(true);
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("native folder edits follow the owning folder tab and are staged until Save", async () => {
  const fixture = workspaceTreeFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux", clock: {},
    width: 1363,
    height: 1023,
    network: server({
      ...fixture,
      folders: ["示例接口", "归档"],
      servers: [{ id: "local", name: "本机服务", url: origin }],
    }),
  });
  const actions = "label:示例接口 的目录操作";
  await app.waitFor("id:tree-folder-示例接口");
  await app.press("id:tree-folder-示例接口");
  await app.press(actions);
  await app.waitFor("id:tree-folder-action-create");
  await app.keyboard.press("Escape");
  await app.waitFor("id:tree-folder-action-create", { state: "gone" });
  await app.keyboard.press("Shift+Tab");
  await app.keyboard.press("Shift+Tab");
  expect(app.shows("id:tree-folder-action-create")).toBe(false);
  await app.keyboard.press("Shift+F10");
  await app.waitFor("id:tree-folder-action-create");
  await app.press("id:tree-folder-action-edit");
  await app.waitFor("id:folder-action-name");
  expect(app.value("id:folder-action-name")).toBe("示例接口");
  expect(app.layout("id:project-form-frame")?.width).toBe(638);
  await app.keyboard.press("Escape");
  await app.waitFor("id:folder-action-name", { state: "gone" });
  await app.keyboard.press("ArrowDown");
  await app.waitFor("id:tree-folder-action-edit");
  await app.press("id:tree-folder-action-edit");
  await app.clear("id:folder-action-name");
  await app.type("id:folder-action-name", "接口示例");
  await app.press("id:folder-action-service");
  await app.press("text:本机服务");
  await app.press("id:project-form-submit");
  await app.waitFor("id:tree-folder-接口示例");
  expect(app.shows("id:tree-folder-示例接口")).toBe(false);
  expect(app.shows("id:folder-tab-接口示例")).toBe(true);
  expect(app.requests().filter((r) => r.method !== "GET").length).toBe(0);
  await app.press("id:save-project");
  await app.waitFor("text:已保存到本地");
  const write = app.requests().find((r) => r.method === "PUT");
  const saved = JSON.parse(write!.body!);
  expect(saved.settings.folderServices["接口示例"]).toBe("local");
  expect(saved.requests.find((r: any) => r.id === "create").folder).toBe(
    "接口示例",
  );
  expect(saved.documents[0]).toEqual(fixture.documents[0]);
});

test("an uncertain native folder paste cannot post again before reloading its original project", async () => {
  const fixture = workspaceTreeFixture(origin);
  const clipboard =
    '[{"target_id":"1","target_type":"folder","name":"待核对"}]';
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server({
        ...fixture,
        folders: ["示例接口"],
        configRevision: 1,
        _diskFingerprint: "a".repeat(64),
      }),
      ["POST " + origin + "/api/projects/demo/directory-clipboard"]: () => ({
        status: 500,
        body: {
          error: "回执中断",
          project_id: "demo",
          commit_outcome: "unknown",
        },
      }),
    },
  });
  await app.waitFor("id:tree-folder-示例接口");
  await app.press("label:示例接口 的目录操作");
  await app.press("id:tree-folder-action-paste");
  await app.waitFor("id:folder-action-text");
  await app.paste("id:folder-action-text", { text: clipboard });
  await app.press("id:project-form-submit");
  await app.waitFor("text:/目录操作结果未确认/");
  const posts = () => app.requests().filter((r) => r.method === "POST");
  expect(posts().length).toBe(1);
  expect(JSON.parse(posts()[0].body!)).toEqual({
    folder: "示例接口",
    text: clipboard,
    configRevision: 1,
    fingerprint: "a".repeat(64),
  });
  await app.press("id:project-form-submit");
  await app.waitFor("text:/请重新加载原项目核对/");
  expect(posts().length).toBe(1);
  await app.keyboard.press("Escape");
  await app.press("id:save-project");
  await app.waitFor("text:/请重新加载原项目核对/");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
});

test("native scoped export previews every dependency before handing only selected bytes to the system picker", async () => {
  const fixture = workspaceTreeFixture(origin);
  const selected = [{ kind: "api", id: "verification" }],
    mandatory = [{ kind: "globals", id: "configuration" }];
  const document = { apis: [{ name: "Verification", path: "/verification" }] };
  const preview = {
    projectId: "demo",
    format: "apipost",
    configRevision: 5,
    documentBytes: new TextEncoder().encode(JSON.stringify(document)).length,
    fileBytes: new TextEncoder().encode(JSON.stringify(document, null, 2) + "\n")
      .length,
    warnings: ["所选定义可能包含认证和变量"],
    options: { modelNameMode: "namespaced", databaseMode: null },
    scope: {
      requested: selected,
      dependencies: mandatory,
      included: [...selected, ...mandatory],
      omitted: ["history", "runs"],
      digest: "a".repeat(64),
    },
  };
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server({ ...fixture, configRevision: 5 }),
      ["POST " + origin + "/api/projects/demo/export-preview"]: {
        body: preview,
      },
      ["POST " + origin + "/api/projects/demo/export-selection"]: {
        body: { ...preview, document },
      },
    },
  });
  const writes = () => app.requests().filter((r) => r.method !== "GET");
  await openProjectExport(app);
  await app.waitFor("id:scoped-export-selection");
  expect(app.shows("id:project-form-frame")).toBe(false);
  await app.press("id:export-clear");
  await app.press("id:preview-project-export");
  await app.waitFor("text:/至少一个资源/");
  expect(writes().length).toBe(0);
  await app.press("id:scoped-export-resource-api/verification");
  await app.press("id:scoped-export-tab-environment");
  await app.press("id:scoped-export-resource-environment/dev");
  await app.press("id:scoped-export-format-postman-collection-v2.1");
  expect(app.enabled("id:scoped-export-resource-environment/dev")).toBe(false);
  expect(writes().length).toBe(0);
  await app.press("id:scoped-export-format-apipost");
  await app.press("id:scoped-export-resource-environment/dev");
  await app.press("id:preview-project-export");
  await app.waitFor("id:scoped-export-confirmation");
  expect(writes().length).toBe(1);
  expect(JSON.parse(writes()[0].body!)).toEqual({
    format: "apipost",
    selection: { mode: "explicit", resources: selected },
  });
  expect(app.shows("text:/必须一起接受的依赖/")).toBe(true);
  expect(app.shows("text:下载大小 " + preview.fileBytes + " 字节")).toBe(true);
  expect(app.shows("text:所选定义可能包含认证和变量")).toBe(true);
  await app.setViewport(715, 580);
  await app.press("id:project-form-submit");
  await app.waitFor("text:请先明确接受范围、依赖及敏感信息警告");
  await app.waitUntil(() => {
    const warning = app.layout("id:scoped-export-accept-error");
    const consent = app.layout("id:scoped-export-accept");
    return !!warning && !!consent && !warning.clipped && !consent.clipped;
  });
  expect(writes().length).toBe(1);
  expect(app.storage()["picked-response"]).toBe(undefined);
  await app.press("id:scoped-export-accept");
  expect(app.shows("id:scoped-export-accept-error")).toBe(false);
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !!app.storage()["picked-response"]);
  expect(writes().length).toBe(2);
  expect(JSON.parse(writes()[1].body!)).toEqual({
    format: "apipost",
    selection: { mode: "explicit", resources: selected },
    scopeDigest: "a".repeat(64),
    configRevision: 5,
    acceptedDependencies: mandatory,
  });
  const saved = JSON.parse(app.storage()["picked-response"]!);
  expect(saved.name).toBe("默认项目.selected.apipost.json");
  expect(saved.bytes.length).toBe(preview.fileBytes);
  expect(
    JSON.parse(new TextDecoder().decode(Uint8Array.from(saved.bytes))),
  ).toEqual(document);
});

test("native scoped export refuses older or dirty data without requesting the save picker", async () => {
  const fixture = workspaceTreeFixture(origin);
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server({ ...fixture, configRevision: 7 }),
      ["POST " + origin + "/api/projects/demo/export-preview"]: {
        body: { projectId: "demo", configRevision: 6 },
      },
    },
  });
  const submitPreview = async () => {
    await openProjectExport(app);
    await app.press("id:export-clear");
    await app.press("id:scoped-export-resource-api/verification");
    await app.press("id:preview-project-export");
  };
  await submitPreview();
  await app.waitFor("text:/预览回执不完整或项目版本不匹配/");
  await app.press("id:page-apis");
  await app.waitFor("id:scoped-export-selection", { state: "gone" });
  await app.type("id:request-name", "未保存位置");
  await submitPreview();
  await app.waitFor("text:/项目已变化或有未保存修改/");
  expect(app.requests().filter((r) => r.method === "POST").length).toBe(1);
  expect(app.storage()["picked-response"]).toBe(undefined);
});

test("native scoped export saves the selected Postman collection from the project settings", async () => {
  const format = "postman-collection-v2.1";
  const selected = [{ kind: "api", id: "first" }];
  const folder = { kind: "folder", id: "业务" };
  const document = {
    info: {
      name: "默认项目",
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: [
      {
        name: "业务",
        item: [{ name: request.name, request: { method: "POST", url: request.url } }],
      },
    ],
  };
  const preview = {
    projectId: "demo",
    format,
    configRevision: 5,
    documentBytes: new TextEncoder().encode(JSON.stringify(document)).length,
    warnings: ["测试确认"],
    options: { modelNameMode: "namespaced", databaseMode: null },
    scope: {
      requested: selected,
      dependencies: [folder],
      included: [...selected, folder],
      omitted: [],
      digest: "e".repeat(64),
    },
    omittedConfiguration: { environments: [], globalVariables: false, independentlyReplayable: false },
  };
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1024,
    height: 768,
    network: {
      ...server({
        configRevision: 5,
        folders: ["业务"],
        requests: [
          { ...request, folder: "业务" },
          { ...request, id: "other", name: "Other", folder: "业务" },
        ],
        documents: [{ id: "notes", title: "Notes", content: "# Notes", folder: "业务" }],
      }),
      ["POST " + origin + "/api/projects/demo/export-preview"]: { body: preview },
      ["POST " + origin + "/api/projects/demo/export-selection"]: { body: { ...preview, document } },
    },
  });
  await app.press("id:page-settings");
  await app.press("id:settings-nav-export");
  await app.waitFor("id:scoped-export-selection");
  await app.setViewport(600, 680);
  await app.press("id:scoped-export-format-postman-collection-v2.1");
  expect(app.enabled("id:scoped-export-resource-document/notes")).toBe(false);
  await app.press("id:scoped-export-toggle-folder/业务");
  expect(app.shows("id:scoped-export-resource-api/first")).toBe(false);
  await app.waitFor("text:已选择 2 项");
  await app.press("id:scoped-export-toggle-folder/业务");
  await app.press("id:scoped-export-resource-api/other");
  await app.waitFor("text:已选择 1 项");
  await app.press("id:preview-project-export");
  await app.waitFor("id:scoped-export-confirmation");
  const writes = () => app.requests().filter((entry) => entry.method === "POST");
  expect(JSON.parse(writes()[0].body!)).toEqual({
    format,
    selection: { mode: "explicit", resources: selected },
  });
  expect(app.storage()["picked-response"]).toBe(undefined);
  await app.press("id:scoped-export-accept");
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !!app.storage()["picked-response"]);
  const saved = JSON.parse(app.storage()["picked-response"]!);
  expect(saved.name).toBe("默认项目.postman_collection.json");
  expect(JSON.parse(new TextDecoder().decode(Uint8Array.from(saved.bytes)))).toEqual(document);
});

test("native scoped export saves a complete Locapi backup directly from the project settings", async () => {
  const backup = { project: { id: "demo", history: [{ id: "request-history" }] } };
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1024,
    height: 768,
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/export?format=backup"]: { body: backup },
    },
  });
  await app.press("id:page-settings");
  await app.press("id:settings-nav-export");
  await app.press("id:scoped-export-format-locapi");
  expect(app.shows("id:scoped-export-select-all")).toBe(false);
  await app.press("id:preview-project-export");
  await app.waitUntil(() => !!app.storage()["picked-response"]);
  const saved = JSON.parse(app.storage()["picked-response"]!);
  expect(saved.name).toBe("默认项目-backup.json");
  expect(JSON.parse(new TextDecoder().decode(Uint8Array.from(saved.bytes)))).toEqual(backup);
  expect(app.shows("id:scoped-export-confirmation")).toBe(false);
});

test("native scoped export cancels a pending preview and drops its late receipt", async () => {
  const fixture = workspaceTreeFixture(origin),
    selected = [{ kind: "api", id: "verification" }];
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server({ ...fixture, configRevision: 9 }),
      ["POST " + origin + "/api/projects/demo/export-preview"]: {
        delay: 1050,
        body: {
          projectId: "demo",
          configRevision: 9,
          format: "apipost",
          documentBytes: 40,
          warnings: ["测试确认"],
          options: { modelNameMode: "namespaced", databaseMode: null },
          scope: {
            requested: selected,
            included: selected,
            dependencies: [],
            omitted: ["history"],
            digest: "a".repeat(64),
          },
        },
      },
    },
  });
  await openProjectExport(app);
  await app.press("id:export-clear");
  await app.press("id:scoped-export-resource-api/verification");
  await app.press("id:preview-project-export");
  await app.waitFor("text:正在预览…");
  await app.press("id:settings-nav-basic");
  await app.waitFor("id:scoped-export-selection", { state: "gone" });
  await app.press("id:settings-nav-export");
  await app.waitFor("id:scoped-export-selection");
  await app.wait(1200);
  expect(app.shows("id:scoped-export-confirmation")).toBe(false);
  expect(app.requests().filter((entry) => entry.method === "POST").length).toBe(
    1,
  );
  expect(app.storage()["picked-response"]).toBe(undefined);
});

test("native directory tables search descendants, combine filters and keep selections after tab switches", async () => {
  const fixture = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...fixture,
      documents: [
        {
          id: "directory-doc",
          title: "目录说明",
          folder: "业务/订单",
          content: "说明",
        },
      ],
    }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.waitFor("id:directory-row-http:read");
  expect(app.shows("id:directory-row-http:write")).toBe(true);
  expect(app.shows("id:directory-row-http:outside")).toBe(false);
  expect(app.shows("id:directory-row-document:directory-doc")).toBe(false);
  await app.type("id:directory-search", "/SUBMIT");
  expect(app.shows("id:directory-row-http:read")).toBe(false);
  expect(app.shows("id:directory-row-http:write")).toBe(true);
  await app.clear("id:directory-search");
  await app.press("id:directory-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-SSE");
  expect(app.shows("id:directory-row-http:read")).toBe(false);
  await app.press("id:directory-filter-option-1-HTTP");
  await app.keyboard.press("Escape");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-field-2");
  expect(app.shows("id:directory-filter-field-2-method")).toBe(false);
  await app.press("id:directory-filter-field-2-folder");
  await app.press("id:directory-filter-values-2");
  await app.type("id:directory-filter-option-search-2", "无此目录");
  expect(app.shows("text:没有匹配的选项")).toBe(true);
  await app.clear("id:directory-filter-option-search-2");
  await app.type("id:directory-filter-option-search-2", "订单");
  await app.press("id:directory-filter-option-2-业务/订单");
  expect(app.value("id:directory-filter-option-search-2")).toBe("订单");
  expect(app.shows("id:directory-row-http:read")).toBe(true);
  expect(app.shows("id:directory-row-http:write")).toBe(false);
  await app.keyboard.press("Escape");
  await app.keyboard.press("Escape");
  await app.type("id:directory-search", "no-matching-filter");
  await app.waitFor("id:directory-grid-empty >> text:暂无符合条件的接口");
  await app.press("id:directory-reset-results");
  expect(app.value("id:directory-search")).toBe("");
  expect(app.shows("id:directory-row-http:write")).toBe(true);
  await app.press("id:directory-sort-method");
  expect(app.layout("id:directory-row-http:read")!.y).toBeLessThan(
    app.layout("id:directory-row-http:write")!.y,
  );
  await app.press("id:directory-sort-method");
  expect(app.layout("id:directory-row-http:write")!.y).toBeLessThan(
    app.layout("id:directory-row-http:read")!.y,
  );
  await app.press("id:directory-select-page");
  await app.press("id:directory-select-http:write");
  expect(app.shows("text:已选 1")).toBe(true);
  await app.press("id:directory-columns");
  await app.type("id:directory-column-search", "接口路径");
  await app.press("id:directory-column-url");
  await app.keyboard.press("Escape");
  expect(app.shows("id:directory-sort-url")).toBe(false);
  await app.press("id:directory-request-read");
  await app.waitFor("id:url");
  expect(app.value("id:url")).toBe(origin + "/orders");
  await app.press("id:tree-folder-业务");
  await app.waitFor("id:directory-row-http:read");
  expect(app.shows("id:directory-sort-url")).toBe(false);
  expect(app.shows("text:已选 1")).toBe(true);
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
});

test("native directory columns follow pointer and keyboard order until their tab closes", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 1363,
    height: 880,
    network: server(directoryListFixture(origin)),
  });
  const folderGrip = "id:directory-column-grip-folder";
  const creatorGrip = "id:directory-column-grip-creator";
  const folderX = () => app.layout("id:directory-sort-folder")!.x;
  const creatorX = () => app.layout("id:directory-sort-creator")!.x;
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  expect(folderX()).toBeLessThan(creatorX());
  await app.press("id:directory-columns");
  await app.type("id:directory-column-search", "创建人");
  expect(app.shows(folderGrip)).toBe(false);
  expect(app.accessibility(creatorGrip)?.disabled).not.toBe(true);
  await app.drag(creatorGrip, { x: 36, y: 45 });
  await app.clear("id:directory-column-search");
  expect(folderX()).toBeLessThan(creatorX());
  await app.drag(folderGrip, {
    x: 0,
    y: app.layout(creatorGrip)!.y - app.layout(folderGrip)!.y,
  });
  expect(creatorX()).toBeLessThan(folderX());
  await app.press(folderGrip);
  await app.keyboard.press("ArrowUp");
  expect(folderX()).toBeLessThan(creatorX());
  await app.keyboard.press("ArrowDown");
  await app.keyboard.press("Escape");
  expect(creatorX()).toBeLessThan(folderX());
  await app.press("id:open-all-interfaces");
  expect(folderX()).toBeLessThan(creatorX());
  await app.press("id:tree-folder-业务");
  expect(creatorX()).toBeLessThan(folderX());
  await app.press("id:close-tab-folder/业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  expect(folderX()).toBeLessThan(creatorX());
});

test("native directory status filters include unused statuses and retain identity after a refresh", async () => {
  const fixture = directoryListFixture(origin);
  const statuses = [
    { id: "developing", name: "开发中", color: "#3858df", isDefault: true },
    { id: "audit-review", name: "待复核", color: "#199779" },
    { id: "audit-unused", name: "尚未分配", color: "#ba7522" },
  ];
  const project = fixtureProject({
    ...fixture,
    requests: fixture.requests.map((item) =>
      item.id === "read" ? { ...item, statusId: "audit-review" } : item,
    ),
    settings: { statuses },
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 716,
    height: 612,
    network: {
      ...server(project),
      ["GET " + origin + "/api/projects/demo"]: () => ({ body: project }),
    },
  });
  await app.waitFor("id:open-all-interfaces");
  await app.press("id:open-all-interfaces");
  await app.press("id:directory-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-field-1");
  await app.press("id:directory-filter-field-1-status");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-audit-unused");
  expect(app.shows("id:directory-grid-empty")).toBe(true);
  await app.press("id:directory-filter-option-1-audit-unused");
  await app.press("id:directory-filter-option-1-audit-review");
  await app.keyboard.press("Escape");
  await app.keyboard.press("Escape");
  expect(app.shows("id:directory-row-http:read")).toBe(true);
  expect(app.shows("id:directory-row-http:write")).toBe(false);
  statuses[1].name = "复核中";
  await app.press("id:directory-refresh");
  await app.waitFor("id:directory-row-http:read >> text:复核中");
  expect(app.shows("id:directory-row-http:write")).toBe(false);
  await app.press("id:directory-filters");
  expect(app.shows("id:directory-filter-remove-value-1-audit-review >> text:复核中")).toBe(true);
});

test("native directory pagination clamps when search shrinks the collection", async () => {
  const fixture = directoryListFixture(origin);
  const rows = Array.from({ length: 24 }, (_, index) => ({
    id: "entry-" + index,
    name: "清单-" + index,
    method: "GET",
    url: origin + "/entry/" + index,
    folder: "业务/订单",
  }));
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({ ...fixture, requests: rows }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.waitFor("id:directory-row-http:entry-0");
  await app.press("id:directory-page-next");
  await app.waitFor("id:directory-row-http:entry-10");
  expect(app.shows("id:directory-row-http:entry-0")).toBe(false);
  await app.press("id:directory-page-size");
  await app.press("id:directory-page-size-20");
  await app.waitFor("id:directory-row-http:entry-0");
  await app.type("id:directory-search", "清单-23");
  await app.waitFor("id:directory-row-http:entry-23");
  expect(app.enabled("id:directory-page-next")).toBe(false);
  expect(app.shows("id:directory-row-http:entry-20")).toBe(false);
});

test("the project interface tab lists saved resources across folders and retains selections across pages", async () => {
  const fixture = directoryListFixture(origin);
  const extra = Array.from({ length: 7 }, (_, index) => ({
    id: "project-row-" + index,
    name: "列表样本 " + index,
    method: "GET",
    url: origin + "/project-row/" + index,
    folder: "",
  }));
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 716,
    height: 612,
    network: server({
      ...fixture,
      requests: [...fixture.requests, ...extra],
      settings: {
        statuses: [
          { id: "developing", name: "开发中", color: "#3858df", isDefault: true },
          { id: "ready", name: "已完成", color: "#199779" },
        ],
      },
      documents: [
        { id: "list-notes", title: "列表文档", folder: "业务/订单", content: "说明" },
      ],
    }),
  });
  await app.waitFor("id:open-all-interfaces");
  await app.press("id:open-all-interfaces");
  await app.waitFor("id:project-interface-list");
  await app.waitFor("id:directory-row-http:read");
  expect(app.shows("id:directory-row-http:outside >> text:开发中")).toBe(true);
  await app.press("id:directory-select-http:read");
  await app.press("id:directory-select-http:outside");
  await app.press("id:directory-page-next");
  await app.waitFor("id:directory-row-document:list-notes");
  expect(app.shows("id:directory-row-sse:stream")).toBe(true);
  expect(app.shows("text:已选 2")).toBe(true);
  await app.press("id:directory-select-document:list-notes");
  expect(app.enabled("id:directory-batch-status")).toBe(true);
  expect(app.enabled("id:directory-batch-tag-add")).toBe(false);
  await app.press("id:directory-batch-status");
  await app.waitFor("id:directory-batch-search");
  await app.keyboard.press("ArrowDown");
  await app.waitFor("id:directory-batch-option-ready");
  await app.keyboard.press("Enter");
  expect(app.value("id:directory-batch-search")).toBe("开发中");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.press("id:directory-document-request-list-notes");
  await app.waitFor("id:document-tab-list-notes");
  await app.press("id:interfaces-tab-all");
  await app.waitFor("id:directory-row-document:list-notes");
  expect(app.shows("text:已选 3")).toBe(true);
  await app.press("id:close-tab-interfaces/all");
  await app.waitFor("id:project-interface-list", { state: "gone" });
  await app.press("id:open-all-interfaces");
  await app.waitFor("id:directory-row-http:read");
  expect(app.shows("id:directory-clear-selection")).toBe(false);
  expect(app.requests().every((request) => request.method === "GET")).toBe(true);
});

test("native directory parameters keep scoped drafts across sections and persist Header, Query and script together", async () => {
  const fixture = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...fixture,
      settings: {
        folderParameters: {
          归档: { headers: [{ key: "thru", value: "stay", enabled: false }] },
        },
      },
    }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-parameters-tab");
  await app.type("id:directory-param-key-0", "X-Fixture");
  await app.type("id:directory-param-value-0", "directory");
  await app.waitFor("label:Header 参数名 2");
  await app.press("id:directory-parameter-tab-query");
  await app.type("id:directory-param-key-0", "page");
  await app.type("id:directory-param-value-0", "2");
  await app.press("id:directory-param-type-0");
  await app.press("text:/^integer$/");
  await app.press("id:directory-parameter-tab-beforeScript");
  await app.press("id:directory-scripts-enabled");
  await app.type("id:directory-beforeScript", "// owned directory");
  await app.press("id:directory-parameter-tab-auth");
  await app.press("id:directory-auth-enabled");
  await app.press("id:directory-parameter-tab-headers");
  expect(app.value("id:directory-param-value-0")).toBe("directory");
  await app.press("id:http-tab-read");
  await app.press("id:folder-tab-业务");
  expect(app.value("id:directory-param-value-0")).toBe("directory");
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const saved = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(saved.settings.folderParameters["业务"].headers).toEqual([
    { key: "X-Fixture", value: "directory", enabled: true },
  ]);
  expect(saved.settings.folderParameters["业务"].query).toEqual([
    { key: "page", value: "2", enabled: true, schema: { type: "integer" } },
  ]);
  expect(saved.settings.folderParameters["归档"].headers).toEqual([
    { key: "thru", value: "stay", enabled: false },
  ]);
  expect(saved.settings.folderAuth["业务"]).toEqual({ type: "none" });
  expect(saved.settings.folderScripts["业务"]).toEqual({
    enabled: true,
    beforeScript: "// owned directory",
    afterScript: "",
  });
});

test("native directory parameters use the retained folder identity and never replace the inherited graph with a project PUT", async () => {
  const fixture = directoryListFixture(origin);
  const source = {
    path: "业务",
    sourceId: "40",
    parentId: "0",
    name: "业务",
    layer: { headers: [{ key: "X-Source", value: "before", enabled: true }] },
  };
  const owner = fixtureProject({
    ...fixture,
    configRevision: 2,
    _diskFingerprint: "a".repeat(64),
    settings: { nativeInheritance: { folders: [source] } },
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server(owner),
      ["POST " + origin + "/api/projects/demo/native-inheritance-edit"]: (
        write: any,
      ) => ({
        body: {
          ...owner,
          revision: 3,
          configRevision: 3,
          _diskFingerprint: "b".repeat(64),
          settings: {
            nativeInheritance: {
              folders: [
                { ...source, layer: JSON.parse(write.body).operation.layer },
              ],
            },
          },
        },
      }),
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-parameters-tab");
  expect(app.value("id:directory-param-value-0")).toBe("before");
  await app.clear("id:directory-param-value-0");
  await app.waitUntil(() => app.value("id:directory-param-value-0") === "");
  await app.type("id:directory-param-value-0", "after");
  await app.press("id:directory-save");
  await app.waitFor("text:已保存到本地");
  const writes = app.requests().filter((r) => r.method !== "GET");
  expect(writes.map((r) => [r.method, r.url])).toEqual([
    ["POST", origin + "/api/projects/demo/native-inheritance-edit"],
  ]);
  expect(JSON.parse(writes[0].body!)).toEqual({
    configRevision: 2,
    operation: {
      type: "edit-folder",
      sourceId: "40",
      parentId: "0",
      name: "业务",
      layer: { headers: [{ key: "X-Source", value: "after", enabled: true }] },
    },
  });
  expect(app.value("id:directory-param-value-0")).toBe("after");
});

test("a native directory parameter draft cannot overwrite a scope refreshed from another window", async () => {
  const fixture = directoryListFixture(origin);
  const before = fixtureProject({
    ...fixture,
    configRevision: 3,
    settings: {
      folderParameters: {
        业务: { headers: [{ key: "X-Scope", value: "old", enabled: true }] },
      },
    },
  });
  const stored = {
    ...before,
    configRevision: 4,
    settings: {
      folderParameters: {
        业务: {
          headers: [{ key: "X-Scope", value: "external", enabled: true }],
        },
      },
    },
  };
  let changed = false;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server(before),
      ["GET " + origin + "/api/projects/demo"]: () => ({
        body: changed ? stored : before,
      }),
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-parameters-tab");
  await app.waitUntil(() => app.value("id:directory-param-value-0") === "old");
  await app.clear("id:directory-param-value-0");
  await app.type("id:directory-param-value-0", "local draft");
  await app.waitUntil(() => app.value("id:directory-param-value-0") === "local draft");
  changed = true;
  await app.press("id:directory-list-tab");
  await app.press("id:directory-refresh");
  await app.waitFor("text:已刷新接口列表");
  await app.press("id:directory-parameters-tab");
  await app.press("id:directory-save");
  await app.waitFor("text:目录参数已在其他位置修改，请重新打开项目核对草稿");
  expect(app.value("id:directory-param-value-0")).toBe("local draft");
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("native directory creation opens a focused tab and saves its name, settings and parameters together", async () => {
  const fixture = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...fixture,
      servers: [{ id: "orders", name: "订单服务" }],
    }),
  });
  const name = "订单目录草稿";
  const path = "归档/" + name;
  await app.waitFor("id:http-tab-read");
  await app.press("label:新建接口标签页");
  await app.press("id:new-folder");
  await app.waitFor("id:directory-heading");
  expect(app.value("id:directory-heading")).toBe("未命名目录");
  await app.keyboard.press("BackSpace");
  expect(app.value("id:directory-heading")).not.toBe("未命名目录");
  await app.press("id:directory-share");
  await app.waitFor("id:save-before-share");
  await app.keyboard.press("Escape");
  await app.waitFor("id:save-before-share", { state: "gone" });
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", name);
  expect(app.value("id:directory-heading")).toBe(name);
  await app.press("id:directory-settings-parent");
  await app.press("id:directory-settings-parent-归档");
  await app.press("id:directory-settings-service");
  await app.press("id:directory-settings-service-orders");
  await app.type("id:directory-description-text", "目录草稿说明");
  await app.press("id:directory-parameters-tab");
  await app.type("id:directory-param-key-0", "X-Directory");
  await app.type("id:directory-param-value-0", "scope");
  await app.press("id:http-tab-read");
  await app.press("label:" + name);
  expect(app.value("id:directory-param-value-0")).toBe("scope");
  expect(app.shows("id:tree-folder-" + path)).toBe(false);
  expect(app.requests().every((entry) => entry.method === "GET")).toBe(true);
  await app.keyboard.press("mod+s");
  await app.waitFor("id:folder-tab-" + path);
  await app.waitFor("id:directory-share");
  expect(app.value("id:directory-param-key-0")).toBe("X-Directory");
  const writes = app.requests().filter((entry) => entry.method !== "GET");
  expect(writes.length).toBe(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.folders).toEqual([...fixture.folders, path]);
  expect(saved.requests.map((row: any) => row.id)).toEqual(
    fixture.requests.map((row) => row.id),
  );
  expect(saved.settings.folderDescriptions).toEqual({ [path]: "目录草稿说明" });
  expect(saved.settings.folderServices).toEqual({ [path]: "orders" });
  expect(saved.settings.folderParameters[path].headers).toEqual([
    { key: "X-Directory", value: "scope", enabled: true },
  ]);
});

test("native directory drafts can be discarded or saved together without colliding with existing names", async () => {
  const fixture = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server(fixture),
  });
  const add = async (name: string) => {
    await app.press("label:新建接口标签页");
    await app.press("id:new-folder");
    await app.waitFor("id:directory-heading");
    await app.clear("id:directory-heading");
    await app.type("id:directory-heading", name);
  };
  await app.waitFor("id:http-tab-read");
  await add("待放弃目录");
  await app.press("id:http-tab-read");
  await app.press("label:关闭 待放弃目录");
  await chooseConfirmAction(app, "cancel");
  expect(app.shows("label:待放弃目录")).toBe(true);
  await app.press("label:关闭 待放弃目录");
  await chooseConfirmAction(app, "close");
  await app.waitFor("label:待放弃目录", { state: "gone" });
  expect(app.requests().every((entry) => entry.method === "GET")).toBe(true);
  await add("业务");
  await add("新归档");
  await app.press("id:tab-actions");
  await app.press("id:workspace-action-save");
  await app.waitFor("text:已保存打开的标签");
  const writes = app.requests().filter((entry) => entry.method === "PUT");
  expect(writes.length).toBe(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.folders).toEqual([...fixture.folders, "业务 (2)", "新归档"]);
  expect(saved.settings.folderDisplayNames).toEqual({ "业务 (2)": "业务" });
  expect(app.layout("id:folder-tab-业务 (2)")!.x).toBeLessThan(
    app.layout("id:folder-tab-新归档")!.x,
  );
});

test("native directory settings preserve the blue editor and save the selected folder fields and scope together", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...directoryListFixture(origin),
      servers: [{ id: "orders", name: "订单服务", baseUrl: origin }],
      settings: { folderDescriptions: { 归档: "其他目录说明" } },
    }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.waitFor("id:directory-description-text");
  expect(app.value("id:directory-heading")).toBe("业务");
  const service = app.layout("id:directory-settings-service")!,
    parent = app.layout("id:directory-settings-parent")!,
    source = app.layout("id:directory-description-source-pane")!,
    preview = app.layout("id:directory-description-preview-pane")!;
  expect(service.y).toBe(parent.y);
  expect(Math.abs(service.width - parent.width) <= 1).toBe(true);
  expect(source.y).toBe(preview.y);
  expect(source.height > 600).toBe(true);

  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "交易配置");
  await app.press("id:directory-settings-service");
  await app.press("id:directory-settings-service-orders");
  await app.press("id:directory-settings-parent");
  const rootOption = "id:directory-settings-parent-";
  const archiveOption = "id:directory-settings-parent-归档";
  await app.waitFor(rootOption);
  const rootRow = app.layout(rootOption)!;
  expect(app.layout(archiveOption)!.y - rootRow.y - rootRow.height).toBe(3);
  await app.hover(archiveOption);
  await app.waitFor("id:dropdown-highlight");
  await app.keyboard.press("ArrowUp");
  await app.waitUntil(() => app.viewStyle("id:dropdown-highlight")?.opacity === 1);
  expect(app.count("id:dropdown-highlight")).toBe(1);
  expect(app.shows("id:directory-settings-parent-业务/订单")).toBe(false);
  await app.press(archiveOption);
  await app.type("id:directory-description-text", "发布说明");
  await app.press("id:directory-markdown-bold");
  expect(app.value("id:directory-description-text")).toBe("发布说明**文字**");
  await app.keyboard.press("mod+z");
  expect(app.value("id:directory-description-text")).toBe("发布说明");
  await app.keyboard.press("mod+shift+z");
  expect(app.value("id:directory-description-text")).toBe("发布说明**文字**");
  await app.press("id:directory-description-preview");
  await app.waitFor("text:发布说明文字");
  await app.press("id:directory-description-both");
  await app.press("id:directory-description-zoom");
  expect(app.layout("id:directory-description")!.y).toBeLessThan(service.y);
  await app.keyboard.press("Escape");
  await app.waitUntil(
    () => app.layout("id:directory-settings-parent")?.y === parent.y,
  );
  await app.press("id:directory-parameters-tab");
  await app.type("id:directory-param-key-0", "X-Directory");
  await app.type("id:directory-param-value-0", "owned");
  await app.press("id:directory-settings-tab");
  expect(app.value("id:directory-description-text")).toBe("发布说明**文字**");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);

  await app.press("id:directory-save");
  await app.waitFor("id:folder-tab-归档/交易配置");
  const write = app.requests().filter((r) => r.method === "PUT");
  expect(write.length).toBe(1);
  const moved = JSON.parse(write[0].body!);
  const next = "归档/交易配置";
  expect(moved.folders.includes(next + "/订单")).toBe(true);
  expect(moved.folders.includes("业务")).toBe(false);
  expect(moved.settings.folderServices[next]).toBe("orders");
  expect(moved.settings.folderDescriptions).toEqual({
    归档: "其他目录说明",
    [next]: "发布说明**文字**",
  });
  expect(moved.settings.folderParameters[next].headers).toEqual([
    { key: "X-Directory", value: "owned", enabled: true },
  ]);
  expect(moved.requests.find((item: any) => item.id === "read").folder).toBe(
    next + "/订单",
  );
  expect(moved.requests.find((item: any) => item.id === "outside").folder).toBe(
    "",
  );
  await app.setViewport(430, 760);
  const narrow = app.layout("id:directory-settings-parent")!;
  expect(narrow.y).toBeGreaterThan(
    app.layout("id:directory-settings-service")!.y,
  );
  expect(app.layout("id:directory-save")!.x < 414).toBe(true);
});

test("native directory settings leave a rejected move editable until the service confirms it", async () => {
  const owner: any = fixtureProject(directoryListFixture(origin));
  let attempts = 0;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server(owner),
      ["PUT " + origin + "/api/projects/demo"]: (write: any) => {
        if (++attempts === 1)
          return { status: 400, body: { error: "目录保存被拒绝" } };
        return {
          body: {
            ...JSON.parse(write.body),
            revision: 2,
            configRevision: 2,
            _diskFingerprint: "b".repeat(64),
          },
        };
      },
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "第一次");
  await app.type("id:directory-description-text", "保留这段说明");
  await app.press("id:directory-save");
  await app.waitFor("text:目录保存被拒绝");
  expect(app.shows("id:tree-folder-业务")).toBe(true);
  expect(app.shows("id:tree-folder-第一次")).toBe(false);
  expect(app.value("id:directory-description-text")).toBe("保留这段说明");
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "第二次");
  await app.keyboard.press("mod+s");
  await app.waitFor("id:tree-folder-第二次");
  expect(attempts).toBe(2);
  expect(app.value("id:directory-description-text")).toBe("保留这段说明");
});

test("saving native directory settings rebases open child drafts and keeps the original tab order", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server(directoryListFixture(origin)),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "交易");
  await app.press("label:折叠或展开目录 业务");
  await app.press("id:tree-folder-业务/订单");
  await app.type("id:directory-description-text", "子目录草稿");
  await app.press("id:folder-tab-业务");
  await app.press("id:directory-save");
  await app.waitFor("id:folder-tab-交易/订单");
  expect(app.layout("id:folder-tab-交易")!.x).toBeLessThan(
    app.layout("id:folder-tab-交易/订单")!.x,
  );
  await app.press("id:folder-tab-交易/订单");
  expect(app.value("id:directory-description-text")).toBe("子目录草稿");
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "子目录新名");
  await app.press("label:关闭 子目录新名");
  await chooseConfirmAction(app, "save");
  await app.waitFor("id:tree-folder-交易/子目录新名");
  expect(app.shows("id:folder-tab-交易/子目录新名")).toBe(false);
  const writes = app.requests().filter((r) => r.method === "PUT");
  expect(writes.length).toBe(2);
  expect(JSON.parse(writes[1].body!).settings.folderDescriptions).toEqual({
    "交易/子目录新名": "子目录草稿",
  });
});

test("native directory batch metadata preserves unsaved HTTP edits and updates only typed selected rows", async () => {
  const data = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...data,
      requests: data.requests.map((r) =>
        r.id === "write" ? { ...r, tags: ["原标签"] } : r,
      ),
      protocols: [
        {
          ...data.protocols[0],
          id: "write",
          folder: "业务/订单",
          tags: ["协议标签"],
        },
      ],
    }),
  });
  await app.waitFor("id:url");
  const draftURL = origin + "/unsaved-route";
  await app.clear("id:url");
  await app.type("id:url", draftURL);
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");

  async function select(action: string) {
    await app.press("id:directory-select-http:write");
    await app.press("id:directory-select-sse:write");
    await app.press("id:directory-batch-" + action);
    await app.waitFor("id:directory-batch-search");
  }

  await select("status");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  await app.type("id:directory-batch-search", "完成");
  await app.waitFor("id:directory-batch-option-ready");
  expect(app.shows("id:directory-batch-option-deprecated")).toBe(false);
  await app.keyboard.press("Escape");
  expect(app.shows("id:project-form")).toBe(true);
  expect(app.shows("id:directory-batch-options")).toBe(false);
  await app.press("id:directory-batch-search");
  await app.press("id:directory-batch-option-ready");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
  await app.press("id:project-form-submit");
  await app.waitFor("text:已修改状态");
  expect(app.shows("id:directory-batch-status")).toBe(false);

  await select("tag-add");
  await app.type("id:directory-batch-search", "新标签");
  await app.press("id:directory-batch-create");
  expect(app.shows("id:directory-batch-remove-新标签")).toBe(true);
  await app.press("id:project-form-submit");
  await app.waitFor("text:已增加标签");

  await select("tag-remove");
  await app.type("id:directory-batch-search", "原");
  await app.press("id:directory-batch-option-原标签");
  await app.press("id:project-form-submit");
  await app.waitFor("text:已删除标签");
  const writes = app
    .requests()
    .filter((r) => r.method === "PUT")
    .map((r) => JSON.parse(r.body!));
  expect(writes.length).toBe(3);
  const last = writes.at(-1)!;
  expect(last.requests.find((r: any) => r.id === "read").url).toBe(
    data.requests[0].url,
  );
  expect(last.requests.find((r: any) => r.id === "read").statusId).toBe(
    undefined,
  );
  expect(last.requests.find((r: any) => r.id === "write").statusId).toBe(
    "ready",
  );
  expect(last.requests.find((r: any) => r.id === "write").tags).toEqual([
    "新标签",
  ]);
  expect(last.protocols[0].statusId).toBe("ready");
  expect(last.protocols[0].tags).toEqual(["协议标签", "新标签"]);
  await app.press("id:http-tab-read");
  expect(app.value("id:url")).toBe(draftURL);
});

test("native directory batch metadata keeps a canceled selection and refuses an unconfirmed repeat write", async () => {
  const owner = fixtureProject(directoryListFixture(origin));
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server(owner),
      ["PUT " + origin + "/api/projects/demo"]: () => ({ body: owner }),
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-page");
  await app.press("id:directory-batch-status");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.shows("text:已选 2")).toBe(true);
  await app.press("id:directory-batch-tag-add");
  await app.type("id:directory-batch-search", "待确认");
  await app.press("id:directory-batch-create");
  await app.press("id:project-form-submit");
  await app.waitFor("text:/目录操作结果未确认/");
  await app.press("id:project-form-submit");
  await app.waitFor("text:/请重新加载原项目核对保存结果/");
  expect(app.shows("id:directory-batch-remove-待确认")).toBe(true);
  expect(app.requests().filter((r) => r.method === "PUT").length).toBe(1);
});

test("native directory batch moving retains HTTP drafts and sends only the chosen saved rows", async () => {
  const data = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server(data),
  });
  await app.waitFor("id:url");
  const draft = origin + "/not-saved-with-move";
  await app.clear("id:url");
  await app.type("id:url", draft);
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:read");
  await app.press("id:directory-select-http:write");
  await app.press("id:directory-batch-move");
  await app.press("id:directory-move-destination");
  await app.press("id:directory-move-destination-归档");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
  await app.press("id:project-form-submit");
  await app.waitFor("text:已移动接口");
  const writes = app.requests().filter((r) => r.method === "PUT");
  expect(writes.length).toBe(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.requests.find((r: any) => r.id === "read").url).toBe(
    data.requests[0].url,
  );
  expect(saved.requests.map((r: any) => r.folder)).toEqual([
    "归档",
    "归档",
    "",
    "归档/推送",
  ]);
  expect(app.shows("id:directory-row-http:read")).toBe(false);
  await app.press("id:http-tab-read");
  expect(app.value("id:url")).toBe(draft);
});

test("native directory batch recycling rejects an ID collision before submitting a mutation", async () => {
  const data = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...data,
      protocols: [{ ...data.protocols[0], id: "write" }],
    }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:write");
  await app.press("id:directory-batch-trash");
  await app.press("id:project-form-submit");
  await app.waitFor("text:/所选接口 ID 与其他资源重复/");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
  await app.keyboard.press("Escape");
  expect(app.shows("id:directory-row-http:write")).toBe(true);
  expect(app.shows("text:已选 1")).toBe(true);
});

test("native directory batch moving guards an edited protocol before changing the folder", async () => {
  const data = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...data,
      protocols: [{ ...data.protocols[0], folder: "业务/订单" }],
    }),
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-sse-request-stream");
  await app.clear("id:protocol-url");
  await app.type("id:protocol-url", origin + "/stream-draft");
  await app.press("id:folder-tab-业务");
  await app.press("id:directory-select-sse:stream");
  await app.press("id:directory-batch-move");
  await app.waitFor("text:请先保存协议草稿并结束相关连接");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
});

test("native directory batch moving and recycling follow the retained HTTP binding", async () => {
  const data = directoryListFixture(origin);
  const folders = [
    { sourceId: "20", path: "业务", parentId: "0", name: "业务" },
    { sourceId: "30", path: "业务/订单", parentId: "20", name: "订单" },
    { sourceId: "40", path: "归档", parentId: "0", name: "归档" },
  ];
  let project: any = fixtureProject({
    ...data,
    configRevision: 2,
    _diskFingerprint: "a".repeat(64),
    settings: {
      nativeInheritance: {
        folders,
        bindings: [{ requestId: "read", sourceId: "50", parentId: "30" }],
      },
    },
    requests: data.requests.map((r) =>
      r.id === "read" ? { ...r, nativeInheritance: { sourceId: "50" } } : r,
    ),
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server(project),
      ["GET " + origin + "/api/projects/demo"]: () => ({ body: project }),
      ["POST " + origin + "/api/projects/demo/native-inheritance-edit"]: (
        write: any,
      ) => {
        const { operation } = JSON.parse(write.body);
        const moved = operation.type === "move-request";
        const record = project.requests.find((r: any) => r.id === "read");
        project = {
          ...project,
          revision: project.configRevision + 1,
          configRevision: project.configRevision + 1,
          _diskFingerprint: (moved ? "b" : "c").repeat(64),
          requests: project.requests.map((r: any) =>
            r === record
              ? {
                  ...r,
                  ...(moved
                    ? { folder: "归档" }
                    : { deletedAt: "2026-01-01T00:00:00Z" }),
                }
              : r,
          ),
          settings: {
            nativeInheritance: {
              folders,
              bindings: [{ requestId: "read", sourceId: "50", parentId: "40" }],
            },
          },
        };
        return { body: project };
      },
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-page");
  await app.press("id:directory-batch-move");
  await app.waitFor("text:请一次移动一个保留原生继承的接口");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  await app.keyboard.press("Escape");
  await app.press("id:directory-select-http:write");
  await app.press("id:directory-batch-move");
  await app.press("id:directory-move-destination");
  await app.press("id:directory-move-destination-归档");
  await app.press("id:project-form-submit");
  await app.waitFor("text:已移动接口");
  await app.press("id:tree-folder-归档");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:read");
  await app.press("id:directory-batch-trash");
  await app.press("id:project-form-submit");
  await app.waitFor("text:已移到回收站");
  expect(app.shows("id:http-tab-read")).toBe(false);
  const writes = app.requests().filter((r) => r.method !== "GET");
  expect(writes.every((r) => r.url.endsWith("/native-inheritance-edit"))).toBe(
    true,
  );
  expect(writes.map((r) => JSON.parse(r.body!))).toEqual([
    {
      configRevision: 2,
      operation: { type: "move-request", requestId: "read", parentId: "40" },
    },
    {
      configRevision: 3,
      operation: { type: "recycle-requests", requestIds: ["read"] },
    },
  ]);
});

test("native directory export keeps the table selection pinned and only includes HTTP in the chosen Swagger version", async () => {
  const data = directoryListFixture(origin);
  const previewSelection = [{ kind: "api", id: "write" }];
  const document = {
    openapi: "3.1.0",
    info: { title: "目录接口", version: "1" },
    paths: { "/submit": { post: { summary: "保存订单" } } },
  };
  const preview = {
    projectId: "demo",
    format: "openapi31",
    configRevision: 6,
    documentBytes: new TextEncoder().encode(JSON.stringify(document)).length,
    warnings: ["所选定义可能包含认证和变量"],
    options: { modelNameMode: "namespaced", databaseMode: null },
    scope: {
      requested: previewSelection,
      dependencies: [],
      included: previewSelection,
      omitted: ["history", "runs"],
      digest: "d".repeat(64),
    },
  };
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: {
      ...server({
        ...data,
        configRevision: 6,
        protocols: [{ ...data.protocols[0], folder: "业务/订单" }],
      }),
      ["POST " + origin + "/api/projects/demo/export-preview"]: {
        body: preview,
      },
      ["POST " + origin + "/api/projects/demo/export-selection"]: {
        body: { ...preview, document },
      },
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:write");
  await app.press("id:directory-select-sse:stream");
  await app.press("id:directory-batch-export");
  await app.waitFor("id:scoped-export-selection");
  expect(app.enabled("id:scoped-export-format-postman-collection-v2.1")).toBe(
    true,
  );
  expect(app.shows("id:scoped-export-tab-interface")).toBe(false);
  expect(app.shows("id:scoped-export-format-apipost-clipboard")).toBe(false);
  await app.press("id:scoped-export-format-postman-collection-v2.1");
  await app.waitFor("text:Postman 将导出选区中的 1 个 HTTP 接口。");
  await app.press("id:scoped-export-format-openapi");
  await app.waitFor("text:/Swagger 将导出 1 个 HTTP 接口/");
  await app.press("id:scoped-export-version");
  expect(app.shows("id:scoped-export-version-swagger2")).toBe(true);
  await app.press("id:scoped-export-version-openapi31");
  expect(app.requests().every((r) => r.method === "GET")).toBe(true);
  await app.press("id:project-form-submit");
  await app.waitFor("id:scoped-export-confirmation");
  expect(app.storage()["picked-response"]).toBe(undefined);
  await app.press("id:scoped-export-accept");
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !!app.storage()["picked-response"]);
  const writes = app
    .requests()
    .filter((r) => r.method !== "GET")
    .map((r) => JSON.parse(r.body!));
  expect(writes).toEqual([
    {
      format: "openapi31",
      selection: { mode: "explicit", resources: previewSelection },
    },
    {
      format: "openapi31",
      selection: { mode: "explicit", resources: previewSelection },
      configRevision: 6,
      scopeDigest: "d".repeat(64),
      acceptedDependencies: [],
    },
  ]);
  const saved = JSON.parse(app.storage()["picked-response"]!);
  expect(saved.name).toBe("默认项目.selected.openapi31.json");
  expect(
    JSON.parse(new TextDecoder().decode(Uint8Array.from(saved.bytes))),
  ).toEqual(document);
  expect(app.shows("text:已选 2")).toBe(true);
  await app.setViewport(430, 760);
  for (const id of [
    "directory-batch-export",
    "directory-batch-move",
    "directory-columns",
  ]) {
    const bounds = app.layout("id:" + id)!;
    expect(bounds.x + bounds.width <= 418).toBe(true);
  }
});

test("native directory GraphQL clipboard asks before copying and rereads the exact saved node", async () => {
  let value = JSON.stringify({
    target_type: "graphql",
    name: "订单 GraphQL",
    request: { body: { query_list: [{ query: "query { orders { id } }" }] } },
  });
  const app = await open("./binary-response-fixture.tsx", {
    platform: "linux",
    width: 430,
    height: 760,
    clipboard: "preserve this text",
    network: {
      ...server(directoryClipboardFixture(origin)),
      ["GET " +
      origin +
      "/api/projects/demo/directory-clipboard?graphql=order-query"]: () => ({
        body: { text: value },
      }),
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:order-query");
  const review = async () => {
    await app.press("id:directory-batch-export");
    await app.press("id:scoped-export-format-apipost-clipboard");
    await app.press("id:project-form-submit");
    await app.waitFor("id:scoped-export-clipboard-review");
    expect(app.clipboard()).toBe("preserve this text");
  };
  await review();
  value = value.replace("orders", "previousOrders");
  await app.press("id:project-form-submit");
  await app.waitFor("text:所选定义已经变化，请重新打开导出确认");
  expect(app.clipboard()).toBe("preserve this text");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  await review();
  await app.press("id:project-form-submit");
  await app.waitUntil(() => app.clipboard() === value);
  expect(app.requests().every((entry) => entry.method === "GET")).toBe(true);
  expect(
    app.requests().filter((entry) => entry.url.includes("graphql=order-query"))
      .length,
  ).toBe(4);
  expect(app.storage()["picked-response"]).toBe(undefined);
  expect(app.shows("text:已选 1")).toBe(true);
});

for (const [kind, id, name] of [
  ["grpc", "order-rpc", "订单 gRPC"],
  ["socketio", "order-socket", "订单 Socket.IO"],
]) {
  test(`native directory ${kind} clipboard writes one scoped Apipost node after confirmation`, async () => {
    const selected = [{ kind, id }];
    const dependencies = [{ kind: "folder", id: "业务" }];
    const node = {
      target_type: kind,
      name,
      request: { description: "local fixture" },
    };
    const document = {
      apis: [{ target_type: "folder", name: "业务" }, node],
      models: [],
    };
    const preview = {
      projectId: "demo",
      format: "apipost",
      configRevision: 6,
      documentBytes: new TextEncoder().encode(JSON.stringify(document)).length,
      warnings: ["所选定义可能包含认证和变量"],
      options: { modelNameMode: "namespaced", databaseMode: null },
      scope: {
        requested: selected,
        dependencies,
        included: [...selected, ...dependencies],
        omitted: ["history", "runs"],
        digest: "b".repeat(64),
      },
    };
    const app = await open("./binary-response-fixture.tsx", {
      platform: "linux",
      width: 1363,
      height: 1023,
      clipboard: "previous clipboard text",
      network: {
        ...server({ ...directoryClipboardFixture(origin), configRevision: 6 }),
        ["POST " + origin + "/api/projects/demo/export-preview"]: {
          body: preview,
        },
        ["POST " + origin + "/api/projects/demo/export-selection"]: {
          body: { ...preview, document },
        },
      },
    });
    await app.waitFor("id:tree-folder-业务");
    await app.press("id:tree-folder-业务");
    await app.press("id:directory-list-tab");
    await app.press("id:directory-select-" + kind + ":" + id);
    await app.press("id:directory-batch-export");
    await app.press("id:scoped-export-format-apipost-clipboard");
    await app.press("id:project-form-submit");
    await app.waitFor("id:scoped-export-clipboard-review");
    expect(app.clipboard()).toBe("previous clipboard text");
    expect(app.shows("id:scoped-export-accept")).toBe(false);
    await app.press("id:project-form-submit");
    await app.waitUntil(() => app.clipboard() === JSON.stringify(node));
    const writes = app.requests().filter((entry) => entry.method !== "GET");
    expect(
      writes.map((entry) => [entry.method, new URL(entry.url).pathname]),
    ).toEqual([
      ["POST", "/api/projects/demo/export-preview"],
      ["POST", "/api/projects/demo/export-selection"],
    ]);
    expect(JSON.parse(writes[1].body!)).toEqual({
      format: "apipost",
      selection: { mode: "explicit", resources: selected },
      configRevision: 6,
      scopeDigest: "b".repeat(64),
      acceptedDependencies: dependencies,
    });
    expect(app.storage()["picked-response"]).toBe(undefined);
  });
}

test("native schema reference editing rejects an external target and saves a local boolean target", async () => {
  const source = {
    type: "object",
    required: ["field"],
    properties: { field: { description: "保留说明", example: 0 } },
    $defs: { denied: false },
  };
  const app = await launch();
  await app.waitFor("id:url");
  await app.press("label:设计");
  await app.press("id:design-tab-body");
  await app.hover("id:design-body-card");
  await app.press("id:design-request-schema-inline");
  await app.clear("id:request-schema-json");
  await app.type("id:request-schema-json", JSON.stringify(source));
  await app.hover("id:design-body-card");
  await app.press("id:visual-schema");
  await app.press("label:引用 field");
  await app.type("label:本地 JSON Pointer", "https://example.test/schema");
  await app.press("label:应用字段");
  await app.waitFor("text:仅支持当前结构内的JSON Pointer引用");
  await app.clear("label:本地 JSON Pointer");
  await app.type("label:本地 JSON Pointer", "#/$defs/denied");
  await app.press("label:应用字段");
  await app.press("id:share-window >> label:关闭");
  expect(JSON.parse(app.value("id:request-schema-json")!)).toEqual(source);
  await app.hover("id:design-body-card");
  await app.press("id:visual-schema");
  await app.press("label:引用 field");
  await app.type("label:本地 JSON Pointer", "#/$defs/denied");
  await app.press("label:应用字段");
  await app.press("id:share-window >> label:确定");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const payload = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(payload.requests[0].schema).toEqual({
    ...source,
    properties: {
      field: { ...source.properties.field, $ref: "#/$defs/denied" },
    },
  });
  expect(
    app.requests().some((r) => r.url.startsWith("https://example.test/")),
  ).toBe(false);
});

test("native directory sharing saves exactly the selected typed resources and preserves the HTTP draft", async () => {
  const data = directoryListFixture(origin);
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1363,
    height: 1023,
    network: server({
      ...data,
      protocols: [{ ...data.protocols[0], id: "write", folder: "业务/订单" }],
    }),
  });
  await app.waitFor("id:url");
  const local = origin + "/share-draft-only";
  await app.clear("id:url");
  await app.type("id:url", local);
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-http:write");
  await app.press("id:directory-select-sse:write");
  await app.press("id:directory-batch-share");
  await app.waitFor("text:已选择 2 项");
  await app.waitFor("id:share-copy");
  const saves = app.requests().filter((request) => request.method === "PUT");
  expect(saves.length).toBe(1);
  const saved = JSON.parse(saves[0].body!);
  const share = saved.settings.documentShares[0];
  expect(share.kind).toBe("custom");
  expect(share.refs).toEqual(["http:write", "sse:write"]);
  expect(saved.requests[0].url).toBe(data.requests[0].url);
  await app.keyboard.press("Escape");
  await app.waitFor("id:share-window", { state: "gone" });
  expect(app.shows("text:已选 2")).toBe(true);
  await app.press("id:http-tab-read");
  expect(app.value("id:url")).toBe(local);
  expect(
    app.requests().filter((request) => request.method === "PUT").length,
  ).toBe(1);
});

test("native directory sharing refuses a refreshed selection before creating a local share", async () => {
  const original = fixtureProject({
    ...directoryListFixture(origin),
    configRevision: 2,
    _diskFingerprint: "a".repeat(64),
  });
  let replaced = false;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    network: {
      ...server(original),
      ["GET " + origin + "/api/projects/demo"]: () => ({
        body: replaced
          ? { ...original, configRevision: 3, _diskFingerprint: "b".repeat(64) }
          : original,
      }),
    },
  });
  await app.waitFor("id:tree-folder-业务");
  await app.press("id:tree-folder-业务");
  await app.press("id:directory-list-tab");
  await app.press("id:directory-select-page");
  replaced = true;
  await app.press("id:directory-batch-share");
  await app.waitFor("text:项目已变化，请刷新接口列表后重新选择");
  expect(app.shows("id:share-window")).toBe(false);
  expect(app.requests().every((request) => request.method === "GET")).toBe(
    true,
  );
  expect(app.shows("text:已选 2")).toBe(true);
});

test("native seed settings identify the clock and timezone used by imported date rules", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      settings: {
        mockFieldRules: [
          {
            id: "date",
            pattern: "created",
            type: "string",
            mock: "@datetime",
            apipostSource: { projectId: "fixture", id: "date" },
          },
        ],
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  await app.press("id:mock-tab-settings");
  await app.press("label:配置智能字段 Mock");
  await app.waitFor(
    "text:Apipost 日期规则使用系统时钟，本地日期格式还取决于系统时区。",
  );
  await app.press("label:编辑");
  await app.waitFor("id:imported-date-clock");
  await app.waitFor("text:Apipost 导入规则 · 精确匹配");
});

test("native imported wildcard rules identify their matching mode in the editor", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      settings: {
        mockFieldRules: [
          {
            id: "fixture-count",
            pattern: "count*",
            type: "integer",
            mock: "@integer(1,1)",
            apipostSource: {
              projectId: "fixture",
              id: "count",
              matchType: "wildcard",
            },
          },
        ],
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("label:Mock");
  await app.press("id:mock-tab-settings");
  await app.press("label:配置智能字段 Mock");
  await app.press("label:编辑");
  await app.waitFor("text:Apipost 导入规则 · 通配符匹配");
  await app.clear("id:resource-input-name");
  await app.type("id:resource-input-name", "Count rule");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:Count rule");
  await app.waitFor("text:count*");
  const write = app.requests().find((request) => request.method === "PUT");
  expect(JSON.parse(write!.body!).settings.mockFieldRules[0]).toMatchObject({
    name: "Count rule",
    mock: "@integer(1,1)",
    apipostSource: { projectId: "fixture", id: "count", matchType: "wildcard" },
  });
});

test("native Mock rule rejects a blank pattern and saves an optional name using the pattern", async () => {
  const app = await launch(1188, 848);
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-mockFieldRules");
  await app.press("id:new-mockFieldRules");
  await app.clear("id:resource-input-pattern");
  await app.press("id:project-form-submit");
  await app.waitFor("text:请输入字段通配符");
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);

  await app.press("label:string");
  await app.type("id:resource-input-mock", "@cname()");
  await app.type("id:resource-input-pattern", "auditMockTag");
  await app.press("id:project-form-submit");
  await app.waitUntil(() => !app.shows("id:project-form"));
  await app.waitFor("text:auditMockTag");
  const write = app.requests().find((request) => request.method === "PUT");
  expect(JSON.parse(write!.body!).settings.mockFieldRules[0]).toMatchObject({
    name: "auditMockTag",
    pattern: "auditMockTag",
    type: "string",
    mock: "@cname()",
  });
});

test("PostgreSQL write confirmation includes the complete SQL and identifies the scope of the affected-row limit", async () => {
  const { newConnection, writeDescription } = await import("../database-form");
  const config = {
    ...newConnection("postgres"),
    host: "db.test",
    port: "5434",
    database: "orders",
    user: "editor",
  };
  const sql =
    "UPDATE orders SET label = '" + "a".repeat(510) + "' WHERE id = 42";
  const text = writeDescription(config, sql);
  expect(text).toContain("db.test:5434/orders（editor）");
  expect(text).toContain(sql);
  expect(text).toContain("触发器");
  expect(text).toContain("序列");
});

test("PostgreSQL pending writes lock provider and TLS until the receipt returns", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 820,
    height: 940,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
      ["GET " + lane + "/database-connections"]: { body: [] },
      ["POST " + lane + "/database"]: {
        body: { committed: true },
        delay: 1800,
      },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("text:数据库连接");
  await app.press("label:数据库类型");
  await app.press("text:PostgreSQL");
  await app.waitFor("id:db-host");
  await app.type("id:db-host", "db.test");
  await app.type("id:db-user", "editor");
  await app.type("id:db-database", "orders");
  await app.clear("id:db-sql");
  await app.type("id:db-sql", "UPDATE orders SET n=42");
  const write = "label:仅本次允许 PostgreSQL 写入（单条 DML）";
  await app.press(write);
  await app.press("label:验证 TLS");
  expect(app.shows("text:执行只读查询")).toBe(true);
  await app.press("label:验证 TLS");
  await app.press(write);
  await app.press("id:db-query");
  await chooseConfirmAction(app, "cancel");
  expect(app.requests().filter((r) => r.method === "POST")).toHaveLength(0);
  await app.press(write);
  await app.press("id:db-query");
  await chooseConfirmAction(app, "write");
  await app.waitFor("text:正在执行写入…");
  expect(app.enabled("label:数据库类型")).toBe(false);
  expect(app.enabled("label:验证 TLS")).toBe(false);
  await app.waitFor("id:db-result");
  expect(app.enabled("label:数据库类型")).toBe(true);
  expect(app.enabled("label:验证 TLS")).toBe(true);
  expect(app.shows("text:执行只读查询")).toBe(true);
  const sent = JSON.parse(
    app
      .requests()
      .find((r) => r.method === "POST" && r.url.endsWith("/database"))!.body!,
  );
  expect(sent.type).toBe("postgres");
  expect(sent.allowWrite).toBe(true);
  expect(sent.sql).toBe("UPDATE orders SET n=42");
});

test("PostgreSQL read receipts and failed writes preserve the native provider controls", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 820,
    height: 940,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + origin + "/api/database-capabilities"]: { body: {} },
      ["GET " + lane + "/database-connections"]: { body: [] },
      ["POST " + lane + "/database"]: {
        status: 400,
        body: { error: "fixture database refused" },
        delay: 1100,
      },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("text:数据库连接");
  await app.press("label:数据库类型");
  await app.press("text:PostgreSQL");
  await app.type("id:db-host", "db.test");
  await app.type("id:db-user", "editor");
  await app.type("id:db-database", "orders");
  const write = "label:仅本次允许 PostgreSQL 写入（单条 DML）";
  await app.press(write);
  await app.press("id:db-query");
  await chooseConfirmAction(app, "write");
  await app.waitFor("text:fixture database refused");
  expect(app.shows("text:执行只读查询")).toBe(true);
  expect(app.enabled("label:数据库类型")).toBe(true);
  await app.press("id:db-query");
  await app.waitFor("text:正在查询…");
  expect(app.enabled("label:数据库类型")).toBe(true);
  expect(app.enabled("label:验证 TLS")).toBe(true);
  await app.press("label:数据库类型");
  await app.press("text:SQLite");
  await app.waitFor("id:db-filename");
  expect(app.shows("text:执行只读查询")).toBe(true);
  await app.press("label:仅本次允许 SQLite 写入（单条 DML）");
  await app.press("label:数据库类型");
  await app.press("text:PostgreSQL");
  expect(app.shows("text:执行只读查询")).toBe(true);
});

test("native Cookie dialog ignores a closed instance's delayed read after reopening", async () => {
  const url = origin + "/api/projects/demo/cookies?environmentId=dev";
  let reads = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: {
      ...server(),
      ["GET " + url]: () => {
        const first = ++reads === 1;
        return {
          delay: first ? 1800 : 0,
          body: { enabled: !first, revision: reads, cookies: [] },
        };
      },
    },
  });
  await app.waitFor("id:param-cookies");
  await app.press("id:param-cookies");
  await openEnvironmentCookies(app);
  await app.waitUntil(() => reads === 1);
  await app.keyboard.press("escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  await openEnvironmentCookies(app);
  await app.waitFor("id:cookie-toggle");
  await app.type("id:cookie-domain-input", "fresh.example.test");
  await app.wait(2100);
  expect(reads).toBe(2);
  expect(app.accessibility("id:cookie-toggle")?.checked).toBe("true");
  expect(app.value("id:cookie-domain-input")).toBe("fresh.example.test");
});

test("native Cookie table and menu omit manager and encoding while saved encoding reaches execute", async () => {
  const net = server({ requests: [{ ...request, cookieEncoding: "apipost-name" }] });
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "linux", network: net,
  });
  await app.waitFor("id:param-cookies");
  await app.press("id:param-cookies");
  const checkTable = () => {
    expect(app.shows("id:cookie-manager")).toBe(false);
    expect(app.shows("text:Cookie管理器")).toBe(false);
    expect(app.shows("label:参数表 Cookie 编码")).toBe(false);
    expect(app.shows("text:按项目与环境隔离，默认关闭")).toBe(false);
  };
  checkTable();
  await app.hover("id:debug-cookies-row-0");
  await app.press("id:request-form-columns");
  await app.waitFor("id:request-form-column-description");
  checkTable();
  await app.keyboard.press("Escape");
  await app.press("id:send");
  await app.waitUntil(() => app.requests().some((r) => r.url.endsWith("/execute")));
  const sent = app.requests().find((r) => r.url.endsWith("/execute"))!;
  expect(JSON.parse(sent.body!).request.cookieEncoding).toBe("apipost-name");
});

test("native Cookie delete requires confirmation and survives reopening", async () => {
  const service = origin + "/api/projects/demo/cookies";
  const record = {
    key: "review",
    value: "sample",
    domain: "example.test",
    path: "/",
    hostOnly: true,
  };
  let state = { enabled: true, revision: 3, cookies: [record] };
  const mutations: any[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + service + "?environmentId=dev"]: () => ({ body: state }),
      ["POST " + service]: (r: any) => {
        mutations.push(JSON.parse(r.body));
        state = { ...state, revision: state.revision + 1, cookies: [] };
        return { body: state };
      },
    },
  });
  await app.waitFor("id:param-cookies");
  await app.press("id:param-cookies");
  await openEnvironmentCookies(app);
  await app.waitFor("label:删除 Cookie review");
  await app.press("label:删除 Cookie review");
  await chooseConfirmAction(app, "cancel");
  expect(mutations).toEqual([]);
  await app.press("label:删除 Cookie review");
  await chooseConfirmAction(app, "confirm");
  await app.waitFor("id:cookie-toggle");
  expect(mutations).toEqual([
    {
      operation: "remove",
      domain: "example.test",
      path: "/",
      key: "review",
      expectedRevision: 3,
      environmentId: "dev",
    },
  ]);
  await app.keyboard.press("escape");
  await app.waitFor("id:environment-manager", { state: "gone" });
  await openEnvironmentCookies(app);
  await app.waitFor("id:cookie-toggle");
  expect(app.shows("label:删除 Cookie review")).toBe(false);
});

test("native debug shows an imported HTTPS assumption before sending", async () => {
  const note = "原URL未声明协议，已采用HTTPS；发送前请确认。";
  for (const importNotes of [[note], []]) {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      network: server({
        requests: [
          {
            ...request,
            url: "https://fixture.example.test/items",
            importNotes,
          },
        ],
      }),
    });
    await app.waitFor("id:send");
    expect(app.texts().some((text) => text.includes(note))).toBe(
      importNotes.length > 0,
    );
    expect(app.requests().some((r) => r.url.endsWith("/execute"))).toBe(false);
  }
});

test("native design shows inert original task text and the stored import note", async () => {
  const original = "<sample>still original</sample>";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      requests: [
        {
          ...request,
          importNotes: ["演示：无协议主机已补为 HTTPS"],
          beforeScript: "// current program",
          importedScriptTasks: {
            version: 1,
            before: [
              {
                type: "customScript",
                id: "old",
                name: "旧任务",
                enabled: -1,
                data: original,
                origin: { scope: "folder", id: "source" },
              },
            ],
            after: [],
          },
        },
      ],
    }),
  });
  await app.waitFor("label:设计");
  await app.press("label:设计");
  await app.waitFor("label:原始脚本任务来源（只读）");
  expect(
    app.texts().some((text) => text.includes("无协议主机已补为 HTTPS")),
  ).toBe(true);
  await app.press("label:原始脚本任务来源（只读）");
  await app.press("label:前置 · 旧任务 · 目录：source · 原始停用");
  expect(app.texts().includes(original)).toBe(true);
  expect(
    app.texts().some((text) => text.includes("执行使用当前前置和后置脚本")),
  ).toBe(true);
  expect(
    app.requests().filter((r) => r.method === "PUT" || r.method === "POST"),
  ).toEqual([]);
});

test("native imported functions describe synchronous fallback and retain source identity on save", async () => {
  const source = { projectId: "original", id: "func", description: "fixture" };
  const original = {
    name: "fn_demo",
    kind: "transform",
    body: "return text;",
    apipostSource: source,
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({
        configRevision: 1,
        _diskFingerprint: "project-base",
        settings: { functions: [original] },
      }),
      ["POST " + origin + "/api/projects/demo/function-preview"]: {
        body: { value: "示例", logs: [] },
      },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-functions");
  await app.press("label:编辑");
  expect(
    app
      .texts()
      .some((text) => text.includes("同步异常") && text.includes("返回原输入")),
  ).toBe(true);
  await app.clear("id:resource-input-body");
  await app.type("id:resource-input-body", "return text + '!';");
  await app.press("text:测试函数");
  await app.waitFor('text:"示例"');
  await app.press("id:project-form-submit");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(saved.settings.functions[0]).toMatchObject({
    ...original,
    body: "return text + '!';",
  });
});

test("JSON model inference previews explain example precedence and preserve the editable draft until accepted", async () => {
  const app = await launch();
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.press("label:Raw编辑");
  const draft = "label:模型 Schema JSON";
  await app.waitFor(draft);
  const original = app.value(draft);
  await app.press("label:更多");
  await app.type("label:模型样例", '{"name":"示例"}');
  await app.press("label:生成预览");
  await app.waitFor("label:使用预览");
  expect(
    app.shows(
      "text:生成请求样例时优先使用 example。修改结构后，请同步更新或删除 example。",
    ),
  ).toBe(true);
  expect(app.value(draft)).toBe(original);
  await app.press("label:使用预览");
  const inferred = app.value(draft)!;
  expect(JSON.parse(inferred).example).toEqual({ name: "示例" });
  await app.clear("label:模型样例");
  await app.type("label:模型样例", "{");
  await app.press("label:生成预览");
  expect(app.value(draft)).toBe(inferred);
  await app.keyboard.press("Escape");
  expect(app.requests().some((r) => r.method !== "GET")).toBe(false);
});

test("model sample import stages valid fields and preview refresh reads the draft without saving it", async () => {
  const schemas: unknown[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: {
      ...server(),
      ["POST " + origin + "/api/projects/demo/sample"]: (entry: StubRequest) => {
        const schema = JSON.parse(entry.body!).schema;
        schemas.push(schema);
        return { body: { sample: schema.example || {} } };
      },
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.press("id:model-structure-preview");
  await app.waitFor("id:model-preview-sample");
  await app.keyboard.press("Escape");

  const dialog = "id:share-window";
  const sample = "label:模型样例";
  await app.press("id:model-structure-import");
  await app.type(sample, "{");
  await app.press("label:生成预览");
  await app.waitFor("text:JSON样例格式无效");
  await app.clear(sample);
  await app.type(sample, '{"auditId":"demo","ok":true}');
  await app.press("label:生成预览");
  await app.waitFor(dialog + " >> text:auditId");
  await app.press(dialog + " >> label:取消");
  expect(app.shows("text:auditId")).toBe(false);

  await app.press("id:model-structure-import");
  await app.type(sample, '{"auditId":"demo","ok":true}');
  await app.press("id:model-import-mode");
  await app.press("role:option[完全覆盖]");
  await app.press("label:生成预览");
  await app.press(dialog + " >> label:应用到模型草稿");
  await app.waitFor("text:auditId");
  await app.press("id:model-structure-preview");
  await app.waitFor("id:model-preview-sample");
  await app.press("id:model-preview-refresh");
  await app.waitUntil(() => schemas.length === 3);
  expect(schemas.at(-1)).toMatchObject({
    properties: { auditId: { type: "string" }, ok: { type: "boolean" } },
    example: { auditId: "demo", ok: true },
  });
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

test("model import reads MySQL table metadata and uses the current comment choice", async () => {
  const lane = origin + "/api/projects/demo";
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + lane + "/database-connections"]: { body: [{ id: "reader", type: "mysql", name: "Audit Reader" }] },
      ["POST " + lane + "/dictionary-database"]: (entry: StubRequest) => ({
        body: JSON.parse(entry.body!).table
          ? [{ entry: { key: "audit_code", type: "integer", required: true, default: 7, description: "Audit code" } }]
          : ["audit_fields"],
      }),
    },
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("id:dictionary-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.press("id:model-structure-import");
  await app.press("label:从数据库导入");
  await app.press("id:model-import-db-connection");
  await app.press("text:Audit Reader");
  await app.press("id:model-import-db-table");
  await app.press("text:audit_fields");
  await app.press("label:生成预览");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Audit code")));
  await app.press("id:model-import-comments");
  await app.press("role:option[不导入]");
  await app.press("label:生成预览");
  await app.waitFor("text:audit_code");
  expect(app.texts().some((text) => text.includes("Audit code"))).toBe(false);
  await app.press("id:share-window >> label:应用到模型草稿");
  await app.press("label:Raw编辑");
  const schema = JSON.parse(app.value("label:模型 Schema JSON")!);
  expect(schema.properties.audit_code).toEqual({
    type: "integer", default: 7, description: "SQL NOT NULL（不自动标记API必填）",
  });
  expect(schema.required).toBeUndefined();
  expect(app.requests().some((entry) => entry.method === "PUT")).toBe(false);
});

test("model code uses the draft, keeps shared options and copies without saving", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 716,
    height: 612,
    platform: "linux",
    network: server({
      dictionary: [{
        id: "audit-code",
        name: "Audit Navigation Model",
        schema: {
          type: "object",
          properties: {
            auditId: { type: "string" },
            audit_live_code: { type: "integer", description: "Audit code */ detail" },
            audit_state: { type: "string", enum: ["ready-state", "ready_state"] },
            audit_mode: { type: "string", enum: ["audit"] },
            result_value: { title: "AuditValue", anyOf: [{ type: "string" }, { type: "integer" }] },
            next_value: { title: "AuditValue", type: ["null", "integer"] },
          },
          required: ["auditId"],
        },
      }],
    }),
  });
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.press("label:编辑模型 Audit Navigation Model");
  await app.press("label:Raw编辑");
  const rawModel = "id:model-raw";
  const draft = JSON.parse(app.value(rawModel)!);
  draft.properties.pending_field = { type: "boolean" };
  await app.clear(rawModel);
  await app.type(rawModel, JSON.stringify(draft));
  await app.press("id:share-window >> label:应用到模型草稿");
  await app.press("id:model-structure-code");
  const output = "id:dictionary-model-model-code";
  const name = "id:dictionary-model-code-name";
  await app.waitFor(output);
  await app.waitUntil(() => !!app.value(output));
  expect(modelCodeRequests(app).at(-1)).toMatchObject({
    schemaMode: true, format: "typescript", name: "AuditNavigationModel",
    schema: { properties: { audit_live_code: { type: "integer" }, pending_field: { type: "boolean" } } },
  });
  await app.clear(name);
  await app.type(name, "interface");
  await app.waitFor("text:请输入有效的 TypeScript 模型名称");
  expect(app.value(output)).toBe("");
  await app.clear(name);
  await app.type(name, "AuditEnvelope");
  await app.press("id:dictionary-model-code-just-types");
  await app.press("id:dictionary-model-code-readonly");
  await app.waitUntil(() => !!app.value(output));
  expect(modelCodeRequests(app).at(-1)).toMatchObject({
    name: "AuditEnvelope", options: { "just-types": true, readonly: true },
  });
  await app.press("id:dictionary-model-code-copy");
  expect(app.clipboard()).toBe(app.value(output));
  await app.waitFor("label:已复制代码");
  await app.press("id:dictionary-model-code-format");
  await app.press("text:JSON Schema");
  await app.waitUntil(() => app.value(output)?.startsWith('{"type":"object"') === true);
  expect(JSON.parse(app.value(output)!).required).toEqual(["auditId"]);
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows(output));
  await app.press("id:model-structure-code");
  await app.waitFor(output);
  await app.waitUntil(() => app.value(output)?.startsWith('{"type":"object"') === true);
  expect(JSON.parse(app.value(output)!).properties.audit_mode.enum).toEqual(["audit"]);
  expect(app.requests().filter((entry) => entry.method !== "GET").every((entry) => entry.url === formCodeRoute)).toBe(true);
});

test("case batch cancellation replaces only selected evidence and a restored copy has its own session", async () => {
  const cases = ["A", "B", "C"].map((id) => ({
    id,
    name: id,
    sourceRequestId: request.id,
    request: { ...request, name: id },
    functions: [],
  }));
  const copy = fixtureProject({ id: "copy", name: "恢复副本", cases });
  const sent: any[] = [];
  let hold = false;
  const app = await open("./workbench-fixture.tsx", {
    width: 1000,
    height: 760,
    platform: "linux",
    clock: {},
    network: {
      ...server({ cases }),
      ["POST " + origin + "/api/projects/demo/execute"]: (r: any) => {
        const payload = JSON.parse(r.body);
        sent.push(payload);
        return {
          delay: hold ? 700 : 0,
          body: {
            status: 200,
            outcome: "passed",
            body: "evidence-" + payload.request.name,
          },
        };
      },
      ["POST " + origin + "/api/cancel"]: { body: { cancelled: true } },
      ["POST " + origin + "/api/restore"]: { body: copy },
      ["GET " + origin + "/api/projects/copy"]: { body: copy },
      ["GET " + origin + "/api/projects"]: {
        body: [
          { id: "demo", name: "默认项目" },
          { id: "copy", name: "恢复副本" },
        ],
      },
    },
  });
  await app.waitFor("id:url");
  async function openCases() {
    if (app.shows("id:compact-request-mode")) await app.press("id:compact-request-mode");
    await app.press("label:接口用例");
  }
  await openCases();
  await app.press("id:run-all-cases");
  await app.waitFor("text:/已完成 3/");
  await app.press("label:选择用例 A");
  await app.press("label:选择用例 C");
  await app.waitFor("label:运行所选");
  hold = true;
  await app.press("label:运行所选");
  await app.waitUntil(() => sent.length === 4);
  expect(app.shows("id:case-result-B")).toBe(true);
  expect(app.shows("id:case-result-C")).toBe(false);
  await app.press("label:取消运行");
  await app.waitUntil(() =>
    app.requests().some((r) => r.url.endsWith("/cancel")),
  );
  const cancel = app.requests().find((r) => r.url.endsWith("/cancel"))!;
  expect(JSON.parse(cancel.body!).id).toBe(sent[3].runId);
  await app.wait(800);
  await app.waitFor("text:/已取消/");
  expect(sent.map((v) => v.request.name)).toEqual(["A", "B", "C", "A"]);
  await app.press("id:case-result-C");
  await app.waitFor("text:/本批次已取消，未发送此用例/");
  await app.press("id:case-result-B");
  await app.waitFor("text:/evidence-B/");
  await openManualImport(app);
  await app.press("id:import-source-restore");
  await app.type("id:manual-import-text", JSON.stringify(copy));
  await app.press("id:manual-import-submit");
  await app.waitFor("id:manual-import-dialog", { state: "gone" });
  if (!app.shows("id:run-all-cases")) await openCases();
  await app.waitFor("id:run-all-cases");
  for (const id of ["A", "B", "C"])
    expect(app.shows("id:case-result-" + id)).toBe(false);
  expect(app.shows("id:case-batch-status")).toBe(false);
  expect(sent.length).toBe(4);
});

test("native protocol history caps local search and exports only the unchanged confirmed record", async () => {
  const first = {
    id: "first",
    type: "tcp",
    status: "completed",
    result: { events: [{ data: "original text" }] },
  };
  const second = {
    id: "second",
    type: "sse",
    status: "partial",
    result: { events: [{ data: "unredacted target 雪" }] },
  };
  let fresh = [first, second];
  const files: { name: string; record: unknown }[] = [];
  let reads = 0;
  const app = await open("./protocol-record-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    reducedMotion: true,
    network: {
      ...server({ protocolRuns: [first, second] }),
      ["GET " + origin + "/api/projects/demo/protocol-runs"]: () => {
        reads++;
        return { body: fresh };
      },
      ["POST " + origin + "/api/fixture/saved"]: (r: any) => {
        files.push(JSON.parse(r.body));
        return { body: {} };
      },
    },
  });
  await app.waitFor("id:page-recent");
  await app.press("id:page-recent");
  await app.press("id:recent-sent-tab");
  await app.type("id:recent-search", "none of these HTTP requests");
  await app.press("id:recent-protocol-toggle");
  expect(app.shows("text:部分完成")).toBe(true);
  const field = "label:原始记录关键词";
  const prior = app.requests().length;
  await app.press("id:recent-protocol-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-sse");
  await app.keyboard.press("Escape");
  expect(app.count("text:查看完整记录")).toBe(1);
  await app.press("id:directory-filter-clear");
  await app.keyboard.press("Escape");
  expect(app.count("text:查看完整记录")).toBe(2);
  await app.type(field, "a".repeat(201));
  expect(app.value(field)).toBe("a".repeat(200));
  await app.waitFor("text:暂无符合筛选的已保存协议记录");
  await app.clear(field);
  await app.type(field, "UNREDACTED");
  await app.waitUntil(() => app.count("text:查看完整记录") === 1);
  expect(app.requests().length).toBe(prior);
  await app.press("text:查看完整记录");
  await app.waitFor("id:recent-preview-close");
  const exportAction = "id:recent-preview-export";
  await app.waitUntil(() => app.enabled(exportAction));
  await app.press(exportAction);
  const exportPrompt = await waitConfirmDialog(app);
  expect(exportPrompt.message).toBe("文件包含当前预览的完整消息正文和原始记录。");
  await chooseConfirmAction(app, "cancel");
  await app.waitUntil(() => app.enabled(exportAction));
  expect(reads).toBe(0);
  expect(files.length).toBe(0);
  for (const records of [
    [first],
    [second, second],
    [{ ...second, status: "changed" }],
  ]) {
    fresh = records;
    const nextRead = reads + 1;
    await app.press(exportAction);
    await chooseConfirmAction(app, "export");
    await app.waitUntil(() => reads === nextRead);
    await app.waitFor("text:记录已变化，请重新预览后导出");
    await app.waitUntil(() => app.enabled(exportAction));
    expect(files.length).toBe(0);
  }
  fresh = [second, first];
  await app.press(exportAction);
  await chooseConfirmAction(app, "export");
  await app.waitUntil(() => files.length === 1);
  await app.waitFor("text:记录已导出");
  expect(files).toEqual([{ name: "protocol-record.json", record: second }]);
});

test("native OAuth opens only a currently pending authorization and drops a late reply after closing", async () => {
  const status = origin + "/api/oauth1/status/fixture";
  let pending = false;
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    clock: {},
    network: {
      ...server({
        requests: [
          {
            ...request,
            auth: {
              type: "oauth1",
              consumerKey: "example",
              requestTokenEndpoint: origin + "/oauth1/request",
            },
          },
        ],
      }),
      ["POST " + origin + "/api/oauth1/start"]: {
        body: {
          id: "fixture",
          authorizationUrl: origin + "/authorize?state=fixture",
        },
      },
      ["POST " + origin + "/api/oauth1/cancel"]: { body: { ok: true } },
      ["GET " + status]: () => ({
        delay: 400,
        body: { status: pending ? "pending" : "completed" },
      }),
    },
  });
  await app.waitFor("id:param-auth");
  await app.press("id:param-auth");
  await app.press("id:auth-more-toggle");
  await app.press("id:auth-grant");
  await chooseConfirmAction(app, "begin");
  await app.waitFor("label:Verifier / PIN");
  await app.press("label:打开服务授权页面");
  await app.wait(600);
  expect(app.openedUrls()).toEqual([]);
  pending = true;
  await app.press("label:打开服务授权页面");
  await app.waitUntil(
    () => app.requests().filter((v) => v.url === status).length === 2,
  );
  await app.keyboard.press("escape");
  await app.wait(600);
  expect(app.openedUrls()).toEqual([]);
});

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
  await app.clear("id:url");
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
  await app.clear("id:db-host");
  await app.type("id:db-host", "redis.fixture");
  await app.clear("id:db-database");
  await app.type("id:db-database", "4");
  await app.clear("id:db-sql");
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
  await app.clear("label:字典来源");
  await app.type("label:字典来源", '{"audit":');
  await app.waitFor("text:JSON 格式有误，请检查引号、逗号和括号。");
  expect(app.requests().filter((entry) => entry.url.endsWith("/dictionary-preview"))).toHaveLength(0);
  await app.clear("label:字典来源");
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
    await app.clear("id:request-schema-json");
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

const imagePNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";
const imageJPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8Ab//Z";
const oversizedImageScan = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAH0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAACAdwMgAAABSBpdZAAAAABJRU5ErkJggg==";
const imageBytes = (source: string) =>
  Uint8Array.from(atob(source), (character) => character.charCodeAt(0));

for (const fixture of [
  { name: "truncated PNG", mime: "image/png", bytes: imageBytes(imagePNG).slice(0, 33) },
  { name: "same-length corrupt PNG", mime: "image/png", bytes: imageBytes(imagePNG).map((byte, index) => index === 44 ? byte ^ 1 : byte) },
  { name: "excess inflated PNG data", mime: "image/png", bytes: imageBytes(oversizedImageScan) },
  { name: "truncated JPEG", mime: "image/jpeg", bytes: imageBytes(imageJPEG).slice(0, -2) },
  { name: "same-length corrupt JPEG", mime: "image/jpeg", bytes: imageBytes(imageJPEG).map((byte, index, all) => index === all.length - 1 ? 0 : byte) },
]) {
  test("offline document image rejects " + fixture.name + " after header validation", async () => {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
    });
    await app.waitFor("id:sidebar-document-pixel");
    await app.press("id:sidebar-document-pixel");
    await app.press("id:workspace-document-toggle");
    const field = "id:workspace-document-text";
    await app.waitFor(field);
    app.onPick(() => [{ name: fixture.name, type: fixture.mime, data: fixture.bytes }]);
    await app.press("id:document-tool-image");
    await app.waitFor("text:图片内容无法解码");
    expect(app.value(field)).toBe("");
    expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
  });
}

test("offline document image saves decoded PNG and JPEG at the editor selection", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
  });
  await app.waitFor("id:sidebar-document-pixel");
  await app.press("id:sidebar-document-pixel");
  await app.press("id:workspace-document-toggle");
  const field = "id:workspace-document-text";
  await app.waitFor(field);
  await app.type(field, "intro");
  for (const fixture of [
    { name: "pixel.png", mime: "image/png", body: imagePNG },
    { name: "pixel.jpg", mime: "image/jpeg", body: imageJPEG },
  ]) {
    app.onPick(() => [{ name: fixture.name, type: fixture.mime, data: imageBytes(fixture.body) }]);
    await app.press("id:document-tool-image");
    await app.waitUntil(() => !!app.value(field)?.includes("data:" + fixture.mime + ";base64," + fixture.body));
  }
  const content = "intro\n\n![图片](data:image/png;base64," + imagePNG + ")\n\n![图片](data:image/jpeg;base64," + imageJPEG + ")";
  expect(app.value(field)).toBe(content);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((entry) => entry.method === "PUT"));
  const saved = JSON.parse(app.requests().filter((entry) => entry.method === "PUT").at(-1)!.body!);
  expect(saved.documents[0].content).toBe(content);
  await app.press("id:workspace-document-toggle");
  await app.waitFor("id:document-preview");
  await app.press("id:workspace-document-toggle");
  await app.waitFor(field);
  expect(app.value(field)).toBe(content);
});

test("native global variable reset stays in the draft until confirmed", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      globalVariables: { count: false },
      globalVariableDefinitions: {
        count: { initialValue: { items: [0] }, description: "保留说明" },
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("label:环境与服务");
  await app.press("label:初始值 / 当前值 >> nth=1");
  await app.waitFor("label:当前值 JSON");
  expect(app.value("label:当前值 JSON")).toBe("false");
  await app.press("label:从初始值恢复");
  expect(app.value("label:当前值 JSON")).toBe('{"items":[0]}');
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.press("label:初始值 / 当前值 >> nth=1");
  expect(app.value("label:当前值 JSON")).toBe("false");
  await app.clear("label:初始值 JSON");
  await app.type("label:初始值 JSON", "{");
  await app.press("label:从初始值恢复");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.clear("label:初始值 JSON");
  await app.type("label:初始值 JSON", '{"items":[0]}');
  await app.press("label:从初始值恢复");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const payload = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(payload.globalVariables).toEqual({ count: { items: [0] } });
  expect(payload.globalVariableDefinitions.count).toEqual({
    initialValue: { items: [0] },
    description: "保留说明",
  });
  await app.setViewport(714, 766);
  const actions = "id:environment-actions-dev";
  await app.waitUntil(() => {
    const group = app.layout(actions);
    const remove = app.layout(actions + " >> label:删除");
    const cookies = app.layout(actions + " >> label:管理 默认环境 的 Cookie");
    return !!group && !!remove && !!cookies && group.x + group.width < 714 &&
      remove.x + remove.width <= group.x + group.width + 1 &&
      cookies.x + cookies.width <= group.x + group.width + 1;
  });
});

test("existing script modes survive editing without exposing compatibility controls", async () => {
  const scripts = {
    scriptDialect: "apipost8",
    scriptURLMode: "sdk",
    inheritSharedScripts: false,
    beforeScript: "// 保留前置脚本",
    afterScript: "// 保留后置脚本",
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, ...scripts }] }),
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  expect(app.shows("label:脚本兼容模式")).toBe(false);
  expect(app.shows("label:URL 脚本模式")).toBe(false);
  expect(app.value("id:script-code")).toBe(scripts.beforeScript);
  await app.press("id:param-after");
  expect(app.value("id:script-code")).toBe(scripts.afterScript);
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  expect(app.requests().some((r) => r.method === "PUT" || r.url.endsWith("/execute"))).toBe(false);
  await app.press("id:send");
  await app.waitUntil(() => app.requests().some((r) => r.url.endsWith("/execute")));
  const dispatched = app.requests().find((r) => r.url.endsWith("/execute"))!;
  expect(JSON.parse(dispatched.body!).request).toMatchObject({
    ...scripts,
    scriptURLMode: "sdk",
    scriptDialect: "apipost8",
  });
});

test("offline document image ignores a read from before the editor reopened", async () => {
  const app = await open("./document-image-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
  });
  const field = "id:workspace-document-text";
  const toggle = "id:workspace-document-toggle";
  let picked = false;
  app.onPick(() => {
    picked = true;
    return [{ name: "delayed.png", type: "image/png", data: imageBytes(imagePNG) }];
  });
  await app.waitFor("id:sidebar-document-pixel");
  await app.press("id:sidebar-document-pixel");
  await app.press(toggle);
  await app.waitFor(field);
  await app.press("id:document-tool-image");
  await app.waitUntil(() => picked);
  await app.wait(100);
  await app.press(toggle);
  await app.waitFor("id:workspace-document-preview");
  await app.press(toggle);
  await app.waitFor(field);
  await app.wait(1600);
  expect(app.value(field)).toBe("");
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
  app.onPick(() => [{ name: "current.png", type: "image/png", data: imageBytes(imagePNG) }]);
  await app.press("id:document-tool-image");
  await app.waitUntil(() => !!app.value(field)?.includes(imagePNG));
});

test("saved plan history displays skipped and contradictory assertions distinctly", async () => {
  const run = {
    id: "history-assertions",
    planName: "断言核对",
    createdAt: "2026-01-01T00:00:00Z",
    status: "failed",
    results: [{
      name: "读取记录",
      status: "failed",
      assertions: [
        { name: "<skip>", passed: true, skipped: true, phase: "after" },
        { name: "冲突结果", passed: false, skipped: true, phase: "before" },
        { name: "普通通过", passed: true },
      ],
    }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ runs: [run] }),
  });
  await app.waitFor("id:top-plans");
  await app.press("id:top-plans");
  await app.press("id:plan-tab-runs");
  await app.press("label:执行记录 断言核对");
  await app.waitFor("text:跳过 · 后置 · <skip>");
  expect(app.shows("text:× 前置 · 冲突结果")).toBe(true);
  expect(app.shows("text:✓ 普通通过")).toBe(true);
  expect(app.requests().some((r) => r.method === "POST" && r.url.endsWith("/run"))).toBe(false);
});

for (const location of ["tab", "workspace"] as const) {
  test(`plan history discards a held refresh after returning to the same ${location}`, async () => {
    const record = (id: string) => ({
      id,
      planName: id,
      createdAt: "2026-01-01T00:00:00Z",
      status: "passed",
      results: [],
    });
    const original = fixtureProject({ runs: [record("existing-history")] });
    const endpoint = origin + "/api/projects/demo";
    let auditRead = 0;
    let armed = false;
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      clock: {},
      network: {
        ...server(original),
        ["GET " + endpoint]: () => {
          if (!armed) return { body: original };
          auditRead++;
          return {
            delay: auditRead === 1 ? 500 : 0,
            body: {
              ...original,
              name: "different project metadata",
              configRevision: 99,
              runs: [record(auditRead === 1 ? "late-history" : "fresh-history")],
            },
          };
        },
      },
    });
    await app.waitFor("id:url");
    await app.clear("id:url");
    await app.type("id:url", "/owned-history-draft");
    await app.press("id:top-plans");
    await app.press("id:plan-tab-runs");
    await app.waitFor("text:业务流程执行 · existing-history");
    armed = true;
    const refresh = "label:刷新执行记录";
    await app.press(refresh);
    await app.waitUntil(() => auditRead === 1);
    expect(app.enabled(refresh)).toBe(false);
    if (location === "tab") {
      await app.press("id:plan-tab-plans");
      await app.press("id:plan-tab-runs");
    } else {
      await app.press("id:page-apis");
      await app.press("id:top-plans");
      if (!app.shows(refresh)) await app.press("id:plan-tab-runs");
    }
    await app.wait(600);
    expect(app.shows("text:业务流程执行 · existing-history")).toBe(true);
    expect(app.shows("text:业务流程执行 · late-history")).toBe(false);
    expect(auditRead).toBe(1);
    await app.press(refresh);
    await app.waitFor("text:业务流程执行 · fresh-history");
    expect(auditRead).toBe(2);
    expect(app.shows("text:different project metadata")).toBe(false);
    await app.press("id:page-apis");
    expect(app.value("id:url")).toBe("/owned-history-draft");
    expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
  });
}

for (const outcome of ["withdraw","close","changed receipt"]) {
  test("native scoped final read is single-use after " + outcome, async () => {
    const selected = [{kind:"api",id:"verification"}];
    const document = {apis:[{name:"Verification"}]};
    const preview = {
      projectId:"demo",format:"apipost",configRevision:5,
      documentBytes:new TextEncoder().encode(JSON.stringify(document)).length,
      warnings:["保留所选定义"],options:{modelNameMode:"namespaced",databaseMode:null},
      scope:{requested:selected,dependencies:[],included:selected,omitted:["history"],digest:"a".repeat(64)},
    };
    const endpoint = origin + "/api/projects/demo/export-selection";
    const app = await open("./binary-response-fixture.tsx",{
      platform:"linux",width:1188,height:848,
      network:{
        ...server({...workspaceTreeFixture(origin),configRevision:5}),
        ["POST "+origin+"/api/projects/demo/export-preview"]:{body:preview},
        ["POST "+endpoint]:{delay:700,body:{...preview,document,warnings:outcome==="changed receipt"?["回执已变化"]:preview.warnings}},
      },
    });
    const finals = () => app.requests().filter(r=>r.url===endpoint);
    await openProjectExport(app);
    await app.waitFor("id:scoped-export-selection");
    await app.press("id:export-clear");
    await app.press("id:scoped-export-resource-api/verification");
    await app.press("id:preview-project-export");
    await app.waitFor("id:scoped-export-confirmation");
    await app.press("id:scoped-export-accept");
    await app.press("id:project-form-submit");
    await app.waitUntil(()=>finals().length===1);
    if (outcome==="withdraw") {
      expect(app.enabled("id:scoped-export-accept")).toBe(true);
      await app.press("id:scoped-export-accept");
      await app.waitFor("text:/已撤回导出确认/");
    } else if (outcome==="close") {
      await app.keyboard.press("Escape");
      await app.waitFor("id:scoped-export-confirmation",{state:"gone"});
      await app.wait(800);
    } else {
      await app.waitFor("text:/导出结果与已确认的预览不一致/");
    }
    if(outcome!=="close") {
      expect(app.enabled("id:project-form-submit")).toBe(false);
      await app.keyboard.press("mod+s");
    }
    expect(finals().length).toBe(1);
    expect(app.storage()["picked-response"]).toBe(undefined);
  });
}

for (const oldStatus of [200, 400]) {
  test(`editing a dynamic draft discards an earlier preview receipt (${oldStatus})`, async () => {
    const marker = "{{@value:example}}";
    const endpoint = origin + "/api/projects/demo/dynamic-preview";
    let previews = 0;
    const app = await open("./workbench-fixture.tsx", {
      width: 1363,
      height: 1023,
      platform: "linux",
      clock: {},
      network: {
        ...server({
          requests: [
            {
              ...request,
              body: marker,
              bodyDynamic: {
                example: { source: "fixed", value: "before", format: "json" },
              },
            },
          ],
        }),
        ["POST " + endpoint]: () => {
          if (++previews > 1) return { body: { value: "fresh preview" } };
          return {
            delay: 800,
            status: oldStatus,
            body: { value: "stale preview", error: "stale error" },
          };
        },
      },
    });
    await app.waitFor("id:raw-helper-toggle");
    await app.press("id:raw-helper-toggle");
    await app.press("id:raw-tab-dynamic");
    await app.press("label:编辑 example");
    await app.press("label:预览");
    await app.waitUntil(() => previews === 1);
    await app.clear("label:动态值内容");
    await app.type("label:动态值内容", '"after"');
    await app.wait(900);
    expect(app.enabled("label:预览")).toBe(true);
    expect(app.shows("text:尚未预览")).toBe(true);
    expect(app.shows('text:"stale preview"')).toBe(false);
    expect(app.shows("text:stale error")).toBe(false);
    await app.press("label:预览");
    await app.waitFor('text:"fresh preview"');
    expect(app.value("label:动态值内容")).toBe('"after"');
    const calls = app.requests().filter((r) => r.url === endpoint);
    expect(calls.map((r) => JSON.parse(r.body!).spec.value)).toEqual([
      "before",
      "after",
    ]);
    expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  });
}

test("native URL Query clears invalid input when leaving its field", async () => {
  const url = origin + "/echo?tag=A%2Bb&flag#frag";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, url }] }),
  });
  await app.waitFor("id:param-query");
  await app.press("id:param-query");
  const field = "id:literal-value-0";
  await app.waitFor(field);
  for (const key of ["Escape", "Tab"]) {
    await app.type(field, "%");
    expect(app.value(field)).toBe("A%2Bb%");
    await app.waitFor("text:需输入有效的 URL 编码值，例如 %2B。");
    await app.keyboard.press(key);
    expect(app.value(field)).toBe("A%2Bb");
    expect(app.value("id:url")).toBe(url);
    expect(app.shows("text:需输入有效的 URL 编码值，例如 %2B。")).toBe(false);
  }
  expect(
    app.requests().some((r) => r.method === "PUT" || r.url.endsWith("/execute")),
  ).toBe(false);
});

test("a late function preview error cannot overwrite changed native input", async () => {
  const endpoint = origin + "/api/projects/demo/function-preview";
  let previews = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ configRevision: 1, _diskFingerprint: "project-base" }),
      ["POST " + endpoint]: () =>
        previews++ === 0
          ? { status: 400, body: { error: "old preview error" }, delay: 1300 }
          : { body: { value: "current preview", logs: [] } },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-functions");
  await app.press("id:new-functions");
  await app.type("id:resource-input-name", "identity");
  await app.press("text:测试函数");
  await app.waitUntil(() => app.requests().some((r) => r.url === endpoint));
  await app.clear("id:resource-input-body");
  await app.type("id:resource-input-body", "return 'new';");
  await app.waitUntil(() => app.enabled("text:测试函数"));
  expect(app.shows("text:old preview error")).toBe(false);
  await app.press("text:测试函数");
  await app.waitFor('text:"current preview"');
  const calls = app.requests().filter((r) => r.url === endpoint);
  expect(calls).toHaveLength(2);
  expect(JSON.parse(calls[1].body!).function.body).toBe("return 'new';");
  expect(app.requests().filter((r) => r.method === "PUT")).toHaveLength(0);
});

test("empty native startup uses one bootstrap request without a follow-up write", async () => {
  const bootstrap = origin + "/api/bootstrap-project";
  const projects = origin + "/api/projects";
  let created = false;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + projects]: () => ({
        body: created ? [{ id: "demo", name: "默认项目" }] : [],
      }),
      ["POST " + bootstrap]: () => {
        created = true;
        return { body: { id: "demo" } };
      },
    },
  });
  await app.waitFor("id:url");
  expect(
    app.requests()
      .filter((r) => r.method === "POST" || r.method === "PUT")
      .map((r) => [r.method, r.url]),
  ).toEqual([["POST", bootstrap]]);
});

test("response example ignores preedit and retains its row while a save is pending", async () => {
  const fixtures = server();
  const route = "PUT " + origin + "/api/projects/demo";
  const save = fixtures[route] as (input: unknown) => { body: unknown };
  let writes = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...fixtures,
      [route]: (input) => ({
        ...save(input),
        delay: ++writes === 1 ? 1400 : 0,
      }),
    },
  });
  const body = "id:debug-example-body";
  const savedExamples = () =>
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .map((r) => JSON.parse(r.body!).requests[0].examples);
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.press("id:example-choice-failure");
  await app.compose(body, "weijieshu");
  expect(app.value(body)).toBe("");
  expect(app.shows("id:example-choice-0")).toBe(false);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  expect(savedExamples()).toHaveLength(0);
  await app.compose(body, "");
  await app.type(body, " \n");
  expect(app.shows("id:example-choice-0")).toBe(false);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  await app.type(body, "已提交");
  await app.waitFor("id:example-choice-0");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => savedExamples().length === 1);
  expect(savedExamples()[0]).toEqual([
    {
      name: "失败",
      status: 404,
      body: " \n已提交",
      headers: { "content-type": "text/plain" },
    },
  ]);
  await app.clear(body);
  expect(app.shows("id:example-choice-0")).toBe(true);
  expect(app.value(body)).toBe("");
  expect(app.accessibility("id:save-project")?.description).toBe("未保存");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => savedExamples().length === 2);
  await app.waitUntil(
    () => app.accessibility("id:save-project")?.description === "保存",
  );
  expect(savedExamples()[1]).toEqual([
    { ...savedExamples()[0][0], body: "" },
  ]);
  expect(app.shows("id:example-choice-0")).toBe(true);
  expect(app.requests().some((r) => r.method === "POST")).toBe(false);
});

test("invalid response example survives navigation and blocks reload or replacement until cleared", async () => {
  const stored = {
    name: "原响应",
    status: 200,
    body: '{"code":1}',
    headers: { "content-type": "application/json" },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, examples: [stored] }] }),
  });
  const body = "id:debug-example-body";
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.clear(body);
  await app.type(body, "{");
  await app.press("label:设计");
  await app.press("label:Mock");
  await app.press("id:mock-edit-0");
  await app.clear("label:示例名称");
  await app.type("label:示例名称", "不应替换");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:/请返回调试的响应示例/");
  await app.keyboard.press("Escape");
  await app.press("label:调试");
  await app.press("id:response-响应示例");
  expect(app.value(body)).toBe("{");
  const reads = () =>
    app
      .requests()
      .filter((r) => r.method === "GET" && r.url.endsWith("/projects/demo"))
      .length;
  const before = reads();
  await app.press("label:重新加载项目");
  expect(app.shows("id:confirm-dialog")).toBe(false);
  expect(reads()).toBe(before);
  expect(app.value(body)).toBe("{");
  await app.type(body, " ");
  await app.keyboard.press("Escape");
  expect(app.value(body)).toBe(stored.body);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  await app.clear(body);
  await app.type(body, "{");
  await app.press("label:Mock");
  await app.press("id:mock-delete-0");
  await chooseConfirmAction(app, "delete");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!);
  expect(saved.requests[0].examples).toEqual([]);
});

test("native Socket.IO definition save uses project CAS and preserves another dirty tab", async () => {
  const path = origin + "/api/projects/demo";
  const definition = {
    id: "socket-save",
    name: "Socket save fixture",
    type: "socketio",
    url: origin,
    path: "/socket.io/",
    version: 4,
    transport: "websocket",
    events: [],
  };
  let disk = {
    ...fixtureProject({
      configRevision: 1,
      _diskFingerprint: "socket-original",
    }),
    settings: { socketioDefinitions: [definition] },
  };
  let conflict = true;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    network: {
      ...server(disk),
      ["GET " + path]: () => ({ body: disk }),
      ["PUT " + path]: (req: StubRequest) => {
        if (conflict)
          return { status: 409, body: { error: "Socket CAS stale" } };
        disk = {
          ...JSON.parse(req.body!),
          revision: 2,
          configRevision: 2,
          _diskFingerprint: "socket-saved",
        };
        return { body: disk };
      },
    },
  });
  await app.waitFor("id:url");
  await app.clear("id:url");
  await app.type("id:url", origin + "/unsaved-http");
  await app.press("id:tree-socketio-socket-save");
  await app.clear("id:protocol-url");
  await app.type("id:protocol-url", origin + "/socket-draft");
  await app.press("id:socketio-save");
  await app.waitFor("text:Socket CAS stale");
  expect(app.value("id:protocol-url")).toBe(origin + "/socket-draft");
  expect(disk.settings.socketioDefinitions[0].url).toBe(origin);
  const mutations = () => app.requests().filter((r) => r.method !== "GET");
  expect(mutations().length).toBe(1);

  conflict = false;
  await app.press("id:socketio-save");
  await app.waitFor("text:项目设置已保存");
  expect(mutations().map((r) => [r.method, r.url])).toEqual([
    ["PUT", path],
    ["PUT", path],
  ]);
  for (const mutation of mutations()) {
    const sent = JSON.parse(mutation.body!);
    expect(sent.configRevision).toBe(1);
    expect(sent._diskFingerprint).toBe("socket-original");
    expect(sent.requests[0].url).toBe(request.url);
    expect(sent.settings.socketioDefinitions[0].url).toBe(
      origin + "/socket-draft",
    );
  }
  expect(disk.settings.socketioDefinitions[0].url).toBe(
    origin + "/socket-draft",
  );
  await app.press("id:http-tab-first");
  expect(app.value("id:url")).toBe(origin + "/unsaved-http");
});

test("new folder scripts stay disabled until the editor explicitly enables that scope", async () => {
  const legacyScript = "apt.setVar('legacy', 'on')";
  const folderScript = "apt.setVar('folder', 'on')";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 980,
    platform: "linux",
    network: server({
      settings: {
        globalScripts: { beforeScript: legacyScript },
        globalAuth: { type: "bearer", token: "project-fixture" },
      },
    }),
  });
  const saves = () => app.requests().filter((entry) => entry.method === "PUT");
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("id:settings-nav-parameters");
  await app.waitFor("label:参数作用范围");
  await app.press("label:参数作用范围");
  await app.press("text:示例接口");
  await app.press("id:global-parameter-beforeScript");
  expect(app.value("label:预执行操作")).toBe("");
  await app.type("label:预执行操作", folderScript);
  await app.press("id:global-parameter-auth");
  await app.press("label:共享认证");
  expect(saves()).toHaveLength(0);
  await app.press("text:保存配置");
  await app.waitUntil(() => saves().length === 1);
  await app.waitFor("text:已保存到本地");
  const drafts = JSON.parse(saves()[0].body!).settings;
  expect(drafts.folderScripts["示例接口"]).toEqual({
    beforeScript: folderScript,
    enabled: false,
  });
  expect(drafts.globalScripts).toEqual({ beforeScript: legacyScript });
  expect(drafts.folderAuth).toEqual({ 示例接口: { type: "none" } });
  expect(drafts.globalAuth).toEqual({
    type: "bearer",
    token: "project-fixture",
  });

  await app.press("id:global-parameter-beforeScript");
  await app.press("label:共享前后置脚本");
  await app.press("text:保存配置");
  await app.waitUntil(() => saves().length === 2);
  expect(
    JSON.parse(saves()[1].body!).settings.folderScripts["示例接口"],
  ).toEqual({
    beforeScript: folderScript,
    enabled: true,
  });
});
test("Network settings align system authentication and certificate fields", async () => {
  const path = origin + "/api/workbench/network";
  const settings = {
    revision: 0,
    proxy: { mode: "system", host: "", port: "", http: true, https: false },
    ca: { enabled: false, name: "" },
    clients: [],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1030,
    height: 700,
    platform: "windows",
    network: { ...server(), ["GET " + path]: { body: settings } },
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-proxy");
  await app.waitFor("id:proxy-env");
  await app.press("id:proxy-auth");
  await app.waitFor("id:proxy-save");
  const env = app.layout("id:proxy-env")!;
  const auth = app.layout("id:proxy-auth")!;
  expect(auth.x).toBe(env.x);
  expect(app.layout("id:proxy-save")!.x + app.layout("id:proxy-save")!.width).toBe(auth.x + auth.width);
  const user = app.layout("id:proxy-user")!;
  const password = app.layout("label:密码")!;
  expect(user.x).toBe(password.x);
  expect(user.width).toBe(password.width);
  expect(user.x + user.width).toBe(auth.x + auth.width);
  await app.press("label:显示或隐藏密码");
  expect(app.shows("text:已保存")).toBe(false);
  await app.press("id:settings-tab-certificate");
  await app.press("text:添加证书");
  await app.waitFor("id:client-submit");
  const host = app.layout("id:client-host")!;
  const port = app.layout("id:client-port")!;
  const submit = app.layout("id:client-submit")!;
  expect(host.y + host.height / 2).toBe(port.y + port.height / 2);
  expect(port.x + port.width).toBe(submit.x + submit.width);
  expect(app.layout("id:client-back")!.y).toBe(submit.y);
  expect(app.value("id:client-port")).toBe("443");
  await app.press("id:client-back");
  await app.waitFor("text:添加证书");
  await app.press("id:settings-tab-license");
  await app.waitFor("text:MIT License");
});

test("shared parameter tables allow editing empty rows and opening menus without changing JSON", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: "{}", inheritGlobalParameters: false }] }),
  });
  await app.waitFor("id:body-code");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.waitFor("id:description-param-type-0 >> text:string");
  await app.press("id:raw-body-reextract");
  await app.waitFor("id:description-param-row-0");
  await app.hover("id:description-param-description-0");
  await app.rightClick("id:description-param-grip-0");
  await app.waitFor("text:应用字典参数");
  await app.keyboard.press("Escape");
  await app.waitFor("text:应用字典参数", { state: "gone" });
  await app.press("id:description-param-check-all");
  expect(app.accessibility("id:description-param-enable-0")?.checked).toBe("false");
  await app.press("id:description-param-enable-0");
  await app.press("id:description-param-type-0");
  await app.press("text:/^integer$/");
  await app.press("id:description-param-required-0");
  await app.type("id:description-param-value-0", "42");
  await app.type("id:description-param-description-0", "编号");
  await app.type("id:description-param-key-0", "id");
  await app.waitFor("id:description-param-key-1");
  expect(app.value("id:description-param-value-0")).toBe("42");
  expect(app.value("id:description-param-description-0")).toBe("编号");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.keyboard.press("Escape");
  await app.waitFor("id:debug-form-dynamic-menu", { state: "gone" });
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-description-library-0");
  await app.waitFor("id:description-param-description-library-entry-0");
  await app.keyboard.press("Escape");
  await app.waitFor("id:description-param-description-library-entry-0", { state: "gone" });
  await app.keyboard.press("Escape");
  await app.waitFor("id:raw-body-reextract", { state: "gone" });
  expect(app.value("id:body-code")).toBe("{}");
});

test("shared parameter tables support nested bulk edits and sorting in descriptions", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: '{"id":42}' }] }),
  });
  await app.waitFor("id:body-code");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-complete");
  await app.waitFor("id:form-bulk-source");
  expect(app.value("id:form-bulk-source")).toBe("id:42");
  await app.type("id:bulk-param-key-1", "name");
  await app.type("id:bulk-param-value-1", "Ada");
  expect(app.value("id:form-bulk-source")).toBe("id:42\nname:Ada");
  await app.press("label:确定");
  await app.waitFor("id:form-bulk-source", { state: "gone" });
  expect(app.value("id:description-param-value-1")).toBe("Ada");
  await app.rightClick("id:description-param-grip-1");
  await app.press("text:上移");
  expect(app.value("id:description-param-key-0")).toBe("name");
  await app.drag("id:description-param-grip-0", { x: 0, y: 40 });
  await app.waitUntil(() => app.value("id:description-param-key-0") === "id");
  await app.hover("id:description-param-row-1");
  await app.press("id:description-param-delete-1");
  expect(app.value("id:description-param-key-1")).toBe("");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-columns");
  await app.waitFor("id:description-param-column-type");
  await app.keyboard.press("Escape");
  await app.press("id:raw-body-reextract");
  expect(app.value("id:description-param-key-0")).toBe("id");
  await app.keyboard.press("Escape");
  expect(app.value("id:body-code")).toBe('{"id":42}');
});

test("shared parameter tables keep errors visible and separate inherited, preview and request edits", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: "{}", inheritGlobalParameters: false }] }),
  });
  await app.waitFor("id:body-code");
  await app.clear("id:body-code");
  await app.type("id:body-code", "{");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.waitFor("text:请输入有效的 JSON 正文");
  expect(app.value("id:description-param-key-0")).toBe("");
  await app.keyboard.press("Escape");
  await app.press("label:设计");
  await app.press("id:design-tab-headers");
  await app.waitFor("id:public-param-type-0 >> text:string");
  await app.type("id:public-param-key-0", "X-Preview");
  await app.type("id:public-param-value-0", "test");
  expect(app.value("id:public-param-value-0")).toBe("test");
  await app.hover("id:design-headers-row-0");
  await app.press("id:design-headers-complete");
  await app.waitFor("id:bulk-param-type-0 >> text:string");
  expect(app.value("id:form-bulk-source")).toBe("");
  await app.type("id:form-bulk-source", "key:value");
  await app.waitFor("id:bulk-param-key-1");
  expect(app.value("id:bulk-param-key-0")).toBe("key");
  await app.clear("id:form-bulk-source");
  await app.waitFor("id:bulk-param-key-1", { state: "gone" });
  expect(app.value("id:bulk-param-key-0")).toBe("");
  await app.keyboard.press("Escape");
  expect(app.value("id:design-headers-key-0")).toBe("");
  expect(app.shows("id:design-headers-key-1")).toBe(false);
});

test("response example saves JSONC descriptions, reloads and tracks comment-only edits", async () => {
  const stored = { name: "成功", status: 200, body: "{}", headers: { "content-type": "application/json" } };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 980, platform: "windows",
    network: server({ requests: [{ ...request, examples: [stored] }] }),
  });
  const editor = "id:debug-example-body";
  const source = '{\n  "code": 200, // 业务状态码\n  "userId": 1001, // 用户编号\n  "name": "小林", // 用户昵称\n  "active": true // 是否启用\n}';
  const puts = () => app.requests().filter((r) => r.method === "PUT");
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.press("id:example-choice-failure");
  await app.hover(editor);
  await app.press("id:example-descriptions");
  await app.press("id:raw-body-reextract");
  await app.waitFor("id:description-param-type-0 >> text:string");
  expect(app.shows("text:未提取到字段")).toBe(false);
  const placeholder = app.layout("id:description-param-row-0")!;
  const star = app.layout("id:description-param-required-0")!;
  expect(star.y + star.height / 2).toBe(placeholder.y + placeholder.height / 2);
  await app.keyboard.press("Escape");
  await app.press("id:example-choice-0");
  await app.waitUntil(() => app.value(editor) === stored.body);
  await app.clear(editor);
  await app.type(editor, source);
  await app.waitUntil(() => app.value(editor) === source);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => puts().length === 1);
  const saved = JSON.parse(puts()[0].body!).requests[0].examples[0];
  expect(JSON.parse(saved.body)).toEqual({ code: 200, userId: 1001, name: "小林", active: true });
  expect(saved.bodyJsonc).toBe(source);
  await app.waitFor("text:已保存到本地");
  await app.press("label:重新加载项目");
  await app.waitUntil(() => app.requests().filter((r) => r.method === "GET" && r.url.endsWith("/projects/demo")).length > 1);
  await app.press("id:response-响应示例");
  await app.waitFor(editor);
  expect(app.value(editor)).toBe(source);
  await app.hover(editor);
  await app.press("id:example-descriptions");
  await app.waitFor("id:description-param-key-4");
  for (const [index, label] of ["业务状态码", "用户编号", "用户昵称", "是否启用"].entries())
    expect(app.value("id:description-param-description-" + index)).toBe(label);
  expect(app.value("id:description-param-key-4")).toBe("");
  await app.keyboard.press("Escape");
  await app.hover(editor);
  await app.press("id:example-more");
  await app.press("id:example-find");
  await app.type("id:example-find-input", "用户编号");
  await app.press("label:切换替换栏");
  await app.type("id:example-replace-input", "账户编号");
  await app.press("label:全部替换");
  await app.keyboard.press("Escape");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => puts().length === 2);
  const updated = JSON.parse(puts()[1].body!).requests[0].examples[0];
  expect(updated.body).toBe(saved.body);
  expect(updated.bodyJsonc).toBe(source.replace("用户编号", "账户编号"));
  await app.hover(editor);
  await app.press("id:example-more");
  await app.press("id:example-compact");
  expect(app.value(editor)).toContain('"userId":1001,// 账户编号');
});

test("response example toolbar follows editor hover and keeps helper edits isolated", async () => {
  const stored = { name: "成功", status: 200, body: '{"ok":true}', headers: { "content-type": "application/json" } };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 980, platform: "windows",
    network: server({
      parameterDictionary: [{ id: "count", key: "count", type: "integer", example: 7 }],
      requests: [{ ...request, examples: [
        stored, { ...stored, name: "失败", status: 404 },
        { ...stored, name: "Synthetic audit fixture", status: 202 },
      ] }],
    }),
  });
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.waitFor("id:debug-example-body");
  await app.hover("id:send");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(0);
  await app.hover("id:debug-example-body");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(1);
  await app.press("id:example-format");
  expect(app.value("id:debug-example-body")).toContain("\n");
  await app.hover("id:send");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(0);
  await app.hover("id:debug-example-body");
  await app.press("id:example-more");
  await app.press("id:example-compact");
  expect(app.value("id:debug-example-body")).toBe(stored.body);
  await app.hover("id:debug-example-body");
  await app.press("id:example-descriptions");
  await app.waitFor("id:raw-body-reextract");
  await app.keyboard.press("Escape");
  await app.waitFor("id:raw-body-reextract", { state: "gone" });
  await app.press("id:example-helper-toggle");
  await app.waitFor("id:example-helper-panel");
  const help = app.layout("id:example-helper-panel >> id:raw-dictionary-help")!;
  expect(help.x + help.width).toBeLessThanOrEqual(app.layout("id:response-layout")!.x);
  await app.press("id:example-helper-panel >> id:raw-entry-count");
  const changed = app.value("id:debug-example-body")!;
  expect(JSON.parse(changed)).toEqual({ ok: true, count: 7 });
  expect(app.value("id:body-code")).toBe(request.body);
  await app.press("id:example-helper-toggle");
  await app.press("id:example-expand");
  await app.waitFor("id:example-expanded-body");
  await app.clear("id:example-expanded-body");
  await app.keyboard.press("Escape");
  await app.waitFor("id:example-expanded-body", { state: "gone" });
  expect(app.value("id:debug-example-body")).toBe(changed);
  await app.press("id:example-expand");
  await app.waitFor("id:example-expanded-body");
  await app.clear("id:example-expanded-body");
  await app.type("id:example-expanded-body", stored.body);
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:example-expanded-body", { state: "gone" });
  expect(app.value("id:debug-example-body")).toBe(stored.body);
  await app.press("id:response-layout");
  await app.press("label:左右分屏");
  await app.waitFor("id:debug-example-body");
  expect(app.layout("id:debug-example-body")!.x).toBeGreaterThan(app.layout("id:body-code")!.x);
  await app.press("id:response-layout");
  await app.press("label:上下分屏");
  await app.waitFor("id:debug-example-body");
  expect(app.layout("id:debug-example-body")!.y).toBeGreaterThan(app.layout("id:body-code")!.y);
});

test("response example imports the current response and replaces text only in the example", async () => {
  const app = await launch(1280, 980);
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("id:http-response-status >> text:200");
  await app.press("id:response-响应示例");
  await app.hover("id:debug-example-body");
  await app.press("id:example-import");
  expect(app.value("id:debug-example-body")).toBe('{"ok":true}');
  await app.hover("id:debug-example-body");
  await app.press("id:example-more");
  await app.press("id:example-find");
  await app.type("id:example-find-input", "true");
  await app.waitFor("text:1 处匹配");
  await app.press("label:切换替换栏");
  await app.type("id:example-replace-input", "false");
  await app.press("label:全部替换");
  await app.keyboard.press("Escape");
  expect(app.value("id:debug-example-body")).toBe('{"ok":false}');
  expect(app.value("id:body-code")).toBe(request.body);
});

test("operation cards drag across types and persist the displayed order", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  for (const key of ["wait", "assertions"]) {
    await app.press("id:add-request-operation");
    await app.press("id:add-request-operation-" + key);
  }
  await app.waitFor("id:assert-target-0");
  await app.type("id:assert-target-0", "$.ok");
  await app.drag("id:operation-drag-1", { x: 0, y: -99 });
  await app.press("id:param-before");
  await app.press("id:param-after");
  await app.waitFor("id:operation-drag-0");
  expect(app.value("id:assert-target-0")).toBe("$.ok");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.operationLayout.after.map((row: any) => row.group)).toEqual([
    "assertions",
    "after",
  ]);
  expect(saved.after[0].milliseconds).toBe(1000);
});

test("database action inserts dynamic values, selects scopes and drags output rows", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 1080,
    platform: "windows",
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [{ id: "db", name: "本地测试", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-database");
  await app.waitFor("id:db-select-0");
  await app.press("id:db-select-0");
  await app.press("text:本地测试");
  await app.type("id:db-sql-0", "SELECT ");
  await app.press("id:db-dynamic-0");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  await app.type("id:form-fixed-input", "Ada");
  await app.press("label:插入");
  await app.press("id:db-print-0");
  await app.hover("id:db-result-row-0");
  await app.type("id:db-result-name-0", "first");
  await app.press("id:db-result-scope-0");
  await app.press("text:全局变量");
  await app.type("id:db-result-path-0", "$.rows");
  await app.type("id:db-result-name-0-1", "second");
  await app.press("id:db-result-scope-0-1");
  await app.press("text:环境变量");
  await app.hover("id:db-result-row-0-1");
  await app.drag("id:db-result-drag-0-1", { x: 0, y: -36 });
  expect(app.value("id:db-result-name-0")).toBe("second");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0].before[0];
  expect(saved.outputs.map((v: any) => v.scope)).toEqual([
    "environment",
    "global",
  ]);
  expect(saved.sql).toBe("SELECT [[动态值1]]");
  expect(saved.bindings[1].value).toBe("Ada");
  expect(saved.printResult).toBe(true);
  expect(saved.connectionId).toBe("db");
});

test("action expansion keeps its grip centered and preserves the editor across folding", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-assertions");
  await app.waitFor("id:assert-target-0");
  await app.type("id:assert-target-0", "$.name");
  await app.wait(300);
  const height = () => app.layout("id:operation-drag-0")!.height;
  const before = height();
  expect(before).toBeGreaterThan(100);
  await app.press("label:折叠操作");
  await app.wait(320);
  expect(height()).toBeLessThan(50);
  await app.press("label:展开操作");
  await app.wait(320);
  expect(height()).toBe(before);
  expect(app.value("id:assert-target-0")).toBe("$.name");
  await app.press("id:assert-tool-0");
  await app.waitFor("id:path-expression");
  expect(app.value("id:path-expression")).toBe("$.name");
  await app.clear("id:path-input");
  await app.type("id:path-input", '{"name":"Ada"}');
  expect(app.value("id:path-result")).toBe('"Ada"');
});

test("a wide assertion choice opens a menu at least as wide as its trigger", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-assertions");
  const trigger = "id:assert-source-0";
  await app.waitFor(trigger);
  await app.wait(300);
  await app.press(trigger);
  const option = "role:option[Response XML]";
  await app.waitFor(option);
  const width = app.layout(trigger)!.width;
  expect(width).toBeGreaterThan(300);
  // Each option sits inside 4 px of padding and a 1 px border on each side.
  expect(app.layout(option)!.width + 10).toBeGreaterThanOrEqual(width);
});

test("document share deselection clears row hover when the pointer leaves a focused checkbox", async () => {
  const id = "69efc06f-0813-48a0-ac81-1a70d74749ad";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: server({
      settings: {
        documentShares: [{
          id, name: request.name, kind: "http", refs: ["http:first"],
          attributes: [], access: "public", period: "permanent",
          updatedAt: Date.now(), expiresAt: null,
        }],
      },
    }),
  });
  await app.waitFor("id:page-docs");
  await app.press("id:page-docs");
  await app.waitFor("id:share-new");
  expect(app.shows("label:预览项目文档")).toBe(false);
  expect(app.shows("label:导出文档")).toBe(false);
  const row = "id:share-row-" + id;
  const checkbox = "label:选择 " + request.name;
  const edit = "label:编辑 " + request.name;
  await app.waitFor(row);
  const idle = app.viewStyle(row)?.backgroundColor;
  await app.hover(checkbox);
  await app.press(checkbox);
  await app.waitFor("text:批量删除");
  await app.press(checkbox);
  await app.waitFor("id:share-new");
  await app.hover("id:share-new");
  await app.wait(180);
  expect(app.viewStyle(row)?.backgroundColor).toBe(idle);
  expect(app.viewStyle(edit)?.effectiveOpacity).toBe(0);
  await app.hover(checkbox);
  await app.wait(180);
  expect(app.viewStyle(edit)?.effectiveOpacity).toBe(1);
});

test("document shares page replaces dropdown filters with category underline tabs", async () => {
  const httpId = "69efc06f-0813-48a0-ac81-1a70d74749ad";
  const customId = "79efc06f-0813-48a0-ac81-1a70d74749ae";
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 848,
    platform: "windows",
    network: server({
      settings: {
        documentShares: [
          {
            id: httpId,
            name: "HTTP 接口分享",
            kind: "http",
            refs: ["http:first"],
            attributes: [],
            access: "public",
            period: "permanent",
            updatedAt: Date.now(),
            expiresAt: null,
          },
          {
            id: customId,
            name: "自定义组合分享",
            kind: "custom",
            refs: ["http:first"],
            attributes: [],
            access: "public",
            period: "permanent",
            updatedAt: Date.now(),
            expiresAt: null,
          },
        ],
      },
    }),
  });
  await app.waitFor("id:page-docs");
  await app.press("id:page-docs");
  await app.waitFor("id:share-kind-tabs");
  expect(app.shows("id:share-list-filters")).toBe(false);
  for (const key of [
    "all",
    "custom",
    "folder",
    "http",
    "sse",
    "document",
    "grpc",
    "tcp",
    "websocket",
    "socketio",
    "graphql",
  ]) {
    await app.waitFor("id:share-tab-" + key);
  }
  expect(app.shows("id:share-row-" + httpId)).toBe(true);
  expect(app.shows("id:share-row-" + customId)).toBe(true);
  await app.press("id:share-tab-http");
  await app.waitFor("id:share-row-" + httpId);
  expect(app.shows("id:share-row-" + customId)).toBe(false);
  await app.press("id:share-tab-graphql");
  await app.waitFor("text:暂无数据");
  await app.press("id:share-tab-all");
  await app.waitFor("id:share-row-" + customId);
});

test("settings interactions reorder code drafts and saved attribute rows with shared handles", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: server({settings:{
      statusCodes:[{code:"071",label:"first"},{code:"072",label:"last"}],
      attributes:[{key:"a",type:"string",label:"A"},{key:"b",type:"string",label:"B"}],
    }}),
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statusCodes");
  expect(app.shows("label:JSON 高级编辑")).toBe(false);
  expect(app.shows("id:status-code-drag-2")).toBe(false);
  await app.drag("id:status-code-drag-0",{x:0,y:41});
  expect(app.value("id:status-code-0")).toBe("072");
  const writes=()=>app.requests().filter(r=>r.method==="PUT");
  expect(writes()).toHaveLength(0);
  await app.press("id:save-status-codes");
  await app.waitUntil(()=>writes().length===1);
  expect(JSON.parse(writes()[0].body!).settings.statusCodes[1].code).toBe("071");
  await app.press("id:settings-nav-attributes");
  expect(app.shows("label:JSON 高级编辑")).toBe(false);
  await app.drag("id:attribute-row-drag-1",{x:0,y:-43});
  await app.waitUntil(()=>writes().length===2);
  expect(JSON.parse(writes()[1].body!).settings.attributes[0].key).toBe("b");
});
test("settings interactions filter Mock expressions and insert the selected example", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-mockFieldRules");
  await app.press("id:new-mockFieldRules");
  await app.press("id:resource-input-mock");
  await app.waitFor("text:@telephone()");
  await app.type("id:resource-input-mock","integer");
  await app.waitFor("text:@integer(1,100)");
  expect(app.shows("text:@telephone()")).toBe(false);
  await app.press("label:@integer(1,100)");
  expect(app.value("id:resource-input-mock")).toBe("@integer(1,100)");
  expect(app.shows("id:debug-form-name-suggestions")).toBe(false);
});
test("settings interactions discard a new status or save it on Enter without an extra save action", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statuses");
  await app.press("id:new-interface-status");
  expect(app.enabled("id:interface-status-save")).toBe(true);
  await app.type("id:interface-status-name","discard");
  await app.press("id:delete-interface-status-draft");
  await app.press("id:new-interface-status");
  await app.type("id:interface-status-name","Review");
  await app.press("id:interface-status-palette");
  await app.press("id:interface-status-swatch-7354cc");
  expect(app.requests().some(r=>r.method==="PUT")).toBe(false);
  await app.waitUntil(()=>!app.shows("id:interface-status-color-picker"));
  await app.type("id:interface-status-name"," QA");
  await app.keyboard.press("Enter");
  await app.waitFor("text:Review QA");
  const writes=app.requests().filter(r=>r.method==="PUT");
  expect(writes).toHaveLength(1);
  expect(JSON.parse(writes[0].body!).settings.statuses.at(-1).color).toBe("#7354cc");
});

test("settings interactions save a named status on leaving the row", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statuses");
  await app.press("id:new-interface-status");
  await app.type("id:interface-status-name","Review");
  await app.press("id:settings-nav-basic");
  await app.waitUntil(()=>app.requests().some(r=>r.method==="PUT"));
  await app.press("id:settings-nav-statuses");
  await app.waitFor("text:Review");
});

