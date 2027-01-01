import { lazy } from "../lazy.mjs";
import { assertDatabaseBindingRequirements } from "../../database-sessions.mjs";

const loadRemoteDatabase = lazy(() => import("../../remote-database.mjs"));
const loadPostgresWrite = lazy(() => import("../../postgres-write.mjs"));
const loadMySQLWrite = lazy(() => import("../../mysql-write.mjs"));
const loadRedis = lazy(() => import("../../redis.mjs"));
const loadDatabase = lazy(() => import("../../database.mjs"));

export async function handleMcpDatabaseConnections({
  req,
  res,
  project,
  requestDatabaseEpoch,
  mcpDatabaseGrants,
  body,
  json,
}) {
  const epoch = requestDatabaseEpoch;
  mcpDatabaseGrants.assertProject(project.id, epoch);
  if (req.method === "GET")
    return json(res, 200, mcpDatabaseGrants.list(project.id, epoch));
  if (req.method === "POST")
    return json(
      res,
      200,
      mcpDatabaseGrants.register(project, await body(req), epoch),
    );
  if (req.method === "DELETE") {
    mcpDatabaseGrants.revoke(project.id, (await body(req)).id, epoch);
    return json(res, 200, { revoked: true });
  }
  return json(res, 405, { error: "Method not allowed" });
}

export async function handleDatabaseConnections({
  req,
  res,
  project,
  databaseSessions,
  body,
  json,
}) {
  if (req.method === "GET")
    return json(res, 200, databaseSessions.list(project.id));
  if (req.method === "POST") {
    const config = await body(req);
    if (config.bindingId !== undefined) {
      const source = project.settings?.apipostDatabases?.find(
        (item) => item.id === config.bindingId,
      );
      assertDatabaseBindingRequirements(source, config);
    }
    return json(res, 200, databaseSessions.register(project.id, config));
  }
  if (req.method === "DELETE") {
    databaseSessions.revoke(project.id, (await body(req)).id);
    return json(res, 200, { revoked: true });
  }
  return json(res, 404, { error: "API not found" });
}

export async function handleDatabaseTest({ req, res, body, json }) {
  const config = await body(req);
  const controller = new AbortController();
  const cancel = () => {
    if (!res.writableFinished) controller.abort();
  };
  res.once("close", cancel);
  if (res.destroyed) return;
  try {
    const { testRemoteDatabase } = await loadRemoteDatabase();
    const result = await testRemoteDatabase(config, controller.signal);
    if (!res.destroyed) return json(res, 200, result);
  } finally {
    res.off("close", cancel);
  }
  return;
}

export async function handleDatabase({ req, res, body, json }) {
  const b = await body(req);
  if (b.allowWrite !== undefined && typeof b.allowWrite !== "boolean")
    throw Error("写入标识必须为布尔值");
  if ((!b.type || b.type === "sqlite") && b.ssh !== undefined)
    throw Error("SQLite暂不支持SSH；已拒绝本地执行");
  if (b.allowWrite === true) {
    if (b.type === "postgres")
      return json(
        res,
        200,
        await (await loadPostgresWrite()).mutatePostgres(b),
      );
    if (b.type === "mysql")
      return json(res, 200, await (await loadMySQLWrite()).mutateMySQL(b));
    if (b.type === "redis")
      return json(res, 200, await (await loadRedis()).mutateRedis(b));
    if (b.type && b.type !== "sqlite")
      throw Error("显式写入目前仅支持 SQLite / PostgreSQL / MySQL / Redis SET");
    return json(
      res,
      200,
      await (
        await loadDatabase()
      ).mutateSQLiteBounded(b.filename, b.sql, b.parameters || []),
    );
  }

  // Only the read branch is disconnect-cancellable. Explicit writes
  // retain their acknowledged/uncertain outcome contract.
  const controller = new AbortController();
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  res.once("close", disconnected);
  if (res.destroyed) disconnected();
  try {
    const result =
      b.type && b.type !== "sqlite"
        ? await (
            await loadRemoteDatabase()
          ).queryRemoteDatabase(b, { signal: controller.signal })
        : await (
            await loadDatabase()
          ).querySQLiteBounded(b.filename, b.sql, b.parameters || [], {
            signal: controller.signal,
          });
    if (!res.destroyed) return json(res, 200, result);
    return;
  } finally {
    res.removeListener("close", disconnected);
  }
}

export async function handleDatabaseDictionary({
  req,
  res,
  project,
  loadParameterDictionary,
  databaseSessions,
  body,
  json,
}) {
  const data = await body(req);
  const controller = new AbortController();
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  res.once("close", disconnected);
  try {
    if (res.destroyed) return;
    const { mysqlDictionaryMetadata, previewParameterImport } =
      await loadParameterDictionary();
    const metadata = await mysqlDictionaryMetadata(
      databaseSessions,
      project.id,
      data,
      controller.signal,
    );
    if (!res.destroyed)
      json(
        res,
        200,
        data.table === undefined
          ? metadata
          : previewParameterImport(
              metadata,
              project.parameterDictionary || [],
              data.naming,
            ),
      );
    return;
  } finally {
    res.removeListener("close", disconnected);
  }
}
