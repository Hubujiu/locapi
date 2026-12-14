import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Animated,
  View,
  cleanup,
  computed,
  context,
  createAnimatedValue,
  signal,
  type Bounds,
  type JSX,
  type ViewRef,
} from "nsh";
import { reduceAppMotion, SPRING_SNAPPY } from "./Motion";

export const dropdownRowGap = 4;

const highlightOpacity = (visible: boolean) => ({
  opacity: visible ? 1 : 0,
  transitionProperty: reduceAppMotion() ? "none" : "opacity",
  transitionDuration: reduceAppMotion() ? 0 : 100,
});

function createHighlightPosition() {
  const top = createAnimatedValue(0);
  let target: number | undefined;
  return {
    top,
    moveTo(next: number) {
      if (target === undefined || reduceAppMotion()) top.set(next);
      else if (target !== next) void top.spring(next, SPRING_SNAPPY);
      target = next;
    },
    reset() {
      target = undefined;
      top.set(0);
    },
  };
}

export function DropdownFocusProbe(p: {
  onChange: (focused: boolean, row: ViewRef) => void;
}) {
  let row: ViewRef | undefined;
  let focusedRow: ViewRef | undefined;
  cleanup(() => {
    if (focusedRow) p.onChange(false, focusedRow);
  });
  return (
    <View
      ref={(node) => (row = node)}
      accessibilityElementsHidden
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        pointerEvents: "none",
      }}
      onLayout={() => {
        if (focusedRow) p.onChange(true, focusedRow);
      }}
    >
      {/* Native Select exposes its active option through group-focus. */}
      <View
        class="w-0 group-focus:w-[1px]"
        style={{ height: 1 }}
        onLayout={(e) => {
          if (!row) return;
          const focused = e.bounds.size.width > 0;
          focusedRow = focused ? row : undefined;
          p.onChange(focused, row);
        }}
      />
    </View>
  );
}

export const dropdownHighlight = context<
  ((row: ViewRef, focused: boolean) => void) | undefined
>(undefined);

export function DropdownHighlightList(p: {
  color: string;
  children?: JSX.Element;
}) {
  const bounds = signal<Bounds>();
  const visible = signal(false);
  const position = createHighlightPosition();
  let list: ViewRef | undefined;
  let active: ViewRef | undefined;
  let frame: number | undefined;
  let revision = 0;
  let disposed = false;
  cleanup(() => {
    disposed = true;
    revision++;
    if (frame !== undefined) cancelAnimationFrame(frame);
    position.reset();
  });

  function track(row: ViewRef, focused: boolean) {
    if (disposed) return;
    if (focused) active = row;
    else if (active === row) active = undefined;
    else return;

    const current = ++revision;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(async () => {
      frame = undefined;
      const target = active;
      if (!target || !list) {
        visible.set(false);
        return;
      }
      const [item, container] = await Promise.all([
        target.measure(),
        list.measure(),
      ]);
      if (current !== revision || !item || !container) return;
      const next = {
        origin: {
          x: item.pagePosition.x - container.pagePosition.x,
          y: item.pagePosition.y - container.pagePosition.y,
        },
        size: item.bounds.size,
      };
      position.moveTo(next.origin.y);
      bounds.set(next);
      visible.set(true);
    });
  }

  return (
    <dropdownHighlight.Provider value={track}>
      <View ref={(node) => (list = node)} style={{ position: "relative" }}>
        <If when={bounds() !== undefined}>
          {() => (
            <View
              testID="dropdown-highlight"
              accessibilityElementsHidden
              style={{
                position: "absolute",
                top: 0,
                left: bounds()!.origin.x,
                width: bounds()!.size.width,
                height: bounds()!.size.height,
                transform: [{ translateY: position.top }],
                ...highlightOpacity(visible()),
                pointerEvents: "none",
                borderRadius: cornerRadius + 1,
                backgroundColor: p.color,
              }}
            />
          )}
        </If>
        {p.children}
      </View>
    </dropdownHighlight.Provider>
  );
}

export function createSelectHighlight(rowHeight: () => number) {
  const position = createHighlightPosition();
  const visible = signal(false);
  let active: number | undefined;
  let frame: number | undefined;

  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    active = undefined;
    visible.set(false);
    position.reset();
  }
  cleanup(reset);

  return {
    top: position.top,
    visible,
    reset,
    track(index: number, focused: boolean) {
      if (!focused) {
        if (active !== index) return;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          // A focus handoff can span frames. Keep the spring's last position.
          frame = undefined;
          active = undefined;
          visible.set(false);
        });
        return;
      }
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (active === index) return;
      active = index;
      position.moveTo(index * rowHeight());
      visible.set(true);
    },
  };
}

export function SelectHighlightSlice(p: {
  highlight: ReturnType<typeof createSelectHighlight>;
  index: number;
  height: number;
  color: string;
}) {
  // Select owns the native scroller. Each row clips its part of the same
  // animated background so the highlight can pass behind neighboring labels.
  const translate = computed(() =>
    Animated.subtract(p.highlight.top, p.index * p.height),
  );
  return (
    <View
      accessibilityElementsHidden
      style={{
        position: "absolute",
        left: 0,
        top: dropdownRowGap / 2,
        width: "100%",
        height: p.height - dropdownRowGap,
        transform: [{ translateY: translate() }],
        ...highlightOpacity(p.highlight.visible()),
        pointerEvents: "none",
        borderRadius: cornerRadius + 1,
        backgroundColor: p.color,
      }}
    />
  );
}
