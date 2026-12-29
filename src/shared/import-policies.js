export const importAPIModes = [
  ["clear", "清空后导入"],
  ["url", "同 URL 覆盖"],
  ["url_and_folder", "同 URL 且同目录覆盖"],
  ["ignore", "同 URL 不导入"],
  ["both", "同 URL 保留两者"],
];
export const importNameModes = [
  ["name", "名称相同时覆盖"],
  ["both", "名称相同时保留两者"],
];

export const importModelModes = [
  ["clear", "清空后导入"],
  ["name", "模型相同时覆盖数据"],
  ["ignore", "模型相同时不导入"],
  ["both", "名称相同时保留两者"],
];
export const importEnvironmentModes = [
  ["name", "环境名相同时，合并数据"],
  ["clear", "清空后导入"],
  ["both", "追加新增环境"],
  ["ignore", "不导入环境"],
];

export const clearsResources = (modes) =>
  ["api", "models", "environments"].some((key) => modes?.[key] === "clear");

// Bind catalog-wide choices to the exact identities the user reviewed. A
// change in project revision also invalidates the preview on the store side.
export function resourcePolicyScope(project, modes) {
  const scope = {};
  if (["clear", "ignore"].includes(modes.models)) {
    scope.models = [
      ...new Set([
        ...(project.dictionary || []).map((entry) => entry.id),
        ...Object.keys(project.openapiComponents?.schemas || {}),
      ]),
    ].sort();
  }
  if (["clear", "name", "ignore"].includes(modes.environments)) {
    scope.environments = (project.environments || [])
      .map((entry) => entry.id)
      .sort();
  }
  return scope;
}

// Keep the default plan byte-for-byte compatible with existing previews.
export function withImportPolicies(
  base,
  modes,
  project = {},
  targetFolder = "",
) {
  // The empty source prefix maps the root and every nested API or document.
  if (targetFolder) base = { ...base, folderMap: { "": targetFolder } };
  const policies = {};
  for (const [key, choices] of Object.entries({
    api: importAPIModes,
    models: importModelModes,
    samples: importNameModes,
    environments: importEnvironmentModes,
  })) {
    const value = modes[key] ?? "both";
    if (!choices.some(([mode]) => mode === value)) throw Error("导入方式无效");
    if (value !== "both") policies[key] = value;
  }
  if (!Object.keys(policies).length) return base;
  const resourceScope = resourcePolicyScope(project, policies);
  return {
    ...base,
    policies,
    ...(Object.keys(resourceScope).length ? { resourceScope } : {}),
    ...(policies.api === "clear"
      ? { clearScope: { folder: targetFolder } }
      : {}),
  };
}

export function importPolicyAllows(row, policies) {
  if (!policies) return false;
  if (
    row.action === "update" &&
    typeof row.targetId === "string" &&
    row.targetId
  ) {
    if (row.kind === "environment") return policies.environments === "name";
    if (row.kind === "api")
      return ["url", "url_and_folder"].includes(policies.api);
    if (["case", "case-folder"].includes(row.kind))
      return policies.samples === "name";
    if (["model", "model-folder"].includes(row.kind))
      return policies.models === "name";
  }
  if (
    row.action === "skip" &&
    row.kind === "environment" &&
    policies.environments === "ignore" &&
    row.reason === "environment_excluded"
  )
    return true;
  if (row.action === "skip" && policies.api === "ignore") {
    if (row.kind === "api") return row.reason === "existing_method_url";
    return (
      ["case", "case-folder"].includes(row.kind) &&
      row.reason === "skipped_api_dependency"
    );
  }
  return false;
}

// A clear preview appends existing targets to the incoming inventory. Never
// make those selectable, or accept only a partial list of the affected rows.
export function importSourceRows(items, policies) {
  return clearsResources(policies) && Array.isArray(items)
    ? items.filter(
        (row) =>
          row?.action !== "trash" &&
          !(
            row?.kind === "folder" &&
            row?.reason === "preserve_existing_implicit_shell"
          ),
      )
    : items;
}

export function verifyClearPreview(
  items,
  project,
  policies = { api: "clear" },
  targetFolder = "",
) {
  if (!project || !Array.isArray(project.requests)) return false;
  const remaining = new Map(),
    required = new Set();
  const expect = (kind, id) => {
    if (!id || remaining.has(kind + ":" + id)) return false;
    remaining.set(
      kind + ":" + id,
      kind === "api" || kind === "document"
        ? "clear:" + id
        : "clear:" + kind + ":" + id,
    );
    return true;
  };
  if (policies.api === "clear") {
    required.add("api");
    for (const [kind, list] of [
      ["api", project.requests],
      ["document", project.documents || []],
    ]) {
      for (const row of list) {
        if (row.deletedAt) continue;
        if (
          targetFolder &&
          row.folder !== targetFolder &&
          !row.folder?.startsWith(targetFolder + "/")
        )
          continue;
        if (!expect(kind, row.id)) return false;
      }
    }
  }
  if (policies.models === "clear") {
    required.add("model");
    for (const id of resourcePolicyScope(project, { models: "clear" }).models)
      if (!expect("model", id)) return false;
  }
  if (policies.environments === "clear") {
    required.add("environment");
    for (const row of project.environments || []) {
      if (
        row.id !== project.nativeMCPDefaults?.environmentId &&
        !expect("environment", row.id)
      )
        return false;
    }
  }
  for (const item of items) {
    if (item.action === "create")
      required.delete(item.kind === "document" ? "api" : item.kind);
    if (item.action !== "trash") continue;
    const key = item.kind + ":" + item.targetId;
    if (!remaining.has(key) || remaining.get(key) !== item.key) return false;
    remaining.delete(key);
  }
  return !required.size && !remaining.size;
}
