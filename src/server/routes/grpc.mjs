import { lazy } from "../lazy.mjs";
import { createHash } from "node:crypto";
import { normalizeGrpcDefinition, executeGrpc } from "../../grpc.mjs";
import { appendExecutionRecord } from "../../execution-evidence.mjs";

const loadGrpcReflection = lazy(() => import("../../grpc-reflection.mjs"));

export async function handleGrpcReflection({
  req,
  res,
  withGrpcTask,
  body,
  json,
}) {
  const { runId, ...input } = await body(req);
  const { reflectGrpc } = await loadGrpcReflection();
  return await withGrpcTask(runId, async (runId, signal) =>
    json(res, 200, { ...(await reflectGrpc(input, signal)), runId }),
  );
}

export async function handleGrpcDefinitions({
  req,
  res,
  project,
  store,
  body,
  json,
}) {
  const definitions = project.settings.grpcDefinitions || [];
  if (req.method === "GET") return json(res, 200, definitions);
  if (req.method === "POST") {
    const definition = normalizeGrpcDefinition(await body(req));
    const index = definitions.findIndex((item) => item.id === definition.id);
    const next = definitions.slice();
    if (index < 0) next.push(definition);
    else next[index] = definition;
    project.settings.grpcDefinitions = next;
    await store.save(project);
    return json(res, 200, {
      definition,
      projectRevision: project.revision,
    });
  }
  if (req.method === "DELETE") {
    const data = await body(req);
    if (!definitions.some((item) => item.id === data.id))
      throw Error("gRPC定义不存在");
    project.settings.grpcDefinitions = definitions.filter(
      (item) => item.id !== data.id,
    );
    await store.save(project);
    return json(res, 200, { deleted: true });
  }
  return json(res, 404, { error: "API not found" });
}

export async function handleGrpcIntents({
  req,
  res,
  project,
  parts,
  grpcCreationIntents,
  grpcOwnerOperations,
  body,
  json,
}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && parts.length === 6) {
    const receipt = grpcCreationIntents.read(project.id, parts[5], parts[4]);
    return json(
      res,
      200,
      receipt.session
        ? {
            ...receipt,
            session: grpcOwnerOperations.withReceipts(
              project.id,
              receipt.session,
            ),
          }
        : receipt,
    );
  }
  if (req.method !== "POST" || parts.length !== 4)
    throw Error("gRPC创建意图路径无效");
  const input = await body(req);
  if (!input || Object.keys(input).some((key) => key !== "definitionId"))
    throw Error("gRPC创建意图仅接受定义ID");
  const definition = (project.settings.grpcDefinitions || []).find(
    (item) => item.id === input.definitionId,
  );
  if (!definition) throw Error("gRPC定义不存在或不属于此项目");
  return json(res, 200, grpcCreationIntents.acquire(project.id, definition));
}

