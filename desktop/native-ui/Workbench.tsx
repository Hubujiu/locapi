import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { WorkspaceTree } from "./WorkspaceTree";
import { directoryDetails, saveDirectoryScopes } from "./directory-scopes";
import { directoryResourceList } from "../../src/shared/protocol-organization.js";
import type { DirectorySelection } from "./directory-batch";
import type { DirectoryStructureAction } from "./directory-structure";
import { ScopedExport } from "./ScopedExport";
import { workspaceTreeItems, workspaceTreeTypes } from "../../src/shared/workspace-tree-items.js";
import {
  FolderActionDialog,
  insideFolder,
  pasteFolder,
  type FolderIntent,
} from "./FolderActions";
import { openSavedShare } from "./share-data";
import { isDirectoryClipboard } from "../../src/shared/directory-clipboard.js";
import {
  EnvironmentCapsule,
  WorkspaceTabItem,
  WorkspaceTabMenu,
  workspaceTabBarHeight,
  type WorkspaceTab,
} from "./WorkspaceTabs";
import { ProjectCreation } from "./ProjectCreation";
import { projectCreationState } from "./project-creation";
import { TopBar } from "./TopBar";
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
  reduceMotion,
  setColorScheme,
  signal,
  windowSize,
  type ViewRef,
  type ViewStyle,
} from "nsh";
import { TextView } from "nsh/base";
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
  Label,
  MenuChoice,
  caption,
  colors,
  locale,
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
import { RequestEditor } from "./RequestEditor";
import { GraphQLDesignPreview } from "./GraphQLWorkspace";
import {
  ProtocolEditor,
  createWireTab,
  protocolNames,
  saveWire,
  type Wire,
} from "./Protocols";
import { ProjectSettings } from "./ProjectSettings";
import {
  ProtocolTools,
  ProtocolToolsMenu,
  protocolCaptureDraft,
  type ProtocolCaptureDraft,
  type ProtocolTool,
} from "./ProtocolTools";
import { createNativeProtocolSession } from "./native-protocol-session";
import { createProtocolCapture } from "./protocol-capture";
import { Resources } from "./Resources";
import { RecycleBin } from "./RecycleBin";
import { CodeBlockSkeleton, WorkbenchShellSkeleton } from "./Skeleton";
import {
  OriginSpringSurface,
  SPRING_BOUNCY,
  SPRING_SMOOTH,
  SpringStage,
} from "./Motion";
import { activeFolderPaths } from "../../src/shared/folder-tree.js";

const pages: [Pane, string][] = [
  ["recent", "最近"],
  ["apis", "APIs"],
  ["docs", "文档"],
  ["dictionary", "字典"],
  ["settings", "配置"],
  ["git", "Git"],
  ["trash", "回收站"],
];

