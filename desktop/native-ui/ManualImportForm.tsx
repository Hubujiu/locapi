import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, keymap, Scroll, View, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import { GenieDialogSurface, createDialogGenie } from "./DialogGenie";
import { Dialog } from "nsh/base";
import { localImportModes } from "../../src/shared/local-import-modes.js";
import {
  Button,
  DialogHeader,
  Field,
  Label,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  mountProjectDialog,
  points,
  row,
} from "./controls";
import { confirmDialogOpen } from "./ConfirmDialog";
import { ImportSources, ImportChooser } from "./ImportSources";

export function ManualImportForm(p: {
  mode: string;
  chooseMode: (mode: string) => void;
  file: string;
  directory: string;
  pick: () => Promise<void>;
  paste: string;
  edit: (input: string) => void;
  url: string;
  editUrl: (input: string) => void;
  previewUrl: () => void;
  busy: boolean;
  previewing: boolean;
  error: string;
  preview: (format: string) => void;
  close: () => void;
  submit: () => void;
}) {
  const source = () => localImportModes.find((item) => item.value === p.mode)!;
  const directory = () => p.mode === "apipost-directory";
  const pasteLabel = () =>
    caption(p.mode === "restore" ? "粘贴备份 JSON" : "粘贴 JSON、YAML 或 cURL");
  const size = windowSize;
  const narrow = () => size().width <= 640;
  const width = () => Math.min(1022, Math.max(1, size().width - 32));
  const tallUpload = () => size().width >= 1000 && size().height >= 820;
  const mayPreview = () => p.mode === "interfaces" && !!p.file;
  const height = () =>
    Math.min(
      size().height - 32,
      (directory() ? 607.5 : p.mode === "restore" ? 746.5 : 766) +
        (tallUpload() ? 0 : -51) +
        (narrow() ? 266 : 0) +
        (mayPreview() ? 41 : 0) +
        (p.error ? 32 : 0),
    );
  const left = () => (size().width - width()) / 2;
  const top = () => (size().height - height()) / 2;
  const genie = createDialogGenie({
    frame: () => ({
      left: left(),
      top: top(),
      width: width(),
      height: height(),
    }),
  });
  let focusSource: (() => void) | undefined;
  const close = () => {
    if (!p.busy && !confirmDialogOpen()) genie.dismiss(p.close);
  };
  mountProjectDialog();
  cleanup(
    keymap.bind(
      { escape: close },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  return (
    <Dialog
      testID="manual-import-dialog"
      accessibilityLabel={caption("导入项目（手动）")}
      animation={reduceAppMotion() || genie.active() ? "none" : "fade"}
      closeOnEscape={false}
      closeOnBackdropPress={!genie.active() && !p.busy}
      onCancel={() => {
        if (genie.active() && !p.busy) close();
      }}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      onOpen={() => setTimeout(() => { if (!genie.closing()) focusSource?.(); }, 0)}
      backdropStyle={{
        ...dialogBackdrop(),
        ...(genie.active() ? { opacity: genie.backdropOpacity } : undefined),
      }}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
      }}
    >
      <GenieDialogSurface
        genie={genie}
        fallbackOrigin="center center"
        fallbackScale={0.94}
        fallbackOffsetY={10}
        style={{ flex: 1, minHeight: 0, ...dialogSurfaceStyle() }}
      >
      <DialogHeader
        id="manual-import-header"
        title={caption("导入项目（手动）")}
        height={50}
        paddingLeft={20}
        paddingRight={12}
        closeDisabled={p.busy}
        onClose={close}
      />
      <Scroll
        testID="manual-import-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          paddingHorizontal: narrow() ? 12 : 24,
          paddingVertical: narrow() ? 12 : 18,
        }}
      >
        <View>
          <ImportSources
            items={localImportModes}
            mode={p.mode}
            choose={p.chooseMode}
            busy={p.busy}
            bindFocus={(focus) => (focusSource = focus)}
          />
          <ImportChooser
            label={directory() ? "选择本地项目目录" : source().fileLabel!}
            filename={directory() ? p.directory : p.file}
            height={tallUpload() ? 219 : narrow() ? 132 : 168}
            directory={directory()}
            busy={p.busy}
            pick={p.pick}
          />
          <If when={mayPreview()}>
            {() => (
              <View style={{ ...row, flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                <Button
                  id="manual-preview-openapi"
                  outline
                  label={caption("预览 Swagger / OpenAPI")}
                  disabled={p.busy || p.previewing}
                  onPress={() => p.preview("openapi")}
                />
                <If when={/\.json$/i.test(p.file)}>
                  {() => (
                    <Button
                      id="manual-preview-apipost"
                      outline
                      label={caption("预览 Apipost")}
                      disabled={p.busy || p.previewing}
                      onPress={() => p.preview("apipost")}
                    />
                  )}
                </If>
                <Button
                  id="manual-preview-auto"
                  outline
                  label={caption("预览导入")}
                  disabled={p.busy || p.previewing}
                  onPress={() => p.preview("auto")}
                />
              </View>
            )}
          </If>
          <If when={p.mode === "interfaces"}>
            {() => (
              <View style={{ gap: 5, marginTop: 10 }}>
                <Label style={{ lineHeight: points(19) }}>
                  {caption("或从 OpenAPI URL 导入")}
                </Label>
                <View style={{ ...row, gap: 8 }}>
                  <Field
                    id="manual-import-url"
                    label={caption("OpenAPI URL")}
                    placeholder="http://127.0.0.1:8080/openapi.json"
                    value={p.url}
                    change={p.editUrl}
                    disabled={p.busy}
                    style={{ flex: 1, minWidth: 0, height: 32 }}
                  />
                  <Button
                    id="manual-preview-openapi-url"
                    outline
                    label={caption("从 URL 预览")}
                    style={{ height: 32, paddingHorizontal: 12 }}
                    disabled={p.busy || p.previewing || !p.url.trim()}
                    onPress={p.previewUrl}
                  />
                </View>
              </View>
            )}
          </If>
          <If when={!directory()}>
            {() => (
              <View style={{ gap: 5, marginTop: 10 }}>
                <Label style={{ lineHeight: points(19) }}>
                  {caption(
                    p.mode === "restore"
                      ? "或粘贴备份 JSON"
                      : "或粘贴 JSON、YAML 或 cURL",
                  )}
                </Label>
                <CodeField
                  id="manual-import-text"
                  label={pasteLabel()}
                  placeholder={pasteLabel()}
                  value={p.paste}
                  change={p.edit}
                  disabled={p.busy}
                  style={{
                    height: 86,
                    padding: 9,
                    borderColor: colors().line,
                    backgroundColor: colors().bg,
                  }}
                />
                <Label wrap size={12} color={colors().muted}>
                  {caption("同时选择文件和粘贴时，使用所选文件。")}
                </Label>
              </View>
            )}
          </If>
          <Label
            wrap
            size={12}
            color={colors().muted}
            style={{ marginTop: 14 }}
          >
            {caption("仅从本机选择或粘贴内容，不发送其中的请求。")}
          </Label>
        </View>
      </Scroll>
      <If when={!!p.error}>
        {() => (
          <View
            accessibilityLiveRegion="polite"
            style={{
              paddingHorizontal: narrow() ? 12 : 24,
              paddingVertical: 6,
            }}
          >
            <Label id="manual-import-error" wrap color={colors().red}>
              {p.error}
            </Label>
          </View>
        )}
      </If>
      <View
        testID="manual-import-footer"
        style={{
          ...row,
          height: 66,
          gap: 8,
          justifyContent: "flex-end",
          paddingHorizontal: 20,
          borderTopWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Button
          outline
          label={caption("取消")}
          disabled={p.busy}
          style={{ height: 35, paddingHorizontal: 13 }}
          onPress={close}
        />
        <Button
          id="manual-import-submit"
          primary
          disabled={p.busy || p.previewing}
          label={caption("导入")}
          style={{ height: 35, paddingHorizontal: 13 }}
          onPress={p.submit}
        />
      </View>
      </GenieDialogSurface>
    </Dialog>
  );
}
