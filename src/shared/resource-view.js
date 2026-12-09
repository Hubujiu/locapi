export {
  defaultInterfaceStatuses,
  interfaceStatuses,
  interfaceDefaultStatus,
} from "./interface-status-model.js";
export function normalizeInterfaceTags(tags) {
  if (tags === undefined) return undefined;
  if (
    !Array.isArray(tags) ||
    tags.length > 100 ||
    tags.some(
      (tag) =>
        typeof tag !== "string" ||
        !tag.trim() ||
        tag.length > 100 ||
        !tag.isWellFormed() ||
        /[\r\n\0]/.test(tag),
    )
  )
    throw Error("接口最多可保存 100 个标签，每个标签最多 100 字");
  return [...new Set(tags.map((tag) => tag.trim()))];
}

export function interfaceTags(items) {
  return [
    ...new Set(
      items.flatMap((item) =>
        Array.isArray(item.tags)
          ? item.tags.filter((tag) => typeof tag === "string")
          : [],
      ),
    ),
  ].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

export function projectInterfaceTags(project) {
  return interfaceTags(
    [
      ...(project.requests || []),
      ...(project.protocols || []),
      ...(project.settings?.grpcDefinitions || []),
      ...(project.settings?.socketioDefinitions || []),
    ].filter((item) => !item.deletedAt),
  );
}
