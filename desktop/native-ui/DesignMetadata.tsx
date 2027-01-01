import type { RecordData } from "./workspace";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, signal, windowSize } from "nsh";
import type { EditorRef } from "nsh/base";
import { codeSelection } from "./CodeEditor";
import { documentTextEditor } from "./document-edit";
import { changeDesignFolder, requestFolders } from "./requests/RequestSaveFolders";
import {
  Button,
  Choice,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { DesignImportNotes } from "./DesignImportNotes";
import { MarkdownSplitEditor, createMarkdownSync, type MarkdownLayoutMode } from "./MarkdownEditor";
import { RequestAttributes } from "./requests/RequestAttributes";
import { RequestTags } from "./requests/RequestTags";
import type { Workspace } from "./workspace";

export function DesignHeading(p: { label: string; icon: string }) {
  return (
    <View style={{ ...row, gap: 6, minHeight: 22 }}>
      <Glyph name={p.icon} variant="solid-tint" size={17} color={colors().blue} />
      <Label size={14}>{p.label}</Label>
    </View>
  );
}

export type DescriptionSource = { id: string; fieldId?: string; text: () => string; set: (value: string) => void };

export function DesignMetadata(p: {
  source?: DescriptionSource;
  w: Workspace;
  scrollCanvas?: (dy: number) => void;
  height?: number;
  zoom?: (opener: any) => void;
  zoomed?: boolean;
  bindInput?: (input: EditorRef) => void;
}) {
  const w = p.w,
    r = (): RecordData => p.source
      ? { id: p.source.id, description: p.source.text() }
      : w.current()!,
    standalone = () => p.height !== undefined,
    layout = signal<MarkdownLayoutMode>("both"),
    hostWidth = signal(0),
    narrow = () =>
      hostWidth() > 0 ? hostWidth() < 540 : windowSize().width < 650,
    paneHeight = () =>
      standalone()
        ? Math.max(64, Math.floor(p.height! / (narrow() && layout() === "both" ? 2 : 1)))
        : 100;
  const opened = signal(false),
    linked = signal(true);
  let id = "",
    image: any,
    zoom: any,
    input: EditorRef | undefined,
    selection = { start: 0, end: 0 },
    focusTimer: ReturnType<typeof setTimeout> | undefined;
  const markdown = documentTextEditor(
    () => r()?.description || "",
    (value) => p.source ? p.source.set(value) : w.edit({ description: value }),
    () =>
      opened() &&
      layout() !== "preview" &&
      r()?.id === id &&
      w.pane() === "apis" &&
      (!!p.source || standalone() || w.mode() === "设计"),
    selection,
    (range) => {
      selection = range;
    },
  );
  function remember() {
    if (standalone()) return;
    w.descriptionViews.set(id, {
      open: opened(),
      linked: linked(),
      sourceTop: sync.panes.source.top,
      previewTop: sync.panes.preview.top,
    });
  }
  const sync = createMarkdownSync({
    active: opened,
    canMirror: () => layout() === "both" && linked(),
    lineStep: 18,
    onPosition: remember,
    onWheelOverflow: (remainder) => p.scrollCanvas?.(remainder),
  });
  cleanup(() => {
    if (focusTimer) clearTimeout(focusTimer);
  });
  effect(() => {
    const next = r()?.id;
    if (!next || id === next) return;
    id = next;
    layout.set("both");
    const prior = standalone() ? undefined : w.descriptionViews.get(id);
    opened.set(standalone() || (prior?.open ?? !!r().description));
    linked.set(prior?.linked ?? true);
    selection = { start: 0, end: 0 };
    markdown.reset(selection);
    sync.reset(prior?.sourceTop || 0, prior?.previewTop || 0);
    sync.restore({ delay: 55 });
  });
  function focusRange(start: number, end = start) {
    if (focusTimer) clearTimeout(focusTimer);
    const owner = id;
    focusTimer = setTimeout(() => {
      if (r()?.id === owner && opened()) {
        input?.focus();
        if (input) codeSelection(input, r()?.description || "", start, end);
      }
    }, 45);
  }
  function toggle() {
    opened.set(!opened());
    remember();
    if (opened()) {
      focusRange(selection.start, selection.end);
      sync.restore({ delay: 55 });
    }
  }
  function setLayout(value: MarkdownLayoutMode) {
    layout.set(value);
    sync.restore({ source: value !== "preview", preview: value !== "source", mirrorAfter: value === "both" });
  }
  function format(action: string) {
    const owner = id;
    const apply = () => {
      if (!opened() || r()?.id !== owner) return;
      if (action === "image") w.act(() => markdown.image(() => image?.focus()));
      else markdown.format(action);
    };
    if (layout() !== "preview") return apply();
    setLayout("both");
    requestAnimationFrame(apply);
  }
  const folders = () => requestFolders(w.project() || {}, r() || {});
  return (
    <View
      onLayout={(e) => hostWidth.set(e.bounds.size.width)}
      style={{ gap: standalone() ? 0 : 24 }}
    >
      <If
        when={
          !standalone() &&
          (r()?.importNotes?.length || r()?.importedScriptTasks)
        }
      >
        {() => (
          <Each of={[r()]} key={(v) => v.id}>
            {(v) => <DesignImportNotes request={v()} />}
          </Each>
        )}
      </If>
      <If when={!standalone() && !p.source}>
        {() => (
          <View style={{ gap: 12 }}>
            <View
              style={{
                flexDirection: narrow() ? "column" : "row",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <View
                style={{
                  flex: narrow() ? undefined : 1,
                  alignSelf: narrow() ? "stretch" : undefined,
                  minWidth: 0,
                  gap: 6,
                }}
              >
                <Label color={colors().muted}>{caption("目录")}</Label>
                <Choice
                  id="design-request-folder"
                  customNames label={caption("接口目录")}
                  options={folders()}
                  value={r().folder || ""}
                  disabled={w.saving() || !!w.running() || w.lifecycle() || (!!r()?.nativeInheritance && w.dirty())}
                  change={(folder) => changeDesignFolder(w, folder)}
                  style={{
                    height: 32,
                    borderWidth: 1,
                    borderColor: colors().edge,
                    backgroundColor: colors().bg,
                  }}
                />
                <If when={r()?.nativeInheritance}>
                  {() => (
                    <Label wrap size={12} color={colors().muted}>
                      {caption(w.dirty() ? "请先保存草稿再移动接口" : "移动接口将同步保存原生继承关系")}
                    </Label>
                  )}
                </If>
              </View>
              <View
                style={{
                  flex: narrow() ? undefined : 1,
                  alignSelf: narrow() ? "stretch" : undefined,
                  minWidth: 0,
                  gap: 6,
                }}
              >
                <Label color={colors().muted}>{caption("标签")}</Label>
                <RequestTags w={w} />
              </View>
            </View>
            <RequestAttributes w={w} />
          </View>
        )}
      </If>
      <View style={{ gap: standalone() ? 0 : 9 }}>
        <If when={!standalone()}>
          {() => (
            <View style={{ ...row, justifyContent: "space-between" }}>
              <DesignHeading label="详细说明" icon="request-desc" />
              <If when={opened()}>
                {() => <Button label={caption("收起")} expanded color={colors().blue}
                  style={{ height: 24 }} onPress={toggle} />}
              </If>
            </View>
          )}
        </If>
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            overflow: "hidden",
          }}
        >
          <If
            when={opened()}
            else={
              <Button
                id="open-design-description"
                label="＋ 添加详细说明"
                expanded={false}
                color={colors().blue}
                onPress={toggle}
              />
            }
          >
            {() => (
              <MarkdownSplitEditor
                w={w}
                sync={sync}
                editor={markdown}
                text={r().description || ""}
                preview={r().description || ""}
                error={w.say}
                stacked={narrow()}
                mode={layout()}
                setMode={setLayout}
                zoomed={p.zoomed}
                zoom={p.zoom && (() => p.zoom?.(zoom))}
                bindZoom={(v) => (zoom = v)}
                includeImage
                bindImageButton={(v) => (image = v)}
                onAction={format}
                toolIdPrefix={standalone() ? "description-tool-" : "design-markdown-"}
                viewPrefix={standalone() ? "description-view-" : "design-view-"}
                scrollableToolbar
                compactPreview
                fixedPaneHeight={paneHeight()}
                toolbarStyle={{
                  height: 32,
                  borderBottomWidth: 1,
                  borderColor: colors().line,
                }}
                toolSize={14}
                toolButtonStyle={{
                  width: narrow() ? 26 : 31,
                  height: 28,
                  paddingHorizontal: 0,
                }}
                bindInput={(v) => {
                  input = v;
                  p.bindInput?.(v);
                }}
                sourcePaneTestID="design-markdown-source"
                inputTestID={p.source?.fieldId || (
                  standalone()
                    ? "request-description-input"
                    : "design-description"
                )}
                inputLabel="接口详细说明"
                inputStyle={{ fontSize: 13, padding: 8 }}
                previewPaneTestID="design-markdown-preview"
                previewLabel="说明预览"
                previewContentStyle={{ padding: 8 }}
                linked={linked()}
                onToggleLink={() => {
                  linked.set(!linked());
                  remember();
                }}
              />
            )}
          </If>
        </View>
      </View>
    </View>
  );
}
