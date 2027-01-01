import { disabledControl } from "./theme";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Clipboard,
  Image,
  List,
  Scroll,
  View,
  signal,
  windowSize,
  cleanup,
  type JSX,
  type ViewRef,
} from "nsh";
import { Radio, RadioGroup } from "nsh/base";
import { reduceAppMotion } from "./Motion";
import {
  assertScopedExportPreview,
  assertScopedExportResult,
  directoryOpenAPIVersions,
  makeScopedExportInput,
  scopedExportFormats,
  scopedExportKey,
  scopedExportLabels,
  scopedExportRequest,
  scopedExportResources,
  serializeScopedExportFile,
} from "../../src/shared/scoped-export-model.js";
import { socketIOSchemaHasModels } from "../../src/shared/socketio-example-schema.js";
import { ProjectExportScope, projectExportScope, type ExportResource } from "./ProjectExportScope";
import { SwaggerSettings } from "./SwaggerSettings";
import apipostIcon from "./import-icons/apipost.png";
import swaggerIcon from "./import-icons/swagger.png";
import postmanIcon from "./import-icons/postman.png";
import { Button, Check, Glyph, Label, MenuChoice, caption, colors, row } from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import { Callout, RadioDot } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

type OpenAPIVersion = keyof typeof directoryOpenAPIVersions;
type ExportFormat = keyof typeof scopedExportFormats | OpenAPIVersion;
type FormatOption = Exclude<ExportFormat, "apipost-directory"> | "apipost-clipboard" | "locapi";
type ClipboardResource = Pick<ExportResource, "id" | "name"> & {
  kind: "graphql" | "grpc" | "socketio";
};
type ResourceRef = Pick<ExportResource, "kind" | "id">;
const formatLabels = { ...scopedExportFormats, ...directoryOpenAPIVersions };
const definitionFormats: [FormatOption, string][] = [
  ["apipost", "Apipost"],
  ["openapi", "Swagger"],
  ["postman-collection-v2.1", "Postman 2.1"],
];
const formatIcons = {
  apipost: apipostIcon,
  openapi: swaggerIcon,
  "postman-collection-v2.1": postmanIcon,
};
const clipboardFormat: [FormatOption, string, string] = [
  "apipost-clipboard",
  "Apipost 剪贴板",
  "copy-request",
];
const clipboardLabels = {
  graphql: {
    title: "复制 GraphQL 接口",
    summary: "将 {name} 的查询、变量、响应示例及 Schema 复制到系统剪贴板。",
  },
  grpc: {
    title: "复制 gRPC 接口",
    summary:
      "将 {name} 所选方法的 Proto、请求示例及 Metadata 行复制到系统剪贴板。Metadata 值留空。",
  },
  socketio: {
    title: "复制 Socket.IO 接口",
    summary:
      "将 {name} 的已保存定义复制到系统剪贴板，包含监听事件、消息与响应示例，以及 Ack 设置。",
  },
};
const clipboardMismatch = "剪贴板内容与所选接口不一致";
const openAPIVersions = Object.entries(directoryOpenAPIVersions).map(([value, label]) => ({
  value,
  label,
}));
const kindLabel = (kind: string) =>
  caption(scopedExportLabels[kind as keyof typeof scopedExportLabels]);
const acceptLabel = "我已核对完整范围、必需依赖及上述警告，接受可能含敏感信息的非脱敏文件";

function ExportNotice(p: { children: JSX.Element }) {
  return (
    <Callout
      tone="info"
      icon=""
      style={{
        borderWidth: 0,
        borderRadius: cornerRadius,
        backgroundColor: colors().panel,
        paddingVertical: 9,
      }}
    >
      {p.children}
    </Callout>
  );
}

