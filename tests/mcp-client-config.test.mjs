import test from "node:test";
import assert from "node:assert/strict";
import {
  clientConfiguration,
  clientSetupInstructions,
  mcpClients,
} from "../src/shared/mcp-client-config.js";
test("MCP client configuration uses correct root structure and safely quoted TOML", () => {
  const settings = {
    endpoint: "http://127.0.0.1:4318/mcp",
    token: "fixture-only",
  };
  assert.deepEqual(mcpClients, [
    "Codex",
    "Claude Code",
    "Kimi",
    "DeepSeek Harness",
    "VS Code",
    "Cursor",
    "WorkBuddy",
    "Trae",
  ]);
  for (const client of mcpClients.filter((c) => c !== "Codex")) {
    const data = JSON.parse(clientConfiguration(client, settings)),
      server = (data.servers || data.mcpServers).localapi;
    assert.deepEqual(Object.keys(data), [
      ["VS Code", "DeepSeek Harness"].includes(client)
        ? "servers"
        : "mcpServers",
    ]);
    assert.equal(
      server.type,
      ["Claude Code", "VS Code", "WorkBuddy"].includes(client)
        ? "http"
        : undefined,
    );
    if (client === "Kimi") assert.equal(server.transport, "http");
    if (client === "DeepSeek Harness")
      assert.equal(server.transport, "streamable-http");
    assert.equal(server.url, settings.endpoint);
    assert.equal(server.headers.Authorization, "Bearer fixture-only");
  }
  for (const client of mcpClients) {
    const hint = clientSetupInstructions(client, settings.endpoint);
    assert(hint.includes("<LOCAPI_MCP_TOKEN>"));
    assert(hint.includes(client));
  }
  const codex = clientConfiguration("Codex", settings);
  assert(codex.startsWith("[mcp_servers.localapi]"));
  assert(codex.includes("http_headers"));
  assert(
    clientConfiguration("Codex", { ...settings, token: 'a"b' }).includes(
      'a\\"b',
    ),
  );
});
