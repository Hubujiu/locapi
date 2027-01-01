import type { EditorViewState } from "./CodeEditor";
import { createDesignInputs } from "./design-inputs";
import { checkedProductVersion } from "../../src/shared/product-version.js";
import { createProjectImportGuard } from "../../src/shared/project-import-guard.js";
import { workspaceDocumentById } from "../../src/shared/workspace-document-model.js";
import {
  createHTTPPreWaitDrafts,
  waitDraftError,
} from "../../src/shared/http-pre-wait-model.js";
import {
  provisionalQueryDefaults,
  changedProvisionalQuery,
} from "../../src/shared/design-query-model.js";
import {
  usesDesignPathDraft,
  syncDesignPathRows,
} from "../../src/shared/design-path-model.js";
import { expireLiteralURLQueryRows } from "../../src/shared/debug-url-query-model.js";
import { createCaseSession } from "./case-session";
import { adoptVariableWrites } from "../../src/shared/variable-write-receipt.js";
import { mockDebugTarget, workspaceMockURL } from "../../src/shared/mock-target.js";
import { autoMockResponse, compileMockRules } from "../../src/shared/mock-workspace-model.js";
import {
  copyProjectData,
  sameProjectData,
} from "../../src/shared/project-data-copy.js";
import {
  lifecycle as appLifecycle,
  batch,
  Clipboard,
  computed,
  cleanup,
  effect,
  signal,
  Storage,
} from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { caption } from "./controls";
import { isMCPActivityReceipt } from "../../src/shared/mcp-activity-model.js";
import { interfaceDefaultStatus, interfaceStatuses } from "../../src/shared/interface-status-model.js";
import { createRequest } from "../../src/shared/request-data.js";
import { cacheResponse, decodeResponseFrame } from "../../src/shared/response-json.js";
import { defaultResponseExpectations } from "../../src/shared/design-response-model.js";
import { newGraphQLEditorRequest } from "../../src/shared/graphql-editor.js";
import { activeGraphQLRequest } from "../../src/shared/graphql-named-queries.js";
import type { DirectoryListState } from "./directory-list-state";
import {
  cloneDirectoryDraft,
  directoryScopeBasis,
  type DirectoryScopeDraft,
} from "./directory-scopes";
import type { readLocalGraphQLSchema } from "../../src/shared/graphql-schema-model.js";
import { defaultRequestBody, readWorkbenchSettings } from "../../src/shared/workbench-preference-model.js";
import {
  captureAfterSendExample,
  captureOnceResponseExample,
  createDebugExampleDrafts,
} from "../../src/shared/http-debug-example-model.js";
import { nativeRequestLifecycleOperation } from "../../src/shared/native-request-lifecycle.js";
import { recycleBinEntries } from "../../src/shared/recycle-bin-model.js";
import { activeFolderPaths } from "../../src/shared/folder-tree.js";
import { applyBodyEdit } from "../../src/shared/http-body-family.js";
import { recentSavedTrashTargets } from "../../src/shared/recent-saved-trash.js";
import { localSession, serviceFetch } from "./session.js";
import { createModelState } from "./model-state";
export type RecordData = Record<string, any>;
type ProjectSaveStage = {
  requestId?: string;
  apply: (project: RecordData) => RecordData;
  verify: (saved: RecordData) => boolean;
  error?: string;
  submitting?: () => void;
};

function projectSavePayload(project: RecordData) {
  return {
    ...project,
    history: [],
    runs: [],
    requests: project.requests.map((request: RecordData) => {
      const rules = request.mockConfig?.rules;
      if (
        !rules?.some(
          (rule: RecordData) =>
            rule.id === "initial" ||
            (rule.enabled && !rule.kind && !rule.conditions.length) ||
            rule.conditions.some((condition: RecordData) => condition.group !== undefined),
        )
      )
        return request;
      return {
        ...request,
        mockConfig: { ...request.mockConfig, rules: compileMockRules(rules) },
      };
    }),
  };
}

function withSavedDraft(project: RecordData, source: RecordData, draft: RecordData) {
  const hasDraft = project.requests.some((request: RecordData) => request.id === draft.id);
  const updated: RecordData = {
    ...project,
    requests: hasDraft
      ? project.requests.map((request: RecordData) => request.id === draft.id ? draft : request)
      : [...project.requests, draft],
  };
  const entries = (project.literalQueryEditor?.entries || []).filter(
    (entry: RecordData) => entry.requestId !== draft.id,
  );
  const entry = source.literalQueryEditor?.entries.find(
    (item: RecordData) => item.requestId === draft.id,
  );
  if (entry) entries.push(entry);
  if (entries.length)
    updated.literalQueryEditor = { version: 1, projectId: project.id, entries };
  else delete updated.literalQueryEditor;
  return updated;
}

export type Pane =
  | "apis"
  | "interfaces"
  | "directory"
  | "recent"
  | "plans"
  | "shares"
  | "docs"
  | "dictionary"
  | "settings"
  | "git"
  | "trash";
