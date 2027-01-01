import { tcpProcessingOptions } from "../../src/shared/tcp-method-options.js";
import { exampleEditorBody } from "../../src/shared/response-example-json.js";
import { DraftSharePrompt } from "./DraftSharePrompt";
import { View, cleanup, computed, signal } from "nsh";
import { Button, Choice, Field, Label, caption, colors, points, row } from "./controls";
import { DesignMetadata } from "./DesignMetadata";
import { CodePreview } from "./CodeEditor";
import { MarkdownPreviewPane, createMarkdownSync } from "./MarkdownEditor";
import { InterfaceStatusMenu } from "./InterfaceStatusMenu";
import { RequestTags } from "./requests/RequestTags";
import { CodePanel, RequestPanels, DescriptionPanel } from "./requests/RequestPanels";
import { SegmentedTabs } from "./SegmentedTabs";
import { WireVersions } from "./WireVersions";
import { RequestSplitButton } from "./HTTPRequestParts";
import { requestFolders, RequestSaveFolders } from "./requests/RequestSaveFolders";
import { openSavedShare } from "./share-data";
import { savedWire, sseCodeRequest, wireOrganization } from "./wire-design";
import type { RecordData, Workspace } from "./workspace";
import type { Wire } from "./Protocols";

type Context = { w: Workspace; tab: Wire; width: number; disabled: boolean };

function descriptionSource(p: Context) {
  return {
    id: p.tab.tabId,
    text: p.tab.design.description,
    set: (value: string) => {
      if (p.disabled) return;
      if (value.length > 65536) { p.w.say(caption("详细说明最多 65536 个字符")); return; }
      p.tab.design.description.set(value);
      p.tab.dirty.set(true);
    },
  };
}

function update(p: Context, patch: RecordData) {
  if (p.disabled) return;
  const { tab } = p;
  tab.design.organization.set({ ...tab.design.organization(), ...patch });
  tab.dirty.set(true);
}

const modes = [
  { key: "design", id: "wire-design", label: "设计" },
  { key: "debug", id: "wire-debug", label: "调试" },
];
const grpcModes = [
  { key: "debug", id: "grpc-preview", label: "预览" },
  { key: "design", id: "grpc-design", label: "设计" },
];

