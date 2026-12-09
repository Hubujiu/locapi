import {
  Scroll,
  View,
  cleanup,
  signal,
  type ScrollEvent,
  type TextStyle,
  type ViewStyle,
  type WheelEvent,
} from "nsh";
import { Input } from "nsh/base";
import { markdownTools } from "../../src/shared/design-markdown.js";
import { documentCounts } from "../../src/shared/workspace-document-model.js";
import { mirroredScrollTop } from "../../src/shared/workspace-scroll-model.js";
import { Button, Check, Label, caption, colors, points, row } from "./controls";
import { DocumentPreview } from "./DocumentPreview";

export const markdownToolsWithImage = markdownTools.flatMap((t) =>
  t[0] === "link" ? [t, ["image", "", "插入本地图片"]] : [t],
);

export type MarkdownPane = "source" | "preview";
export type MarkdownLayoutMode = "source" | "both" | "preview";

export interface MarkdownSyncOptions {
  initialTop?: { source?: number; preview?: number };
  active: () => boolean;
  canMirror: () => boolean;
  lineStep?: number;
  onPosition?: (pane: MarkdownPane, top: number) => void;
  onWheelOverflow?: (remainder: number) => void;
}

export function createMarkdownSync(opts: MarkdownSyncOptions) {
  const panes: Record<
    MarkdownPane,
    { ref: any; top: number; body: number; height: number; expected: number | null }
  > = {
    source: { ref: null, top: opts.initialTop?.source || 0, body: 0, height: 0, expected: null },
    preview: { ref: null, top: opts.initialTop?.preview || 0, body: 0, height: 0, expected: null },
  };
  const resetTick = signal(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (timer) clearTimeout(timer);
  });

  const range = (pane: MarkdownPane) => Math.max(0, panes[pane].body - panes[pane].height);
  function move(pane: MarkdownPane, top: number) {
    const info = panes[pane];
    info.expected = top;
    info.top = top;
    info.ref?.scrollTo({ y: top, animated: false });
    opts.onPosition?.(pane, top);
  }
  function mirror(from: MarkdownPane) {
    if (!opts.canMirror() || !range(from)) return;
    const to: MarkdownPane = from === "source" ? "preview" : "source";
    const y = mirroredScrollTop(panes[from].top, range(from), range(to));
    if (Math.abs(y - panes[to].top) > 1) move(to, y);
  }
  function scrolled(pane: MarkdownPane, e: ScrollEvent) {
    if (!opts.active()) return;
    const info = panes[pane],
      expected = info.expected;
    info.expected = null;
    info.height = e.size.height;
    info.body = e.contentSize.height;
    info.top = e.offset.y;
    opts.onPosition?.(pane, info.top);
    if (expected === null || Math.abs(expected - info.top) > 1) mirror(pane);
  }
  function wheel(e: WheelEvent) {
    if (e.modifiers.control || Math.abs(e.delta.x) > Math.abs(e.delta.y)) return;
    const delta = e.delta.y * (e.deltaMode === "lines" ? points(opts.lineStep ?? 21) * 3 : 1);
    const cur = panes.source.top;
    const y = Math.max(0, Math.min(range("source"), cur + delta));
    const remainder = delta - (y - cur);
    if (y !== cur) {
      move("source", y);
      mirror("source");
    }
    if (Math.abs(remainder) > 1) opts.onWheelOverflow?.(remainder);
  }
  function previewKey(key: string) {
    const info = panes.preview,
      step = Math.max(1, info.height * 0.875);
    const y = ({
      PageDown: info.top + step,
      PageUp: info.top - step,
      Home: 0,
      End: range("preview"),
    } as Record<string, number>)[key];
    if (y === undefined) return;
    move("preview", Math.max(0, Math.min(range("preview"), y)));
    mirror("preview");
  }
  function top() {
    move("source", 0);
    move("preview", 0);
  }
  function reset(sourceTop = 0, previewTop = 0) {
    panes.source.top = sourceTop;
    panes.source.body = 0;
    panes.source.expected = null;
    panes.preview.top = previewTop;
    panes.preview.body = 0;
    panes.preview.expected = null;
    resetTick.set(resetTick() + 1);
  }
  function restore(optsRestore?: {
    delay?: number;
    source?: boolean;
    preview?: boolean;
    mirrorAfter?: boolean;
    after?: () => void;
  }) {
    if (timer) clearTimeout(timer);
    const saved = { source: panes.source.top, preview: panes.preview.top };
    timer = setTimeout(() => {
      if (!opts.active()) return;
      if (optsRestore?.source !== false) move("source", saved.source);
      if (optsRestore?.preview !== false) move("preview", saved.preview);
      if (optsRestore?.mirrorAfter) mirror("source");
      optsRestore?.after?.();
    }, optsRestore?.delay ?? 65);
  }

  return { panes, resetTick, range, move, mirror, scrolled, wheel, previewKey, top, reset, restore };
}

