import { DebugExamples } from "./requests/RequestExamples";
import { TCPBody } from "./TCPBody";
import { TCPProcessing } from "./TCPProcessing";
import { WireHeading, WireMetadata, WirePreview } from "./WireDesign";
import { wireDesignWorkspace, wireExampleWorkspace } from "./wire-design";
import { DesignResponses } from "./DesignResponses";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, cleanup, computed, signal } from "nsh";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import {
  Button,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import { EmptyState } from "./primitives";
import { TCPSettings } from "./TCPSettings";
import { WirePanelTabs } from "./WirePanelTabs";
import { WireResponseCode } from "./WireResponseCode";
import { tcpDefinition, tcpScripts } from "./tcp-workspace";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";

const requestPanels: [string, string][] = [
  ["message", "请求体"],
  ["after", "后执行操作"],
  ["settings", "设置"],
];
const responsePanels: [string, string][] = [
  ["result", "实时响应"],
  ["examples", "响应示例"],
  ["actual", "实际请求"],
  ["console", "控制台"],
];
export function TCPMethod(p: {
  width: number;
  w: Workspace;
  tab: Wire;
  register: (actions: { connect: () => void; save: () => void }) => void;
  openTCP: (id: string) => void;
  duplicate: () => void;
  save: () => Promise<void>;
}) {
  const { w, tab } = p;
  const design = tab.design;
  const state = tab.tcp!,
    def = tab.def,
    result = tab.output;
  const panel = () => design.mode() === "design" ? design.panel() : state.panel();
  const compact = () => p.width < 520;
  const busy = () => tab.pending() || w.lifecycle();
  const parent = () =>
    state.parent?.definition() ||
    w
      .project()
      ?.protocols?.find(
        (entry: RecordData) =>
          entry.id === state.parentId &&
          entry.type === "tcp" &&
          !entry.deletedAt,
      );
  const openExample = signal(-1);
  const responseBody = computed(() => {
    const data = result();
    if (typeof data?.processedBody === "string") return data.processedBody;
    const encoding = state.actual()?.receiveEncoding;
    if (typeof data?.base64 === "string") {
      if (encoding === "base64") return data.base64;
      if (encoding === "hex") {
        const raw = atob(data.base64);
        const hex = Array.from({ length: 256 }, (_, n) => n.toString(16).padStart(2, "0"));
        let text = "";
        for (let i = 0; i < raw.length; i++) text += hex[raw.charCodeAt(i)];
        return text;
      }
    }
    return String(data?.body ?? "");
  });
  const pretty = computed(() => ["hex", "base64"].includes(state.actual()?.receiveEncoding)
    ? null : prettyResponseJSON(responseBody()));


  function edit(patch: RecordData) {
    if (busy()) return;
    def.set({ ...def(), ...patch });
    tab.dirty.set(true);
  }
  function write(update: () => void) {
    if (busy()) return;
    update();
    tab.dirty.set(true);
  }
  async function send() {
    if (busy() || w.project()?.id !== tab.project) return;
    const {
      url,
      port,
      name,
      duration,
      completion,
      delimiterHex,
      frameBytes,
      receiveEncoding,
      templateMode,
      sendEmptyMessage,
    } = tcpDefinition(def(), state.timeout(), true);
    const request = {
      type: "tcp",
      host: url.replace(/^\[|\]$/g, ""),
      port,
      duration,
      completion,
      delimiterHex,
      frameBytes,
      receiveEncoding,
      templateMode,
      sendEmptyMessage,
      message: state.payload(),
      ...(state.activeProcessing() ? { tcpProcessing: state.activeProcessing() } : {}),
      ...(templateMode === "variables"
        ? { environmentId: w.environment() }
        : {}),
    };
    const protocolScripts = tcpScripts(state.before, state.after());
    const runId = crypto.randomUUID();
    tab.pending.set(true);
    state.run.set(runId);
    state.actual.set(request);
    state.response.set("result");
    state.elapsed.set(undefined);
    result.set(null);
    const started = Date.now();
    try {
      const receipt = await w.api(
        "/projects/" + encodeURIComponent(tab.project) + "/protocol",
        "POST",
        { ...request, name, runId, protocolScripts },
        undefined,
        undefined,
        runId,
      );
      if (
        receipt?.runId !== runId ||
        typeof receipt.recordSaved !== "boolean" ||
        (receipt.recordSaved &&
          (typeof receipt.recordId !== "string" || !receipt.recordId))
      )
        throw Error("TCP 执行回执不匹配");
      result.set(receipt);
    } catch (error) {
      result.set({ error: (error as Error).message });
    } finally {
      state.elapsed.set(Date.now() - started);
      state.run.set("");
      state.stopping.set(false);
      tab.pending.set(false);
    }
  }
  async function cancel() {
    const id = state.run();
    if (!id || state.stopping()) return;
    state.stopping.set(true);
    try {
      const receipt = await w.api("/cancel", "POST", { id });
      if (!receipt?.ok) throw Error("取消回执不匹配");
    } catch (error) {
      if (state.run() === id) state.stopping.set(false);
      throw error;
    }
  }
  const connect = () => w.act(send);
  const save = () => w.act(p.save);
  p.register({ connect, save });

  const status = () => {
    if (state.stopping()) return "正在取消";
    if (state.run()) return "等待响应";
    if (result()?.error === "TCP 请求已取消") return "已取消";
    if (result()?.error) return "请求失败";
    if (result()?.timedOut) return "已超时";
    if (result()?.partial) return "响应未收全";
    return result() ? "已结束" : "";
  };
  const control = () => ({
    height: 36,
    borderWidth: 1,
    borderColor: colors().line,
  });
  const divider = () => ({ borderBottomWidth: 1, borderColor: colors().line });
  const box = () => ({
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: cornerRadius,
    backgroundColor: colors().surface,
    overflow: "hidden" as const,
  });
  function empty(label: string, icon = "protocol-tcp") {
    return (
      <EmptyState
        compact
        icon={icon}
        iconSize={24}
        title={label}
        titleColor={colors().muted}
        style={{ minHeight: 170, paddingVertical: 12 }}
      />
    );
  }
  function capture() {
    const source = responseBody();
    if (!source || busy()) return;
    if (
      state.examples().length >= 10 ||
      new TextEncoder().encode(source).length > 65536
    )
      throw Error("最多保存 10 个、每个不超过 64 KiB 的响应示例");
    openExample.set(state.examples().length);
    write(() => state.examples.set([...state.examples(), source]));
  }
  function responseView() {
    switch (state.response()) {
      case "examples":
        return (
          <View style={{ padding: 10, gap: 7 }}>
            <View style={{ height: 310, minWidth: 0 }}>
              <DebugExamples w={wireExampleWorkspace(w, tab)} availableHeight={290}
                responseBody={responseBody} />
            </View>
            <Button
              id="tcp-example-save"
              label={caption("保存为响应示例")}
              outline
              disabled={busy() || !responseBody()}
              onPress={() => w.act(capture)}
              style={{ alignSelf: "flex-start" }}
            />
            <Each
              of={state.examples().map((_, index) => index)}
              key={(index) => index}
            >
              {(index) => (
                <View style={{ gap: 5 }}>
                  <View style={{ ...row, gap: 6 }}>
                    <Button
                      label={caption("示例") + " " + (index() + 1)}
                      expanded={openExample() === index()}
                      onPress={() =>
                        openExample.set(
                          openExample() === index() ? -1 : index(),
                        )
                      }
                    />
                    <Button
                      title={caption("移除此示例")}
                      icon="close"
                      disabled={busy()}
                      onPress={() =>
                        write(() => {
                          state.examples.set(
                            state
                              .examples()
                              .filter((_, offset) => offset !== index()),
                          );
                          openExample.set(-1);
                        })
                      }
                    />
                  </View>
                  <If when={openExample() === index()}>
                    {() => (
                      <WireResponseCode
                        id={"tcp-example-content-" + index()}
                        label="响应示例"
                        text={state.examples()[index()]}
                        height={125}
                      />
                    )}
                  </If>
                </View>
              )}
            </Each>
          </View>
        );
      case "actual":
        return (
          <If when={state.actual()} else={empty("暂无数据")}>
            {(actual) => (
              <WireResponseCode
                id="tcp-actual"
                label="实际请求"
                text={JSON.stringify(actual(), null, 2)}
                json
              />
            )}
          </If>
        );
      case "console": {
        const logs = () =>
          [
            result()?.error,
            result()?.decodeError,
            ...(result()?.scriptLogs || []).map((entry: unknown) =>
              typeof entry === "string" ? entry : JSON.stringify(entry),
            ),
          ]
            .filter(Boolean)
            .join("\n");
        return (
          <If when={logs()} else={empty("暂无数据")}>
            {(text) => (
              <WireResponseCode id="tcp-console" label="控制台" text={text()} />
            )}
          </If>
        );
      }
      default:
        return (
          <If
            when={result()?.body !== undefined}
            else={empty(
              result()?.error ||
                (state.run()
                  ? "等待服务端响应"
                  : "输入地址并发送请求后查看响应"),
            )}
          >
            {() => (
              <View>
                <If when={result()?.framing || result()?.decodeError}>
                  {() => (
                    <View
                      style={{
                        ...row,
                        ...divider(),
                        flexWrap: "wrap",
                        gap: 7,
                        padding: 8,
                      }}
                    >
                      <If when={result()?.framing}>
                        {(framing) => (
                          <Label
                            id="tcp-framing"
                            color={
                              framing().matched
                                ? colors().green
                                : colors().amber
                            }
                            size={12}
                          >
                              {caption(state.actual()?.frameBytes
                                ? framing().matched ? "已收满指定长度" : "未收满指定长度"
                                : framing().matched ? "已匹配分隔符" : "尚未匹配分隔符")}
                            {framing().trailingSize
                              ? " · " +
                                framing().trailingSize +
                                " B " +
                                caption("尾随数据")
                              : ""}
                          </Label>
                        )}
                      </If>
                      <If when={result()?.decodeError}>
                        {(error) => (
                          <Label color={colors().amber} wrap>
                            {error()}
                          </Label>
                        )}
                      </If>
                    </View>
                  )}
                </If>
                <WireResponseCode
                  id="tcp-result-body"
                  label="响应正文"
                  text={pretty() ?? responseBody()}
                  json={pretty() !== null}
                  copyable
                />
                <If when={result()?.decoded}>
                  {(decoded) => (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderColor: colors().line,
                      }}
                    >
                      <WireResponseCode
                        id="tcp-decoded"
                        label="解码结果"
                        title="解码结果"
                        text={JSON.stringify(decoded(), null, 2)}
                        json
                        copyable
                        height={162}
                      />
                    </View>
                  )}
                </If>
              </View>
            )}
          </If>
        );
    }
  }

  return (
    <Scroll
      testID="tcp-method-scroll"
      style={{
        flex: 1,
        minHeight: 0,
        padding: 16,
        backgroundColor: colors().bg,
      }}
    >
      <View style={{ gap: 10, minWidth: 0 }}>
        <WireHeading w={w} tab={tab} save={p.save} prefix="tcp" width={p.width - 32} disabled={busy()}
          editName={(name) => edit({ name })} duplicate={p.duplicate} />
        <View style={{ ...row, gap: 7, minWidth: 0, flexWrap: "wrap" }}>
          <Field
            id="protocol-url"
            label={caption("连接地址")}
            placeholder="127.0.0.1"
            value={String(def().url || "")}
            change={(url) => edit({ url })}
            disabled={busy() || design.mode() === "preview"}
            style={{ ...control(), flexGrow: 1, flexBasis: 128, minWidth: 105 }}
          />
          <Field
            label={caption("端口")}
            placeholder="9001"
            value={def().port ? String(def().port) : ""}
            change={(port) => edit({ port })}
            disabled={busy() || design.mode() === "preview"}
            style={{ ...control(), width: compact() ? 56 : 82 }}
          />
          <View style={{ ...row, gap: 7, flexWrap: "wrap" }}>
            <If when={design.mode() === "debug"} else={
              <Button id="wire-preview" outline label={caption(design.mode() === "design" ? "预览" : "编辑")}
                onPress={() => design.mode.set(design.mode() === "preview" ? "design" : "preview")} />
            }>{() => (
          <Button
            id="tcp-send"
            primary
            gradient
            label={caption("发送")}
            disabled={busy()}
            onPress={connect}
            style={{ height: 36, paddingHorizontal: 12 }}
          />
            )}</If>
            <Button id="protocol-save" label={caption("保存")} primary={design.mode() !== "debug"}
              outline={design.mode() === "debug"} disabled={busy()} onPress={save} style={{ height: 36 }} />
          </View>
        </View>
        <If when={(state.parentId && parent()) || state.run()}>
          {() => (
            <View style={{ ...row, gap: 7, flexWrap: "wrap", minWidth: 0 }}>
              <If when={state.parentId && parent()}>
                {(client) => (
                  <View style={{ ...row, gap: 7, minWidth: 0, flexShrink: 1 }}>
                    <Label color={colors().muted}>
                      {caption("上级客户端")}
                    </Label>
                    <Button
                      id="tcp-parent"
                      label={client().name}
                      outline
                      disabled={busy()}
                      onPress={() => p.openTCP(state.parentId)}
                      style={{ maxWidth: compact() ? 112 : 265, flexShrink: 1 }}
                    />
                  </View>
                )}
              </If>
              <If when={state.run()}>
                {() => (
                  <Button
                    id="tcp-cancel"
                    label={caption("取消")}
                    outline
                    disabled={state.stopping()}
                    onPress={() => w.act(cancel)}
                  />
                )}
              </If>
            </View>
          )}
        </If>
        <If when={design.mode() === "preview"}>
          {() => <WirePreview w={w} tab={tab} />}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireMetadata w={w} tab={tab} width={p.width - 32} disabled={busy()} />}
        </If>
        <If when={design.mode() !== "preview"}>{() => (
        <View style={box()}>
          <WirePanelTabs
            id="tcp-panel"
            label="请求参数"
            items={design.mode() === "design" ? requestPanels.filter(([key]) => key !== "after") : requestPanels}
            active={panel()}
            choose={(key) => design.mode() === "design" ? design.panel.set(key) : state.panel.set(key)}
            inset={4}
            style={divider()}
          />
          <View style={{ padding: 9, gap: 8 }}>
            <If when={panel() === "settings"}>
              {() => (
                <View style={{ gap: 14 }}>
                <TCPProcessing tab={tab} disabled={busy()} />
                <TCPSettings
                  w={w}
                  tab={tab}
                  methods={[]}
                  edit={edit}
                  open={p.openTCP}
                />
                </View>
              )}
            </If>
            <If when={panel() === "after"}>
              {() => (
                <CodeField
                  id="tcp-after"
                  label={caption("后置脚本（JavaScript）")}
                  language="javascript"
                    placeholder="console.log(wire.result);"
                  disabled={busy()}
                  value={state.after()}
                  change={(text) => write(() => state.after.set(text))}
                  style={{ ...control(), height: 125, }}
                />
              )}
            </If>
            <If when={panel() === "message"}>
              {() => <TCPBody tab={tab} w={w} disabled={busy()} width={p.width} />}
            </If>
          </View>
        </View>
        )}</If>
        <If when={design.mode() === "design"}>
          {() => <DesignResponses title="响应报文" w={wireDesignWorkspace(w, tab)} />}
        </If>
        <If when={design.mode() === "debug"}>{() => (
        <View testID="tcp-response" style={box()}>
          <View
            style={{
              ...divider(),
              ...row,
              flexWrap: compact() ? "wrap" : "nowrap",
              minWidth: 0,
            }}
          >
            <WirePanelTabs
              id="tcp-response"
              label="响应视图"
              items={responsePanels}
              active={state.response()}
              choose={state.response.set}
              inset={4}
              style={compact() ? { width: "100%" } : { flex: 1 }}
            />
            <If when={status()}>
              {(label) => (
                <View
                  accessibilityLiveRegion="polite"
                  style={{
                    ...row,
                    flexWrap: "wrap",
                    gap: 7,
                    minHeight: 29,
                    paddingHorizontal: 8,
                  }}
                >
                  <Label
                    id="tcp-status"
                    bold
                    size={12}
                    color={
                      result()?.error
                        ? colors().red
                        : result()?.partial
                          ? colors().amber
                          : colors().blue
                    }
                  >
                    {caption(label())}
                  </Label>
                  <Label size={11} color={colors().muted}>
                    {[
                      state.elapsed() === undefined
                        ? ""
                        : state.elapsed() + " ms",
                      typeof result()?.size === "number"
                        ? result()?.size + " B"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Label>
                </View>
              )}
            </If>
          </View>
          <If when={result()?.processingError}>
            {(error) => <Label color={colors().amber} wrap style={{ padding: 8 }}>{error()}</Label>}
          </If>
          <If when={result()?.persistenceError}>
            {(error) => (
              <Label color={colors().amber} wrap style={{ padding: 8 }}>
                {error()}
              </Label>
            )}
          </If>
          <Each of={[state.response()]} key={(key) => key}>
            {responseView}
          </Each>
        </View>
        )}</If>
      </View>
    </Scroll>
  );
}
