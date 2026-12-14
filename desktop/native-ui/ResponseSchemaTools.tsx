import { codeFormatColor } from "./code-format-colors";
import { signal, View, type JSX, type ViewRef } from "nsh";
import { CodeEditor, CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { inferSchemaFromJSON } from "../../src/shared/schema-inference.js";
import { Button, Choice, Label, caption, colors, points, row } from "./controls";
import { UnderlineTabs } from "./UnderlineTabs";
import { segmentedTabsWidth } from "./SegmentedTabs";
import { MockHoverAction, mockBorder, mockChoices } from "./MockConditions";
import { OriginSpringSurface, SPRING_SNAPPY } from "./Motion";
import {
  inferResponseSchema,
  mergeResponseSchema,
  readResponseSchema,
} from "./mock-response-tools";
import { ShareWindow } from "./ShareWindow";
import { EditorColumns } from "./EditorColumns";
import { FormCodeDialog, type ModelCodePreferences } from "./FormCodeDialog";
import { ResponseSchemaTable } from "./ResponseSchemaTable";
import type { Workspace } from "./workspace";

export type SchemaToolKind = "raw" | "preview" | "code" | "import";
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
  actions?: JSX.Element;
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
      <UnderlineTabs
        label={p.label}
        items={p.tabs}
        value={p.selected}
        onChange={select}
        height={32}
        gap={10}
        tabPadding={6}
        fontSize={13}
        borderBottom={false}
        style={{ width: segmentedTabsWidth(p.tabs) }}
        onBindTab={(key, v) => {
          if (v) buttons.set(key, v);
          else buttons.delete(key);
        }}
      />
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
                  subtleIdle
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
                  subtleIdle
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
                  subtleIdle
                  icon="generate-code"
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
                  subtleIdle
                  icon="schema-smart-import"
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
                  subtleIdle
                  icon="search"
                  title="查找替换"
                  onPress={() => p.tools!.onFind!()}
                />
              )}
            </If>
          </View>
        )}
      </If>
      {p.actions}
    </View>
  );
}

