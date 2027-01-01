import { lazy } from "../lazy.mjs";
const loadDirectoryClipboard = lazy(
  () => import("../../directory-clipboard.mjs"),
);
const loadGraphQLClipboard = lazy(
  () => import("../../apipost-graphql-clipboard.mjs"),
);

export async function handleDirectoryClipboard({
  req,
  res,
  project,
  u,
  store,
  ownerPutOutcome,
  body,
  json,
}) {
  if (
    req.method === "GET" &&
    u.searchParams.size === 1 &&
    u.searchParams.has("graphql")
  ) {
    const { copyGraphQLApipostClipboard } = await loadGraphQLClipboard();
    return json(res, 200, {
      text: copyGraphQLApipostClipboard(project, u.searchParams.get("graphql")),
    });
  }
  if (
    req.method === "GET" &&
    u.searchParams.size === 1 &&
    u.searchParams.has("folder")
  ) {
    const { copyDirectoryClipboard } = await loadDirectoryClipboard();
    return json(res, 200, {
      text: copyDirectoryClipboard(project, u.searchParams.get("folder")),
    });
  }
  if (req.method === "POST" && !u.searchParams.size) {
    const input = await body(req);
    if (
      typeof input?.folder !== "string" ||
      typeof input.text !== "string" ||
      Object.keys(input).length !== 4 ||
      !Number.isSafeInteger(input.configRevision) ||
      typeof input.fingerprint !== "string" ||
      !/^[0-9a-f]{64}$/.test(input.fingerprint)
    )
      throw Error("目录粘贴参数无效");
    if (
      input.configRevision !== (project.configRevision ?? project.revision) ||
      input.fingerprint !== project._diskFingerprint
    )
      throw Error("项目已有其他修改，请刷新项目后重试");
    const saved = await ownerPutOutcome.save(() =>
      store.save(project, {
        directoryPaste: { folder: input.folder, text: input.text },
      }),
    );
    return json(res, 200, saved);
  }
  return json(res, 400, { error: "目录剪贴板参数或操作无效" });
}

export async function handleResourceChange({
  req,
  res,
  project,
  u,
  action,
  store,
  ownerPutOutcome,
  body,
  json,
}) {
  if (u.searchParams.size) throw Error("资源回收操作不接受查询参数");
  const input = await body(req);
  return json(
    res,
    200,
    action === "api-resource-trash"
      ? await store.trashAPIResources(project.id, input)
      : action === "api-resource-purge"
        ? await ownerPutOutcome.save(() =>
            store.purgeAPIResources(project.id, input),
          )
        : await store.restoreAPIResources(project.id, input),
  );
}