function ExportScopeRows(p: {
  id: string;
  title: string;
  items: ResourceRef[];
  names: Map<string, string>;
  empty?: string;
  pinnedDirectory?: boolean;
  expandedFolders?: Set<string>;
}) {
  return (
    <View style={{ gap: 7 }}>
      <Label id={p.id} size={15} bold>
        {p.title}
      </Label>
      <If
        when={p.items.length}
        else={
          <Label wrap color={colors().muted}>
            {p.empty || caption("无")}
          </Label>
        }
      >
        {() => (
          <List
            each={p.items}
            keyExtractor={scopedExportKey}
            style={{ height: Math.min(190, p.items.length * 24) }}
          >
            {(item) => (
              <View
                style={{
                  ...row,
                  height: 24,
                  gap: 6,
                  paddingLeft: 15,
                  minWidth: 0,
                }}
              >
                <Label size={11} color={colors().muted}>
                  •
                </Label>
                <Label size={13} style={{ flexShrink: 1, minWidth: 0 }}>
                  {item().kind === "folder" &&
                  (p.pinnedDirectory || !p.expandedFolders?.has(item().id))
                    ? caption("目录")
                    : kindLabel(item().kind)}{" "}
                  · {p.names.get(scopedExportKey(item())) || item().id}
                </Label>
                <If
                  when={
                    p.names.has(scopedExportKey(item())) &&
                    p.names.get(scopedExportKey(item())) !== item().id
                  }
                >
                  {() => (
                    <Label size={11} color={colors().muted} style={{ flexShrink: 1, minWidth: 0 }}>
                      {item().id}
                    </Label>
                  )}
                </If>
              </View>
            )}
          </List>
        )}
      </If>
    </View>
  );
}