export function ResponseSchemaToolDialog(p: {
  w: Workspace;
  tool: SchemaToolKind;
  idPrefix: string;
  schema: any;
  schemaLabel?: string;
  fallbackBody?: string;
  defaultModelName?: string;
  modelCodePreferences?: ModelCodePreferences;
  onCodePreferences?: (value: ModelCodePreferences) => void;
  previewText?: string;
  previewHeading?: string;
  previewExample?: boolean;
  previewMeta?: string;
  previewLanguage?: string;
  previewBusy?: boolean;
  onRefreshPreview?: () => void;
  onApplySchema?: (schema: any) => void;
  close: () => void;
}) {
  if (p.tool === "code") {
    let schema = p.schema;
    if (schema == null) {
      try {
        schema = inferSchemaFromJSON(p.fallbackBody || "{}");
      } catch {
        schema = defaultSchema();
      }
    }
    return <FormCodeDialog
      w={p.w}
      schema={schema}
      idPrefix={p.idPrefix}
      previewId={p.idPrefix === "mock-response" ? "mock-model-code" : undefined}
      defaultModelName={p.defaultModelName ?? "ResponseModel"}
      preferences={p.modelCodePreferences}
      onPreferences={p.onCodePreferences}
      close={p.close}
    />;
  }
  const raw = signal(dumpJson(p.schema ?? defaultSchema()));
  const source = signal("");
  const format = signal("json");
  const merge = signal("merge");
  const inferred = signal<any>(undefined);
  const error = signal("");
  const busy = signal(false);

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

  function submit(dismiss: () => void) {
    if (p.tool === "raw") {
      p.onApplySchema?.(readResponseSchema(raw()));
      dismiss();
      return;
    }
    if (p.tool === "import") {
      if (inferred() === undefined) throw Error("请先生成导入预览");
      p.onApplySchema?.(inferred());
      dismiss();
      return;
    }
    dismiss();
  }

  const title = () =>
    p.tool === "raw"
      ? "Raw 编辑"
      : p.tool === "import"
        ? "智能导入"
        : p.previewExample ? p.previewHeading || "响应预览" : "预览";

  const previewEditorId = () =>
    p.idPrefix === "mock-response"
      ? "mock-response-editor-preview"
      : p.idPrefix + "-preview-output";
  const readOnly = p.tool === "preview";
  const schemaPreview = p.tool === "preview" && !p.previewExample;

  const paneHeading = (label: string, actions?: JSX.Element) => (
    <View style={{ ...row, height: 35, gap: 6, paddingHorizontal: 8, flexShrink: 0,
      borderBottomWidth: 1, borderColor: colors().line }}>
      <Label size={13} color={colors().secondary} style={{ flex: 1 }}>{caption(label)}</Label>
      {actions}
    </View>
  );
  const showStructure = () => {
    const schema = p.schema;
    if (schema === undefined) return false;
    if (schema === null || typeof schema !== "object") return true;
    return Object.keys(schema).some((key) => key !== "type" && key !== "properties") ||
      !!Object.keys(schema.properties || {}).length || (!!schema.type && schema.type !== "object");
  };
  const SampleEditor = () => (
    <CodeEditor
      testID={previewEditorId()}
      accessibilityLabel={caption(p.previewHeading || "响应预览")}
      value={p.previewText || ""}
      language={p.previewLanguage || "json"}
      readOnly
      softWrap
      lineNumbers={schemaPreview}
      folding={false}
      indentGuides={false}
      scrollBeyondLastLine={false}
      activeLine={false}
      fontSize={points(12)}
      lineHeight={points(16)}
      styles={schemaPreview ? {
        content: { color: colors().text, backgroundColor: colors().bg, paddingLeft: 3 },
        gutter: { width: 58, paddingRight: 15, borderRightWidth: 1, borderRightColor: colors().line, backgroundColor: colors().subtle },
        lineNumber: { color: colors().muted },
      } : undefined}
      style={{ flex: 1, minHeight: 0,
        borderWidth: schemaPreview ? 0 : 1, borderColor: colors().line,
        borderRadius: schemaPreview ? 0 : cornerRadius }}
    />
  );
  return (
    <ShareWindow
      title={caption(title())}
      width={readOnly ? 880 : 820}
      height={schemaPreview ? 512 : 540}
      form={!readOnly}
      splitEditor={readOnly}
      splitStyle={schemaPreview
        ? { paddingTop: 8, paddingHorizontal: 28, paddingBottom: 16 }
        : undefined}
      locked={busy() || (!!p.previewBusy && !schemaPreview)}
      action={schemaPreview ? undefined : caption(readOnly ? "返回" : "确定")}
      close={p.close}
      submit={schemaPreview ? undefined : (dismiss) => guard(() => submit(dismiss))}
    >
      <If when={p.tool === "raw"}>
        {() => (
          <CodeField
            id={p.idPrefix + "-raw-input"}
            label={p.schemaLabel ?? "响应 JSON Schema"}
            value={raw()}
            change={raw.set}
            language="json"
            style={{ ...codeBoxStyle, height: 320, }}
          />
        )}
      </If>
      <If when={p.tool === "preview"}>
        {() => schemaPreview ? (
          <EditorColumns
            id={p.idPrefix + "-preview-columns"}
            left={
              <View style={{ flex: 1, minHeight: 0 }}>
                {paneHeading("数据结构")}
                <If when={showStructure()}>
                  {() => <ResponseSchemaTable id={p.idPrefix + "-preview-schema"} schema={p.schema} designResponse />}
                </If>
              </View>
            }
            right={
              <View style={{ flex: 1, minHeight: 0 }}>
                {paneHeading("Mock 值预览", p.onRefreshPreview ? (
                  <Button id={p.idPrefix + "-preview-refresh"} title={caption("刷新")} icon="restart"
                    size={13} style={{ width: 26, height: 26, paddingHorizontal: 0 }}
                    disabled={!!p.previewBusy} onPress={p.onRefreshPreview} />
                ) : undefined)}
                <If when={p.previewMeta}>
                  {() => <Label size={12} wrap color={colors().secondary} style={{ padding: 7 }}>{p.previewMeta}</Label>}
                </If>
                {SampleEditor()}
              </View>
            }
          />
        ) : (
          <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <If when={p.previewMeta}>
              {() => <Label size={12} color={colors().secondary} wrap>{p.previewMeta}</Label>}
            </If>
            {SampleEditor()}
          </View>
        )}
      </If>
      <If when={p.tool === "import"}>
        {() => (
          <View style={{ gap: 8 }}>
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Choice
                label="导入格式"
                valueColor={codeFormatColor}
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
            <CodeField
              id={p.idPrefix + "-import-source"}
              label="待导入内容"
              language={format() === "ddl" ? "sql" : format() === "xml" ? "xml" : "json"}
              placeholder={caption("粘贴 JSON、XML、JSON Schema 或建表 SQL")}
              value={source()}
              change={(input) => {
                source.set(input);
                inferred.set(undefined);
              }}
              style={{ height: 142, }}
            />
            <If when={inferred() !== undefined}>
              {() => (
                <CodeEditor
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
