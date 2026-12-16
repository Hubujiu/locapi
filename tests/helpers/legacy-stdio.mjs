// Exercise historical stdio contracts only in regression tests.
import { createMCP } from "../../src/mcp.mjs";
import { MCPActivity } from "../../src/mcp-activity.mjs";
let context;
try {
  const { createMCPStdioContext } = await import(
    "../../src/mcp-stdio-bootstrap.mjs"
  );
  context = await createMCPStdioContext(
    process.argv.slice(2),
    process.env.LOCAL_API_DATA,
  );
  const { store, projects, write, execute } = context;
  const sessionProjects = [];
  const dispatch = createMCP({
    store,
    projects,
    sessionProjects,
    write,
    execute,
    websocketSessions: context.websocketSessions,
    tcpSessions: context.tcpSessions,
    grpcSessions: context.grpcSessions,
    grpcExecutor: context.grpcExecutor,
    databaseExecutor: context.databaseExecutor,
    databasePreflight: context.databasePreflight,
  });
  const { serveMCPStdio } = await import("../../src/mcp-stdio.mjs");
  await serveMCPStdio({
    input: process.stdin,
    output: process.stdout,
    registry: context.websocketRegistry,
    closeResources: () => context.close(),
    dispatch,
    activityFactory: (message) => {
      const args = message.params?.arguments || {};
      const projectId = args.projectId ?? args.project_id;
      if (
        !execute ||
        !write ||
        ![...projects, ...sessionProjects].includes(projectId)
      )
        return undefined;
      return new MCPActivity(store.root, {
        tool: message.params.name,
        projectId,
        planId: args.planId ?? args.flow_id,
      });
    },
  });
} catch {
  process.stderr.write(
    "MCP stdio startup/transport failed; no input or credentials echoed.\n",
  );
  process.exitCode = 1;
} finally {
  await context?.close();
}
