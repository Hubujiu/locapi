import { recentSavedDefinitions } from "../../recent-saved-definitions.mjs";
import { recentSavedFolders } from "../../recent-saved-folders.mjs";

export async function handleRecentDefinitions({
  req,
  res,
  parts,
  u,
  project,
  store,
  json,
}) {
  res.setHeader("Cache-Control", "no-store");
  if (parts.length !== 4 || u.search)
    return json(res, 400, { error: "已保存版本查询路径无效" });
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return json(res, 405, { error: "已保存版本仅支持读取" });
  }
  if (project.archived)
    return json(res, 409, { error: "归档项目没有活动接口版本" });
  const result = recentSavedDefinitions(project);
  const folders = await recentSavedFolders(store.root, project);
  return json(res, 200, folders.length ? { ...result, folders } : result);
}

export async function handleLoadReports({ req, res, parts, u, project, json }) {
  if (req.method !== "GET" || parts.length > 5 || u.search)
    return json(res, 400, {
      error: "压测报告仅支持无查询参数的读取",
    });
  res.setHeader("Cache-Control", "no-store");
  if (!parts[4]) return json(res, 200, { records: project.loadRuns ?? [] });
  const record = project.loadRuns?.find((item) => item.id === parts[4]);
  return record
    ? json(res, 200, record)
    : json(res, 404, { error: "压测报告不存在" });
}
