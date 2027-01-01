import { View, type JSX } from "nsh";
import { Label, Toggle, colors, row, caption } from "../controls";

export { Toggle };

export function SettingRow(p: {
  label: string;
  description?: string;
  compact?: boolean;
  minHeight?: number;
  borderBottom?: boolean;
  children: JSX.Element;
}) {
  return (
    <View
      style={{
        ...row,
        justifyContent: "space-between",
        flexWrap: "wrap",
        alignContent: "center",
        minHeight: p.minHeight ?? (p.compact ? 45 : 54),
        gap: 10,
        paddingHorizontal: p.compact ? 10 : undefined,
        paddingVertical: p.compact ? 6 : 10,
        borderBottomWidth: p.borderBottom === false ? 0 : 1,
        borderColor: colors().line,
      }}
    >
      <View style={{ flex: 1, minWidth: p.compact ? 0 : 120, gap: 4 }}>
        <Label wrap style={{ fontWeight: "500" }}>{caption(p.label)}</Label>
        <If when={Boolean(p.description)}>
          {() => (
            <Label size={12} wrap color={colors().muted}>
              {caption(p.description!)}
            </Label>
          )}
        </If>
      </View>
      {p.children}
    </View>
  );
}
