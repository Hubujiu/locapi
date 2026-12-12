import { Scroll, View, signal, type ViewRef, type ViewStyle } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Label, caption, colors, points, row } from "./controls";
import { reduceAppMotion } from "./Motion";

const gap = 4;
const inset = 3;
const labelWidth = (label: string) =>
  Math.ceil(
    Array.from(caption(label)).reduce(
      (width, char) => width + points(/[^\x00-\x7f]/.test(char) ? 13 : 7.75),
      0,
    ),
  ) + 24;

export type Segment = {
  key: string;
  label: string;
  id?: string;
  disabled?: boolean;
};

export const segmentedTabsWidth = (items: readonly Segment[]) =>
  items.reduce((width, item) => width + labelWidth(item.label), 0) +
  gap * Math.max(0, items.length - 1) +
  inset * 2;

export function SegmentedTabs(p: {
  id?: string;
  items: readonly Segment[];
  selected: string;
  onSelect: (key: string) => void;
  label: string;
  highlightId?: string;
  compact?: boolean;
  scrollable?: boolean;
  style?: ViewStyle;
}) {
  const hover = signal("");
  const buttons = new Map<string, ViewRef>();
  const index = () =>
    Math.max(
      0,
      p.items.findIndex((item) => item.key === p.selected),
    );
  const selected = () => p.items[index()] ?? p.items[0];
  const trackHeight = () =>
    Math.max(p.compact ? 28 : 32, points(p.compact ? 12 : 13) + (p.compact ? 14 : 18));
  const pillHeight = () => trackHeight() - inset * 2;

  function select(key: string) {
    p.onSelect(key);
    const button = buttons.get(key);
    button?.focus();
    requestAnimationFrame(() => {
      const target = buttons.get(key);
      target?.focus();
      target?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceAppMotion(),
      });
    });
  }

  const tabsEl = () => (
    <Tabs
      testID={p.id}
      orientation="horizontal"
      accessibilityLabel={caption(p.label)}
      indicatorStyle={{
        top: inset,
        bottom: inset,
        borderRadius: cornerRadius + 1,
        backgroundColor: colors().navActive,
        boxShadow: colors().chromeShadow,
      }}
      style={{
        ...row,
        height: trackHeight(),
        flexShrink: 0,
        paddingHorizontal: inset,
        paddingVertical: inset,
        borderRadius: cornerRadius + 4,
        backgroundColor: colors().track,
        gap,
        ...(p.scrollable ? undefined : p.style),
      }}
    >
      <If when={Boolean(p.highlightId)}>
        {() => (
          <View
            testID={p.highlightId}
            accessibilityElementsHidden
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: 1,
              height: 1,
              opacity: 0,
              pointerEvents: "none",
            }}
          />
        )}
      </If>
      <Each of={p.items} key={(item) => item.key}>
        {(item) => {
          const isSelected = () => selected()?.key === item().key;
          return (
            <Tab
              testID={item().id}
              ref={(v) =>
                v ? buttons.set(item().key, v) : buttons.delete(item().key)
              }
              selected={isSelected()}
              disabled={item().disabled}
              hitSlop={{ top: 2, bottom: 2 }}
              accessibilityLabel={caption(item().label)}
              onPress={() => select(item().key)}
              onMouseEnter={() => hover.set(item().key)}
              onMouseLeave={() => {
                if (hover() === item().key) hover.set("");
              }}
              style={{
                ...row,
                height: pillHeight(),
                paddingHorizontal: p.compact ? 9 : 11,
                flexShrink: 0,
                justifyContent: "center",
                borderRadius: cornerRadius - 1,
                backgroundColor: "transparent",
                cursor: item().disabled ? "default" : "pointer",
                opacity: item().disabled ? 0.48 : 1,
              }}
              focusVisibleStyle={{
                outlineWidth: 2,
                outlineColor: colors().blue,
                outlineOffset: 1,
                borderRadius: cornerRadius - 1,
                zIndex: 2,
              }}
            >
              <Label
                size={p.compact ? 12 : 13}
                color={
                  isSelected() ? colors().link : hover() === item().key
                    ? colors().text
                    : colors().muted
                }
                style={{
                  fontWeight: isSelected() ? "600" : "400",
                  transitionProperty: reduceAppMotion() ? "none" : "color",
                  transitionDuration: reduceAppMotion() ? 0 : 140,
                }}
              >
                {caption(item().label)}
              </Label>
            </Tab>
          );
        }}
      </Each>
    </Tabs>
  );

  if (p.scrollable) {
    return (
      <Scroll
        horizontal
        scrollbar={false}
        style={{
          maxWidth: "100%",
          flexShrink: 1,
          minWidth: 0,
          ...p.style,
        }}
      >
        {tabsEl()}
      </Scroll>
    );
  }
  return tabsEl();
}
