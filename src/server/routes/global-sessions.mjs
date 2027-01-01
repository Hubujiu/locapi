export async function handleSessionIntent({
  req,
  res,
  u,
  parts,
  protocolIntents,
  body,
  json,
}) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const id = parts[2];
    if (
      u.search ||
      u.pathname !==
        `/api/protocol-session-intents/${id}${parts[3] === "stop" ? "/stop" : ""}`
    )
      return json(res, 400, { error: "连接意图路径无效" });
    if (parts.length === 3 && req.method === "GET")
      return json(res, 200, protocolIntents.read(id));
    if (
      req.method !== "POST" ||
      !(parts.length === 3 || (parts.length === 4 && parts[3] === "stop"))
    )
      return json(res, 400, { error: "连接意图操作无效" });
    const input = await body(req);
    return json(
      res,
      200,
      parts[3] === "stop"
        ? protocolIntents.stop(id, input.instanceId)
        : protocolIntents.start(id, input.instanceId, input.definition),
    );
  } catch (error) {
    return json(res, error.intentStatus || 400, {
      error: error.message,
      retry_safe: false,
    });
  }
}

export async function handleGlobalStart({
  req,
  res,
  protocolSessions,
  body,
  json,
}) {
  const input = await body(req);
  if (
    input.projectId !== undefined ||
    input.templateMode !== undefined ||
    input.environmentId !== undefined
  )
    throw Error("项目会话请使用项目专属入口");
  return json(res, 200, protocolSessions.start(input));
}

export async function handleGlobalSession({
  req,
  res,
  parts,
  protocolSessions,
  protocolIntents,
  body,
  json,
}) {
  if (protocolSessions.get(parts[2]).projectId)
    throw Error("项目会话不能通过全局入口访问");
  if (req.method === "GET")
    return json(res, 200, protocolSessions.snapshot(parts[2]));
  const data = await body(req);
  if (parts[3] === "send") {
    res.setHeader("Cache-Control", "no-store");
    try {
      return json(
        res,
        200,
        data.operationId !== undefined ||
          data.intentId !== undefined ||
          data.instanceId !== undefined
          ? protocolIntents.send(
              data.intentId,
              data.instanceId,
              parts[2],
              data.operationId,
              data.message,
            )
          : protocolSessions.send(parts[2], data.message),
      );
    } catch (error) {
      return json(res, error.intentStatus || 400, {
        error: error.message,
        retry_safe: false,
      });
    }
  }
  if (parts[3] === "stop") {
    protocolSessions.stop(parts[2]);
    return json(res, 200, protocolSessions.snapshot(parts[2]));
  }
  return json(res, 404, { error: "API not found" });
}
