import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { commands, cliConfigFile } from "./cli-commands.mjs";
import { loadMCPConfig, saveMCPConfig } from "./mcp-config-store.mjs";

export function createCLIAccess() {
  // Consecutive invocations share the current grant's live protocol sessions.
  // A policy change disposes their owner, including any pending previews.
  const launcher = fileURLToPath(
    new URL(
      process.platform === "win32"
        ? "../../bin/locapi.cmd"
        : "../../bin/locapi",
      import.meta.url,
    ),
  );
  const binDirectory = existsSync(launcher)
    ? path.dirname(launcher)
    : undefined;
  let sessionId;
  return {
    source: "cli",
    path: "/cli",
    database: "cli-database-connections",
    load: (root) => loadMCPConfig(root, cliConfigFile),
    save: (root, config) => saveMCPConfig(root, config, cliConfigFile),
    activities: () => [],
    details: () => ({ binDirectory }),
    async read({ req, res, body, json, valid, sessions }) {
      if (req.method === "GET") return { isCall: false };
      if (req.method !== "POST")
        return json(res, 405, { error: "Expected GET or POST" });
      const input = await body(req);
      if (!valid())
        return json(res, 403, { error: "CLI authorization changed" });
      if (
        typeof input?.command !== "string" ||
        !Object.hasOwn(commands, input.command) ||
        !input.args ||
        typeof input.args !== "object" ||
        Array.isArray(input.args) ||
        Object.keys(input).some((key) => key !== "command" && key !== "args")
      )
        return json(res, 400, { error: "Invalid CLI command or arguments" });
      if (!sessions.get(sessionId)) sessionId = sessions.create();
      return {
        isCall: true,
        command: input.command,
        id: randomUUID(),
        sessionId,
        transient: true,
        params: {
          name: "localapi_" + commands[input.command],
          arguments: input.args,
        },
      };
    },
    dispatch(operations, request, context, policy) {
      if (request.isCall)
        return operations.call(request.id, request.params, context);
      const available = new Map(operations.tools.map((t) => [t.name, t]));
      const catalog = [];
      for (const [command, name] of Object.entries(commands)) {
        const tool = available.get("localapi_" + name);
        if (tool)
          catalog.push({
            command,
            description: tool.description.replaceAll("MCP", "CLI"),
            inputSchema: tool.inputSchema,
          });
      }
      return {
        enabled: true,
        write: policy.write,
        execute: policy.execute,
        commands: catalog,
      };
    },
    respond(json, res, receipt, request, changed) {
      if (changed)
        return json(res, 403, {
          error: "CLI authorization changed. Inspect history before retrying.",
        });
      if (!request.isCall && receipt.commands) return json(res, 200, receipt);
      const result = receipt.result;
      const text = result?.content?.[0]?.text;
      if (typeof text !== "string")
        return json(res, 500, {
          error: "Missing CLI result. Inspect history before retrying.",
        });
      if (result.isError) {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          data = { error: text.replaceAll("MCP", "CLI") };
        }
        return json(res, 400, data);
      }
      // Data has already been scoped and serialized by the operation. Avoid
      // projecting arbitrary response bodies and exported documents a second time.
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(text);
    },
  };
}
