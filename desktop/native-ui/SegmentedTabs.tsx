import { reduceMotion, signal, View, type ViewRef, type ViewStyle } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Label, caption, colors, points, row } from "./controls";
import { adjacentTab } from "./DesignTabs";
import { SPRING_BOUNCY_CSS } from "./Motion";

const gap = 6;
const inset = 3;
const labelWidth = (label: string) =>
  Math.ceil(
    Array.from(caption(label)).reduce(
      (width, char) => width + points(/[^\x00-\x7f]/.test(char) ? 13 : 7.75),
      0,
    ),
  ) + 18;

export type Segment = { key: string; label: string; id?: string };

export const segmentedTabsWidth = (items: readonly Segment[]) =>
  items.reduce((width, item) => width + labelWidth(item.label), 0) +
  gap * (items.length - 1) +
  inset * 2;

export function SegmentedTabs(p: {
  items: readonly Segment[];
  selected: string;
  onSelect: (key: string) => void;
  label: string;
  highlightId?: string;
  style?: ViewStyle;
}) {
  const hover = signal("");
  const buttons = new Map<string, ViewRef>();
  const index = () =>
    Math.max(
      0,
      p.items.findIndex((item) => item.key === p.selected),
    );
  const selected = () => p.items[index()];
  const left = () =>
    p.items
      .slice(0, index())
      .reduce((width, item) => width + labelWidth(item.label) + gap, inset);
  function select(key: string) {
    p.onSelect(key);
    const button = buttons.get(key);
    button?.focus();
    button?.reveal({
      horizontal: "nearest",
      vertical: "nearest",
      animated: false,
    });
  }
  const ink = () => colors().text;
  const tabStyle = (label: string) => ({
    ...row,
    width: labelWidth(label),
    height: 26,
    flexShrink: 0,
    justifyContent: "center" as const,
    borderRadius: cornerRadius - 1,
  });
  return (
    <View
      role="tablist"
      accessibilityLabel={caption(p.label)}
      style={{
        ...row,
        width: segmentedTabsWidth(p.items),
        height: 32,
        flexShrink: 0,
        paddingHorizontal: inset,
        borderRadius: cornerRadius,
        backgroundColor: colors().panel,
        gap,
        ...p.style,
      }}
    >
      <Each of={p.items} key={(item) => item.key}>
        {(item) => (
          <View
            testID={item().id}
            ref={(v) =>
              v ? buttons.set(item().key, v) : buttons.delete(item().key)
            }
            role="tab"
            accessibilityLabel={caption(item().label)}
            accessibilityState={{ selected: selected().key === item().key }}
            focusable={selected().key === item().key}
            captureKeys={["ArrowLeft", "ArrowRight", "Home", "End"]}
            onKeyDown={(e) => {
              const target = adjacentTab(
                p.items.map((tab) => tab.key),
                item().key,
                e.key,
              );
              if (target) select(target);
            }}
            onPress={() => select(item().key)}
            onMouseEnter={() => hover.set(item().key)}
            onMouseLeave={() => {
              if (hover() === item().key) hover.set("");
            }}
            style={{ ...tabStyle(item().label), cursor: "pointer" }}
            focusVisibleStyle={{
              outlineWidth: 2,
              outlineColor: colors().blue,
              outlineOffset: 1,
              zIndex: 2,
            }}
          >
            <Label
              color={
                hover() === item().key && selected().key !== item().key
                  ? colors().secondary
                  : colors().muted
              }
              style={{
                transitionProperty: reduceMotion() ? "none" : "color",
                transitionDuration: 120,
              }}
            >
              {caption(item().label)}
            </Label>
          </View>
        )}
      </Each>
      {/* The same clip reveals the white surface and the darker copy of every label. */}
      <View
        testID={p.highlightId}
        accessibilityElementsHidden
        style={{
          ...row,
          position: "absolute",
          left: 0,
          right: 0,
          top: 3,
          height: 26,
          paddingHorizontal: inset,
          gap,
          pointerEvents: "none",
          backgroundColor: colors().surface,
          boxShadow: colors().chromeShadow,
          clipPath: `inset(0 ${segmentedTabsWidth(p.items) - left() - labelWidth(selected().label)}px 0 ${left()}px round ${cornerRadius - 1}px)`,
          transitionProperty: reduceMotion() ? "none" : "clip-path",
          transitionTimingFunction: SPRING_BOUNCY_CSS,
        }}
      >
        <Each of={p.items} key={(item) => item.key}>
          {(item) => (
            <View style={tabStyle(item().label)}>
              <Label color={ink()} style={{ fontWeight: "500" }}>
                {caption(item().label)}
              </Label>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}
