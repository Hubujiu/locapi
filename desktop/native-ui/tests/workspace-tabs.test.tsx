import { expect, open, test } from "nsh/test";

const api = "http://127.0.0.1:4318/api";

function tabsFixture(
  extraRequests: Record<string, any>[] = [],
  protocols: Record<string, any>[] = [],
  environments = [
    { id: "dev", name: "默认环境", variables: {} },
    { id: "prod", name: "生产环境", variables: {} },
  ],
) {
  let project: Record<string, any> = {
    id: "demo",
    name: "默认项目",
    revision: 1,
    configRevision: 1,
    _diskFingerprint: "fp-1",
    settings: {},
    requests: [
      {
        id: "first",
        name: "示例 · 创建用户",
        method: "POST",
        url: "http://127.0.0.1:4318/mock/user",
        bodyType: "json",
        body: "{}",
        folder: "",
        headers: [],
        query: [],
        cookies: [],
        form: [],
        examples: [],
        assertions: [],
        extractors: [],
      },
      {
        id: "second",
        name: "查询用户详情",
        method: "GET",
        url: "http://127.0.0.1:4318/mock/user/1",
        bodyType: "none",
        body: "",
        folder: "",
        headers: [],
        query: [],
        cookies: [],
        form: [],
        examples: [],
        assertions: [],
        extractors: [],
      },
      ...extraRequests,
    ],
    environments,
    folders: [],
    plans: [],
    cases: [],
    protocols,
    documents: [
      {
        id: "guide",
        title: "接口说明文档",
        content: "# Guide",
        folder: "",
      },
    ],
    history: [],
    runs: [],
    dictionary: [],
  };

  return {
    network: {
      ["GET " + api + "/session"]: {
        body: {
          token: "a".repeat(64),
          version: "0.1.1",
          instanceId: "tabs-fixture",
        },
      },
      ["GET " + api + "/projects"]: {
        body: [{ id: "demo", name: "默认项目" }],
      },
      ["GET " + api + "/projects/demo"]: () => ({ body: project }),
      ["PUT " + api + "/projects/demo"]: (req: any) => {
        const next = JSON.parse(req.body || "{}");
        project = {
          ...project,
          ...next,
          revision: (project.revision || 1) + 1,
          configRevision: (project.configRevision || 1) + 1,
          _diskFingerprint: "fp-" + ((project.revision || 1) + 1),
        };
        return { body: project };
      },
      ["GET " + api + "/mcp/config"]: {
        body: {
          enabled: false,
          write: false,
          execute: false,
          remember: true,
          projects: ["demo"],
          activities: [],
          endpoint: "http://127.0.0.1:4318/mcp",
          token: "",
        },
      },
    },
  };
}

test("hover highlights navigation text without changing backgrounds or the active tab", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 820,
    platform: "windows",
    network: tabsFixture().network,
  });
  await app.waitFor("id:tree-request-second");
  await app.press("id:tree-request-second");
  const active = "id:workspace-tab-http/second";
  await app.waitFor(active);
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await app.press("id:theme");
    const activeFill = app.viewStyle(active)?.backgroundColor;
    expect(activeFill).toBeTruthy();
    for (const [target, text] of [
      ["id:page-recent", "最近"],
      ["id:param-path", "Path"],
      ["id:top-plans", "AI执行计划"],
      ["id:tree-request-first", "示例 · 创建用户"],
      ["id:workspace-tab-http/first", "示例 · 创建用户"],
    ]) {
      const ink = () => app.spanStyle(target + " >> text:" + text).color;
      const initial = ink();
      const fill = app.viewStyle(target)?.backgroundColor;
      await app.hover(target);
      expect(ink()).not.toBe(initial);
      expect(app.viewStyle(target)?.backgroundColor).toBe(fill);
      expect(app.viewStyle(active)?.backgroundColor).toBe(activeFill);
      await app.hover("id:theme");
      expect(ink()).toBe(initial);
    }
    const projectFill = app.viewStyle("id:project-search-trigger")?.backgroundColor;
    await app.hover("id:project-search-trigger");
    expect(app.viewStyle("id:project-search-trigger")?.backgroundColor).not.toBe(projectFill);
    expect(app.viewStyle(active)?.backgroundColor).toBe(activeFill);
    await app.hover("id:theme");
    expect(app.viewStyle("id:project-search-trigger")?.backgroundColor).toBe(projectFill);
  }
});

