import {
  cleanup,
  Overlay,
  reduceMotion,
  View,
  windowSize,
  type Bounds,
  type JSX,
  type ViewRef,
} from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { confirmDialogOpen } from "./ConfirmDialog";
import { Button, Label, caption, colors, row } from "./controls";
import { createDrawerMotion } from "./Motion";

const inset = 12;
const enterDuration = 240;

export function SidePanel(p: {
  id: string;
  title: string;
  accessibilityLabel?: string;
  width: number;
  frame?: Bounds;
  action?: JSX.Element;
  closePlacement?: "leading" | "footer";
  closeId?: string;
  closeLabel?: string;
  closeOnOutsidePress?: boolean;
  close: (reason: "dismiss" | "outside") => void;
  children: JSX.Element;
}) {
  const width = () =>
    Math.min(p.width, p.frame?.size.width ?? windowSize().width - 2 * inset);
  const right = () =>
    p.frame
      ? windowSize().width - p.frame.origin.x - p.frame.size.width
      : inset;
  const slideDistance = () => width() + right() + 24;
  const motion = createDrawerMotion(slideDistance(), slideDistance, enterDuration);
  let focusFrame: number | undefined;
  let focusRetry: ReturnType<typeof setTimeout> | undefined;
  function stopFocusRetry() {
    if (focusRetry !== undefined) clearTimeout(focusRetry);
    focusRetry = undefined;
  }
  cleanup(() => {
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    stopFocusRetry();
  });
  function dismiss(reason: "dismiss" | "outside") {
    stopFocusRetry();
    motion.dismiss(() => p.close(reason));
  }
  const closeLabel = () => caption(p.closeLabel ?? "关闭");
  function focusClose(view: ViewRef) {
    if (!view) return;
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    stopFocusRetry();
    focusFrame = requestAnimationFrame(() => view.focus());
    if (!reduceMotion())
      focusRetry = setTimeout(() => {
        focusRetry = undefined;
        if (!motion.closing()) view.focus();
      }, enterDuration + 32);
  }
  const closeAction = (
    <Button
      id={p.closeId}
      title={closeLabel()}
      label={p.closePlacement === "footer" ? closeLabel() : undefined}
      icon={p.closePlacement === "footer" ? undefined : "close"}
      bind={focusClose}
      onPress={() => void dismiss("dismiss")}
    />
  );
  return (
    <Overlay
      testID={p.id}
      role="dialog"
      onFocusIn={stopFocusRetry}
      accessibilityLabel={caption(p.accessibilityLabel ?? p.title)}
      onCancel={() => {
        if (!confirmDialogOpen()) void dismiss("dismiss");
      }}
      onPressOutside={
        p.closeOnOutsidePress
          ? () => {
              if (!confirmDialogOpen()) void dismiss("outside");
            }
          : undefined
      }
      style={{
        top: p.frame?.origin.y ?? 52,
        right: right(),
        bottom: p.frame ? undefined : inset,
        height: p.frame?.size.height,
        width: width(),
        backgroundColor: colors().surface,
        borderRadius: cornerRadius,
        borderWidth: 1,
        borderColor: colors().edge,
        overflow: "hidden",
        boxShadow: "0 4px 18px rgba(0,0,0,0.16)",
        ...motion.style,
      }}
    >
      <View
        style={{
          ...row,
          height: 48,
          flexShrink: 0,
          paddingHorizontal: 12,
          gap: 8,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        {p.closePlacement === "leading" && closeAction}
        <Label bold size={15} style={{ flex: 1 }}>
          {caption(p.title)}
        </Label>
        {p.action}
        {!p.closePlacement && closeAction}
      </View>
      {p.children}
      <If when={p.closePlacement === "footer"}>
        {() => (
          <View
            style={{
              ...row,
              justifyContent: "flex-end",
              flexShrink: 0,
              paddingHorizontal: 12,
              height: 48,
              borderTopWidth: 1,
              borderColor: colors().line,
            }}
          >
            {closeAction}
          </View>
        )}
      </If>
    </Overlay>
  );
}
