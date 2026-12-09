import {
  cleanup,
  colorScheme,
  keymap,
  Scroll,
  signal,
  View,
  windowSize,
  type ViewRef,
} from "nsh";
import { Dialog } from "nsh/base";
import {
  Button,
  Glyph,
  Label,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  points,
  row,
} from "./controls";
import { reduceAppMotion, OriginSpringSurface } from "./Motion";

export type ConfirmTone = "warning" | "danger" | "info";
export type ConfirmActionTone = "primary" | "secondary" | "danger";

export interface ConfirmAction {
  id: string;
  label: string;
  tone?: ConfirmActionTone;
  role?: "default" | "cancel" | "destructive";
}

export interface ConfirmOptions {
  title?: string | null;
  description?: string | null;
  tone?: ConfirmTone;
  actions: ConfirmAction[];
  initialAction?: string;
  closeOnEscape?: boolean;
  closeOnBackdropPress?: boolean;
}

export interface ConfirmResult {
  action: string | null;
}

type PendingPrompt = {
  id: number;
  options: ConfirmOptions;
  resolve: (result: ConfirmResult) => void;
};

let nextPromptId = 1;
const activePrompt = signal<PendingPrompt | null>(null);
const queuedPrompts: PendingPrompt[] = [];
let settlingOutside = false;

export const confirmDialogOpen = () =>
  activePrompt() !== null || settlingOutside;

function advanceQueue() {
  if (activePrompt() || !queuedPrompts.length) return;
  activePrompt.set(queuedPrompts.shift()!);
}

function settleActive(action: string | null) {
  const current = activePrompt();
  if (!current) return;
  settlingOutside = true;
  activePrompt.set(null);
  current.resolve({ action });
  advanceQueue();
  setTimeout(() => {
    settlingOutside = false;
  }, 0);
}

export const confirmDialog = {
  show(options: ConfirmOptions): Promise<ConfirmResult> {
    return new Promise((resolve) => {
      const entry: PendingPrompt = {
        id: nextPromptId++,
        options,
        resolve,
      };
      if (!activePrompt()) {
        activePrompt.set(entry);
      } else {
        queuedPrompts.push(entry);
      }
    });
  },
};

function resolveActionTones(actions: ConfirmAction[]): ConfirmActionTone[] {
  const lastDefaultIndex = actions.reduce(
    (found, item, index) =>
      item.role !== "cancel" && item.role !== "destructive" ? index : found,
    -1,
  );
  return actions.map((item, index) => {
    if (item.tone) return item.tone;
    if (item.role === "cancel") return "secondary";
    if (item.role === "destructive") return "danger";
    return index === lastDefaultIndex ? "primary" : "secondary";
  });
}

function resolveDialogTone(
  options: ConfirmOptions,
  tones: ConfirmActionTone[],
): ConfirmTone {
  if (options.tone) return options.tone;
  if (tones.includes("danger")) return "danger";
  const text = `${options.title || ""} ${options.description || ""}`;
  if (/未保存|关闭|放弃|切换|断开|丢弃|清除|重置|覆盖|副作用/.test(text))
    return "warning";
  return "info";
}

function StatusBadge(p: { tone: ConfirmTone }) {
  const dark = () => colorScheme() === "dark";
  const ringBg = () =>
    p.tone === "danger"
      ? colors().redSoft
      : p.tone === "warning"
        ? colors().amberSoft
        : colors().soft;
  const fillBg = () =>
    p.tone === "danger"
      ? colors().red
      : p.tone === "warning"
        ? colors().amber
        : colors().blue;
  const glyphInk = () =>
    dark() && p.tone !== "info" ? "#141821" : "#ffffff";

  return (
    <View
      accessibilityElementsHidden
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: ringBg(),
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        marginTop: 1,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: fillBg(),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <If
          when={p.tone === "info"}
          else={
            <Label
              bold
              size={14}
              color={glyphInk()}
              style={{ lineHeight: points(16) }}
            >
              !
            </Label>
          }
        >
          {() => <Glyph name="info" size={14} color={glyphInk()} />}
        </If>
      </View>
    </View>
  );
}

