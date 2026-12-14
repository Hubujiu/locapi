import { workspaceTreeItems } from "./workspace-tree-items.js";
import { folderDisplayPath } from "./folder-tree.js";
import {
  interfaceDefaultStatus,
  interfaceStatuses,
} from "./interface-status-model.js";

export const directoryColumns = [
  ["name", "接口名称"],
  ["method", "请求类型"],
  ["url", "接口路径"],
  ["folder", "接口目录"],
  ["creator", "创建人"],
  ["createdAt", "创建时间"],
  ["editor", "最后修改人"],
  ["updatedAt", "修改时间"],
  ["status", "状态"],
  ["tags", "标签"],
];
export const directoryPinnedColumns = new Set(["name", "method", "url"]);
export const directoryFilterFields = new Map(
  directoryColumns.filter(([key]) =>
    ["method", "folder", "creator", "editor", "status", "tags"].includes(key),
  ),
);
const directoryRequestTypes = new Map([
  ["http", "HTTP"],
  ["sse", "SSE"],
  ["websocket", "Websocket"],
  ["grpc", "gRPC"],
  ["document", "Markdown"],
  ["graphql", "GraphQL"],
  ["socketio", "Socket.IO"],
]);
const localTime = (value) => {
  if (!value) return "";
  const time = new Date(value);
  return Number.isNaN(time.getTime())
    ? ""
    : time.toLocaleString("zh-CN", { hour12: false }).replaceAll("/", "-");
};

export function directoryRows(path, project, drafts) {
  const projectWide = path === null;
  if (!path && !projectWide) return [];
  const configured = interfaceStatuses(project.settings);
  const statuses = new Map(configured.map((status) => [status.id, status]));
  const fallback = interfaceDefaultStatus(configured);
  return workspaceTreeItems(project, "", "all", drafts)
    .filter(
      (item) =>
        !item.deletedAt &&
        (projectWide ||
          (item.kind !== "document" &&
            (item.folder === path || item.folder?.startsWith(path + "/")))),
    )
    .map((item) => {
      const status = statuses.get(item.statusId) || fallback;
      return {
        ...item,
        folder: item.folder || "",
        rowKey: item.kind + ":" + item.id,
        folderLabel: folderDisplayPath(item.folder || "", project.settings),
        method:
          item.kind === "http" && item.graphqlEditorVersion !== 1
            ? item.method || item.label
            : item.label,
        requestType:
          directoryRequestTypes.get(
            item.graphqlEditorVersion === 1 ? "graphql" : item.kind,
          ) || item.label,
        creator: typeof item.createdBy === "string" ? item.createdBy : "local",
        editor: typeof item.updatedBy === "string" ? item.updatedBy : "local",
        createdAt: localTime(item.createdAt),
        updatedAt: localTime(item.updatedAt),
        resolvedStatusId: status?.id,
        status: status?.name || "",
        statusColor: status?.color,
        tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
      };
    });
}

export function directoryFilterValue(row, key) {
  if (key === "tags") return row.tags;
  if (key === "status") return [row.resolvedStatusId];
  return [key === "method" ? row.requestType : row[key]];
}

export function directoryFilterOptions(rows, field, settings) {
  if (field === "status")
    return interfaceStatuses(settings).map(({ id }) => id);
  const entries = rows
    .flatMap((row) => directoryFilterValue(row, field))
    .filter((value) => field === "folder" || Boolean(value));
  return [
    ...new Set(
      field === "method"
        ? [...directoryRequestTypes.values(), ...entries]
        : entries,
    ),
  ];
}

export function matchesConditions(row, filters, values = directoryFilterValue) {
  return filters.every(({ field, options, operator }) => {
    if (!options.size) return true;
    const match = values(row, field).some((value) => options.has(value));
    return operator === "exclude" ? !match : match;
  });
}

export function filterDirectoryRows(rows, search, filters, sort) {
  const query = search.trim().toLocaleLowerCase();
  const filtered = rows.filter(
    (row) =>
      (row.name + " " + (row.url || "")).toLocaleLowerCase().includes(query) &&
      matchesConditions(row, filters),
  );
  if (sort) {
    const key = sort.key === "folder" ? "folderLabel" : sort.key;
    filtered.sort(
      (a, b) =>
        String(a[key] || "").localeCompare(String(b[key] || ""), "zh-CN") *
        sort.direction,
    );
  }
  return filtered;
}

export function directoryPage(rows, page, size) {
  const lastPage = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(lastPage, Math.max(1, page));
  return {
    lastPage,
    page: current,
    rows: rows.slice((current - 1) * size, current * size),
  };
}
