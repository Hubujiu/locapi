import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/server.mjs";
import { commands, cliConfigFile } from "../src/cli-commands.mjs";
import { createAgentOperations } from "../src/agent-operations.mjs";

const entry = path.resolve(import.meta.dirname, "../src/cli.mjs");
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "locapi-cli-"));
  let app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const first = await app.store.create("First");
  const other = await app.store.create("Private");
  async function config(value) {
    const response = await fetch(app.url + "/api/cli/config", {
      method: value ? "POST" : "GET",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: value
        ? JSON.stringify({
            enabled: true,
            write: false,
            execute: false,
            remember: false,
            projects: [first.id],
            ...value,
          })
        : undefined,
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.ok(!("token" in result));
    return result;
  }
  function run(argv, stdin = "", expected = 0) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [entry, ...argv],
        {
          cwd: root,
          env: { ...process.env, LOCAL_API_DATA: root },
          timeout: 15000,
        },
        (error, stdout, stderr) => {
          try {
            assert.equal(error?.code ?? 0, expected, stderr || stdout);
            assert.equal(expected ? stdout : stderr, "");
            resolve(JSON.parse(expected ? stderr : stdout));
          } catch (err) {
            reject(err);
          }
        },
      );
      child.stdin.end(stdin);
    });
  }
  return {
    first,
    other,
    root,
    config,
    run,
    get app() {
      return app;
    },
    async restart() {
      await app.close();
      app = await createApp({ root, port: 0 });
    },
    async connection() {
      return JSON.parse(await readFile(path.join(root, cliConfigFile), "utf8"));
    },
  };
}

test("CLI maps every canonical operation to a distinct command", () => {
  const operations = createAgentOperations({
    source: "cli",
    write: true,
    execute: true,
    websocketSessions: {},
    tcpSessions: {},
    grpcSessions: {},
  });
  assert.deepEqual(
    Object.values(commands)
      .map((name) => "localapi_" + name)
      .sort(),
    operations.tools.map((t) => t.name).sort(),
  );
});
test("the owner grants projects, CLI cannot opt into writes, execution or owner operations", async (t) => {
  const f = await fixture(t);
  await f.run(["status"], "", 1);
  assert.equal((await f.config()).enabled, false);
  const auth = await f.config({ execute: true });
  assert.equal(auth.execute, false);
  const { token } = await f.connection();
  const headers = {
    authorization: "Bearer " + token,
    "content-type": "application/json",
  };
  for (const route of ["/api/cli/config", "/mcp", "/api/mcp/config"]) {
    const response = await fetch(f.app.url + route, {
      method: "POST",
      headers,
      body: '{"enabled":true,"write":true}',
    });
    assert.ok([403, 404].includes(response.status));
  }
  const denied = await fetch(f.app.url + "/cli", {
    method: "POST",
    headers,
    body: JSON.stringify({
      command: "project create",
      args: { name: "Bypass" },
    }),
  });
  assert.equal(denied.status, 400);
  const projects = await f.run(["project", "list", "--json"]);
  assert.deepEqual(
    projects.map((p) => p.id),
    [f.first.id],
  );
  const catalog = await f.run(["commands", "--json"]);
  assert.ok(catalog.some((c) => c.command === "api view"));
  assert.ok(
    !catalog.some((c) => ["api run", "project create"].includes(c.command)),
  );
  assert.ok(!JSON.stringify(catalog).includes(token));
  await f.run(["api", "list", "--project", f.other.id], "", 1);
  await f.run(["project", "list", "--write"], "", 2);
  await f.run(["project", "create", "--name", "Denied"], "", 1);
  await f.run(
    ["api", "list", "-p", f.first.id, "--data", "-"],
    JSON.stringify({ projectId: f.other.id }),
    2,
  );
  assert.equal((await f.app.store.list()).length, 2);
  await f.config({ enabled: false });
  assert.equal((await fetch(f.app.url + "/cli", { headers })).status, 403);
  await f.run(["project", "list"], "", 1);
});

