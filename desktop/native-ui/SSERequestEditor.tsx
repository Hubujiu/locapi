import { SSEAuth, SSEBody } from "./SSEFields";
import { WireParameters } from "./WireParameters";
import { WireHeading, WireActions, WireMetadata, WirePreview } from "./WireDesign";
import { WireExamples } from "./WireExamples";
import { View, windowSize } from "nsh";
import { httpMethodColor } from "./http-method-colors";
import {
  sseMethods,
  sseRequestPanels,
} from "../../src/shared/wire-http-model.js";
import { WirePanelTabs } from "./WirePanelTabs";
import { CodeField } from "./CodeEditor";
import {
  Button,
  Field,
  Label,
  MenuChoice,
  caption,
  colors,
  options,
  points,
  row,
} from "./controls";
import type { Wire } from "./Protocols";
import type { SSEFields } from "./sse-request";
import type { RecordData, Workspace } from "./workspace";

const textFields = {
  headers: ["请求头（每行名称: 值）", "Accept: text/event-stream"],
  query: ["请求参数（每行名称=值）", "page=1"],
  path: ["路径参数（每行名称=值）", "id=123"],
  cookies: ["Cookie（每行名称=值）", "name=value"],
  before: ["前置脚本（JavaScript）", "console.log(wire.request);"],
  after: ["后置脚本（JavaScript）", "console.log(wire.request);"],
} as const;

export function SSERequestEditor(p: {
  w: Workspace;
  tab: Wire;
  duplicate: () => void;
  width: number;
  current: () => boolean;
  connect: () => void;
  save: () => Promise<void>;
}) {
  const { w, tab } = p;
  const design = tab.design;
  const state = tab.sse!;
  const fields = state.draft;
  const panel = () => design.mode() === "design" ? design.panel() : state.panel();
  const compact = () => p.width < points(500);
  const stacked = () => p.width < points(485);
  const def = tab.def;
  const method = () => def().method || "GET";
  const supportedAuth = () => ["none", "basic", "bearer"].includes(fields().authType);
  const activeConnection = () => !!tab.session();
  const choiceStyle = () => ({
    height: 36,
    borderWidth: 1,
    borderColor: colors().edge,
    backgroundColor: colors().bg,
  });
  function edit(patch: RecordData) {
    if (tab.pending()) return;
    def.set({ ...def(), ...patch });
    tab.dirty.set(true);
  }
  function change(key: keyof SSEFields, value: string) {
    if (tab.pending() || value === fields()[key]) return;
    fields.set({ ...fields(), [key]: value });
    if (!["headers", "cookies", "authType", "authValue"].includes(key))
      tab.dirty.set(true);
  }
  function editor(key: keyof SSEFields, label: string, hint = "") {
    const size = () => ({ height: compact() ? 128 : 147, borderColor: colors().line });
    const bodyLanguage = () => {
      const type = fields().bodyType;
      return type === "json" || type === "xml" || type === "javascript" || type === "html" ? type : "text";
    };
    if (key === "body" || key === "before" || key === "after")
      return (
        <CodeField
          id={"sse-" + key}
          label={caption(label)}
          placeholder={hint}
          value={fields()[key]}
          language={key === "body" ? bodyLanguage() : "javascript"}
          change={(value) => change(key, value)}
          disabled={tab.pending()}
          style={size()}
        />
      );
    return (
      <WireParameters w={w} tab={tab} id={"sse-" + key}
        kind={key as "headers" | "query" | "path" | "cookies"}
        label={caption(label)} placeholder={hint} value={fields()[key]}
        change={(value) => change(key, value)} disabled={tab.pending()} />
    );
  }
  function renderPanel() {
    switch (panel()) {
      case "auth":
        return <SSEAuth w={w} tab={tab} />;
      case "body":
        return <SSEBody w={w} tab={tab} width={p.width} />;
      default: {
        const key = panel() as keyof typeof textFields;
        const [label, hint] = textFields[key];
        return editor(key, label, hint);
      }
    }
  }
  return (
    <View testID="sse-workspace" style={{ gap: 12, minWidth: 0 }}>
        <WireHeading w={w} tab={tab} save={p.save} prefix="sse" width={p.width} disabled={tab.pending()}
          editName={(name) => edit({ name })} duplicate={p.duplicate} />
      <View style={{ ...row, gap: 7, flexWrap: stacked() ? "wrap" : "nowrap" }}>
        <MenuChoice
          id="sse-method"
          label={caption("方法")}
          options={options(sseMethods)}
          valueColor={httpMethodColor}
          value={method()}
          change={(method) => edit({ method })}
          disabled={tab.pending() || activeConnection() || design.mode() === "preview"}
          style={{ ...choiceStyle(), width: method().length >= 7 ? 116 : stacked() ? 88 : 108 }}
        />
        <Field
          id="protocol-url"
          revealStart
          label="URL"
          placeholder={caption("输入事件流 URL")}
          value={def().url || ""}
          change={(url) => edit({ url })}
          disabled={tab.pending() || activeConnection() || design.mode() === "preview"}
          bind={(field) => {
            if (!field || !tab.focusURL) return;
            tab.focusURL = false;
            requestAnimationFrame(() => {
              if (p.current()) field.focus();
            });
          }}
          style={{ height: 36, flex: 1, borderColor: colors().line }}
        />
          <View style={{ ...row, gap: 7, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <If when={design.mode() === "debug"}>{() => (
          <Button
            id="protocol-connect"
            label={caption(activeConnection() ? "关闭连接" : "发送")}
            primary
            gradient
            disabled={tab.pending() || (!activeConnection() && !supportedAuth())}
            title={!activeConnection() && !supportedAuth() ? caption("当前事件流认证仅可预览，请先选择受支持的认证方式") : undefined}
            onPress={p.connect}
            style={{ height: 36, minWidth: 60 }}
          />
            )}</If>
            <WireActions w={w} tab={tab} id="sse-save" disabled={tab.pending()} save={() => w.act(p.save)} />
          </View>
      </View>
        <If when={design.mode() === "preview"}>
          {() => <WirePreview w={w} tab={tab} />}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireMetadata w={w} tab={tab} width={p.width} disabled={tab.pending()} />}
        </If>
        <If when={design.mode() !== "preview"}>{() => (
      <View style={{ gap: 9, minHeight: windowSize().height >= 680 && !compact() ? 210 : undefined }}>
        <WirePanelTabs
          id="sse-panel"
          label="请求参数"
          items={(design.mode() === "design" ? sseRequestPanels.slice(0, 5) : sseRequestPanels) as [string, string][]}
          active={panel()}
          choose={(key) => design.mode() === "design" ? design.panel.set(key) : state.panel.set(key)}
          style={{ borderBottomWidth: 1, borderColor: colors().line }}
        />
        <Each of={[panel()]} key={(key) => key}>
          {() => renderPanel()}
        </Each>
      </View>
        )}
        </If>
        <If when={design.mode() === "design"}>
          {() => <WireExamples w={w} tab={tab} disabled={tab.pending()} />}
        </If>
    </View>
  );
}
