import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { sidebarRowGap } from "../../../src/shared/workbench-geometry.js";
import { clearField, replaceField, origin, request, fixtureProject, server, launch } from "./workbench-helpers";
import config from "../nsh.json";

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
  await app.waitFor("text:接口保存成功");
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
  await replaceField(app, "id:interface-status-color", "#zzzzzz");
  await app.press("id:interface-status-save");
  await app.waitFor("text:请输入 HEX 颜色，例如 #7354cc 或 #7354cc80");
  expect(app.requests().filter((call) => call.method === "PUT")).toHaveLength(0);
  await app.press("id:interface-status-palette");
  await app.press("id:interface-status-swatch-7354cc");
  await replaceField(app, "id:interface-status-name", "Audit QA");
  await app.press("id:interface-status-save");
  await app.waitFor("text:项目设置已保存");
  const writes = app.requests().filter((call) => call.method === "PUT");
  expect(writes).toHaveLength(1);
  const saved = JSON.parse(writes[0].body!);
  expect(saved.settings.statuses[1]).toEqual({ id: "audit", name: "Audit QA", color: "#7354cc" });
  expect(saved.requests[0].statusId).toBe("audit");
  await app.press("id:edit-interface-status-audit");
  await replaceField(app, "id:interface-status-color", "#6032b169");
  await app.press("id:interface-status-save");
  await app.waitFor("text:项目设置已保存");
  // The first save's toast may still be visible when the second starts.
  await app.waitUntil(() => app.requests().filter(call => call.method === "PUT").length === 2);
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

  await clearField(app, search);
  await app.type(search, south.id);
  await app.waitFor(northRow, { state: "gone" });
  expect(app.shows(southRow)).toBe(true);

  await clearField(app, search);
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
  await clearField(app, "id:text-import-content");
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
  await clearField(app, "id:text-import-content");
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
  await clearField(app, "id:bulk-status-source");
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

  await clearField(app, "id:url");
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
  expect(app.shows("id:workspace-footer")).toBe(false);
  expect(app.shows("id:workbench-topbar >> id:appearance-settings")).toBe(true);
  await app.press("id:appearance-settings");
  await app.waitFor("id:appearance-content");
  const frame = app.layout("id:appearance-frame")!;
  expect([frame.x, frame.y]).toEqual([155, 125]);
  await app.press("label:增大字体");
  await app.waitFor("text:110%");
  await app.press("id:settings-tab-send");
  await clearField(app, "id:settings-timeout");
  await app.type("id:settings-timeout", "10");
  await app.keyboard.press("Enter");
  await app.waitFor("text:请输入 100 至 60000 毫秒的整数");
  await clearField(app, "id:settings-timeout");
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
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await app.waitFor("text:接口保存成功");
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
  await clearField(app, "id:wait-ms-0");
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
