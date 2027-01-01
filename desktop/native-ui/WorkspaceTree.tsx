import type { createListFilters } from "./ListFilters";
import { sidebarRowGap } from "../../src/shared/workbench-geometry.js";
import { cornerRadius } from "./theme";
import { computed, effect, signal, View, windowSize, type ScrollRef, type ViewRef } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  workspaceTreeEntries,
  workspaceTreeItems,
} from "../../src/shared/workspace-tree-items.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { interfaceStatuses, resolveInterfaceStatus } from "../../src/shared/interface-status-model.js";
import {
  iconSize,
  DropdownItem,
  DropdownMenu,
  Button,
  Glyph,
  Label,
  StatusDot,
  TooltipBubble,
  caption,
  colors,
  mediumLabelWidth,
  points,
  row,
} from "./controls";
import { MenuDivider, MethodBadge, methodFontSize, methodWeight } from "./primitives";
import { workspaceTreeDrag } from "./workspace-tree-drag";
import { nestTCPMethods, type WorkspaceTreeDrop, type WorkspaceTreeEntry } from "./workspace-tree-move";
import type { RecordData, Workspace } from "./workspace";

type TreeRow = WorkspaceTreeEntry & {
  depth: number;
  open?: boolean;
  lastVisibleKey?: string;
};

