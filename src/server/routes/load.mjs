import { lazy } from "../lazy.mjs";
import { projectCookieSession } from "../../cookie-jar.mjs";
import {
  beginLoadReport,
  finishLoadReport,
} from "../../load-report-evidence.mjs";
import { debugEnvironment } from "../../environments.mjs";

const loadStagedLoadPlan = lazy(() => import("../../staged-load-plan.mjs"));
const loadLoadRunner = lazy(() => import("../../load-runner.mjs"));

export async function handleStagedLoad({
  req,
  res,
  project,
  body,
  json,
  store,
  claimRun,
  controllers,
  debugEnvironments,
  loadLivePlanMaterialize,
}) {
  const b = await body(req);
  if (b.persistReport !== undefined && typeof b.persistReport !== "boolean")
    throw Error("persistReport 必须是布尔值");
  const { controller, runId } = claimRun(b.runId);
  let pendingReport, reportReceipt;
  const finishReport = async (result) => {
    if (pendingReport) {
      const pending = pendingReport;
      pendingReport = undefined;
      reportReceipt = await finishLoadReport(
        store,
        project.id,
        pending,
        result,
        controller.signal.aborted,
      );
    }
    return reportReceipt;
  };
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  req.once("aborted", disconnected);
  res.once("close", disconnected);
  if (req.aborted || res.destroyed) disconnected();
  const emit = (event, data) => {
    if (res.destroyed) throw Error("客户端已断开");
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    if (b.persistReport) {
      const begun = await beginLoadReport(store, project.id, "staged");
      if (!begun.record) return json(res, 503, begun.receipt);
      pendingReport = begun.record;
    }
    const [
      { hasLiveReferences, materializeLivePlan },
      { prepareStagedLoad, runStagedLoad },
    ] = await Promise.all([loadLivePlanMaterialize(), loadStagedLoadPlan()]);
    let executionProject = project;
    let definition = project.plans.find((item) => item.id === b.planId);
    if (!definition) throw Error("计划不存在");
    if (hasLiveReferences(definition)) {
      executionProject = await store.get(project.id);
      definition = executionProject.plans.find((item) => item.id === b.planId);
      if (!definition) throw Error("计划不存在");
    }
    const { plan } = materializeLivePlan(executionProject, definition, {
      allowRuntimeRows: true,
    });
    const prepared = prepareStagedLoad(executionProject, plan, b.schedule, {
      environmentId: b.environmentId,
    });
    const context = debugEnvironment(
      executionProject,
      prepared.selected.id,
      debugEnvironments,
    );
    const cookieState = controller.signal.aborted
      ? undefined
      : await projectCookieSession(
          store,
          executionProject,
          prepared.selected.id,
        ).inspect();
    if (res.destroyed) return;
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
    });
    emit("start", {
      runId,
      ...(pendingReport ? { recordId: pendingReport.id } : {}),
    });
    const result = await runStagedLoad(executionProject, prepared, {
      signal: controller.signal,
      variables: context.variables,
      cookieState,
      onProgress: (progress) => {
        if (b.persistReport && res.destroyed) return;
        emit("report", progress);
      },
    });
    await finishReport(result);
    if (!res.destroyed) {
      // Explicit cancellation may happen while the caller remains connected.
      res.write(
        `event: reportEnd\ndata: ${JSON.stringify({ ...result, ...reportReceipt })}\n\n`,
      );
      res.write(
        `event: complete\ndata: ${JSON.stringify({ stopReason: result.stopReason })}\n\n`,
      );
      res.end();
    }
    return;
  } catch (error) {
    await finishReport();
    if (!res.headersSent) {
      if (b.persistReport && !res.destroyed)
        return json(res, 400, {
          error: "STAGED_LOAD_FAILED",
          ...reportReceipt,
        });
      throw error;
    }
    if (!res.destroyed) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ code: "STAGED_LOAD_FAILED", ...reportReceipt })}\n\n`,
      );
      res.end();
    }
    return;
  } finally {
    await finishReport();
    req.off("aborted", disconnected);
    res.off("close", disconnected);
    controllers.delete(runId);
  }
}

export async function handleLoad({
  req,
  res,
  project,
  body,
  json,
  store,
  claimRun,
  controllers,
  debugEnvironments,
}) {
  const b = await body(req);
  if (b.logs !== undefined && typeof b.logs !== "boolean")
    throw Error("压测日志设置必须是布尔值");
  if (b.persistReport !== undefined && typeof b.persistReport !== "boolean")
    throw Error("persistReport 必须是布尔值");
  const context = debugEnvironment(
    project,
    b.environmentId,
    debugEnvironments,
    b.request?.postmanCollectionId,
  );
  const { controller, runId } = claimRun(b.runId);
  let pendingReport, reportReceipt;
  const finishReport = async (result) => {
    if (pendingReport) {
      const pending = pendingReport;
      pendingReport = undefined;
      reportReceipt = await finishLoadReport(
        store,
        project.id,
        pending,
        result,
        controller.signal.aborted,
      );
    }
    return reportReceipt;
  };
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  req.once("aborted", disconnected);
  res.once("close", disconnected);
  if (req.aborted || res.destroyed) disconnected();
  try {
    if (b.persistReport) {
      const begun = await beginLoadReport(store, project.id, "one-shot");
      if (!begun.record) return json(res, 503, begun.receipt);
      pendingReport = begun.record;
    }
    const { runLoad } = await loadLoadRunner();
    const result = await runLoad(project, b.request, {
      cookieState: await projectCookieSession(
        store,
        project,
        context.environment.id,
      ).inspect(),
      mode: b.mode,
      durationSeconds: b.durationSeconds,
      dataCSV: b.dataCSV,
      logs: b.logs,
      count: b.count,
      concurrency: b.concurrency,
      environmentId: context.environment.id,
      variables: context.variables,
      signal: controller.signal,
    });
    await finishReport(result);
    if (!res.destroyed)
      return json(
        res,
        200,
        reportReceipt ? { ...result, ...reportReceipt } : result,
      );
    return;
  } catch (error) {
    await finishReport();
    if (!b.persistReport) throw error;
    if (!res.destroyed)
      return json(res, 400, {
        error: "LOAD_FAILED",
        ...reportReceipt,
      });
  } finally {
    await finishReport();
    req.off("aborted", disconnected);
    res.off("close", disconnected);
    controllers.delete(runId);
  }
}
