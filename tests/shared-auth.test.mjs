import { renameSharedAuthScopes } from "../src/shared/shared-auth.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  applySharedAuth,
  validateSharedAuthSettings,
} from "../src/shared-auth.mjs";
import { normalizeRequest, snapshotPlan } from "../src/core.mjs";
import { freezeServiceBinding } from "../src/environments.mjs";
import { versionPlan } from "../src/plan-version.mjs";
const project = () => ({
  settings: {
    globalAuth: { type: "bearer", token: "{{token}}" },
    folderAuth: {
      Orders: { type: "basic", username: "user", password: "{{password}}" },
      Public: { type: "none" },
    },
  },
});
test("shared authentication obeys request, exact folder and project precedence with explicit no-auth", () => {
  const p = project(),
    r = normalizeRequest({ url: "https://example.test", folder: "Orders" });
  const before = structuredClone([p, r]);
  assert.deepEqual(applySharedAuth(p, r).auth, p.settings.folderAuth.Orders);
  assert.deepEqual(
    applySharedAuth(p, { ...r, folder: "Orders/Child" }).auth,
    p.settings.globalAuth,
  );
  assert.deepEqual(applySharedAuth(p, { ...r, folder: "Public" }).auth, {
    type: "none",
  });
  assert.deepEqual(applySharedAuth(p, { ...r, inheritAuth: false }).auth, {
    type: "none",
  });
  const own = { type: "bearer", token: "own" };
  assert.deepEqual(applySharedAuth(p, { ...r, auth: own }).auth, own);
  assert.deepEqual([p, r], before);
});
test("new auth snapshots freeze credentials templates; legacy plans never acquire defaults", () => {
  const p = project(),
    request = normalizeRequest({ url: "https://example.test" });
  const plan = versionPlan(null, { steps: [{ request }] }, "manual", p);
  assert.equal(plan.steps[0].request.authSnapshot, true);
  p.settings.globalAuth.token = "changed";
  assert.equal(
    freezeServiceBinding(p, plan.steps[0].request).auth.token,
    "{{token}}",
  );
  const legacy = snapshotPlan({ steps: [{ request }] });
  assert.deepEqual(freezeServiceBinding(p, legacy.steps[0].request).auth, {
    type: "none",
  });
});
test("shared authentication validation rejects malformed or oversized scope definitions", () => {
  for (const settings of [
    { globalAuth: null },
    { globalAuth: { type: "system" } },
    { globalAuth: { type: "bearer", token: { nested: "x" } } },
    { globalAuth: { type: "bearer", token: "x".repeat(70000) } },
    { folderAuth: [] },
    { folderAuth: JSON.parse('{"__proto__":{"type":"none"}}') },
  ])
    assert.throws(() => validateSharedAuthSettings(settings));
  assert.doesNotThrow(() => validateSharedAuthSettings(project().settings));
  const original = project().settings;
  assert.deepEqual(
    renameSharedAuthScopes(original, "Orders", "Renamed").Renamed,
    original.folderAuth.Orders,
  );
  assert.equal(
    renameSharedAuthScopes(original, "Orders", null).Orders,
    undefined,
  );
  assert.throws(
    () => renameSharedAuthScopes(original, "Orders", "Public"),
    /已存在/,
  );
  assert(original.folderAuth.Orders);
});

test("shared authentication and scripts reach owner, load and MCP while old plan auth stays frozen", async (t) => {
  const { createApp } = await import("./helpers/legacy-server.mjs");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const http = await import("node:http");
  const sent = [];
  const fixture = http.createServer((req, res) => {
    const wire = {
      authorization: req.headers.authorization || "",
      scope: req.headers["x-shared-scope"] || "",
    };
    sent.push(wire);
    res.end(JSON.stringify(wire));
  });
  await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
  const root = await mkdtemp(path.join(os.tmpdir(), "shared-auth-"));
  const app = await createApp({ root, port: 0 });
  const client = new Client({ name: "shared-scope-fixture", version: "1" });
  t.after(async () => {
    await client.close();
    await new Promise((r) => fixture.close(r));
    await new Promise((r) => app.server.close(r));
    await rm(root, { recursive: true, force: true });
  });
  const p = await app.store.create("shared auth fixture");
  p.settings = {
    globalAuth: { type: "bearer", token: "{{token}}" },
    folderAuth: { Public: { type: "none" } },
    globalScripts: {
      beforeScript: 'apt.setRequestHeader("x-shared-scope", "project")',
    },
  };
  p.globalVariables = { token: "fixture-global" };
  const request = normalizeRequest({
    url: `http://127.0.0.1:${fixture.address().port}/`,
  });
  p.requests.push(request);
  await app.store.save(p);
  const post = async (pathname, data) => {
    const r = await fetch(app.url + pathname, {
      method: "POST",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
    const value = await r.json();
    assert.equal(r.status, 200, JSON.stringify(value));
    return value;
  };
  const call = (action, data) => post(`/api/projects/${p.id}/${action}`, data);
  assert.deepEqual(JSON.parse((await call("execute", { request })).body), {
    authorization: "Bearer fixture-global",
    scope: "project",
  });
  assert.match(
    (await call("curl", { request })).curl,
    /authorization: Bearer fixture-global/,
  );
  const selected = { authorization: "Bearer fixture-global", scope: "project" };
  const load = await call("load", { request, count: 2, concurrency: 1 });
  assert.equal(load.passed, 2);
  assert.deepEqual(sent.slice(-2), [selected, selected]);
  const disabled = await call("load", {
    request: { ...request, inheritAuth: false, inheritSharedScripts: false },
    count: 1,
    concurrency: 1,
  });
  assert.equal(disabled.passed, 1);
  assert.deepEqual(sent.at(-1), { authorization: "", scope: "" });
  const config = await post("/api/mcp/config", {
    enabled: true,
    write: true,
    execute: true,
    projects: [p.id],
    remember: false,
  });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(app.url + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + config.token } },
    }),
  );
  const remote = await client.callTool({
    name: "localapi_execute_api",
    arguments: { projectId: p.id, apiId: request.id },
  });
  assert.notEqual(remote.isError, true, JSON.stringify(remote));
  const run = JSON.parse(remote.content[0].text);
  assert.equal(run.status, "passed");
  assert.deepEqual(JSON.parse(run.results[0].response.body), selected);
  assert.deepEqual(sent.at(-1), selected);
  const plan = await call("plans", {
    name: "frozen shared auth",
    steps: [{ request }],
  });
  const changed = await app.store.get(p.id);
  changed.settings.globalAuth = { type: "bearer", token: "replacement" };
  await app.store.save(changed);
  assert.equal(
    JSON.parse((await call("execute", { request })).body).authorization,
    "Bearer replacement",
  );
  assert.equal(
    JSON.parse(
      (await call("run", { planId: plan.id, runId: "shared-auth" })).results[0]
        .response.body,
    ).authorization,
    "Bearer fixture-global",
  );
  for (const override of [{ inheritAuth: false }, { folder: "Public" }])
    assert.equal(
      JSON.parse(
        (await call("execute", { request: { ...request, ...override } })).body,
      ).authorization,
      "",
    );
});
