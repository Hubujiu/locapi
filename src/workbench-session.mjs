import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readWorkbenchPort } from "./data-root-files.mjs";
import { loadMCPConfig } from "./mcp-config-store.mjs";
import { listenForWorkbench } from "./workbench-listener.mjs";

// Reserve the final loopback address before starting NSH. Keep the listener
// open through the hand-off, so no other process can take the chosen port.
// Early requests wait for exactly the same authorization and routing as later
// requests. They cannot change settings or projects during initialization.
export async function reserveWorkbenchSession(root, port, rememberPort) {
  const [persistedMCP, previousWorkbenchPort] = await Promise.all([
    loadMCPConfig(root),
    rememberPort && port === 0 ? readWorkbenchPort(root) : 0,
  ]);
  const preferred = port || persistedMCP?.port || previousWorkbenchPort;
  const server = createServer();
  const pending = new Set();
  function hold(req, res) {
    if (pending.size >= 32) {
      res.writeHead(503, { Connection: "close" });
      res.end();
      return;
    }
    const drop = () => pending.delete(dispatch);
    function dispatch(handle) {
      res.off("close", drop);
      if (!res.destroyed) void handle(req, res);
    }
    pending.add(dispatch);
    res.once("close", drop);
  }
  server.on("request", hold);
  let rebound = false;
  try {
    await listenForWorkbench(server, preferred);
  } catch (error) {
    if (error.code !== "EADDRINUSE" || port !== 0 || !preferred) throw error;
    await listenForWorkbench(server, 0);
    rebound = true;
  }

  const token = randomBytes(32).toString("hex");
  return {
    server,
    token,
    persistedMCP,
    previousWorkbenchPort,
    rebound,
    launchUrl: "http://127.0.0.1:" + server.address().port + "/#token=" + token,
    activate(handle) {
      server.off("request", hold);
      server.on("request", handle);
      for (const send of pending) send(handle);
      pending.clear();
    },
    async discard() {
      if (!server.listening) return;
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    },
  };
}
