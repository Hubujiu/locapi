import {
  executeFrame,
  canFrameBody,
} from "../../shared/project-api-contract.js";
import { lazy } from "../lazy.mjs";
import { projectCookieSession } from "../../cookie-jar.mjs";
import { scopedExecution } from "../../variable-scopes.mjs";
import { publishDebugVariables } from "../../debug-publication.mjs";
import {
  manualHTTPPreWait,
  validateHTTPPreWait,
} from "../../http-pre-wait.mjs";
import { normalizeRequest } from "../../request-definition.mjs";
import { snapshotPlan } from "../../plan-snapshot.mjs";
import { randomUUID as id } from "node:crypto";
import { manualResponsePreview } from "../../http-response-encoding.mjs";
import {
  debugEnvironment,
  debugEnvironmentFingerprint,
  createServiceRequestResolver,
  freezeServiceBinding,
} from "../../environments.mjs";
import { appendExecutionRecord } from "../../execution-evidence.mjs";
import { projectOwnerResponse } from "../../project-owner-projection.mjs";

const loadJSONPreview = lazy(() => import("../../response-json-preview.mjs"));

export async function handleExecute({
  req,
  res,
  project,
  body,
  json,
  claimRun,
  controllers,
  debugEnvironments,
  store,
  loadCore,
  manualHttpRequest,
  databaseSessions,
}) {
  /** @type {import("../../shared/project-api-contract.js").ExecuteInput} */
  const b = await body(req);
  const { controller, runId } = claimRun(b.runId);
  try {
    validateHTTPPreWait(b.request);
    const context = debugEnvironment(
      project,
      b.environmentId,
      debugEnvironments,
      b.request?.postmanCollectionId,
    );
    const env = context.variables;
    const request = normalizeRequest(freezeServiceBinding(project, b.request));
    const scoped = scopedExecution(
      store,
      project,
      context.environment.id,
      env,
      request.postmanCollectionId,
    );
    if (b.recognizeMock !== undefined && typeof b.recognizeMock !== "boolean")
      throw Error("请求 Mock 识别选项必须为布尔值");
    const resolveService = createServiceRequestResolver(
      project,
      context.environment.id,
    );
    let download;
    const manualParams =
      b.recognizeMock === undefined
        ? null
        : await import("../../manual-send-parameters.mjs");
    const { runPlan } = await loadCore();
    const single = await runPlan(
      snapshotPlan(
        {
          name: request.name,
          functions: b.functions || project.settings?.functions || [],
          steps: [{ request }],
        },
        { preWaitAdmission: manualHTTPPreWait },
      ),
      env,
      (input, signal, options) =>
        manualHttpRequest(input, signal, {
          ...options,
          receiveLargeResponse:
            store.responseDownloads &&
            (async (bytes, abort) => {
              const file = await store.responseDownloads.receive(bytes, abort);
              download = {
                ...file,
                binaryDownload: true,
                body: "",
              };
              return file.size;
            }),
        }),
      {
        ...scoped,
        preWaitAdmission: manualHTTPPreWait,
        databaseQuery: (operation, signal) =>
          databaseSessions.query(
            project.id,
            operation,
            signal,
            context.environment.id,
          ),
        cookieSession: projectCookieSession(
          store,
          project,
          context.environment.id,
        ),
        signal: controller.signal,
        interpolateRequestValue:
          manualParams === null
            ? undefined
            : manualParams.interpolateManualParameters,
        prepareRequest: (value) =>
          resolveService(
            b.recognizeMock
              ? manualParams.expandManualMockParameters(value)
              : value,
          ),
      },
    );
    const result = single.results[0];
    if (result?.response)
      publishDebugVariables(debugEnvironments, context.publication, {
        fingerprint: debugEnvironmentFingerprint(
          project,
          context.environment.id,
          request.postmanCollectionId,
        ),
        variables: structuredClone(single.variables),
      });
    const cancelled = single.status === "cancelled" && !result?.response;
    if (!result) {
      if (cancelled)
        return json(res, 200, {
          runId,
          cancelled: true,
          error: "请求已取消",
        });
      throw Error("请求未返回执行记录");
    }
    // Prepare only a live desktop projection. Formatting errors must
    // never change the execution receipt or get written to history.
    const preview =
      req.headers[executeFrame.header] === executeFrame.version &&
      result.response?.body?.length > executeFrame.minimumLength &&
      !result.response.rawBodyBase64 &&
      !manualResponsePreview(result.response)?.binaryDownload
        ? loadJSONPreview()
            .then(({ prepareJSONPreview }) =>
              prepareJSONPreview(result.response.body, controller.signal),
            )
            .catch(() => undefined)
        : undefined;
    const receipt = await appendExecutionRecord(store, project.id, "history", {
      id: id(),
      runId,
      createdAt: new Date().toISOString(),
      name: request.name,
      ...result,
      source: "manual",
      durationMs: single.durationMs,
    });
    /** @satisfies {import("../../shared/project-api-contract.js").ExecuteReply & Record<string, unknown>} */
    const reply = {
      ...result.response,
      ...manualResponsePreview(result.response),
      ...(!cancelled && result.response?.bodyStreamed && download),
      runId,
      ...receipt,
      ...(cancelled ? { cancelled: true } : {}),
      outcome: result.status,
      failure: result.failure,
      redirectFailure: result.redirectFailure,
      variableWrites: scoped.receipt(),
      ...(result.scopeCommit ? { scopeCommit: result.scopeCommit } : {}),
      assertions: result.assertions,
      extracted: { ...single.variables, ...result.extracted },
      logs: result.logs,
      subrequests: result.subrequests,
      databaseQueries: result.databaseQueries,
      visualization: result.visualization,
      scriptResponse: result.scriptResponse,
      scriptStage: result.scriptStage,
      scriptScope: result.scriptScope,
      scriptDiagnostics: result.scriptDiagnostics,
      error: result.error,
    };
    // Desktop-only framing. Keep the exact UTF-8 text separate from
    // the JSON envelope so neither process escapes/parses it again.
    if (
      req.headers[executeFrame.header] === executeFrame.version &&
      canFrameBody(reply.body)
    ) {
      const { body: text, ...metadata } = projectOwnerResponse(reply);
      if (preview) metadata.jsonPreview = await preview;
      const head = JSON.stringify(metadata) + "\n";
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        [executeFrame.responseHeader]: executeFrame.version,
        "Content-Length": Buffer.byteLength(head) + Buffer.byteLength(text),
      });
      res.write(head);
      return res.end(text);
    }
    return json(res, 200, reply);
  } finally {
    controllers.delete(runId);
  }
}
