import { lazy } from "../lazy.mjs";
import { normalizeAutoImports } from "../../active-project-import.mjs";
const loadPostmanEnvImport = lazy(
  () => import("../../postman-environment-import.mjs"),
);

export async function handleAutoImports({
  req,
  res,
  project,
  autoImports,
  store,
  body,
  json,
}) {
  if (req.method === "GET")
    return json(res, 200, {
      definitions: normalizeAutoImports(project.settings?.autoImports),
      runs: project.settings?.autoImportRuns || [],
      session: autoImports.snapshot(),
    });
  if (req.method === "PUT") {
    const data = await body(req);
    if (
      !Array.isArray(data.definitions) ||
      Object.keys(data).some((k) => k !== "definitions")
    )
      throw Error("自动导入配置字段无效");
    const definitions = normalizeAutoImports(data.definitions);
    const importLease = await autoImports.suspend(project.id);
    project.settings ??= {};
    project.settings.autoImports = definitions;
    try {
      await store.save(project);
      await autoImports.reactivate(importLease);
    } finally {
      autoImports.discard(importLease);
    }
    return json(res, 200, {
      definitions,
      session: autoImports.snapshot(),
    });
  }
  return json(res, 405, { error: "Method not allowed" });
}

export async function handleImportSession({
  req,
  res,
  project,
  autoImports,
  body,
  json,
}) {
  const data = await body(req);
  if (
    Object.keys(data).some((k) => !["action", "credentials"].includes(k)) ||
    (data.action === "deactivate" && data.credentials !== undefined) ||
    !["activate", "deactivate"].includes(data.action)
  )
    throw Error("自动导入会话操作无效");
  return json(
    res,
    200,
    await (data.action === "activate"
      ? autoImports.activate(project.id, data.credentials)
      : autoImports.deactivate(project.id)),
  );
}

export async function handleImportRun({
  req,
  res,
  project,
  autoImports,
  body,
  json,
}) {
  const data = await body(req);
  if (
    Object.keys(data).some((k) => k !== "sourceId") ||
    typeof data.sourceId !== "string"
  )
    throw Error("数据源标识无效");
  return json(res, 200, await autoImports.run(project.id, data.sourceId));
}

export async function handleProjectImport({
  req,
  res,
  project,
  loadCore,
  store,
  body,
  json,
}) {
  const b = await body(req);
  try {
    const [{ requirePostmanEnvironmentText }, { importIntoProject }] =
      await Promise.all([loadPostmanEnvImport(), loadCore()]);
    requirePostmanEnvironmentText(b.document);
    importIntoProject(project, b.document, {
      postmanVariableMode: b.postmanVariableMode,
      modelNameMode: b.modelNameMode,
      inheritanceMode: b.inheritanceMode,
      format: b.format,
      openAPIServers: b.openAPIServers,
    });
  } catch (error) {
    return json(res, 400, {
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
      import_rejected: true,
    });
  }
  await store.save(project);
  return json(res, 200, project);
}