const requestActions = [
  ["share", "share", "分享", ""],
  ["curl", "generate-code", "复制为cURL", ""],
  ["move", "folder-move", "移动至", "divider"],
  ["copy", "copy-request", "复制", ""],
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

const actionSize = 24;
const actionInset = 4;
const treeRowHeight = () => windowSize().width > 900 ? Math.max(26, points(22)) : 36;
const actionTop = () => (treeRowHeight() - actionSize) / 2;
const actionStep = actionSize + sidebarRowGap;

function TreeRowMenu(p: {
  folder?: boolean;
  disableClone?: boolean;
  kind?: string;
  tcpClient?: boolean;
  rowKey: string;
  name: string;
  visible: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  choose: (action: string, trigger: any) => void;
}) {
  let trigger: any, first: any;
  const hovered = signal(false);
  const actions = () => {
    if (p.folder) return folderActions;
    if (p.kind === "tcp" && !p.tcpClient)
      return requestActions.filter(([action]) => ["share", "clone", "trash"].includes(action));
    if (p.kind === "http" || p.kind === "sse") return requestActions;
    const standard = requestActions.filter(([action]) => action !== "curl");
    return p.tcpClient ? [["method", "folder-add", "新建TCP方法", ""], ...standard] : standard;
  };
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
        top: actionTop(),
        width: actionSize,
        height: actionSize,
      }}
    >
      <DropdownMenu
        open={p.open}
        align="start"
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
              p.visible && !p.open ? <TooltipBubble text={caption("更多操作")} /> : undefined
            }
            captureKeys={["ArrowDown"]}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") openAtFirst();
            }}
            style={{
              ...row,
              width: actionSize,
              height: actionSize,
              borderRadius: cornerRadius,
              justifyContent: "center",
              cursor: "pointer",
            }}
            onMouseEnter={() => hovered.set(true)}
            onMouseLeave={() => hovered.set(false)}
            focusVisibleStyle={{
              outlineColor: colors().blue,
              outlineWidth: 2,
              outlineOffset: -2,
            }}
          >
            <If when={p.visible}>
              {() => (
                <View testID={"tree-more-" + p.rowKey}>
                  <Glyph name="more" size={14} color={hovered() ? colors().link : colors().muted} />
                </View>
              )}
            </If>
          </View>
        }
        popupStyle={{
          width: p.folder ? 172 : 140,
        }}
      >
        <Each of={actions()} key={(v) => v[0]}>
          {(action, index) => (
            <View>
              <If when={action()[3] === "divider"}>
                {() => <MenuDivider style={{ marginHorizontal: 0, marginVertical: 4 }} />}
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
                disabled={action()[0] === "clone" && p.disableClone}
                style={{ ...row, height: 31, paddingHorizontal: 12, gap: 8 }}
                hoverStyle={{ backgroundColor: colors().hover }}
                focusVisibleStyle={{ backgroundColor: colors().hover }}
                onSelect={() => {
                  p.choose(action()[0], trigger);
                }}
              >
                <Glyph name={action()[1]} size={15} />
                <Label size={14}>{caption(action()[2])}</Label>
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
  compact: boolean;
  search: string;
  filters: ReturnType<typeof createListFilters>;
  closed: string[];
  viewport: () => ScrollRef | undefined;
  scrollY: () => number;
  canDrag: () => boolean;
  drop: (owner: RecordData, source: WorkspaceTreeEntry, target: WorkspaceTreeDrop) => void;
  activeWire?: { id: string; kind: string };
  toggleFolder: (path: string) => void;
  openFolder: (path: string) => void;
  newInFolder: (path: string, anchor: any) => void;
  folderCommand: (path: string, action: string, anchor: any) => void;
  requestCommand: (source: WorkspaceTreeEntry, action: string, anchor: ViewRef) => void;
  chooseHTTP: (id: string) => void;
  chooseDocument: (id: string) => void;
  chooseWire: (kind: string, id: string) => void;
  bindLocate: (fn: (kind: string, id: string) => void) => void;
  bindFolderFocus: (fn: (path: string) => void) => void;
}) {
  const w = p.w,
    hover = signal("");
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
    return workspaceTreeItems(filtered, p.search, "all").filter(p.filters.matches);
  });
  const expandedTCP = signal(new Set<string>());
  const tcpKey = (id: string) => w.project()?.id + "/" + id;
  function expandClient(id: string, open: boolean) {
    const next = new Set(expandedTCP());
    if (open) next.add(tcpKey(id));
    else next.delete(tcpKey(id));
    expandedTCP.set(next);
  }
  const visible = computed(() => {
    const searching = !!p.search || p.filters.active();
    const project = w.project();
    const entries: WorkspaceTreeEntry[] = workspaceTreeEntries(
      searching ? { ...project, folders: [] } : project,
      inventory(),
    );
    const result: TreeRow[] = [];
    function append(rows: WorkspaceTreeEntry[], depth: number) {
      for (const row of nestTCPMethods(rows, project)) {
        const open = row.children
          ? searching || (row.item ? expandedTCP().has(tcpKey(row.item.id)) : !p.closed.includes(row.path))
          : undefined;
        const entry: TreeRow = { ...row, depth: Math.min(4, depth), open };
        result.push(entry);
        if (open) {
          append(row.children!, depth + 1);
          entry.lastVisibleKey = result.at(-1)?.key;
        }
      }
    }
    append(entries, 0);
    return result;
  });
  let treeView: ViewRef | undefined;
  const drag = workspaceTreeDrag({
    rowHeight: treeRowHeight,
    owner: w.project,
    tree: () => treeView,
    viewport: () => p.viewport(),
    scrollY: () => p.scrollY(),
    rows: visible,
    canStart: () => p.canDrag(),
    focus: (key) => refs.get(key)?.focus(),
    drop: (owner, source, target) => {
      if (!reduceAppMotion()) treeView?.animateLayout({ type: "spring", duration: 250 });
      p.drop(owner, source, target);
    },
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
    if (kind === "tcp") {
      const parent = w.project()?.settings?.tcpWorkspaces?.[id]?.parentId;
      if (parent) expandClient(parent, true);
    }
    pendingLocate = kind + "/" + id;
    focusLocated(pendingLocate);
  });
  p.bindFolderFocus((path) => {
    pendingLocate = "folder/" + path;
    focusLocated(pendingLocate);
  });
  const textInset = () => p.compact ? 24 : 28;
  const tightRow = () => p.compact && p.sidebarWidth <= points(200);
  const badgeLabel = (item: NonNullable<WorkspaceTreeEntry["item"]>) =>
    item.kind === "socketio" ? "IO" : item.label || item.method || item.kind;
  const methodColumn = computed(() => {
    const labels = new Set<string>();
    for (const entry of visible()) if (entry.item) labels.add(badgeLabel(entry.item));
    let width = points(36);
    for (const label of labels) {
      const size = points(methodFontSize(tightRow()));
      width = Math.max(width, Math.ceil(mediumLabelWidth(label, size, methodWeight)) + 2);
    }
    return width + (tightRow() ? 6 : 10);
  });
  const toggleWidth = () => p.compact ? 20 : 24;
  const rowIndent = (rowDepth: number) => Math.min(
    rowDepth * (p.compact ? Math.min(12, p.indent) : p.indent),
    Math.max(12, 4 * Math.floor((p.sidebarWidth - points(154)) / 4)),
  );
  const insertionLine = computed(() => {
    const target = drag.target();
    if (!target || target.position === "inside") return null;
    const row = visible().find((entry) => entry.key === target.target.key);
    if (!row) return null;
    return {
      key: target.position === "after" ? row.lastVisibleKey || row.key : row.key,
      position: target.position,
      left: rowIndent(row.depth),
    };
  });
  return (
    <View
      testID="workspace-tree"
      accessibilityLabel={caption("全部接口")}
      ref={(v) => { treeView = v; }}
      style={{ gap: sidebarRowGap, paddingTop: sidebarRowGap }}
    >
      <Each of={visible()} key={(v) => v.key}>
        {(entry) => {
          const value = () => entry(),
            item = () => value().item!,
            folder = () => !value().item,
            depth = () => rowIndent(value().depth);
          const key = value().key;
          const disclosureFocused = signal(false);
          const menuOpen = signal(false);
          const focused = signal(false);
          const hovered = () => !drag.active() && hover() === key;
          const showActions = () => !drag.active() && (hovered() || focused() || menuOpen());
          const highlighted = () => hovered() && !isSelected(value());
          const dragging = () => drag.active()?.source.key === key;
          const insert = () => {
            const marker = insertionLine();
            return marker?.key === key ? marker : null;
          };
          const receiving = () => {
            const target = drag.target();
            return target?.position === "inside" && target.key === key;
          };
          const dragHandlers = drag.handlers(value);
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
          const resourceMenu = () => !folder() && !!item().id;
          const tcpClient = () => {
            if (item().kind !== "tcp") return false;
            const meta = w.project()?.settings?.tcpWorkspaces?.[item().id];
            return !!meta && !meta.parentId;
          };
          let add: any;
          return (
            <View
              testID={"tree-row-" + key}
              onFocusIn={() => focused.set(true)}
              onFocusOut={() => focused.set(false)}
              onMouseEnter={() => hover.set(key)}
              onMouseLeave={() => { if (hover() === key) hover.set(""); }}
              style={{
                height: treeRowHeight(),
                minWidth: 0,
                borderRadius: cornerRadius,
                backgroundColor: receiving() ? colors().soft : isSelected(value())
                  ? colors().navActive
                  : folder() && disclosureFocused()
                    ? colors().hover
                    : "transparent",
                opacity: dragging() ? 0.52 : 1,
                outlineWidth: receiving() ? 1 : 0,
                outlineOffset: -1,
                outlineColor: colors().blue,
                transitionProperty: reduceAppMotion() ? "none" : "background-color, opacity",
                transitionDuration: 130,
              }}
            >
              <If
                when={folder()}
                else={
                  <>
                    <View
                      {...dragHandlers}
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
                        !menuOpen() && !drag.active() ? (
                          <TooltipBubble
                            text={text()}
                          />
                        ) : undefined
                      }
                      focusable
                      onPress={(event) => {
                        if (drag.consumesPress(key, event.clickCount)) return;
                        refs.get(key)?.focus();
                        if (tcpClient()) expandClient(item().id, true);
                        activate(item());
                      }}
                      onContextMenu={
                        resourceMenu() ? () => menuOpen.set(true) : undefined
                      }
                      captureKeys={drag.active() ? ["Escape"] : resourceMenu() ? ["Shift+F10"] : undefined}
                      onKeyDown={(e) => {
                        if (e.key === "Escape" && drag.active()) drag.cancel();
                        if (resourceMenu() && e.key === "F10" && e.modifiers.shift)
                          menuOpen.set(true);
                      }}
                      style={{
                        ...row,
                        height: treeRowHeight(),
                        minWidth: 0,
                        paddingLeft: (tightRow() && !tcpClient() ? 2 : textInset()) + depth(),
                        paddingRight: actionInset,
                        borderRadius: cornerRadius,
                        cursor: dragging() ? "grabbing" : "pointer",
                      }}
                      activeStyle={{ backgroundColor: colors().soft }}
                      focusVisibleStyle={{
                        outlineWidth: 2,
                        outlineOffset: -2,
                        outlineColor: colors().blue,
                      }}
                    >
                      <View style={{ width: methodColumn(), flexShrink: 0, alignItems: "flex-start" }}>
                        <MethodBadge
                          id={"tree-badge-" + value().key}
                          size={tightRow() ? "sm" : "md"}
                          method={item().graphqlEditorVersion === 1 ? "GQL" : item().kind === "http" ? item().method : item().kind}
                          label={badgeLabel(item())}
                          style={{ height: 24 }}
                        />
                      </View>
                      <Label
                        id={"tree-title-" + value().key}
                        size={14}
                        color={
                          isSelected(value()) ? colors().text
                            : hovered() ? colors().link : colors().secondary
                        }
                        style={{
                          flex: 1,
                          textOverflow: "ellipsis-middle",
                          minWidth: 0,
                          fontWeight: isSelected(value()) ? "500" : "400",
                        }}
                      >
                        {text()}
                      </Label>
                      <If when={status() || resourceMenu()}>
                        {() => (
                          <View
                            style={{
                              ...row,
                              width: actionSize,
                              height: actionSize,
                              justifyContent: "center",
                              marginLeft: tightRow() ? 0 : 4,
                              flexShrink: 0,
                            }}
                          >
                            <If when={status() && !(resourceMenu() && showActions())}>
                              {() => (
                                <View testID={"tree-status-" + key}>
                                  <StatusDot color={status()!.color} />
                                </View>
                              )}
                            </If>
                          </View>
                        )}
                      </If>
                    </View>
                    <If when={tcpClient()}>
                      {() => (
                        <Button
                          id={"tree-tcp-toggle-" + item().id}
                          title={caption("折叠或展开 TCP 方法") + " " + text()}
                          expanded={!!value().open}
                          style={{
                            position: "absolute",
                            left: depth(),
                            top: 0,
                            width: toggleWidth(),
                            height: treeRowHeight(),
                            paddingHorizontal: 0,
                          }}
                          onPress={() => expandClient(item().id, !value().open)}
                        >
                          <View style={{ transform: [{ rotate: value().open ? "90deg" : "0deg" }] }}>
                            <Glyph name="chevron-right" size={12} />
                          </View>
                        </Button>
                      )}
                    </If>
                    <If when={resourceMenu()}>
                      {() => (
                        <TreeRowMenu
                          rowKey={key}
                          name={text()}
                          kind={item().kind}
                        tcpClient={tcpClient()}
                        disableClone={item().kind === "http" && !!w.project()?.settings?.nativeInheritance}
                          visible={showActions()}
                          open={menuOpen()}
                          setOpen={menuOpen.set}
                          choose={(action, trigger) => {
                            const id = item().id;
                            if (!resourceMenu()) return;
                            if (item().kind !== "http") {
                              p.requestCommand(value(), action, trigger);
                              return;
                            }
                            if (!w.listedRequests().some((r) => r.id === id)) return;
                            if (action === "clone")
                              w.act(() => w.clone(id, false, p.chooseHTTP));
                            else if (action === "trash") w.act(() => w.recycle(id));
                            else p.requestCommand(value(), action, trigger);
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
                        height: treeRowHeight(),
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
                        pointerHighlight={false}
                        activeStyle={{ backgroundColor: colors().blue + "18" }}
                        onFocusChange={disclosureFocused.set}
                        style={{ width: toggleWidth(), height: treeRowHeight(), paddingHorizontal: 0 }}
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
                            color={highlighted() ? colors().link : colors().text}
                          />
                        </View>
                      </Button>
                      <View
                        {...dragHandlers}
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
                        tooltip={
                          !menuOpen() && !drag.active() ? (
                            <TooltipBubble
                              text={text()}
                            />
                          ) : undefined
                        }
                        onPress={(event) => {
                          if (drag.consumesPress(key, event.clickCount)) return;
                          refs.get(key)?.focus();
                          p.openFolder(path());
                        }}
                        onContextMenu={() => menuOpen.set(true)}
                        captureKeys={drag.active() ? ["Escape"] : ["Shift+F10"]}
                        onKeyDown={(event) => {
                          if (event.key === "Escape" && drag.active()) drag.cancel();
                          if (event.key === "F10" && event.modifiers.shift)
                            menuOpen.set(true);
                        }}
                        style={{
                          ...row,
                          height: treeRowHeight(),
                          flex: 1,
                          minWidth: 0,
                          gap: 4,
                          paddingLeft: 4,
                          paddingRight:
                            showActions()
                              ? actionInset + 2 * actionStep
                              : actionInset,
                          borderRadius: cornerRadius,
                          cursor: dragging() ? "grabbing" : "pointer",
                        }}
                        focusVisibleStyle={{
                          outlineWidth: 2,
                          outlineOffset: -2,
                          outlineColor: colors().blue,
                        }}
                      >
                        <Glyph
                          name={value().open ? "folder-open" : "folder"}
                          size={iconSize.tool}
                          color={highlighted() ? colors().link : colors().secondary}
                        />
                        <Label
                          size={14}
                          color={highlighted() ? colors().link : colors().text}
                          style={{ marginLeft: 4, minWidth: 0, flexShrink: 1 }}
                        >
                          {text()}
                        </Label>
                        <Label
                          id={"tree-count-" + path()}
                          size={12}
                          color={colors().muted}
                          style={{ flexShrink: 0 }}
                        >
                          {"(" + value().count + ")"}
                        </Label>
                      </View>
                      <If when={showActions()}>
                        {() => (
                          <Button
                            id={"tree-add-" + path()}
                            hoverColor={colors().link}
                            title={"在 " + text() + " 中新建"}
                            icon="add"
                            size={14}
                            color={colors().muted}
                            bind={(v) => (add = v)}
                            style={{
                              position: "absolute",
                              right: actionInset + actionStep,
                              top: actionTop(),
                              width: actionSize,
                              height: actionSize,
                              paddingHorizontal: 0,
                            }}
                            onPress={() => p.newInFolder(path(), add)}
                          />
                        )}
                      </If>
                      <TreeRowMenu
                        folder
                        rowKey={key}
                        name={text()}
                        visible={showActions()}
                        open={menuOpen()}
                        setOpen={menuOpen.set}
                        choose={(action, trigger) =>
                          p.folderCommand(path(), action, trigger)
                        }
                      />
                    </View>
                  );
                }}
              </If>
              <If when={insert()}>
                {() => (
                  <View
                    testID={"tree-drop-" + insert()!.position + "-" + key}
                    style={{ position: "absolute", zIndex: 1, left: insert()!.left, right: 4,
                      top: insert()!.position === "before" ? -2 : treeRowHeight(), height: 2,
                      borderRadius: 1, backgroundColor: colors().blue, pointerEvents: "none" }}
                  />
                )}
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
            style={{ marginVertical: 8, padding: 8 }}
          >
            {caption(p.search || p.filters.active() ? "没有匹配的项目内容。" : "项目暂无接口或文档。")}
          </Label>
        )}
      </If>
      <If when={drag.active() && drag.pointerInTree()}>
        {() => {
          const root = () => {
            const target = drag.target();
            return target?.position === "inside" && target.path === "";
          };
          const point = () => drag.pointerInTree()!;
          const badgeWidth = () => Math.min(186, point().width - 4);
          return (
            <View
              testID="tree-drag-preview"
              accessibilityElementsHidden
              style={{ ...row, pointerEvents: "none", position: "absolute", zIndex: 4,
                left: Math.max(0, Math.min(point().x + 10, point().width - badgeWidth())),
                top: Math.max(0, Math.min(point().y + 10, point().viewportBottom - 28)),
                maxWidth: badgeWidth(), height: 28,
                borderRadius: cornerRadius, paddingHorizontal: 8, gap: 4,
                backgroundColor: colors().surface, borderWidth: 1, borderColor: colors().line,
                boxShadow: reduceAppMotion() ? undefined : colors().shadow }}
            >
              <Glyph name={root() ? "folder-move" : drag.active()?.source.item ? "nav-apis" : "folder"} size={14} color={colors().blue} />
              <Label size={12} style={{ minWidth: 0, flexShrink: 1 }}>
                {root() ? caption("移到根目录") : drag.active()?.source.name || caption("未命名")}
              </Label>
            </View>
          );
        }}
      </If>
    </View>
  );
}