export function WireHeading(p: Context & {
  prefix: string;
  editName: (name: string) => void;
  duplicate: () => void;
  save: () => Promise<void>;
}) {
  const { tab, w } = p;
  const state = tab.design;
  const narrow = () => p.width < points(635);
  const tiny = () => p.width < points(310);
  const tool = () => tiny() ? { width: 28, height: 30, paddingHorizontal: 0 } : {};
  const modal = signal("");
  const close = () => modal.set("");
  const description = () => modal.set("description");
  let mounted = true;
  cleanup(() => { mounted = false; });
  const organization = () => wireOrganization(w, tab);
  return (
    <View style={{ ...row, gap: 7, flexWrap: "wrap", minWidth: 0 }}>
      <SegmentedTabs compact items={tab.stream ? grpcModes : modes} label="接口工作模式"
        selected={state.mode() === "preview" ? "design" : state.mode()}
        onSelect={state.mode.set} />
      <InterfaceStatusMenu w={w} compact={p.width < points(475)}
        value={organization().statusId} change={(statusId) => update(p, { statusId })}
        manage={() => modal.set("statuses")} />
      <Field id={p.prefix + "-name"} inline revealStart
        label={caption(tab.stream || tab.socket || tab.tcp ? "定义名称" : "名称")}
        value={tab.def().name || ""} maxLength={200}
        change={p.editName} disabled={p.disabled || state.mode() === "preview"}
        style={{ height: 32, fontSize: 16, fontWeight: "700", paddingHorizontal: 4,
          flexGrow: 1, flexBasis: 125, minWidth: 90, borderBottomColor: colors().line }} />
      <View style={{ ...row, flexGrow: narrow() ? 1 : 0, width: tiny() ? "100%" : undefined, maxWidth: "100%", gap: 4, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <If when={!tab.stream}>{() => <Button id="wire-description" style={tool()} title={caption("接口说明")} icon="request-desc" onPress={description} />}</If>
        <View>
          <Button
            id={tab.stream ? "protocol-share" : "wire-share"}
            style={tool()}
            icon="share"
            label={tiny() ? undefined : caption("分享")}
            title={caption("分享接口")}
            disabled={p.disabled}
            onPress={() => {
              if (savedWire(w, tab)) w.act(() => openSavedShare(w, tab.type, tab.id, () => mounted));
              else modal.set("share");
            }}
          />
          <DraftSharePrompt
            open={modal() === "share"}
            close={close}
            save={() => w.act(async () => {
              if (!mounted || p.disabled) return;
              await p.save();
              if (mounted && savedWire(w, tab))
                await openSavedShare(w, tab.type, tab.id, () => mounted);
            })}
          />
        </View>
        <If when={!tab.tcp && !tab.stream}>{() => <Button id="wire-versions" style={tool()} title={caption("版本管理")} icon="version-history"
          onPress={() => { modal.set("versions"); }} />}</If>
        <If when={!!tab.sse}>
          {() => <Button id="wire-code" style={tool()} title={caption("生成代码")} icon="generate-code"
            onPress={() => modal.set("code")} />}
        </If>
        <If when={!tab.stream}>{() => <Button id="wire-duplicate" style={tool()} title={caption("克隆")} icon="copy-request"
          disabled={p.disabled} onPress={p.duplicate} />}</If>
      </View>
      <If when={modal() === "description"}>
        {() => <DescriptionPanel w={w} source={descriptionSource(p)} close={close} />}
      </If>
      <If when={modal() === "statuses"}>
        {() => <RequestPanels panel="statuses" w={w} close={close} />}
      </If>
      <If when={modal() === "code"}>
        {() => <CodePanel w={w} request={() => sseCodeRequest(tab)} close={close} />}
      </If>
      <If when={modal() === "versions"}>
        {() => <WireVersions w={w} tab={tab} close={close} />}
      </If>
    </View>
  );
}

export function WireActions(p: { w: Workspace; tab: Wire; id: "ws-save" | "socketio-save" | "sse-save"; disabled: boolean; save: () => void }) {
  const state = p.tab.design;
  return (
    <View style={{ ...row, gap: 7, justifyContent: "flex-end" }}>
      <If when={state.mode() !== "debug"}>
        {() => <Button id="wire-preview" label={caption(state.mode() === "preview" ? "编辑" : "预览")}
          outline style={{ height: 36 }} onPress={() => state.mode.set(state.mode() === "preview" ? "design" : "preview")} />}
      </If>
      <RequestSplitButton id={p.id} label={caption("保存")} title="保存选项"
        primary={state.mode() !== "debug"} pending={p.tab.dirty()} width={points(91)} height={36}
        onPress={p.save} disabled={p.disabled} actions={[]}
        folderMenu={() => <RequestSaveFolders w={p.w} folder={wireOrganization(p.w, p.tab).folder || ""}
          save={(folder) => {
            if (p.disabled) return;
            state.organization.set({ ...state.organization(), folder });
            p.tab.dirty.set(true);
            p.save();
          }} />} />
    </View>
  );
}

export function WireMetadata(p: Context) {
  const { w, tab } = p;
  const state = tab.design;
  const organization = () => wireOrganization(w, tab);
  const columns = () => p.width >= points(510);
  const column = () => ({ flex: columns() ? 1 : undefined, gap: 6, minWidth: 0 });
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: columns() ? "row" : "column", gap: 12 }}>
        <View style={column()}>
          <Label color={colors().muted}>{caption("目录")}</Label>
          <Choice id="design-request-folder" label={caption("接口目录")} customNames
            value={organization().folder || ""} options={requestFolders(w.project() || {}, organization())}
            disabled={p.disabled || !!tab.tcp?.parentId} change={(folder) => update(p, { folder })}
            style={{ height: 32, borderWidth: 1, borderColor: colors().edge, backgroundColor: colors().bg }} />
        </View>
        <View style={column()}>
          <Label color={colors().muted}>{caption("标签")}</Label>
          <RequestTags w={w} value={organization().tags || []} change={(tags) => update(p, { tags })} />
        </View>
      </View>
      <If when={!tab.stream}>{() => <DesignMetadata w={w} source={descriptionSource(p)} />}</If>
      <Label bold>{caption(tab.sse ? "设计请求参数" : tab.tcp ? "请求报文" : "请求参数")}</Label>
    </View>
  );
}

