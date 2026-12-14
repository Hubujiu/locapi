import { signal, View, type JSX, type ViewStyle } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  mockConditionParts,
  mockOperations,
  mockValueOptional,
} from "../../src/shared/mock-workspace-model.js";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";
import type { RecordData } from "./workspace";

export const mockChoices = (items: string[][]) =>
  items.map(([value, label]) => ({ value, label }));
export const mockBorder = () => ({
  borderWidth: 1,
  borderColor: colors().line,
  borderRadius: cornerRadius,
});
const groups = [
  ["headers", "Header"],
  ["query", "Query"],
  ["body", "Body"],
];
const legacyOps = [
  ["eq", "等于"],
  ["neq", "不等于"],
  ["contains", "包含"],
  ["exists", "存在"],
];
const cell = { flex: 1, minWidth: 0, height: 32 };

export function MockHoverAction(p: {
  id?: string;
  visible: boolean;
  subtleIdle?: boolean;
  title: string;
  label?: string;
  icon?: string;
  size?: number;
  color?: string;
  pill?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  hoverStyle?: ViewStyle;
  bind?: (view: any) => void;
  onPress: () => void;
}) {
  const focused = signal(false);
  const show = () => p.visible || focused();
  const interactive = () => show() || Boolean(p.subtleIdle);
  return (
    <Button
      id={p.id}
      bind={p.bind}
      title={caption(p.title)}
      label={p.label ? caption(p.label) : undefined}
      icon={p.icon}
      size={p.size ?? (p.label ? 12 : 14)}
      color={p.color ?? colors().secondary}
      disabled={p.disabled}
      onFocusChange={focused.set}
      onPress={p.onPress}
      style={{
        height: p.pill ? 28 : 26,
        paddingHorizontal: p.pill ? 10 : p.label ? 7 : 5,
        gap: 5,
        borderRadius: cornerRadius,
        borderWidth: p.pill ? 1 : 0,
        borderColor: p.pill ? colors().line : "transparent",
        backgroundColor: p.pill ? colors().panel : "transparent",
        opacity: show() ? 1 : p.subtleIdle ? 0.72 : 0,
        pointerEvents: interactive() ? "auto" : "none",
        ...p.style,
      }}
      hoverStyle={
        p.hoverStyle ?? {
          backgroundColor: colors().hover,
        }
      }
    />
  );
}

function Table(p: { labels: string[]; children: JSX.Element }) {
  return (
    <View style={{ ...mockBorder(), overflow: "hidden" }}>
      <View
        style={{
          ...row,
          backgroundColor: colors().subtle,
          paddingHorizontal: 10,
          minHeight: 32,
          gap: 6,
        }}
      >
        <Each of={p.labels}>
          {(label) => (
            <Label
              color={colors().muted}
              size={12}
              style={{ flex: 1, minWidth: 0 }}
            >
              {caption(label())}
            </Label>
          )}
        </Each>
        <View style={{ width: 25 }} />
      </View>
      {p.children}
    </View>
  );
}
const tableRow = () => ({
  ...row,
  paddingHorizontal: 10,
  minHeight: 37,
  gap: 6,
  borderTopWidth: 1,
  borderColor: colors().line,
});
export function MockConditions(p: {
  rule: RecordData;
  change: (items: RecordData[]) => void;
}) {
  const entries = () => p.rule.conditions as RecordData[];
  const groupOptions = () =>
    mockChoices(
      p.rule.kind === "legacy" ? [...groups, ["method", "Method"]] : groups,
    );
  function change(i: number, patch: RecordData) {
    const next = entries().slice(),
      before = next[i] || {};
    next[i] = {
      ...mockConditionParts(before),
      op: before.op || "",
      value: before.value ?? "",
      ...patch,
    };
    p.change(next);
  }
  return (
    <Table labels={["参数类型", "参数名", "条件", "参数值"]}>
      <Each
        of={Array.from(
          { length: Math.min(entries().length + 1, 50) },
          (_, i) => i,
        )}
        key={(i) => i}
      >
        {(i) => {
          const hovered = signal(false);
          const item = () => entries()[i()] || {};
          const parts = () => mockConditionParts(item());
          return (
            <View
              style={tableRow()}
              onMouseEnter={() => hovered.set(true)}
              onMouseLeave={() => hovered.set(false)}
            >
              <Choice
                id={"mock-condition-type-" + i()}
                label="参数类型"
                value={parts().group}
                options={[{ value: "", label: "请选择" }, ...groupOptions()]}
                change={(group) => change(i(), { group })}
                style={cell}
              />
              <Field
                id={"mock-condition-name-" + i()}
                label="参数名"
                value={parts().name}
                disabled={parts().group === "method"}
                change={(name) => change(i(), { name })}
                style={cell}
              />
              <Choice
                id={"mock-condition-op-" + i()}
                label="条件运算符"
                value={item().op || ""}
                options={[
                  { value: "", label: "请选择" },
                  ...mockChoices(
                    p.rule.kind === "legacy" ? legacyOps : mockOperations,
                  ),
                ]}
                change={(op) => change(i(), { op })}
                style={cell}
              />
              <Field
                id={"mock-condition-value-" + i()}
                label="参数值"
                value={String(item().value ?? "")}
                disabled={mockValueOptional(item().op)}
                change={(value) => change(i(), { value })}
                style={cell}
              />
              <MockHoverAction
                id={"mock-condition-remove-" + i()}
                visible={hovered() && i() < entries().length}
                title="移除此触发条件"
                icon="delete"
                disabled={i() === entries().length}
                onPress={() =>
                  p.change(entries().filter((_, index) => index !== i()))
                }
              />
            </View>
          );
        }}
      </Each>
    </Table>
  );
}