export type MarkdownSync = ReturnType<typeof createMarkdownSync>;

export function MarkdownPreviewPane(p: {
  sync: MarkdownSync;
  source: string;
  error?: (msg: string) => void;
  compact?: boolean;
  testID: string;
  accessibilityLabel?: string;
  focusable?: boolean;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  onBodyLayout?: () => void;
}) {
  return (
    <Scroll
      testID={p.testID}
      accessibilityLabel={p.accessibilityLabel}
      focusable={p.focusable ?? true}
      ref={(v) => {
        p.sync.panes.preview.ref = v;
      }}
      captureKeys={["PageDown", "PageUp", "Home", "End"]}
      onKeyDown={(e) => {
        if (
          !e.modifiers.control &&
          !e.modifiers.platform &&
          !e.modifiers.shift &&
          !e.modifiers.alt
        )
          p.sync.previewKey(e.key);
      }}
      onLayout={(e) => {
        p.sync.panes.preview.height = e.bounds.size.height;
      }}
      onScroll={(e) => p.sync.scrolled("preview", e)}
      style={p.style ?? { flex: 1, minHeight: 0, minWidth: 0 }}
    >
      <View
        onLayout={(e) => {
          p.sync.panes.preview.body = e.bounds.size.height;
          p.onBodyLayout?.();
        }}
        style={p.contentStyle}
      >
        <DocumentPreview source={p.source} compact={p.compact} error={p.error} />
      </View>
    </Scroll>
  );
}

