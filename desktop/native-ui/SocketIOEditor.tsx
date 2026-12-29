import { ConnectionOption, ServerVerification } from "./WireSettings";
import { WireParameters } from "./WireParameters";
import { WireHeading, WireActions, WireMetadata, WirePreview } from "./WireDesign";
import { WireExamples } from "./WireExamples";
import { createListFilters, ListFilters } from "./ListFilters";
import { codeFontFamily } from "./typography";
import { CodeField, CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, cleanup, computed, effect, signal } from "nsh";
import {
  Button,
  Choice,
  Field,
  Label,
  caption,
  colors,
  options,
  row,
} from "./controls";
import { SocketTransportChoice, WirePanelTabs } from "./WirePanelTabs";
import { SocketIOListeners } from "./SocketIOListeners";
import { SocketIOMessages } from "./SocketIOMessages";
import { socketIOMessageArguments } from "../../src/shared/socketio-payload.js";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";
import type { ListenerRow } from "./socketio";

import { formatProtocolEventTime } from "../../src/shared/protocol-tab-model.js";
const sections = ["发送消息", "事件", "请求头", "请求参数", "Cookie", "设置"];
const socketState: Record<string, string> = {
  connecting: "正在连接",
  open: "已连接",
  closed: "已断开",
  error: "连接失败",
};
const eventDirection: Record<string, string> = {
  sent: "已发送",
  received: "已接收",
  acknowledged: "Ack",
  "ack-sent": "已发送 Ack",
  "ack-timeout": "Ack 超时",
  disconnected: "已断开",
};
const ackDirections = new Set(["acknowledged", "ack-sent", "ack-timeout"]);
const eventPayload = (event: RecordData) => event.args ?? event.data ?? "";
const credentials = {
  auth: "认证参数",
  ca: "CA 证书",
  cert: "客户端证书",
  key: "客户端私钥",
} as const;

