import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, computed, effect, keymap, signal, View } from "nsh";
import { directoryOptions } from "../../src/shared/folder-tree.js";
import { documentTextEditor } from "./document-edit";
import { MarkdownSplitEditor, createMarkdownSync } from "./MarkdownEditor";
import { directoryDetails, editDirectoryDetails } from "./directory-scopes";
import type { DirectoryListState } from "./directory-list-state";
import {
  Button,
  Label,
  MenuChoice,
  caption,
  colors,
  points,
  row,
} from "./controls";
import type { RecordData, Workspace } from "./workspace";

const layouts = [
  { value: "source", label: "仅编辑", icon: "doc-edit-only" },
  { value: "both", label: "双栏", icon: "doc-split" },
  { value: "preview", label: "仅预览", icon: "preview" },
] as const;

export function DirectorySettings(p: {
  w: Workspace;
  path: string;
  state: DirectoryListState;
  compact: boolean;
  height: number;
}) {
  const { w, path, state } = p;
  const ownerId = w.project()?.id;
  const owner = () => w.project()!;
  const draft = () => w.directoryScopeDrafts()[path];
  const details = computed(() => directoryDetails(owner(), path, draft()));
  const selectedService = computed(() => details().serviceId);
  const retained = computed(() => owner().settings?.nativeInheritance);
  const applicable = () =>
    !retained() ||
    draft()?.creating ||
    retained().folders.some((node: RecordData) => node.path === path);
  const busy = () => w.savingDirectoryScopes() || w.saving() || w.lifecycle();
  const parentOptions = computed(() =>
    directoryOptions(owner())
      .filter(([value]) => value !== path && !value.startsWith(path + "/"))
      .filter(
        ([value]) =>
          !retained() ||
          !value ||
          retained().folders.some((node: RecordData) => node.path === value),
      )
      .map(([value, label]) => ({
        value,
        label: value ? label : caption(label),
      })),
  );
  const services = computed(() => {
    if (retained())
      return [{ value: selectedService(), label: caption("继承项目服务") }];
    const result = [
      { value: "", label: caption("继承父级") },
      ...(owner().servers || []).map((item: RecordData) => ({
        value: item.id,
        label: item.name,
      })),
    ];
    const selected = selectedService();
    if (selected && !result.some((entry) => entry.value === selected))
      result.push({
        value: selected,
        label: caption("已删除服务（保留引用）"),
      });
    return result;
  });
  const label = (text: string) => (
    <Label color={colors().muted} style={{ minHeight: points(19) }}>
      {caption(text)}
    </Label>
  );
  const choiceStyle = () => ({
    height: 39,
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: cornerRadius,
    paddingLeft: 12,
    paddingRight: 4,
    backgroundColor: colors().bg,
  });
  const mode = state.descriptionMode,
    expanded = state.descriptionExpanded,
    linked = state.descriptionLinked,
    position = state.descriptionPosition;
  const value = () => details().description;
  const preview = signal(value());
  let mounted = true,
    zoom: any,
    image: any;
  const current = () =>
    mounted &&
    w.project()?.id === ownerId &&
    w.pane() === "directory" &&
    w.activeFolder() === path &&
    state.activePanel() === "description";
  const editor = documentTextEditor(
    value,
    (description) => editDirectoryDetails(w, path, { description }),
    () => current() && mode() !== "preview" && applicable() && !busy(),
    position.selection,
    (selection) => {
      position.selection = selection;
    },
  );
  const sync = createMarkdownSync({
    initialTop: { source: position.source, preview: position.preview },
    active: current,
    canMirror: () => linked() && mode() === "both",
    onPosition: (pane, y) => {
      position[pane] = y;
    },
  });
  cleanup(() => {
    mounted = false;
  });
  effect(() => {
    if (!expanded()) return;
    cleanup(
      keymap.bind(
        {
          escape: () => {
            expanded.set(false);
            requestAnimationFrame(() => current() && zoom?.focus());
          },
        },
        { scope: "app", when: "always", overFocused: true },
      ),
    );
  });
  effect(() => {
    const text = value();
    if (mode() === "source" || text === preview()) return;
    const timer = setTimeout(() => {
      if (current() && text === value()) preview.set(text);
    }, 100);
    cleanup(() => clearTimeout(timer));
  });
  effect(() => {
    mode();
    expanded();
    sync.restore({
      source: mode() !== "preview",
      preview: mode() !== "source",
      mirrorAfter: mode() === "both",
    });
  });
  function format(action: string) {
    const apply = () => {
      if (!current()) return;
      if (action === "image") w.act(() => editor.image(() => image?.focus()));
      else editor.format(action);
    };
    if (mode() === "preview") {
      mode.set("both");
      requestAnimationFrame(apply);
    } else apply();
  }
  const iconSize = 16;
  const iconStyle = { height: 32, width: 32, paddingHorizontal: 0 };
  return (
    <>
      <View
        testID="directory-settings-fields"
        style={{
          flexDirection: p.compact ? "column" : "row",
          gap: 12,
          display: expanded() ? "none" : "flex",
        }}
      >
        <View style={{ flexGrow: 1, flexBasis: 0, minWidth: 0, gap: 4 }}>
          {label("服务（前置 URL）")}
          <MenuChoice
            id="directory-settings-service"
            customNames label={caption("服务（前置 URL）")}
            value={details().serviceId}
            options={services()}
            color={colors().muted}
            disabled={busy() || !!retained()}
            style={choiceStyle()}
            change={(serviceId) => editDirectoryDetails(w, path, { serviceId })}
          />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 0, minWidth: 0, gap: 4 }}>
          {label("上级目录")}
          <MenuChoice
            id="directory-settings-parent"
            customNames label={caption("上级目录")}
            value={details().parent}
            options={parentOptions()}
            color={colors().muted}
            disabled={busy() || !applicable()}
            style={choiceStyle()}
            change={(parent) => editDirectoryDetails(w, path, { parent })}
          />
        </View>
      </View>
      <MarkdownSplitEditor
        testID="directory-description"
        accessibilityLabel={caption("目录说明")}
        sync={sync}
        editor={editor}
        text={value()}
        preview={preview()}
        error={w.say}
        mode={mode()}
        stacked={p.compact}
        includeImage
        disabled={busy() || !applicable()}
        containerStyle={{
          height: p.height,
          minWidth: 0,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
        toolbarTestID="directory-description-tools"
        toolbarRole="group"
        toolbarLabel={caption("目录 Markdown 工具")}
        toolbarStyle={{ paddingHorizontal: 5 }}
        toolIdPrefix="directory-markdown-"
        toolSize={iconSize}
        toolColor={colors().secondary}
        toolButtonStyle={iconStyle}
        bindImageButton={(v) => {
          image = v;
        }}
        onAction={format}
        toolbarRight={
          <View style={{ ...row, flexGrow: 1, justifyContent: "flex-end" }}>
            <Each of={layouts} key={(layout) => layout.value}>
              {(layout) => (
                <Button
                  id={"directory-description-" + layout().value}
                  title={caption(layout().label)}
                  icon={layout().icon}
                  iconVariant="outline"
                  size={iconSize}
                  selected={mode() === layout().value}
                  pressed={mode() === layout().value}
                  style={iconStyle}
                  onPress={() => mode.set(layout().value)}
                />
              )}
            </Each>
            <Button
              id="directory-description-zoom"
              title={caption(expanded() ? "退出全屏" : "全屏编辑")}
              icon="editor-expand"
              iconVariant="outline"
              size={iconSize}
              selected={expanded()}
              pressed={expanded()}
              bind={(v) => (zoom = v)}
              style={iconStyle}
              onPress={() => expanded.set(!expanded())}
            />
          </View>
        }
        sourcePaneTestID="directory-description-source-pane"
        inputTestID="directory-description-text"
        inputLabel={caption("目录 Markdown 正文")}
        inputStyle={{
          paddingHorizontal: 16,
          paddingVertical: 14,
          fontSize: 13,
          lineHeight: 21,
        }}
        previewPaneTestID="directory-description-preview-pane"
        previewLabel={caption("说明预览")}
        previewContentStyle={{ paddingHorizontal: 12, paddingVertical: 8 }}
        countId="directory-description-count"
        countSize={11}
        linkId="directory-description-link"
        topId="directory-description-top"
        linked={linked()}
        onToggleLink={() => {
          linked.set(!linked());
          sync.mirror("source");
        }}
      />
    </>
  );
}
