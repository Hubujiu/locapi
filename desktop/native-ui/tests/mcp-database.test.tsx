import { expect, open, test } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";
const api = "http://127.0.0.1:4318/api";
const endpoint = api + "/projects/demo/mcp-database-connections";

function fixture() {
  const config = {
    enabled: true,
    write: true,
    execute: true,
    remember: false,
    activities: [],
    projects: ["demo"],
    databaseGrantEpoch: 3,
    endpoint: "http://127.0.0.1:4318/mcp",
    token: "b".repeat(64),
  };
  const project = {
    id: "demo",
    name: "授权项目",
    revision: 1,
    settings: {
      apipostDatabases: [
        { id: "native-pg", name: "已导入连接", type: "postgres" },
      ],
    },
    requests: [],
    environments: [],
    folders: [],
    plans: [],
    cases: [],
    protocols: [],
    documents: [],
    history: [],
    runs: [],
    dictionary: [],
  };
  let grants: { id: string; name: string; type: string }[] = [];
  const control = {
    listFails: false,
    mutationDelay: 0,
    listDelay: 0,
    listed: null as typeof grants | null,
  };
  const route = (method: string, path: string) => method + " " + path;
  return {
    config,
    control,
    network: {
      [route("GET", api + "/session")]: {
        body: {
          token: "a".repeat(64),
          version: "0.1.1",
          instanceId: "fixture",
        },
      },
      [route("GET", api + "/projects")]: { body: [project] },
      [route("GET", api + "/projects/demo")]: { body: project },
      [route("GET", api + "/mcp/config")]: () => ({ body: config }),
      [route("GET", api + "/database-capabilities")]: { body: {} },
      [route("GET", endpoint)]: () =>
        control.listFails
          ? { status: 500, body: { error: "private connection detail" } }
          : { delay: control.listDelay, body: control.listed ?? grants },
      [route("POST", endpoint)]: (req: any) => {
        const data = JSON.parse(req.body);
        grants = [{ id: "temp-id", name: data.name, type: data.type }];
        // The server carried out the change but the client lost its receipt.
        return {
          status: 502,
          delay: control.mutationDelay,
          body: { error: "private provider detail" },
        };
      },
      [route("DELETE", endpoint)]: () => {
        grants = [];
        return { delay: control.mutationDelay, body: { revoked: true } };
      },
    },
  };
}
async function openSettings(f: ReturnType<typeof fixture>) {
  const app = await open("./workbench-fixture.tsx", {
    platform: "linux",
    width: 1188,
    height: 848,
    clock: {},
    network: f.network,
  });
  await app.waitFor("id:welcome-mcp");
  await app.press("id:welcome-mcp");
  await app.waitFor("text:本机 MCP 服务");
  return app;
}
for (const missing of ["enabled", "write", "execute", "project"]) {
  test(
    "native MCP database access requires its " + missing + " grant",
    async () => {
      const f = fixture();
      if (missing === "project") f.config.projects = ["other"];
      else f.config[missing as "enabled" | "write" | "execute"] = false;
      const app = await openSettings(f);
      await app.waitFor("id:mcp-db-add");
      expect(app.enabled("id:mcp-db-add")).toBe(false);
      expect(app.requests().filter((r) => r.url === endpoint)).toEqual([]);
    },
  );
}
test("native MCP database drafts survive activity polls and clear when the owner reapplies identical grants", async () => {
  const f = fixture();
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("id:mcp-db-add"));
  await app.press("id:mcp-db-add");
  await app.type("id:mcp-db-name", "未提交");
  await app.type("id:mcp-db-filename", "/sandbox/private.db");
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  await app.wait(3900);
  expect(app.value("id:mcp-db-filename")).toBe("/sandbox/private.db");
  expect(app.enabled("id:project-form-submit")).toBe(true);
  f.config.databaseGrantEpoch++;
  await app.wait(3900);
  await app.waitUntil(() => !app.shows("id:mcp-db-name"));
  await app.press("id:mcp-db-add");
  expect(app.value("id:mcp-db-name")).toBe("");
  expect(app.value("id:mcp-db-filename")).toBe("");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});
