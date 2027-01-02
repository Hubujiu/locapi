import { postSample } from "../project-api";
import { CodeField } from "../CodeEditor";
import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, signal, type JSX, type ViewRef } from "nsh";
import { assertModelSchema } from "../../../src/shared/model-edit.js";
import { sameProjectData } from "../../../src/shared/project-data-copy.js";
import { componentSchemaReference } from "../../../src/shared/schema-edit-model.js";
import { Button, Label, caption, colors, row } from "../controls";
import {
  ResponseBodyHeader,
  ResponseSchemaToolDialog,
  type SchemaToolKind,
} from "../ResponseSchemaTools";
import type { ModelCodePreferences } from "../FormCodeDialog";
import {
  ResponseSchemaTable,
  type SchemaFieldDraft,
} from "../ResponseSchemaTable";
import { VisualSchema } from "../VisualSchema";
import type { RecordData, Workspace } from "../workspace";

const schemaTab = [{ key: "schema", label: "数据结构" }];
const empty = {};
const defaultRoot = { type: "object", properties: {} };
const pendingKey = "request-schema-field";
const pendingMessage = "请先确认或取消正在添加的请求字段";

export function RequestSchema(p: {
  w: Workspace;
  response?: boolean;
  tabs?: readonly { key: string; label: string; id?: string }[];
  view?: string;
  onSelect?: (key: string) => void;
  example?: (header: (actions: JSX.Element) => JSX.Element) => JSX.Element;
}) {
  const w = p.w;
  const request = () => w.current()!;
  const schema = () => request()?.schema ?? empty;
  const emptySchema = (value: any) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !Object.keys(value).length;
  const displaySchema = () => (emptySchema(schema()) ? defaultRoot : schema());
  const invalid = () => w.schemaInputs()[request().id];
  const field = (): SchemaFieldDraft | undefined =>
    w.designInputs()[request().id]?.[pendingKey]?.data?.field;
  const view = () => p.view || "schema";
  const raw = signal("");
  const editingRaw = signal(false);
  const error = signal("");
  const hovered = signal(false);
  const editor = signal<{ project: string; id: string; original: any }>();
  const tool = signal<{
    kind: SchemaToolKind;
    project: string;
    id: string;
    original: any;
    schema: any;
  }>();
  const preview = signal({ text: "", error: "", busy: false });
  const codePreferences = signal<ModelCodePreferences>();
  const models = (): RecordData[] =>
    (w.project()?.dictionary || []).filter(
      (item: RecordData) => item.id && item.schema !== undefined,
    );
  const model = () =>
    models().find(
      (item) => componentSchemaReference(item.id) === schema()?.$ref,
    );
  let lastId = "",
    lastValue: any;
  let visualTrigger: ViewRef | undefined;
  let previewRequest: AbortController | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    clearTimeout(focusTimer);
    previewRequest?.abort();
  });

  effect(() => {
    const value = schema(),
      id = request()?.id;
    const issue = id ? w.schemaInputs()[id] : undefined;
    if (issue) raw.set(issue.text);
    else if (id !== lastId || value !== lastValue)
      raw.set(JSON.stringify(value, null, 2));
    lastId = id;
    lastValue = value;
  });
  function changeRaw(text: string) {
    raw.set(text);
    let next: any;
    try {
      next = JSON.parse(text);
      assertModelSchema(next);
      w.edit({ schema: next });
    } catch (failure) {
      w.pendingSchema(request().id, {
        text,
        error: (failure as Error).message,
      });
      return;
    }
    lastId = request().id;
    lastValue = next;
    w.pendingSchema(request().id);
  }
  function apply(next: any) {
    if (invalid()) throw Error("请先修正或撤回请求 JSON Schema");
    assertModelSchema(next);
    w.edit({ schema: emptySchema(next) ? true : next });
  }
  function openVisual() {
    if (field()) return error.set(pendingMessage);
    if (invalid()) return error.set("请先修正或撤回请求 JSON Schema");
    editor.set({
      project: w.project()!.id,
      id: request().id,
      original: schema(),
    });
  }
  function closeVisual() {
    editor.set(undefined);
    focusTimer = setTimeout(() => visualTrigger?.focus(), 35);
  }
  function pending(next?: SchemaFieldDraft) {
    w.pendingDesign(
      request().id,
      pendingKey,
      next
        ? { text: "", error: pendingMessage, data: { field: next } }
        : undefined,
    );
  }
  function toggleSource() {
    if (field()) return error.set(pendingMessage);
    if (invalid()) return;
    error.set("");
    editingRaw.set(!editingRaw());
  }
  function closeTool() {
    previewRequest?.abort();
    tool.set(undefined);
  }
  function owns(opened: NonNullable<ReturnType<typeof tool>>) {
    return (
      tool() === opened &&
      w.project()?.id === opened.project &&
      request()?.id === opened.id &&
      sameProjectData(schema(), opened.original)
    );
  }
  async function loadPreview() {
    const opened = tool();
    if (!opened || !owns(opened) || preview().busy) return;
    const controller = new AbortController();
    previewRequest = controller;
    preview.set({ text: "", error: "", busy: true });
    try {
      const result = await postSample(w.api, w.projectPath(),
        { schema: opened.schema },
        controller.signal,
      );
      if (owns(opened) && !controller.signal.aborted)
        preview.set({
          text: JSON.stringify(result.sample, null, 2) ?? "",
          error: "",
          busy: false,
        });
    } catch (failure) {
      if (owns(opened) && !controller.signal.aborted)
        preview.set({
          text: "",
          error: (failure as Error).message,
          busy: false,
        });
    }
  }
  function openTool(kind: SchemaToolKind) {
    if (field()) return error.set(pendingMessage);
    if (invalid()) return error.set("请先修正或撤回请求 JSON Schema");
    error.set("");
    tool.set({
      kind,
      project: w.project()!.id,
      id: request().id,
      original: schema(),
      schema: displaySchema(),
    });
    if (kind === "preview") void loadPreview();
  }
  function header(actions?: JSX.Element) {
    return (
      <ResponseBodyHeader
        tabs={p.tabs || schemaTab}
        selected={view()}
        label={p.response ? "响应正文视图" : "请求正文视图"}
        onSelect={(key) => {
          if (field()) return error.set(pendingMessage);
          error.set("");
          p.onSelect?.(key);
        }}
        hovered={hovered()}
        actions={view() !== "schema" ? actions : p.response ? (
          <Button
            id="visual-schema"
            label={caption("可视化编辑结构")}
            bind={(ref) => (visualTrigger = ref)}
            onPress={openVisual}
          />
        ) : (
          <Button
            id="design-request-schema-inline"
            label={caption(editingRaw() || invalid() ? "返回结构" : "行内编辑")}
            disabled={!!invalid()}
            onPress={toggleSource}
          />
        )}
        tools={
          view() === "schema"
            ? {
                idPrefix: "design-request-schema",
                onRaw: () => openTool("raw"),
                onPreview: () => openTool("preview"),
                onCode: () => openTool("code"),
                onImport: () => openTool("import"),
              }
            : undefined
        }
      />
    );
  }
  return (
    <View
      testID="design-body-card"
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        overflow: "hidden",
        backgroundColor: colors().surface,
      }}
    >
      <If when={view() === "schema"} else={p.example?.(header)}>
        {() => (
          <>
            {header()}
            <If
              when={editingRaw() || invalid()}
              else={
                <>
                  <ResponseSchemaTable
                    id="design-request-schema-table"
                    inline
                    designResponse
                    schema={displaySchema()}
                    models={models()}
                    modelFolders={w.project()?.modelFolders || []}
                    functions={w.project()?.settings?.functions || []}
                    change={apply}
                    initialField={field()}
                    pendingChanged={pending}
                    error={error.set}
                  />
                  <If when={model()}>
                    {() => (
                      <View style={{ gap: 6, padding: 9 }}>
                        <Label size={12} bold wrap color={colors().blue}>
                          {model()!.name || model()!.id}
                        </Label>
                        <View
                          style={{
                            height: 124,
                            borderRadius: cornerRadius,
                            borderWidth: 1,
                            borderColor: colors().line,
                            overflow: "hidden",
                          }}
                        >
                          <ResponseSchemaTable
                            id="request-schema-model-preview"
                            schema={model()!.schema}
                          />
                        </View>
                      </View>
                    )}
                  </If>
                </>
              }
            >
              {() => (
                <View style={{ gap: 8, padding: 10 }}>
                  <CodeField
                    label={p.response ? "响应 JSON Schema" : "请求 JSON Schema"}
                    id="request-schema-json"
                    value={raw()}
                    change={changeRaw}
                    language="json"
                    style={{ height: 112, }}
                  />
                  <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                    <If
                      when={invalid()}
                      else={
                        <>
                          <Button
                            label={caption("返回数据结构")}
                            onPress={toggleSource}
                          />
                          <Button
                            id="visual-schema"
                            label={caption("可视化编辑结构")}
                            bind={(ref) => (visualTrigger = ref)}
                            onPress={openVisual}
                          />
                        </>
                      }
                    >
                      {() => (
                        <>
                          <Label wrap color={colors().red} style={{ flex: 1 }}>
                            {invalid().error}
                          </Label>
                          <Button
                            label="撤回 Schema 编辑"
                            onPress={() => {
                              editingRaw.set(true);
                              w.pendingSchema(request().id);
                              raw.set(JSON.stringify(schema(), null, 2));
                              error.set("");
                            }}
                          />
                        </>
                      )}
                    </If>
                  </View>
                </View>
              )}
            </If>
            <If when={!!error()}>
              {() => (
                <Label
                  wrap
                  color={colors().red}
                  size={12}
                  style={{ padding: 8 }}
                >
                  {caption(error())}
                </Label>
              )}
            </If>
          </>
        )}
      </If>
      <If when={tool()}>
        {() => {
          const opened = tool()!;
          return (
            <ResponseSchemaToolDialog
              w={w}
              tool={opened.kind}
              idPrefix="design-request-schema"
              schema={opened.schema}
              schemaLabel={p.response ? "响应 JSON Schema" : "请求 JSON Schema"}
              defaultModelName={p.response ? "ResponseModel" : "RequestBody"}
              previewHeading={p.response ? "响应示例预览" : "请求示例预览"}
              previewText={preview().text}
              previewMeta={preview().error || undefined}
              previewBusy={preview().busy}
              onRefreshPreview={loadPreview}
              modelCodePreferences={codePreferences() ?? (p.response
                ? { language: "cjson", optionsByLanguage: {} } : undefined)}
              onCodePreferences={codePreferences.set}
              onApplySchema={(next) => {
                if (!owns(opened) || field())
                  throw Error(p.response ? "响应结构已经变化，请重新打开" : "请求结构已经变化，请重新打开");
                apply(next);
                editingRaw.set(false);
              }}
              close={closeTool}
            />
          );
        }}
      </If>
      <If when={editor()}>
        {() => (
          <VisualSchema
            title={p.response ? "编辑响应结构" : "编辑请求结构"}
            initial={
              emptySchema(editor()!.original) ? defaultRoot : editor()!.original
            }
            models={models()}
            close={closeVisual}
            apply={(next) => {
              const opening = editor();
              if (
                !opening ||
                opening.project !== w.project()?.id ||
                opening.id !== request()?.id ||
                !sameProjectData(schema(), opening.original)
              )
                throw Error(p.response ? "响应结构已经变化，请重新打开" : "请求结构已经变化，请重新打开");
              apply(next);
            }}
          />
        )}
      </If>
    </View>
  );
}
