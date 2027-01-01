import { expect, open, test } from "nsh/test";
import { workspaceTreeFixture } from "../../../tests/workspace-tree-fixture.js";
import { clearField, origin, request, fixtureProject, server, launch, openProjectExport } from "./workbench-helpers";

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
  await clearField(app, "id:create-project-path");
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
  await clearField(app, "id:request-name");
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
    expect(title.x).toBe(app.layout("id:tree-title-http/read")!.x);
    expect(title.x).toBe(app.layout("id:tree-title-http/update")!.x);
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
  await clearField(app, "id:request-name");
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
  await clearField(app, "id:folder-action-name");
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
