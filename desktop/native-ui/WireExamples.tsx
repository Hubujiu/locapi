import { View, signal } from "nsh";
import { Button, Field, Label, MenuChoice, caption, colors, options, row } from "./controls";
import { CodeField } from "./CodeEditor";
import { DesignResponses } from "./DesignResponses";
import { WirePanelTabs } from "./WirePanelTabs";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import { wireDesignWorkspace } from "./wire-design";
import { websocketEncodings, websocketFormats, websocketLanguage } from "./websocket-request";
import { validateSocketIOExampleSchema } from "../../src/shared/socketio-example-schema.js";
import type { RecordData, Workspace } from "./workspace";
import type { Wire } from "./Protocols";
import type { SocketMessage } from "./socketio";

type Props = { w: Workspace; tab: Wire; disabled: boolean };
export function WireExamples(p: Props) {
  const { w, tab } = p;
  if (tab.sse) return <DesignResponses w={wireDesignWorkspace(w, tab)} />;
  const socket = tab.socket;
  const messages = socket?.messages || tab.websocket!.messages;
  const index = socket?.active || tab.websocket!.activeMessage;
  const active = () => messages()[index()];
  const mark = () => tab.dirty.set(true);
  function update(patch: Partial<SocketMessage>) {
    if (p.disabled) return;
    messages.set(messages().map((item, i) => i === index() ? { ...item, ...patch } : item));
    mark();
  }
  function add() {
    if (p.disabled || messages().length >= 100) return;
    const n = messages().length;
    messages.set([...messages(), { name: caption("消息") + " " + (n + 1), format: "Text", body: "" }]);
    index.set(n);
    mark();
  }

  function body(response: boolean) {
    const section = signal("schema");
    const current = () => response ? active()?.response : active();
    const format = () => current()?.format || "Text";
    const binary = () => ["Base64", "Hex", "Hexadecimal"].includes(format());
    const schema = () => response ? active()?.response?.schema : active()?.requestSchema;
    const prefix = response ? "wire-response" : "wire-request";
    const formats = socket ? ["Text", "JSON", "Binary", ...(!response ? ["参数数组"] : [])] : [...websocketFormats];
    const edit = (patch: { body?: string; format?: string; schema?: RecordData }) => {
      if (response) update({ response: { format: "Text", body: "", ...active()?.response, ...patch } });
      else if (patch.schema) update({ requestSchema: patch.schema });
      else update(patch);
    };
    const label = caption(response ? "响应" : "请求");
    return (
      <View style={{ gap: 8 }}>
        <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
          <Label>{label}</Label>
          <MenuChoice id={prefix + "-format"} label={label + caption("消息格式")}
            value={binary() ? "Binary" : format()} options={options(formats)}
            change={(next) => edit({ format: next === "Binary" && !response ? "Base64" : next })}
            disabled={p.disabled} bordered style={{ width: 112, height: 32 }} />
          <If when={!response && binary()}>
            {() => <MenuChoice id={prefix + "-encoding"} label={caption("二进制编码")}
              value={format()} options={socket ? options(["Base64", "Hexadecimal"]) : websocketEncodings}
              change={(next) => edit({ format: next })} disabled={p.disabled} bordered
              style={{ width: 142, height: 32 }} />}
          </If>
        </View>
        <WirePanelTabs id={prefix} label={label} active={section()} choose={section.set}
          items={[["schema", "数据结构"], ["example", "示例"]]} borderBottom />
        <If when={format() === "JSON" && section() === "schema"} else={
          <CodeField id={prefix + "-body"} label={label} value={current()?.body || ""}
            language={websocketLanguage(format())} disabled={p.disabled}
            change={(body) => edit({ body })} style={{ height: 142 }} />
        }>
          {() => (
            <ResponseSchemaTable id={prefix + "-schema-table"} inline
              schema={schema() || { type: "object", properties: {} }}
              models={w.project()?.dictionary || []} modelFolders={w.project()?.modelFolders || []}
              functions={w.project()?.settings?.functions || []} error={w.say}
              change={p.disabled ? undefined : (next) => {
                if (socket) validateSocketIOExampleSchema(next);
                edit({ schema: next });
              }} />
          )}
        </If>
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Label bold>{caption("Socket消息")}</Label>
      <View style={{ ...row, gap: 10 }}>
        <WirePanelTabs id="wire-messages" label={caption("消息")} style={{ flex: 1, minWidth: 0 }}
          items={messages().map((m,i) => [String(i), m.name || caption("消息")] as [string, string])}
          active={String(index())} choose={(value) => { index.set(Number(value)); if (socket) mark(); }}
          borderBottom />
        <Button id="wire-add-message" icon="plus" label={caption("新增")} color={colors().blue}
          onPress={add} disabled={p.disabled || messages().length >= 100} />
      </View>
      <Field id="wire-message-name" label={caption("消息名称")} value={active()?.name || ""}
        maxLength={200} change={(name) => update({ name })} disabled={p.disabled} />
      <Each of={[index()]} key={(i) => i}>
        {() => <View style={{ gap: 14 }}>{body(false)}{body(true)}</View>}
      </Each>
    </View>
  );
}
