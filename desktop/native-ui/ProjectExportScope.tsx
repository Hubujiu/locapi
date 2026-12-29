import { List, View, signal, windowSize } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { folderDisplayName } from "../../src/shared/folder-tree.js";
import {
  scopedExportKey,
  scopedExportLabels,
  scopedExportResourceGroups,
} from "../../src/shared/scoped-export-model.js";
import { UnderlineTabs } from "./UnderlineTabs";
import { Button, Check, Glyph, Label, caption, colors, row } from "./controls";
import { httpMethodColor } from "./http-method-colors";
import type { RecordData } from "./workspace";

export type ExportResource = { kind: string; id: string; name: string };
type ScopeFormat = "native" | "postman" | "swagger";
type ScopeRow = {
  resource: ExportResource;
  depth: number;
  children: ScopeRow[];
  targets: ExportResource[];
  method?: string;
};

const groups = [
  ...scopedExportResourceGroups,
  ["other", "其他资源", ["globals", "protocol-bundle", "collection-bundle"]],
] as [string, string, string[]][];

const folderKinds = new Set(["folder", "case-folder", "model-folder"]);
const label = (kind: string) =>
  caption(scopedExportLabels[kind as keyof typeof scopedExportLabels]);

export function projectExportScope(
  project: RecordData,
  resources: ExportResource[],
  format: ScopeFormat,
) {
  const byKind = new Map<string, Map<string, RecordData>>(
    Object.entries({
      api: project.requests,
      document: project.documents,
      case: project.cases,
      "case-folder": project.caseFolders,
      model: project.dictionary,
      "model-folder": project.modelFolders,
    }).map(([kind, records]) => [
      kind,
      new Map((records || []).map((item: RecordData) => [item.id, item])),
    ]),
  );
  const available = new Set(resources.map(scopedExportKey));
  const byParent = new Map<string, ExportResource[]>();
  const protocols = [
    ...(project.protocols || []),
    ...(project.settings?.grpcDefinitions || []),
    ...(project.settings?.socketioDefinitions || []),
  ].filter((item) => !item.deletedAt);
  const protocolFolders = new Set<string>();
  for (const { folder } of protocols) {
    if (!folder) continue;
    const parts = folder.split("/");
    for (let length = 1; length <= parts.length; length++)
      protocolFolders.add(parts.slice(0, length).join("/"));
  }
  for (const resource of resources) {
    const { kind, id } = resource;
    const source = byKind.get(kind)?.get(id);
    const parentKind = ["case", "model"].includes(kind) ? kind + "-folder" : kind;
    const parent =
      kind === "folder"
        ? { kind, id: id.slice(0, Math.max(0, id.lastIndexOf("/"))) }
        : kind === "api" || kind === "document"
          ? { kind: "folder", id: source?.folder }
          : { kind: parentKind, id: source?.parentId || source?.folderId };
    const key = parent.id && scopedExportKey(parent);
    if (!key || !available.has(key)) continue;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(resource);
  }
  const nested = new Set([...byParent.values()].flat().map(scopedExportKey));
  const visited = new Set<string>();
  function build(resource: ExportResource, depth: number): ScopeRow {
    const key = scopedExportKey(resource);
    visited.add(key);
    const children = (byParent.get(key) || [])
      .filter((item) => !visited.has(scopedExportKey(item)))
      .map((item) => build(item, depth + 1));
    const selectable =
      format === "native" ||
      resource.kind === "api" ||
      (format === "swagger" && resource.kind === "environment") ||
      (format === "postman" && resource.kind === "folder" && !protocolFolders.has(resource.id));
    return {
      resource:
        resource.kind === "folder"
          ? {
              ...resource,
              name: folderDisplayName(resource.id, project.settings),
            }
          : resource,
      depth,
      children,
      targets: children.length
        ? children.flatMap((child) => child.targets)
        : selectable
          ? [resource]
          : [],
      method: resource.kind === "api" ? byKind.get("api")?.get(resource.id)?.method : undefined,
    };
  }
  const visibleGroups: typeof groups = format === "swagger"
    ? [["interface", "接口", ["api", "folder"]], ["environment", "环境", ["environment"]]]
    : groups;
  return visibleGroups.map(([key, title, kinds]) => {
    const members = resources.filter(({ kind }) => kinds.includes(kind));
    const rows = members
      .filter((item) => !nested.has(scopedExportKey(item)))
      .map((item) => build(item, 0));
    for (const item of members) if (!visited.has(scopedExportKey(item))) rows.push(build(item, 0));
    return { key, title, rows, targets: rows.flatMap((row) => row.targets) };
  });
}