test("workspace tab bar follows inline-left actions and right-aligned utilities layout without clipping", async () => {
  const fixture = tabsFixture([], [
    {
      id: "echo",
      name: "未命名WS连接",
      type: "websocket",
      url: "ws://127.0.0.1:4318/echo",
    },
  ]);
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 820,
    platform: "windows",
    network: fixture.network,
  });
  await app.waitFor("id:workspace-tab-http/first");

  const frame = app.layout("id:workspace-tabs-frame")!;
  const tab = app.layout("id:workspace-tab-http/first")!;
  const inline = app.layout("id:workspace-tab-inline-actions")!;
  const rightTools = app.layout("id:workspace-tab-right-tools")!;
  const envCapsule = app.layout("id:environment-capsule")!;

  expect(frame.height).toBe(36);
  expect(tab.x).toBe(frame.x);
  expect(tab.y + tab.height).toBe(frame.y + frame.height);
  const closeIcon = "id:close-icon-http/first";
  expect(app.viewStyle(closeIcon)?.opacity).toBe(0);
  await app.hover("id:workspace-tab-http/first");
  expect(app.viewStyle(closeIcon)?.opacity).toBe(1);
  expect(app.layout(closeIcon)!.width).toBe(12);
  expect(app.layout("id:close-tab-http/first")!.width).toBe(24);
  expect(app.layout("id:close-tab-http/first")!.height).toBe(24);
  await app.hover("id:tree-search");
  expect(app.viewStyle(closeIcon)?.opacity).toBe(0);
  // The list, add and actions buttons sit directly after the last tab.
  const add = app.layout("id:workspace-add")!;
  expect(app.layout("id:tab-list")!.x).toBeLessThan(add.x);
  expect(app.layout("id:tab-actions")!.x).toBeGreaterThan(add.x);
  expect(inline.x).toBeGreaterThanOrEqual(tab.x + tab.width - 1);
  expect(inline.x - (tab.x + tab.width)).toBeLessThan(20);
  expect(rightTools.x).toBeGreaterThan(inline.x + inline.width + 100);
  // Environment capsule sits on the right side inside the frame
  expect(envCapsule.x + envCapsule.width).toBeLessThanOrEqual(
    frame.x + frame.width,
  );
  expect(envCapsule.clipped).toBe(false);
  const env = app.layout("id:environment")!;
  expect(env.width).toBe(106);
  expect(app.layout("id:open-environment-manager")!.x).toBeLessThan(env.x);
  expect(app.layout("id:open-cookie-manager")!.x).toBeGreaterThanOrEqual(env.x + env.width);
  // No overflow fades when all tabs fit
  expect(app.shows("id:tab-fade-left")).toBe(false);
  expect(app.shows("id:tab-fade-right")).toBe(false);

  // Hovering an inactive tab must not shift neighboring tabs (no jitter)
  await app.press("id:tree-request-second");
  await app.press("id:sidebar-document-guide");
  await app.waitFor("id:workspace-tab-doc/guide");
  const thirdBefore = app.layout("id:workspace-tab-doc/guide")!.x;
  await app.hover("id:workspace-tab-http/second");
  const thirdAfter = app.layout("id:workspace-tab-doc/guide")!.x;
  expect(thirdAfter).toBe(thirdBefore);

  await app.setViewport(715, 766);
  await app.press("id:tree-websocket-echo");
  const closeSocket = "id:close-tab-wire/websocket/echo";
  await app.waitUntil(() => {
    const close = app.layout(closeSocket);
    const strip = app.layout("id:workspace-tab-strip");
    return Boolean(
      close &&
      strip &&
      !close.clipped &&
      close.x >= strip.x &&
      close.x + close.width <= strip.x + strip.width + 1,
    );
  });
  await app.press(closeSocket);
  await app.waitFor("id:wire-tab-websocket/echo", { state: "gone" });

  await app.setViewport(1280, 820);
  await app.press("id:page-dictionary");
  await app.press("id:dictionary-all-models");
  await app.waitFor("id:dictionary-resource-tabs >> id:workspace-tab-models");
  const dictionaryFrame = app.layout("id:dictionary-resource-tabs")!;
  const dictionaryTab = app.layout("id:dictionary-resource-tabs >> id:workspace-tab-models")!;
  const dictionaryActions = app.layout("id:dictionary-resource-tabs >> id:workspace-tab-inline-actions")!;
  expect(dictionaryFrame.height).toBe(frame.height);
  expect(dictionaryTab.x).toBe(dictionaryFrame.x);
  expect(dictionaryActions.width).toBe(inline.width);
  expect(dictionaryActions.x - dictionaryTab.x - dictionaryTab.width)
    .toBe(inline.x - tab.x - tab.width);
  expect(app.shows("id:dictionary-resource-tabs >> id:environment-capsule")).toBe(false);
  expect(app.shows("id:dictionary-resource-tabs >> id:workspace-tab-right-tools")).toBe(false);
});

