import test from "node:test";
import assert from "node:assert/strict";
import {
  applyEnvironmentOperation,
  environmentOperationAccess,
  environmentVariables,
  manageEnvironment,
  resolveServiceRequest,
} from "../src/environments.mjs";
import { environmentTools } from "../src/mcp-environments.mjs";
import { nativeEnvironmentTools } from "../src/native-mcp-environments.mjs";

test("owner persistence and both MCP dialects use the same environment write policy", async () => {
  const reads = [
    "get_environment_variables",
    "get_global_variables",
    "list_environment_servers",
    "list_environments",
  ];
  for (const [tools, prefix] of [
    [environmentTools, "localapi_"],
    [nativeEnvironmentTools, "apipost_"],
  ]) {
    const names = (write) =>
      tools(write).map((tool) => tool.name.slice(prefix.length));
    assert.deepEqual(names(false).sort(), reads);
    for (const name of names(true))
      assert.equal(
        environmentOperationAccess(name),
        reads.includes(name) ? "read" : "write",
      );
  }
  const project = { environments: [{ id: "dev", name: "Dev" }] };
  const saved = [];
  const store = { save: async (p) => saved.push(structuredClone(p)) };
  for (const operation of reads)
    await applyEnvironmentOperation(store, project, operation, {
      environmentId: "dev",
    });
  assert.equal(saved.length, 0);
  await applyEnvironmentOperation(store, project, "upsert_global_variable", {
    key: "answer",
    value: 42,
  });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].globalVariables.answer, 42);
  for (const unknown of [
    "list_unknown",
    "constructor",
    ["list_environments"],
    null,
  ]) {
    const untouched = {};
    await assert.rejects(
      applyEnvironmentOperation(store, untouched, unknown),
      /环境操作不存在/,
    );
    assert.deepEqual(untouched, {});
  }
  assert.equal(saved.length, 1);
});
test("environment CRUD, global precedence and shared service addresses are deterministic", () => {
  const p = {
    environments: [{ id: "dev", name: "Dev", variables: { shared: "dev" } }],
    globalVariables: { shared: "global", onlyGlobal: 1 },
  };
  const created = manageEnvironment(p, "create_environment", {
    name: "Production",
    baseUrl: "https://prod.example",
  });
  manageEnvironment(p, "switch_environment", { environmentId: created.id });
  const server = manageEnvironment(p, "create_environment_server", {
    name: "Orders",
    environmentId: "dev",
    url: "http://localhost:8080",
  });
  manageEnvironment(p, "update_environment_server", {
    serverId: server.id,
    environmentId: created.id,
    url: "https://orders.example",
  });
  manageEnvironment(p, "upsert_environment_variable", {
    environmentId: created.id,
    key: "shared",
    value: "prod",
  });
  assert.deepEqual(environmentVariables(p), {
    shared: "prod",
    onlyGlobal: 1,
    baseUrl: "https://prod.example",
  });
  assert.equal(
    resolveServiceRequest(p, { url: "/orders", serviceId: server.id }).url,
    "https://orders.example/orders",
  );
  assert.equal(
    resolveServiceRequest(p, { url: "/orders", serviceId: server.id }, "dev")
      .url,
    "http://localhost:8080/orders",
  );
  manageEnvironment(p, "delete_environment_server", { serverId: server.id });
  assert.throws(
    () => resolveServiceRequest(p, { url: "/orders", serviceId: server.id }),
    /服务/,
  );
  manageEnvironment(p, "delete_environment", { environmentId: created.id });
  assert.equal(p.currentEnvironmentId, "dev");
  assert.throws(
    () => manageEnvironment(p, "delete_environment", { environmentId: "dev" }),
    /至少/,
  );
});
test("missing environment and unsafe variable keys never fall back silently", () => {
  const p = { environments: [{ id: "dev", name: "Dev", variables: {} }] };
  assert.throws(() => environmentVariables(p, "missing"), /环境/);
  assert.throws(
    () =>
      manageEnvironment(p, "upsert_global_variable", {
        key: "__proto__",
        value: { polluted: true },
      }),
    /变量/,
  );
  assert.throws(
    () =>
      manageEnvironment(p, "create_environment", {
        name: "bad",
        baseUrl: "file:///tmp/private",
      }),
    /HTTP/,
  );
  assert.equal({}.polluted, undefined);
});
