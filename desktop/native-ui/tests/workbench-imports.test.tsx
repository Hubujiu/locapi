import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";
import { clearField, origin, formCodeRoute, modelCodeRequests, request, fixtureProject, server, launch, openManualImport, openEnvironmentCookies } from "./workbench-helpers";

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
  await clearField(app, "id:resource-input-name");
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
  const { newConnection, writeDescription } = await import("../database/database-form");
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
  await clearField(app, "id:db-sql");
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
  await clearField(app, "id:resource-input-body");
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
  await clearField(app, "label:模型样例");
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
  await clearField(app, sample);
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
  await clearField(app, rawModel);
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
  await clearField(app, name);
  await app.type(name, "interface");
  await app.waitFor("text:请输入有效的 TypeScript 模型名称");
  expect(app.value(output)).toBe("");
  await clearField(app, name);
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
  await app.waitUntil(() => app.value(output)?.startsWith("{") === true);
  expect(JSON.parse(app.value(output)!).type).toBe("object");
  expect(JSON.parse(app.value(output)!).required).toEqual(["auditId"]);
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows(output));
  await app.press("id:model-structure-code");
  await app.waitFor(output);
  await app.waitUntil(() => app.value(output)?.startsWith("{") === true);
  expect(JSON.parse(app.value(output)!).type).toBe("object");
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
  await clearField(app, field);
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

test("file drops use the import picker limits and stop before review", async () => {
  const app = await launch();
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-import");
  await app.press("id:import-source-apipost-file");
  const target = "id:manual-import-file";
  const file = new URL("../nsh.json", import.meta.url).href;
  await app.dropFiles(target, [file, file]);
  await app.waitFor("text:请拖入一个本地文件");
  await app.dropFiles(target, [file]);
  await app.waitFor("text:nsh.json");
  expect(app.requests().some(r => r.method === "PUT")).toBe(false);
});
