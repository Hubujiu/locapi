import { createListFilters, ListFilters } from "./ListFilters";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import {
  Overlay,
  View,
  cleanup,
  signal,
  windowSize,
  type Bounds,
  type PressEvent,
  type ViewRef,
} from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { Callout, EmptyState } from "./primitives";
import { SegmentedTabs } from "./SegmentedTabs";
import {
  Button,
  Check,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import {
  groupRecentHistory,
  matchesRecentHistoryName,
} from "../../src/shared/recent-history-model.js";
import { validateSavedVersionSummary } from "../../src/shared/recent-saved-versions.js";
import { activeFolderPaths } from "../../src/shared/folder-tree.js";
import { recentSavedTrashAvailable } from "../../src/shared/recent-saved-trash.js";
import {
  filterProtocolHistory,
  protocolRecordId,
  protocolStatus,
  storedProtocolRecord,
} from "../../src/shared/protocol-history-model.js";
import { RecentPreview, type Preview, type RecentExportState } from "./RecentPreview";
import { RecentListSkeleton } from "./Skeleton";
import { SpringStage } from "./Motion";
import { SearchField } from "./primitives";
import { openSavedShare } from "./share-data";
import { recycleRecentFolders, type RecentFolders } from "./recent-folders";
import type { RecordData, Workspace } from "./workspace";

const protocolNames: Record<string, string> = {
  grpc: "gRPC",
  tcp: "TCP",
  sse: "SSE",
  socketio: "Socket.IO",
  websocket: "WebSocket",
};
const protocolStates: Record<string, string> = {
  passed: "通过",
  completed: "已完成",
  failed: "未通过",
  partial: "部分完成",
  cancelled: "已取消",
};
const protocolName = (value: string) =>
  Object.hasOwn(protocolNames, value) ? protocolNames[value] : caption(value);
const protocolState = (value: string) =>
  caption(Object.hasOwn(protocolStates, value) ? protocolStates[value] : value);

export function Recent(p: {
  w: Workspace;
  folders: RecentFolders;
  frame: Bounds | null;
  protocolBusy?: () => boolean;
  openDebug: (id: string) => void;
}) {
  const w = p.w,
    owner = w.project()!.id,
    base = w.projectPath();
  const tab = signal<"saved" | "sent">("saved"),
    query = signal(""),
    status = signal(""),
    busy = signal(false),
    showSkeleton = signal(false);
  const saved = signal<RecordData | null>(null),
    sent = signal<RecordData[]>(w.project()!.history || []),
    protocols = signal<RecordData[]>(w.project()!.protocolRuns || []);
  const selection = signal<string[]>([]),
    sentRevision = signal<number | undefined>(undefined),
    deleting = signal(false),
    activeSavedId = signal<string | null>(null),
    folded = signal<string[]>([]),
    expanded = signal(false);
  const search = signal("");
  const protocolFilters = createListFilters([
    { key: "type", label: "协议", value: (r) => r.type || "未知协议", display: protocolName },
    { key: "status", label: "记录状态", value: (r) => String(protocolStatus(r)), display: protocolState },
  ], protocols);
  const httpFilters = createListFilters([
    { key: "method", label: "请求方法", value: (r) => r.method || r.request?.method || "—" },
    { key: "status", label: "状态码", value: (r) => String(r.response?.status || "ERROR") },
  ], sent, () => selection.set([]));
  const savedRows = (): RecordData[] => [
    ...(saved()?.rows || []).map((e: RecordData) => ({
      ...e, id: e.requestId, createdAt: e.currentCreatedAt,
    })),
    ...(saved()?.folders || []).map((e: RecordData) => ({
      ...e, id: "folder:" + e.path, createdAt: e.currentCreatedAt,
    })),
  ];
  const savedFilters = createListFilters([
    { key: "method", label: "请求方法" },
    { key: "version", label: "版本号" },
    { key: "kind", label: "类型", value: (row) => row.path ? "目录" : "接口", display: caption },
  ], savedRows, () => {
    selection.set([]);
    activeSavedId.set(null);
  });
  const currentFilters = () => tab() === "sent" ? httpFilters : savedFilters;
  const preview = signal<Preview | null>(null);
  const exportState = signal<RecentExportState>();
  let generation = 0,
    previewTicket = 0,
    mounted = true,
    skeletonTimer: ReturnType<typeof setTimeout> | undefined,
    opener: any;
  const clearSkeletonTimer = () => {
    if (skeletonTimer !== undefined) {
      clearTimeout(skeletonTimer);
      skeletonTimer = undefined;
    }
  };
  cleanup(() => {
    mounted = false;
    generation++;
    previewTicket++;
    clearSkeletonTimer();
  });
  const active = () =>
    mounted && w.project()?.id === owner && w.pane() === "recent";
  const small = () => windowSize().width <= 680;
  const wide = () => windowSize().width >= 1360;
  const toolbar = { ...row, flexWrap: "wrap", gap: 8 } as const;
  const panel = () => ({ id: owner, protocolRuns: protocols() });
  const canSelect = () => tab() === "sent" ?
    !!sentRevision() && !deleting() && !w.saving() && !w.lifecycle() :
    !!saved() &&
    !p.protocolBusy?.() &&
    recentSavedTrashAvailable(w.project(), saved(), w.recentActivityState());
  const rows = () =>
    tab() === "saved"
      ? savedRows()
      : sent();
  const groups = () =>
    groupRecentHistory(
      rows().filter((e: RecordData) =>
        matchesRecentHistoryName(e.name, query()) && currentFilters().matches(e),
      ),
      new Date(),
      true,
    ) as {
      label: string;
      rows: { record: RecordData; time: { label: string } | null }[];
    }[];
  const matching = () =>
    filterProtocolHistory(panel(), { query: search() })
      .map((i: number) => protocols()[i])
      .filter(protocolFilters.matches) as RecordData[];

  async function load() {
    const current = ++generation,
      mode = tab();
    const hasCachedData = mode === "sent"
      ? !w.project()?.historyPending || sentRevision() !== undefined
      : saved() !== null;
    clearSkeletonTimer();
    status.set("");
    busy.set(!hasCachedData);
    showSkeleton.set(false);
    if (!hasCachedData) {
      skeletonTimer = setTimeout(() => {
        if (active() && current === generation && busy()) {
          showSkeleton.set(true);
        }
      }, 45);
    }
    selection.set([]);
    sentRevision.set(undefined);
    activeSavedId.set(null);
    folded.set([]);
    try {
      if (mode === "saved") {
        const data = validateSavedVersionSummary(
          await w.api(base + "/recent-saved-definitions"),
          owner,
        );
        if (active() && current === generation) saved.set(data);
      } else {
        const data = await w.api(
          base + (w.workspaceDetails?.() ? "?workspaceView=recent" : ""),
        );
        if (data.id !== owner || !Array.isArray(data.history))
          throw Error("当前项目记录无效");
        if (active() && current === generation) {
          sent.set(data.history);
          sentRevision.set(data.revision);
          protocols.set(data.protocolRuns || []);
        }
      }
    } catch (e) {
      if (active() && current === generation) {
        status.set((e as Error).message);
        if (mode === "saved") saved.set(null);
      }
    } finally {
      clearSkeletonTimer();
      if (active() && current === generation) {
        busy.set(false);
        showSkeleton.set(false);
      }
    }
  }
  function select(mode: "sent" | "saved") {
    if (mode === tab()) return;
    ++previewTicket;
    preview.set(null);
    exportState.set(undefined);
    tab.set(mode);
    query.set("");
    expanded.set(false);
    search.set("");
    protocolFilters.clearFilters();
    httpFilters.clearFilters();
    savedFilters.clearFilters();
    void load();
  }
  void load();
  function closePreview(reason: "dismiss" | "outside") {
    ++previewTicket;
    preview.set(null);
    exportState.set(undefined);
    if (reason === "outside") {
      activeSavedId.set(null);
      return;
    }
    const previous = opener;
    setTimeout(() => {
      if (active() && !preview()) previous?.focus();
    }, 0);
  }
  async function recordDetail(row: RecordData) {
    if (row._recordRevision === undefined) return row;
    const data = await w.api(
      base +
        "?workspaceView=record&id=" +
        encodeURIComponent(row.id) +
        "&revision=" +
        encodeURIComponent(row._recordRevision) +
        "&key=" +
        encodeURIComponent(row._recordKey || ""),
    );
    if (data.record?.id !== row.id) throw Error("发送记录已变化，请刷新");
    return data.record;
  }
  async function openRow(
    record: RecordData,
    kind: Preview["kind"],
    trigger: any,
  ) {
    opener = trigger;
    const ticket = ++previewTicket;
    exportState.set(undefined);
    if (kind === "protocol") {
      const data = storedProtocolRecord(
        panel(),
        owner,
        protocolRecordId(record),
      );
      if (data) preview.set({ ticket, kind, data });
    } else if (kind === "sent") {
      if (record._recordRevision === undefined)
        preview.set({ ticket, kind, data: record });
      else {
        preview.set({ ticket, kind });
        try {
          const data = await recordDetail(record);
          if (active() && ticket === previewTicket)
            preview.set({ ticket, kind, data });
        } catch (e) {
          if (active() && ticket === previewTicket)
            preview.set({ ticket, kind, error: (e as Error).message });
        }
      }
    } else {
      const receipt = saved();
      activeSavedId.set(record.requestId);
      preview.set({ ticket, kind });
      try {
        const data = await w.api(
          base +
            "/definition-history/version?requestId=" +
            encodeURIComponent(record.requestId) +
            "&historyId=current",
        );
        if (!active() || ticket !== previewTicket) return;
        if (
          data.projectId !== owner ||
          data.configRevision !== receipt?.configRevision ||
          data.requestId !== record.requestId ||
          data.version !== record.version ||
          data.createdAt !== record.currentCreatedAt ||
          data.definition?.id !== record.requestId ||
          data.definition.deletedAt
        )
          throw Error("已保存版本已变化，请重新读取。");
        preview.set({ ticket, kind, data });
      } catch (e) {
        if (active() && ticket === previewTicket)
          preview.set({ ticket, kind, error: (e as Error).message });
      }
    }
  }
  async function exportRecord() {
    const item = preview(),
      data = item?.data,
      ticket = previewTicket;
    if (!item || !data || item.kind === "saved" || exportState()?.busy) return;
    const isCurrent = () => active() && ticket === previewTicket;
    exportState.set({ busy: true });
    try {
      if (item.kind === "protocol") {
        const answer = await confirmDialog.show({
          title: "导出协议记录",
          description: "文件包含当前预览的完整消息正文和原始记录。",
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            { id: "export", label: "确认导出" },
          ],
        });
        if (answer.action !== "export" || !isCurrent()) return;
        const records = await w.api(base + "/protocol-runs");
        const latest = storedProtocolRecord(
          { id: owner, protocolRuns: records },
          owner,
          protocolRecordId(data),
        );
        if (JSON.stringify(latest) !== JSON.stringify(data))
          throw Error("记录已变化，请重新预览后导出");
      }
      if (!isCurrent()) return;
      if (!w.desktop?.saveFile) throw Error("桌面保存服务不可用");
      exportState.set({ busy: true, message: "正在选择导出位置…" });
      const saved = await w.desktop.saveFile(
        item.kind === "sent" ? "request-history.json" : "protocol-record.json",
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      if (saved && isCurrent()) exportState.set({ message: "记录已导出" });
    } catch (e) {
      if (isCurrent()) exportState.set({ error: true, message: (e as Error).message });
    } finally {
      if (isCurrent() && exportState()?.busy) exportState.set(undefined);
    }
  }
  function requestFor(record: RecordData) {
    const definition = w.requests().find((r) => r.id === record.requestId);
    if (!definition) throw Error(caption("此接口已不可用，请重新读取最近保存"));
    return definition;
  }
  function folderFor(record: RecordData) {
    const project = w.project();
    if (!project || !activeFolderPaths(project).has(record.path) ||
      (project.configRevision ?? project.revision) !== saved()?.configRevision)
      throw Error(caption("此目录已不可用，请重新读取最近保存"));
    return record.path;
  }
  async function share(record: RecordData, restore: () => void) {
    const definition = record.path ? null : requestFor(record);
    const sequence = generation;
    await openSavedShare(
      w,
      !definition ? "folder" : definition.graphqlEditorVersion === 1 ? "graphql" : "http",
      definition ? definition.id : folderFor(record),
      () => active() && tab() === "saved" && sequence === generation,
      () => {
        if (!active() || tab() !== "saved" || sequence !== generation) return;
        restore();
        const project = w.project();
        if (
          saved()?.configRevision !==
          (project?.configRevision ?? project?.revision)
        )
          void load();
      },
      true,
    );
  }
  async function openSent(record: RecordData) {
    const epoch = generation;
    if (record._recordRevision !== undefined)
      record = await recordDetail(record);
    if (!active() || tab() !== "sent" || epoch !== generation) return;
    const target = w.sentRequestTarget(record);
    if (target) p.openDebug(target);
  }
  async function deleteSent(ids: string[]) {
    if (!ids.length || !canSelect() || tab() !== "sent") return;
    const ticket = generation, revision = sentRevision();
    const answer = await confirmDialog.show({
      title: caption("删除发送记录"),
      description: caption("将永久删除选中的 {count} 条发送记录，已保存的接口不受影响。")
        .replace("{count}", String(ids.length)),
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (answer.action !== "delete" || !active() || generation !== ticket ||
        !canSelect() || sentRevision() !== revision) return;
    deleting.set(true);
    try {
      const receipt = await w.api(base + "/sent-history", "DELETE", { ids, revision, confirm: true });
      if (receipt?.projectId !== owner || !Array.isArray(receipt.deleted) ||
          ids.length !== receipt.deleted.length || !ids.every((id) => receipt.deleted.includes(id)))
        throw Error("发送记录已变化，请刷新后重新选择");
      const live = w.project();
      if (live && live.id === owner && live.revision === revision) {
        w.project.set({ ...live, revision: receipt.revision, updatedAt: receipt.updatedAt,
          _diskFingerprint: receipt._diskFingerprint,
          history: (live.history || []).filter((row: RecordData) => !ids.includes(row.id)) });
      }
      if (active() && ticket === generation) {
        if (live && live.id === owner && live.revision !== revision && live.revision !== receipt.revision) {
          await load();
          return;
        }
        sent.set(sent().filter((row) => !ids.includes(row.id)));
        sentRevision.set(receipt.revision);
        selection.set(selection().filter((id) => !ids.includes(id)));
      }
    } catch (e) {
      if (active() && ticket === generation) await load();
      throw e;
    } finally {
      deleting.set(false);
    }
  }
  async function move(id?: string) {
    if (tab() === "sent") return deleteSent(id ? [id] : selection());
    const selected = selection(),
      ids = id ? [id] : selected,
      receipt = saved(),
      sequence = generation;
    if (!ids.length || !receipt || !canSelect()) return;
    const folders = (receipt.folders || []).filter((folder: RecordData) =>
      ids.includes("folder:" + folder.path),
    );
    const answer = await confirmDialog.show({
      title: folders.length
        ? caption("将选中的 {count} 项移到回收站？").replace("{count}", String(ids.length))
        : "将所选 " + ids.length + " 个接口移到回收站？",
      description: folders.length
        ? caption("目录和其中的资源将一并移到回收站，确认后立即生效。")
        : "修改将保留在项目草稿中，保存项目后生效。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "move", label: "移到回收站", role: "destructive" },
      ],
    });
    if (answer.action !== "move") return;
    if (folders.length) {
      if (!canSelect()) return;
      await recycleRecentFolders(w, p.folders, receipt, ids, folders, () =>
        active() && generation === sequence && saved() === receipt &&
        (id !== undefined || selection() === selected),
      );
      if (active() && generation === sequence) await load();
      return;
    }
    await w.moveRecentToTrash(
      ids,
      receipt,
      () =>
        active() &&
        generation === sequence &&
        (id
          ? receipt.rows.some((r: RecordData) => r.requestId === id)
          : selection() === selected) &&
        canSelect(),
    );
    selection.set([]);
  }
  function searchName(v: string) {
    query.set(v);
    selection.set([]);
    activeSavedId.set(null);
  }
  return (
    <View
      style={{ gap: wide() ? 15 : 16, minHeight: Math.max(0, windowSize().height - 102) }}
    >
      <View style={{ ...toolbar, justifyContent: "space-between" }}>
        <SegmentedTabs
          id="recent-tabs"
          compact={wide()}
          label="最近活动"
          items={[
            { key: "saved", label: "最近保存", id: "recent-saved-tab" },
            { key: "sent", label: "历史发送记录", id: "recent-sent-tab" },
          ]}
          selected={tab()}
          onSelect={(next) => select(next as "saved" | "sent")}
        />
        <View style={{ ...toolbar, flexShrink: 1 }}>
          <If when={tab() === "sent"} else={
            <ListFilters id="recent-saved-filters" state={savedFilters}
              count={groups().reduce((n, group) => n + group.rows.length, 0)} />
          }>
            {() => <ListFilters id="recent-http-filters" state={httpFilters}
              count={groups().reduce((n, group) => n + group.rows.length, 0)} />}
          </If>
          <SearchField
            id="recent-search"
            containerId="recent-search-box"
            label="按名称筛选"
            placeholder="请输入名称"
            value={query()}
            change={searchName}
            style={{
              width: small() ? Math.min(310, windowSize().width - 82) : 310,
              borderColor: colors().edge,
              backgroundColor: colors().bg,
            }}
          />
        </View>
      </View>
      <SpringStage
        stageKey={tab}
        axis="x"
        distance={10}
        direction={() => (tab() === "sent" ? 1 : -1)}
        style={{ gap: wide() ? 24 : 16, flexGrow: 1 }}
      >
        <If when={showSkeleton() && !status()}>
          {() => <RecentListSkeleton />}
        </If>
        <If when={status()}>
          {() => (
            <Callout
              tone="danger"
              message={status()}
              action={<Button label={caption("重新读取")} outline onPress={() => void load()} />}
            />
          )}
        </If>
        <If when={tab() === "saved" && saved()?.untracked}>
          {() => (
            <Label wrap color={colors().muted} size={12}>
              有 {saved()!.untracked} 个接口暂无保存版本
            </Label>
          )}
        </If>
        <If when={selection().length}>
          {() => (
            <View style={toolbar}>
              <Label>已选 {selection().length} 项</Label>
              <Button
                label="批量删除"
                color={colors().red}
                disabled={!canSelect()}
                onPress={() => w.act(() => move())}
              />
              <Button label="取消选择" onPress={() => selection.set([])} />
            </View>
          )}
        </If>
        <If when={tab() === "sent" && protocols().length}>
          {() => (
            <View style={{ gap: 8 }}>
              <Button
                id="recent-protocol-toggle"
                label={caption("已保存协议记录")}
                icon={expanded() ? "chevron-down" : "chevron-right"}
                expanded={expanded()}
                style={{ alignSelf: "flex-start" }}
                onPress={() => expanded.set(!expanded())}
              />
              <If when={expanded()}>
                {() => (
                  <View style={{ gap: 8 }}>
                    <View style={toolbar}>
                      <ListFilters id="recent-protocol-filters" state={protocolFilters} count={matching().length} />
                      <Field
                        label="原始记录关键词"
                        placeholder="搜索原始记录"
                        maxLength={200}
                        value={search()}
                        change={search.set}
                        style={{ flex: 1, minWidth: 110 }}
                      />
                      <Button
                        label="清除筛选"
                        onPress={() => {
                          search.set("");
                          protocolFilters.clearFilters();
                        }}
                      />
                    </View>
                    <Label size={12} color={colors().muted}>
                      显示 {matching().length} / {protocols().length}{" "}
                      条已加载记录
                    </Label>
                    <Each of={matching()}>
                      {(r) => {
                        let trigger: any;
                        const id = () => protocolRecordId(r());
                        const status = () => String(protocolStatus(r()));
                        const statusColor = () => {
                          switch (status()) {
                            case "passed":
                            case "completed":
                              return colors().green;
                            case "failed":
                              return colors().red;
                            case "partial":
                              return colors().amberInk;
                            default:
                              return colors().muted;
                          }
                        };
                        return (
                          <View
                            style={{
                              ...toolbar,
                              borderBottomWidth: 1,
                              borderColor: colors().line,
                              minHeight: 48,
                              paddingVertical: 6,
                            }}
                          >
                            <View style={{ flex: 1, minWidth: 140, gap: 3 }}>
                              <View style={{ ...row, gap: 7, flexWrap: "wrap" }}>
                                <Label
                                  bold
                                  wrap
                                  style={{ flexShrink: 1, minWidth: 0 }}
                                >
                                  {r().definition?.name ||
                                    protocolName(r().type || "未知协议")}
                                </Label>
                                <Label
                                  size={11}
                                  color={statusColor()}
                                  style={{
                                    paddingHorizontal: 6,
                                    paddingVertical: 2,
                                    borderRadius: cornerRadius,
                                    backgroundColor: colors().panel,
                                  }}
                                >
                                  {protocolState(status())}
                                </Label>
                              </View>
                              <Label wrap color={colors().muted} size={12}>
                                {protocolName(r().type || "未知协议")} · {r().createdAt}
                              </Label>
                            </View>
                            <Button
                              title={"查看完整记录 " + id()}
                              label="查看完整记录"
                              disabled={
                                !storedProtocolRecord(panel(), owner, id())
                              }
                              bind={(v) => {
                                trigger = v;
                              }}
                              onPress={() =>
                                void openRow(r(), "protocol", trigger)
                              }
                            />
                          </View>
                        );
                      }}
                    </Each>
                    <If when={!matching().length}>
                      {() => (
                        <Label color={colors().muted}>
                          暂无符合筛选的已保存协议记录
                        </Label>
                      )}
                    </If>
                  </View>
                )}
              </If>
            </View>
          )}
        </If>
        <If when={!showSkeleton()}>
          {() => (
            <Each of={groups()} key={(g) => g.label}>
              {(g) => (
                <View>
                  <Button
                    id={"recent-group-" + g().label}
                    label={caption(g().label)}
                    icon={
                      folded().includes(g().label) && !query()
                        ? "chevron-right"
                        : "chevron-down"
                    }
                    style={{
                      justifyContent: "flex-start",
                      height: 36,
                      marginBottom: folded().includes(g().label) && !query() ? 0 : 12,
                      paddingHorizontal: 14,
                      backgroundColor: colors().panel,
                    }}
                    onPress={() => {
                      activeSavedId.set(null);
                      folded.set(
                        folded().includes(g().label)
                          ? folded().filter((x) => x !== g().label)
                          : [...folded(), g().label],
                      );
                    }}
                  />
                  <If when={query() || !folded().includes(g().label)}>
                    {() => (
                      <Each of={g().rows} key={(r) => r.record.id}>
                        {(h) => {
                          let trigger: ViewRef | undefined;
                          let rowView: ViewRef | undefined;
                          let shareButton: ViewRef | undefined;
                          const hovering = signal(false);
                          const record = () => h().record;
                          const selected = () =>
                            selection().includes(record().id);
                          const isSaved = () => tab() === "saved";
                          const isFolder = () => isSaved() && Boolean(record().path);
                          const current = () =>
                            isSaved() && activeSavedId() === record().id;
                          const name = () =>
                            record().name || caption("未命名接口");
                          const actionStyle = (enabled = true) => ({
                            width: 28,
                            height: 28,
                            paddingHorizontal: 0,
                            opacity: hovering() ? (enabled ? 1 : 0.48) : 0,
                          });
                          function openPreview() {
                            hovering.set(false);
                            if (isFolder()) {
                              w.act(() => p.folders.open(folderFor(record())));
                              return;
                            }
                            void openRow(record(), tab(), trigger);
                          }
                          function useAction(
                            event: PressEvent,
                            action: () => void,
                          ) {
                            if (!hovering() && event.clickCount !== 0) {
                              openPreview();
                              return;
                            }
                            hovering.set(false);
                            action();
                          }
                          const method = () =>
                            record().method || record().request?.method || "—";
                          const ink = () => httpMethodColor(method());
                          return (
                            <View
                              ref={(view) => {
                                rowView = view;
                              }}
                              testID={
                                (isSaved() ? "recent-saved-row-" : "recent-sent-row-") + record().id
                              }
                              onMouseEnter={() => hovering.set(true)}
                              onMouseLeave={() => hovering.set(false)}
                              onMouseMove={() => {
                                if (!preview() && !hovering())
                                  hovering.set(true);
                              }}
                              onPress={isSaved() ? openPreview : undefined}
                              accessible={false}
                              focusable={false}
                              style={{
                                ...row,
                                flexWrap: small() ? "wrap" : "nowrap",
                                minHeight: 60,
                                paddingHorizontal: small() ? 4 : 16,
                                paddingVertical: 7,
                                gap: 12,
                                borderRadius: cornerRadius,
                                backgroundColor:
                                  selected() || current()
                                    ? colors().soft
                                    : hovering()
                                      ? colors().subtle
                                      : colors().bg,
                                borderBottomWidth: 1,
                                borderColor: colors().line,
                                cursor: isSaved() ? "pointer" : undefined,
                              }}
                            >
                              <If when={current() && !preview()}>
                                {() => (
                                  <Overlay
                                    anchor={rowView}
                                    accessible={false}
                                    style={{
                                      width: 0,
                                      height: 0,
                                      pointerEvents: "none",
                                    }}
                                    onPressOutside={() => {
                                      if (current() && !preview())
                                        activeSavedId.set(null);
                                    }}
                                  />
                                )}
                              </If>
                              <View
                                style={{
                                  ...row,
                                  width: small() ? "100%" : "46%",
                                  minWidth: 0,
                                  gap: wide() ? 12 : 10,
                                }}
                              >
                                <If when={tab() === "sent" || canSelect()}>
                                  {() => (
                                    <Check
                                      label={caption("选择") + " " + name()}
                                      checked={selected()}
                                      disabled={!canSelect()}
                                      size={16}
                                      onChange={(checked) =>
                                        selection.set(
                                          checked
                                            ? [...selection(), record().id]
                                            : selection().filter(
                                                (id) => id !== record().id,
                                              ),
                                        )
                                      }
                                      style={{
                                        width: 16,
                                        height: 28,
                                        justifyContent: "center",
                                      }}
                                    />
                                  )}
                                </If>
                                <Button
                                  title={caption(isFolder() ? "打开目录" : "预览") + " " + name()}
                                  pointerHighlight={false}
                                  bind={(v) => {
                                    trigger = v;
                                  }}
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    height: 36,
                                    justifyContent: "flex-start",
                                    paddingHorizontal: 0,
                                    gap: wide() ? 12 : 10,
                                  }}
                                  onPress={openPreview}
                                >
                                  <Glyph
                                    name={
                                      isFolder() ? "folder" : isSaved()
                                        ? "protocol-http"
                                        : "recent-sent"
                                    }
                                    variant="solid-tint"
                                    color={colors().blue}
                                    size={wide() && isSaved() ? 34 : 24}
                                  />
                                  <Label
                                    size={11}
                                    bold={!isSaved()}
                                    color={
                                      isSaved() ? colors().secondary : ink()
                                    }
                                    style={
                                      isSaved()
                                        ? {
                                            backgroundColor: colors().panel,
                                            paddingHorizontal: 6,
                                            paddingVertical: 2,
                                            borderRadius: cornerRadius,
                                          }
                                        : { minWidth: 35 }
                                    }
                                  >
                                    {isFolder() ? caption("目录") : isSaved() ? caption("接口") : method()}
                                  </Label>
                                  <Label
                                    bold
                                    style={{ flexShrink: 1, minWidth: 0 }}
                                  >
                                    {name()}
                                  </Label>
                                </Button>
                              </View>
                              <If
                                when={isSaved()}
                                else={
                                  <>
                                    <View style={{ ...row, flex: 1, minWidth: 96, gap: 7 }}>
                                      <Glyph name="user-circle" variant="solid-tint" size={16} color={colors().secondary} />
                                      <Label wrap size={12} color={colors().muted} style={{ flex: 1 }}>
                                        {"local " + caption("最后发送于") + " " + (h().time?.label || caption("未记录时间"))}
                                      </Label>
                                    </View>
                                    <Label
                                      size={12}
                                      color={
                                        record().response?.status &&
                                        record().response.status < 400
                                          ? colors().green
                                          : colors().red
                                      }
                                    >
                                      {record().response?.status || "ERROR"}
                                    </Label>
                                    <View style={{ ...row, gap: 2 }}>
                                      <Button id={"recent-sent-debug-" + record().id}
                                        title={caption("打开调试") + " " + name()} icon="generate-code"
                                        revealOnKeyboardFocus style={actionStyle()}
                                        onPress={(event) => useAction(event, () => w.act(() => openSent(record())))} />
                                      <Button id={"recent-sent-delete-" + record().id}
                                        title={caption("删除") + " " + name()} icon="delete" color={colors().red}
                                        disabled={!canSelect()} revealOnKeyboardFocus style={actionStyle(canSelect())}
                                        onPress={(event) => useAction(event, () => w.act(() => move(record().id)))} />
                                    </View>
                                  </>
                                }
                              >
                                {() => (
                                  <>
                                    <View
                                      style={{
                                        ...row,
                                        flex: 1,
                                        minWidth: 0,
                                        gap: 7,
                                      }}
                                    >
                                      <Glyph
                                        name="user-circle"
                                        variant="solid-tint"
                                        size={16}
                                        color={colors().secondary}
                                      />
                                      <Label
                                        wrap
                                        size={12}
                                        color={colors().muted}
                                        style={{ flex: 1 }}
                                      >
                                        {"local " +
                                          caption("最后更新于") +
                                          " " +
                                          (h().time?.label ||
                                            caption("未记录时间"))}
                                      </Label>
                                    </View>
                                    <View
                                      style={{
                                        ...row,
                                        gap: 2,
                                        borderLeftWidth: 1,
                                        borderColor: hovering()
                                          ? colors().line
                                          : "transparent",
                                        paddingLeft: 6,
                                        pointerEvents: "box-none",
                                      }}
                                    >
                                      <Button
                                        id={"recent-saved-debug-" + record().id}
                                        title={caption(isFolder() ? "打开目录" : "调试") + " " + name()}
                                        icon={isFolder() ? "folder-open" : "generate-code"}
                                        revealOnKeyboardFocus
                                        style={actionStyle()}
                                        onPress={(event) =>
                                          useAction(event, () =>
                                            w.act(() =>
                                              isFolder()
                                                ? p.folders.open(folderFor(record()))
                                                : p.openDebug(requestFor(record()).id),
                                            ),
                                          )
                                        }
                                      />
                                      <Button
                                        id={"recent-saved-share-" + record().id}
                                        bind={(v) => (shareButton = v)}
                                        title={caption("分享") + " " + name()}
                                        icon="share"
                                        revealOnKeyboardFocus
                                        style={actionStyle()}
                                        onPress={(event) =>
                                          useAction(event, () =>
                                            w.act(() =>
                                              share(record(), () =>
                                                (event.clickCount === 0
                                                  ? shareButton
                                                  : trigger
                                                )?.focus(),
                                              ),
                                            ),
                                          )
                                        }
                                      />
                                      <Button
                                        id={"recent-saved-trash-" + record().id}
                                        title={caption("删除") + " " + name()}
                                        icon="delete"
                                        color={colors().red}
                                        disabled={!canSelect()}
                                        revealOnKeyboardFocus
                                        style={actionStyle(canSelect())}
                                        onPress={(event) =>
                                          useAction(event, () =>
                                            w.act(() => move(record().id)),
                                          )
                                        }
                                      />
                                    </View>
                                  </>
                                )}
                              </If>
                            </View>
                          );
                        }}
                      </Each>
                    )}
                  </If>
                </View>
              )}
            </Each>
          )}
        </If>
        <If
          when={
            !busy() &&
            !status() &&
            !groups().length &&
            !(tab() === "sent" && protocols().length && !query() && !currentFilters().active())
          }
        >
          {() => (
            <EmptyState
              icon={query() ? "search" : tab() === "sent" ? "send" : "nav-recent"}
              iconSize={32}
              iconColor={colors().link}
              description={query() || currentFilters().active() ? undefined : tab() === "sent" ? "发送请求后，可在这里查看发送记录。" : "保存接口后，可在这里查看最近的版本。"}
              title={
                currentFilters().active() ? "无匹配结果" : query()
                  ? tab() === "saved"
                    ? "暂无符合名称的已保存版本"
                    : "暂无符合名称的发送记录"
                  : "暂无数据"
              }
              titleColor={colors().muted}
              style={{ minHeight: 130, flexGrow: 1 }}
            />
          )}
        </If>
      </SpringStage>
      <Each
        of={preview() && p.frame ? [preview()!] : []}
        key={(item) => item.ticket}
      >
        {(item) => (
          <RecentPreview
            w={w}
            frame={p.frame!}
            preview={item()}
            close={closePreview}
            exportState={exportState()}
            exportRecord={() => void exportRecord()}
          />
        )}
      </Each>
    </View>
  );
}
