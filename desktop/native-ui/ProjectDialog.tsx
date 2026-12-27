import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, keymap, effect, Scroll, View, signal, windowSize, type JSX } from "nsh";
import { Dialog } from "nsh/base";
import { confirmDialogOpen } from "./ConfirmDialog";
import {
  Button,
  DialogHeader,
  Label,
  blurredDialogs,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  projectFormDepth,
  row,
} from "./controls";
import { OriginSpringSurface, reduceAppMotion } from "./Motion";

export { blurredDialogs, mountProjectDialog, projectFormDepth };

export function ProjectDialog(p: {
  title: string;
  save: () => Promise<void | boolean>;
  close: () => void;
  focus?: () => void;
  children: JSX.Element;
  height?: number;
  width?: number;
  submitLabel?: string;
  pendingLabel?: string;
  danger?: boolean;
  submitOnSaveShortcut?: boolean;
  canSave?: boolean;
  errorKey?: unknown;
  stableErrorLayout?: boolean;
  footerError?: boolean;
  cancelDuringSubmit?: boolean;
  onEscape?: () => boolean;
  cancelFocus?: boolean;
  padding?: number;
  footerHeight?: number;
  titleSize?: number;
  settingsForm?: boolean;
  fileReview?: boolean;
  footerNote?: string;
  blurBackdrop?: boolean;
  bindDismiss?: (dismiss: () => void) => void;
  bindSubmit?: (fn: () => void) => void;
  bindPending?: (pending: () => boolean) => void;
  bindScrollTop?: (fn: () => void) => void;
}) {
  const pending = signal(false),
    error = signal("");
  let cancel: any, scroller: any;
  const canClose = () => !pending() || p.cancelDuringSubmit === true;
  effect(() => {
    void p.errorKey;
    error.set("");
  });
  const inset = () => (windowSize().width <= 570 ? 12 : 24);
  const width = () => Math.min(p.width || 520, windowSize().width - 24);
  // Expand the frame with the shared form inset, keeping the controls in place.
  const extraInset = () =>
    p.settingsForm
      ? Math.max(0, Math.min(12, Math.floor((windowSize().height - 24 - (p.height || 220)) / 2)))
      : 0;
  const height = () =>
    Math.min(
      (p.height || 220) +
        2 * extraInset() +
        (error() && !p.fileReview && !p.stableErrorLayout ? 40 : 0),
      windowSize().height - 24,
    );
  const left = () => (windowSize().width - width()) / 2;
  const top = () =>
    p.fileReview && windowSize().width >= 1000 && windowSize().height >= 820
      ? 100
      : (windowSize().height - height()) / 2;
  const close = () => p.close();
  async function submit() {
    if (pending() || p.canSave === false) return;
    pending.set(true);
    error.set("");
    try {
      if ((await p.save()) !== false) close();
    } catch (e) {
      error.set((e as Error).message);
      if (p.stableErrorLayout) p.focus?.();
    } finally {
      pending.set(false);
    }
  }
  const blur = p.blurBackdrop !== false;
  mountProjectDialog(blur);
  cleanup(
    keymap.bind(
      {
        "mod+s": () => {
          if (p.submitOnSaveShortcut !== false && !confirmDialogOpen()) void submit();
        },
        escape: () => {
          if (!confirmDialogOpen() && canClose() && !p.onEscape?.()) close();
        },
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  p.bindDismiss?.(close);
  p.bindSubmit?.(() => void submit());
  p.bindPending?.(pending);
  p.bindScrollTop?.(() => scroller?.scrollTo({ y: 0, animated: false }));
  return (
    <Dialog
      testID="project-form"
      accessibilityLabel={caption(p.title)}
      animation={reduceAppMotion() || !blur ? "none" : "fade"}
      closeOnEscape={!p.settingsForm && canClose() && !p.onEscape}
      closeOnBackdropPress={!p.settingsForm && canClose()}
      onOpen={() => {
        if (p.cancelFocus) cancel?.focus();
        else p.focus?.();
      }}
      onOpenChange={(e) => {
        if (!p.settingsForm && !e.open && canClose()) close();
      }}
      backdropStyle={dialogBackdrop({ blur })}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
        ...(blur ? dialogSurfaceStyle() : {}),
      }}
    >
      <OriginSpringSurface
        origin="center center"
        fromScale={blur ? 0.94 : 0.98}
        offsetY={blur ? 10 : 6}
        style={{
          flex: 1,
          minHeight: 0,
          ...(!blur ? dialogSurfaceStyle() : {}),
        }}
        testID="project-form-frame"
      >
        <DialogHeader
          title={caption(p.title)}
          titleSize={p.titleSize || 16}
          titleWeight={p.settingsForm ? "500" : undefined}
          height={p.settingsForm || p.fileReview ? 52 : 51}
          paddingHorizontal={p.settingsForm ? 20 : p.fileReview ? inset() : (p.padding ?? 18)}
          borderBottom={!p.fileReview}
          closeDisabled={!canClose()}
          onClose={close}
        />
        <Scroll
          ref={(v) => (scroller = v)}
          style={{
            flex: 1,
            minHeight: 0,
            paddingVertical: p.settingsForm
              ? 4 + extraInset()
              : p.fileReview
                ? 0
                : (p.padding ?? 16),
            paddingHorizontal: p.settingsForm ? 20 : p.fileReview ? inset() : (p.padding ?? 16),
          }}
        >
          <View style={{ gap: 9 }}>{p.children}</View>
          <If when={error() && !p.footerError}>
            {() => (
              <View accessibilityLiveRegion="polite" style={{ marginTop: 6 }}>
                <Label id="project-form-error" wrap color={colors().red}>
                  {error()}
                </Label>
              </View>
            )}
          </If>
        </Scroll>
        <View
          style={{
            ...row,
            justifyContent: "flex-end",
            gap: 8,
            height: p.fileReview ? 69 : (p.footerHeight ?? (p.settingsForm ? 59 : 52)),
            paddingBottom: p.fileReview ? 6 : p.settingsForm ? 5 : 0,
            paddingHorizontal: p.settingsForm ? 20 : p.fileReview ? inset() : (p.padding ?? 16),
            backgroundColor: p.fileReview ? undefined : colors().subtle,
            borderTopWidth: p.fileReview ? 0 : 1,
            borderColor: colors().line,
          }}
        >
          <If when={p.footerNote && !error()}>
            {() => (
              <Scroll style={{ flex: 1, minWidth: 0, maxHeight: 52 }}>
                <Label wrap size={12} color={colors().secondary}>{p.footerNote}</Label>
              </Scroll>
            )}
          </If>
          <If when={error() && p.footerError}>
            {() => (
              <Scroll style={{ flex: 1, minWidth: 0, maxHeight: 42 }}>
                <View accessibilityLiveRegion="polite">
                  <Label id="project-form-error" wrap color={colors().red}>
                    {error()}
                  </Label>
                </View>
              </Scroll>
            )}
          </If>
          <Button
            label={caption("取消")}
            bind={(v) => (cancel = v)}
            outline
            style={
              p.settingsForm
                ? { height: 32, minWidth: 64 }
                : p.fileReview || p.footerHeight
                  ? { height: 35, paddingHorizontal: 13 }
                  : undefined
            }
            disabled={!canClose()}
            onPress={close}
          />
          <Button
            id="project-form-submit"
            label={caption(pending() ? p.pendingLabel || "保存中…" : p.submitLabel || "确定")}
            primary={!p.danger}
            danger={p.danger}
            style={
              p.settingsForm
                ? { height: 32, minWidth: 64 }
                : p.fileReview || p.footerHeight
                  ? { height: 35, paddingHorizontal: 13 }
                  : undefined
            }
            disabled={pending() || p.canSave === false}
            onPress={() => void submit()}
          />
        </View>
      </OriginSpringSurface>
    </Dialog>
  );
}
