import { versionPlan } from "../../plan-version.mjs";

export async function handleValidatePlan({
  req,
  res,
  project,
  parts,
  u,
  body,
  json,
}) {
  if (req.method !== "POST" || parts.length !== 4 || u.search)
    return json(res, 400, {
      error: "计划预检仅支持精确路径 POST 且不能含查询参数",
    });
  const b = await body(req);
  if (
    (b.projectConfigRevision ?? b.projectRevision) !== undefined &&
    (b.projectConfigRevision ?? b.projectRevision) !==
      (project.configRevision ?? project.revision)
  )
    throw Error("项目已有其他修改，请重新加载");
  // This checks the candidate definition only. Reading the project may
  // recover an existing journal; no candidate write or execution occurs.
  // Freeze/normalization results must never replace the caller's draft.
  const candidateProject = structuredClone(project),
    input = structuredClone(b);
  versionPlan(
    candidateProject.plans.find((item) => item.id === input.id),
    {
      ...input,
      functions: input.functions || candidateProject.settings?.functions || [],
    },
    "manual",
    candidateProject,
  );
  return json(res, 200, {
    valid: true,
    project_id: project.id,
    projectConfigRevision: project.configRevision ?? project.revision,
  });
}

export async function handleSavePlan({
  req,
  res,
  project,
  parts,
  u,
  store,
  body,
  json,
}) {
  if (parts.length !== 4 || u.search)
    return json(res, 400, {
      error: "计划保存仅支持精确路径且不能含查询参数",
    });
  const b = await body(req);
  if (
    (b.projectConfigRevision ?? b.projectRevision) !== undefined &&
    (b.projectConfigRevision ?? b.projectRevision) !==
      (project.configRevision ?? project.revision)
  )
    throw Error("项目已有其他修改，请重新加载");
  const plan = versionPlan(
    project.plans.find((item) => item.id === b.id),
    { ...b, functions: b.functions || project.settings?.functions || [] },
    "manual",
    project,
  );
  const index = project.plans.findIndex((x) => x.id === plan.id);
  if (index < 0) project.plans.push(plan);
  else project.plans[index] = plan;
  await store.save(project);
  return json(res, 200, {
    ...plan,
    projectRevision: project.revision,
    projectConfigRevision: project.configRevision,
    projectFingerprint: project._diskFingerprint,
  });
}
