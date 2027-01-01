import { Scroll, View, signal, type ViewRef, type ViewStyle } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { cornerRadius, disabledControl } from "./theme";
import { Label, caption, colors, points, row } from "./controls";
import { reduceAppMotion } from "./Motion";

const gap = 4;
const inset = 4;
const labelWidth = (label: string) =>
  Math.ceil(
    Array.from(caption(label)).reduce(
      (width, char) => width + points(/[^\x00-\x7f]/.test(char) ? 14 : 8),
      0,
    ),
  ) + 24;

export type Segment = {
  key: string;
  label: string;
  id?: string;
  disabled?: boolean;
};

export const segmentedTabsWidth = (items: readonly Segment[], compact = false) =>
  items.reduce((width, item) => width + labelWidth(item.label) - (compact ? 8 : 0), 0) +
  gap * Math.max(0, items.length - 1) +
  inset * 2;

export function SegmentedTabs(p: {
  id?: string;
  items: readonly Segment[];
  selected: string;
  onSelect: (key: string) => void;
  label: string;
  highlightId?: string;
  stretch?: boolean;
  compact?: boolean;
  scrollable?: boolean;
  onMeasure?: (width: number) => void;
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
    Math.max(p.compact ? 32 : 36, points(14) + 16);
  const pillHeight = () => trackHeight() - inset * 2;

  function select(key: string) {
    if (p.items.find(item => item.key === key)?.disabled) return;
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
      onLayout={p.onMeasure ? (e) => p.onMeasure?.(e.bounds.size.width) : undefined}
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
                flex: p.stretch ? 1 : undefined,
                paddingHorizontal: p.compact ? 8 : 12,
                flexShrink: 0,
                justifyContent: "center",
                borderRadius: cornerRadius,
                backgroundColor: "transparent",
                cursor: item().disabled ? "default" : "pointer",
                ...(item().disabled ? disabledControl() : { opacity: 1 }),
              }}
              focusVisibleStyle={{
                outlineWidth: 2,
                outlineColor: colors().blue,
                outlineOffset: 1,
                borderRadius: cornerRadius,
                zIndex: 2,
              }}
            >
              <Label
                size={14}
                color={
                  isSelected() ? colors().link : hover() === item().key
                    ? colors().text
                    : colors().muted
                }
                style={{
                  fontWeight: isSelected() ? "500" : "400",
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
