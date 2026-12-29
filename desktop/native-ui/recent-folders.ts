import { activeFolderPaths } from "../../src/shared/folder-tree.js";
import { recentSavedTrashTargets } from "../../src/shared/recent-saved-trash.js";
import { validateSavedVersionSummary } from "../../src/shared/recent-saved-versions.js";
import type { RecordData, Workspace } from "./workspace";

export type RecentFolders = {
  open: (path: string) => void;
  canChange: (path: string) => boolean;
  removed: (path: string) => void;
};

// A folder operation applies to a whole subtree. Use the same atomic project
// operation as the tree, after verifying the displayed versions one more time.
export async function recycleRecentFolders(
  w: Workspace,
  controls: RecentFolders,
  receipt: RecordData,
  ids: string[],
  folders: RecordData[],
  selected: () => boolean,
) {
  const owner = w.project();
  if (!owner || !selected()) return;
  const latest = validateSavedVersionSummary(
    await w.api(w.projectPath() + "/recent-saved-definitions"),
    owner.id,
  );
  const paths = new Set(folders.map((folder) => folder.path));
  const refs = new Set(folders.map((folder) => "folder:" + folder.path));
  const requests = ids.filter((id) => !refs.has(id));
  const ready = () => selected() && folders.every((folder) => controls.canChange(folder.path));
  const available = activeFolderPaths(owner);
  if (
    owner !== w.project() || !ready() || receipt.configRevision !== latest.configRevision ||
    new Set(ids).size !== ids.length || refs.size !== folders.length ||
    folders.some((folder) =>
      !available.has(folder.path) || !latest.folders?.some((row: RecordData) =>
        row.path === folder.path && row.name === folder.name &&
        row.currentCreatedAt === folder.currentCreatedAt,
      ) || owner.requests.some((request: RecordData) => request.id === "folder:" + folder.path),
    )
  ) throw Error("项目或所选版本已变化，请重新读取");
  if (requests.length)
    recentSavedTrashTargets(owner, requests, receipt, latest, w.recentActivityState());
  await w.commitDirectoryOperation(
    owner,
    ready,
    (url, snapshot) => w.api(url + "/api-resource-trash", "POST", {
      configRevision: snapshot.configRevision ?? snapshot.revision,
      targetIds: ids,
    }),
    (saved, before) => {
      const remaining = activeFolderPaths(saved);
      const old = new Set((before.apiResourceTrash?.batches || []).map((batch: RecordData) => batch.id));
      return folders.every(({ path }) => !remaining.has(path)) &&
        requests.every((id) => saved.requests.some((row: RecordData) => row.id === id && row.deletedAt)) &&
        saved.apiResourceTrash?.batches.some((batch: RecordData) =>
          !old.has(batch.id) && !batch.restoredAt &&
          batch.selectedTargetIds?.length === ids.length &&
          ids.every((id) => batch.selectedTargetIds.includes(id)),
        );
    },
  );
  for (const path of paths) controls.removed(path);
  w.say("已移到回收站");
}