function RailIcon(p: { page: Pane; selected: boolean }) {
  const layer = (visible: boolean, hiddenScale: number): ViewStyle => ({
    opacity: visible ? 1 : 0,
    transform: [{ scale: visible ? 1 : hiddenScale }],
    transitionProperty: reduceMotion() ? "none" : "opacity, transform",
    transitionTimingFunction: "spring(310, 22)",
  });
  return (
    <View accessibilityElementsHidden style={{ width: 19, height: 19 }}>
      <View style={layer(!p.selected, 0.82)}>
        <Glyph
          name={"nav-" + p.page + "-outline"}
          variant="outline"
          size={19}
          color={colors().secondary}
        />
      </View>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          ...layer(p.selected, 0.68),
        }}
      >
        <Glyph
          name={"nav-" + p.page + "-filled"}
          variant="fill"
          size={19}
          color={colors().blue}
        />
      </View>
    </View>
  );
}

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
  const hue = () =>
    p.name === "Event Stream Request"
      ? colors().bg === "#ffffff"
        ? "#0891b2"
        : "#22d3ee"
      : ["WebSocket", "目录"].includes(p.name)
        ? colors().amber
        : ["Socket.IO", "TCP客户端"].includes(p.name)
          ? colors().green
          : ["gRPC", "GraphQL"].includes(p.name)
            ? colors().bg === "#ffffff"
              ? "#7846cb"
              : "#bba0ff"
            : colors().blue;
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
        paddingHorizontal: 9,
        gap: 9,
        backgroundColor: p.import ? colors().subtle : colors().bg,
      }}
      onPress={p.onPress}
    >
      <View
        style={{
          width: 24,
          height: 24,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: cornerRadius,
          backgroundColor: hue() + "20",
        }}
      >
        <Glyph name={p.icon} size={15} color={hue()} />
      </View>
      <Label>{p.name}</Label>
    </Button>
  );
}
export function Workbench(
  p: { session?: string; desktop?: any; onWindowClose?: () => void } = {},
) {
  const w = createWorkspace(
    p.session || globalThis.process?.env?.LOCAL_API_NATIVE_SESSION || "",
    p.desktop,
  );
  const globalProtocolSession = createNativeProtocolSession(w);
  const protocolCapture = createProtocolCapture(w);
  const protocolTool = signal<ProtocolTool>("capture");
  const protocolCaptureDrafts = new Map<string, ProtocolCaptureDraft>();
  cleanup(globalProtocolSession.dispose);
  function captureDraft() {
    const owner = w.project()!;
    let draft = protocolCaptureDrafts.get(owner.id);
    if (!draft) {
      const definition = owner.protocols?.find((entry: RecordData) => !entry.deletedAt && entry.id === activeWire()?.id);
      draft = protocolCaptureDraft(definition);
      protocolCaptureDrafts.set(owner.id, draft);
    }
    return draft;
  }
  function openProtocolTool(tool: ProtocolTool) {
    if (!w.project()) return;
    protocolTool.set(tool);
    if (tool === "capture") {
      captureDraft();
      void globalProtocolSession.initialize();
    }
    w.pane.set("protocols");
  }
  const planWorkspaces = new Map<string, NativePlans>();
  const planSeed = signal<RecordData | null>(null),
    seedName = signal("业务流程验证");
  function plans() {
    const owner = w.project()!.id;
    let state = planWorkspaces.get(owner);
    if (!state) {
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
  let importButton: any, exportButton: any, exportOpener: any;
  const scopedExport = signal<{
    owner: RecordData;
    pane: Pane;
    opener: any;
  } | null>(null);
  const topMenuOpen = signal(false);
  const popup = signal(""),
    search = signal(""),
    treeSearchFocused = signal(false),
    projectSearch = signal(""),
    filter = signal("all"),
    input = signal("");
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
    curlError = signal(""),
    tabScroll = signal({ x: 0, width: 0, total: 0 });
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
  function setClosed(paths: string[]) {
    const owner = w.project()?.id;
    if (owner)
      collapsedByProject.set({ ...collapsedByProject(), [owner]: paths });
  }
  let locateTreeRow: ((kind: string, id: string) => void) | undefined;
  let focusTreeFolder: ((path: string) => void) | undefined;
  const folderAction = signal<FolderIntent | null>(null);
  let folderCommandSequence = 0,
    folderReturnPath: string | null = null;
  let searchOwner: string | undefined;
  effect(() => {
    const id = w.project()?.id;
    if (id !== searchOwner) {
      searchOwner = id;
      search.set("");
      filter.set("all");
    }
  });
  let createOpener: any,
    createFirst: any,
    sidebarNew: any,
    placeBesideFolder = false;
  const protocol = signal(""),
    wires = signal<Wire[]>([]);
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
    refStrip: any,
    refSeparator: any,
    refTabAdd: any,
    refTrash: any,
    refProjectInterfaces: ViewRef | undefined,
    refAppearance: any,
    refPanelClose: any,
    panelSequence = 0;
  const treePane = () => ["apis", "docs", "directory", "interfaces"].includes(w.pane());
  const narrowWorkspace = () => treePane() && width() <= 650;
  const cardGap = 6;
  const railButtonWidth = () => (width() <= 650 ? 40 : 46);
  const railWidth = () => railButtonWidth() + 4 + cardGap;
  const visibleSide = () => width() >= 610 || treePane();
  const cardBorder = 1;
  const sideLimit = () =>
    Math.min(370, Math.max(124, Math.floor(width() * 0.42)));
  const boundedSide = (n: number) =>
    Math.round(Math.max(124, Math.min(sideLimit(), n)));
  const sideWidth = () =>
    boundedSide(
      side() ||
        (width() <= 650
          ? 155
          : width() <= 900
            ? 210
            : width() >= 1360
              ? 305
              : 263),
    );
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
      const opener =
        anchor || (popup() === "create" ? createOpener : importButton);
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
    if (name === "projects") refProject?.focus();
    if (name === "create") createOpener?.focus();
    if (name === "curl" || name === "paste")
      requestAnimationFrame(() => createOpener?.focus());
    if (name === "trash") refTrash?.focus();
    if (name === "appearance") refAppearance?.focus();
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
  function openExport(opener?: any) {
    exportOpener = opener;
    show("export");
  }
  function openScopedExport() {
    const owner = w.project();
    if (!owner) return;
    popup.set("");
    scopedExport.set({ owner, pane: w.pane(), opener: exportOpener });
  }
  function closeScopedExport() {
    const current = scopedExport();
    scopedExport.set(null);
    if (current?.owner.id === w.project()?.id && current?.pane === w.pane())
      requestAnimationFrame(() => current?.opener?.focus());
  }
  const settingsPage = w.settingsSection;
  const railOrder: Record<string, number> = {
    plans: -1,
    recent: 0,
    apis: 1,
    docs: 1,
    directory: 1,
    interfaces: 1,
    protocols: 1,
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
  const railPillY = createAnimatedValue(8);
  const railPillOpacity = createAnimatedValue(0);
  let railPillInit = false;
  effect(() => {
    const idx = activeRailIndex();
    const tall = windowSize().height >= 580;
    const itemH = tall ? 48 : 43;
    const step = itemH + (tall ? 16 : 1);
    if (idx < 0 || idx >= 5) {
      railPillOpacity.set(0);
      return;
    }
    const targetY = 8 + idx * step;
    if (!railPillInit || reduceMotion()) {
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
    (["docs", "directory", "interfaces", "protocols"].includes(w.pane())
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
  const popupWidth = () =>
    menuAnchor()?.width ??
    Math.min(
      popup() === "trash" ? 800 : popup() === "create" ? 446 : 390,
      width() - 24,
    );
  const panelTop = () =>
    menuAnchor()?.y ??
    (popup() === "trash"
      ? Math.max(12, (windowSize().height - 459) / 2)
      : popup() === "create"
        ? 100
        : 44);
  const panelLeft = () =>
    menuAnchor()?.x ??
    (popup() === "create"
      ? visibleSide()
        ? 61
        : 10
      : Math.max(8, (width() - popupWidth()) / 2));
  effect(() => {
    if (popup() !== "create" || !createOpener) return;
    const trigger = createOpener,
      seq = panelSequence,
      beside = placeBesideFolder,
      inFolder = beside && !!folderTarget();
    const viewport = windowSize(),
      panelWidth = popupWidth(),
      panelHeight = createHeight();
    const sidebarRight = railWidth() + cardBorder + sideWidth();
    void trigger.measure().then((bounds: any) => {
      if (!bounds || seq !== panelSequence || popup() !== "create") return;
      const center = bounds.pagePosition.x + bounds.bounds.size.width / 2;
      const x = Math.max(
        12,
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
      menuAnchor.set({ x, y, ...(beside ? {} : { pointer: center - x }) });
    });
  });
  function openProtocol(name: string, saved?: RecordData, session?: string) {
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
        folderTarget(),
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
    const child = createWireTab(parent.project, protocolNames.tcp, undefined, parent.def().folder || "", undefined, undefined, {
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
    });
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
    const scale = Number(prefs["appearance-font-scale"]);
    textScale.set([80, 90, 100, 110, 120].includes(scale) ? scale : 100);
    locale.set(prefs["workbench-language"] === "en" ? "en" : "zh-CN");
    split.set(prefs["response-layout"] === "split");
    const saved = Number(prefs["api-sidebar-width"]);
    if (saved >= 124 && saved <= 420) side.set(Math.min(370, saved));
  });
  const changeSplit = (value: boolean) =>
    w.act(() => w.prefer("response-layout", value ? "split" : "stacked"));
  const projectWires = () =>
    wires().filter((t) => t.project === w.project()?.id);
  const unsaved = () =>
    w.dirty() ||
    Object.keys(w.directoryScopeDrafts()).length > 0 ||
    !!planState()?.changed() ||
    !!w.modelState.draft()?.changed ||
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
  }
  async function saveAll() {
    const id = w.project()?.id;
    if (w.modelState.draft()?.changed) w.modelState.apply(w);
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
    if (t.kind === "http") chooseRequest(t.id);
    if (t.kind === "doc") chooseDocument(t.id);
    if (t.kind === "folder") openFolder(t.id);
    if (t.kind === "interfaces") openProjectInterfaces();
    if (t.kind === "wire") {
      protocol.set(t.id);
      w.pane.set("apis");
    }
  }
  function focusWorkspaceTab() {
    setTimeout(() => {
      (tabSwitches.get(selectedTabKey()) || refTabAdd)?.focus();
      revealTab();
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
  function tabAction(action: string) {
    w.act(async () => {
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
        current = selectedTabKey();
      await closeWorkspaceTabs(
        workspaceTabs().filter((t) => !onlyOthers || t.key !== current),
        { force: action.startsWith("force"), bulk: true },
      );
    });
  }
  const tabNodes = new Map<string, any>();
  const selectedTabKey = () =>
    w.pane() === "interfaces"
      ? "interfaces/all"
      : w.pane() === "docs"
      ? "doc/" + w.documentId()
      : w.pane() === "directory"
        ? "folder/" + w.activeFolder()
        : w.pane() === "apis"
          ? activeWire()
            ? "wire/" + activeWire()!.tabId
            : "http/" + w.selected()
          : "";
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  const stripWidth = signal(0),
    tabZoneWidth = signal(0),
    tabInlineWidth = signal(0),
    tabContentWidth = signal(0);
  const availableTabWidth = () => {
    if (narrowWorkspace()) return stripWidth();
    if (!tabZoneWidth()) return 220;
    return Math.max(48, Math.floor(tabZoneWidth() - tabInlineWidth()));
  };
  const tabViewportWidth = () => stripWidth() || tabScroll().width;
  const tabScrollTotal = () => tabContentWidth() || tabScroll().total;
  const canScrollLeft = () =>
    tabScrollTotal() > tabViewportWidth() + 2 && tabScroll().x > 2;
  const canScrollRight = () =>
    tabViewportWidth() > 0 &&
    tabScrollTotal() > tabViewportWidth() + 2 &&
    tabScroll().x + tabViewportWidth() < tabScrollTotal() - 2;
  const tabFadeGradient = (direction: "90deg" | "270deg") =>
    colors().bg === "#ffffff"
      ? `linear-gradient(${direction},rgba(244,246,250,0.98) 0%,rgba(244,246,250,0.74) 46%,rgba(244,246,250,0) 100%)`
      : `linear-gradient(${direction},rgba(16,20,28,0.98) 0%,rgba(16,20,28,0.74) 46%,rgba(16,20,28,0) 100%)`;
  function revealTab() {
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      if (tabContentWidth() > 0 && tabContentWidth() <= stripWidth()) {
        refStrip?.scrollTo({ x: 0, animated: false });
        return;
      }
      tabNodes.get(selectedTabKey())?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceMotion(),
      });
    }, 0);
  }
  effect(() => {
    void selectedTabKey();
    void width();
    void sideWidth();
    revealTab();
  });
  cleanup(() => {
    if (revealTimer) clearTimeout(revealTimer);
    tabNodes.clear();
    tabSwitches.clear();
  });
  function bindTab(key: string, node: any) {
    if (!node) {
      tabNodes.delete(key);
      return;
    }
    tabNodes.set(key, node);
    if (key === selectedTabKey()) revealTab();
  }
  const scrollTabs = (direction: number) => {
    const pos = tabScroll();
    const step = Math.max(100, tabViewportWidth() * 0.7);
    refStrip?.scrollTo({
      x: Math.max(0, pos.x + direction * step),
      animated: !reduceMotion(),
    });
  };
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
        w.modelState.draft.set(null);
        wires.set(wires().filter((t) => !drafts.includes(t)));
      }
    }
    return true;
  }
  async function switchProject(id: string) {
    if (w.exampleDrafts.pending(w.project()?.requests || []))
      throw Error("请先修正或撤回无效的响应示例正文，再切换或重新加载项目");
    if (await allowLeave()) {
      await w.choose(id);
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
    if (
      !unsaved() &&
      (quit || w.preferences()["desktop-close-remember"] === "true")
    ) {
      const action = quit ? "quit" : w.preferences()["desktop-close-mode"];
      if (action === "quit" || action === "tray") {
        await w.desktop.completeClose(action, false, "zh");
        return;
      }
    }
    const choice = await confirmDialog.show({
      tone: unsaved() ? "warning" : "info",
      title: "关闭工作台",
      description: unsaved()
        ? "当前项目有未保存的修改。如果您选择不保存，这些更改将丢失。"
        : "选择关闭窗口后的操作。",
      actions: unsaved()
        ? [
            { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
            { id: "quit", label: "不保存", tone: "secondary" },
            { id: "save", label: "保存并退出", tone: "primary" },
          ]
        : [
            { id: "cancel", label: "取消", role: "cancel", tone: "secondary" },
            { id: "tray", label: "最小化到托盘", tone: "secondary" },
            { id: "quit", label: "退出应用", tone: "primary" },
          ],
    });
    try {
      if (choice.action === "save") await saveAll();
      await w.desktop.completeClose(
        choice.action === "save" ? "quit" : choice.action || "cancel",
        choice.action === "quit",
        "zh",
      );
    } catch (e) {
      w.say((e as Error).message);
      await w.desktop.completeClose("cancel", false, "zh");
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
      filter.set("all");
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
    const visible = workspaceTreeItems(treeProject, search(), filter()).find(matches);
    const resource = visible || workspaceTreeItems(treeProject, "", "all").find(matches);
    if (!resource) {
      w.say(caption("请先保存资源再定位"));
      return;
    }
    if (!visible) {
      search.set("");
      filter.set("all");
    }
    revealFolderPath(String(resource.folder || ""));
    locateTreeRow?.(kind, id);
  }
  function inlineTabActions(compact = false) {
    return (
      <View
        testID="workspace-tab-inline-actions"
        onLayout={(event) => {
          if (!compact) tabInlineWidth.set(event.bounds.size.width);
        }}
        style={{
          ...row,
          flexShrink: 0,
          gap: compact ? 0 : 2,
          paddingLeft: compact ? 0 : 4,
        }}
      >
        <Button
          title={caption("新建接口标签页")}
          icon="add"
          size={14}
          style={{
            width: compact ? 23 : 26,
            height: 26,
            paddingHorizontal: 0,
          }}
          bind={(v) => {
            refTabAdd = v;
          }}
          onPress={() => openCreate("", refTabAdd)}
        />
        <WorkspaceTabMenu
          align={compact ? "end" : "start"}
          compact={compact}
          tabs={workspaceTabs()}
          selected={selectedTabKey()}
          choose={activateWorkspaceTab}
          action={tabAction}
        />
        <WorkspaceTabMenu
          list
          align={compact ? "end" : "start"}
          compact={compact}
          tabs={workspaceTabs()}
          selected={selectedTabKey()}
          choose={(t) => {
            activateWorkspaceTab(t);
            focusWorkspaceTab();
          }}
          action={tabAction}
        />
      </View>
    );
  }
  function rightTabUtilities() {
    return (
      <View
        testID="workspace-tab-right-tools"
        style={{
          ...row,
          flexShrink: 0,
          gap: 6,
          paddingLeft: 8,
        }}
      >
        <If when={width() > 800}>
          {() => (
            <View style={{ ...row, gap: 1 }}>
              <Button
                title={caption("向左滚动标签")}
                icon="chevron-left"
                size={13}
                disabled={!canScrollLeft()}
                style={{
                  width: 22,
                  height: 24,
                  paddingHorizontal: 0,
                }}
                onPress={() => scrollTabs(-1)}
              />
              <Button
                title={caption("向右滚动标签")}
                icon="chevron-right"
                size={13}
                disabled={!canScrollRight()}
                style={{
                  width: 22,
                  height: 24,
                  paddingHorizontal: 0,
                }}
                onPress={() => scrollTabs(1)}
              />
            </View>
          )}
        </If>
        <If when={w.project()}>
          {() => <ProtocolToolsMenu select={openProtocolTool} />}
        </If>
        <EnvironmentCapsule
          environments={w.project()?.environments || []}
          value={w.environment()}
          onChange={w.chooseEnvironment}
          onOpenSettings={() => enterPage("settings", "env")}
        />
      </View>
    );
  }
  function narrowTabTools() {
    return (
      <View
        style={{
          ...row,
          height: 28,
          gap: 0,
        }}
      >
        {inlineTabActions(true)}
        <If when={w.project()}>
          {() => <ProtocolToolsMenu select={openProtocolTool} />}
        </If>
        <EnvironmentCapsule
          compact
          environments={w.project()?.environments || []}
          value={w.environment()}
          onChange={w.chooseEnvironment}
          onOpenSettings={() => enterPage("settings", "env")}
        />
      </View>
    );
  }
  const popupTitle = () =>
    (
      ({
        share: "分享接口",
        trash: "回收站",
        "design-preview": "接口预览",
        "curl-preview": "生成 cURL",
        env: "环境管理",
        status: "本地 MCP",
        export: "导出项目",
        helpers: "参数助手",
      }) as Record<string, string>
    )[popup()] || popup();
  return (
    <View
      style={{
        flex: 1,
        backgroundImage:
          platform.os === "windows" || platform.os === "macos"
            ? colors().shellTint
            : colors().shellGradient,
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
        theme={w.theme()}
        mcp={w.mcp()}
        mcpUnavailable={w.mcpUnavailable()}
        mcpToggling={w.mcpToggling()}
        onTopMenuOpen={topMenuOpen.set}
        onCreateProject={(opener) => show("newProject", opener)}
        onImportProject={(opener) => show("file", opener)}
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
            alignItems: "center",
            paddingVertical: 8,
          }}
        >
          <View
            accessibilityElementsHidden
            style={{
              position: "absolute",
              top: 0,
              left: Math.max(2, (railWidth() - railButtonWidth()) / 2),
              width: railButtonWidth(),
              height: windowSize().height >= 580 ? 48 : 43,
              borderRadius: cornerRadius,
              backgroundColor: colors().soft,
              opacity: railPillOpacity,
              pointerEvents: "none",
              transform: [{ translateY: railPillY }],
            }}
          />
          <Each of={pages} key={(v) => v[0]}>
            {(page) => (
              <View
                style={{
                  marginTop: page()[0] === "trash" ? "auto" : 0,
                  marginBottom:
                    page()[0] === "trash"
                      ? 0
                      : windowSize().height >= 580
                        ? 16
                        : 1,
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
                    height: windowSize().height >= 580 ? 48 : 43,
                    flexDirection: "column",
                    paddingHorizontal: 0,
                    gap: 2,
                  }}
                  onPress={() => enterPage(page()[0])}
                >
                  <RailIcon
                    page={page()[0]}
                    selected={
                      requestRail(page()[0]) ||
                      (page()[0] === "trash" && popup() === "trash")
                    }
                  />
                  <Label
                    size={12}
                    color={
                      requestRail(page()[0]) ||
                      (page()[0] === "trash" && popup() === "trash")
                        ? colors().blue
                        : colors().muted
                    }
                  >
                    {caption(page()[1])}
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
              marginTop: 4,
              marginRight: width() <= 650 ? cardGap : 10,
              marginBottom: cardGap,
              backgroundColor: colors().bg,
              borderWidth: cardBorder,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              boxShadow: colors().cardShadow,
              overflow: "hidden",
            }}
          >
            <If
              when={
                visibleSide() &&
                ![
                  "recent",
                  "settings",
                  "shares",
                  "plans",
                  "dictionary",
                  "protocols",
                ].includes(w.pane())
              }
            >
              {() => (
                <View
                  testID="workspace-tree-sidebar"
                  style={{
                    width: sideWidth(),
                    backgroundColor: colors().panel,
                    borderRightWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <View
                    style={{
                      ...row,
                      height: narrowWorkspace() ? 54 : 58,
                      paddingHorizontal: narrowWorkspace() ? 8 : 12,
                      paddingBottom: 2,
                      gap: 4,
                    }}
                  >
                    <View
                      style={{
                        ...row,
                        flex: 1,
                        minWidth: 0,
                        height: 32,
                        borderWidth: 1,
                        borderColor: treeSearchFocused()
                          ? colors().blue
                          : colors().line,
                        borderRadius: cornerRadius,
                        backgroundColor: colors().bg,
                        boxShadow: treeSearchFocused()
                          ? "0 0 0 3px " + colors().blue + "38"
                          : "0 1px 2px #0f172a0d",
                        paddingLeft: 9,
                      }}
                    >
                      <Glyph
                        name="search"
                        size={14}
                        color={
                          treeSearchFocused() ? colors().blue : colors().muted
                        }
                      />
                      <Field
                        id="tree-search"
                        label={caption("搜索接口")}
                        placeholder={caption("关键字 / URL")}
                        value={search()}
                        change={search.set}
                        focus={() => treeSearchFocused.set(true)}
                        blur={() => treeSearchFocused.set(false)}
                        style={{
                          flex: 1,
                          paddingHorizontal: 4,
                          borderWidth: 0,
                          backgroundColor: "transparent",
                          height: 30,
                          fontSize: 12,
                        }}
                      />
                      <MenuChoice
                        id="tree-type"
                        label={caption("内容类型")}
                        value={filter()}
                        change={filter.set}
                        onFocusChange={treeSearchFocused.set}
                        fontSize={12}
                        color={colors().muted}
                        popupMinWidth={126}
                        popupAlign="end"
                        style={{ width: 72, paddingLeft: 8, paddingRight: 4 }}
                        options={workspaceTreeTypes.map(([value, label]) => ({
                          value,
                          label: caption(label),
                        }))}
                      />
                    </View>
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
                        borderRadius: cornerRadius,
                        boxShadow: "0 1px 3px #324cb236",
                      }}
                    />
                  </View>
                  <View style={{ ...row, paddingHorizontal: 14, height: 28 }}>
                    <Button
                      id="open-all-interfaces"
                      label={caption("全部接口")}
                      title={caption("打开全部接口列表")}
                      bind={(v) => (refProjectInterfaces = v)}
                      disabled={!w.project()}
                      onPress={() => {
                        openProjectInterfaces();
                        focusWorkspaceTab();
                      }}
                      selected={w.pane() === "interfaces"}
                      style={{ height: 26, paddingHorizontal: 7, marginLeft: -7 }}
                    />
                    <View style={{ flex: 1 }} />
                    <Button
                      icon="locate"
                      title={caption("定位当前资源")}
                      size={14}
                      style={{ width: 22, paddingHorizontal: 0 }}
                      id="locate-request"
                      onPress={locateCurrentResource}
                    />
                    <Button
                      id="sidebar-import"
                      bind={(v) => (importButton = v)}
                      icon="import-project"
                      title={caption("导入项目")}
                      size={14}
                      style={{ width: 24, paddingHorizontal: 0 }}
                      onPress={() => show("file")}
                    />
                    <Button
                      id="sidebar-export"
                      bind={(v) => (exportButton = v)}
                      icon="export-project"
                      title={caption("导出项目")}
                      size={14}
                      style={{ width: 24, paddingHorizontal: 0 }}
                      onPress={() => openExport(exportButton)}
                    />
                  </View>
                  <Scroll
                    style={{
                      flex: 1,
                      paddingHorizontal: narrowWorkspace() ? 8 : 12,
                    }}
                  >
                    <WorkspaceTree
                      indent={width() <= 900 ? 18 : 24}
                      sidebarWidth={sideWidth()}
                      w={w}
                      search={search()}
                      type={filter()}
                      closed={closed()}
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
                      bindFolderFocus={(fn) => (focusTreeFolder = fn)}
                      chooseHTTP={chooseRequest}
                      chooseDocument={chooseDocument}
                      chooseWire={chooseTreeWire}
                      bindLocate={(fn) => (locateTreeRow = fn)}
                    />
                    <Button
                      id="sidebar-new"
                      label={caption("＋ 新建")}
                      outline
                      style={{
                        height: 32,
                        marginTop: 4,
                        borderStyle: "dashed",
                        borderColor: colors().line,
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
                      min: 124,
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
                    }}
                    focusVisibleStyle={{ backgroundColor: colors().blue }}
                    captureKeys={["ArrowLeft", "ArrowRight", "Home", "End"]}
                    onKeyDown={(e) => {
                      const step = e.modifiers.shift ? 36 : 12;
                      const next: Record<string, number> = {
                        ArrowLeft: sideWidth() - step,
                        ArrowRight: sideWidth() + step,
                        Home: 124,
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
              <View
                testID="workspace-tabs-frame"
                style={{
                  ...row,
                  display: [
                    "recent",
                    "settings",
                    "shares",
                    "plans",
                    "dictionary",
                    "protocols",
                  ].includes(w.pane())
                    ? "none"
                    : "flex",
                  height: workspaceTabBarHeight,
                  paddingLeft: narrowWorkspace() ? 0 : 8,
                  paddingRight: narrowWorkspace() ? 1 : 10,
                  gap: 0,
                  backgroundColor: colors().panel,
                  borderBottomWidth: 1,
                  borderColor: colors().line,
                }}
              >
                <View
                  onLayout={(event) =>
                    tabZoneWidth.set(event.bounds.size.width)
                  }
                  style={{
                    ...row,
                    flex: 1,
                    minWidth: 0,
                    height: "100%",
                  }}
                >
                  <View
                    style={
                      narrowWorkspace()
                        ? {
                            position: "relative",
                            flex: 1,
                            minWidth: 0,
                            height: "100%",
                          }
                        : {
                            position: "relative",
                            flexShrink: 1,
                            flexGrow: 0,
                            minWidth: 0,
                            height: "100%",
                          }
                    }
                  >
                    <Scroll
                      testID="workspace-tab-strip"
                      onLayout={(event) => {
                        stripWidth.set(event.bounds.size.width);
                        revealTab();
                      }}
                      horizontal
                      ref={(s) => {
                        refStrip = s;
                      }}
                      onScroll={(e) =>
                        tabScroll.set({
                          x: e.offset.x,
                          width: e.size.width,
                          total: e.contentSize.width,
                        })
                      }
                      scrollbar={false}
                      style={{ flex: 1, minWidth: 0, height: "100%" }}
                    >
                      <View
                        role="tablist"
                        accessibilityLabel="工作区标签"
                        onLayout={(event) => {
                          tabContentWidth.set(event.bounds.size.width);
                          revealTab();
                        }}
                        style={{
                          ...row,
                          height: workspaceTabBarHeight - 1,
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Each of={workspaceTabs()} key={(t) => t.key}>
                          {(tab) => (
                            <WorkspaceTabItem
                              tab={tab()}
                              active={selectedTabKey() === tab().key}
                              availableWidth={availableTabWidth()}
                              bind={(v) => bindTab(tab().key, v)}
                              bindSwitch={(v) =>
                                v
                                  ? tabSwitches.set(tab().key, v)
                                  : tabSwitches.delete(tab().key)
                              }
                              select={() => {
                                activateWorkspaceTab(tab());
                                focusWorkspaceTab();
                              }}
                              move={(key) => moveWorkspaceTab(key, tab().key)}
                              close={(restoreFocus) =>
                                w.act(() =>
                                  closeWorkspaceTabs([tab()], { restoreFocus }),
                                )
                              }
                            />
                          )}
                        </Each>
                      </View>
                    </Scroll>
                    <If when={canScrollLeft()}>
                      {() => (
                        <View
                          testID="tab-fade-left"
                          accessibilityElementsHidden
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: 28,
                            pointerEvents: "none",
                            backgroundImage: tabFadeGradient("90deg"),
                          }}
                        />
                      )}
                    </If>
                    <If when={canScrollRight()}>
                      {() => (
                        <View
                          testID="tab-fade-right"
                          accessibilityElementsHidden
                          style={{
                            position: "absolute",
                            right: 0,
                            top: 0,
                            bottom: 0,
                            width: 32,
                            pointerEvents: "none",
                            backgroundImage: tabFadeGradient("270deg"),
                          }}
                        />
                      )}
                    </If>
                  </View>
                  <If when={!narrowWorkspace()}>
                    {() => inlineTabActions(false)}
                  </If>
                </View>
                <If when={narrowWorkspace()} else={rightTabUtilities()}>
                  {() => (
                    <Scroll
                      horizontal
                      scrollbar={false}
                      accessibilityLabel="标签工具"
                      style={{
                        width: "35%",
                        minWidth: 94,
                        height: 28,
                        flexGrow: 0,
                        flexShrink: 0,
                      }}
                    >
                      {narrowTabTools()}
                    </Scroll>
                  )}
                </If>
              </View>
              <SpringStage
                stageKey={() => w.pane() + "::" + selectedTabKey()}
                direction={paneDirection}
                axis="y"
                distance={14}
                scale={0.988}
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
                          <If
                            when={w.pane() === "protocols"}
                            else={
                              <Resources
                                w={w}
                                sidebarWidth={sideWidth()}
                                saveDirectory={saveActiveDirectory}
                                directoryControls={directoryControls}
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
                                {() => (
                                  <ProtocolTools
                                    w={w}
                                    tool={protocolTool()}
                                    draft={captureDraft}
                                    session={globalProtocolSession}
                                    capture={protocolCapture}
                                    known={projectWires().flatMap((tab) => {
                                      const id = tab.stream?.snapshot().sessionId;
                                      return id ? [{ id, definitionId: tab.id, label: tab.def().name || id }] : [];
                                    })}
                                    close={() => {
                                      w.pane.set("apis");
                                      focusWorkspaceTab();
                                    }}
                                    open={(type, definition, session) =>
                                      openProtocol(protocolNames[type], definition, session)
                                    }
                                  />
                                )}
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
                            {() => <Plans w={w} s={plans()} />}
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
                            w={w}
                            sidebarWidth={sideWidth()}
                            section={settingsPage}
                            archive={archive}
                            exportProject={openExport}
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
                                importProject={(opener) => show("file", opener)}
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
                            expanded={expanded()}
                            expand={expanded.set}
                            split={split()}
                            changeSplit={changeSplit}
                            popup={show}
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
                            tcpMethods={tcpMethods(tab())}
                            newTCPMethod={() => newTCPMethod(tab())}
                            openTCP={openTCP}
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
            </View>
          </View>
        </View>
      </View>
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
                    ? Math.min(459, windowSize().height - 24)
                    : undefined,
                padding: popup() === "trash" ? 0 : 12,
                paddingHorizontal: popup() === "trash" ? 20 : 12,
                paddingBottom: popup() === "trash" ? 12 : undefined,
                gap: 8,
                backgroundColor: colors().surface,
                borderWidth: popup() === "trash" ? 0 : 1,
                borderColor: colors().edge,
                borderRadius: cornerRadius,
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
                          gap: popup() === "trash" ? 0 : 9,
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
                        <If when={popup() === "design-preview"}>
                          {() => (
                            <Scroll style={{ maxHeight: 350 }}>
                              <View style={{ gap: 10 }}>
                                <Label size={17} bold>
                                  {current()?.name}
                                </Label>
                                <Label
                                  wrap
                                  style={{
                                    fontFamily: "monospace",
                                    userSelect: "text",
                                  }}
                                >
                                  {current()?.method} {current()?.url}
                                </Label>
                                <TextView
                                  markdown={
                                    current()?.description || "暂无详细说明"
                                  }
                                  options={{ html: false }}
                                  selectable
                                />
                                <GraphQLDesignPreview w={w} />
                                <Each
                                  of={
                                    (current()?.examples || []) as RecordData[]
                                  }
                                >
                                  {(ex) => (
                                    <View style={{ gap: 5 }}>
                                      <Label bold>{ex().name}</Label>
                                      <Label
                                        wrap
                                        style={{
                                          fontFamily: "monospace",
                                          userSelect: "text",
                                        }}
                                      >
                                        {ex().body}
                                      </Label>
                                    </View>
                                  )}
                                </Each>
                              </View>
                            </Scroll>
                          )}
                        </If>
                        <If when={popup() === "share"}>
                          {() => (
                            <View style={{ gap: 7 }}>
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
                            <View style={{ gap: 10 }}>
                              <Scroll style={{ height: 140, padding: 6 }}>
                                <If
                                  when={curlError() || curlCode()}
                                  else={<CodeBlockSkeleton label="正在生成…" />}
                                >
                                  {() => (
                                    <Label
                                      wrap
                                      style={{
                                        fontFamily: "monospace",
                                        userSelect: "text",
                                      }}
                                    >
                                      {curlError() || curlCode()}
                                    </Label>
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
                        <If when={popup() === "export"}>
                          {() => (
                            <View style={{ gap: 6 }}>
                              <Button
                                id="scoped-export-open"
                                label={caption(
                                  "选择资源导出定义（预览范围和依赖）",
                                )}
                                outline
                                onPress={openScopedExport}
                              />
                              <Each
                                of={[
                                  ["backup", "项目备份"],
                                  ["openapi", "OpenAPI"],
                                  ["apipost", "Apipost"],
                                ]}
                              >
                                {(fmt) => (
                                  <Button
                                    label={fmt()[1]}
                                    outline
                                    onPress={() =>
                                      w.act(async () => {
                                        if (w.dirty()) await w.save();
                                        const id = w.project()?.id;
                                        const out = await w.api(
                                          w.projectPath() +
                                            "/export?format=" +
                                            fmt()[0],
                                        );
                                        if (
                                          id === w.project()?.id &&
                                          (await w.desktop?.saveFile(
                                            w.project()?.name +
                                              "-" +
                                              fmt()[0] +
                                              ".json",
                                            new Blob(
                                              [JSON.stringify(out, null, 2)],
                                              { type: "application/json" },
                                            ),
                                          ))
                                        ) {
                                          dismiss();
                                          w.say("项目已导出");
                                        }
                                      })
                                    }
                                  />
                                )}
                              </Each>
                            </View>
                          )}
                        </If>
                      </View>
                    }
                  >
                    {() => (
                      <View style={{ gap: 7 }}>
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
                                  paddingVertical: item().pickerId ? 6 : 5,
                                }}
                              >
                                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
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
                                          style={{ fontFamily: "monospace", flexShrink: 1 }}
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
                      maxHeight: Math.max(
                        120,
                        windowSize().height - panelTop() - 38,
                      ),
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
                      <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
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
              <Field
                id="text-import-content"
                label={caption(fieldLabel)}
                placeholder={
                  curl ? "curl https://example.com/api" : caption("粘贴接口或 URL")
                }
                multiline
                value={input()}
                change={input.set}
                bind={(v) => (editor = v)}
                style={{
                  height: Math.max(90, Math.min(256, windowSize().height - 226)),
                  fontFamily: "monospace",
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
      <If when={scopedExport() && scopedExport()?.owner.id === w.project()?.id}>
        {() => (
          <ScopedExport
            w={w}
            owner={scopedExport()!.owner}
            ready={() =>
              scopedExport()?.pane === w.pane() &&
              !unsaved() &&
              !w.lifecycle() &&
              !w.saving()
            }
            close={closeScopedExport}
          />
        )}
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
      <If when={w.notice()}>
        {() => (
          <View
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              bottom: 42,
              alignSelf: "center",
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: colors().surface,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              boxShadow: colors().shadow,
            }}
          >
            <Label>{w.notice()}</Label>
          </View>
        )}
      </If>
      <ConfirmDialogHost />
    </View>
  );
}
