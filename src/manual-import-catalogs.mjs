import { isDeepStrictEqual } from "node:util";
import { resourcePolicyScope } from "./shared/import-policies.js";
import { collectManualImportModelReferences } from "./manual-import-source.mjs";

export function verifyImportCatalogs(target, input) {
  const expected = resourcePolicyScope(target, input.policies);
  if (!isDeepStrictEqual(input.resourceScope ?? {}, expected))
    throw Object.assign(Error("资源范围已变化，请重新预览"), {
      code: "MANUAL_IMPORT_SELECTION_INVALID",
    });
}

// The incoming definition and value form one unit. A value without metadata
// must not inherit an old initial value or description.
export function mergeEnvironment(existing, incoming) {
  const variables = { ...existing.variables, ...incoming.variables };
  const definitions = { ...existing.variableDefinitions };
  for (const key of Object.keys(incoming.variables || {}))
    delete definitions[key];
  const result = { ...existing, ...incoming, id: existing.id, variables };
  if (existing.variableDefinitions || incoming.variableDefinitions)
    result.variableDefinitions = {
      ...definitions,
      ...incoming.variableDefinitions,
    };
  if (existing.serverUrls || incoming.serverUrls)
    result.serverUrls = { ...existing.serverUrls, ...incoming.serverUrls };
  return result;
}

// Operates only on the detached candidate, after all dependencies have been
// resolved. A blocked plan leaves the original project entirely untouched.
export function clearImportCatalogs(next, input, items, removed, blockers) {
  const pending = [...items.values()];
  function remove(kind, ids) {
    for (const id of ids)
      removed.push({
        key: `clear:${kind}:${id}`,
        kind,
        action: "trash",
        targetId: id,
        dependencies: [],
      });
  }
  function conflict(kind, code) {
    blockers.push({ key: "clear:" + kind, code });
  }
  if (input.policies.models === "clear") {
    const ids = new Set(input.resourceScope.models);
    if (!pending.some((row) => row.kind === "model" && row.action === "create"))
      conflict("model", "clear_without_incoming_models");
    else if (
      ids.size &&
      collectManualImportModelReferences(next).some(
        (ref) =>
          ids.has(ref.modelId) &&
          !(ref.ownerKind === "model" && ids.has(ref.ownerId)),
      )
    )
      conflict("model", "unselected_model_consumer");
    else {
      next.dictionary = [];
      if (next.openapiComponents?.schemas) next.openapiComponents.schemas = {};
      remove("model", ids);
    }
  }
  if (input.policies.environments === "clear") {
    const ids = new Set(input.resourceScope.environments);
    ids.delete(next.nativeMCPDefaults?.environmentId);
    const first = pending.find(
      (row) => row.kind === "environment" && row.action === "create",
    );
    if (!first) conflict("environment", "clear_without_incoming_environments");
    else if ((next.plans || []).some((plan) => ids.has(plan.environmentId)))
      conflict("environment", "unselected_environment_consumer");
    else {
      next.environments = (next.environments || []).filter(
        (entry) => !ids.has(entry.id),
      );
      if (!next.currentEnvironmentId || ids.has(next.currentEnvironmentId))
        next.currentEnvironmentId = next.environments[0]?.id ?? first.targetId;
      remove("environment", ids);
    }
  }
}