test("CLI sync via stdin, execute, confirm delete, revoke and audit", async (t) => {
  const f = await fixture(t);
  let count = 0;
  const http = createServer((_req, res) => {
    count++;
    res.end("ok");
  });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  t.after(() => http.close());
  const project = ["--project", f.first.id];
  await f.config({ write: true });
  const document = {
    openapi: "3.0.3",
    info: { title: "Test", version: "1" },
    servers: [{ url: "http://127.0.0.1:" + http.address().port }],
    paths: {
      "/ping": {
        get: { operationId: "ping", responses: { 200: { description: "OK" } } },
      },
    },
  };
  await f.run(
    ["openapi", "sync", ...project, "--data", "-"],
    JSON.stringify({ document }),
  );
  const [api] = await f.run(["api", "list", ...project, "--keyword", "ping"]);
  const run = ["api", "run", ...project, "--api-id", api.id];
  await f.run(run, "", 1);
  assert.equal(count, 0);
  await f.config({ write: true, execute: true });
  const result = await f.run(run);
  assert.equal(result.status, "passed");
  assert.equal(count, 1);
  assert.equal((await f.app.store.get(f.first.id)).history[0].source, "cli");
  assert.equal((await f.config()).lastActivity.status, "completed");
  const del = [
    "api",
    "delete",
    ...project,
    "--api-ids",
    JSON.stringify([api.id]),
  ];
  await f.run(del, "", 2);
  await f.run([...del, "--confirm"]);
  assert.deepEqual(await f.run(["api", "list", ...project]), []);
  await f.config({});
  await f.run(run, "", 1);
  assert.equal(count, 1);
});

test("CLI only restores explicitly remembered grants and rotates the credential at startup", async (t) => {
  const f = await fixture(t);
  await f.config({ write: true });
  await f.restart();
  assert.equal((await f.config()).enabled, false);
  await f.run(["status"], "", 1);
  await f.config({ remember: true });
  const { token } = await f.connection();
  await f.restart();
  assert.notEqual((await f.connection()).token, token);
  assert.deepEqual(
    (await f.run(["project", "list"])).map((p) => p.id),
    [f.first.id],
  );
  await f.config({ remember: false });
  await writeFile(
    path.join(f.root, ".mcp-config.json"),
    JSON.stringify({
      remember: true,
      enabled: true,
      projects: [f.other.id],
      port: f.app.server.address().port,
      token,
    }),
  );
  await f.restart();
  assert.equal((await f.config()).enabled, false);
});

test(
  "revoking execute cancels an in-flight CLI call and prevents a replay",
  { timeout: 20000 },
  async (t) => {
    const f = await fixture(t);
    const reached = Promise.withResolvers();
    let calls = 0;
    const http = createServer(() => {
      calls++;
      reached.resolve();
    });
    await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
    t.after(() => {
      http.closeAllConnections();
      http.close();
    });
    const project = await f.app.store.get(f.first.id);
    project.requests.push({
      id: "held",
      name: "Held",
      method: "GET",
      url: "http://127.0.0.1:" + http.address().port + "/held",
    });
    await f.app.store.save(project);
    await f.config({ write: true, execute: true });
    const running = f.run(
      ["api", "run", "-p", project.id, "--api-id", "held"],
      "",
      1,
    );
    await Promise.race([
      reached.promise,
      running.then(() => assert.fail("request never reached server")),
    ]);
    assert.ok(
      (await f.config()).activities.some(
        (a) => a.status === "running" && a.tool === "api run",
      ),
    );
    await f.config({ write: true });
    assert.match((await running).error, /authorization changed/i);
    assert.equal(calls, 1);
    assert.equal(
      (await f.app.store.get(project.id)).history[0].status,
      "cancelled",
    );
  },
);
