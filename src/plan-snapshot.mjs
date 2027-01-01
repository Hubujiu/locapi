import { randomUUID as id } from "node:crypto";
import { normalizeRequest } from "./request-definition.mjs";
import {
  assertHTTPPreWaitAdmission,
  readPlanStepsForHTTPPreWait,
} from "./http-pre-wait.mjs";
import { liveRequestId } from "./live-plan-reference.mjs";
import { readPlanFailurePolicy } from "./engine/plans/plan-failure-policy.mjs";
import { validatePlanStepTypes } from "./plan-step-types.mjs";
import { allocateLinearPlanStepIds } from "./plan-step-identities.mjs";
import {
  validateRepeatGraph,
  mapPlanLeaves,
  planLeaves,
} from "./plan-repeat.mjs";
import { readImportedNativeFlowSource } from "./imported-native-flow-source.mjs";
import { cloneRequestWithTaskSource } from "./imported-native-task-source.mjs";
import { normalizeNativeMCPState } from "./native-mcp-plan.mjs";
import { activeGraphQLRequest } from "./shared/graphql-named-queries.js";
import { validatePostmanOAuth2Project } from "./shared/postman-oauth2-model.js";
import { snapshotWireStep } from "./wire-plan.mjs";
import { validatePlanProtocolScripts } from "./wire-script-context.mjs";
import { validatePlanGrpcScripts } from "./grpc-plan-scripts.mjs";
import { snapshotSocketIOStep } from "./socketio-plan.mjs";
import { snapshotGrpcStep } from "./grpc-plan.mjs";
import { validateAuth } from "./shared/auth-model.js";