export function WirePreview(p: { w: Workspace; tab: Wire }) {
  const { w, tab } = p;
  const sync = createMarkdownSync({ active: () => true, canMirror: () => false });
  const fields = () => tab.websocket?.fields() || tab.sse?.draft();
  function tcpEntries() {
    const tcp = tab.tcp!;
    const { format, body } = tcp.message();
    const data = tab.design.http();
    const formats: Record<string, string> = { fixed: "定长报文", delimited: "分隔符报文", iso8583: "ISO 8583" };
    const steps = (side: "request" | "response") => tcp.processing()[side].map(({ kind, value }) => {
      const option = tcpProcessingOptions[side].find((item) => item.value === kind);
      return caption(option?.label || kind) + (value ? " " + JSON.stringify(value) : "");
    }).join("\n");
    return [
      ["数据格式", caption(formats[format] || format)],
      ["请求数据结构", Object.keys(data.schema || {}).length ? JSON.stringify(data.schema, null, 2) : ""],
      ["请求报文", body || "—"],
      ...data.responses.map((v: RecordData) => [caption("响应") + " " + v.status, v.description || "—"]),
      ...data.examples.map((v: RecordData, i: number) => [
        [caption("响应示例"), v.name || i + 1, v.status].filter(Boolean).join(" "), exampleEditorBody(v) || "—",
      ]),
      ["请求数据处理函数", steps("request")],
      ["返回数据处理函数", steps("response")],
    ].filter(([, value]) => !!value);
  }
  const entries = computed(() => {
    if (tab.tcp) return tcpEntries();
    const message = tab.socket?.messages() || tab.websocket?.messages() || [];
    return [
      ["请求参数", fields()?.query || tab.socket?.snapshot().query],
      ["Body", tab.sse?.draft().body],
      ...(tab.design.http().responses || []).map((v: RecordData) => [caption("响应") + " " + v.status, v.description || "—"]),
      ["握手路径", tab.def().path],
      ["客户端版本", tab.socket && "v" + tab.def().version],
      ["事件", tab.socket?.snapshot().listenerRows.map((r: RecordData) => r.name).join(", ")],
      ["连接超时（毫秒）", tab.websocket?.fields().timeout],
      ["最大内容大小（MiB）", tab.websocket?.fields().size],
      ...message.flatMap((m) => [[m.name + " · " + m.format, m.body || "—"],
        ["响应", m.response?.body]]),
      ...(tab.sse?.examples() || []).map((text, i) => [caption("响应示例") + " " + (i + 1), text]),
    ].filter(([, value]) => value && value !== "{}");
  });
  return (
    <View testID="wire-document" style={{ gap: 12, paddingVertical: 12 }}>
      <Label size={19} bold wrap>{tab.def().name}</Label>
      <Label color={colors().muted} wrap>
        {[wireOrganization(w, tab).folder || caption("根目录"), ...(wireOrganization(w, tab).tags || [])].join(" · ")}
      </Label>
      <If when={!!tab.design.description()}>
        {() => <MarkdownPreviewPane testID="wire-description-preview" w={w}
          source={tab.design.description()} sync={sync} style={{ height: 160 }} />}
      </If>
      <Each of={entries().map((_, i) => i)} key={(i) => i}>
        {(i) => <View style={{ gap: 5 }}>
          <Label bold>{caption(entries()[i()]?.[0] || "")}</Label>
          <CodePreview label={entries()[i()]?.[0]} value={entries()[i()]?.[1] || ""} />
        </View>}
      </Each>
    </View>
  );
}
