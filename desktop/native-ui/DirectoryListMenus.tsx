import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  computed,
  effect,
  keymap,
  PanResponder,
  Scroll,
  signal,
  View,
  windowSize,
  type ViewRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  directoryFilterFields,
  directoryFilterOptions,
  directoryPinnedColumns,
} from "../../src/shared/directory-list-model.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { interfaceStatuses } from "../../src/shared/interface-status-model.js";
import {
  Button,
  Check,
  DragHandle,
  DropdownArrow,
  DropdownPopover,
  Field,
  Glyph,
  Label,
  MenuChoice,
  StatusDot,
  TooltipBubble,
  caption,
  colors,
  dropdownSurface,
  row,
} from "./controls";
import type { RecordData } from "./workspace";

export type DirectoryFilter = {
  id: number;
  field: string;
  operator?: "include" | "exclude";
  options: Set<string>;
};

const surface = dropdownSurface;
const columnHeight = 30;
export const directoryFolderCaption = (path: string) =>
  caption("根目录") + (path ? "/" + path : "");

export function DirectoryColumnsMenu(p: {
  columns: string[][];
  hidden: Set<string>;
  change: (key: string, show: boolean) => void;
  move: (key: string, destination: string) => void;
}) {
  const search = signal(""), opened = signal(false);
  const matches = computed(() => {
    const term = search().trim().toLocaleLowerCase();
    return p.columns
      .filter(([, label]) => caption(label).toLocaleLowerCase().includes(term))
      .sort(([a], [b]) => Number(p.hidden.has(a)) - Number(p.hidden.has(b)));
  });
  const shownCount = computed(() => matches().filter(([key]) => !p.hidden.has(key)).length);
  // The separator is outside the drag area. Only reorder rows in the same group.
  const firstMovable = (index: number) => {
    const start = index < shownCount() ? 0 : shownCount();
    const end = groupEnd(index);
    const first = matches().findIndex(([key], i) =>
      i >= start && i < end && !directoryPinnedColumns.has(key),
    );
    return first < 0 ? start : first;
  };
  const groupEnd = (index: number) => index < shownCount() ? shownCount() : matches().length;
  const hiddenHeading = () => (
    <View style={{ justifyContent: "center", height: 28, borderTopWidth: 1, borderColor: colors().line }}>
      <Label size={12} color={colors().muted}>{caption("未显示字段")}</Label>
    </View>
  );
  const drag = signal<{ key: string; from: number; to: number; dx: number; dy: number } | null>(null);
  let scroll = 0, startScroll = 0;
  let trigger: any, field: any;
  function destination(from: number, delta: number) {
    return Math.min(groupEnd(from) - 1, Math.max(firstMovable(from), from + delta));
  }
  const translated = (dy: number) => dy + scroll - startScroll;
  const dropIndex = (from: number, dy: number) =>
    destination(from, Math.round(translated(dy) / columnHeight));
  function shiftFor(index: number) {
    const active = drag();
    if (!active) return 0;
    const { from, to } = active;
    if (from < index && index <= to) return -columnHeight;
    return to <= index && index < from ? columnHeight : 0;
  }
  return (
    <DropdownPopover
      align="end"
      margin={8}
      offset={4}
      onOpen={() => field?.focus()}
      onOpenChange={(event) => {
        opened.set(event.open);
        if (event.open) search.set("");
        else {
          drag.set(null);
          if (event.reason === "cancel") requestAnimationFrame(() => trigger?.focus());
        }
      }}
      trigger={
        <Button
          title={caption("表格设置")}
          icon="table-columns"
          id="directory-columns"
          bind={(v) => (trigger = v)}
          size={15}
          style={{ width: 31, height: 33, paddingHorizontal: 0 }}
        />
      }
      popupStyle={{
        ...surface(),
        width: 242,
        maxHeight: 348,
        padding: 8,
        gap: 5,
      }}
    >
      <View style={{ gap: 5 }} testID="directory-column-options">
        <Field
          id="directory-column-search"
          label={caption("搜索显示字段")}
          placeholder={caption("搜索显示字段")}
          bind={(v) => (field = v)}
          value={search()}
          change={search.set}
        />
        <Scroll
          onScroll={(event) => (scroll = event.offset.y)}
          style={{
            height: Math.min(282, windowSize().height * 0.56, 56 + Math.max(38, matches().length * columnHeight)),
            paddingRight: 2,
          }}
        >
          <View style={{ justifyContent: "center", height: 28 }}>
            <Label size={12} color={colors().muted}>{caption("显示字段")}</Label>
          </View>
          <If when={!matches().length}>
            {() => (
              <Label color={colors().muted} style={{ padding: 8 }}>
                {caption("没有匹配的字段")}
              </Label>
            )}
          </If>
          <Each
            of={matches()}
            key={(column) => column[0]}
          >
            {(column, index) => {
              const key = column()[0], pinned = directoryPinnedColumns.has(key);
              const label = () => caption(column()[1]);
              const movable = () => !pinned;
              const dragging = () => drag()?.key === key;
              const focused = signal(false);
              let grip: ViewRef | undefined;
              function moveBy(delta: number) {
                const from = matches().findIndex(([id]) => id === key);
                const to = destination(from, delta);
                if (!movable() || drag() || from < 0 || to === from) return;
                p.move(key, matches()[to][0]);
                requestAnimationFrame(() => {
                  grip?.focus();
                  grip?.reveal({ vertical: "nearest", animated: !reduceAppMotion() });
                });
              }
              effect(() => {
                if (!opened() || !focused() || !movable()) return;
                cleanup(keymap.bind(
                  { up: () => moveBy(-1), down: () => moveBy(1) },
                  { scope: "app", when: "always", overFocused: true },
                ));
              });
              const gripDrag = PanResponder.create({
                onStartShouldSetPanResponder: () => movable(),
                onPanResponderGrant: () => {
                  startScroll = scroll;
                  const from = index();
                  drag.set({ key, from, to: from, dx: 0, dy: 0 });
                  grip?.focus();
                },
                onPanResponderMove: (_event, gesture) => {
                  const active = drag();
                  if (active?.key !== key) return;
                  drag.set({ ...active, to: dropIndex(active.from, gesture.dy), dx: gesture.dx, dy: translated(gesture.dy) });
                },
                onPanResponderRelease: (_event, gesture) => {
                  const active = drag();
                  if (active?.key !== key) return;
                  const next = matches()[dropIndex(active.from, gesture.dy)]?.[0];
                  drag.set(null);
                  if (next && next !== key) p.move(key, next);
                },
                onPanResponderTerminate: () => drag.set(null),
              });
              return (
                <>
                  <If when={index() === shownCount()}>{hiddenHeading}</If>
                  <View
                    style={{
                      ...row,
                      height: columnHeight,
                      borderRadius: cornerRadius,
                      backgroundColor: dragging() ? colors().soft : colors().bg,
                      transform: [
                        { translateX: dragging() ? drag()!.dx : 0 },
                        { translateY: dragging() ? drag()!.dy : shiftFor(index()) },
                      ],
                      transitionProperty: !reduceAppMotion() && drag() && !dragging() ? "transform" : "none",
                      transitionDuration: 140,
                      zIndex: dragging() ? 1 : 0,
                    }}
                  >
                    <View
                      {...gripDrag.panHandlers}
                      ref={(v) => (grip = v)}
                      testID={"directory-column-grip-" + key}
                      role="adjustable"
                      focusable={movable()}
                      accessible={!pinned}
                      disabled={!movable()}
                      accessibilityLabel={caption("移动列") + " " + label()}
                      accessibilityValue={{ min: firstMovable(index()) + 1, max: groupEnd(index()), now: index() + 1 }}
                      tooltip={movable() && !dragging() ? <TooltipBubble text={caption("拖动行，或使用上下方向键")} maxWidth={188} wrap /> : undefined}
                      onFocus={() => focused.set(true)}
                      onBlur={() => focused.set(false)}
                      onPress={() => grip?.focus()}
                      style={{
                        ...row,
                        justifyContent: "center",
                        width: 26,
                        height: 27,
                        borderRadius: cornerRadius,
                        cursor: movable() ? dragging() ? "grabbing" : "grab" : "default",
                      }}
                      hoverStyle={movable() ? { backgroundColor: colors().hover } : undefined}
                      focusVisibleStyle={{ outlineColor: colors().blue, outlineWidth: 2, outlineOffset: -2 }}
                    >
                      <If when={!pinned}>
                        {() => (
                          <DragHandle
                            color={
                              dragging()
                                ? colors().blue
                                : movable()
                                  ? colors().secondary
                                  : colors().muted
                            }
                          />
                        )}
                      </If>
                    </View>
                    <Check
                      layout="row"
                      id={"directory-column-" + key}
                      label={label()}
                      checked={!p.hidden.has(key)}
                      disabled={key === "name"}
                      style={{ flex: 1, flexDirection: "row-reverse", justifyContent: "space-between" }}
                      onChange={(show) => p.change(key, show)}
                    >
                      <Label size={13}>{label()}</Label>
                    </Check>
                  </View>
                </>
              );
            }}
          </Each>
          <If when={shownCount() === matches().length}>{hiddenHeading}</If>
        </Scroll>
      </View>
    </DropdownPopover>
  );
}

