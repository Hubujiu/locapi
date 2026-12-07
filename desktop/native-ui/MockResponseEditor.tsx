import { signal, View } from "nsh";
import { isJsonResponseType } from "../../src/shared/response-media.js";
import { validateMockResponse } from "../../src/shared/response-example.js";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";
import { MockHeaders, mockBorder } from "./MockConditions";
import { mockExpectationTabs, mockMediaOptions } from "./MockExpectation";
import { readResponseSchema } from "./mock-response-tools";
import { SegmentedTabs } from "./SegmentedTabs";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import {
  ResponseBodyHeader,
  ResponseSchemaToolDialog,
  type SchemaCodePreferences,
  type SchemaToolKind,
} from "./ResponseSchemaTools";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

const bodyTabs = [
  { key: "schema", label: "数据结构" },
  { key: "example", label: "示例" },
];
const dumpJson = (value: unknown) => JSON.stringify(value, null, 2) || "";
const defaultSchema = () => ({ type: "object", properties: {} });

export function MockResponseEditor(p: {
  w: Workspace;
  initial: RecordData;
  initialTab: string;
  linked: boolean;
  priority: string;
  authored: boolean;
  close: () => void;
  apply: (draft: RecordData) => void;
}) {
  const tab = signal(p.initialTab);
  const bodyTab = signal("schema");
  const tool = signal<SchemaToolKind | null>(null);
  const draft = signal(p.initial);
  const hovered = signal(false);
  const error = signal("");
  const previewText = signal("");
  const previewBusy = signal(false);
  const fieldPending = signal(false);
  const codePreferences = signal<SchemaCodePreferences>();

  const patch = (values: RecordData) => draft.set({ ...draft(), ...values });

  function guard(action: () => void | Promise<void>) {
    error.set("");
    Promise.resolve()
      .then(action)
      .catch((e) => error.set((e as Error).message));
  }

  function openTool(kind: SchemaToolKind) {
    if (fieldPending()) {
      error.set("请先确认或取消正在添加的字段");
      return;
    }
    error.set("");
    if (kind === "preview") {
      void guard(preview);
      return;
    }
    tool.set(kind);
  }

  function submit() {
    if (fieldPending()) throw Error("请先确认或取消正在添加的字段");
    const d = draft();
    const status = Number(d.status);
    const delayMs = Number(d.delayMs);
    if (!String(d.name).trim()) throw Error("请输入期望名称");
    validateMockResponse({
      status,
      delayMs,
      headers: d.bodyEncoding === undefined
        ? d.headers
        : { ...d.headers, "content-type": d.media },
      body: d.body ?? "",
      bodyEncoding: d.bodyEncoding,
    });
    if (d.schema !== undefined) readResponseSchema(dumpJson(d.schema));
    let example;
    if (d.example?.trim())
      example = isJsonResponseType(d.media) ? JSON.parse(d.example) : d.example;
    p.apply({ ...d, status, delayMs, example });
  }

  function customRequest() {
    const d = draft();
    const schema =
      d.schema === undefined
        ? undefined
        : readResponseSchema(dumpJson(d.schema));
    const sample =
      (!p.linked || p.priority === "example") &&
      d.example?.trim() &&
      isJsonResponseType(d.media)
        ? JSON.parse(d.example)
        : undefined;
    return {
      kind: "custom",
      name: d.name,
      status: Number(d.status),
      media: d.media,
      delayMs: Number(d.delayMs),
      headers: d.headers,
      ...(d.bodyEncoding === undefined ? {} : { bodyEncoding: d.bodyEncoding }),
      ...(schema === undefined
        ? { body: d.body || "" }
        : {
            schema:
              sample === undefined || typeof schema === "boolean"
                ? schema
                : { ...schema, example: sample },
          }),
    };
  }

  async function preview() {
    previewBusy.set(true);
    try {
      const result = await p.w.api(
        p.w.projectPath() + "/mock-preview",
        "POST",
        {
          request: {
            responses: [],
            examples: [],
            mockConfig: !p.linked || p.authored,
          },
          response: customRequest(),
        },
      );
      let body = result.body;
      if (result.bodyEncoding !== "base64") {
        try {
          body = dumpJson(JSON.parse(body));
        } catch {}
      }
      previewText.set(body);
      tool.set("preview");
    } finally {
      previewBusy.set(false);
    }
  }

  return (
    <If
      when={tool() !== null}
      else={
        <ShareWindow
          title={caption("编辑响应期望")}
          width={820}
          height={514}
          form
          locked={previewBusy()}
          action={caption("确定")}
          close={p.close}
          submit={() => guard(submit)}
        >
          <View testID="mock-response-editor" style={{ gap: 10 }}>
            <Label bold>
              {draft().name} ({draft().status})
            </Label>
            <SegmentedTabs
              items={mockExpectationTabs}
              selected={tab()}
              onSelect={(target) =>
                fieldPending()
                  ? error.set("请先确认或取消正在添加的字段")
                  : tab.set(target)
              }
              label="编辑响应期望内容"
            />
            <If when={tab() === "body"}>
              {() => (
                <View
                  testID="mock-response-editor-body"
                  style={{
                    ...mockBorder(),
                    overflow: "hidden",
                    backgroundColor: colors().surface,
                  }}
                  onMouseEnter={() => hovered.set(true)}
                  onMouseLeave={() => hovered.set(false)}
                >
                  <ResponseBodyHeader
                    tabs={bodyTabs}
                    selected={bodyTab()}
                    onSelect={(target) =>
                      fieldPending()
                        ? error.set("请先确认或取消正在添加的字段")
                        : bodyTab.set(target)
                    }
                    label="响应正文编辑方式"
                    hovered={hovered()}
                    tools={
                      bodyTab() === "schema"
                        ? {
                            idPrefix: "mock-response",
                            onRaw: () => openTool("raw"),
                            onPreview: () => openTool("preview"),
                            onCode: () => openTool("code"),
                            onImport: () => openTool("import"),
                          }
                        : undefined
                    }
                  />
                  <If
                    when={bodyTab() === "schema"}
                    else={
                      <View style={{ padding: 10 }}>
                        <Field
                          id="mock-response-example"
                          label={caption(draft().bodyEncoding === "base64" ? "Base64 示例正文" : "响应示例")}
                          multiline
                          value={
                            draft().schema === undefined
                              ? draft().body || ""
                              : draft().example || ""
                          }
                          change={(value) =>
                            patch(
                              draft().schema === undefined
                                ? { body: value }
                                : { example: value },
                            )
                          }
                          style={{ height: 170, fontFamily: "monospace" }}
                        />
                      </View>
                    }
                  >
                    {() => (
                      <View style={{ minHeight: 172 }}>
                        <If
                          when={draft().schema !== undefined}
                          else={
                            <View style={{ gap: 8, padding: 10 }}>
                              <Field
                                label={draft().bodyEncoding === "base64" ? "Base64 示例正文" : "响应正文"}
                                multiline
                                value={draft().body || ""}
                                change={(body) => patch({ body })}
                                style={{
                                  height: 132,
                                  fontFamily: "monospace",
                                }}
                              />
                              <If when={isJsonResponseType(draft().media)}>
                                {() => (
                                  <Button
                                    label={caption("添加数据结构")}
                                    icon="add-circle"
                                    size={12}
                                    outline
                                    style={{ alignSelf: "flex-start" }}
                                    onPress={() =>
                                      patch({
                                        schema: defaultSchema(),
                                        body: undefined,
                                      })
                                    }
                                  />
                                )}
                              </If>
                            </View>
                          }
                        >
                          {() => (
                            <ResponseSchemaTable
                              schema={draft().schema}
                              models={(
                                p.w.project()?.dictionary || []
                              ).filter(
                                (model: RecordData) =>
                                  model.id && model.schema !== undefined,
                              )}
                              change={(schema) =>
                                patch({ schema, body: undefined })
                              }
                              functions={
                                p.w.project()?.settings?.functions || []
                              }
                              pendingChanged={(pending) =>
                                fieldPending.set(!!pending)
                              }
                              error={error.set}
                            />
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
            <If when={tab() === "headers"}>
              {() => (
                <MockHeaders
                  value={draft().headers || {}}
                  change={(headers) => patch({ headers })}
                />
              )}
            </If>
            <If when={tab() === "settings"}>
              {() => (
                <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                  <Field
                    label="期望名称"
                    value={draft().name}
                    change={(name) => patch({ name })}
                    style={{ minWidth: 175 }}
                  />
                  <Field
                    label="返回 HTTP 状态码"
                    value={String(draft().status)}
                    readonly={p.linked}
                    change={(status) => patch({ status })}
                    style={{ width: 100 }}
                  />
                  <Choice
                    label="返回内容格式"
                    value={draft().media}
                    options={
                      mockMediaOptions.some(
                        (item) => item.value === draft().media,
                      )
                        ? mockMediaOptions
                        : [
                            ...mockMediaOptions,
                            { value: draft().media, label: draft().media },
                          ]
                    }
                    disabled={p.linked}
                    change={(media) =>
                      patch(
                        isJsonResponseType(media)
                          ? { media, bodyEncoding: undefined }
                          : {
                              media,
                              body: draft().body ?? draft().example ?? "",
                              schema: undefined,
                              bodyEncoding: undefined,
                            },
                      )
                    }
                    style={{ width: 125 }}
                  />
                  <Field
                    label="返回延迟（ms）"
                    value={String(draft().delayMs)}
                    change={(delayMs) => patch({ delayMs })}
                    style={{ width: 110 }}
                  />
                </View>
              )}
            </If>
          </View>
          <If when={error()}>
            {() => (
              <Label wrap color={colors().red}>
                {error()}
              </Label>
            )}
          </If>
        </ShareWindow>
      }
    >
      {() => (
        <ResponseSchemaToolDialog
          w={p.w}
          tool={tool()!}
          idPrefix="mock-response"
          schema={draft().schema}
          fallbackBody={draft().body || draft().example || "{}"}
          defaultModelName="MockResponse"
          modelCodePreferences={codePreferences()}
          onCodePreferences={codePreferences.set}
          previewText={previewText()}
          previewBusy={previewBusy()}
          onRefreshPreview={() => void guard(preview)}
          onApplySchema={(schema) => patch({ schema, body: undefined })}
          close={() => tool.set(null)}
        />
      )}
    </If>
  );
}
