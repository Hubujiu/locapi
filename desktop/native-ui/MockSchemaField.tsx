import { CodeField } from "./CodeEditor";
import { Scroll, signal, View, windowSize } from "nsh";
import {
  constraintFields,
  schemaTypes,
} from "../../src/shared/schema-edit-model.js";
import { rawHelperMockGroups } from "../../src/shared/raw-helper-model.js";
import {
  Button,
  Choice,
  DropdownPopover,
  Field,
  Label,
  Toggle,
  caption,
  colors,
  row,
} from "./controls";
import { SegmentedTabs } from "./SegmentedTabs";
import { mockChoices } from "./MockConditions";
import { readResponseSchema } from "./mock-response-tools";
import {
  formFormats,
  formSchemaTypes,
  formTypeColor,
} from "./form-presentation";
import type { RecordData } from "./workspace";

export const mockFieldTypes = [
  ...schemaTypes,
  "any",
  "allOf",
  "anyOf",
  "oneOf",
];
export const modelType = (node: RecordData): string =>
  node?.$ref
    ? "$ref"
    : (["allOf", "anyOf", "oneOf"].find((key) => Array.isArray(node?.[key])) ??
      (Array.isArray(node?.type)
        ? node.type.find((value: string) => value !== "null") || "null"
        : node?.type || "any"));
export const isNullable = (node: RecordData) =>
  node?.nullable === true ||
  node?.type === "null" ||
  (Array.isArray(node?.type) && node.type.includes("null"));
export function setNullable(node: RecordData, nullable: boolean) {
  const next = { ...node };
  delete next.nullable;
  const types = (Array.isArray(next.type) ? next.type : [next.type]).filter(
    (value) => value && value !== "null",
  );
  if (types.length)
    next.type = nullable
      ? [...types, "null"]
      : types.length === 1
        ? types[0]
        : types;
  return next;
}
export function changeMockFieldType(node: RecordData, type: string) {
  if (type === modelType(node)) return node;
  const next = { ...node };
  for (const key of [
    "$ref",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "prefixItems",
    "allOf",
    "anyOf",
    "oneOf",
    "type",
    "nullable",
    "const",
    "enum",
    "example",
    "default",
    "x-schema-orders",
    ...Object.keys(constraintFields),
  ])
    delete next[key];
  switch (type) {
    case "any":
      return next;
    case "object":
      return { ...next, type, properties: {} };
    case "array":
      return { ...next, type, items: { type: "string" } };
    case "allOf":
    case "anyOf":
    case "oneOf":
      return { ...next, [type]: [{ type: "string" }] };
    default:
      return { ...next, type };
  }
}

const tabs = [
  { key: "basic", label: "基础设置" },
  { key: "source", label: "编辑源码" },
];
const dump = (value: unknown) => JSON.stringify(value, null, 2) ?? "";
const mockPresets = (rawHelperMockGroups as [string, string[][]][]).flatMap(
  ([, items]) =>
    items.map(([, label, expression, type]) => ({ label, expression, type })),
);
const popup = () => ({ width: Math.min(390, windowSize().width - 28) });
const fields: Record<string, string> = {
  ...constraintFields,
  const: "常量（JSON）",
  example: "示例值（JSON）",
  default: "默认值（JSON）",
};
const constraintsByType: Record<string, string[]> = {
  integer: ["minimum", "maximum", "multipleOf"],
  number: ["minimum", "maximum", "multipleOf"],
  string: ["format", "pattern", "minLength", "maxLength"],
  array: ["minItems", "maxItems"],
  object: ["minProperties", "maxProperties"],
};