export function ProjectExportScope(p: {
  groups: ReturnType<typeof projectExportScope>;
  checked: Set<string>;
  toggle: (resources: ExportResource[], on: boolean) => void;
  pending: boolean;
  inline?: boolean;
  swagger?: boolean;
}) {
  const group = signal("interface"),
    closed = signal(new Set<string>());
  const current = () => p.groups.find(({ key }) => key === group()) || p.groups[0];
  const count = (targets: ExportResource[]) =>
    targets.filter((item) => p.checked.has(scopedExportKey(item))).length;
  function visible(rows: ScopeRow[]): ScopeRow[] {
    return rows.flatMap((entry) =>
      closed().has(scopedExportKey(entry.resource)) ? [entry] : [entry, ...visible(entry.children)],
    );
  }
  const entries = () => visible(current().rows);
  return (
    <View
      style={{
        gap: 12,
        ...(p.inline
          ? { marginTop: 5, paddingTop: 16, borderTopWidth: 1, borderColor: colors().line }
          : {}),
      }}
    >
      <Label bold>{caption("导出范围")}</Label>
      <View
        style={{
          borderColor: colors().line,
          borderWidth: 1,
          borderRadius: cornerRadius,
          minHeight: p.inline ? Math.max(215, windowSize().height - 430) : undefined,
          paddingBottom: 6,
        }}
      >
        <UnderlineTabs
          label="资源分组"
          prefix="scoped-export-tab-"
          items={p.groups
            .filter(({ key, rows }) => key !== "other" || rows.length)
            .map(({ key, title, targets }) => ({
              key,
              label: caption(title) + " (" + count(targets) + "/" + targets.length + ")",
            }))}
          value={current().key}
          onChange={group.set}
          height={38}
          gap={4}
          inset={8}
          tabPadding={10}
          fontSize={p.inline ? 14 : 13}
        />
        <If when={p.swagger && current().key === "environment"}>
          {() => (
            <Label size={12} wrap color={colors().secondary} style={{ marginHorizontal: 10, marginTop: 8 }}>
              {caption("所选环境仅导出服务的前置 URL。不会写入环境变量。")}
            </Label>
          )}
        </If>
        <Check
          size={p.inline ? 16 : 14}
          id="scoped-export-select-all"
          label={caption("全选资源")}
          checked={
            !!current().targets.length && count(current().targets) === current().targets.length
          }
          indeterminate={
            count(current().targets) > 0 && count(current().targets) < current().targets.length
          }
          disabled={p.pending || !current().targets.length}
          onChange={(on) => p.toggle(current().targets, on)}
          hoverable
          style={
            p.inline
              ? { marginHorizontal: 0, marginTop: 12, marginBottom: 4 }
              : { marginHorizontal: 8, marginVertical: 4 }
          }
        >
          <Label size={p.inline ? 14 : 13}>
            {caption("已选择 {count} 项").replace("{count}", String(count(current().targets)))}
          </Label>
        </Check>
        <If
          when={entries().length}
          else={
            <Label color={colors().muted} style={{ padding: 10 }}>
              {caption("此分组没有可选资源")}
            </Label>
          }
        >
          {() => (
            <List
              testID="scoped-export-group"
              each={entries()}
              keyExtractor={(entry) => scopedExportKey(entry.resource)}
              style={{
                height: p.inline
                ? Math.max(140, windowSize().height - (p.swagger && current().key === "environment" ? 556 : 520))
                  : Math.min(
                      entries().length * 30,
                      Math.max(120, Math.min(420, windowSize().height - 410)),
                    ),
                marginHorizontal: p.inline ? 0 : 8,
              }}
            >
              {(entry) => {
                const resource = () => entry().resource;
                const key = () => scopedExportKey(resource());
                const open = () => !closed().has(key());
                const checked = () => count(entry().targets);
                return (
                  <View
                    style={{
                      ...row,
                      height: 30,
                      paddingLeft: Math.min(entry().depth, 14) * 16,
                      minWidth: 0,
                    }}
                  >
                    <If when={entry().children.length} else={<View style={{ width: 22 }} />}>
                      {() => (
                        <Button
                          id={"scoped-export-toggle-" + resource().kind + "/" + resource().id}
                          title={caption("折叠或展开目录") + " " + resource().name}
                          expanded={open()}
                          onPress={() => {
                            const next = new Set(closed());
                            if (open()) next.add(key());
                            else next.delete(key());
                            closed.set(next);
                          }}
                          style={{
                            width: 22,
                            height: 28,
                            paddingHorizontal: 0,
                          }}
                        >
                          <View
                            style={{
                              transform: [{ rotate: open() ? "90deg" : "0deg" }],
                            }}
                          >
                            <Glyph name="chevron-right" size={12} />
                          </View>
                        </Button>
                      )}
                    </If>
                    <Check
                      size={p.inline ? 16 : 14}
                      id={"scoped-export-resource-" + resource().kind + "/" + resource().id}
                      label={label(resource().kind) + " " + resource().name}
                      checked={!!entry().targets.length && checked() === entry().targets.length}
                      indeterminate={checked() > 0 && checked() < entry().targets.length}
                      disabled={p.pending || !entry().targets.length}
                      onChange={(on) => p.toggle(entry().targets, on)}
                      hoverable
                      style={{ flex: 1, minWidth: 0, gap: 8 }}
                    >
                      <If when={folderKinds.has(resource().kind)}>
                        {() => <Glyph name="folder" size={15} color={colors().secondary} />}
                      </If>
                      <If when={entry().method}>
                        {() => (
                          <Label
                            size={12}
                            color={httpMethodColor(entry().method)}
                            style={p.inline ? { minWidth: 36, fontWeight: "600" } : undefined}
                          >
                            {entry().method}
                          </Label>
                        )}
                      </If>
                      <Label size={p.inline ? 14 : 13} style={{ minWidth: 0, flexShrink: 1 }}>
                        {resource().name}
                      </Label>
                    </Check>
                  </View>
                );
              }}
            </List>
          )}
        </If>
      </View>
    </View>
  );
}
