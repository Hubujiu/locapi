import { CodeField } from "./CodeEditor";
import { signal, View } from "nsh";
import { isJsonResponseType } from "../../src/shared/response-media.js";
import { validateMockResponse } from "../../src/shared/response-example.js";
import { Button, Label, caption, colors, row } from "./controls";
import { mockBorder } from "./MockConditions";
import { MockHeaderForm } from "./RequestForm";
import { ExpectationSettingsForm } from "./ExpectationSettingsForm";
import { mockExpectationTabs } from "./MockExpectation";
import { readResponseSchema } from "./mock-response-tools";
import { SegmentedTabs } from "./SegmentedTabs";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import {
  ResponseBodyHeader,
  ResponseSchemaToolDialog,
  type SchemaToolKind,
} from "./ResponseSchemaTools";
import type { ModelCodePreferences } from "./FormCodeDialog";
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
  const codePreferences = signal<ModelCodePreferences>();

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
    if (previewBusy()) return;
    const opening = tool();
    const source = draft();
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
      if (tool() !== opening || draft() !== source) return;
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
          submit={(dismiss) => guard(() => { submit(); dismiss(); })}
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
                        <CodeField
                          id="mock-response-example"
                          label={caption(draft().bodyEncoding === "base64" ? "Base64 示例正文" : "响应示例")}
                          language={draft().bodyEncoding === "base64" ? "text" : isJsonResponseType(draft().media) ? "json" : undefined}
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
                          style={{ height: 170, }}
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
                              <CodeField
                                label={draft().bodyEncoding === "base64" ? "Base64 示例正文" : "响应正文"}
                                language={draft().bodyEncoding === "base64" ? "text" : isJsonResponseType(draft().media) ? "json" : undefined}
                                value={draft().body || ""}
                                change={(body) => patch({ body })}
                                style={{
                                  height: 132,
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
                              designResponse
                              modelFolders={p.w.project()?.modelFolders || []}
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
                <MockHeaderForm
                  w={p.w}
                  value={draft().headers || {}}
                  change={(headers) => patch({ headers })}
                />
              )}
            </If>
            <If when={tab() === "settings"}>
              {() => (
                <ExpectationSettingsForm id="mock-editor-settings" fixedFormat={p.linked} fields={{
                  name: String(draft().name ?? ""),
                  status: String(draft().status),
                  media: String(draft().media),
                  delay: String(draft().delayMs),
                }} change={({ name, status, media, delay }) => {
                  if (name !== undefined) return patch({ name });
                  if (status !== undefined) return patch({ status });
                  if (delay !== undefined) return patch({ delayMs: delay });
                  if (media === undefined) return;
                  patch(isJsonResponseType(media)
                    ? { media, bodyEncoding: undefined }
                    : { media, body: draft().body ?? draft().example ?? "", schema: undefined, bodyEncoding: undefined });
                }} />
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
          previewMeta={error() || undefined}
          onRefreshPreview={() => void guard(preview)}
          onApplySchema={(schema) => patch({ schema, body: undefined })}
          close={() => tool.set(null)}
        />
      )}
    </If>
  );
}
