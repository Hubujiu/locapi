export async function handleDatabaseCapabilities({ req, res, u, json }) {
  res.setHeader("Cache-Control", "no-store");
  if (u.pathname !== "/api/database-capabilities" || u.search)
    return json(res, 400, { error: "能力查询路径无效" });
  if (req.method !== "GET")
    return json(res, 405, { error: "Method not allowed" });
  const [{ sqlServerPreviewEnabled }, { enterpriseCapabilities }] =
    await Promise.all([
      import("../../sqlserver-provider.mjs"),
      import("../../enterprise-database.mjs"),
    ]);
  return json(res, 200, {
    sqlserverReadOnlyPreview: sqlServerPreviewEnabled(),
    ...enterpriseCapabilities(),
  });
}

export async function handleNativeWrite({
  req,
  res,
  parts,
  u,
  nativeWriteOwner,
  claimRun,
  controllers,
  body,
  json,
}) {
  // This dispatch deliberately precedes store.get: owned terminal
  // receipts remain readable after archive or a storage failure.
  if (req.method !== "POST" || parts.length !== 5 || u.search)
    return json(res, 405, {
      error: "Native write owner route requires POST body",
    });
  const action = parts[4],
    data = await body(req);
  if (!["prepare", "authorize", "execute", "revoke", "status"].includes(action))
    return json(res, 404, {
      error: "Native write operation not found",
    });
  if (action !== "execute")
    return json(res, 200, await nativeWriteOwner[action](parts[2], data));
  const { controller, runId } = claimRun();
  const disconnected = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once("close", disconnected);
  if (res.destroyed || req.aborted) disconnected();
  try {
    return json(
      res,
      200,
      await nativeWriteOwner.execute(parts[2], data, {
        signal: controller.signal,
      }),
    );
  } finally {
    res.removeListener("close", disconnected);
    controllers.delete(runId);
  }
}
