export const directoryClipboardFormat = "local-api-workbench.directory";
export const directoryClipboardProtocolFields = [
  "protocols",
  "grpcDefinitions",
  "socketioDefinitions",
];
export const directoryClipboardFields = [
  "requests",
  "documents",
  ...directoryClipboardProtocolFields,
];
export const directoryProtocolMaps = ["wireTabEditors", "tcpWorkspaces"];

// A single row pastes directly into the chosen folder. Exclude sibling
// resources, project credentials and parent inheritance layers.
export function copyRequestClipboard(project, requestId) {
  const source = project.requests.find(
    (row) => row.id === requestId && !row.deletedAt,
  );
  if (!source) throw Error("目标接口已变化，请重新选择");
  if (source.nativeMock) throw Error("剪贴板包含未接入复制的资源或来源绑定");
  const {
    nativeInheritance,
    nativeMockRoute,
    apipostSource,
    sourceOperationId,
    ...item
  } = source;
  const entries = project.literalQueryEditor?.entries.filter(
    (entry) => entry.requestId === requestId,
  );
  const text = JSON.stringify({
    format: directoryClipboardFormat,
    version: 1,
    sourceProjectId: project.id,
    folders: [],
    folderSettings: {},
    ...Object.fromEntries(directoryClipboardFields.map((key) => [key, []])),
    requests: [{ ...item, folder: "" }],
    ...(entries?.length ? { literalQueryEntries: entries } : {}),
    ...(nativeInheritance?.authMode
      ? { nativeRequestAuth: { [requestId]: nativeInheritance.authMode } }
      : {}),
  });
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024)
    throw Error("目录剪贴板最多支持 4 MiB，请分目录复制");
  return text;
}

// Copy one saved document or protocol and its own editor metadata. A TCP
// method belongs to its client, so it travels only with that client.
export function copyResourceClipboard(project, kind, id) {
  if (kind === "http") return copyRequestClipboard(project, id);
  const key =
    {
      document: "documents",
      grpc: "grpcDefinitions",
      socketio: "socketioDefinitions",
    }[kind] || "protocols";
  const rows = directoryClipboardField(project, key)?.[key] || [];
  const source = rows.find(
    (row) =>
      row.id === id &&
      !row.deletedAt &&
      (key !== "protocols" || row.type === kind),
  );
  if (!source) throw Error("所选内容已变化，请重新选择");
  const items = [source];
  if (kind === "tcp") {
    const meta = project.settings?.tcpWorkspaces;
    if (meta?.[id]?.parentId) throw Error("请复制所属 TCP 客户端");
    items.push(
      ...rows.filter(
        (row) =>
          !row.deletedAt &&
          row.type === "tcp" &&
          meta?.[row.id]?.parentId === id,
      ),
    );
  }
  const payload = {
    format: directoryClipboardFormat,
    version: 1,
    sourceProjectId: project.id,
    folders: [],
    folderSettings: {},
    ...Object.fromEntries(directoryClipboardFields.map((field) => [field, []])),
    [key]: items.map(({ apipostSource, sourceOperationId, ...row }) => ({
      ...row,
      folder: "",
    })),
  };
  if (key !== "documents") {
    const ids = new Set(items.map((item) => item.id));
    for (const map of directoryProtocolMaps) {
      const entries = Object.entries(project.settings?.[map] || {}).filter(
        ([itemId]) => ids.has(itemId),
      );
      if (entries.length)
        (payload.protocolSettings ??= {})[map] = Object.fromEntries(entries);
    }
  }
  const text = JSON.stringify(payload);
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024)
    throw Error("目录剪贴板最多支持 4 MiB，请分目录复制");
  return text;
}

export function isApipostClipboardNode(node) {
  return Boolean(
    node &&
      typeof node === "object" &&
      !Array.isArray(node) &&
      typeof node.target_id === "string" &&
      node.target_id &&
      node.target_id !== "0" &&
      typeof node.target_type === "string",
  );
}

export function directoryClipboardField(project, key) {
  return key === "grpcDefinitions" || key === "socketioDefinitions"
    ? project.settings
    : project;
}

export function isDirectoryClipboard(text) {
  const value = text?.trimStart();
  if (value?.startsWith("[")) return true;
  if (!value?.startsWith("{")) return false;
  if (value.includes('"' + directoryClipboardFormat + '"')) return true;
  if (!value.includes('"target_id"') || !value.includes('"target_type"'))
    return false;
  try {
    return isApipostClipboardNode(JSON.parse(value));
  } catch {
    return false;
  }
}
