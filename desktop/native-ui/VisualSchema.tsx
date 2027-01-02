import { postSample } from "./project-api";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, cleanup, computed, signal, windowSize, type JSX } from "nsh";
import {
  addSchemaBranch,
  addSchemaProperty,
  combinations,
  componentSchemaReference,
  constraintFields,
  editSchemaNode,
  editSchemaReference,
  object,
  removeSchemaBranch,
  removeSchemaProperty,
  schemaRows,
  schemaTypes,
} from "../../src/shared/schema-edit-model.js";
import { copyProjectData } from "../../src/shared/project-data-copy.js";
import { Check, Button, Choice, Field, Label, caption, colors, options, row } from "./controls";
import { ResponseSchemaToolDialog, type SchemaToolKind } from "./ResponseSchemaTools";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

type SchemaRow = {
  path: (string | number)[];
  name: string;
  depth: number;
  required: boolean;
  schema: any;
};
type Operation = "edit" | "add" | "ref" | "branch";
type Form = {
  op: Operation;
  row: SchemaRow;
  name: string;
  type: string;
  description: string;
  example: string;
  mock: string;
  required: boolean;
  ref: string;
  kind: string;
  constraints: Record<string, string>;
};
function typeLabel(node: any) {
  if (!object(node)) return String(node);
  if (node.$ref) return "$ref";
  return Array.isArray(node.type)
    ? node.type.join(" | ")
    : node.type || "未指定";
}
function constraintValue(node: RecordData, key: string) {
  return !Object.hasOwn(node, key)
    ? ""
    : key === "enum"
      ? JSON.stringify(node[key])
      : String(node[key]);
}
export function VisualSchema(p: {
  title: string;
  initial: any;
  initialField?: { path: (string | number)[]; action: "edit" | "add" | "ref" };
  models?: readonly RecordData[];
  metadata?: JSX.Element;
  bodyTools?: { w: Workspace; generate: (schema: any) => Promise<void> };
  close: () => void;
  apply: (schema: any) => void;
}) {
  const draft = signal(copyProjectData(p.initial)),
    form = signal<Form | null>(null),
    expanded = signal(false),
    modelSearch = signal(""),
    error = signal("");
  const tool = signal<SchemaToolKind | null>(null);
  const busy = signal(false);
  const preview = signal("");
  let mounted = true;
  cleanup(() => { mounted = false; });
  const compact = () => windowSize().width < 790;
  const modelOptions = computed(() =>
    (p.models || []).map((model) => ({
      value: componentSchemaReference(model.id),
      label: model.name || model.id,
    })),
  );
  const selectedModel = () =>
    modelOptions().find((model) => model.value === form()?.ref);
  const filteredModels = computed(() => {
    const search = modelSearch().trim().toLocaleLowerCase();
    return modelOptions().filter((model) =>
      model.label.toLocaleLowerCase().includes(search),
    );
  });
  const entries = (): { rows: SchemaRow[]; problem: string } => {
    try {
      return { rows: schemaRows(draft()) as SchemaRow[], problem: "" };
    } catch (e) {
      return { rows: [], problem: (e as Error).message };
    }
  };
  const height = () =>
    Math.min(
      windowSize().height * 0.94,
      form()
        ? form()?.op === "ref" && p.models
          ? 500
          : 800
        : Math.min(
            630,
            Math.max(308, 256 + entries().rows.length * 37) +
              (p.metadata ? (compact() ? 134 : 84) : 0) +
              (error() ? 36 : 0),
          ),
    );
  const committed = (proceed: () => void) => {
    try {
      error.set("");
      proceed();
    } catch (e) {
      error.set((e as Error).message);
    }
  };
  const update = (v: Partial<Form>) => {
    if (form()) form.set({ ...form()!, ...v });
  };
  let first: any,
    lastTrigger: any,
    timer: ReturnType<typeof setTimeout> | undefined;
  const focus = (target: () => any) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => target()?.focus(), 50);
  };
  cleanup(() => {
    if (timer) clearTimeout(timer);
  });
  function requireIdle() {
    if (form()) throw Error("请先应用或放弃当前字段编辑");
  }
  function open(r: SchemaRow, op: Operation, trigger: any) {
    requireIdle();
    const node = object(r.schema) ? r.schema : {};
    lastTrigger = trigger;
    form.set({
      op,
      row: r,
      name: op === "add" ? "" : r.name,
      type:
        op === "branch"
          ? "string"
          : typeof node.type === "string"
            ? node.type
            : "",
      description: typeof node.description === "string" ? node.description : "",
      example: Object.hasOwn(node, "example")
        ? JSON.stringify(node.example)
        : "",
      mock: String(node["x-schema-mock"] ?? ""),
      required: r.required,
      ref: typeof node.$ref === "string" ? node.$ref : "",
      kind: "oneOf",
      constraints: Object.fromEntries(
        Object.keys(constraintFields).map((k) => [k, constraintValue(node, k)]),
      ),
    });
    expanded.set(false);
    modelSearch.set("");
    focus(() => first);
  }
  function nextSchema() {
    const f = form(),
      schema = draft();
    if (!f) return schema;
    const path = f.row.path;
    if (f.op === "add") return addSchemaProperty(schema, path, f.name);
    if (f.op === "branch") return addSchemaBranch(schema, path, f.kind, f.type);
    if (f.op === "ref")
      return editSchemaReference(
        schema,
        path,
        f.ref,
        Object.fromEntries(
          (p.models || []).map((model) => [model.id, model.schema]),
        ),
      );
    const base = f.row.schema,
      patch: RecordData = {};
    if (f.name !== f.row.name) patch.name = f.name;
    if (f.type && f.type !== base.type) patch.type = f.type;
    if (f.description !== (base.description || ""))
      patch.description = f.description;
    if (
      f.example !==
      (Object.hasOwn(base, "example") ? JSON.stringify(base.example) : "")
    )
      patch.example = f.example;
    if (f.required !== f.row.required) patch.required = f.required;
    if (f.mock !== String(base["x-schema-mock"] ?? "")) patch.mock = f.mock;
    const changed = Object.entries(f.constraints).filter(
      ([k, v]) => constraintValue(base, k) !== v,
    );
    if (changed.length) patch.constraints = Object.fromEntries(changed);
    return Object.keys(patch).length
      ? editSchemaNode(schema, path, patch)
      : schema;
  }
  function end() {
    form.set(null);
    error.set("");
    focus(() => lastTrigger);
  }
  let dismiss: () => void;
  function apply() {
    const schema = nextSchema();
    schemaRows(schema);
    p.apply(schema);
    dismiss();
  }
  async function runBodyTool(action: "generate" | "preview") {
    if (!p.bodyTools || busy()) return;
    const opening = tool();
    error.set("");
    busy.set(true);
    try {
      if (action === "preview") requireIdle();
      const schema = nextSchema();
      schemaRows(schema);
      if (action === "generate") {
        await p.bodyTools.generate(schema);
        if (mounted) dismiss();
      } else {
        const { w } = p.bodyTools;
        const output = await postSample(w.api, w.projectPath(), { schema });
        if (mounted && tool() === opening) {
          preview.set(JSON.stringify(output.sample, null, 2));
          tool.set("preview");
        }
      }
    } catch (cause) {
      if (mounted) error.set((cause as Error).message);
    } finally {
      if (mounted) busy.set(false);
    }
  }
  function editWithTool(kind: SchemaToolKind) {
    if (kind === "preview") {
      void runBodyTool(kind);
      return;
    }
    committed(() => {
      requireIdle();
      tool.set(kind);
    });
  }
  const action = (title: string, op: Operation, r: () => SchemaRow) => {
    let trigger: any;
    return (
      <Button
        label={title}
        title={title + " " + r().name}
        outline
        size={12}
        style={{ height: 26, paddingHorizontal: 5 }}
        bind={(v) => (trigger = v)}
        onPress={() => committed(() => open(r(), op, trigger))}
      />
    );
  };
  const headCell = (label: string, flex: number) => (
    <Label size={12} bold color={colors().secondary} style={{ flex }}>
      {label}
    </Label>
  );
  function tree() {
    return (
      <View
        testID="schema-tree-panel"
        style={{ minHeight: 0, flex: form() && !compact() ? 1.2 : undefined }}
      >
        <Scroll
          horizontal
          style={{
            height: Math.min(
              form() && compact() ? 135 : 280,
              Math.max(74, 37 + entries().rows.length * 37),
            ),
            flexShrink: 0,
          }}
        >
          <View
            style={{
              minWidth: form()
                ? compact()
                  ? 550
                  : Math.max(490, Math.min(1000, windowSize().width - 24) * 0.5)
                : Math.max(560, Math.min(1000, windowSize().width - 24) - 42),
            }}
          >
            <View
              testID="schema-tree-heading"
              style={{
                ...row,
                height: 33,
                paddingHorizontal: 6,
                gap: 4,
                backgroundColor: colors().panel,
              }}
            >
              {headCell("字段", 1.1)}
              {headCell("类型", 0.75)}
              {headCell("必填", 0.45)}
              {headCell("说明", 0.8)}
              {headCell("操作", 2.7)}
            </View>
            <Scroll testID="schema-tree-rows" style={{ flex: 1, minHeight: 0 }}>
              <Each of={entries().rows} key={(v) => JSON.stringify(v.path)}>
                {(r) => (
                  <View
                    style={{
                      ...row,
                      minHeight: 37,
                      paddingHorizontal: 6,
                      gap: 4,
                      borderBottomWidth: 1,
                      borderColor: colors().line,
                    }}
                  >
                    <Label
                      wrap
                      size={12}
                      style={{
                        flex: 1.1,
                        paddingLeft: Math.min(r().depth * 10, 46),
                      }}
                    >
                      {r().name}
                    </Label>
                    <Label wrap size={12} style={{ flex: 0.75 }}>
                      {modelOptions().find(
                        (model) => model.value === r().schema?.$ref,
                      )?.label || typeLabel(r().schema)}
                    </Label>
                    <Label size={12} style={{ flex: 0.45 }}>
                      {r().required ? "是" : "否"}
                    </Label>
                    <Label wrap size={12} style={{ flex: 0.8 }}>
                      {r().schema?.description || ""}
                    </Label>
                    <View
                      style={{
                        ...row,
                        gap: 3,
                        flex: 2.7,
                        flexWrap: "wrap",
                        paddingVertical: 3,
                      }}
                    >
                      <If when={object(r().schema) && !r().schema.$ref}>
                        {() => action("编辑", "edit", r)}
                      </If>
                      <If when={object(r().schema)}>
                        {() => action("引用", "ref", r)}
                      </If>
                      <If
                        when={
                          object(r().schema) &&
                          !r().schema.$ref &&
                          (!r().schema.type || r().schema.type === "object")
                        }
                      >
                        {() => action("加字段", "add", r)}
                      </If>
                      <If when={object(r().schema) && !r().schema.$ref}>
                        {() => action("组合", "branch", r)}
                      </If>
                      <If
                        when={
                          r().path.at(-2) === "properties" ||
                          combinations.includes(String(r().path.at(-2)))
                        }
                      >
                        {() => (
                          <Button
                            label={
                              r().path.at(-2) === "properties"
                                ? "删除"
                                : "删分支"
                            }
                            title={"删除 " + r().name}
                            size={12}
                            outline
                            onPress={() =>
                              committed(() => {
                                requireIdle();
                                draft.set(
                                  r().path.at(-2) === "properties"
                                    ? removeSchemaProperty(draft(), r().path)
                                    : removeSchemaBranch(draft(), r().path),
                                );
                              })
                            }
                          />
                        )}
                      </If>
                    </View>
                  </View>
                )}
              </Each>
            </Scroll>
          </View>
        </Scroll>
      </View>
    );
  }
  if (p.initialField) {
    const path = JSON.stringify(p.initialField.path);
    const entry = entries().rows.find(
      (value) => JSON.stringify(value.path) === path,
    );
    if (entry) committed(() => open(entry, p.initialField!.action, undefined));
  }
  const main = () => (
    <ShareWindow
      title={p.title}
      height={height()}
      width={p.bodyTools ? 860 : 1000}
      form={!p.bodyTools}
      splitEditor
      focus={p.initialField ? () => first?.focus() : undefined}
      close={p.close}
      bindDismiss={(close) => { dismiss = close; }}
      locked={busy()}
      action={p.bodyTools ? caption("保存并生成参数值") : "确定"}
      submit={p.bodyTools ? () => void runBodyTool("generate") : () => committed(apply)}
      secondaryAction={p.bodyTools ? (
        <Button label={caption("保存 Schema")} outline disabled={busy()}
          onPress={() => committed(apply)} />
      ) : undefined}
    >
      {p.metadata}
      <If when={p.bodyTools} else={<View
        style={{
          backgroundColor: colors().panel,
          padding: 11,
          minHeight: 48,
          justifyContent: "center",
          marginTop: 5,
          marginBottom: 10,
          borderLeftWidth: 3,
          borderColor: colors().blue,
          borderRadius: cornerRadius,
        }}
      >
        <Label wrap color={colors().secondary}>
          {p.models
            ? "编辑字段、组合分支或引用项目中的数据模型。"
            : "支持对象、数组、组合分支和本地 JSON Pointer 引用。高级结构可用 JSON 编辑。"}
        </Label>
      </View>}>
        {() => (
          <View style={{ ...row, flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
            <Button label={caption("Raw 编辑")} icon="edit" disabled={busy()} onPress={() => editWithTool("raw")} />
            <Button label={caption("预览")} icon="preview" disabled={busy()} onPress={() => editWithTool("preview")} />
            <Button label={caption("生成代码")} icon="generate-code" disabled={busy()} onPress={() => editWithTool("code")} />
            <Button label={caption("智能导入")} icon="schema-smart-import" outline disabled={busy()} onPress={() => editWithTool("import")} />
          </View>
        )}
      </If>
      <If when={!!(error() || entries().problem)}>
        {() => (
          <Label wrap color={colors().red}>
            {error() || entries().problem}
          </Label>
        )}
      </If>
      <View
        testID="schema-content-panels"
        style={{
          flex: 1,
          minHeight: 0,
          flexDirection: compact() ? "column" : "row",
          gap: 16,
        }}
      >
        {tree()}
        <If when={form()}>
          {() => (
            <View
              testID="schema-form-panel"
              style={{ flex: 1, minWidth: 0, minHeight: 0, gap: 8 }}
            >
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <View style={{ gap: 6 }}>
                  <Label bold>
                    {
                      {
                        add: "添加字段",
                        edit: "编辑字段",
                        ref: "编辑引用",
                        branch: "添加组合分支",
                      }[form()!.op]
                    }
                  </Label>
                  <If when={form()!.op === "ref"}>
                    {() => (
                      <View style={{ gap: 6 }}>
                        <If when={modelOptions().length > 0}>
                          {() => (
                            <>
                              <Label>项目数据模型</Label>
                              <View style={{ ...row, gap: 8 }}>
                                <Field
                                  id="schema-project-model-search"
                                  label="搜索模型名称"
                                  placeholder="搜索模型名称"
                                  bind={(v) => (first = v)}
                                  value={modelSearch()}
                                  change={modelSearch.set}
                                  style={{ flex: 1, minWidth: 0, height: 32 }}
                                />
                                <Choice
                                  id="schema-project-model"
                                  customNames defaultLabel="选择模型" label="项目数据模型"
                                  value={
                                    filteredModels().some((model) => model.value === form()?.ref)
                                      ? form()!.ref
                                      : ""
                                  }
                                  options={[
                                    {
                                      value: "",
                                      label: filteredModels().length
                                        ? selectedModel()?.label || "选择模型"
                                        : "暂无匹配模型",
                                      disabled: true,
                                    },
                                    ...filteredModels(),
                                  ]}
                                  change={(ref) => update({ ref })}
                                  disabled={!filteredModels().length}
                                  valueTooltip={selectedModel()?.label}
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    height: 32,
                                    borderWidth: 1,
                                    borderColor: colors().edge,
                                  }}
                                />
                              </View>
                            </>
                          )}
                        </If>
                        <Label>本地 JSON Pointer</Label>
                        <Field
                          label="本地 JSON Pointer"
                          bind={(v) => {
                            if (!modelOptions().length) first = v;
                          }}
                          value={form()!.ref}
                          change={(ref) => update({ ref })}
                          placeholder="#/properties/id"
                        />
                      </View>
                    )}
                  </If>
                  <If when={form()!.op === "branch"}>
                    {() => (
                      <View style={{ gap: 6 }}>
                        <Label>组合方式</Label>
                        <Choice
                          label="组合方式"
                          value={form()!.kind}
                          options={options(combinations)}
                          change={(kind) => update({ kind })}
                        />
                        <Label>分支类型</Label>
                        <Choice
                          label="分支类型"
                          value={form()!.type}
                          options={options(schemaTypes)}
                          change={(type) => update({ type })}
                        />
                      </View>
                    )}
                  </If>
                  <If when={form()!.op === "add" || form()!.op === "edit"}>
                    {() => (
                      <View style={{ gap: 6 }}>
                        <Label>字段名称</Label>
                        <Field
                          label="字段名称"
                          id="schema-field-name"
                          bind={(v) => (first = v)}
                          disabled={
                            form()!.op === "edit" &&
                            form()!.row.path.at(-2) !== "properties"
                          }
                          value={form()!.name}
                          change={(name) => update({ name })}
                          submit={() =>
                            committed(() => {
                              draft.set(nextSchema());
                              end();
                            })
                          }
                        />
                      </View>
                    )}
                  </If>
                  <If when={form()!.op === "edit"}>
                    {() => (
                      <View style={{ gap: 7 }}>
                        <Label>类型</Label>
                        <Choice
                          style={{
                            height: 34,
                            borderWidth: 1,
                            borderColor: colors().edge,
                            justifyContent: "space-between",
                          }}
                          label="字段类型"
                          value={form()!.type}
                          options={[
                            { value: "", label: "保持现有类型" },
                            ...options(schemaTypes),
                          ]}
                          change={(type) => update({ type })}
                        />
                        <View style={row}>
                          <Check
                            layout="cell"
                            label="必填"
                            checked={form()!.required}
                            disabled={form()!.row.path.at(-2) !== "properties"}
                            onChange={() =>
                              update({ required: !form()!.required })
                            }
                          />
                          <Label>必填</Label>
                        </View>
                        <Label>说明</Label>
                        <Field
                          label="字段说明"
                          value={form()!.description}
                          change={(description) => update({ description })}
                        />
                        <If when={!!p.initialField}>
                          {() => (
                            <Field
                              label="字段 Mock 规则"
                              value={form()!.mock}
                              change={(mock) => update({ mock })}
                            />
                          )}
                        </If>
                        <Label>示例（JSON）</Label>
                        <CodeField
                          label="字段示例 JSON"
                          language="json"
                          style={{ height: 68 }}
                          value={form()!.example}
                          change={(example) => update({ example })}
                        />
                        <Button
                          label="范围、格式与枚举"
                          expanded={expanded()}
                          icon={expanded() ? "chevron-down" : "chevron-right"}
                          style={{ alignSelf: "flex-start" }}
                          onPress={() => expanded.set(!expanded())}
                        />
                        <If when={expanded()}>
                          {() => (
                            <View style={{ ...row, flexWrap: "wrap", gap: 7 }}>
                              <Each of={Object.entries(constraintFields)}>
                                {(v) => (
                                  <View
                                    style={{
                                      width: compact() ? 131 : 155,
                                      gap: 4,
                                    }}
                                  >
                                    <Label wrap size={12}>
                                      {v()[1]}
                                    </Label>
                                    <Field
                                      label={v()[1]}
                                      value={form()!.constraints[v()[0]]}
                                      change={(text) =>
                                        update({
                                          constraints: {
                                            ...form()!.constraints,
                                            [v()[0]]: text,
                                          },
                                        })
                                      }
                                    />
                                  </View>
                                )}
                              </Each>
                            </View>
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              </Scroll>
              <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                <Button
                  label="应用字段"
                  outline
                  onPress={() =>
                    committed(() => {
                      draft.set(nextSchema());
                      end();
                    })
                  }
                />
                <Button label="放弃字段编辑" outline onPress={end} />
              </View>
            </View>
          )}
        </If>
      </View>
    </ShareWindow>
  );
  return (
    <>
      <If when={!tool()}>{main}</If>
      <If when={tool()}>
        {() => <ResponseSchemaToolDialog
          w={p.bodyTools!.w}
          tool={tool()!}
          idPrefix="raw-body-schema"
          schema={draft()}
          schemaLabel="请求 JSON Schema"
          defaultModelName="RequestBody"
          previewText={preview()}
          previewHeading="请求正文预览"
          previewMeta={error() || undefined}
          previewBusy={busy()}
          onRefreshPreview={() => void runBodyTool("preview")}
          onApplySchema={(schema) => {
            schemaRows(schema);
            draft.set(schema);
          }}
          close={() => tool.set(null)}
        />}
      </If>
    </>
  );
}
