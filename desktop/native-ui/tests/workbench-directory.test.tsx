import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { directoryClipboardFixture, directoryListFixture } from "../../../tests/directory-list-fixture.js";
import { clearField, replaceField, origin, request, fixtureProject, server, launch } from "./workbench-helpers";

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
  await clearField(app, "id:directory-filter-option-search-2");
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
  const sortIcon = "id:directory-sort-icon-method";
  const name = "id:directory-request-read";
  const nameFill = app.viewStyle(name)?.backgroundColor;
  const first = "id:directory-row-http:read";
  const rowFill = app.viewStyle(first)?.backgroundColor;
  const nameText = "id:directory-text-name-http:read";
  await app.hover(nameText);
  await app.waitFor("id:tooltip-arrow");
  const label = app.layout(nameText)!;
  const nameArrow = app.layout("id:tooltip-arrow")!;
  const nameTip = app.layout("id:tooltip-bubble")!;
  expect(Math.abs(nameArrow.x + nameArrow.width / 2 - label.x - label.width / 2)).toBeLessThan(2);
  expect(app.viewStyle(name)?.backgroundColor).toBe(nameFill);
  expect(app.viewStyle(first)?.backgroundColor).not.toBe(rowFill);
  await app.hover("id:directory-search");
  await app.waitUntil(() => !app.shows("id:tooltip-arrow"));
  const cell = "id:directory-text-method-http:write";
  await app.hover(cell);
  expect(app.viewStyle(first)?.backgroundColor).toBe(rowFill);
  await app.waitFor("id:tooltip-arrow");
  const target = app.layout(cell)!;
  const pointer = app.layout("id:tooltip-arrow")!;
  expect(app.layout("id:tooltip-bubble")!.height).toBe(nameTip.height);
  expect(target.width).toBeLessThan(60);
  expect(Math.abs(pointer.x + pointer.width / 2 - target.x - target.width / 2)).toBeLessThan(2);
  await app.hover("id:directory-search");
  await app.waitUntil(() => !app.shows("id:tooltip-arrow"));
  await app.hover(sortIcon);
  await app.waitFor("text:默认顺序，点击按升序排列");
  expect(app.layout("id:tooltip-bubble")!.height).toBe(nameTip.height);
  const header = app.layout("id:directory-sort-method")!;
  const arrow = app.layout("id:tooltip-arrow")!;
  expect(Math.abs(arrow.x + arrow.width / 2 - header.x - header.width / 2)).toBeLessThan(2);
  await app.press("id:directory-sort-method");
  expect(app.shows("text:当前升序，点击切换为降序")).toBe(true);
  await app.wait(600);
  expect(app.shows("text:当前升序，点击切换为降序")).toBe(true);
  expect(app.layout("id:directory-row-http:read")!.y).toBeLessThan(
    app.layout("id:directory-row-http:write")!.y,
  );
  await app.press("id:directory-sort-method");
  expect(app.shows("text:当前降序，点击恢复默认顺序")).toBe(true);
  expect(app.layout("id:directory-row-http:write")!.y).toBeLessThan(
    app.layout("id:directory-row-http:read")!.y,
  );
  await app.press("id:directory-sort-method");
  expect(app.shows("text:默认顺序，点击按升序排列")).toBe(true);
  await app.hover("id:directory-search");
  await app.waitUntil(() => !app.shows("id:tooltip-arrow"));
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
  await app.waitUntil(() => app.enabled("id:open-all-interfaces"));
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
  await app.waitUntil(() => app.enabled("id:open-all-interfaces"));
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
  const valueField = "id:directory-param-value-0";
  await app.waitUntil(() => app.value(valueField) === "before");
  await replaceField(app, valueField, "after");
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
  await clearField(app, "id:directory-param-value-0");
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
  await clearField(app, "id:directory-heading");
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
    await clearField(app, "id:directory-heading");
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

  await clearField(app, "id:directory-heading");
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
  await clearField(app, "id:directory-heading");
  await app.type("id:directory-heading", "第一次");
  await app.type("id:directory-description-text", "保留这段说明");
  await app.press("id:directory-save");
  await app.waitFor("text:目录保存被拒绝");
  expect(app.shows("id:tree-folder-业务")).toBe(true);
  expect(app.shows("id:tree-folder-第一次")).toBe(false);
  expect(app.value("id:directory-description-text")).toBe("保留这段说明");
  await clearField(app, "id:directory-heading");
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
  await clearField(app, "id:directory-heading");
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
  await clearField(app, "id:directory-heading");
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
  await clearField(app, "id:url");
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
  await clearField(app, "id:url");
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
  await clearField(app, "id:protocol-url");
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
    await app.waitUntil(() => app.clipboard() !== "previous clipboard text");
    // NSH can reorder object keys when serializing a stub response.
    expect(JSON.parse(app.clipboard()!)).toEqual(node);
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
  await clearField(app, "id:request-schema-json");
  await app.type("id:request-schema-json", JSON.stringify(source));
  await app.hover("id:design-body-card");
  await app.press("id:visual-schema");
  await app.press("label:引用 field");
  await app.type("label:本地 JSON Pointer", "https://example.test/schema");
  await app.press("label:应用字段");
  await app.waitFor("text:仅支持当前结构内的JSON Pointer引用");
  await clearField(app, "label:本地 JSON Pointer");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:url");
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
