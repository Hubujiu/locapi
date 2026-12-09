import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  keymap,
  Scroll,
  View,
  windowSize,
  type JSX,
  type ViewStyle,
} from "nsh";
import { OriginSpringSurface, reduceAppMotion } from "./Motion";
import { Dialog } from "nsh/base";
import { confirmDialogOpen } from "./ConfirmDialog";
import {
  Button,
  DialogHeader,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  row,
} from "./controls";

export function ShareWindow(p: {
  title: string;
  height: number;
  width?: number;
  splitEditor?: boolean;
  splitStyle?: ViewStyle;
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
  const close = () => {
    if (p.locked || confirmDialogOpen()) return;
    p.close();
  };
  const submit = () => {
    if (!p.locked && !p.submitDisabled && !confirmDialogOpen())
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
  const width = () => Math.min(p.width ?? (p.form ? 600 : 768), windowSize().width - 24);
  const height = () => Math.min(p.height, windowSize().height - 24);
  let closeButton: any;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (focusTimer) clearTimeout(focusTimer);
  });
  return (
    <Dialog
      testID="share-window"
      accessibilityLabel={p.title}
      animation={reduceAppMotion() ? "none" : "fade"}
      onOpen={() => {
        focusTimer = setTimeout(
          () => {
            p.focus ? p.focus() : closeButton?.focus();
          },
          p.focus && !reduceAppMotion() ? 55 : 0,
        );
      }}
      closeOnEscape={false}
      closeOnBackdropPress={!p.locked}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      backdropStyle={dialogBackdrop({
        blur: !!p.framed,
        stacked: p.stacked,
      })}
      style={{
        position: "absolute",
        left: (windowSize().width - width()) / 2,
        top: (windowSize().height - height()) / 2,
        width: width(),
        height: height(),
      }}
    >
      <OriginSpringSurface
        origin="center center"
        fromScale={0.94}
        offsetY={10}
        style={{
          flex: 1,
          minHeight: 0,
          ...dialogSurfaceStyle({
            borderWidth: 1,
            borderRadius: cornerRadius,
          }),
        }}
      >
        <DialogHeader
          title={p.title}
          bindClose={(v) => (closeButton = v)}
          height={p.framed ? 51 : p.splitEditor ? 50 : p.form ? 48 : 54}
          paddingLeft={p.framed || p.splitEditor ? 20 : p.form ? 24 : 20}
          paddingRight={12}
          borderBottom={Boolean(p.splitEditor || p.framed)}
          closeDisabled={p.locked}
          onClose={close}
        />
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
        <If when={!!p.notice}>{() => p.notice}</If>
        <If when={!!p.action}>
          {() => (
            <View
              style={{
                ...row,
                justifyContent: "flex-end",
                borderTopWidth: p.splitEditor || p.framed ? 1 : 0,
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
      </OriginSpringSurface>
    </Dialog>
  );
}
