import { escapeHTML as esc } from "./html-escape.js";
import { folderTree } from "./folder-tree.js";
import { icon } from "./icons.js";

export function workspaceTreeItems(project, search, searchType) {
  return [
    ...(project?.requests || [])
      .filter((item) => !item.deletedAt)
      .map((item) => ({
        ...item,
        kind: "http",
        label:
          item.graphqlEditorVersion === 1
            ? "GQL"
            : item.method === "DELETE"
              ? "DEL"
              : item.method,
        badge: item.graphqlEditorVersion === 1 ? "graphql-badge" : item.method,
        attribute: ["data-request", item.id],
      })),
    ...(project?.documents || []).map((item, index) => ({
      ...item,
      name: item.title,
      url: "",
      kind: "document",
      label: "MD",
      attribute: ["data-document-index", index],
    })),
    ...(project?.settings?.grpcDefinitions || []).map((item) => ({
      ...item,
      kind: "grpc",
      label: "gRPC",
      url: item.target,
      attribute: ["data-grpc-definition", item.id],
    })),
    ...(project?.settings?.socketioDefinitions || []).map((item) => ({
      ...item,
      kind: "socketio",
      label: "Socket.IO",
      attribute: ["data-socketio-definition", item.id],
    })),
    ...(project?.protocols || []).map((item) => ({
      ...item,
      kind: item.type,
      label: item.type === "websocket" ? "WS" : item.type.toUpperCase(),
      attribute: ["data-protocol-id", item.id],
    })),
  ].filter(
    (item) =>
      (searchType === "all" || item.kind === searchType) &&
      (item.name + " " + (item.url || "") + " " + (item.folder || ""))
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
}

// Prefix counts include legacy paths that folderTree displays as flat labels.
function indexFolderItems(items) {
  const byFolder = new Map();
  const paths = [];
  for (const item of items) {
    const path = item.folder || "";
    if (!byFolder.has(path)) byFolder.set(path, []);
    byFolder.get(path).push(item);
    if (path) paths.push(path + "/");
  }
  paths.sort();
  function lowerBound(value) {
    let low = 0,
      high = paths.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (paths[middle] < value) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  return {
    byFolder,
    count(path) {
      if (!path) return byFolder.get("")?.length || 0;
      // "/" is immediately followed by "0" in UTF-16 sort order.
      return lowerBound(path + "0") - lowerBound(path + "/");
    },
  };
}

export function renderWorkspaceTree({
  project,
  search,
  searchType,
  page,
  current,
  activeDocumentId,
  selectedProtocolId,
  collapsedFolders,
}) {
  const isAPI = page === "apis";
  const items = workspaceTreeItems(project, search, searchType);
  const folderItems = indexFolderItems(items);
  const folders = [
    ...new Set([...(project?.folders || []), ...folderItems.byFolder.keys()]),
  ];
  const renderItem = (item, depth = 0) => {
    const [selector, identifier] = item.attribute;
    const active =
      (item.kind === "http" &&
        !activeDocumentId &&
        item.id === current &&
        isAPI) ||
      (item.kind === "document" &&
        activeDocumentId &&
        item.id === activeDocumentId &&
        isAPI) ||
      (item.kind !== "http" &&
        item.id === selectedProtocolId &&
        page === "protocols");
    const graphql = item.kind === "http" && item.graphqlEditorVersion === 1;
    const name = esc(graphql ? "GraphQL " + item.name : item.name);
    const button = `<button type="button" class="tree-item${active ? " active" : ""}" ${active ? 'aria-current="true"' : ""} data-tree-kind="${esc(item.kind)}" data-tree-depth="${Math.min(depth, 4)}" ${selector}="${esc(identifier)}" title="${name}"${graphql ? ` aria-label="${name}"` : ""}><span class="method ${esc(item.badge || item.method || item.label)}"${graphql ? ' aria-hidden="true" title="GraphQL"' : ""}>${esc(item.label)}</span><span>${esc(item.name)}</span></button>`;
    if (!isAPI || item.kind !== "http" || project.settings?.nativeInheritance)
      return button;
    return `<div class="api-tree-request-row">${button}<button type="button" class="api-tree-row-menu-trigger" data-api-row-menu="${esc(item.id)}" aria-label="更多操作：${esc(item.name)}" aria-haspopup="menu" aria-expanded="false" aria-controls="api-tree-row-menu"><span aria-hidden="true">⋯</span></button></div>`;
  };
  const renderFolder = (node, depth = 0) => {
    const path = node.path;
    const direct = folderItems.byFolder.get(path) || [];
    const total = folderItems.count(path);
    const open = search || !collapsedFolders.has(project.id + ":" + path);
    const settings = path
      ? `<button type="button" class="ghost folder-edit" data-edit-folder="${esc(path)}" aria-label="编辑目录 ${esc(path)}"><span class="tree-folder-settings-label">设置</span>${isAPI ? icon("⚙") : ""}</button>`
      : "";
    return `<details class="tree-folder" data-tree-folder="${esc(path)}" ${open ? "open" : ""}><summary class="folder" data-tree-depth="${Math.min(depth, 4)}">${isAPI ? `<span class="tree-folder-caret" aria-hidden="true"></span>${icon("folder")}` : ""}<span class="tree-folder-name" title="${esc(node.name)}">${esc(node.name)}</span> <span class="tree-folder-count">(${total})</span>${settings}</summary>${direct.map((item) => renderItem(item, depth + 1)).join("")}${node.children.map((child) => renderFolder(child, depth + 1)).join("")}</details>`;
  };
  const root = folderItems.byFolder.get("") || [];
  const branches = folderTree(folders)
    .map((folder) => renderFolder(folder))
    .join("");
  const contents = isAPI
    ? root
        .filter(({ kind }) => kind === "document")
        .map((item) => renderItem(item))
        .join("") +
      branches +
      root
        .filter(({ kind }) => kind !== "document")
        .map((item) => renderItem(item))
        .join("")
    : branches +
      (root.length
        ? renderFolder({ path: "", name: "未分组", children: [] })
        : "");
  return contents
    ? contents +
        (isAPI &&
        !project.settings?.nativeInheritance &&
        items.some((item) => item.kind === "http")
          ? '<div id="api-tree-row-menu" popover role="menu" aria-label="接口操作"></div>'
          : "")
    : '<div class="notice">没有匹配的项目内容。</div>';
}
