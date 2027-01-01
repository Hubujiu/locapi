import {
  normalizeSocketIODefinition,
  validateSocketIORecord,
} from "../../socketio.mjs";
import { protocolEvidenceHash } from "../../wire-evidence.mjs";
import {
  recordSaveSuccess,
  recordSaveFailure,
} from "../../execution-evidence.mjs";

async function finalizeSocketIOSession(store, projectId, session, snapshot) {
  session.finalRecord ??= {
    id: session.id,
    type: "socketio",
    createdAt: snapshot.createdAt,
    definition: structuredClone(snapshot.definition),
    result: structuredClone(snapshot),
    source: "manual",
    status:
      snapshot.state === "error" ||
      snapshot.events.some((x) =>
        ["ack-timeout", "disconnected"].includes(x.direction),
      )
        ? "failed"
        : snapshot.connected
          ? "passed"
          : "cancelled",
  };
  const record = session.finalRecord;
  validateSocketIORecord(record);
  const existing =
    (await store.get(projectId)).protocolRuns?.filter(
      (item) => item.id === record.id,
    ) || [];
  if (existing.length) {
    if (
      existing.length !== 1 ||
      protocolEvidenceHash(existing[0]) !== protocolEvidenceHash(record)
    )
      throw Error("Socket.IO记录ID冲突，不能覆盖已有证据");
    validateSocketIORecord(existing[0]);
    return record.id;
  }
  await store.append(projectId, "protocolRuns", record);
  return record.id;
}

export async function handleSocketDefinitions({
  req,
  res,
  project,
  store,
  body,
  json,
}) {
  const definitions = project.settings.socketioDefinitions || [];
  if (req.method === "GET") return json(res, 200, definitions);
  if (req.method === "POST") {
    const definition = normalizeSocketIODefinition(await body(req));
    const next = definitions.slice(),
      index = next.findIndex((x) => x.id === definition.id);
    if (index < 0) next.push(definition);
    else next[index] = definition;
    project.settings.socketioDefinitions = next;
    await store.save(project);
    return json(res, 200, {
      definition,
      projectRevision: project.revision,
    });
  }
  if (req.method === "DELETE") {
    const { id: definitionId } = await body(req);
    if (!definitions.some((x) => x.id === definitionId))
      throw Error("Socket.IO定义不存在");
    project.settings.socketioDefinitions = definitions.filter(
      (x) => x.id !== definitionId,
    );
    await store.save(project);
    return json(res, 200, { deleted: true });
  }
  return json(res, 404, { error: "API not found" });
}

export async function handleSocketIntents({
  req,
  res,
  project,
  parts,
  socketioCreationIntents,
  body,
  json,
}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && parts.length === 6)
    return json(
      res,
      200,
      socketioCreationIntents.read(project.id, parts[5], parts[4]),
    );
  if (req.method !== "POST" || parts.length !== 4)
    throw Error("Socket.IO 创建意图路径无效");
  const data = await body(req);
  if (Object.keys(data).length !== 1)
    throw Error("创建意图须提供定义 ID 或当前草稿");
  const definition = data.draft
    ? normalizeSocketIODefinition(data.draft)
    : project.settings.socketioDefinitions?.find(
        (d) => d.id === data.definitionId,
      );
  if (!definition) throw Error("Socket.IO 定义不存在");
  return json(
    res,
    200,
    socketioCreationIntents.acquire(project.id, definition),
  );
}

export async function handleSocketSessions({
  req,
  res,
  project,
  parts,
  socketioSessions,
  socketioCreationIntents,
  store,
  body,
  json,
}) {
  const sessionId = parts[4],
    operation = parts[5];
  if (req.method === "GET")
    return json(
      res,
      200,
      sessionId
        ? socketioSessions.ownerSnapshot(project.id, sessionId)
        : socketioSessions.list(project.id, { owner: true }),
    );
  if (req.method === "POST") {
    const data = await body(req);
    if (!sessionId) {
      if (
        Object.keys(data).some(
          (k) =>
            ![
              "definitionId",
              "draft",
              "creationIntent",
              "auth",
              "query",
              "headers",
              "tls",
              "connectTimeoutMs",
              "transport",
            ].includes(k),
        )
      )
        throw Error("Socket.IO连接字段无效，目标须通过定义保存");
      if (
        data.draft !== undefined &&
        (data.definitionId !== undefined || !data.creationIntent)
      )
        throw Error("Socket.IO 草稿连接须使用创建意图");
      const definition = data.draft
        ? normalizeSocketIODefinition(data.draft)
        : (project.settings.socketioDefinitions || []).find(
            (x) => x.id === data.definitionId,
          );
      if (!definition) throw Error("Socket.IO定义不存在");
      const { definitionId, draft, creationIntent, ...input } = data;
      return json(
        res,
        200,
        creationIntent === undefined
          ? socketioSessions.start(project.id, { ...definition, ...input })
          : socketioCreationIntents.start(
              project.id,
              definition,
              input,
              creationIntent,
            ),
      );
    }
    if (operation === "send")
      return json(
        res,
        200,
        await socketioSessions.sendFromOwner(project.id, sessionId, data),
      );
    if (operation === "ack")
      return json(
        res,
        200,
        socketioSessions.acknowledge(project.id, sessionId, data),
      );
    if (operation === "watch") {
      if (Object.keys(data).some((k) => k !== "events"))
        throw Error("Socket.IO监听字段无效");
      return json(
        res,
        200,
        socketioSessions.watch(project.id, sessionId, data.events),
      );
    }
    if (operation === "stop") {
      if (Object.keys(data).length) throw Error("Socket.IO停止不接受额外字段");
      const session = socketioSessions.get(project.id, sessionId);
      socketioSessions.stop(project.id, sessionId);
      session.finalSnapshot ??= socketioSessions.snapshot(
        project.id,
        sessionId,
      );
      const result = session.finalSnapshot;
      if (session.recordSaved)
        return json(res, 200, {
          ...result,
          ...recordSaveSuccess(sessionId),
        });
      const pending = (session.recordPromise ??= (async () => {
        try {
          await finalizeSocketIOSession(store, project.id, session, result);
          session.recordSaved = true;
          return {
            ...result,
            ...recordSaveSuccess(sessionId),
          };
        } catch (error) {
          return {
            ...result,
            ...recordSaveFailure(project.id, sessionId, error),
          };
        }
      })());
      const recorded = await pending;
      if (!session.recordSaved && session.recordPromise === pending)
        session.recordPromise = null;
      return json(res, 200, recorded);
    }
  }
  return json(res, 404, { error: "API not found" });
}
