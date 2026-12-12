import {
  cleanup,
  keymap,
  Scroll,
  View,
  windowSize,
  type JSX,
  type ViewStyle,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { GenieDialogSurface, createDialogGenie } from "./DialogGenie";
import { Dialog } from "nsh/base";
import { confirmDialogOpen } from "./ConfirmDialog";
import {
  Button,
  DialogHeader,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  row,
} from "./controls";

export function ShareWindow(p: {
  title: string;
  titleInContent?: boolean;
  height: number;
  width?: number;
  splitEditor?: boolean;
  splitStyle?: ViewStyle;
  sidebar?: JSX.Element;
  sidebarLayout?: "row" | "column";
  framed?: boolean;
  notice?: JSX.Element;
  footerTools?: JSX.Element;
  secondaryAction?: JSX.Element;
  form?: boolean;
  focus?: () => void;
  locked?: boolean;
  stacked?: boolean;
  close: () => void;
  submit?: () => void;
  submitDisabled?: boolean;
  danger?: boolean;
  action?: string;
  cancelLabel?: string;
  children: JSX.Element;
}) {
  mountProjectDialog(!!p.framed);
  const width = () =>
    Math.min(p.width ?? (p.form ? 600 : 768), windowSize().width - 24);
  const height = () => Math.min(p.height, windowSize().height - 24);
  const left = () => (windowSize().width - width()) / 2;
  const top = () => (windowSize().height - height()) / 2;
  const genie = createDialogGenie({
    frame: () => ({
      left: left(),
      top: top(),
      width: width(),
      height: height(),
    }),
  });
  const close = () => {
    if (p.locked || confirmDialogOpen()) return;
    genie.dismiss(p.close);
  };
  const submit = () => {
    if (
      !p.locked &&
      !p.submitDisabled &&
      !confirmDialogOpen() &&
      !genie.closing()
    )
      p.submit?.();
  };
  cleanup(
    keymap.bind(
      {
        escape: close,
        "mod+s": submit,
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  let closeButton: any;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (focusTimer) clearTimeout(focusTimer);
  });
  return (
    <Dialog
      testID="share-window"
      accessibilityLabel={p.title}
      animation={reduceAppMotion() || genie.active() ? "none" : "fade"}
      onOpen={() => {
        focusTimer = setTimeout(
          () => {
            if (!genie.closing()) p.focus ? p.focus() : closeButton?.focus();
          },
          p.focus && !reduceAppMotion() ? 55 : 0,
        );
      }}
      closeOnEscape={false}
      closeOnBackdropPress={!genie.active() && !p.locked}
      onCancel={() => {
        if (genie.active() && !p.locked) close();
      }}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      backdropStyle={{
        ...dialogBackdrop({
          blur: !!p.framed,
          stacked: p.stacked,
        }),
        ...(genie.active() ? { opacity: genie.backdropOpacity } : undefined),
      }}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
      }}
    >
      <GenieDialogSurface
        genie={genie}
        fallbackOrigin="center center"
        fallbackScale={0.94}
        fallbackOffsetY={10}
        style={{
          flex: 1,
          minHeight: 0,
          ...dialogSurfaceStyle(),
        }}
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            flexDirection: p.sidebarLayout ?? "row",
          }}
        >
          {p.sidebar}
          <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            <If when={!p.titleInContent}>
              {() => (
                <DialogHeader
                  title={p.title}
                  bindClose={(v) => (closeButton = v)}
                  height={p.framed ? 51 : p.splitEditor ? 50 : p.form ? 48 : 54}
                  paddingLeft={
                    p.framed || p.splitEditor ? 20 : p.form ? 24 : 20
                  }
                  paddingRight={12}
                  borderBottom={
                    !p.sidebar && Boolean(p.splitEditor || p.framed)
                  }
                  closeDisabled={p.locked}
                  onClose={close}
                />
              )}
            </If>
            <If
              when={p.splitEditor}
              else={
                <Scroll
                  style={{
                    flex: 1,
                    minHeight: 0,
                    paddingHorizontal: p.framed ? 20 : p.form ? 24 : 20,
                    paddingTop: p.framed ? 16 : p.form ? 12 : 10,
                    paddingBottom: p.framed ? 18 : p.form ? 12 : 16,
                  }}
                >
                  <View style={{ gap: 12 }}>{p.children}</View>
                </Scroll>
              }
            >
              {() => (
                <View
                  style={{
                    flex: 1,
                    minHeight: 0,
                    padding: 20,
                    gap: 10,
                    ...p.splitStyle,
                  }}
                >
                  {p.children}
                </View>
              )}
            </If>
            <If when={p.titleInContent}>
              {() => (
                <Button
                  bind={(v) => (closeButton = v)}
                  title={caption("关闭")}
                  icon="close"
                  style={{ position: "absolute", top: 12, right: 12 }}
                  disabled={p.locked}
                  onPress={close}
                />
              )}
            </If>
            <If when={!!p.notice}>{() => p.notice}</If>
            <If when={!!p.action}>
              {() => (
                <View
                  style={{
                    ...row,
                    justifyContent: "flex-end",
                    backgroundColor: p.framed ? colors().subtle : undefined,
                    borderTopWidth:
                      !p.sidebar && (p.splitEditor || p.framed) ? 1 : 0,
                    borderColor: colors().line,
                    paddingHorizontal: p.framed ? 20 : p.form ? 24 : 20,
                    paddingTop: p.framed ? 14 : p.form ? 12 : 14,
                    paddingBottom: p.framed ? 14 : p.form ? 18 : 14,
                    gap: 8,
                  }}
                >
                  <If when={!!p.footerTools}>
                    {() => (
                      <View style={{ flex: 1, alignItems: "flex-start" }}>
                        {p.footerTools}
                      </View>
                    )}
                  </If>
                  <If when={p.form}>
                    {() => (
                      <Button
                        label={p.cancelLabel ?? "取消"}
                        outline
                        disabled={p.locked}
                        style={{
                          height: p.framed ? 35 : 32,
                          minWidth: p.framed ? 0 : 60,
                          paddingHorizontal: 13,
                        }}
                        onPress={close}
                      />
                    )}
                  </If>
                  <If when={!!p.secondaryAction}>{() => p.secondaryAction}</If>
                  <Button
                    id="share-confirm"
                    primary={!p.danger}
                    danger={p.danger}
                    style={{
                      height: p.framed ? 35 : p.form ? 32 : 35,
                      minWidth: p.form && !p.framed ? 60 : undefined,
                      paddingHorizontal: 13,
                    }}
                    label={p.action}
                    disabled={p.locked || p.submitDisabled}
                    onPress={submit}
                  />
                </View>
              )}
            </If>
          </View>
        </View>
      </GenieDialogSurface>
    </Dialog>
  );
}
