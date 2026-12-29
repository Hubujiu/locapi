import { expect, open, test } from "nsh/test";

const api = "http://127.0.0.1:4318/api";

function topBarFixture(
  initialMcp?: Record<string, any>,
  projectName = "默认项目",
) {
  let mcpConfig: Record<string, any> = {
    enabled: false,
    write: false,
    execute: false,
    remember: true,
    projects: ["demo"],
    activities: [],
    endpoint: "http://127.0.0.1:4318/mcp",
    token: "",
    ...initialMcp,
  };
  let mcpFail = false;
  const posts: Record<string, any>[] = [];
  const project = {
    id: "demo",
    name: projectName,
    revision: 1,
    settings: {},
    requests: [
      {
        id: "first",
        name: "创建用户",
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
    ],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    plans: [],
    cases: [],
    protocols: [],
    documents: [],
    history: [],
    runs: [],
    dictionary: [],
  };
  return {
    get config() {
      return mcpConfig;
    },
    posts,
    setFail(value: boolean) {
      mcpFail = value;
    },
    network: {
      ["GET " + api + "/session"]: {
        body: {
          token: "a".repeat(64),
          version: "0.1.1",
          instanceId: "topbar-fixture",
        },
      },
      ["GET " + api + "/projects"]: {
        body: [{ id: "demo", name: projectName }],
      },
      ["GET " + api + "/projects/demo"]: { body: project },
      ["GET " + api + "/projects/demo/location"]: {
        body: {
          directory: "/local/默认项目",
          path: "/local/默认项目/project.json",
        },
      },
      ["GET " + api + "/mcp/config"]: () =>
        mcpFail
          ? { status: 500, body: { error: "mcp unavailable" } }
          : { body: mcpConfig },
      ["POST " + api + "/mcp/config"]: (req: any) => {
        const body = JSON.parse(req.body);
        posts.push(body);
        mcpConfig = {
          ...mcpConfig,
          enabled: Boolean(body.enabled),
          write: Boolean(body.write),
          execute: Boolean(body.write && body.execute),
          remember: Boolean(body.remember),
          projects: Array.isArray(body.projects) ? [...body.projects] : [],
          token: body.enabled ? "b".repeat(64) : "",
        };
        return { body: mcpConfig };
      },
    },
  };
}

test("top bar groups controls into aligned non-overlapping capsules at desktop and medium widths", async () => {
  const f = topBarFixture();
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1280,
    height: 800,
    network: f.network,
  });
  await app.waitFor("id:mcp-toggle");
  const capsules = [
    "project-toolbar-capsule",
    "top-plans",
    "mcp-pill",
    "utility-toolbar-capsule",
  ];
  let right = 0;
  let baselineY = -1;
  for (const id of capsules) {
    const box = app.layout("id:" + id)!;
    expect(box).toBeTruthy();
    expect(box.x).toBeGreaterThanOrEqual(right);
    expect(box.height).toBe(32);
    if (baselineY < 0) baselineY = box.y;
    else expect(box.y).toBe(baselineY);
    right = box.x + box.width;
  }
  expect(right).toBeLessThanOrEqual(1280);

  const projectCapsule = app.layout("id:project-toolbar-capsule")!;
  const createProject = app.layout("id:new-project")!;
  expect(createProject.x + createProject.width).toBeLessThan(projectCapsule.x);
  expect(createProject.y).toBe(projectCapsule.y);
  expect(app.shows("id:new-project >> text:新建/导入项目")).toBe(true);
  for (const selector of [
    "id:project-search-trigger",
    "label:打开位置",
    "label:重新加载项目",
    "id:save-project",
  ]) {
    const item = app.layout(selector)!;
    expect(item.x).toBeGreaterThanOrEqual(projectCapsule.x);
    expect(item.x + item.width).toBeLessThanOrEqual(
      projectCapsule.x + projectCapsule.width,
    );
  }

  await app.setViewport(820, 640);
  await app.waitFor("id:mcp-toggle");
  expect(app.shows("id:project-toolbar-capsule >> id:new-project")).toBe(true);
  const mediumMcp = app.layout("id:mcp-pill")!;
  const mediumUtil = app.layout("id:utility-toolbar-capsule")!;
  expect(mediumMcp.x + mediumMcp.width).toBeLessThanOrEqual(mediumUtil.x);
  expect(mediumUtil.x + mediumUtil.width).toBeLessThanOrEqual(820);
});

