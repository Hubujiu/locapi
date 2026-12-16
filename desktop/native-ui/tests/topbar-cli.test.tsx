import { expect, open, test } from "nsh/test";

const api = "http://127.0.0.1:4318/api";

function topBarFixture(
  initialCli?: Record<string, any>,
  projectName = "默认项目",
) {
  let cliConfig: Record<string, any> = {
    enabled: false,
    write: false,
    execute: false,
    remember: true,
    projects: ["demo"],
    activities: [],
    endpoint: "http://127.0.0.1:4318/cli",
    token: "",
    ...initialCli,
  };
  let cliFail = false;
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
      return cliConfig;
    },
    posts,
    setFail(value: boolean) {
      cliFail = value;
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
      ["GET " + api + "/cli/config"]: () =>
        cliFail
          ? { status: 500, body: { error: "cli unavailable" } }
          : { body: cliConfig },
      ["POST " + api + "/cli/config"]: (req: any) => {
        const body = JSON.parse(req.body);
        posts.push(body);
        cliConfig = {
          ...cliConfig,
          enabled: Boolean(body.enabled),
          write: Boolean(body.write),
          execute: Boolean(body.write && body.execute),
          remember: Boolean(body.remember),
          projects: Array.isArray(body.projects) ? [...body.projects] : [],
          token: body.enabled ? "b".repeat(64) : "",
        };
        return { body: cliConfig };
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
  await app.waitFor("id:cli-toggle");
  const capsules = [
    "project-toolbar-capsule",
    "top-plans",
    "cli-pill",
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
  for (const selector of [
    "id:new-project",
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
  await app.waitFor("id:cli-toggle");
  const mediumCli = app.layout("id:cli-pill")!;
  const mediumUtil = app.layout("id:utility-toolbar-capsule")!;
  expect(mediumCli.x + mediumCli.width).toBeLessThanOrEqual(mediumUtil.x);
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

test("top bar CLI switch toggles service directly while preserving permissions and keeps settings shortcut", async () => {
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
  await app.waitFor("id:cli-toggle");
  await app.waitUntil(() => app.enabled("id:cli-toggle"));

  expect(app.accessibility("id:cli-toggle")?.checked).toBe("false");
  expect(app.accessibility("id:cli-status")?.description).toBe("CLI · 未开启");

  await app.press("id:cli-toggle");
  await app.waitUntil(
    () => app.accessibility("id:cli-toggle")?.checked === "true",
  );
  expect(f.posts.length).toBe(1);
  expect(f.posts[0]).toEqual({
    enabled: true,
    write: true,
    execute: false,
    remember: true,
    projects: ["demo"],
  });
  expect(app.accessibility("id:cli-status")?.description).toBe("CLI · 已开启");
  await app.waitFor("text:CLI 访问已开启");

  await app.press("id:cli-toggle");
  await app.waitUntil(
    () => app.accessibility("id:cli-toggle")?.checked === "false",
  );
  expect(f.posts.length).toBe(2);
  expect(f.posts[1]).toEqual({
    enabled: false,
    write: true,
    execute: false,
    remember: true,
    projects: ["demo"],
  });
  expect(app.accessibility("id:cli-status")?.description).toBe("CLI · 未开启");
  await app.waitFor("text:CLI 访问已关闭");

  await app.press("id:cli-status");
  await app.waitFor("text:开启 CLI 访问");
  expect(f.posts.length).toBe(2);
});

test("top bar CLI switch stays truthful for running tasks and unavailable status", async () => {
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
  await app.waitFor("id:cli-toggle");
  await app.waitUntil(() => app.enabled("id:cli-toggle"));
  expect(app.accessibility("id:cli-toggle")?.checked).toBe("false");
  expect(app.shows("text:CLI · 1")).toBe(true);

  await app.press("id:cli-toggle");
  await app.waitUntil(
    () => app.accessibility("id:cli-toggle")?.checked === "true",
  );
  await app.waitFor("text:CLI 访问已开启，请在 CLI 设置中授权项目");

  const failFixture = topBarFixture();
  failFixture.setFail(true);
  const unavailableApp = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 800,
    network: failFixture.network,
  });
  await unavailableApp.waitFor("id:cli-toggle");
  await unavailableApp.waitUntil(
    () =>
      unavailableApp.accessibility("id:cli-status")?.description ===
      "CLI · 状态不可用",
  );
  expect(unavailableApp.enabled("id:cli-toggle")).toBe(false);
  await unavailableApp.press("id:cli-status");
  await unavailableApp.waitFor("text:开启 CLI 访问");
});
