import { tableColumn } from "../theme";
import { View, type JSX } from "nsh";
import { colors, row } from "../controls";

export function FormCell(p: {
  width: number;
  first?: boolean;
  compact?: boolean;
  heading?: boolean;
  editing?: boolean;
  center?: boolean;
  id?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      role={p.heading ? "columnheader" : "cell"}
      testID={p.id}
      hoverStyle={
        p.heading || p.editing || p.compact
          ? undefined
          : {
              backgroundColor:
                colors().bg === "#ffffff"
                  ? "rgba(59,91,219,0.03)"
                  : "rgba(99,128,255,0.06)",
            }
      }
      style={{
        ...row,
        flexShrink: 0,
        width: p.width,
        minWidth: 0,
        height: "100%",
        overflow: "hidden",
        justifyContent: p.center ? "center" : "flex-start",
        paddingHorizontal: p.editing ? 0 : p.compact ? 2 : tableColumn.paddingHorizontal,
        borderLeftWidth: p.first ? 0 : 1,
        borderColor: colors().line,
      }}
    >
      {p.children}
    </View>
  );
}
