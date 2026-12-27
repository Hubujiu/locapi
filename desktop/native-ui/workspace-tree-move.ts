import {
  workspaceTreeEntries,
  workspaceTreeItems,
} from "../../src/shared/workspace-tree-items.js";
import {
  folderDisplayName,
  folderPathForWrite,
  moveFolderTree,
  setFolderDisplayName,
} from "../../src/shared/folder-tree.js";
import {
  batchResource,
  updateBatchResources,
  type DirectorySelection,
} from "./directory-batch";
import {
  directoryStructureScope,
  type DirectoryStructureIntent,
} from "./directory-structure";
import type { RecordData } from "./workspace";

export type WorkspaceTreeEntry = {
  key: string;
  path: string;
  parent: string;
  name: string;
  count?: number;
  item?: RecordData;
  children?: WorkspaceTreeEntry[];
  tcpParent?: string;
};

// Methods are stored beside their client. Group only visible siblings so a
// search that matches a method alone still exposes that method.
export function nestTCPMethods(rows: WorkspaceTreeEntry[], project: RecordData | null) {
  const metadata = project?.settings?.tcpWorkspaces;
  if (!metadata) return rows;
  const clients = new Map<string, WorkspaceTreeEntry>();
  for (const row of rows) {
    const item = row.item;
    if (item?.kind === "tcp" && metadata[item.id] && !metadata[item.id].parentId)
      clients.set(item.id, { ...row, children: [] });
  }
  const result: WorkspaceTreeEntry[] = [];
  for (const row of rows) {
    const item = row.item;
    if (item?.kind !== "tcp") {
      result.push(row);
      continue;
    }
    const parentId = metadata[item.id]?.parentId;
    const parent = clients.get(parentId);
    if (parent) parent.children!.push({ ...row, tcpParent: parentId });
    else result.push(clients.get(item.id) ?? { ...row, tcpParent: parentId });
  }
  return result;
}

export type WorkspaceTreeDrop =
  | { position: "inside"; path: string; key?: string }
  | { position: "before" | "after"; target: WorkspaceTreeEntry };

export function placeTreeSibling(
  owner: RecordData,
  source: WorkspaceTreeEntry,
  drop: Extract<WorkspaceTreeDrop, { position: "before" | "after" }>,
) {
  const tree: WorkspaceTreeEntry[] = workspaceTreeEntries(
    owner,
    workspaceTreeItems(owner, "", "all"),
  );
  const findSiblings = (
    entries: WorkspaceTreeEntry[],
  ): WorkspaceTreeEntry[] | undefined => {
    if (entries.some(({ key }) => key === source.key)) return entries;
    for (const entry of entries) {
      const found = entry.children && findSiblings(entry.children);
      if (found) return found;
    }
  };
  const previous = findSiblings(tree)?.map(({ key }) => key);
  if (!previous) return owner;
  const keys = previous.filter((key) => key !== source.key);
  const anchor = keys.indexOf(drop.target.key);
  if (anchor < 0) return owner;
  keys.splice(anchor + (drop.position === "after" ? 1 : 0), 0, source.key);
  if (keys.every((key, index) => key === previous[index])) return owner;
  const siblings = new Set(keys);
  const order = owner.settings?.workspaceTreeOrder;
  return {
    ...owner,
    settings: {
      ...owner.settings,
      workspaceTreeOrder: [
        ...(Array.isArray(order)
          ? order.filter((key) => !siblings.has(key))
          : []),
        ...keys,
      ],
    },
  };
}

export function treeResourceMove(
  owner: RecordData,
  source: WorkspaceTreeEntry,
) {
  const item = source.item!;
  const row: DirectorySelection = {
    kind: item.kind,
    id: item.id,
    rowKey: item.kind + ":" + item.id,
    name: item.name,
    folder: source.parent,
    tags: item.tags || [],
    nativeInheritance: item.nativeInheritance,
  };
  const intent: DirectoryStructureIntent = {
    action: "move",
    owner,
    items: [row],
  };
  return { intent, affected: directoryStructureScope(intent) };
}

function keepFolder(project: RecordData, path: string) {
  if (path && !project.folders?.includes(path))
    return { ...project, folders: [...(project.folders || []), path] };
  return project;
}

export function moveTreeResources(
  owner: RecordData,
  affected: DirectorySelection[],
  destination: string,
) {
  const changed = new Map<RecordData, RecordData>();
  let next = owner;
  for (const row of affected) {
    const item = batchResource(owner, row);
    if (row.folder === destination) continue;
    changed.set(item, { ...item, folder: destination });
    next = keepFolder(next, row.folder);
  }
  return updateBatchResources(next, changed);
}

export function moveTreeFolder(
  owner: RecordData,
  source: WorkspaceTreeEntry,
  parent: string,
) {
  const label = folderDisplayName(source.path, owner.settings) || source.path;
  const destination = folderPathForWrite(owner, parent, label, source.path);
  const project = moveFolderTree(
    keepFolder(owner, source.parent),
    source.path,
    destination,
  );
  setFolderDisplayName(project.settings, destination, label);
  return { project, destination };
}
