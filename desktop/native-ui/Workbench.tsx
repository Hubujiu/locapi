import { TreeActions } from "./TreeActions";
import { createListFilters, ListFilters } from "./ListFilters";
import { InterfaceStatusMenu } from "./InterfaceStatusMenu";
import { interfaceStatuses, resolveInterfaceStatus } from "../../src/shared/interface-status-model.js";
import { codeFontFamily } from "./typography";
import { CodeField, CodePreview } from "./CodeEditor";
import { sidebarRowGap, sidebarWidthLimit } from "../../src/shared/workbench-geometry.js";
import { cornerRadius } from "./theme";
import { WorkspaceTree } from "./WorkspaceTree";
import { runRequestTreeCommand } from "./request-tree-command";
import { DirectoryStructureDialog } from "./DirectoryStructureDialog";
import { directoryDetails, saveDirectoryScopes } from "./directory-scopes";
import { directoryResourceList } from "../../src/shared/protocol-organization.js";
import type { DirectorySelection } from "./directory-batch";
import { directoryStructureIssue, moveDirectorySelection, type DirectoryStructureAction } from "./directory-structure";
import { moveTreeFolder, moveTreeResources, placeTreeSibling, treeResourceMove, type WorkspaceTreeDrop, type WorkspaceTreeEntry } from "./workspace-tree-move";
import { workspaceTreeItems, workspaceTreeTypes } from "../../src/shared/workspace-tree-items.js";
import {
  FolderActionDialog,
  insideFolder,
  pasteFolder,
  saveInheritedFolderLocation,
  type FolderIntent,
} from "./FolderActions";
import { openSavedShare } from "./share-data";
import { isDirectoryClipboard } from "../../src/shared/directory-clipboard.js";
import {
  EnvironmentCapsule,
  compactEnvironmentThreshold,
  WorkspaceTabBar,
  WorkspaceTabAdd,
  type WorkspaceTabNavigation,
  type WorkspaceTab,
} from "./WorkspaceTabs";
import { ProjectCreation } from "./ProjectCreation";
import { projectCreationState } from "./project-creation";
import { AppearanceButton, TopBar } from "./TopBar";
import { GrpcCreation, type GrpcDraft } from "./GrpcCreation";
import { ProjectImport } from "./ProjectImport";
import { WorkspaceWelcome } from "./WorkspaceWelcome";
import { adjacentTab } from "./DesignTabs";
import { wireTabBadges, wireTabTitles } from "../../src/shared/protocol-tab-model.js";
import {
  Animated,
  Clipboard,
  Scroll,
  View,
  cleanup,
  computed,
  createAnimatedValue,
  effect,
  keymap,
  platform,
  setColorScheme,
  signal,
  windowSize,
  type ViewRef,
  type ScrollRef,
  type ViewStyle,
} from "nsh";
import {
  ConfirmDialogHost,
  confirmDialog,
  confirmDialogOpen,
} from "./ConfirmDialog";
import { createWorkspace, type Pane, type RecordData } from "./workspace";
import {
  Button,
  Choice,
  Field,
  Glyph,
  TileGlyph,
  Label,
  caption,
  colors,
  configureGlobalChrome,
  locale,
  points,
  row,
  textScale,
} from "./controls";
import { createPlanState, copyPlanData, type NativePlans } from "./plan-state";
import { Plans } from "./Plans";
import {
  ProjectDialog,
  blurredDialogs,
  projectFormDepth,
} from "./ProjectDialog";
import { ShareEditor } from "./ShareEditor";
import { Appearance } from "./Appearance";
import { RequestPanels } from "./RequestPanels";
import { RequestEditor } from "./RequestEditor";
import {
  ProtocolEditor,
  createWireTab,
  protocolNames,
  saveWire,
  type Wire,
} from "./Protocols";
import { wireDescription, wireOrganization, wireExpectations } from "./wire-design";
import { ProjectSettings } from "./ProjectSettings";
import { EnvironmentManager } from "./EnvironmentManager";
import { Resources } from "./Resources";
import { RecycleBin } from "./RecycleBin";
import { CodeBlockSkeleton, WorkbenchShellSkeleton } from "./Skeleton";
import { NoticeToast, SearchField } from "./primitives";
import {
  reduceAppMotion,
  OriginSpringSurface,
  SPRING_BOUNCY,
  setAppMotionMode,
  motionPreference,
  SPRING_SMOOTH,
  SpringStage,
} from "./Motion";
import { activeFolderPaths, folderDisplayName } from "../../src/shared/folder-tree.js";

const pages: [Pane, string][] = [
  ["recent", "最近"],
  ["apis", "APIs"],
  ["docs", "文档"],
  ["dictionary", "字典"],
  ["settings", "配置"],
  ["git", "Git"],
  ["trash", "回收站"],
];

