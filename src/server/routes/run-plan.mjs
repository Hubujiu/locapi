import { lazy } from "../lazy.mjs";
import { projectCookieSession } from "../../cookie-jar.mjs";
import { scopedExecution } from "../../variable-scopes.mjs";
import { executeRequest } from "../../http-transport.mjs";
import {
  selectedEnvironment,
  environmentVariables,
  createServiceRequestResolver,
} from "../../environments.mjs";

const loadPlanEvidence = lazy(() => import("../../plan-evidence.mjs"));

export async function handleRunPlan({
  req,
  res,
  project,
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
}) {
  const b = await body(req);
  const { controller, runId } = claimRun(b.runId || undefined);
  try {
    const [
      { hasLiveReferences, materializeLivePlan },
      { runPlan },
      { recordPlanRun },
    ] = await Promise.all([
      loadLivePlanMaterialize(),
      loadCore(),
      loadPlanEvidence(),
    ]);
    let executionProject = project;
    let definition = project.plans.find((x) => x.id === b.planId);
    if (!definition) throw Error("计划不存在");
    if (hasLiveReferences(definition)) {
      executionProject = await store.get(project.id);
      controller.signal.throwIfAborted();
      definition = executionProject.plans.find((x) => x.id === b.planId);
      if (!definition) throw Error("计划不存在");
    }
    const { plan, bindings } = materializeLivePlan(
      executionProject,
      definition,
      { allowRuntimeRows: true },
    );
    controller.signal.throwIfAborted();
    const environmentId = selectedEnvironment(
      executionProject,
      b.environmentId || plan.environmentId,
    ).id;
    const env = environmentVariables(executionProject, environmentId);
    const run = await runPlan(plan, env, executeRequest, {
      allowRuntimeRows: true,
      executeGrpc: executePlanGrpc,
      grpcCredentials: b.grpcCredentials,
      executeProtocol: executePlanWire,
      protocolCredentials: b.protocolCredentials,
      executeSocketIO: async (input, signal) => {
        const { executeSocketIOFlow } = await loadSocketIOPlan();
        return executeSocketIOFlow(input, signal, {
          projectId: project.id,
          sessions: socketioSessions,
        });
      },
      socketioCredentials: b.socketioCredentials,
      ...scopedExecution(store, executionProject, environmentId),
      // Manual sessions authorize all potential declarative reads.
      // This checks grants only; each actual query checks them again.
      databasePreflight: (ids, signal) =>
        databaseSessions.assertAuthorizedMany(project.id, ids, signal),
      databaseQuery: (operation, signal) =>
        databaseSessions.query(project.id, operation, signal, environmentId),
      cookieSession: projectCookieSession(
        store,
        executionProject,
        environmentId,
      ),
      signal: controller.signal,
      prepareRequest: createServiceRequestResolver(
        executionProject,
        environmentId,
      ),
    });
    run.environmentId = environmentId;
    if (bindings.length) run.liveBindings = bindings;
    return json(
      res,
      200,
      await recordPlanRun(store, project.id, run, "manual"),
    );
  } finally {
    controllers.delete(runId);
  }
}
