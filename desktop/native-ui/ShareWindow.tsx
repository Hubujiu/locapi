import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  colorScheme,
  keymap,
  reduceMotion,
  Scroll,
  View,
  windowSize,
  type JSX,
} from "nsh";
import { Dialog } from "nsh/base";
import { confirmDialogOpen } from "./ConfirmDialog";
import {
  Button,
  Label,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  row,
} from "./controls";
import { createDrawerMotion } from "./Motion";

export function ShareWindow(p: {
  title: string;
  height: number;
  width?: number;
  splitEditor?: boolean;
  drawer?: boolean;
  framed?: boolean;
  notice?: JSX.Element;
  footerTools?: JSX.Element;
  form?: boolean;
  focus?: () => void;
  locked?: boolean;
  stacked?: boolean;
  close: () => void;
  submit?: () => void;
  submitDisabled?: boolean;
  action?: string;
  children: JSX.Element;
}) {
  mountProjectDialog(!!(p.drawer || p.framed));
  const drawerMotion = p.drawer ? createDrawerMotion(48, () => width(), 220) : undefined;
  const close = () => {
    if (p.locked || confirmDialogOpen()) return;
    if (drawerMotion) drawerMotion.dismiss(p.close);
    else p.close();
  };
  const submit = () => {
    if (!p.locked && !p.submitDisabled && !confirmDialogOpen() && !drawerMotion?.closing())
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
  const width = () =>
      p.drawer
        ? windowSize().width <= 800
          ? Math.min(windowSize().width, 560)
          : Math.round(windowSize().width * 0.6)
        : Math.min(p.width ?? (p.form ? 600 : 768), windowSize().width - 24),
    height = () =>
      p.drawer
        ? windowSize().height
        : Math.min(p.height, windowSize().height - 24);
  let closeButton: any;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (focusTimer) clearTimeout(focusTimer);
  });
  return (
    <Dialog
      testID="share-window"
      accessibilityLabel={p.title}
      animation={reduceMotion() || p.drawer ? "none" : "fade"}
      onOpen={() => {
        focusTimer = setTimeout(
          () => {
            if (!drawerMotion?.closing()) p.focus ? p.focus() : closeButton?.focus();
          },
          p.focus && !reduceMotion() ? 55 : 0,
        );
      }}
      closeOnEscape={false}
      closeOnBackdropPress={!p.locked}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      backdropStyle={dialogBackdrop({
        blur: !!(p.drawer || p.framed),
        stacked: p.stacked,
      })}
      style={{
        position: "absolute",
        left: (windowSize().width - width()) / (p.drawer ? 1 : 2),
        top: (windowSize().height - height()) / 2,
        width: width(),
        height: height(),
        ...dialogSurfaceStyle({
          borderWidth: p.drawer ? 0 : 1,
          borderRadius: p.drawer ? 0 : cornerRadius,
        }),
        ...drawerMotion?.style,
      }}
    >
      <View
        style={{
          ...row,
          paddingLeft: p.drawer
            ? 16
            : p.framed || p.splitEditor
              ? 20
              : p.form
                ? 24
                : 20,
          paddingRight: 12,
          height: p.framed ? 51 : p.splitEditor ? 50 : p.form ? 46 : 55,
          borderBottomWidth: p.splitEditor || p.drawer || p.framed ? 1 : 0,
          borderColor: colors().line,
          justifyContent: p.drawer ? "flex-end" : "space-between",
          flexDirection: p.drawer ? "row-reverse" : "row",
          gap: p.drawer ? 8 : 0,
        }}
      >
        <Label bold size={16}>
          {p.title}
        </Label>
        <Button
          bind={(v) => (closeButton = v)}
          title="关闭"
          icon="close"
          disabled={p.locked}
          onPress={close}
        />
      </View>
      <If
        when={p.splitEditor}
        else={
          <Scroll
            style={{
              flex: 1,
              minHeight: 0,
              paddingHorizontal: p.drawer
                ? 16
                : p.framed
                  ? 20
                  : p.form
                    ? 24
                    : 20,
              paddingTop: p.drawer ? 16 : p.framed ? 32 : p.form ? 8 : 0,
              paddingBottom: p.framed ? 18 : p.form ? 0 : 16,
            }}
          >
            <View style={{ gap: 12 }}>{p.children}</View>
          </Scroll>
        }
      >
        {() => (
          <View style={{ flex: 1, minHeight: 0, padding: 20, gap: 10 }}>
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
              borderTopWidth: p.splitEditor || p.drawer || p.framed ? 1 : 0,
              borderColor: colors().line,
              paddingHorizontal: p.drawer
                ? 16
                : p.framed
                  ? 20
                  : p.form
                    ? 24
                    : 20,
              paddingTop: p.drawer ? 10 : p.framed ? 15 : p.form ? 12 : 14,
              paddingBottom: p.drawer ? 10 : p.framed ? 15 : p.form ? 20 : 14,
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
                  label="取消"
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
            <Button
              id="share-confirm"
              primary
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
    </Dialog>
  );
}
