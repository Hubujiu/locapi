import { lazy } from "../lazy.mjs";
import { snapshotCase } from "../../cases.mjs";
import { freezeServiceBinding } from "../../environments.mjs";

const loadCaseReports = lazy(() => import("../../case-reports.mjs"));

export async function handleCaseReports({
  req,
  res,
  project,
  parts,
  u,
  store,
  body,
  json,
}) {
  const {
    saveCaseBatchReport,
    listCaseBatchReports,
    getCaseBatchReport,
    deleteCaseBatchReport,
  } = await loadCaseReports();
  if (req.method === "DELETE" && parts.length === 5) {
    const deleted = await deleteCaseBatchReport(
      store.root,
      project.id,
      decodeURIComponent(parts[4]),
    );
    return json(res, 200, { deleted });
  }
  if (req.method === "GET") {
    if (parts.length === 5) {
      try {
        return json(
          res,
          200,
          await getCaseBatchReport(
            store.root,
            project.id,
            decodeURIComponent(parts[4]),
          ),
        );
      } catch (err) {
        if (err?.status === 404) return json(res, 404, { error: err.message });
        throw err;
      }
    }
    if (parts.length !== 4)
      return json(res, 404, { error: "用例报告路径无效" });
    const offsetRaw = u.searchParams.get("offset");
    const limitRaw = u.searchParams.get("limit");
    const options = {
      from: u.searchParams.get("from") || undefined,
      to: u.searchParams.get("to") || undefined,
      range: u.searchParams.get("range") || undefined,
      source: u.searchParams.getAll("source"),
      excludeSource: u.searchParams.getAll("excludeSource"),
      excludeSourceRequestId: u.searchParams.get("excludeSourceRequestId"),
      sourceRequestId: u.searchParams.get("sourceRequestId") || undefined,
      result: u.searchParams.getAll("result"),
      excludeResult: u.searchParams.getAll("excludeResult"),
      status: u.searchParams.get("status") || undefined,
      itemOutcome: u.searchParams.get("itemOutcome") || undefined,
      query: u.searchParams.get("query") || undefined,
      ...(offsetRaw !== null && /^\d+$/.test(offsetRaw)
        ? { offset: Number(offsetRaw) }
        : {}),
      ...(limitRaw !== null && /^\d+$/.test(limitRaw)
        ? { limit: Number(limitRaw) }
        : {}),
    };
    return json(
      res,
      200,
      await listCaseBatchReports(store.root, project.id, options),
    );
  }
  if (req.method === "POST" && parts.length === 4) {
    const b = await body(req);
    const savedReport = await saveCaseBatchReport(store.root, project.id, b);
    return json(res, 201, savedReport);
  }
  res.setHeader("Allow", "GET, POST");
  return json(res, 405, { error: "用例报告方法无效" });
}

export async function handleSaveCase({ req, res, project, store, body, json }) {
  const data = await body(req);
  if (
    !project.requests.some(
      (request) => request.id === data.sourceRequestId && !request.deletedAt,
    )
  )
    throw Error("来源接口不存在");
  const item = snapshotCase({
    ...data,
    request: freezeServiceBinding(project, data.request, {
      allowNativeSnapshot: Boolean(
        project.cases?.some((item) => item.id === data.id),
      ),
    }),
    functions: data.functions || project.settings?.functions || [],
  });
  project.cases ??= [];
  const index = project.cases.findIndex((existing) => existing.id === item.id);
  if (index < 0) {
    if (project.cases.length >= 1000) throw Error("用例最多1000个");
    project.cases.push(item);
  } else project.cases[index] = item;
  await store.save(project);
  return json(res, 200, { item, project: project });
}
