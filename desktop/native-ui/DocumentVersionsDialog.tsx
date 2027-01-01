import { createListFilters, ListFilters } from "./ListFilters";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, Scroll, signal, View } from "nsh";
import { CodeEditor } from "./CodeEditor";
import { Button, iconSize, Field, Label, caption, colors, row } from "./controls";
import { ShareWindow } from "./ShareWindow";
import { EmptyState, TextDiff } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

function formatTimestamp(iso?: string) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function sourceLabel(source: string) {
  if (source === "manual") return "手动快照";
  if (source === "restore") return "恢复快照";
  return "保存记录";
}

export function DocumentVersionsDialog(p: {
  w: Workspace;
  doc: RecordData;
  close: () => void;
}) {
  const w = p.w;
  const owner = w.project()!.id;
  const docId = p.doc.id;
  const route = w.projectPath() + "/document-versions";

  const versions = signal<RecordData[]>([]);
  const selectedId = signal("");
  const detail = signal<RecordData | null>(null);
  const loading = signal(false);
  const loadingDetail = signal(false);
  const busy = signal(false);
  const error = signal("");
  const tagInput = signal("");
  const noteInput = signal("");
  const initTagInput = signal("");
  const tags = signal<string[]>([]);
  const filters = createListFilters([
    { key: "tag", label: "标签", options: () => tags().map((name) => [name, name]) },
    { key: "source", label: "版本来源", options: ["save", "manual", "restore"].map((id) => [id, sourceLabel(id)]) },
  ], undefined, () => void loadList());
  const diffMode = signal(false);

  let live = true;
  let listSeq = 0;
  let detailSeq = 0;
  cleanup(() => {
    live = false;
    listSeq++;
    detailSeq++;
  });

  const owns = () => live && w.project()?.id === owner;

  async function loadDetail(versionId: string) {
    if (!owns() || !versionId) {
      detail.set(null);
      return;
    }
    const seq = ++detailSeq;
    loadingDetail.set(true);
    try {
      const qs = new URLSearchParams({
        documentId: docId,
        versionId,
      }).toString();
      const data = await w.api(route + "/version?" + qs);
      if (seq === detailSeq && owns() && selectedId() === versionId) {
        detail.set(data?.version || null);
      }
    } catch (e) {
      if (seq === detailSeq && owns()) error.set((e as Error).message);
    } finally {
      if (seq === detailSeq && live) loadingDetail.set(false);
    }
  }

  async function loadList(preferId?: string) {
    if (!owns()) return;
    const seq = ++listSeq;
    loading.set(true);
    error.set("");
    try {
      const params = new URLSearchParams({ documentId: docId });
      for (const { field, operator, options } of filters.filters()) {
        const key = operator !== "exclude" ? field : field === "tag" ? "excludeTag" : "excludeSource";
        for (const value of options) params.append(key, value);
      }
      const data = await w.api(route + "?" + params.toString());
      if (seq !== listSeq || !owns()) return;
      const list = Array.isArray(data?.versions) ? data.versions : [];
      tags.set(data.availableTags ?? [...new Set<string>(list.flatMap((v: RecordData) =>
        (v.tags ?? []).map((tag: RecordData) => tag.name)))]);
      versions.set(list);
      const targetId =
        preferId && list.some((v: RecordData) => v.id === preferId)
          ? preferId
          : list.some((v: RecordData) => v.id === selectedId())
            ? selectedId()
            : list[0]?.id || "";
      selectedId.set(targetId);
      if (targetId) void loadDetail(targetId);
      else detail.set(null);
    } catch (e) {
      if (seq === listSeq && owns()) error.set((e as Error).message);
    } finally {
      if (seq === listSeq && live) loading.set(false);
    }
  }

  void loadList();

  async function createSnapshot() {
    if (!owns() || busy()) return;
    const current = w.documentById(docId) || p.doc;
    busy.set(true);
    error.set("");
    try {
      const created = await w.api(route, "POST", {
        operation: "snapshot",
        documentId: docId,
        title: String(current.title ?? ""),
        content: String(current.content ?? ""),
        note: noteInput().trim(),
        tag: initTagInput().trim(),
      });
      if (!owns()) return;
      noteInput.set("");
      initTagInput.set("");
      await loadList(created?.version?.id);
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    } finally {
      if (live) busy.set(false);
    }
  }

  async function addTag() {
    const versionId = selectedId();
    const tag = tagInput().trim();
    if (!owns() || busy() || !versionId) return;
    if (!tag) {
      error.set("请输入标签名称");
      return;
    }
    busy.set(true);
    error.set("");
    try {
      await w.api(route, "POST", {
        operation: "add-tag",
        documentId: docId,
        versionId,
        tag,
      });
      if (!owns()) return;
      tagInput.set("");
      await loadList(versionId);
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    } finally {
      if (live) busy.set(false);
    }
  }

  async function removeTag(tagId: string) {
    const versionId = selectedId();
    if (!owns() || busy() || !versionId) return;
    busy.set(true);
    error.set("");
    try {
      await w.api(route, "POST", {
        operation: "remove-tag",
        documentId: docId,
        versionId,
        tagId,
      });
      if (!owns()) return;
      await loadList(versionId);
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    } finally {
      if (live) busy.set(false);
    }
  }

  let dismiss: () => void;
  function restoreSelected() {
    const current = w.documentById(docId);
    const chosen = detail();
    if (!current || !chosen) return;
    w.editDocument(current, {
      title: chosen.title,
      content: chosen.content,
    });
    w.say(`已恢复到 v${chosen.version}，请保存项目以持久化`);
    dismiss();
  }

  return (
    <ShareWindow
      title={caption(`文档历史版本 · ${p.doc.title || "未命名文档"}`)}
      width={880}
      height={580}
      framed
      action={caption("关闭")}
      close={p.close}
      bindDismiss={(close) => { dismiss = close; }}
      submit="close"
      locked={busy()}
    >
      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
        <Field
          id="doc-version-note-input"
          label={caption("版本备注")}
          placeholder={caption("可选备注")}
          value={noteInput()}
          change={noteInput.set}
          style={{ flex: 1, minWidth: 120 }}
        />
        <Field
          id="doc-version-init-tag-input"
          label={caption("初始标签")}
          placeholder={caption("可选标签，如 v1.0")}
          value={initTagInput()}
          change={initTagInput.set}
          style={{ width: 150 }}
        />
        <Button
          id="doc-version-snapshot"
          label={caption("保存版本快照")}
          primary
          disabled={busy()}
          onPress={() => void createSnapshot()}
        />
        <ListFilters id="doc-version-filters" state={filters} count={versions().length} />
        <Button
          id="doc-version-refresh"
          label={caption(loading() ? "读取中…" : "刷新")}
          outline
          disabled={loading() || busy()}
          onPress={() => void loadList()}
        />
      </View>

      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>

      <View
        style={{
          flex: 1,
          minHeight: 350,
          flexDirection: "row",
          gap: 10,
          minWidth: 0,
        }}
      >
        <Scroll
          testID="doc-version-list"
          style={{
            width: 280,
            flexShrink: 0,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().panel,
          }}
        >
          <View style={{ padding: 6, gap: 6 }}>
            <Label size={12} color={colors().muted}>
              {caption(`共 ${versions().length} 个版本`)}
            </Label>
            <If when={!versions().length && !loading()}>
              {() => (
                <Label size={12} color={colors().muted} wrap>
                  {caption("暂无历史版本；保存项目或点击「保存版本快照」后将记录版本。")}
                </Label>
              )}
            </If>
            <Each of={versions()} key={(v) => v.id}>
              {(item) => {
                const active = () => selectedId() === item().id;
                return (
                  <Button
                    id={"doc-version-v" + item().version}
                    outline={!active()}
                    selected={active()}
                    style={{
                      height: undefined,
                      paddingVertical: 8,
                      paddingHorizontal: 8,
                      alignItems: "flex-start",
                      flexDirection: "column",
                      gap: 4,
                      borderColor: active() ? colors().blue : colors().line,
                      backgroundColor: active()
                        ? colors().hover
                        : colors().surface,
                    }}
                    onPress={() => {
                      selectedId.set(item().id);
                      void loadDetail(item().id);
                    }}
                  >
                    <View
                      style={{
                        ...row,
                        width: "100%",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <Label bold size={12}>
                        {`v${item().version}`}
                      </Label>
                      <Label size={11} color={colors().muted}>
                        {caption(sourceLabel(item().source))}
                      </Label>
                    </View>
                    <Label wrap size={12}>
                      {item().title || "未命名文档"}
                    </Label>
                    <If when={!!item().note}>
                      {() => (
                        <Label wrap size={11} color={colors().secondary}>
                          {item().note}
                        </Label>
                      )}
                    </If>
                    <If when={(item().tags || []).length > 0}>
                      {() => (
                        <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
                          <Each
                            of={(item().tags || []) as RecordData[]}
                            key={(t) => t.id}
                          >
                            {(tag) => (
                              <Label
                                size={11}
                                color={colors().blue}
                                style={{
                                  paddingHorizontal: 5,
                                  paddingVertical: 1,
                                  borderRadius: cornerRadius,
                                  backgroundColor: colors().blue + "18",
                                }}
                              >
                                {tag().name}
                              </Label>
                            )}
                          </Each>
                        </View>
                      )}
                    </If>
                    <Label size={11} tabular color={colors().muted}>
                      {formatTimestamp(item().createdAt)}
                    </Label>
                  </Button>
                );
              }}
            </Each>
          </View>
        </Scroll>

        <View
          testID="doc-version-detail"
          style={{
            flex: 1,
            minWidth: 0,
            gap: 8,
            padding: 10,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().surface,
          }}
        >
          <If
            when={detail()}
            else={
              <EmptyState
                compact
                icon="version-history"
                title={loadingDetail() ? "正在读取版本正文…" : "选择左侧历史版本"}
                description={
                  loadingDetail()
                    ? undefined
                    : "选择左侧任意历史快照以查看正文、对比差异或管理标签"
                }
                style={{ flex: 1 }}
              />
            }
          >
            {() => {
              const current = () => detail()!;
              return (
                <>
                  <View
                    style={{
                      ...row,
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
                      <Label bold size={14} wrap>
                        {`v${current().version} · ${current().title || "未命名文档"}`}
                      </Label>
                      <Label size={11} tabular color={colors().muted}>
                        {`${sourceLabel(current().source)} · ${formatTimestamp(current().createdAt)}`}
                      </Label>
                    </View>
                    <View style={{ ...row, gap: 6 }}>
                      <Button
                        id="doc-version-diff-toggle"
                        label={caption(diffMode() ? "查看正文" : "对比当前")}
                        outline
                        selected={diffMode()}
                        size={12}
                        onPress={() => diffMode.set(!diffMode())}
                      />
                      <Button
                        id="doc-version-restore"
                        label={caption("恢复到编辑器")}
                        outline
                        size={12}
                        disabled={busy()}
                        onPress={restoreSelected}
                      />
                    </View>
                  </View>

                  <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                    <Label size={12} color={colors().secondary}>
                      {caption("标签：")}
                    </Label>
                    <If when={!(current().tags || []).length}>
                      {() => (
                        <Label size={12} color={colors().muted}>
                          {caption("暂无标签")}
                        </Label>
                      )}
                    </If>
                    <Each
                      of={(current().tags || []) as RecordData[]}
                      key={(t) => t.id}
                    >
                      {(tag) => (
                        <View
                          style={{
                            ...row,
                            gap: 2,
                            maxWidth: "100%",
                            paddingLeft: 6,
                            paddingRight: 2,
                            paddingVertical: 2,
                            borderRadius: cornerRadius,
                            backgroundColor: colors().blue + "18",
                          }}
                        >
                          <Label size={12} color={colors().blue} style={{ minWidth: 0, flexShrink: 1 }}>
                            {tag().name}
                          </Label>
                          <Button
                            id={"doc-version-remove-tag-" + tag().name}
                            title={`移除标签 ${tag().name}`}
                            icon="close"
                            color={colors().blue}
                            size={iconSize.mark}
                            disabled={busy()}
                            style={{
                              width: 20,
                              height: 20,
                              paddingHorizontal: 0,
                              backgroundColor: "transparent",
                            }}
                            onPress={() => void removeTag(tag().id)}
                          />
                        </View>
                      )}
                    </Each>
                  </View>

                  <View style={{ ...row, gap: 6 }}>
                    <Field
                      id="doc-version-tag-input"
                      label={caption("新标签名称")}
                      placeholder={caption("输入标签名，如 release-1.0")}
                      value={tagInput()}
                      change={tagInput.set}
                      style={{ flex: 1 }}
                    />
                    <Button
                      id="doc-version-tag-add"
                      label={caption("添加标签")}
                      outline
                      disabled={busy() || !tagInput().trim()}
                      onPress={() => void addTag()}
                    />
                  </View>

                  <If
                    when={diffMode()}
                    else={
                      <CodeEditor
                        testID="doc-version-content"
                        accessibilityLabel={caption("版本正文")}
                        value={String(current().content ?? "")}
                        language="markdown"
                        readOnly
                        softWrap
                        style={{
                          flex: 1,
                          minHeight: 180,
                          borderWidth: 1,
                          borderColor: colors().line,
                          borderRadius: cornerRadius,
                        }}
                      />
                    }
                  >
                    {() => (
                      <TextDiff
                        id="doc-version-diff"
                        oldValue={String(current().content ?? "")}
                        newValue={String((w.documentById(docId) || p.doc)?.content ?? "")}
                        language="markdown"
                        layout="unified"
                        style={{ flex: 1, minHeight: 180 }}
                      />
                    )}
                  </If>
                </>
              );
            }}
          </If>
        </View>
      </View>
    </ShareWindow>
  );
}
