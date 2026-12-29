import { ConnectionOption, ServerVerification } from "./WireSettings";
import { WireParameters } from "./WireParameters";
import { WireHeading, WireActions, WireMetadata, WirePreview } from "./WireDesign";
import { WireExamples } from "./WireExamples";
import { createListFilters, ListFilters } from "./ListFilters";
import { codeFontFamily } from "./typography";
import { CodeField, CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { List, Scroll, View, computed, signal } from "nsh";
import {
  formatProtocolEventTime,
  wireEventName,
} from "../../src/shared/protocol-tab-model.js";
import {
  Button,
  Field,
  Glyph,
  Label,
  MenuChoice,
  caption,
  colors,
  options,
  row,
} from "./controls";
import { EmptyState } from "./primitives";
import { SocketTransportChoice, WirePanelTabs } from "./WirePanelTabs";
import {
  websocketFormats,
  websocketEncodings,
  websocketLanguage,
  type WebSocketFields,
  type WebSocketMessage,
} from "./websocket-request";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";

const requestPanels: [string, string][] = [
  ["message", "发送消息"],
  ["headers", "请求头"],
  ["query", "请求参数"],
  ["cookies", "Cookie"],
  ["settings", "设置"],
];
const responsePanels: [string, string][] = [
  ["result", "实时响应"],
  ["headers", "响应头"],
  ["cookies", "Cookie"],
  ["actual", "实际请求"],
];
const fieldLabels = {
  headers: ["请求头（每行名称: 值）", "Content-Type: application/json"],
  query: ["请求参数（每行名称=值）", "page=1"],
  cookies: ["Cookie（每行名称=值）", "name=value"],
  subprotocols: ["WebSocket 子协议（逗号分隔）", "chat, events"],
} as const;
const connectionFields = [
  ["timeout", "连接超时（毫秒）", "100–30000 ms", "连接超时设置"],
  ["size", "最大内容大小（MiB）", "0.001–1 MiB", "最大内容大小"],
  ["retries", "重连尝试", "0–10", "重连尝试"],
  ["interval", "重新连接间隔（毫秒）", "500–60000 ms", "重新连接间隔（毫秒）"],
] as const;

export function WebSocketWorkspace(p: {
  w: Workspace;
  tab: Wire;
  duplicate: () => void;
  switchSocket: () => void;
  width: number;
  current: () => boolean;
  connect: () => void;
  send: () => void;
  save: () => Promise<void>;
}) {
  const { w, tab } = p;
  const design = tab.design;
  const state = tab.websocket!;
  const { fields, messages, activeMessage, response } = state;
  const panel = () => design.mode() === "design" ? design.panel() : state.panel();
  const message = () => messages()[activeMessage()];
  const result = tab.output;
  const events = () => (result()?.events || []) as RecordData[];
  const messageSearch = signal("");
  const filters = createListFilters([{
    key: "direction", label: "消息方向",
    options: [["sent", "已发送"], ["received", "已接收"]],
  }]);
  const visibleEvents = computed(() => {
    const search = messageSearch().trim().toLowerCase();
    return events().filter(
      (event) => filters.matches(event) &&
        (!search || String(event.data ?? "").toLowerCase().includes(search)),
    );
  });
  const connected = () =>
    !state.refreshError() && result()?.state === "open" && !!tab.session();
  const locked = () => tab.pending() || !!tab.session() || state.retrying();
  const status = () => {
    if (state.retrying()) return "等待重新连接";
    if (state.operation())
      return state.operation() === "start" ? "正在连接" : "正在断开";
    if (state.refreshError()) return "待核对";
    if (result()?.error) return "请求失败";
    if (connected()) return "已连接";
    if (result()?.state === "closed") return "已结束";
    return tab.session() ? "正在连接" : "未连接";
  };
  const def = tab.def;
  const compact = () => p.width < 535;
  const fieldStyle = () => ({ height: 36, borderColor: colors().edge });
  function edit(patch: RecordData) {
    if (tab.pending()) return;
    def.set({ ...def(), ...patch });
    tab.dirty.set(true);
  }
  function change(key: keyof WebSocketFields, value: string) {
    if (tab.pending() || fields()[key] === value) return;
    fields.set({ ...fields(), [key]: value });
    if (key !== "headers" && key !== "cookies") tab.dirty.set(true);
  }
  function changeMessage(patch: Partial<WebSocketMessage>) {
    if (tab.pending()) return;
    messages.set(
      messages().map((entry, index) =>
        index === activeMessage() ? { ...entry, ...patch } : entry,
      ),
    );
    tab.dirty.set(true);
  }
  function addMessage() {
    if (tab.pending() || messages().length >= 100) return;
    const order = messages().length + 1;
    messages.set([
      ...messages(),
      { name: "消息 " + order, format: "Text", body: "" },
    ]);
    activeMessage.set(order - 1);
    tab.dirty.set(true);
  }
  function messagePanel() {
    const binary = () => websocketEncodings.some((option) => option.value === message().format);
    return (
      <View
        style={{
          flexDirection: compact() ? "column" : "row",
          gap: 9,
          minWidth: 0,
        }}
      >
        <View style={{ width: compact() ? undefined : 152, gap: 6,
          flexDirection: compact() ? "row" : "column" }}>
          <Scroll horizontal={compact()} style={{ flex: 1,
            minWidth: 0, maxHeight: compact() ? 33 : 164 }}>
            <View style={{ flexDirection: compact() ? "row" : "column", gap: 3 }}>
            <Each
              of={messages().map((_, index) => index)}
              key={(index) => index}
            >
              {(index) => (
                <Button
                  id={"ws-message-" + index()}
                  label={messages()[index()].name}
                  pressed={index() === activeMessage()}
                  selected={index() === activeMessage()}
                  disabled={tab.pending()}
                  style={{ height: 29, justifyContent: "flex-start" }}
                  onPress={() => activeMessage.set(index())}
                />
              )}
            </Each>
            </View>
          </Scroll>
          <Button
            id="ws-message-add"
            label={caption("＋ 新增")}
            disabled={tab.pending() || messages().length >= 100}
            onPress={addMessage}
            outline style={{ height: 33, alignSelf: compact() ? "flex-start" : "stretch" }}
          />
        </View>
        <View style={{ flex: compact() ? undefined : 1, minWidth: 0, gap: 7 }}>
          <CodeField
            id="ws-message-text"
            label={caption("消息")}
            language={websocketLanguage(message().format)}
            value={message().body}
            change={(body) => changeMessage({ body })}
            disabled={tab.pending()}
            style={{
              height: compact() ? 117 : 152,
              borderColor: colors().line,
            }}
          />
          <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
            <MenuChoice
              id="ws-message-format"
              label={caption("消息格式")}
              value={binary() ? "Binary" : message().format}
              options={options([...websocketFormats])}
              change={(format) => changeMessage({
                format: format !== "Binary" ? format : binary() ? message().format : "Base64",
              })}
              disabled={tab.pending()}
              style={{ ...fieldStyle(), width: 104 }}
            />
            <If when={binary()}>
              {() => (
                <MenuChoice
                  id="ws-message-encoding"
                  label={caption("二进制编码")}
                  value={message().format}
                  options={websocketEncodings}
                  change={(format) => changeMessage({ format })}
                  disabled={tab.pending()}
                  style={{ ...fieldStyle(), width: 138 }}
                />
              )}
            </If>
            <View style={{ flex: 1 }} />
            <Button
              id="protocol-send"
              label={caption("发送")}
              outline
              onPress={p.send}
              disabled={!connected() || tab.pending()}
              style={{ height: 36, paddingHorizontal: 14 }}
            />
          </View>
        </View>
      </View>
    );
  }
  function requestPanel() {
    if (panel() === "message") return messagePanel();
    if (panel() === "settings") return (
      <View testID="ws-settings" style={{ gap: 10 }}>
        <ServerVerification id="ws-verify" />
        <Each of={connectionFields.slice()} key={(entry) => entry[0]}>
          {(entry) => (
            <ConnectionOption name={entry()[3]} hint={entry()[2]}>
              <Field id={"ws-" + entry()[0]} label={caption(entry()[1])}
                value={fields()[entry()[0]]} placeholder={entry()[2]}
                change={(value) => change(entry()[0], value)}
                disabled={locked() || (entry()[0] === "interval" && fields().retries === "0")}
                style={fieldStyle()} />
            </ConnectionOption>
          )}
        </Each>
        <View style={{ ...row, flexWrap: "wrap", alignItems: "flex-end", gap: 14 }}>
          <View style={{ flexGrow: 1, flexBasis: 176, minWidth: 135, gap: 5 }}>
            <Label wrap color={colors().muted}>{caption(fieldLabels.subprotocols[0])}</Label>
            <Field
              id="ws-subprotocols"
              label={caption(fieldLabels.subprotocols[0])}
              placeholder={fieldLabels.subprotocols[1]}
              value={fields().subprotocols}
              change={(value) => change("subprotocols", value)}
              disabled={locked()}
              style={{ ...fieldStyle(), fontFamily: codeFontFamily }}
            />
          </View>

        </View>
        <Label color={colors().muted} size={12} wrap>
          {caption("重连尝试设为 0 时关闭自动重连。WSS 始终验证服务器证书。")}
        </Label>
      </View>
    );
    const key = panel() as "headers" | "cookies" | "query";
    const [label, placeholder] = fieldLabels[key];
    return (
      <WireParameters w={w} tab={tab} kind={key} id={"ws-" + key}
        label={caption(label)} placeholder={placeholder} value={fields()[key]}
        change={(value) => change(key, value)} disabled={locked()} />
    );
  }
  const empty = (message = "暂无数据") => (
    <EmptyState
      compact
      icon="protocol-ws"
      iconSize={24}
      title={message}
      titleColor={colors().muted}
      style={{ minHeight: 135, paddingVertical: 9 }}
    />
  );
  function responsePanel() {
    if (response() === "actual")
      return (
        <If when={state.actual()} else={empty()}>
          {(actual) => (
            <Scroll style={{ maxHeight: 290, padding: 9 }}>
              <CodePreview
                id="ws-actual"
                label="实际请求"
                language="json"
                value={JSON.stringify(actual(), null, 2)}
              />
            </Scroll>
          )}
        </If>
      );
    if (response() === "headers" || response() === "cookies") {
      const entries = () =>
        ((result()?.responseHeaders || []) as [string, string][]).filter(
          ([key]) =>
            response() === "headers" || key.toLowerCase() === "set-cookie",
        );
      return (
        <If when={entries().length} else={empty()}>
          {() => (
            <Scroll style={{ maxHeight: 290 }}>
              <Each of={entries()}>
                {(entry) => (
                  <View
                    style={{
                      ...row,
                      gap: 8,
                      padding: 8,
                      borderBottomWidth: 1,
                      borderColor: colors().line,
                    }}
                  >
                    <Label color={colors().muted} wrap style={{ width: 94 }}>
                      {entry()[0]}
                    </Label>
                    <Label
                      wrap
                      style={{ flex: 1, minWidth: 0, userSelect: "text" }}
                    >
                      {entry()[1]}
                    </Label>
                  </View>
                )}
              </Each>
            </Scroll>
          )}
        </If>
      );
    }
    return (
      <If
        when={events().length}
        else={empty(
          result()?.error ||
            (connected() ? "等待服务端响应" : "输入地址并发送请求后查看响应"),
        )}
      >
        {() => (
          <View>
            <View
              style={{
                ...row,
                flexWrap: "wrap",
                gap: 8,
                padding: 8,
                borderBottomWidth: 1,
                borderColor: colors().line,
              }}
            >
              <Field
                id="ws-event-search"
                label={caption("搜索消息")}
                placeholder={caption("搜索消息")}
                value={messageSearch()}
                change={messageSearch.set}
                style={{ flexGrow: 1, minWidth: 126, maxWidth: 272 }}
              />
              <ListFilters id="ws-event-direction" state={filters} count={visibleEvents().length} />
              <Label size={11} color={colors().muted} style={{ marginLeft: "auto" }}>
                {visibleEvents().length} / {events().length}
              </Label>
            </View>
            <If when={visibleEvents().length} else={empty("没有匹配的消息")}>
              {() => (
                <List
                  testID="websocket-events"
                  each={visibleEvents()}
                  keyExtractor={(event) => event.id || event.direction + event.data}
                  style={{ height: Math.min(visibleEvents().length * 55, 290) }}
                >
                  {(event) => (
                    <View
                      style={{
                        gap: 4,
                        padding: 7,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                        minHeight: 47,
                      }}
                    >
                      <View style={{ ...row, gap: 8 }}>
                        <Label
                          bold
                          size={11}
                          color={
                            event().direction === "error"
                              ? colors().red
                              : colors().blue
                          }
                        >
                          {caption(wireEventName(event()))}
                        </Label>
                        <If when={event().encoding === "base64"}>
                          {() => (
                            <Label size={11} color={colors().muted}>
                              Base64
                            </Label>
                          )}
                        </If>
                        <Label color={colors().muted} size={11} tabular>
                          {formatProtocolEventTime(event().at)}
                        </Label>
                      </View>
                      <CodePreview
                        label="消息正文"
                        value={event().data}
                      />
                    </View>
                  )}
                </List>
              )}
            </If>
          </View>
        )}
      </If>
    );
  }
  return (
    <Scroll
      testID="websocket-workspace"
      style={{
        flex: 1,
        minHeight: 0,
        padding: 16,
        backgroundColor: colors().bg,
      }}
    >
      <View style={{ gap: 12, minWidth: 0 }}>
        <WireHeading w={w} tab={tab} save={p.save} prefix="ws" width={p.width} disabled={tab.pending()}
          editName={(name) => edit({ name })} duplicate={p.duplicate} />
        <View style={{ ...row, gap: 7, flexWrap: "wrap" }}>
          <SocketTransportChoice disabled={locked()} change={p.switchSocket} />
          <Field
            id="protocol-url"
            label="URL"
            value={def().url || ""}
            placeholder="ws:// 或 wss://"
            revealStart
            change={(url) => edit({ url })}
            disabled={locked() || design.mode() === "preview"}
            bind={(field) => {
              if (!field || !tab.focusURL) return;
              tab.focusURL = false;
              requestAnimationFrame(() => {
                if (p.current()) field.focus();
              });
            }}
            style={{ ...fieldStyle(), flexGrow: 1, flexBasis: 134, minWidth: 125 }}
          />
          <View style={{ ...row, gap: 7, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <If when={design.mode() === "debug"}>{() => (
          <Button
            id="protocol-connect"
            label={caption(state.retrying() ? "取消重连" : tab.session() ? "断开连接" : "连接")}
            primary
            gradient
            disabled={tab.pending()}
            onPress={p.connect}
            style={{ height: 36 }}
          />
            )}</If>
            <WireActions w={w} tab={tab} id="ws-save" disabled={tab.pending()} save={() => w.act(p.save)} />
          </View>
        </View>
        <If when={design.mode() === "preview"}>
          {() => <WirePreview w={w} tab={tab} />}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireMetadata w={w} tab={tab} width={p.width} disabled={tab.pending()} />}
        </If>
        <If when={design.mode() !== "preview"}>{() => (
        <View style={{ gap: 9, minHeight: 200 }}>
          <WirePanelTabs
            id="ws-panel"
            label="请求参数"
            items={design.mode() === "design" ? requestPanels.filter(([key]) => !["message", "cookies"].includes(key)) : requestPanels}
            active={panel()}
            choose={(key) => design.mode() === "design" ? design.panel.set(key) : state.panel.set(key)}
            style={{ borderBottomWidth: 1, borderColor: colors().line }}
          />
          <Each of={[panel()]} key={(key) => key}>
            {() => requestPanel()}
          </Each>
        </View>
        )}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireExamples w={w} tab={tab} disabled={tab.pending()} />}
        </If>
        <If when={design.mode() === "debug"}>{() => (
        <View
          style={{
            borderWidth: 1,
            borderRadius: cornerRadius,
            borderColor: colors().line,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              ...row,
              flexWrap: compact() ? "wrap" : "nowrap",
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <WirePanelTabs
              id="ws-response"
              label="响应视图"
              items={responsePanels}
              active={response()}
              choose={response.set}
              inset={4}
              style={{
                flex: compact() ? undefined : 1,
                width: compact() ? "100%" : undefined,
              }}
            />
            <View
              accessibilityLiveRegion="polite"
              style={{ ...row, minHeight: 30, paddingHorizontal: 9 }}
            >
              <Label
                id="ws-state"
                color={
                  result()?.error
                    ? colors().red
                    : state.refreshError()
                      ? colors().amber
                      : connected()
                        ? colors().green
                        : colors().muted
                }
                size={12}
              >
                {caption(status())}
              </Label>
            </View>
          </View>
          <If when={state.refreshError()}>
            {(message) => (
              <View
                accessibilityLiveRegion="polite"
                style={{ paddingHorizontal: 9, paddingTop: 7 }}
              >
                <Label wrap color={colors().amber}>
                  {message()}
                </Label>
              </View>
            )}
          </If>
          <Each of={[response()]} key={(key) => key}>
            {() => responsePanel()}
          </Each>
        </View>
        )}
        </If>
      </View>
    </Scroll>
  );
}
