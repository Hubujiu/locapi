import { createListFilters, ListFilters } from "./ListFilters";
import { Scroll, View, cleanup, signal, type ViewRef } from "nsh";
import { confirmDialog, confirmDialogOpen } from "./ConfirmDialog";
import {
  caption,
  Button,
  Check,
  Choice,
  Field,
  Glyph,
  Label,
  colors,
  row,
} from "./controls";
import { EmptyState, MethodBadge, PagePagination, paginationBar } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

export function RecycleBin(p: { w: Workspace }) {
  const w = p.w,
    query = signal(""),
    number = signal(1),
    size = signal(10),
    selected = signal<string[]>([]),
    pending = signal(false);
  let restoreSelectedButton: ViewRef | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(focusTimer));
  const key = (entry: RecordData) => entry.kind + ":" + entry.id;
  const filters = createListFilters([
    { key: "kind", label: "资源类型", options: [["request", "接口"], ["batch", "批量回收"], ["project", "归档项目"]] },
    { key: "method", label: "请求方法" },
  ], () => w.trashEntries(), () => number.set(1));
  const matching = () =>
    w
      .trashEntries()
      .filter((e) =>
        filters.matches(e) && e.name.toLowerCase().includes(query().trim().toLowerCase()),
      );
  const pages = () => Math.max(1, Math.ceil(matching().length / size()));
  const page = () => Math.min(pages(), number());
  const rows = () => matching().slice((page() - 1) * size(), page() * size());
  const chosen = () =>
    w.trashEntries().filter((e) => selected().includes(key(e)));
  function outsideCurrentPage(entries: RecordData[]) {
    const visible = new Set(rows().map(key));
    return entries.filter((entry) => !visible.has(key(entry))).length;
  }
  const outsidePage = () => outsideCurrentPage(chosen());
  const selectionCount = (count: number) =>
    caption("已选 {count} 项").replace("{count}", String(count));
  const outsidePageCount = (count: number) =>
    caption("其中 {count} 项不在当前页").replace("{count}", String(count));
  const removable = (list: RecordData[]) =>
    list.filter((e) => e.kind !== "project");
  function selection(entries: RecordData[], on: boolean) {
    const ids = entries.map(key);
    selected.set(
      on
        ? [...new Set([...selected(), ...ids])]
        : selected().filter((id) => !ids.includes(id)),
    );
  }
  async function perform(
    action: "restore" | "purge",
    entries: RecordData[],
    trigger?: ViewRef,
  ) {
    const owner = w.project(),
      count = entries.length;
    if (!count || !owner || pending()) return;
    const restore = action === "restore",
      title = restore ? "恢复回收站资源" : "彻底删除回收站资源";
    const hidden = outsideCurrentPage(entries);
    clearTimeout(focusTimer);
    pending.set(true);
    try {
      const answer = await confirmDialog.show({
        title,
        description:
          (restore ? "确认恢复" : "永久删除") +
          (count === 1
            ? "「" + entries[0].name + "」"
            : "所选 " + count + " 项资源") +
          (restore ? "？" : "？此操作无法撤销。") +
          (hidden ? "\n" + outsidePageCount(hidden) + "。" : ""),
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          {
            id: "ok",
            label: restore ? "确认恢复" : "彻底删除",
            role: restore ? "default" : "destructive",
          },
        ],
      });
      if (answer.action !== "ok") {
        if (trigger)
          focusTimer = setTimeout(() => {
            if (w.project() === owner && !confirmDialogOpen()) trigger.focus();
          }, 35);
        return;
      }
      if (w.project() !== owner) throw Error("项目已变化，请重新确认");
      if (restore) {
        for (const entry of entries) {
          if (w.project()?.id !== owner.id) throw Error("项目已变化");
          await w.restoreEntry(entry);
          if (w.trashEntries().some((e) => key(e) === key(entry))) break;
        }
      } else await w.purgeEntries(entries);
      selected.set(chosen().map(key));
    } finally {
      pending.set(false);
    }
  }
  const tableWidth = signal(720);
  const compact = () => tableWidth() < 650;
  const countOnPage = () => rows().filter((e) => selected().includes(key(e))).length;
  const columns = { ...row, gap: 8, paddingHorizontal: 6 };
  const nameColumn = { flex: 1, minWidth: 0 };
  const checkStyle = { width: 26, justifyContent: "center" } as const;
  const deletedBy = (e: RecordData) => {
    const source = e.kind === "batch" ? w.project()?.apiResourceTrash?.batches :
      e.kind === "request" ? w.project()?.requests : w.projects();
    const actor = source?.find((item: RecordData) => item.id === e.id)?.deletedBy;
    return (typeof actor === "string" ? actor : actor?.name) || caption("未记录");
  };
  const selectionLabel = () => (
    <Label id="trash-selection-count" wrap size={12} color={colors().secondary} style={{ flexShrink: 1 }}>
      {selectionCount(chosen().length)}
      {outsidePage() ? " · " + outsidePageCount(outsidePage()) : ""}
    </Label>
  );
  return (
    <View style={{ flex: 1, minHeight: 0, gap: 6 }}
      onLayout={(e) => tableWidth.set(e.bounds.size.width)}>
      <View style={{ ...row, gap: 8 }}>
        <Field id="trash-search"
          label={caption("搜索回收站")}
          placeholder={caption("搜索目录/接口")}
          value={query()}
          change={(v) => { query.set(v); number.set(1); }}
          style={{ flex: 1, minWidth: 100 }}
        />
        <ListFilters id="trash-filters" state={filters} count={matching().length} />
        <If when={chosen().length > 0}>
          {() => (
            <Button id="trash-clear-selection" label={caption("清除选择")}
              disabled={pending()} onPress={() => selected.set([])} />
          )}
        </If>
      </View>
      <View style={{ ...columns, minHeight: 36, backgroundColor: colors().subtle,
        borderBottomWidth: 1, borderColor: colors().line }}>
        <Check label={caption("全选本页")} id="trash-check-page" layout="row"
          checked={!!rows().length && countOnPage() === rows().length}
          indeterminate={countOnPage() > 0 && countOnPage() < rows().length}
          disabled={pending() || !rows().length}
          onChange={(checked) => selection(rows(), checked)} style={checkStyle} />
        <View style={{ ...row, ...nameColumn, gap: 10 }}>
          <Label bold>{caption("名称")}</Label>
          {selectionLabel()}
        </View>
        <If when={!compact()}>
          {() => (
            <>
              <Label bold style={{ width: 132 }}>{caption("删除人")}</Label>
              <Label bold style={{ width: 178 }}>{caption("删除时间")}</Label>
              <View style={{ width: 65 }} />
            </>
          )}
        </If>
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <Each of={rows()} key={key}>
          {(e) => (
            <View style={{ ...columns, minHeight: 42, paddingVertical: 3, borderBottomWidth: 1,
              backgroundColor: selected().includes(key(e())) ? colors().soft : colors().bg,
              borderColor: colors().line }} hoverStyle={{ backgroundColor: colors().hover }}>
              <Check label={"选择 " + e().name}
                checked={selected().includes(key(e()))}
                onChange={(checked) => selection([e()], checked)}
                disabled={pending()} style={checkStyle} />
              <View style={{ ...nameColumn, gap: 2 }}>
                <View style={{ ...row, gap: 8 }}>
                  <If when={!!e().method} else={<Glyph name="folder" size={16} />}>
                    {() => <MethodBadge method={e().method} size="sm" compact />}
                  </If>
                  <Label style={nameColumn}>{e().name}</Label>
                </View>
                <If when={compact()}>
                  {() => <Label size={11} wrap color={colors().muted}>
                    {deletedBy(e()) + " · " + (e().detail || caption("未记录时间"))}
                  </Label>}
                </If>
              </View>
              <If when={!compact()}>
                {() => (
                  <>
                    <View style={{ ...row, width: 132, gap: 6 }}>
                      <Glyph name="user-circle" variant="solid-tint" size={16} color={colors().secondary} />
                      <Label style={nameColumn} color={colors().secondary}>{deletedBy(e())}</Label>
                    </View>
                    <Label size={12} style={{ width: 178 }} wrap color={colors().secondary}>
                      {e().detail || caption("未记录时间")}
                    </Label>
                  </>
                )}
              </If>
              <Button label={caption("恢复")} style={{ width: 65 }} disabled={pending()}
                onPress={() => w.act(() => perform("restore", [e()]))} />
            </View>
          )}
        </Each>
        <If when={!rows().length}>
          {() => (
            <EmptyState compact icon={w.trashEntries().length ? "search" : "body-empty"}
              title={w.trashEntries().length ? "没有符合搜索的资源" : "暂无可在此恢复的接口或归档项目"}
              titleColor={colors().muted} style={{ paddingVertical: 44 }} />
          )}
        </If>
      </Scroll>
      <View style={{ ...row, ...paginationBar, flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        <PagePagination embedded page={page()} totalPages={pages()} totalItems={matching().length}
          totalSuffix="条数据" compact={tableWidth() < 475} onChange={(next) => number.set(next)} />
        <Choice label={caption("每页条数")} id="trash-page-size" value={String(size())}
          bordered options={[10, 20, 50, 100].map((n) => ({
            value: String(n), label: n + " " + caption("条/页"),
          }))}
          change={(v) => { size.set(Number(v)); number.set(1); }}
          style={{ width: 114, height: 28 }} />
      </View>
      <View style={{ ...row, gap: 6, flexWrap: "wrap", paddingTop: 4 }}>
        <Button label={caption("清空回收站")} icon="delete" hoverColor={colors().red}
          disabled={pending() || !removable(w.trashEntries()).length}
          onPress={() => w.act(() => perform("purge", removable(w.trashEntries())))} />
        <View style={{ flex: 1 }} />
        <Button label={caption("彻底删除")} color={colors().red} outline
          disabled={pending() || !removable(chosen()).length}
          onPress={() => w.act(() => perform("purge", removable(chosen())))} />
        <Button id="trash-restore-selected" label={caption("恢复所选")} primary
          bind={(view) => (restoreSelectedButton = view)}
          disabled={pending() || !chosen().length}
          onPress={() => w.act(() => perform("restore", chosen(), restoreSelectedButton))} />
      </View>
    </View>
  );
}