export async function handleGrpcSessions({
  req,
  res,
  project,
  parts,
  grpcSessions,
  grpcCreationIntents,
  grpcOwnerOperations,
  body,
  json,
}) {
  res.setHeader("Cache-Control", "no-store");
  const sessionId = parts[4],
    operation = parts[5];
  if (parts.length > 6) throw Error("gRPC会话路径无效");
  if (sessionId && req.method === "GET" && !operation)
    return json(res, 200, grpcOwnerOperations.snapshot(project.id, sessionId));
  if (req.method !== "POST") throw Error("gRPC会话操作无效");
  const input = await body(req);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("gRPC会话参数必须为对象");
  if (!sessionId) {
    if (
      Object.keys(input).some(
        (key) =>
          ![
            "definitionId",
            "message",
            "metadata",
            "tls",
            "creationIntent",
          ].includes(key),
      )
    )
      throw Error("gRPC会话仅接受已保存定义及临时消息/凭据");
    const definition = (project.settings.grpcDefinitions || []).find(
      (item) => item.id === input.definitionId,
    );
    if (!definition) throw Error("gRPC定义不存在或不属于此项目");
    const options = Object.fromEntries(
      ["message", "metadata", "tls"]
        .filter((key) => Object.hasOwn(input, key))
        .map((key) => [key, input[key]]),
    );
    const opened = input.creationIntent
      ? grpcCreationIntents.start(
          project.id,
          definition,
          options,
          input.creationIntent,
        )
      : grpcSessions.start(project.id, definition, options);
    return json(res, 200, grpcOwnerOperations.withReceipts(project.id, opened));
  }
  // Check ownership even for an invalid operation; IDs never cross projects.
  grpcSessions.get(project.id, sessionId);
  if (operation === "send") {
    if (
      Object.keys(input).some(
        (key) => !["message", "ownerOperation"].includes(key),
      ) ||
      !Object.hasOwn(input, "message")
    )
      throw Error("gRPC会话send须且仅须message");
    return json(
      res,
      200,
      input.ownerOperation
        ? grpcOwnerOperations.execute(
            project.id,
            sessionId,
            "send",
            input.message,
            input.ownerOperation,
          )
        : grpcOwnerOperations.withReceipts(
            project.id,
            grpcSessions.send(project.id, sessionId, input.message),
          ),
    );
  }
  if (
    operation === "half-close" &&
    input.ownerOperation &&
    Object.keys(input).length === 1
  )
    return json(
      res,
      200,
      grpcOwnerOperations.execute(
        project.id,
        sessionId,
        "half-close",
        undefined,
        input.ownerOperation,
      ),
    );
  if (Object.keys(input).length) throw Error("gRPC会话终止操作不接受额外字段");
  const result =
    operation === "half-close"
      ? grpcSessions.halfClose(project.id, sessionId)
      : operation === "cancel"
        ? await grpcSessions.cancel(project.id, sessionId)
        : operation === "reconcile"
          ? await grpcSessions.reconcile(project.id, sessionId)
          : null;
  if (!result) throw Error("未知gRPC会话操作");
  return json(res, 200, grpcOwnerOperations.withReceipts(project.id, result));
}

export async function handleGrpcRun({
  req,
  res,
  project,
  action,
  parts,
  store,
  withGrpcTask,
  body,
  json,
}) {
  const data = await body(req);
  const draftCall = action === "grpc-draft-run";
  if (
    parts.length !== 4 ||
    Object.keys(data).some(
      (key) =>
        ![
          draftCall ? "draft" : "definitionId",
          "service",
          "method",
          "timeoutMs",
          "messages",
          "metadata",
          "tls",
          "runId",
        ].includes(key),
    )
  )
    throw Error("gRPC执行字段无效，地址及proto须通过定义保存");
  const source = draftCall
    ? data.draft
    : (project.settings.grpcDefinitions || []).find(
        (item) => item.id === data.definitionId,
      );
  if (!source) throw Error("gRPC定义不存在");
  const definition = normalizeGrpcDefinition({
    ...source,
    ...Object.fromEntries(
      ["service", "method", "timeoutMs"]
        .filter((key) => data[key] !== undefined)
        .map((key) => [key, data[key]]),
    ),
  });
  return await withGrpcTask(data.runId, async (runId, signal) => {
    const request = Object.fromEntries(
      [
        "target",
        "proto",
        "files",
        "protoName",
        "schema",
        "service",
        "method",
        "timeoutMs",
        "requiredMetadata",
      ]
        .filter((key) => definition[key] !== undefined)
        .map((key) => [key, definition[key]]),
    );
    const result = await executeGrpc(
      {
        ...request,
        ...Object.fromEntries(
          ["messages", "metadata", "tls"]
            .filter((key) => data[key] !== undefined)
            .map((key) => [key, data[key]]),
        ),
      },
      signal,
    );
    const record = {
      id: result.id,
      runId,
      type: "grpc",
      createdAt: new Date().toISOString(),
      definition,
      definitionHash: createHash("sha256")
        .update(JSON.stringify(definition))
        .digest("hex"),
      requestMessages: structuredClone(data.messages ?? [{}]),
      result: { ...result, metadata: [], trailers: [] },
      status:
        result.status.code === 0
          ? "passed"
          : result.status.code === 1
            ? "cancelled"
            : "failed",
    };
    const receipt = await appendExecutionRecord(
      store,
      project.id,
      "protocolRuns",
      record,
    );
    return json(res, 200, {
      ...result,
      runId,
      ...receipt,
    });
  });
}
