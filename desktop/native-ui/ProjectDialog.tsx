import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  keymap,
  effect,
  Scroll,
  View,
  signal,
  windowSize,
  type JSX,
} from "nsh";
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
import { reduceAppMotion } from "./Motion";
import { GenieDialogSurface, createDialogGenie } from "./DialogGenie";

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
  fileReview?: boolean;
  blurBackdrop?: boolean;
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
  const height = () =>
    Math.min(
      (p.height || 220) + (error() && !p.fileReview && !p.stableErrorLayout ? 40 : 0),
      windowSize().height - 24,
    );
  const left = () => (windowSize().width - width()) / 2;
  const top = () =>
    p.fileReview &&
    windowSize().width >= 1000 &&
    windowSize().height >= 820
      ? 100
      : (windowSize().height - height()) / 2;
  const genie = createDialogGenie({
    frame: () => ({
      left: left(),
      top: top(),
      width: width(),
      height: height(),
    }),
  });
  const close = () => genie.dismiss(p.close);
  async function submit() {
    if (pending() || p.canSave === false || genie.closing()) return;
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
          if (p.submitOnSaveShortcut !== false && !confirmDialogOpen())
            void submit();
        },
        escape: () => {
          if (!confirmDialogOpen() && canClose() && !p.onEscape?.()) close();
        },
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  p.bindSubmit?.(() => void submit());
  p.bindPending?.(pending);
  p.bindScrollTop?.(() => scroller?.scrollTo({ y: 0, animated: false }));
  return (
    <Dialog
      testID="project-form"
      accessibilityLabel={caption(p.title)}
      animation={reduceAppMotion() || !blur || genie.active() ? "none" : "fade"}
      closeOnEscape={!genie.active() && canClose() && !p.onEscape}
      closeOnBackdropPress={!genie.active() && canClose()}
      onCancel={() => {
        if (genie.active() && canClose() && !confirmDialogOpen()) close();
      }}
      onOpen={() => {
        if (genie.closing()) return;
        if (p.cancelFocus) cancel?.focus();
        else p.focus?.();
      }}
      onOpenChange={(e) => {
        if (!e.open && canClose()) close();
      }}
      backdropStyle={{
        ...dialogBackdrop({ blur }),
        ...(genie.active() ? { opacity: genie.backdropOpacity } : undefined),
      }}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
        ...(blur && !genie.active() ? dialogSurfaceStyle() : {}),
      }}
    >
      <GenieDialogSurface
        genie={genie}
        fallbackOrigin="center center"
        fallbackScale={blur ? 0.92 : 0.98}
        fallbackOffsetY={blur ? 12 : 8}
        style={{
          flex: 1,
          minHeight: 0,
          ...(!blur || genie.active() ? dialogSurfaceStyle() : {}),
        }}
        testID="project-form-frame"
      >
        <DialogHeader
          title={caption(p.title)}
          titleSize={p.titleSize || 16}
          height={p.fileReview ? 52 : 51}
          paddingHorizontal={p.fileReview ? inset() : (p.padding ?? 18)}
          borderBottom={!p.fileReview}
          closeDisabled={!canClose()}
          onClose={close}
        />
        <Scroll
          ref={(v) => (scroller = v)}
          style={{
            flex: 1,
            minHeight: 0,
            paddingVertical: p.fileReview ? 0 : (p.padding ?? 16),
            paddingHorizontal: p.fileReview ? inset() : (p.padding ?? 16),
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
            height: p.fileReview ? 69 : (p.footerHeight ?? 52),
            paddingBottom: p.fileReview ? 6 : 0,
            paddingHorizontal: p.fileReview ? inset() : (p.padding ?? 16),
            backgroundColor: p.fileReview ? undefined : colors().subtle,
            borderTopWidth: p.fileReview ? 0 : 1,
            borderColor: colors().line,
          }}
        >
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
              p.fileReview || p.footerHeight
                ? { height: 35, paddingHorizontal: 13 }
                : undefined
            }
            disabled={!canClose()}
            onPress={close}
          />
          <Button
            id="project-form-submit"
            label={caption(
              pending() ? p.pendingLabel || "保存中…" : p.submitLabel || "确定",
            )}
            primary={!p.danger}
            danger={p.danger}
            style={
              p.fileReview || p.footerHeight
                ? { height: 35, paddingHorizontal: 13 }
                : undefined
            }
            disabled={pending() || p.canSave === false}
            onPress={() => void submit()}
          />
        </View>
      </GenieDialogSurface>
    </Dialog>
  );
}