const createItems = [
  ["HTTP", "protocol-http"],
  ["Event Stream Request", "protocol-sse"],
  ["WebSocket", "protocol-ws"],
  ["Socket.IO", "protocol-socketio"],
  ["gRPC", "protocol-grpc"],
  ["GraphQL", "protocol-graphql"],
  ["TCP客户端", "protocol-tcp"],
  ["Markdown", "protocol-markdown"],
  ["目录", "folder-add"],
];
function CreateTile(p: {
  name: string;
  icon: string;
  wide?: boolean;
  import?: boolean;
  bind?: (ref: any) => void;
  onPress: () => void;
}) {
  const hue = () => {
    if (p.name === "Event Stream Request") {
      return colors().bg === "#ffffff" ? "#0891b2" : "#22d3ee";
    }
    if (["WebSocket", "目录"].includes(p.name)) return colors().amber;
    if (["Socket.IO", "TCP客户端"].includes(p.name)) return colors().green;
    if (["gRPC", "GraphQL"].includes(p.name)) {
      return colors().bg === "#ffffff" ? "#7846cb" : "#bba0ff";
    }
    return colors().blue;
  };
  return (
    <Button
      id={
        p.name === "HTTP"
          ? "new-request"
          : p.name === "目录"
            ? "new-folder"
            : undefined
      }
      title={p.name}
      outline
      bind={p.bind}
      style={{
        width: p.wide ? "100%" : "49%",
        height: 40,
        justifyContent: "flex-start",
        paddingHorizontal: 8,
        gap: 8,
        backgroundColor: p.import ? colors().subtle : colors().surface,
        borderColor: colors().line,
        borderRadius: cornerRadius + 4,
      }}
      hoverStyle={{
        backgroundColor: hue() + "0d",
        borderColor: hue() + "80",
        transform: reduceAppMotion() ? undefined : [{ translateY: -1 }],
      }}
      onPress={p.onPress}
    >
      <TileGlyph name={p.icon} size={28} color={hue()} />
      <Label style={{ flexShrink: 1, minWidth: 0 }}>{p.name}</Label>
    </Button>
  );
}
export function Workbench(
  p: {
    session?: string;
    desktop?: any;
    onWindowClose?: () => void;
  } = {},
) {
  configureGlobalChrome();
  const w = createWorkspace(
    p.session || globalThis.process?.env?.LOCAL_API_NATIVE_SESSION || "",
    p.desktop,
  );
  const planWorkspaces = new Map<string, NativePlans>();
  const planSeed = signal<RecordData | null>(null),
    seedName = signal("业务流程验证");
  function plans() {
    const owner = w.project()!.id;
    let state = planWorkspaces.get(owner);
    if (!state) {
      if (planWorkspaces.size >= 4) {
        for (const key of planWorkspaces.keys()) {
          if (key !== owner) planWorkspaces.delete(key);
        }
      }
      state = createPlanState(w, owner);
      planWorkspaces.set(owner, state);
    }
    return state;
  }
  function createRequestPlan() {
    dismiss();
    const request = w.current();
    if (request && w.project()) {
      seedName.set("业务流程验证");
      planSeed.set({
        project: w.project()!.id,
        request: copyPlanData(request),
      });
    }
  }
  const planState = () => planWorkspaces.get(w.project()?.id);
  const width = () => windowSize().width,
    expanded = signal(false),
    split = signal(false);
  const manualImport = signal<{
    project: string;
    pane: Pane;
    opener: any;
  } | null>(null);
  const creation = projectCreationState();
  const createDialog = signal<{ owner?: string; opener?: any } | null>(null);
  const environmentManager = signal<{ owner: string; opener?: ViewRef; initial?: "create" | "cookies" } | null>(null);
  function openEnvironmentManager(opener?: ViewRef, initial?: "create" | "cookies") {
    const owner = w.project()?.id;
    if (owner) environmentManager.set({ owner, opener, initial });
  }
  const exportReview = signal<null | (() => import("nsh").JSX.Element)>(null);
  const topMenuOpen = signal(false);
  // Window-sized drawers must sit outside the clipped workspace card.
  const requestPanel = signal<{ kind: "versions" | "code"; owner: string; opener?: ViewRef }>();
  const panelOwner = () => JSON.stringify([w.project()?.id, w.pane(), selectedTabKey()]);
  effect(() => {
    const active = requestPanel();
    if (active && active.owner !== panelOwner()) requestPanel.set(undefined);
  });
  function closeRequestPanel() {
    const opener = requestPanel()?.opener;
    requestPanel.set(undefined);
    requestAnimationFrame(() => opener?.focus());
  }
  const popup = signal(""),
    search = signal(""),
    treeSearchFocused = signal(false),
    projectSearch = signal(""),
    input = signal("");
  const treeStatus = signal("");
  const treeTypes = createListFilters([
    { key: "kind", label: "内容类型", options: workspaceTreeTypes.slice(1) },
  ]);
  const treeFilters = {
    ...treeTypes,
    active: () => !!treeStatus() || treeTypes.active(),
    matches: (item: RecordData) => treeTypes.matches(item) && (
      !treeStatus() || (
        item.kind !== "document" &&
        resolveInterfaceStatus(interfaceStatuses(w.project()?.settings), item.statusId)?.id === treeStatus()
      )
    ),
    clearFilters: () => {
      treeStatus.set("");
      treeTypes.clearFilters();
    },
  };
  effect(() => {
    const statuses = interfaceStatuses(w.project()?.settings);
    if (treeStatus() && !statuses.some((s: { id: string }) => s.id === treeStatus()))
      treeStatus.set("");
  });
  const textImportOpen = () => popup() === "curl" || popup() === "paste";
  const matchingProjects = computed(() => {
    const query = projectSearch().trim().toLowerCase();
    const active = w.projects().flatMap(({ archived, id, name, description }) =>
      !archived && typeof id === "string" && typeof name === "string"
        ? [{ id, name, description }]
        : [],
    );
    const nameCounts = new Map<string, number>();
    const prefixCounts = new Map<string, number>();
    for (const project of active) {
      const name = project.name.trim().toLowerCase();
      const prefix = project.id.slice(0, 8).toLowerCase();
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
      prefixCounts.set(prefix, (prefixCounts.get(prefix) ?? 0) + 1);
    }
    return active.flatMap((project) => {
      const name = project.name.trim().toLowerCase();
      const description =
        typeof project.description === "string"
          ? project.description.replace(/\s+/g, " ").trim()
          : "";
      const matchesName = name.includes(query);
      if (
        !matchesName &&
        !description.toLowerCase().includes(query) &&
        !project.id.toLowerCase().includes(query)
      )
        return [];
      const showDetails = (nameCounts.get(name) ?? 0) > 1 || !matchesName;
      const prefix = project.id.slice(0, 8);
      const pickerId = prefixCounts.get(prefix.toLowerCase()) === 1 ? prefix : project.id;
      return [
        {
          id: project.id,
          name: project.name,
          pickerDescription: showDetails ? description : "",
          pickerId: showDetails ? pickerId : "",
        },
      ];
    });
  });
  const projectPickerRows = new Map<string, ViewRef>();
  function focusAdjacentProject(currentId: string, key: string) {
    const projects = matchingProjects().map(({ id }) => id);
    const direction =
      key === "ArrowUp" ? "ArrowLeft" : key === "ArrowDown" ? "ArrowRight" : key;
    const target = adjacentTab(projects, currentId, direction);
    const button = target ? projectPickerRows.get(target) : undefined;
    button?.focus();
    button?.reveal({
      horizontal: "nearest",
      vertical: "nearest",
      animated: false,
    });
  }
  const curlCode = signal(""),
    curlError = signal("");
  const collapsedByProject = signal<Record<string, string[]>>({}),
    folderTarget = signal(""),
    side = signal(0),
    menuAnchor = signal<{
      x: number;
      y: number;
      pointer?: number;
      width?: number;
    } | null>(null);
  const createHeight = signal(412);
  const closed = () => collapsedByProject()[w.project()?.id || ""] || [];
  const treeFolders = computed(() => w.project() ? activeFolderPaths(w.project()!) : new Set<string>());
  const allTreeFoldersOpen = () => !closed().some((path) => treeFolders().has(path));
  const treeScrollY = signal(0);
  let treeViewport: ScrollRef | undefined;
  function setClosed(paths: string[]) {
    const owner = w.project()?.id;
    if (owner)
      collapsedByProject.set({ ...collapsedByProject(), [owner]: paths });
  }
  let locateTreeRow: ((kind: string, id: string) => void) | undefined;
  let focusTreeFolder: ((path: string) => void) | undefined;
  const folderAction = signal<FolderIntent | null>(null);
  const requestMove = signal<{
    intent: ReturnType<typeof treeResourceMove>["intent"];
    restore: () => void;
  } | null>(null);
  let folderCommandSequence = 0,
    folderReturnPath: string | null = null;
  let searchOwner: string | undefined;
  effect(() => {
    const id = w.project()?.id;
    if (id !== searchOwner) {
      searchOwner = id;
      search.set("");
      treeFilters.clearFilters();
    }
  });
  let createOpener: any,
    createFirst: any,
    sidebarNew: any,
    placeBesideFolder = false;
  const protocol = signal(""),
    wires = signal<Wire[]>([]);
  const creatingGrpc = signal<{ owner: string; folder: string } | null>(null);
  effect(() => {
    if (creatingGrpc() && creatingGrpc()?.owner !== w.project()?.id) creatingGrpc.set(null);
  });
  const socketPeers = new WeakMap<Wire, string>();
  const activeWire = () =>
    w.pane() === "apis"
      ? wires().find(
          (t) => t.tabId === protocol() && t.project === w.project()?.id,
        )
      : undefined;
  let wireActions: { connect: () => void; save: () => void } | undefined;
  let drag = 0,
    startWidth = 0,
    originalSide = 0,
    refProject: ViewRef | undefined,
    refAdd: any,
    refSearch: any,
    refSeparator: any,
    refTabAdd: any,
    refTrash: any,
    refProjectInterfaces: ViewRef | undefined,
    refAppearance: any,
    refPanelClose: any,
    panelSequence = 0;
  const treePane = () => ["apis", "docs", "directory", "interfaces"].includes(w.pane());
  const cardGap = 8;
  const slimRail = () => width() > 900 && locale() !== "en" && points(14) <= 14;
  const railMargin = () => slimRail() ? 2 : 8;
  const railButtonWidth = () => width() <= 650 ? 40 : locale() === "en" ? points(60) : slimRail() ? 46 : 52;
  const railButtonHeight = () => windowSize().height < 640 ? 48 : 56;
  const railButtonGap = () => windowSize().height < 640 ? 4 : 8;
  const railInset = () => windowSize().height < 640 ? 4 : 0;
  const footerVisible = () => width() >= 760 && windowSize().height >= 680;
  const simpleMode = () => footerVisible() && w.preferences()["hide-navigation"] === "on";
  const fullRailWidth = () => railButtonWidth() + railMargin() * 2;
  const railWidth = () => simpleMode() ? 0 : fullRailWidth();
  const cardWidth = () => width() - railWidth() - cardGap;
  const sideMin = () =>
    width() <= 650
      ? 155
      : width() < 860
        ? 200
        : Math.max(220, Math.round(points(204)));
  const sideLimit = () =>
    Math.min(
      sidebarWidthLimit,
      Math.max(
        sideMin(),
        width() <= 650
          ? Math.floor(width() * 0.42)
          : Math.min(Math.floor(width() * 0.36), cardWidth() - 520),
      ),
    );
  const boundedSide = (n: number) =>
    Math.round(Math.max(sideMin(), Math.min(sideLimit(), n)));
  const sideWidth = () =>
    boundedSide(
      side() ||
        (width() <= 650
          ? 155
          : width() <= 900
            ? 220
            : (width() >= 1360 ? 446 : 331) - fullRailWidth()),
    );
  const settingsWidth = () => side() ? sideWidth() : Math.min(sideWidth(), 331 - fullRailWidth());
  const compactSide = () => sideWidth() < Math.max(214, Math.round(points(204)));
  const sideInset = () => sideWidth() < 240 ? 8 : 12;
  const contentWidth = () => cardWidth() - (treePane() ? sideWidth() : 0);
  const compactTabs = () => contentWidth() < points(480);
  const storeSide = (n: number) => {
    side.set(boundedSide(n));
    w.act(() => w.prefer("api-sidebar-width", String(side())));
  };
  const current = () => w.current();
  const manualActive = () =>
    !!manualImport() &&
    manualImport()!.project === w.project()?.id &&
    manualImport()!.pane === w.pane();
  function closeManual(restore = true) {
    const opener = manualActive() && manualImport()?.opener;
    manualImport.set(null);
    if (restore && opener) setTimeout(() => opener.focus(), 0);
  }
  effect(() => {
    if (manualImport() && !manualActive()) manualImport.set(null);
  });
  const show = (name: string, anchor?: any, offline = false) => {
    const seq = ++panelSequence;
    if (name === "newProject") {
      if (w.running() || w.saving() || w.lifecycle()) return;
      if (w.project() && w.exampleDrafts.pending(w.project()!.requests)) {
        w.say("请先修正或撤回无效的响应示例正文，再新建项目");
        return;
      }
      popup.set("");
      createDialog.set({ owner: w.project()?.id, opener: anchor });
      return;
    }
    if (name === "file") {
      const id = w.project()?.id;
      if (!id) return;
      const opener = anchor || createOpener;
      popup.set("");
      manualImport.set({ project: id, pane: w.pane(), opener });
      return;
    }
    if (name === "share" && !offline) {
      const req = w.current(),
        owner = w.project()?.id;
      if (!req || !owner) return;
      w.act(async () => {
        const disk = await w.api(w.projectPath());
        if (
          seq !== panelSequence ||
          w.project()?.id !== owner ||
          w.current()?.id !== req.id
        )
          return;
        if (
          !disk.requests?.some(
            (r: RecordData) => r.id === req.id && !r.deletedAt,
          )
        ) {
          show(name, anchor, true);
          return;
        }
        const savedRequest = disk.requests.find(
          (r: RecordData) => r.id === req.id,
        );
        const kind =
          savedRequest.graphqlEditorVersion === 1 ? "graphql" : "http";
        popup.set("");
        w.shareEditor.set({
          project: owner,
          kind,
          ref: kind + ":" + req.id,
          name: savedRequest.name,
        });
      });
      return;
    }
    menuAnchor.set(null);
    input.set("");
    projectSearch.set("");
    popup.set(name);
    if (name === "trash")
      setTimeout(() => {
        if (popup() === "trash") refPanelClose?.focus();
      }, 0);
    if (anchor)
      void anchor.measure().then((m: any) => {
        if (!m || seq !== panelSequence) return;
        const panelWidth = popupWidth();
        menuAnchor.set({
          x: Math.min(
            width() - panelWidth - 12,
            Math.max(10, m.pagePosition.x + m.bounds.size.width - panelWidth),
          ),
          y: m.pagePosition.y + m.bounds.size.height + 5,
        });
      });
    if (name === "curl-preview") {
      const request = current(),
        env = w.environment(),
        id = w.project()?.id;
      curlCode.set("");
      curlError.set("");
      if (request)
        void w
          .api(w.projectPath() + "/curl", "POST", {
            request,
            environmentId: env,
          })
          .then(
            (out) => {
              if (
                seq === panelSequence &&
                id === w.project()?.id &&
                current() === request &&
                w.environment() === env
              )
                curlCode.set(out.curl);
            },
            (e) => {
              if (seq === panelSequence) curlError.set(e.message);
            },
          );
    }
  };
  const dismiss = () => {
    const name = popup();
    if (name === "trash" && w.lifecycle()) return;
    ++panelSequence;
    popup.set("");
    if (name === "curl" || name === "paste") {
      requestAnimationFrame(() => createOpener?.focus());
      return;
    }
    const focusers: Record<string, () => void> = {
      projects: () => refProject?.focus(),
      create: () => createOpener?.focus(),
      trash: () => refTrash?.focus(),
      appearance: () => refAppearance?.focus(),
    };
    focusers[name]?.();
  };
  async function positionProjectPicker(seq: number) {
    const layout = await refProject?.measure();
    if (!layout || seq !== panelSequence) return false;
    const available = width() - 24;
    const panelWidth = Math.min(available, Math.max(layout.bounds.size.width, 344));
    menuAnchor.set({
      x: Math.min(Math.max(12, layout.pagePosition.x), available + 12 - panelWidth),
      y: layout.pagePosition.y + layout.bounds.size.height + 6,
      width: panelWidth,
    });
    return true;
  }
  async function openProjects() {
    if (!(await positionProjectPicker(++panelSequence))) return;
    projectSearch.set("");
    popup.set("projects");
    requestAnimationFrame(() => {
      if (popup() === "projects") refSearch?.focus();
    });
  }
  effect(() => {
    if (popup() !== "projects") return;
    windowSize();
    const seq = panelSequence;
    const frame = requestAnimationFrame(() => void positionProjectPicker(seq));
    cleanup(() => cancelAnimationFrame(frame));
  });
  const settingsPage = w.settingsSection;
  const railOrder: Record<string, number> = {
    plans: -1,
    recent: 0,
    apis: 1,
    docs: 1,
    directory: 1,
    interfaces: 1,
    shares: 2,
    dictionary: 3,
    settings: 4,
  };
  const paneDirection = signal<-1 | 0 | 1>(1);
  let lastPaneOrder = railOrder[w.pane()] ?? 1;
  effect(() => {
    const nextOrder = railOrder[w.pane()] ?? 1;
    if (nextOrder !== lastPaneOrder) {
      paneDirection.set(nextOrder > lastPaneOrder ? 1 : -1);
      lastPaneOrder = nextOrder;
    }
  });
  const activeRailIndex = () =>
    pages.findIndex(([id]) => requestRail(id));
  const hoveredPage = signal<Pane | null>(null);
  const railInk = (page: Pane) => {
    if (requestRail(page)) return colors().link;
    if (hoveredPage() === page || (page === "trash" && popup() === "trash"))
      return colors().link;
    return colors().secondary;
  };
  const railPillY = createAnimatedValue(railInset());
  const railPillOpacity = createAnimatedValue(0);
  let railPillInit = false;
  effect(() => {
    const idx = activeRailIndex();
    const step = railButtonHeight() + railButtonGap();
    if (idx < 0 || idx >= 5) {
      railPillOpacity.set(0);
      return;
    }
    const targetY = railInset() + idx * step;
    if (!railPillInit || reduceAppMotion()) {
      railPillInit = true;
      railPillY.set(targetY);
      railPillOpacity.set(1);
      return;
    }
    railPillOpacity.set(1);
    void Animated.spring(railPillY, {
      toValue: targetY,
      ...SPRING_BOUNCY,
    }).start();
  });
  function enterPage(page: Pane, section = "basic") {
    if (page === "git") {
      w.act(() => w.openLocation(true));
      return;
    }
    if (page === "settings") settingsPage.set(section);
    if (page === "trash") {
      show("trash");
      return;
    }
    protocol.set("");
    popup.set("");
    expanded.set(false);
    w.pane.set(page === "docs" ? "shares" : page);
  }
  function chooseRequest(id: string) {
    protocol.set("");
    expanded.set(false);
    w.select(id);
  }
  const requestRail = (page: Pane) =>
    (["docs", "directory", "interfaces"].includes(w.pane())
      ? "apis"
      : w.pane() === "shares"
        ? "docs"
        : w.pane()) === page;
  function toggleFolder(path: string) {
    setClosed(
      closed().includes(path)
        ? closed().filter((f) => f !== path)
        : [...closed(), path],
    );
  }
  function openFolder(path: string) {
    protocol.set("");
    expanded.set(false);
    w.openFolder(path);
  }
  function openProjectInterfaces() {
    protocol.set("");
    expanded.set(false);
    w.openProjectInterfaces();
  }
  function pressFolder(path: string) {
    const behavior = w.defaults().folderClick;
    if (behavior !== "open") toggleFolder(path);
    if (behavior !== "expand") openFolder(path);
  }
  function openCreate(folder = "", anchor = refAdd, beside = false) {
    createOpener = anchor;
    placeBesideFolder = beside;
    folderTarget.set(folder);
    show("create");
    setTimeout(() => {
      if (popup() === "create") createFirst?.focus();
    }, 0);
  }
  const trashHeight = () => Math.min(520, windowSize().height - 24);
  const popupWidth = () => Math.min(
    popup() === "trash" ? 800 : popup() === "create" ? 446 : menuAnchor()?.width ?? 390,
    width() - 24,
  );
  const panelTop = () => Math.max(12, Math.min(
    menuAnchor()?.y ?? (popup() === "trash"
      ? (windowSize().height - trashHeight()) / 2
      : popup() === "create" ? 100 : 44),
    windowSize().height - 156,
  ));
  const panelLeft = () =>
    Math.max(12, Math.min(
      menuAnchor()?.x ?? (popup() === "create" ? railWidth() : (width() - popupWidth()) / 2),
      width() - popupWidth() - 12,
    ));
  effect(() => {
    if (popup() !== "create" || !createOpener) return;
    const trigger = createOpener,
      seq = panelSequence,
      beside = placeBesideFolder,
      inFolder = beside && !!folderTarget();
    const viewport = windowSize(),
      panelWidth = popupWidth(),
      panelHeight = createHeight();
    const sidebarRight = railWidth() + sideWidth();
    let cancelled = false;
    cleanup(() => { cancelled = true; });
    void trigger.measure().then((bounds: any) => {
      if (cancelled || !bounds || seq !== panelSequence || popup() !== "create") return;
      const center = bounds.pagePosition.x + bounds.bounds.size.width / 2;
      const leftInset = viewport.width >= 800 ? railWidth() : 12;
      const x = Math.max(
        leftInset,
        Math.min(
          beside ? sidebarRight - 3 : center - panelWidth / 2,
          viewport.width - panelWidth - 12,
        ),
      );
      const y = beside
        ? Math.max(
            12,
            Math.min(
              inFolder
                ? bounds.pagePosition.y - 6
                : bounds.pagePosition.y + (bounds.bounds.size.height - panelHeight) / 2,
              viewport.height - panelHeight - 12,
            ),
          )
        : bounds.pagePosition.y + bounds.bounds.size.height + 12;
      menuAnchor.set({ x, y, ...(beside ? {} : {
        pointer: Math.max(10, Math.min(panelWidth - 10, center - x)),
      }) });
    });
  });
  function openProtocol(name: string, saved?: RecordData, session?: string, grpc?: GrpcDraft) {
    const project = w.project();
    const owner = project?.id;
    if (!owner) return;
    const tab =
      wires().find(
        (t) =>
          t.project === owner &&
          t.id === saved?.id &&
          protocolNames[t.type] === name,
      ) ||
      createWireTab(
        owner,
        name,
        saved,
        { folder: (grpc && creatingGrpc()?.folder) ?? folderTarget(), grpc },
        saved && project.settings?.wireTabEditors?.[saved.id],
        saved?.type === "tcp" ? project.settings?.tcpWorkspaces?.[saved.id] : undefined,
      );
    if (!wires().includes(tab)) wires.set([...wires(), tab]);
    if (session && saved) {
      tab.inspectSession.set(session);
      if (tab.stream) tab.streamMode.set(true);
    }
    protocol.set(tab.tabId);
    w.pane.set("apis");
  }
  function duplicateWire(source: Wire) {
    if (source !== activeWire() || source.pending()) return;
    const definition = { ...source.def(), ...wireOrganization(w, source) };
    const editor = source.sse ? { examples: source.sse.examples(), ...wireExpectations(source) }
      : source.tcp ? { ...source.tcp.authoring(), after: source.tcp.after(), before: source.tcp.before,
          ...wireExpectations(source), examples: source.tcp.examples() }
      : source.socket?.editorData() || { messages: source.websocket?.messages() };
    const duplicate = {
      ...definition, name: String(source.def().name || protocolNames[source.type]).slice(0, 195) + " 副本",
    };
    const next = createWireTab(source.project, protocolNames[source.type], undefined,
      { duplicate, tcpMethod: source.tcp?.method }, { ...editor, ...wireDescription(source) }, source.tcp?.details(), source.tcp?.parent);
    if (next.tcp && source.tcp) {
      next.tcp.message.set({ ...source.tcp.message() });
      next.tcp.timeout.set(source.tcp.timeout());
    }
    // Runtime credentials and connection state belong to the source tab.
    if (source.sse && next.sse) {
      const { bodyType, body, query, path, before, after } = source.sse.draft();
      next.sse.draft.set({ ...next.sse.draft(), bodyType, body, query, path, before, after });
    }
    if (source.websocket && next.websocket) {
      const { headers, cookies, ...fields } = source.websocket.fields();
      next.websocket.fields.set({ ...next.websocket.fields(), ...fields });
    }
    next.design.mode.set(source.design.mode() === "debug" ? "debug" : "design");
    wires.set([...wires(), next]);
    protocol.set(next.tabId);
  }
  function switchSocket(source: Wire) {
    if (source !== activeWire() || source.pending() || source.session() || source.socket?.needsClosure()) return;
    const type = source.websocket ? "socketio" : "websocket";
    let target = projectWires().find((t) => t.tabId === socketPeers.get(source) && t.type === type);
    if (!target) {
      // Each protocol keeps its own messages and unsaved fields.
      const url = String(source.def().url || "");
      target = createWireTab(source.project, protocolNames[type], undefined, {
        folder: source.def().folder,
        url: type === "websocket"
          ? url.replace(/^http(s?):\/\//i, "ws$1://")
          : url.replace(/^ws(s?):\/\//i, "http$1://"),
      });
      socketPeers.set(source, target.tabId);
      socketPeers.set(target, source.tabId);
      wires.set([...wires(), target]);
    }
    protocol.set(target.tabId);
  }
  function openTCP(id: string) {
    const existing = projectWires().find((tab) => tab.type === "tcp" && tab.id === id);
    if (existing) {
      protocol.set(existing.tabId);
      w.pane.set("apis");
    } else {
      const saved = w.project()?.protocols?.find((entry: RecordData) => entry.type === "tcp" && entry.id === id && !entry.deletedAt);
      if (saved) openProtocol(protocolNames.tcp, saved);
    }
  }
  function newTCPMethod(parent: Wire) {
    const editor = parent.tcp;
    if (!editor || editor.method || w.project()?.id !== parent.project || parent.pending() || w.lifecycle()) return;
    const child = createWireTab(
      parent.project,
      protocolNames.tcp,
      undefined,
      { folder: parent.def().folder },
      undefined,
      undefined,
      {
        id: parent.id,
        definition: parent.def,
        details: editor.details,
        timeout: editor.timeout,
        persisted: editor.persisted,
        busy: parent.pending,
        accept: (before, saved) => {
          if (parent.def() === before && !parent.pending()) {
            parent.def.set(saved);
            editor.persisted.set(true);
            parent.dirty.set(false);
          }
        },
      },
    );
    wires.set([...wires(), child]);
    protocol.set(child.tabId);
    w.pane.set("apis");
  }
  function tcpMethods(parent: Wire) {
    if (!parent.tcp || parent.tcp.method) return [];
    const project = w.project();
    const list = new Map<string, RecordData>();
    for (const entry of project?.protocols || [])
      if (entry.type === "tcp" && !entry.deletedAt && project?.settings?.tcpWorkspaces?.[entry.id]?.parentId === parent.id)
        list.set(entry.id, entry);
    for (const tab of projectWires())
      if (tab.tcp?.parentId === parent.id) list.set(tab.id, tab.def());
    return [...list.values()];
  }
  function make(name: string) {
    dismiss();
    if (name === "HTTP" || name === "GraphQL") {
      protocol.set("");
      w.newRequest(folderTarget(), name);
      w.parameter.set(name === "GraphQL" ? "graphql" : "body");
      return;
    }
    if (name === "Markdown") {
      protocol.set("");
      expanded.set(false);
      w.newDocument(folderTarget());
      return;
    }
    if (name === "目录") {
      protocol.set("");
      expanded.set(false);
      w.act(() => w.newFolder(folderTarget(), caption(wireTabTitles.folder)));
      return;
    }
    if (name === protocolNames.grpc) {
      const owner = w.project()?.id;
      if (owner) creatingGrpc.set({ owner, folder: folderTarget() });
      return;
    }
    openProtocol(name);
  }
  function escape() {
    if (popup()) dismiss();
    else if (expanded()) expanded.set(false);
  }
  effect(() => {
    if (!textImportOpen() && (popup() || expanded()))
      cleanup(
        keymap.bind(
          { escape: escape },
          { when: "always", scope: "app", overFocused: true },
        ),
      );
    if (!popup() && !topMenuOpen() && !projectFormDepth()) {
      cleanup(
        keymap.bind(
          {
            "mod+s": () =>
              w.pane() === "plans" && plans().current()
                ? plans().act(() => plans().save())
                : activeWire()
                  ? wireActions?.save()
                  : w.pane() === "directory"
                    ? w.act(saveActiveDirectory)
                    : w.pane() === "dictionary"
                      ? w.act(saveAll)
                      : w.act(w.save),
          },
          { when: "always", scope: "app", overFocused: true },
        ),
      );
      if (w.pane() === "apis" && (activeWire() || w.mode() === "调试"))
        cleanup(
          keymap.bind(
            {
              "mod+enter": () =>
                activeWire() ? wireActions?.connect() : w.act(w.send),
            },
            { when: "always", scope: "app", overFocused: true },
          ),
        );
    }
  });
  effect(() => {
    setColorScheme(w.theme());
  });
  effect(() => {
    const prefs = w.preferences();
    setAppMotionMode(prefs[motionPreference]);
    const scale = Number(prefs["appearance-font-scale"]);
    textScale.set([80, 90, 100, 110, 120].includes(scale) ? scale : 100);
    locale.set(prefs["workbench-language"] === "en" ? "en" : "zh-CN");
    split.set(prefs["response-layout"] === "split");
    const saved = Number(prefs["api-sidebar-width"]);
    if (saved >= 124 && saved <= sidebarWidthLimit) side.set(saved);
  });
  const changeSplit = (value: boolean) =>
    w.act(() => w.prefer("response-layout", value ? "split" : "stacked"));
  const projectWires = () =>
    wires().filter((t) => t.project === w.project()?.id);
  const unsaved = () =>
    w.dirty() ||
    Object.keys(w.directoryScopeDrafts()).length > 0 ||
    !!planState()?.changed() ||
    w.modelState.hasChanges() ||
    Boolean(Object.keys(w.graphqlDrafts()).length) ||
    Boolean(Object.keys(w.schemaInputs()).length) ||
    Boolean(Object.keys(w.designInputs()).length) ||
    projectWires().some((t) => t.dirty());
  function saveDirectories(paths?: string[]) {
    return saveDirectoryScopes(w, paths, {
      canRebase: canRebaseFolder,
      rebase: (path, destination) =>
        folderChanged(path, destination, false, false),
    });
  }
  async function saveActiveDirectory() {
    const path = w.activeFolder();
    const renamed = await saveDirectories([path]);
    if (!renamed) await w.save();
    else if (
      w.pane() === "directory" &&
      w.activeFolder() === renamed(path) &&
      renamed(path) !== path
    )
      focusWorkspaceTab();
    return renamed ? renamed(path) : path;
  }
  async function saveAll() {
    const id = w.project()?.id;
    w.modelState.applyAll(w);
    if (!(await saveDirectories())) await w.save();
    for (const t of projectWires())
      if (t.dirty() && id === w.project()?.id) await saveWire(w, t);
    const state = planState();
    if (state)
      for (const [key, d] of Object.entries(state.drafts()))
        if (d.base || d.data.name || d.data.description || d.data.steps.length)
          await state.save(key);
    if (id !== w.project()?.id || unsaved()) throw Error("仍有未保存的修改");
  }
  async function closeWorkspaceTabs(
    targets: WorkspaceTab[],
    {
      force = false,
      bulk = false,
      restoreFocus,
    }: { force?: boolean; bulk?: boolean; restoreFocus?: () => void } = {},
  ) {
    if (!targets.length) return;
    const owner = w.project()?.id,
      keys = new Set(targets.map((t) => t.key));
    const order = workspaceTabs(),
      selected = selectedTabKey();
    const index = order.findIndex((t) => t.key === selected);
    const next = keys.has(selected)
      ? order.slice(index + 1).find((t) => !keys.has(t.key)) ||
        order
          .slice(0, index)
          .reverse()
          .find((t) => !keys.has(t.key))
      : undefined;
    const http = targets.filter((t) => t.kind === "http");
    const wiresToClose = projectWires().filter((t) =>
      keys.has("wire/" + t.tabId),
    );
    const changed = wiresToClose.filter((t) => t.dirty());
    const changedDirectories = targets
      .filter(
        (tab) => tab.kind === "folder" && !!w.directoryScopeDrafts()[tab.id],
      )
      .map((tab) => tab.id);
    if (changedDirectories.length && w.savingDirectoryScopes())
      throw Error("请等待当前目录保存完成");
    const unlisted = targets.filter(
      (t) =>
        (t.kind === "doc" && w.unlistedDocuments().includes(t.id)) ||
        (t.kind === "http" && w.unlistedRequests().includes(t.id)),
    );
    const singleTarget = !bulk && targets.length === 1 ? targets[0] : null;
    const newHttpDraft = singleTarget?.kind === "http" && unlisted.includes(singleTarget)
      ? w.requests().find((request) => request.id === singleTarget.id && request.graphqlEditorVersion !== 1)
      : undefined;
    const refocusOrigin = () => {
      if (restoreFocus)
        setTimeout(() => {
          if (owner === w.project()?.id && !confirmDialogOpen()) restoreFocus();
        }, 0);
    };
    if (w.saving() && (http.length || targets.some((t) => t.kind === "doc")))
      throw Error("请等待当前保存完成");
    for (const t of http) {
      if (!w.unlistedRequests().includes(t.id)) w.checkDraft(t.id, force);
      else if (!force && w.graphqlDrafts()[t.id])
        throw Error("请先修正或撤回 GraphQL 草稿中的编辑错误");
    }
    if (wiresToClose.some((t) => t.pending()))
      throw Error("请等待协议操作完成");
    await Promise.all(
      wiresToClose.map((t) => (t.stream || t.socket)?.initialize(w)),
    );
    const sessions = wiresToClose.filter(
      (t) => t.session() || (t.stream || t.socket)?.needsClosure(),
    );
    if (bulk && sessions.length)
      throw Error("请先断开连接并核对结果，再关闭涉及的标签");
    let directoryPath = (path: string) => path;
    if (
      sessions.length ||
      (!force &&
        (unlisted.length || changed.length || changedDirectories.length))
    ) {
      const canSaveSingle =
        !bulk && (newHttpDraft || changed.length || changedDirectories.length);
      const hasUnsaved = !!(
        changed.length ||
        unlisted.length ||
        changedDirectories.length
      );
      const choice = await confirmDialog.show({
        tone: "warning",
        title: "关闭标签",
        initialAction: newHttpDraft ? "cancel" : undefined,
        description:
          newHttpDraft
            ? `「${newHttpDraft.name || "未命名接口"}」有未保存的修改。关闭前保存这份草稿？`
            : singleTarget && hasUnsaved
            ? [
                `当前「${singleTarget.name}」有未保存的修改，是否确认关闭？如果您选择不保存，这些更改将丢失。`,
                sessions.length ? "关闭标签将同时断开正在使用的连接。" : "",
              ]
                .filter(Boolean)
                .join("\n")
            : [
                unlisted.length
                  ? bulk
                    ? "关闭并丢弃这些标签中的未保存草稿？"
                    : unlisted[0].kind === "doc"
                      ? "关闭并丢弃此 Markdown 草稿？"
                      : "关闭并丢弃此接口草稿？"
                  : "",
                changed.length ? "选中的标签有未保存的协议修改。" : "",
                changedDirectories.length ? "选中的目录有未保存的修改。" : "",
                sessions.length ? "关闭标签将断开正在使用的连接。" : "",
              ]
                .filter(Boolean)
                .join(""),
        actions: canSaveSingle
          ? [
              { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
              { id: "close", label: "不保存", tone: "secondary" },
              { id: "save", label: "保存并关闭", tone: "primary" },
            ]
          : [
              { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
              {
                id: "close",
                label: hasUnsaved ? "放弃并关闭" : "关闭连接",
                tone: "secondary",
              },
            ],
      });
      if (owner !== w.project()?.id) return;
      if (!choice.action || choice.action === "cancel") {
        refocusOrigin();
        return;
      }
      if (choice.action === "save") {
        if (newHttpDraft) {
          try {
            if (!(await w.saveRequestDraft(newHttpDraft.id))) {
              refocusOrigin();
              return;
            }
          } catch (error) {
            if (owner !== w.project()?.id) return;
            await confirmDialog.show({
              tone: "danger",
              title: "未能保存接口",
              description: `${(error as Error).message}\n当前草稿仍可编辑。`,
              actions: [{ id: "edit", label: "返回编辑", role: "cancel", tone: "primary" }],
            });
            refocusOrigin();
            return;
          }
        }
        if (changedDirectories.length) {
          const saved = await saveDirectories(changedDirectories);
          if (saved) directoryPath = saved;
        }
        for (const t of changed) await saveWire(w, t);
      }
    }
    if (owner !== w.project()?.id || w.saving()) return;
    await disconnect(sessions);
    if (owner !== w.project()?.id) return;
    for (const t of targets) {
      if (t.kind === "doc") w.closeDocument(t.id, bulk || force);
      else if (t.kind === "http") w.closeTab(t.id, true, force);
      else if (t.kind === "folder") w.closeFolder(directoryPath(t.id));
      else if (t.kind === "interfaces") w.closeProjectInterfaces();
    }
    if (wiresToClose.length)
      wires.set(wires().filter((t) => !wiresToClose.includes(t)));
    if (!activeWire()) protocol.set("");
    if (keys.has(selected) && next) {
      const id = directoryPath(next.id);
      activateWorkspaceTab(
        next.kind === "folder" ? { ...next, id, key: "folder/" + id } : next,
      );
    }
    focusWorkspaceTab();
  }
  async function disconnect(sessions: Wire[]) {
    for (const t of sessions) {
      const managed = t.stream || t.socket;
      if (managed) {
        await managed.close(w);
        continue;
      }
      const url =
        "/projects/" +
        encodeURIComponent(t.project) +
        "/protocol-sessions/" +
        encodeURIComponent(t.session()) +
        "/stop";
      await w.api(url, "POST", {});
      t.session.set("");
    }
  }
  let previousOrder: string[] = [],
    orderOwner = "";
  const workspaceTabs = computed<WorkspaceTab[]>(() => {
    const project = w.project(),
      owner = project?.id || "";
    if (owner !== orderOwner) {
      orderOwner = owner;
      previousOrder = [];
    }
    const live = new Map<string, WorkspaceTab>();
    function add(
      kind: WorkspaceTab["kind"],
      id: string,
      name: string,
      badge: string,
      draft = false,
    ) {
      const key = kind + "/" + id;
      live.set(key, { key, kind, id, name, badge, draft });
    }
    if (w.projectInterfacesOpen()) add("interfaces", "all", caption("全部接口"), "");
    const requests = new Map(w.requests().map((r) => [r.id, r]));
    for (const id of w.tabs()) {
      const r = requests.get(id);
      if (r)
        add(
          "http",
          id,
          r.name,
          r.graphqlEditorVersion === 1 ? "GQL" : r.method,
          w.requestUnsaved(id),
        );
    }
    for (const id of w.documentTabs()) {
      const d = w.documentById(id);
      if (d)
        add(
          "doc",
          id,
          d.title || "未命名文档",
          "MD",
          w.documentUnsaved(id),
        );
    }
    for (const t of projectWires())
      add(
        "wire",
        t.tabId,
        t.def().name,
        (wireTabBadges as Record<string, string>)[t.type],
        t.dirty(),
      );
    if (project)
      for (const id of w.folderTabs()) {
        const draft = w.directoryScopeDrafts()[id];
        const name = directoryDetails(project, id, draft).name.trim();
        add("folder", id, name || caption(wireTabTitles.folder), "目录", !!draft);
      }
    previousOrder = [
      ...new Set([...previousOrder.filter((k) => live.has(k)), ...live.keys()]),
    ];
    return previousOrder.map((k) => live.get(k)!);
  });
  const tabSwitches = new Map<string, any>();
  function activateWorkspaceTab(t: WorkspaceTab) {
    if (!workspaceTabs().some((v) => v.key === t.key)) return;
    const activators: Record<WorkspaceTab["kind"], (tab: WorkspaceTab) => void> = {
      http: (tab) => chooseRequest(tab.id),
      doc: (tab) => chooseDocument(tab.id),
      folder: (tab) => openFolder(tab.id),
      interfaces: () => openProjectInterfaces(),
      wire: (tab) => {
        protocol.set(tab.id);
        w.pane.set("apis");
      },
    };
    activators[t.kind](t);
  }
  function focusWorkspaceTab() {
    setTimeout(() => {
      (tabSwitches.get(selectedTabKey()) || refTabAdd)?.focus();
    }, 0);
  }
  function moveWorkspaceTab(key: string, from: string) {
    const tabs = workspaceTabs();
    const target = adjacentTab(
      tabs.map((t) => t.key),
      from,
      key,
    );
    const t = tabs.find((t) => t.key === target);
    if (t) {
      activateWorkspaceTab(t);
      focusWorkspaceTab();
    }
  }
  function canCloneTab(tab: WorkspaceTab) {
    if (w.saving() || w.lifecycle()) return false;
    if (tab.kind === "wire")
      return projectWires().some((t) => t.tabId === tab.id && !t.pending());
    if (tab.kind === "http") return !w.project()?.settings?.nativeInheritance;
    if (tab.kind === "folder") return !w.savingDirectoryScopes();
    return tab.kind === "doc";
  }
  function cloneTab(tab: WorkspaceTab) {
    w.act(() => {
      if (!canCloneTab(tab) || !workspaceTabs().some((item) => item.key === tab.key)) return;
      if (tab.kind === "http") w.clone(tab.id, true, chooseRequest);
      else if (tab.kind === "doc") {
        const doc = w.documentById(tab.id);
        if (!doc) return;
        protocol.set("");
        expanded.set(false);
        w.newDocument(doc.folder, tab.name.slice(0, 195) + " 副本", doc.content);
      } else if (tab.kind === "folder") {
        protocol.set("");
        expanded.set(false);
        w.newFolder("", tab.name, tab.id);
      } else if (tab.kind === "wire") {
        const source = projectWires().find((t) => t.tabId === tab.id);
        if (!source) return;
        activateWorkspaceTab(tab);
        duplicateWire(source);
      }
      focusWorkspaceTab();
    });
  }
  function tabAction(action: string, target?: WorkspaceTab) {
    w.act(async () => {
      if (target && !workspaceTabs().some((item) => item.key === target.key)) return;
      if (action === "save") {
        const owner = w.project()?.id,
          tabs = projectWires();
        if (tabs.some((t) => (t.stream || t.socket) && t.dirty()))
          throw Error("请先在各协议标签保存 gRPC 或 Socket.IO 定义");
        if (w.dirty()) await w.save();
        for (const t of tabs) {
          if (owner !== w.project()?.id)
            throw Error("已切换项目，停止保存其他标签");
          if (t.dirty()) await saveWire(w, t);
        }
        await saveDirectories(w.folderTabs());
        w.say("已保存打开的标签");
        return;
      }
      const onlyOthers = action.endsWith("others"),
        current = target?.key ?? selectedTabKey();
      await closeWorkspaceTabs(
        workspaceTabs().filter((t) => !onlyOthers || t.key !== current),
        { force: action.startsWith("force"), bulk: true },
      );
    });
  }
  const selectedTabKey = () => {
    if (w.pane() === "interfaces") return "interfaces/all";
    if (w.pane() === "docs") return "doc/" + w.documentId();
    if (w.pane() === "directory") return "folder/" + w.activeFolder();
    if (w.pane() === "apis") {
      return activeWire() ? "wire/" + activeWire()!.tabId : "http/" + w.selected();
    }
    return "";
  };
  cleanup(() => tabSwitches.clear());
  async function prepareImport() {
    if (
      w.lifecycle() ||
      w.running() ||
      w.saving() ||
      projectWires().some((t) => t.pending())
    )
      throw Error("请等待当前项目操作完成");
    if (!unsaved()) return true;
    const id = w.project()?.id;
    const reply = await confirmDialog.show({
      tone: "info",
      title: "保存当前修改",
      description: "先保存当前项目和协议草稿，再导入？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
        { id: "save", label: "保存并继续", tone: "primary" },
      ],
    });
    if (reply.action !== "save" || id !== w.project()?.id) return false;
    await saveAll();
    return true;
  }
  async function archive() {
    const owner = w.project()?.id,
      tabs = projectWires();
    if (
      !owner ||
      w.lifecycle() ||
      w.running() ||
      w.saving() ||
      tabs.some((t) => t.pending())
    )
      throw Error("请等待当前项目操作完成");
    await Promise.all(tabs.map((t) => (t.stream || t.socket)?.initialize(w)));
    const sessions = tabs.filter(
      (t) => t.session() || (t.stream || t.socket)?.needsClosure(),
    );
    const reply = await confirmDialog.show({
      tone: "warning",
      title: "归档项目",
      description: [
        w.project()?.name,
        "文件和历史会保留，可在回收站恢复。",
        unsaved() ? "将先保存当前项目和协议草稿。" : "",
        sessions.length ? "将关闭此项目正在使用的连接。" : "",
      ]
        .filter(Boolean)
        .join("\n"),
      actions: [
        { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
        { id: "archive", label: "归档项目", role: "destructive", tone: "danger" },
      ],
    });
    if (reply.action !== "archive" || owner !== w.project()?.id) return;
    if (unsaved()) await saveAll();
    await disconnect(sessions);
    const ready = () =>
      owner === w.project()?.id &&
      !unsaved() &&
      !projectWires().some(
        (t) =>
          t.pending() || t.session() || (t.stream || t.socket)?.needsClosure(),
      );
    await w.archiveProject(ready);
    wires.set(wires().filter((t) => t.project !== owner));
    protocol.set("");
  }
  async function allowLeave() {
    if (planState()?.activeRun() || planState()?.pending())
      throw Error("请先结束计划操作");
    if (w.lifecycle() || w.savingDirectoryScopes())
      throw Error("请等待当前项目操作完成");
    if (unsaved()) {
      const decision = await confirmDialog.show({
        tone: "warning",
        title: "切换项目",
        description: "当前项目有未保存的修改。如果您选择不保存，这些更改将丢失。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
          { id: "discard", label: "不保存", tone: "secondary" },
          { id: "save", label: "保存并切换", tone: "primary" },
        ],
      });
      if (decision.action === "cancel" || !decision.action) return false;
      if (decision.action === "save") await saveAll();
      else {
        const drafts = projectWires().filter((t) => t.dirty());
        if (
          drafts.some(
            (t) =>
              t.pending() ||
              t.session() ||
              (t.stream || t.socket)?.needsClosure(),
          )
        )
          throw Error("请先断开正在使用的协议连接");
        planState()?.discard();
        w.modelState.reset();
        wires.set(wires().filter((t) => !drafts.includes(t)));
      }
    }
    return true;
  }
  async function switchProject(id: string) {
    if (w.exampleDrafts.pending(w.project()?.requests || []))
      throw Error("请先修正或撤回无效的响应示例正文，再切换或重新加载项目");
    if (await allowLeave()) {
      const before = w.project()?.id;
      await w.choose(id);
      if (w.project()?.id !== before) w.modelState.reset();
      protocol.set("");
      dismiss();
    }
  }
  const wireBusy = (tab: Wire) =>
    tab.dirty() ||
    tab.pending() ||
    tab.session() ||
    (tab.stream || tab.socket)?.needsClosure();
  const canRebaseFolder = (path: string) =>
    !projectWires().some(
      (tab) => insideFolder(tab.def().folder, path) && wireBusy(tab),
    );
  const wiresForDirectoryRows = (items: DirectorySelection[]) => {
    const keys = new Set(items.map((item) => item.rowKey));
    return projectWires().filter((tab) => keys.has(tab.type + ":" + tab.id));
  };
  const directoryControls = {
    canChange: (items: DirectorySelection[]) =>
      !wiresForDirectoryRows(items).some(wireBusy),
    changed: (
      action: DirectoryStructureAction,
      items: DirectorySelection[],
    ) => {
      const tabs = wiresForDirectoryRows(items);
      if (action === "trash") {
        for (const item of items) {
          if (item.kind === "http") w.closeTab(item.id, true, false);
          if (item.kind === "document") w.closeDocument(item.id, true);
        }
        wires.set(wires().filter((tab) => !tabs.includes(tab)));
        if (tabs.some((tab) => tab.tabId === protocol())) protocol.set("");
        return;
      }
      const saved = w.project()!;
      for (const tab of tabs) {
        const definition = directoryResourceList(saved, tab.type).find(
          (item: RecordData) => item.id === tab.id && !item.deletedAt,
        );
        if (!definition) continue;
        const next = { ...tab.def(), folder: definition.folder };
        tab.def.set(next);
        tab.socket?.acceptSaved(next);
      }
    },
  };
  function revealFolder(path: string) {
    setClosed(closed().filter((item) => !insideFolder(path, item)));
  }
  function folderChanged(
    path: string,
    destination: string | null,
    trashed: boolean,
    returnToFolder = true,
  ) {
    if (destination !== null && destination !== path)
      previousOrder = previousOrder.map((key) =>
        insideFolder(key, "folder/" + path)
          ? "folder/" + destination + key.slice("folder/".length + path.length)
          : key,
      );
    w.syncDirectoryTabs(path, destination, !trashed);
    setClosed(
      closed().flatMap((item) =>
        insideFolder(item, path)
          ? destination === null
            ? []
            : [destination + item.slice(path.length)]
          : [item],
      ),
    );
    const affected = projectWires().filter((t) =>
      insideFolder(t.def().folder, path),
    );
    if (trashed) {
      wires.set(wires().filter((tab) => !affected.includes(tab)));
      if (!activeWire()) protocol.set("");
    } else {
      for (const tab of affected) {
        const definition = tab.def();
        const next = {
          ...definition,
          folder:
            destination === null
              ? ""
              : destination + definition.folder.slice(path.length),
        };
        tab.def.set(next);
        tab.socket?.acceptSaved(next);
      }
    }
    if (destination !== path) {
      const parent = path.split("/").slice(0, -1).join("/");
      if (returnToFolder) folderReturnPath = destination || parent;
      if (destination) {
        const upper = destination.split("/").slice(0, -1).join("/");
        revealFolder(upper);
      }
    }
  }
  function closeFolderAction() {
    const intent = folderAction(),
      next = folderReturnPath;
    folderAction.set(null);
    folderReturnPath = null;
    if (!intent || w.project()?.id !== intent.owner.id) return;
    if (next === null) requestAnimationFrame(() => intent.opener?.focus());
    else if (next && activeFolderPaths(w.project()!).has(next))
      focusTreeFolder?.(next);
    else requestAnimationFrame(() => refAdd?.focus());
  }
  const canDragTree = () => !w.saving() && !w.lifecycle() && !w.running() && !popup() && !projectFormDepth();
  async function dropTreeRow(owner: RecordData, source: WorkspaceTreeEntry, drop: WorkspaceTreeDrop) {
    const current = () => treePane() && w.project() === owner;
    if (!current() || !canDragTree()) return;
    if (drop.position !== "inside") {
      const next = placeTreeSibling(owner, source, drop);
      if (next === owner) return;
      w.checkDraft();
      w.updateProject({ settings: next.settings });
      w.say(caption("已调整顺序，请保存项目"));
      return;
    }
    const destination = drop.path;
    if (destination === source.parent || (destination && !activeFolderPaths(owner).has(destination))) return;
    const ready = () => current() && !unsaved() && !planState()?.activeRun() && !planState()?.pending();
    let saved = false;
    if (source.item) {
      const { intent, affected } = treeResourceMove(owner, source);
      const issue = directoryStructureIssue(intent);
      if (issue) throw Error(caption(issue));
      if (!directoryControls.canChange(affected))
        throw Error(caption("请先保存目录中的协议草稿，并结束该目录的活动连接"));
      if (intent.items[0].nativeInheritance) {
        await moveDirectorySelection(w, intent, affected, destination, ready);
        saved = true;
      } else {
        w.checkDraft();
        w.updateProject(moveTreeResources(owner, affected, destination));
      }
      directoryControls.changed("move", affected);
    } else {
      if (insideFolder(destination, source.path)) return;
      if (!canRebaseFolder(source.path))
        throw Error(caption("请先保存目录中的协议草稿，并结束该目录的活动连接"));
      const moved = moveTreeFolder(owner, source, destination);
      if (owner.settings?.nativeInheritance) {
        await saveInheritedFolderLocation(w, owner, source.path, moved.destination,
          folderDisplayName(moved.destination, moved.project.settings), ready);
        saved = true;
      } else {
        w.checkDraft();
        w.updateProject(moved.project);
      }
      folderChanged(source.path, moved.destination, false, false);
    }
    revealFolderPath(destination);
    w.say(caption(saved ? "已保存到本地" : "已移动，请保存项目"));
  }
  function requestCommand(source: WorkspaceTreeEntry, action: string, opener: ViewRef) {
    const owner = w.project(), id = source.item?.id;
    if (!owner || !id || projectFormDepth() || popup() || !treePane()) return;
    const seq = ++folderCommandSequence;
    const active = () =>
      seq === folderCommandSequence && w.project() === owner &&
      treePane() && !popup() && !projectFormDepth() && !w.shareEditor() && !topMenuOpen();
    const restore = () => requestAnimationFrame(() => {
      if (w.project()?.id === owner.id && treePane()) opener?.focus();
    });
    const kind = source.item!.kind;
    const saved = directoryResourceList(owner, kind).find(
      (item: RecordData) => item.id === id && !item.deletedAt,
    );
    if (!saved || !active()) return;
    if (action === "move" || action === "trash") {
      const { intent } = treeResourceMove(owner, source);
      requestMove.set({ intent: { ...intent, action }, restore });
      return;
    }
    if (action === "clone" || action === "method") {
      w.act(() => {
        if (!active() || w.saving() || w.lifecycle()) return;
        if (kind === "document") {
          protocol.set("");
          expanded.set(false);
          w.newDocument(saved.folder, saved.title.slice(0, 195) + " 副本", saved.content);
          return;
        }
        chooseTreeWire(kind, id);
        const tab = activeWire();
        if (!tab || tab.id !== id || tab.type !== kind || tab.pending()) return;
        if (action === "method") newTCPMethod(tab);
        else duplicateWire(tab);
      });
      return;
    }
    w.act(() => runRequestTreeCommand(w, action, id, active, restore, kind));
  }
  function folderCommand(path: string, action: string, opener: any) {
    const owner = w.project(),
      seq = ++folderCommandSequence;
    const available = () =>
      seq === folderCommandSequence &&
      w.project() === owner &&
      treePane() &&
      !popup() &&
      !projectFormDepth() &&
      !w.shareEditor() &&
      !topMenuOpen() &&
      !!owner &&
      activeFolderPaths(owner).has(path);
    const restore = () =>
      requestAnimationFrame(() => {
        if (w.project()?.id === owner?.id && treePane()) opener?.focus();
      });
    if (!owner || !available() || folderAction()) return;
    if (action === "create") {
      openCreate(path, opener, true);
      return;
    }
    if (action === "edit" || action === "move" || action === "trash") {
      folderAction.set({ action, owner, path, opener });
      return;
    }
    w.act(async () => {
      if (action === "share") {
        await openSavedShare(w, "folder", path, available, restore);
      } else if (action === "copy") {
        const result = await w.api(
          w.projectPath() +
            "/directory-clipboard?folder=" +
            encodeURIComponent(path),
        );
        if (!available()) return;
        if (
          typeof result.text !== "string" ||
          !isDirectoryClipboard(result.text)
        )
          throw Error("没有读取到所选目录的复制内容");
        await Clipboard.write({ text: result.text });
        if (available()) {
          restore();
          w.say("复制成功");
        }
      } else if (action === "paste") {
        const text = await Clipboard.readText().catch(() => "");
        if (!available()) return;
        if (!isDirectoryClipboard(text)) {
          folderAction.set({ action, owner, path, opener });
          return;
        }
        await pasteFolder(
          w,
          owner,
          path,
          text,
          () => available() && !unsaved(),
        );
        revealFolder(path);
        restore();
      }
    });
  }
  w.desktop?.onCloseRequested?.(async ({ quit = false } = {}) => {
    const action = quit || w.preferences()["desktop-close-mode"] === "quit" ? "quit" : "tray";
    if (action === "tray" || !unsaved()) {
      await w.desktop.completeClose(action, false, locale());
      return;
    }
    const choice = await confirmDialog.show({
      tone: "warning",
      title: "关闭工作台",
      description: "当前项目有未保存的修改。如果您选择不保存，这些更改将丢失。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
        { id: "quit", label: "不保存", tone: "secondary" },
        { id: "save", label: "保存并退出", tone: "primary" },
      ],
    });
    try {
      if (choice.action === "save") await saveAll();
      await w.desktop.completeClose(
        choice.action === "save" ? "quit" : choice.action || "cancel",
        choice.action === "quit",
        locale(),
      );
    } catch (e) {
      w.say((e as Error).message);
      await w.desktop.completeClose("cancel", false, locale());
    }
  });
  function chooseDocument(id: string) {
    protocol.set("");
    expanded.set(false);
    w.act(() => w.openDocument(id));
  }
  function chooseTreeWire(kind: string, id: string) {
    const project = w.project();
    const list =
      kind === "grpc"
        ? project?.settings?.grpcDefinitions
        : kind === "socketio"
          ? project?.settings?.socketioDefinitions
          : project?.protocols;
    const saved = list?.find(
      (v: RecordData) =>
        v.id === id &&
        !v.deletedAt &&
        (kind === "grpc" || kind === "socketio" || v.type === kind),
    );
    if (saved && protocolNames[kind]) openProtocol(protocolNames[kind], saved);
  }
  function revealFolderPath(folder: string) {
    setClosed(closed().filter((path) =>
      path !== folder && !folder.startsWith(path + "/"),
    ));
  }
  function locateCurrentResource() {
    const pane = w.pane();
    if (pane === "interfaces") {
      refProjectInterfaces?.focus();
      return;
    }
    if (pane === "directory") {
      const folder = w.activeFolder();
      if (!folder) return;
      search.set("");
      treeFilters.clearFilters();
      revealFolderPath(folder);
      focusTreeFolder?.(folder);
      return;
    }
    const wire = activeWire();
    const kind = pane === "docs" ? "document" : wire?.type || "http";
    const id = pane === "docs" ? w.documentId() : wire?.id || w.selected();
    const project = w.project();
    if (!id || !project) {
      w.say(caption("请先选择资源"));
      return;
    }
    const treeProject = { ...project, requests: w.listedRequests(), documents: w.visibleDocuments() };
    const matches = (item: RecordData) => item.kind === kind && item.id === id && !item.deletedAt;
    const visible = workspaceTreeItems(treeProject, search(), "all").find((item) => matches(item) && treeFilters.matches(item));
    const resource = visible || workspaceTreeItems(treeProject, "", "all").find(matches);
    if (!resource) {
      w.say(caption("请先保存资源再定位"));
      return;
    }
    if (!visible) {
      search.set("");
      treeFilters.clearFilters();
    }
    revealFolderPath(String(resource.folder || ""));
    locateTreeRow?.(kind, id);
  }
  function addWorkspaceTab(compact: boolean) {
    return (
      <WorkspaceTabAdd
        id="workspace-add"
        title={caption("新建接口标签页")}
        compact={compact}
        bind={(v) => { refTabAdd = v; }}
        onPress={() => openCreate("", refTabAdd)}
      />
    );
  }
  function rightTabUtilities(navigation: WorkspaceTabNavigation) {
    return (
      <View
        testID="workspace-tab-right-tools"
        style={{
          ...row,
          flexShrink: 0,
          gap: 8,
          paddingLeft: 8,
        }}
      >
        <If when={contentWidth() > points(580)}>
          {() => (
            <View style={{ ...row, gap: 4 }}>
              <Button
                title={caption("向左滚动标签")}
                hoverColor={colors().link}
                icon="chevron-left"
                size={13}
                disabled={!navigation.canScrollLeft()}
                style={{
                  width: 22,
                  height: 24,
                  paddingHorizontal: 0,
                }}
                onPress={() => navigation.scroll(-1)}
              />
              <Button
                title={caption("向右滚动标签")}
                hoverColor={colors().link}
                icon="chevron-right"
                size={13}
                disabled={!navigation.canScrollRight()}
                style={{
                  width: 22,
                  height: 24,
                  paddingHorizontal: 0,
                }}
                onPress={() => navigation.scroll(1)}
              />
            </View>
          )}
        </If>
        <EnvironmentCapsule
          compact={contentWidth() < points(600)}
          environments={w.project()?.environments || []}
          value={w.environment()}
          onChange={w.chooseEnvironment}
          onOpenSettings={openEnvironmentManager}
        />
      </View>
    );
  }
  function workspaceTabUtilities(compact: boolean, navigation: WorkspaceTabNavigation) {
    if (!compact) return rightTabUtilities(navigation);
    return (
      <>
        <EnvironmentCapsule
          compact
          iconOnly={contentWidth() < compactEnvironmentThreshold}
          environments={w.project()?.environments || []}
          value={w.environment()}
          onChange={w.chooseEnvironment}
          onOpenSettings={openEnvironmentManager}
        />
      </>
    );
  }
  const popupTitle = () =>
    (
      ({
        share: "分享接口",
        trash: "回收站",
        "curl-preview": "生成 cURL",
        env: "环境管理",
        status: "本地 MCP",
        helpers: "参数助手",
      }) as Record<string, string>
    )[popup()] || popup();
  function workspaceFooter() {
    return (
      <If when={footerVisible()}>
        {() => (
          <View testID="workspace-footer" style={{
            ...row, height: 28, flexShrink: 0, paddingHorizontal: 12, gap: 8,
            borderTopWidth: 1, borderColor: colors().line,
            backgroundColor: colors().bg,
          }}>
            <Button
              id="navigation-mode"
              icon={simpleMode() ? "chevron-right" : "chevron-left"}
              label={caption(simpleMode() ? "普通模式" : "精简模式")}
              tooltip={caption(simpleMode() ? "显示左侧导航" : "隐藏左侧导航")}
              size={13}
              style={{ height: 26, paddingHorizontal: 6 }}
              onPress={() => w.act(() => w.prefer("hide-navigation", simpleMode() ? null : "on"))}
            />
            <View style={{ flex: 1 }} />
            <AppearanceButton open={popup() === "appearance"}
              bind={(v) => { refAppearance = v; }} show={() => show("appearance")} />
          </View>
        )}
      </If>
    );
  }
  return (
    <View
      style={{
        flex: 1,
        // Let the native blur surround the workspace, including its rounded corners.
        backgroundColor: platform.os === "windows" || platform.os === "macos"
          ? colors().glass
          : colors().panel,
        // GTK paints overlays in a separate layer and supports filters on their source.
        filter:
          platform.os === "linux" && blurredDialogs() ? "blur(3px)" : undefined,
      }}
    >
      <TopBar
        onWindowClose={p.onWindowClose}
        projectName={w.project()?.name}
        projectsOpen={popup() === "projects"}
        hasProject={Boolean(w.project())}
        projectMenuDisabled={
          !w.project() || !!w.running() || w.saving() || !!w.lifecycle()
        }
        unsaved={unsaved()}
        plansActive={w.pane() === "plans"}
        appearanceOpen={popup() === "appearance"}
        footerVisible={footerVisible()}
        theme={w.theme()}
        mcp={w.mcp()}
        mcpUnavailable={w.mcpUnavailable()}
        mcpToggling={w.mcpToggling()}
        onTopMenuOpen={topMenuOpen.set}
        onCreateProject={(opener) => show("newProject", opener)}
        onImportProject={() => enterPage("settings", "import")}
        onOpenProjects={openProjects}
        onOpenLocation={() => w.act(() => w.openLocation())}
        onReloadProject={() => w.act(() => switchProject(w.project()!.id))}
        onSaveProject={() => w.act(saveAll)}
        onOpenPlans={() => enterPage("plans")}
        onOpenMcpSettings={() => enterPage("settings", "mcp")}
        onToggleMcp={(next) => w.act(() => w.toggleMcp(next))}
        onToggleTheme={() => w.act(w.setTheme)}
        onOpenAppearance={() => show("appearance")}
        bindProject={(v) => {
          refProject = v;
        }}
        bindAppearance={(v) => {
          refAppearance = v;
        }}
      />
      <View style={{ ...row, alignItems: "stretch", flex: 1, minHeight: 0 }}>
        <View
          style={{
            width: railWidth(),
            display: simpleMode() ? "none" : undefined,
            flexDirection: "column",
            alignItems: "center",
            paddingTop: railInset(),
            paddingBottom: 8,
          }}
        >
          <View
            accessibilityElementsHidden
            style={{
              position: "absolute",
              top: 0,
              left: railMargin(),
              width: railButtonWidth(),
              height: railButtonHeight(),
              borderRadius: 10,
              backgroundColor: colors().soft,
              opacity: railPillOpacity,
              pointerEvents: "none",
              transform: [{ translateY: railPillY }],
            }}
          />
          <Each of={simpleMode() ? [] : pages} key={(v) => v[0]}>
            {(page) => (
              <View
                style={{
                  marginTop: page()[0] === "trash" ? "auto" : 0,
                  marginBottom: page()[0] === "trash" ? 0 : railButtonGap(),
                }}
              >
                <Button
                  id={"page-" + page()[0]}
                  bind={
                    page()[0] === "trash"
                      ? (v) => {
                          refTrash = v;
                        }
                      : undefined
                  }
                  title={caption(page()[1])}
                  tooltip={
                    page()[0] === "git"
                      ? caption("在项目位置打开终端")
                      : undefined
                  }
                  current={requestRail(page()[0]) ? "page" : undefined}
                  style={{
                    width: railButtonWidth(),
                    height: railButtonHeight(),
                    flexDirection: "column",
                    paddingHorizontal: 0,
                    gap: 4,
                  }}
                  onHoverChange={(over) => {
                    if (over) hoveredPage.set(page()[0]);
                    else if (hoveredPage() === page()[0]) hoveredPage.set(null);
                  }}
                  hoverStyle={{ backgroundColor: "transparent" }}
                  activeStyle={{ backgroundColor: "#ffffff28" }}
                  focusVisibleStyle={{ outlineColor: colors().link, outlineOffset: -2 }}
                  onPress={() => enterPage(page()[0])}
                >
                  <Glyph
                    name={"nav-" + page()[0]}
                    color={railInk(page()[0])}
                  />
                  <Label size={railButtonWidth() < 42 && page()[0] === "trash" ? 12 : 14} color={railInk(page()[0])}>
                    {locale() === "en" && page()[0] === "dictionary" ? "Dict" : caption(page()[1])}
                  </Label>
                </Button>
              </View>
            )}
          </Each>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View
            testID="workspace-card"
            style={{
              ...row,
              alignItems: "stretch",
              flex: 1,
              minHeight: 0,
              marginRight: cardGap,
              marginBottom: cardGap,
              borderRadius: cornerRadius,
              backgroundColor: colors().bg,
              overflow: "hidden",
            }}
          >
            <If when={treePane()}>
              {() => (
                <View
                  testID="workspace-tree-sidebar"
                  style={{
                    width: sideWidth(),
                    flexShrink: 0,
                    backgroundColor: colors().panel,
                    borderRightWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <View
                    style={{
                      ...row,
                      height: 48,
                      paddingHorizontal: sideInset(),
                      paddingBottom: 0,
                      gap: 4,
                    }}
                  >
                    <SearchField
                      id="tree-search"
                      label="搜索接口"
                      placeholder={compactSide() ? (locale() === "en" ? "Find" : "搜索") : "关键字/URL"}
                      fontSize={14}
                      iconSize={compactSide() ? 12 : 14}
                      value={search()}
                      change={search.set}
                      focused={treeSearchFocused()}
                      onFocusChange={treeSearchFocused.set}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        paddingLeft: compactSide() ? 0 : 8,
                        paddingRight: compactSide() ? 0 : 4,
                        gap: compactSide() ? 0 : 4,
                        backgroundColor: colors().bg,
                        borderRadius: cornerRadius + 3,
                      }}
                      trailing={
                        <InterfaceStatusMenu
                          w={w}
                          filter
                          compact={sideWidth() < points(244)}
                          value={treeStatus()}
                          change={treeStatus.set}
                        />
                      }
                    />
                    <Button
                      id="add-request"
                      title={caption("新建接口")}
                      icon="add"
                      size={16}
                      primary
                      bind={(v) => {
                        refAdd = v;
                      }}
                      onPress={() => openCreate()}
                      style={{
                        width: 32,
                        height: 32,
                        paddingHorizontal: 0,
                        borderRadius: cornerRadius + 3,
                      }}
                    />
                  </View>
                  <View
                    style={{
                      ...row,
                      paddingHorizontal: sideInset(),
                      height: 28,
                      gap: compactSide() ? 1 : 4,
                    }}
                  >
                    <Button
                      id="open-all-interfaces"
                      hoverColor={colors().link}
                      label={compactSide() ? undefined : caption("全部接口")}
                      title={caption("打开全部接口列表")}
                      icon="nav-apis"
                      size={13}
                      bind={(v) => (refProjectInterfaces = v)}
                      disabled={!w.project()}
                      onPress={() => {
                        openProjectInterfaces();
                        focusWorkspaceTab();
                      }}
                      selected={w.pane() === "interfaces"}
                      style={{
                        height: 26,
                        paddingHorizontal: 4,
                        flexShrink: 1,
                        minWidth: 0,
                        gap: 4,
                        justifyContent: "flex-start",
                      }}
                    />
                    <View style={{ flex: 1, minWidth: 0 }} />
                    <ListFilters
                      id="tree-type"
                      title={caption("内容类型")}
                      compact
                      state={treeTypes}
                    />
                    <TreeActions
                      w={w}
                      unsaved={unsaved}
                      locate={locateCurrentResource}
                      hasFolders={!!treeFolders().size}
                      expanded={allTreeFoldersOpen()}
                      toggle={() => setClosed(allTreeFoldersOpen() ? [...treeFolders()] : [])}
                    />
                  </View>
                  <Scroll
                    ref={(v) => {
                      treeViewport = v;
                      if (!v) treeScrollY.set(0);
                    }}
                    onScroll={(e) => treeScrollY.set(e.offset.y)}
                    style={{
                      flex: 1,
                      minHeight: 0,
                      paddingHorizontal: sideInset(),
                      paddingTop: width() > 900 ? 4 : 0,
                    }}
                  >
                    <WorkspaceTree
                      indent={sideWidth() < 240 ? 16 : 24}
                      sidebarWidth={sideWidth()}
                      compact={compactSide()}
                      w={w}
                      search={search()}
                      filters={treeFilters}
                      closed={closed()}
                      viewport={() => treeViewport}
                      scrollY={treeScrollY}
                      canDrag={canDragTree}
                      drop={(owner, source, target) => w.act(() => dropTreeRow(owner, source, target))}
                      activeWire={
                        activeWire()
                          ? { id: activeWire()!.id, kind: activeWire()!.type }
                          : undefined
                      }
                      toggleFolder={toggleFolder}
                      openFolder={pressFolder}
                      newInFolder={(path, anchor) =>
                        openCreate(path, anchor, true)
                      }
                      folderCommand={folderCommand}
                      requestCommand={requestCommand}
                      bindFolderFocus={(fn) => (focusTreeFolder = fn)}
                      chooseHTTP={chooseRequest}
                      chooseDocument={chooseDocument}
                      chooseWire={chooseTreeWire}
                      bindLocate={(fn) => (locateTreeRow = fn)}
                    />
                    <Button
                      id="sidebar-new"
                      hoverColor={colors().link}
                      icon="add"
                      label={caption("新建")}
                      style={{
                        height: 36,
                        marginVertical: 2 * sidebarRowGap,
                      }}
                      bind={(v) => {
                        sidebarNew = v;
                      }}
                      onPress={() => openCreate("", sidebarNew, true)}
                    />
                  </Scroll>
                  <View
                    role="adjustable"
                    focusable
                    ref={(v) => {
                      refSeparator = v;
                    }}
                    testID="resize-sidebar"
                    onPress={() => refSeparator?.focus()}
                    accessibilityLabel="调整侧栏宽度"
                    accessibilityValue={{
                      min: sideMin(),
                      max: sideLimit(),
                      now: sideWidth(),
                      text: sideWidth() + " 像素",
                    }}
                    style={{
                      position: "absolute",
                      right: 0,
                      top: 0,
                      bottom: 0,
                      width: 5,
                      cursor: "col-resize",
                      transitionProperty: reduceAppMotion()
                        ? "none"
                        : "background-color",
                      transitionDuration: reduceAppMotion() ? 0 : 120,
                    }}
                    hitSlop={{ left: 3, right: 3 }}
                    hoverStyle={{ backgroundColor: colors().blue + "40" }}
                    focusVisibleStyle={{ backgroundColor: colors().blue }}
                    captureKeys={["ArrowLeft", "ArrowRight", "Home", "End"]}
                    onKeyDown={(e) => {
                      const step = e.modifiers.shift ? 36 : 12;
                      const next: Record<string, number> = {
                        ArrowLeft: sideWidth() - step,
                        ArrowRight: sideWidth() + step,
                        Home: sideMin(),
                        End: sideLimit(),
                      };
                      if (e.key in next) storeSide(next[e.key]);
                    }}
                    onStartShouldSetResponder={() => true}
                    onResponderGrant={(e) => {
                      refSeparator?.focus();
                      drag = e.pageX;
                      startWidth = sideWidth();
                      originalSide = side();
                    }}
                    onResponderMove={(e) =>
                      side.set(boundedSide(startWidth + e.pageX - drag))
                    }
                    onResponderRelease={(e) => {
                      if (e.pageX !== drag)
                        storeSide(startWidth + e.pageX - drag);
                      else side.set(originalSide);
                    }}
                    onResponderTerminate={() => side.set(originalSide)}
                  />
                </View>
              )}
            </If>
            <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
              <WorkspaceTabBar
                id="workspace-tabs-frame"
                label="工作区标签"
                visible={treePane()}
                compact={compactTabs()}
                tabs={workspaceTabs()}
                active={selectedTabKey()}
                bindSwitch={(key, node) => {
                  if (node) tabSwitches.set(key, node);
                  else tabSwitches.delete(key);
                }}
                select={(tab) => {
                  activateWorkspaceTab(tab);
                  focusWorkspaceTab();
                }}
                move={(key, tab) => moveWorkspaceTab(key, tab.key)}
                close={(tab, restoreFocus) =>
                  w.act(() => closeWorkspaceTabs([tab], { restoreFocus }))
                }
                add={addWorkspaceTab}
                action={tabAction}
                clone={cloneTab}
                canClone={canCloneTab}
                utilities={workspaceTabUtilities}
              />
              <SpringStage
                stageKey={() => w.pane() + "::" + selectedTabKey()}
                direction={paneDirection}
                axis="y"
                distance={10}
                scale={0.996}
                origin={paneDirection() >= 0 ? "top center" : "bottom center"}
                spring={SPRING_SMOOTH}
              >
              <If
                when={w.pane() === "apis"}
                else={
                  <If
                    when={w.pane() === "settings"}
                    else={
                      <If
                        when={w.pane() === "plans"}
                        else={
                          <Resources
                            footer={workspaceFooter}
                            unsaved={unsaved}
                            w={w}
                            sidebarWidth={sideWidth()}
                            saveDirectory={saveActiveDirectory}
                            directoryControls={directoryControls}
                            recentFolders={{
                              open: (path) => {
                                openFolder(path);
                                focusWorkspaceTab();
                              },
                              canChange: canRebaseFolder,
                              removed: (path) => folderChanged(path, null, true, false),
                            }}
                            openDebug={(id) => {
                              chooseRequest(id);
                              w.mode.set("调试");
                              focusWorkspaceTab();
                            }}
                            openDirectoryResource={(item) => {
                              if (item.kind === "http") chooseRequest(item.id);
                              else if (item.kind === "document") chooseDocument(item.id);
                              else chooseTreeWire(item.kind, item.id);
                              focusWorkspaceTab();
                            }}
                            protocolBusy={() =>
                              projectWires().some((t) => t.pending())
                            }
                          />
                        }
                      >
                        {() => (
                          <Each
                            of={w.project() ? [w.project()!.id] : []}
                            key={(id) => id}
                          >
                            {() => <Plans w={w} s={plans()} openGuide={() => enterPage("settings", "mcp")} />}
                          </Each>
                        )}
                      </If>
                    }
                  >
                    {() => (
                      <Each
                        of={w.project() ? [w.project()!.id] : []}
                        key={(id) => id}
                      >
                        {() => (
                          <ProjectSettings
                            footer={workspaceFooter}
                            w={w}
                            sidebarWidth={settingsWidth()}
                            section={settingsPage}
                            archive={archive}
                            exportReview={exportReview}
                            exportReady={() => !unsaved() && !w.lifecycle() && !w.saving()}
                            prepareImport={prepareImport}
                          />
                        )}
                      </Each>
                    )}
                  </If>
                }
              >
                {() => (
                  <If
                    when={activeWire()?.id}
                    else={
                      <If
                        when={current()}
                        else={
                          <If
                            when={w.project() && !w.problem()}
                            else={
                              <If
                                when={!w.problem() && !w.project() && w.starting()}
                                else={
                                  <View
                                    style={{
                                      flex: 1,
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: 12,
                                    }}
                                  >
                                    <Label color={colors().muted}>
                                      {w.problem() ||
                                        (w.project()
                                          ? "选择或新建接口"
                                          : "打开本地项目")}
                                    </Label>
                                    <Button
                                      label={w.problem() ? "重试" : "＋ 新建"}
                                      onPress={() =>
                                        w.problem()
                                          ? void w.start()
                                          : w.project()
                                            ? openCreate()
                                            : show("newProject")
                                      }
                                    />
                                  </View>
                                }
                              >
                                {() => <WorkbenchShellSkeleton />}
                              </If>
                            }
                          >
                            {() => (
                              <WorkspaceWelcome
                                settings={() => enterPage("settings", "mcp")}
                                importProject={() => enterPage("settings", "import")}
                                create={() => {
                                  folderTarget.set("");
                                  make("HTTP");
                                }}
                              />
                            )}
                          </If>
                        }
                      >
                        {() => (
                          <RequestEditor
                            createPlan={createRequestPlan}
                            saveAll={saveAll}
                            w={w}
                            width={contentWidth()}
                            expanded={expanded()}
                            expand={expanded.set}
                            split={split()}
                            changeSplit={changeSplit}
                            popup={show}
                            showRequestPanel={(kind, opener) => requestPanel.set({ kind, owner: panelOwner(), opener })}
                            overlayOpen={!!popup() || topMenuOpen() || !!projectFormDepth()}
                          />
                        )}
                      </If>
                    }
                  >
                    {() => (
                      <Each
                        of={[activeWire()!]}
                        key={(t) => t.project + "/" + t.tabId}
                      >
                        {(tab) => (
                          <ProtocolEditor
                            w={w}
                            tab={tab()}
                            width={contentWidth()}
                            tcpMethods={tcpMethods(tab())}
                            newTCPMethod={() => newTCPMethod(tab())}
                            openTCP={openTCP}
                            switchSocket={() => switchSocket(tab())}
                            duplicate={() => duplicateWire(tab())}
                            register={(a) => {
                              wireActions = a;
                            }}
                          />
                        )}
                      </Each>
                    )}
                  </If>
                )}
              </If>
              </SpringStage>
              <If when={w.pane() !== "settings" && w.pane() !== "dictionary"}>{workspaceFooter}</If>
            </View>
          </View>
        </View>
      </View>
      <If when={requestPanel()}>
        {(entry) => <RequestPanels w={w} panel={entry().kind} close={closeRequestPanel} />}
      </If>
      <If when={popup() === "appearance"}>
        {() => <Appearance w={w} close={dismiss} />}
      </If>
      <If when={popup() && popup() !== "appearance" && !textImportOpen()}>
        {() => (
          <View
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
            }}
          >
            <View
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor:
                  popup() === "trash" ? "rgba(0,0,0,0.44)" : "transparent",
              }}
              onPress={dismiss}
            />
            <OriginSpringSurface
              testID={
                popup() === "create"
                  ? "api-create-menu"
                  : popup() === "projects"
                    ? "project-search-popup"
                    : "native-panel"
              }
              origin={
                popup() === "create"
                  ? "top left"
                  : popup() === "trash"
                    ? "bottom left"
                    : popup() === "projects"
                      ? "top center"
                      : "top right"
              }
              fromScale={
                popup() === "create" && placeBesideFolder ? 0.97
                  : popup() === "projects" ? 0.94 : popup() === "trash" ? 0.92 : 0.9
              }
              offsetX={popup() === "create" && placeBesideFolder ? -8 : 0}
              offsetY={
                popup() === "create" && placeBesideFolder ? 0
                  : popup() === "trash" ? 14 : popup() === "projects" ? -4 : -8
              }
              onLayout={(e) => {
                if (popup() === "create")
                  createHeight.set(e.bounds.size.height);
              }}
              style={{
                position: "absolute",
                top: panelTop(),
                left: panelLeft(),
                width: popupWidth(),
                maxHeight: Math.min(580, windowSize().height - panelTop() - 12),
                height:
                  popup() === "trash"
                    ? trashHeight()
                    : undefined,
                padding: popup() === "trash" ? 0 : 12,
                paddingHorizontal: popup() === "trash" ? 20 : 12,
                paddingBottom: popup() === "trash" ? 12 : undefined,
                gap: 8,
                backgroundColor: colors().surface,
                borderWidth: popup() === "trash" ? 0 : 1,
                borderColor: colors().edge,
                borderRadius: cornerRadius + 8,
                boxShadow: colors().shadow,
              }}
            >
              <If
                when={
                  popup() === "create" && menuAnchor()?.pointer !== undefined
                }
              >
                {() => (
                  <View
                    style={{
                      position: "absolute",
                      left: (menuAnchor()?.pointer || 0) - 5,
                      top: -5,
                      width: 8,
                      height: 8,
                      rotate: "45deg",
                      borderLeftWidth: 1,
                      borderTopWidth: 1,
                      borderColor: colors().edge,
                      backgroundColor: colors().surface,
                      pointerEvents: "none",
                    }}
                  />
                )}
              </If>
              <If
                when={popup() === "create"}
                else={
                  <If
                    when={popup() === "projects"}
                    else={
                      <View
                        style={{
                          gap: popup() === "trash" ? 0 : 8,
                          flex: popup() === "trash" ? 1 : undefined,
                          minHeight: 0,
                        }}
                      >
                        <View
                          style={{
                            ...row,
                            justifyContent: "space-between",
                            height: popup() === "trash" ? 54 : undefined,
                          }}
                        >
                          <Label bold size={popup() === "trash" ? 16 : 13}>
                            {popupTitle()}
                          </Label>
                          <Button
                            title={caption("关闭")}
                            icon="close"
                            bind={(v) => {
                              refPanelClose = v;
                            }}
                            onPress={dismiss}
                          />
                        </View>
                        <If when={popup() === "trash"}>
                          {() => <RecycleBin w={w} />}
                        </If>
                        <If when={popup() === "share"}>
                          {() => (
                            <View style={{ gap: 8 }}>
                              <Label wrap color={colors().muted}>
                                离线文档包含接口参数和响应示例。
                              </Label>
                              <Each of={["HTML", "Markdown"]}>
                                {(fmt) => (
                                  <Button
                                    label={"导出 " + fmt() + " 文档"}
                                    outline
                                    onPress={() =>
                                      w.act(async () => {
                                        if (
                                          await w.desktop?.exportDocument(
                                            w.project()?.id,
                                            current(),
                                            fmt() === "HTML"
                                              ? "html"
                                              : "markdown",
                                          )
                                        ) {
                                          dismiss();
                                          w.say("文档已导出");
                                        }
                                      })
                                    }
                                  />
                                )}
                              </Each>
                              <Button
                                label="复制接口 URL"
                                onPress={() =>
                                  w.act(async () => {
                                    await Clipboard.write({
                                      text: current()?.url || "",
                                    });
                                    dismiss();
                                    w.say("已复制");
                                  })
                                }
                              />
                            </View>
                          )}
                        </If>
                        <If when={popup() === "curl-preview"}>
                          {() => (
                            <View style={{ gap: 12 }}>
                              <Scroll style={{ height: 140, padding: 8 }}>
                                <If
                                  when={curlError() || curlCode()}
                                  else={<CodeBlockSkeleton label="正在生成…" />}
                                >
                                  {() => (
                                    curlError() ? <Label wrap>{curlError()}</Label> :
                                      <CodePreview label="cURL 预览" language="bash" value={curlCode()} />
                                  )}
                                </If>
                              </Scroll>
                              <Button
                                label="复制 cURL"
                                disabled={!curlCode()}
                                onPress={() =>
                                  w.act(async () => {
                                    await Clipboard.write({ text: curlCode() });
                                    dismiss();
                                    w.say("已复制 cURL");
                                  })
                                }
                              />
                            </View>
                          )}
                        </If>
                      </View>
                    }
                  >
                    {() => (
                      <View style={{ gap: 8 }}>
                        <Field
                          id="project-name-search"
                          label={caption("搜索项目")}
                          placeholder={caption("搜索名称、描述或 ID")}
                          value={projectSearch()}
                          change={projectSearch.set}
                          bind={(v) => {
                            refSearch = v;
                          }}
                        />
                        <Scroll
                          contentStyle={{ gap: sidebarRowGap }}
                          style={{
                            maxHeight: Math.max(
                              0,
                              Math.min(300, windowSize().height - panelTop() - 75),
                            ),
                          }}
                        >
                          <If when={!matchingProjects().length}>
                            {() => (
                              <Label
                                id="project-search-empty"
                                wrap
                                color={colors().muted}
                                style={{ padding: 12 }}
                              >
                                {caption("没有匹配的项目")}
                              </Label>
                            )}
                          </If>
                          <Each of={matchingProjects()} key={(x) => x.id}>
                            {(item) => (
                              <Button
                                id={"project-picker-row-" + item().id}
                                title={item().name}
                                description={
                                  item().pickerId
                                    ? [item().pickerDescription, `ID ${item().id}`]
                                        .filter(Boolean)
                                        .join(" · ")
                                    : undefined
                                }
                                tooltip={false}
                                icon="folder"
                                selected={w.project()?.id === item().id}
                                bind={(ref) => {
                                  const id = item().id;
                                  if (ref) projectPickerRows.set(id, ref);
                                  else projectPickerRows.delete(id);
                                }}
                                keys={["ArrowUp", "ArrowDown", "Home", "End"]}
                                onKey={(key) =>
                                  focusAdjacentProject(item().id, key)
                                }
                                onPress={() =>
                                  w.act(() => switchProject(item().id))
                                }
                                style={{
                                  justifyContent: "flex-start",
                                  height: "auto",
                                  minHeight: item().pickerId ? 46 : 30,
                                  paddingVertical: 8,
                                }}
                              >
                                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                                  <Label wrap bold={!!item().pickerId}>
                                    {item().name}
                                  </Label>
                                  <If when={item().pickerId}>
                                    {() => (
                                      <View style={{ ...row, gap: 8 }}>
                                        <If when={item().pickerDescription}>
                                          {() => (
                                            <Label
                                              size={11}
                                              color={colors().muted}
                                              style={{ flex: 1, minWidth: 0 }}
                                            >
                                              {item().pickerDescription}
                                            </Label>
                                          )}
                                        </If>
                                        <Label
                                          size={11}
                                          color={colors().muted}
                                          style={{ fontFamily: codeFontFamily, flexShrink: 1 }}
                                        >
                                          {`ID ${item().pickerId}`}
                                        </Label>
                                      </View>
                                    )}
                                  </If>
                                </View>
                              </Button>
                            )}
                          </Each>
                        </Scroll>
                      </View>
                    )}
                  </If>
                }
              >
                {() => (
                  <Scroll
                    scrollbar={false}
                    style={{
                      maxHeight: Math.min(554, windowSize().height - panelTop() - 38),
                    }}
                  >
                    <View style={{ gap: 8 }}>
                      <Label
                        bold
                        size={12}
                        color={colors().muted}
                        style={{ lineHeight: 20 }}
                      >
                        {caption("新建")}
                      </Label>
                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          rowGap: 8,
                        }}
                      >
                        <Each of={createItems} key={(x) => x[0]}>
                          {(item) => (
                            <CreateTile
                              name={item()[0]}
                              icon={item()[1]}
                              bind={
                                item()[0] === "HTTP"
                                  ? (v) => {
                                      createFirst = v;
                                    }
                                  : undefined
                              }
                              wide={item()[0] === "目录"}
                              onPress={() => make(item()[0])}
                            />
                          )}
                        </Each>
                      </View>
                      <Label
                        bold
                        size={12}
                        color={colors().muted}
                        style={{ lineHeight: 20, marginTop: 4 }}
                      >
                        {caption("导入")}
                      </Label>
                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          rowGap: 8,
                        }}
                      >
                        <CreateTile
                          name="cURL导入"
                          icon="import-curl"
                          import
                          onPress={() => show("curl")}
                        />
                        <CreateTile
                          name="粘贴接口/文本"
                          icon="import-paste"
                          import
                          onPress={() => {
                            show("paste");
                            const seq = panelSequence;
                            w.act(async () => {
                              const text = await Clipboard.readText();
                              if (seq === panelSequence && popup() === "paste" && !input())
                                input.set(text || "");
                            });
                          }}
                        />
                        <CreateTile
                          name="其他文件导入"
                          icon="import-file"
                          import
                          wide
                          onPress={() => show("file")}
                        />
                      </View>
                    </View>
                  </Scroll>
                )}
              </If>
            </OriginSpringSurface>
          </View>
        )}
      </If>
      <If when={textImportOpen()}>
        {() => {
          const curl = popup() === "curl";
          const seq = panelSequence;
          const owner = w.project()?.id;
          const folder = folderTarget();
          const title = curl ? "从 cURL 导入接口" : "粘贴接口/文本";
          const fieldLabel = curl ? "cURL 命令" : "导入内容";
          const active = () =>
            seq === panelSequence && w.project()?.id === owner && textImportOpen();
          let editor: ViewRef | undefined;
          return (
            <ProjectDialog
              title={title}
              width={704}
              height={460}
              focus={() => editor?.focus()}
              close={() => {
                if (active()) dismiss();
              }}
              canSave={!!input().trim()}
              errorKey={input()}
              stableErrorLayout
              submitLabel="导入"
              pendingLabel="正在导入…"
              submitOnSaveShortcut={false}
              blurBackdrop={false}
              footerHeight={56}
              save={async () => {
                const text = input();
                const imported = await w.importText(
                  text,
                  folder,
                  () => active() && text === input(),
                );
                if (imported) protocol.set("");
                if (!imported && active())
                  throw Error(caption("导入内容或项目已变化，请重试。"));
                return imported;
              }}
            >
              <Label bold>{caption(fieldLabel)}</Label>
              <CodeField
                id="text-import-content"
                label={caption(fieldLabel)}
                placeholder={
                  curl ? "curl https://example.com/api" : caption("粘贴接口或 URL")
                }
                language={curl ? "bash" : undefined}
                value={input()}
                change={input.set}
                bind={(v) => (editor = v.node)}
                style={{
                  height: Math.max(90, Math.min(256, windowSize().height - 226)),
                  padding: 12,
                  backgroundColor: colors().panel,
                }}
              />
            </ProjectDialog>
          );
        }}
      </If>
      <If when={createDialog()}>
        {() => {
          const form = createDialog()!;
          return (
            <ProjectCreation
              w={w}
              state={creation}
              prepare={allowLeave}
              active={() => createDialog() === form}
              adopted={() => {
                protocol.set("");
                focusWorkspaceTab();
              }}
              close={(restore = true) => {
                if (createDialog() !== form) return;
                createDialog.set(null);
                if (restore && w.project()?.id === form.owner)
                  setTimeout(() => form.opener?.focus(), 0);
              }}
            />
          );
        }}
      </If>
      <If when={manualActive()}>
        {() => {
          const opened = manualImport()!;
          return (
            <ProjectImport
              w={w}
              prepare={prepareImport}
              manual={{
                active: () => manualImport() === opened && manualActive(),
                close: (restore) => {
                  if (manualImport() === opened) closeManual(restore);
                },
                reveal: (id) => {
                  if (w.project()?.id !== opened.project) return;
                  chooseRequest(id);
                  w.clearResult(id);
                  if (w.current()?.importNotes?.length) w.mode.set("设计");
                  focusWorkspaceTab();
                },
              }}
            />
          );
        }}
      </If>
      <If when={planSeed()?.project === w.project()?.id && !!planSeed()}>
        {() => (
          <ProjectDialog
            title="新建执行计划"
            close={() => planSeed.set(null)}
            canSave={!!seedName().trim()}
            save={async () => {
              const seed = planSeed();
              if (!seed || w.project()?.id !== seed.project)
                throw Error("项目已变化");
              const state = plans();
              if (!seed.planId) {
                state.create(seed.request);
                seed.planId = state.selected();
              }
              state.select(seed.planId);
              state.edit({ name: seedName().trim() });
              await state.save();
              enterPage("plans");
            }}
          >
            <Label>计划名称</Label>
            <Field label="计划名称" value={seedName()} change={seedName.set} />
            <Label color={colors().muted} wrap>
              保存当前接口快照，后续接口变更不会影响计划。
            </Label>
          </ProjectDialog>
        )}
      </If>
      <If when={creatingGrpc() && creatingGrpc()?.owner === w.project()?.id}>
        {() => (
          <GrpcCreation
            chooseDirectory={w.desktop?.chooseProtoDirectory}
            close={() => creatingGrpc.set(null)}
            create={(draft) => openProtocol(protocolNames.grpc, undefined, undefined, draft)}
          />
        )}
      </If>
      <If when={exportReview()}>{() => exportReview()!()}</If>
      <If when={requestMove() && requestMove()?.intent.owner.id === w.project()?.id}>
        {() => {
          const { intent, restore } = requestMove()!;
          return (
            <DirectoryStructureDialog
              w={w}
              intent={intent}
              initialFolder={intent.items[0].folder}
              current={() => treePane() && w.project() === intent.owner}
              controls={directoryControls}
              applied={() => {
                const { kind, id } = intent.items[0];
                const project = w.project();
                if (!project || intent.action !== "move") return;
                const target = directoryResourceList(project, kind).find(
                  (r: RecordData) => r.id === id && !r.deletedAt,
                );
                if (target?.folder) revealFolderPath(target.folder);
              }}
              close={() => {
                requestMove.set(null);
                restore();
              }}
            />
          );
        }}
      </If>
      <If when={folderAction() && folderAction()?.owner.id === w.project()?.id}>
        {() => (
          <FolderActionDialog
            w={w}
            intent={folderAction()!}
            current={() => treePane() && folderAction()?.owner === w.project()}
            clean={() =>
              !unsaved() && !planState()?.activeRun() && !planState()?.pending()
            }
            canRebase={() =>
              !!folderAction() && canRebaseFolder(folderAction()!.path)
            }
            changed={folderChanged}
            revealPasted={revealFolder}
            close={closeFolderAction}
          />
        )}
      </If>
      <Each
        of={
          w.shareEditor() && w.shareEditor()?.project === w.project()?.id
            ? [w.shareEditor()!]
            : []
        }
        key={(seed) => seed.ref || seed.id || seed.kind || "custom"}
      >
        {(item) => {
          const seed = item();
          return (
            <ShareEditor
              w={w}
              seed={seed}
              close={() => {
                if (w.shareEditor() !== seed) return;
                w.shareEditor.set(null);
                seed.restore?.();
              }}
            />
          );
        }}
      </Each>
      <If when={environmentManager()?.owner === w.project()?.id && !!environmentManager()}>
        {() => {
          const opened = environmentManager()!;
          return (
            <EnvironmentManager
              initial={opened.initial}
              w={w}
              close={() => {
                if (environmentManager() !== opened) return;
                environmentManager.set(null);
                setTimeout(() => opened.opener?.focus(), 0);
              }}
            />
          );
        }}
      </If>
      <NoticeToast message={w.notice()} onDismiss={() => w.notice.set("")} />
      <ConfirmDialogHost />
    </View>
  );
}
