export async function handleListProjects({ req, res, store, json }) {
  return json(
    res,
    200,
    await store.list({
      includeDescription: true,
      startup: req.headers["x-locapi-startup"] === "1",
    }),
  );
}

export async function handleCreateProject({ req, res, store, body, json }) {
  const b = await body(req);
  if (
    b.description !== undefined &&
    (typeof b.description !== "string" || b.description.length > 2000)
  )
    return json(res, 400, {
      error: "项目描述须为文本，最多 2000 个字符",
    });
  return json(
    res,
    201,
    await store.create(b.name, b.directory, {
      description: b.description,
    }),
  );
}

export async function handleRestoreProject({ req, res, store, body, json }) {
  // Full backups have a dedicated bounded transport. Normal owner/MCP
  // input keeps its existing 12 MiB ceiling. This is not a disk quota.
  const b = await body(req, 64);
  const restored = await store.restore(b.document);
  return json(res, 201, restored);
}

export async function handleBootstrapProject({ res, store, base, json }) {
  const project = await store.create("默认项目", undefined, {
    initialOrigin: base,
  });
  return json(res, 200, { id: project.id });
}