export function MockValueMenu(p: {
  type: string;
  visible?: boolean;
  functions?: RecordData[];
  apply: (value: string) => void;
  applyFunction?: (value: { name: string; value: unknown }) => void;
}) {
  const mode = signal(""),
    open = signal(false),
    fixed = signal(""),
    focused = signal(false);
  const selectedFunction = signal(""),
    inputError = signal("");
  const shown = () => p.visible !== false || open() || focused();
  const options = () =>
    mockPresets.filter(
      (item) =>
        p.type === "any" ||
        p.type === item.type ||
        (p.type === "number" && item.type === "integer"),
    );
  const close = () => {
    open.set(false);
    mode.set("");
    fixed.set("");
    selectedFunction.set("");
    inputError.set("");
  };
  return (
    <DropdownPopover
      open={open()}
      onOpenChange={(e) => (e.open ? open.set(true) : close())}
      align="end"
      popupStyle={{ width: 248, padding: 8 }}
      trigger={
        <Button
          title={caption("添加动态值")}
          icon="helper-mock"
          size={13}
          color={open() ? colors().blue : colors().muted}
          onFocusChange={focused.set}
          style={{
            width: 22,
            height: 22,
            borderRadius: 4,
            paddingHorizontal: 0,
            backgroundColor: open() ? colors().soft : "transparent",
            opacity: shown() ? 1 : 0,
            pointerEvents: shown() ? "auto" : "none",
          }}
          hoverStyle={{ backgroundColor: colors().soft }}
        />
      }
    >
      <View style={{ gap: 6 }}>
        <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
          <Button
            label={caption("Mock 数据")}
            selected={mode() === "mock"}
            onPress={() => mode.set("mock")}
          />
          <Button
            label={caption("固定值")}
            selected={mode() === "fixed"}
            onPress={() => mode.set("fixed")}
          />
          <If when={p.applyFunction}>
            {() => (
              <Button
                label={caption("自定义函数")}
                selected={mode() === "function"}
                onPress={() => {
                  fixed.set("");
                  mode.set("function");
                }}
              />
            )}
          </If>
        </View>
        <If when={mode() === "mock"}>
          {() => (
            <Scroll style={{ maxHeight: 242 }}>
              <View style={{ gap: 3 }}>
                <If when={!options().length}>
                  {() => (
                    <Label color={colors().muted}>
                      {caption("当前类型可使用固定 JSON 值")}
                    </Label>
                  )}
                </If>
                <Each of={options()} key={(item) => item.expression}>
                  {(item) => (
                    <Button
                      label={caption(item().label) + "  " + item().expression}
                      style={{ justifyContent: "flex-start" }}
                      onPress={() => {
                        p.apply(item().expression);
                        close();
                      }}
                    />
                  )}
                </Each>
              </View>
            </Scroll>
          )}
        </If>
        <If when={mode() === "fixed"}>
          {() => (
            <View style={{ gap: 6 }}>
              <CodeField
                label="固定 JSON 值"
                language="json"
                placeholder={p.type === "string" ? '"示例"' : "JSON"}
                value={fixed()}
                change={fixed.set}
                style={{ height: 46 }}
              />
              <Button
                label={caption("应用固定值")}
                primary
                disabled={!fixed().trim()}
                onPress={() => {
                  const source = fixed().trim();
                  // Quoting strings keeps a leading @ literal.
                  try {
                    p.apply(JSON.stringify(JSON.parse(source)));
                  } catch {
                    p.apply(JSON.stringify(source));
                  }
                  close();
                }}
              />
            </View>
          )}
        </If>
        <If when={mode() === "function"}>
          {() => (
            <View style={{ gap: 6 }}>
              <If
                when={!!p.functions?.length}
                else={
                  <Label wrap color={colors().muted}>
                    {caption("当前项目还没有自定义函数")}
                  </Label>
                }
              >
                {() => (
                  <View style={{ gap: 6 }}>
                    <Choice
                      label="项目自定义函数"
                      value={selectedFunction()}
                      options={[
                        { value: "", label: "请选择函数" },
                        ...(p.functions || []).map((fn) => ({
                          value: fn.name,
                          label: fn.name,
                        })),
                      ]}
                      change={selectedFunction.set}
                    />
                    <CodeField
                      label="函数输入 JSON"
                      language="json"
                      placeholder="null"
                      value={fixed()}
                      change={fixed.set}
                      style={{ height: 46 }}
                    />
                    <Button
                      label={caption("应用函数")}
                      primary
                      disabled={!selectedFunction()}
                      onPress={() => {
                        try {
                          p.applyFunction?.({
                            name: selectedFunction(),
                            value: JSON.parse(fixed().trim() || "null"),
                          });
                          close();
                        } catch (e) {
                          inputError.set((e as Error).message);
                        }
                      }}
                    />
                  </View>
                )}
              </If>
              <If when={inputError()}>
                {() => (
                  <Label wrap color={colors().red}>
                    {inputError()}
                  </Label>
                )}
              </If>
            </View>
          )}
        </If>
      </View>
    </DropdownPopover>
  );
}

