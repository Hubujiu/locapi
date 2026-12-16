// The old transport is only mounted by tests that exercise the original contracts.
import { createApp as open } from "../../src/server.mjs";
import { dispatchLegacy } from "../../src/mcp.mjs";
import { readMCPActivities } from "../../src/mcp-activity.mjs";
import { loadMCPConfig, saveMCPConfig } from "../../src/mcp-config-store.mjs";

const legacy = {
  source: "mcp",
  path: "/mcp",
  database: "mcp-database-connections",
  load: loadMCPConfig,
  save: saveMCPConfig,
  activities: readMCPActivities,
  details: (base, token) => ({ endpoint: base + "/mcp", token }),
  async read({ req, res, body, json, valid, sessions: mcpHTTPSessions }) {
    const sessionHeader = req.headers["mcp-session-id"];
    if (sessionHeader !== undefined && !mcpHTTPSessions.get(sessionHeader))
      return json(res, 404, { error: "Unknown MCP session" });
    if (req.method === "DELETE" && sessionHeader !== undefined) {
      mcpHTTPSessions.delete(sessionHeader);
      await mcpHTTPSessions.drain();
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST, DELETE");
      return json(res, 405, {
        error: "Only POST and session DELETE are supported",
      });
    }
    const message = await body(req);
    if (!valid()) return json(res, 403, { error: "MCP authorization changed" });
    if (sessionHeader !== undefined && !mcpHTTPSessions.get(sessionHeader))
      return json(res, 404, { error: "Unknown MCP session" });
    if (!message || Array.isArray(message) || message.jsonrpc !== "2.0")
      return json(res, 400, { error: "Invalid JSON-RPC request" });
    let sessionId = sessionHeader;
    if (message.method === "initialize" && message.id !== undefined) {
      if (sessionId !== undefined)
        return json(res, 400, { error: "Session already initialized" });
      sessionId = mcpHTTPSessions.create(message.id);
      res.setHeader("Mcp-Session-Id", sessionId);
    }
    if (
      message.method === "notifications/cancelled" &&
      message.id === undefined
    ) {
      if (sessionId !== undefined)
        mcpHTTPSessions.cancel(sessionId, message.params?.requestId);
      res.writeHead(202);
      res.end();
      return;
    }

    return {
      sessionId,
      message,
      id: message.id,
      params: message.params,
      isCall: message.method === "tools/call",
    };
  },
  dispatch: (operations, request, context) =>
    dispatchLegacy(operations, request.message, context),
  respond(json, res, result, request, changed) {
    return json(
      res,
      200,
      changed
        ? {
            jsonrpc: "2.0",
            id: request.id,
            error: {
              code: -32000,
              message:
                "MCP authorization changed; inspect authorized history for operation outcome",
            },
          }
        : { jsonrpc: "2.0", ...result },
    );
  },
};
export const createApp = (options) => open({ ...options, agentAccess: legacy });