function DirectoryFilterChoices(p: {
  filter: DirectoryFilter;
  choices?: (field: string) => Map<string, string>;
  rows: RecordData[];
  settings?: RecordData;
  change: (values: Set<string>) => void;
}) {
  const open = signal(false), search = signal("");
  const width = signal<number>();
  const selections = () => p.filter.options;
  const custom = computed(() => p.choices?.(p.filter.field));
  const values = () => custom() ? [...custom()!.keys()] :
    directoryFilterOptions(p.rows, p.filter.field, p.settings) as string[];
  const statuses = computed(() => new Map(
    p.filter.field === "status"
      ? (interfaceStatuses(p.settings) as RecordData[]).map((status) => [status.id, status])
      : [],
  ));
  function label(value: string) {
    if (custom()) return caption(custom()!.get(value) ?? value);
    if (p.filter.field === "folder")
      return directoryFolderCaption(folderDisplayPath(value, p.settings));
    if (p.filter.field === "status")
      return statuses().get(value)?.name || caption("已移除的状态");
    return value;
  }
  const matches = () => {
    const query = search().trim().toLocaleLowerCase();
    return values().filter((value) => label(value).toLocaleLowerCase().includes(query));
  };
  let trigger: any, searchField: any;
  function toggle(value: string, on: boolean) {
    const next = new Set(selections());
    if (on) next.add(value);
    else next.delete(value);
    p.change(next);
  }
  return (
    <View style={{ flex: 1, minWidth: 107, gap: 3 }}>
      <DropdownPopover
        align="start"
        margin={0}
        open={open()}
        onOpen={() => requestAnimationFrame(() => open() && searchField?.focus())}
        onOpenChange={(event) => {
          open.set(event.open);
          if (event.open) search.set("");
          else if (event.reason === "cancel")
            requestAnimationFrame(() => trigger?.focus());
        }}
        trigger={
          <Button
            id={"directory-filter-values-" + p.filter.id}
            title={caption("请选择选项")}
            expanded={open()}
            outline
            bind={(v) => (trigger = v)}
            onLayout={(e) => width.set(e.bounds.size.width)}
            style={{
              width: "100%",
              height: 32,
              justifyContent: "space-between",
            }}
          >
            <Label style={{ flex: 1, minWidth: 0 }}>
              {selections().size
                ? caption("已选择") + " " + selections().size
                : caption("请选择选项")}
            </Label>
            <DropdownArrow open={open()} />
          </Button>
        }
        popupStyle={{ ...surface(), width: width(), padding: 6, gap: 5 }}
      >
        <If when={values().length}>
          {() => (
            <Field
              id={"directory-filter-option-search-" + p.filter.id}
              label={caption("搜索选项")}
              placeholder={caption("搜索选项")}
              value={search()}
              change={search.set}
              bind={(v) => (searchField = v)}
            />
          )}
        </If>
        <Scroll
          style={{
            height: Math.max(34, Math.min(208, windowSize().height * 0.38, matches().length * 28)),
            paddingRight: 3,
          }}
        >
          <If when={!matches().length}>
            {() => (
              <Label color={colors().muted} wrap style={{ padding: 8 }}>
                {caption(values().length ? "没有匹配的选项" : "暂无选项")}
              </Label>
            )}
          </If>
          <Each of={matches()} key={(value) => value}>
            {(value) => (
              <Check
                layout="row"
                id={"directory-filter-option-" + p.filter.id + "-" + value()}
                label={label(value())}
                checked={selections().has(value())}
                onChange={(on) => toggle(value(), on)}
              >
                <If when={statuses().get(value())?.color}>
                  {(color) => <StatusDot color={color()} size={7} />}
                </If>
                <Label style={{ flex: 1, minWidth: 0 }}>{label(value())}</Label>
              </Check>
            )}
          </Each>
        </Scroll>
      </DropdownPopover>
      <If when={selections().size}>
        {() => (
          <View style={{ ...row, flexWrap: "wrap", gap: 3 }}>
            <Each of={[...selections()]} key={(value) => value}>
              {(value) => (
                <Button
                  label={label(value())}
                  icon="close"
                  size={11}
                  id={"directory-filter-remove-value-" + p.filter.id + "-" + value()}
                  title={caption("移除筛选值") + " " + label(value())}
                  onPress={() => {
                    toggle(value(), false);
                    requestAnimationFrame(() => trigger?.focus());
                  }}
                  style={{
                    height: 23,
                    maxWidth: "100%",
                    backgroundColor: colors().soft,
                    paddingHorizontal: 4,
                  }}
                />
              )}
            </Each>
          </View>
        )}
      </If>
    </View>
  );
}

