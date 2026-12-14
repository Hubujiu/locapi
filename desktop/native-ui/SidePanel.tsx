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
import { Sheet } from "nsh/base";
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
import { createDrawerMotion } from "./Motion";

const inset = 12;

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
  const height = () =>
    p.modal
      ? windowSize().height
      : (p.frame?.size.height ?? windowSize().height - 52 - inset);
  const right = () =>
    p.modal
      ? 0
      : p.frame
        ? windowSize().width - p.frame.origin.x - p.frame.size.width
        : inset;
  const drawer = p.modal
    ? null
    : createDrawerMotion(width() + right() + 24, () => width() + right() + 24, 220);

  let live = true;
  let focusFrame: number | undefined;
  cleanup(() => {
    live = false;
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
  });

  function dismiss(reason: "dismiss" | "outside") {
    if (!live) return;
    if (drawer) drawer.dismiss(() => p.close(reason));
    else p.close(reason);
  }
  function requestDismiss(reason: "dismiss" | "outside" = "dismiss") {
    if (!p.locked && !confirmDialogOpen()) dismiss(reason);
  }
  p.bindDismiss?.(() => dismiss("dismiss"));

  if (p.modal) {
    mountProjectDialog(true);
    cleanup(
      keymap.bind(
        {
          escape: () => requestDismiss(),
          "mod+s": () => {
            if (!p.locked && !confirmDialogOpen()) p.submit?.();
          },
        },
        { scope: "app", when: "always", overFocused: true },
      ),
    );
  }

  const closeLabel = () => caption(p.closeLabel ?? "关闭");
  function focusClose(view: ViewRef) {
    if (!view) return;
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      if (live) view.focus();
    });
  }
  const closeAction = (
    <Button
      id={p.closeId}
      title={closeLabel()}
      label={p.closePlacement === "footer" ? closeLabel() : undefined}
      icon={p.closePlacement === "footer" ? undefined : "close"}
      bind={p.modal && p.focus ? undefined : focusClose}
      disabled={p.locked || Boolean(drawer?.closing())}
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
      <Sheet
        open
        side="right"
        accessibilityLabel={caption(p.accessibilityLabel ?? p.title)}
        closeOnEscape={false}
        closeOnBackdropPress={!p.locked && p.closeOnOutsidePress}
        autoFocus={!p.focus}
        onOpen={() => {
          if (p.focus && live) p.focus();
        }}
        onOpenChange={(event) => {
          if (!event.open) requestDismiss("outside");
        }}
        backdropStyle={dialogBackdrop({ blur: true, stacked: p.stacked })}
        popupStyle={{
          width: width(),
          height: height(),
          ...dialogSurfaceStyle({ borderRadius: 0, borderWidth: 0 }),
        }}
      >
        <View testID={p.id} style={{ flex: 1, minHeight: 0 }}>
          {content()}
        </View>
      </Sheet>
    );
  }

  return (
    <Overlay
      testID={p.id}
      role="dialog"
      accessibilityLabel={caption(p.accessibilityLabel ?? p.title)}
      onCancel={() => requestDismiss()}
      onPressOutside={
        p.closeOnOutsidePress ? () => requestDismiss("outside") : undefined
      }
      style={{
        top: p.frame?.origin.y ?? 52,
        right: right(),
        width: width(),
        height: height(),
        backgroundColor: colors().surface,
        borderRadius: cornerRadius + 6,
        borderWidth: 1,
        borderColor: colors().edge,
        overflow: "hidden",
        boxShadow: "0 4px 18px rgba(0,0,0,0.16)",
        ...drawer!.style,
      }}
    >
      <View style={{ flex: 1, minHeight: 0 }}>{content()}</View>
    </Overlay>
  );
}