export function SocketIOEditor(p: {
  switchSocket: () => void;
  w: Workspace;
  tab: Wire;
  duplicate: () => void;
  width: number;
  register: (a: { save: () => void; connect: () => void }) => void;
  save: () => Promise<void>;
}) {
  const { w, tab } = p;
  const design = tab.design;
  const
    socket = tab.socket!,
    s = socket.snapshot,
    section = () => design.mode() === "design" ? design.panel() : socket.panel();
  const session = () => s().session,
    events = (): RecordData[] => session()?.events || [];
  const search = signal(""), selectedMessage = signal("");
  const filters = createListFilters([
    {
      key: "direction", label: "消息方向",
      options: [["sent", "已发送"], ["received", "已接收"], ["ack", "Ack"]],
      value: (event) => ackDirections.has(event.direction) ? "ack" : event.direction,
    },
    { key: "event", label: "事件名" },
  ], events);
  const filteredEvents = computed(() => {
    const query = search().trim().toLowerCase();
    return events().filter((event) => filters.matches(event) && (!query || [event.event, JSON.stringify(eventPayload(event))]
      .join(" ").toLowerCase().includes(query)));
  });
  const selectedEvent = () => filteredEvents().find((entry) => entry.id === selectedMessage());
  const locked = () => !socket.ready() || tab.pending();
  const online = () => ["connecting", "open"].includes(session()?.state);
  const unrecorded = () => session() && !online() && socket.needsClosure();
  const blocked = () =>
    s().uncertainStart ||
    s().uncertainSessions.includes(session()?.id) ||
    s().stopProblems.length > 0;
  const message = () => socket.messages()[socket.active()];
  const canSend = () =>
    !locked() &&
    session()?.state === "open" &&
    !blocked() &&
    !!message().body.trim();
  const recovery = signal(false),
    error = signal("");
  const toolbar = { ...row, flexWrap: "wrap", gap: 8 } as const;
  const mono = { fontFamily: codeFontFamily, userSelect: "text" } as const;
  let mounted = true,
    timer: ReturnType<typeof setTimeout> | undefined,
    reading: Promise<unknown> | undefined;
  const controller = socket.bind(w, () => mounted, tab.pending.set);
  async function tick() {
    if (!mounted) return;
    if (
      !tab.pending() &&
      online() &&
      !s().uncertainStart &&
      !s().stopProblems.length
    ) {
      reading = controller.poll({ background: true });
      try {
        await reading;
      } catch (e) {
        if (mounted) error.set((e as Error).message);
      } finally {
        reading = undefined;
      }
    }
    if (mounted) timer = setTimeout(() => void tick(), 700);
  }
  let urlField: any;
  void socket.initialize(w).then(() => {
    if (mounted && tab.focusURL && urlField) {
      tab.focusURL = false;
      urlField.focus();
    }
    if (mounted) void tick();
  });
  cleanup(() => {
    mounted = false;
    if (timer) clearTimeout(timer);
    socket.leave();
  });
  function act(fn: () => unknown) {
    w.act(async () => {
      try {
        error.set("");
        if (reading) await reading;
        if (mounted) await fn();
      } catch (e) {
        if (mounted) error.set((e as Error).message);
      }
    });
  }
  effect(() => {
    const id = tab.inspectSession();
    if (!id || locked()) return;
    tab.inspectSession.set("");
    recovery.set(true);
    act(async () => {
      if (session()?.id !== id) {
        if (online() || s().uncertainStart || s().stopProblems.length)
          throw Error("请先核对当前定义中的原会话");
        await controller.list();
        if (!mounted) return;
        const match = s().sessions.find((entry: RecordData) => entry.id === id && entry.definition?.id === tab.id);
        if (!match) throw Error("会话已变化，请刷新后重新选择");
        controller.chooseSession(id);
      }
      await controller.poll();
    });
  });
  function edit(field: string, v: string | number | boolean) {
    try {
      controller.edit(field, v);
      error.set("");
      if (["name", "url", "path", "version", "transport"].includes(field)) {
        tab.def.set({
          ...tab.def(),
          [field]: field === "version" ? Number(v) : v,
        });
        tab.dirty.set(true);
      } else if (field === "event" || field === "expectAck")
        tab.dirty.set(true);
      socket.publish();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  function changeListeners(rows: ListenerRow[], all: boolean, apply = false) {
    try {
      controller.editListeners(rows, all);
      socket.publish();
      tab.def.set({ ...tab.def(), events: JSON.parse(s().eventsText) });
      tab.dirty.set(true);
      if (apply && online()) act(controller.applyListeners);
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  const canStop = () =>
    !!session() &&
    !s().stopPending &&
    (!s().pending ||
      ["background-refresh", "send", "ack"].includes(s().pending.kind));
  const primary = () => {
    if (s().uncertainStart) act(controller.poll);
    else if (online() || unrecorded()) {
      if (canStop())
        act(async () => {
          if (session()?.definition?.id !== tab.id) await controller.poll();
          if (!s().uncertainStart) await controller.stop();
        });
    } else if (!locked())
      act(async () => {
        socket.timeoutMs();
        await controller.connect();
        if (mounted && online() && !s().uncertainStart)
          await controller.poll({ background: true });
      });
  };
  const save = () => {
    if (!locked()) act(p.save);
  };
  p.register({ save, connect: primary });
  const send = () => {
    if (canSend())
      act(async () => {
        if (!Number.isSafeInteger(session()?.ownerSequence))
          await controller.poll();
        const draft = message();
        controller.edit(
          "args",
          JSON.stringify(socketIOMessageArguments(draft.format, draft.body)),
        );
        await controller.send();
      });
  };
  function cookie() {
    try {
      return String(JSON.parse(s().headers).cookie || "");
    } catch {
      return "";
    }
  }
  function setCookie(v: string) {
    try {
      const headers = JSON.parse(s().headers);
      if (!headers || typeof headers !== "object" || Array.isArray(headers))
        throw Error("请求头须为 JSON 对象");
      if (v) headers.cookie = v;
      else delete headers.cookie;
      edit("headers", JSON.stringify(headers, null, 2));
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  const incoming = () =>
    events().filter(
      (e) =>
        e.direction === "received" &&
        e.ackId &&
        !events().some(
          (other) => other.direction === "ack-sent" && other.ackId === e.ackId,
        ) &&
        !s().incomingAckReceipts.some(
          (r: RecordData) =>
            r.sessionId === session()?.id && r.ackId === e.ackId,
        ),
    );
  const details = () => {
    if (socket.response() === "实际请求") return session()?.definition;
    const event = selectedEvent();
    return event ? eventPayload(event) : s().result;
  };
  const hasDetails = () => details() !== undefined && details() !== null;
  const emptyMessage = () => {
    if (!session() || socket.response() === "实际请求") return "输入地址并连接后查看响应";
    if (session()?.state === "connecting") return "正在连接";
    return online() ? "等待 Socket.IO 消息" : "会话中暂无消息";
  };
  function tabs(
    values: string[],
    selected: () => string,
    select: (v: string) => void,
    header = false,
  ) {
    return (
      <WirePanelTabs
        id={header ? "socketio-response" : "socketio-section"}
        label={header ? "响应视图" : "请求参数"}
        items={values.map((v) => [v, v] as [string, string])}
        active={selected()}
        choose={select}
        inset={header ? 12 : 0}
        borderBottom
      />
    );
  }
  return (
    <Scroll
      testID="socketio-workbench"
      style={{ flex: 1, minHeight: 0, backgroundColor: colors().bg }}
    >
      <View style={{ padding: 16, gap: 12 }}>
        <WireHeading w={w} tab={tab} save={p.save} prefix="socketio" width={p.width} disabled={locked()}
          editName={(name) => edit("name", name)} duplicate={p.duplicate} />
        <View style={{ ...row, gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <SocketTransportChoice socketIO change={p.switchSocket}
            disabled={locked() || online() || !!unrecorded() || !!blocked()} />
          <View style={{ flexGrow: 1, flexBasis: 134, minWidth: 125, gap: 4 }}>
            <Field
              bind={(v) => {
                urlField = v;
              }}
              style={{ height: 36 }}
              id="protocol-url"
              label="连接地址"
              placeholder="输入 Socket.IO URL"
              value={tab.def().url || ""}
              change={(v) => edit("url", v)}
              disabled={locked() || design.mode() === "preview"}
            />
          </View>
          <View style={{ ...row, gap: 7, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <If when={design.mode() === "debug"}>{() => (
          <Button
            style={{ height: 36, paddingHorizontal: 12 }}
            id="protocol-connect"
            label={
              online()
                ? "断开连接"
                : unrecorded()
                  ? "保存停止记录"
                  : s().uncertainStart
                    ? "核对连接"
                    : "连接"
            }
            primary
            disabled={
              online() || unrecorded()
                ? !canStop()
                : locked() || (s().uncertainStart && !s().creationIntent)
            }
            onPress={primary}
          />
            )}</If>
            <WireActions w={w} tab={tab} id="socketio-save" disabled={locked()} save={save} />
          </View>
        </View>
        <If when={design.mode() === "preview"}>
          {() => <WirePreview w={w} tab={tab} />}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireMetadata w={w} tab={tab} width={p.width} disabled={locked()} />}
        </If>
        <If when={design.mode() !== "preview"}>{() => (
        <View style={{ minHeight: 182, gap: 15, paddingBottom: 8 }}>
          {tabs(design.mode() === "design" ? ["事件", "请求头", "请求参数", "设置"] : sections, section,
            (key) => design.mode() === "design" ? design.panel.set(key) : socket.panel.set(key))}
          <If when={section() === "发送消息"}>
            {() => (
              <SocketIOMessages
                width={p.width}
                tab={tab}
                w={w}
                locked={locked()}
                canSend={canSend()}
                send={send}
                edit={edit}
              />
            )}
          </If>
          <If when={section() === "事件"}>
            {() => (
              <SocketIOListeners
                width={p.width}
                rows={s().listenerRows}
                all={s().eventsText === "null"}
                live={
                  session()?.state === "open"
                    ? session()?.listeningEvents
                    : undefined
                }
                locked={locked()}
                change={changeListeners}
                apply={() => act(controller.applyListeners)}
              />
            )}
          </If>
          <Each of={["请求头", "请求参数", "Cookie"].includes(section()) ? [section()] : []} key={(v) => v}>
            {(item) => {
              const key = item() === "请求头" ? "headers" : item() === "请求参数" ? "query" : "cookies";
              const cookies = key === "cookies";
              return (
                <WireParameters w={w} tab={tab} id={"socketio-" + key} kind={key}
                  codec={cookies ? "cookie" : "json"} value={cookies ? cookie() : s()[key]}
                  label={cookies ? "Cookie 请求头" : item() + "（JSON 对象）"}
                  placeholder={cookies ? "name=value" : "{}"} disabled={locked()}
                  change={(v) => cookies ? setCookie(v) : edit(key, v)} />
              );
            }}
          </Each>
          <If when={section() === "设置"}>
            {() => (
              <View style={{ gap: 10 }}>
                <ServerVerification id="socketio-verify" />
                <ConnectionOption name="客户端版本" hint="本地客户端支持 v2 和 v4。">
                  <Choice id="socketio-version" label={caption("协议版本")}
                    value={String(tab.def().version ?? 4)}
                    options={[{ label: "v2", value: "2" }, { label: "v3", value: "3", disabled: true }, { label: "v4", value: "4" }]}
                    change={(v) => edit("version", v)} disabled={locked()} bordered />
                </ConnectionOption>
                <ConnectionOption name="握手路径" hint="Engine.IO">
                  <Field id="socketio-path" label="Engine.IO 路径" value={tab.def().path ?? "/socket.io/"}
                    change={(v) => edit("path", v)} disabled={locked()} />
                </ConnectionOption>
                <ConnectionOption name="连接超时设置" hint="50–30000 ms">
                  <Field id="socketio-timeout" label={caption("连接超时（毫秒）")}
                    value={socket.connectTimeout()} placeholder="5000"
                    change={(v) => { socket.connectTimeout.set(v); tab.dirty.set(true); }}
                    disabled={locked()} />
                </ConnectionOption>
                <View style={toolbar}>
                  <View style={{ gap: 4 }}>
                    <Label>传输</Label>
                    <Choice
                      label="传输"
                      value={tab.def().transport || "websocket"}
                      options={options(["websocket", "polling", "auto"])}
                      change={(v) => edit("transport", v)}
                      disabled={locked()}
                    />
                  </View>
                  <View style={{ gap: 4 }}>
                    <Label>Ack 超时（毫秒）</Label>
                    <Field
                      label="Ack 超时（毫秒）"
                      value={String(s().ackTimeoutMs)}
                      change={(v) => edit("ackTimeoutMs", v)}
                      disabled={locked()}
                      style={{ width: 94 }}
                    />
                  </View>
                </View>
                <Each of={Object.entries(credentials)}>
                  {(entry) => (
                    <View style={{ gap: 4 }}>
                      <Label>{entry()[1]}</Label>
                      <Field
                        label={entry()[1]}
                        value={s()[entry()[0]]}
                        change={(v) => edit(entry()[0], v)}
                        multiline
                        disabled={locked()}
                        secret={entry()[0] === "key"}
                        style={{ height: 58, ...mono }}
                      />
                    </View>
                  )}
                </Each>
              </View>
            )}
          </If>
        </View>
        )}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireExamples w={w} tab={tab} disabled={locked()} />}
        </If>
        <If when={design.mode() === "debug"}>{() => (
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            backgroundColor: colors().surface,
            borderRadius: cornerRadius,
            marginTop: 2,
            overflow: "hidden",
          }}
        >
          {tabs(
            ["实时响应", "实际请求"],
            socket.response,
            socket.response.set,
            true,
          )}
          <If when={session() || s().notice || s().refreshError || error()}>
            {() => (
              <View
                style={{
                  ...toolbar,
                  paddingVertical: 8,
                  paddingHorizontal: 14,
                }}
              >
                <If when={session()?.state}>
                  {() => (
                    <Label
                      id="socketio-connection-status"
                      size={12}
                      bold
                      color={
                        session()?.state === "open"
                          ? colors().green
                          : session()?.state === "error"
                            ? colors().red
                            : colors().muted
                      }
                    >
                      {caption(socketState[session()?.state] || session()?.state)}
                    </Label>
                  )}
                </If>
                <Label
                  wrap
                  style={{ flex: 1 }}
                  color={
                    error() || s().refreshError ? colors().red : colors().muted
                  }
                >
                  {error() || s().refreshError || s().notice}
                </Label>
              </View>
            )}
          </If>
          <If when={socket.response() === "实时响应" && events().length}>
            {() => (
              <>
                <View style={{ ...toolbar, paddingHorizontal: 14, paddingVertical: 6 }}>
                  <Field
                    id="socketio-event-search"
                    label={caption("搜索消息")}
                    placeholder={caption("搜索消息")}
                    value={search()}
                    maxLength={200}
                    change={search.set}
                    style={{ flexGrow: 1, minWidth: 120, maxWidth: 260 }}
                  />
                  <ListFilters id="socketio-event-direction" state={filters} count={filteredEvents().length} />
                  <Label size={11} tabular color={colors().muted} style={{ marginLeft: "auto" }}>
                    {filteredEvents().length} / {events().length}
                  </Label>
                </View>
                <If when={filteredEvents().length} else={
                  <Label wrap size={13} color={colors().muted} style={{ padding: 14 }}>
                    {caption("没有匹配的消息")}
                  </Label>
                }>
                  {() => (
                    <Scroll style={{ maxHeight: 235 }}>
                      <Each of={filteredEvents()} key={(entry) => entry.id}>
                        {(entry) => {
                          const kind = () => caption(eventDirection[entry().direction] || entry().direction);
                          const name = () => entry().event || "";
                          const picked = () => entry().id === selectedMessage();
                          return (
                            <Button
                              id={"socketio-event-" + entry().id}
                              title={[kind(), name()].filter(Boolean).join(" · ")}
                              selected={picked()}
                              pressed={picked()}
                              onPress={() => selectedMessage.set(picked() ? "" : entry().id)}
                              style={{
                                justifyContent: "flex-start",
                                gap: 8,
                                height: 36,
                                paddingHorizontal: 14,
                                borderRadius: 0,
                                borderTopWidth: 1,
                                borderColor: colors().line,
                              }}
                            >
                              <Label size={11} bold color={entry().direction === "received" ? colors().green : colors().blue}>
                                {kind()}
                              </Label>
                              <Label size={12} bold style={{ maxWidth: 130 }}>{name()}</Label>
                              <Label size={12} style={{ ...mono, flex: 1, minWidth: 0 }}>{JSON.stringify(eventPayload(entry()))}</Label>
                              <Label size={11} color={colors().muted}>{formatProtocolEventTime(entry().at)}</Label>
                            </Button>
                          );
                        }}
                      </Each>
                    </Scroll>
                  )}
                </If>
              </>
            )}
          </If>
          <If when={hasDetails()}>
            {() => (
              <View style={{ padding: 14, gap: 6, backgroundColor: colors().subtle }}>
                <If when={socket.response() === "实时响应"}>
                  {() => <Label size={12} bold>{caption(selectedEvent() ? "消息内容" : "操作回执")}</Label>}
                </If>
                <CodePreview
                  label="消息详情"
                  language="json"
                  value={JSON.stringify(details(), null, 2)}
                />
              </View>
            )}
          </If>
          <If
            when={
              !hasDetails() &&
              (socket.response() === "实际请求" || !events().length)
            }
          >
            {() => (
              <View
                style={{
                  height: 155,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Label wrap color={colors().muted}>{caption(emptyMessage())}</Label>
              </View>
            )}
          </If>
        </View>
        )}
        </If>
        <Button
          label="会话记录与入站确认"
          icon={recovery() ? "chevron-down" : "chevron-right"}
          style={{ alignSelf: "flex-start" }}
          onPress={() => recovery.set(!recovery())}
        />
        <If when={recovery()}>
          {() => (
            <View style={{ gap: 8 }}>
              <View style={toolbar}>
                <Button
                  label="列出已有会话"
                  outline
                  disabled={locked()}
                  onPress={() => act(controller.list)}
                />
                <Choice
                  customNames label="会话"
                  value={session()?.id || ""}
                  options={[
                    { value: "", label: "请选择" },
                    ...s().sessions.map((v: RecordData) => ({
                      value: v.id,
                      label: v.definition.name + " · " + v.state,
                    })),
                  ]}
                  disabled={locked() || (online() && !s().uncertainStart)}
                  change={(v) => {
                    if (v) act(() => controller.chooseSession(v));
                  }}
                />
                <Button
                  id="socketio-refresh"
                  label="刷新会话"
                  outline
                  disabled={locked() || (!session() && !s().creationIntent)}
                  onPress={() => act(controller.poll)}
                />
              </View>
              <Label>收到的事件</Label>
              <Choice
                customNames label="收到的事件"
                value={
                  incoming().some((e) => e.ackId === s().incomingAckId)
                    ? s().incomingAckId
                    : ""
                }
                options={[
                  { value: "", label: "请选择收到的事件" },
                  ...incoming().map((e) => ({
                    value: e.ackId,
                    label: e.event + " · " + e.ackId,
                  })),
                ]}
                disabled={locked() || !incoming().length}
                change={(v) => edit("incomingAckId", v)}
              />
              <Label>回应 JSON 参数数组</Label>
              <CodeField
                label="回应 JSON 参数数组"
                language="json"
                disabled={locked()}
                value={s().incomingAckArgs}
                change={(v) => edit("incomingAckArgs", v)}
                style={{ height: 65, ...mono }}
              />
              <Button
                id="socketio-ack"
                label="回应入站确认"
                outline
                disabled={
                  locked() ||
                  !!blocked() ||
                  !s().saved ||
                  session()?.state !== "open" ||
                  !incoming().some((e) => e.ackId === s().incomingAckId)
                }
                onPress={() => act(controller.acknowledge)}
                style={{ alignSelf: "flex-start" }}
              />
              <If when={s().lateResult}>
                {() => (
                  <CodePreview
                    label="迟到回执"
                    language="json"
                    value={JSON.stringify(s().lateResult, null, 2)}
                  />
                )}
              </If>
            </View>
          )}
        </If>
      </View>
    </Scroll>
  );
}
