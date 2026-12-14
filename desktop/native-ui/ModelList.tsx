import { View, Scroll, computed, signal, effect, type JSX, type ViewRef } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  modelFolderPath,
  orderedModelItems,
} from "../../src/shared/model-folders.js";
import {
  Button,
  Check,
  Label,
  Glyph,
  MenuChoice,
  colors,
  row,
  caption,
} from "./controls";
import { SearchField, PagePagination, EmptyState } from "./primitives";
import { DirectoryColumnsMenu } from "./DirectoryListMenus";
import { createTableState } from "./directory-list-state";
import type { RecordData } from "./workspace";

const columns = [
  ["name", "名称"],
  ["alias", "别名"],
  ["createdBy", "创建人"],
  ["createdAt", "创建时间"],
  ["updatedBy", "最后修改人"],
  ["updatedAt", "修改时间"],
  ["folder", "模型目录"],
];
const keyOf = (m: RecordData) => m.id || m.name;
const width = (field: string) => (field.endsWith("At") ? 200 : 160);
function timestamp(value: unknown) {
  if (!value || (typeof value !== "number" && typeof value !== "string"))
    return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(
      "-",
    ) +
    " " +
    [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(":")
  );
}

export function ModelList(p: {
  models: RecordData[];
  folders: RecordData[];
  query: string;
  narrow: boolean;
  changeQuery: (v: string) => void;
  edit: (m: RecordData) => void;
  apply?: (m: RecordData) => void;
  filterCount: number;
  filterMenu: JSX.Element;
}) {
  const state = createTableState(columns);
  const shown = computed(() =>
    state.columns().filter(([key]) => !state.hidden().has(key)),
  );
  const ordered = computed(() => {
    const rows = p.models.map((model) => ({
      model,
      values: {
        name: model.name,
        alias: model.alias || "",
        createdBy: model.createdBy || "local",
        updatedBy: model.updatedBy || "local",
        createdAt: timestamp(model.createdAt),
        updatedAt: timestamp(model.updatedAt),
        folder: model.folderId
          ? modelFolderPath(p.folders, model.folderId)
          : "根目录",
      } as Record<string, string>,
    }));
    const sort = state.sort();
    if (!sort)
      return orderedModelItems(
        rows,
        (v: (typeof rows)[number]) => v.model.sort,
      ) as typeof rows;
    return rows.sort(
      (a, b) =>
        sort.direction *
        String(a.values[sort.key]).localeCompare(String(b.values[sort.key])),
    );
  });
  const pages = () => Math.max(1, Math.ceil(ordered().length / state.size()));
  const page = () => Math.min(state.page(), pages());
  const rows = computed(() =>
    ordered().slice((page() - 1) * state.size(), page() * state.size()),
  );
  const keys = computed(() => rows().map((v) => keyOf(v.model)));
  const checked = () => keys().filter((k) => state.selected().has(k)).length;
  effect(() => {
    p.models;
    state.page.set(1);
    state.selected.set(new Set<string>());
  });
  function sortBy(key: string) {
    const prev = state.sort();
    state.sort.set(
      prev?.key !== key
        ? { key, direction: 1 }
        : prev.direction === 1
          ? { key, direction: -1 }
          : null,
    );
    state.page.set(1);
  }
  let search: ViewRef | undefined;
  const clear = () => {
    p.changeQuery("");
    search?.focus();
  };
  const id = () => (p.narrow ? "dictionary-model-search" : "models-search");
  const emptyFilter = () => !!p.query.trim() || !!p.filterCount;
  const gridWidth = signal(0);
  const totalWidth = () =>
    Math.max(
      gridWidth(),
      40 + shown().reduce((n, [k]) => n + width(k), 0) + (p.apply ? 140 : 0),
    );
  return (
    <View style={{ gap: 12, minWidth: 0 }}>
      <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
        <SearchField
          id={id()}
          label="搜索模型名称或别名"
          placeholder="搜索模型名称/别名"
          height={34}
          bind={(v) => (search = v)}
          value={p.query}
          change={p.changeQuery}
          clearId={id() + "-clear"}
          clearLabel="清空模型搜索"
          cancel={p.query ? clear : undefined}
          onClear={clear}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            width: 160,
            maxWidth: 276,
            backgroundColor: colors().bg,
          }}
        />
        {p.filterMenu}
        <View style={{ flex: 1 }} />
        <If when={state.selected().size > 0}>
          {() => (
            <Button
              label={"已选 " + state.selected().size + " 项 · 清除"}
              onPress={() => state.selected.set(new Set<string>())}
            />
          )}
        </If>
        <DirectoryColumnsMenu
          columns={state.columns()}
          hidden={state.hidden()}
          change={state.showColumn}
          move={state.moveColumn}
        />
      </View>
      <View
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
        }}
        onLayout={(e) => gridWidth.set(e.bounds.size.width - 2)}
      >
        <Scroll
          horizontal
          testID="models-grid"
          focusable
          role="group"
          accessibilityLabel={caption("模型列表")}
          style={{
            height:
              37 + rows().length * 42 + (totalWidth() > gridWidth() ? 9 : 0),
          }}
        >
          <View style={{ width: totalWidth() }}>
            <View
              style={{ ...row, height: 37, backgroundColor: colors().subtle }}
            >
              <View style={{ width: 40, alignItems: "center" }}>
                <Check
                  layout="row"
                  id="models-select-page"
                  label="选择当前页"
                  checked={!!keys().length && checked() === keys().length}
                  indeterminate={checked() > 0 && checked() < keys().length}
                  disabled={!keys().length}
                  onChange={(on) => state.chooseRows(keys(), on)}
                />
              </View>
              <Each of={shown()} key={(c) => c[0]}>
                {(c) => (
                  <Button
                    id={"models-sort-" + c()[0]}
                    title={c()[1] + "排序"}
                    selected={state.sort()?.key === c()[0]}
                    onPress={() => sortBy(c()[0])}
                    style={{
                      width: width(c()[0]),
                      height: 36,
                      justifyContent: "space-between",
                      paddingHorizontal: 10,
                    }}
                  >
                    <Label size={13} color={colors().secondary}>
                      {c()[1]}
                    </Label>
                    <If
                      when={state.sort()?.key === c()[0]}
                      else={
                        <View>
                          <View style={{ transform: [{ rotate: "180deg" }] }}>
                            <Glyph
                              name="chevron-down"
                              exactSize
                              size={9}
                              color={colors().muted}
                            />
                          </View>
                          <Glyph
                            name="chevron-down"
                            exactSize
                            size={9}
                            color={colors().muted}
                          />
                        </View>
                      }
                    >
                      {() => (
                        <Glyph
                          name={
                            state.sort()?.direction === 1
                              ? "arrow-up"
                              : "arrow-down"
                          }
                          color={colors().blue}
                          size={13}
                        />
                      )}
                    </If>
                  </Button>
                )}
              </Each>
              <If when={!!p.apply}>
                <Label
                  size={13}
                  color={colors().secondary}
                  style={{ paddingLeft: 10 }}
                >
                  操作
                </Label>
              </If>
            </View>
            <Each of={rows()} key={(r) => keyOf(r.model)}>
              {(r) => (
                <View
                  style={{
                    ...row,
                    height: 42,
                    borderTopWidth: 1,
                    borderColor: colors().line,
                    backgroundColor: state.selected().has(keyOf(r().model))
                      ? colors().panel
                      : colors().bg,
                  }}
                >
                  <View style={{ width: 40, alignItems: "center" }}>
                    <Check
                      layout="row"
                      label={"选择模型 " + r().model.name}
                      checked={state.selected().has(keyOf(r().model))}
                      onChange={(on) =>
                        state.chooseRows([keyOf(r().model)], on)
                      }
                    />
                  </View>
                  <Each of={shown()} key={(c) => c[0]}>
                    {(c) => (
                      <If
                        when={c()[0] === "name"}
                        else={
                          <View
                            style={{
                              ...row,
                              width: width(c()[0]),
                              gap: 6,
                              paddingHorizontal: 10,
                            }}
                          >
                            <If when={c()[0].endsWith("By")}>
                              <Glyph
                                name="user-circle"
                                size={20}
                                color={colors().muted}
                              />
                            </If>
                            <Label size={13} style={{ flexShrink: 1 }}>
                              {r().values[c()[0]] || "—"}
                            </Label>
                          </View>
                        }
                      >
                        {() => (
                          <Button
                            title={"编辑模型 " + r().model.name}
                            label={r().model.name}
                            color={colors().link}
                            style={{
                              width: width("name"),
                              justifyContent: "flex-start",
                              paddingHorizontal: 10,
                            }}
                            onPress={() => p.edit(r().model)}
                          />
                        )}
                      </If>
                    )}
                  </Each>
                  <If when={!!p.apply}>
                    {() => (
                      <Button
                        label="应用到当前接口"
                        onPress={() => p.apply?.(r().model)}
                      />
                    )}
                  </If>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
        <If when={!rows().length}>
          {() => (
            <EmptyState
              liveRegion="polite"
              icon={emptyFilter() ? "search" : "model"}
              title={emptyFilter() ? "无匹配的模型或目录" : "暂无数据模型"}
              style={{ minHeight: 156 }}
            />
          )}
        </If>
      </View>
      <If when={!!rows().length}>
        {() => (
          <PagePagination
            id="models-pagination"
            itemIdPrefix="models-page"
            label="模型列表分页"
            currentPageOnly={pages() === 1}
            centered
            page={page()}
            totalPages={pages()}
            totalItems={ordered().length}
            totalSuffix="条数据"
            onChange={state.page.set}
            trailing={
              <MenuChoice
                id="models-page-size"
                label="每页条数"
                value={String(state.size())}
                options={[10, 20, 50, 100].map((n) => ({
                  value: String(n),
                  label: n + " " + caption("条/页"),
                }))}
                change={(v) => {
                  state.size.set(Number(v));
                  state.page.set(1);
                }}
                style={{
                  width: 112,
                  height: 32,
                  borderWidth: 1,
                  borderColor: colors().line,
                  borderRadius: cornerRadius,
                }}
              />
            }
          />
        )}
      </If>
    </View>
  );
}
