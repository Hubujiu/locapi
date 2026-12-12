import {
  cleanup,
  keymap,
  Overlay,
  View,
  windowSize,
  type Bounds,
  type JSX,
  type ViewRef,
} from "nsh";
import { Dialog } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { confirmDialogOpen } from "./ConfirmDialog";
import {
  Button,
  Label,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  row,
} from "./controls";
import { reduceAppMotion, createDrawerMotion } from "./Motion";
import { recordGenieTrigger } from "./DialogGenie";

const inset = 12;
const enterDuration = 240;

export function SidePanel(p: {
  id: string;
  title: string;
  accessibilityLabel?: string;
  width: number;
  frame?: Bounds;
  modal?: boolean;
  stacked?: boolean;
  locked?: boolean;
  focus?: () => void;
  submit?: () => void;
  bindDismiss?: (dismiss: () => void) => void;
  action?: JSX.Element;
  closePlacement?: "leading" | "footer";
  closeId?: string;
  closeLabel?: string;
  closeOnOutsidePress?: boolean;
  close: (reason: "dismiss" | "outside") => void;
  children: JSX.Element;
}) {
  const width = () =>
    Math.min(
      p.width,
      p.modal
        ? windowSize().width
        : (p.frame?.size.width ?? windowSize().width - 2 * inset),
    );
  const right = () =>
    p.modal
      ? 0
      : p.frame
        ? windowSize().width - p.frame.origin.x - p.frame.size.width
        : inset;
  const slideDistance = () => width() + right() + 24;
  const motion = createDrawerMotion(
    slideDistance(),
    slideDistance,
    enterDuration,
  );
  if (p.modal) {
    mountProjectDialog(true);
    cleanup(
      keymap.bind(
        {
          escape: () => requestDismiss(),
          "mod+s": () => {
            if (!p.locked && !motion.closing() && !confirmDialogOpen())
              p.submit?.();
          },
        },
        { scope: "app", when: "always", overFocused: true },
      ),
    );
  }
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
  function requestDismiss(reason: "dismiss" | "outside" = "dismiss") {
    if (!p.locked && !confirmDialogOpen()) dismiss(reason);
  }
  p.bindDismiss?.(() => dismiss("dismiss"));
  const closeLabel = () => caption(p.closeLabel ?? "关闭");
  function focusClose(view: ViewRef) {
    if (!view) return;
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    stopFocusRetry();
    focusFrame = requestAnimationFrame(() => view.focus());
    if (!reduceAppMotion())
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
      bind={p.modal && p.focus ? undefined : focusClose}
      disabled={p.locked || motion.closing()}
      onPress={() => requestDismiss()}
    />
  );
  const content = () => (
    <>
      <View
        style={{
          ...row,
          height: 48,
          backgroundImage: colors().headerFill,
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
              backgroundColor: colors().subtle,
              borderTopWidth: 1,
              borderColor: colors().line,
            }}
          >
            {closeAction}
          </View>
        )}
      </If>
    </>
  );
  if (p.modal) {
    return (
      <Dialog
        testID={p.id}
        accessibilityLabel={caption(p.accessibilityLabel ?? p.title)}
        animation="none"
        onOpen={() => {
          if (p.focus)
            focusRetry = setTimeout(
              () => {
                if (!motion.closing()) p.focus?.();
              },
              reduceAppMotion() ? 0 : 55,
            );
        }}
        closeOnEscape={false}
        closeOnBackdropPress={!p.locked && p.closeOnOutsidePress}
        onOpenChange={(event) => {
          if (!event.open) requestDismiss("outside");
        }}
        backdropStyle={dialogBackdrop({ blur: true, stacked: p.stacked })}
        style={{
          position: "absolute",
          top: 0,
          left: windowSize().width - width(),
          height: windowSize().height,
          width: width(),
          ...dialogSurfaceStyle({ borderRadius: 0, borderWidth: 0 }),
          ...motion.style,
        }}
      >
        <View
          onTouchStartCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
          onTouchEndCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
          onMouseUp={(e) =>
            recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
          }
          onContextMenu={(e) =>
            recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
          }
          style={{ flex: 1, minHeight: 0 }}
        >
          {content()}
        </View>
      </Dialog>
    );
  }
  return (
    <Overlay
      testID={p.id}
      role="dialog"
      onFocusIn={stopFocusRetry}
      accessibilityLabel={caption(p.accessibilityLabel ?? p.title)}
      onCancel={() => requestDismiss()}
      onPressOutside={
        p.closeOnOutsidePress ? () => requestDismiss("outside") : undefined
      }
      style={{
        top: p.frame?.origin.y ?? 52,
        right: right(),
        bottom: p.frame ? undefined : inset,
        height: p.frame?.size.height,
        width: width(),
        backgroundColor: colors().surface,
        borderRadius: cornerRadius + 6,
        borderWidth: 1,
        borderColor: colors().edge,
        overflow: "hidden",
        boxShadow: "0 4px 18px rgba(0,0,0,0.16)",
        ...motion.style,
      }}
    >
      <View
        onTouchStartCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
        onTouchEndCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
        onMouseUp={(e) =>
          recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
        }
        onContextMenu={(e) =>
          recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
        }
        style={{ flex: 1, minHeight: 0 }}
      >
        {content()}
      </View>
    </Overlay>
  );
}
