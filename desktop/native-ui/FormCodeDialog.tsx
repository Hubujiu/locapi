import { codeFormatColor } from "./code-format-colors";
import {
  Clipboard,
  Scroll,
  View,
  cleanup,
  computed,
  effect,
  signal,
  windowSize,
} from "nsh";
import { CodeEditor } from "./CodeEditor";
import { strToU8, zipSync } from "fflate";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { formFileRepresentation } from "../../src/shared/form-field-types.js";
import {
  Button,
  caption,
  Choice,
  Field,
  Glyph,
  Label,
  Toggle,
  TooltipBubble,
  colors,
  points,
  row,
} from "./controls";
import { bulkValue, formCodeSchema } from "./form-bulk-model";
import { ShareWindow } from "./ShareWindow";
import { EditorColumns } from "./EditorColumns";
import { modelPreviewMarks } from "./code-colors";
import type { RecordData, Workspace } from "./workspace";

type Options = Record<string, string | boolean>;
export type ModelCodePreferences = {
  language: string;
  optionsByLanguage: Record<string, Options>;
};
type CodeFormat = {
  value: string;
  label: string;
  options: Array<{
    key: string;
    label: string;
    initial: string | boolean;
    choices?: [string, string][];
    hint?: string;
  }>;
};
type SourceFile = { name: string; text: string };

