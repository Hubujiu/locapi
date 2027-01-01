import { createResponseExampleTools } from "./ResponseExampleTools";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, computed, effect, keymap, signal, windowSize, type JSX, type ViewRef } from "nsh";
import { binaryExampleSize } from "../../src/shared/response-example.js";
import { exampleEditorBody } from "../../src/shared/response-example-json.js";
import { isBinaryResponseType, isJsonResponseType } from "../../src/shared/response-media.js";
import {
  defaultResponseExpectations,
  responseSelection,
  editDesignResponseHeader,
  addDesignResponseStringHeader,
  designResponseHeaderRows,
  writeDesignResponseHeaderRows,
  scopedResponseExamples,
  supportsDesignExamples,
  designExampleLanguage,
  designExampleTarget,
  prepareDesignExampleBody,
} from "../../src/shared/design-response-model.js";
import {
  editRequestResponseDefinition,
  editRequestResponseSettings,
  removeRequestResponseDefinition,
} from "../../src/shared/response-definition-model.js";
import { DesignHeading } from "./DesignMetadata";
import { confirmDialog } from "./ConfirmDialog";
import { DesignTabs } from "./DesignTabs";
import { ResponseHeaderForm } from "./requests/RequestForm";
import { ResponseExampleDialog } from "./ResponseExampleDialog";
import { ResponseExampleEditor } from "./ResponseExampleEditor";
import { ResponseExpectationSelect } from "./ResponsePresetField";
import { ExpectationSettingsForm } from "./ExpectationSettingsForm";
import { ShareWindow } from "./ShareWindow";
import { SegmentedTabs } from "./SegmentedTabs";
import {
  ResponseSchemaTable,
  type SchemaFieldDraft,
} from "./ResponseSchemaTable";
import {
  ResponseBodyHeader,
  ResponseSchemaToolDialog,
  type SchemaToolKind,
} from "./ResponseSchemaTools";
import type { ModelCodePreferences } from "./FormCodeDialog";
import {
  iconSize,
  Button,
  Choice,
  DropdownPopover,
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

export function DesignResponses(p: { w: Workspace; title?: string }) {
  const w = p.w;
  const r = () => w.current()!;
  const defaults = defaultResponseExpectations();
  const fallbackSchema = emptySchema();
  const definitions = (): RecordData[] =>
    r()?.responses?.length || r()?.graphqlEditorVersion === 1
      ? r()?.responses || []
      : defaults;
  const requestWithResponses = () => ({ ...r(), responses: definitions() });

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
  const codePreferences = signal<ModelCodePreferences>();
  let newResponseButton: ViewRef | undefined;
  let responseNameInput: { focus: () => void } | undefined;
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

  function closeNewResponse(restore = true) {
    dialog.set(null);
    error.set("");
    if (restore) returnFocus(newResponseButton);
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
  const displaySchema = () =>
    schema() === undefined && isJsonResponseType(media())
      ? fallbackSchema
      : schema();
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
      status.set(String(source?.status ?? "200"));
      description.set(newItem ? caption("成功") : String(source?.description || ""));
      mediaText.set(type);
      headerName.set(key || "");
      headerText.set(
        JSON.stringify(
          source?.headers?.[key || ""] || { schema: { type: "string" } },
          null,
          2,
        ),
      );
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
      const d = dialog();
      if (d?.kind !== "new") return;
      owns(d);
      const name = description().trim();
      if (!name) throw Error("请输入期望名称");
      const mediaType = mediaText().trim();
      const json = isJsonResponseType(mediaType);
      const schema = json
        ? emptySchema()
        : { type: "string", ...(isBinaryResponseType(mediaType) ? { format: "binary" } : {}) };
      const patch = editRequestResponseDefinition(requestWithResponses(), d.index, {
        status: status(),
        description: name,
        mediaType,
        schema,
      });
      w.edit(patch);
      setView({
        status: status().trim(),
        media: mediaType,
        view: "body",
        bodyView: json ? "schema" : "examples",
        exampleKey: "",
      });
      closeNewResponse();
    });
  }

  function saveHeader(dismiss: () => void) {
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
      dismiss();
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
    exampleEditorBody(example().example);

  function editExampleBody(body: string) {
    const target = example();
    if (body === exampleEditorBody(target.example)) {
      if (inline()?.kind === "example") restoreInline();
      return;
    }
    stage(
      "example",
      { body },
      { existing: target.example, index: target.index },
    );
  }

  const exampleKey = () => [r().id, item().status, media(), example().key].join("/");
  const exampleToolsActive = () =>
    view().bodyView === "examples" && (!view().view || view().view === "body") &&
    examplesAvailable() && !!example().key && exampleLanguage() === "json";
  const exampleTools = createResponseExampleTools({
    w, id: "design-example", active: exampleToolsActive, key: exampleKey,
    read: exampleBody, write: editExampleBody, schema, hovered: bodyHovered,
    openFind: () => exampleFindOpen.set(true),
  });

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
    if (!exampleFindOpen() || dialog() || tool() || expandedExample() ||
        exampleTools.menu() || exampleTools.descriptions()) return;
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

  function submitExpandedExample(dismiss: () => void) {
    const owner = expandedExample();
    if (!owner) return;
    if (
      owner.request !== r() ||
      owner.project !== w.project()?.id ||
      owner.definition !== item() ||
      owner.media !== media() ||
      owner.key !== example().key
    ) {
      dismiss();
      error.set("示例已经变化，请重新选择");
      return;
    }
    const body = expandedBody();
    if (binary() && !isLegacyBinaryExampleBody(body) && binaryExampleSize(body) === null) {
      returnFocus(expandedEditor);
      return;
    }
    editExampleBody(body);
    dismiss();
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
        owner={exampleKey}
        height={exampleToolsActive() ? Math.max(220, Math.min(364, windowSize().height - 484)) : undefined}
        expand={expanded ? undefined : openExpandedExample}
        bindExpand={(v) => (exampleExpandButton = v)}
        bindSelection={expanded ? undefined : exampleTools.bind}
        onSelection={expanded ? undefined : exampleTools.select}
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
    const opening = tool();
    const request = r();
    const source = item();
    const project = w.project()?.id;
    const targetMedia = media() || "application/json";
    const sameSource = () =>
      w.project()?.id === project &&
      w.mode() === "设计" &&
      tool() === opening &&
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

  const headerRows = computed(() => designResponseHeaderRows(item()));
  const emptyHeader = { key: "", value: "", description: "", schema: { type: "string" } };
  function headerPanel() {
    const draft = (): RecordData => inline()?.kind === "header" ? inline()!.values : emptyHeader;
    return (
      <View style={{ gap: 8 }}>
        <ResponseHeaderForm w={w} source={{
          rows: headerRows(),
          draft: draft(),
          changeDraft: (next) => {
            if (inline()?.kind === "header" && !next.schema && !next.key && !next.value && !next.description) {
              restoreInline();
            } else stage("header", next, emptyHeader);
          },
          write: (next) => run(() => {
            guard();
            setDefinition(writeDesignResponseHeaderRows(item(), next));
          }),
          editDefinition: (name) => open("header", false, name),
        }} />
        {inlineActions(
          "header",
          "添加到草稿",
          () => applyInline("header", (entry) => setDefinition(
            addDesignResponseStringHeader(item(), {
              name: entry.key,
              example: entry.value,
              description: entry.description,
              schema: entry.schema,
              required: entry.required,
            }),
          )),
          !!draft().key?.trim(),
        )}
      </View>
    );
  }

  function settingsPanel() {
    const draft = () => (inline()?.kind === "settings" ? inline()!.values : {});
    const defaults = () => ({
      status: String(item().status ?? ""),
      description: item().description || "",
      delay: String(item()["x-local-mock-delay-ms"] ?? 0),
    });
    const update = (fields: RecordData) => stage("settings", fields, defaults());
    function apply() {
      applyInline("settings", (values) => {
        const sourceMedia = media();
        w.edit(editRequestResponseSettings(requestWithResponses(), pick().index, {
          ...values,
          sourceMedia,
        }));
        setView({
          status: values.status.trim(),
          media: values.media?.trim() ?? sourceMedia,
          exampleKey: undefined,
        });
      });
    }
    return (
      <ExpectationSettingsForm id="response-settings" fields={{
        name: draft().description ?? defaults().description,
        status: draft().status ?? defaults().status,
        media: draft().media ?? (media() || "application/json"),
        delay: draft().delay ?? defaults().delay,
      }}
        change={({ name, ...fields }) => update(name === undefined ? fields : { description: name })}
        submit={apply}
      >
        {inlineActions("settings", "应用响应设置", apply)}
      </ExpectationSettingsForm>
    );
  }

  const canDelete = () => pick().index >= 0 && String(item().status) !== "200";
  async function deleteExpectation() {
    if (!canDelete()) return;
    const requestId = r().id, projectId = w.project()?.id, target = item();
    const name = target.description ? caption(target.description) + " (" + target.status + ")" : String(target.status);
    if (inline()) {
      run(guard);
      return;
    }
    const { action } = await confirmDialog.show({
      title: "删除期望",
      description: caption("删除此期望及其响应示例？") + " " + name,
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action !== "delete" || r()?.id !== requestId || w.project()?.id !== projectId || item() !== target) return;
    run(() => {
      guard();
      const patch = removeRequestResponseDefinition(requestWithResponses(), pick().index);
      if (!patch.responses.length && r().graphqlEditorVersion !== 1) patch.responses = [defaults[0]];
      w.edit(patch);
      setView({
        status: String(patch.responses.find((entry: RecordData) => String(entry.status) === "200")?.status ?? patch.responses[0]?.status ?? ""),
        media: "",
        exampleKey: undefined,
      });
    });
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
                      customNames label="响应示例"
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
                    {exampleTools.wrap(exampleEditor())}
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
        when={displaySchema() !== undefined}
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
                  designResponse
                  schema={displaySchema()}
                  emptyLabel="点击上方 Raw 编辑或智能导入来编辑此结构。"
                  models={models()}
                  modelFolders={w.project()?.modelFolders || []}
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

  function expectationRow(label: string, control: JSX.Element) {
    return (
      <View style={{ ...row, gap: 10, minHeight: 32 }}>
        <View style={{ ...row, flex: 0.7, gap: 3, minWidth: 0 }}>
          <Glyph name="asterisk" size={iconSize.mark} color={colors().red} />
          <Label size={12} color={colors().secondary} wrap>{caption(label)}</Label>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>{control}</View>
      </View>
    );
  }

  function newExpectation() {
    return (
      <DropdownPopover
        placement="top"
        align="end"
        offset={8}
        open={dialog()?.kind === "new"}
        onOpenChange={(event) => {
          if (event.open) open("new", true);
          else if (dialog()?.kind === "new") closeNewResponse(event.reason !== "pressOutside");
        }}
        onOpen={() => requestAnimationFrame(() => {
          if (dialog()?.kind === "new") responseNameInput?.focus();
        })}
        popupStyle={{ width: Math.min(320, windowSize().width - 24), padding: 12 }}
        trigger={
          <Button
            id="new-response-schema"
            title={caption("新建期望")}
            expanded={dialog()?.kind === "new"}
            bind={(v) => (newResponseButton = v)}
            style={{ height: 29, paddingHorizontal: 9, gap: 6 }}
          >
            <Glyph name="add-circle" size={14} color={colors().green} />
            <Label size={13} color={colors().secondary}>{caption("新建期望")}</Label>
          </Button>
        }
      >
        <View testID="new-response-expectation" role="dialog" accessibilityLabel={caption("新建期望")} style={{ gap: 8 }}>
          {expectationRow("期望名称", <Field id="response-schema-description"
            label={caption("期望名称")} value={description()} change={description.set}
            bind={(v) => (responseNameInput = v)} submit={saveNewResponse} />)}
          {expectationRow("状态码", <ResponseExpectationSelect id="response-schema-status"
            label="状态码" kind="status" value={status()} change={status.set} submit={saveNewResponse} />)}
          {expectationRow("内容格式", <ResponseExpectationSelect id="response-schema-media"
            label="内容格式" kind="media" value={mediaText()} change={mediaText.set} submit={saveNewResponse} />)}
          <If when={!!error()}>
            {() => <Label wrap size={12} color={colors().red}>{caption(error())}</Label>}
          </If>
          <Button id="confirm-response-expectation" label={caption("确定")} primary
            style={{ height: 28, minWidth: 62, alignSelf: "flex-end" }} onPress={saveNewResponse} />
        </View>
      </DropdownPopover>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <DesignHeading label={p.title || "设计响应参数"} icon="design-responses" />
      <View
        onKeyDown={(e) => {
          if (e.key !== "Escape" || exampleFindOpen() || exampleTools.menu() || exampleTools.descriptions()) return;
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
              height={40}
              variant="status"
              tabs={definitions().map((d, i) => [
                String(i),
                d.description
                  ? caption(d.description) + " (" + d.status + ")"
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
          <If when={canDelete()}>
            {() => <Button id="delete-response-expectation" title={caption("删除期望")}
              icon="delete" size={13} style={{ height: 28, width: 28, paddingHorizontal: 0 }}
              onPress={() => void deleteExpectation()} />}
          </If>
          {newExpectation()}
        </View>
        <View
          style={{
            padding: 12,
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
                {caption("尚未定义响应，可点击右上角新建期望。")}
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
                        actions={<If when={exampleToolsActive()}>{exampleTools.actions}</If>}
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
                            : !exampleToolsActive() && examplesAvailable() && !!example().key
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
            previewExample={!!previewedExample()}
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
            <CodeField
              label="响应头定义 JSON"
              language="json"
              value={headerText()}
              change={headerText.set}
              style={{ height: 145, }}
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