export function DirectoryFiltersMenu(p: {
  items: DirectoryFilter[];
  triggerId?: string;
  compact?: boolean;
  triggerTitle?: string;
  bindTrigger?: (v: any) => void;
  onFocusChange?: (focused: boolean) => void;
  fields?: Map<string, string>;
  choices?: (field: string) => Map<string, string>;
  rows: RecordData[];
  settings?: RecordData;
  resultCount?: number;
  update: (id: number, patch: Partial<DirectoryFilter>) => void;
  add: () => void;
  remove: (id: number) => void;
  clear: () => void;
}) {
  const open = signal(false);
  const triggerLabel = () => {
    const count = p.items.filter(({ options }) => options.size).length;
    return caption("筛选") + (count ? " " + count : "");
  };
  const fieldsFor = (id: number) => Array.from(p.fields ?? directoryFilterFields)
    .filter(([value]) => !p.items.some((filter) => filter.id !== id && filter.field === value))
    .map(([value, label]) => ({ value, label: caption(label) }));
  let trigger: any, add: any;
  return (
    <DropdownPopover
      align="start"
      margin={8}
      offset={4}
      open={open()}
      onOpen={() => add?.focus()}
      onOpenChange={(event) => {
        open.set(event.open);
        if (!event.open && event.reason === "cancel")
          requestAnimationFrame(() => trigger?.focus());
      }}
      trigger={
        <Button
          id={p.triggerId ?? "directory-filters"}
          outline={!p.compact}
          title={p.triggerTitle ?? triggerLabel()}
          icon="filter"
          label={p.compact ? undefined : triggerLabel()}
          bind={(v) => {
            trigger = v;
            p.bindTrigger?.(v);
          }}
          keys={["ArrowDown", "ArrowUp"]}
          onKey={(key) => {
            if (key === "ArrowDown" || key === "ArrowUp") open.set(true);
          }}
          onFocusChange={p.onFocusChange}
          expanded={open()}
          selected={p.items.some(({ options }) => options.size > 0)}
          style={p.compact ? { width: 26, height: 28, paddingHorizontal: 0 } : { height: 34 }}
        />
      }
      popupStyle={{
        ...surface(),
        width: Math.min(508, windowSize().width - 24),
        padding: 12,
      }}
    >
      <View testID="directory-filter-menu" style={{ gap: 10 }}>
        <View style={{ ...row, justifyContent: "space-between", gap: 8 }}>
          <Label bold>{caption("筛选条件")}</Label>
          <If when={p.resultCount !== undefined}>
            {() => (
              <Label id="directory-filter-results" color={colors().muted}>
                {caption("共")} {p.resultCount} {caption("条数据")}
              </Label>
            )}
          </If>
        </View>
        <Label wrap color={colors().muted}>
          {caption("包含任一所选项即匹配，不包含则排除这些项。多个条件需同时满足。")}
        </Label>
        <If when={p.items.length}>
          {() => (
            <Scroll
              style={{ maxHeight: Math.min(272, windowSize().height * 0.45) }}
            >
              <View style={{ gap: 8 }}>
                <Each of={p.items} key={(item) => item.id}>
                  {(f) => (
                    <View style={{ ...row, alignItems: "flex-start", gap: 6 }}>
                      <MenuChoice
                        id={"directory-filter-field-" + f().id}
                        label={caption("筛选字段")}
                        value={f().field}
                        options={fieldsFor(f().id)}
                        change={(field) =>
                          p.update(f().id, { field, options: new Set() })
                        }
                        style={{
                          width: 104,
                          height: 32,
                          borderWidth: 1,
                          borderColor: colors().line,
                        }}
                      />
                      <MenuChoice
                        id={"directory-filter-operator-" + f().id}
                        label={caption("筛选方式")}
                        value={f().operator ?? "include"}
                        options={[
                          { value: "include", label: caption("包含") },
                          { value: "exclude", label: caption("不包含") },
                        ]}
                        change={(value) => p.update(f().id, {
                          operator: value === "exclude" ? "exclude" : "include",
                        })}
                        style={{ width: 92, height: 32 }}
                      />
                      <DirectoryFilterChoices
                        choices={p.choices}
                        filter={f()}
                        rows={p.rows}
                        settings={p.settings}
                        change={(options) => p.update(f().id, { options })}
                      />
                      <Button
                        id={"directory-filter-remove-" + f().id}
                        title={caption("移除筛选条件")}
                        icon="close"
                        onPress={() => {
                          p.remove(f().id);
                          requestAnimationFrame(() => add?.focus());
                        }}
                        style={{ height: 32, width: 28, paddingHorizontal: 0 }}
                      />
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          )}
        </If>
        <View style={{ ...row, gap: 8, borderTopWidth: 1, borderColor: colors().line, paddingTop: 8 }}>
          <Button
            id="directory-filter-add"
            label={caption("添加条件")}
            icon="add"
            bind={(v) => (add = v)}
            disabled={p.items.length >= (p.fields ?? directoryFilterFields).size}
            onPress={p.add}
          />
          <Button
            id="directory-filter-clear"
            label={caption("清空条件")}
            icon="delete"
            disabled={!p.items.length}
            onPress={() => {
              p.clear();
              add?.focus();
            }}
          />
        </View>
      </View>
    </DropdownPopover>
  );
}
