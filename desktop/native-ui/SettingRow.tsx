import { View, type JSX } from "nsh";
import { Label, Toggle, colors, row, caption } from "./controls";

export { Toggle };

export function SettingRow(p: {
  label: string;
  description?: string;
  borderBottom?: boolean;
  children: JSX.Element;
}) {
  return (
    <View
      style={{
        ...row,
        justifyContent: "space-between",
        flexWrap: "wrap",
        minHeight: 54,
        gap: 10,
        paddingVertical: 10,
        borderBottomWidth: p.borderBottom === false ? 0 : 1,
        borderColor: colors().line,
      }}
    >
      <View style={{ flex: 1, minWidth: 120, gap: 2 }}>
        <Label wrap>{caption(p.label)}</Label>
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
