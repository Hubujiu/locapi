import { lazy } from "../lazy.mjs";
import {
  listRequestDefinitionHistory,
  getRequestDefinitionVersion,
} from "../../request-definition-history.mjs";
const loadImportedExecutionHistory = lazy(
  () => import("../../imported-execution-history.mjs"),
);

export async function handleDeleteSentHistory({
  req,
  res,
  project,
  store,
  body,
  json,
}) {
  const input = await body(req);
  const ids = input?.ids;
  if (
    input?.confirm !== true ||
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== "string" || !id) ||
    new Set(ids).size !== ids.length
  )
    return json(res, 400, { error: "请确认要删除的发送记录" });
  const history = project.history || [];
  const selected = new Set(ids);
  if (
    input.revision !== project.revision ||
    ids.some((id) => history.filter((entry) => entry.id === id).length !== 1)
  )
    return json(res, 409, {
      error: "发送记录已变化，请刷新后重新选择",
    });
  project.history = history.filter((entry) => !selected.has(entry.id));
  const saved = await store.save(project, { activity: true });
  return json(res, 200, {
    projectId: saved.id,
    deleted: ids,
    revision: saved.revision,
    updatedAt: saved.updatedAt,
    _diskFingerprint: saved._diskFingerprint,
  });
}

export async function handleDefinitionHistory({
  req,
  res,
  project,
  parts,
  u,
  store,
  claimRun,
  controllers,
  loadMcp,
  body,
  json,
}) {
  const version = parts.length === 5 && parts[4] === "version";
  if (parts.length !== 4 && !version)
    return json(res, 404, { error: "接口定义历史路径无效" });
  if (req.method === "GET") {
    try {
      decodeURIComponent(u.search.replace(/\+/g, " "));
    } catch {
      throw Error("接口定义历史查询编码无效");
    }
    const options = {};
    const fields = version
      ? ["requestId", "lineageId", "historyId"]
      : [
          "requestId",
          "lineageId",
          "offset",
          "limit",
          "lineageOffset",
          "lineageLimit",
        ];
    for (const [key, value] of u.searchParams) {
      if (!fields.includes(key) || Object.hasOwn(options, key))
        throw Error("接口定义历史查询参数无效或重复");
      if (["offset", "limit", "lineageOffset", "lineageLimit"].includes(key)) {
        if (!/^(0|[1-9][0-9]*)$/.test(value))
          throw Error("接口定义历史分页参数无效");
        options[key] = Number(value);
      } else options[key] = value;
    }
    return json(res, 200, {
      projectId: project.id,
      revision: project.revision,
      configRevision: project.configRevision,
      ...(version
        ? getRequestDefinitionVersion(project, options)
        : listRequestDefinitionHistory(project, options)),
    });
  }
  if (req.method !== "POST" || version) {
    res.setHeader("Allow", version ? "GET" : "GET, POST");
    return json(res, 405, { error: "接口定义历史方法无效" });
  }
  if (u.searchParams.size) throw Error("接口定义历史操作不接受查询参数");
  const { runId, controller } = claimRun();
  const disconnected = () => {
    if (!res.writableFinished) controller.abort();
  };
  req.once("aborted", disconnected);
  res.once("close", disconnected);
  if (req.aborted || res.destroyed) disconnected();
  try {
    const {
      requestDefinitionHistoryChangeInput,
      requestDefinitionHistoryChangeResult,
    } = await loadMcp();
    const input = requestDefinitionHistoryChangeInput(await body(req));
    controller.signal.throwIfAborted();
    const saved = await store.changeRequestDefinitionHistory(
      project.id,
      input,
      {
        signal: controller.signal,
      },
    );
    return json(res, 200, requestDefinitionHistoryChangeResult(saved, input));
  } finally {
    req.off("aborted", disconnected);
    res.off("close", disconnected);
    controllers.delete(runId);
  }
}

export async function handleImportedRuns({
  req,
  res,
  project,
  parts,
  u,
  json,
}) {
  if (req.method !== "GET")
    return json(res, 405, { error: "原始记录查询仅支持GET" });
  if (parts.length === 4) {
    const options = {};
    for (const [key, value] of u.searchParams) {
      if (
        !["sourceProjectId", "offset", "limit"].includes(key) ||
        Object.hasOwn(options, key)
      )
        throw Error("原始记录查询参数无效或重复");
      options[key] = key === "sourceProjectId" ? value : Number(value);
    }
    const { listImportedExecutionRuns } = await loadImportedExecutionHistory();
    return json(res, 200, listImportedExecutionRuns(project, options));
  }
  if (parts.length === 6 && u.searchParams.size === 0) {
    const { getImportedExecutionRun } = await loadImportedExecutionHistory();
    const result = getImportedExecutionRun(
      project,
      decodeURIComponent(parts[4]),
      decodeURIComponent(parts[5]),
    );
    return result
      ? json(res, 200, result)
      : json(res, 404, { error: "原始执行记录不存在" });
  }
  return json(res, 404, { error: "原始记录查询路径无效" });
}
