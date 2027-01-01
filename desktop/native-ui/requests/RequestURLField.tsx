import {
  Scroll,
  View,
  cleanup,
  computed,
  effect,
  signal,
  type ScrollRef,
} from "nsh";
import { Button, Field, caption, colors } from "../controls";
import { reduceAppMotion } from "../Motion";

const padding = 8;

export function RequestURLField(p: {
  value: string;
  change: (url: string) => void;
  disabled?: boolean;
  focusChange: (focused: boolean) => void;
}) {
  const width = signal(0);
  const url = computed(() => p.value);
  const textWidth = signal(0);
  const offset = signal(0);
  const hovered = signal(false);
  const focused = signal(false);
  let scroll: ScrollRef | undefined;
  let editing = false;
  let caretX = 0;
  let caretIndex: number | undefined;
  let frame: number | undefined;
  const fieldWidth = () =>
    Math.max(width(), Math.ceil(textWidth()) + 2 * padding);
  const limit = () => Math.max(0, fieldWidth() - width());
  const left = () => limit() > 0 && offset() > 0.5;
  const right = () => offset() < limit() - 0.5;
  const reveal = () => hovered() || focused();
  const arrowWidth = () => Math.min(24, width() / 4);
  const caretInset = () => Math.min(width() / 3, reveal() ? 40 : 28);
  function move(x: number, animated = false) {
    scroll?.scrollTo({ x: Math.min(limit(), Math.max(0, x)), animated });
  }
  // A paste can report the caret at the old input edge before the text is laid out.
  function followCaret() {
    if (!editing || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!editing || !width()) return;
      const inset = caretInset();
      if (caretIndex === url().length) move(limit());
      else if (caretX < offset() + inset) move(caretX - inset);
      else if (caretX > offset() + width() - inset)
        move(caretX - width() + inset);
    });
  }
  cleanup(() => {
    if (frame !== undefined) cancelAnimationFrame(frame);
  });
  effect(() => {
    void url();
    if (!editing) scroll?.scrollTo({ x: 0, animated: false });
  });
  function edgeFade(side: "left" | "right") {
    const bg = colors().bg;
    const angle = side === "left" ? "270deg" : "90deg";
    return (
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          [side]: 0,
          top: 0,
          bottom: 0,
          width: reveal() ? arrowWidth() + 12 : 20,
          backgroundImage: reveal()
            ? `linear-gradient(${angle}, transparent 0%, ${bg} 34%, ${bg} 100%)`
            : `linear-gradient(${angle}, transparent 0%, ${bg} 85%, ${bg} 100%)`,
          pointerEvents: "none",
        }}
      />
    );
  }
  function arrow(side: "left" | "right") {
    const direction = side === "left" ? -1 : 1;
    return (
      <>
        {edgeFade(side)}
        <Button
          id={"url-scroll-" + side}
          icon={"chevron-" + side}
          title={caption(
            side === "left" ? "向左滚动请求地址" : "向右滚动请求地址",
          )}
          size={13}
          color={colors().secondary}
          hitSlop={0}
          style={{
            position: "absolute",
            [side]: 0,
            top: 6,
            width: arrowWidth(),
            height: 24,
            paddingHorizontal: 0,
            backgroundColor: "transparent",
            opacity: reveal() ? 1 : 0,
            pointerEvents: reveal() ? "auto" : "none",
          }}
          onPress={() => {
            const step = Math.min(width() * 0.7, width() - 2 * caretInset());
            move(offset() + direction * step, !reduceAppMotion());
          }}
        />
      </>
    );
  }
  return (
    <View
      testID="url-viewport"
      onLayout={(event) => {
        width.set(event.bounds.size.width);
        followCaret();
      }}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onFocusIn={() => focused.set(true)}
      onFocusOut={() => focused.set(false)}
      style={{ flex: 1, minWidth: 40, height: 36, overflow: "hidden" }}
    >
      <Scroll
        horizontal
        scrollbar={false}
        ref={(v) => {
          scroll = v;
        }}
        onScroll={(event) => offset.set(event.offset.x)}
        style={{ flex: 1 }}
      >
        <Field
          id="url"
          label={caption("请求 URL")}
          placeholder="请求地址"
          mono
          disabled={p.disabled}
          value={url()}
          change={p.change}
          focus={() => {
            editing = true;
            p.focusChange(true);
          }}
          blur={() => {
            editing = false;
            p.focusChange(false);
          }}
          onContentSizeChange={(event) => {
            textWidth.set(event.size.width);
            followCaret();
          }}
          selection={(start, end) => {
            caretIndex = start === end ? end : undefined;
            followCaret();
          }}
          onCaretMove={({ bounds }) => {
            if (bounds.origin.x < 0 || !bounds.size.height) return;
            caretX = bounds.origin.x;
            followCaret();
          }}
          style={{
            width: fieldWidth(),
            height: 36,
            paddingHorizontal: padding,
            borderWidth: 0,
            backgroundColor: "transparent",
          }}
        />
      </Scroll>
      <If when={left()}>{() => arrow("left")}</If>
      <If when={right()}>{() => arrow("right")}</If>
    </View>
  );
}