export function ScopedExport(p: {
  w: Workspace;
  owner: RecordData;
  ready: () => boolean;
  close: () => void;
  reviewHost?: import("nsh").Signal<null | (() => JSX.Element)>;
  directory?: { selected: ExportResource[]; clipboard?: ClipboardResource };
}) {
  const owner = p.owner,
    w = p.w;
  const resources = scopedExportResources(owner) as ExportResource[];
  const directory = p.directory;
  const directoryHTTP = directory?.selected.filter((item) => item.kind === "api") || [];
  const available: [FormatOption, string, string?][] = directory?.clipboard
    ? [...definitionFormats, clipboardFormat]
    : p.reviewHost && !directory
      ? [...definitionFormats, ["locapi", "Locapi", "import-backup"]]
      : definitionFormats;
  const enabled = (format: FormatOption) =>
    !directory ||
    format === "apipost" ||
    (format === "apipost-clipboard" && !!directory.clipboard) ||
    ((format === "openapi" || format === "postman-collection-v2.1") && directoryHTTP.length > 0);
  const names = new Map(
    [...resources, ...(directory?.selected || [])].map((item) => [
      scopedExportKey(item),
      item.name,
    ]),
  );
  const format = signal<FormatOption>("apipost"),
    includeSort = signal(true),
    folderTags = signal(true),
    scopeWidth = signal(0),
    openAPIVersion = signal<OpenAPIVersion>("openapi"),
    directoryBodyHeight = signal(0),
    clipboardBodyHeight = signal(0);
  const checked = signal(new Set<string>()),
    rebind = signal(false),
    accepted = signal(false),
    acceptanceRequired = signal(false);
  const controller = new AbortController();
  cleanup(() => controller.abort());
  const approval = signal<{
    input: ReturnType<typeof makeScopedExportInput>;
    preview: RecordData;
  } | null>(null);
  const graphPreview = signal<string | null>(null);
  const download = signal<"ready" | "reading" | "spent">("ready");
  const formatRefs = new Map<string, any>();
  const preparing = signal(false),
    problem = signal("");
  let pending = () => preparing();
  function back() {
    if (!p.reviewHost) return p.close();
    if (download() === "reading") return p.close();
    p.reviewHost.set(null);
    approval.set(null);
    download.set("ready");
    pending = () => preparing();
  }
  async function prepare() {
    if (preparing()) return;
    preparing.set(true);
    problem.set("");
    try {
      await submit();
    } catch (e) {
      problem.set((e as Error).message);
    } finally {
      preparing.set(false);
    }
  }
  let reviewSummary: any;
  let acceptance: ViewRef | undefined;
  let scrollToTop: (() => void) | undefined;
  const clipboardItem = () => (format() === "apipost-clipboard" ? directory?.clipboard : undefined);
  const reviewing = () => approval() !== null || graphPreview() !== null;
  const clipboardReview = () => reviewing() && !!clipboardItem();
  const clipboardNotices = () => {
    const item = clipboardItem();
    if (item?.kind === "grpc") {
      const definition = owner.settings?.grpcDefinitions?.find(
        (entry: RecordData) => entry.id === item.id,
      );
      return Object.keys(definition?.files || {}).length
        ? ["支持把同包、同语法的本地依赖合并为一个 Proto。"]
        : [];
    }
    if (item?.kind !== "socketio") return [];
    const messages = owner.settings?.wireTabEditors?.[item.id]?.messages || [];
    const schemas = messages.flatMap((message: RecordData) => [
      message.requestSchema,
      message.response?.schema,
    ]);
    const notices: string[] = [];
    if (schemas.some((schema: RecordData) => socketIOSchemaHasModels(schema)))
      notices.push("剪贴板只携带模型引用。目标项目需要同 ID 的模型。");
    if (schemas.some((schema: RecordData) => socketIOSchemaHasModels(schema, true)))
      notices.push("Apipost 2.0.1 重新粘贴后可能隐藏有覆盖设置的字段。定义仍保留覆盖数据。");
    return notices;
  };
  const compact = () => windowSize().width < 640;
  const fourFormats = () => available.length === 4 && !compact();
  const scopes = directory
    ? undefined
    : {
        native: projectExportScope(owner, resources, "native"),
        swagger: projectExportScope(owner, resources, "swagger"),
        postman: projectExportScope(owner, resources, "postman"),
      };
  const beside = () => format() === "openapi" && scopeWidth() >= 740;
  const scope = () =>
    scopes![
      format() === "openapi"
        ? "swagger"
        : format() === "postman-collection-v2.1"
          ? "postman"
          : "native"
    ];
  const nativeFormat = () => format() === "apipost";
  const postman = () => format() === "postman-collection-v2.1";
  const directoryHeight = () =>
    directoryBodyHeight()
      ? directoryBodyHeight() + 159
      : (compact() ? 428 + (directory?.clipboard ? 64 : 0) : 286) +
        (format() === "openapi" || postman() ? 90 : 0);
  const clipboardHeight = () => (clipboardBodyHeight() || (compact() ? 124 : 92)) + 159;
  const activeFormat = (key: FormatOption) => {
    if (pending() || !enabled(key)) return;
    problem.set("");
    format.set(key);
    requestAnimationFrame(() => formatRefs.get(key)?.focus());
  };
  function toggle(items: ExportResource[], on: boolean) {
    const next = new Set(checked());
    for (const item of items) {
      const key = scopedExportKey(item);
      if (on) next.add(key);
      else next.delete(key);
    }
    problem.set("");
    checked.set(next);
  }
  function requireOwner() {
    if (controller.signal.aborted || !p.ready() || w.project() !== owner)
      throw Error("项目已变化或有未保存修改。请保存后重新打开导出。");
  }
  function focusReview() {
    requestAnimationFrame(() => {
      if (!reviewing() || controller.signal.aborted) return;
      scrollToTop?.();
      reviewSummary?.focus();
    });
  }
  async function readGraphQLClipboard(item: ClipboardResource) {
    const data = await w.api(
      w.projectPath() + "/directory-clipboard?graphql=" + encodeURIComponent(item.id),
      "GET",
      undefined,
      controller.signal,
    );
    requireOwner();
    const text: unknown = data?.text;
    if (typeof text !== "string") throw Error(clipboardMismatch);
    let node: RecordData;
    try {
      node = JSON.parse(text);
    } catch {
      throw Error(clipboardMismatch);
    }
    if (node?.target_type !== "graphql" || node.name !== item.name) throw Error(clipboardMismatch);
    return text;
  }
  async function copyClipboard(text: string) {
    requireOwner();
    await Clipboard.write({ text });
    w.say(caption("复制成功"));
  }
  async function submit() {
    requireOwner();
    const chosenFormat = format();
    if (chosenFormat === "locapi") {
      if (!w.desktop?.saveFile) throw Error("当前环境无法保存项目备份。");
      const backup = await w.api(w.projectPath() + "/export?format=backup");
      requireOwner();
      const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      if (await w.desktop.saveFile(owner.name + "-backup.json", file)) w.say("项目已导出");
      return;
    }
    const copy = clipboardItem();
    if (copy?.kind === "graphql") {
      const previous = graphPreview();
      const current = await readGraphQLClipboard(copy);
      if (previous === null) {
        graphPreview.set(current);
        focusReview();
        return false;
      }
      if (previous !== current) throw Error("所选定义已经变化，请重新打开导出确认");
      return copyClipboard(current);
    }
    const review = approval();
    if (!review) {
      const chosen = directory
        ? chosenFormat === "openapi" || postman()
          ? directoryHTTP
          : directory.selected
        : scope().flatMap(({ targets }) =>
            targets.filter((item) => checked().has(scopedExportKey(item))),
          );
      const input = makeScopedExportInput(
        chosenFormat === "apipost-clipboard"
          ? "apipost"
          : chosenFormat === "openapi"
            ? openAPIVersion()
            : chosenFormat,
        chosen,
        nativeFormat() && rebind(),
        !directory && chosenFormat === "openapi"
          ? { includeSort: includeSort(), folderTags: folderTags() }
          : undefined,
      );
      const preview = await w.api(
        w.projectPath() + "/export-preview",
        "POST",
        input,
        controller.signal,
      );
      requireOwner();
      assertScopedExportPreview(preview, input, owner);
      accepted.set(false);
      acceptanceRequired.set(false);
      approval.set({ input, preview });
      p.reviewHost?.set(dialog);
      focusReview();
      return false;
    }
    if (!copy && !accepted()) {
      acceptanceRequired.set(true);
      requestAnimationFrame(() => {
        if (approval() !== review) return;
        acceptance?.reveal({
          vertical: "nearest",
          horizontal: "nearest",
          animated: !reduceAppMotion(),
        });
        acceptance?.focus();
      });
      return false;
    }
    if (!copy && download() !== "ready") throw Error("本次确认已使用，请取消并重新预览");
    if (!copy && !w.desktop?.saveFile) throw Error("当前窗口无法打开系统保存对话框");
    if (!copy) download.set("reading");
    let result;
    try {
      result = await w.api(
        w.projectPath() + "/export-selection",
        "POST",
        scopedExportRequest(review.input, review.preview),
        controller.signal,
      );
    } finally {
      if (!copy) download.set("spent");
    }
    requireOwner();
    if (!copy && !accepted()) throw Error("已撤回导出确认，请重新预览");
    const document = assertScopedExportResult(result, review.preview);
    if (copy) {
      const nodes = Array.isArray(document.apis)
        ? document.apis.filter((node: RecordData) => node?.target_type === copy.kind)
        : [];
      if (nodes.length !== 1 || nodes[0].name !== copy.name) throw Error(clipboardMismatch);
      return copyClipboard(JSON.stringify(nodes[0]));
    }
    const file = new Blob([serializeScopedExportFile(document)], {
      type: "application/json",
    });
    if (review.preview.fileBytes !== undefined && file.size !== review.preview.fileBytes)
      throw Error("下载大小与预览不匹配，请重新预览");
    const saved = await w.desktop!.saveFile!(
      owner.name +
        (review.input.format === "postman-collection-v2.1"
          ? ".postman_collection.json"
          : ".selected." + review.input.format + ".json"),
      file,
    );
    if (saved) w.say("已导出所选定义");
    return !!saved;
  }

  const review = () => approval()!.preview;
  const expandedFolders = () =>
    new Set<string>(
      review()
        .scope.requested.filter((item: ResourceRef) => item.kind === "folder")
        .map((item: ResourceRef) => item.id),
    );
  const selection = () => (
    <View
      style={{ gap: p.reviewHost ? 10 : 11, paddingTop: p.reviewHost ? 0 : 12 }}
      testID="scoped-export-selection"
      onLayout={
        directory
          ? (event) => {
              const height = Math.ceil(event.bounds.size.height);
              if (height && height !== directoryBodyHeight()) directoryBodyHeight.set(height);
            }
          : undefined
      }
    >
      <ExportNotice>
        <Label wrap color={colors().secondary}>
          {caption(format() === "locapi"
            ? "导出完整项目备份，包含本地历史。文件可能含凭据，可通过 Locapi 恢复为新的项目副本。"
            : "导出已保存的定义，文件可能含凭据。建议使用目标工具的最新版导入。")}
        </Label>
      </ExportNotice>
      <Label bold>{caption("导出类型")}</Label>
      <RadioGroup
        accessibilityLabel={caption("导出类型")}
        style={{
          flexDirection: compact() && directory ? "column" : "row",
          flexWrap: p.reviewHost || (compact() && !directory) ? "wrap" : undefined,
          gap: p.reviewHost ? 16 : 12,
        }}
      >
        <Each of={available} key={(option) => option[0]}>
          {(option) => (
            <Radio
              ref={(v) => {
                if (v) formatRefs.set(option()[0], v);
                else formatRefs.delete(option()[0]);
              }}
              testID={"scoped-export-format-" + option()[0]}
              accessibilityLabel={caption(option()[1])}
              checked={format() === option()[0]}
              disabled={pending() || !enabled(option()[0])}
              onChange={(e) => {
                if (e.checked && !pending() && enabled(option()[0])) activeFormat(option()[0]);
              }}
              style={{
                ...row,
                ...(p.reviewHost && !compact()
                  ? { width: 178 }
                  : compact() && !directory
                    ? { width: Math.floor((windowSize().width - 76) / 2) }
                    : {
                        flex:
                          fourFormats() &&
                          (option()[0] === "postman-collection-v2.1" ||
                            option()[0] === "apipost-clipboard")
                            ? 1.25
                            : 1,
                      }),
                minHeight: 52,
                minWidth: 0,
                paddingHorizontal: p.reviewHost && !compact() ? 16 : fourFormats() ? 8 : 11,
                paddingVertical: p.reviewHost ? 8 : fourFormats() ? 8 : 11,
                gap: !p.reviewHost && fourFormats() ? 5 : 8,
                borderWidth: 1,
                borderRadius: cornerRadius,
                borderColor: format() === option()[0] ? colors().blue : colors().line,
                backgroundColor: format() === option()[0] ? colors().subtle : colors().bg,
                cursor: "pointer",
                ...(pending() || !enabled(option()[0]) ? disabledControl() : {}),
              }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{
                outlineColor: colors().blue,
                outlineWidth: 2,
                outlineOffset: 2,
              }}
            >
              <If when={formatIcons[option()[0] as keyof typeof formatIcons]}>
                {() => (
                  <Image
                    src={formatIcons[option()[0] as keyof typeof formatIcons]}
                    style={{ width: 20, height: 20, flexShrink: 0 }}
                  />
                )}
              </If>
              <If when={option()[2]}>
                {() => (
                  <Glyph name={option()[2]!} variant="solid-tint" size={19} color={colors().blue} />
                )}
              </If>
              <Label size={p.reviewHost ? 14 : 13} wrap style={{ flex: 1 }}>
                {caption(option()[1])}
              </Label>
              <RadioDot checked={format() === option()[0]} />
            </Radio>
          )}
        </Each>
      </RadioGroup>
      <If when={directory && format() === "openapi"}>
        {() => (
          <View style={{ gap: 6 }}>
            <Label bold>{caption("Swagger 版本")}</Label>
            <MenuChoice
              id="scoped-export-version"
              label={caption("Swagger 版本")}
              options={openAPIVersions}
              value={openAPIVersion()}
              change={(value) => openAPIVersion.set(value as OpenAPIVersion)}
              disabled={pending()}
              style={{
                height: 36,
                borderWidth: 1,
                borderColor: colors().line,
                backgroundColor: colors().bg,
              }}
            />
            <If when={directory && directory.selected.length > directoryHTTP.length}>
              {() => (
                <Label wrap color={colors().muted}>
                  {caption(
                    "Swagger 将导出 {http} 个 HTTP 接口，另有 {other} 个协议资源仅支持 Apipost 格式。",
                  )
                    .replace("{http}", String(directoryHTTP.length))
                    .replace("{other}", String(directory!.selected.length - directoryHTTP.length))}
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={postman()}>
        {() => (
          <Label wrap color={colors().muted}>
            {caption(
              "Postman 2.1 导出 HTTP 请求和目录。环境、全局变量值和数据模型需在目标项目另行配置。",
            )}
          </Label>
        )}
      </If>
      <If when={directory && postman() && directory.selected.length > directoryHTTP.length}>
        {() => (
          <Label wrap color={colors().muted}>
            {caption("Postman 将导出选区中的 {count} 个 HTTP 接口。").replace(
              "{count}",
              String(directoryHTTP.length),
            )}
          </Label>
        )}
      </If>
      <If when={!directory && format() !== "locapi"}>
        {() => (
          <>
            <View style={{ ...row, flexWrap: "wrap", gap: 8, justifyContent: "space-between" }}>
              <If when={nativeFormat()}>
                {() => (
                  <Check
                    layout="detail"
                    id="scoped-export-rebind"
                    label={caption("允许数据库定义仅保留重绑定信息")}
                    checked={rebind()}
                    disabled={pending()}
                    onChange={rebind.set}
                  >
                    <Label wrap style={{ flexShrink: 1 }}>
                      {caption("允许数据库定义仅保留重绑定信息")}
                    </Label>
                  </Check>
                )}
              </If>
              <If when={p.reviewHost}>
                {() => (
                  <Button
                    id="export-clear"
                    label="清空选择"
                    disabled={preparing()}
                    onPress={() => toggle(resources, false)}
                  />
                )}
              </If>
            </View>
            <View
              style={{ flexDirection: beside() ? "row" : "column", gap: 16 }}
              onLayout={(e) => {
                const width = Math.floor(e.bounds.size.width);
                if (width !== scopeWidth()) scopeWidth.set(width);
              }}
            >
              <View style={{ flex: beside() ? 1 : undefined, minWidth: 0 }}>
                <ProjectExportScope
                  inline={!!p.reviewHost}
                  groups={scope()}
                  checked={checked()}
                  toggle={toggle}
                  pending={pending()}
                  swagger={format() === "openapi"}
                />
              </View>
              <If when={format() === "openapi"}>
                {() => (
                  <SwaggerSettings
                    version={openAPIVersion}
                    includeSort={includeSort}
                    folderTags={folderTags}
                    disabled={pending()}
                    beside={beside()}
                  />
                )}
              </If>
            </View>
          </>
        )}
      </If>
      <If when={p.reviewHost}>
        {() => (
          <View style={{ ...row, justifyContent: "flex-end" }}>
            <Button
              id="preview-project-export"
              style={{ height: 32, paddingHorizontal: 16 }}
              primary
              label={caption(preparing()
                ? format() === "locapi" ? "正在导出…" : "正在预览…"
                : "确定导出")}
              disabled={preparing()}
              onPress={() => void prepare()}
            />
          </View>
        )}
      </If>
    </View>
  );
  const dialog = () => (
    <ProjectDialog
      title={
        clipboardReview()
          ? clipboardLabels[clipboardItem()!.kind].title
          : approval()
            ? "确认导出范围与依赖"
            : directory
              ? "导出"
              : "导出项目"
      }
      width={clipboardReview() ? 520 : approval() ? 640 : directory ? 620 : 972}
      height={
        clipboardReview()
          ? clipboardHeight()
          : approval()
            ? 674
            : directory
              ? directoryHeight()
              : 767
      }
      titleSize={14}
      footerHeight={66}
      footerError={!directory && !reviewing()}
      padding={20}
      save={submit}
      close={back}
      focus={() => formatRefs.get(format())?.focus()}
      bindPending={(fn) => (pending = fn)}
      bindScrollTop={(fn) => (scrollToTop = fn)}
      submitLabel={clipboardReview() ? "确定复制" : approval() ? "下载所选定义" : "预览范围"}
      canSave={download() === "ready"}
      cancelDuringSubmit={!reviewing() || download() === "reading"}
      errorKey={
        reviewing()
          ? accepted()
          : JSON.stringify([format(), openAPIVersion(), checked().size, rebind()])
      }
    >
      <If when={clipboardReview()}>
        {() => (
          <View
            testID="scoped-export-clipboard-review"
            ref={(view) => (reviewSummary = view)}
            role="group"
            focusable
            accessibilityLabel={caption(clipboardLabels[clipboardItem()!.kind].title)}
            style={{ gap: 10 }}
            focusVisibleStyle={{
              outlineColor: colors().blue,
              outlineWidth: 2,
              outlineOffset: 2,
            }}
            onLayout={(event) => {
              const height = Math.ceil(event.bounds.size.height);
              if (height && height !== clipboardBodyHeight()) clipboardBodyHeight.set(height);
            }}
          >
            <Label wrap>
              {caption(clipboardLabels[clipboardItem()!.kind].summary).replace(
                "{name}",
                () => clipboardItem()!.name,
              )}
            </Label>
            <Label wrap color={colors().muted}>
              {caption("在 Apipost 中打开目标目录，选择「粘贴接口/文本」。")}
            </Label>
            <Each of={clipboardNotices()} key={(message) => message}>
              {(message) => (
                <Label wrap color={colors().muted}>
                  {caption(message())}
                </Label>
              )}
            </Each>
          </View>
        )}
      </If>
      <If when={approval() && !clipboardItem()}>
        {() => (
          <View style={{ gap: 15 }} testID="scoped-export-confirmation">
            <View
              focusable
              role="group"
              ref={(v) => (reviewSummary = v)}
              accessibilityLabel={caption("确认导出范围与依赖")}
              focusVisibleStyle={{
                outlineWidth: 2,
                outlineColor: colors().blue,
                outlineOffset: 2,
              }}
            >
              <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                <Label bold wrap style={{ minWidth: 0, flexShrink: 1 }}>
                  {caption(formatLabels[review().format as ExportFormat])}
                </Label>
                <If when={review().fileBytes !== undefined}>
                  {() => (
                    <Label
                      size={12}
                      color={colors().secondary}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: cornerRadius,
                        backgroundColor: colors().panel,
                      }}
                    >
                      {caption("下载大小 {size} 字节").replace(
                        "{size}",
                        review().fileBytes.toLocaleString("en-US"),
                      )}
                    </Label>
                  )}
                </If>
              </View>
            </View>
            <ExportScopeRows
              id="scoped-export-requested"
              title={caption("你选择的资源")}
              items={review().scope.requested}
              names={names}
              expandedFolders={expandedFolders()}
            />
            <ExportScopeRows
              id="scoped-export-dependencies"
              title={
                caption("必须一起接受的依赖") + "（" + review().scope.dependencies.length + "）"
              }
              items={review().scope.dependencies}
              names={names}
              pinnedDirectory={!!directory}
              empty={caption("无额外资源依赖。")}
            />
            <ExportScopeRows
              id="scoped-export-included"
              title={caption("最终范围") + "（" + review().scope.included.length + "）"}
              items={review().scope.included}
              names={names}
              pinnedDirectory={!!directory}
              expandedFolders={expandedFolders()}
            />
            <ExportNotice>
              <Each of={review().warnings as string[]} key={(message) => message}>
                {(message) => (
                  <Label color={colors().secondary} wrap>
                    {caption(message())}
                  </Label>
                )}
              </Each>
            </ExportNotice>
            <If when={!!review().omittedConfiguration}>
              {() => (
                <View style={{ gap: 8 }}>
                  <Label bold>{caption("Postman 未写入的配置")}</Label>
                  <Label wrap color={colors().secondary}>
                    {review().omittedConfiguration.globalVariables
                      ? caption("全局变量值存在，但不导出。")
                      : caption("无全局变量值。")}
                  </Label>
                  <ExportScopeRows
                    id="scoped-export-omitted-environments"
                    title={caption("未导出的环境值")}
                    items={review().omittedConfiguration.environments}
                    names={names}
                  />
                </View>
              )}
            </If>
            <Label wrap size={12} color={colors().secondary}>
              {caption("未包含")} · {review().scope.omitted.join("、")}
            </Label>
            <If when={acceptanceRequired() && !accepted()}>
              {() => (
                <View role="alert" accessibilityLiveRegion="polite">
                  <Label id="scoped-export-accept-error" wrap color={colors().red}>
                    {caption("请先明确接受范围、依赖及敏感信息警告")}
                  </Label>
                </View>
              )}
            </If>
            <Check
              layout="detail"
              id="scoped-export-accept"
              label={caption(acceptLabel)}
              checked={accepted()}
              onChange={(value) => {
                accepted.set(value);
                if (value) acceptanceRequired.set(false);
              }}
              bind={(v) => {
                acceptance = v;
              }}
              disabled={download() === "spent" || (download() === "reading" && !accepted())}
            >
              <Label wrap style={{ flex: 1 }}>
                {caption(acceptLabel)}
              </Label>
            </Check>
            <If when={download() === "spent" && !pending()}>
              {() => (
                <Label wrap color={colors().red}>
                  {caption("本次确认已使用，请取消并重新预览")}
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={!reviewing()}>{selection}</If>
    </ProjectDialog>
  );
  if (!p.reviewHost) return dialog();
  // Keep the confirmation outside the settings scroller and its clipping bounds.
  cleanup(() => {
    if (p.reviewHost?.() === dialog) p.reviewHost.set(null);
  });
  toggle(
    scope().flatMap((group) => (group.key === "other" ? [] : group.targets)),
    true,
  );
  return (
    <>
      <If when={!reviewing()}>{selection}</If>
      <If when={problem()}>
        {() => (
          <Label wrap color={colors().red}>
            {problem()}
          </Label>
        )}
      </If>
    </>
  );
}
