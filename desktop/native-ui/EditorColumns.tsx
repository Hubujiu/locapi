import { signal, View, type JSX } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { colors } from "./controls";

export function EditorColumns(p: {
  id?: string;
  leftWidth?: number;
  left: JSX.Element;
  right: JSX.Element;
}) {
  const width = signal(840);
  const stacked = () => width() < 500;
  return (
    <View
      testID={p.id}
      onLayout={(event) => width.set(event.bounds.size.width)}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        flexDirection: stacked() ? "column" : "row",
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flex: stacked() || p.leftWidth === undefined ? 1 : undefined,
          width:
            !stacked() && p.leftWidth !== undefined
              ? Math.min(p.leftWidth, Math.round(width() * 0.42))
              : undefined,
          minHeight: 0,
          minWidth: 0,
          borderRightWidth: stacked() ? 0 : 1,
          borderBottomWidth: stacked() ? 1 : 0,
          borderColor: colors().line,
        }}
      >
        {p.left}
      </View>
      <View style={{ flex: stacked() ? 1.35 : 1, minHeight: 0, minWidth: 0 }}>
        {p.right}
      </View>
    </View>
  );
}
