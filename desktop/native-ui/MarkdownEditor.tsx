import {
  Scroll,
  View,
  cleanup,
  computed,
  signal,
  type ScrollEvent,
  type TextStyle,
  type ViewStyle,
  type WheelEvent,
} from "nsh";
import type { EditorRef } from "nsh/base";
import { BodyEditor } from "./BodyEditor";
import { markdownTools } from "../../src/shared/design-markdown.js";
import { documentCounts } from "../../src/shared/workspace-document-model.js";
import { mirroredScrollTop } from "../../src/shared/workspace-scroll-model.js";
import { Button, Check, Label, caption, colors, points, row } from "./controls";
import { DocumentPreview } from "./DocumentPreview";
import { HeadingMenu, MarkdownInsertTools, MarkdownViewTools, MoreMarkdownTools } from "./MarkdownTools";
import type { Workspace } from "./workspace";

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
  function scrolled(pane: MarkdownPane, e: Pick<ScrollEvent, "size" | "contentSize" | "offset">) {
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

  return { panes, range, move, mirror, scrolled, wheel, previewKey, top, reset, restore };
}

export type MarkdownSync = ReturnType<typeof createMarkdownSync>;

export function MarkdownPreviewPane(p: {
  w?: Workspace;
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
        <DocumentPreview source={p.source} compact={p.compact} error={p.error}
          projectLink={(kind, id) => {
            const w = p.w;
            if (!w) return;
            if (kind === "doc") w.act(() => w.openDocument(id));
            else if (w.requests().some((r) => r.id === id && !r.deletedAt)) w.select(id);
            else w.say(caption("接口不存在或已删除"));
          }}
        />
      </View>
    </Scroll>
  );
}

export function MarkdownSplitEditor(p: {
  w?: Workspace;
  viewPrefix?: string;
  setMode?: (mode: MarkdownLayoutMode) => void;
  zoom?: () => void;
  zoomed?: boolean;
  bindZoom?: (v: any) => void;
  sync: MarkdownSync;
  editor: {
    bind: (node: EditorRef) => void;
    change: (value: string) => void;
    select: (start: number, end: number) => void;
    format: (action: string) => void;
    go: (offset: number) => void;
    reference: (kind: string, id: string, name: string) => void;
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
  scrollableToolbar?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  containerStyle?: ViewStyle;
  toolbarTestID?: string;
  toolbarRole?: "group";
  toolbarLabel?: string;
  toolbarStyle?: ViewStyle;
  toolIdPrefix?: string;
  toolSize?: number;
  toolColor?: string;
  toolButtonStyle?: ViewStyle;
  onAction?: (action: string) => void;
  bindImageButton?: (v: any) => void;
  bindInput?: (v: EditorRef) => void;
  sourcePaneTestID: string;
  inputTestID: string;
  inputLabel: string;
  inputStyle?: Pick<TextStyle, "padding" | "paddingHorizontal" | "paddingVertical"> & {
    fontSize?: number;
    lineHeight?: number;
  };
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
  const mode = () => p.mode ?? "both";
  const action = (key: string) => p.onAction ? p.onAction(key) : p.editor.format(key);
  const edit = (run: () => void) => {
    if (mode() !== "preview") return run();
    p.setMode?.("both");
    requestAnimationFrame(run);
  };
  const toolWidth = signal(0);
  const tools = computed(() => (p.includeImage ? markdownToolsWithImage : markdownTools).slice(1));
  const shown = computed(() => {
    if (!p.scrollableToolbar || !toolWidth()) return tools().length;
    const width = Number(p.toolButtonStyle?.width) || 32;
    // Keep heading, insert and project links visible before fitting the other tools.
    const room = toolWidth() - 16 - 33 - 70 - (p.w ? 33 : 0);
    if (room >= tools().length * (width + 3)) return tools().length;
    return Math.max(0, Math.floor((room - 33) / (width + 3)));
  });
  const overflow = computed(() => tools().slice(shown()));
  const renderTools = () => (
    <>
    <HeadingMenu id={p.toolIdPrefix && p.toolIdPrefix + "heading"} disabled={p.disabled} action={action} />
    <Each of={tools().slice(0, shown())} key={(t) => t[0]}>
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
          onPress={() => action(t()[0])}
        />
      )}
    </Each>
    <If when={overflow().length > 0}>
      {() => (
        <MoreMarkdownTools id={p.toolIdPrefix && p.toolIdPrefix + "more"} tools={overflow()}
          disabled={p.disabled} action={action}
          bind={(ref) => {
            if (overflow().some(([key]) => key === "image")) p.bindImageButton?.(ref);
          }} />
      )}
    </If>
    <MarkdownInsertTools w={p.w} prefix={p.toolIdPrefix || ""} disabled={p.disabled}
      action={action} insertReference={(kind, id, title) => edit(() => p.editor.reference(kind, id, title))} />
    </>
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
            <Scroll horizontal style={{ flex: 1, minWidth: 0 }}
              onLayout={(e) => toolWidth.set(e.bounds.size.width)}>
              <View style={{ ...row, gap: 3, paddingHorizontal: 8 }}>
                {renderTools()}
              </View>
            </Scroll>
          )}
        </If>
        <MarkdownViewTools
          id={p.viewPrefix || p.toolIdPrefix || ""}
          text={p.text}
          go={(offset) => edit(() => p.editor.go(offset))}
          mode={mode()}
          setMode={p.setMode}
          zoom={p.zoom}
          zoomed={p.zoomed}
          bindZoom={p.bindZoom}
        />
      </View>
      <View
        style={{
          flex: p.fixedPaneHeight === undefined ? 1 : undefined,
          minHeight: 0,
          minWidth: 0,
          flexDirection: p.stacked ? "column" : "row",
        }}
      >
        <View
          testID={p.sourcePaneTestID}
          onWheel={p.sync.wheel}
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
          <BodyEditor
            id={p.inputTestID}
            label={p.inputLabel}
            owner={() => p.inputTestID}
            bind={() => {}}
            bindNative={(v) => {
              p.sync.panes.source.ref = {
                scrollTo: ({ y }: { y: number }) => v.setScrollOffset({ x: 0, y }),
              };
              p.editor.bind(v);
              p.bindInput?.(v);
            }}
            readOnly={p.disabled}
            language="markdown"
            lineNumbers={false}
            wrap
            font={p.inputStyle?.fontSize ?? 13}
            line={p.inputStyle?.lineHeight ?? 21}
            value={p.text}
            onInput={p.editor.change}
            onSelection={p.editor.select}
            onFocus={() => p.editor.focused.set(true)}
            onBlur={() => p.editor.focused.set(false)}
            onScroll={(e) => {
              if (mode() !== "preview") p.sync.scrolled("source", e);
            }}
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: colors().bg,
            }}
            styles={{
              content: {
                padding: p.inputStyle?.padding,
                paddingHorizontal: p.inputStyle?.paddingHorizontal,
                paddingVertical: p.inputStyle?.paddingVertical,
              },
            }}
          />
        </View>
        <MarkdownPreviewPane
          w={p.w}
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
