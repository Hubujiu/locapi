import { View, type JSX } from "nsh";
import { Label, Toggle, colors, row, caption } from "./controls";

export { Toggle };

export function SettingRow(p: { label: string; children: JSX.Element }) {
  return (
    <View
      style={{
        ...row,
        justifyContent: "space-between",
        flexWrap: "wrap",
        minHeight: 54,
        gap: 8,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderColor: colors().line,
      }}
    >
      <Label wrap style={{ flex: 1, minWidth: 80 }}>
        {caption(p.label)}
      </Label>
      {p.children}
    </View>
  );
}
