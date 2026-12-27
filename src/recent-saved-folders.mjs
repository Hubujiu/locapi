import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  activeFolderPaths,
  directoryOptions,
  folderSettingMaps,
} from "./shared/folder-tree.js";

// A display index local to this installation. Keep it outside editable projects,
// Git, backups and version history. Never store a folder name or its settings.
const digest = (...values) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex");
const owner = (project) => digest(project.id, project.createdAt);
const filename = (project) => ".recent-folders-" + owner(project) + ".json";
const key = (project, path) => digest(owner(project), path);
const limit = 50;

async function index(root, project) {
  try {
    const data = JSON.parse(
      await readFile(join(root, filename(project)), "utf8"),
    );
    if (
      data.version === 1 &&
      Number.isSafeInteger(data.revision) &&
      data.revision >= 0 &&
      data.revision <= (project.configRevision ?? project.revision) &&
      Array.isArray(data.rows) &&
      data.rows.length <= limit &&
      data.rows.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 2 &&
          typeof row[0] === "string" &&
          /^[a-f0-9]{64}$/.test(row[0]) &&
          typeof row[1] === "string" &&
          Number.isFinite(Date.parse(row[1])),
      )
    )
      return new Map(data.rows);
  } catch {
    // Old installations have no index. Do not infer times from project edits.
  }
  return new Map();
}

export async function recordSavedFolders(root, previous, project, write) {
  if (!previous || owner(previous) !== owner(project)) return;
  const before = activeFolderPaths(previous);
  const current = activeFolderPaths(project);
  const changes = [...current].filter(
    (path) =>
      !before.has(path) ||
      folderSettingMaps.some(
        (field) =>
          !isDeepStrictEqual(
            previous.settings?.[field]?.[path],
            project.settings?.[field]?.[path],
          ),
      ),
  );
  if (!changes.length && before.size === current.size) return;
  const known = await index(root, previous);
  for (const path of before) {
    if (!current.has(path)) known.delete(key(previous, path));
  }
  for (const path of changes) known.set(key(project, path), project.updatedAt);
  const rows = [...known].sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]));
  await write(filename(project), {
    version: 1,
    revision: project.configRevision ?? project.revision,
    rows: rows.slice(0, limit),
  });
}

export async function recentSavedFolders(root, project) {
  const known = await index(root, project);
  if (!known.size) return [];
  return directoryOptions(project).flatMap(([path, name]) => {
    const currentCreatedAt = path && known.get(key(project, path));
    return currentCreatedAt ? [{ path, name, currentCreatedAt }] : [];
  });
}
