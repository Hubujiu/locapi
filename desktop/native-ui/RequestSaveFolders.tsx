import { computed, signal, View } from "nsh";
import { DropdownItem, Glyph, Label, TooltipBubble, caption, colors, row } from "./controls";
import { MenuDivider, SearchField } from "./primitives";
import { directoryMoveChoices, directoryMoveDestinations, moveDirectorySelection } from "./directory-structure";
import { moveTreeResources, treeResourceMove } from "./workspace-tree-move";
import type { RecordData, Workspace } from "./workspace";

function moveIntent(owner: RecordData, request: RecordData) {
  return treeResourceMove(owner, {
    key: "http/" + request.id,
    name: request.name,
    parent: request.folder || "",
    path: request.folder || "",
    item: { ...request, kind: "http" },
  });
}

export function requestFolders(owner: RecordData, request: RecordData) {
  const folders = directoryMoveDestinations(owner, !!request.nativeInheritance);
  return folders.map(([value, name]) => ({
    value,
    label: value ? name : caption(name),
  }));
}

export function changeDesignFolder(w: Workspace, folder: string) {
  const owner = w.project(), request = w.current();
  if (!owner || !request || (request.folder || "") === folder) return;
  if (request.nativeInheritance) {
    w.act(() => saveToFolder(w, request.id, owner.id, folder));
    return;
  }
  // Keep the source folder even if its last implicit child moves out.
  const previous = request.folder;
  const patch = previous && !owner.folders?.includes(previous)
    ? { folders: [...(owner.folders || []), previous] }
    : {};
  w.edit({ folder }, patch);
}

async function saveToFolder(w: Workspace, id: string, projectId: string, destination: string) {
  const owner = w.project(), request = w.current();
  if (!owner || owner.id !== projectId || !request || request.id !== id)
    throw Error("目标接口已变化，请重新选择");
  if ((request.folder || "") === destination) return w.save();
  const { intent, affected } = moveIntent(owner, request);
  if (!directoryMoveChoices(intent).some(([path]) => path === destination))
    throw Error("目标目录已变化，请重新选择");
  if (request.nativeInheritance) {
    // The server owns the imported parent/child graph. A plain PUT cannot
    // update the binding and would break inherited headers and auth.
    await moveDirectorySelection(w, intent, affected, destination,
      () => w.project() === owner && w.selected() === id);
    w.say(caption("已保存到本地"));
    return;
  }
  await w.saveStagedProject(owner, {
    apply: (live) => {
      // Reapply just the move, preserving edits made while the save was in flight.
      const current = live.requests.find((item: RecordData) => item.id === id && !item.deletedAt);
      if (!current || (current.folder || "") !== (request.folder || "")) return live;
      return moveTreeResources(live, affected, destination);
    },
    verify: (saved) => {
      const matches = saved.requests.filter((item: RecordData) => item.id === id && !item.deletedAt);
      return matches.length === 1 && (matches[0].folder || "") === destination;
    },
    error: "服务未确认接口保存目录",
  });
}

export function RequestSaveFolders(p: {
  w: Workspace;
  folder?: string;
  save?: (folder: string) => void;
}) {
  const w = p.w;
  const search = signal("");
  const id = w.selected(), projectId = w.project()?.id;
  const folders = computed(() => {
    const owner = w.project(), request = p.save ? { folder: p.folder } : w.current();
    return owner && request ? requestFolders(owner, request) : [];
  });
  const matches = computed(() => {
    const needle = search().trim().toLowerCase();
    return folders().filter(({ label }) => label.toLowerCase().includes(needle));
  });
  return (
    <>
      <View style={{ padding: 4 }}>
        <SearchField id="save-folder-search" label="搜索目录选项" placeholder="请输入"
          value={search()} change={search.set} height={30} />
      </View>
      <If when={!matches().length}>
        {() => <Label color={colors().muted} style={{ padding: 8 }}>{caption("没有匹配的目录选项")}</Label>}
      </If>
      <Each of={matches()} key={(folder) => folder.value}>
        {(folder) => {
          const selected = () => ((p.save ? p.folder : w.current()?.folder) || "") === folder().value;
          return (
            <DropdownItem testID={"save-folder-" + (folder().value ? "path-" + folder().value : "root")}
              accessibilityLabel={folder().label}
              role="menuitemradio" checked={selected()} indicatorStyle={{ display: "none" }}
              disabled={w.saving() || !!w.running() || w.lifecycle()}
              onSelect={() => {
                const path = folder().value;
                if (p.save) p.save(path);
                else w.act(() => saveToFolder(w, id, projectId, path));
              }}
              style={{ ...row, minHeight: 30, gap: 6, paddingHorizontal: 8 }}>
              <Glyph name="folder" size={14} color={colors().secondary} />
              <View style={{ flex: 1, minWidth: 0 }} tooltip={<TooltipBubble text={folder().label} />}>
                <Label color={selected() ? colors().link : colors().text}>{folder().label}</Label>
              </View>
              <If when={selected()}>{() => <Glyph name="check" size={12} color={colors().blue} />}</If>
            </DropdownItem>
          );
        }}
      </Each>
      <If when={!p.save}>{() => <MenuDivider />}</If>
    </>
  );
}
