import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, signal, windowSize } from "nsh";
import type { EditorRef } from "nsh/base";
import { codeSelection } from "./CodeEditor";
import { documentTextEditor } from "./document-edit";
import { directoryOptions } from "../../src/shared/folder-tree.js";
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
import { MarkdownSplitEditor, createMarkdownSync } from "./MarkdownEditor";
import { RequestAttributes } from "./RequestAttributes";
import { RequestTags } from "./RequestTags";
import type { Workspace } from "./workspace";

export function DesignHeading(p: { label: string; icon: string }) {
  return (
    <View style={{ ...row, gap: 6, minHeight: 22 }}>
      <View
        style={{
          width: 20,
          height: 20,
          borderWidth: 1,
          borderRadius: cornerRadius,
          borderColor: colors().line,
          backgroundColor: colors().panel,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Glyph name={p.icon} size={14} color={colors().blue} />
      </View>
      <Label size={14}>{p.label}</Label>
    </View>
  );
}

export function DesignMetadata(p: {
  w: Workspace;
  scrollCanvas?: (dy: number) => void;
  height?: number;
  bindInput?: (input: EditorRef) => void;
}) {
  const w = p.w,
    r = () => w.current()!,
    standalone = () => p.height !== undefined,
    narrow = () => windowSize().width < 650,
    paneHeight = () =>
      standalone()
        ? Math.max(64, Math.floor(p.height! / (narrow() ? 2 : 1)))
        : 100;
  const opened = signal(false),
    linked = signal(true);
  let id = "",
    input: EditorRef | undefined,
    selection = { start: 0, end: 0 },
    focusTimer: ReturnType<typeof setTimeout> | undefined;
  const markdown = documentTextEditor(
    () => r()?.description || "",
    (value) => w.edit({ description: value }),
    () =>
      opened() &&
      w.current()?.id === id &&
      w.pane() === "apis" &&
      (standalone() || w.mode() === "设计"),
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
    canMirror: linked,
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
      if (w.current()?.id === owner && opened()) {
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
  const folders = () =>
    directoryOptions(w.project() || {}).map(([value, label]) => ({
      value,
      label: value ? label : caption(label),
    }));
  return (
    <View style={{ gap: standalone() ? 0 : 24 }}>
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
      <If when={!standalone()}>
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
                  label={caption("接口目录")}
                  options={folders()}
                  value={r().folder || ""}
                  change={(folder) => w.edit({ folder })}
                  style={{
                    height: 32,
                    borderWidth: 1,
                    borderColor: colors().edge,
                    backgroundColor: colors().bg,
                  }}
                />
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
          {() => <DesignHeading label="详细说明" icon="▧" />}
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
                sync={sync}
                editor={markdown}
                text={r().description || ""}
                preview={r().description || ""}
                error={w.say}
                stacked={narrow()}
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
                toolbarRight={
                  !standalone() ? (
                    <Button
                      label="收起"
                      expanded={true}
                      color={colors().blue}
                      onPress={toggle}
                    />
                  ) : undefined
                }
                bindInput={(v) => {
                  input = v;
                  p.bindInput?.(v);
                }}
                sourcePaneTestID="design-markdown-source"
                inputTestID={
                  standalone()
                    ? "request-description-input"
                    : "design-description"
                }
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