export function MarkdownSplitEditor(p: {
  sync: MarkdownSync;
  editor: {
    bind: (node: any) => void;
    change: (value: string) => void;
    select: (start: number, end: number) => void;
    format: (action: string) => void;
    focused: { set: (v: boolean) => void };
  };
  text: string;
  preview: string;
  error?: (msg: string) => void;
  mode?: MarkdownLayoutMode;
  stacked?: boolean;
  includeImage?: boolean;
  disabled?: boolean;
  compactPreview?: boolean;
  fixedPaneHeight?: number;
  minInputHeight?: number;
  inputPadding?: number;
  scrollableToolbar?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  containerStyle?: ViewStyle;
  toolbarTestID?: string;
  toolbarRole?: "group";
  toolbarLabel?: string;
  toolbarStyle?: ViewStyle;
  toolbarRight?: any;
  toolIdPrefix?: string;
  toolSize?: number;
  toolColor?: string;
  toolButtonStyle?: ViewStyle;
  onAction?: (action: string) => void;
  bindImageButton?: (v: any) => void;
  bindInput?: (v: any) => void;
  sourcePaneTestID: string;
  inputTestID: string;
  inputLabel: string;
  inputStyle?: TextStyle;
  previewPaneTestID: string;
  previewLabel: string;
  previewContentStyle?: ViewStyle;
  linked: boolean;
  onToggleLink: () => void;
  countId?: string;
  countSize?: number;
  linkId?: string;
  topId?: string;
}) {
  const sourceHeight = signal(0),
    contentHeight = signal(0);
  let lastReset = p.sync.resetTick();
  const mode = () => p.mode ?? "both";
  const tools = () => (p.includeImage ? markdownToolsWithImage : markdownTools);
  const currentContentHeight = () => {
    if (p.sync.resetTick() !== lastReset) {
      lastReset = p.sync.resetTick();
      return 0;
    }
    return contentHeight();
  };
  const renderTools = () => (
    <Each of={tools()} key={(t) => t[0]}>
      {(t) => (
        <Button
          id={p.toolIdPrefix ? p.toolIdPrefix + t()[0] : undefined}
          title={caption(t()[2])}
          icon={"markdown/" + t()[0]}
          size={p.toolSize ?? 15}
          color={p.toolColor}
          disabled={p.disabled}
          bind={(v) => {
            if (t()[0] === "image") p.bindImageButton?.(v);
          }}
          style={p.toolButtonStyle}
          onPress={() =>
            p.onAction ? p.onAction(t()[0]) : p.editor.format(t()[0])
          }
        />
      )}
    </Each>
  );
  return (
    <View
      testID={p.testID}
      accessibilityLabel={p.accessibilityLabel}
      style={p.containerStyle}
    >
      <View
        testID={p.toolbarTestID}
        role={p.toolbarRole}
        accessibilityLabel={p.toolbarLabel}
        style={{
          ...row,
          flexWrap: p.scrollableToolbar ? "nowrap" : "wrap",
          backgroundColor: colors().top,
          ...p.toolbarStyle,
        }}
      >
        <If when={p.scrollableToolbar} else={renderTools()}>
          {() => (
            <Scroll horizontal style={{ flex: 1, minWidth: 0 }}>
              <View style={{ ...row, gap: 3, paddingHorizontal: 8 }}>
                {renderTools()}
              </View>
            </Scroll>
          )}
        </If>
        {p.toolbarRight}
      </View>
      <View
        style={{
          flex: p.fixedPaneHeight === undefined ? 1 : undefined,
          minHeight: 0,
          minWidth: 0,
          flexDirection: p.stacked ? "column" : "row",
        }}
      >
        <Scroll
          testID={p.sourcePaneTestID}
          ref={(v) => {
            p.sync.panes.source.ref = v;
          }}
          onLayout={(e) => {
            const h = e.bounds.size.height;
            if (h > 0) {
              p.sync.panes.source.height = h;
              if (sourceHeight() !== h) sourceHeight.set(h);
            }
          }}
          onScroll={(e) => {
            if (mode() !== "preview") p.sync.scrolled("source", e);
          }}
          style={{
            height: p.fixedPaneHeight,
            maxHeight: p.fixedPaneHeight,
            flex: p.fixedPaneHeight !== undefined && p.stacked ? undefined : 1,
            minHeight: 0,
            minWidth: 0,
            display: mode() === "preview" ? "none" : "flex",
            borderRightWidth: mode() === "both" && !p.stacked ? 1 : 0,
            borderBottomWidth: mode() === "both" && p.stacked ? 1 : 0,
            borderColor: colors().line,
          }}
        >
          <Input
            multiline
            testID={p.inputTestID}
            accessibilityLabel={p.inputLabel}
            ref={(v) => {
              p.editor.bind(v);
              p.bindInput?.(v);
            }}
            readonly={p.disabled}
            autoCapitalize="none"
            autoCorrect={false}
            value={p.text}
            onChange={(e) => p.editor.change(e.value)}
            onSelectionChange={(e) => p.editor.select(e.start, e.end)}
            onFocus={() => p.editor.focused.set(true)}
            onBlur={() => p.editor.focused.set(false)}
            onWheel={p.sync.wheel}
            onContentSizeChange={(e) => {
              const h = Math.ceil(e.size.height) + (p.inputPadding ?? 28);
              if (contentHeight() !== h) contentHeight.set(h);
              p.sync.panes.source.body = Math.max(
                h,
                p.fixedPaneHeight ?? p.sync.panes.source.height,
              );
            }}
            style={{
              flexShrink: 0,
              minHeight: p.fixedPaneHeight,
              height: Math.max(
                currentContentHeight(),
                p.fixedPaneHeight ?? (sourceHeight() || (p.minInputHeight ?? 120)),
              ),
              fontFamily: "monospace",
              color: colors().text,
              backgroundColor: colors().bg,
              ...p.inputStyle,
            }}
          />
        </Scroll>
        <MarkdownPreviewPane
          sync={p.sync}
          source={p.preview}
          compact={p.compactPreview}
          error={p.error}
          testID={p.previewPaneTestID}
          accessibilityLabel={p.previewLabel}
          focusable={mode() !== "source"}
          onBodyLayout={() => {
            if (mode() === "both") p.sync.mirror("source");
          }}
          style={{
            height: p.fixedPaneHeight,
            maxHeight: p.fixedPaneHeight,
            flex: p.fixedPaneHeight !== undefined && p.stacked ? undefined : 1,
            minHeight: 0,
            minWidth: 0,
            display: mode() === "source" ? "none" : "flex",
          }}
          contentStyle={p.previewContentStyle}
        />
      </View>
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          justifyContent: "space-between",
          minHeight: 26,
          paddingHorizontal: 12,
          paddingLeft: 16,
          borderTopWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Label
          id={p.countId}
          size={p.countSize ?? 12}
          tabular
          color={colors().muted}
        >
          {documentCounts(p.text)}
        </Label>
        <View style={{ ...row, gap: 12 }}>
          <Check
            id={p.linkId}
            label={caption("同步滚动")}
            checked={p.linked}
            size={13}
            onChange={p.onToggleLink}
            style={{ gap: 4, height: 23, minHeight: 23 }}
          >
            <Label size={12} color={colors().muted}>
              {caption("同步滚动")}
            </Label>
          </Check>
          <Button
            id={p.topId}
            label={caption("回到顶部")}
            size={12}
            color={colors().muted}
            style={{ height: 22, paddingHorizontal: 4 }}
            onPress={p.sync.top}
          />
        </View>
      </View>
    </View>
  );
}
