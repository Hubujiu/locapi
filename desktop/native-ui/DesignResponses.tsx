import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, keymap, signal, windowSize, type ViewRef } from "nsh";
import { binaryExampleSize } from "../../src/shared/response-example.js";
import { isBinaryResponseType } from "../../src/shared/response-media.js";
import {
  responseSelection,
  editDesignResponseHeader,
  addDesignResponseStringHeader,
  scopedResponseExamples,
  supportsDesignExamples,
  designExampleLanguage,
  designExampleTarget,
  prepareDesignExampleBody,
} from "../../src/shared/design-response-model.js";
import {
  editRequestResponseDefinition,
  editRequestResponseSettings,
} from "../../src/shared/response-definition-model.js";
import { DesignHeading } from "./DesignMetadata";
import { DesignTabs } from "./DesignTabs";
import { ResponseExampleDialog } from "./ResponseExampleDialog";
import { ResponseExampleEditor } from "./ResponseExampleEditor";
import { ResponsePresetField } from "./ResponsePresetField";
import { ShareWindow } from "./ShareWindow";
import { SegmentedTabs } from "./SegmentedTabs";
import {
  ResponseSchemaTable,
  type SchemaFieldDraft,
} from "./ResponseSchemaTable";
import {
  ResponseBodyHeader,
  ResponseSchemaToolDialog,
  type SchemaCodePreferences,
  type SchemaToolKind,
} from "./ResponseSchemaTools";
import { readResponseSchema } from "./mock-response-tools";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  options,
  row,
} from "./controls";
import type { RecordData, Workspace } from "./workspace";

type DefinitionDialog = {
  kind: "new" | "header" | "example";
  id: string;
  project: string;
  source: RecordData | undefined;
  index: number;
  media: string;
  key?: string;
  exampleIndex?: number;
};

type InlineKind = "header" | "settings" | "example" | "schema-field";

type ExpandedExample = {
  request: RecordData;
  project?: string;
  definition: RecordData;
  media: string;
  key: string;
};

const notes: Record<InlineKind, string> = {
  header: "新增响应头有未应用的修改，请先添加或取消。",
  settings: "响应设置有未应用的修改，请先应用或取消。",
  example: "示例正文有未应用的修改，请先应用或取消。",
  "schema-field": "新增字段有未应用的修改，请先添加或取消。",
};

const responseViewTabs = [
  { key: "body", label: "Body", id: "design-response-view-body" },
  { key: "headers", label: "Header", id: "design-response-view-headers" },
  { key: "settings", label: "期望设置", id: "design-response-view-settings" },
];

const bodyTabs = [
  { key: "schema", label: "数据结构", id: "design-response-body-schema" },
  { key: "examples", label: "示例", id: "design-response-body-examples" },
];

const columns = { flex: 1, minWidth: 0 };
const emptySchema = () => ({ type: "object", properties: {} });

