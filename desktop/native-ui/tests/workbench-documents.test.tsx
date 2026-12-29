import { expect, open, test } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { parseDocument } from "../DocumentPreview";
import { clearField, origin, request, fixtureProject, server, launch, openManualImport } from "./workbench-helpers";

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
  await clearField(app, "id:document-settings-title");
  await app.type("id:document-settings-title", "放弃");
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.shows("label:关闭 项目说明")).toBe(true);
  await app.press("id:workspace-document-settings");
  await app.waitFor("id:document-settings-title");
  await clearField(app, "id:document-settings-title");
  await app.type("id:document-settings-title", "修改标题");
  await clearField(app, "label:负责人");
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
  await clearField(app, "id:workspace-document-text");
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
  await clearField(app, "label:动态值内容");
  await app.type("label:动态值内容", "broken");
  await app.press("id:project-form-submit");
  await app.waitFor("text:固定动态值必须是有效JSON");
  await clearField(app, "label:动态值内容");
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
  await clearField(app, "id:manual-import-text");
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