export function createWorkspace(session: string, desktop?: any) {
  let workspaceDetails = false;
  let selectionTicket = 0;
  const importGuard = createProjectImportGuard();
  const project = signal<RecordData | null>(null);
  const savedSnapshots = signal<{
    requests: Map<string, RecordData | string>;
    documents: Map<string, RecordData>;
  }>({ requests: new Map(), documents: new Map() });
  function savedRequest(id: string) {
    const saved = savedSnapshots().requests;
    const baseline = saved.get(id);
    if (typeof baseline !== "string") return baseline;
    const row = JSON.parse(baseline) as RecordData;
    saved.set(id, row);
    return row;
  }
  let savedQueries: RecordData | undefined;
  let savedProject: RecordData | null | undefined;
  function recordSavedSnapshot(data: RecordData | null | undefined) {
    savedProject = data;
    savedQueries = data?.literalQueryEditor && copyProjectData(data.literalQueryEditor);
    if (!data) {
      savedSnapshots.set({ requests: new Map(), documents: new Map() });
      return;
    }
    savedSnapshots.set({
      requests: new Map(
        (data.requests || []).map((r: RecordData) => [
          r.id,
          // Keep an independent snapshot, but only materialize nested
          // editor objects for the tabs the user actually opens.
          data.requests.length >= 256 ? JSON.stringify(r) : copyProjectData(r),
        ]),
      ),
      documents: new Map(
        (data.documents || []).map((d: RecordData) => [
          d.id,
          copyProjectData(d),
        ]),
      ),
    });
  }
  function acceptSavedProject(data: RecordData) {
    recordSavedSnapshot(data);
    desktop?.startupPhase?.("snapshot");
    project.set(data);
  }
  const modelState = createModelState();
  const projects = signal<RecordData[]>([]);
  function updateProjectSummary(data: RecordData, registry = projects()) {
    projects.set(
      registry.map((item) =>
        item.id === data.id
          ? {
              ...item,
              name: data.name,
              description: data.description,
              updatedAt: data.updatedAt,
            }
          : item,
      ),
    );
  }
  const selected = signal("");
  const tabs = signal<string[]>([]);
  const views = new Map<string, Map<string, EditorViewState>>();
  let viewProject = project()?.id;
  effect(() => {
    if (viewProject !== project()?.id) {
      views.clear();
      viewProject = project()?.id;
    }
    const open = new Set(tabs());
    for (const id of views.keys()) if (!open.has(id)) views.delete(id);
  });
  function editorView(field: string) {
    const id = selected();
    let fields = views.get(id);
    if (!fields) views.set(id, (fields = new Map()));
    let state = fields.get(field);
    if (!state) fields.set(field, (state = {}));
    return state;
  }
  const unlistedRequests = signal<string[]>([]);
  const directoryLists = new Map<string, DirectoryListState>();
  const projectInterfacesOpen = signal(false);
  const directoryScopeDrafts = signal<Record<string, DirectoryScopeDraft>>({});
  const savingDirectoryScopes = signal(false);
  function editDirectoryScope(
    path: string,
    patch: Partial<DirectoryScopeDraft>,
  ) {
    if (
      !project() ||
      savingDirectoryScopes() ||
      (!directoryScopeDrafts()[path]?.creating &&
        !activeFolderPaths(project()).has(path))
    )
      return;
    directoryScopeDrafts.set({
      ...directoryScopeDrafts(),
      [path]: {
        ...(directoryScopeDrafts()[path] || {
          parameters: {},
          basis: directoryScopeBasis(project()!, path),
        }),
        ...patch,
      },
    });
  }
  function clearDirectoryScope(
    path: string,
    draft = directoryScopeDrafts()[path],
  ) {
    if (!draft || directoryScopeDrafts()[path] !== draft) return;
    const next = { ...directoryScopeDrafts() };
    delete next[path];
    directoryScopeDrafts.set(next);
  }
  const folderTabs = signal<string[]>([]),
    activeFolder = signal("");
  const shareEditor = signal<RecordData | null>(null);
  const dictionaryCaptures = signal<Record<string, RecordData[]>>({});
  function rememberParameter(entry: RecordData) {
    const p = project();
    if (!p || !entry.key || !entry.description) return;
    const list = dictionaryCaptures()[p.id] || [];
    if (
      [...list, ...(p.parameterDictionary || [])].some(
        (v) => v.key === entry.key && v.type === entry.type,
      )
    )
      return;
    dictionaryCaptures.set({
      ...dictionaryCaptures(),
      [p.id]: [...list, entry],
    });
  }
  const documentId = signal(""),
    documentTabs = signal<string[]>([]),
    unlistedDocuments = signal<string[]>([]);
  const documentViews = new Map<
    string,
    {
      editing?: boolean;
      focusSource?: boolean;
      linked?: boolean;
      sourceTop?: number;
      previewTop?: number;
      start?: number;
      end?: number;
    }
  >();
  const documentById = (id: string): RecordData | null =>
    workspaceDocumentById(project(), id);
  const visibleDocuments = (): RecordData[] =>
    (project()?.documents || []).filter(
      (d: RecordData) => !d.deletedAt && !unlistedDocuments().includes(d.id),
    );
  const pane = signal<Pane>("apis");
  const parameter = signal("body"),
    responseTab = signal("实时响应"),
    mode = signal("调试");
  const projectEdited = signal(false),
    saving = signal(false),
    running = signal("");
  const sendingRequest = signal("");
  const environment = signal(""),
    results = signal<Record<string, RecordData>>({});
  const responseFormats = signal<Record<string, string>>({});
  const theme = signal<"dark" | "light">("light");
  const mcp = signal<RecordData | null>(null),
    mcpUnavailable = signal(false),
    mcpToggling = signal(false);
  let mcpPoll = 0;
  let mcpTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleMcpPoll() {
    if (disposed) return;
    if (mcpTimer) clearTimeout(mcpTimer);
    mcpTimer = setTimeout(() => void readMcpActivity(), 3500);
  }
  function publishMcp(data: RecordData) {
    ++mcpPoll;
    const { token, ...status } = data;
    if (!sameProjectData(mcp(), status)) mcp.set(status);
    const unavailable = !isMCPActivityReceipt(data);
    if (mcpUnavailable() !== unavailable) mcpUnavailable.set(unavailable);
  }
  async function readMcpActivity() {
    if (appLifecycle() === "background" || mcpToggling()) {
      scheduleMcpPoll();
      return;
    }
    const ticket = ++mcpPoll;
    try {
      const data = await api("/mcp/config");
      if (!isMCPActivityReceipt(data)) throw Error("状态不可用");
      if (!disposed && ticket === mcpPoll && !mcpToggling()) publishMcp(data);
    } catch {
      if (!disposed && ticket === mcpPoll && !mcpToggling())
        mcpUnavailable.set(true);
    } finally {
      scheduleMcpPoll();
    }
  }
  async function toggleMcp(nextEnabled: boolean) {
    if (disposed || mcpToggling()) return;
    mcpToggling.set(true);
    ++mcpPoll;
    if (mcpTimer) clearTimeout(mcpTimer);
    try {
      const latest = await api("/mcp/config");
      if (!isMCPActivityReceipt(latest)) {
        if (!disposed) mcpUnavailable.set(true);
        throw Error(caption("MCP · 状态不可用"));
      }
      if (disposed) return;
      if (Boolean(latest.enabled) === nextEnabled) {
        publishMcp(latest);
        return;
      }
      const applied = await api("/mcp/config", "POST", {
        enabled: nextEnabled,
        write: !!latest.write,
        execute: !!latest.execute,
        remember: !!latest.remember,
        projects: Array.isArray(latest.projects) ? [...latest.projects] : [],
        rotate: false,
      });
      if (!isMCPActivityReceipt(applied)) throw Error("MCP 配置回执不完整");
      if (disposed) return;
      publishMcp(applied);
      if (applied.enabled) {
        say(
          caption(
            applied.projects?.length
              ? "MCP 服务已开启"
              : "MCP 服务已开启，请在 MCP 设置中授权项目并查看配置",
          ),
        );
      } else {
        say(caption("MCP 已关闭，令牌已撤销"));
      }
    } finally {
      if (!disposed) {
        mcpToggling.set(false);
        scheduleMcpPoll();
      }
    }
  }
  const notice = signal(""),
    problem = signal(""),
    starting = signal(true),
    version = signal("");
  const preferences = signal<RecordData>({});
  const updateStatus = signal<"idle" | "checking" | "current" | "unavailable" | "error" | "new">("idle");
  const latestVersion = signal("");
  async function checkUpdates(automatic = false) {
    if (updateStatus() === "checking") return;
    updateStatus.set("checking");
    try {
      const result = await api("/workbench/updates");
      if (disposed) return;
      if (result.version === null) {
        updateStatus.set("unavailable");
        return;
      }
      if (!checkedProductVersion(version()) || !checkedProductVersion(result.version))
        throw Error("Invalid product version");
      const current = version().split(".").map(Number);
      const latest: number[] = result.version.split(".").map(Number);
      const difference = latest.findIndex((v, i) => v !== current[i]);
      latestVersion.set(result.version);
      const newer = difference >= 0 && latest[difference] > current[difference];
      updateStatus.set(newer ? "new" : "current");
      if (automatic && newer && preferences()["notify-updates"] === "on")
        say(caption("发现新版本") + " " + result.version);
    } catch {
      if (!disposed) updateStatus.set("error");
    }
  }
  const serviceInstance = signal("");
  const defaults = () =>
    readWorkbenchSettings({ getItem: (key: string) => preferences()[key] });
  let responseView = 0;
  effect(() => {
    void selected();
    void pane();
    void mode();
    void responseTab();
    responseView++;
  });
  const { schemaInputs, pendingSchema, designInputs, pendingDesign } = createDesignInputs();
  const graphqlDrafts = signal<
    Record<string, { field: string; text: string; error: string }>
  >({});
  const lifecycle = signal(false);
  const unsentSections = new Map<string, string>();
  const responseEncodings = new Map<string, string>();
  const exampleSelections = new Map<string, string>();
  const exampleDrafts = createDebugExampleDrafts();
  const exampleRevision = signal(0);
  const waitDrafts = createHTTPPreWaitDrafts(),
    waitRevision = signal(0);
  const scriptViews = new Map<
    string,
    { scriptOpen?: boolean; folded?: boolean }
  >();
  function waitInputChanged() {
    change++;
    waitRevision.set(waitRevision() + 1);
  }
  const dirty = computed(
    () =>
      projectEdited() ||
      (exampleRevision() > 0 &&
        exampleDrafts.pending(project()?.requests || [])) ||
      (waitRevision() > 0 && waitDrafts.pending(project()?.requests || [])),
  );
  function exampleInputChanged() {
    change++;
    exampleRevision.set(exampleRevision() + 1);
  }
  function retractExampleBody(row: RecordData) {
    if (exampleDrafts.clear(row)) exampleInputChanged();
  }
  const inactiveAuth = new Map<string, Map<string, RecordData>>();
  const designResponseViews = new Map<string, RecordData>();
  const caseSessions = new Map<string, ReturnType<typeof createCaseSession>>();
  const caseRun = signal<{ key: string; stop: () => Promise<void> } | null>(
    null,
  );
  function caseSession(key: string) {
    if (!caseSessions.has(key)) caseSessions.set(key, createCaseSession());
    return caseSessions.get(key)!;
  }
  async function cancelRun() {
    if (caseRun()) return caseRun()!.stop();
    const id = running();
    if (!id) return;
    const load = loadRun();
    if (load?.id === id && load.running) {
      if (load.stopping) return;
      loadRun.set({ ...load, stopping: true });
    }
    try {
      await api("/cancel", "POST", { id });
    } catch (error) {
      const pending = loadRun();
      if (pending?.id === id && pending.running)
        loadRun.set({ ...pending, stopping: false });
      throw error;
    }
  }
  const loadOptions = new Map<
    string,
    {
      mode: string;
      duration: string;
      count: string;
      concurrency: string;
      csv: string;
      file: string;
      dataEnabled: boolean;
      logs: boolean;
    }
  >();
  const loadDrafts = new Map<string, RecordData>();
  const loadRun = signal<{
    owner: string;
    id: string;
    running: boolean;
    stopping: boolean;
    result?: RecordData;
    error?: string;
    logs?: boolean;
  } | null>(null);
  const designParameter = signal("headers");
  const settingsSection = signal("basic");
  const descriptionViews = new Map<
    string,
    { open: boolean; linked: boolean; sourceTop: number; previewTop: number }
  >();
  const localGraphQLSchemas = new Map<
    string,
    ReturnType<typeof readLocalGraphQLSchema>
  >();
  let saveInProgress: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saveCountdown = signal(0);
  let undoSave: { id: string; run: () => Promise<void> } | undefined;
  function dismissNotice() {
    if (timer) clearTimeout(timer);
    undoSave = undefined;
    saveCountdown.set(0);
    notice.set("");
  }
  function undoLastSave() {
    const undo = undoSave;
    if (!undo) return;
    dismissNotice();
    act(undo.run);
  }
  function showSaveNotice(id: string, run: () => Promise<void>) {
    dismissNotice();
    notice.set("接口保存成功");
    undoSave = { id, run };
    const end = Date.now() + 5000;
    function tick() {
      const left = end - Date.now();
      if (left <= 0) return dismissNotice();
      saveCountdown.set(Math.min(1, left / 5000));
      timer = setTimeout(tick, Math.min(50, left));
    }
    tick();
  }
  let change = 0,
    generation = 0,
    disposed = false;
  let origin = "";
  let transport: ReturnType<typeof serviceFetch>, token: string;
  cleanup(() => {
    disposed = true;
    if (mcpTimer) clearTimeout(mcpTimer);
    ++generation;
    if (timer) clearTimeout(timer);
  });
  function say(message: string) {
    if (disposed) return;
    dismissNotice();
    notice.set(message);
    timer = setTimeout(() => notice.set(""), 3200);
  }
  async function api(
    path: string,
    method = "GET",
    data?: unknown,
    signal?: AbortSignal,
    expectedStatus?: number,
    protocolReceiptRunId?: string,
  ) {
    const reply = await transport("/api" + path, {
      method,
      ...(signal ? { signal } : {}),
      headers: { "x-local-token": token, "content-type": "application/json",
        ...(starting() && (path === "/projects" || path.endsWith("?workspaceView=open")) ? {"x-locapi-startup":"1"} : {}),
        ...(path.endsWith("/execute") ? {"x-locapi-frame":"1"} : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    if (path === "/session")
      workspaceDetails = reply.headers?.get?.("x-workspace-details") === "1";
    if (desktop?.startupPhase && path.endsWith("?workspaceView=open"))
      desktop.startupPhase("headers");
    const value = reply.ok && reply.headers?.get?.("x-locapi-frame") === "1"
      ? decodeResponseFrame(await reply.text()) : await reply.json();
    if (!reply.ok) {
      if (
        reply.status === 400 && protocolReceiptRunId &&
        value?.runId === protocolReceiptRunId && typeof value.recordSaved === "boolean"
      ) return value;
      throw Object.assign(
        Error(
          typeof value.error === "string"
            ? value.error
            : "本地服务请求失败 (" + reply.status + ")",
        ),
        {
          importRejected: value.import_rejected === true,
          rejectedBeforeCommit:
            reply.status === 400 &&
            value.commit_outcome === undefined &&
            value.code !== "PROJECT_RECOVERY_REQUIRED",
          projectCommit:
            value.commit_outcome === "not_committed"
              ? value.project_id
              : undefined,
        },
      );
    }
    if (expectedStatus !== undefined && reply.status !== expectedStatus)
      throw Error("本地服务返回的状态与操作不匹配");
    return value;
  }
  const projectPath = () => "/projects/" + encodeURIComponent(project()!.id);
  async function projectDirectory() {
    const id = project()?.id;
    if (!id) throw Error("请选择项目");
    const location = await api(
      "/projects/" + encodeURIComponent(id) + "/location",
    );
    const directory = location.directory || location.path;
    if (typeof directory !== "string" || !directory)
      throw Error("未读取到项目存储位置");
    return directory;
  }
  async function openLocation(terminal = false) {
    const id = project()?.id;
    if (!id) return;
    const open = terminal
      ? desktop?.openProjectTerminal
      : desktop?.openProjectLocation;
    if (open) {
      await open(id);
      if (terminal && project()?.id === id) say(caption("已打开项目终端"));
      return;
    }
    const path = await projectDirectory();
    if (project()?.id !== id) return;
    const decision = await confirmDialog.show({
      title: "本地项目位置",
      description: path,
      actions: [
        { id: "close", label: "关闭", role: "cancel" },
        { id: "copy", label: "复制路径" },
      ],
    });
    if (decision.action === "copy" && project()?.id === id)
      await Clipboard.write({ text: path });
  }
  const localOrigin = () => origin;
  // The editor and tree both consult the current request during layout.
  // Derive these once per immutable project revision, not once per control.
  const requests = computed<RecordData[]>(() =>
    (project()?.requests || []).filter((r: RecordData) => !r.deletedAt),
  );
  const requestIndex = computed(() =>
    new Map(requests().map((r) => [r.id, r] as const)),
  );
  const requestById = (id: string) => requestIndex().get(id);
  const current = () => requestById(selected());
  const listedRequests = computed(() => {
    if (!unlistedRequests().length) return requests();
    const hidden = new Set(unlistedRequests());
    return requests().filter((r) => !hidden.has(r.id));
  });
  const queryOptions = signal<{
    type: string;
    enabled: boolean;
    required: boolean;
  }>({ ...provisionalQueryDefaults });
  let queryOwner = "";
  effect(() => {
    const target = current();
    const owner =
      target && !target.query?.length && pane() === "apis" && mode() === "设计"
        ? project()!.id + "/" + target.id
        : "";
    if (owner !== queryOwner) {
      queryOwner = owner;
      queryOptions.set({ ...provisionalQueryDefaults });
    }
  });
  const provisionalQueryChanged = () =>
    !!queryOwner && changedProvisionalQuery(queryOptions());
  const activeResult = () => results()[selected()];
  const resultRecency = new Set<string>();
  const resultVersions = new Map<string, number>();
  function clearResult(id: string) {
    resultVersions.set(id, (resultVersions.get(id) || 0) + 1);
    const next = { ...results() };
    delete next[id];
    resultRecency.delete(id);
    results.set(next);
  }
  function checkDraft(id?: string, ignoreGraphql = false) {
    if (
      waitDrafts.pending(
        (project()?.requests || []).filter(
          (v: RecordData) => !id || v.id === id,
        ),
      )
    )
      throw Error(waitDraftError);
    if (
      exampleDrafts.pending(
        (project()?.requests || []).filter(
          (v: RecordData) => !id || v.id === id,
        ),
      )
    )
      throw Error("请返回响应示例，修正或撤回无效正文");
    if ((!id || id === selected()) && provisionalQueryChanged())
      throw Error(
        "待命名 Query 参数选项未保存，请返回设计 Query 填写参数名，或重置待命名选项。",
      );
    const issues = id
      ? Object.values(designInputs()[id] || {})
      : Object.values(designInputs()).flatMap(Object.values);
    if (issues.length) throw Error(issues[0].error);
    if (id ? schemaInputs()[id] : Object.keys(schemaInputs()).length)
      throw Error("请先修正或撤回请求 JSON Schema");
    if (
      !ignoreGraphql &&
      (id ? graphqlDrafts()[id] : Object.keys(graphqlDrafts()).length)
    )
      throw Error("请先修正或撤回 GraphQL 草稿中的编辑错误");
  }
  function pendingGraphql(
    id: string,
    value?: { field: string; text: string; error: string },
  ) {
    const drafts = { ...graphqlDrafts() };
    if (value) drafts[id] = value;
    else delete drafts[id];
    graphqlDrafts.set(drafts);
  }
  async function loadBody(row: RecordData) {
    const epoch = generation,
      owner = project()?.id,
      id = row.id;
    const data = await api(
      projectPath() +
        "?workspaceView=body&id=" +
        encodeURIComponent(id) +
        "&fingerprint=" +
        encodeURIComponent(row._deferredBody),
    );
    if (disposed || generation !== epoch || project()?.id !== owner)
      return false;
    const live = requests().find((item) => item.id === id);
    if (!live || data.id !== id || typeof data.body !== "string") return false;
    if (!live._deferredBody) return true;
    if (live._deferredBody !== row._deferredBody) return false;
    const hydrate = (item: RecordData) => {
      const { _deferredBody, ...fields } = item;
      return { ...fields, body: data.body };
    };
    const saved = savedSnapshots();
    const baseline = savedRequest(id);
    if (baseline?._deferredBody === row._deferredBody) {
      const next = new Map(saved.requests);
      next.set(id, hydrate(baseline!));
      savedSnapshots.set({ ...saved, requests: next });
    }
    project.set({
      ...project()!,
      requests: project()!.requests.map((item: RecordData) =>
        item.id === id ? hydrate(item) : item,
      ),
    });
    return true;
  }
  function select(id: string, keepPane = false) {
    const request = requestById(id);
    if (!request) return;
    const ticket = ++selectionTicket;
    if (request._deferredBody) {
      act(async () => {
        if ((await loadBody(request)) && ticket === selectionTicket)
          select(id, keepPane);
      });
      return;
    }
    if (request.graphqlEditorVersion === 1 && parameter() === "body")
      parameter.set("graphql");
    if (request.graphqlEditorVersion !== 1 && parameter() === "graphql")
      parameter.set("body");
    if (resultRecency.delete(id)) resultRecency.add(id);
    selected.set(id);
    if (!tabs().includes(id)) {
      tabs.set([...tabs(), id]);
      mode.set(
        !request.graphqlEditorVersion && defaults().requestMode === "design"
          ? "设计"
          : "调试",
      );
    }
    if (!keepPane) pane.set("apis");
    if (project())
      void Storage.setItem("native.request." + project()!.id, id).catch(
        () => {},
      );
  }
  function discardTabChanges(id: string, kind: "http" | "doc") {
    const live = project();
    if (!live) return;
    if (kind === "doc") {
      const baseline = savedSnapshots().documents.get(id);
      if (baseline) updateProject({
        documents: live.documents.map((d: RecordData) => d.id === id ? copyProjectData(baseline) : d),
      });
      documentViews.delete(id);
      return;
    }
    if (id === selected()) queryOptions.set({ ...provisionalQueryDefaults });
    if (unlistedRequests().includes(id)) return;
    const baseline = savedRequest(id);
    if (!baseline) throw Error("未找到接口的已保存版本");
    const next = withSavedDraft(live, { literalQueryEditor: savedQueries }, copyProjectData(baseline));
    project.set(next);
    change++;
    clearTabInputs(id);
  }
  function reconcileDiscard() {
    if (savedProject && sameProjectData(project(), savedProject)) projectEdited.set(false);
  }
  function clearTabInputs(id: string) {
    const schemas = { ...schemaInputs() }, designs = { ...designInputs() };
    delete schemas[id];
    delete designs[id];
    schemaInputs.set(schemas);
    designInputs.set(designs);
    pendingGraphql(id);
  }
  function closeTab(id: string, discard = false, force = false) {
    if (undoSave?.id === id) dismissNotice();
    if (force) pendingGraphql(id);
    if (discard && unlistedRequests().includes(id)) {
      unlistedRequests.set(unlistedRequests().filter((key) => key !== id));
      clearTabInputs(id);
      clearResult(id);
      const live = project()!;
      const next = withSavedDraft(live, {}, { id });
      next.requests = live.requests.filter((r: RecordData) => r.id !== id);
      project.set(next);
      change++;
    }
    localGraphQLSchemas.delete(id);
    const list = tabs(),
      index = list.indexOf(id);
    const next = list.filter((key) => key !== id);
    tabs.set(next);
    if (selected() === id && pane() === "apis") {
      const adjacent = next[Math.min(index, next.length - 1)];
      if (adjacent) select(adjacent);
      else selected.set("");
    } else if (selected() === id)
      selected.set(next[Math.min(index, next.length - 1)] || "");
  }
  function openFolder(path: string) {
    const owner = project();
    if (
      !owner ||
      !path ||
      (!directoryScopeDrafts()[path]?.creating && !activeFolderPaths(owner).has(path))
    )
      return;
    if (!folderTabs().includes(path)) folderTabs.set([...folderTabs(), path]);
    activeFolder.set(path);
    pane.set("directory");
  }
  function openProjectInterfaces() {
    if (!project()) return;
    projectInterfacesOpen.set(true);
    pane.set("interfaces");
  }
  function closeProjectInterfaces() {
    projectInterfacesOpen.set(false);
    directoryLists.delete("");
    if (pane() === "interfaces") pane.set("apis");
  }
  function newFolder(parent: string, name: string, source?: string) {
    const owner = project();
    if (!owner || savingDirectoryScopes() || saving() || lifecycle()) return;
    if (parent && !activeFolderPaths(owner).has(parent))
      throw Error("上级目录已变化，请重新选择");
    const path = "./" + crypto.randomUUID();
    const draft: DirectoryScopeDraft = source
      ? cloneDirectoryDraft(owner, source, directoryScopeDrafts()[source])
      : {
      creating: true,
      details: { name, parent, serviceId: "", description: "" },
      parameters: {},
    };
    if (draft.details?.parent && !activeFolderPaths(owner).has(draft.details.parent))
      throw Error("上级目录已变化，请重新选择");
    directoryScopeDrafts.set({ ...directoryScopeDrafts(), [path]: draft });
    openFolder(path);
  }
  function closeFolder(path: string) {
    directoryLists.delete(path);
    clearDirectoryScope(path);
    const rest = folderTabs().filter((entry) => entry !== path);
    folderTabs.set(rest);
    if (activeFolder() !== path) return;
    activeFolder.set(rest.at(-1) || "");
    if (!rest.length && pane() === "directory") pane.set("apis");
  }
  function updateProject(patch: RecordData) {
    if (!project()) return;
    project.set({ ...project(), ...patch });
    change++;
    projectEdited.set(true);
  }
  const pathOwners = new Map<
    string,
    { revision: unknown; rows: Map<RecordData, string> }
  >();
  function linkedPath(r: RecordData, entry: RecordData) {
    const previous = pathOwners.get(r.id);
    return (
      !!previous &&
      previous.revision ===
        (project()?.configRevision ?? project()?.revision) &&
      previous.rows.has(entry) &&
      previous.rows.get(entry) === entry.key
    );
  }
  function replacePair(group: string, index: number, replacement: RecordData) {
    const r = current();
    if (!r || !r[group]?.[index]) return;
    const original = r[group][index];
    if (group === "path" && linkedPath(r, original)) {
      const owned = pathOwners.get(r.id)!.rows;
      owned.delete(original);
      if (replacement.key === original.key)
        owned.set(replacement, original.key);
    }
    edit({
      [group]: r[group].map((item: RecordData, i: number) =>
        i === index ? replacement : item,
      ),
    });
  }
  function editURL(url: string) {
    const p = project(),
      target = current();
    if (!p || !target) return;
    if (url !== target.url)
      for (const name of Object.keys(designInputs()[target.id] || {}))
        if (name.startsWith("debug-literal/")) pendingDesign(target.id, name);
    if (!usesDesignPathDraft(p, target)) {
      edit({ url });
      return;
    }
    const revision = p.configRevision ?? p.revision,
      previous = pathOwners.get(target.id);
    const { path, keep } = syncDesignPathRows(
      target.path,
      url,
      previous && previous.revision === revision ? previous.rows : new Map(),
    );
    pathOwners.set(target.id, { revision, rows: keep });
    edit({ url, path });
  }
  function edit(patch: RecordData, projectPatch: RecordData = {}) {
    const owner = project(),
      request = current();
    if (!owner || !request) return;
    const next = applyBodyEdit(request, patch);
    if (Array.isArray(patch.examples) && next.mockConfig && !Object.hasOwn(patch, "mockConfig") &&
        patch.examples.length !== (request.examples || []).length) {
      const refresh = (response: RecordData | undefined) => {
        if (response?.kind !== "example") return response;
        const index = patch.examples.indexOf(request.examples?.[response.index]);
        return index < 0 ? autoMockResponse : { ...response, index };
      };
      const config = next.mockConfig;
      next.mockConfig = {
        ...config,
        ...(config.fallback && { fallback: refresh(config.fallback) }),
        ...(config.rules && { rules: config.rules.map((rule: RecordData) => ({ ...rule, response: refresh(rule.response) })) }),
      };
    }
    const changes = {
      ...projectPatch,
      requests: owner.requests.map((r: RecordData) =>
        r.id === request.id ? next : r,
      ),
    };
    if (
      owner.literalQueryEditor &&
      !Object.hasOwn(projectPatch, "literalQueryEditor")
    ) {
      const projected = { ...owner };
      if (expireLiteralURLQueryRows(projected, next))
        Object.assign(changes, {
          literalQueryEditor: projected.literalQueryEditor,
        });
    }
    updateProject(changes);
  }
  function editExampleBody(
    row: RecordData | undefined,
    key: string,
    body: string,
  ): string | undefined {
    const owner = project(),
      request = current();
    if (
      !owner ||
      !request ||
      pane() !== "apis" ||
      mode() !== "调试" ||
      responseTab() !== "响应示例"
    )
      return;
    const draft = { ...request, examples: [...(request.examples || [])] };
    if (row && !draft.examples.includes(row))
      throw Error("示例已变化，请重新选择");
    if (row) {
      const hadInvalid = !!exampleDrafts.read(row);
      const only = exampleDrafts.soleImplicitEdit(
        owner.id,
        row,
        change,
        dirty(),
      );
      const restored = exampleDrafts.returnToPreset(draft, row, body);
      if (restored) {
        if (hadInvalid) exampleInputChanged();
        edit({ examples: draft.examples });
        if (only) projectEdited.set(false);
        return restored;
      }
    }
    const item = row || exampleDrafts.materializePreset(draft, key, body);
    if (!item) return;
    const only = exampleDrafts.soleImplicitEdit(
      owner.id,
      item,
      change,
      dirty(),
    );
    const previous = item.body,
      previousSource = item.bodyJsonc,
      wasInvalid = !!exampleDrafts.read(item);
    exampleDrafts.edit(draft, item, body);
    if (wasInvalid || exampleDrafts.read(item)) exampleInputChanged();
    if (!row || item.body !== previous || item.bodyJsonc !== previousSource) {
      edit({ examples: draft.examples });
      if (only) exampleDrafts.rememberSoleEdit(owner.id, item, change);
    }
    return String(draft.examples.indexOf(item));
  }
  async function choose(
    id: string,
    creation?: { current: () => boolean; registry: RecordData[] },
  ) {
    if (creation && !creation.current()) return false;
    const checkpoint = importGuard.reloadCheckpoint();
    const epoch = ++generation,
      version = change;
    const [data, lastRequest, lastEnv] = await Promise.all([
      api(
        "/projects/" +
          encodeURIComponent(id) +
          (workspaceDetails ? "?workspaceView=open" : ""),
      ),
      Storage.getItem("native.request." + id),
      Storage.getItem("native.env." + id),
    ]);
    if (disposed || epoch !== generation || (creation && !creation.current()))
      return false;
    if (version !== change && dirty())
      throw Error("切换期间草稿已变化，请重新确认");
    if (data?.id !== id || !Array.isArray(data.requests))
      throw Error("载入的项目身份不匹配");
    desktop?.startupPhase?.("decoded");
    importGuard.acknowledgeReload(id, checkpoint);
    updateProjectSummary(data, creation?.registry);
    change = 0;
    exampleRevision.set(0);
    projectEdited.set(false);
    acceptSavedProject(data);
    tabs.set([]);
    unlistedRequests.set([]);
    folderTabs.set([]);
    projectInterfacesOpen.set(false);
    directoryLists.clear();
    directoryScopeDrafts.set({});
    activeFolder.set("");
    pane.set("apis");
    resultRecency.clear();
    results.set({});
    responseFormats.set({});
    resultVersions.clear();
    localGraphQLSchemas.clear();
    selected.set("");
    documentId.set("");
    documentTabs.set([]);
    unlistedDocuments.set([]);
    documentViews.clear();
    running.set("");
    sendingRequest.set("");
    problem.set("");
    graphqlDrafts.set({});
    schemaInputs.set({});
    designInputs.set({});
    descriptionViews.clear();
    pathOwners.clear();
    designParameter.set("headers");
    inactiveAuth.clear();
    exampleSelections.clear();
    scriptViews.clear();
    unsentSections.clear();
    responseEncodings.clear();
    designResponseViews.clear();
    caseSessions.clear();
    loadOptions.clear();
    loadDrafts.clear();
    parameter.set("body");
    environment.set(
      data.environments?.find((e: RecordData) => e.id === lastEnv)?.id ||
        data.environments?.[0]?.id ||
        "",
    );
    const first = requests().find((r) => r.id === lastRequest) || requests()[0];
    if (first) select(first.id);
    desktop?.startupPhase?.("selected");
    await Storage.setItem("native.project", id);
    return true;
  }
  async function start() {
    starting.set(true);
    try {
      const address = localSession(session);
      if (disposed) return;
      origin = address.url.origin;
      token = address.token!;
      transport = serviceFetch(address.url.origin, globalThis.fetch);
      const [info, list, prefs, last, appVersion, storedTheme] = await Promise.all([
        api("/session"),
        api("/projects"),
        desktop?.readWorkbenchPreferences?.() ||
          Storage.getItem("native.preferences").then((value) => {
            try {
              return JSON.parse(value || "{}");
            } catch {
              return {};
            }
          }),
        Storage.getItem("native.project"),
        desktop?.appVersion?.(),
        Storage.getItem("native.theme").catch(() => null),
      ]);
      if (disposed) return;
      if (!Array.isArray(list)) throw Error("项目列表无效");
      serviceInstance.set(info.instanceId || "");
      preferences.set(prefs || {});
      projects.set(list);
      const remembered =
        prefs?.theme || storedTheme;
      theme.set(remembered === "dark" ? "dark" : "light");
      version.set(appVersion || info.version || "");
      const available = list.filter(
        (entry: RecordData) => !entry.archived && !entry.error,
      );
      let first =
        available.find((entry: RecordData) => entry.id === last) ||
        available[0];
      if (!first) {
        if (disposed) return;
        first = await api("/bootstrap-project", "POST");
        if (disposed) return;
        projects.set(await api("/projects"));
      }
      if (!disposed) {
        await choose(first.id);
        if (!disposed) desktop?.startupReady?.(project()?.historyPending);
        if (preferences()["notify-updates"] === "on") void checkUpdates(true);
        void readMcpActivity();
      }
    } catch (error) {
      if (!disposed) problem.set(String((error as Error).message || error));
    } finally {
      if (!disposed) starting.set(false);
    }
  }
  async function setTheme(
    next: "dark" | "light" = theme() === "dark" ? "light" : "dark",
  ) {
    theme.set(next);
    await Storage.setItem("native.theme", next);
    await prefer("theme", next);
  }
  let writingPreference = Promise.resolve();
  async function prefer(key: string, value: string | null) {
    const before = preferences()[key];
    const next = { ...preferences() };
    if (value === null) delete next[key];
    else next[key] = value;
    preferences.set(next);
    writingPreference = writingPreference
      .catch(() => {})
      .then(async () => {
        if (desktop?.writeWorkbenchPreference)
          await desktop.writeWorkbenchPreference(key, value);
        else await Storage.setItem("native.preferences", JSON.stringify(next));
      });
    try {
      await writingPreference;
    } catch (error) {
      if (!disposed && preferences()[key] === next[key]) {
        const reverted = { ...preferences() };
        if (before === undefined) delete reverted[key];
        else reverted[key] = before;
        preferences.set(reverted);
      }
      throw error;
    }
  }
  function chooseEnvironment(id: string) {
    if (!project()?.environments?.some((e: RecordData) => e.id === id)) return;
    environment.set(id);
    void Storage.setItem("native.env." + project()!.id, id).catch(() => {});
  }
  function openDocument(id: string) {
    const doc = documentById(id);
    if (!doc || doc.deletedAt)
      throw Error("文档标识不存在或重复，请从文档总览查看");
    if (!documentTabs().includes(id)) documentTabs.set([...documentTabs(), id]);
    documentId.set(id);
    pane.set("docs");
  }
  function newDocument(
    folder = "",
    title = "未命名Markdown文档",
    content = "",
  ) {
    if (!project()) return;
    const doc = { id: crypto.randomUUID(), title, content, folder };
    unlistedDocuments.set([...unlistedDocuments(), doc.id]);
    documentViews.set(doc.id, { editing: true, focusSource: true });
    updateProject({ documents: [...(project()!.documents || []), doc] });
    openDocument(doc.id);
  }
  function editDocument(before: RecordData, patch: RecordData) {
    if (
      pane() !== "docs" ||
      before.id !== documentId() ||
      documentById(before.id) !== before
    )
      throw Error("项目或文档草稿已变化，请重新打开文档");
    const next = { ...before, ...patch };
    updateProject({
      documents: project()!.documents.map((doc: RecordData) =>
        doc === before ? next : doc,
      ),
    });
  }
  function closeDocument(id: string, resetView = false) {
    if (!documentTabs().includes(id)) return;
    const rest = documentTabs().filter((value) => value !== id);
    if (unlistedDocuments().includes(id)) {
      unlistedDocuments.set(
        unlistedDocuments().filter((value) => value !== id),
      );
      updateProject({
        documents: project()!.documents.filter((d: RecordData) => d.id !== id),
      });
      resetView = true;
    }
    if (resetView) documentViews.delete(id);
    documentTabs.set(rest);
    if (documentId() !== id) return;
    documentId.set(rest.at(-1) || "");
    if (!rest.length && pane() === "docs") pane.set("apis");
  }
  function saveCurrentRequest() {
    return save(false, current()?.id);
  }
  async function save(duringLifecycle = false, requestId?: string) {
    importGuard.assertCanSave(project()?.id);
    if (lifecycle() && !duringLifecycle) throw Error("请等待当前项目操作完成");
    checkDraft();
    if (saveInProgress) {
      const owner = generation;
      await saveInProgress;
      if (owner === generation && dirty()) await save(duringLifecycle, requestId);
      return;
    }
    saveInProgress = persist(undefined, requestId).finally(() => {
      saveInProgress = undefined;
    });
    return saveInProgress;
  }
  type RestoreRequest = { request?: RecordData; literalQueryEditor?: RecordData };
  function restoreRequestSave(id: string, request?: RecordData, literalQueryEditor?: RecordData) {
    return saveTab(id, "http", { request, literalQueryEditor });
  }
  function saveRequestDraft(id: string) {
    if (!unlistedRequests().includes(id)) throw Error("接口草稿已变化，请重新打开关闭提示");
    return saveTab(id, "http");
  }
  // Only merge this tab into the latest disk snapshot. Never write other open drafts.
  async function saveTab(id: string, kind: "http" | "doc", restore?: RestoreRequest) {
    const owner = project();
    const doc = kind === "doc";
    const draft = doc ? documentById(id) : requestById(id);
    const unlisted = doc ? unlistedDocuments : unlistedRequests;
    if (!owner || !draft) throw Error("标签内容已变化，请重新打开关闭提示");
    if (lifecycle() || saving() || running())
      throw Error("请等待当前项目操作完成");
    if (!doc && !restore) checkDraft(id);
    const epoch = generation, revision = change, path = projectPath();
    const operation = importGuard.beginSave(owner.id);
    let submitted = false;
    lifecycle.set(true);
    saving.set(true);
    try {
      const snapshot = await api(path);
      const stored = doc ? workspaceDocumentById(snapshot, id) :
        snapshot.requests.find((r: RecordData) => r.id === id);
      if (
        disposed || epoch !== generation || (!restore && revision !== change) ||
        snapshot.id !== owner.id || snapshot.archived ||
        configVersion(snapshot) !== configVersion(owner) ||
        snapshot._diskFingerprint !== owner._diskFingerprint ||
        (stored != null) === unlisted().includes(id)
      )
        throw Error("项目或标签内容已变化，请核对后重试");
      if (!restore && !doc && draft.folder && !activeFolderPaths(snapshot).has(draft.folder) &&
          stored?.folder !== draft.folder)
        throw Error("请先保存接口所在目录");
      const target = restore ? restore.request : draft;
      const merge = (base: RecordData, source: RecordData, item?: RecordData) => {
        if (doc) {
          const documents = [...(base.documents || [])];
          const index = documents.findIndex((r) => r.id === id);
          documents[index < 0 ? documents.length : index] = item;
          return { ...base, documents };
        }
        const next = withSavedDraft(base, source, item || { id });
        if (!item) next.requests = next.requests.filter((r: RecordData) => r.id !== id);
        return next;
      };
      const candidate = projectSavePayload(merge(snapshot, restore || owner, target));
      const examples = doc || restore ? undefined : exampleDrafts.pinSave(
        { requests: [draft] },
        { requests: candidate.requests.filter((request: RecordData) => request.id === id) },
      );
      let saved: RecordData;
      let confirmed: RecordData | undefined;
      try {
        submitted = true;
        saved = await api(path, "PUT", candidate);
        checkReceipt(saved, snapshot);
        confirmed = doc ? workspaceDocumentById(saved, id) :
          saved.requests.find((r: RecordData) => r.id === id && !r.deletedAt);
        if (target ? (!confirmed || (!doc && (confirmed.url !== target.url ||
            confirmed.folder !== target.folder || confirmed.method !== target.method))) : !!confirmed)
          throw Error("服务未确认标签保存结果");
        examples?.confirm(saved);
      } catch (error) {
        examples?.reject();
        throw error;
      }
      if (disposed || epoch !== generation) return false;
      const unchanged = revision === change;
      const live = project()!;
      const updated = {
        ...(unchanged && !restore ? merge(live, saved, confirmed) : live),
        revision: saved.revision,
        configRevision: saved.configRevision,
        _diskFingerprint: saved._diskFingerprint,
        updatedAt: saved.updatedAt,
        history: saved.history,
        runs: saved.runs,
      };
      batch(() => {
        recordSavedSnapshot(saved);
        if (restore && !target) unlisted.set([...unlisted(), id]);
        else unlisted.set(unlisted().filter((key) => key !== id));
        project.set(updated);
        projectEdited.set(!sameProjectData(updated, saved));
      });
      say(restore ? "已撤回保存，编辑内容仍在当前标签" :
        doc ? "文档已保存到本地" : unchanged ? "接口已保存到本地" : "接口已保存，提交后的修改仍在当前标签");
      return unchanged;
    } catch (error) {
      const failure = error as RecordData;
      if (submitted && !failure.rejectedBeforeCommit && failure.projectCommit !== owner.id) {
        operation.requireReconciliation();
        throw Error("保存结果未确认，请保留草稿并重新加载原项目核对。 " + failure.message);
      }
      throw error;
    } finally {
      saving.set(false);
      lifecycle.set(false);
      operation.finish();
    }
  }
  async function persist(stage?: ProjectSaveStage, requestId = stage?.requestId) {
    const p = project();
    if (!p) return;
    importGuard.assertCanSave(p.id);
    const epoch = generation,
      revision = change,
      patch = stage?.apply || ((live: RecordData) => live),
      payload = projectSavePayload(patch(p));
    const previous = requestId ? savedRequest(requestId) : undefined;
    const previousQueries = savedQueries;
    const savedDrafts = new Set(
      unlistedDocuments().filter((id) => workspaceDocumentById(payload, id)),
    );
    const savedRequests = new Set(
      unlistedRequests().filter((id) =>
        payload.requests.some((r: RecordData) => r.id === id && !r.deletedAt),
      ),
    );
    const examples = exampleDrafts.pinSave(p, payload);
    saving.set(true);
    try {
      stage?.submitting?.();
      const data = await api(projectPath(), "PUT", payload);
      if (data.id !== p.id || !Array.isArray(data.requests))
        throw Error("服务没有确认项目保存");
      if (stage) {
        checkReceipt(data, p);
        if (!stage.verify(data))
          throw Error(stage.error || "目录保存回执不完整，请刷新项目核对");
      }
      for (const id of savedRequests) {
        if (
          data.requests.filter((r: RecordData) => r.id === id && !r.deletedAt)
            .length !== 1
        )
          throw Error("服务没有确认接口草稿已保存");
      }
      for (const id of savedDrafts) {
        if (!workspaceDocumentById(data, id))
          throw Error("服务没有确认文档草稿已保存");
      }
      examples.confirm(data);
      if (epoch !== generation || disposed) return;
      if (savedRequests.size)
        unlistedRequests.set(
          unlistedRequests().filter((id) => !savedRequests.has(id)),
        );
      if (savedDrafts.size)
        unlistedDocuments.set(
          unlistedDocuments().filter((id) => !savedDrafts.has(id)),
        );
      recordSavedSnapshot(data);
      if (revision === change) {
        project.set(data);
        projectEdited.set(false);
      } else
        project.set({
          ...patch(project()!),
          revision: data.revision,
          configRevision: data.configRevision,
          _diskFingerprint: data._diskFingerprint,
          updatedAt: data.updatedAt,
        });
      if (requestId && data.requests.some((r: RecordData) => r.id === requestId && !r.deletedAt)) {
        showSaveNotice(requestId, async () => {
          const live = project();
          if (!live || epoch !== generation || live.id !== data.id ||
              configVersion(live) !== configVersion(data) || live._diskFingerprint !== data._diskFingerprint ||
              !tabs().includes(requestId) || !requestById(requestId))
            throw Error("接口或项目已变化，无法撤回本次保存");
          await restoreRequestSave(requestId, previous, previousQueries);
        });
      } else say("已保存到本地");
    } catch (error) {
      examples.reject();
      throw error;
    } finally {
      saving.set(false);
    }
  }
  async function saveStagedProject(
    owner: RecordData,
    stage: ProjectSaveStage,
    uncertainMessage?: string,
  ) {
    if (owner !== project() || lifecycle() || saving() || running())
      throw Error("请等待当前项目操作完成");
    checkDraft();
    const operation = importGuard.begin(owner.id, "save");
    let submitted = false;
    lifecycle.set(true);
    try {
      await operation.saveDraft(() =>
        persist({
          ...stage,
          submitting: () => {
            submitted = true;
          },
        }),
      );
    } catch (error) {
      verifyDirectoryFailure(
        owner.id,
        error,
        submitted,
        operation.requireReconciliation,
        uncertainMessage,
      );
    } finally {
      lifecycle.set(false);
      operation.finish();
    }
  }
  async function useMock(index?: number) {
    const r = current(),
      owner = project(),
      view = responseView,
      epoch = generation;
    if (!owner || !r || pane() !== "apis" || mode() !== "Mock") return;
    if (saving() || lifecycle() || running())
      throw Error("请等待当前项目操作完成");
    checkDraft();
    const debugTarget = (owner: RecordData, request: RecordData) => ({
      ...mockDebugTarget(origin, owner.id, request, index),
      url: workspaceMockURL(origin, owner, request, index),
    });
    const target = debugTarget(owner, r);
    if (dirty()) await save();
    const live = current();
    if (
      !live ||
      live.id !== r.id ||
      epoch !== generation ||
      view !== responseView ||
      dirty() ||
      !sameProjectData(
        target,
        debugTarget(project()!, live),
      ) ||
      (index !== undefined &&
        !sameProjectData(r.examples[index], live.examples?.[index]))
    )
      throw Error("接口或示例已变化，请确认后再切换 Mock 地址");
    const draft: RecordData = {
      ...live,
      ...target,
      name: caption("Mock 调试") + " · " + live.name,
      sourceOperationId: "",
    };
    delete draft.nativeMockRoute;
    addDraft(draft, live.folder);
    mode.set("调试");
  }
  async function send(options?: { saveExample?: boolean }) {
    const target = current(),
      p = project();
    if (!p || !target || running() || lifecycle()) return;
    checkDraft(target.id);
    if (!target.url?.trim()) {
      say("请先输入 URL");
      return;
    }
    const path = projectPath(),
      epoch = generation,
      revision = change,
      id = target.id;
    const runId = crypto.randomUUID();
    const resultVersion = resultVersions.get(id);
    const view = responseView,
      oneShotSave = options?.saveExample === true,
      policy = preferences()["after-send-example"];
    const previousExamples = JSON.stringify(target.examples || []);
    sendingRequest.set(id);
    running.set(runId);
    try {
      const reply = await api(path + "/execute", "POST", {
        request: activeGraphQLRequest(target),
        runId,
        environmentId: environment(),
        recognizeMock: preferences()["send-recognize-mock"] !== "off",
      });
      if (disposed || epoch !== generation) return;
      if (resultVersions.get(id) === resultVersion) {
        results.set(cacheResponse(results(), resultRecency, id, reply, selected()));
        const formats = { ...responseFormats() };
        if (preferences()["after-send-pretty-response"] === "off")
          formats[id] = "raw";
        else delete formats[id];
        responseFormats.set(formats);
        if (
          view === responseView &&
          selected() === id &&
          pane() === "apis" &&
          !reply.error &&
          (preferences()["after-send-open-response"] === "on" ||
            preferences()["after-send-show-assertions"] === "on")
        )
          responseTab.set("实时响应");
      }
      const latest = await api(
        path +
          (workspaceDetails
            ? "?workspaceView=open&fingerprint=" +
              encodeURIComponent(p._diskFingerprint) +
              "&config=" +
              encodeURIComponent(p.configRevision)
            : ""),
      );
      if (disposed || epoch !== generation) return;
      if (latest.activityOnly) {
        const live = project();
        if (
          live &&
          live.id === latest.id &&
          live._diskFingerprint === p._diskFingerprint &&
          live.revision <= latest.revision
        )
          project.set({
            ...live,
            history: latest.history,
            revision: latest.revision,
            updatedAt: latest.updatedAt,
          });
      } else {
        recordSavedSnapshot(latest);
        if (change === revision && !dirty()) {
          project.set(latest);
          if (current()?._deferredBody) select(selected(), true);
        } else if (project()?.configRevision === latest.configRevision)
          project.set({
            ...project(),
            history: latest.history,
            revision: latest.revision,
            _diskFingerprint: latest._diskFingerprint,
          });
      }
      const draft = requests().find((r) => r.id === id);
      if (
        (oneShotSave || policy) &&
        draft &&
        resultVersions.get(id) === resultVersion &&
        !exampleDrafts.pending([draft]) &&
        !waitDrafts.pending([draft]) &&
        JSON.stringify(draft.examples || []) === previousExamples
      ) {
        const next = { ...draft, examples: JSON.parse(previousExamples) };
        try {
          if (oneShotSave) {
            const savedIndex = captureOnceResponseExample(next, reply);
            if (savedIndex >= 0) {
              updateProject({
                requests: project()!.requests.map((r: RecordData) =>
                  r.id === id ? next : r,
                ),
              });
              exampleSelections.set(id, String(savedIndex));
              say("已保存响应示例");
            }
          } else if (captureAfterSendExample(next, policy, reply))
            updateProject({
              requests: project()!.requests.map((r: RecordData) =>
                r.id === id ? next : r,
              ),
            });
        } catch (error) {
          say((error as Error).message);
        }
      }
    } catch (error) {
      if (
        !disposed &&
        epoch === generation &&
        resultVersions.get(id) === resultVersion
      )
        results.set(cacheResponse(results(), resultRecency, id,
          { error: (error as Error).message }, selected()));
    } finally {
      if (running() === runId) {
        running.set("");
        sendingRequest.set("");
      }
    }
  }
  function newRequest(folder: string, protocol = "HTTP") {
    const p = project();
    if (!p) return;
    const r: RecordData = createRequest(
      protocol === "GraphQL" ? "未命名 GraphQL 查询" : "未命名接口",
      folder,
    );
    const prefs = defaults();
    if (protocol === "GraphQL") Object.assign(r, newGraphQLEditorRequest());
    else {
      r.scriptDialect = "apipost8";
      r.useApipostScriptURL = true;
      r.method = prefs.requestMethod;
      Object.assign(r, defaultRequestBody(prefs.requestBody));
      r.responses = defaultResponseExpectations();
      const maxHops = Number(preferences()["new-http-redirect"]);
      if (Number.isInteger(maxHops) && maxHops >= 1 && maxHops <= 5)
        r.redirect = { mode: "same-origin", maxHops };
    }
    const timeout = Number(preferences()["new-http-request-timeout-ms"]);
    r.timeout =
      Number.isInteger(timeout) && timeout >= 100 && timeout <= 60000
        ? timeout
        : 10000;
    r.cookieEncoding = prefs.cookieEncoding;
    r.queryAddEqual = prefs.queryAddEqual;
    r.statusId = interfaceDefaultStatus(interfaceStatuses(p.settings))?.id || "";
    const id = r.id;
    unlistedRequests.set([...unlistedRequests(), id]);
    updateProject({ requests: [...(p.requests || []), r] });
    select(id);
  }
  function addDraft(request: RecordData, folder = "") {
    const p = project();
    if (!p) return;
    const value: RecordData = {
      ...createRequest("未命名接口", folder),
      ...request,
      id: crypto.randomUUID(),
      folder,
    };
    unlistedRequests.set([...unlistedRequests(), value.id]);
    updateProject({ requests: [...p.requests, value] });
    select(value.id);
    parameter.set(value.graphqlEditorVersion === 1 ? "graphql" : "body");
    return value.id as string;
  }
  function sentRequestTarget(record: RecordData) {
    const source = record.request || {};
    const originalId = record.requestId || record.sourceRequestId || source.id;
    const existing = requests().find((r) => r.id === originalId && !r.deletedAt);
    if (existing) return existing.id as string;
    const url = source.url || record.response?.request?.url || record.url;
    const method = source.method || record.response?.request?.method || record.method;
    if (!url || !method) throw Error("这条发送记录没有可用的请求地址");
    if (!originalId) {
      const matches = requests().filter((r) =>
        !r.deletedAt && r.url === url && r.method === method && r.name === record.name);
      if (matches.length === 1) return matches[0].id as string;
    }
    checkDraft();
    if (project()?.settings?.nativeInheritance)
      throw Error("原接口已不可用，该项目需要通过支持继承关系的导入添加接口");
    // Reopen editable request fields only. Transport headers, cookies and scripts stay in history.
    const draft: RecordData = {
      name: record.name || source.name || "未命名接口", url, method, auth: { type: "none" },
    };
    if (Array.isArray(source.headers)) {
      const omitted = /^(?:cookie|set-cookie|authorization|proxy-authorization|host|connection|transfer-encoding|content-length)$/i;
      draft.headers = copyProjectData(source.headers.filter((field: RecordData) =>
        field && typeof field.key === "string" && !omitted.test(field.key.trim())));
    }
    for (const key of ["query", "path", "form"]) {
      if (Array.isArray(source[key])) draft[key] = copyProjectData(source[key]);
    }
    if (typeof source.body === "string") {
      draft.body = source.body;
      draft.bodyType = source.bodyType || "raw";
      if (source.rawFormat) draft.rawFormat = source.rawFormat;
    }
    return addDraft(draft);
  }
  function clone(
    id = selected(),
    asDraft = false,
    activate: (id: string) => void = select,
  ) {
    checkDraft(id);
    const owner = project(),
      source = requests().find((r) => r.id === id);
    if (!source || !owner) return;
    if (source._deferredBody) {
      act(async () => {
        if (await loadBody(source)) clone(id, asDraft, activate);
      });
      return;
    }
    if (owner.settings?.nativeInheritance)
      throw Error("原生继承项目需通过支持继承关系的导入或目录粘贴添加接口");
    const copy: RecordData = {
      ...JSON.parse(JSON.stringify(source)),
      id: crypto.randomUUID(),
      name: source.name + " 副本",
      sourceOperationId: "",
    };
    delete copy.nativeMockRoute;
    batch(() => {
      if (asDraft) unlistedRequests.set([...unlistedRequests(), copy.id]);
      updateProject({ requests: [...owner.requests, copy] });
      if (defaults().activateClone) activate(copy.id);
      else tabs.set([...tabs(), copy.id]);
    });
    say("已创建接口副本");
  }
  async function changeRequestVersion(input: {
    kind: "tag" | "restore";
    requestId: string;
    lineageId: string;
    historyId: string;
    configRevision: number;
    tag?: string;
  }) {
    const owner = project();
    const id = input.requestId;
    if (!owner || selected() !== id || unlistedRequests().includes(id))
      throw Error("请先保存接口");
    if (lifecycle() || running() || saving()) throw Error("请等待当前项目操作完成");
    if (input.kind === "restore" && requestUnsaved(id))
      throw Error("请先保存当前接口的修改");
    if (configVersion(owner) !== input.configRevision)
      throw Error("项目已变化，请刷新历史记录");

    const epoch = generation;
    const path = projectPath();
    const operation = importGuard.beginSave(owner.id);
    let submitted = false;
    lifecycle.set(true);
    try {
      const disk = await api(path);
      if (
        disposed ||
        epoch !== generation ||
        selected() !== id ||
        configVersion(disk) !== input.configRevision ||
        disk._diskFingerprint !== owner._diskFingerprint ||
        (input.kind === "restore" && requestUnsaved(id))
      )
        throw Error("项目或接口已变化，请重新读取历史记录");
      submitted = true;
      const receipt = await api(path + "/definition-history", "POST", input);
      if (
        receipt.projectId !== owner.id ||
        receipt.requestId !== id ||
        receipt.lineageId !== input.lineageId ||
        receipt.historyId !== input.historyId ||
        receipt.kind !== input.kind ||
        receipt.configRevision !== input.configRevision + 1 ||
        (input.kind === "tag" && receipt.tag !== input.tag)
      )
        throw Error("接口版本操作回执不完整");
      const saved = await api(path);
      checkReceipt(saved, disk);
      if (disposed || epoch !== generation) return;
      const live = project()!;
      const restored = saved.requests.find((request: RecordData) => request.id === id && !request.deletedAt);
      if (input.kind === "restore" && (!restored || requestUnsaved(id)))
        throw Error("请重新加载项目核对恢复结果");
      recordSavedSnapshot(saved);
      const next = {
        ...live,
        ...(input.kind === "restore"
          ? { requests: live.requests.map((request: RecordData) => request.id === id ? restored : request) }
          : {}),
        revision: saved.revision,
        configRevision: saved.configRevision,
        _diskFingerprint: saved._diskFingerprint,
        updatedAt: saved.updatedAt,
        history: saved.history,
        runs: saved.runs,
      };
      if (input.kind === "restore") {
        clearResult(id);
        expireLiteralURLQueryRows(next, restored);
      }
      project.set(next);
      say(caption(input.kind === "restore" ? "已恢复接口版本" : "已更新 Tag"));
    } catch (error) {
      const failure = error as RecordData;
      if (submitted && !failure.rejectedBeforeCommit && failure.projectCommit !== owner.id)
        operation.requireReconciliation();
      throw error;
    } finally {
      lifecycle.set(false);
      operation.finish();
    }
  }
  const trashEntries = (): RecordData[] =>
    project() ? recycleBinEntries(project(), projects()) : [];
  const configVersion = (data: RecordData) =>
    data.configRevision ?? data.revision ?? 0;
  function recentActivityState() {
    return {
      dirty:
        dirty() ||
        !!Object.keys(graphqlDrafts()).length ||
        !!Object.keys(schemaInputs()).length ||
        !!Object.keys(designInputs()).length,
      busy: !!running() || lifecycle(),
      saving: saving(),
    };
  }
  async function moveRecentToTrash(
    ids: string[],
    receipt: RecordData,
    stillSelected: () => boolean,
  ) {
    const owner = project(),
      epoch = generation,
      version = change;
    if (!owner || !stillSelected()) return;
    const latest = await api(projectPath() + "/recent-saved-definitions");
    if (epoch !== generation || version !== change || !stillSelected())
      throw Error("项目或所选版本已变化，请重新读取");
    const targets = new Set(
      recentSavedTrashTargets(
        owner,
        ids,
        receipt,
        latest,
        recentActivityState(),
      ).map((r: RecordData) => r.id),
    );
    const deletedAt = new Date().toISOString();
    updateProject({
      requests: owner.requests.map((r: RecordData) =>
        targets.has(r.id) ? { ...r, deletedAt } : r,
      ),
    });
    tabs.set(tabs().filter((id) => !targets.has(id)));
    if (targets.has(selected())) selected.set(tabs()[0] || "");
    say("已移到回收站，请保存项目");
  }
  function checkReceipt(saved: RecordData, snapshot: RecordData) {
    if (
      saved?.id !== snapshot.id ||
      saved.configRevision !== configVersion(snapshot) + 1 ||
      typeof saved._diskFingerprint !== "string" ||
      !Array.isArray(saved.requests)
    )
      throw Error("项目保存回执不完整，请刷新项目核对");
  }
  function verifyDirectoryFailure(
    projectId: string,
    error: unknown,
    submitted: boolean,
    requireReconciliation: () => void,
    message = "目录操作结果未确认，请重新加载原项目核对。",
  ): never {
    const result = error as {
      projectCommit?: string;
      rejectedBeforeCommit?: boolean;
    };
    if (
      submitted &&
      result.projectCommit !== projectId &&
      !result.rejectedBeforeCommit
    ) {
      requireReconciliation();
      throw Error(
        message + " " +
          (error as Error).message,
      );
    }
    throw error;
  }
  async function commitDirectoryOperation(
    owner: RecordData,
    ready: () => boolean,
    submit: (path: string, snapshot: RecordData) => Promise<RecordData> | null,
    verify: (saved: RecordData, snapshot: RecordData) => boolean,
    adopt?: (live: RecordData, saved: RecordData) => RecordData,
  ) {
    const epoch = generation,
      version = change;
    const current = () =>
      owner === project() &&
      epoch === generation &&
      version === change &&
      !disposed &&
      (adopt !== undefined || !dirty()) &&
      ready();
    if (lifecycle() || saving() || running() || !current())
      throw Error("请先保存当前项目草稿，并等待其他操作完成");
    if (!adopt) checkDraft();
    const operation = importGuard.beginSave(owner.id),
      path = projectPath();
    let submitted = false;
    lifecycle.set(true);
    try {
      const snapshot = await api(path);
      if (
        !current() ||
        snapshot.id !== owner.id ||
        snapshot.archived ||
        configVersion(snapshot) !== configVersion(owner) ||
        snapshot._diskFingerprint !== owner._diskFingerprint
      )
        throw Error("项目已变化，请刷新后重新选择目录");
      const pending = submit(path, snapshot);
      if (!pending) {
        if (adopt) project.set(adopt(owner, snapshot));
        return snapshot;
      }
      submitted = true;
      const saved = await pending;
      checkReceipt(saved, snapshot);
      if (!current() || !verify(saved, snapshot))
        throw Error("未收到所选目录的完整回执");
      recordSavedSnapshot(saved);
      project.set(adopt ? adopt(owner, saved) : saved);
      return saved;
    } catch (error) {
      verifyDirectoryFailure(
        owner.id,
        error,
        submitted,
        operation.requireReconciliation,
      );
    } finally {
      lifecycle.set(false);
      operation.finish();
    }
  }
  function syncDirectoryTabs(
    root: string,
    destination: string | null,
    onlyUngroup = false,
  ) {
    const scope = (value: string) =>
      value === root || value.startsWith(root + "/");
    const rename = (value: string) => {
      return scope(value)
        ? destination === null
          ? ""
          : destination + value.slice(root.length)
        : value;
    };
    directoryScopeDrafts.set(
      Object.fromEntries(
        Object.entries(directoryScopeDrafts())
          .map(([path, draft]) => [
            rename(path),
            destination !== null &&
            draft.details?.parent &&
            scope(draft.details.parent)
              ? {
                  ...draft,
                  details: {
                    ...draft.details,
                    parent: rename(draft.details.parent),
                  },
                }
              : draft,
          ])
          .filter(([key]) => !!key),
      ),
    );
    const views = [...directoryLists].filter(([path]) => scope(path));
    for (const [path] of views) directoryLists.delete(path);
    for (const [path, view] of views) {
      const key = rename(path);
      if (key) directoryLists.set(key, view);
    }
    const next = folderTabs().map(rename).filter(Boolean);
    folderTabs.set([...new Set(next)]);
    if (scope(activeFolder())) {
      activeFolder.set(rename(activeFolder()) || next.at(-1) || "");
      if (!activeFolder() && pane() === "directory") pane.set("apis");
    }
    if (destination !== null || onlyUngroup) return;
    const requests = new Set(listedRequests().map((r) => r.id));
    const documents = new Set(visibleDocuments().map((d) => d.id));
    tabs.set(tabs().filter((id) => requests.has(id)));
    documentTabs.set(documentTabs().filter((id) => documents.has(id)));
    if (!requests.has(selected())) {
      const id = tabs().at(-1) || "";
      if (id) select(id, true);
      else selected.set("");
    }
    if (!documents.has(documentId())) {
      documentId.set(documentTabs().at(-1) || "");
      if (!documentId() && pane() === "docs") pane.set("apis");
    }
  }
  async function commitProjectField(
    field: string,
    scope: "project" | "settings",
    nextValue: (previous: any, snapshot: RecordData) => any,
    updateReferences?: (project: RecordData, saved?: RecordData) => RecordData,
  ) {
    const owner = project(),
      epoch = generation,
      version = change;
    if (!owner || lifecycle() || running() || saving())
      throw Error("请等待当前项目操作完成");
    const read = (p: RecordData) =>
      (scope === "settings" ? p.settings : p)?.[field];
    const patch = (
      p: RecordData,
      value: any,
      saved?: RecordData,
    ): RecordData => {
      const updated =
        scope === "project"
          ? { ...p, [field]: value }
          : { ...p, settings: { ...p.settings, [field]: value } };
      return updateReferences ? updateReferences(updated, saved) : updated;
    };
    const path = projectPath();
    lifecycle.set(true);
    try {
      const snapshot = await api(path);
      if (
        generation !== epoch ||
        change !== version ||
        snapshot.id !== owner.id ||
        configVersion(snapshot) !== configVersion(owner) ||
        snapshot._diskFingerprint !== owner._diskFingerprint
      )
        throw Error("项目已变化，请重新读取设置");
      const value = nextValue(read(snapshot), snapshot);
      const saved = await api(path, "PUT", {
        ...patch(snapshot, value),
        history: [],
        runs: [],
      });
      checkReceipt(saved, snapshot);
      if (generation !== epoch || !sameProjectData(read(saved), value))
        throw Error("项目设置的保存回执不完整，请刷新核对");
      const live = project()!;
      recordSavedSnapshot(saved);
      const adopted = sameProjectData(read(live), read(owner))
        ? patch(live, read(saved), saved)
        : live;
      project.set({
        ...adopted,
        revision: saved.revision,
        configRevision: saved.configRevision,
        _diskFingerprint: saved._diskFingerprint,
        updatedAt: saved.updatedAt,
        history: saved.history,
        runs: saved.runs,
      });
      updateProjectSummary(saved);
      say("项目设置已保存");
    } finally {
      lifecycle.set(false);
    }
  }
  function adoptPlanExecution(
    before: RecordData,
    after: RecordData,
    runId: string,
    recordId: string,
  ) {
    const live = project();
    if (!live || running() !== runId || live.id !== before.id) return;
    if (
      after?.id !== before.id ||
      typeof after._diskFingerprint !== "string" ||
      live._diskFingerprint !== before._diskFingerprint ||
      !Number.isSafeInteger(after.revision) ||
      after.revision < before.revision ||
      configVersion(after) < configVersion(before) ||
      !Array.isArray(after.runs) ||
      !after.runs.some((r: RecordData) => r.id === recordId)
    )
      throw Error("已保存的项目和执行记录不匹配");
    const managed = new Set([
      "revision",
      "configRevision",
      "_diskFingerprint",
      "updatedAt",
      "runs",
      "history",
    ]);
    const next = { ...live };
    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ])) {
      const old = JSON.stringify(before[key]),
        latest = JSON.stringify(after[key]);
      if (old === latest) continue;
      const local = JSON.stringify(live[key]);
      if (!managed.has(key) && local !== old && local !== latest)
        throw Error("项目字段「" + key + "」已有本地修改，请先核对草稿");
      if (Object.hasOwn(after, key)) next[key] = after[key];
      else delete next[key];
    }
    project.set(next);
  }
  async function saveCase(
    candidate: RecordData,
    previous: RecordData | null,
    currentForm: () => boolean,
    posted: () => void,
  ) {
    const owner = project(),
      epoch = generation,
      version = change,
      path = projectPath();
    if (
      !owner ||
      dirty() ||
      saving() ||
      running() ||
      lifecycle() ||
      !currentForm()
    )
      throw Error("项目或用例草稿已变化");
    lifecycle.set(true);
    try {
      const disk = await api(path);
      if (
        generation !== epoch ||
        change !== version ||
        disk.id !== owner.id ||
        !currentForm() ||
        configVersion(disk) !== configVersion(owner) ||
        disk._diskFingerprint !== owner._diskFingerprint ||
        !sameProjectData(
          disk.cases?.find((v: RecordData) => v.id === candidate.id) || null,
          previous,
        )
      )
        throw Error("项目或用例已更新，请重新读取");
      posted();
      const { item, project: saved } = await api(
        path + "/cases",
        "POST",
        candidate,
      );
      checkReceipt(saved, disk);
      if (
        item?.id !== candidate.id ||
        item.sourceRequestId !== candidate.sourceRequestId ||
        !sameProjectData(
          saved.cases?.find((v: RecordData) => v.id === item.id),
          item,
        )
      )
        throw Error("用例保存回执不完整");
      if (disposed || epoch !== generation) return;
      recordSavedSnapshot(saved);
      const live = project()!;
      if (change === version) project.set(saved);
      else if (sameProjectData(live.cases, disk.cases))
        project.set({
          ...live,
          cases: saved.cases,
          revision: saved.revision,
          configRevision: saved.configRevision,
          _diskFingerprint: saved._diskFingerprint,
          updatedAt: saved.updatedAt,
        });
      else throw Error("用例已有新的本地修改");
      say("用例已保存");
    } finally {
      lifecycle.set(false);
    }
  }
  async function refreshCaseRun(owner: string, receipt: RecordData) {
    const epoch = generation;
    if (project()?.id !== owner) return;
    const latest = await api(projectPath()),
      live = project();
    if (epoch !== generation || live?.id !== owner || !live) return;
    if (latest.id !== owner || !Array.isArray(latest.history))
      throw Error("请求历史回执不完整");
    recordSavedSnapshot(latest);
    if (!dirty()) {
      project.set(latest);
      return;
    }
    const next = {
      ...live,
      globalVariables: { ...live.globalVariables },
      environments: live.environments.map((entry: RecordData) => ({
        ...entry,
        variables: { ...entry.variables },
      })),
      history: latest.history,
    };
    const adoption = adoptVariableWrites(next, latest, receipt.variableWrites);
    if (
      adoption === "conflict" ||
      (adoption === "none" && configVersion(live) !== configVersion(latest))
    ) {
      project.set({ ...live, history: latest.history });
      throw Error("项目变量和本地草稿已变化，请核对后继续");
    }
    project.set({
      ...next,
      revision: latest.revision,
      configRevision: latest.configRevision,
      _diskFingerprint: latest._diskFingerprint,
      updatedAt: latest.updatedAt,
    });
  }
  async function savePlan(candidate: RecordData, before: RecordData | null) {
    const owner = project(),
      epoch = generation;
    if (!owner || lifecycle() || running() || saving())
      throw Error("请等待当前项目操作完成");
    const path = projectPath(),
      id = candidate.id;
    lifecycle.set(true);
    try {
      const disk = await api(path);
      if (
        generation !== epoch ||
        disk.id !== owner.id ||
        configVersion(disk) !== configVersion(owner) ||
        disk._diskFingerprint !== owner._diskFingerprint ||
        JSON.stringify(
          disk.plans.find((p: RecordData) => p.id === id) || null,
        ) !== JSON.stringify(before)
      ) {
        throw Error("项目或计划已更新，请先核对已保存的计划");
      }
      const receipt = await api(path + "/plans", "POST", {
        ...candidate,
        projectConfigRevision: configVersion(disk),
      });
      const {
        projectRevision,
        projectConfigRevision,
        projectFingerprint,
        ...saved
      } = receipt;
      if (
        generation !== epoch ||
        saved.id !== id ||
        !Array.isArray(saved.steps) ||
        projectConfigRevision !== configVersion(disk) + 1 ||
        !Number.isSafeInteger(projectRevision) ||
        typeof projectFingerprint !== "string"
      )
        throw Error("计划保存回执不匹配，请刷新核对");
      const live = project()!;
      const plans = live.plans || [];
      project.set({
        ...live,
        plans: plans.some((v: RecordData) => v.id === id)
          ? plans.map((v: RecordData) => (v.id === id ? saved : v))
          : [...plans, saved],
        revision: projectRevision,
        configRevision: projectConfigRevision,
        _diskFingerprint: projectFingerprint,
      });
      return saved;
    } finally {
      lifecycle.set(false);
    }
  }
  async function saveMetadata(field: "name" | "description", value: string) {
    const next = field === "name" ? value.trim() : value;
    if (field === "name" && (!next || next.length > 100))
      throw Error("项目名称须为 1 至 100 个字符");
    if (field === "description" && next.length > 2000)
      throw Error("项目描述最多 2000 个字符");
    if ((project()?.[field] || "") !== next)
      await commitProjectField(field, "project", () => next);
  }
  async function archiveProject(ready: () => boolean) {
    const owner = project(),
      epoch = generation;
    if (!owner || lifecycle() || saving() || running() || dirty() || !ready())
      throw Error("请等待当前项目操作完成");
    const path = projectPath();
    let nextId: string;
    lifecycle.set(true);
    try {
      const snapshot = await api(path);
      if (
        epoch !== generation ||
        snapshot.id !== owner.id ||
        snapshot.archived ||
        configVersion(snapshot) !== configVersion(owner) ||
        snapshot._diskFingerprint !== owner._diskFingerprint ||
        dirty() ||
        !ready()
      )
        throw Error("项目已变化，请重新确认归档");
      const saved = await api(path, "PUT", {
        ...snapshot,
        archived: true,
        history: [],
        runs: [],
      });
      checkReceipt(saved, snapshot);
      if (saved.archived !== true)
        throw Error("归档结果未确认，请刷新项目核对");
      if (epoch === generation) {
        project.set({
          ...project(),
          archived: true,
          revision: saved.revision,
          configRevision: saved.configRevision,
          _diskFingerprint: saved._diskFingerprint,
          updatedAt: saved.updatedAt,
          history: saved.history,
          runs: saved.runs,
        });
      }
      let list = await api("/projects");
      if (
        epoch !== generation ||
        !Array.isArray(list) ||
        !list.some((item) => item.id === owner.id && item.archived)
      )
        throw Error("请刷新项目列表核对归档结果");
      let next = list.find((item) => !item.archived && !item.error);
      if (!next) {
        next = await api("/projects", "POST", { name: "默认项目" });
        list = await api("/projects");
      }
      projects.set(list);
      nextId = next.id;
    } finally {
      lifecycle.set(false);
    }
    if (epoch === generation) {
      if (!ready() || dirty())
        throw Error("项目已归档，归档期间编辑的草稿仍在当前窗口");
      await choose(nextId);
      say("项目已归档");
    }
  }
  async function restoreStoredRequest(
    owner: RecordData,
    item: RecordData,
    epoch: number,
    version: number,
  ) {
    const path = projectPath();
    const snapshot = await api(path);
    if (
      generation !== epoch ||
      change !== version ||
      configVersion(snapshot) !== configVersion(owner) ||
      snapshot._diskFingerprint !== owner._diskFingerprint
    )
      throw Error("项目已有其他修改，请刷新后重新恢复");
    const row = snapshot.requests.find((r: RecordData) => r.id === item.id);
    if (!row?.deletedAt) return false;
    if (row.deletedAt !== item.deletedAt)
      throw Error("接口回收状态已变化，请刷新后核对");
    delete row.deletedAt;
    const saved = await api(path, "PUT", {
      ...snapshot,
      history: [],
      runs: [],
    });
    checkReceipt(saved, snapshot);
    const confirmed = saved.requests.find((r: RecordData) => r.id === item.id);
    const live = project();
    if (
      !live ||
      generation !== epoch ||
      !confirmed ||
      confirmed.deletedAt ||
      live.requests.find((r: RecordData) => r.id === item.id)?.deletedAt !==
        item.deletedAt
    )
      throw Error("请重新加载以核对恢复状态");
    recordSavedSnapshot(saved);
    project.set({
      ...live,
      requests: live.requests.map((r: RecordData) => {
        if (r.id !== item.id) return r;
        const updated = { ...r };
        delete updated.deletedAt;
        return updated;
      }),
      revision: saved.revision,
      configRevision: saved.configRevision,
      _diskFingerprint: saved._diskFingerprint,
      updatedAt: saved.updatedAt,
      history: saved.history,
      runs: saved.runs,
    });
    return true;
  }
  async function recycle(id: string, restore = false) {
    const owner = project(),
      item = owner?.requests?.find((r: RecordData) => r.id === id);
    if (
      !owner ||
      !item ||
      Boolean(item.deletedAt) !== restore ||
      lifecycle() ||
      running() ||
      saving()
    )
      return;
    checkDraft(id);
    const epoch = generation,
      version = change;
    const intent =
      owner.settings?.nativeInheritance && item.nativeInheritance
        ? nativeRequestLifecycleOperation(owner, id, restore)
        : null;
    const confirm = intent
      ? intent.confirmation
      : restore
        ? null
        : "确定将 " + item.name + " 移到回收站？";
    lifecycle.set(true);
    try {
      if (confirm) {
        const answer = await confirmDialog.show({
          title: restore ? "恢复接口" : "移到回收站",
          description: confirm,
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            {
              id: "ok",
              label: restore ? "恢复" : "确定",
              role: restore ? "default" : "destructive",
            },
          ],
        });
        if (answer.action !== "ok") return;
      }
      if (epoch !== generation || change !== version)
        throw Error("项目已变化，请重新确认");
      if (intent) {
        if (dirty()) {
          const answer = await confirmDialog.show({
            title: "保存当前修改",
            description: "先保存当前修改，再执行回收或恢复？",
            actions: [
              { id: "cancel", label: "取消", role: "cancel" },
              { id: "save", label: "保存并继续" },
            ],
          });
          if (
            answer.action !== "save" ||
            generation !== epoch ||
            change !== version
          )
            return;
          await save(true);
        }
        if (epoch !== generation || change !== version || dirty()) return;
        const current = project()!;
        if (
          JSON.stringify(
            nativeRequestLifecycleOperation(current, id, restore),
          ) !== JSON.stringify(intent)
        )
          throw Error("回收范围已变化，请重新确认");
        const data = await api(
          projectPath() + "/native-inheritance-edit",
          "POST",
          {
            configRevision: current.configRevision,
            operation: intent.operation,
          },
        );
        if (epoch !== generation || change !== version || data.id !== owner.id)
          throw Error("请重新加载以核对回收状态");
        recordSavedSnapshot(data);
        project.set(data);
      } else if (
        !restore ||
        !(await restoreStoredRequest(owner, item, epoch, version))
      ) {
        const updated = { ...item };
        if (restore) delete updated.deletedAt;
        else updated.deletedAt = new Date().toISOString();
        updateProject({
          requests: owner.requests.map((r: RecordData) =>
            r.id === id ? updated : r,
          ),
        });
      }
      if (!restore) {
        closeTab(id);
        if (!selected() && requests()[0]) select(requests()[0].id);
      }
      say(restore ? "已恢复接口" : "已移到回收站");
    } finally {
      lifecycle.set(false);
    }
  }
  async function restoreEntry(entry: RecordData) {
    if (entry.kind === "request") return recycle(entry.id, true);
    if (lifecycle() || running() || saving()) throw Error("请等待当前操作完成");
    const epoch = generation,
      owner = project();
    if (
      !owner ||
      !trashEntries().some((x) => x.kind === entry.kind && x.id === entry.id)
    )
      throw Error("回收站内容已变化");
    lifecycle.set(true);
    try {
      if (entry.kind === "project") {
        const path = "/projects/" + encodeURIComponent(entry.id);
        const snapshot = await api(path);
        if (!snapshot.archived) throw Error("项目已恢复，请重新加载项目列表");
        const saved = await api(path, "PUT", {
          ...snapshot,
          archived: false,
          history: [],
          runs: [],
        });
        checkReceipt(saved, snapshot);
        if (saved.archived) throw Error("项目恢复未确认");
        projects.set(await api("/projects"));
        say("项目已恢复");
        return;
      }
      if (entry.kind !== "batch") throw Error("未知回收站项目");
      const version = change;
      if (dirty()) {
        const choice = await confirmDialog.show({
          title: "保存当前修改",
          description: "先保存当前项目修改，再恢复整批资源？",
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            { id: "save", label: "保存并继续" },
          ],
        });
        if (
          choice.action !== "save" ||
          generation !== epoch ||
          change !== version
        )
          return;
        await save(true);
      }
      if (generation !== epoch || change !== version || dirty())
        throw Error("项目已变化，请重新确认恢复");
      const current = project()!,
        native = Boolean(current.settings?.nativeInheritance);
      const prior = owner.apiResourceTrash?.batches.find(
        (b: RecordData) => b.id === entry.id,
      );
      const batch = current.apiResourceTrash?.batches.find(
        (b: RecordData) => b.id === entry.id,
      );
      if (
        !batch ||
        batch.restoredAt ||
        JSON.stringify(batch) !== JSON.stringify(prior)
      )
        throw Error("回收范围已变化，请重新确认");
      const saved = await api(
        projectPath() +
          (native ? "/native-inheritance-edit" : "/api-resource-restore"),
        "POST",
        {
          configRevision: configVersion(current),
          ...(native
            ? { operation: { type: "restore-folder", batchId: entry.id } }
            : { batchId: entry.id }),
        },
      );
      checkReceipt(saved, current);
      const restored = native
        ? saved.settings?.nativeInheritance?.folderLifecycle?.records.some(
            (r: RecordData) => r.batchId === entry.id && r.state === "restored",
          )
        : saved.apiResourceTrash?.batches.some(
            (b: RecordData) => b.id === entry.id && b.restoredAt,
          );
      if (!restored || generation !== epoch || change !== version)
        throw Error("请重新加载以核对批次恢复结果");
      recordSavedSnapshot(saved);
      project.set(saved);
      say("已恢复到 APIs");
    } finally {
      lifecycle.set(false);
    }
  }
  async function purgeEntries(entries: RecordData[]) {
    if (
      !entries.length ||
      entries.some((e) => e.kind !== "request" && e.kind !== "batch")
    )
      throw Error("请选择可彻底删除的回收资源");
    if (lifecycle() || saving() || running()) throw Error("请等待当前操作完成");
    const owner = project()!,
      epoch = generation,
      version = change;
    const targets = entries.map(({ kind, id }) => ({ kind, id }));
    if (
      !targets.every((t) =>
        trashEntries().some((e) => e.kind === t.kind && e.id === t.id),
      )
    )
      throw Error("回收站内容已变化");
    lifecycle.set(true);
    try {
      const saved = await api(projectPath() + "/api-resource-purge", "POST", {
        configRevision: configVersion(owner),
        fingerprint: owner._diskFingerprint,
        targets,
      });
      checkReceipt(saved, owner);
      const remaining = new Set(saved.requests.map((r: RecordData) => r.id));
      if (
        generation !== epoch ||
        change !== version ||
        (owner.apiResourceTrash &&
          !Array.isArray(saved.apiResourceTrash?.batches)) ||
        targets.some((t) =>
          t.kind === "batch"
            ? saved.apiResourceTrash?.batches.some(
                (b: RecordData) => b.id === t.id,
              )
            : remaining.has(t.id),
        )
      )
        throw Error("删除结果待核对，请重新加载项目");
      const next: RecordData = {
        ...owner,
        requests: owner.requests.filter(
          (r: RecordData) => !r.deletedAt || remaining.has(r.id),
        ),
        revision: saved.revision,
        configRevision: saved.configRevision,
        _diskFingerprint: saved._diskFingerprint,
        updatedAt: saved.updatedAt,
        history: saved.history,
        runs: saved.runs,
      };
      for (const key of ["apiResourceTrash", "requestDefinitionHistory"])
        if (saved[key]) next[key] = saved[key];
      if (owner.settings?.nativeInheritance) {
        const graph = owner.settings.nativeInheritance,
          updated = saved.settings.nativeInheritance;
        const folders = new Set(
          updated.folders.map((f: RecordData) => f.sourceId),
        );
        next.settings = {
          ...owner.settings,
          nativeInheritance: {
            ...graph,
            folders: graph.folders.filter((f: RecordData) =>
              folders.has(f.sourceId),
            ),
            bindings: graph.bindings.filter((b: RecordData) =>
              remaining.has(b.requestId),
            ),
            folderLifecycle: updated.folderLifecycle,
          },
        };
      }
      recordSavedSnapshot(saved);
      project.set(next);
      say("已彻底删除所选资源");
    } finally {
      lifecycle.set(false);
    }
  }
  async function importText(text: string, folder: string, owns = () => true) {
    const value = text.trim(),
      target = project(),
      epoch = generation;
    if (!target || !value || !owns()) return false;
    if (/^curl(?:\s|$)/i.test(value)) {
      const draft = await api(projectPath() + "/curl-draft", "POST", {
        document: value,
      });
      if (epoch !== generation || target !== project() || !owns())
        return false;
      addDraft(draft, folder);
      return true;
    }
    if (/^https?:\/\//i.test(value)) {
      addDraft({ url: value }, folder);
      return true;
    }
    const formatHint = caption("请输入 cURL、HTTP URL 或单个接口的 JSON");
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      throw Error(formatHint);
    }
    if (typeof parsed?.url !== "string") throw Error(formatHint);
    addDraft(parsed, folder);
    return true;
  }
  async function refresh() {
    const id = project()?.id,
      epoch = generation,
      edit = change;
    if (!id || dirty()) return;
    const next = await api(projectPath());
    if (!disposed && generation === epoch && change === edit && !dirty()) {
      acceptSavedProject(next);
    }
  }
  function requestUnsaved(id: string): boolean {
    if (unlistedRequests().includes(id)) return true;
    const req = requestById(id);
    if (!req) return false;
    if (
      graphqlDrafts()[id] ||
      schemaInputs()[id] ||
      Object.keys(designInputs()[id] || {}).length ||
      (exampleRevision() > 0 && exampleDrafts.pending([req])) ||
      (waitRevision() > 0 && waitDrafts.pending([req])) ||
      (id === selected() && provisionalQueryChanged())
    )
      return true;
    const baseline = savedRequest(id);
    if (!baseline) return true;
    return !sameProjectData(req, baseline);
  }
  function documentUnsaved(id: string): boolean {
    if (unlistedDocuments().includes(id)) return true;
    const doc = documentById(id);
    if (!doc) return false;
    const baseline = savedSnapshots().documents.get(id);
    if (!baseline) return true;
    return !sameProjectData(doc, baseline);
  }
  async function generateBody() {
    const draft = current(),
      epoch = generation,
      version = change,
      page = pane(),
      activeMode = mode();
    if (
      !draft ||
      draft.bodyType === "binary" ||
      draft.graphqlEditorVersion === 1
    )
      return;
    checkDraft(draft.id);
    const data = await api(projectPath() + "/sample", "POST", {
      schema: draft.schema ?? {},
    });
    if (
      generation !== epoch ||
      current() !== draft ||
      change !== version ||
      pane() !== page ||
      mode() !== activeMode
    )
      throw Error("接口、项目或草稿已变化，请重新生成正文");
    checkDraft(draft.id);
    edit({ bodyType: "json", body: JSON.stringify(data.sample, null, 2) });
  }
  function act(fn: () => unknown) {
    try {
      Promise.resolve(fn()).catch((e: Error) => say(e.message));
    } catch (e) {
      say((e as Error).message);
    }
  }
  void start();
  return {
    importGuard,
    workspaceDetails:()=>workspaceDetails,
    importVersion: () => [generation, change],
    project,
    projects,
    selected,
    tabs,
    editorView,
    directoryLists,
    projectInterfacesOpen,
    openProjectInterfaces,
    closeProjectInterfaces,
    directoryScopeDrafts,
    editDirectoryScope,
    clearDirectoryScope,
    savingDirectoryScopes,
    folderTabs,
    activeFolder,
    openFolder,
    newFolder,
    closeFolder,
    pane,
    parameter,
    responseTab,
    responseFormats,
    mode,
    dirty,
    saving,
    running,
    sendingCurrent: () => !!sendingRequest() && sendingRequest() === selected(),
    environment,
    current,
    requests,
    requestById,
    activeResult,
    clearResult,
    localGraphQLSchemas,
    theme,
    notice, saveCountdown, undoLastSave, dismissNotice,
    problem,
    starting,
    version,
    updateStatus, latestVersion, checkUpdates,
    serviceInstance,
    preferences,
    defaults,
    prefer,
    say,
    act,
    setTheme,
    choose,
    acceptSavedProject,
    select,
    closeTab, discardTabChanges, reconcileDiscard,
    updateProject,
    edit,
    save,
    saveTab,
    saveCurrentRequest,
    saveRequestDraft,
    send,
    useMock,
    checkDraft,
    caseSession,
    caseRun,
    cancelRun,
    saveCase,
    refreshCaseRun,
    loadOptions,
    loadDrafts,
    loadRun,
    newRequest,
    sentRequestTarget,
    listedRequests,
    unlistedRequests,
    requestUnsaved,
    documentUnsaved,
    api,
    projectPath,
    projectDirectory,
    openLocation,
    saveMetadata,
    commitProjectField,
    changeRequestVersion,
    commitDirectoryOperation,
    saveStagedProject,
    syncDirectoryTabs,
    savePlan,
    adoptPlanExecution,
    archiveProject,
    localOrigin,
    recentActivityState,
    moveRecentToTrash,
    desktop,
    start,
    generateBody,
    refresh,
    importText,
    mcp,
    mcpUnavailable,
    mcpToggling,
    publishMcp,
    toggleMcp,
    clone,
    recycle,
    restoreEntry,
    trashEntries,
    purgeEntries,
    lifecycle,
    graphqlDrafts,
    pendingGraphql,
    schemaInputs,
    designInputs,
    pendingDesign,
    descriptionViews,
    designParameter,
    queryOptions,
    provisionalQueryChanged,
    unsentSections,
    responseEncodings,
    exampleSelections,
    exampleDrafts,
    waitDrafts,
    waitRevision,
    waitInputChanged,
    scriptViews,
    editExampleBody,
    retractExampleBody,
    inactiveAuth,
    designResponseViews,
    replacePair,
    settingsSection,
    linkedPath,
    editURL,
    pendingSchema,
    shareEditor,
    modelState,
    dictionaryCaptures,
    rememberParameter,
    documentId,
    documentById,
    documentTabs,
    documentViews,
    unlistedDocuments,
    visibleDocuments,
    openDocument,
    closeDocument,
    editDocument,
    newDocument,
    chooseEnvironment,
    origin: () => origin,
  };
}
export type Workspace = ReturnType<typeof createWorkspace>;