test("native MCP remote grant uses the selected binding, verified TLS and an independently entered pinned SSH configuration", async () => {
  const f = fixture();
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("id:mcp-db-add"));
  await app.press("id:mcp-db-add");
  await app.type("id:mcp-db-name", "远程检查");
  await app.press("label:MCP 数据库类型");
  await app.press("text:PostgreSQL");
  await app.press("label:原生导入连接绑定");
  await app.press("text:已导入连接");
  await app.type("id:mcp-db-user", "fixture-user");
  await app.type("id:mcp-db-password", "fixture-pg-password");
  await app.press("label:验证 TLS");
  await app.type("id:mcp-db-ca", "fixture-ca");
  await app.press("label:通过 SSH 连接");
  await app.type("id:mcp-db-sshHost", "jump.example.invalid");
  await app.type("id:mcp-db-sshUser", "fixture-ssh-user");
  await app.type("id:mcp-db-fingerprint", "SHA256:" + "a".repeat(43));
  await app.type("id:mcp-db-sshPassword", "fixture-ssh-password");
  await app.type("id:mcp-db-port", "99999");
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  await app.press("id:project-form-submit");
  await app.waitFor("text:端口须为 1 至 65535 的整数");
  expect(app.requests().filter((r) => r.method === "POST")).toEqual([]);
  await app.clear("id:mcp-db-port");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  await app.press("id:project-form-submit");
  await app.waitFor("id:mcp-db-revoke-temp-id");
  const sent = JSON.parse(
    app.requests().find((r) => r.method === "POST")!.body!,
  );
  expect(sent).toEqual({
    name: "远程检查",
    type: "postgres",
    bindingId: "native-pg",
    host: "127.0.0.1",
    database: "",
    user: "fixture-user",
    password: "fixture-pg-password",
    ssl: true,
    ca: "fixture-ca",
    ssh: {
      host: "jump.example.invalid",
      port: 22,
      username: "fixture-ssh-user",
      hostKeySHA256: "SHA256:" + "a".repeat(43),
      password: "fixture-ssh-password",
    },
  });
  expect(app.texts().join(" ")).not.toContain("fixture-pg-password");
  expect(app.texts().join(" ")).not.toContain("fixture-ssh-password");
});
test("native MCP database grant requires disclosure, reconciles an uncertain write once and revokes by ID", async () => {
  const f = fixture();
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("id:mcp-db-add"));
  await app.press("id:mcp-db-add");
  await app.type("id:mcp-db-name", "测试连接");
  await app.type("id:mcp-db-filename", "/tmp/本地.db");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  await app.press("id:project-form-submit");
  await app.waitFor("id:mcp-db-revoke-temp-id");
  expect(app.shows("id:mcp-db-filename")).toBe(false);
  expect(app.texts().join(" ")).not.toContain("private provider detail");
  expect(app.texts().join(" ")).not.toContain("/tmp/本地.db");
  const sent = () =>
    app.requests().filter((r) => r.url === endpoint && r.method !== "GET");
  expect(sent().length).toBe(1);
  expect(JSON.parse(sent()[0].body!)).toEqual({
    name: "测试连接",
    type: "sqlite",
    filename: "/tmp/本地.db",
  });
  await app.press("id:mcp-db-revoke-temp-id");
  await app.waitUntil(() => !app.shows("id:mcp-db-revoke-temp-id"));
  expect(sent().map((r) => r.method)).toEqual(["POST", "DELETE"]);
  expect(JSON.parse(sent()[1].body!)).toEqual({ id: "temp-id" });
  await app.press("id:mcp-db-add");
  expect(app.value("id:mcp-db-filename")).toBe("");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  expect(
    app
      .requests()
      .some(
        (r) => r.url.endsWith("/database-connections") || r.method === "PUT",
      ),
  ).toBe(false);
});
test("native MCP database mutations block repeated input until an authoritative list can be read", async () => {
  const f = fixture();
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("id:mcp-db-add"));
  await app.press("id:mcp-db-add");
  await app.type("id:mcp-db-name", "核对列表");
  await app.type("id:mcp-db-filename", "/tmp/只读.db");
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  f.control.mutationDelay = 1400;
  f.control.listFails = true;
  await app.press("id:project-form-submit");
  await app.waitUntil(() =>
    app.requests().some((r) => r.method === "POST" && r.url === endpoint),
  );
  expect(app.enabled("id:mcp-db-add")).toBe(false);
  expect(app.enabled("id:mcp-db-refresh")).toBe(false);
  expect(app.shows("id:project-form-submit")).toBe(false);
  await app.wait(1700);
  await app.waitFor("text:授权列表未能读取。请刷新列表后再操作。");
  expect(app.enabled("id:mcp-db-add")).toBe(false);
  expect(app.texts().join(" ")).not.toContain("private connection detail");
  f.control.listFails = false;
  await app.press("id:mcp-db-refresh");
  await app.waitFor("id:mcp-db-revoke-temp-id");
  await app.press("id:mcp-db-revoke-temp-id");
  expect(app.enabled("id:mcp-db-revoke-temp-id")).toBe(false);
  await app.wait(1700);
  await app.waitUntil(() => !app.shows("id:mcp-db-revoke-temp-id"));
  expect(
    app
      .requests()
      .filter((r) => r.method !== "GET")
      .map((r) => r.method),
  ).toEqual(["POST", "DELETE"]);
});
test("a delayed native MCP database list cannot overwrite the fresh list after navigation", async () => {
  const f = fixture();
  f.control.listed = [{ id: "old", name: "上次访问", type: "sqlite" }];
  f.control.listDelay = 1400;
  const app = await openSettings(f);
  await app.waitUntil(() => app.requests().some((r) => r.url === endpoint));
  await app.press("id:settings-nav-statuses");
  f.control.listDelay = 0;
  f.control.listed = [{ id: "new", name: "<当前连接>", type: "sqlite" }];
  await app.press("id:settings-nav-mcp");
  await app.waitFor("id:mcp-db-revoke-new");
  await app.wait(1700);
  expect(app.shows("id:mcp-db-revoke-new")).toBe(true);
  expect(app.shows("id:mcp-db-revoke-old")).toBe(false);
  expect(app.texts()).toContain("<当前连接> · SQLite");
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});
test("a failed revoke leaves the authoritative grant visible until the owner explicitly retries", async () => {
  const f = fixture();
  const key = "DELETE " + endpoint;
  const revoke = f.network[key] as () => unknown;
  let attempts = 0;
  Object.assign(f.network, {
    [key]: () => {
      if (++attempts === 1)
        return { status: 502, body: { error: "private revoke detail" } };
      return revoke();
    },
  });
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("id:mcp-db-add"));
  await app.press("id:mcp-db-add");
  await app.type("id:mcp-db-name", "待撤销");
  await app.type("id:mcp-db-filename", "/tmp/当前.db");
  await app.press("label:允许本项目 MCP 客户端读取查询结果");
  await app.press("id:project-form-submit");
  await app.waitFor("id:mcp-db-revoke-temp-id");
  await app.press("id:mcp-db-revoke-temp-id");
  await app.waitUntil(() => app.enabled("id:mcp-db-revoke-temp-id"));
  expect(attempts).toBe(1);
  expect(app.shows("text:待撤销 · SQLite")).toBe(true);
  expect(app.texts().join(" ")).not.toContain("private revoke detail");
  await app.press("id:mcp-db-revoke-temp-id");
  await app.waitUntil(() => !app.shows("id:mcp-db-revoke-temp-id"));
  expect(attempts).toBe(2);
});
test("a failed owner reduction displays its persistence warning without a success receipt", async () => {
  const f = fixture();
  const warning = "当前进程已限制MCP权限，但持久化未确认；重启可能恢复旧授权。";
  Object.assign(f.network, {
    ["POST " + api + "/mcp/config"]: () => ({
      status: 400,
      body: { error: warning },
    }),
  });
  const app = await openSettings(f);
  await app.press("id:mcp-native-permissions");
  await app.waitFor("label:开启本机 MCP 服务");
  await app.press("label:开启本机 MCP 服务");
  await app.press("id:project-form-submit");
  await app.waitFor("text:" + warning);
  expect(app.shows("text:已保存 MCP 授权")).toBe(false);
  expect(app.shows("text:MCP 已关闭，令牌已撤销")).toBe(false);
  expect(app.requests().filter((r) => r.method === "POST").length).toBe(1);
});
test("native MCP settings show the latest valid activity time after polling", async () => {
  const f = fixture();
  const app = await openSettings(f);
  await app.waitFor("text:最近活动 · 暂无记录");
  Object.assign(f.config, {
    lastActivity: {
      startedAt: "2024-01-24T12:00:00Z",
      finishedAt: "2025-01-24T12:00:00Z",
    },
  });
  await app.wait(3700);
  await app.waitFor("text:/最近活动.*2025/");
  Object.assign(f.config, {
    activities: [
      { status: "completed", finishedAt: "2024-01-24T12:00:00Z" },
      { status: "running", startedAt: "2026-01-24T12:00:00Z" },
      { status: "completed", finishedAt: "invalid" },
    ],
  });
  await app.wait(3700);
  await app.waitFor("text:/最近活动.*2026/");
  expect(app.shows("text:/最近活动.*2025/")).toBe(false);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

test("a native MCP key can be hidden while a copy is waiting for fresh authorization", async () => {
  const f = fixture();
  const key = "GET " + api + "/mcp/config";
  let delay = 0;
  f.network[key] = () => ({ delay, body: { ...f.config } });
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("label:查看本机配置"));
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  await app.press("label:查看本机配置");
  await app.waitUntil(() => app.texts().join(" ").includes(f.config.token));
  const before = app.clipboard();
  delay = 900;
  await app.press("label:复制配置");
  expect(app.enabled("label:隐藏配置")).toBe(true);
  await app.press("label:隐藏配置");
  await app.wait(1100);
  expect(app.clipboard()).toBe(before);
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  expect(app.enabled("label:查看本机配置")).toBe(true);
  delay = 0;
  await app.press("label:查看本机配置");
  await app.waitUntil(() => app.enabled("label:复制配置"));
  await app.press("label:复制配置");
  await app.waitUntil(
    () => !!app.clipboard()?.includes("Bearer " + f.config.token),
  );
  expect(app.requests().filter((v) => v.method !== "GET")).toEqual([]);
});

test("a delayed native MCP reveal expires when leaving the foreground", async () => {
  const f = fixture();
  const key = "GET " + api + "/mcp/config";
  let delay = 0;
  f.network[key] = () => ({ delay, body: { ...f.config } });
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("label:查看本机配置"));
  delay = 900;
  await app.press("label:查看本机配置");
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.wait(1100);
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  delay = 0;
  await app.press("label:查看本机配置");
  await app.waitUntil(() => app.texts().join(" ").includes(f.config.token));
});

