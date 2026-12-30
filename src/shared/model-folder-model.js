export function validateModelFolders(project) {
  const folders = project.modelFolders ?? [];
  if (!Array.isArray(folders) || folders.length > 1000)
    throw Error("模型目录最多1000项");
  const byId = new Map();
  for (const folder of folders) {
    if (
      !folder ||
      typeof folder.id !== "string" ||
      !folder.id ||
      folder.id.length > 200 ||
      byId.has(folder.id) ||
      typeof folder.name !== "string" ||
      !folder.name.trim() ||
      folder.name.length > 200 ||
      (folder.parentId !== undefined && typeof folder.parentId !== "string") ||
      (folder.description !== undefined &&
        (typeof folder.description !== "string" ||
          folder.description.length > 5000)) ||
      (folder.sort !== undefined &&
        (typeof folder.sort !== "number" || !Number.isFinite(folder.sort)))
    )
      throw Error("模型目录定义无效或ID重复");
    byId.set(folder.id, folder);
  }
  for (const folder of folders) {
    let parent = folder.parentId || "",
      depth = 0;
    const seen = new Set([folder.id]);
    while (parent) {
      if (seen.has(parent)) throw Error("模型目录存在循环");
      seen.add(parent);
      if (++depth >= 20) throw Error("模型目录最多20层");
      const ancestor = byId.get(parent);
      if (!ancestor) throw Error("模型父目录不存在");
      parent = ancestor.parentId || "";
    }
  }
  if (!Array.isArray(project.dictionary ?? []))
    throw Error("数据模型 dictionary 必须为数组");
  for (const model of project.dictionary || []) {
    if (!model || typeof model !== "object" || Array.isArray(model))
      throw Error("数据模型格式无效");
    if (
      model.folderId !== undefined &&
      (typeof model.folderId !== "string" ||
        (model.folderId && !byId.has(model.folderId)))
    )
      throw Error("数据模型引用了不存在的目录");
  }
  return folders;
}
export const orderedModelItems = (items, get) =>
  items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (get(a.item) ?? a.index) - (get(b.item) ?? b.index) ||
        a.index - b.index,
    )
    .map((x) => x.item);

export function modelFolderPath(folders, id) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names = [],
    seen = new Set();
  while (id) {
    if (seen.has(id) || seen.size >= 20) throw Error("模型目录路径无效");
    seen.add(id);
    const folder = byId.get(id);
    if (!folder) throw Error("模型目录不存在");
    names.unshift(folder.name);
    id = folder.parentId || "";
  }
  return names.join(" / ");
}
