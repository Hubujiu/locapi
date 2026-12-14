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
import { EmptyState, PagePagination } from "./primitives";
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
  return (
    <If
      when={w.trashEntries().length}
      else={
        <EmptyState
          icon="body-empty"
          iconSize={40}
          title="暂无可在此恢复的接口或归档项目"
          titleColor={colors().muted}
          style={{ flex: 1, paddingBottom: 28 }}
        />
      }
    >
      {() => (
        <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
          <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
            <Field
              label={caption("搜索回收站")}
              placeholder={caption("搜索目录或接口")}
              value={query()}
              change={(v) => {
                query.set(v);
                number.set(1);
              }}
              style={{ flex: 1, minWidth: 120 }}
            />
            <ListFilters id="trash-filters" state={filters} count={matching().length} />
            <Button
              label={caption("全选本页")}
              selected={
                rows().length > 0 &&
                rows().every((e) => selected().includes(key(e)))
              }
              disabled={!rows().length}
              onPress={() =>
                selection(
                  rows(),
                  !rows().every((e) => selected().includes(key(e))),
                )
              }
            />
            <Button
              id="trash-clear-selection"
              label={caption("清除选择")}
              disabled={pending() || !chosen().length}
              onPress={() => selected.set([])}
            />
            <Label id="trash-selection-count" wrap size={12} color={colors().secondary}>
              {selectionCount(chosen().length)}
              {outsidePage() ? " · " + outsidePageCount(outsidePage()) : ""}
            </Label>
          </View>
          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <Each of={rows()} key={key}>
              {(e) => (
                <View
                  style={{
                    ...row,
                    minHeight: 49,
                    gap: 8,
                    paddingHorizontal: 6,
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <Check
                    label={"选择 " + e().name}
                    checked={selected().includes(key(e()))}
                    onChange={(checked) => selection([e()], checked)}
                    style={{ width: 26, justifyContent: "center" }}
                  />
                  <Glyph
                    name={e().kind === "request" ? "protocol-http" : "folder"}
                    size={19}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Label bold>{e().name}</Label>
                    <Label size={11} color={colors().muted}>
                      {e().detail}
                    </Label>
                  </View>
                  <Button
                    label={caption("恢复")}
                    disabled={pending()}
                    onPress={() => w.act(() => perform("restore", [e()]))}
                  />
                </View>
              )}
            </Each>
            <If when={!rows().length}>
              {() => (
                <EmptyState
                  compact
                  icon="search"
                  title="没有符合搜索的资源"
                  description="尝试调整关键词或清空搜索条件查看全部已回收项目。"
                />
              )}
            </If>
          </Scroll>
          <View
            style={{
              ...row,
              gap: 6,
              flexWrap: "wrap",
              borderTopWidth: 1,
              borderColor: colors().line,
              paddingTop: 8,
            }}
          >
            <PagePagination
              page={page()}
              totalPages={pages()}
              totalItems={matching().length}
              onChange={(next) => number.set(next)}
            />
            <Choice
              label={caption("每页条数")}
              value={String(size())}
              bordered
              options={[10, 20, 50, 100].map((n) => ({
                value: String(n),
                label: n + " 条/页",
              }))}
              change={(v) => {
                size.set(Number(v));
                number.set(1);
              }}
              style={{ width: 88, height: 28 }}
            />
            <View style={{ flex: 1 }} />
            <Button
              label={caption("清空回收站")}
              disabled={pending() || !removable(w.trashEntries()).length}
              onPress={() =>
                w.act(() => perform("purge", removable(w.trashEntries())))
              }
            />
            <Button
              label={caption("彻底删除")}
              color={colors().red}
              disabled={pending() || !removable(chosen()).length}
              onPress={() => w.act(() => perform("purge", removable(chosen())))}
            />
            <Button
              id="trash-restore-selected"
              label={caption("恢复所选")}
              primary
              bind={(view) => (restoreSelectedButton = view)}
              disabled={pending() || !chosen().length}
              onPress={() =>
                w.act(() => perform("restore", chosen(), restoreSelectedButton))
              }
            />
          </View>
        </View>
      )}
    </If>
  );
}
