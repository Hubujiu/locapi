import { postSample } from "./project-api";
import { View, signal } from "nsh";
import { Button, Label, MenuChoice, caption, colors, row } from "./controls";
import { RadioOption, RadioOptionGroup } from "./primitives";
import { CodeField } from "./CodeEditor";
import { RequestSchema } from "./requests/RequestSchema";
import { TCPFormTable } from "./TCPForm";
import { encodeTCPForm, readTCPForm, type TCPForm } from "./tcp-fields";
import { tcpMessageFormats } from "./tcp-workspace";
import { wireDesignWorkspace } from "./wire-design";
import type { Wire } from "./Protocols";
import type { Workspace } from "./workspace";

const families = [
  ["iso8583", "ISO 8583"], ["fixed", "定长报文"], ["delimited", "分隔符报文"], ["raw", "raw"],
];
const views = [
  { key: "schema", label: "数据结构", id: "tcp-schema" },
  { key: "example", label: "示例", id: "tcp-example" },
];
const structured = (format: string) => families.some(([key]) => key === format && key !== "raw");

export function TCPBody(p: { w: Workspace; tab: Wire; disabled: boolean; width: number }) {
  const { tab, w } = p, state = tab.tcp!;
  const message = state.message;
  const format = () => message().format;
  const raw = () => !structured(format());
  const rawType = signal(raw() ? format() : "XML");
  const design = () => tab.design.mode() === "design";
  const view = signal("schema");
  const body = () => message().body;
  const asText = signal(false);
  const remember = () => state.drafts.set(format(), { body: body(), form: state.form() });
  function switchTo(next: string) {
    if (p.disabled || next === format()) return;
    const previous = message();
    remember();
    const wasRaw = raw();
    const target = state.drafts.get(next);
    const nextBody = target?.body ?? (wasRaw && !structured(next) ? previous.body : "");
    if (!structured(next)) rawType.set(next);
    const nextForm = target?.form || readTCPForm(next, nextBody);
    state.form.set(nextForm);
    message.set({ format: next, body: nextBody || (nextForm ? encodeTCPForm(nextForm, false) : "") });
    asText.set(false);
    tab.dirty.set(true);
  }
  function change(value: string, form?: TCPForm) {
    if (p.disabled) return;
    state.form.set(form);
    message.set({ format: format(), body: value });
    tab.dirty.set(true);
  }
  function form() {
    const current = state.form();
    return current?.format === format() ? current : readTCPForm(format(), body());
  }
  function setForm(value: TCPForm) { change(encodeTCPForm(value, false), value); }
  const source = () => (
    <CodeField id="tcp-message-body"
      label={caption(raw() ? "请求正文" : "报文配置（JSON）")}
      language={!raw() || format() === "JSON" ? "json" : format() === "XML" ? "xml" : "text"}
      value={body()} disabled={p.disabled} change={change}
      style={{ height: p.width < 510 ? 132 : 182, borderColor: colors().line }} />
  );
  async function generate() {
    const data = tab.design.http(), before = message();
    if (tab.design.inputs.schemaInputs()[data.id] || tab.design.inputs.designInputs()[data.id])
      throw Error(caption("请先完成请求或响应参数编辑"));
    const result = await postSample(w.api, w.projectPath(), { schema: data.schema || {} });
    if (before !== message() || tab.design.http() !== data || w.project()?.id !== tab.project || p.disabled) return;
    const value = result.sample;
    if (format() === "XML") change(xml("root", value));
    else change(typeof value === "string" && format() === "Text" ? value : JSON.stringify(value, null, 2));
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, flexWrap: "wrap", gap: 9, minHeight: 34 }}>
        <RadioOptionGroup label="请求体格式" axis="horizontal" style={{ gap: 5, flexWrap: "wrap" }}>
          <Each of={families} key={(item) => item[0]}>
            {(item) => <RadioOption id={"tcp-family-" + item()[0]} label={caption(item()[1])}
              checked={item()[0] === "raw" ? raw() : item()[0] === format()}
              disabled={p.disabled} onSelect={() => switchTo(item()[0] === "raw" ? rawType() : item()[0])} />}
          </Each>
        </RadioOptionGroup>
        <If when={raw()} else={
          <Button id="tcp-format-mode" label={caption(asText() || !form() ? "表格编辑" : "JSON 编辑")}
            disabled={p.disabled} onPress={() => {
              if (!form()) { w.say(caption("当前文本无法转成参数表，请先检查格式")); return; }
              asText.set(!asText());
            }} />
        }>
          {() => <MenuChoice id="tcp-message-format" label={caption("请求体格式")}
            value={format()} options={tcpMessageFormats} bordered change={switchTo}
            disabled={p.disabled} style={{ width: 112, height: 33 }} />}
        </If>
      </View>
      <If when={raw()} else={
        <If when={!asText() && !!form()} else={source()}>
          {() => <Each of={[format()]} key={(key) => key}>
            {() => <TCPFormTable w={w} tab={tab} value={form()!} width={p.width}
              disabled={p.disabled} change={setForm} />}
          </Each>}
        </If>
      }>
        {() => (
          <If when={design()} else={
            <View style={{ gap: 6 }}>
              <If when={["JSON", "XML", "Text"].includes(format())}>
                {() => <Button id="tcp-generate" label={caption("从设计请求参数生成")}
                  style={{ alignSelf: "flex-start" }} disabled={p.disabled}
                  onPress={() => w.act(generate)} />}
              </If>
              {source()}
            </View>
          }>
            {() => <RequestSchema w={wireDesignWorkspace(w, tab)} tabs={views} view={view()} onSelect={view.set}
              example={(header) => <View style={{ gap: 8 }}>{header(<Label>{format()}</Label>)}{source()}</View>} />}
          </If>
        )}
      </If>
    </View>
  );
}

function xml(name: string, data: unknown, depth = 0): string {
  if (depth > 48 || !/^[\p{L}_][\p{L}\p{N}._-]*$/u.test(name))
    throw Error(caption("数据结构包含无法用于 XML 的字段"));
  if (Array.isArray(data)) return data.map((entry) => xml(name, entry, depth + 1)).join("\n");
  const value = data && typeof data === "object"
    ? Object.entries(data).map(([field, value]) => xml(field, value, depth + 1)).join("\n")
    : String(data ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return "<" + name + ">" + value + "</" + name + ">";
}
