import { cornerRadius, sidebarRowGap } from "../../src/shared/workbench-geometry.js";
import { computed, effect, signal, View } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  workspaceTreeGroups,
  workspaceTreeItems,
} from "../../src/shared/workspace-tree-items.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { interfaceStatuses, resolveInterfaceStatus } from "../../src/shared/interface-status-model.js";
import {
  DropdownItem,
  DropdownMenu,
  Button,
  DualGlyph,
  Glyph,
  Label,
  StatusDot,
  TooltipBubble,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { MenuDivider, protocolBadgeColor } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

type TreeRow = {
  key: string;
  depth: number;
  path: string;
  count?: number;
  open?: boolean;
  name: string;
  item?: RecordData;
};

function treeBadge(item: RecordData) {
  const kind = item.kind;
  const ink = protocolBadgeColor(
    item.graphqlEditorVersion === 1
      ? "GQL"
      : kind === "http"
        ? item.method
        : kind,
  );
  return {
    ink,
    fill: ink + (colors().bg === "#ffffff" ? "1c" : "29"),
    text: kind === "socketio" ? "IO" : item.label,
  };
}

const requestActions = [
  ["clone", "copy-request", "克隆", ""],
  ["trash", "delete", "删除", "divider"],
];

const folderActions = [
  ["create", "folder-add", "新建", ""],
  ["paste", "import-paste", "粘贴接口/文本", ""],
  ["share", "share", "分享", "divider"],
  ["move", "folder-move", "移动至", "divider"],
  ["copy", "copy-request", "复制", ""],
  ["edit", "edit", "编辑", ""],
  ["trash", "delete", "删除", "divider"],
];

const treeRowHeight = 30;
const actionSize = 24;
const actionInset = 6;
const actionTop = (treeRowHeight - actionSize) / 2;
const actionStep = actionSize + sidebarRowGap;

function TreeRowMenu(p: {
  folder?: boolean;
  name: string;
  visible: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  focus: (on: boolean) => void;
  choose: (action: string, trigger: any) => void;
}) {
  let trigger: any, first: any;
  const actions = p.folder ? folderActions : requestActions;
  function openAtFirst() {
    p.setOpen(true);
  }
  effect(() => {
    if (p.open)
      requestAnimationFrame(() => {
        if (p.open) first?.focus();
      });
  });
  return (
    <View
      style={{
        position: "absolute",
        right: actionInset,
        top: actionTop,
        width: actionSize,
        height: actionSize,
      }}
    >
      <DropdownMenu
        open={p.open}
        align="end"
        offset={-9}
        margin={4}
        onOpenChange={(e) => {
          if (e.open) openAtFirst();
          else {
            p.setOpen(false);
            if (e.reason === "cancel")
              requestAnimationFrame(() => trigger?.focus());
          }
        }}
        trigger={
          <View
            role="button"
            focusable
            ref={(v) => (trigger = v)}
            accessibilityLabel={
              p.folder
                ? p.name + " 的目录操作"
                : caption("更多操作") + "：" + p.name
            }
            accessibilityState={{ expanded: p.open }}
            tooltip={
              p.open ? undefined : <TooltipBubble text={caption("更多操作")} />
            }
            captureKeys={["ArrowDown"]}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") openAtFirst();
            }}
            onFocus={() => p.focus(true)}
            onBlur={() => p.focus(false)}
            style={{
              ...row,
              width: actionSize,
              height: actionSize,
              borderRadius: cornerRadius,
              justifyContent: "center",
              cursor: "pointer",
              opacity: p.visible || p.open ? 1 : 0,
            }}
            hoverStyle={{ backgroundColor: colors().hover }}
            focusVisibleStyle={{
              outlineColor: colors().blue,
              outlineWidth: 2,
              outlineOffset: -2,
            }}
          >
            <Glyph name="more" size={14} />
          </View>
        }
        popupStyle={{
          width: p.folder ? 172 : 140,
        }}
      >
        <Each of={actions} key={(v) => v[0]}>
          {(action, index) => (
            <View>
              <If when={action()[3] === "divider"}>
                {() => <MenuDivider style={{ marginHorizontal: 0, marginVertical: 3 }} />}
              </If>
              <DropdownItem
                ref={(v) => {
                  if (index() === 0) first = v;
                }}
                testID={
                  "tree-" +
                  (p.folder ? "folder-" : "") +
                  "action-" +
                  action()[0]
                }
                accessibilityLabel={caption(action()[2])}
                style={{ ...row, height: 31, paddingHorizontal: 10, gap: 8 }}
                hoverStyle={{ backgroundColor: colors().hover }}
                focusVisibleStyle={{ backgroundColor: colors().hover }}
                onSelect={() => {
                  p.choose(action()[0], trigger);
                }}
              >
                <Glyph name={action()[1]} size={15} />
                <Label size={13}>{caption(action()[2])}</Label>
              </DropdownItem>
            </View>
          )}
        </Each>
      </DropdownMenu>
    </View>
  );
}