test("dictionary tabs open on demand and closing them all restores the welcome actions", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1440,
    height: 960,
    platform: "windows",
    network: tabsFixture().network,
  });
  const bar = "id:dictionary-resource-tabs";
  await app.waitFor("id:page-dictionary");
  await app.press("id:page-dictionary");
  await app.waitFor("id:dictionary-welcome");
  expect(app.shows(bar)).toBe(false);
  const welcome = app.layout("id:dictionary-welcome")!;
  const cards = ["dictionary", "model", "database"].map((key) =>
    app.layout("id:dictionary-welcome-" + key)!,
  );
  expect(cards.map((card) => card.y)).toEqual([
    cards[0].y,
    cards[0].y,
    cards[0].y,
  ]);
  const centerOf = (bounds: { x: number; y: number; width: number; height: number }) => ({
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  });
  const cardCenter = centerOf(cards[1]);
  const welcomeCenter = centerOf(welcome);
  expect(Math.abs(cardCenter.x - welcomeCenter.x)).toBeLessThan(2);
  expect(Math.abs(cardCenter.y - welcomeCenter.y)).toBeLessThan(2);

  await app.press("id:dictionary-welcome-dictionary");
  await app.waitFor("id:dictionary-add");
  expect(app.shows("id:workspace-tab-models")).toBe(false);
  expect(app.shows("id:workspace-tab-database-manager")).toBe(false);
  await app.press("id:dictionary-nav-database-manager");
  await app.press("id:dictionary-all-models");
  await app.press("id:close-tab-database-manager");
  await app.waitFor("id:workspace-tab-database-manager", { state: "gone" });
  await app.waitFor("id:models-grid");
  await app.press(bar + " >> id:tab-actions");
  await app.press("id:workspace-action-close-others");
  await app.waitFor("id:workspace-tab-dictionary", { state: "gone" });
  await app.press("id:close-tab-models");
  await app.waitFor("id:dictionary-welcome");
  expect(app.shows(bar)).toBe(false);

  await app.press("id:dictionary-welcome-database");
  await app.waitFor("id:workspace-tab-database-manager");
  await app.press("id:dictionary-tab-create");
  await app.press("role:menuitem[新建数据模型]");
  await app.type("label:模型名称", "未保存模型");
  await app.press(bar + " >> id:tab-actions");
  await app.press("id:workspace-action-close-all");
  await app.press("label:取消");
  await app.waitFor("label:模型名称");
  expect(app.value("label:模型名称")).toBe("未保存模型");
  expect(app.shows("id:workspace-tab-database-manager")).toBe(true);
  await app.press(bar + " >> id:tab-actions");
  await app.press("id:workspace-action-close-all");
  await app.press("label:放弃修改");
  await app.waitFor("id:dictionary-welcome");
  expect(app.shows(bar)).toBe(false);
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);

  await app.press("id:dictionary-welcome-model");
  await app.waitFor("label:模型名称");
  expect(app.shows("id:workspace-tab-models")).toBe(false);
});

test("environment picker filters names and opens an unsaved environment in settings", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "windows",
    network: tabsFixture([]).network,
  });
  await app.waitFor("id:environment");
  await app.press("id:environment");
  await app.waitFor("id:environment-search");
  await app.type("id:environment-search", "生产");
  expect(app.shows("text:生产环境")).toBe(true);
  await app.type("id:environment-search", "xyz");
  expect(app.shows("text:生产环境")).toBe(false);
  await app.press("id:environment-create");
  await app.waitFor("id:environment-name");
  expect(app.value("id:environment-name")).toBe("新建环境");
  expect(app.shows("id:environment-search")).toBe(false);
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
});

