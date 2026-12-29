import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, effect, keymap, Scroll, signal, View } from "nsh";
import { Button, Field, Label, caption, colors, points, row } from "./controls";
import { DocumentSettings } from "./DocumentSettings";
import { DocumentVersionsDialog } from "./DocumentVersionsDialog";
import { documentTextEditor } from "./document-edit";
import {
  MarkdownPreviewPane,
  MarkdownSplitEditor,
  type MarkdownLayoutMode,
  createMarkdownSync,
} from "./MarkdownEditor";
import { openSavedShare } from "./share-data";
import type { RecordData, Workspace } from "./workspace";

export function DocumentWorkspace(p: { w: Workspace; id: string }) {
  const w = p.w,
    id = p.id,
    owner = w.project()?.id,
    doc = () => w.documentById(id);
  const prior = w.documentViews.get(id) || {},
    editing = signal(!!prior.editing),
    mode = signal<MarkdownLayoutMode>("both"),
    expanded = signal(false),
    linked = signal(prior.linked !== false),
    settings = signal(false),
    versionsOpen = signal(false);
  const text = () => String(doc()?.content ?? ""),
    preview = signal(text()),
    frame = signal({ width: 600, height: 650 }),
    head = signal(35);
  let mounted = true,
    toggleButton: any,
    zoomButton: any,
    settingsButton: any,
    imageButton: any;
  const active = () =>
    mounted &&
    w.pane() === "docs" &&
    w.documentId() === id &&
    w.project()?.id === owner &&
    !!doc();
  const remember = (patch: Partial<typeof prior>) =>
    w.documentViews.set(id, { ...w.documentViews.get(id), ...patch });
  const editor = documentTextEditor(
    text,
    (content) => {
      if (doc() && content !== text()) w.editDocument(doc()!, { content });
    },
    () => active() && editing() && mode() !== "preview" && !settings() && !versionsOpen(),
    { start: prior.start || 0, end: prior.end || 0 },
    (r) => remember(r),
  );
  const sync = createMarkdownSync({
    initialTop: { source: prior.sourceTop, preview: prior.previewTop },
    active,
    canMirror: () => editing() && mode() === "both" && linked(),
    onPosition: (pane, top) =>
      remember(pane === "source" ? { sourceTop: top } : { previewTop: top }),
  });
  function restore(focus = false) {
    sync.restore({
      source: editing() && mode() !== "preview",
      preview: !editing() || mode() !== "source",
      after: focus
        ? () => {
            if (editing()) editor.focus();
            else toggleButton?.focus();
          }
        : undefined,
    });
  }
  cleanup(() => {
    mounted = false;
  });
  function setMode(value: MarkdownLayoutMode) {
    mode.set(value);
    preview.set(text());
    restore();
  }
  function toggleZoom() {
    expanded.set(!expanded());
    restore();
  }
  effect(() => {
    if (!expanded() || !active()) return;
    cleanup(keymap.bind({
      escape: () => {
        toggleZoom();
        requestAnimationFrame(() => active() && zoomButton?.focus());
      },
    }, { scope: "app", when: "always", overFocused: true }));
  });
  restore(!!prior.focusSource);
  if (prior.focusSource) remember({ focusSource: false });
  effect(() => {
    const content = text();
    if (!editing() || content === preview()) {
      preview.set(content);
      return;
    }
    const t = setTimeout(() => {
      if (active() && text() === content) preview.set(content);
    }, 120);
    cleanup(() => clearTimeout(t));
  });
  const status = () =>
    w
      .project()
      ?.settings?.statuses?.find((s: RecordData) => s.id === doc()?.statusId)
      ?.name || (doc()?.statusId ? "已删除状态" : "");
  const small = () => frame().width < points(510),
    wide = () => frame().width >= 900;
  const top = () => (expanded() ? 0 : small() ? 16 : wide() ? 42 : 50),
    bottom = () => (expanded() ? 0 : small() ? 16 : wide() && editing() ? 39 : 22);
  const available = () =>
    Math.max(
      editing() ? 300 : 130,
      frame().height - top() - bottom() - (expanded() ? 0 : head() + 12),
    );
  function toggle() {
    editing.set(!editing());
    mode.set("both");
    remember({ editing: editing() });
    preview.set(text());
    restore(true);
  }
  const actionStyle = { height: 35, paddingHorizontal: 12 };
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        backgroundColor: colors().bg,
      }}
    >
      <Scroll
        testID="document-workspace"
        accessibilityLabel="本地 Markdown 文档"
        onLayout={(e) => {
          const s = e.bounds.size;
          if (s.width !== frame().width || s.height !== frame().height)
            frame.set(s);
        }}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      >
        <View
          style={{
            paddingHorizontal: expanded() ? 0 : small() ? 12 : 16,
            paddingTop: top(),
            paddingBottom: bottom(),
            gap: 12,
          }}
        >
          <View
            onLayout={(e) => {
              if (head() !== e.bounds.size.height)
                head.set(e.bounds.size.height);
            }}
            style={{ ...row, display: expanded() ? "none" : "flex", flexWrap: "wrap", gap: 8, minHeight: 32 }}
          >
            <View
              style={{
                ...row,
                flexGrow: 1,
                flexShrink: 1,
                minWidth: Math.min(155, frame().width - 28),
                gap: 8,
              }}
            >
              <If
                when={editing()}
                else={
                  <Label size={23} bold wrap style={{ flexShrink: 1 }}>
                    {doc()?.title || "未命名文档"}
                  </Label>
                }
              >
                {() => (
                  <Field
                    id="workspace-document-title"
                    label="文档标题"
                    value={doc()?.title || ""}
                    change={(title) =>
                      doc() && w.editDocument(doc()!, { title })
                    }
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 30,
                      fontSize: 16,
                      borderWidth: 0,
                      paddingHorizontal: 0,
                      backgroundColor: "transparent",
                    }}
                  />
                )}
              </If>
              <If when={status()}>
                {() => (
                  <Label color={colors().muted} size={12}>
                    {status()}
                  </Label>
                )}
              </If>
            </View>
            <View
              style={{ ...row, flexWrap: "wrap", maxWidth: "100%", gap: 8 }}
            >
              <If
                when={!w.unlistedDocuments().includes(id)}
                else={
                  <Button
                    id="workspace-document-share"
                    label={caption("分享")}
                    outline
                    style={actionStyle}
                    onPress={() => w.say(caption("请先保存文档"))}
                  />
                }
              >
                {() => (
                  <>
                    <Button
                      id="workspace-document-share"
                      label={caption("分享")}
                      outline
                      style={actionStyle}
                      onPress={() =>
                        w.act(() => openSavedShare(w, "document", id, active))
                      }
                    />
                    <Button
                      id="workspace-document-versions"
                      label={caption("历史版本")}
                      outline
                      style={actionStyle}
                      onPress={() => versionsOpen.set(true)}
                    />
                  </>
                )}
              </If>
              <Button
                id="workspace-document-settings"
                label="文档设置"
                outline
                bind={(v) => (settingsButton = v)}
                style={actionStyle}
                onPress={() => settings.set(true)}
              />
              <Button
                id="workspace-document-toggle"
                label={caption(editing() ? "预览" : "编辑")}
                outline
                bind={(v) => (toggleButton = v)}
                style={actionStyle}
                onPress={toggle}
              />
              <Button
                id="workspace-document-save"
                label="保存项目"
                primary
                style={{ ...actionStyle, minWidth: 78 }}
                disabled={w.saving()}
                onPress={() => w.act(w.save)}
              />
            </View>
          </View>
          <If
            when={editing()}
            else={
              <View style={{ height: available(), minHeight: 0 }}>
                <MarkdownPreviewPane
                  w={w}
                  sync={sync}
                  source={preview()}
                  error={w.say}
                  testID="workspace-document-preview"
                  accessibilityLabel="文档预览"
                  contentStyle={{
                    paddingHorizontal: 12,
                    paddingTop: wide() ? 25 : 8,
                    paddingBottom: 12,
                  }}
                />
              </View>
            }
          >
            {() => (
              <MarkdownSplitEditor
                w={w}
                scrollableToolbar
                sync={sync}
                editor={editor}
                text={text()}
                preview={preview()}
                error={w.say}
                stacked={small()}
                mode={mode()}
                setMode={setMode}
                viewPrefix="document-view-"
                zoomed={expanded()}
                zoom={toggleZoom}
                bindZoom={(v) => (zoomButton = v)}
                includeImage
                containerStyle={{
                  height: available(),
                  minHeight: 300,
                  minWidth: 0,
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: colors().line,
                  overflow: "hidden",
                }}
                toolbarTestID="workspace-document-toolbar"
                toolbarLabel="文档格式工具"
                toolbarStyle={{ paddingHorizontal: small() ? 4 : 12 }}
                toolIdPrefix="document-tool-"
                toolSize={15}
                toolButtonStyle={{ width: 36, height: 32, paddingHorizontal: 0 }}
                bindImageButton={(v) => {
                  imageButton = v;
                }}
                onAction={(action) => {
                  const apply = () => {
                    if (!active() || !editing()) return;
                    if (action === "image")
                      w.act(() => editor.image(() => imageButton?.focus()));
                    else editor.format(action);
                  };
                  if (mode() !== "preview") return apply();
                  setMode("both");
                  requestAnimationFrame(apply);
                }}
                sourcePaneTestID="workspace-document-source"
                inputTestID="workspace-document-text"
                inputLabel="Markdown 正文"
                inputStyle={{
                   fontSize: 14,
                   lineHeight: 22,
                  paddingHorizontal: 20,
                  paddingVertical: 16,
                }}
                previewPaneTestID="workspace-document-preview"
                previewLabel="文档预览"
                previewContentStyle={{
                  paddingHorizontal: 12,
                  paddingTop: wide() ? 12 : 8,
                  paddingBottom: 12,
                }}
                countId="workspace-document-count"
                linked={linked()}
                onToggleLink={() => {
                  linked.set(!linked());
                  remember({ linked: linked() });
                }}
              />
            )}
          </If>
        </View>
      </Scroll>
      <If when={settings() && doc()}>
        {() => (
          <DocumentSettings
            w={w}
            doc={doc()!}
            close={() => {
              settings.set(false);
              setTimeout(() => {
                if (active()) settingsButton?.focus();
              }, 0);
            }}
          />
        )}
      </If>
      <If when={versionsOpen() && doc()}>
        {() => (
          <DocumentVersionsDialog
            w={w}
            doc={doc()!}
            close={() => versionsOpen.set(false)}
          />
        )}
      </If>
    </View>
  );
}
