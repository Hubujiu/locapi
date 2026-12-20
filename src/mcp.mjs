import { createAgentOperations } from "./agent-operations.mjs";
export {
  REQUEST_DEFINITION_HISTORY_MCP_MAX_BYTES,
  requestDefinitionHistoryMCPJSON,
  requestDefinitionHistoryChangeInput,
  requestDefinitionHistoryChangeResult,
} from "./agent-operations.mjs";

// Compatibility adapter for callers of the original in-process library.
export function createMCP(options) {
  const operations = createAgentOperations({ ...options, source: "mcp" });
  return (message, context) => dispatchLegacy(operations, message, context);
}
export async function dispatchLegacy(operations, message, context) {
  const { id: requestId, method, params = {} } = message;
  const { tools } = operations;
  if (requestId === undefined) return null;
  const result = (value) => ({
    jsonrpc: "2.0",
    id: requestId,
    result: value,
  });
  if (method === "initialize")
    return result({
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "local-api-workbench", version: "0.1.0" },
    });
  if (method === "ping") return result({});
  if (method === "tools/list") return result({ tools });
  if (method !== "tools/call")
    return {
      jsonrpc: "2.0",
      id: requestId,
      error: { code: -32601, message: "Method not found" },
    };

  const receipt = await operations.call(requestId, params, context);
  return {
    jsonrpc: "2.0",
    ...(receipt.result ? { id: requestId } : {}),
    ...receipt,
  };
}
