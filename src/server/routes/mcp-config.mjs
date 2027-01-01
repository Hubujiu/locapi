import { randomBytes } from "node:crypto";
import { readMCPActivities } from "../../mcp-activity.mjs";
import { immediateMCPReduction } from "../../mcp-config-publication.mjs";

// Read live state after each await. Revocation may replace the policy while a request is pending.
export async function handleMcpConfig({
  req,
  res,
  base,
  body,
  json,
  store,
  server,
  mcpState,
  mcpActivities,
  mcpPublication,
  mcpDatabaseGrants,
  mcpHTTPSessions,
  persistMCP,
}) {
  if (req.method === "POST") {
    const generation = mcpPublication.captureRevocation();
    const config = await body(req);
    mcpPublication.assertRevocation(generation);
    const reduction = immediateMCPReduction(mcpState.policy, config);
    if (reduction) {
      mcpState.policy = reduction;
      mcpState.sessionProjects = [];
      mcpDatabaseGrants.invalidate();
      mcpHTTPSessions.advance({ dropSessions: !mcpState.policy.enabled });
      if (!mcpState.policy.enabled) mcpState.token = "";
      const reducedGeneration = mcpPublication.advanceRevocation();
      await mcpHTTPSessions.drain();
      mcpState.warning =
        "当前进程已限制MCP权限，持久化尚未确认；重启可能恢复旧授权。";
      try {
        await mcpPublication.run(async () => {
          mcpPublication.assertRevocation(reducedGeneration);
          await persistMCP({
            ...mcpState.policy,
            projects: [...mcpState.policy.projects],
            token: mcpState.token,
            port: server.address().port,
          });
          mcpPublication.assertRevocation(reducedGeneration);
          mcpState.warning = "";
        });
      } catch (error) {
        throw Error(
          "当前进程已限制MCP权限，但持久化未确认；重启可能恢复旧授权。" +
            error.message,
        );
      }
    } else
      await mcpPublication.run(async () => {
        mcpPublication.assertRevocation(generation);
        if (!Array.isArray(config.projects)) throw Error("项目授权列表无效");
        const existing = new Set(
          (await store.list())
            .filter((project) => !project.archived && !project.error)
            .map((project) => project.id),
        );
        if (config.projects.some((id) => !existing.has(id)))
          throw Error("不能授权不存在、已归档或不可读取的项目");
        mcpPublication.assertRevocation(generation);
        const next = {
          enabled: config.enabled === true,
          remember: config.remember === true,
          projects: config.projects,
          write: config.write === true,
          execute: config.write === true && config.execute === true,
        };
        const nextToken = next.enabled
          ? !mcpState.token || config.rotate === true
            ? randomBytes(32).toString("hex")
            : mcpState.token
          : "";
        await persistMCP({
          ...next,
          token: nextToken,
          port: server.address().port,
        });
        mcpPublication.assertRevocation(generation);
        mcpDatabaseGrants.invalidate();
        mcpHTTPSessions.advance({
          dropSessions: !next.enabled || nextToken !== mcpState.token,
        });
        mcpState.policy = next;
        mcpState.sessionProjects = [];
        mcpState.token = nextToken;
        mcpState.warning = "";
        await mcpHTTPSessions.drain();
      });
  } else if (req.method !== "GET")
    return json(res, 405, { error: "Method not allowed" });
  return json(res, 200, {
    ...mcpState.policy,
    endpoint: base + "/mcp",
    dataRoot: store.root,
    warning: mcpState.warning,
    databaseGrantEpoch: mcpDatabaseGrants.capture(),
    token: mcpState.token,
    lastActivity: mcpState.lastActivity,
    activities: [
      ...mcpActivities.values(),
      ...(await readMCPActivities(store.root)),
    ],
  });
}
