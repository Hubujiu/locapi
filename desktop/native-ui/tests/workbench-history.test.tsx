import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, request, server, launch, fixtureProject } from "./workbench-helpers";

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
  await app.waitFor("text:接口保存成功");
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
  const checkDivider = async (id: string) => {
    const before = bounds(id);
    await app.hover("id:resize-sidebar");
    expect(bounds("resize-sidebar").width).toBe(1);
    expect(right(bounds("resize-sidebar"))).toBe(right(before));
    await app.drag("id:resize-sidebar", { x: -12, y: 0 });
    expect(bounds(id).width).toBe(before.width - 12);
    await app.drag("id:resize-sidebar", { x: 12, y: 0 });
    expect(bounds(id).width).toBe(before.width);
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
  const table = bounds("dictionary-table");
  expect(bounds("dictionary-pages").y - table.y - table.height).toBeGreaterThanOrEqual(12);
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
  await checkDivider("dictionary-sidebar");
  await app.press("id:page-settings");
  await app.waitFor("id:project-settings-sidebar");
  expect(bounds("project-settings-sidebar").width).toBe(resized.width);
  await checkDivider("project-settings-sidebar");
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-nav-dictionary");
  await app.waitFor("id:dictionary-add");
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
  await clearField(app, "label:绑定参数 JSON");
  await app.type("label:绑定参数 JSON", "[1,");
  await app.press("id:db-query");
  await app.waitFor("text:绑定参数必须是有效的 JSON 数组");
  expect(app.requests().some((r) => r.method === "POST")).toBe(false);
  await clearField(app, "id:db-sql");
  await app.type("id:db-sql", "UPDATE example SET n = ?");
  await clearField(app, "label:绑定参数 JSON");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:url");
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
    network: {
      ...server(),
      // Preserve the recorded wire order through the NSH stub transport.
      ["GET " + origin + "/api/projects/demo"]: {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fixtureProject({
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
          })),
      },
    },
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
  const highlight = app.layout("id:rail-highlight")!;
  expect(highlight.x).toBe(4);
  expect(app.layout("id:workspace-card")!.x - highlight.x - highlight.width).toBe(highlight.x);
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
  await clearField(app, "id:url");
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
  await clearField(app, "id:url");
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
  await clearField(app, "label:显示文本（选填） 2");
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
  await clearField(app, "id:resource-input-body");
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
