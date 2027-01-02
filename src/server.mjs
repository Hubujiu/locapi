import {
  sampleEndpoint,
  executeEndpoint,
} from "./shared/project-api-contract.js";
import {
  handleDatabaseCapabilities,
  handleNativeWrite,
} from "./server/routes/database-owner.mjs";
import {
  handleSessionIntent,
  handleGlobalStart,
  handleGlobalSession,
} from "./server/routes/global-sessions.mjs";
import { executeGrpc } from "./grpc.mjs";
import {
  handleListProjects,
  handleCreateProject,
  handleRestoreProject,
  handleBootstrapProject,
} from "./server/routes/projects.mjs";
import { prepareProjectUpdate } from "./server/project-update.mjs";
import { syncProjectDocumentVersions } from "./document-versions.mjs";
import { lazy } from "./server/lazy.mjs";
import {
  captureManualResponseBytes,
  decodeResponseText,
} from "./http-response-encoding.mjs";
import { checkedProductVersion } from "./shared/product-version.js";
import { cornerRadius } from "./shared/workbench-geometry.js";
import { saveWorkbenchPort } from "./data-root-files.mjs";
import { reserveWorkbenchSession } from "./workbench-session.mjs";
import {
  handleRecentDefinitions,
  handleLoadReports,
} from "./server/routes/project-queries.mjs";
import {
  handleErrorCodesPreview,
  handleDictionaryPreview,
  handleMockPreview,
  handleDynamicPreview,
  handleFunctionPreview,
} from "./server/routes/previews.mjs";
import {
  handleScopedExport,
  handleProjectExport,
} from "./server/routes/project-export.mjs";
import {
  handleCurlDraft,
  handleRequestCode,
} from "./server/routes/request-code.mjs";
import {
  handleDeleteSentHistory,
  handleDefinitionHistory,
  handleImportedRuns,
} from "./server/routes/history.mjs";
import { handleDocumentVersions } from "./server/routes/document-versions.mjs";
import {
  handleDebugVariables,
  handleClearSession,
  handleEnvironmentOperation,
  handleCookies,
} from "./server/routes/project-environments.mjs";
import {
  handleImportUrl,
  handleManualImport,
} from "./server/routes/manual-import.mjs";
import {
  handleAutoImports,
  handleImportSession,
  handleImportRun,
  handleProjectImport,
} from "./server/routes/project-import.mjs";
import {
  handleDirectoryClipboard,
  handleResourceChange,
} from "./server/routes/project-resources.mjs";
import { handleCaseReports, handleSaveCase } from "./server/routes/cases.mjs";
import { handleValidatePlan, handleSavePlan } from "./server/routes/plans.mjs";
import { handleExecute } from "./server/routes/execute.mjs";
import { handleRunPlan } from "./server/routes/run-plan.mjs";
import { handleStagedLoad, handleLoad } from "./server/routes/load.mjs";
import { handleGraphQLSchema } from "./server/routes/graphql.mjs";
import {
  handleGrpcReflection,
  handleGrpcDefinitions,
  handleGrpcIntents,
  handleGrpcSessions,
  handleGrpcRun,
} from "./server/routes/grpc.mjs";
import {
  handleSocketDefinitions,
  handleSocketIntents,
  handleSocketSessions,
} from "./server/routes/socketio.mjs";
import {
  handleProtocolSessions,
  handleProtocolRuns,
  handleProtocol,
} from "./server/routes/protocols.mjs";
import {
  handleMcpDatabaseConnections,
  handleDatabaseConnections,
  handleDatabaseTest,
  handleDatabase,
  handleDatabaseDictionary,
} from "./server/routes/database.mjs";
import { handleSample } from "./server/routes/sample.mjs";
import {
  handleGrpcRequestExample,
  handleGrpcSchema,
} from "./server/routes/grpc-schema.mjs";
import { GrpcOwnerOperations } from "./grpc-owner-operations.mjs";
import { SessionCreationIntents } from "./grpc-creation-intents.mjs";

import { ProtocolSessionIntents } from "./protocol-session-intents.mjs";
import { projectOwnerResponse } from "./project-owner-projection.mjs";
import { nativeOAuth2GrantInput } from "./native-oauth2-grant.mjs";
import {
  ActiveProjectImports,
  normalizeAutoImports,
} from "./active-project-import.mjs";
import { MCPDatabaseGrants } from "./mcp-database-grants.mjs";

import {
  resolveNativeMockRoute,
  resolveWorkbenchMockRoute,
} from "./native-mock-route.mjs";
import { allowMockAddress } from "./mock-config.mjs";

import { sqliteProcessFailureDetails } from "./sqlite-process-diagnostics.mjs";
import { GrpcSessions } from "./grpc-sessions.mjs";
import { GrpcSlots } from "./grpc-slots.mjs";
import { installNodeShutdown } from "./host-shutdown.mjs";
import { createNativeWriteOwner } from "./native-write-owner.mjs";
import {
  createNativeWriteExecution,
  finishNativeWrite,
} from "./native-write-execution.mjs";
import { appendExecutionRecord } from "./execution-evidence.mjs";

import { createOwnerProjectPutOutcome } from "./owner-project-put-outcome.mjs";
import { publicProjectCommitOutcome } from "./project-commit-outcome.mjs";
import { MCPHTTPSessions } from "./mcp-http-sessions.mjs";
import { createWireSessionRecorder } from "./wire-session-evidence.mjs";
import { MCPGrpcSessions } from "./mcp-grpc-sessions.mjs";
import { MCPWebSocketSessions } from "./mcp-websocket-sessions.mjs";
import { SocketIOSessions } from "./socketio.mjs";
import { DatabaseSessions } from "./database-sessions.mjs";
import { OAuth1Manager } from "./oauth1-flow.mjs";
import { projectCookieSession } from "./cookie-jar.mjs";
import { handleMcpConfig } from "./server/routes/mcp-config.mjs";
import { scopedExecution } from "./variable-scopes.mjs";
import { MCPConfigPublication } from "./mcp-config-publication.mjs";
import { saveMCPConfig } from "./mcp-config-store.mjs";
import { selectMockResponse } from "./mock.mjs";
import { resolveServiceRequest } from "./environments.mjs";
import { OAuthManager } from "./oauth.mjs";
import { ProtocolSessions } from "./protocol-sessions.mjs";
import { documentShareRoute } from "./shared/document-share-model.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recentSummary } from "./request-records.mjs";
import { randomBytes, randomUUID as id } from "node:crypto";
import {
  WorkbenchNetworkSettings,
  applyWorkbenchNetwork,
} from "./workbench-network-settings.mjs";
import { Store } from "./runtime.mjs";
import { executeRequest } from "./http-transport.mjs";
import { readerFonts, readerFontStyles } from "./shared/reader-fonts.js";

