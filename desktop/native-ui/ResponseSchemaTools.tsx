import { Clipboard, cleanup, computed, effect, reduceMotion, Scroll, signal, View, windowSize, type JSX, type ViewRef } from "nsh";
import { Editor } from "nsh/base";
import { strToU8, zipSync } from "fflate";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { inferSchemaFromJSON } from "../../src/shared/schema-inference.js";
import { nativeModelFormats } from "../../src/shared/model-code-native-options.js";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";
import { modelPreviewMarks } from "./code-colors";
import { adjacentTab } from "./DesignTabs";
import { MockHoverAction, mockBorder, mockChoices } from "./MockConditions";
import { OriginSpringSurface, SPRING_SNAPPY } from "./Motion";
import {
  inferResponseSchema,
  mergeResponseSchema,
  readResponseSchema,
  responseTypeScript,
  type TypeScriptEnumStyle,
} from "./mock-response-tools";
import { ShareWindow } from "./ShareWindow";
import { ShareCheck } from "./SharePicker";
import { modelCodeKeyMap, modelCodePropTypes, modelCodeRuntime, modelCodeSchemaAdapter } from "./model-code-runtime";
import type { Workspace } from "./workspace";

export type SchemaToolKind = "raw" | "preview" | "code" | "import";
export type SchemaCodePreferences = {
  language: string;
  useInterface: boolean;
  readonlyMembers: boolean;
  namedUnions: boolean;
  enumStyle: TypeScriptEnumStyle;
  runtime: boolean;
  validate: boolean;
  camelProperties: boolean;
  python?: {
    version: string;
    classesOnly: boolean;
    pythonNames: boolean;
    pydantic: boolean;
  };
  javascript?: typeof defaultJavaScriptOptions;
  go?: typeof defaultGoOptions;
  java?: typeof defaultJavaOptions;
  kotlin?: typeof defaultKotlinOptions;
  rust?: typeof defaultRustOptions;
  nativeFormats?: Record<string, Record<string, string | boolean>>;
};

const defaultPythonOptions = {
  version: "3.6",
  classesOnly: false,
  pythonNames: true,
  pydantic: false,
};
const defaultJavaScriptOptions = {
  acronyms: "pascal",
  converters: "top-level",
  input: "json",
  validate: true,
  ignoreUnknown: false,
};
const defaultGoOptions = {
  packageName: "main",
  tags: "json",
  mode: "full",
  split: false,
  omitEmpty: false,
};
const defaultJavaOptions = {
  packageName: "io.quicktype",
  array: "array",
  dates: "java8",
  acronyms: "pascal",
  typesOnly: false,
  lombok: false,
  annotations: true,
};
const defaultKotlinOptions = { packageName: "quicktype", framework: "klaxon", acronyms: "pascal" };
const defaultRustOptions = {
  density: "dense",
  visibility: "private",
  edition: "2018",
  debug: false,
  clone: false,
  equality: false,
  skipNone: false,
  comments: true,
};
const rustChecks = [
  { key: "debug", label: "派生 Debug" },
  { key: "clone", label: "派生 Clone" },
  { key: "equality", label: "派生 PartialEq" },
  { key: "comments", label: "前置注释" },
  { key: "skipNone", label: "跳过空 Option" },
] as const;
const acronymOptions = mockChoices([["original", "Original"], ["pascal", "Pascal"], ["camel", "Camel"], ["lowerCase", "Lower Case"]]);

function NativeModelOptions(p: {
  format: (typeof nativeModelFormats)[string];
  values: Record<string, string | boolean>;
  idPrefix: string;
  change: (key: string, value: string | boolean) => void;
}) {
  const expanded = signal(false);
  const renderOption = (option: (typeof p.format.options)[number]) => {
    const systemTextVersion = () => option.key === "csharp-version" && p.values.framework === "SystemTextJson";
    const value = () => systemTextVersion() ? "8" : p.values[option.key] ?? option.initial;
    const label = () => caption(option.label);
    const id = p.idPrefix + "-code-" + option.key;
    if (typeof option.initial === "boolean")
      return (
        <View style={{ ...row, gap: 6, minHeight: 32 }}>
          <ShareCheck label={label()} on={value() === true}
            change={() => p.change(option.key, value() !== true)} />
          <Label>{label()}</Label>
        </View>
      );
    return (
      <View style={{ gap: 3, width: 148 }}>
        <Label color={colors().muted} size={11}>{label()}</Label>
        {option.choices ? (
          <Choice id={id} label={label()} options={mockChoices(systemTextVersion() ? [["8", "8"]] : option.choices)}
            value={String(value())} change={(text) => p.change(option.key, text)} disabled={systemTextVersion()}
            style={{ width: 148, borderWidth: 1, borderColor: colors().edge }} />
        ) : (
          <Field id={id} label={label()} value={String(value())}
            placeholder={option.placeholder ? caption(option.placeholder) : undefined}
            change={(text) => p.change(option.key, text)} maxLength={option.limit} />
        )}
      </View>
    );
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ ...row, alignItems: "flex-end", gap: 8, flexWrap: "wrap" }}>
        <Each of={p.format.options.filter((option) => p.format.primary.includes(option.key))} key={(option) => option.key}>
          {(option) => renderOption(option())}
        </Each>
        <If when={p.format.options.some((option) => !p.format.primary.includes(option.key))}>
          <Button id={p.idPrefix + "-code-advanced"}
            label={caption(expanded() ? "收起生成选项" : "更多生成选项")}
            outline onPress={() => expanded.set(!expanded())} />
        </If>
      </View>
      <If when={expanded()}>
        <OriginSpringSurface fromScale={1} offsetY={4} spring={SPRING_SNAPPY}>
          <Scroll style={{ height: Math.min(windowSize().width <= 600 ? 88 : 144, p.format.advancedHeight ?? 144), borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
            <View style={{ ...row, padding: 8, gap: 8, flexWrap: "wrap" }}>
              <Each of={p.format.options.filter((option) => !p.format.primary.includes(option.key))} key={(option) => option.key}>
                {(option) => renderOption(option())}
              </Each>
            </View>
          </Scroll>
        </OriginSpringSurface>
      </If>
    </View>
  );
}

