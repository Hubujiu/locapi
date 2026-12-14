import { View, cleanup, computed, signal, type InputRef } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import type { variableRows } from "../../src/shared/variable-definitions.js";
import {
  Button,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { PagePagination, SearchField } from "./primitives";

export type Variable = ReturnType<typeof variableRows>[number];
const blankVariable: Variable = {
  key: "",
  description: "",
  initialValue: "",
  initialExplicit: false,
  currentValue: "",
  currentSet: true,
};
const frameRadius = cornerRadius + 3;
const frameBorder = 1;
export const tableFrame = () => ({
  borderWidth: frameBorder,
  borderColor: colors().line,
  borderRadius: frameRadius,
  backgroundColor: colors().bg,
  overflow: "hidden" as const,
});
export const tableRow = () => ({
  ...row,
  paddingHorizontal: 10,
  minHeight: 38,
  gap: 8,
  borderTopWidth: 1,
  borderColor: colors().line,
});
export const tableHeader = () => ({
  ...tableRow(),
  minHeight: 34,
  borderTopWidth: 0,
  backgroundImage: colors().headerFill,
});
export const tableField = {
  flex: 1,
  minWidth: 0,
  paddingHorizontal: 0,
  backgroundColor: "transparent",
  borderWidth: 0,
};

// Keep the inset inside the hover/focus background, as in the Body form.
const variableRow = { paddingHorizontal: 0, paddingRight: 8, gap: 0 };
const variableColumn = { flex: 1, minWidth: 0, paddingHorizontal: 10 };
const variableField = {
  ...tableField,
  ...variableColumn,
  height: undefined,
  alignSelf: "stretch" as const,
};

export function VariableTable(p: {
  label?: string;
  rows: Variable[];
  change: (rows: Variable[]) => void;
  disabled?: boolean;
  bindSearch?: (ref: InputRef) => void;
}) {
  const search = signal("");
  const page = signal(0);
  const editing = signal<number | null>(null);
  const pageSize = 30;
  let live = true;
  const names = new Map<number, InputRef>();
  cleanup(() => {
    live = false;
  });
  const indices = computed(() => {
    const needle = search().trim().toLowerCase();
    if (!needle)
      return Array.from(
        { length: Math.min(p.rows.length + 1, 10000) },
        (_, index) => index,
      );
    return p.rows.flatMap((item, index) =>
      index === editing() ||
      (item.key + " " + item.description).toLowerCase().includes(needle)
        ? [index]
        : [],
    );
  });
  const entry = (index: number) => p.rows[index] ?? blankVariable;
  function update(index: number, patch: Partial<Variable>) {
    if (
      p.disabled ||
      index > p.rows.length ||
      (index === p.rows.length && index >= 10000)
    )
      return;
    const rows = p.rows.slice();
    rows[index] = { ...entry(index), ...patch };
    p.change(rows);
  }
  const pageIndex = () =>
    Math.min(page(), Math.floor(Math.max(0, indices().length - 1) / pageSize));
  const visibleIndices = computed(() =>
    indices().slice(pageIndex() * pageSize, (pageIndex() + 1) * pageSize),
  );
  function add() {
    search.set("");
    page.set(Math.floor(p.rows.length / pageSize));
    requestAnimationFrame(() => {
      if (!live || p.disabled) return;
      const input = names.get(p.rows.length);
      input?.focus();
      input?.reveal({
        vertical: "nearest",
        horizontal: "nearest",
        animated: false,
      });
    });
  }
  return (
    <View testID="variable-table" style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <If when={!!p.label}>{() => <Label bold>{p.label}</Label>}</If>
        <SearchField
          id="variable-search"
          label="搜索变量名、描述"
          placeholder="搜索变量名、描述"
          style={{
            flex: p.label ? undefined : 1,
            width: p.label ? 180 : undefined,
            maxWidth: "100%",
          }}
          value={search()}
          disabled={p.disabled}
          bind={p.bindSearch}
          change={(value) => {
            search.set(value);
            page.set(0);
          }}
        />
        <If when={!!p.label}>{() => <View style={{ flex: 1 }} />}</If>
        <Button
          id="add-variable"
          label="新增变量"
          icon="add"
          outline
          disabled={p.disabled || p.rows.length >= 10000}
          onPress={add}
        />
      </View>
      <View style={tableFrame()}>
        <View style={{ ...tableHeader(), ...variableRow }}>
          <Label size={12} bold color={colors().secondary} style={variableColumn}>
            变量名
          </Label>
          <View style={{ ...row, ...variableColumn, gap: 4 }}>
            <Label size={12} bold color={colors().secondary}>
              变量值
            </Label>
            <View
              focusable
              accessibilityLabel={caption("用 {{变量名}} 引用变量值")}
              tooltip={
                <TooltipBubble text={caption("用 {{变量名}} 引用变量值")} />
              }
            >
              <Glyph name="info" size={12} color={colors().muted} />
            </View>
          </View>
          <Label size={12} bold color={colors().secondary} style={variableColumn}>
            描述
          </Label>
          <View style={{ width: 28 }} />
        </View>
        <Each of={visibleIndices()} key={(index) => index}>
          {(index) => {
            cleanup(() => names.delete(index()));
            return (
              <View
                style={{ ...tableRow(), ...variableRow }}
                onFocusIn={() => editing.set(index())}
                onFocusOut={() => {
                  if (editing() === index()) editing.set(null);
                }}
              >
                <Field
                  cell
                  id={"environment-variable-name-" + index()}
                  label="变量名"
                  placeholder="变量名"
                  maxLength={200}
                  style={{
                    ...variableField,
                    borderBottomLeftRadius:
                      index() === visibleIndices().at(-1) ? frameRadius - frameBorder : 0,
                  }}
                  disabled={p.disabled}
                  value={entry(index()).key}
                  bind={(ref) => names.set(index(), ref)}
                  change={(key) => update(index(), { key })}
                />
                <Field
                  cell
                  id={"environment-variable-value-" + index()}
                  label="变量值"
                  placeholder="变量值"
                  style={variableField}
                  disabled={p.disabled}
                  value={
                    typeof entry(index()).currentValue === "string"
                      ? (entry(index()).currentValue as string)
                      : (JSON.stringify(entry(index()).currentValue) ?? "")
                  }
                  change={(value) =>
                    update(index(), {
                      currentSet: true,
                      currentValue: value,
                      ...(!entry(index()).initialExplicit
                        ? { initialValue: value }
                        : {}),
                    })
                  }
                />
                <Field
                  cell
                  id={"environment-variable-description-" + index()}
                  label="描述"
                  placeholder="描述"
                  maxLength={4000}
                  style={variableField}
                  disabled={p.disabled}
                  value={entry(index()).description}
                  change={(description) => update(index(), { description })}
                />
                <If
                  when={index() < p.rows.length}
                  else={<View style={{ width: 28 }} />}
                >
                  {() => (
                    <Button
                      id={"remove-variable-" + index()}
                      title="删除变量"
                      icon="nav-trash"
                      disabled={p.disabled}
                      style={{ width: 28 }}
                      onPress={() => {
                        editing.set(null);
                        p.change(p.rows.filter((_, i) => i !== index()));
                      }}
                    />
                  )}
                </If>
              </View>
            );
          }}
        </Each>
        <If when={!indices().length}>
          {() => (
            <Label
              color={colors().muted}
              style={{
                ...tableRow(),
                paddingVertical: 10,
                textAlign: "center",
              }}
            >
              未找到变量
            </Label>
          )}
        </If>
      </View>
      <If when={indices().length > pageSize}>
        {() => (
          <PagePagination
            compact
            page={pageIndex() + 1}
            totalPages={Math.ceil(indices().length / pageSize)}
            totalItems={indices().length}
            onChange={(value) => page.set(value - 1)}
          />
        )}
      </If>
    </View>
  );
}
