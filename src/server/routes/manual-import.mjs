import { lazy } from "../lazy.mjs";
const loadManualImport = lazy(() => import("../../manual-import.mjs"));
const loadOpenAPIServer = lazy(() => import("../../openapi-server.mjs"));
const loadImportDocumentParser = lazy(
  () => import("../../import-document-parser.mjs"),
);

export async function handleImportUrl({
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
}) {
  if (parts.length !== 4 || u.searchParams.size)
    return json(res, 400, {
      error: "URL 导入不接受额外路径或查询参数",
    });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "URL 导入仅支持POST" });
  }
  if (manualImportClosed)
    return json(res, 400, { error: "手动导入宿主已关闭" });
  const { runId, controller } = claimRun();
  manualImportControllers.add(controller);
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  req.once("aborted", disconnected);
  res.once("close", disconnected);
  if (req.aborted || res.destroyed) disconnected();
  try {
    const input = await body(req);
    controller.signal.throwIfAborted();
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).some((k) => k !== "url") ||
      typeof input.url !== "string" ||
      !input.url.trim() ||
      input.url.trim().length > 8192
    )
      return json(res, 400, {
        error: "请输入有效的 OpenAPI HTTP(S) URL",
        import_rejected: true,
      });
    let parsedUrl;
    try {
      parsedUrl = new URL(input.url.trim());
    } catch {
      return json(res, 400, {
        error: "请输入有效的 OpenAPI HTTP(S) URL",
        import_rejected: true,
      });
    }
    if (
      !["http:", "https:"].includes(parsedUrl.protocol) ||
      parsedUrl.username ||
      parsedUrl.password ||
      parsedUrl.hash
    )
      return json(res, 400, {
        error: "OpenAPI URL 须为不含凭据或片段的 HTTP/HTTPS 地址",
        import_rejected: true,
      });
    const fetched = await manualHttpRequest(
      {
        url: parsedUrl.href,
        method: "GET",
        timeout: 15000,
        headers: [
          {
            key: "Accept",
            value: "application/json, application/yaml, text/yaml, */*",
            enabled: true,
          },
        ],
      },
      controller.signal,
    );
    controller.signal.throwIfAborted();
    if (fetched.status < 200 || fetched.status >= 300)
      return json(res, 400, {
        error: `获取 OpenAPI URL 失败：HTTP ${fetched.status}`,
        import_rejected: true,
      });
    const documentText = typeof fetched.body === "string" ? fetched.body : "";
    const bytes = Buffer.byteLength(documentText, "utf8");
    if (!bytes || bytes > 1024 * 1024)
      return json(res, 400, {
        error: "URL 返回的 OpenAPI 内容为空或超过 1 MiB 上限",
        import_rejected: true,
      });
    let parsedDoc;
    try {
      const { parseImportDocumentText } = await loadImportDocumentParser();
      parsedDoc = parseImportDocumentText(documentText);
    } catch {
      return json(res, 400, {
        error: "URL 返回的内容不是有效的 JSON 或 YAML 定义",
        import_rejected: true,
      });
    }
    if (
      !parsedDoc ||
      typeof parsedDoc !== "object" ||
      Array.isArray(parsedDoc) ||
      (!parsedDoc.openapi && !parsedDoc.swagger)
    )
      return json(res, 400, {
        error: "URL 返回的内容不是有效的 Swagger / OpenAPI 定义",
        import_rejected: true,
      });
    const { openAPIServerCandidates } = await loadOpenAPIServer();
    const serverCandidates = openAPIServerCandidates(parsedDoc);
    const title =
      typeof parsedDoc.info?.title === "string" && parsedDoc.info.title.trim()
        ? parsedDoc.info.title.trim()
        : parsedUrl.pathname.split("/").filter(Boolean).at(-1) ||
          parsedUrl.host;
    return json(res, 200, {
      url: parsedUrl.href,
      name: title.slice(0, 200),
      document: documentText,
      serverCandidates,
    });
  } catch (error) {
    if (
      controller.signal.aborted ||
      error?.name === "AbortError" ||
      error?.code === "ABORT_ERR"
    )
      return json(res, 400, {
        error: "已取消获取 OpenAPI URL",
        import_rejected: true,
      });
    return json(res, 400, {
      error: error?.message || "获取 OpenAPI URL 失败",
      import_rejected: true,
    });
  } finally {
    req.off("aborted", disconnected);
    res.off("close", disconnected);
    controllers.delete(runId);
    manualImportControllers.delete(controller);
  }
}

export async function handleManualImport({
  req,
  res,
  project,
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
}) {
  if (parts.length !== 4 || u.searchParams.size)
    return json(res, 400, {
      error: "手动导入不接受额外路径或查询参数",
    });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "手动导入仅支持POST" });
  }
  if (manualImportClosed)
    return json(res, 400, { error: "手动导入宿主已关闭" });
  const { runId, controller } = claimRun();
  manualImportControllers.add(controller);
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  req.once("aborted", disconnected);
  res.once("close", disconnected);
  if (req.aborted || res.destroyed) disconnected();
  try {
    const input = await body(req);
    controller.signal.throwIfAborted();
    const options = {
      sessionId: `${manualImportInstanceId}:owner`,
      signal: controller.signal,
    };
    const method =
      action === "import-preview" ? "previewManualImport" : "applyManualImport";
    const result = action.startsWith("import-new-")
      ? await store.importNewProject(project.id, input, {
          ...options,
          apply: action === "import-new-apply",
        })
      : await store[method](project.id, input, options);
    return json(res, 200, result);
  } catch (error) {
    const { manualImportError } = await loadManualImport();
    throw manualImportError(error);
  } finally {
    req.off("aborted", disconnected);
    res.off("close", disconnected);
    controllers.delete(runId);
    manualImportControllers.delete(controller);
  }
}
