import { isDeepStrictEqual } from "node:util";
import { validateNativeInheritanceProject } from "../native-inheritance.mjs";
import { normalizeRequest } from "../request-definition.mjs";
import { versionPlan } from "../plan-version.mjs";

// Restore deferred content and validate the submitted draft before acquiring any import lease.
export function prepareProjectUpdate(current, draft) {
  if (draft.id !== current.id) throw Error("项目 ID 不匹配");
  if (
    !Array.isArray(draft.requests) ||
    !Array.isArray(draft.environments) ||
    !Array.isArray(draft.plans)
  )
    throw Error("无效项目结构");
  if (
    draft.environments.some(
      (environment) =>
        !environment ||
        typeof environment.id !== "string" ||
        !environment.variables ||
        typeof environment.variables !== "object" ||
        Array.isArray(environment.variables),
    )
  )
    throw Error("环境变量必须是对象");
  if (!Array.isArray(draft.documents) || !Array.isArray(draft.dictionary))
    throw Error("文档或数据字典格式无效");
  if (
    draft.documents.some(
      (document) =>
        !document ||
        typeof document.title !== "string" ||
        typeof document.content !== "string",
    )
  )
    throw Error("文档格式无效");
  const nativeState = validateNativeInheritanceProject(current);
  const prevRequestById = new Map(
    (current.requests || []).map((request) => [request.id, request]),
  );
  const archivedRequests = new Map(
    (nativeState?.recycled || []).flatMap(({ requestIds }) =>
      requestIds.map((requestId) => [
        requestId,
        prevRequestById.get(requestId),
      ]),
    ),
  );
  draft.requests = draft.requests.map((request) => {
    if (request && Object.hasOwn(request, "_deferredBody")) {
      const source = prevRequestById.get(request.id);
      if (
        !source ||
        typeof source.body !== "string" ||
        request._deferredBody !== current._diskFingerprint ||
        Object.hasOwn(request, "body")
      )
        throw Error("接口正文已变化，请重新加载后再保存");
      delete request._deferredBody;
      request.body = source.body;
    }
    const archived = archivedRequests.get(request?.id);
    if (!archived) return normalizeRequest(request);
    // Compare before normalization: do not silently drop unknown input
    // fields or fill defaults into an immutable archived definition.
    if (!isDeepStrictEqual(request, archived))
      throw Error("回收目录内接口定义不可修改，请先整批恢复");
    return request;
  });
  const prevPlanById = new Map(
    (current.plans || []).map((plan) => [plan.id, plan]),
  );
  draft.plans = draft.plans.map((plan) =>
    versionPlan(prevPlanById.get(plan.id), plan, "manual", draft),
  );
  draft.runs = current.runs;
  delete draft.historyPending;
  draft.history = current.history;
}