const loadCore = lazy(() => import("./core.mjs"));
const loadMcp = lazy(() => import("./mcp.mjs"));
const loadLivePlanMaterialize = lazy(
  () => import("./live-plan-materialize.mjs"),
);
const loadProjectArchiveGrants = lazy(
  () => import("./project-archive-grants.mjs"),
);
const loadWirePlan = lazy(() => import("./wire-plan.mjs"));
const loadSocketIOPlan = lazy(() => import("./socketio-plan.mjs"));
const loadGrpcRequestExample = lazy(() => import("./grpc-request-example.mjs"));
const loadParameterDictionary = lazy(
  () => import("./parameter-dictionary.mjs"),
);
const loadWorkbenchUpdates = lazy(() => import("./workbench-updates.mjs"));
const readerFontFiles = new Map(
  readerFonts.map(([name]) => [
    `/fonts/${name}.woff2`,
    new URL(`../desktop/native-ui/fonts/${name}.woff2`, import.meta.url),
  ]),
);
const shareReaderAssets = new Map([
  [
    "/document-share-reader.css",
    [
      "text/css",
      new URL("./share-reader/document-share-reader.css", import.meta.url),
      Buffer.from(
        `${readerFontStyles}\n:root { --workbench-corner-radius: ${cornerRadius}px; }\n`,
      ),
    ],
  ],
  [
    "/document-share-reader.js",
    [
      "text/javascript",
      new URL("./share-reader/document-share-reader.js", import.meta.url),
    ],
  ],
]);
async function runtimePackageVersion() {
  try {
    const manifest = new URL("../package.json", import.meta.url);
    return checkedProductVersion(
      JSON.parse(await readFile(manifest, "utf8")).version,
    );
  } catch {
    return "";
  }
}
export async function createApp({
  root = process.env.LOCAL_API_DATA || ".local-api",
  port = Number(process.env.PORT) || 4318,
  rememberPort = false,
  reservedSession,
  firstWorkspaceFrame,
  resolveSystemProxy,
  legacyEnvironmentProxy = false,
} = {}) {
  const networkSettings = new WorkbenchNetworkSettings(path.resolve(root), {
    legacyEnvironmentProxy,
  });
  const manualHttpRequest = (request, signal, options) =>
    executeRequest(request, signal, {
      ...options,
      captureTextPreviewBytes: captureManualResponseBytes,
      async configureTransport(normalized, target) {
        return applyWorkbenchNetwork(
          normalized,
          target,
          await networkSettings.read(),
          resolveSystemProxy,
        );
      },
    });
  const store = new Store(path.resolve(root));
  const [version] = await Promise.all([runtimePackageVersion(), store.init()]);
  const autoImports = new ActiveProjectImports({
    store,
    request: executeRequest,
  });
  // Keep the reader, export templates and UI translations out of startup.
  // Its grants and rate limits still belong to this one server instance.
  const getDocumentAccess = lazy(async () => {
    const { createDocumentShareAccess } = await import(
      "./document-share-access.mjs"
    );
    return createDocumentShareAccess(store);
  });
  const saveWireSession = createWireSessionRecorder(store);
  const protocolSessions = new ProtocolSessions({ onFinish: saveWireSession });
  const protocolIntents = new ProtocolSessionIntents(protocolSessions);

  const grpcSlots = new GrpcSlots();
  const grpcSessions = new GrpcSessions({ store, slots: grpcSlots });
  const grpcOwnerOperations = new GrpcOwnerOperations(grpcSessions);
  const grpcCreationIntents = new SessionCreationIntents(grpcSessions);
  const socketioSessions = new SocketIOSessions();
  const socketioCreationIntents = new SessionCreationIntents({
    start: (projectId, definition, input, observer) =>
      socketioSessions.start(projectId, { ...definition, ...input }, observer),
    snapshot: (projectId, id) => socketioSessions.ownerSnapshot(projectId, id),
  });
  const oauth = new OAuthManager();
  const oauth1 = new OAuth1Manager();
  const databaseSessions = new DatabaseSessions({
    resolveProject: (id) => store.get(id),
  });
  const mcpDatabaseGrants = new MCPDatabaseGrants(
    () => mcpState.policy,
    (id) => store.get(id),
  );
  const nativeWriteOwner = createNativeWriteOwner({
    store,
    databaseSessions,
    async runPrepared(handle, target, { signal }) {
      const capability = createNativeWriteExecution(handle, target, { signal });
      let single, scoped, failure;
      try {
        const frozen = handle.snapshot;
        const project = structuredClone(frozen.projectSnapshot);
        scoped = scopedExecution(
          store,
          project,
          frozen.environmentId,
          frozen.variables,
        );
        const { runPlan } = await loadCore();
        single = await runPlan(frozen.plan, frozen.variables, executeRequest, {
          ...scoped,
          nativeWrite: capability,
          signal,
          databaseQuery: (operation, querySignal) =>
            databaseSessions.query(
              handle.projectId,
              operation,
              querySignal,
              frozen.environmentId,
            ),
          cookieSession: projectCookieSession(
            store,
            project,
            frozen.environmentId,
          ),
          prepareRequest: (request) =>
            resolveServiceRequest(project, request, frozen.environmentId),
        });
      } catch {
        failure = "原生写入执行已停止；请核对写入凭据，不要自动重放";
      }
      // Independent of worker response, cancellation and persistence. Only this
      // already-owned mutation may drain; no additional execution occurs here.
      const writeReceipts = await finishNativeWrite(capability);
      const status = signal.aborted ? "cancelled" : single?.status || "failed";
      const result = single?.results?.[0];
      const saved = await appendExecutionRecord(
        store,
        handle.projectId,
        "history",
        {
          id: handle.runId,
          runId: handle.runId,
          createdAt: new Date().toISOString(),
          name: handle.snapshot.plan.name,
          ...(result || {}),
          status,
          source: "manual-native-write",
          writeReceipts,
          durationMs: single?.durationMs || 0,
          ...(failure ? { error: failure } : {}),
        },
      );
      return {
        ...(result?.response || {}),
        status,
        ...saved,
        writeReceipts,
        ...(failure ? { error: failure } : {}),
        variableWrites: scoped?.receipt() || [],
        assertions: result?.assertions || [],
        logs: result?.logs || [],
        databaseQueries: result?.databaseQueries || [],
      };
    },
  });
  const debugEnvironments = new Map();
  const mcpActivities = new Map();
  const mcpHTTPSessions = new MCPHTTPSessions();
  const mcpWebSocketSessions = new MCPWebSocketSessions({
    sessions: protocolSessions,
    store,
    owns: (owner) => mcpHTTPSessions.owns(owner),
  });
  const mcpGrpcSessions = new MCPGrpcSessions({
    sessions: grpcSessions,
    store,
    owns: (owner) => mcpHTTPSessions.owns(owner),
  });
  mcpHTTPSessions.onDispose = (owner, reason) =>
    Promise.all([
      mcpWebSocketSessions.dispose(owner, reason),
      mcpGrpcSessions.dispose(owner, reason),
    ]);
  const mcpState = {
    policy: { enabled: false, projects: [], write: false, execute: false },
    sessionProjects: [],
    token: "",
    lastActivity: null,
    warning: "",
  };
  const session =
    reservedSession ??
    (await reserveWorkbenchSession(path.resolve(root), port, rememberPort));
  const { server, token, previousWorkbenchPort, persistedMCP } = session;
  mcpState.warning = persistedMCP?.warning || "";
  if (persistedMCP && !mcpState.warning) {
    const {
      token: savedToken,
      port: savedPort,
      ...configuration
    } = persistedMCP;
    mcpState.policy = configuration;
    mcpState.token = savedToken;
  }
  let documentLinkWarning = "";
  const rememberedMCPSnapshot = () =>
    mcpState.policy.remember
      ? {
          ...mcpState.policy,
          projects: [...mcpState.policy.projects],
          token: mcpState.token,
          port: server.address().port,
        }
      : null;
  const persistMCP = (value) => saveMCPConfig(path.resolve(root), value);
  const mcpPublication = new MCPConfigPublication({
    identity: () => mcpState.policy,
    snapshot: rememberedMCPSnapshot,
    write: persistMCP,
  });
  const manualImportInstanceId = randomBytes(32).toString("hex");
  const manualImportControllers = new Set();
  let manualImportClosed = false;
  const closeManualImports = () => {
    manualImportClosed = true;
    for (const controller of manualImportControllers) controller.abort();
  };
  const controllers = new Map();
  const claimRun = (candidate) => {
    const runId = candidate ?? id();
    if (
      typeof runId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(runId) ||
      controllers.has(runId)
    )
      throw Error("运行标识无效或正在使用");
    const controller = new AbortController();
    controllers.set(runId, controller);
    return { runId, controller };
  };
  let wireActive = 0;
  const withWireSlot = async (operation) => {
    if (wireActive >= 5) throw Error("最多同时执行5个通用协议调用");
    wireActive++;
    try {
      return await operation();
    } finally {
      wireActive--;
    }
  };
  const executePlanWire = (input, signal) =>
    withWireSlot(async () => {
      const { executeWireFlow } = await loadWirePlan();
      return executeWireFlow(input, signal);
    });
  const withGrpcTask = async (candidate, operation) => {
    const runId = candidate || id();
    if (
      typeof runId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(runId) ||
      controllers.has(runId)
    )
      throw Error("gRPC运行标识无效或正在使用");
    const releaseGrpc = grpcSlots.acquire();
    const controller = new AbortController();
    controllers.set(runId, controller);
    try {
      return await operation(runId, controller.signal);
    } finally {
      controllers.delete(runId);
      releaseGrpc();
    }
  };
  const executePlanGrpc = (input, parentSignal) =>
    withGrpcTask(undefined, (_id, childSignal) =>
      executeGrpc(
        input,
        parentSignal
          ? AbortSignal.any([parentSignal, childSignal])
          : childSignal,
      ),
    );
  // OAuth POSTs belong to the incoming caller; a completed request body does
  // not mean its response connection is still alive.
  const withOAuthCaller = async (req, res, operation) => {
    const controller = new AbortController();
    const abort = () => {
      if (!res.writableFinished) controller.abort();
    };
    req.once("aborted", abort);
    res.once("close", abort);
    if (req.aborted || res.destroyed) abort();
    try {
      return await operation(controller.signal);
    } finally {
      req.off("aborted", abort);
      res.off("close", abort);
    }
  };
  const json = (res, status, data, { completeProject = false } = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(
      JSON.stringify(completeProject ? data : projectOwnerResponse(data)),
    );
  };
  async function body(req, maxMiB = 12) {
    let bytes = 0,
      chunks = [];
    for await (const c of req) {
      bytes += c.length;
      if (bytes > maxMiB * 1024 * 1024)
        throw Error("输入超过 " + maxMiB + " MiB");
      chunks.push(c);
    }
    return JSON.parse(Buffer.concat(chunks).toString() || "{}");
  }
  const handle = async (req, res) => {
    let ownerPutOutcome = null;
    try {
      const base = `http://127.0.0.1:${server.address().port}`,
        host = req.headers.host;
      if (
        ![
          `127.0.0.1:${server.address().port}`,
          `localhost:${server.address().port}`,
        ].includes(host)
      )
        return json(res, 403, { error: "Host rejected" });
      const origin = req.headers.origin;
      // Sandboxed share pages send an opaque origin when loading public fonts.
      const font =
        (req.method === "GET" || req.method === "HEAD") &&
        readerFontFiles.get(req.url);
      if (
        origin &&
        !(font && origin === "null") &&
        ![base, `http://localhost:${server.address().port}`].includes(origin)
      )
        return json(res, 403, { error: "Origin rejected" });
      if (font) {
        res.setHeader("Content-Type", "font/woff2");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "public, max-age=86400");
        return res.end(
          req.method === "HEAD" ? undefined : await readFile(font),
        );
      }
      const u = new URL(req.url, base),
        parts = u.pathname.split("/").filter(Boolean);
      const requestDatabaseEpoch = mcpDatabaseGrants.capture();
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      const sharePath = documentShareRoute.exec(u.pathname);
      if (sharePath) {
        const access = await getDocumentAccess();
        return await access.reader(req, res, u, sharePath);
      }
      if (u.pathname === "/api/session" && req.method === "GET") {
        if (req.headers["x-local-token"] !== token)
          return json(res, 403, {
            error: "请使用启动时生成的本地链接打开工作台",
          });
        res.setHeader("X-Workspace-Details", "1");
        return json(res, 200, {
          token,
          version,
          instanceId: protocolIntents.instanceId,
          ...(documentLinkWarning && { documentLinkWarning }),
        });
      }
      if (/^\/oauth1\/callback\/[a-f0-9]{48}$/.test(u.pathname)) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; frame-ancestors 'none'",
        );
        if (req.method !== "GET") {
          res.setHeader("Allow", "GET");
          res.writeHead(405);
          return res.end("OAuth1 callback requires GET.");
        }
        try {
          if (u.origin !== base || u.hash || !req.url.startsWith("/"))
            throw Error("Invalid callback target");
          await withOAuthCaller(req, res, (signal) =>
            oauth1.callback(u.pathname, u.search, signal),
          );
          res.writeHead(200);
          return res.end(
            "OAuth1 authorization completed. Return to Local API Workbench.",
          );
        } catch {
          // Never reflect verifier, temporary credentials, provider errors or local token.
          res.writeHead(400);
          return res.end(
            "OAuth1 callback failed or expired. Return to Local API Workbench.",
          );
        }
      }
      if (u.pathname === "/oauth/callback" && req.method === "GET") {
        // URLSearchParams repairs malformed percent/UTF-8 input. Reject raw
        // encoding errors before that repaired value can consume state or be
        // exchanged as a different credential. Valid encoded U+FFFD is allowed.
        try {
          decodeURIComponent(u.search.replace(/\+/g, " "));
        } catch {
          throw Error("OAuth 回调参数编码无效");
        }
        for (const key of ["state", "code", "error", "error_description"])
          if (u.searchParams.getAll(key).length > 1)
            throw Error("OAuth 回调参数重复");
        await withOAuthCaller(req, res, (signal) =>
          oauth.complete(Object.fromEntries(u.searchParams), signal),
        );
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'",
        });
        return res.end(
          "<!doctype html><meta charset=utf-8><title>授权完成</title><p>授权完成。请回到 Local API 工作台；可以关闭此页。</p>",
        );
      }
      if (u.pathname === "/mcp") {
        if (
          !mcpState.policy.enabled ||
          req.headers.authorization !== "Bearer " + mcpState.token
        )
          return json(res, 403, { error: "MCP disabled or unauthorized" });
        const sessionHeader = req.headers["mcp-session-id"];
        if (sessionHeader !== undefined && !mcpHTTPSessions.get(sessionHeader))
          return json(res, 404, { error: "Unknown MCP session" });
        if (req.method === "DELETE" && sessionHeader !== undefined) {
          mcpHTTPSessions.delete(sessionHeader);
          await mcpHTTPSessions.drain();
          res.writeHead(204);
          return res.end();
        }
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST, DELETE");
          return json(res, 405, {
            error: "Only POST and session DELETE are supported",
          });
        }
        const mcpEpoch = mcpDatabaseGrants.capture();
        const requestEpoch = mcpHTTPSessions.capture();
        const incomingToken = mcpState.token;
        const message = await body(req);
        if (
          mcpEpoch !== mcpDatabaseGrants.capture() ||
          requestEpoch !== mcpHTTPSessions.capture() ||
          incomingToken !== mcpState.token
        )
          return json(res, 403, { error: "MCP authorization changed" });
        if (sessionHeader !== undefined && !mcpHTTPSessions.get(sessionHeader))
          return json(res, 404, { error: "Unknown MCP session" });
        if (!message || Array.isArray(message) || message.jsonrpc !== "2.0")
          return json(res, 400, { error: "Invalid JSON-RPC request" });
        let sessionId = sessionHeader;
        if (message.method === "initialize" && message.id !== undefined) {
          if (sessionId !== undefined)
            return json(res, 400, { error: "Session already initialized" });
          sessionId = mcpHTTPSessions.create(message.id);
          res.setHeader("Mcp-Session-Id", sessionId);
        }
        if (
          message.method === "notifications/cancelled" &&
          message.id === undefined
        ) {
          if (sessionId !== undefined)
            mcpHTTPSessions.cancel(sessionId, message.params?.requestId);
          res.writeHead(202);
          return res.end();
        }
        const isExecution =
          message.method === "tools/call" &&
          [
            "localapi_execute_api",
            "localapi_execute_flow",
            "localapi_run_plan",
            "apipost_execute_api",
            "apipost_execute_flow",
          ].includes(message.params?.name);
        const isDefinitionHistoryMutation =
          message.method === "tools/call" &&
          [
            "localapi_tag_api_definition_version",
            "localapi_restore_api_definition",
            "localapi_clear_api_definition_history",
          ].includes(message.params?.name);
        const isManualImport =
          message.method === "tools/call" &&
          ["localapi_preview_import", "localapi_apply_import"].includes(
            message.params?.name,
          );
        const isScopedExport =
          message.method === "tools/call" &&
          [
            "localapi_preview_project_export",
            "localapi_export_project_selection",
          ].includes(message.params?.name);
        const cancellable =
          isExecution ||
          isDefinitionHistoryMutation ||
          isManualImport ||
          isScopedExport;
        const execution =
          sessionId !== undefined && message.id !== undefined
            ? mcpHTTPSessions.begin(sessionId, message.id, cancellable)
            : message.id !== undefined && cancellable
              ? mcpHTTPSessions.beginTransient()
              : { signal: undefined, finish() {} };
        const activityId = id();
        if (message.method === "tools/call") {
          const active = [...mcpActivities.values()].filter(
            (a) => a.status === "running",
          );
          if (active.length >= 10) {
            execution.finish();
            return json(res, 429, { error: "MCP并发任务达到上限" });
          }
          mcpActivities.set(activityId, {
            id: activityId,
            tool: message.params?.name,
            projectId:
              message.params?.arguments?.projectId ??
              message.params?.arguments?.project_id,
            planId:
              message.params?.arguments?.planId ??
              message.params?.arguments?.flow_id,
            status: "running",
            startedAt: new Date().toISOString(),
            completed: 0,
          });
        }
        // History writes belong to both the MCP grant/session and the incoming
        // HTTP caller. Existing execution tools retain their evidence lifecycle.
        const callerController =
          isDefinitionHistoryMutation || isManualImport
            ? new AbortController()
            : undefined;
        const disconnected = () => {
          if (!res.writableFinished) callerController?.abort();
        };
        if (callerController) {
          req.once("aborted", disconnected);
          res.once("close", disconnected);
          if (req.aborted || res.destroyed) disconnected();
        }
        const signal = callerController
          ? AbortSignal.any(
              [execution.signal, callerController.signal].filter(Boolean),
            )
          : execution.signal;
        const dispatchPolicy = mcpState.policy;
        let result;
        try {
          const { createMCP } = await loadMcp();
          const dispatch = createMCP({
            store,
            ...mcpState.policy,
            sessionProjects: mcpState.sessionProjects,
            debugEnvironments,
            databasePreflight: (projectId, ids, signal) =>
              mcpDatabaseGrants.preflight(mcpEpoch, projectId, ids, signal),
            databaseExecutor: (projectId, operation, signal) =>
              mcpDatabaseGrants.query(mcpEpoch, projectId, operation, signal),
            grpcExecutor: executePlanGrpc,
            protocolExecutor: executePlanWire,
            websocketSessions: mcpWebSocketSessions,
            tcpSessions: mcpWebSocketSessions.forProtocol("tcp"),
            grpcSessions: mcpGrpcSessions,
            socketioExecutor: async (projectId, input, signal) => {
              const { executeSocketIOFlow } = await loadSocketIOPlan();
              return executeSocketIOFlow(input, signal, {
                projectId,
                sessions: socketioSessions,
              });
            },
            onProgress: (progress) => {
              const activity = mcpActivities.get(activityId);
              if (activity)
                Object.assign(activity, {
                  ...progress,
                  ...(progress.finished === true &&
                  ["passed", "failed", "cancelled"].includes(progress.status)
                    ? { executionStatus: progress.status }
                    : {}),
                  status: "running",
                });
            },
          });
          result = await dispatch(message, {
            signal,
            grpcOwner:
              sessionId === undefined
                ? undefined
                : mcpHTTPSessions.owner(sessionId),
            websocketOwner:
              sessionId === undefined
                ? undefined
                : mcpHTTPSessions.owner(sessionId),
            manualImportSessionId:
              sessionId === undefined
                ? undefined
                : `${manualImportInstanceId}:mcp:${sessionId}:${requestEpoch}:${mcpEpoch}`,
          });
        } catch {
          result = {
            jsonrpc: "2.0",
            id: message.id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: "MCP执行异常；请检查活动与历史，不要自动重放",
                },
              ],
            },
          };
        } finally {
          req.off("aborted", disconnected);
          res.off("close", disconnected);
          execution.finish();
        }
        if (message.method === "tools/call") {
          const activity = mcpActivities.get(activityId);
          let output;
          try {
            output = JSON.parse(result?.result?.content?.[0]?.text);
          } catch {}
          const outcome = isExecution ? output?.status : undefined;
          const recordSaved = isExecution
            ? (output?.recordSaved ?? output?.record_saved)
            : undefined;
          Object.assign(activity, {
            status:
              recordSaved === false
                ? "failed"
                : outcome === "cancelled"
                  ? "cancelled"
                  : result?.result?.isError || outcome === "failed"
                    ? "failed"
                    : "completed",
            ...(typeof recordSaved === "boolean" ? { recordSaved } : {}),
            ...(recordSaved === false
              ? {
                  executionStatus: outcome,
                  persistenceError:
                    "执行记录保存失败，请检查项目存储；不会重新执行请求",
                }
              : {}),
            finishedAt: new Date().toISOString(),
          });
          mcpState.lastActivity = activity;
          if (
            mcpState.policy.remember &&
            message.params?.name === "localapi_create_project" &&
            !result?.result?.isError
          )
            await mcpPublication.persist(dispatchPolicy);
          const completed = [...mcpActivities.values()].filter(
            (a) => a.status !== "running",
          );
          for (const old of completed.slice(
            0,
            Math.max(0, completed.length - 20),
          ))
            mcpActivities.delete(old.id);
        }
        if (result === null || execution.cancelledByNotification) {
          res.writeHead(202);
          return res.end();
        }
        if (requestEpoch !== mcpHTTPSessions.capture())
          return json(res, 200, {
            jsonrpc: "2.0",
            id: message.id,
            error: {
              code: -32000,
              message:
                "MCP authorization changed; inspect authorized history for operation outcome",
            },
          });
        return json(res, 200, result);
      }
      const nativeMockAlias =
        parts[0] === "app" && parts[1] === "mock" && parts[2] === "project";
      const workbenchMockAlias =
        parts[0] === "app" && parts[1] === "mock" && parts[2] === "workbench";
      if (parts[0] === "mock" || nativeMockAlias || workbenchMockAlias) {
        const offset = nativeMockAlias || workbenchMockAlias ? 3 : 1;
        const p = await store.get(parts[offset]);
        // The old ID route keeps priority and its query arguments stay ordinary data.
        let r =
          offset === 1 && parts.length === 3
            ? p.requests.find((r) => r.id === parts[2] && !r.deletedAt)
            : undefined;
        if (!r) {
          try {
            const mockPath = "/" + parts.slice(offset + 1).join("/");
            r = workbenchMockAlias
              ? resolveWorkbenchMockRoute(p, req.method, mockPath)
              : resolveNativeMockRoute(
                  p,
                  req.method,
                  "/" + parts.slice(offset + 1).join("/"),
                  u.searchParams,
                );
          } catch (error) {
            if (error.statusCode === 409)
              return json(res, 409, { error: error.message });
            throw error;
          }
        }
        if (!r) return json(res, 404, { error: "Mock not found" });
        if (p.settings?.mockEnabled === false)
          return json(res, 503, { error: "Mock服务已关闭" });
        if ((r.mockConfig?.enabled ?? r.nativeMock?.enabled) === false)
          return json(res, 404, { error: "Mock service is disabled" });
        if (!allowMockAddress(r.mockConfig, req.socket.remoteAddress))
          return json(res, 403, { error: "Mock 请求来源 IP 不在允许列表中" });
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 8 * 1024 * 1024) throw Error("Mock请求体超过8MiB");
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks).toString("utf8");
        let incoming = raw;
        try {
          incoming = JSON.parse(raw);
        } catch {}
        if (
          (r.nativeMock === undefined ||
            r.mockConfig?.rules !== undefined ||
            r.mockConfig?.fallback !== undefined) &&
          u.searchParams.getAll("example").length > 1
        )
          throw Error("Mock示例索引不能重复");
        const mockInput = {
          method: req.method,
          query: Object.fromEntries(u.searchParams),
          headers: req.headers,
          body: incoming,
        };
        const selected =
          r.mockConfig || p.settings?.mockWorkspace
            ? await (
                await import("./mock-workspace-runtime.mjs")
              ).workspaceMockResponse(p, r, mockInput)
            : r.nativeMock !== undefined
              ? await (
                  await import("./native-mock-runtime.mjs")
                ).nativeMockResponse(p, r, mockInput)
              : await (async () => {
                  const { schemaMockResponse } = await import(
                    "./mock-fields.mjs"
                  );
                  return selectMockResponse(r, mockInput, () =>
                    schemaMockResponse(p, r),
                  );
                })();
        if (selected.delayMs)
          await new Promise((resolve) => setTimeout(resolve, selected.delayMs));
        res.writeHead(selected.status, {
          "Content-Type": "application/json",
          ...selected.headers,
          "Content-Security-Policy":
            "sandbox; default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        });
        return res.end(
          [204, 205, 304].includes(selected.status)
            ? ""
            : selected.bodyEncoding === "base64"
              ? Buffer.from(selected.body, "base64")
              : selected.body,
        );
      }
      if (parts[0] === "api") {
        if (req.headers["x-local-token"] !== token)
          return json(res, 403, { error: "Session token required" });
        if (parts[1] === "database-capabilities") {
          return await handleDatabaseCapabilities({ req, res, u, json });
        }
        if (parts[1] === "protocol-session-intents") {
          return await handleSessionIntent({
            req,
            res,
            u,
            parts,
            protocolIntents,
            body,
            json,
          });
        }
        if (u.pathname === "/api/protocol-sessions" && req.method === "POST") {
          return await handleGlobalStart({
            req,
            res,
            protocolSessions,
            body,
            json,
          });
        }
        if (parts[1] === "protocol-sessions" && parts[2]) {
          return await handleGlobalSession({
            req,
            res,
            parts,
            protocolSessions,
            protocolIntents,
            body,
            json,
          });
        }
        if (u.pathname === "/api/oauth1/start" && req.method === "POST")
          return json(
            res,
            200,
            await withOAuthCaller(req, res, async (signal) =>
              oauth1.start(await body(req), base, signal),
            ),
          );
        if (u.pathname === "/api/oauth1/complete" && req.method === "POST")
          return json(
            res,
            200,
            await withOAuthCaller(req, res, async (signal) =>
              oauth1.complete(await body(req), signal),
            ),
          );
        if (
          parts[1] === "oauth1" &&
          parts[2] === "status" &&
          parts.length === 4 &&
          req.method === "GET"
        )
          return json(res, 200, oauth1.status(parts[3]));
        if (u.pathname === "/api/oauth1/cancel" && req.method === "POST")
          return json(res, 200, oauth1.cancel((await body(req)).id));
        if (u.pathname === "/api/oauth/native/start" && req.method === "POST") {
          const { config } = nativeOAuth2GrantInput(await body(req), "start");
          return json(res, 200, oauth.start(config, base));
        }
        if (
          u.pathname === "/api/oauth/native/refresh" &&
          req.method === "POST"
        ) {
          const { config, grant } = nativeOAuth2GrantInput(
            await body(req),
            "refresh",
          );
          return json(
            res,
            200,
            await withOAuthCaller(req, res, (signal) =>
              oauth.exchange(config, grant, signal),
            ),
          );
        }
        if (u.pathname === "/api/oauth/start" && req.method === "POST")
          return json(res, 200, oauth.start(await body(req), base));
        if (
          parts[1] === "oauth" &&
          parts[2] === "status" &&
          req.method === "GET"
        )
          return json(res, 200, oauth.status(parts[3]));
        if (u.pathname === "/api/oauth/token" && req.method === "POST") {
          const config = await body(req);
          const grantType = config.grantType || "client_credentials";
          if (!["client_credentials", "refresh_token"].includes(grantType))
            throw Error(
              "OAuth token 入口仅支持 client_credentials 或 refresh_token",
            );
          if (
            grantType === "refresh_token" &&
            (typeof config.refreshToken !== "string" ||
              !config.refreshToken.trim())
          )
            throw Error("OAuth refresh token 不能为空");
          const grant =
            grantType === "refresh_token"
              ? {
                  grant_type: "refresh_token",
                  refresh_token: config.refreshToken,
                }
              : { grant_type: "client_credentials" };
          return json(
            res,
            200,
            await withOAuthCaller(req, res, (signal) =>
              oauth.exchange(config, grant, signal),
            ),
          );
        }
        if (u.pathname === "/api/http-response/decode") {
          res.setHeader("Cache-Control", "no-store");
          if (req.method !== "POST")
            return json(res, 405, { error: "响应解码仅支持 POST" });
          return json(res, 200, decodeResponseText(await body(req)));
        }
        if (u.pathname === "/api/workbench/updates" && req.method === "GET") {
          res.setHeader("Cache-Control", "no-store");
          try {
            const { latestRelease } = await loadWorkbenchUpdates();
            return json(res, 200, await latestRelease());
          } catch {
            return json(res, 502, { error: "无法获取发布信息" });
          }
        }
        if (u.pathname === "/api/workbench/network") {
          res.setHeader("Cache-Control", "no-store");
          if (req.method === "GET")
            return json(res, 200, await networkSettings.summary());
          if (req.method === "POST")
            return json(
              res,
              200,
              await networkSettings.update(await body(req, 1)),
            );
          return json(res, 405, { error: "此网络设置操作不受支持" });
        }
        if (u.pathname === "/api/mcp/config") {
          return await handleMcpConfig({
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
          });
        }
        if (u.pathname === "/api/projects" && req.method === "GET")
          return await handleListProjects({ req, res, store, json });
        if (u.pathname === "/api/projects" && req.method === "POST") {
          return await handleCreateProject({ req, res, store, body, json });
        }
        if (u.pathname === "/api/restore" && req.method === "POST") {
          return await handleRestoreProject({ req, res, store, body, json });
        }
        if (u.pathname === "/api/cancel" && req.method === "POST") {
          const b = await body(req);
          controllers.get(b.id)?.abort();
          return json(res, 200, { ok: true });
        }
        if (
          parts[1] === "projects" &&
          parts[2] &&
          parts[3] === "native-write"
        ) {
          return await handleNativeWrite({
            req,
            res,
            parts,
            u,
            nativeWriteOwner,
            claimRun,
            controllers,
            body,
            json,
          });
        }
        if (parts[1] === "projects" && parts[2]) {
          const action = parts[3];
          if (
            (!action && req.method === "PUT") ||
            (["directory-clipboard", "api-resource-purge"].includes(action) &&
              req.method === "POST")
          )
            ownerPutOutcome = createOwnerProjectPutOutcome(parts[2]);
          // Existing terminal evidence must remain readable while its project
          // storage is damaged or requires recovery. Ownership is checked below;
          // only observation/terminal storage actions bypass a project read,
          // never start/send execution.
          const evidenceOnly =
            parts[4] &&
            ((action === "grpc-creation-intents" &&
              req.method === "GET" &&
              parts.length === 6) ||
              (action === "protocol-sessions" &&
                ((req.method === "GET" && !parts[5]) ||
                  (req.method === "POST" && parts[5] === "stop"))) ||
              (action === "grpc-sessions" &&
                ((req.method === "GET" && !parts[5]) ||
                  (req.method === "POST" &&
                    ["cancel", "reconcile"].includes(parts[5])))));
          if (
            parts.length === 3 &&
            req.method === "GET" &&
            u.searchParams.has("workspaceView")
          ) {
            const view = u.searchParams.get("workspaceView");
            const id = u.searchParams.get("id");
            if (view === "record") {
              const row = await store.workspaceView(parts[2], {
                id,
                hash: u.searchParams.get("key"),
                revision: u.searchParams.get("revision"),
              });
              return json(res, 200, { record: row });
            }
            if (view === "body")
              return json(
                res,
                200,
                await store.workspaceView(parts[2], {
                  id,
                  bodyFingerprint: u.searchParams.get("fingerprint"),
                }),
              );
            const startup =
              view === "open" && req.headers["x-locapi-startup"] === "1"
                ? { firstWorkspaceFrame }
                : undefined;
            const owner = await store.workspaceView(
              parts[2],
              undefined,
              startup,
            );
            const history = owner.history.map((row) => ({
              ...recentSummary(row),
              _recordKey: row?._recordKey,
              _recordRevision: owner.revision,
            }));
            if (view === "recent")
              return json(res, 200, {
                id: owner.id,
                revision: owner.revision,
                history,
                protocolRuns: owner.protocolRuns,
              });
            if (view !== "open") throw Error("工作台视图无效");
            if (
              u.searchParams.get("fingerprint") === owner._diskFingerprint &&
              u.searchParams.get("config") === String(owner.configRevision)
            )
              return json(res, 200, {
                id: owner.id,
                activityOnly: true,
                revision: owner.revision,
                updatedAt: owner.updatedAt,
                history,
              });
            const requests = owner.requests.map((row) => {
              if (row._bodyFile) {
                const { _bodyFile, ...summary } = row;
                return { ...summary, _deferredBody: owner._diskFingerprint };
              }
              if (
                row.deletedAt ||
                row.graphqlEditorVersion ||
                typeof row.body !== "string" ||
                row.body.length < 65536
              )
                return row;
              const { body, ...summary } = row;
              return { ...summary, _deferredBody: owner._diskFingerprint };
            });
            return json(res, 200, {
              ...owner,
              requests,
              history,
              ...(startup?.buildHistory ? { historyPending: true } : {}),
            });
          }
          const p = evidenceOnly ? { id: parts[2] } : await store.get(parts[2]);
          ownerPutOutcome?.validatedRead();
          if (action === "directory-clipboard" && parts.length === 4) {
            return await handleDirectoryClipboard({
              req,
              res,
              project: p,
              u,
              store,
              ownerPutOutcome,
              body,
              json,
            });
          }
          if (action === "document-share-password") {
            const id = parts[4];
            if (
              parts.length !== 5 ||
              u.search ||
              !documentShareRoute.test(`/docs/share/${p.id}/${id}`)
            )
              return json(res, 400, { error: "分享路径无效" });
            const documentAccess = await getDocumentAccess();
            if (req.method === "GET")
              return json(res, 200, {
                password: await documentAccess.ownerPassword(p, id),
              });
            if (req.method === "POST") {
              const { password } = await body(req, 1 / 1024);
              return json(
                res,
                200,
                await documentAccess.credential(p.id, id, password),
              );
            }
            return json(res, 405, { error: "Method not allowed" });
          }
          if (action === "recent-saved-definitions") {
            return await handleRecentDefinitions({
              req,
              res,
              parts,
              u,
              project: p,
              store,
              json,
            });
          }
          if (action === "load-reports") {
            return await handleLoadReports({
              req,
              res,
              parts,
              u,
              project: p,
              json,
            });
          }
          if (
            action === "native-inheritance-edit" &&
            parts.length === 4 &&
            req.method === "POST"
          ) {
            if (u.searchParams.size) throw Error("继承图操作不接受查询参数");
            const input = await body(req);
            if (input?.operation?.type === "edit-folder") {
              ownerPutOutcome = createOwnerProjectPutOutcome(p.id);
              ownerPutOutcome.validatedRead();
              return json(
                res,
                200,
                await ownerPutOutcome.save(() =>
                  store.editNativeInheritance(p.id, input),
                ),
              );
            }
            return json(
              res,
              200,
              await store.editNativeInheritance(p.id, input),
            );
          }
          if (
            action === "curl-draft" &&
            parts.length === 4 &&
            req.method === "POST"
          ) {
            return await handleCurlDraft({ req, res, body, json, loadCore });
          }
          if (action === "import-url") {
            return await handleImportUrl({
              req,
              res,
              parts,
              u,
              manualImportClosed,
              manualImportControllers,
              claimRun,
              controllers,
              manualHttpRequest,
              body,
              json,
            });
          }
          if (
            [
              "import-preview",
              "import-apply",
              "import-new-preview",
              "import-new-apply",
            ].includes(action)
          ) {
            return await handleManualImport({
              req,
              res,
              project: p,
              action,
              parts,
              u,
              store,
              manualImportClosed,
              manualImportInstanceId,
              manualImportControllers,
              claimRun,
              controllers,
              body,
              json,
            });
          }
          if (
            action === "sent-history" &&
            parts.length === 4 &&
            req.method === "DELETE"
          ) {
            return await handleDeleteSentHistory({
              req,
              res,
              project: p,
              store,
              body,
              json,
            });
          }
          if (action === "definition-history") {
            return await handleDefinitionHistory({
              req,
              res,
              project: p,
              parts,
              u,
              store,
              claimRun,
              controllers,
              loadMcp,
              body,
              json,
            });
          }
          if (action === "imported-execution-runs") {
            return await handleImportedRuns({
              req,
              res,
              project: p,
              parts,
              u,
              json,
            });
          }

          if (
            [
              "api-resource-trash",
              "api-resource-restore",
              "api-resource-purge",
            ].includes(action) &&
            parts.length === 4 &&
            req.method === "POST"
          ) {
            return await handleResourceChange({
              req,
              res,
              project: p,
              u,
              action,
              store,
              ownerPutOutcome,
              body,
              json,
            });
          }
          if (action === "cookies") {
            return await handleCookies({
              req,
              res,
              project: p,
              u,
              store,
              body,
              json,
            });
          }
          if (action === "case-reports") {
            return await handleCaseReports({
              req,
              res,
              project: p,
              parts,
              u,
              store,
              body,
              json,
            });
          }
          if (action === "document-versions") {
            return await handleDocumentVersions({
              req,
              res,
              project: p,
              parts,
              u,
              store,
              body,
              json,
            });
          }

          if (action === "error-codes-preview" && req.method === "POST") {
            return await handleErrorCodesPreview({ req, res, body, json });
          }
          if (
            action === "debug-variables" &&
            ["GET", "PUT"].includes(req.method)
          ) {
            return await handleDebugVariables({
              req,
              res,
              project: p,
              u,
              debugEnvironments,
              body,
              json,
            });
          }
          if (action === "clear-session" && req.method === "POST") {
            return await handleClearSession({
              res,
              project: p,
              debugEnvironments,
              json,
            });
          }
          if (action === "location" && req.method === "GET") {
            const file = store.file(p.id);
            return json(res, 200, {
              path: file,
              directory: path.dirname(file),
            });
          }
          if (!action && req.method === "GET") return json(res, 200, p);
          if (!action && req.method === "PUT") {
            const b = await body(req);
            prepareProjectUpdate(p, b);
            const importSessionChanged =
              b.archived ||
              JSON.stringify(normalizeAutoImports(b.settings?.autoImports)) !==
                JSON.stringify(normalizeAutoImports(p.settings?.autoImports));
            let importLease = null;
            if (b.archived) await autoImports.deactivate(p.id);
            else if (importSessionChanged)
              importLease = await autoImports.suspend(p.id);
            let websocketArchiveDrain;
            const saveWithArchiveRevocation = async () => {
              const { saveProjectArchive } = await loadProjectArchiveGrants();
              const saved = await saveProjectArchive(
                b,
                () => ownerPutOutcome.save(() => store.save(b)),
                (projectId) => {
                  // Dispatchers retain these arrays. Remove in place without
                  // promoting grants from a replaced owner policy/session.
                  for (const projects of [
                    mcpState.policy.projects,
                    mcpState.sessionProjects,
                  ])
                    for (let i = projects.length - 1; i >= 0; i--)
                      if (projects[i] === projectId) projects.splice(i, 1);
                  websocketArchiveDrain = Promise.all([
                    mcpWebSocketSessions.revokeProject(projectId),
                    mcpGrpcSessions.revokeProject(projectId),
                  ]);
                },
              );
              if (b.archived && mcpState.policy.remember)
                await persistMCP(rememberedMCPSnapshot());
              return saved;
            };
            let saved;
            try {
              saved = b.archived
                ? await mcpPublication.run(saveWithArchiveRevocation)
                : await saveWithArchiveRevocation();
              await syncProjectDocumentVersions(
                store.root,
                saved.id,
                saved.documents,
                p.documents,
              );
              await autoImports.reactivate(importLease);
            } finally {
              await websocketArchiveDrain;
              autoImports.discard(importLease);
            }
            return json(res, 200, saved);
          }
          if (action === "auto-imports") {
            return await handleAutoImports({
              req,
              res,
              project: p,
              autoImports,
              store,
              body,
              json,
            });
          }
          if (action === "auto-import-session" && req.method === "POST") {
            return await handleImportSession({
              req,
              res,
              project: p,
              autoImports,
              body,
              json,
            });
          }
          if (action === "auto-import-run" && req.method === "POST") {
            return await handleImportRun({
              req,
              res,
              project: p,
              autoImports,
              body,
              json,
            });
          }
          if (action === "import" && req.method === "POST") {
            return await handleProjectImport({
              req,
              res,
              project: p,
              loadCore,
              store,
              body,
              json,
            });
          }
          if (["export-preview", "export-selection"].includes(action)) {
            return await handleScopedExport({
              req,
              res,
              project: p,
              store,
              u,
              parts,
              action,
              body,
              json,
            });
          }
          if (action === "export" && req.method === "GET") {
            return await handleProjectExport({
              res,
              project: p,
              u,
              json,
              loadCore,
            });
          }
          if (action === "graphql-schema" && req.method === "POST") {
            return await handleGraphQLSchema({
              req,
              res,
              project: p,
              debugEnvironments,
              manualHttpRequest,
              body,
              json,
            });
          }
          if (action === "grpc-reflection" && req.method === "POST") {
            return await handleGrpcReflection({
              req,
              res,
              withGrpcTask,
              body,
              json,
            });
          }
          if (action === "grpc-request-example" && req.method === "POST") {
            return await handleGrpcRequestExample({
              req,
              res,
              body,
              json,
              loadGrpcRequestExample,
            });
          }
          if (action === "grpc-schema" && req.method === "POST")
            return await handleGrpcSchema({ req, res, body, json });
          if (action === "grpc-definitions") {
            return await handleGrpcDefinitions({
              req,
              res,
              project: p,
              store,
              body,
              json,
            });
          }
          if (action === "socketio-definitions") {
            return await handleSocketDefinitions({
              req,
              res,
              project: p,
              store,
              body,
              json,
            });
          }
          if (action === "socketio-runs" && req.method === "GET")
            return json(
              res,
              200,
              (p.protocolRuns || []).filter((x) => x.type === "socketio"),
            );
          if (action === "socketio-creation-intents") {
            return await handleSocketIntents({
              req,
              res,
              project: p,
              parts,
              socketioCreationIntents,
              body,
              json,
            });
          }
          if (action === "socketio-sessions") {
            return await handleSocketSessions({
              req,
              res,
              project: p,
              parts,
              socketioSessions,
              socketioCreationIntents,
              store,
              body,
              json,
            });
          }
          if (action === "grpc-creation-intents") {
            return await handleGrpcIntents({
              req,
              res,
              project: p,
              parts,
              grpcCreationIntents,
              grpcOwnerOperations,
              body,
              json,
            });
          }
          if (action === "grpc-sessions") {
            return await handleGrpcSessions({
              req,
              res,
              project: p,
              parts,
              grpcSessions,
              grpcCreationIntents,
              grpcOwnerOperations,
              body,
              json,
            });
          }
          if (action === "grpc-runs" && req.method === "GET")
            return json(
              res,
              200,
              (p.protocolRuns || []).filter((item) => item.type === "grpc"),
            );
          if (
            ["grpc-run", "grpc-draft-run"].includes(action) &&
            req.method === "POST"
          ) {
            return await handleGrpcRun({
              req,
              res,
              project: p,
              action,
              parts,
              store,
              withGrpcTask,
              body,
              json,
            });
          }
          if (action === "protocol-sessions") {
            return await handleProtocolSessions({
              req,
              res,
              parts,
              u,
              project: p,
              protocolSessions,
              saveWireSession,
              body,
              json,
            });
          }
          if (action === "protocol-runs" && req.method === "GET") {
            return await handleProtocolRuns({ res, project: p, u, json });
          }
          if (action === "protocol" && req.method === "POST") {
            return await handleProtocol({
              req,
              res,
              project: p,
              store,
              claimRun,
              controllers,
              withWireSlot,
              body,
              json,
            });
          }
          if (action === "mcp-database-connections") {
            return await handleMcpDatabaseConnections({
              req,
              res,
              project: p,
              requestDatabaseEpoch,
              mcpDatabaseGrants,
              body,
              json,
            });
          }
          if (action === "database-connections") {
            return await handleDatabaseConnections({
              req,
              res,
              project: p,
              databaseSessions,
              body,
              json,
            });
          }
          if (
            action === "database-test" &&
            parts.length === 4 &&
            req.method === "POST" &&
            !u.search
          ) {
            return await handleDatabaseTest({ req, res, body, json });
          }
          if (action === "database" && req.method === "POST") {
            return await handleDatabase({ req, res, body, json });
          }
          if (action === "dictionary-database" && req.method === "POST") {
            return await handleDatabaseDictionary({
              req,
              res,
              project: p,
              loadParameterDictionary,
              databaseSessions,
              body,
              json,
            });
          }
          if (action === "dictionary-preview" && req.method === "POST") {
            return await handleDictionaryPreview({
              req,
              res,
              project: p,
              body,
              json,
              loadParameterDictionary,
            });
          }
          if (
            action === "mock-preview" &&
            parts.length === 4 &&
            req.method === "POST"
          ) {
            return await handleMockPreview({
              req,
              res,
              project: p,
              body,
              json,
            });
          }
          if (
            action === sampleEndpoint.action &&
            req.method === sampleEndpoint.method
          ) {
            return await handleSample({ req, res, project: p, body, json });
          }
          if (action === "environments" && req.method === "POST") {
            return await handleEnvironmentOperation({
              req,
              res,
              project: p,
              store,
              body,
              json,
            });
          }
          if (action === "dynamic-preview" && req.method === "POST") {
            return await handleDynamicPreview({
              req,
              res,
              project: p,
              debugEnvironments,
              body,
              json,
            });
          }
          if (action === "function-preview" && req.method === "POST") {
            return await handleFunctionPreview({ req, res, body, json });
          }
          if (
            ["curl", "code-generation"].includes(action) &&
            req.method === "POST"
          ) {
            return await handleRequestCode({
              req,
              res,
              project: p,
              action,
              debugEnvironments,
              body,
              json,
              loadCore,
            });
          }
          if (
            action === executeEndpoint.action &&
            req.method === executeEndpoint.method
          ) {
            return await handleExecute({
              req,
              res,
              project: p,
              body,
              json,
              claimRun,
              controllers,
              debugEnvironments,
              store,
              loadCore,
              manualHttpRequest,
              databaseSessions,
            });
          }
          if (action === "cases" && req.method === "POST") {
            return await handleSaveCase({
              req,
              res,
              project: p,
              store,
              body,
              json,
            });
          }
          if (action === "plans-validate") {
            return await handleValidatePlan({
              req,
              res,
              project: p,
              parts,
              u,
              body,
              json,
            });
          }
          if (action === "plans" && req.method === "POST") {
            return await handleSavePlan({
              req,
              res,
              project: p,
              parts,
              u,
              store,
              body,
              json,
            });
          }
          if (action === "run" && req.method === "POST") {
            return await handleRunPlan({
              req,
              res,
              project: p,
              body,
              json,
              store,
              claimRun,
              controllers,
              loadLivePlanMaterialize,
              loadCore,
              loadSocketIOPlan,
              executePlanGrpc,
              executePlanWire,
              socketioSessions,
              databaseSessions,
            });
          }
          if (action === "staged-load" && req.method === "POST") {
            return await handleStagedLoad({
              req,
              res,
              project: p,
              body,
              json,
              store,
              claimRun,
              controllers,
              debugEnvironments,
              loadLivePlanMaterialize,
            });
          }
          if (action === "load" && req.method === "POST") {
            return await handleLoad({
              req,
              res,
              project: p,
              body,
              json,
              store,
              claimRun,
              controllers,
              debugEnvironments,
            });
          }
        }
        if (u.pathname === "/api/bootstrap-project" && req.method === "POST") {
          return await handleBootstrapProject({ res, store, base, json });
        }
        return json(res, 404, { error: "API not found" });
      }
      const asset = shareReaderAssets.get(u.pathname);
      if (!asset || !["GET", "HEAD"].includes(req.method))
        return json(res, 404, { error: "Not found" });
      const [contentType, location, prefix] = asset;
      const data = await readFile(location);
      res.setHeader("Content-Type", contentType);
      res.end(prefix ? Buffer.concat([prefix, data]) : data);
    } catch (e) {
      json(res, e.code === "ENOENT" ? 404 : 400, {
        error: e.message,
        ...sqliteProcessFailureDetails(e),
        ...publicProjectCommitOutcome(e),
        ...ownerPutOutcome?.public(e),
      });
    }
  };
  let protocolShutdown;
  const beginProtocolShutdown = () => (
    protocolIntents.close(),
    (protocolShutdown ??= Promise.all([
      protocolSessions.close(),
      grpcSessions.close(),
      mcpHTTPSessions.drain(),
    ]).then(([protocolSessions, grpcSessions]) => ({
      protocolSessions,
      grpcSessions,
    })))
  );
  try {
    if (session.rebound && persistedMCP?.remember) {
      await mcpPublication.run(async () => {
        mcpState.policy.enabled = false;
        mcpState.token = "";
        mcpState.warning =
          "保存的本地端口被占用，已改用新端口并关闭MCP。请重新授权并复制连接配置。";
        await saveMCPConfig(path.resolve(root), {
          ...mcpState.policy,
          token: "",
          port: server.address().port,
        });
      });
    }
    if (
      rememberPort &&
      port === 0 &&
      previousWorkbenchPort !== server.address().port
    ) {
      if (previousWorkbenchPort)
        documentLinkWarning =
          "本机访问端口已更改，请在文档分享中重新复制链接。";
      await saveWorkbenchPort(path.resolve(root), server.address().port);
    }
  } catch (error) {
    await session.discard();
    throw error;
  }

  // Only the final listener owns application shutdown. Rebinding an OS-assigned
  // port above must not tear down protocol sessions or agent permissions.
  server.on("close", () => {
    closeManualImports();
    void autoImports.close();
    mcpHTTPSessions.close();
    beginProtocolShutdown();
    socketioSessions.close();
    oauth.close();
    oauth1.close();
    nativeWriteOwner.close();
    databaseSessions.close();
    mcpDatabaseGrants.invalidate();
  });
  // Preserve Node's server API while making its completion callback acknowledge
  // graceful transport finalization and the one automatic persistence attempt.
  const closeServer = server.close.bind(server);
  server.close = (callback) => {
    closeManualImports();
    mcpHTTPSessions.close();
    nativeWriteOwner.close();
    // Abort held provider requests before waiting for HTTP close.
    oauth.close();
    oauth1.close();
    beginProtocolShutdown();
    return closeServer((error) => {
      Promise.resolve(protocolShutdown).then(() => callback?.(error));
    });
  };
  let appClose;
  const close = () =>
    (appClose ??= new Promise((resolve, reject) => {
      server.close((error) => {
        if (error && error.code !== "ERR_SERVER_NOT_RUNNING")
          return reject(error);
        Promise.resolve(protocolShutdown).then(
          ({ protocolSessions, grpcSessions }) =>
            resolve({
              allRecordsSaved: [...protocolSessions, ...grpcSessions].every(
                (receipt) => receipt.recordSaved,
              ),
              protocolSessions,
              grpcSessions,
            }),
          reject,
        );
      });
    }));
  session.activate(handle);
  return {
    close,
    server,
    store,
    oauthAllowed: (url) => oauth.allowed(url) || oauth1.allowed(url),
    launchUrl: session.launchUrl,
    token,
    url: `http://127.0.0.1:${server.address().port}`,
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const starting = createApp();
  installNodeShutdown(starting);
  try {
    const app = await starting;
    console.log(
      `Local API Workbench: ${app.launchUrl}\nData: ${path.resolve(process.env.LOCAL_API_DATA || ".local-api")}`,
    );
  } catch {
    console.error("LOCAL_API_STARTUP_FAILED");
    process.exitCode = 2;
  }
}
