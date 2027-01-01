import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { clearField, origin, modelCodeRequests, request, fixtureProject, server, launch } from "./workbench-helpers";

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
  await clearField(app, "label:模型名称");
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
  await clearField(app, "id:request-schema-json");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:request-schema-json");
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
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:url");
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
  await clearField(app, "id:url");
  await app.type("id:url", "/orders");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:url");
  await app.type("id:url", origin + "/audit/fixed/{partId}");
  expect(app.accessibility(key)?.disabled).toBe(false);
  expect(app.value(value)).toBe("A42");
  expect(app.value("id:design-path-key-2")).toBe("partId");
  expect(app.accessibility("id:design-path-key-2")?.disabled).toBe(true);
  await clearField(app, "id:url");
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
  await clearField(app, "id:response-settings-status");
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
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:design-example-body");
  await app.type("id:design-example-body", '{"ok":true}');
  await app.press("id:apply-response-example");
  await app.press("id:design-response-1");
  expect(app.value("id:design-example-body")).toBe("{}");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:response-schema-media");
  await app.type("id:response-schema-media", "application/problem+json");
  await app.press("id:confirm-response-expectation");
  await app.waitFor("id:new-response-expectation", { state: "gone" });
  await app.waitFor("id:design-response-2 >> text:成功 (201)");
  expect(app.accessibility("id:design-response-2")?.selected).toBe(true);
  await app.waitFor("id:design-response-schema-table >> text:object");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:response-settings-delay");
  await app.type("id:response-settings-delay", "350");
  await app.press("id:apply-response-settings");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:response-schema-description");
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
  await clearField(app, "id:design-example-expanded-body");
  await app.type("id:design-example-expanded-body", "AP9BCh==");
  await app.waitFor("text:请输入有效的标准 Base64 正文");
  await app.press("id:share-confirm");
  expect(app.value("id:design-example-expanded-body")).toBe("AP9BCh==");
  await app.keyboard.press("escape");
  await app.waitFor("id:design-example-body");
  expect(app.value("id:design-example-body")).toBe("AP9BCg==");
  await app.press("id:design-example-expand");
  await clearField(app, "id:design-example-expanded-body");
  await app.type("id:design-example-expanded-body", "AA==");
  await app.press("id:share-confirm");
  await app.waitFor("text:1 B");
  expect(app.value("id:design-example-body")).toBe("AA==");
  await app.press("id:apply-response-example");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "label:超时（ms）");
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
  await app.waitFor("text:接口保存成功");
  const save = app.requests().find((entry) => entry.method === "PUT")!;
  const saved = JSON.parse(save.body!).requests[0];
  expect(saved.folder).toBe("目标目录");
  expect(saved.tags).toEqual(["可选标签", "自建标签"]);
  expect(saved.attributes).toEqual({ auditPriority: "priority", auditCoverage: "full", archived: "retained" });
  expect(saved.serviceId).toBe("secondary");
});
