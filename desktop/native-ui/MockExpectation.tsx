import { cleanup, effect, signal, View } from "nsh";
import { Editor } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  mockAutoDefinition,
  mockExampleChoices,
  mockResponseStructure,
} from "../../src/shared/mock-workspace-model.js";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import { isJsonResponseType } from "../../src/shared/response-media.js";
import { binaryExampleSize } from "../../src/shared/response-example.js";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";
import {
  MockHeaders,
  MockHoverAction,
  mockBorder,
  mockChoices,
} from "./MockConditions";
import { SegmentedTabs } from "./SegmentedTabs";
import type { RecordData, Workspace } from "./workspace";

export const mockExpectationTabs = [
  { key: "body", label: "Body" },
  { key: "headers", label: "Header" },
  { key: "settings", label: "期望设置" },
];
export const mockMediaOptions = mockChoices([
  ["application/json", "JSON"],
  ["application/xml", "XML"],
  ["text/html", "HTML"],
  ["text/plain", "Text"],
]);
const action = { height: 29, paddingHorizontal: 8 };

function Preview(p: {
  w: Workspace;
  request: RecordData;
  response: RecordData;
  authored: boolean;
  hovered: boolean;
  bind: (data?: RecordData) => void;
}) {
  const result = signal<RecordData>(),
    error = signal(""),
    busy = signal(false),
    revision = signal(0);
  effect(() => {
    void revision();
    const request = p.request,
      response = p.response,
      authored = p.authored;
    const path = p.w.projectPath();
    const controller = new AbortController();
    busy.set(true);
    result.set(undefined);
    p.bind(undefined);
    const timer = setTimeout(async () => {
      try {
        const next = await p.w.api(
          path + "/mock-preview",
          "POST",
          {
            request: {
              responses: request.responses || [],
              examples: request.examples || [],
              mockConfig: authored,
              nativeMock: !!request.nativeMock,
            },
            response,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        error.set("");
        result.set(next);
        p.bind(next);
      } catch (e) {
        if (!controller.signal.aborted) error.set((e as Error).message);
      } finally {
        if (!controller.signal.aborted) busy.set(false);
      }
    }, 150);
    cleanup(() => {
      clearTimeout(timer);
      controller.abort();
    });
  });
  const pretty = () => {
    const text = result()?.body || "";
    if (result()?.bodyEncoding !== "base64") {
      try {
        return JSON.stringify(JSON.parse(text), null, 2);
      } catch {}
    }
    return text;
  };
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 164,
        backgroundColor: colors().surface,
      }}
    >
      <View
        style={{
          ...row,
          gap: 4,
          paddingHorizontal: 8,
          height: 34,
          backgroundColor: colors().panel,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Label color={colors().muted} size={12} style={{ flex: 1 }}>
          {caption("Mock 返回预览")}
        </Label>
        <MockHoverAction
          visible={p.hovered}
          title={caption("刷新 Mock 预览")}
          label={caption("刷新")}
          disabled={busy()}
          onPress={() => revision.set(revision() + 1)}
        />
      </View>
      <If when={result()?.bodyEncoding === "base64"}>
        {() => (
          <Label id="mock-preview-encoding" size={12} wrap color={colors().secondary}
            style={{ paddingHorizontal: 8, paddingTop: 6 }}>
            {result()!.headers["content-type"] + " · Base64 · " +
              binaryExampleSize(result()!.body) + " B"}
          </Label>
        )}
      </If>
      <If
        when={error()}
        else={
          <Editor
            testID="mock-preview-body"
            accessibilityLabel="Mock 返回预览"
            value={pretty()}
            language={
              isJsonResponseType(result()?.headers?.["content-type"])
                ? "json"
                : "text"
            }
            softWrap
            readOnly
            lineNumbers={false}
            styles={{
              content: { padding: 8, backgroundColor: colors().surface },
            }}
            style={{ flex: 1, minHeight: 120 }}
          />
        }
      >
        {() => (
          <Label wrap color={colors().red} style={{ padding: 10 }}>
            {error()}
          </Label>
        )}
      </If>
    </View>
  );
}

export function MockExpectation(p: {
  id: string;
  w: Workspace;
  request: RecordData;
  response: RecordData;
  authored: boolean;
  compact: boolean;
  priority: string;
  change: (response: RecordData) => void;
  editResponse: (
    response: RecordData,
    current: RecordData,
    tab: string,
  ) => void;
}) {
  const tab = signal("body"),
    hovered = signal(false),
    lastPreview = signal<RecordData>();
  const selected = () =>
    p.response.kind === "auto"
      ? ((p.priority === "schema"
          ? (mockAutoDefinition(p.request)?.response ??
            mockExampleChoices(p.request)[0]?.response)
          : (mockExampleChoices(p.request)[0]?.response ??
            mockAutoDefinition(p.request)?.response)) ?? p.response)
      : p.response;
  const current = (): RecordData =>
    mockResponseStructure(p.request, p.response, p.priority);
  const custom = () => p.response.kind === "custom";
  const patch = (fields: RecordData) => p.change({ ...p.response, ...fields });
  async function unlink() {
    const source = p.response;
    const v = current();
    const preview =
      lastPreview() ||
      (await p.w.api(p.w.projectPath() + "/mock-preview", "POST", {
        request: {
          responses: p.request.responses || [],
          examples: p.request.examples || [],
          mockConfig: p.authored,
          nativeMock: !!p.request.nativeMock,
        },
        response: source,
      }));
    if (p.response !== source) return;
    p.change({
      kind: "custom",
      name: v.name || "自定义期望",
      status: v.status,
      media: v.media,
      delayMs: preview?.delayMs || v.delayMs || 0,
      headers: Object.fromEntries(
        Object.entries(preview?.headers || {}).filter(
          ([name]) => name.toLowerCase() !== "content-type",
        ),
      ),
      ...(preview?.bodyEncoding === "base64"
        ? { body: preview.body, bodyEncoding: preview.bodyEncoding }
        : v.schema === undefined
        ? { body: preview?.body ?? v.body ?? "" }
        : { schema: v.schema }),
    });
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <SegmentedTabs
          items={mockExpectationTabs}
          selected={tab()}
          onSelect={tab.set}
          label="返回期望内容"
        />
      </View>
      <View
        testID={"mock-response-panel-" + p.id}
        style={{ gap: 0 }}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
      >
        <View style={{ ...row, justifyContent: "center", minHeight: 24 }}>
          <View
            style={{
              ...row,
              paddingHorizontal: 2,
              borderRadius: cornerRadius,
              backgroundColor: hovered() ? colors().subtle : "transparent",
            }}
          >
            <MockHoverAction
              id={"mock-response-edit-" + p.id}
              visible={hovered()}
              label="编辑"
              title="编辑响应期望"
              disabled={current().missing}
              onPress={() => p.editResponse(selected(), current(), tab())}
            />
            <If
              when={
                !custom() && selected().kind !== "auto" && !current().missing
              }
            >
              {() => (
                <MockHoverAction
                  id={"mock-response-unlink-" + p.id}
                  visible={hovered()}
                  label="解除关联"
                  title="解除关联"
                  onPress={() => p.w.act(unlink)}
                />
              )}
            </If>
          </View>
        </View>
        <If when={tab() === "body"}>
          {() => (
            <View
              style={{
                ...mockBorder(),
                borderColor: hovered() ? colors().blue : colors().line,
                flexDirection: p.compact ? "column" : "row",
                overflow: "hidden",
                height: p.compact ? 374 : 211,
              }}
            >
              <View
                style={{
                  flex: p.compact ? 1 : 1.85,
                  minWidth: 0,
                  minHeight: 147,
                  borderRightWidth: p.compact ? 0 : 1,
                  borderBottomWidth: p.compact ? 1 : 0,
                  borderColor: colors().line,
                }}
              >
                <View
                  style={{
                    ...row,
                    height: 34,
                    backgroundColor: colors().panel,
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                    paddingHorizontal: 8,
                    gap: 6,
                  }}
                >
                  <Label size={12} color={colors().muted} style={{ flex: 1 }}>
                    {caption(
                      current().schema === undefined ? "响应正文" : "数据结构",
                    )}
                  </Label>
                  <If when={custom() && isJsonResponseType(current().media)}>
                    {() => (
                      <Button
                        label={caption(
                          current().schema === undefined
                            ? "使用数据结构"
                            : "使用原始正文",
                        )}
                        style={action}
                        onPress={() =>
                          current().schema === undefined
                            ? patch({
                                schema: { type: "object", properties: {} },
                                body: undefined,
                                serialization: undefined,
                              })
                            : patch({
                                schema: undefined,
                                body: lastPreview()?.body || "{}",
                                serialization: undefined,
                              })
                        }
                      />
                    )}
                  </If>
                </View>
                <If
                  when={lastPreview()?.bodyEncoding === "base64" ||
                    (custom() && current().schema === undefined)}
                  else={<ResponseSchemaTable schema={current().schema} />}
                >
                  {() => (
                    <Field
                      label={lastPreview()?.bodyEncoding === "base64"
                        ? "Base64 示例正文" : "Mock 响应正文"}
                      value={custom() ? current().body || "" : lastPreview()?.body || ""}
                      id={lastPreview()?.bodyEncoding === "base64" ? "mock-base64-body" : undefined}
                      readonly={!custom()}
                      change={(body) => patch({ body })}
                      multiline
                      style={{
                        flex: 1,
                        minHeight: 108,
                        fontFamily: "monospace",
                        borderWidth: 0,
                      }}
                    />
                  )}
                </If>
              </View>
              <Preview
                w={p.w}
                request={p.request}
                response={p.response}
                authored={p.authored}
                hovered={hovered()}
                bind={lastPreview.set}
              />
            </View>
          )}
        </If>
        <If when={tab() === "headers"}>
          {() => (
            <If
              when={custom()}
              else={
                <View style={{ ...mockBorder(), padding: 9, gap: 8 }}>
                  <If when={Object.keys(current().headers || {}).length === 0}>
                    {() => (
                      <Label color={colors().muted}>
                        {caption("无自定义响应头")}
                      </Label>
                    )}
                  </If>
                  <Each
                    of={Object.entries(current().headers || {})}
                    key={(item) => item[0]}
                  >
                    {(entry) => (
                      <Label wrap>
                        {entry()[0]} ·{" "}
                        {typeof entry()[1] === "object"
                          ? JSON.stringify(entry()[1])
                          : String(entry()[1])}
                      </Label>
                    )}
                  </Each>
                </View>
              }
            >
              {() => (
                <MockHeaders
                  value={p.response.headers || {}}
                  change={(headers) => patch({ headers })}
                />
              )}
            </If>
          )}
        </If>
        <If when={tab() === "settings"}>
          {() => (
            <View
              style={{
                ...row,
                flexWrap: "wrap",
                padding: 8,
                gap: 7,
                backgroundColor: colors().subtle,
                borderRadius: cornerRadius,
              }}
            >
              <Each
                of={[
                  {
                    key: "name",
                    title: "期望名称",
                    value: current().name,
                    min: 118,
                  },
                  {
                    key: "status",
                    title: "返回 HTTP 状态码",
                    value: current().status,
                    min: 104,
                  },
                  {
                    key: "media",
                    title: "返回内容格式",
                    value: current().media,
                    min: 109,
                  },
                  {
                    key: "delayMs",
                    title: "返回延迟（ms）",
                    value: current().delayMs ?? 0,
                    min: 98,
                  },
                ]}
                key={(item) => item.key}
              >
                {(item) => (
                  <View style={{ flex: 1, minWidth: item().min, gap: 4 }}>
                    <Label color={colors().secondary} size={12}>
                      {caption(item().title)}
                    </Label>
                    <If
                      when={item().key === "media"}
                      else={
                        <Field
                          label={item().title}
                          value={String(item().value ?? "")}
                          readonly={!custom()}
                          change={(value) =>
                            patch(
                              item().key === "status"
                                ? {
                                    status: value === "" ? "" : Number(value),
                                    sourceStatus: undefined,
                                  }
                                : {
                                    [item().key]:
                                      item().key === "delayMs" && value !== ""
                                        ? Number(value)
                                        : value,
                                  },
                            )
                          }
                          style={{ height: 32 }}
                        />
                      }
                    >
                      {() => (
                        <Choice
                          label="返回内容格式"
                          value={String(item().value || "")}
                          options={
                            mockMediaOptions.some(
                              ({ value }) => value === item().value,
                            )
                              ? mockMediaOptions
                              : [
                                  ...mockMediaOptions,
                                  {
                                    value: String(item().value),
                                    label: String(item().value),
                                  },
                                ]
                          }
                          disabled={!custom()}
                          change={(media) => {
                            const raw =
                              lastPreview()?.body ||
                              (isJsonResponseType(media) ? "{}" : "");
                            patch(
                              isJsonResponseType(media)
                                ? { media, serialization: undefined, bodyEncoding: undefined }
                                : {
                                    media,
                                    schema: undefined,
                                    body: current().body ?? raw,
                                    serialization: undefined,
                                    bodyEncoding: undefined,
                                  },
                            );
                          }}
                          style={{ height: 32 }}
                        />
                      )}
                    </If>
                  </View>
                )}
              </Each>
            </View>
          )}
        </If>
      </View>
    </View>
  );
}
