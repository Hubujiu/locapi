import { View, Scroll, Storage, signal } from "nsh";
import { Button, Check, Field, Label, MenuChoice, caption, colors, row } from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import { tableColumn } from "./theme";
import { tableFrame, tableRow, tableField, tableHeader } from "./VariableTable";
import { confirmDialog } from "./ConfirmDialog";
import type { Wire } from "./Protocols";
import type { Workspace } from "./workspace";
import { blankTCPRow, tcpDelimiters, tcpPads, type TCPRow, type TCPForm } from "./tcp-fields";

const pick = (values: string[][]) => values.map(([value, label]) => ({ value, label: caption(label) }));
type Rule = Pick<TCPRow, "width" | "align" | "pad">;

function FixedRule(p: { current: TCPRow; all: boolean; apply: (rule: Rule) => void; close: () => void }) {
  const width = signal(p.current.width || "0");
  const align = signal(p.current.align);
  const pad = signal(p.current.pad);
  const common = signal(false);
  return (
    <ProjectDialog title={caption(p.all ? "统一设置" : "定长规则")} width={395} height={p.all ? 336 : 404}
      close={p.close} save={async () => {
        if (!/^\d+$/.test(width()) || Number(width()) > 1048576)
          throw Error(caption("字段长度须为 0 至 1048576 字节"));
        if (!/^[\x00-\x7f]$/.test(pad())) throw Error(caption("定长填充符必须为单字节文本"));
        p.apply({ width: width(), align: align(), pad: pad() });
      }}>
      <If when={!p.all}>
        {() => (
          <View style={{ gap: 4 }}>
            <Label wrap>{caption("当前参数名") + " " + (p.current.key || "—")}</Label>
            <Label wrap>{caption("当前参数值") + " " + (p.current.value || "—")}</Label>
          </View>
        )}
      </If>
      <Label>{caption("长度")}</Label>
      <Field id="tcp-rule-width" label={caption("长度")} value={width()} change={width.set} />
      <View style={{ ...row, gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Label>{caption("填充方式")}</Label>
          <MenuChoice bordered id="tcp-pad-side" label={caption("填充方式")}
            value={align()} options={[{ value: "right", label: caption("左填充") }, { value: "left", label: caption("右填充") }]}
            change={(value) => align.set(value === "left" ? "left" : "right")} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Label>{caption("填充内容")}</Label>
          <MenuChoice bordered id="tcp-pad-mode" label={caption("填充内容")} value={common() ? "common" : "custom"}
            options={pick([["custom","自定义"],["common","常用选择"]])}
            change={(value) => {
              common.set(value === "common");
              if (common() && !tcpPads.some(([choice]) => choice === pad())) pad.set(" ");
            }} />
        </View>
      </View>
      <If when={common()} else={
        <Field id="tcp-pad-text" label={caption("填充字符")} maxLength={1} value={pad()} change={pad.set} />
      }>
        {() => <MenuChoice bordered id="tcp-pad-symbol" label={caption("填充字符")}
          value={pad()} options={pick(tcpPads).map((item) => item.value.length === 1 ? item : {
            ...item, disabled: true, label: item.label + " · " + caption("定长填充符必须为单字节文本"),
          })} change={pad.set} />}
      </If>
    </ProjectDialog>
  );
}

type Template = { name: string; note: string; created: number; fields: TCPForm };
function ISOTemplates(p: { saving: boolean; form: TCPForm; tab: Wire; w: Workspace;
  apply: (fields: TCPForm) => void; close: () => void }) {
  const key = "native.tcp.iso.templates." + p.tab.project;
  const list = signal<Template[]>([]), name = signal(""), note = signal(""), selected = signal("");
  const read = async (): Promise<Template[]> => {
    const stored = JSON.parse(await Storage.getItem(key) || "[]");
    if (!Array.isArray(stored)) throw Error("模板内容无效");
    return stored.filter((t: Template) => t?.name && t.fields?.format === "iso8583" && Array.isArray(t.fields.rows));
  };
  if (!p.saving) p.w.act(async () => list.set(await read()));
  return (
    <ProjectDialog title={caption(p.saving ? "存为模板" : "ISO 8583 模板管理")}
      width={p.saving ? 460 : 752} height={p.saving ? 310 : 416} close={p.close}
      submitLabel={caption(p.saving ? "确定" : "使用")} canSave={p.saving ? !!name().trim() : !!selected()}
      save={async () => {
        if (p.saving) {
          const all = await read();
          if (all.some((t) => t.name === name().trim())) throw Error("模板名称已存在");
          const fields = { ...p.form, rows: p.form.rows.map((entry) => ({ ...entry, value: "" })) };
          await Storage.setItem(key, JSON.stringify([...all, { name: name().trim(), note: note(), created: Date.now(), fields }]));
        } else {
          const entry = list().find((t) => t.name === selected());
          if (!entry) return false;
          if (p.form.rows.length && (await confirmDialog.show({
            title: "使用模板", description: "将替换当前报文的域配置和域值。",
            actions: [{ id: "cancel", label: "取消", role: "cancel" }, { id: "apply", label: "使用" }],
          })).action !== "apply") return false;
          p.apply(entry.fields);
        }
      }}>
      <If when={p.saving} else={
        <View style={tableFrame()}>
          <View style={tableHeader()}>
            <Each of={["模板名称","备注","创建人","创建时间","操作"]}>
              {(value) => <Label style={{ flex: 1 }} color={colors().muted}>{caption(value())}</Label>}
            </Each>
          </View>
          <If when={!list().length}>{() => <Label color={colors().muted}
            style={{ padding: 30, textAlign: "center" }}>{caption("暂无数据")}</Label>}</If>
          <Each of={list()} key={(item) => item.name}>
            {(item) => <View style={tableRow()}>
              <Button style={{ flex: 1 }} label={item().name} selected={selected() === item().name}
                onPress={() => selected.set(item().name)} />
              <Label style={{ flex: 1 }}>{item().note}</Label>
              <Label style={{ flex: 1 }}>{caption("本地")}</Label>
              <Label style={{ flex: 1 }} wrap>{new Date(item().created).toLocaleDateString()}</Label>
              <Button style={{ flex: 1 }} label={caption("删除")} onPress={() => p.w.act(async () => {
                const target = item();
                const result = await confirmDialog.show({ title: "删除模板", description: target.name,
                  actions: [{ id: "cancel", label: "取消", role: "cancel" }, { id: "delete", label: "删除", role: "destructive" }] });
                if (result.action !== "delete") return;
                const next = (await read()).filter((t) => t.name !== target.name);
                await Storage.setItem(key, JSON.stringify(next));
                list.set(next);
                if (selected() === target.name) selected.set("");
              })} />
            </View>}
          </Each>
        </View>
      }>
        {() => <View style={{ gap: 7 }}>
          <Label>{caption("模板名称")}</Label>
          <Field id="tcp-template-name" label={caption("模板名称")} value={name()} maxLength={100} change={name.set} />
          <Label>{caption("备注")}</Label>
          <Field label={caption("备注")} value={note()} maxLength={500} change={note.set} />
          <Label wrap color={colors().muted} size={12}>{caption("模板在本机保存域配置，不保存域值。")}</Label>
        </View>}
      </If>
    </ProjectDialog>
  );
}

export function TCPFormTable(p: { tab: Wire; w: Workspace; width: number; value: TCPForm;
  disabled: boolean; change: (next: TCPForm) => void }) {
  const kind = p.value.format, iso = kind === "iso8583", fixed = kind === "fixed";
  const rule = signal<number | undefined>();
  const templates = signal("");
  const blank = signal(blankTCPRow());
  const entries = () => p.value.rows;
  const combined = () => entries().length < 1000 ? [...entries(), blank()] : entries();
  const update = (rows: TCPRow[]) => { if (!p.disabled) p.change({ ...p.value, rows }); };
  function edit(i: number, patch: Partial<TCPRow>) {
    if (p.disabled) return;
    if (i >= entries().length) {
      update([...entries(), { ...blank(), ...patch }]);
      blank.set({ ...blankTCPRow(), width: blank().width, align: blank().align,
        pad: blank().pad, delimiter: blank().delimiter });
    } else update(entries().map((entry, at) => at === i ? { ...entry, ...patch } : entry));
  }
  function all(patch: Partial<TCPRow>) {
    blank.set({ ...blank(), ...patch });
    if (entries().length) update(entries().map((entry) => ({ ...entry, ...patch })));
  }
  const delimiterOptions = () => pick(tcpDelimiters);
  const size = { width: 148 };
  return (
    <View style={{ gap: 8 }}>
      <If when={iso}>{() => <View style={{ ...row, flexWrap: "wrap", gap: 7 }}>
        <Label>MTI</Label>
        <Field id="tcp-iso-mti" label="MTI" value={p.value.mti} maxLength={4} disabled={p.disabled}
          style={{ width: 83 }} change={(mti) => p.change({ ...p.value, mti })} />
        <View style={tableColumn} />
        <Button id="tcp-use-template" label={caption("使用模板")} outline
          disabled={p.disabled} onPress={() => templates.set("choose")} />
        <Button id="tcp-save-template" label={caption("存为模板")} outline
          disabled={p.disabled} onPress={() => templates.set("save")} />
      </View>}</If>
      <Scroll horizontal style={{ minWidth: 0 }}>
        <View style={{ ...tableFrame(), width: Math.max(581, p.width - 60) }}>
          <View style={tableHeader()}>
            <Check label={caption("全选")} checked={combined().every((item) => item.enabled)}
              disabled={p.disabled} onChange={(enabled) => all({ enabled })} />
            <Label style={tableColumn}>{caption(iso ? "域编号" : "参数名")}</Label>
            <Label style={tableColumn}>{caption(iso ? "域" : "参数值")}</Label>
            <View style={{ ...row, ...size, justifyContent: "space-between" }}>
              <Label>{caption(iso ? "域值" : fixed ? "定长规则" : "分隔符")}</Label>
              <If when={!iso}>{() => fixed ?
                <Button id="tcp-uniform" label={caption("统一设置")} size={12} disabled={p.disabled}
                  onPress={() => rule.set(-1)} /> :
                <MenuChoice id="tcp-delimiter-all" label={caption("统一设置")} disabled={p.disabled}
                  value="" options={[{ value: "", label: caption("统一设置"), disabled: true }, ...delimiterOptions()]}
                  style={{ width: 92, height: 30 }} change={(delimiter) => all({ delimiter })} />}</If>
            </View>
            <Label style={tableColumn}>{caption("描述")}</Label>
            <View style={{ width: 26 }} />
          </View>
          <Each of={combined().map((_, i) => i)} key={(i) => i}>
            {(i) => {
              const item = () => combined()[i()] || blank();
              const input = (key: "key" | "value" | "number" | "description", name: string) => (
                <Field id={"tcp-" + key + "-" + i()} cell label={caption(name)}
                  style={{ ...tableField, height: 33 }} value={item()[key]} disabled={p.disabled}
                  change={(value) => edit(i(), { [key]: value })} />
              );
              return <View style={tableRow()}>
                <Check label={caption("启用")} checked={item().enabled} disabled={p.disabled}
                  onChange={(enabled) => i() < entries().length ? edit(i(), { enabled }) : blank.set({ ...blank(), enabled })} />
                {iso ? input("number", "域编号") : input("key", "参数名")}
                {iso ? input("key", "域") : input("value", "参数值")}
                <View style={{ ...row, ...size }}>
                  {iso ? input("value", "域值") : fixed ? (
                    <Button id={"tcp-rule-" + i()} disabled={p.disabled}
                      label={item().width ? item().width + " · " + caption(item().align === "right" ? "左填充" : "右填充") : caption("设置")}
                      onPress={() => rule.set(i())} />
                  ) : (
                    <MenuChoice id={"tcp-delimiter-" + i()} label={caption("分隔符")}
                      value={item().delimiter} disabled={p.disabled}
                      options={[{ value: "", label: caption("请选择") }, ...delimiterOptions()]}
                      change={(delimiter) => edit(i(), { delimiter })} style={{ flex: 1, height: 31 }} />
                  )}
                </View>
                {input("description", "描述")}
                <Button title={caption("删除")} icon="delete"
                  style={{ width: 26, height: 26, paddingHorizontal: 0 }}
                  disabled={p.disabled || i() === entries().length}
                  onPress={() => update(entries().filter((_, at) => at !== i()))} />
              </View>;
            }}
          </Each>
        </View>
      </Scroll>
      <If when={kind === "delimited"}>{() =>
        <Check label={caption("末尾保留分隔符")} checked={p.value.trailing} disabled={p.disabled}
          onChange={(trailing) => p.change({ ...p.value, trailing })}>
          <Label>{caption("末尾保留分隔符")}</Label>
        </Check>
      }</If>
      <If when={rule() !== undefined}>{() => <FixedRule all={rule() === -1}
        current={combined()[Math.max(0, rule()!)] || blank()} close={() => rule.set(undefined)}
        apply={(patch) => rule() === -1 ? all(patch) : edit(rule()!, patch)} />}</If>
      <If when={!!templates()}>{() => <ISOTemplates w={p.w} tab={p.tab} form={p.value}
        saving={templates() === "save"} apply={p.change} close={() => templates.set("")} />}</If>
    </View>
  );
}
