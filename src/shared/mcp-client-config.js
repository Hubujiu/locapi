export const mcpClients = [
  "Codex",
  "Claude Code",
  "Kimi",
  "DeepSeek Harness",
  "VS Code",
  "Cursor",
  "WorkBuddy",
  "Trae",
];
export function clientConfiguration(client, { endpoint, token }) {
  const headers = { Authorization: "Bearer " + token };
  if (client === "Codex")
    return (
      "[mcp_servers.localapi]\nurl = " +
      JSON.stringify(endpoint) +
      "\nhttp_headers = { Authorization = " +
      JSON.stringify(headers.Authorization) +
      " }\n"
    );
  if (client === "VS Code")
    return JSON.stringify(
      { servers: { localapi: { type: "http", url: endpoint, headers } } },
      null,
      2,
    );
  if (client === "DeepSeek Harness")
    return JSON.stringify(
      {
        servers: {
          localapi: { transport: "streamable-http", url: endpoint, headers },
        },
      },
      null,
      2,
    );
  const declaration = { url: endpoint, headers };
  if (client === "Kimi") declaration.transport = "http";
  if (["Claude Code", "WorkBuddy"].includes(client)) declaration.type = "http";
  return JSON.stringify({ mcpServers: { localapi: declaration } }, null, 2);
}

// A prompt can leave the workstation. It must never include an actual connection key.
export function clientSetupInstructions(client, endpoint) {
  const example = clientConfiguration(client, {
    endpoint,
    token: "<LOCAPI_MCP_TOKEN>",
  });
  const location =
    client === "DeepSeek Harness"
      ? "请将以下内容合并到 MCP 管理器的 config 中，并在本机凭据管理器中设置连接密钥。"
      : "请将以下示例合并到客户端的 MCP 配置中，保留原有服务。";
  return [
    "请帮我在 " + client + " 中配置本机 Locapi 的 MCP 连接。",
    location,
    "请先给出配置文件位置和拟修改的内容。密钥占位符由我在本机替换，无需在对话中提供密钥。",
    "配置后只检查连接和可用工具列表，不改动项目，也不执行接口。",
    example,
  ].join("\n\n");
}
