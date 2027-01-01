import { lazy } from "../lazy.mjs";
import { prepareWireExecution, makeWireRecord } from "../../wire-evidence.mjs";
import { normalizeProtocolScripts } from "../../wire-script-context.mjs";
import {
  recordSaveSuccess,
  recordSaveFailure,
} from "../../execution-evidence.mjs";

const loadWireTabScripts = lazy(() => import("../../wire-tab-scripts.mjs"));
const loadProtocols = lazy(() => import("../../protocols.mjs"));

export async function handleProtocolSessions({
  req,
  res,
  parts,
  u,
  project,
  protocolSessions,
  saveWireSession,
  body,
  json,
}) {
  const sessionId = parts[4],
    operation = parts[5];
  if (!sessionId && req.method === "POST") {
    const input = await body(req);
    if (
      ["duration", "maxEvents", "maxMessages", "runId", "projectId"].some(
        (key) => input[key] !== undefined,
      )
    )
      throw Error("交互协议会话使用固定生命周期，不接受单次捕获选项");
    const prepared = prepareWireExecution(project, input),
      result = protocolSessions.start(prepared.request, {
        templateContext: prepared.templateContext,
        templateProvenance: prepared.templateProvenance,
        projectId: project.id,
        definition: prepared.definition,
      }),
      session = protocolSessions.get(result.id);
    return json(res, 200, {
      ...protocolSessions.snapshot(session.id),
      projectId: project.id,
      ...(session.receipt || { recordSaved: false }),
    });
  }
  const session = protocolSessions.get(sessionId);
  if (session.projectId !== project.id)
    throw Error("协议会话不存在或不属于此项目");
  // Only the live view of this project's session may expose response
  // cookies and script logs. History uses the separate finalSnapshot.
  const view = {
    includeResponseHeaders: u.searchParams.get("view") === "live",
  };
  if (req.method === "GET" && !operation)
    return json(res, 200, {
      ...protocolSessions.snapshot(sessionId, view),
      projectId: project.id,
      ...(session.receipt || { recordSaved: false }),
    });
  if (req.method !== "POST") throw Error("协议会话操作无效");
  const input = await body(req);
  if (operation === "send") {
    if (Object.keys(input).some((key) => key !== "message"))
      throw Error("协议会话发送字段无效");
    return json(res, 200, {
      ...protocolSessions.send(sessionId, input.message, view),
      projectId: project.id,
    });
  }
  if (operation === "stop") {
    if (Object.keys(input).length) throw Error("协议停止不接受额外字段");
    // A previous completed failure may retry storage, never transport.
    // Capture before stop: stop itself can synchronously start the first save.
    if (
      session.receipt &&
      !session.recordSaved &&
      !session.recordPending &&
      !protocolSessions.closing
    )
      session.recordPromise = null;
    protocolSessions.stop(sessionId);
    const receipt = await saveWireSession(session);
    return json(res, 200, {
      ...(view.includeResponseHeaders
        ? protocolSessions.snapshot(sessionId, view)
        : session.finalSnapshot),
      projectId: project.id,
      ...receipt,
    });
  }
  throw Error("未知协议会话操作");
}

export async function handleProtocolRuns({ res, project, u, json }) {
  const type = u.searchParams.get("type");
  if (type && !["tcp", "websocket", "sse", "grpc", "socketio"].includes(type))
    throw Error("未知协议记录类型");
  return json(
    res,
    200,
    (project.protocolRuns || []).filter(
      (record) => !type || record.type === type,
    ),
  );
}

export async function handleProtocol({
  req,
  res,
  project,
  store,
  claimRun,
  controllers,
  withWireSlot,
  body,
  json,
}) {
  const input = await body(req),
    prepared = prepareWireExecution(project, input);
  const scripts = normalizeProtocolScripts(input.protocolScripts);
  const { captureSSE, exchangeTCP, exchangeWebSocket } = await loadProtocols();
  const fn = {
    sse: captureSSE,
    tcp: exchangeTCP,
    websocket: exchangeWebSocket,
  }[prepared.definition.type];
  const { controller, runId } = claimRun(input.runId),
    startedAt = Date.now();
  let result, error;
  const scriptLogs = [];
  try {
    try {
      if (scripts?.before.trim()) {
        const { runWireTabScript } = await loadWireTabScripts();
        scriptLogs.push(
          ...(await runWireTabScript(
            scripts.before,
            prepared.request,
            "before",
            undefined,
            controller.signal,
          )),
        );
      }
      result = await withWireSlot(() =>
        fn(prepared.request, controller.signal),
      );
    } catch (failure) {
      error = failure;
    }
    if (result && !controller.signal.aborted && scripts?.after.trim()) {
      try {
        const { runWireTabScript } = await loadWireTabScripts();
        scriptLogs.push(
          ...(await runWireTabScript(
            scripts.after,
            prepared.request,
            "after",
            {
              status: "completed",
              durationMs: Date.now() - startedAt,
              result,
            },
            controller.signal,
          )),
        );
      } catch (failure) {
        scriptLogs.push({ level: "error", message: failure.message });
      }
    }
    let record, receipt;
    try {
      record = makeWireRecord(
        prepared,
        runId,
        startedAt,
        result,
        error,
        controller.signal.aborted,
      );
      await store.append(project.id, "protocolRuns", record);
      receipt = recordSaveSuccess(record.id);
    } catch (failure) {
      receipt = recordSaveFailure(project.id, record?.id ?? null, failure);
    }
    const display =
      prepared.definition.type === "tcp" &&
      input.tcpProcessing?.response?.length &&
      typeof result?.base64 === "string"
        ? await (
            await import("../../tcp-method-format.mjs")
          ).formatTCPResponse(result.base64, input.tcpProcessing.response)
        : {};
    return json(res, error ? 400 : 200, {
      ...(result || {}),
      ...display,
      ...(error ? { error: error.message } : {}),
      ...(scriptLogs.length ? { scriptLogs } : {}),
      runId,
      ...receipt,
    });
  } finally {
    controllers.delete(runId);
  }
}
