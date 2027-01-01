import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { reduceAppMotion } from "./Motion";
import { cleanup, computed, effect, Scroll, signal, View, type ScrollRef, type ViewRef } from "nsh";
import {
  directoryPage,
  directoryRows,
  filterDirectoryRows,
} from "../../src/shared/directory-list-model.js";
import {
  Check,
  Button,
  Glyph,
  Label,
  MenuChoice,
  StatusDot,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { PagePagination, SearchField } from "./primitives";
import {
  DirectoryColumnsMenu,
  DirectoryFiltersMenu,
  directoryFolderCaption,
} from "./DirectoryListMenus";
import type { DirectoryListState } from "./directory-list-state";
import { DirectoryBatchMetadata } from "./DirectoryBatchMetadata";
import { ScopedExport } from "./ScopedExport";
import { openDirectoryShare } from "./share-data";
import {
  DirectoryStructureDialog,
  type DirectoryResourceControls,
} from "./DirectoryStructureDialog";
import {
  directoryStructureActions,
  type DirectoryStructureAction,
} from "./directory-structure";
import {
  directoryMetadataActions,
  type DirectoryMetadataAction,
  type DirectorySelection,
} from "./directory-batch";
import type { RecordData, Workspace } from "./workspace";

type DirectoryAction =
  | DirectoryMetadataAction
  | DirectoryStructureAction
  | "export";
type DirectoryActionIntent = {
  action: DirectoryAction;
  owner: RecordData;
  items: DirectorySelection[];
};
const batchOptions: [DirectoryAction, { title: string; icon: string }][] = [
  ["trash", directoryStructureActions.trash],
  ["status", directoryMetadataActions.status],
  ["tag-add", directoryMetadataActions["tag-add"]],
  ["tag-remove", directoryMetadataActions["tag-remove"]],
  ["export", { title: "导出选中接口", icon: "batch-export" }],
  ["move", directoryStructureActions.move],
];

const widths: Record<string, number> = {
  name: 125,
  method: 97,
  url: 172,
  folder: 121,
  creator: 97,
  createdAt: 97,
  editor: 101,
  updatedAt: 97,
  status: 97,
  tags: 98,
};
const zero = "—";
const cellText = (record: RecordData, key: string) => {
  if (key === "folder")
    return directoryFolderCaption(record.folderLabel);
  if (key === "tags") return record.tags.join("、") || zero;
  return record[key] || zero;
};

function DirectoryPathCell(p: { url?: string; width: number; id: string }) {
  let anchor: ViewRef | undefined;
  const clipped = signal<string>();
  const showFull = () => !!p.url && clipped() === p.url;
  return (
    <View
      testID={"directory-path-" + p.id}
      role="group"
      focusable={showFull()}
      accessibilityLabel={p.url ? caption("接口路径") + " " + p.url : undefined}
      ref={(v) => { anchor = v; }}
      tooltip={showFull() ? <TooltipBubble anchor={() => anchor} text={p.url!} /> : undefined}
      style={{ ...row, width: p.width, minWidth: 0, height: 42, paddingHorizontal: 10 }}
      focusVisibleStyle={{ outlineColor: colors().blue, outlineWidth: 2, outlineOffset: -2 }}
    >
      <Label
        size={13}
        style={{ minWidth: 0, flex: 1 }}
        onTextLayout={({ lines }) => {
          clipped.set(p.url && (lines.length !== 1 || lines[0].text !== p.url) ? p.url : undefined);
        }}
      >
        {p.url || zero}
      </Label>
    </View>
  );
}

export function DirectoryList(p: {
  w: Workspace;
  path: string | null;
  state: DirectoryListState;
  controls: DirectoryResourceControls;
  openResource: (row: RecordData) => void;
}) {
  const { w, state } = p;
  const projectWide = p.path === null;
  const listActive = () => projectWide
    ? w.pane() === "interfaces"
    : w.pane() === "directory" && w.activeFolder() === p.path;
  const viewport = signal(0),
    refreshing = signal(false),
    sharing = signal(false);
  const batch = signal<DirectoryActionIntent | null>(null);
  let batchTrigger: any, refreshButton: any, shareButton: any, searchField: any;
  let rowsScroll: ScrollRef | undefined;
  const records = computed(() => {
    const owner = w.project()!;
    return directoryRows(p.path, {
      ...owner,
      requests: w.listedRequests(),
      documents: w.visibleDocuments(),
    }) as RecordData[];
  });
  const ordered = computed(
    () =>
      filterDirectoryRows(
        records(),
        state.search(),
        state.filters(),
        state.sort(),
      ) as RecordData[],
  );
  const page = computed(
    () =>
      directoryPage(ordered(), state.page(), state.size()) as {
        rows: RecordData[];
        page: number;
        lastPage: number;
      },
  );
  const shown = computed(() =>
    state.columns().filter(([key]) => !state.hidden().has(key)),
  );
  const selected = computed(() =>
    records().filter((record) => state.selected().has(record.rowKey)),
  );
  const tagsUnavailable = () => selected().some((record) => record.kind === "document");
  const hasRows = () => page().rows.length > 0;
  const rowHeight = () => page().rows.length * 42;
  const hasFilters = () => state.filters().some(({ options }) => options.size > 0);
  const hasSearch = () => !!state.search().trim();
  const keys = () => page().rows.map((record) => record.rowKey);
  const selectedOnPage = () =>
    keys().filter((key) => state.selected().has(key)).length;
  const all = () => keys().length > 0 && selectedOnPage() === keys().length;
  const gridWidth = () =>
    Math.max(
      viewport(),
      38 + shown().reduce((total, [key]) => total + widths[key], 0),
    );
  const cellWidth = (key: string) =>
    widths[key] +
    (key === "name"
      ? Math.max(
          0,
          viewport() -
            38 -
            shown().reduce((total, [id]) => total + widths[id], 0),
        )
      : 0);
  const dismissSelection = () =>
    state.chooseRows(
      selected().map((record) => record.rowKey),
      false,
    );
  async function shareSelected() {
    const owner = w.project()?.id;
    if (
      !owner ||
      sharing() ||
      batch() ||
      w.shareEditor() ||
      w.saving() ||
      w.lifecycle()
    )
      return;
    const items = selected() as DirectorySelection[];
    const inDirectory = () => w.project()?.id === owner && listActive();
    const ready = () =>
      inDirectory() &&
      selected().length === items.length &&
      items.every((item) => state.selected().has(item.rowKey));
    sharing.set(true);
    try {
      await openDirectoryShare(w, items, ready, () => {
        requestAnimationFrame(() => {
          if (inDirectory() && !w.shareEditor() && !batch())
            (selected().length ? shareButton : refreshButton)?.focus();
        });
      });
    } finally {
      sharing.set(false);
    }
  }
  function openBatch(action: DirectoryAction, opener: any) {
    const owner = w.project();
    const items = selected() as DirectorySelection[];
    if (!owner || !items.length || batch() || w.saving() || w.lifecycle())
      return;
    if ((action === "tag-add" || action === "tag-remove") && tagsUnavailable())
      return;
    if (action === "export" && (w.dirty() || w.running())) {
      w.say(caption("请先保存项目草稿，再导出选中的定义"));
      return;
    }
    batchTrigger = opener;
    batch.set({ action, owner, items });
  }
  function closeBatch(intent: DirectoryActionIntent) {
    if (batch() !== intent) return;
    const opener = batchTrigger;
    batch.set(null);
    requestAnimationFrame(() => {
      if (
        !batch() &&
        w.project()?.id === intent.owner.id &&
        listActive()
      )
        (selected().length ? opener : refreshButton)?.focus();
    });
  }
  effect(() => {
    const present = new Set(records().map((record) => record.rowKey));
    const previous = state.selected();
    const remaining = [...previous].filter((key) => present.has(key));
    if (remaining.length !== previous.size)
      state.selected.set(new Set(remaining));
    if (state.page() !== page().page) state.page.set(page().page);
  });
  effect(() => {
    void page();
    if (projectWide) rowsScroll?.scrollTo({ y: 0, animated: false });
  });
  async function refresh() {
    if (refreshing() || w.saving() || w.lifecycle()) return;
    if (w.dirty()) throw Error("请先保存当前项目草稿，再刷新接口列表");
    const owner = w.project()?.id;
    refreshing.set(true);
    try {
      await w.refresh();
      if (w.project()?.id === owner && listActive())
        w.say("已刷新接口列表");
    } finally {
      refreshing.set(false);
    }
  }
  function open(record: RecordData) {
    if (!records().some(({ rowKey }) => rowKey === record.rowKey)) return;
    p.openResource(record);
  }
  const hoveredRow = signal("");
  const pressedSort = signal("");
  let releaseSort: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(releaseSort));
  function sortBy(key: string) {
    if (!reduceAppMotion()) {
      clearTimeout(releaseSort);
      pressedSort.set(key);
      releaseSort = setTimeout(() => pressedSort.set(""), 100);
    }
    const current = state.sort();
    state.sort.set(current?.key === key
      ? current.direction === 1 ? { key, direction: -1 } : null
      : { key, direction: 1 });
    state.page.set(1);
  }
  function sortDirection(key: string) {
    const current = state.sort();
    return current?.key === key ? current.direction : 0;
  }
  return (
    <View
      testID="directory-list"
      role="group"
      accessibilityLabel={caption(projectWide ? "全部接口" : "目录接口列表")}
      style={{ gap: 12, minWidth: 0, ...(projectWide && { flex: 1, minHeight: 0 }) }}
    >
      <View style={{ ...row, gap: 8, flexWrap: "wrap", minHeight: 37, flexShrink: 0 }}>
        <SearchField
          id="directory-search"
          label="搜索接口名称或 URL"
          placeholder="搜索接口名称/URL"
          height={37}
          iconSize={15}
          bind={(ref) => (searchField = ref)}
          value={state.search()}
          change={(query) => {
            state.search.set(query);
            state.page.set(1);
          }}
          style={{
            width: 210,
            flexGrow: 1,
            maxWidth: projectWide ? "100%" : 275,
            flexShrink: 1,
            backgroundColor: colors().bg,
          }}
        />
        <DirectoryFiltersMenu
          rows={records()}
          settings={w.project()?.settings}
          resultCount={ordered().length}
          items={state.filters()}
          update={state.updateFilter}
          add={state.addFilter}
          remove={state.removeFilter}
          clear={state.clearFilters}
        />
        <View
          testID="directory-actions-toolbar"
          style={{
            ...row,
            gap: 3,
            flexWrap: "wrap",
            justifyContent: "flex-end",
            maxWidth: viewport() ? viewport() + 2 : "100%",
            minWidth: 0,
            marginLeft: "auto",
          }}
        >
          <If when={selected().length}>
            {() => (
              <Button
                id="directory-batch-share"
                title={caption("分享选中接口")}
                icon="share"
                size={15}
                disabled={sharing() || w.saving() || w.lifecycle()}
                bind={(v) => (shareButton = v)}
                onPress={() => w.act(shareSelected)}
                style={{ width: 31, height: 33, paddingHorizontal: 0 }}
              />
            )}
          </If>
          <Button
            id="directory-refresh"
            title={caption("刷新接口列表")}
            icon="restart"
            size={15}
            disabled={refreshing() || (p.path !== null && !!w.directoryScopeDrafts()[p.path]?.creating)}
            bind={(v) => (refreshButton = v)}
            onPress={() => w.act(refresh)}
            style={{ width: 31, height: 33, paddingHorizontal: 0 }}
          />
          <If when={selected().length}>
            {() => (
              <>
                <Button
                  id="directory-clear-selection"
                  title={caption("取消选择")}
                  style={{ paddingHorizontal: 6, height: 33 }}
                  onPress={dismissSelection}
                >
                  <Label color={colors().muted}>
                    {caption("已选")} {selected().length}
                  </Label>
                </Button>
                <Each of={batchOptions} key={(option) => option[0]}>
                  {(option) => {
                    let opener: any;
                    const needsTags = option()[0] === "tag-add" || option()[0] === "tag-remove";
                    return (
                      <Button
                        id={"directory-batch-" + option()[0]}
                        title={caption(option()[1].title)}
                        icon={option()[1].icon}
                        size={15}
                        disabled={w.saving() || w.lifecycle() || (needsTags && tagsUnavailable())}
                        bind={(v) => (opener = v)}
                        style={{ width: 31, height: 33, paddingHorizontal: 0 }}
                        onPress={() => openBatch(option()[0], opener)}
                      />
                    );
                  }}
                </Each>
              </>
            )}
          </If>
          <DirectoryColumnsMenu
          columns={state.columns()}
            hidden={state.hidden()}
            change={state.showColumn}
          move={state.moveColumn}
          />
        </View>
      </View>
      <If when={batch()}>
        {() => {
          const intent = batch()!,
            { action } = intent;
          const dialog = {
            w,
            current: () =>
              batch() === intent &&
              w.project() === intent.owner &&
              listActive() &&
              intent.items.every((record) =>
                state.selected().has(record.rowKey),
              ),
            applied: () =>
              state.chooseRows(
                intent.items.map((record) => record.rowKey),
                false,
              ),
            close: () => closeBatch(intent),
          };
          if (action === "export") {
            const only = intent.items.length === 1 ? intent.items[0] : undefined;
            const clipboardKind =
              only?.kind === "http" && only.graphqlEditorVersion === 1
                ? "graphql"
                : only?.kind === "grpc" || only?.kind === "socketio"
                  ? only.kind
                  : undefined;
            return (
              <ScopedExport
                w={w}
                owner={intent.owner}
                ready={() =>
                  dialog.current() &&
                  selected().length === intent.items.length &&
                  !w.dirty() &&
                  !w.running() &&
                  !w.lifecycle() &&
                  !w.saving()
                }
                close={dialog.close}
                directory={{
                  clipboard: only && clipboardKind
                    ? { id: only.id, name: only.name, kind: clipboardKind }
                    : undefined,
                  selected: intent.items.map(({ id, kind, name }) => ({
                    id,
                    kind:
                      kind === "http"
                        ? "api"
                        : kind === "grpc" || kind === "socketio"
                          ? kind
                          : kind === "document"
                            ? "document"
                            : "protocol",
                    name,
                  })),
                }}
              />
            );
          }
          return action === "move" || action === "trash" ? (
            <DirectoryStructureDialog
              {...dialog}
              intent={{ ...intent, action }}
              controls={p.controls}
            />
          ) : (
            <DirectoryBatchMetadata
              {...dialog}
              intent={{ ...intent, action }}
            />
          );
        }}
      </If>
      <View
        testID="directory-grid"
        onLayout={(event) => viewport.set(event.bounds.size.width - 2)}
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
          minWidth: 0,
          ...(projectWide && hasRows() && { flex: 1, minHeight: 0, maxHeight: 46 + rowHeight() }),
        }}
      >
        <Scroll
          horizontal
          testID="directory-grid-scroll"
          focusable
          role="group"
          accessibilityLabel={caption("接口表格")}
          style={{
            minWidth: 0,
            ...(hasRows()
              ? projectWide ? { flex: 1, minHeight: 0 } : { height: 37 + rowHeight() }
              : { height: 43 }),
          }}
          focusVisibleStyle={{
            outlineColor: colors().blue,
            outlineWidth: 2,
            outlineOffset: -2,
          }}
        >
          <View style={{ width: gridWidth(), minWidth: 0, height: projectWide ? "100%" : undefined }}>
            <View
              style={{
                ...row,
                height: 37,
                flexShrink: 0,
                backgroundColor: colors().subtle,
                borderBottomWidth: 1,
                borderColor: colors().line,
              }}
            >
              <View style={{ width: 38, alignItems: "center" }}>
                <Check
                  layout="row"
                  id="directory-select-page"
                  label={caption("选择当前页")}
                  checked={all()}
                  indeterminate={selectedOnPage() > 0 && !all()}
                  disabled={!keys().length}
                  onChange={(on) => state.chooseRows(keys(), on)}
                />
              </View>
              <Each of={shown()} key={(col) => col[0]}>
                {(col) => (
                  <Button
                    id={"directory-sort-" + col()[0]}
                    title={caption(col()[1])}
                    keepTooltipOnPress
                    description={caption(sortDirection(col()[0]) === 1
                      ? "当前升序，点击切换为降序"
                      : sortDirection(col()[0]) === -1 ? "当前降序，点击恢复默认顺序" : "默认顺序，点击按升序排列")}
                    hoverStyle={{ backgroundColor: colors().hover }}
                    onPress={() => sortBy(col()[0])}
                    selected={state.sort()?.key === col()[0]}
                    style={{
                      width: cellWidth(col()[0]),
                      height: 36,
                      justifyContent: "space-between",
                      paddingLeft: 10,
                      paddingRight: 4,
                      gap: 2,
                      borderRadius: 0,
                      backgroundColor: "transparent",
                    }}
                  >
                    <Label size={12} color={colors().secondary} bold>
                      {caption(col()[1])}
                    </Label>
                    <View
                      testID={"directory-sort-icon-" + col()[0]}
                      accessibilityElementsHidden
                      style={{
                        width: 16, height: 16, flexShrink: 0, borderRadius: 4,
                        alignItems: "center", justifyContent: "center",
                        transform: [{ scale: pressedSort() === col()[0] ? 0.82 : 1 }],
                        transitionProperty: reduceAppMotion() ? "none" : "transform",
                        transitionDuration: 90,
                      }}
                    >
                      <If when={sortDirection(col()[0])} else={
                        <View style={{ height: 12, justifyContent: "center" }}>
                          <View style={{ height: 6, justifyContent: "center", transform: [{ rotate: "180deg" }] }}>
                            <Glyph name="chevron-down" size={8} color={colors().muted} />
                          </View>
                          <View style={{ height: 6, justifyContent: "center" }}>
                            <Glyph name="chevron-down" size={8} color={colors().muted} />
                          </View>
                        </View>
                      }>
                        {() => (
                          <Glyph size={11} color={colors().blue}
                            name={sortDirection(col()[0]) === 1 ? "arrow-up" : "arrow-down"} />
                        )}
                      </If>
                    </View>
                  </Button>
                )}
              </Each>
            </View>
            <Scroll
              ref={(ref) => (rowsScroll = ref)}
              testID="directory-grid-rows"
              style={projectWide ? { flex: 1, minHeight: 0 } : { height: rowHeight() }}
            >
              <Each of={page().rows} key={(record) => record.rowKey}>
                {(record, index) => (
                  <View
                    onMouseEnter={() => hoveredRow.set(record().rowKey)}
                    onMouseLeave={() => { if (hoveredRow() === record().rowKey) hoveredRow.set(""); }}
                    testID={"directory-row-" + record().rowKey}
                    style={{
                      ...row,
                      height: 42,
                      borderBottomWidth:
                        index() + 1 === page().rows.length ? 0 : 1,
                      borderColor: colors().line,
                      backgroundColor: state.selected().has(record().rowKey)
                        ? colors().soft
                        : hoveredRow() === record().rowKey ? colors().hover : colors().bg,
                    }}
                  >
                    <View style={{ width: 38, alignItems: "center" }}>
                      <Check
                        layout="row"
                        id={"directory-select-" + record().rowKey}
                        label={caption("选择") + " " + record().name}
                        checked={state.selected().has(record().rowKey)}
                        onChange={(on) => state.chooseRows([record().rowKey], on)}
                      />
                    </View>
                    <Each of={shown()} key={(col) => col[0]}>
                      {(col) => {
                        const key = col()[0];
                        let textAnchor: ViewRef | undefined;
                        if (key === "url")
                          return <DirectoryPathCell url={record().url} width={cellWidth(key)} id={record().rowKey} />;
                        return (
                          <If
                            when={key === "name"}
                            else={
                              <View
                                style={{
                                  ...row,
                                  width: cellWidth(key),
                                  gap: 6,
                                  height: 42,
                                  paddingHorizontal: 10,
                                  minWidth: 0,
                                }}
                              >
                                <If
                                  when={
                                    key === "status" &&
                                    /^#[0-9a-f]{6}$/i.test(
                                      record().statusColor || "",
                                    )
                                  }
                                >
                                  {() => (
                                    <StatusDot
                                      color={record().statusColor}
                                      size={8}
                                    />
                                  )}
                                </If>
                                <View
                                  testID={"directory-text-" + key + "-" + record().rowKey}
                                  style={{ flexShrink: 1, minWidth: 0 }}
                                  ref={(v) => { textAnchor = v; }}
                                  tooltip={<TooltipBubble anchor={() => textAnchor} text={cellText(record(), key)} />}
                                >
                                  <Label
                                    size={key === "method" ? 11 : 13}
                                    bold={key === "method"}
                                    color={
                                      key === "method"
                                          ? record().graphqlEditorVersion === 1
                                            ? colors().blue
                                            : record().kind === "http"
                                          ? httpMethodColor(record().method)
                                          : ["SSE", "TCP"].includes(record().method)
                                            ? colors().blue
                                            : colors().green
                                        : colors().text
                                    }
                                    style={{ minWidth: 0 }}
                                  >
                                    {cellText(record(), key)}
                                  </Label>
                                </View>
                              </View>
                            }
                          >
                            {() => (
                              <Button
                                id={
                                  "directory-" +
                                  (record().kind === "http"
                                    ? ""
                                    : record().kind + "-") +
                                  "request-" +
                                  record().id
                                }
                                title={record().name}
                                pointerHighlight={false}
                                onPress={() => open(record())}
                                style={{
                                  width: cellWidth(key),
                                  height: 42,
                                  paddingHorizontal: 16,
                                  justifyContent: "flex-start",
                                  borderRadius: 0,
                                }}
                              >
                                <View
                                  testID={"directory-text-name-" + record().rowKey}
                                  ref={(v) => { textAnchor = v; }}
                                  style={{ flexShrink: 1, minWidth: 0 }}
                                  tooltip={<TooltipBubble anchor={() => textAnchor} text={record().name} />}
                                >
                                  <Label size={13} style={{ minWidth: 0 }}>
                                    {record().name}
                                  </Label>
                                </View>
                              </Button>
                            )}
                          </If>
                        );
                      }}
                    </Each>
                  </View>
                )}
              </Each>
            </Scroll>
          </View>
        </Scroll>
        <If when={!hasRows()}>
          {() => (
            <View
              testID="directory-grid-empty"
              style={{ alignItems: "center", justifyContent: "center", gap: 8, padding: 16 }}
            >
              <Label color={colors().secondary} bold>
                {caption(hasFilters() || hasSearch() ? "暂无符合条件的接口" : "暂无接口")}
              </Label>
              <If when={hasFilters() || hasSearch()}>
                {() => (
                  <Button
                    id="directory-reset-results"
                    label={caption(hasFilters()
                      ? hasSearch() ? "清除搜索和筛选" : "清除筛选"
                      : "清空搜索")}
                    outline
                    onPress={() => {
                      if (hasSearch()) state.search.set("");
                      if (hasFilters()) state.clearFilters();
                      state.page.set(1);
                      requestAnimationFrame(() => searchField?.focus());
                    }}
                  />
                )}
              </If>
            </View>
          )}
        </If>
      </View>
      <PagePagination
        id="directory-pagination"
        itemIdPrefix="directory-page"
        label="接口列表分页"
        centered
        page={page().page}
        totalPages={page().lastPage}
        totalItems={ordered().length}
        totalSuffix="条数据"
        onChange={(next) => state.page.set(next)}
        style={{
          minHeight: 39,
        }}
        trailing={
          <MenuChoice
            id="directory-page-size"
            label={caption("每页条数")}
            value={String(state.size())}
            options={[10, 20, 50, 100].map((size) => ({
              value: String(size),
              label: size + " " + caption("条/页"),
            }))}
            change={(value) => {
              state.size.set(Number(value));
              state.page.set(1);
            }}
            style={{
              width: 94,
              height: 37,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
            }}
          />
        }
      />
    </View>
  );
}