test("stdio setup shows the current service data root independently of HTTP grants", async () => {
  const f = fixture();
  const dataRoot = "/tmp/当前项目 资料";
  Object.assign(f.config, { enabled: false, dataRoot });
  const app = await openSettings(f);
  await app.waitFor("text:LOCAL_API_DATA · " + dataRoot);
  expect(app.shows("text:node src/mcp.mjs --project demo")).toBe(true);
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

test("native MCP polling retires a rotated key and navigation cancels pending reads", async () => {
  const f = fixture();
  const key = "GET " + api + "/mcp/config";
  let delay = 0;
  f.network[key] = () => ({ delay, body: { ...f.config } });
  const app = await openSettings(f);
  await app.waitUntil(() => app.enabled("label:查看本机配置"));
  await app.press("label:查看本机配置");
  const old = f.config.token;
  await app.waitUntil(() => app.texts().join(" ").includes(old));
  f.config.token = "c".repeat(64);
  await app.waitFor("label:查看本机配置", { timeout: 6500 });
  await app.waitUntil(() => app.enabled("label:查看本机配置"));
  expect(app.texts().join(" ")).not.toContain(old);
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  expect(app.enabled("label:复制配置")).toBe(false);
  delay = 900;
  await app.press("label:查看本机配置");
  await app.press("id:settings-nav-statuses");
  await app.wait(1100);
  delay = 0;
  await app.press("id:settings-nav-mcp");
  await app.waitUntil(() => app.enabled("label:查看本机配置"));
  expect(app.texts().join(" ")).not.toContain(f.config.token);
  expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
});

for (const provider of ["MySQL", "MongoDB"]) {
  test(
    "native " +
      provider +
      " validates query and session port before opening the grant form",
    async () => {
      const f = fixture();
      const lane = api + "/projects/demo";
      const app = await open("./workbench-fixture.tsx", {
        platform: "linux",
        width: 1120,
        height: 920,
        network: {
          ...f.network,
          ["GET " + lane + "/database-connections"]: { body: [] },
          ["POST " + lane + "/database"]: {
            body: { rows: [{ result: "sample" }] },
          },
          ["POST " + lane + "/database-connections"]: { body: { id: "saved" } },
        },
      });
      await app.waitFor("id:page-dictionary");
      await app.press("id:page-dictionary");
      await app.press("id:dictionary-resource-database-manager");
      await app.press("text:配置连接");
      await app.press("label:数据库类型");
      await app.press("text:" + provider);
      await app.clear("id:db-port");
      await app.type("id:db-port", "0x20");
      const message =
        "text:" + provider + "端口须为十进制整数0至65535；留空或0使用默认端口";
      await app.press("id:db-query");
      await app.waitFor(message);
      expect(app.enabled("id:db-query")).toBe(true);
      await app.press("text:授权为本项目会话连接");
      expect(app.shows("label:连接名称")).toBe(false);
      expect(app.shows(message)).toBe(true);
      expect(app.shows("id:confirm-dialog")).toBe(false);
      expect(app.requests().filter((r) => r.method === "POST")).toHaveLength(0);
      await app.clear("id:db-port");
      await app.type("id:db-port", "00321");
      await app.press("id:db-query");
      await app.waitFor("id:db-result");
      await app.press("text:授权为本项目会话连接");
      await app.press("text:确认授权");
      const dialog = await waitConfirmDialog(app);
      expect(dialog.title).toBe("授权数据库会话连接");
      await chooseConfirmAction(app, "grant");
      await app.waitFor("text:已授权本项目会话连接，重启后失效");
      const posts = app.requests().filter((r) => r.method === "POST");
      expect(posts.map((r) => [r.url, JSON.parse(r.body!).port])).toEqual([
        [lane + "/database", 321],
        [lane + "/database-connections", 321],
      ]);
    },
  );
}