export type BodyTabItem = { key: string; label: string; id?: string };

const importFormats = mockChoices([
  ["json", "JSON"],
  ["xml", "XML"],
  ["schema", "JSON Schema"],
  ["ddl", "建表 SQL (DDL)"],
]);

const dumpJson = (value: unknown) => JSON.stringify(value, null, 2) || "";
const defaultSchema = () => ({ type: "object", properties: {} });
const codeBoxStyle = { height: 268, minHeight: 140, borderWidth: 1 };

export function ResponseBodyHeader(p: {
  tabs: readonly BodyTabItem[];
  selected: string;
  onSelect: (key: string) => void;
  label: string;
  hovered: boolean;
  extra?: JSX.Element;
  tools?: {
    idPrefix: string;
    onRaw?: () => void;
    onPreview?: () => void;
    onCode?: () => void;
    onImport?: () => void;
    onFind?: () => void;
  };
}) {
  const buttons = new Map<string, ViewRef>();
  const hoveredTab = signal("");
  function select(key: string) {
    p.onSelect(key);
    buttons.get(key)?.focus();
  }
  return (
    <View
      style={{
        ...row,
        flexWrap: "wrap",
        gap: 6,
        minHeight: 42,
        paddingHorizontal: 14,
        paddingVertical: 5,
        borderBottomWidth: 1,
        borderColor: colors().line,
        backgroundColor: colors().surface,
      }}
    >
      <View
        role="tablist"
        accessibilityLabel={caption(p.label)}
        style={{ ...row, gap: 16 }}
      >
        <Each of={p.tabs} key={(item) => item.key}>
          {(item) => {
            const active = () => p.selected === item().key;
            return (
              <View
                testID={item().id}
                ref={(v) =>
                  v ? buttons.set(item().key, v) : buttons.delete(item().key)
                }
                role="tab"
                accessibilityLabel={caption(item().label)}
                accessibilityState={{ selected: active() }}
                focusable={active()}
                captureKeys={["ArrowLeft", "ArrowRight", "Home", "End"]}
                onKeyDown={(e) => {
                  const target = adjacentTab(
                    p.tabs.map((tab) => tab.key),
                    item().key,
                    e.key,
                  );
                  if (target) select(target);
                }}
                onPress={() => select(item().key)}
                onMouseEnter={() => hoveredTab.set(item().key)}
                onMouseLeave={() => {
                  if (hoveredTab() === item().key) hoveredTab.set("");
                }}
                style={{
                  ...row,
                  height: 28,
                  paddingHorizontal: 2,
                  borderRadius: cornerRadius,
                  cursor: "pointer",
                }}
                focusVisibleStyle={{
                  outlineWidth: 2,
                  outlineColor: colors().blue,
                  outlineOffset: 2,
                }}
              >
                <Label
                  size={13}
                  color={
                    active()
                      ? colors().text
                      : hoveredTab() === item().key
                        ? colors().secondary
                        : colors().muted
                  }
                  style={{
                    fontWeight: active() ? "500" : "400",
                    transitionProperty: reduceMotion() ? "none" : "color",
                    transitionDuration: 120,
                  }}
                >
                  {caption(item().label)}
                </Label>
              </View>
            );
          }}
        </Each>
      </View>
      {p.extra}
      <View style={{ flex: 1, minWidth: 8 }} />
      <If when={p.tools}>
        {() => (
          <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
            <If when={p.tools?.onRaw}>
              {() => (
                <MockHoverAction
                  id={p.tools!.idPrefix + "-raw"}
                  visible={p.hovered}
                  icon="edit"
                  title="Raw 编辑"
                  label="Raw 编辑"
                  onPress={() => p.tools!.onRaw!()}
                />
              )}
            </If>
            <If when={p.tools?.onPreview}>
              {() => (
                <MockHoverAction
                  id={p.tools!.idPrefix + "-preview"}
                  visible={p.hovered}
                  icon="preview"
                  title="预览"
                  label="预览"
                  onPress={() => p.tools!.onPreview!()}
                />
              )}
            </If>
            <If when={p.tools?.onCode}>
              {() => (
                <MockHoverAction
                  id={p.tools!.idPrefix + "-code"}
                  visible={p.hovered}
                  icon="▤"
                  title="生成代码"
                  label="生成代码"
                  onPress={() => p.tools!.onCode!()}
                />
              )}
            </If>
            <If when={p.tools?.onImport}>
              {() => (
                <MockHoverAction
                  id={p.tools!.idPrefix + "-import"}
                  visible={p.hovered}
                  icon="import-project"
                  title="智能导入"
                  label="智能导入"
                  pill
                  color={colors().text}
                  onPress={() => p.tools!.onImport!()}
                />
              )}
            </If>
            <If when={p.tools?.onFind}>
              {() => (
                <MockHoverAction
                  id={p.tools!.idPrefix + "-find"}
                  visible={p.hovered}
                  icon="search"
                  title="查找替换"
                  onPress={() => p.tools!.onFind!()}
                />
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

export function ResponseSchemaToolDialog(p: {
  w: Workspace;
  tool: SchemaToolKind;
  idPrefix: string;
  schema: any;
  fallbackBody?: string;
  defaultModelName?: string;
  modelCodePreferences?: SchemaCodePreferences;
  onCodePreferences?: (value: SchemaCodePreferences) => void;
  previewText?: string;
  previewHeading?: string;
  previewMeta?: string;
  previewLanguage?: string;
  previewBusy?: boolean;
  onRefreshPreview?: () => void;
  onApplySchema?: (schema: any) => void;
  close: () => void;
}) {
  const raw = signal(dumpJson(p.schema ?? defaultSchema()));
  const source = signal("");
  const format = signal("json");
  const merge = signal("merge");
  const inferred = signal<any>(undefined);
  const name = signal(p.defaultModelName || "ResponseModel");
  const codePreferences = signal<SchemaCodePreferences>(p.modelCodePreferences ?? {
    language: "typescript",
    useInterface: false,
    readonlyMembers: false,
    namedUnions: false,
    enumStyle: "literal",
    runtime: false,
    validate: true,
    camelProperties: false,
  });
  const language = () => codePreferences().language;
  const modelCodeOptions = !!p.onCodePreferences;
  const pythonAvailable = modelCodeOptions && !!p.w.desktop?.generatePythonModel;
  const javascriptAvailable = modelCodeOptions && !!p.w.desktop?.generateJavaScriptModel;
  const modelFilesAvailable = modelCodeOptions && !!p.w.desktop?.generateModelFiles;
  const codeFormats = mockChoices([
    ["typescript", "TypeScript"],
    ...(modelCodeOptions ? [["zod", "TypeScript Zod"], ["effect", "TypeScript Effect Schema"]] : []),
    ...(javascriptAvailable ? [["javascript", "JavaScript"]] : []),
    ...(modelCodeOptions ? [["prop-types", "JavaScript PropTypes"]] : []),
    ...(pythonAvailable ? [["python", "Python"]] : []),
    ...(modelFilesAvailable ? [["go", "Go"], ["java", "Java"], ["kotlin", "Kotlin"], ["rust", "Rust"]] : []),
    ...(modelFilesAvailable ? Object.entries(nativeModelFormats).map(([key, format]) => [key, format.label]) : []),
    ["schema", "JSON Schema"],
  ]);
  const adapter = () => {
    const format = language();
    return format === "zod" || format === "effect" ? format : undefined;
  };
  const pythonOptions = () => codePreferences().python ?? defaultPythonOptions;
  const javascriptOptions = () => codePreferences().javascript ?? defaultJavaScriptOptions;
  const goOptions = () => codePreferences().go ?? defaultGoOptions;
  const javaOptions = () => codePreferences().java ?? defaultJavaOptions;
  const kotlinOptions = () => codePreferences().kotlin ?? defaultKotlinOptions;
  const rustOptions = () => codePreferences().rust ?? defaultRustOptions;
  const nativeFormat = () => Object.hasOwn(nativeModelFormats, language()) ? nativeModelFormats[language()] : undefined;
  const nativeOptions = () => codePreferences().nativeFormats?.[language()] ?? {};
  const resolveCodeSchema = () => {
    let target = p.schema;
    if (target === undefined) {
      try {
        target = inferSchemaFromJSON(p.fallbackBody || "{}");
      } catch {
        target = defaultSchema();
      }
    }
    if (
      !target ||
      typeof target !== "object" ||
      Array.isArray(target) ||
      target.components
    )
      return target;
    const schemas = p.w.project()?.openapiComponents?.schemas;
    if (!schemas || !Object.keys(schemas).length) return target;
    try {
      if (!JSON.stringify(target).includes("#/components/schemas/"))
        return target;
    } catch {
      return target;
    }
    return { ...target, components: { schemas } };
  };
  const nativeCodeRequest = computed(() => {
    const format = language();
    const schema = resolveCodeSchema() ?? defaultSchema();
    if (format === "python" && pythonAvailable)
      return { format, schema, name: name().trim(), options: pythonOptions() };
    if (format === "javascript" && javascriptAvailable)
      return { format, schema, name: name().trim(), options: javascriptOptions() };
    if (format === "go" && modelFilesAvailable)
      return { format, schema, name: name().trim(), options: goOptions() };
    if (format === "java" && modelFilesAvailable)
      return { format, schema, name: name().trim(), options: javaOptions() };
    if (format === "kotlin" && modelFilesAvailable)
      return { format, schema, name: name().trim(), options: kotlinOptions() };
    if (format === "rust" && modelFilesAvailable)
      return { format, schema, name: name().trim(), options: rustOptions() };
    if (nativeFormat() && modelFilesAvailable) {
      const options = nativeOptions();
      return { format, schema, name: name().trim(), options: options.framework === "SystemTextJson" ? { ...options, "csharp-version": "8" } : options };
    }
  });
  const nativeCodeResult = signal<{
    request: NonNullable<ReturnType<typeof nativeCodeRequest>>;
    value: string;
    error: string;
    files?: Array<{ name: string; text: string }>;
  }>();
  const selectedFile = signal("");
  const currentFiles = () => {
    const result = nativeCodeResult();
    return result && result.request === nativeCodeRequest() ? result.files ?? [] : [];
  };
  const currentFile = () => currentFiles().find((file) => file.name === selectedFile()) ?? currentFiles()[0];
  const schemaFilename = p.onCodePreferences && p.defaultModelName
    ? p.defaultModelName + ".schema.json"
    : "model.schema.json";
  const filename = () => {
    const format = language();
    if (format === "schema") return schemaFilename;
    if (format === "python") return name().trim() + ".py";
    if (format === "javascript") return name().trim() + ".cjs";
    if (format === "prop-types") return name().trim() + ".prop-types.mjs";
    if (format === "go" || format === "java" || format === "kotlin" || format === "rust" || nativeFormat())
      return currentFile()?.name ?? "";
    if (format === "zod" || format === "effect") return name().trim() + "." + format + ".ts";
    return name().trim() + ".ts";
  };
  const copiedCode = signal("");
  const error = signal("");
  const busy = signal(false);
  function updateCodePreferences(changes: Partial<SchemaCodePreferences>) {
    const next = { ...codePreferences(), ...changes };
    codePreferences.set(next);
    p.onCodePreferences?.(next);
  }
  function updatePythonOptions(changes: Partial<typeof defaultPythonOptions>) {
    updateCodePreferences({ python: { ...pythonOptions(), ...changes } });
  }
  function updateJavaScriptOptions(changes: Partial<typeof defaultJavaScriptOptions>) {
    updateCodePreferences({ javascript: { ...javascriptOptions(), ...changes } });
  }
  function updateGoOptions(changes: Partial<typeof defaultGoOptions>) {
    updateCodePreferences({ go: { ...goOptions(), ...changes } });
  }
  function updateJavaOptions(changes: Partial<typeof defaultJavaOptions>) {
    updateCodePreferences({ java: { ...javaOptions(), ...changes } });
  }
  function updateKotlinOptions(changes: Partial<typeof defaultKotlinOptions>) {
    updateCodePreferences({ kotlin: { ...kotlinOptions(), ...changes } });
  }
  function updateRustOptions(changes: Partial<typeof defaultRustOptions>) {
    updateCodePreferences({ rust: { ...rustOptions(), ...changes } });
  }

  effect(() => {
    const request = nativeCodeRequest();
    if (!request) return;
    let canceled = false;
    cleanup(() => { canceled = true; });
    if (!/^[A-Za-z_]\w{0,99}$/.test(request.name)) {
      const error = request.format === "python" ? "请输入有效的 Python 模型名称"
        : request.format === "javascript" ? "请输入有效的 JavaScript 模型名称" : "请输入有效的模型代码名称";
      nativeCodeResult.set({ request, value: "", error });
      return;
    }
    void Promise.resolve().then(() => {
      if (request.format === "python") return p.w.desktop.generatePythonModel(request);
      if (request.format === "javascript") return p.w.desktop.generateJavaScriptModel(request);
      return p.w.desktop.generateModelFiles(request);
    }).then(
      (output: string | Array<{ name: string; text: string }>) => {
        if (!canceled) nativeCodeResult.set({
          request,
          value: typeof output === "string" ? output : "",
          files: typeof output === "string" ? undefined : output,
          error: "",
        });
      },
      (cause: Error) => {
        if (!canceled) nativeCodeResult.set({ request, value: "", error: cause.message });
      },
    );
  });

  function guard(action: () => void | Promise<void>) {
    error.set("");
    Promise.resolve()
      .then(action)
      .catch((e) => error.set((e as Error).message));
  }

  async function infer() {
    const input = source();
    const kind = format();
    busy.set(true);
    try {
      const next = await inferResponseSchema(p.w, kind, input);
      if (source() === input && format() === kind) {
        inferred.set(
          merge() === "merge" && p.schema !== undefined
            ? mergeResponseSchema(p.schema, next)
            : next,
        );
      }
    } finally {
      busy.set(false);
    }
  }

  const generated = computed(() => {
    if (["python", "javascript", "go", "java", "kotlin", "rust"].includes(language()) || nativeFormat()) {
      const result = nativeCodeResult();
      if (!result || result.request !== nativeCodeRequest()) return { value: "", error: "" };
      return { value: currentFile()?.text ?? result.value, error: result.error };
    }
    try {
      const target = resolveCodeSchema();
      if (language() === "schema") return { value: dumpJson(target), error: "" };
      const preferences = codePreferences();
      const modelName = name().trim();
      if (language() === "prop-types")
        return { value: modelCodePropTypes(target, modelName, javascriptOptions()), error: "" };
      const format = adapter();
      if (format) {
        const declaration = responseTypeScript(target, modelName, { descriptions: true });
        return { value: modelCodeSchemaAdapter(declaration, target, modelName, format), error: "" };
      }
      const camelProperties = preferences.runtime && preferences.camelProperties;
      const map = camelProperties ? modelCodeKeyMap(target) : undefined;
      const declaration = responseTypeScript(target, modelName, {
        useInterface: preferences.useInterface,
        readonly: preferences.readonlyMembers,
        descriptions: modelCodeOptions,
        namedUnions: preferences.namedUnions,
        enumStyle: preferences.enumStyle,
        camelProperties,
      });
      return {
        value: preferences.runtime
          ? modelCodeRuntime(declaration, target, modelName, { validate: preferences.validate, map })
          : declaration,
        error: "",
      };
    } catch (e) {
      return { value: "", error: (e as Error).message };
    }
  });
  const previewMarks = computed(() => modelPreviewMarks(generated().value, language()));

  function submit() {
    if (p.tool === "raw") {
      p.onApplySchema?.(readResponseSchema(raw()));
      p.close();
      return;
    }
    if (p.tool === "import") {
      if (inferred() === undefined) throw Error("请先生成导入预览");
      p.onApplySchema?.(inferred());
      p.close();
      return;
    }
    p.close();
  }

  const title = () =>
    p.tool === "raw"
      ? "Raw 编辑"
      : p.tool === "import"
        ? "智能导入"
        : p.tool === "code"
          ? "生成模型代码"
          : p.previewHeading || "响应预览";

  const codeEditorId = () =>
    p.idPrefix === "mock-response" ? "mock-model-code" : p.idPrefix + "-model-code";
  const previewEditorId = () =>
    p.idPrefix === "mock-response"
      ? "mock-response-editor-preview"
      : p.idPrefix + "-preview-output";
  const readOnly = p.tool === "preview" || p.tool === "code";

  return (
    <ShareWindow
      title={caption(title())}
      width={820}
      height={540}
      form={!readOnly}
      splitEditor={readOnly}
      locked={busy() || !!p.previewBusy}
      action={caption(readOnly ? "返回" : "确定")}
      close={p.close}
      submit={() => guard(submit)}
    >
      <If when={p.tool === "raw"}>
        {() => (
          <Field
            id={p.idPrefix + "-raw-input"}
            label="响应 JSON Schema"
            value={raw()}
            change={raw.set}
            multiline
            style={{ ...codeBoxStyle, height: 320, fontFamily: "monospace" }}
          />
        )}
      </If>
      <If when={p.tool === "preview"}>
        {() => (
          <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <If when={p.previewMeta}>
              {() => (
                <Label size={12} color={colors().secondary} wrap>
                  {p.previewMeta}
                </Label>
              )}
            </If>
            <If when={p.onRefreshPreview}>
              {() => (
                <View style={{ ...row, justifyContent: "space-between" }}>
                  <Label size={12} color={colors().muted}>
                    {caption("Mock 返回预览")}
                  </Label>
                  <Button
                    label={caption("刷新")}
                    icon="restart"
                    size={12}
                    disabled={!!p.previewBusy}
                    onPress={() => p.onRefreshPreview?.()}
                  />
                </View>
              )}
            </If>
            <Editor
              testID={previewEditorId()}
              accessibilityLabel={caption(p.previewHeading || "响应预览")}
              value={p.previewText || ""}
              language={p.previewLanguage || "json"}
              readOnly
              softWrap
              style={{
                flex: 1,
                minHeight: 0,
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
              }}
            />
          </View>
        )}
      </If>
      <If when={p.tool === "code"}>
        {() => (
          <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Choice
                id={p.idPrefix + "-code-format"}
                label={caption("代码格式")}
                options={codeFormats}
                value={language()}
                change={(value) => updateCodePreferences({ language: value })}
                style={{
                  width: modelCodeOptions ? 202 : 138,
                  borderWidth: 1,
                  borderColor: colors().edge,
                }}
              />
              <If when={language() !== "schema"}>
                {() => (
                  <Field
                    id={p.idPrefix + "-code-name"}
                    label={caption("模型名称")}
                    value={name()}
                    change={name.set}
                    maxLength={100}
                    style={{ width: 180 }}
                  />
                )}
              </If>
              <View style={{ flex: 1 }} />
              <View style={{ ...row, gap: 8, flexShrink: 0 }}>
                <Button
                  id={p.idPrefix + "-code-copy"}
                  label={caption(generated().value && copiedCode() === generated().value ? "已复制代码" : "复制代码")}
                  outline
                  disabled={!generated().value}
                  onPress={() => p.w.act(async () => {
                    const value = generated().value;
                    await Clipboard.write({ text: value });
                    copiedCode.set(value);
                  })}
                />
                <If when={p.w.desktop?.saveFile}>
                  {() => (
                    <Button
                      id={p.idPrefix + "-code-download"}
                      label={caption(currentFiles().length > 1 ? "下载全部" : "下载代码")}
                      outline
                      disabled={!generated().value}
                      onPress={() =>
                        p.w.act(() => {
                          const files = currentFiles();
                          if (files.length > 1) {
                            const entries = Object.fromEntries(files.map((file) => [file.name, strToU8(file.text)]));
                            const archive = new Uint8Array(zipSync(entries, { level: 0 }));
                            return p.w.desktop.saveFile(name().trim() + ".zip",
                              new Blob([archive], { type: "application/zip" }));
                          }
                          return p.w.desktop.saveFile(
                            filename(),
                            new Blob([generated().value], {
                              type: language() === "schema" ? "application/json" : "text/plain",
                            }),
                          );
                        })
                      }
                    />
                  )}
                </If>
              </View>
            </View>
            <If when={modelCodeOptions &&
              ((language() === "javascript" && /^[A-Za-z_]\w{0,99}$/.test(name().trim())) ||
                (!!generated().value && ["schema", "zod", "effect", "prop-types"].includes(language())))}>
              <Label wrap color={colors().muted}>{filename()}</Label>
            </If>
            <If when={pythonAvailable && language() === "python"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <Choice
                  id={p.idPrefix + "-code-python-version"}
                  label={caption("Python 版本")}
                  options={mockChoices([["3.5", "3.5"], ["3.6", "3.6"], ["3.7", "3.7"]])}
                  value={pythonOptions().version}
                  change={(version) => updatePythonOptions({ version })}
                  style={{ width: 80, borderWidth: 1, borderColor: colors().edge }}
                />
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("仅生成类")} on={pythonOptions().classesOnly}
                    change={() => updatePythonOptions({ classesOnly: !pythonOptions().classesOnly })} />
                  <Label>{caption("仅生成类")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("Python 属性命名")} on={pythonOptions().pythonNames}
                    change={() => updatePythonOptions({ pythonNames: !pythonOptions().pythonNames })} />
                  <Label>{caption("Python 属性命名")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("使用 Pydantic")} on={pythonOptions().pydantic}
                    change={() => updatePythonOptions({ pydantic: !pythonOptions().pydantic })} />
                  <Label>{caption("使用 Pydantic")}</Label>
                </View>
              </View>
            </If>
            <If when={language() === "javascript" || language() === "prop-types"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <Label>{caption("缩写命名")}</Label>
                  <Choice id={p.idPrefix + "-code-acronyms"} label={caption("缩写命名")}
                    options={acronymOptions}
                    value={javascriptOptions().acronyms}
                    change={(acronyms) => updateJavaScriptOptions({ acronyms })}
                    style={{ width: 108, borderWidth: 1, borderColor: colors().edge }} />
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <Label>{caption("生成范围")}</Label>
                  <Choice id={p.idPrefix + "-code-converters"} label={caption("生成范围")}
                    options={mockChoices([["top-level", "仅根模型"], ["all-objects", "全部对象"]])}
                    value={javascriptOptions().converters}
                    change={(converters) => updateJavaScriptOptions({ converters })}
                    style={{ width: 112, borderWidth: 1, borderColor: colors().edge }} />
                </View>
                <If when={language() === "javascript"}>
                  <View style={{ ...row, gap: 6 }}>
                    <Label>{caption("输入类型")}</Label>
                    <Choice id={p.idPrefix + "-code-javascript-input"} label={caption("输入类型")}
                      options={mockChoices([["json", "JSON 字符串"], ["any", "JavaScript 值"]])}
                      value={javascriptOptions().input}
                      change={(input) => updateJavaScriptOptions({ input })}
                      style={{ width: 123, borderWidth: 1, borderColor: colors().edge }} />
                  </View>
                </If>
              </View>
            </If>
            <If when={language() === "javascript"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("运行时校验")} on={javascriptOptions().validate}
                    change={() => updateJavaScriptOptions({ validate: !javascriptOptions().validate })} />
                  <Label>{caption("运行时校验")}</Label>
                </View>
                <If when={javascriptOptions().validate}>
                  <View style={{ ...row, gap: 6 }}>
                    <ShareCheck label={caption("忽略额外属性")} on={javascriptOptions().ignoreUnknown}
                      change={() => updateJavaScriptOptions({ ignoreUnknown: !javascriptOptions().ignoreUnknown })} />
                    <Label>{caption("忽略额外属性")}</Label>
                  </View>
                </If>
              </View>
            </If>
            <If when={language() === "go" || language() === "java"}>
              <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
                <Label>{caption("包名")}</Label>
                <Field id={p.idPrefix + "-code-package"} label={caption("包名")}
                  value={language() === "go" ? goOptions().packageName : javaOptions().packageName}
                  change={(value) => language() === "go" ? updateGoOptions({ packageName: value }) : updateJavaOptions({ packageName: value })}
                  maxLength={120} style={{ width: 136 }} />
                <If when={language() === "go"}>
                  <Label>{caption("字段标签")}</Label>
                  <Field id={p.idPrefix + "-code-go-tags"} label={caption("字段标签")} value={goOptions().tags}
                    change={(tags) => updateGoOptions({ tags })} maxLength={100} style={{ width: 116 }} />
                  <Choice id={p.idPrefix + "-code-go-mode"} label={caption("生成内容")}
                    value={goOptions().mode} change={(mode) => updateGoOptions({ mode })}
                    options={mockChoices([["full", "类型与转换函数"], ["types", "仅类型"], ["package", "类型与包声明"]])}
                    style={{ width: 139, borderWidth: 1, borderColor: colors().edge }} />
                </If>
                <If when={language() === "java"}>
                  <Choice id={p.idPrefix + "-code-java-array"} label={caption("集合类型")}
                    value={javaOptions().array} change={(array) => updateJavaOptions({ array })}
                    options={mockChoices([["array", "T[]"], ["list", "List<T>"]])}
                    style={{ width: 90, borderWidth: 1, borderColor: colors().edge }} />
                  <Choice id={p.idPrefix + "-code-java-dates"} label={caption("日期类型")}
                    value={javaOptions().dates} change={(dates) => updateJavaOptions({ dates })}
                    options={mockChoices([["java8", "Java 8"], ["legacy", "Legacy"]])}
                    style={{ width: 91, borderWidth: 1, borderColor: colors().edge }} />
                  <Choice id={p.idPrefix + "-code-acronyms"} label={caption("缩写命名")}
                    options={acronymOptions}
                    value={javaOptions().acronyms} change={(acronyms) => updateJavaOptions({ acronyms })}
                    style={{ width: 108, borderWidth: 1, borderColor: colors().edge }} />
                </If>
              </View>
            </If>
            <If when={language() === "go"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("拆分源文件")} on={goOptions().split}
                    change={() => updateGoOptions({ split: !goOptions().split })} />
                  <Label>{caption("拆分源文件")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("选填字段忽略空值")} on={goOptions().omitEmpty}
                    change={() => updateGoOptions({ omitEmpty: !goOptions().omitEmpty })} />
                  <Label>{caption("选填字段忽略空值")}</Label>
                </View>
              </View>
            </If>
            <If when={language() === "java"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("仅类型")} on={javaOptions().typesOnly}
                    change={() => updateJavaOptions({ typesOnly: !javaOptions().typesOnly })} />
                  <Label>{caption("仅类型")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("使用 Lombok")} on={javaOptions().lombok}
                    change={() => updateJavaOptions({ lombok: !javaOptions().lombok })} />
                  <Label>{caption("使用 Lombok")}</Label>
                </View>
                <If when={javaOptions().lombok && !javaOptions().typesOnly}>
                  <View style={{ ...row, gap: 6 }}>
                    <ShareCheck label={caption("复制访问器注解")} on={javaOptions().annotations}
                      change={() => updateJavaOptions({ annotations: !javaOptions().annotations })} />
                    <Label>{caption("复制访问器注解")}</Label>
                  </View>
                </If>
              </View>
            </If>
            <If when={language() === "kotlin"}>
              <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("包名")}</Label>
                  <Field id={p.idPrefix + "-code-package"} label={caption("包名")}
                    value={kotlinOptions().packageName}
                    change={(packageName) => updateKotlinOptions({ packageName })}
                    maxLength={120} style={{ width: 136 }} />
                </View>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("序列化框架")}</Label>
                  <Choice id={p.idPrefix + "-code-kotlin-framework"} label={caption("序列化框架")}
                    value={kotlinOptions().framework} change={(framework) => updateKotlinOptions({ framework })}
                    options={mockChoices([["types", "仅类型"], ["jackson", "Jackson"], ["klaxon", "Klaxon"], ["kotlinx", "Kotlinx"]])}
                    style={{ width: 108, borderWidth: 1, borderColor: colors().edge }} />
                </View>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("缩写命名")}</Label>
                  <Choice id={p.idPrefix + "-code-acronyms"} label={caption("缩写命名")}
                    options={acronymOptions}
                    value={kotlinOptions().acronyms} change={(acronyms) => updateKotlinOptions({ acronyms })}
                    style={{ width: 108, borderWidth: 1, borderColor: colors().edge }} />
                </View>
              </View>
            </If>
            <If when={language() === "rust"}>
              <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("代码密度")}</Label>
                  <Choice id={p.idPrefix + "-code-rust-density"} label={caption("代码密度")}
                    value={rustOptions().density} change={(density) => updateRustOptions({ density })}
                    options={mockChoices([["normal", "常规"], ["dense", "紧凑"]])}
                    style={{ width: 83, borderWidth: 1, borderColor: colors().edge }} />
                </View>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("字段可见性")}</Label>
                  <Choice id={p.idPrefix + "-code-rust-visibility"} label={caption("字段可见性")}
                    value={rustOptions().visibility} change={(visibility) => updateRustOptions({ visibility })}
                    options={mockChoices([["private", "Private"], ["crate", "Crate"], ["public", "Public"]])}
                    style={{ width: 89, borderWidth: 1, borderColor: colors().edge }} />
                </View>
                <View style={{ ...row, gap: 8 }}>
                  <Label>{caption("语言版本")}</Label>
                  <Choice id={p.idPrefix + "-code-rust-edition"} label={caption("语言版本")}
                    value={rustOptions().edition} change={(edition) => updateRustOptions({ edition })}
                    options={mockChoices([["2015", "2015"], ["2018", "2018"]])}
                    style={{ width: 75, borderWidth: 1, borderColor: colors().edge }} />
                </View>
              </View>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <Each of={rustChecks} key={(item) => item.key}>
                  {(item) => (
                    <View style={{ ...row, gap: 6 }}>
                      <ShareCheck label={caption(item().label)} on={rustOptions()[item().key]}
                        change={() => updateRustOptions({ [item().key]: !rustOptions()[item().key] })} />
                      <Label>{caption(item().label)}</Label>
                    </View>
                  )}
                </Each>
              </View>
            </If>
            <Each of={nativeFormat()?.options.length ? [nativeFormat()!] : []} key={(format) => format.label}>
              {(format) => (
                <NativeModelOptions idPrefix={p.idPrefix}
                  format={format()} values={nativeOptions()}
                  change={(key, value) => updateCodePreferences({
                    nativeFormats: { ...codePreferences().nativeFormats, [language()]: { ...nativeOptions(), [key]: value } },
                  })} />
              )}
            </Each>
            <If when={currentFiles().length > 0}>
              <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
                <If when={currentFiles().length > 1}>
                  <Choice id={p.idPrefix + "-code-file"} label={caption("源文件")}
                    options={mockChoices(currentFiles().map((file) => [file.name, file.name]))}
                    value={currentFile()?.name ?? ""} change={selectedFile.set}
                    style={{ width: 240, borderWidth: 1, borderColor: colors().edge }} />
                  <Label color={colors().muted}>{currentFiles().length + " " + caption("个源文件")}</Label>
                </If>
                <If when={currentFiles().length === 1}>
                  <Label wrap color={colors().muted}>{["elm", "haskell"].includes(language()) &&
                    typeof nativeOptions().module === "string" && String(nativeOptions().module).includes(".")
                    ? String(nativeOptions().module).split(".").slice(0, -1).join("/") + "/" + filename()
                    : filename()}</Label>
                </If>
              </View>
            </If>
            <If when={!!nativeCodeRequest() && nativeCodeResult()?.request !== nativeCodeRequest()}>
              <Label color={colors().muted}>{caption(language() === "python" ? "正在生成 Python 代码…" : language() === "javascript" ? "正在生成 JavaScript 代码…" : "正在生成源文件…")}</Label>
            </If>
            <If when={modelCodeOptions && language() === "typescript"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("对象输出用接口")} on={codePreferences().useInterface}
                    change={() => updateCodePreferences({ useInterface: !codePreferences().useInterface })} />
                  <Label>{caption("对象输出用接口")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("只读成员")} on={codePreferences().readonlyMembers}
                    change={() => updateCodePreferences({ readonlyMembers: !codePreferences().readonlyMembers })} />
                  <Label>{caption("只读成员")}</Label>
                </View>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("命名联合类型")} on={codePreferences().namedUnions}
                    change={() => updateCodePreferences({ namedUnions: !codePreferences().namedUnions })} />
                  <Label>{caption("命名联合类型")}</Label>
                </View>
                <Choice
                  id={p.idPrefix + "-code-enum-style"}
                  label={caption("枚举输出")}
                  options={mockChoices([
                    ["literal", "字面量联合"],
                    ["enum", "字符串枚举"],
                    ["single-literal", "单值用字面量"],
                  ])}
                  value={codePreferences().enumStyle}
                  change={(value) => updateCodePreferences({ enumStyle: value as TypeScriptEnumStyle })}
                  style={{ width: 132, borderWidth: 1, borderColor: colors().edge }}
                />
              </View>
            </If>
            <If when={modelCodeOptions && language() === "typescript"}>
              <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
                <View style={{ ...row, gap: 6 }}>
                  <ShareCheck label={caption("生成 JSON 转换器")} on={codePreferences().runtime}
                    change={() => updateCodePreferences({ runtime: !codePreferences().runtime })} />
                  <Label>{caption("生成 JSON 转换器")}</Label>
                </View>
                <If when={codePreferences().runtime}>
                  <View style={{ ...row, gap: 6 }}>
                    <ShareCheck label={caption("运行时校验")} on={codePreferences().validate}
                      change={() => updateCodePreferences({ validate: !codePreferences().validate })} />
                    <Label>{caption("运行时校验")}</Label>
                  </View>
                  <View style={{ ...row, gap: 6 }}>
                    <ShareCheck label={caption("属性转为小驼峰")} on={codePreferences().camelProperties}
                      change={() => updateCodePreferences({ camelProperties: !codePreferences().camelProperties })} />
                    <Label>{caption("属性转为小驼峰")}</Label>
                  </View>
                </If>
              </View>
            </If>
            <If when={generated().error}>
              {() => (
                <View role="alert">
                  <Label wrap color={colors().red}>{caption(generated().error)}</Label>
                </View>
              )}
            </If>
            <Editor
              testID={codeEditorId()}
              accessibilityLabel={caption("模型代码")}
              value={generated().value}
              language={language() === "schema" ? "json" : adapter() || language() === "flow" ? "typescript" : language() === "prop-types" ? "javascript" : language() === "cjson" ? "c" : language()}
              decorations={previewMarks()}
              highlighting={previewMarks() === undefined}
              readOnly
              softWrap
              style={{
                flex: 1,
                minHeight: 0,
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
              }}
            />
          </View>
        )}
      </If>
      <If when={p.tool === "import"}>
        {() => (
          <View style={{ gap: 8 }}>
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Choice
                label="导入格式"
                options={importFormats}
                value={format()}
                change={(type) => {
                  format.set(type);
                  inferred.set(undefined);
                }}
                style={{
                  width: 146,
                  borderWidth: 1,
                  borderColor: colors().edge,
                }}
              />
              <If when={p.schema !== undefined}>
                {() => (
                  <Choice
                    label="覆盖模式"
                    options={mockChoices([
                      ["merge", "智能合并"],
                      ["replace", "完整替换"],
                    ])}
                    value={merge()}
                    change={(mode) => {
                      merge.set(mode);
                      inferred.set(undefined);
                    }}
                    style={{
                      width: 118,
                      borderWidth: 1,
                      borderColor: colors().edge,
                    }}
                  />
                )}
              </If>
              <Button
                id={p.idPrefix + "-import-preview"}
                label="生成导入预览"
                outline
                disabled={!source().trim() || busy()}
                onPress={() => guard(infer)}
              />
            </View>
            <Field
              id={p.idPrefix + "-import-source"}
              label="待导入内容"
              placeholder={caption("粘贴 JSON、XML、JSON Schema 或建表 SQL")}
              value={source()}
              change={(input) => {
                source.set(input);
                inferred.set(undefined);
              }}
              multiline
              style={{ height: 142, fontFamily: "monospace" }}
            />
            <If when={inferred() !== undefined}>
              {() => (
                <Editor
                  accessibilityLabel="导入预览"
                  value={dumpJson(inferred())}
                  language="json"
                  readOnly
                  softWrap
                  style={{ height: 126, ...mockBorder() }}
                />
              )}
            </If>
          </View>
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
