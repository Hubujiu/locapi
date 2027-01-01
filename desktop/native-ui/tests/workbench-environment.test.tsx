import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, request, server, launch } from "./workbench-helpers";

test("environment manager keeps invalid edits and closes once Save succeeds", async () => {
  const app = await launch();
  await app.waitFor("id:open-environment-manager");
  await app.press("id:open-environment-manager");
  const url = "label:默认服务 前置 URL";
  await app.waitFor(url);
  expect(app.accessibility("id:environment-name")?.disabled).toBe(true);
  expect(app.accessibility(url)?.disabled).toBe(false);
  await app.type(url, "invalid");
  await app.press("id:share-confirm");
  expect(app.shows("id:environment-manager")).toBe(true);
  expect(app.value(url)).toBe("invalid");
  const writes = () => app.requests().filter((entry) => entry.method === "PUT");
  expect(writes()).toHaveLength(0);
  await clearField(app, url);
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
  await clearField(app, "id:global-param-value-0");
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
  await clearField(app, name);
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
  await clearField(app, "id:service-name");
  await app.type("id:service-name", "测试网关");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.type("label:测试网关 前置 URL", "https://qa.example.test/");
  const copy = "id:environment-copy-" + qa.id;
  await app.hover("id:environment-row-" + qa.id);
  await app.press(copy);
  expect(app.value(name)).toBe("QA测试 副本");
  expect(app.value(variable("value"))).toBe("local");
  await clearField(app, variable("value"));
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
  await clearField(app, "id:global-wait-ms-0");
  await app.type("id:global-wait-ms-0", "20");
  await app.press("label:启用等待");
  await add("database");
  await app.waitFor("id:operation-db-sql");
  await clearField(app, "label:运行时变量名");
  await app.type("label:运行时变量名", "beforeResult");
  await app.press("id:share-window >> label:添加查询");
  await app.press("label:上移操作 2");
  await app.waitFor("id:global-wait-ms-1");
  await app.press("label:编辑 / 重新绑定");
  await clearField(app, "id:operation-db-sql");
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
  await clearField(app, "id:assert-value-0");
  await app.type("id:assert-value-0", "201");
  await app.press("label:启用断言");
  await app.press("id:advanced-assertions");
  await app.waitFor("id:debug-rules-json");
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:debug-rules-json", { state: "gone" });
  await add("extract");
  await clearField(app, "id:extract-name-0");
  await app.type("id:extract-name-0", "resultToken");
  await add("wait");
  await app.waitFor("id:global-wait-ms-1");
  await clearField(app, "id:global-wait-ms-1");
  await app.type("id:global-wait-ms-1", "10001");
  await app.press("label:保存并关闭");
  await app.waitFor("text:等待时长须为 0 至 10000 毫秒的整数");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await clearField(app, "id:global-wait-ms-1");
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
  await clearField(app, "id:cookie-line");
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

  await clearField(app, "id:body-code");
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
  await clearField(app, "label:GraphQL variablesSource");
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
  await app.waitFor("text:接口保存成功");
  await app.press("id:send");
  await app.waitFor("text:200");
  const sent = JSON.parse(
    app.requests().find((r) => r.url.endsWith("/execute"))!.body!,
  ).request;
  expect([sent.bodyType, sent.body]).toEqual(["binary", "AAF/gP8="]);
});