export function DesignResponses(p: { w: Workspace }) {
  const w = p.w;
  const r = () => w.current()!;
  const definitions = (): RecordData[] => r()?.responses || [];

  const revision = signal(0);
  const dialog = signal<DefinitionDialog | null>(null);
  const tool = signal<SchemaToolKind | null>(null);
  const previewedExample = signal<RecordData>();
  const expandedExample = signal<ExpandedExample>();
  const expandedBody = signal("");
  const exampleFindOpen = signal(false);
  const bodyHovered = signal(false);
  const previewText = signal("");
  const previewBusy = signal(false);
  const error = signal("");
  const schemaDraft = signal<any>();
  const draftTableHeight = signal(0);
  const dialogFieldPending = signal(false);
  const codePreferences = signal<SchemaCodePreferences>();
  let newResponseButton: ViewRef | undefined;
  let responseStatusInput: { focus: () => void } | undefined;
  let examplePreviewButton: ViewRef | undefined;
  let exampleExpandButton: ViewRef | undefined;
  let newExampleButton: ViewRef | undefined;
  let namedExampleOrigin: ViewRef | undefined;
  let expandedEditor: { focus(): void } | undefined;
  let inlineExampleEditor: { focus(): void } | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(focusTimer));

  function returnFocus(target: { focus(): void } | undefined) {
    clearTimeout(focusTimer);
    if (target) focusTimer = setTimeout(() => target.focus(), 35);
  }

  function closeNewResponse() {
    dialog.set(null);
    error.set("");
    returnFocus(newResponseButton);
  }

  function closeTool() {
    const fromExample = !!previewedExample();
    tool.set(null);
    previewedExample.set(undefined);
    if (fromExample) returnFocus(examplePreviewButton);
  }

  function openNamedExample(index: number, origin?: ViewRef) {
    namedExampleOrigin = origin;
    open("example", false, undefined, index);
  }

  function closeNamedExample() {
    dialog.set(null);
    returnFocus(namedExampleOrigin);
    namedExampleOrigin = undefined;
  }

  const models = () =>
    (w.project()?.dictionary || []).filter(
      (model: RecordData) => model.id && model.schema !== undefined,
    );
  const functions = () => w.project()?.settings?.functions || [];

  const view = (): RecordData => {
    void revision();
    return w.designResponseViews.get(r()?.id) || {};
  };
  function setView(patch: RecordData) {
    w.designResponseViews.set(r().id, { ...view(), ...patch });
    revision.set(revision() + 1);
  }

  const pick = () => responseSelection(definitions(), view());
  const item = (): RecordData => pick().definition || {};
  const media = (): string => pick().media || "";
  const schema = (): any => item().content?.[media()]?.schema;
  const inline = () => w.designInputs()[r()?.id]?.["response.inline"]?.data;

  const headerText = signal("");
  const headerName = signal("");
  const status = signal("");
  const description = signal("");
  const mediaText = signal("");

  let lastId = "";
  effect(() => {
    const id = r()?.id;
    if (id !== lastId) {
      error.set("");
      dialog.set(null);
      tool.set(null);
      previewedExample.set(undefined);
      expandedExample.set(undefined);
      exampleFindOpen.set(false);
    }
    lastId = id;
  });

  function guard() {
    if (inline()) throw Error(notes[inline()!.kind as InlineKind]);
  }
  function run(fn: () => void) {
    try {
      error.set("");
      fn();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  function choose(patch: RecordData) {
    run(() => {
      guard();
      exampleFindOpen.set(false);
      setView(patch);
    });
  }
  function restoreInline() {
    w.pendingDesign(r().id, "response.inline");
    error.set("");
  }
  function stage(
    kind: InlineKind,
    fields: RecordData,
    initial: RecordData = {},
  ) {
    run(() => {
      const old = inline();
      if (
        old &&
        (old.kind !== kind ||
          old.definition !== item() ||
          old.media !== media())
      )
        throw Error(notes[old.kind as InlineKind]);
      const data = old || {
        kind,
        definition: item(),
        media: media(),
        values: initial,
      };
      w.pendingDesign(r().id, "response.inline", {
        text: "",
        error: notes[kind],
        data: { ...data, values: { ...data.values, ...fields } },
      });
    });
  }
  function applyInline(kind: InlineKind, edit: (data: RecordData) => void) {
    run(() => {
      const data = inline();
      if (
        !data ||
        kind !== data.kind ||
        data.definition !== item() ||
        data.media !== media()
      )
        throw Error("响应草稿已变化，请取消后再编辑");
      edit(data.values);
      restoreInline();
    });
  }
  function setDefinition(next: RecordData) {
    const index = pick().index;
    w.edit({
      responses: definitions().map((def, i) => (i === index ? next : def)),
    });
  }

  function open(
    kind: DefinitionDialog["kind"],
    newItem = false,
    key?: string,
    exampleIndex?: number,
  ) {
    run(() => {
      guard();
      const index = newItem ? -1 : pick().index;
      const source = definitions()[index];
      const type = (!newItem && media()) || "application/json";
      status.set(
        String(
          source?.status ??
            (definitions().some((v) => String(v.status) === "200")
              ? ""
              : "200"),
        ),
      );
      description.set(String(source?.description || ""));
      mediaText.set(type);
      headerName.set(key || "");
      headerText.set(
        JSON.stringify(
          source?.headers?.[key || ""] || { schema: { type: "string" } },
          null,
          2,
        ),
      );
      if (kind === "new") {
        schemaDraft.set(emptySchema());
        draftTableHeight.set(0);
        dialogFieldPending.set(false);
      }
      dialog.set({
        kind,
        id: r().id,
        project: w.project()!.id,
        source,
        index,
        media: type,
        key,
        exampleIndex,
      });
    });
  }

  function owns(d: DefinitionDialog) {
    guard();
    if (
      r()?.id !== d.id ||
      w.project()?.id !== d.project ||
      (d.index >= 0 && definitions()[d.index] !== d.source)
    )
      throw Error("响应定义已经变化，请重新打开");
  }

  function saveNewResponse() {
    run(() => {
      if (dialogFieldPending()) throw Error(notes["schema-field"]);
      const d = dialog()!;
      owns(d);
      const patch = editRequestResponseDefinition(r(), d.index, {
        status: status(),
        description: description(),
        mediaType: mediaText().trim(),
        sourceMediaType: d.media,
        schema: readResponseSchema(JSON.stringify(schemaDraft())),
      });
      w.edit(patch);
      setView({
        status: status().trim(),
        media: mediaText().trim(),
        view: "body",
        bodyView: "schema",
        exampleKey: "",
      });
      closeNewResponse();
    });
  }

  function saveHeader() {
    run(() => {
      const d = dialog()!;
      owns(d);
      const next = editDesignResponseHeader(
        d.source,
        d.key ?? null,
        headerName(),
        JSON.parse(headerText()),
      );
      setDefinition(next);
      dialog.set(null);
    });
  }

  const examples = (): RecordData[] => r()?.examples || [];
  const scoped = (): { example: RecordData; index: number }[] =>
    scopedResponseExamples(examples(), item().status, media());
  const example = (): RecordData =>
    designExampleTarget(
      scoped(),
      view().exampleKey === "new"
        ? "new"
        : view().exampleKey
          ? examples()[Number(view().exampleKey)]
          : undefined,
    );
  const exampleLanguage = () => designExampleLanguage(media());
  const binary = () => isBinaryResponseType(media());
  const examplesAvailable = () =>
    supportsDesignExamples(
      item(),
      media(),
      r().openapiExampleBindingsVersion === 1,
    );
  const exampleBody = (): string =>
    (inline()?.kind === "example" ? inline()!.values.body : undefined) ??
    example().example?.body ??
    "";

  function editExampleBody(body: string) {
    const target = example();
    if (body === (target.example?.body ?? "")) {
      if (inline()?.kind === "example") restoreInline();
      return;
    }
    stage(
      "example",
      { body },
      { existing: target.example, index: target.index },
    );
  }

  function openExpandedExample() {
    if (inline() && inline()?.kind !== "example") {
      run(guard);
      return;
    }
    error.set("");
    exampleFindOpen.set(false);
    expandedBody.set(exampleBody());
    expandedExample.set({
      request: r(),
      project: w.project()?.id,
      definition: item(),
      media: media(),
      key: example().key,
    });
  }

  function closeExampleFind() {
    exampleFindOpen.set(false);
    returnFocus(inlineExampleEditor);
  }

  effect(() => {
    if (!exampleFindOpen() || dialog() || tool() || expandedExample()) return;
    cleanup(keymap.bind(
      { escape: closeExampleFind },
      { scope: "app", when: "always", overFocused: true },
    ));
  });

  function closeExpandedExample() {
    expandedExample.set(undefined);
    expandedBody.set("");
    returnFocus(exampleExpandButton);
  }

  function submitExpandedExample() {
    const owner = expandedExample();
    if (!owner) return;
    if (
      owner.request !== r() ||
      owner.project !== w.project()?.id ||
      owner.definition !== item() ||
      owner.media !== media() ||
      owner.key !== example().key
    ) {
      closeExpandedExample();
      error.set("示例已经变化，请重新选择");
      return;
    }
    const body = expandedBody();
    if (binary() && !isLegacyBinaryExampleBody(body) && binaryExampleSize(body) === null) {
      returnFocus(expandedEditor);
      return;
    }
    editExampleBody(body);
    closeExpandedExample();
  }

  function exampleEditor(expanded = false) {
    const label = () => binary()
      ? "Base64 示例正文"
      : ({
        json: "JSON 示例正文",
        xml: "XML 示例正文",
        html: "HTML 示例正文",
        text: "响应示例正文",
      })[exampleLanguage()];
    return (
      <ResponseExampleEditor
        id={expanded ? "design-example-expanded-body" : "design-example-body"}
        label={label()}
        value={expanded ? expandedBody() : exampleBody()}
        language={exampleLanguage()}
        expanded={expanded}
        findOpen={!expanded && exampleFindOpen()}
        openFind={expanded ? undefined : () => exampleFindOpen.set(true)}
        closeFind={expanded ? undefined : closeExampleFind}
        bind={(v) => {
          if (expanded) expandedEditor = v;
          else inlineExampleEditor = v;
        }}
        owner={() => [r().id, item().status, media(), example().key].join("/")}
        change={expanded ? expandedBody.set : editExampleBody}
      />
    );
  }

  function isLegacyBinaryExampleBody(body: string) {
    const original = example().example;
    return !!original && !original.bodyEncoding && body === original.body;
  }

  function binaryExampleDetails(body: () => string, expanded = false) {
    const legacy = () => isLegacyBinaryExampleBody(body());
    const bytes = () => binaryExampleSize(body());
    const invalid = () => !legacy() && bytes() === null;
    return (
      <View style={{ ...row, gap: 6, flexWrap: "wrap", justifyContent: "space-between" }}>
        <Label size={12} color={colors().secondary} wrap>
          {caption("输入标准 Base64，Mock 返回解码后的字节。")}
        </Label>
        <Label
          id={expanded ? "design-example-expanded-encoding" : "design-example-encoding"}
          size={12}
          color={invalid() ? colors().red : colors().muted}
          wrap
        >
          {legacy()
            ? caption("原有文本示例")
            : invalid()
              ? caption("请输入有效的标准 Base64 正文")
              : bytes() + " B"}
        </Label>
      </View>
    );
  }

  function editBodySchema(next: any) {
    const draft = inline();
    if (
      draft &&
      (draft.kind !== "schema-field" ||
        draft.definition !== item() ||
        draft.media !== media())
    )
      throw Error("响应定义已变化，请取消后重试");
    const targetMedia = media() || "application/json";
    const content = item().content || {};
    setDefinition({
      ...item(),
      content: {
        ...content,
        [targetMedia]: { ...content[targetMedia], schema: next },
      },
    });
    if (!media()) setView({ media: targetMedia });
  }

  function stageField(field?: SchemaFieldDraft) {
    if (field) stage("schema-field", { field });
    else if (inline()?.kind === "schema-field") restoreInline();
  }

  async function loadPreview() {
    if (previewBusy()) return;
    const request = r();
    const source = item();
    const project = w.project()?.id;
    const targetMedia = media() || "application/json";
    const sameSource = () =>
      w.project()?.id === project &&
      w.mode() === "设计" &&
      r() === request &&
      item() === source &&
      (media() || "application/json") === targetMedia &&
      !previewedExample() &&
      !expandedExample();
    previewBusy.set(true);
    try {
      const result = await w.api(w.projectPath() + "/mock-preview", "POST", {
        request: {
          responses: definitions(),
          examples: examples(),
          mockConfig: false,
          nativeMock: !!r().nativeMock,
        },
        response: {
          kind: "custom",
          name: item().description || String(item().status || "200"),
          status: Number(item().status) || 200,
          media: targetMedia,
          delayMs: 0,
          headers: {},
          schema: schema() ?? emptySchema(),
        },
      });
      if (!sameSource()) return;
      let body = result?.body || "";
      try {
        body = JSON.stringify(JSON.parse(body), null, 2);
      } catch {}
      previewText.set(body);
      tool.set("preview");
    } catch (e) {
      if (sameSource()) error.set((e as Error).message);
    } finally {
      previewBusy.set(false);
    }
  }

  function openTool(kind: SchemaToolKind) {
    run(() => {
      guard();
      if (kind === "preview") {
        void loadPreview();
        return;
      }
      tool.set(kind);
    });
  }

  const compact = () => windowSize().width < 700;
  const fieldStyle = { height: 31 };

  function inlineActions(
    kind: InlineKind,
    label: string,
    apply: () => void,
    enabled = true,
  ) {
    return (
      <If when={inline()?.kind === kind}>
        {() => (
          <View
            style={{
              ...row,
              gap: 6,
              justifyContent: "flex-end",
              flexWrap: "wrap",
            }}
          >
            <Button label="取消" onPress={restoreInline} />
            <Button
              id={"apply-response-" + kind}
              label={label}
              primary
              disabled={!enabled}
              onPress={apply}
            />
          </View>
        )}
      </If>
    );
  }

  function headerPanel() {
    const draft = () => (inline()?.kind === "header" ? inline()!.values : {});
    return (
      <View style={{ gap: 8 }}>
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().surface,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              ...row,
              paddingHorizontal: 12,
              height: 34,
              gap: 8,
              backgroundColor: colors().subtle,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Each of={["参数名", "示例值", "描述"]}>
              {(name) => (
                <Label size={12} style={columns} color={colors().muted}>
                  {caption(name())}
                </Label>
              )}
            </Each>
          </View>
          <Each of={Object.keys(item().headers || {})} key={(v) => v}>
            {(name) => {
              const value = () => item().headers?.[name()] || {};
              return (
                <View
                  style={{
                    ...row,
                    minHeight: 36,
                    gap: 8,
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                    paddingHorizontal: 10,
                  }}
                >
                  <View style={{ ...row, ...columns, gap: 6, flexWrap: "wrap" }}>
                    <Button
                      title={"编辑响应头 " + name()}
                      label={name()}
                      color={colors().blue}
                      style={{ height: 26, paddingHorizontal: 4 }}
                      onPress={() => open("header", false, name())}
                    />
                    <Label size={11} color={colors().green}>
                      {value().$ref ? "$ref" : value().schema?.type || ""}
                    </Label>
                  </View>
                  <Label size={12} wrap style={columns}>
                    {Object.hasOwn(value(), "example")
                      ? JSON.stringify(value().example)
                      : ""}
                  </Label>
                  <Label size={12} wrap color={colors().secondary} style={columns}>
                    {value().description || ""}
                  </Label>
                </View>
              );
            }}
          </Each>
          <View style={{ ...row, gap: 6, padding: 8 }}>
            <Each
              of={[
                ["name", "响应头名称"],
                ["example", "示例值"],
                ["description", "描述"],
              ]}
            >
              {(f) => (
                <Field
                  label={f()[1]}
                  id={"response-header-" + f()[0]}
                  placeholder={f()[1]}
                  value={draft()[f()[0]] || ""}
                  change={(v) => stage("header", { [f()[0]]: v })}
                  style={{ ...columns, ...fieldStyle }}
                />
              )}
            </Each>
          </View>
        </View>
        <View
          style={{
            ...row,
            gap: 6,
            flexWrap: "wrap",
            justifyContent: "space-between",
          }}
        >
          <Button
            label="使用 JSON 添加响应头"
            size={12}
            onPress={() => open("header")}
          />
          {inlineActions(
            "header",
            "添加到草稿",
            () =>
              applyInline("header", (v) =>
                setDefinition(
                  addDesignResponseStringHeader(item(), {
                    name: v.name,
                    example: v.example || "",
                    description: v.description || "",
                  }),
                ),
              ),
            !!draft().name?.trim(),
          )}
        </View>
      </View>
    );
  }

  function settingsPanel() {
    const draft = () => (inline()?.kind === "settings" ? inline()!.values : {});
    const defaults = () => ({
      status: String(item().status ?? ""),
      description: item().description || "",
    });
    const delays = () =>
      examples()
        .filter((ex) => String(ex.status) === String(item().status))
        .map(
          (ex) =>
            (ex.name || "未命名") +
            "：" +
            (ex.delayMs == null ? "未单独设置" : ex.delayMs + " ms"),
        )
        .join(" · ");
    return (
      <View
        style={{
          gap: 10,
          padding: 12,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().surface,
        }}
      >
        <View style={{ flexDirection: compact() ? "column" : "row", gap: 12 }}>
          <View style={{ flex: compact() ? undefined : 1, gap: 4 }}>
            <Label size={12} color={colors().secondary}>
              {caption("响应说明")}
            </Label>
            <Field
              id="response-settings-description"
              label="响应说明"
              multiline
              value={draft().description ?? defaults().description}
              change={(v) => stage("settings", { description: v }, defaults())}
              style={{ height: 45 }}
            />
          </View>
          <ResponsePresetField
            id="response-settings-status"
            label="HTTP 状态"
            kind="status"
            value={draft().status ?? defaults().status}
            change={(v) => stage("settings", { status: v }, defaults())}
            style={{ flex: compact() ? undefined : 1 }}
          />
        </View>
        <Label size={12} wrap color={colors().muted}>
          {caption("内容格式") +
            "　" +
            (pick().mediaTypes.join(" · ") || "未定义")}
        </Label>
        <Label size={12} wrap color={colors().muted}>
          {caption("示例延迟") + "　" + (delays() || "尚无响应示例")}
        </Label>
        {inlineActions("settings", "应用响应设置", () =>
          applyInline("settings", (v) => {
            w.edit(editRequestResponseSettings(r(), pick().index, v));
            setView({ status: v.status.trim() });
          }),
        )}
      </View>
    );
  }

  function examplesPanel() {
    return (
      <View style={{ gap: 8 }}>
        <If
          when={examplesAvailable()}
          else={
            <Label size={12} wrap color={colors().muted}>
              当前状态或媒体类型暂不支持直接编辑示例。
            </Label>
          }
        >
          {() => (
            <View style={{ gap: 8 }}>
              <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                <If when={scoped().length > 0}>
                  {() => (
                    <Choice
                      id="design-example-select"
                      label="响应示例"
                      value={example().key}
                      options={[
                        { value: "", label: "选择示例" },
                        ...scoped().map(({ example, index }, i) => ({
                          value: String(index),
                          label: i + 1 + ". " + (example.name || "未命名示例"),
                        })),
                        { value: "new", label: "新示例正文" },
                      ]}
                      change={(key) => choose({ exampleKey: key })}
                      valueTooltip={example().example?.name}
                      popupMinWidth={Math.min(350, windowSize().width - 32)}
                      style={{
                        flexBasis: 110,
                        flexGrow: 1,
                        minWidth: 110,
                        maxWidth: 280,
                        borderWidth: 1,
                        borderColor: colors().line,
                        backgroundColor: colors().subtle,
                      }}
                    />
                  )}
                </If>
                <View
                  style={{ ...row, gap: 6, flexShrink: 0, flexWrap: "wrap", maxWidth: "100%" }}
                >
                  <Button
                    id="design-example-add"
                    label="新建示例"
                    icon="add-circle"
                    size={12}
                    color={colors().green}
                    bind={(v) => (newExampleButton = v)}
                    onPress={() => openNamedExample(-1, newExampleButton)}
                  />
                  <If when={example().example}>
                    {() => (
                      <Button
                        id="design-example-preview"
                        label="预览示例"
                        icon="preview"
                        size={12}
                        outline
                        disabled={!!inline()}
                        bind={(v) => (examplePreviewButton = v)}
                        onPress={() =>
                          run(() => {
                            guard();
                            previewedExample.set(example().example);
                            tool.set("preview");
                          })
                        }
                      />
                    )}
                  </If>
                  <If when={!!example().key}>
                    {() => (
                      <Button
                        id="design-example-expand"
                        title="展开编辑器"
                        icon="editor-expand"
                        size={13}
                        outline
                        bind={(v) => (exampleExpandButton = v)}
                        onPress={openExpandedExample}
                      />
                    )}
                  </If>
                </View>
              </View>
              <If
                when={!!example().key}
                else={
                  <Label size={12} wrap color={colors().muted}>
                    请选择一个示例，或写入新示例正文。
                  </Label>
                }
              >
                {() => (
                  <View style={{ gap: 8 }}>
                    <If when={binary()}>
                      {() => binaryExampleDetails(exampleBody)}
                    </If>
                    {exampleEditor()}
                    {inlineActions(
                      "example",
                      example().example ? "应用示例正文" : "添加示例到草稿",
                      () =>
                        applyInline("example", (v) => {
                          if (
                            v.existing !== example().example ||
                            v.index !== example().index
                          )
                            throw Error("示例已经变化，请重新选择");
                          const next = prepareDesignExampleBody(
                            item(),
                            media(),
                            r().openapiExampleBindingsVersion === 1,
                            v.existing,
                            v.body,
                          );
                          if (v.existing)
                            w.exampleDrafts.assertReplaceable(v.existing);
                          const all = [...examples()];
                          const index = v.existing ? v.index : all.length;
                          all[index] = next;
                          w.edit({ examples: all });
                          setView({ exampleKey: String(index) });
                        }),
                    )}
                  </View>
                )}
              </If>
            </View>
          )}
        </If>
        <If when={scoped().length > 0}>
          {() => (
            <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
              <Each of={scoped()} key={(ex) => ex.index}>
                {(entry) => {
                  let origin: ViewRef | undefined;
                  return (
                    <Button
                      label={entry().example.name || "未命名示例"}
                      size={12}
                      outline
                      bind={(v) => (origin = v)}
                      onPress={() => openNamedExample(entry().index, origin)}
                    />
                  );
                }}
              </Each>
            </View>
          )}
        </If>
      </View>
    );
  }

  function bodyTree() {
    return (
      <If
        when={schema() !== undefined}
        else={
          <View style={{ padding: 16, gap: 10, alignItems: "flex-start" }}>
            <Label size={12} wrap color={colors().muted}>
              {caption("此响应尚未定义数据结构。")}
            </Label>
            <Button
              label={caption("添加数据结构")}
              icon="add-circle"
              size={12}
              outline
              onPress={() => run(() => editBodySchema(emptySchema()))}
            />
          </View>
        }
      >
        {() => (
          <Each of={[JSON.stringify([r().id, pick().index, media()])]}>
            {() => (
              <View testID="design-response-schema-table">
                <ResponseSchemaTable
                  inline
                  schema={schema()}
                  emptyLabel="点击上方 Raw 编辑或智能导入来编辑此结构。"
                  models={models()}
                  functions={functions()}
                  change={
                    !inline() || inline()?.kind === "schema-field"
                      ? editBodySchema
                      : undefined
                  }
                  initialField={
                    inline()?.kind === "schema-field"
                      ? inline()!.values.field
                      : undefined
                  }
                  pendingChanged={stageField}
                  error={error.set}
                />
              </View>
            )}
          </Each>
        )}
      </If>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <DesignHeading label="设计响应参数" icon="▤" />
      <View
        onKeyDown={(e) => {
          if (e.key !== "Escape" || exampleFindOpen()) return;
          const active = inline();
          if (active && active.kind !== "schema-field") restoreInline();
        }}
        style={{ gap: 0 }}
      >
        <View
          style={{
            ...row,
            gap: 8,
            alignItems: "center",
            marginBottom: definitions().length ? -1 : 0,
            zIndex: 1,
          }}
        >
          <View style={columns}>
            <DesignTabs
              id="design-response"
              label="响应状态"
              height={38}
              variant="status"
              tabs={definitions().map((d, i) => [
                String(i),
                d.description
                  ? d.description + " (" + d.status + ")"
                  : String(d.status || "无效定义"),
              ])}
              value={String(pick().index)}
              change={(i) =>
                choose({
                  status: String(definitions()[Number(i)].status),
                  media: "",
                  exampleKey: undefined,
                })
              }
            />
          </View>
          <Button
            id="new-response-schema"
            title={caption("新建响应")}
            bind={(v) => (newResponseButton = v)}
            style={{
              height: 30,
              paddingHorizontal: 10,
              gap: 6,
              marginBottom: definitions().length ? 4 : 0,
            }}
            onPress={() => open("new", true)}
          >
            <Glyph name="add-circle" size={14} color={colors().green} />
            <Label size={13} color={colors().secondary}>
              {caption("新建响应")}
            </Label>
          </Button>
        </View>
        <View
          style={{
            padding: 14,
            gap: 10,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            borderTopLeftRadius: pick().index === 0 ? 0 : cornerRadius,
            backgroundColor: colors().bg,
          }}
        >
          <If when={!!error() && !dialog() && !tool() && !expandedExample()}>
            {() => (
              <Label size={12} wrap color={colors().red}>
                {caption(error())}
              </Label>
            )}
          </If>
          <If
            when={pick().index >= 0}
            else={
              <Label size={12} wrap color={colors().muted} style={{ padding: 12 }}>
                {caption("尚未定义响应，可点击右上角新建响应。")}
              </Label>
            }
          >
            {() => (
              <View style={{ gap: 12 }}>
                <SegmentedTabs
                  items={responseViewTabs}
                  selected={view().view || "body"}
                  onSelect={(key) => choose({ view: key })}
                  label="响应定义视图"
                />
                <If when={view().view === "headers"}>{headerPanel}</If>
                <If when={view().view === "settings"}>{settingsPanel}</If>
                <If when={!view().view || view().view === "body"}>
                  {() => (
                    <View
                      testID="design-response-body-card"
                      style={{
                        borderWidth: 1,
                        borderColor: colors().line,
                        borderRadius: cornerRadius,
                        backgroundColor: colors().surface,
                        overflow: "hidden",
                      }}
                      onMouseEnter={() => bodyHovered.set(true)}
                      onMouseLeave={() => bodyHovered.set(false)}
                    >
                      <ResponseBodyHeader
                        tabs={bodyTabs}
                        selected={
                          view().bodyView === "examples" ? "examples" : "schema"
                        }
                        onSelect={(key) => choose({ bodyView: key })}
                        label="响应体视图"
                        hovered={bodyHovered()}
                        extra={
                          pick().mediaTypes.length > 1 ? (
                            <Choice
                              label="响应 Content-Type"
                              value={media()}
                              options={options(pick().mediaTypes)}
                              change={(type) =>
                                choose({ media: type, exampleKey: undefined })
                              }
                              fontSize={12}
                              style={{
                                height: 26,
                                marginLeft: 4,
                                borderWidth: 1,
                                borderColor: colors().line,
                                backgroundColor: colors().subtle,
                              }}
                            />
                          ) : view().bodyView === "examples" && media() ? (
                            <Label
                              size={11}
                              wrap
                              color={colors().secondary}
                              style={{ marginLeft: 4 }}
                            >
                              {media()}
                            </Label>
                          ) : undefined
                        }
                        tools={
                          view().bodyView !== "examples"
                            ? {
                                idPrefix: "design-response",
                                onRaw: () => openTool("raw"),
                                onPreview:
                                  schema() !== undefined
                                    ? () => openTool("preview")
                                    : undefined,
                                onCode:
                                  schema() !== undefined
                                    ? () => openTool("code")
                                    : undefined,
                                onImport: () => openTool("import"),
                              }
                            : examplesAvailable() && !!example().key
                              ? {
                                  idPrefix: "design-example",
                                  onFind: () => exampleFindOpen.set(true),
                                }
                              : undefined
                        }
                      />
                      <If
                        when={view().bodyView === "examples"}
                        else={bodyTree()}
                      >
                        {() => (
                          <View style={{ padding: 12 }}>{examplesPanel()}</View>
                        )}
                      </If>
                    </View>
                  )}
                </If>
              </View>
            )}
          </If>
        </View>
      </View>

      <If when={tool() !== null}>
        {() => (
          <ResponseSchemaToolDialog
            w={w}
            tool={tool()!}
            idPrefix={previewedExample() ? "design-example" : "design-response"}
            schema={schema()}
            defaultModelName="ResponseModel"
            modelCodePreferences={codePreferences()}
            onCodePreferences={codePreferences.set}
            previewText={
              previewedExample() ? (previewedExample()!.body ?? "") : previewText()
            }
            previewHeading={previewedExample() ? "响应示例预览" : undefined}
            previewMeta={
              previewedExample()
                ? [
                    previewedExample()!.status,
                    media(),
                    ...(previewedExample()!.bodyEncoding === "base64"
                      ? ["Base64", binaryExampleSize(previewedExample()!.body) + " B"]
                      : []),
                  ].join(" · ")
                : undefined
            }
            previewLanguage={exampleLanguage()}
            previewBusy={!previewedExample() && previewBusy()}
            onRefreshPreview={
              previewedExample() ? undefined : () => void loadPreview()
            }
            onApplySchema={(next) => run(() => editBodySchema(next))}
            close={closeTool}
          />
        )}
      </If>

      <If when={!!expandedExample()}>
        {() => (
          <ShareWindow
            title={caption("编辑响应示例")}
            splitEditor
            form
            width={900}
            height={556}
            action="应用到正文"
            focus={() => expandedEditor?.focus()}
            close={closeExpandedExample}
            submit={submitExpandedExample}
          >
            <Label size={12} color={colors().secondary} wrap>
              {[item().status, media()].join(" · ")}
            </Label>
            <If when={binary()}>{() => binaryExampleDetails(expandedBody, true)}</If>
            {exampleEditor(true)}
          </ShareWindow>
        )}
      </If>

      <If when={dialog()?.kind === "new"}>
        {() => (
          <ShareWindow
            title={caption("新建响应")}
            form
            width={820}
            height={Math.min(
              514,
              186 + Math.max(54, draftTableHeight()) + (error() ? 36 : 0),
            )}
            action="确定"
            close={closeNewResponse}
            focus={() => responseStatusInput?.focus()}
            submit={saveNewResponse}
          >
            <View style={{ ...row, gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
              <ResponsePresetField
                id="response-schema-status"
                label="状态"
                kind="status"
                bind={(v) => (responseStatusInput = v)}
                value={status()}
                change={status.set}
                style={{ flex: 1, minWidth: 115 }}
              />
              <ResponsePresetField
                id="response-schema-media"
                label="Content-Type"
                kind="media"
                value={mediaText()}
                change={mediaText.set}
                style={{ flex: 1, minWidth: 145 }}
              />
              <View style={{ flex: 1, minWidth: 100, gap: 4 }}>
                <Label size={12} color={colors().secondary}>{caption("说明")}</Label>
                <Field
                  id="response-schema-description"
                  label="说明"
                  value={description()}
                  change={description.set}
                />
              </View>
            </View>
            <View
              onLayout={(event) =>
                draftTableHeight.set(Math.ceil(event.bounds.size.height))
              }
              style={{
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                overflow: "hidden",
              }}
            >
              <ResponseSchemaTable
                inline
                schema={schemaDraft()}
                emptyLabel="可点击根节点右侧加号添加字段。"
                change={schemaDraft.set}
                models={models()}
                functions={functions()}
                pendingChanged={(draft) => dialogFieldPending.set(!!draft)}
                error={error.set}
              />
            </View>
            <If when={!!error()}>
              {() => (
                <Label size={12} color={colors().red} wrap>
                  {error()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>

      <If when={dialog()?.kind === "example"}>
        {() => (
          <ResponseExampleDialog
            w={w}
            index={dialog()!.exampleIndex ?? -1}
            definition={dialog()!.source}
            media={dialog()!.media}
            close={closeNamedExample}
            saved={(ex) =>
              setView({ exampleKey: String(examples().indexOf(ex)) })
            }
          />
        )}
      </If>

      <If when={dialog()?.kind === "header"}>
        {() => (
          <ShareWindow
            title="响应头定义"
            form
            width={580}
            height={405}
            action="确定"
            submit={saveHeader}
            close={() => {
              dialog.set(null);
              error.set("");
            }}
          >
            <Label size={12} color={colors().secondary}>
              响应头名称
            </Label>
            <Field
              label="响应头名称"
              value={headerName()}
              change={headerName.set}
            />
            <Label size={12} color={colors().secondary}>
              响应头定义 JSON
            </Label>
            <Field
              label="响应头定义 JSON"
              multiline
              value={headerText()}
              change={headerText.set}
              style={{ height: 145, fontFamily: "monospace" }}
            />
            <If when={!!error()}>
              {() => (
                <Label size={12} color={colors().red} wrap>
                  {error()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
    </View>
  );
}