test("the top bar exposes the full project name to accessibility in a narrow window", async () => {
  const name = "UI Audit Keyboard 03 - Long project name with a distinct ending";
  const f = topBarFixture(undefined, name);
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 715,
    height: 611,
    network: f.network,
  });
  const trigger = "id:project-search-trigger";
  await app.waitFor("text:" + name);
  expect(app.accessibility(trigger)?.description).toBe(name);
  await app.press(trigger);
  await app.waitFor("id:project-picker-row-demo");
});

test("top bar MCP switch toggles service directly while preserving permissions and keeps settings shortcut", async () => {
  const f = topBarFixture({
    enabled: false,
    write: true,
    execute: false,
    remember: true,
    projects: ["demo"],
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 800,
    network: f.network,
  });
  await app.waitFor("id:mcp-toggle");
  await app.waitUntil(() => app.enabled("id:mcp-toggle"));

  expect(app.accessibility("id:mcp-toggle")?.checked).toBe("false");
  expect(app.accessibility("id:mcp-status")?.description).toBe("MCP · 未开启");

  await app.press("id:mcp-toggle");
  await app.waitUntil(
    () => app.accessibility("id:mcp-toggle")?.checked === "true",
  );
  expect(f.posts.length).toBe(1);
  expect(f.posts[0]).toEqual({
    enabled: true,
    write: true,
    execute: false,
    remember: true,
    projects: ["demo"],
    rotate: false,
  });
  expect(app.accessibility("id:mcp-status")?.description).toBe("MCP · 已开启");
  await app.waitFor("text:MCP 服务已开启");

  await app.press("id:mcp-toggle");
  await app.waitUntil(
    () => app.accessibility("id:mcp-toggle")?.checked === "false",
  );
  expect(f.posts.length).toBe(2);
  expect(f.posts[1]).toEqual({
    enabled: false,
    write: true,
    execute: false,
    remember: true,
    projects: ["demo"],
    rotate: false,
  });
  expect(app.accessibility("id:mcp-status")?.description).toBe("MCP · 未开启");
  await app.waitFor("text:MCP 已关闭，令牌已撤销");

  await app.press("id:mcp-status");
  await app.waitFor("text:开启 MCP 服务");
  expect(f.posts.length).toBe(2);
});

test("top bar MCP switch stays truthful for running stdio tasks and unavailable status", async () => {
  const runningFixture = topBarFixture({
    enabled: false,
    projects: [],
    activities: [{ status: "running" }],
  });
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 800,
    network: runningFixture.network,
  });
  await app.waitFor("id:mcp-toggle");
  await app.waitUntil(() => app.enabled("id:mcp-toggle"));
  expect(app.accessibility("id:mcp-toggle")?.checked).toBe("false");
  expect(app.shows("text:MCP · 1")).toBe(true);

  await app.press("id:mcp-toggle");
  await app.waitUntil(
    () => app.accessibility("id:mcp-toggle")?.checked === "true",
  );
  await app.waitFor("text:MCP 服务已开启，请在 MCP 设置中授权项目并查看配置");

  const failFixture = topBarFixture();
  failFixture.setFail(true);
  const unavailableApp = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 800,
    network: failFixture.network,
  });
  await unavailableApp.waitFor("id:mcp-toggle");
  await unavailableApp.waitUntil(
    () =>
      unavailableApp.accessibility("id:mcp-status")?.description ===
      "MCP · 状态不可用",
  );
  expect(unavailableApp.enabled("id:mcp-toggle")).toBe(false);
  await unavailableApp.press("id:mcp-status");
  await unavailableApp.waitFor("text:开启 MCP 服务");
});
