import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Scroll,
  Text,
  View,
  cleanup,
  computed,
  effect,
  signal,
  windowSize,
  type ScrollRef,
  type ViewRef,
  type ViewStyle,
} from "nsh";
import { Tab, Tabs } from "nsh/base";
import { reduceAppMotion } from "./Motion";
import {
  Button,
  DropdownItem,
  DropdownMenu,
  DualGlyph,
  Label,
  StatusDot,
  TooltipBubble,
  caption,
  colors,
  points,
  row,
} from "./controls";

export type UnderlineTabItem = {
  key: string;
  label: string;
  id?: string;
  title?: string;
  tooltip?: string;
  icon?: string;
  count?: number;
  status?: string;
  disabled?: boolean;
};

export function UnderlineTabs(p: {
  items: readonly UnderlineTabItem[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  id?: string;
  prefix?: string;
  height?: number;
  gap?: number;
  inset?: number;
  fontSize?: number;
  tabPadding?: number;
  iconSize?: number;
  overflow?: boolean;
  overflowLabel?: string;
  borderBottom?: boolean;
  style?: ViewStyle;
  listStyle?: ViewStyle;
  onBindTab?: (key: string, node: ViewRef | undefined) => void;
}) {
  const viewport = signal(0);
  const scrollWidth = signal(0);
  const scrollOffset = signal(0);
  const widths = signal<Record<string, number>>({});
  const overflowOpen = signal(false);
  const focusRequest = signal<string>();
  const refs = new Map<string, ViewRef>();
  let scroller: ScrollRef | undefined;
  let menuSelection: string | undefined;

  const gap = () => p.gap ?? 4;
  const inset = () => p.inset ?? 0;
  const height = () => p.height ?? 42;
  const fontSize = () => p.fontSize ?? 13;
  const tabPadding = () => p.tabPadding ?? 10;
  const prefix = () => p.prefix ?? "";

  const itemTitle = (item: UnderlineTabItem) =>
    item.title ??
    caption(item.label) +
      (item.count == null ? "" : " (" + item.count + ")") +
      (item.status ? " · " + caption(item.status) : "");

  const positions = computed(() => {
    let start = inset();
    const spacing = gap();
    return p.items.map((item) => {
      const size = widths()[item.key] || 0;
      const end = start + size;
      const position = { item, start, end, size };
      start = end + spacing;
      return position;
    });
  });

  const total = () => (positions().at(-1)?.end ?? 0) + inset();
  const measured = () => positions().every(({ size }) => size > 0);
  const ready = () => Boolean(p.overflow) && scrollWidth() > 0 && measured();
  const more = () =>
    Boolean(p.overflow) && viewport() > 0 && total() > viewport() + 1;
  const trailingSpace = () => {
    const last = positions().at(-1);
    return more() && last ? Math.max(0, scrollWidth() - last.size - gap()) : 0;
  };
  const clipped = computed(() =>
    ready() && more()
      ? positions()
          .filter(
            ({ start, end }) =>
              start < scrollOffset() - 1 ||
              end > scrollOffset() + scrollWidth() + 1,
          )
          .map(({ item }) => item)
      : [],
  );
  const hidden = (key: string) => clipped().some((item) => item.key === key);

  function reveal(key: string) {
    if (p.overflow) {
      if (!ready() || !scroller) return;
      const tabs = positions();
      const selected = tabs.findIndex(({ item }) => item.key === key);
      if (more() && selected >= 0 && !hidden(key)) return;
      let start = 0;
      if (more() && selected >= 0) {
        let first = selected;
        while (
          first > 0 &&
          tabs[selected].end - tabs[first - 1].start <= scrollWidth() + 1
        )
          first--;
        start = Math.max(0, tabs[first].start - inset());
      }
      scroller.scrollTo({ x: start, animated: false });
      return;
    }
    requestAnimationFrame(() => {
      if (p.value !== key) return;
      refs.get(key)?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceAppMotion(),
      });
    });
  }

  effect(() => {
    const key = p.value;
    if (p.overflow) {
      if (!ready() || !viewport()) return;
      const timer = setTimeout(() => reveal(key), 16);
      cleanup(() => clearTimeout(timer));
      return;
    }
    reveal(key);
  });

  effect(() => {
    const key = focusRequest();
    if (!key || p.value !== key) return;
    if (p.overflow && (!ready() || hidden(key))) return;
    const timer = setTimeout(() => {
      refs.get(key)?.focus();
      focusRequest.set(undefined);
    }, 24);
    cleanup(() => clearTimeout(timer));
  });

  cleanup(() => {
    refs.clear();
  });

  function measure(key: string, size: number) {
    if (widths()[key] !== size) widths.set({ ...widths(), [key]: size });
  }

  function select(key: string, focus = false) {
    p.onChange(key);
    if (focus) {
      focusRequest.set(key);
      requestAnimationFrame(() => reveal(key));
    }
  }

  const idleColor = () => colors().muted;
  const hoverColor = () => colors().text;
  const activeColor = () => colors().link;

  return (
    <View
      testID={p.id}
      onLayout={(e) => {
        viewport.set(e.bounds.size.width);
        if (!p.overflow) reveal(p.value);
      }}
      style={{
        ...row,
        height: height(),
        flexShrink: 0,
        minWidth: 0,
        borderBottomWidth: p.borderBottom === false ? 0 : 1,
        borderColor: colors().line,
        ...p.style,
      }}
    >
      <Scroll
        ref={(v) => (scroller = v)}
        onLayout={(e) => scrollWidth.set(e.bounds.size.width)}
        horizontal
        scrollbar={false}
        onScroll={(e) => scrollOffset.set(e.offset.x)}
        style={{ flex: 1, minWidth: 0, height: "100%" }}
      >
        <Tabs
          orientation="horizontal"
          accessibilityLabel={caption(p.label)}
          indicatorStyle={{
            bottom: 0,
            height: 3,
            marginHorizontal: Math.min(6, Math.max(0, tabPadding() - 2)),
            backgroundColor: colors().blue,
            borderRadius: 2,
          }}
          style={{
            ...row,
            height: "100%",
            gap: gap(),
            paddingHorizontal: inset(),
            alignItems: "stretch",
            ...p.listStyle,
          }}
        >
          <Each of={p.items} key={(item) => item.key}>
            {(item) => {
              const hovered = signal(false);
              const active = () => p.value === item().key;
              const isHidden = () => p.overflow && hidden(item().key);
              const ink = () =>
                active()
                  ? activeColor()
                  : hovered()
                    ? hoverColor()
                    : idleColor();
              const labelText = () => caption(item().label);
              const maxWidth = () =>
                p.overflow && viewport() > 0
                  ? Math.max(56, viewport() - 34)
                  : undefined;

              return (
                <Tab
                  testID={
                    item().id ?? (prefix() ? prefix() + item().key : undefined)
                  }
                  ref={(node) => {
                    if (node) refs.set(item().key, node);
                    else refs.delete(item().key);
                    p.onBindTab?.(item().key, node);
                  }}
                  selected={active()}
                  disabled={item().disabled}
                  hitSlop={{ top: 2, bottom: 2 }}
                  accessibilityLabel={itemTitle(item())}
                  accessibilityElementsHidden={isHidden()}
                  tooltip={
                    item().tooltip ? (
                      <TooltipBubble
                        text={item().tooltip!}
                        wrap
                        maxWidth={290}
                      />
                    ) : undefined
                  }
                  onLayout={(e) => measure(item().key, e.bounds.size.width)}
                  onMouseEnter={() => hovered.set(true)}
                  onMouseLeave={() => hovered.set(false)}
                  onPress={() => select(item().key, true)}
                  style={{
                    ...row,
                    height: "100%",
                    paddingHorizontal: tabPadding(),
                    gap: 6,
                    flexShrink: 0,
                    justifyContent: "center",
                    backgroundColor: hovered() && !item().disabled ? colors().tableHover : "transparent",
                    borderRadius: cornerRadius,
                    transitionProperty: reduceAppMotion() ? "none" : "background-color",
                    transitionDuration: reduceAppMotion() ? 0 : 130,
                    cursor: item().disabled ? "default" : "pointer",
                    opacity: item().disabled ? 0.48 : isHidden() ? 0 : 1,
                    pointerEvents: isHidden() ? "none" : "auto",
                    maxWidth: maxWidth(),
                  }}
                  focusVisibleStyle={{
                    outlineWidth: 2,
                    outlineColor: colors().blue,
                    outlineOffset: -2,
                    borderRadius: cornerRadius,
                  }}
                >
                  <If when={Boolean(item().icon)}>
                    {() => (
                      <DualGlyph
                        name={item().icon!}
                        selected={active()}
                        size={p.iconSize ?? 14}
                        color={hovered() ? hoverColor() : idleColor()}
                        selectedColor={activeColor()}
                      />
                    )}
                  </If>
                  <Label
                    size={fontSize()}
                    color={ink()}
                    style={{
                      flexShrink: 1,
                      minWidth: 0,
                      fontWeight: active() ? "600" : "400",
                      transitionProperty: reduceAppMotion() ? "none" : "color",
                      transitionDuration: reduceAppMotion() ? 0 : 150,
                    }}
                  >
                    {labelText()}
                    <If when={item().count != null}>
                      {() => (
                        <Text
                          style={{
                            color: active() ? activeColor() : colors().green,
                            fontSize: points(Math.max(11, fontSize() - 1)),
                            fontWeight: "400",
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {" (" + item().count + ")"}
                        </Text>
                      )}
                    </If>
                  </Label>
                  <If when={!!item().status}>
                    {() => <StatusDot color={colors().green} size={5} />}
                  </If>
                </Tab>
              );
            }}
          </Each>
          <If when={trailingSpace() > 0}>
            {() => <View style={{ width: trailingSpace(), flexShrink: 0 }} />}
          </If>
        </Tabs>
      </Scroll>
      <If when={more()}>
        {() => (
          <DropdownMenu
            align="end"
            offset={4}
            margin={8}
            onOpenChange={(event) => overflowOpen.set(event.open)}
            onClose={() => {
              const target = menuSelection;
              menuSelection = undefined;
              if (target) requestAnimationFrame(() => select(target, true));
            }}
            trigger={
              <Button
                id={prefix() + "overflow"}
                title={caption(p.overflowLabel || "更多标签")}
                icon="more"
                tooltip={overflowOpen() ? false : undefined}
                style={{ width: 34, height: Math.min(30, height() - 6) }}
              />
            }
            popupStyle={{
              minWidth: 152,
              maxWidth: Math.min(280, windowSize().width - 24),
              maxHeight: Math.min(280, windowSize().height * 0.54),
            }}
          >
            <Each of={clipped()} key={(item) => item.key}>
              {(item) => (
                <DropdownItem
                  testID={prefix() + "more-" + item().key}
                  role="menuitemradio"
                  checked={p.value === item().key}
                  accessibilityLabel={itemTitle(item())}
                  onSelect={() => {
                    menuSelection = item().key;
                    p.onChange(item().key);
                    reveal(item().key);
                  }}
                  style={{
                    ...row,
                    height: 30,
                    paddingHorizontal: 10,
                    gap: 8,
                    backgroundColor:
                      p.value === item().key ? colors().soft : "transparent",
                  }}
                >
                  <Label
                    color={
                      p.value === item().key ? colors().blue : colors().text
                    }
                    style={{
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    {itemTitle(item())}
                  </Label>
                </DropdownItem>
              )}
            </Each>
          </DropdownMenu>
        )}
      </If>
    </View>
  );
}
