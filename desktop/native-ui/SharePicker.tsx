import { createListFilters, ListFilters } from "./ListFilters";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, signal } from "nsh";
import { folderDisplayPath, folderTree } from "../../src/shared/folder-tree.js";
import {
  documentShareTypes,
  shareAssets,
} from "../../src/shared/document-share-model.js";
import {
  Button,
  Check,
  Label,
  colors,
  row,
} from "./controls";
import { EmptyState, MethodBadge, SearchField } from "./primitives";
import { interfaceStatuses, resolveInterfaceStatus } from "../../src/shared/interface-status-model.js";
import { InterfaceStatusMenu } from "./InterfaceStatusMenu";
import type { RecordData, Workspace } from "./workspace";

export function SharePicker(p: {
  w: Workspace;
  source: RecordData;
  refs: string[];
  change: (refs: string[]) => void;
}) {
  const query = signal(""),
    closed = signal<string[]>([]);
  const assets: RecordData[] = shareAssets(p.source);
  const statuses = interfaceStatuses(p.source.settings);
  const status = signal("");
  const filters = createListFilters([
    { key: "kind", label: "接口类型", options: documentShareTypes.slice(3) },
    { key: "folder", label: "接口目录", value: (a) => folderDisplayPath(a.folder || "", p.source.settings) || "根目录" },
  ], () => assets);
  const visible = () =>
    assets.filter(
      (a) =>
        filters.matches(a) &&
      (!status() || (a.kind !== "document" && resolveInterfaceStatus(statuses, a.statusId)?.id === status())) &&
        (a.name + " " + folderDisplayPath(a.folder || "", p.source.settings))
          .toLowerCase()
          .includes(query().trim().toLowerCase()),
    );
  function toggle(refs: string[]) {
    const current = new Set(p.refs),
      all = refs.every((r) => current.has(r));
    for (const r of refs)
      if (all) current.delete(r);
      else current.add(r);
    p.change([...current]);
  }
  const within = (folder: string) =>
    visible().filter(
      (a) =>
        !folder || a.folder === folder || a.folder?.startsWith(folder + "/"),
    );
  function check(items: () => RecordData[], label: string) {
    const all = () =>
        items().length > 0 && items().every((a) => p.refs.includes(a.ref)),
      some = () => items().some((a) => p.refs.includes(a.ref));
    return (
      <Check
        layout="cell"
        label={label}
        checked={all()}
        indeterminate={!all() && some()}
        disabled={!items().length}
        onChange={() => toggle(items().map((a) => a.ref))}
      />
    );
  }
  const roots = folderTree(
    [
      ...(p.source.folders || []),
      ...assets.flatMap((a) => (a.folder ? [a.folder] : [])),
    ],
    p.source.settings,
  );
  const showFolder = (path: string) =>
    within(path).length > 0 ||
    (!status() && !filters.active() &&
      folderDisplayPath(path, p.source.settings)
        .toLowerCase()
        .includes(query().trim().toLowerCase()));
  function items(folder: string, depth: number, group = "all") {
    return (
      <Each
        of={visible().filter(
          (a) =>
            (a.folder || "") === folder &&
            (group === "all" ||
              (group === "documents") === (a.kind === "document")),
        )}
        key={(a) => a.ref}
      >
        {(a) => (
          <View
            style={{
              ...row,
              minHeight: 30,
              gap: 7,
              paddingLeft: 4 + depth * 18,
            }}
          >
            <Check
              layout="cell"
              label={"选择 " + a().name}
              checked={p.refs.includes(a().ref)}
              onChange={() => toggle([a().ref])}
            />
            <MethodBadge method={a().label} compact />
            <Button
              label={a().name}
              listItem
              style={{ flex: 1, justifyContent: "flex-start" }}
              onPress={() => toggle([a().ref])}
            />
          </View>
        )}
      </Each>
    );
  }
  function folders(nodes: any[], depth: number): any {
    return (
      <Each of={nodes.filter((n) => showFolder(n.path))} key={(n) => n.path}>
        {(n) => (
          <View>
            <View
              style={{
                ...row,
                minHeight: 32,
                paddingLeft: 4 + depth * 18,
                backgroundColor: colors().subtle,
                borderRadius: cornerRadius,
              }}
            >
              {check(() => within(n().path), "选择目录 " + n().name)}
              <Button
                icon={!query().trim() && closed().includes(n().path) ? "chevron-right" : "chevron-down"}
                label={n().name + " (" + within(n().path).length + ")"}
                expanded={!!query().trim() || !closed().includes(n().path)}
                listItem
                onPress={() =>
                  !query().trim() &&
                  closed.set(
                    closed().includes(n().path)
                      ? closed().filter((v) => v !== n().path)
                      : [...closed(), n().path],
                  )
                }
              />
            </View>
            <If when={!!query().trim() || !closed().includes(n().path)}>
              {() => (
                <View>
                  {items(n().path, depth + 1)}
                  {folders(n().children, depth + 1)}
                </View>
              )}
            </If>
          </View>
        )}
      </Each>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 7 }}>
        <SearchField
          label="搜索目录或接口"
          value={query()}
          change={query.set}
          placeholder="目录/接口"
          height={34}
          style={{ flex: 1 }}
        />
        <InterfaceStatusMenu
          w={p.w}
          settings={p.source.settings}
          filter
          id="share-picker-status"
          compact={false}
          value={status()}
          change={status.set}
        />
        <ListFilters id="share-picker-filters" state={filters} count={visible().length} />
      </View>
      <View style={{ ...row, gap: 4 }}>
        {check(visible, "全选筛选结果")}
        <Label tabular>{"已选择 " + p.refs.length + " 项"}</Label>
      </View>
      {items("", 0, "documents")}
      {folders(roots, 0)}
      {items("", 0, "other")}
      <If when={!visible().length && !roots.some((n) => showFolder(n.path))}>
        {() => (
          <EmptyState
            compact
            icon="search"
            title="无匹配内容"
            description="调整搜索词或接口类型筛选后再试。"
          />
        )}
      </If>
    </View>
  );
}
