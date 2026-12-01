const idOK = (value) =>
  typeof value === "string" && !!value && value.length <= 200;
export function validateCaseFolders(project) {
  const folders = project.caseFolders ?? [],
    cases = project.cases ?? [];
  if (
    !Array.isArray(folders) ||
    folders.length > 1000 ||
    !Array.isArray(cases) ||
    cases.length > 1000
  )
    throw Error("用例或分组最多1000项");
  const requests = new Set((project.requests || []).map((r) => r.id)),
    byId = new Map();
  for (const f of folders) {
    if (
      !f ||
      !idOK(f.id) ||
      byId.has(f.id) ||
      !idOK(f.sourceRequestId) ||
      !requests.has(f.sourceRequestId) ||
      typeof f.name !== "string" ||
      !f.name.trim() ||
      f.name.length > 200 ||
      (f.parentId !== undefined && typeof f.parentId !== "string") ||
      (f.sort !== undefined &&
        (!Number.isFinite(f.sort) || Math.abs(f.sort) > 1e9))
    )
      throw Error("用例分组定义或关联接口无效");
    byId.set(f.id, f);
  }
  for (const f of folders) {
    let parent = f.parentId || "";
    const seen = new Set([f.id]);
    while (parent) {
      if (seen.has(parent) || seen.size >= 20)
        throw Error("用例分组存在循环或超过20层");
      seen.add(parent);
      const a = byId.get(parent);
      if (!a || a.sourceRequestId !== f.sourceRequestId)
        throw Error("用例父分组不存在或跨接口");
      parent = a.parentId || "";
    }
  }
  for (const item of cases) {
    if (!item || typeof item !== "object") throw Error("用例格式无效");
    if (
      item.folderId !== undefined &&
      (typeof item.folderId !== "string" ||
        (item.folderId &&
          (!byId.has(item.folderId) ||
            byId.get(item.folderId).sourceRequestId !== item.sourceRequestId)))
    )
      throw Error("用例分组不存在或跨接口");
  }
  return folders;
}
export function saveCaseFolder(project, id, input, newId) {
  const folders = project.caseFolders || [],
    index = id === undefined ? -1 : folders.findIndex((f) => f.id === id);
  if (id !== undefined && index < 0) throw Error("用例分组不存在");
  const folder = {
    ...(index < 0 ? {} : folders[index]),
    id: id ?? newId,
    name: typeof input.name === "string" ? input.name.trim() : input.name,
    sourceRequestId: input.sourceRequestId,
    parentId: input.parentId ?? "",
  };
  const next = folders.slice();
  if (index < 0) next.push(folder);
  else next[index] = folder;
  validateCaseFolders({ ...project, caseFolders: next });
  project.caseFolders = next;
  return folder;
}
export function removeEmptyCaseFolder(project, id) {
  const folders = project.caseFolders || [];
  if (!folders.some((f) => f.id === id)) throw Error("用例分组不存在");
  if (
    folders.some((f) => f.parentId === id) ||
    (project.cases || []).some((c) => c.folderId === id)
  )
    throw Error("只能删除空用例分组，请先移动用例和子分组");
  const next = folders.filter((f) => f.id !== id);
  validateCaseFolders({ ...project, caseFolders: next });
  project.caseFolders = next;
}
export function caseFolderPath(folders, id) {
  const names = [],
    seen = new Set(),
    byId = new Map(folders.map((f) => [f.id, f]));
  while (id) {
    if (seen.has(id) || seen.size >= 20) throw Error("用例分组路径无效");
    seen.add(id);
    const f = byId.get(id);
    if (!f) throw Error("用例分组不存在");
    names.unshift(f.name);
    id = f.parentId || "";
  }
  return names.join(" / ");
}
// Sort values are local to siblings. Missing sorts use their original sibling index.
function orderedCases(items) {
  return items
    .map((item, index) => ({ item, rank: item.sort ?? index }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

export function createCaseTree(project) {
  const folders = validateCaseFolders(project);
  const roots = new Map();
  const groups = new Map(
    folders.map((folder) => [folder.id, { folder, cases: [], folders: [] }]),
  );

  function root(id) {
    if (!roots.has(id)) roots.set(id, { cases: [], folders: [] });
    return roots.get(id);
  }
  for (const node of groups.values()) {
    const { folder } = node;
    const parent = folder.parentId
      ? groups.get(folder.parentId)
      : root(folder.sourceRequestId);
    node.sort = folder.sort ?? parent.folders.length;
    parent.folders.push(node);
  }
  for (const item of project.cases ?? []) {
    const parent = item.folderId
      ? groups.get(item.folderId)
      : root(item.sourceRequestId);
    parent.cases.push(item);
  }
  for (const node of [...roots.values(), ...groups.values()]) {
    node.cases = orderedCases(node.cases);
    node.folders.sort((a, b) => a.sort - b.sort);
  }
  function collect(node, cases) {
    cases.push(...node.cases);
    for (const child of node.folders) collect(child, cases);
    return cases;
  }
  return {
    root,
    folderSort: (id) => groups.get(id).sort,
    runOrder: (requestId) => collect(root(requestId), []),
  };
}

export function caseRunOrder(project, sourceRequestId) {
  return createCaseTree(project).runOrder(sourceRequestId);
}