test("environment picker distinguishes a project default from an Apipost environment with the same name", async () => {
  const imported = "apipost-" + "a".repeat(20) + "-env-" + "b".repeat(20);
  const fixture = tabsFixture([], [], [
    { id: "dev", name: "默认环境", variables: {} },
    { id: imported, name: "默认环境", variables: {} },
    { id: "prod", name: "生产环境", variables: {} },
  ]);
  const app = await open("./workbench-fixture.tsx", {
    width: 715,
    height: 766,
    platform: "windows",
    network: fixture.network,
  });
  await app.waitFor("id:environment");
  await app.press("id:environment");
  await app.waitFor("text:Apipost 导入 · 默认环境");
  expect(app.shows("text:项目环境 · 默认环境")).toBe(true);
  expect(app.shows("text:生产环境")).toBe(true);
  await app.press("text:Apipost 导入 · 默认环境");
  await app.waitUntil(() => app.storage()["native.env.demo"] === imported);
  expect(app.shows("text:Apipost 导入 · 默认环境")).toBe(true);
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
});

test("workspace tabs keep unsaved dots visible and scope Save styling to the active HTTP request", async () => {
  const fixture = tabsFixture();
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 820,
    platform: "windows",
    network: fixture.network,
  });
  await app.waitFor("id:workspace-tab-http/first");

  // Open second saved HTTP tab and Markdown doc tab
  await app.press("id:tree-request-second");
  await app.waitFor("id:workspace-tab-http/second");
  await app.press("id:sidebar-document-guide");
  await app.waitFor("id:workspace-tab-doc/guide");

  // Initially no tab has unsaved dot
  expect(app.shows("id:unsaved-dot-http/first")).toBe(false);
  expect(app.shows("id:unsaved-dot-http/second")).toBe(false);
  expect(app.shows("id:unsaved-dot-doc/guide")).toBe(false);

  // Switch back to first HTTP tab and edit its URL
  await app.press("id:http-tab-first");
  await app.waitFor("id:url");
  const saveColor = () => app.spanStyle("id:save >> text:保存").color;
  const savedColor = saveColor();
  await app.type("id:url", "http://127.0.0.1:4318/mock/user/edited");

  // Only the edited HTTP tab shows the dot inside the close button slot
  await app.waitFor("id:unsaved-dot-http/first");
  expect(app.shows("id:unsaved-dot-http/second")).toBe(false);
  expect(app.shows("id:unsaved-dot-doc/guide")).toBe(false);
  expect(app.accessibility("id:save")?.description).toBe("未保存");
  expect(saveColor()).not.toBe(savedColor);
  const dotBounds = app.layout("id:unsaved-dot-http/first")!;
  const closeBounds = app.layout("id:close-tab-http/first")!;
  expect(dotBounds.x).toBeGreaterThanOrEqual(closeBounds.x);
  expect(dotBounds.x + dotBounds.width).toBeLessThanOrEqual(
    closeBounds.x + closeBounds.width,
  );
  expect(app.viewStyle("id:unsaved-dot-http/first")?.opacity).toBe(1);
  await app.hover("id:close-tab-http/first");
  expect(app.layout("id:unsaved-dot-http/first")?.clipped).toBe(false);
  expect(app.viewStyle("id:unsaved-dot-http/first")?.opacity).toBe(0);
  await app.press("id:http-tab-second");
  expect(app.accessibility("id:save")?.description).toBe("保存");
  expect(saveColor()).toBe(savedColor);
  expect(app.shows("id:unsaved-dot-http/first")).toBe(true);

  // Switch to Markdown doc tab, edit content, and verify its red dot appears too
  await app.press("id:document-tab-guide");
  await app.press("id:workspace-document-toggle");
  await app.waitFor("id:workspace-document-text");
  await app.type("id:workspace-document-text", "# Guide Updated");
  await app.waitFor("id:unsaved-dot-doc/guide");
  expect(app.shows("id:unsaved-dot-http/first")).toBe(true);
  expect(app.shows("id:unsaved-dot-http/second")).toBe(false);

  // Save project -> all red dots disappear
  await app.press("id:save-project");
  await app.waitFor("id:unsaved-dot-http/first", { state: "gone" });
  await app.waitFor("id:unsaved-dot-doc/guide", { state: "gone" });
  expect(app.shows("id:unsaved-dot-http/second")).toBe(false);
});

