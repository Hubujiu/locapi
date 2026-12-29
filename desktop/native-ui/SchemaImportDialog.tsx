import {
  Scroll,
  View,
  signal,
  windowSize,
  cleanup,
  effect,
  type JSX,
} from "nsh";
import { CodeEditor, CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Button, Choice, Label, caption, colors, row } from "./controls";
import { assertModelSchema } from "../../src/shared/model-edit.js";
import {
  appendInferredFields,
  mergeInferredFields,
  mergeableModelObject,
  nameInferredFields,
  schemaFromMySQLMetadata,
} from "../../src/shared/schema-inference.js";
import {
  inferResponseSchema,
  mergeResponseSchema,
} from "./mock-response-tools";
import { formatImportSample } from "./schema-import-format";
import { DesignTabs } from "./DesignTabs";
import { SegmentedTabs } from "./SegmentedTabs";
import { ShareWindow } from "./ShareWindow";
import type { Workspace, RecordData } from "./workspace";

export function SchemaImportDialog(p: {
  w: Workspace;
  idPrefix: string;
  schema: any;
  modelPreview?: (schema: any) => JSX.Element;
  beforeApply?: () => void;
  onApply: (schema: any) => void;
  close: () => void;
}) {
  const w = p.w,
    owner = w.project()?.id;
  const model = !!p.modelPreview;
  const target = p.schema;
  const mergeable = !model || mergeableModelObject(target);
  const prefix = p.idPrefix;
  const format = signal("json"),
    sample = signal(""),
    generated = signal<any>(undefined);
  const error = signal(""),
    busy = signal(false);
  const importMode = signal(mergeable ? "merge" : "replace");
  const sourceText = new Map<string, string>();
  const importNaming = signal("original");
  const importConnections = signal<RecordData[]>([]);
  const importTables = signal<string[]>([]);
  const importConnection = signal("");
  const importTable = signal("");
  const includeComments = signal(true);
  const metadataLoading = signal(false);
  let metadataRevision = 0;

  let sampleInput: any;
  let mounted = true,
    ticket = 0;
  const current = () => mounted && owner === w.project()?.id;
  cleanup(() => {
    mounted = false;
    ++ticket;
    ++metadataRevision;
  });
  function act(action: () => void | Promise<void>) {
    error.set("");
    void Promise.resolve()
      .then(() => {
        if (current()) return action();
      })
      .catch((e) => {
        if (current()) error.set(e.message);
      });
  }
  function apply(dismiss: () => void) {
    p.beforeApply?.();
    if (generated() === undefined) throw Error("请先生成导入预览");
    p.onApply(generated());
    dismiss();
  }
  async function infer() {
    p.beforeApply?.();
    if (busy()) return;
    const id = ++ticket,
      source = sample(),
      f = format(),
      naming = importNaming(),
      mode = importMode(),
      comments = includeComments(),
      connectionId = importConnection(),
      table = importTable();
    const stillCurrent = () =>
      current() &&
      id === ticket &&
      source === sample() &&
      f === format() &&
      naming === importNaming() &&
      mode === importMode();
    busy.set(true);

    try {
      const proposal =
        f === "database"
          ? schemaFromMySQLMetadata(
              await w.api(w.projectPath() + "/dictionary-database", "POST", {
                connectionId,
                table,
              }),
              comments,
            )
          : await inferResponseSchema(w, f, source);
      if (!stillCurrent()) return;
      assertModelSchema(proposal);
      const named = nameInferredFields(proposal, f, naming);
      const result =
        f === "json-schema" || mode === "replace" || target === undefined
          ? named
          : !model
            ? mergeResponseSchema(target, named)
            : mode === "merge"
              ? mergeInferredFields(target, named)
              : appendInferredFields(target, named);
      assertModelSchema(result);
      generated.set(result);
    } catch (cause) {
      if (stillCurrent()) throw cause;
    } finally {
      busy.set(false);
    }
  }
  function resetImportPreview() {
    ++ticket;
    error.set("");
    generated.set(undefined);
  }
  async function loadMetadata(connectionId?: string) {
    const request = ++metadataRevision;
    metadataLoading.set(true);
    try {
      const result = connectionId
        ? await w.api(w.projectPath() + "/dictionary-database", "POST", {
            connectionId,
          })
        : await w.api(w.projectPath() + "/database-connections");
      if (!current() || format() !== "database" || request !== metadataRevision)
        return;
      if (connectionId) importTables.set(result);
      else
        importConnections.set(
          result.filter((entry: RecordData) => entry.type === "mysql"),
        );
    } catch (cause) {
      if (current() && format() === "database" && request === metadataRevision)
        error.set((cause as Error).message);
    } finally {
      if (request === metadataRevision) metadataLoading.set(false);
    }
  }
  function dialogNotice() {
    return (
      <If when={error()}>
        <View
          role="alert"
          style={{
            marginHorizontal: 24,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: cornerRadius,
            backgroundColor: colors().redSoft,
          }}
        >
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        </View>
      </If>
    );
  }
  const dbSource = () => ["mysql", "database"].includes(format());
  const importNarrow = () =>
    windowSize().width < 700 || windowSize().height < 500;
  const validSource = () =>
    format() === "database"
      ? !metadataLoading() && !!importTable()
      : !!sample().trim();
  function selectSource(value: string) {
    if (format() === value) return;
    sourceText.set(format(), sample());
    sample.set(sourceText.get(value) || "");
    format.set(value);
    resetImportPreview();
    ++metadataRevision;
    importConnection.set("");
    importTables.set([]);
    importTable.set("");
    metadataLoading.set(false);
    if (value === "database") void loadMetadata();
  }
  function writeSample(value: string) {
    sample.set(value);
    resetImportPreview();
  }
  // Preview local text only. Table reads remain an explicit action.
  effect(() => {
    if (
      format() === "database" ||
      !sample().trim() ||
      generated() !== undefined ||
      busy() ||
      error()
    )
      return;
    importNaming();
    importMode();
    const timer = setTimeout(() => {
      if (current() && format() !== "database") act(infer);
    }, 320);
    cleanup(() => clearTimeout(timer));
  });
  function importOptions() {
    return (
      <If when={format() !== "json-schema"}>
        {() => (
          <View
            style={{
              ...row,
              gap: 8,
              flexWrap: "wrap",
              flexDirection: format() === "database" ? "column" : "row",
              alignItems: "stretch",
            }}
          >
            <View
              style={{
                flex: format() === "database" ? undefined : 1,
                minWidth: 130,
                gap: 4,
              }}
            >
              <Label size={12} color={colors().muted}>
                {caption("覆盖模式")}
              </Label>
              <Choice
                id={prefix + "-import-mode"}
                label={caption("覆盖模式")}
                value={importMode()}
                options={[
                  {
                    value: "merge",
                    label: caption("智能合并"),
                    disabled: !mergeable,
                  },
                  { value: "replace", label: caption("完全覆盖") },
                  ...(model
                    ? [
                        {
                          value: "append",
                          label: caption("追加新字段"),
                          disabled: !mergeable,
                        },
                      ]
                    : []),
                ]}
                change={(value) => {
                  importMode.set(value);
                  resetImportPreview();
                }}
              />
            </View>
            <View
              style={{
                flex: format() === "database" ? undefined : 1,
                minWidth: 130,
                gap: 4,
              }}
            >
              <Label size={12} color={colors().muted}>
                {caption("命名风格转换")}
              </Label>
              <Choice
                id={prefix + "-import-naming"}
                label={caption("命名风格转换")}
                value={importNaming()}
                options={[
                  { value: "original", label: caption("保持原样") },
                  { value: "camel", label: caption("小驼峰") },
                  { value: "pascal", label: caption("大驼峰") },
                  { value: "snake", label: caption("下划线") },
                ]}
                change={(value) => {
                  importNaming.set(value);
                  resetImportPreview();
                }}
              />
            </View>
          </View>
        )}
      </If>
    );
  }
  function generateButton() {
    return (
      <Button
        id={prefix + "-import-preview"}
        label={caption("生成预览")}
        outline
        disabled={busy() || !validSource()}
        onPress={() => act(infer)}
      />
    );
  }

  function sampleEditor() {
    return (
      <CodeField
        id={model ? "model-sample" : prefix + "-import-source"}
        label={model ? "模型样例" : "待导入内容"}
        placeholder={caption("粘贴样例或结构")}
        bind={(input) => (sampleInput = input)}
        lineNumbers
        language={
          format() === "mysql" ? "sql" : format() === "xml" ? "xml" : "json"
        }
        value={sample()}
        change={writeSample}
        style={importNarrow() ? { height: 180 } : { flex: 1, minHeight: 110 }}
      />
    );
  }
  function databaseFields() {
    return (
      <Scroll
        style={{
          width: importNarrow() ? undefined : 231,
          maxHeight: importNarrow() ? 390 : undefined,
        }}
      >
        <View style={{ gap: 7, paddingRight: 6 }}>
          <Label color={colors().muted} size={12}>
            {caption("数据库连接")}
          </Label>
          <Choice
            id={prefix + "-import-db-connection"}
            customNames
            label={caption("数据库连接")}
            value={importConnection()}
            options={[
              { value: "", label: caption("请选择数据库连接") },
              ...importConnections().map(({ id, label, name }) => ({
                value: id,
                label: label || name || id,
              })),
            ]}
            change={(connectionId) => {
              importConnection.set(connectionId);
              importTables.set([]);
              importTable.set("");
              resetImportPreview();
              if (connectionId) void loadMetadata(connectionId);
              else {
                ++metadataRevision;
                metadataLoading.set(false);
              }
            }}
          />
          <Label color={colors().muted} size={12}>
            {caption("数据库表")}
          </Label>
          <Choice
            id={prefix + "-import-db-table"}
            customNames
            label={caption("数据库表")}
            disabled={metadataLoading() || !importTables().length}
            value={importTable()}
            options={[
              { value: "", label: caption("请选择数据库表") },
              ...importTables().map((table) => ({
                value: table,
                label: table,
              })),
            ]}
            change={(table) => {
              importTable.set(table);
              resetImportPreview();
            }}
          />
          {importOptions()}
          <Label color={colors().muted} size={12}>
            {caption("注释写入")}
          </Label>
          <Choice
            id={prefix + "-import-comments"}
            label={caption("注释写入")}
            value={includeComments() ? "description" : "none"}
            options={[
              { value: "description", label: caption("描述") },
              { value: "none", label: caption("不导入") },
            ]}
            change={(value) => {
              includeComments.set(value === "description");
              resetImportPreview();
            }}
          />
          {generateButton()}
          <If when={metadataLoading()}>
            <Label wrap size={12} color={colors().muted}>
              {caption("正在读取数据库元数据…")}
            </Label>
          </If>
          <If
            when={!metadataLoading() && !error() && !importConnections().length}
          >
            <Label wrap size={12} color={colors().muted}>
              {caption("暂无 MySQL 会话。请先在数据库管理中登记连接。")}
            </Label>
          </If>
          <If
            when={
              !metadataLoading() &&
              !error() &&
              importConnection() &&
              !importTables().length
            }
          >
            <Label wrap size={12} color={colors().muted}>
              {caption("该连接没有可导入的表。")}
            </Label>
          </If>
        </View>
      </Scroll>
    );
  }
  function importColumns() {
    return (
      <View
        style={{
          flex: importNarrow() ? undefined : 1,
          minHeight: 0,
          flexDirection: importNarrow() ? "column" : "row",
          gap: 14,
        }}
      >
        <If
          when={format() === "database"}
          else={
            <View
              style={{
                flex: importNarrow() ? undefined : 1,
                minWidth: 0,
                gap: 7,
              }}
            >
              <View style={{ ...row, gap: 5, flexWrap: "wrap" }}>
                <Label bold style={{ flexGrow: 1 }}>
                  {caption(
                    format() === "mysql"
                      ? "输入建表SQL(DDL)"
                      : format() === "xml"
                        ? "输入XML"
                        : format() === "json-schema"
                          ? "输入JSON Schema"
                          : "输入JSON",
                  )}
                </Label>
                <Button
                  id={prefix + "-import-format-json"}
                  label={caption("格式化")}
                  icon="format-json"
                  disabled={!sample().trim()}
                  onPress={() =>
                    act(async () => {
                      const id = ticket,
                        input = sample();
                      const formatted = await formatImportSample(
                        w,
                        format(),
                        input,
                      );
                      if (current() && id === ticket) writeSample(formatted);
                    })
                  }
                />
                {generateButton()}
              </View>
              {sampleEditor()}
            </View>
          }
        >
          {() => databaseFields()}
        </If>
        <View
          style={{ flex: importNarrow() ? undefined : 1, gap: 9, minWidth: 0 }}
        >
          <If when={format() !== "database"}>{() => importOptions()}</If>
          <View
            style={{
              flex: importNarrow() ? undefined : 1,
              minHeight: 118,
              gap: 9,
              padding: 12,
              borderRadius: cornerRadius,
              borderColor: colors().line,
              borderWidth: 1,
            }}
          >
            <Label bold>{caption(model ? "结构预览" : "预览")}</Label>
            <Scroll
              style={{
                flex: importNarrow() ? undefined : 1,
                maxHeight: importNarrow() ? 202 : undefined,
              }}
            >
              <Each
                of={generated() === undefined ? [] : [generated()]}
                key={(item) => item}
              >
                {(item) =>
                  p.modelPreview ? (
                    p.modelPreview(item())
                  ) : (
                    <CodeEditor
                      accessibilityLabel="导入预览"
                      value={JSON.stringify(item(), null, 2)}
                      language="json"
                      readOnly
                      softWrap
                      style={{ height: importNarrow() ? 190 : 284 }}
                    />
                  )
                }
              </Each>
              <If when={generated() === undefined}>
                {() => (
                  <Label wrap color={colors().muted}>
                    {caption(
                      busy()
                        ? "正在生成示例…"
                        : "生成后可在这里查看字段和类型。",
                    )}
                  </Label>
                )}
              </If>
            </Scroll>
          </View>
          <Label wrap size={12} color={colors().muted}>
            {caption(
              format() === "json-schema" || importMode() === "replace"
                ? model
                  ? "应用后会替换当前模型草稿中的结构。"
                  : "应用后会替换当前数据结构。"
                : !model
                  ? "合并嵌套对象，同名字段使用导入的定义。"
                  : importMode() === "merge"
                    ? "补充缺少的嵌套字段，保留已有字段定义。"
                    : "保留现有字段和同名定义，只追加新的顶层字段。",
            )}
          </Label>
          <If when={format() === "xml"}>
            {() => (
              <Label wrap size={12} color={colors().muted}>
                {caption("XML 保留根元素与文本。")}
              </Label>
            )}
          </If>
          <If when={generated() !== undefined && format() === "json"}>
            {() => (
              <Label wrap size={12} color={colors().muted}>
                {caption("从单个 JSON 样例推断的字段默认为可选。")}
              </Label>
            )}
          </If>
        </View>
      </View>
    );
  }

  return (
    <ShareWindow
      title={caption("智能导入")}
      splitEditor
      height={650}
      width={960}
      form
      focus={() => sampleInput?.focus()}
      action={model ? "应用到模型草稿" : caption("确定")}
      close={p.close}
      submit={(dismiss) => act(() => apply(dismiss))}
      submitDisabled={busy() || generated() === undefined}
      notice={dialogNotice()}
    >
      <DesignTabs
        id={prefix + "-import-tab"}
        label={caption("样例格式")}
        tabs={[
          ["json", "JSON"],
          ["xml", "XML"],
          ["json-schema", "JSON Schema"],
          ["database", caption("从数据库导入")],
        ]}
        value={dbSource() ? "database" : format()}
        change={(key) => {
          if (key !== "database" || !dbSource()) selectSource(key);
        }}
        height={34}
      />
      <If when={dbSource()}>
        {() => (
          <SegmentedTabs
            label={caption("数据库来源")}
            compact
            stretch
            items={[
              {
                id: prefix + "-database-database",
                key: "database",
                label: caption("数据库连接"),
              },
              {
                id: prefix + "-database-mysql",
                key: "mysql",
                label: caption("输入建表SQL(DDL)"),
              },
            ]}
            selected={format()}
            onSelect={selectSource}
          />
        )}
      </If>
      <If when={importNarrow()} else={importColumns()}>
        {() => (
          <Scroll style={{ flex: 1, minHeight: 0 }}>{importColumns()}</Scroll>
        )}
      </If>
    </ShareWindow>
  );
}
