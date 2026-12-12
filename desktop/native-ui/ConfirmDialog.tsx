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
import { reduceAppMotion } from "./Motion";
import { GenieDialogSurface, createDialogGenie } from "./DialogGenie";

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
  const iconName = () =>
    p.tone === "danger"
      ? "status-danger"
      : p.tone === "warning"
        ? "status-warning"
        : "info";
  const ink = () =>
    p.tone === "danger"
      ? colors().red
      : p.tone === "warning"
        ? colors().amber
        : colors().blue;

  return (
    <View
      accessibilityElementsHidden
      style={{
        flexShrink: 0,
        marginTop: 2,
        padding: 6,
        borderRadius: 12,
        backgroundColor: ink() + "18",
      }}
    >
      <Glyph
        name={iconName()}
        variant="solid-tint"
        size={26}
        color={ink()}
      />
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
  const dialogHeight = () => measuredHeight() || estimatedHeight();
  const top = () =>
    Math.max(16, Math.round((windowSize().height - dialogHeight()) / 2));
  const left = () =>
    Math.max(16, Math.round((windowSize().width - width()) / 2));

  const genie = createDialogGenie({
    frame: () => ({
      left: left(),
      top: top(),
      width: width(),
      height: dialogHeight(),
    }),
  });
  const choose = (action: string | null) =>
    genie.dismiss(() => settleActive(action));
  const dismiss = () => choose(cancelAction ? cancelAction.id : null);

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
      animation={reduceAppMotion() || genie.active() ? "none" : "fade"}
      closeOnEscape={false}
      closeOnBackdropPress={!genie.active() && allowBackdrop}
      onCancel={() => {
        if (genie.active() && allowBackdrop) dismiss();
      }}
      onOpen={() => requestAnimationFrame(() => { if (!genie.closing()) focusInitial(); })}
      onOpenChange={(e) => {
        if (!e.open && allowBackdrop) dismiss();
      }}
      backdropStyle={{
        ...dialogBackdrop(),
        ...(genie.active() ? { opacity: genie.backdropOpacity } : undefined),
      }}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        maxHeight: maxHeight(),
        ...(!genie.active() ? dialogSurfaceStyle() : {}),
      }}
    >
      <GenieDialogSurface
        genie={genie}
        autoHeight
        fallbackOrigin="center center"
        fallbackScale={0.94}
        fallbackOffsetY={8}
        testID="confirm-dialog-frame"
        style={{
          width: "100%",
          ...(genie.active() ? dialogSurfaceStyle() : {}),
        }}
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
                    onPress={() => choose(item().id)}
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
      </GenieDialogSurface>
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
