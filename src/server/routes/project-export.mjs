import { lazy } from "../lazy.mjs";

const loadScopedDefinitionExport = lazy(
  () => import("../../scoped-definition-export.mjs"),
);
const loadApipostModels = lazy(() => import("../../apipost-models.mjs"));
const loadApipostDirectoryExport = lazy(
  () => import("../../apipost-directory-export.mjs"),
);
const loadApipostExport = lazy(() => import("../../apipost-export.mjs"));

export async function handleScopedExport({
  req,
  res,
  project,
  store,
  u,
  parts,
  action,
  body,
  json,
}) {
  if (parts.length !== 4) return json(res, 404, { error: "选择导出路径无效" });
  if (req.method !== "POST")
    return json(res, 405, { error: "选择导出仅支持 POST" });
  if (u.searchParams.size) throw Error("选择导出不接受查询参数");
  const input = await body(req);
  // The request body may have arrived after an earlier configuration
  // read. Use a fresh locked Store snapshot for preview and export.
  const current = await store.get(project.id);
  const { previewDefinitionExport, exportDefinitionSelection } =
    await loadScopedDefinitionExport();
  return json(
    res,
    200,
    (action === "export-preview"
      ? previewDefinitionExport
      : exportDefinitionSelection)(current, input, {
      allowOpenAPI: true,
      includeFileBytes: true,
    }),
  );
}

export async function handleProjectExport({ res, project, u, json, loadCore }) {
  // A typo or unsupported scope must never silently become a full backup.
  // Keep diagnostics fixed: query names/values may themselves be secrets.
  for (const key of u.searchParams.keys()) {
    if (!["format", "modelNameMode", "databaseMode"].includes(key))
      throw Error("项目导出不接受此查询参数");
    if (u.searchParams.getAll(key).length !== 1)
      throw Error("项目导出查询参数不得重复");
  }
  const format = u.searchParams.get("format") ?? "native";
  if (
    !["native", "backup", "apipost", "apipost-directory", "openapi"].includes(
      format,
    )
  )
    throw Error("项目导出格式无效");
  if (["native", "backup"].includes(format) && project.literalQueryEditorIssue)
    throw Error("私有 URL 查询编辑数据不可用；无法生成完整项目备份");
  const apipostFormat = ["apipost", "apipost-directory"].includes(format);
  const modelNameMode = u.searchParams.get("modelNameMode") ?? undefined;
  const databaseMode = u.searchParams.get("databaseMode") ?? undefined;
  if (
    !apipostFormat &&
    (modelNameMode !== undefined || databaseMode !== undefined)
  )
    throw Error("项目导出选项仅支持Apipost原生格式");
  const { modelNameMode: resolveModelNameMode } = await loadApipostModels();
  resolveModelNameMode(modelNameMode);
  if (databaseMode !== undefined && databaseMode !== "rebind")
    throw Error("数据库导出模式仅支持显式 rebind");
  return json(
    res,
    200,
    format === "apipost-directory"
      ? (await loadApipostDirectoryExport()).exportApipostDirectory(project, {
          modelNameMode,
          databaseMode,
        })
      : format === "apipost"
        ? (await loadApipostExport()).exportApipost(project, {
            modelNameMode,
            databaseMode,
          })
        : format === "openapi"
          ? (await loadCore()).exportOpenAPI(project)
          : project,
    { completeProject: true },
  );
}