test("workspace tab bar handles overflowing tabs while keeping inline actions and right utilities visible", async () => {
  const many = Array.from({ length: 10 }, (_, i) => ({
    id: `extra-${i}`,
    name: `接口测试标签 ${i + 1}`,
    method: i % 2 === 0 ? "GET" : "DELETE",
    url: `http://127.0.0.1:4318/mock/${i}`,
    bodyType: "none",
    body: "",
    folder: "",
    headers: [],
    query: [],
    cookies: [],
    form: [],
    examples: [],
    assertions: [],
    extractors: [],
  }));
  const fixture = tabsFixture(many);
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 1180,
    height: 800,
    network: fixture.network,
  });
  await app.waitFor("id:workspace-tab-http/first");
  for (let i = 0; i < 8; i++) {
    await app.press(`id:tree-request-extra-${i}`);
  }
  await app.waitFor("id:workspace-tab-http/extra-7");

  const strip = app.layout("id:workspace-tab-strip")!;
  const inline = app.layout("id:workspace-tab-inline-actions")!;
  const rightTools = app.layout("id:workspace-tab-right-tools")!;
  const frame = app.layout("id:workspace-tabs-frame")!;

  expect(strip.width).toBeGreaterThan(200);
  expect(inline.clipped).toBe(false);
  expect(rightTools.clipped).toBe(false);
  expect(inline.x + inline.width).toBeLessThanOrEqual(rightTools.x + 1);
  expect(rightTools.x + rightTools.width).toBeLessThanOrEqual(
    frame.x + frame.width,
  );

  // At the far right of overflowed strip, left fade indicates more tabs to the left
  await app.waitFor("id:tab-fade-left");
  // Scrolling left reveals right fade while keeping left fade in the middle
  expect(app.layout("id:tab-fade-left")!.width).toBe(24);
  expect(app.shows("id:tab-scroll-left")).toBe(false);
  await app.hover("id:workspace-tab-strip");
  await app.waitFor("id:tab-scroll-left");
  await app.press("id:tab-scroll-left");
  await app.waitFor("id:tab-fade-right");
  await app.waitFor("id:tab-scroll-right");
  await app.hover("id:tab-list");
  expect(app.shows("id:tab-scroll-right")).toBe(false);
  // Jumping back to the first tab removes left fade and keeps right fade
  await app.press("id:tab-list");
  await app.waitFor("id:workspace-list-http/first");
  await app.press("id:workspace-list-http/first");
  await app.waitFor("id:tab-fade-left", { state: "gone" });
  expect(app.shows("id:tab-fade-right")).toBe(true);
});

test("large project snapshots keep unsaved state isolated when switching cached requests", async () => {
  const extra = Array.from({ length: 270 }, (_, i) => ({
    id: "large-" + i,
    name: "Large " + i,
    method: "GET",
    url: "http://127.0.0.1:4318/" + i,
    folder: "",
    bodyType: "none",
    body: "",
    headers: [],
    query: [],
    deletedAt: i === 0 ? "2026-01-01" : undefined,
  }));
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    network: tabsFixture(extra).network,
  });
  await app.waitFor("id:tree-request-large-1");
  expect(app.shows("id:tree-request-large-0")).toBe(false);
  await app.press("id:tree-request-large-1");
  await app.waitFor("id:workspace-tab-http/large-1");
  expect(app.shows("id:unsaved-dot-http/large-1")).toBe(false);
  await app.type("id:url", "http://127.0.0.1:4318/revised");
  await app.waitFor("id:unsaved-dot-http/large-1");
  await app.press("id:tree-request-second");
  await app.waitFor("id:workspace-tab-http/second");
  expect(app.shows("id:unsaved-dot-http/second")).toBe(false);
  expect(app.shows("id:unsaved-dot-http/large-1")).toBe(true);
  await app.press("id:http-tab-large-1");
  expect(app.value("id:url")?.includes("revised")).toBe(true);
  await app.press("id:save");
  await app.waitFor("id:unsaved-dot-http/large-1", { state: "gone" });
});
