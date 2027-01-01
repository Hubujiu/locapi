import { signal, View, windowSize } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { dictionaryFormats } from "../../src/shared/dictionary-parameter-model.js";
import { dictionaryParameterTypes } from "../../src/shared/dictionary-schema.js";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  options,
  row,
} from "./controls";
import {
  dictionaryEntry,
  dictionaryFields,
  numericRules,
} from "./dictionary-data";
import { Toggle } from "./components/SettingRow";
import { ShareWindow } from "./ShareWindow";
import type { RecordData } from "./workspace";

export function DictionaryEntry(p: {
  entry: RecordData;
  editing: boolean;
  save: (v: RecordData) => Promise<void>;
  close: () => void;
}) {
  const entry = p.entry,
    form = signal(dictionaryFields(entry)),
    error = signal(""),
    busy = signal(false);
  const formats: Record<string, string[]> = dictionaryFormats;
  const typedDrafts = new Map<string, RecordData>();
  const details = signal(false);
  const scalar = () => ["string", "integer", "number"].includes(form().type);
  function changeType(type: string) {
    const { key, note, nullable, description } = form();
    typedDrafts.set(form().type, form());
    form.set({
      ...(typedDrafts.get(type) || dictionaryFields({ type })),
      key, note, nullable, description,
    });
    details.set(false);
    error.set("");
  }
  const set = (key: string, value: any) => {
    form.set({ ...form(), [key]: value });
    if (error()) error.set("");
  };
  let nameControl: any;
  const field = (key: string, label: string, long = false) => (
    <View style={{ flex: 1, minWidth: 0, gap: 6, minHeight: long ? 78 : 52 }}>
      <View style={{ ...row, gap: 4, minHeight: 18, alignSelf: "flex-start" }}>
        <Label size={12} color={colors().muted}>{label}</Label>
        <If when={key === "note"}>
          {() => (
            <View
              tooltip={<TooltipBubble text={caption("可按备注名筛选参数")} />}
              accessibilityLabel={caption("可按备注名筛选参数")}
            >
              <Glyph name="info" size={12} color={colors().muted} />
            </View>
          )}
        </If>
      </View>
      <Field
        id={"dict-" + key}
        bind={(v) => {
          if (key === "key") nameControl = v;
        }}
        label={label}
        value={String(form()[key] ?? "")}
        multiline={long}
        style={{ height: long ? 60 : 32 }}
        change={(v) => set(key, v)}
      />
    </View>
  );
  const toggle = (key: string, label: string) => (
    <View style={{ ...row, gap: 5, minHeight: 28 }}>
      <Label>{label}</Label>
      <Toggle
        label={label}
        checked={!!form()[key]}
        change={(on) => set(key, on)}
      />
    </View>
  );
  const line = () => ({
    flexDirection:
      windowSize().width < 560 ? ("column" as const) : ("row" as const),
    gap: 12,
  });
  async function save(dismiss: () => void) {
    if (busy()) return;
    busy.set(true);
    try {
      await p.save(dictionaryEntry(entry, form()));
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  }
  return (
    <ShareWindow
      title={p.editing ? "编辑字典参数" : "新建字典参数"}
      height={684}
      form
      focus={() => nameControl?.focus()}
      close={p.close}
      locked={busy()}
      action="确定"
      submit={save}
      notice={
        <If when={error()}>
          {() => (
            <View
              role="alert"
              style={{
                flexShrink: 0,
                marginHorizontal: 24,
                marginTop: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: cornerRadius,
                backgroundColor: colors().redSoft,
              }}
            >
              <Label wrap color={colors().red}>
                {caption(error())}
              </Label>
            </View>
          )}
        </If>
      }
    >
      <View style={line()}>
        {field("key", "参数名称")}
        {field("note", "备注名")}
      </View>
      <Choice
        label="参数类型"
        id="dict-type"
        value={form().type}
        options={options(dictionaryParameterTypes)}
        change={changeType}
        bordered
        style={{ height: 32 }}
      />
      <View
        style={{
          borderBottomWidth: 1,
          borderColor: colors().line,
          paddingBottom: 4,
        }}
      >
        <View style={{ ...row, gap: 16, flexWrap: "wrap" }}>
          {toggle("nullable", "允许为空")}
          <If when={form().type === "array"}>
            {() => toggle("uniqueItems", "元素唯一")}
          </If>
        </View>
      </View>
      <If when={form().type === "boolean"}>
        {() => (
          <>
            <View style={{ gap: 6 }}>
              <Label size={12} color={colors().muted}>{caption("默认值")}</Label>
              <Choice
                id="dict-default"
                label="默认值"
                bordered
                value={form().default}
                change={(v) => set("default", v)}
                options={[{value: "true", label: "true"}, {value: "false", label: "false"}, {value: "", label: caption("未设置")}]}
              />
            </View>
            {field("mock", "Mock")}
          </>
        )}
      </If>
      <If when={!scalar()}>
        {() => (
          <Button
            id="dict-more-settings"
            label={caption("更多设置")}
            icon={details() ? "chevron-down" : "chevron-right"}
            onPress={() => details.set(!details())}
            style={{ alignSelf: "flex-start" }}
          />
        )}
      </If>
      <If when={scalar() || details()}>
        {() => (
          <>
      <View style={{ ...row, gap: 16 }}>
        {toggle("useEnum", "枚举")}
        {toggle("useConstant", "常量")}
      </View>
      <If when={form().useEnum}>{() => field("enum", "枚举值", true)}</If>
      <If when={form().useConstant}>{() => field("constant", "常量值")}</If>
      <If when={form().type !== "boolean"}>{() => field("mock", "Mock")}</If>
      {field("example", "示例值")}
      <View style={line()}>
        <If when={form().type !== "boolean"}>{() => field("default", "默认值")}</If>
        <View style={{ flex: 1, minWidth: 0, gap: 6, minHeight: 50 }}>
          <Label size={12} color={colors().muted}>
            Format
          </Label>
          <View style={{ ...row, gap: 2 }}>
            <Field
              id="dict-format"
              label="Format"
              placeholder="选择或输入"
              value={form().format || ""}
              change={(v) => set("format", v)}
              style={{ height: 28, flex: 1 }}
            />
            <If when={!!formats[form().type]?.length}>
              {() => (
                <Choice
                  id="dict-format-options"
                  label="格式建议"
                  value=""
                  options={formats[form().type].map((value) => ({
                    value,
                    label: value,
                  }))}
                  popupAlign="end"
                  change={(v) => set("format", v)}
                  style={{ width: 24, height: 28, paddingHorizontal: 0 }}
                />
              )}
            </If>
          </View>
        </View>
      </View>
          </>
        )}
      </If>
      <If when={!!numericRules(form().type).length}>
        {() => (
          <View style={line()}>
            <Each of={numericRules(form().type)} key={(v) => v[0]}>
              {(v) => field(v()[0], v()[1])}
            </Each>
          </View>
        )}
      </If>
      <If when={form().type === "string"}>
        {() => field("pattern", "Pattern")}
      </If>
      {field("description", "字段描述", true)}
    </ShareWindow>
  );
}