export function WorkspaceTree(p: {
  w: Workspace;
  indent: number;
  sidebarWidth: number;
  search: string;
  type: string;
  closed: string[];
  activeWire?: { id: string; kind: string };
  toggleFolder: (path: string) => void;
  openFolder: (path: string) => void;
  newInFolder: (path: string, anchor: any) => void;
  folderCommand: (path: string, action: string, anchor: any) => void;
  chooseHTTP: (id: string) => void;
  chooseDocument: (id: string) => void;
  chooseWire: (kind: string, id: string) => void;
  bindLocate: (fn: (kind: string, id: string) => void) => void;
  bindFolderFocus: (fn: (path: string) => void) => void;
}) {
  const w = p.w,
    hover = signal(""),
    focus = signal("");
  const refs = new Map<string, any>();
  const inventory = computed(() => {
    const owner = w.project();
    if (!owner) return [];
    const filtered = {
      ...owner,
      requests: w.listedRequests(),
      documents: w.visibleDocuments(),
      protocols: (owner.protocols || []).filter(
        (d: RecordData) => !d.deletedAt,
      ),
      settings: {
        ...owner.settings,
        grpcDefinitions: (owner.settings?.grpcDefinitions || []).filter(
          (d: RecordData) => !d.deletedAt,
        ),
        socketioDefinitions: (owner.settings?.socketioDefinitions || []).filter(
          (d: RecordData) => !d.deletedAt,
        ),
      },
    };
    return workspaceTreeItems(filtered, p.search, p.type);
  });
  const visible = computed(() => {
    const model = workspaceTreeGroups(w.project(), inventory());
    const result: TreeRow[] = [];
    const leaf = (item: RecordData, depth: number) =>
      result.push({
        key: item.kind + "/" + item.id,
        depth: Math.min(4, depth),
        path: item.folder || "",
        name: item.name,
        item,
      });
    const branch = (node: RecordData, depth: number) => {
      const open = !!p.search || !p.closed.includes(node.path);
      result.push({
        key: "folder/" + node.path,
        depth: Math.min(4, depth),
        path: node.path,
        name: node.name,
        count: model.counts.get(node.path) || 0,
        open,
      });
      if (!open) return;
      for (const item of model.byFolder.get(node.path) || [])
        leaf(item, depth + 1);
      for (const child of node.children) branch(child, depth + 1);
    };
    for (const item of model.root) if (item.kind === "document") leaf(item, 0);
    for (const node of model.branches) branch(node, 0);
    for (const item of model.root) if (item.kind !== "document") leaf(item, 0);
    return result;
  });
  function isSelected(r: TreeRow) {
    const item = r.item;
    if (!item) return w.pane() === "directory" && w.activeFolder() === r.path;
    switch (item.kind) {
      case "document":
        return w.pane() === "docs" && w.documentId() === item.id;
      case "http":
        return w.pane() === "apis" && !p.activeWire && w.selected() === item.id;
      default:
        return p.activeWire?.id === item.id && p.activeWire?.kind === item.kind;
    }
  }
  function activate(item: RecordData) {
    if (item.kind === "document") p.chooseDocument(item.id);
    else if (item.kind === "http") p.chooseHTTP(item.id);
    else p.chooseWire(item.kind, item.id);
  }
  let pendingLocate = "";
  function focusLocated(key: string) {
    const control = refs.get(key);
    if (pendingLocate !== key || !control) return;
    requestAnimationFrame(() => {
      if (pendingLocate !== key || refs.get(key) !== control) return;
      pendingLocate = "";
      if (!key.startsWith("folder/") && !visible().some((r) => r.key === key && isSelected(r)))
        return;
      control.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
      control.focus();
    });
  }
  p.bindLocate((kind, id) => {
    pendingLocate = kind + "/" + id;
    focusLocated(pendingLocate);
  });
  p.bindFolderFocus((path) => {
    pendingLocate = "folder/" + path;
    focusLocated(pendingLocate);
  });
  const actionVisible = (r: TreeRow) =>
    hover() === r.key || focus() === r.key || (!!r.item && isSelected(r));
  const compact = () => p.sidebarWidth <= 200;
  const textInset = () => compact() ? 18 : 28;
  const toggleWidth = () => compact() ? 14 : 20;
  return (
    <View
      testID="workspace-tree"
      accessibilityLabel={caption("全部接口")}
      style={{ gap: sidebarRowGap, paddingTop: sidebarRowGap }}
    >
      <Each of={visible()} key={(v) => v.key}>
        {(entry) => {
          const value = () => entry(),
            item = () => value().item!,
            folder = () => !value().item,
            depth = () => Math.min(
              value().depth * (compact() ? Math.min(12, p.indent) : p.indent),
              Math.max(0, p.sidebarWidth - 140),
            );
          const key = value().key;
          const badge = () => treeBadge(item());
          const status = () => item().kind === "document"
            ? undefined
            : resolveInterfaceStatus(interfaceStatuses(w.project()?.settings), item().statusId);
          const text = () => value().name || caption("未命名");
          const label = () =>
            item().graphqlEditorVersion === 1
              ? "GraphQL " + text()
              : item().kind === "socketio"
                ? "Socket.IO " + text()
                : text();
          const httpMenu = () =>
            !folder() &&
            item().kind === "http" &&
            !w.project()?.settings?.nativeInheritance;
          const menuOpen = signal(false);
          let add: any;
          return (
            <View
              onMouseEnter={() => hover.set(value().key)}
              onMouseLeave={() => hover.set("")}
              style={{
                height: treeRowHeight,
                minWidth: 0,
                borderRadius: cornerRadius,
                backgroundColor: isSelected(value())
                  ? colors().soft
                  : "transparent",
              }}
            >
              <If
                when={folder()}
                else={
                  <>
                    <View
                      testID={
                        (item().kind === "document"
                          ? "sidebar-document-"
                          : item().kind === "http"
                            ? "tree-request-"
                            : "tree-" + item().kind + "-") + item().id
                      }
                      ref={(v) => {
                        if (v) {
                          refs.set(key, v);
                          focusLocated(key);
                        } else refs.delete(key);
                      }}
                      role="button"
                      accessibilityLabel={label()}
                      accessibilityDescription={status() ? caption(status()!.name) : undefined}
                      accessibilityState={{ current: isSelected(value()) }}
                      tooltip={
                        !menuOpen() ? (
                          <TooltipBubble
                            text={text()}
                            wrap
                            maxWidth={296}
                            delay={p.sidebarWidth <= 200 ? 500 : 650}
                          />
                        ) : undefined
                      }
                      focusable
                      onFocus={() => focus.set(value().key)}
                      onBlur={() => focus.set("")}
                      onPress={() => {
                        refs.get(key)?.focus();
                        activate(item());
                      }}
                      onContextMenu={
                        httpMenu() ? () => menuOpen.set(true) : undefined
                      }
                      captureKeys={httpMenu() ? ["Shift+F10"] : undefined}
                      onKeyDown={(e) => {
                        if (httpMenu() && e.key === "F10" && e.modifiers.shift)
                          menuOpen.set(true);
                      }}
                      style={{
                        ...row,
                        height: treeRowHeight,
                        minWidth: 0,
                        paddingLeft: textInset() + depth(),
                        paddingRight: actionInset + (httpMenu() ? actionStep : sidebarRowGap),
                        borderRadius: cornerRadius,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: colors().hover }}
                      activeStyle={{ backgroundColor: colors().soft }}
                      focusVisibleStyle={{
                        outlineWidth: 2,
                        outlineOffset: -2,
                        outlineColor: colors().blue,
                      }}
                    >
                      <View style={{ minWidth: points(compact() ? 44 : 50), paddingRight: 6, flexShrink: 0, alignItems: "flex-start" }}>
                        <View
                          testID={"tree-badge-" + value().key}
                          style={{
                            height: 18,
                            paddingHorizontal: 5,
                            borderRadius: cornerRadius,
                            justifyContent: "center",
                            backgroundColor: badge().fill,
                          }}
                        >
                          <Label bold size={11} color={badge().ink}>
                            {badge().text}
                          </Label>
                        </View>
                      </View>
                      <Label
                        id={"tree-title-" + value().key}
                        size={14}
                        color={
                          isSelected(value()) || hover() === value().key
                            ? colors().text
                            : colors().secondary
                        }
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontWeight: isSelected(value()) ? "500" : "400",
                        }}
                      >
                        {text()}
                      </Label>
                      <If when={status()}>
                        {() => (
                          <View testID={"tree-status-" + value().key} style={{ marginLeft: 6, flexShrink: 0 }}>
                            <StatusDot color={status()!.color} />
                          </View>
                        )}
                      </If>
                    </View>
                    <If when={httpMenu()}>
                      {() => (
                        <TreeRowMenu
                          name={text()}
                          visible={actionVisible(value())}
                          open={menuOpen()}
                          setOpen={menuOpen.set}
                          focus={(on) => focus.set(on ? key : "")}
                          choose={(action) => {
                            const id = item().id;
                            if (
                              !httpMenu() ||
                              !w.listedRequests().some((r) => r.id === id)
                            )
                              return;
                            if (action === "clone")
                              w.act(() => w.clone(id, false, p.chooseHTTP));
                            else w.act(() => w.recycle(id));
                          }}
                        />
                      )}
                    </If>
                  </>
                }
              >
                {() => {
                  const path = () => value().path;
                  return (
                    <View
                      style={{
                        ...row,
                        height: treeRowHeight,
                        paddingLeft: textInset() - toggleWidth() - 4 + depth(),
                        minWidth: 0,
                      }}
                    >
                      <Button
                        id={"tree-toggle-" + path()}
                        title={
                          caption("折叠或展开目录") +
                          " " +
                          folderDisplayPath(path(), w.project()?.settings)
                        }
                        expanded={value().open}
                        style={{ width: toggleWidth(), height: treeRowHeight, paddingHorizontal: 0 }}
                        onPress={() => p.toggleFolder(path())}
                      >
                        <View
                          style={{
                            transform: [
                              { rotate: value().open ? "90deg" : "0deg" },
                            ],
                            transitionProperty: reduceAppMotion()
                              ? "none"
                              : "transform",
                            transitionTimingFunction: "spring(340, 24)",
                          }}
                        >
                          <Glyph
                            name="chevron-right"
                            size={12}
                            color={colors().text}
                          />
                        </View>
                      </Button>
                      <View
                        role="button"
                        focusable
                        accessibilityLabel={text()}
                        testID={"tree-folder-" + path()}
                        ref={(v) => {
                          if (v) {
                            refs.set(key, v);
                            focusLocated(key);
                          } else refs.delete(key);
                        }}
                        accessibilityState={{
                          expanded: !!value().open,
                          selected: isSelected(value()),
                        }}
                        onFocus={() => focus.set(value().key)}
                        onBlur={() => focus.set("")}
                        onPress={() => {
                          refs.get(key)?.focus();
                          p.openFolder(path());
                        }}
                        onContextMenu={() => menuOpen.set(true)}
                        captureKeys={["Shift+F10"]}
                        onKeyDown={(event) => {
                          if (event.key === "F10" && event.modifiers.shift)
                            menuOpen.set(true);
                        }}
                        style={{
                          ...row,
                          height: treeRowHeight,
                          flex: 1,
                          minWidth: 0,
                          gap: 4,
                          paddingLeft: 4,
                          paddingRight: actionInset + 2 * actionStep,
                          borderRadius: cornerRadius,
                          cursor: "pointer",
                        }}
                        hoverStyle={{ backgroundColor: colors().hover }}
                        focusVisibleStyle={{
                          outlineWidth: 2,
                          outlineOffset: -2,
                          outlineColor: colors().blue,
                        }}
                      >
                        <DualGlyph
                          name="folder"
                          selected={isSelected(value()) || !!value().open}
                          size={14}
                          color={colors().secondary}
                          selectedColor={colors().blue}
                        />
                        <Label
                          size={14}
                          style={{ marginLeft: 4, minWidth: 0, flexShrink: 1 }}
                        >
                          {text()}
                        </Label>
                        <Label
                          id={"tree-count-" + path()}
                          size={11}
                          color={colors().muted}
                        >
                          {"(" + value().count + ")"}
                        </Label>
                      </View>
                      <Button
                        id={"tree-add-" + path()}
                        title={"在 " + text() + " 中新建"}
                        icon="add"
                        size={14}
                        bind={(v) => (add = v)}
                        onFocusChange={(focused) =>
                          focus.set(focused ? value().key : "")
                        }
                        style={{
                          position: "absolute",
                          right: actionInset + actionStep,
                          top: actionTop,
                          width: actionSize,
                          height: actionSize,
                          paddingHorizontal: 0,
                          opacity: actionVisible(value()) || menuOpen() ? 1 : 0,
                        }}
                        onPress={() => p.newInFolder(path(), add)}
                      />
                      <TreeRowMenu
                        folder
                        name={text()}
                        visible={actionVisible(value())}
                        open={menuOpen()}
                        setOpen={menuOpen.set}
                        focus={(on) => focus.set(on ? key : "")}
                        choose={(action, trigger) =>
                          p.folderCommand(path(), action, trigger)
                        }
                      />
                    </View>
                  );
                }}
              </If>
            </View>
          );
        }}
      </Each>
      <If when={!!w.project() && !visible().length}>
        {() => (
          <Label
            wrap
            color={colors().muted}
            style={{ marginVertical: 6, padding: 8 }}
          >
            {caption(p.search || p.type !== "all" ? "没有匹配的项目内容。" : "项目暂无接口或文档。")}
          </Label>
        )}
      </If>
    </View>
  );
}