export function FormCodeDialog(
  p: {
    w: Workspace;
    close: () => void;
  } & (
    | {
        rows: RecordData[];
        schema?: never;
        idPrefix?: never;
        defaultModelName?: never;
        onImportParameters?: () => void;
        preferences?: never;
        onPreferences?: never;
        previewId?: never;
      }
    | {
        rows?: never;
        schema: RecordData | boolean;
        idPrefix: string;
        defaultModelName?: string;
        onImportParameters?: never;
        preferences?: ModelCodePreferences;
        onPreferences?: (preferences: ModelCodePreferences) => void;
        previewId?: string;
      }
  ),
) {
  const schemaMode = p.schema !== undefined;
  const prefix = p.idPrefix || "debug-form";
  const formats = signal<CodeFormat[]>([]);
  const language = signal(p.preferences?.language ?? (schemaMode ? "typescript" : "cjson"));
  const name = signal(p.defaultModelName || "EmployeeInfo");
  const fields = signal<Record<string, Options>>(p.preferences?.optionsByLanguage ?? {});
  const result = signal<SourceFile[]>([]);
  const selected = signal("");
  const copied = signal("");
  const error = signal("");
  const loading = signal(true);
  const format = () => formats().find((entry) => entry.value === language());
  const options = () => fields()[language()] ?? {};
  const current = () =>
    result().find((file) => file.name === selected()) ?? result()[0];
  const schema = p.schema ?? {
    ...formCodeSchema(p.rows),
    additionalProperties: false,
  };
  const project = p.w.project();
  const components = {
    ...Object.fromEntries(
      (project?.dictionary || [])
        .filter((model: RecordData) => model.id && model.schema !== undefined)
        .map((model: RecordData) => [model.id, model.schema]),
    ),
    ...project?.openapiComponents?.schemas,
    ...(typeof schema === "object" ? schema.components?.schemas : undefined),
  };
  const codeSchema =
    typeof schema === "object" && Object.keys(components).length &&
    JSON.stringify(schema).includes('"#/components/schemas/')
      ? { ...schema, components: { ...schema.components, schemas: components } }
      : schema;
  const formRows = (p.rows || []).filter((entry) => entry.key);
  const examples = new Map<string, string[]>();
  for (const entry of formRows) {
    if (formFileRepresentation(entry)) continue;
    const values = examples.get(entry.key) ?? [];
    if (values.length < 16) values.push(bulkValue(entry));
    examples.set(entry.key, values);
  }
  const samples = examples.size
    ? Array.from(
        {
          length: Math.max(
            ...Array.from(examples.values(), (values) => values.length),
          ),
        },
        (_, index) =>
          JSON.stringify(
            Object.fromEntries(
              Array.from(examples, ([key, values]) => [
                key,
                values[index] ?? values[0],
              ]),
            ),
          ),
      )
    : [];
  const preserveDefinitions = formRows.some(
    (entry) =>
      entry.schema !== undefined ||
      entry.required !== undefined ||
      entry.description ||
      formFileRepresentation(entry),
  );
  const inferKeys = formRows
    .filter(
      (entry) => entry.schema === undefined && !formFileRepresentation(entry),
    )
    .map((entry) => entry.key);
  let live = true;
  cleanup(() => {
    live = false;
  });
  const generateCode = p.w.desktop?.formCode;
  if (!generateCode) {
    error.set(caption("模型代码生成服务不可用"));
    loading.set(false);
  }
  void generateCode?.({ schemaMode }).then(
    (available: CodeFormat[]) => {
      if (live) formats.set(available);
    },
    (cause: Error) => {
      if (live) {
        error.set(cause.message);
        loading.set(false);
      }
    },
  );
  effect(() => {
    const target = format();
    if (!target || !generateCode) return;
    const request = {
      format: target.value,
      schemaMode,
      name: name().trim(),
      schema: codeSchema,
      samples,
      inferKeys: preserveDefinitions ? inferKeys : undefined,
      options: options(),
    };
    result.set([]);
    copied.set("");
    error.set("");
    loading.set(true);
    let stale = false;
    const timer = setTimeout(() => {
      void generateCode(request)
        .then(
          (files: SourceFile[]) => {
            if (!stale) result.set(files);
          },
          (cause: Error) => {
            if (!stale) error.set(cause.message);
          },
        )
        .finally(() => {
          if (!stale) loading.set(false);
        });
    }, 100);
    cleanup(() => {
      stale = true;
      clearTimeout(timer);
    });
  });
  function change(key: string, value: Options[string]) {
    fields.set({ ...fields(), [language()]: { ...options(), [key]: value } });
    p.onPreferences?.({ language: language(), optionsByLanguage: fields() });
  }
  function copy() {
    const file = current();
    if (file)
      p.w.act(async () => {
        await Clipboard.write({ text: file.text });
        copied.set(file.text);
      });
  }
  function download() {
    const file = current();
    if (!file) return;
    p.w.act(() => {
      const files = result();
      if (files.length === 1)
        return p.w.desktop.saveFile(
          file.name,
          new Blob([file.text], { type: language() === "schema" ? "application/json" : "text/plain" }),
        );
      const archive = zipSync(
        Object.fromEntries(
          files.map((item) => [item.name, strToU8(item.text)]),
        ),
        { level: 0 },
      );
      return p.w.desktop.saveFile(
        name().trim() + ".zip",
        new Blob([new Uint8Array(archive)], { type: "application/zip" }),
      );
    });
  }
  const controlStyle = () => ({
    width: "100%" as const,
    borderWidth: 1,
    borderColor: colors().line,
    backgroundColor: colors().bg,
  });
  const sidebarWidth = () => (windowSize().width < 650 ? 158 : 240);
  const previewMarks = computed(() => modelPreviewMarks(current()?.text ?? "", language()));
  return (
    <ShareWindow
      title={schemaMode ? "生成模型代码" : "智能转换"}
      width={880}
      height={schemaMode ? 578 : 640}
      splitEditor
      splitStyle={schemaMode ? { paddingTop: 8, paddingBottom: 0 } : undefined}
      form
      cancelLabel={schemaMode ? "取消" : "关闭"}
      action={current() && copied() === current()?.text ? "已复制" : "复制"}
      submitDisabled={!current()}
      submit={copy}
      close={p.close}
    >
      <If when={!schemaMode}>
        {() => (
          <View
            style={{
              ...row,
              gap: 8,
              width: "100%",
              height: 42,
              paddingHorizontal: 11,
              borderRadius: cornerRadius,
              borderWidth: 1,
              borderColor: colors().blue,
              backgroundColor: colors().hover,
            }}
          >
            <Glyph name="generate-code" variant="solid-tint" size={18} color={colors().blue} />
            <Label bold color={colors().blue}>
              参数转 CodeStruct
            </Label>
            <If when={p.onImportParameters}>
              <View style={{ flex: 1 }} />
              <Button id="debug-form-import" label="追加参数…" outline onPress={p.onImportParameters} />
            </If>
          </View>
        )}
      </If>
      <EditorColumns
        id={prefix + "-code-columns"}
        leftWidth={schemaMode ? 252 : sidebarWidth()}
        left={
          <Scroll
            testID={prefix + "-code-settings"}
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: schemaMode ? colors().bg : colors().subtle,
            }}
          >
            <View style={{ gap: schemaMode ? 7 : 12, padding: 12 }}>
              <Choice
                id={prefix + "-code-format"}
                label="代码格式"
                valueColor={codeFormatColor}
                value={language()}
                options={formats()}
                change={(value) => {
                  selected.set("");
                  language.set(value);
                  p.onPreferences?.({ language: value, optionsByLanguage: fields() });
                }}
                style={controlStyle()}
              />
              <View style={{ gap: 5 }}>
                <Label size={12} color={colors().muted}>
                  数据模型名
                </Label>
                <Field
                  id={prefix + "-code-name"}
                  label="数据模型名"
                  value={name()}
                  change={name.set}
                  maxLength={100}
                  style={controlStyle()}
                />
              </View>
              <Each
                of={format()?.options ?? []}
                key={(option) => language() + "/" + option.key}
              >
                {(option) => {
                  const value = () =>
                    options()[option().key] ?? option().initial;
                  const id = () => prefix + "-code-" + option().key;
                  return typeof option().initial === "boolean" ? (
                    <View style={{ ...row, gap: 6 }}>
                      <Toggle
                        id={id()}
                        label={option().label}
                        compact
                        checked={value() === true}
                        change={(next) => change(option().key, next)}
                        tooltip={
                          option().hint ? (
                            <TooltipBubble
                              text={option().hint!}
                              wrap
                              maxWidth={220}
                            />
                          ) : undefined
                        }
                      />
                      <Label wrap size={12} style={{ flex: 1 }}>
                        {option().label}
                      </Label>
                    </View>
                  ) : (
                    <View style={{ gap: 5 }}>
                      <Label wrap size={12} color={colors().muted}>
                        {option().label}
                      </Label>
                      {option().choices ? (
                        <Choice
                          id={id()}
                          label={option().label}
                          value={String(value())}
                          valueTooltip={
                            option().choices!.find(
                              ([choice]) => choice === value(),
                            )?.[1]
                          }
                          style={controlStyle()}
                          options={option().choices!.map(([value, label]) => ({
                            value,
                            label,
                          }))}
                          change={(next) => change(option().key, next)}
                        />
                      ) : (
                        <Field
                          id={id()}
                          label={option().label}
                          value={String(value())}
                          maxLength={512}
                          style={controlStyle()}
                          change={(next) => change(option().key, next)}
                        />
                      )}
                    </View>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        }
        right={
          <View
            style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 10, gap: 6 }}
          >
            <View style={{ ...row, gap: 4 }}>
              <Label bold>预览</Label>
              <View style={{ flex: 1 }} />
              <Button
                id={prefix + "-code-download"}
                title={result().length > 1 ? "下载全部" : "下载代码"}
                icon="export-project"
                disabled={!current() || !p.w.desktop.saveFile}
                onPress={download}
              />
              <Button
                id={prefix + "-code-copy"}
                title={current() && copied() === current()?.text ? "已复制代码" : "复制代码"}
                icon="copy-request"
                disabled={!current()}
                onPress={copy}
              />
            </View>
            <If when={result().length > 1}>
              <Choice
                label="源文件"
                value={current()?.name ?? ""}
                change={selected.set}
                options={result().map((file) => ({
                  value: file.name,
                  label: file.name,
                }))}
              />
            </If>
            <If when={loading() || error()}>
              <Label wrap color={error() ? colors().red : colors().muted}>
                {error() || "正在生成代码…"}
              </Label>
            </If>
            <CodeEditor
              testID={p.previewId ?? prefix + "-model-code"}
              accessibilityLabel="模型代码"
              value={current()?.text ?? ""}
              decorations={previewMarks()}
              highlighting={previewMarks() === undefined}
              language={
                language() === "cjson"
                  ? "c"
                  : language() === "schema"
                    ? "json"
                    : language() === "scala3"
                      ? "scala"
                    : language().startsWith("typescript")
                      ? "typescript"
                      : language()
              }
              readOnly
              softWrap
              lineNumbers={false}
              folding={false}
              indentGuides={false}
              activeLine={false}
              fontSize={points(11.5)}
              lineHeight={points(16)}
              style={{
                flex: 1,
                minHeight: 0,
                borderWidth: 1,
                borderRadius: cornerRadius,
                borderColor: colors().line,
              }}
            />
          </View>
        }
      />
    </ShareWindow>
  );
}