function ConfirmDialogCard(p: { prompt: PendingPrompt }) {
  const opts = p.prompt.options;
  const actions = opts.actions;
  const tones = resolveActionTones(actions);
  const tone = resolveDialogTone(opts, tones);
  const cancelAction = actions.find((a) => a.role === "cancel");
  const allowEscape = opts.closeOnEscape ?? !!cancelAction;
  const allowBackdrop = opts.closeOnBackdropPress ?? !!cancelAction;
  const dismiss = () => settleActive(cancelAction ? cancelAction.id : null);

  mountProjectDialog(true);
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (allowEscape) dismiss();
        },
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );

  const refs = new Map<string, ViewRef>();
  const measuredHeight = signal(0);
  const width = () => Math.min(440, Math.max(280, windowSize().width - 32));
  const maxHeight = () => Math.min(480, Math.max(180, windowSize().height - 32));
  const description = (opts.description || "").trim();
  const title = (opts.title || caption("提示")).trim();
  const estimatedHeight = () => {
    const descLines = description
      ? Math.min(
          10,
          description
            .split("\n")
            .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 24)), 0),
        )
      : 0;
    return Math.min(maxHeight(), Math.max(156, 118 + descLines * 22));
  };
  const top = () => {
    const h = measuredHeight() || estimatedHeight();
    return Math.max(16, Math.round((windowSize().height - h) / 2));
  };

  function focusInitial() {
    const primaryIdx = tones.findIndex((t) => t === "primary");
    const hasDanger = tones.includes("danger");
    const target =
      actions.find((action) => action.id === opts.initialAction) ??
      (primaryIdx >= 0
        ? actions[primaryIdx]
        : (hasDanger || tone === "warning") && cancelAction
          ? cancelAction
          : actions[actions.length - 1]);
    if (target) refs.get(target.id)?.focus();
  }

  function moveFocus(index: number, key: string) {
    if (!actions.length) return;
    let next = index;
    if (key === "ArrowLeft") next = (index + actions.length - 1) % actions.length;
    else if (key === "ArrowRight") next = (index + 1) % actions.length;
    else if (key === "Home") next = 0;
    else if (key === "End") next = actions.length - 1;
    else return;
    refs.get(actions[next].id)?.focus();
  }

  return (
    <Dialog
      testID="confirm-dialog"
      role="alertdialog"
      accessibilityLabel={title}
      accessibilityDescription={description || undefined}
      animation={reduceAppMotion() ? "none" : "fade"}
      closeOnEscape={false}
      closeOnBackdropPress={allowBackdrop}
      onOpen={() => requestAnimationFrame(focusInitial)}
      onOpenChange={(e) => {
        if (!e.open && allowBackdrop) dismiss();
      }}
      backdropStyle={dialogBackdrop()}
      style={{
        position: "absolute",
        left: Math.max(16, Math.round((windowSize().width - width()) / 2)),
        top: top(),
        width: width(),
        maxHeight: maxHeight(),
        ...dialogSurfaceStyle(),
      }}
    >
      <OriginSpringSurface
        origin="center center"
        fromScale={0.94}
        offsetY={8}
        testID="confirm-dialog-frame"
        style={{ width: "100%" }}
      >
        <View
          onLayout={(e) => {
            if (e.bounds.size.height > 0)
              measuredHeight.set(Math.ceil(e.bounds.size.height));
          }}
          style={{
            paddingTop: 22,
            paddingHorizontal: 22,
            paddingBottom: 18,
            gap: 20,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
            <StatusBadge tone={tone} />
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <Label
                id="confirm-dialog-title"
                size={16}
                bold
                wrap
                color={colors().text}
                style={{ lineHeight: points(22) }}
              >
                {title}
              </Label>
              <If when={!!description}>
                {() => (
                  <Scroll
                    style={{
                      maxHeight: Math.max(80, maxHeight() - 140),
                      minWidth: 0,
                    }}
                  >
                    <Label
                      id="confirm-dialog-message"
                      size={13}
                      wrap
                      color={colors().secondary}
                      style={{ lineHeight: points(20) }}
                    >
                      {description}
                    </Label>
                  </Scroll>
                )}
              </If>
            </View>
          </View>
          <View
            style={{
              ...row,
              justifyContent: "flex-end",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <Each of={actions} key={(item) => item.id}>
              {(item, i) => {
                const actionTone = () => tones[i()];
                const isPrimary = () => actionTone() === "primary";
                const isDanger = () => actionTone() === "danger";
                const isSecondary = () => actionTone() === "secondary";
                return (
                  <Button
                    id={"confirm-dialog-action-" + item().id}
                    label={item().label}
                    primary={isPrimary()}
                    danger={isDanger()}
                    gradient={isPrimary() || isDanger()}
                    outline={isSecondary()}
                    color={isSecondary() ? colors().text : undefined}
                    bind={(v) => {
                      if (v) refs.set(item().id, v);
                      else refs.delete(item().id);
                    }}
                    onKey={(key) => moveFocus(i(), key)}
                    onPress={() => settleActive(item().id)}
                    style={{
                      height: 34,
                      minWidth: isSecondary() ? 74 : 84,
                      paddingHorizontal: isSecondary() ? 14 : 16,
                      ...(isSecondary()
                        ? {
                            backgroundColor: colors().bg,
                            borderColor: colors().edge,
                          }
                        : undefined),
                    }}
                    hoverStyle={
                      isSecondary()
                        ? { backgroundColor: colors().hover }
                        : undefined
                    }
                  />
                );
              }}
            </Each>
          </View>
        </View>
      </OriginSpringSurface>
    </Dialog>
  );
}

export function ConfirmDialogHost() {
  cleanup(() => {
    const current = activePrompt();
    if (current) {
      activePrompt.set(null);
      current.resolve({ action: null });
    }
    while (queuedPrompts.length) {
      queuedPrompts.shift()!.resolve({ action: null });
    }
  });
  return (
    <Each
      of={activePrompt() ? [activePrompt()!] : []}
      key={(item) => item.id}
    >
      {(entry) => <ConfirmDialogCard prompt={entry()} />}
    </Each>
  );
}
