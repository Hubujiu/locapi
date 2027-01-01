import { cleanup, effect, signal, View } from "nsh";
import { CodeEditor, CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  mockAutoDefinition,
  mockExampleChoices,
  mockResponseStructure,
} from "../../src/shared/mock-workspace-model.js";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import { isJsonResponseType } from "../../src/shared/response-media.js";
import { binaryExampleSize } from "../../src/shared/response-example.js";
import { Button, Field, Label, caption, colors, row } from "./controls";
import {
  MockHoverAction,
  mockBorder,
} from "./MockConditions";
import { SegmentedTabs } from "./SegmentedTabs";
import { MockHeaderForm } from "./requests/RequestForm";
import { ExpectationSettingsForm } from "./ExpectationSettingsForm";
import type { RecordData, Workspace } from "./workspace";

export const mockExpectationTabs = [
  { key: "body", label: "Body" },
  { key: "headers", label: "Header" },
  { key: "settings", label: "期望设置" },
];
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
        minHeight: 0,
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
          <CodeEditor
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
            style={{ flex: 1, minHeight: 0 }}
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
  const bodyHeight = () => {
    if (p.compact) return 374;
    const schema = current().schema;
    if (!schema || custom() || lastPreview()?.bodyEncoding === "base64") return 176;
    return Math.min(275, 110 + Object.keys(schema.properties ?? {}).length * 34);
  };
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
    <View style={{ gap: 13 }}>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <SegmentedTabs
          compact
          scrollable
          items={mockExpectationTabs.map((tab) => ({ ...tab, id: "mock-expectation-" + p.id + "-" + tab.key }))}
          selected={tab()}
          onSelect={tab.set}
          label="返回期望内容"
        />
      </View>
      <View
        testID={"mock-response-panel-" + p.id}
        style={{ position: "relative", gap: 0 }}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
      >
        <View style={{ ...row, justifyContent: "center", minHeight: 26,
          ...(p.compact ? {} : { position: "absolute" as const, alignSelf: "center" as const, top: -26, zIndex: 2 }) }}>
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
              onPress={() => p.editResponse(selected(), current())}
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
                height: bodyHeight(),
              }}
            >
              <View
                style={{
                  flex: p.compact ? 1 : 1.85,
                  minWidth: 0,
                  minHeight: 0,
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
                  else={<ResponseSchemaTable id="mock-structure-table" schema={current().schema} designResponse minHeight={0} />}
                >
                  {() => (
                    <CodeField
                      label={lastPreview()?.bodyEncoding === "base64"
                        ? "Base64 示例正文" : "Mock 响应正文"}
                      value={custom() ? current().body || "" : lastPreview()?.body || ""}
                      id={lastPreview()?.bodyEncoding === "base64" ? "mock-base64-body" : undefined}
                      readonly={!custom()}
                      change={(body) => patch({ body })}
                      style={{
                        flex: 1,
                        minHeight: 108,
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
            <MockHeaderForm
              w={p.w}
              value={(custom() ? p.response.headers : current().headers) || {}}
              change={custom() ? (headers) => patch({ headers }) : undefined}
            />
          )}
        </If>
        <If when={tab() === "settings"}>
          {() => (
            <ExpectationSettingsForm id="mock-settings" readonly={!custom()} fields={{
              name: String(current().name ?? ""),
              status: String(current().status ?? ""),
              media: String(current().media ?? ""),
              delay: String(current().delayMs ?? 0),
            }} change={({ name, status, media, delay }) => {
              if (status !== undefined) return patch({ status: status === "" ? "" : Number(status), sourceStatus: undefined });
              if (delay !== undefined) return patch({ delayMs: delay === "" ? "" : Number(delay) });
              if (name !== undefined) return patch({ name });
              if (media === undefined) return;
              const encoding = { serialization: undefined, bodyEncoding: undefined };
              patch(isJsonResponseType(media)
                ? { media, ...encoding }
                : { media, schema: undefined, body: current().body ?? lastPreview()?.body ?? "", ...encoding });
            }} />
          )}
        </If>
      </View>
    </View>
  );
}
