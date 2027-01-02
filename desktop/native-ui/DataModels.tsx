import { postSample } from "./project-api";
import { codeFormatColor } from "./code-format-colors";
import { CodeField, CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { formatFieldName } from "../../src/shared/field-naming.js";
import {
  Clipboard,
  Scroll,
  View,
  signal,
  windowSize,
  cleanup,
  computed,
  effect,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { ModelList } from "./ModelList";
import { DirectoryFiltersMenu } from "./DirectoryListMenus";
import { createFilterState } from "./directory-list-state";
import { matchesConditions } from "../../src/shared/directory-list-model.js";
import {
  addSchemaProperty,
  schemaRows,
} from "../../src/shared/schema-edit-model.js";
import { assertModelSchema } from "../../src/shared/model-edit.js";
import {
  changeWorkspaceModelFieldType,
  isModelTypeProperty,
  orderedTypes,
} from "../../src/shared/model-field-type.js";
import {
  isModelRequiredProperty,
  setWorkspaceModelFieldRequired,
} from "../../src/shared/model-workspace-required.js";
import { modelFolderPath } from "../../src/shared/model-folders.js";
import { saveModelFolder } from "../../src/shared/model-folder-actions.js";
import { inferResponseSchema } from "./mock-response-tools";
import { SchemaImportDialog } from "./SchemaImportDialog";
import { copyProjectData } from "../../src/shared/project-data-copy.js";
import {
  Button,
  Choice,
  DropdownItem,
  DropdownMenu,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
  options,
} from "./controls";
import { BodyEditor } from "./BodyEditor";
import { ShareWindow } from "./ShareWindow";
import { ResponseSchemaToolDialog } from "./ResponseSchemaTools";
import type { ModelCodePreferences } from "./FormCodeDialog";
import type { Workspace, RecordData } from "./workspace";

export function DataModels(p: {
  w: Workspace;
  query: string;
  narrow: boolean;
  changeQuery: (value: string) => void;
  folderCommand: { parentId?: string; edit?: RecordData } | null;
  editing: boolean;
  focusName: boolean;
  backLabel: string;
  showEditor: () => void;
  back: () => void;
  afterDelete: () => void;
  consume: () => void;
}) {
  const w = p.w,
    state = w.modelState,
    owner = w.project()!.id,
    draft = state.draft;
  const more = signal(false);
  const open = signal(""),
    raw = signal(""),
    format = signal("json"),
    sample = signal(""),
    generated = signal<any>(undefined),
    error = signal(""),
    busy = signal(false);
  const previewText = signal("");
  const codePreferences = signal<ModelCodePreferences>();
  const sourceText = new Map<string, string>();
  const folder = signal<RecordData>({}),
    oldFolder = signal<RecordData | null>(null),
    expanded = signal(true);
  const folders = (): RecordData[] => w.project()?.modelFolders || [],
    models = (): RecordData[] => w.project()?.dictionary || [];
  const query = () => p.query.trim().toLocaleLowerCase();
  const fields = new Map([
    ["createdBy", "创建人"],
    ["updatedBy", "最后修改人"],
    ["folderId", "目录"],
    ["name", "名称"],
    ["alias", "别名"],
  ]);
  const conditions = createFilterState(fields);
  function modelValues(model: RecordData, field: string): string[] {
    const fallback = field === "createdBy" || field === "updatedBy" ? "local" : "";
    return [model[field] || fallback];
  }
  function choices(field: string): Map<string, string> {
    if (field === "folderId")
      return new Map(picks().map(({ value, label }) => [value, label]));
    const options = new Map<string, string>();
    for (const model of models()) {
      const [value] = modelValues(model, field);
      if (value) options.set(value, value);
    }
    return options;
  }
  const results = computed(() => {
    const term = query();
    const filters = conditions.filters();
    const matching = new Set(term ? folders().filter((f) =>
      modelFolderPath(folders(), f.id).toLocaleLowerCase().includes(term),
    ).map((f) => f.id) : []);
    return models().filter((m) =>
      matchesConditions(m, filters, modelValues) &&
      (!term || matching.has(m.folderId) ||
        [m.name, m.alias].some((value) => typeof value === "string" && value.toLocaleLowerCase().includes(term))),
    );
  });
  const fieldRefs = new Map<string, { focus(): void }>();
  let addControl: any,
    rawControl: any,
    rawTrigger: any,
    previewTrigger: any,
    importTrigger: any,
    codeTrigger: any,
    nameControl: any,
    folderName: any;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let mounted = true,
    ticket = 0,
    modalOwner = signal<ReturnType<typeof draft>>(null);
  cleanup(() => {
    mounted = false;
    if (focusTimer) clearTimeout(focusTimer);
    ++ticket;
  });
  const current = () => mounted && owner === w.project()?.id;
  function focusControl(target: () => { focus(): void } | undefined) {
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      if (current()) target()?.focus();
    }, 45);
  }
  const canAdd = () => {
    const schema = draft()?.schema;
    return (
      !!schema &&
      typeof schema === "object" &&
      !Array.isArray(schema) &&
      !schema.$ref &&
      (!schema.type || schema.type === "object")
    );
  };
  const fieldWidth = () =>
    Math.min(
      248,
      Math.max(
        96,
        (windowSize().width - (windowSize().width <= 790 ? 90 : 390)) * 0.29,
      ),
    );
  const typeCaption = (schema: any): string => {
    if (typeof schema === "boolean") return String(schema);
    if (schema?.$ref) return "$ref";
    return Array.isArray(schema?.type)
      ? schema.type.join(" | ")
      : schema?.type || "未指定";
  };
  const tableRow = () => ({
    ...row,
    minHeight: 32,
    paddingHorizontal: windowSize().width <= 850 ? 8 : 12,
    gap: windowSize().width <= 850 ? 8 : 12,
    borderBottomWidth: 1,
    borderColor: colors().line,
  });
  const typeChip = (type: string) => (
    <Label
      size={12}
      color={colors().blue}
      style={{
        borderRadius: cornerRadius,
        paddingHorizontal: 8,
        paddingVertical: 3,
        backgroundColor: colors().panel,
      }}
    >
      {type}
    </Label>
  );
  const picks = () => [
    { value: "", label: "根目录" },
    ...folders().map((v) => ({
      value: v.id,
      label: modelFolderPath(folders(), v.id),
    })),
  ];
  function act(action: () => void | Promise<void>) {
    error.set("");
    void Promise.resolve()
      .then(action)
      .catch((e) => {
        if (current()) error.set(e.message);
      });
  }
  function listSchema() {
    try {
      return { rows: schemaRows(draft()!.schema).slice(1), error: "" };
    } catch (e) {
      return { rows: [], error: (e as Error).message };
    }
  }
  function close() {
    ++ticket;
    if (open() === "raw") focusControl(() => rawTrigger);
    if (open() === "preview") focusControl(() => previewTrigger);
    if (open() === "import") focusControl(() => importTrigger);
    if (open() === "code") focusControl(() => codeTrigger);
    open.set("");
    error.set("");
    generated.set(undefined);
  }
  function editFolder(v: RecordData | null = null, parentId = "") {
    oldFolder.set(v);
    folder.set(v ? { ...v } : { name: "", parentId, description: "" });
    error.set("");
    open.set("folder");
  }
  effect(() => {
    const command = p.folderCommand;
    if (command) {
      p.consume();
      editFolder(command.edit, command.parentId);
    }
  });
  let openedKey = "";
  effect(() => {
    const key = p.editing ? (draft()?.key ?? "") : "";
    if (key && key !== openedKey && p.focusName) {
      focusControl(() => p.editing && p.focusName ? nameControl : undefined);
    }
    openedKey = key;
  });
  function editRaw(mode: "raw" | "import" = "raw") {
    if (draft()?.pending.length) throw Error("请先确认或取消正在添加的字段");
    modalOwner.set(draft());
    more.set(false);
    raw.set(JSON.stringify(draft()!.schema, null, 2));
    format.set("json");
    sourceText.clear();
    sample.set("");
    generated.set(undefined);
    open.set(mode);
  }
  function ownsDraft() {
    if (!current() || !draft() || modalOwner() !== draft())
      throw Error("模型草稿已变化，请重新打开");
  }
  function save(dismiss: () => void) {
    if (open() === "folder") {
      const old = oldFolder(),
        project = w.project()!;
      if (
        !current() ||
        (old &&
          JSON.stringify(folders().find((v) => v.id === old.id)) !==
            JSON.stringify(old))
      )
        throw Error("模型目录已有修改，请重新打开");
      if (!String(folder().name || "").trim()) {
        focusControl(() => folderName);
        throw Error("请输入目录名称");
      }
      const next = { ...project };
      saveModelFolder(next, old?.id, folder(), crypto.randomUUID());
      w.updateProject({ modelFolders: next.modelFolders });
    } else {
      ownsDraft();
      const schema = JSON.parse(raw());
      assertModelSchema(schema);
      state.change({ schema });
    }
    dismiss();
  }
  async function generateModelSample() {
    const request = ++ticket;
    error.set("");
    previewText.set("");
    try {
      const schema = draft()?.schema;
      const result = await postSample(w.api, w.projectPath(), { schema });
      if (request === ticket && current() && open() === "preview")
        previewText.set(JSON.stringify(result.sample, null, 2) ?? "null");
    } catch (cause) {
      if (request === ticket && current() && open() === "preview")
        error.set((cause as Error).message);
    }
  }
  function showModelPreview() {
    error.set("");
    open.set("preview");
    void generateModelSample();
  }
  function exportedModelName() {
    const formatted = formatFieldName(draft()?.name || "", "pascal");
    return /^[$A-Z_a-z][$\w]{0,99}$/.test(formatted) ? formatted : "DataModel";
  }

  async function infer() {
    ownsDraft();
    if (busy()) return;
    const id = ++ticket;
    busy.set(true);
    try {
      const result = await inferResponseSchema(w, format(), sample());
      if (!current() || id !== ticket) return;
      ownsDraft();
      assertModelSchema(result);
      generated.set(result);
    } catch (cause) {
      if (current() && id === ticket) throw cause;
    } finally {
      busy.set(false);
    }
  }
  function resetImportPreview() {
    ++ticket;
    error.set("");
    generated.set(undefined);
  }
  function dialogNotice() {
    return (
      <If when={error()}>
        <View role="alert" style={{
          marginHorizontal: 24,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: cornerRadius,
          backgroundColor: colors().redSoft,
        }}>
          <Label wrap color={colors().red}>{error()}</Label>
        </View>
      </If>
    );
  }
  function selectSource(value: string) {
    if (format() === value) return;
    sourceText.set(format(), sample());
    sample.set(sourceText.get(value) || "");
    format.set(value);
    resetImportPreview();
  }
  function writeSample(value: string) {
    sample.set(value);
    resetImportPreview();
  }
  function generateButton() {
    return (
      <Button
        label={caption("生成预览")}
        outline
        disabled={busy() || !sample().trim()}
        onPress={() => act(infer)}
      />
    );
  }
  function sampleEditor() {
    return (
      <CodeField
        id="model-sample"
        label="模型样例"
        placeholder={caption("粘贴样例或结构")}
        lineNumbers={false}
        language={format() === "mysql" ? "sql" : format() === "xml" ? "xml" : "json"}
        value={sample()}
        change={writeSample}
        style={{ height: 95 }}
      />
    );
  }
  function sampleFields() {
    return (
      <View style={{ gap: 8 }}>
        <Choice
          label="样例格式"
          valueColor={codeFormatColor}
          value={format()}
          options={[
            { value: "json", label: "JSON 样例" },
            { value: "xml", label: "XML" },
            { value: "json-schema", label: "JSON Schema" },
            { value: "mysql", label: "MySQL CREATE TABLE" },
          ]}
          change={selectSource}
        />
        {sampleEditor()}
        {generateButton()}
      </View>
    );
  }
  function structureSummary(schema: any) {
    let rows: ReturnType<typeof schemaRows>;
    try {
      rows = schemaRows(schema).slice(1);
    } catch (cause) {
      return <Label wrap color={colors().amber}>{(cause as Error).message}</Label>;
    }
    return (
      <View style={{ gap: 8 }}>
        <View style={{ ...row, gap: 8 }}>
          <Label>{caption("根节点")}</Label>
          {typeChip(typeCaption(schema))}
        </View>
        <Each of={rows} key={(field) => JSON.stringify(field.path)}>
          {(field) => (
            <View style={{ gap: 2, paddingLeft: Math.min(8, field().depth) * 8 }}>
              <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                <Label wrap bold style={{ flexShrink: 1 }}>{field().name}</Label>
                {typeChip(typeCaption(field().schema))}
                <If when={field().required}>
                  <Label size={12} color={colors().amber}>{caption("必填")}</Label>
                </If>
              </View>
              <If when={typeof field().schema?.description === "string" && field().schema.description}>
                <Label wrap size={12} color={colors().muted}>{caption(field().schema.description)}</Label>
              </If>
              <If when={field().schema && Object.hasOwn(field().schema, "default")}>
                <Label wrap size={12} color={colors().muted}>
                  {caption("默认值")} · {JSON.stringify(field().schema.default)}
                </Label>
              </If>
            </View>
          )}
        </Each>
      </View>
    );
  }
  async function edit(v: RecordData | null = null) {
    if (await state.begin(w, v)) {
      p.showEditor();
      expanded.set(true);
      error.set("");
      focusControl(() => nameControl);
    }
  }
  function beginField(after?: string) {
    const d = draft()!;
    if (!canAdd()) throw Error("当前根节点不能添加字段，请使用 Raw 编辑");
    if (d.pending.length >= 20) throw Error("请先确认或取消已有字段");
    const pending = d.pending.slice(),
      id = crypto.randomUUID();
    const index =
      after === undefined
        ? pending.length
        : pending.findIndex((v) => v.id === after) + 1;
    if (after && !index) throw Error("字段草稿已变化，请重新添加");
    pending.splice(index, 0, { id, name: "" });
    state.change({ pending });
    expanded.set(true);
    focusControl(() => fieldRefs.get(id));
  }
  function finishField(id: string, accept: boolean) {
    const d = draft()!;
    const index = d.pending.findIndex((v) => v.id === id);
    if (index === -1) return;
    let schema = d.schema;
    try {
      if (accept) schema = addSchemaProperty(schema, [], d.pending[index].name);
    } catch (e) {
      focusControl(() => fieldRefs.get(id));
      throw e;
    }
    const pending = d.pending.filter((v) => v.id !== id);
    state.change({ schema, pending });
    const neighbor = pending[index] || pending.at(-1);
    focusControl(() => (neighbor ? fieldRefs.get(neighbor.id) : addControl));
  }
  const updateFolder = (k: string, v: string) =>
    folder.set({ ...folder(), [k]: v });
  return (
    <View style={{ gap: 12 }}>
      <If
        when={p.editing && draft()?.owner === owner}
        else={
          <ModelList
            models={results()} folders={folders()} narrow={p.narrow}
            query={p.query} changeQuery={p.changeQuery}
            edit={(m) => act(() => edit(m))}
            apply={w.current() ? (m) => {
              w.edit({ schema: copyProjectData(m.schema) });
              w.select(w.selected());
              w.mode.set("设计");
            } : undefined}
            filterCount={conditions.filters().filter((f) => f.options.size).length}
            filterMenu={
              <DirectoryFiltersMenu
                triggerId="models-filter-folders"
                fields={fields}
                choices={choices}
                rows={models()}
                resultCount={results().length}
                items={conditions.filters()}
                update={conditions.updateFilter}
                add={conditions.addFilter}
                remove={conditions.removeFilter}
                clear={conditions.clearFilters}
              />
            }
          />
        }
      >
        {() => (
          <View style={{ gap: 0 }}>
            <View
              style={{
                ...row,
                flexDirection: windowSize().width <= 560 ? "column" : "row",
                alignItems: windowSize().width <= 560 ? "stretch" : "center",
                gap: 8,
              }}
            >
              <Field
                bind={(v) => (nameControl = v)}
                label="模型名称"
                value={draft()!.name}
                placeholder="输入模型名称，建议使用代码模型名称或其同义词"
                change={(name) => state.change({ name })}
                style={{
                  flex: windowSize().width <= 560 ? undefined : 1,
                  height: 32,
                  fontSize: 16,
                  paddingHorizontal: 2,
                  borderColor: "transparent",
                }}
              />
              <View style={{ ...row, gap: 8, justifyContent: "flex-end" }}>
                <If when={!!draft()?.base}>
                  <Button label="删除模型" outline color={colors().red}
                    onPress={() => act(async () => {
                      const model = draft()?.base;
                      if (model && await state.removeModel(w, model)) {
                        p.afterDelete();
                        await w.save();
                      }
                    })} />
                </If>
                <Button
                  id="model-save"
                  primary
                  title="保存模型"
                  label="保存"
                  onPress={() =>
                    act(async () => {
                      state.apply(w);
                      await w.save();
                    })
                  }
                />
                <DropdownMenu align="end" trigger={<Button title="模型保存选项" icon="chevron-down" />}>
                  <DropdownItem onSelect={() => act(() => state.apply(w))}>
                    <Label>仅应用到项目草稿</Label>
                  </DropdownItem>
                </DropdownMenu>
              </View>
            </View>
            <If when={typeof draft()?.schema === "object" && !!draft()?.schema}>
              <View style={{ marginTop: 8 }}>
                <Field label="模型描述" placeholder="添加描述信息"
                  value={typeof draft()?.schema?.description === "string" ? draft()!.schema.description : ""}
                  change={(description) => {
                    const schema = { ...draft()!.schema };
                    if (description) schema.description = description;
                    else delete schema.description;
                    state.change({ schema });
                  }} />
              </View>
            </If>
            <View style={{ ...row, gap: 8, paddingVertical: 6 }}>
              <Label color={colors().muted}>模型别名</Label>
              <Field
                id="model-alias"
                label="模型别名"
                placeholder="可选"
                value={draft()!.alias}
                maxLength={200}
                change={(alias) => state.change({ alias })}
                style={{ flex: 1, minWidth: 0, height: 30 }}
              />
            </View>
            <View style={{ ...row, gap: 6, marginTop: 4, marginBottom: 6 }}>
              <Label>模型目录</Label>
              <Choice
                customNames label="模型目录"
                value={draft()!.folderId}
                options={picks()}
                change={(folderId) => state.change({ folderId })}
                style={{
                  height: 27,
                  width: Math.min(152, windowSize().width * 0.4),
                  justifyContent: "space-between",
                  borderWidth: 1,
                  borderColor: colors().line,
                }}
              />
              <View style={{ flex: 1 }} />
              <Button
                label={p.backLabel}
                style={{ height: 26 }}
                onPress={p.back}
              />
            </View>
            <View
              style={{
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                minHeight: 112,
                paddingBottom: 30,
              }}
            >
              <View style={{ ...tableRow(), minHeight: 37, flexWrap: "wrap", columnGap: 4 }}>
                <Label style={{ flex: 1, minWidth: 56 }} size={14}>
                  数据结构
                </Label>
                <Button
                  id="model-structure-preview"
                  bind={(v) => (previewTrigger = v)}
                  label={caption("预览")}
                  onPress={showModelPreview}
                />
                <Button
                  id="model-structure-code"
                  bind={(v) => (codeTrigger = v)}
                  label={caption("生成代码")}
                  onPress={() => {
                    error.set("");
                    open.set("code");
                  }}
                />
                <Button
                  id="model-structure-import"
                  bind={(v) => (importTrigger = v)}
                  label={caption("智能导入")}
                  onPress={() => act(() => editRaw("import"))}
                />
                <Button
                  bind={(v) => (rawTrigger = v)}
                  label="Raw编辑"
                  onPress={() => act(editRaw)}
                />
              </View>
              <View style={{ ...tableRow(), minHeight: 42 }}>
                <View style={{ width: fieldWidth(), alignItems: "flex-start" }}>
                  <Button
                    label="根节点"
                    expanded={expanded()}
                    icon={expanded() ? "chevron-down" : "chevron-right"}
                    size={12}
                    style={{ paddingHorizontal: 0 }}
                    onPress={() => expanded.set(!expanded())}
                  />
                </View>
                <View style={{ ...row, gap: 4 }}>
                  <If when={canAdd()}>
                    {() => (
                      <Button
                        bind={(v) => (addControl = v)}
                        icon="model-add"
                        size={16}
                        title="添加根字段"
                        color={colors().green}
                        style={{ height: 24, width: 21, paddingHorizontal: 0 }}
                        onPress={() => act(() => beginField())}
                      />
                    )}
                  </If>
                  {typeChip(typeCaption(draft()!.schema))}
                </View>
                <Label wrap color={colors().muted} style={{ flex: 1 }}>
                  {draft()!.schema?.description || ""}
                </Label>
              </View>
              <If when={expanded()}>
                {() => (
                  <View>
                    <If when={!!listSchema().error}>
                      {() => (
                        <Label wrap color={colors().amber}>
                          {listSchema().error}
                        </Label>
                      )}
                    </If>
                    <Each
                      of={listSchema().rows as RecordData[]}
                      key={(r) => JSON.stringify(r.path)}
                    >
                      {(r, i) => (
                        <View style={tableRow()}>
                          <Label
                            wrap
                            style={{
                              width: fieldWidth(),
                              paddingLeft: Math.min(8, r().depth) * 8,
                            }}
                          >
                            {r().name}
                          </Label>
                          <View
                            style={{
                              width: windowSize().width < 650 ? 82 : 108,
                              alignItems: "flex-start",
                            }}
                          >
                            <If
                              when={isModelTypeProperty(r())}
                              else={typeChip(typeCaption(r().schema))}
                            >
                              {() => (
                                <Choice
                                  label={r().name + " 的字段类型"}
                                  value={r().schema.type}
                                  options={options(orderedTypes)}
                                  color={colors().blue}
                                  style={{
                                    height: 25,
                                    width: "100%",
                                    borderRadius: cornerRadius,
                                    backgroundColor: colors().panel,
                                  }}
                                  change={(v) =>
                                    act(() =>
                                      state.change({
                                        schema: changeWorkspaceModelFieldType(
                                          draft()!.schema,
                                          i(),
                                          v,
                                        ),
                                      }),
                                    )
                                  }
                                />
                              )}
                            </If>
                          </View>
                          <View style={{ flex: 1, minWidth: 22 }}>
                            <If
                              when={isModelRequiredProperty(r())}
                              else={
                                <Label size={12}>
                                  {r().required ? "必填" : ""}
                                </Label>
                              }
                            >
                              {() => (
                                <View
                                  role="checkbox"
                                  accessibilityLabel={r().name + " 必需"}
                                  accessibilityState={{
                                    checked: !!r().required,
                                  }}
                                  tooltip={
                                    <TooltipBubble
                                      text={caption(r().required ? "取消必填" : "设为必填")}
                                    />
                                  }
                                  focusable
                                  onPress={() =>
                                    act(() =>
                                      state.change({
                                        schema: setWorkspaceModelFieldRequired(
                                          draft()!.schema,
                                          i(),
                                          !r().required,
                                        ),
                                      }),
                                    )
                                  }
                                  hoverStyle={{
                                    backgroundColor: r().required
                                      ? colors().soft
                                      : colors().hover,
                                  }}
                                  focusVisibleStyle={{
                                    outlineWidth: 2,
                                    outlineColor: colors().blue,
                                  }}
                                  style={{
                                    height: 22,
                                    width: 22,
                                    borderRadius: cornerRadius,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderWidth: 1,
                                    borderColor: r().required
                                      ? colors().blue
                                      : colors().line,
                                    backgroundColor: r().required
                                      ? colors().soft
                                      : colors().bg,
                                    cursor: "pointer",
                                    transitionProperty: reduceAppMotion()
                                      ? "none"
                                      : "background-color, border-color",
                                    transitionDuration: reduceAppMotion() ? 0 : 140,
                                  }}
                                >
                                  <Label
                                    color={
                                      r().required
                                        ? colors().blue
                                        : colors().muted
                                    }
                                    size={16}
                                  >
                                    ∗
                                  </Label>
                                </View>
                              )}
                            </If>
                          </View>
                          <Label
                            wrap
                            style={{ flex: 1.2 }}
                            color={colors().muted}
                          >
                            {r().schema?.description || ""}
                          </Label>
                        </View>
                      )}
                    </Each>
                    <Each of={draft()!.pending} key={(v) => v.id}>
                      {(v) => (
                        <View
                          style={{
                            ...tableRow(),
                            flexWrap:
                              windowSize().width < 500 ? "wrap" : "nowrap",
                          }}
                        >
                          <View style={{ width: fieldWidth(), paddingLeft: 8 }}>
                            <Field
                              label="新字段名称"
                              cancel={() =>
                                act(() => finishField(v().id, false))
                              }
                              bind={(node) => {
                                if (node) fieldRefs.set(v().id, node);
                                else fieldRefs.delete(v().id);
                              }}
                              value={v().name}
                              placeholder="请输入字段名称"
                              change={(name) =>
                                state.change({
                                  pending: draft()!.pending.map((r) =>
                                    r.id === v().id ? { ...r, name } : r,
                                  ),
                                })
                              }
                              submit={() =>
                                act(() => finishField(v().id, true))
                              }
                              style={{ height: 28 }}
                            />
                          </View>
                          <View
                            style={{
                              width: windowSize().width < 650 ? 24 : 108,
                              alignItems: "flex-start",
                            }}
                          >
                            <Button
                              icon="model-add"
                              size={16}
                              title="在此字段后添加"
                              style={{
                                height: 24,
                                width: 22,
                                paddingHorizontal: 0,
                              }}
                              color={colors().green}
                              onPress={() => act(() => beginField(v().id))}
                            />
                          </View>
                          <View style={{ ...row, gap: 3 }}>
                            <Button
                              label="确认字段"
                              title="确认"
                              style={{ paddingHorizontal: 4 }}
                              onPress={() =>
                                act(() => finishField(v().id, true))
                              }
                            />
                            <Button
                              label="取消字段"
                              style={{ paddingHorizontal: 4 }}
                              onPress={() =>
                                act(() => finishField(v().id, false))
                              }
                            />
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                )}
              </If>
            </View>
          </View>
        )}
      </If>
      <If when={!!error() && !open()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
      <If when={open() === "folder"}>
        {() => (
          <ShareWindow
            title="模型目录"
            form
            focus={() => folderName?.focus()}
            height={432}
            action="保存"
            close={close}
            submit={(dismiss) => act(() => save(dismiss))}
            notice={
              <If when={error()}>
                {() => (
                  <View
                    role="alert"
                    style={{
                      flexShrink: 0,
                      marginHorizontal: 24,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: cornerRadius,
                      backgroundColor: colors().redSoft,
                    }}
                  >
                    <Label wrap color={colors().red}>{error()}</Label>
                  </View>
                )}
              </If>
            }
          >
            <View style={{ gap: 6 }}>
              <Label>目录名称</Label>
              <Field
                label="目录名称"
                bind={(v) => (folderName = v)}
                value={folder().name || ""}
                change={(v) => updateFolder("name", v)}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Label>父目录</Label>
              <Choice
                customNames label="上级目录"
                options={picks().filter((v) => v.value !== oldFolder()?.id)}
                value={folder().parentId || ""}
                change={(v) => updateFolder("parentId", v)}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Label>说明</Label>
              <Field
                label="目录说明"
                multiline
                value={folder().description || ""}
                style={{ height: 70 }}
                change={(v) => updateFolder("description", v)}
              />
            </View>
            <If when={oldFolder()}>
              {() => (
                <Label wrap color={colors().muted}>
                  移动目录会保留模型和子目录的 ID。仅空目录可以删除。
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
      <If when={open() === "code"}>
        {() => (
          <ResponseSchemaToolDialog
            w={w}
            tool="code"
            idPrefix="dictionary-model"
            schema={draft()?.schema}
            defaultModelName={exportedModelName()}
            modelCodePreferences={codePreferences()}
            onCodePreferences={codePreferences.set}
            close={close}
          />
        )}
      </If>
      <If when={open() === "preview"}>
        {() => (
          <ShareWindow title={caption("模型预览")} splitEditor height={548} width={894} close={close} notice={dialogNotice()}>
            <View style={{ flex: 1, minHeight: 0, flexDirection: windowSize().width < 570 ? "column" : "row", gap: 12 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 10, padding: 12, borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
                <Label bold>{caption("数据结构")}</Label>
                <Scroll style={{ flex: 1, minHeight: 0 }}>
                  {structureSummary(draft()?.schema)}
                </Scroll>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 8, padding: 12, borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
                <View style={{ ...row, justifyContent: "space-between" }}>
                  <Label bold>{caption("Mock 示例")}</Label>
                  <Button
                    id="model-preview-refresh"
                    label={caption("刷新")}
                    tooltip={caption("重新生成模型示例")}
                    onPress={() => void generateModelSample()}
                  />
                </View>
                <Scroll style={{ flex: 1, minHeight: 0 }}>
                  <View accessibilityLiveRegion="polite" style={{ padding: 10, backgroundColor: colors().panel, borderRadius: cornerRadius }}>
                  <If when={previewText()} else={<Label wrap color={colors().muted}>{caption(error() ? "示例暂不可用" : "正在生成示例…")}</Label>}>
                    <CodePreview
                      id="model-preview-sample"
                      label="Mock 示例"
                      language="json"
                      value={previewText()}
                    />
                  </If>
                  </View>
                </Scroll>
              </View>
            </View>
          </ShareWindow>
        )}
      </If>
      <If when={open() === "import"}>
        {() => (

          <SchemaImportDialog
            w={w}
            idPrefix="model"
            schema={modalOwner()?.schema}
            modelPreview={structureSummary}
            beforeApply={ownsDraft}
            onApply={(schema) => state.change({ schema })}
            close={close}
          />
        )}
      </If>
      <If when={open() === "raw"}>
        {() => (
          <ShareWindow
            title="Raw"
            height={518}
            width={880}
            form
            focus={() => {
              rawControl?.focus();
              rawControl?.setSelection(0, 0);
            }}
            footerTools={
              <Button
                label="更多"
                expanded={more()}
                icon={more() ? "chevron-down" : "chevron-right"}
                onPress={() => more.set(!more())}
              />
            }
            action="应用到模型草稿"
            close={close}
            submit={(dismiss) => act(() => save(dismiss))}
            locked={busy()}
            notice={dialogNotice()}
          >
            <BodyEditor
              id="model-raw"
              label="模型 Schema JSON"
              value={raw()}
              language="json"
              font={13}
              line={19}
              bind={(c) => (rawControl = c)}
              owner={() => modalOwner()}
              onInput={raw.set}
              style={{
                height: Math.max(
                  110,
                  Math.min(more() ? 150 : 398, windowSize().height - 156),
                ),
                borderWidth: 1,
                borderColor: colors().edge,
                borderRadius: cornerRadius,
                backgroundColor: colors().bg,
              }}
              styles={{
                content: {
                  paddingHorizontal: 8,
                  paddingVertical: 7,
                  color: colors().text,
                  backgroundColor: colors().bg,
                },
                gutter: {
                  width: 42,
                  paddingTop: 7,
                  paddingRight: 7,
                  alignItems: "flex-end",
                  borderRightWidth: 1,
                  borderRightColor: colors().line,
                  backgroundColor: colors().panel,
                },
                lineNumber: { color: colors().muted },
                activeLineNumber: { color: colors().muted },
              }}
            />
            <If when={more()}>
              {() => (
                <View style={{ gap: 8 }}>
                  <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                    <Button
                      label="格式化"
                      onPress={() =>
                        act(() =>
                          raw.set(JSON.stringify(JSON.parse(raw()), null, 2)),
                        )
                      }
                    />
                    <Button
                      label="复制"
                      onPress={() =>
                        act(async () => {
                          await Clipboard.writeText(raw());
                        })
                      }
                    />
                  </View>
                  <Label bold>从 JSON / XML / MySQL DDL 生成 Schema</Label>
                  {sampleFields()}
                  <If when={generated() !== undefined}>
                    {() => (
                      <View style={{ gap: 6 }}>
                        <CodePreview
                          label="结构预览"
                          language="json"
                          value={JSON.stringify(generated(), null, 2)}
                        />
                        <If when={format() === "json"}>
                          {() => (
                            <Label wrap>
                              生成请求样例时优先使用 example。修改结构后，请同步更新或删除 example。
                            </Label>
                          )}
                        </If>
                        <Button
                          label="使用预览"
                          onPress={() => {
                            raw.set(JSON.stringify(generated(), null, 2));
                            generated.set(undefined);
                          }}
                        />
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
    </View>
  );
}