export function snapshotPlan(
  plan,
  { allowRuntimeRows = false, preWaitAdmission } = {},
) {
  const failurePolicy = readPlanFailurePolicy(plan);
  const admittedSteps = readPlanStepsForHTTPPreWait(plan);
  validatePlanStepTypes(admittedSteps);
  assertHTTPPreWaitAdmission(admittedSteps, preWaitAdmission);
  for (const step of planLeaves(plan.steps || [])) liveRequestId(step);
  validatePostmanOAuth2Project({ plans: [plan] });
  const repeated = validateRepeatGraph(plan.steps, { allowRuntimeRows });
  // All leaves are cloned, including disabled ones: admit the static model first.
  for (const step of planLeaves(plan.steps || [])) {
    const auth = step.request?.auth;
    if (
      auth &&
      typeof auth === "object" &&
      ("parameterPolicy" in auth ||
        "nativeOAuth2" in auth ||
        "postmanOAuth2" in auth)
    )
      validateAuth(auth);
  }

  const stepIds = repeated
    ? undefined
    : allocateLinearPlanStepIds(plan.steps, id);
  const steps = stepIds
    ? plan.steps.map((step, index) => ({ ...step, id: stepIds[index] }))
    : plan.steps;
  for (const step of planLeaves(plan.steps || []))
    if (step.request?.nativeInheritance !== undefined)
      throw Error("冻结计划须先解析原生继承图，不能保留live绑定");
  const nativeMCPBudget = { bytes: 0 };
  const importedNativeFlowSource = readImportedNativeFlowSource(plan);
  if (
    plan.statusPolicy !== undefined &&
    !["assertions", "strict200"].includes(plan.statusPolicy)
  )
    throw Error("未知执行状态规则");
  if (!Array.isArray(plan.steps) || plan.steps.length > 200)
    throw Error("执行计划必须包含至多 200 步");
  validatePlanProtocolScripts(plan.steps);
  validatePlanGrpcScripts(plan.steps);
  const snapshot = {
    ...(importedNativeFlowSource === undefined
      ? {}
      : { importedNativeFlowSource }),
    id: plan.id || id(),
    name: plan.name || "新执行计划",
    description: String(plan.description || ""),
    statusPolicy: plan.statusPolicy || "assertions",
    ...(failurePolicy ? { failurePolicy } : {}),
    functions: structuredClone(plan.functions || []),
    updatedAt: plan.updatedAt || new Date().toISOString(),
    source: plan.source === "ai" ? "ai" : "manual",
    provenance: plan.provenance || { fields: {}, steps: {} },
    environmentId: plan.environmentId || "",
    createdAt: plan.createdAt || new Date().toISOString(),
    steps: mapPlanLeaves(steps, (s) =>
      s.type === "grpc"
        ? {
            ...snapshotGrpcStep(s),
            id: s.id || id(),
            name: s.name || s.grpc?.definition?.name || "gRPC",
            enabled: s.enabled !== false,
          }
        : s.type === "socketio"
          ? {
              ...snapshotSocketIOStep(s),
              id: s.id || id(),
              name: s.name || s.socketio?.definition?.name || "Socket.IO",
              enabled: s.enabled !== false,
            }
          : s.type === "protocol"
            ? {
                ...snapshotWireStep(s),
                id: s.id || id(),
                name: s.name || s.protocol?.definition?.name || "协议",
                enabled: s.enabled !== false,
              }
            : {
                id: s.id || id(),
                name: s.name || s.request?.name || "步骤",
                enabled: s.enabled !== false,
                ...(liveRequestId(s) === undefined
                  ? {}
                  : { liveRequestId: liveRequestId(s) }),
                request: {
                  ...normalizeRequest(
                    cloneRequestWithTaskSource(activeGraphQLRequest(s.request)),
                  ),
                  serviceSnapshot: true,
                  parametersSnapshot: true,
                  authSnapshot: true,
                  sharedScriptsSnapshot: true,
                },
                ...(s.nativeMCP === undefined
                  ? {}
                  : {
                      nativeMCP: normalizeNativeMCPState(
                        s.nativeMCP,
                        s.request,
                        normalizeRequest,
                        nativeMCPBudget,
                      ),
                    }),
                expectedStatus: s.expectedStatus,
              },
    ),
  };
  if (repeated) {
    const normalizeGroups = (nodes) =>
      nodes.map((step) =>
        ["repeat", "if"].includes(step.type)
          ? {
              type: step.type,
              id: step.id || id(),
              name: step.name ?? (step.type === "if" ? "条件组" : "循环组"),
              enabled: step.enabled !== false,
              ...(step.type === "repeat"
                ? {
                    ...(Object.hasOwn(step, "rowsFrom")
                      ? {
                          rowsFrom: structuredClone(step.rowsFrom),
                          maxRows: step.maxRows,
                          ...(step.maxRowBytes === undefined
                            ? {}
                            : { maxRowBytes: step.maxRowBytes }),
                        }
                      : { count: step.count }),
                    ...(step.untilCondition === undefined
                      ? {}
                      : {
                          untilCondition: structuredClone(step.untilCondition),
                        }),
                    ...(step.intervalMs === undefined
                      ? {}
                      : { intervalMs: step.intervalMs }),
                    ...(step.rows === undefined
                      ? {}
                      : { rows: structuredClone(step.rows) }),
                  }
                : { condition: structuredClone(step.condition) }),
              steps: normalizeGroups(step.steps),
            }
          : step,
      );
    snapshot.steps = normalizeGroups(snapshot.steps);
    validateRepeatGraph(snapshot.steps, { requireIds: true, allowRuntimeRows });
    if (Buffer.byteLength(JSON.stringify(snapshot)) > 4 * 1024 * 1024)
      throw Error("循环计划冻结定义最多4MiB");
  }
  let sourceBytes =
    importedNativeFlowSource === undefined
      ? 0
      : Buffer.byteLength(JSON.stringify(importedNativeFlowSource));
  for (const step of planLeaves(snapshot.steps)) {
    const source = step.request?.importedNativeTaskSource;
    if (source !== undefined)
      sourceBytes += Buffer.byteLength(JSON.stringify(source));
    if (sourceBytes > 4 * 1024 * 1024) throw Error("计划任务来源合计最多4MiB");
  }
  return snapshot;
}