function FormExamplePicker(p: {
  examples: unknown[];
  select: (example: string) => void;
}) {
  const open = signal(false);
  return (
    <DropdownPopover
      open={open()}
      onOpenChange={(event) => open.set(event.open)}
      align="end"
      popupStyle={{ width: 200, padding: 5 }}
      trigger={
        <Button
          title="选择示例值"
          icon="chevron-down"
          size={12}
          style={{ width: 26, height: 28, paddingHorizontal: 0 }}
        />
      }
    >
      <Scroll style={{ maxHeight: 166 }}>
        <If when={!p.examples.length}>
          {() => (
            <Label color={colors().muted} style={{ padding: 6 }}>
              暂无示例
            </Label>
          )}
        </If>
        <Each of={p.examples}>
          {(item) => (
            <Button
              label={dump(item())}
              style={{ justifyContent: "flex-start" }}
              onPress={() => {
                p.select(dump(item()));
                open.set(false);
              }}
            />
          )}
        </Each>
      </Scroll>
    </DropdownPopover>
  );
}

export function MockFieldSettings(p: {
  id: string;
  node: RecordData | boolean;
  required: boolean;
  property: boolean;
  formField?: "text" | "file";
  functions?: RecordData[];
  apply: (node: any, required: boolean) => void;
}) {
  const open = signal(false),
    tab = signal("basic"),
    raw = signal(""),
    error = signal("");
  const data = signal<RecordData>({}),
    required = signal(false);
  const texts = signal<Record<string, string>>({});
  const customFormat = signal(false);
  const patch = (values: RecordData) => data.set({ ...data(), ...values });
  const keywords = [
    "const",
    "enum",
    "example",
    "default",
    ...Object.keys(constraintFields).filter((key) => key !== "enum"),
  ];
  const jsonFields = ["const", "enum", "example", "default"];
  const optionalFields = ["const", "enum"];
  function loadBasic(node: RecordData) {
    data.set(node);
    customFormat.set(false);
    texts.set(
      Object.fromEntries(
        keywords
          .filter((key) => node[key] !== undefined)
          .map((key) => [
            key,
            jsonFields.includes(key) ? dump(node[key]) : String(node[key]),
          ]),
      ),
    );
  }
  function reset() {
    const base = typeof p.node === "object" && p.node ? p.node : {};
    loadBasic(base);
    required.set(p.required);
    raw.set(dump(p.node));
    error.set("");
    tab.set(typeof p.node === "boolean" || base.$ref ? "source" : "basic");
  }
  function basic() {
    const next = { ...data() };
    for (const key of keywords) {
      const source = texts()[key]?.trim();
      if (!source) {
        if (optionalFields.includes(key) && Object.hasOwn(texts(), key))
          throw Error(caption(fields[key]) + "不能为空");
        delete next[key];
      } else if (jsonFields.includes(key)) {
        const parsed = JSON.parse(source);
        if (
          key === "enum" &&
          (!Array.isArray(parsed) || !parsed.length || parsed.length > 100)
        )
          throw Error("枚举须为 1 至 100 项的 JSON 数组");
        next[key] = parsed;
      } else if (["format", "pattern"].includes(key)) {
        next[key] = source;
      } else {
        const value = Number(source);
        if (
          !Number.isFinite(value) ||
          (key === "multipleOf" && value <= 0) ||
          (/(Length|Items|Properties)$/.test(key) &&
            (!Number.isSafeInteger(value) || value < 0))
        )
          throw Error(caption(fields[key]) + "无效");
        next[key] = value;
      }
    }
    for (const [min, max] of [
      ["minimum", "maximum"],
      ["minLength", "maxLength"],
      ["minItems", "maxItems"],
      ["minProperties", "maxProperties"],
    ])
      if (
        next[min] !== undefined &&
        next[max] !== undefined &&
        next[min] > next[max]
      )
        throw Error(caption(fields[min]) + "不能大于" + caption(fields[max]));
    return next;
  }
  function apply() {
    try {
      const next =
        tab() === "source"
          ? readResponseSchema(raw())
          : readResponseSchema(dump(basic()));
      p.apply(next, required());
      open.set(false);
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  const changeText = (key: string, value: string) =>
    texts.set({ ...texts(), [key]: value });
  function selectTab(next: string) {
    if (next === tab()) return;
    try {
      if (next === "source") raw.set(dump(basic()));
      else {
        const node = readResponseSchema(raw());
        if (typeof node === "boolean" || node.$ref)
          throw Error("引用和布尔结构请在源码中编辑");
        loadBasic(node);
      }
      tab.set(next);
      error.set("");
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  const visibleKeywords = () => {
    const applicable = constraintsByType[modelType(data())] || [];
    return keywords.filter(
      (key) =>
        Object.hasOwn(texts(), key) ||
        key === "example" ||
        key === "default" ||
        applicable.includes(key),
    );
  };

  const hasConstraints = () => {
    const node = p.node;
    return (
      typeof node === "object" &&
      node !== null &&
      keywords.some((key) => node[key] !== undefined)
    );
  };

  const typePicker = () => (
    <Choice
      label={p.formField ? "参数数据类型" : "字段类型"}
      disabled={p.formField === "file"}
      options={mockChoices(
        (p.formField === "file"
          ? ["file"]
          : p.formField
            ? formSchemaTypes
            : mockFieldTypes
        ).map((type) => [type, type]),
      )}
      value={p.formField === "file" ? "file" : modelType(data())}
      valueColor={p.formField ? formTypeColor : undefined}
      style={
        p.formField
          ? { backgroundColor: colors().bg, borderRadius: 4, height: 29 }
          : undefined
      }
      change={(value) => {
        data.set(changeMockFieldType(data(), value));
        texts.set({});
        customFormat.set(false);
      }}
    />
  );
  const presence = () => (
    <View style={{ ...row, flexWrap: "wrap", gap: p.formField ? 9 : 5 }}>
      <Label size={12}>{caption("必需")}</Label>
      <Toggle
        compact
        label="必需"
        disabled={!p.property}
        checked={required()}
        change={required.set}
      />
      <Label size={12}>{caption("是否为空")}</Label>
      <Toggle
        compact
        label="是否为空"
        disabled={!data().type || modelType(data()) === "null"}
        checked={isNullable(data())}
        change={(nullable) => data.set(setNullable(data(), nullable))}
      />
    </View>
  );
  const enumToggles = () => (
    <View style={{ ...row, flexWrap: "wrap", gap: 12 }}>
      <Each of={p.formField ? ["enum", "const"] : optionalFields}>
        {(key) => (
          <View style={{ ...row, gap: 4 }}>
            <Label size={12}>
              {caption(key() === "enum" ? "枚举" : "常量")}
            </Label>
            <Toggle
              compact
              label={key() === "enum" ? "枚举" : "常量"}
              checked={Object.hasOwn(texts(), key())}
              change={(checked) => {
                const next = { ...texts() };
                if (checked) next[key()] = key() === "enum" ? '[""]' : "null";
                else delete next[key()];
                texts.set(next);
              }}
            />
          </View>
        )}
      </Each>
    </View>
  );
  const mockInput = () => (
    <View style={{ ...row, gap: 5 }}>
      <Field
        label="字段 Mock 表达式"
        placeholder={data()["x-local-mock-function"]?.name || "Mock"}
        value={data()["x-schema-mock"] || ""}
        change={(mock) => {
          const next: RecordData = { ...data(), "x-schema-mock": mock };
          delete next["x-local-mock-function"];
          data.set(next);
        }}
        style={{ flex: 1, minWidth: 0, height: p.formField ? 29 : 32 }}
      />
      <MockValueMenu
        type={modelType(data())}
        functions={p.functions}
        apply={(mock) => {
          const next: RecordData = { ...data(), "x-schema-mock": mock };
          delete next["x-local-mock-function"];
          data.set(next);
        }}
        applyFunction={(spec) => {
          const next: RecordData = { ...data(), "x-local-mock-function": spec };
          delete next["x-schema-mock"];
          data.set(next);
        }}
      />
    </View>
  );
  const formatOptions = () => formFormats[modelType(data())] || [];
  const customFormatOption = "__custom_format__";
  const formOrder = [
    "example",
    "default",
    "format",
    "minLength",
    "maxLength",
    "pattern",
    "minimum",
    "maximum",
    "multipleOf",
    "minItems",
    "maxItems",
    "minProperties",
    "maxProperties",
    "enum",
    "const",
  ];
  const formLabels: Record<string, string> = {
    example: "示例值",
    default: "默认值",
    minLength: "最小长度",
    maxLength: "最大长度",
    format: "Format",
    pattern: "Pattern",
  };
  const formKeywords = () =>
    formOrder.filter(
      (key) =>
        visibleKeywords().includes(key) ||
        (key === "format" && formatOptions().length),
    );
  const presetExamples = () => {
    const stored = Array.isArray(data().examples) ? data().examples : [];
    try {
      const values = JSON.parse(texts().enum || "[]");
      return Array.isArray(values) ? [...stored, ...values] : stored;
    } catch {
      return stored;
    }
  };
  function formKeyword(key: string) {
    return (
      <View
        style={{
          gap: 3,
          width: ["example", "pattern", "enum", "const"].includes(key)
            ? "100%"
            : "48%",
        }}
      >
        <Label size={12} color={colors().muted}>
          {caption(formLabels[key] || fields[key])}
        </Label>
        <If
          when={key === "format"}
          else={
            <View style={{ ...row, gap: 2 }}>
              <Field
                label={fields[key]}
                value={texts()[key] || ""}
                change={(text) => changeText(key, text)}
                placeholder={key === "pattern" ? "^[A-Za-z0-9_-]+" : undefined}
                style={{ flex: 1, height: 29 }}
              />
              <If when={key === "example"}>
                {() => (
                  <FormExamplePicker
                    examples={presetExamples()}
                    select={(value) => changeText(key, value)}
                  />
                )}
              </If>
            </View>
          }
        >
          {() => (
            <>
              <Choice
                label="选择格式"
                value={
                  customFormat() ? customFormatOption : texts().format || ""
                }
                options={[
                  { value: "", label: "请选择" },
                  ...formatOptions().map((value) => ({ value, label: value })),
                  ...(texts().format &&
                  !formatOptions().includes(texts().format)
                    ? [{ value: texts().format, label: texts().format }]
                    : []),
                  { value: customFormatOption, label: "自定义格式…" },
                ]}
                style={{
                  height: 29,
                  backgroundColor: colors().bg,
                  borderRadius: 4,
                }}
                popupMinWidth={178}
                change={(value) => {
                  customFormat.set(value === customFormatOption);
                  if (value !== customFormatOption) changeText("format", value);
                }}
              />
              <If when={customFormat()}>
                {() => (
                  <Field
                    label="自定义格式"
                    value={texts().format || ""}
                    change={(text) => changeText("format", text)}
                    style={{ height: 29 }}
                  />
                )}
              </If>
            </>
          )}
        </If>
      </View>
    );
  }

  return (
    <DropdownPopover
      open={open()}
      onOpenChange={(e) => {
        if (e.open) reset();
        open.set(e.open);
      }}
      align="end"
      popupStyle={{
        ...(p.formField
          ? { width: Math.min(414, windowSize().width - 24) }
          : popup()),
        padding: 10,
      }}
      trigger={
        <Button
          id={
            (p.formField ? "debug-form-settings-" : "mock-field-settings-") +
            p.id
          }
          title={caption("高级设置")}
          icon="field-settings"
          size={12}
          color={open() || hasConstraints() ? colors().blue : colors().muted}
          style={{
            width: 22,
            height: 22,
            paddingHorizontal: 0,
            borderRadius: 4,
            borderWidth: 1,
            borderColor:
              open() || hasConstraints() ? colors().blue : colors().line,
            backgroundColor:
              open() || hasConstraints() ? colors().soft : colors().surface,
          }}
          hoverStyle={{
            backgroundColor:
              open() || hasConstraints() ? colors().soft : colors().subtle,
            borderColor:
              open() || hasConstraints() ? colors().blue : colors().edge,
          }}
        />
      }
    >
      <View testID="mock-field-settings-popover" style={{ gap: 8 }}>
        <If when={!p.formField}>
          {() => (
            <SegmentedTabs
              items={tabs}
              selected={tab()}
              onSelect={selectTab}
              label="字段高级设置"
            />
          )}
        </If>
        <If
          when={tab() === "source"}
          else={
            <Scroll
              style={
                p.formField
                  ? { maxHeight: Math.min(420, windowSize().height * 0.62) }
                  : { height: Math.min(385, windowSize().height * 0.47) }
              }
            >
              <View style={{ gap: 8, padding: 4 }}>
                {typePicker()}
                <If
                  when={p.formField}
                  else={
                    <>
                      <View style={{ ...row, flexWrap: "wrap", gap: 5 }}>
                        {presence()}
                        {enumToggles()}
                      </View>
                      {mockInput()}
                      <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                        <Each of={visibleKeywords()} key={(key) => key}>
                          {(key) => (
                            <View
                              style={{
                                gap: 3,
                                width: optionalFields.includes(key())
                                  ? "100%"
                                  : "48%",
                              }}
                            >
                              <Label size={12} color={colors().secondary}>
                                {caption(fields[key()])}
                              </Label>
                              <Field
                                label={fields[key()]}
                                value={texts()[key()] || ""}
                                change={(text) => changeText(key(), text)}
                              />
                            </View>
                          )}
                        </Each>
                      </View>
                      <Field
                        label="字段描述"
                        placeholder="字段描述"
                        value={data().description || ""}
                        change={(description) => patch({ description })}
                      />
                    </>
                  }
                >
                  {() => (
                    <>
                      {presence()}
                      <View
                        style={{
                          borderBottomWidth: 1,
                          borderColor: colors().line,
                        }}
                      />
                      {enumToggles()}
                      <View style={{ gap: 3 }}>
                        <Label size={12} color={colors().muted}>
                          Mock
                        </Label>
                        {mockInput()}
                      </View>
                      <View
                        style={{
                          ...row,
                          alignItems: "flex-start",
                          flexWrap: "wrap",
                          gap: 7,
                        }}
                      >
                        <Each of={formKeywords()} key={(key) => key}>
                          {(key) => formKeyword(key())}
                        </Each>
                      </View>
                    </>
                  )}
                </If>
              </View>
            </Scroll>
          }
        >
          {() => (
            <CodeField
              id="mock-field-source"
              label="字段 JSON Schema"
              language="json"
              value={raw()}
              change={raw.set}
              style={{
                height: Math.min(360, windowSize().height * 0.47),
              }}
            />
          )}
        </If>
        <If when={error()}>
          {() => (
            <Label wrap color={colors().red}>
              {error()}
            </Label>
          )}
        </If>
        <View style={{ ...row, justifyContent: "flex-end", gap: 7 }}>
          <If when={p.formField}>
            {() => (
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                <Button
                  label={tab() === "basic" ? "编辑源码" : "基础设置"}
                  onPress={() =>
                    selectTab(tab() === "basic" ? "source" : "basic")
                  }
                />
              </View>
            )}
          </If>
          <Button label={caption("取消")} onPress={() => open.set(false)} />
          <Button
            id="mock-field-settings-apply"
            label={caption("应用字段设置")}
            primary
            onPress={apply}
          />
        </View>
      </View>
    </DropdownPopover>
  );
}
