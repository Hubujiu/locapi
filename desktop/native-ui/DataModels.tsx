import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { formatFieldName } from "../../src/shared/field-naming.js";
import {
  Clipboard,
  View,
  signal,
  windowSize,
  cleanup,
  computed,
  effect,
  type JSX,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { confirmDialog } from "./ConfirmDialog";
import { EmptyState } from "./primitives";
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
import {
  modelFolderPath,
  orderedModelItems,
} from "../../src/shared/model-folders.js";
import {
  removeEmptyModelFolder,
  saveModelFolder,
} from "../../src/shared/model-folder-actions.js";
import {
  inferSchemaFromJSON,
  inferSchemaFromMySQL,
  appendInferredFields,
  nameInferredFields,
  schemaFromMySQLMetadata,
} from "../../src/shared/schema-inference.js";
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
import { ShareCheck } from "./SharePicker";
import { ShareWindow } from "./ShareWindow";
import { ResponseSchemaToolDialog } from "./ResponseSchemaTools";
import type { ModelCodePreferences } from "./FormCodeDialog";
import type { Workspace, RecordData } from "./workspace";

export function DataModels(p: {
  w: Workspace;
  query: string;
  listSearch: JSX.Element;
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
  const importMode = signal("replace");
  const importNaming = signal("original");
  const importConnections = signal<RecordData[]>([]);
  const importTables = signal<string[]>([]);
  const importConnection = signal("");
  const importTable = signal("");
  const includeComments = signal(true);
  const metadataLoading = signal(false);
  let metadataRevision = 0;
  const folder = signal<RecordData>({}),
    oldFolder = signal<RecordData | null>(null),
    closed = signal<string[]>([]),
    expanded = signal(true);
  const folders = (): RecordData[] => w.project()?.modelFolders || [],
    models = (): RecordData[] => w.project()?.dictionary || [];
  const query = () => p.query.trim().toLocaleLowerCase();
  const sort = signal("default");
  const selectedFolders = signal<string[]>([]);
  const pendingFolders = signal<string[]>([]);
  const folderSearch = signal("");
  let filterButton: { focus(): void } | undefined;
  let folderSearchInput: { focus(): void } | undefined;
  const folderFilters = () => selectedFolders().filter(
    (id) => !id || folders().some((item) => item.id === id),
  );
  const filtering = () => !!query() || folderFilters().length > 0;
  const sortModels = (items: RecordData[]): RecordData[] => sort() === "default"
    ? orderedModelItems(items, (model: RecordData) => model.sort)
    : items.slice().sort((a, b) =>
        (sort() === "name-asc" ? 1 : -1) * String(a.name).localeCompare(String(b.name)),
      );
  const results = computed(() => {
    const term = query();
    const allFolders = folders();
    const allModels = models();
    const selected = new Set(folderFilters());
    if (!term && !selected.size) return { folders: allFolders, models: allModels };

    const byId = new Map(allFolders.map((folder) => [folder.id, folder]));
    const matchingFolders = new Set(
      allFolders
        .filter((folder) =>
          term && modelFolderPath(allFolders, folder.id)
            .toLocaleLowerCase()
            .includes(term),
        )
        .map((folder) => folder.id),
    );
    const matchingModels = allModels.filter(
      (model) => (!selected.size || selected.has(model.folderId || "")) && (
        !term ||
        [model.name, model.alias].some((value) =>
          typeof value === "string" && value.toLocaleLowerCase().includes(term),
        ) ||
        matchingFolders.has(model.folderId)
      ),
    );
    const visibleFolders = new Set();
    function includeAncestors(id: string | undefined) {
      while (id && byId.has(id) && !visibleFolders.has(id)) {
        visibleFolders.add(id);
        id = byId.get(id)?.parentId;
      }
    }
    if (!selected.size) matchingFolders.forEach(includeAncestors);
    matchingModels.forEach((model) => includeAncestors(model.folderId));
    return {
      folders: allFolders.filter((folder) => visibleFolders.has(folder.id)),
      models: matchingModels,
    };
  });
  effect(() => {
    if (filtering()) closed.set([]);
  });
  const fieldRefs = new Map<string, { focus(): void }>();
  let addControl: any,
    rawControl: any,
    rawTrigger: any,
    previewTrigger: any,
    importTrigger: any,
    codeTrigger: any,
    sampleInput: any,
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
  const matchingDirectoryOptions = computed(() => {
    const term = folderSearch().trim().toLocaleLowerCase();
    return picks().filter(({ label }) => caption(label).toLocaleLowerCase().includes(term));
  });
  function clearFolderSearch() {
    folderSearch.set("");
    folderSearchInput?.focus();
  }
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
    ++metadataRevision;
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
    importMode.set("replace");
    importNaming.set("original");
    importConnections.set([]);
    importTables.set([]);
    importConnection.set("");
    importTable.set("");
    includeComments.set(true);
    metadataLoading.set(false);
    sample.set("");
    generated.set(undefined);
    open.set(mode);
  }
  function ownsDraft() {
    if (!current() || !draft() || modalOwner() !== draft())
      throw Error("模型草稿已变化，请重新打开");
  }
  function save() {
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
      const schema = open() === "import" ? generated() : JSON.parse(raw());
      assertModelSchema(schema);
      state.change({ schema });
    }
    close();
  }
  async function generateModelSample() {
    const request = ++ticket;
    error.set("");
    previewText.set("");
    try {
      const schema = draft()?.schema;
      const result = await w.api(w.projectPath() + "/sample", "POST", { schema });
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
    const id = ++ticket,
      source = sample(),
      f = format(),
      naming = importNaming(),
      mode = importMode(),
      comments = includeComments(),
      connectionId = importConnection(),
      table = importTable();
    const stillCurrent = () => id === ticket && source === sample() &&
      f === format() && naming === importNaming() && mode === importMode();
    busy.set(true);
    try {
      const proposal =
        f === "database"
          ? schemaFromMySQLMetadata(await w.api(w.projectPath() + "/dictionary-database", "POST", { connectionId, table }), comments)
          : f === "json"
          ? inferSchemaFromJSON(source)
          : f === "json-schema"
            ? JSON.parse(source)
            : f === "mysql"
              ? inferSchemaFromMySQL(source)
              : await w.desktop?.inferXMLSchema?.(source);
      if (proposal === undefined) throw Error("XML 解析服务不可用");
      assertModelSchema(proposal);
      if (!stillCurrent()) return;
      ownsDraft();
      const named = nameInferredFields(proposal, f, naming);
      const result = mode === "append" && f !== "json-schema"
        ? appendInferredFields(draft()?.schema, named)
        : named;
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
        ? await w.api(w.projectPath() + "/dictionary-database", "POST", { connectionId })
        : await w.api(w.projectPath() + "/database-connections");
      if (!current() || open() !== "import" || format() !== "database" || request !== metadataRevision) return;
      if (connectionId) importTables.set(result);
      else importConnections.set(result.filter((entry: RecordData) => entry.type === "mysql"));
    } catch (cause) {
      if (current() && open() === "import" && format() === "database" && request === metadataRevision)
        error.set((cause as Error).message);
    } finally {
      if (request === metadataRevision) metadataLoading.set(false);
    }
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
  function sampleFields() {
    return (
      <View style={{ gap: 8 }}>
        <Choice
          label="样例格式"
          value={format()}
          options={[
            { value: "json", label: "JSON 样例" },
            { value: "xml", label: "XML" },
            { value: "json-schema", label: "JSON Schema" },
            { value: "mysql", label: "MySQL CREATE TABLE" },
            ...(open() === "import" ? [{ value: "database", label: caption("MySQL 数据库连接") }] : []),
          ]}
          change={(value) => {
            format.set(value);
            resetImportPreview();
            ++metadataRevision;
            importConnection.set("");
            importTables.set([]);
            importTable.set("");
            metadataLoading.set(false);
            if (value === "database") void loadMetadata();
          }}
        />
        <If when={open() === "import" && format() !== "json-schema"}>
          <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 138 }}>
              <Label size={12} color={colors().muted}>{caption("应用方式")}</Label>
              <Choice
                id="model-import-mode"
                label={caption("应用方式")}
                value={importMode()}
                options={[
                  { value: "replace", label: caption("替换结构") },
                  { value: "append", label: caption("追加新字段") },
                ]}
                change={(value) => {
                  importMode.set(value);
                  resetImportPreview();
                }}
              />
            </View>
            <View style={{ flex: 1, minWidth: 138 }}>
              <Label size={12} color={colors().muted}>{caption("字段命名")}</Label>
              <Choice
                id="model-import-naming"
                label={caption("字段命名")}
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
        </If>
        <If when={format() === "database"} else={<Field
          label="模型样例"
          placeholder={caption("粘贴样例或结构")}
          bind={(input) => (sampleInput = input)}
          multiline
          value={sample()}
          change={(value) => {
            sample.set(value);
            resetImportPreview();
          }}
          style={{ height: 95, fontFamily: "monospace" }}
        />}>
          <View style={{ gap: 8 }}>
            <Label wrap size={12} color={colors().muted}>{caption("使用当前项目已登记的 MySQL 会话读取表结构。")}</Label>
            <Choice
              id="model-import-db-connection"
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
            <Choice
              id="model-import-db-table"
              label={caption("数据库表")}
              disabled={metadataLoading() || !importTables().length}
              value={importTable()}
              options={[
                { value: "", label: caption("请选择数据库表") },
                ...importTables().map((table) => ({ value: table, label: table })),
              ]}
              change={(table) => {
                importTable.set(table);
                resetImportPreview();
              }}
            />
            <View style={{ ...row, gap: 8 }}>
              <ShareCheck
                label={caption("将列注释写入字段描述")}
                on={includeComments()}
                change={() => {
                  includeComments.set(!includeComments());
                  resetImportPreview();
                }}
              />
              <Label wrap>{caption("将列注释写入字段描述")}</Label>
            </View>
            <If when={metadataLoading()}>
              <Label wrap size={12} color={colors().muted}>{caption("正在读取数据库元数据…")}</Label>
            </If>
            <If when={!metadataLoading() && !error() && !importConnections().length}>
              <Label wrap size={12} color={colors().muted}>{caption("暂无 MySQL 会话。请先在数据库管理中登记连接。")}</Label>
            </If>
            <If when={!metadataLoading() && !error() && importConnection() && !importTables().length}>
              <Label wrap size={12} color={colors().muted}>{caption("该连接没有可导入的表。")}</Label>
            </If>
          </View>
        </If>
        <Button
          label="生成预览"
          outline
          disabled={busy() || (format() === "database" ? metadataLoading() || !importTable() : !sample().trim())}
          onPress={() => act(infer)}
        />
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
  async function deleteFolder(v: RecordData) {
    const result = await confirmDialog.show({
      title: "删除空模型目录",
      description: "删除「" + v.name + "」？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (result.action !== "delete" || !current()) return;
    if (state.tabs().some((item) => item.owner === owner && item.folderId === v.id))
      throw Error("目录中仍有打开的模型，请先移动模型或关闭草稿");
    const next = { ...w.project()! };
    removeEmptyModelFolder(next, v.id);
    w.updateProject({ modelFolders: next.modelFolders });
  }
  async function edit(v: RecordData | null = null) {
    if (await state.begin(w, v)) {
      p.showEditor();
      expanded.set(true);
      error.set("");
      focusControl(() => nameControl);
    }
  }
  function group(parent: string, depth = 0): any {
    return (
      <View style={{ gap: 7, paddingLeft: depth ? 12 : 0 }}>
        <Each
          of={
            sortModels(results().models.filter((m) => (m.folderId || "") === parent))
          }
          key={(m) => m.id || m.name}
        >
          {(m) => (
            <View
              style={{
                padding: 12,
                gap: 8,
                borderWidth: 1,
                borderRadius: cornerRadius,
                borderColor: colors().line,
              }}
            >
              <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                <View style={{ flex: 1, minWidth: 92, gap: 3 }}>
                  <Label bold wrap>{m().name}</Label>
                  <If when={typeof m().alias === "string" && !!m().alias}>
                    {() => <Label size={12} wrap color={colors().muted}>{m().alias}</Label>}
                  </If>
                </View>
                <Button
                  label="编辑"
                  outline
                  title={"编辑模型 " + m().name}
                  onPress={() => act(() => edit(m()))}
                />
                <Button
                  label="应用到当前接口"
                  outline
                  disabled={!w.current()}
                  onPress={() => {
                    w.edit({ schema: copyProjectData(m().schema) });
                    w.select(w.selected());
                    w.mode.set("设计");
                  }}
                />
              </View>
              <Label
                wrap
                style={{
                  fontFamily: "monospace",
                  backgroundColor: colors().panel,
                  padding: 10,
                  userSelect: "text",
                }}
              >
                {JSON.stringify(m().schema, null, 2)}
              </Label>
            </View>
          )}
        </Each>
        <Each
          of={
            orderedModelItems(
              results().folders.filter((f) => (f.parentId || "") === parent),
              (f: RecordData) => f.sort,
            ) as RecordData[]
          }
          key={(v) => v.id}
        >
          {(v) => (
            <View
              style={{
                gap: 4,
                borderWidth: 1,
                borderRadius: cornerRadius,
                borderColor: colors().line,
                padding: 12,
              }}
            >
              <View style={{ ...row, flexWrap: "wrap", gap: 5 }}>
                <Button
                  icon={
                    closed().includes(v().id) ? "chevron-right" : "chevron-down"
                  }
                  expanded={!closed().includes(v().id)}
                  label={v().name}
                  style={{ flex: 1, justifyContent: "flex-start" }}
                  onPress={() =>
                    closed.set(
                      closed().includes(v().id)
                        ? closed().filter((id) => id !== v().id)
                        : [...closed(), v().id],
                    )
                  }
                />
                <Button label="编辑目录" onPress={() => editFolder(v())} />
                <Button
                  label="删除空目录"
                  color={colors().red}
                  disabled={
                    models().some((m) => m.folderId === v().id) ||
                    folders().some((f) => f.parentId === v().id)
                  }
                  onPress={() => act(() => deleteFolder(v()))}
                />
              </View>
              <If when={!closed().includes(v().id)}>
                {() => (
                  <View style={{ gap: 4 }}>
                    <If when={v().description}>
                      {() => (
                        <Label color={colors().muted} wrap>
                          {v().description}
                        </Label>
                      )}
                    </If>
                    {group(v().id, depth + 1)}
                    <If
                      when={
                        !models().some((m) => m.folderId === v().id) &&
                        !folders().some((f) => f.parentId === v().id)
                      }
                    >
                      {() => <Label color={colors().muted}>空模型目录</Label>}
                    </If>
                  </View>
                )}
              </If>
            </View>
          )}
        </Each>
      </View>
    );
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
  function closeFilters() {
    open.set("");
    focusControl(() => filterButton);
  }
  return (
    <View style={{ gap: 12 }}>
      <If
        when={p.editing && draft()?.owner === owner}
        else={
          <View style={{ gap: 12 }}>
            <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
              <View style={{ flex: 1, minWidth: 120, gap: 6 }}>
                <Label bold size={23}>
                  数据模型
                </Label>
                <Label color={colors().muted} wrap>
                  统一管理可复用的字段定义与枚举
                </Label>
              </View>
              <Button
                label="＋ 新建目录"
                outline
                onPress={() => editFolder()}
              />
              <Button
                label="＋ 新建数据模型"
                primary
                onPress={() => act(() => edit())}
              />
            </View>
            {p.listSearch}
            <View role="group" accessibilityLabel={caption("模型列表选项")} style={{ ...row, flexWrap: "wrap", gap: 8 }}>
              <Button
                id="models-filter-folders"
                bind={(button) => (filterButton = button)}
                label="筛选目录"
                outline
                selected={folderFilters().length > 0}
                expanded={open() === "filters"}
                onPress={() => {
                  pendingFolders.set(folderFilters());
                  folderSearch.set("");
                  open.set("filters");
                }}
              >
                <If when={folderFilters().length > 0}>
                  <Label size={11} color={colors().blue} bold>{folderFilters().length}</Label>
                </If>
              </Button>
              <Choice
                id="models-sort"
                label="模型排序"
                value={sort()}
                options={[
                  { value: "default", label: "默认顺序" },
                  { value: "name-asc", label: "名称升序" },
                  { value: "name-desc", label: "名称降序" },
                ]}
                change={sort.set}
                style={{ width: 132, borderWidth: 1, borderColor: colors().edge }}
              />
              <If when={folderFilters().length > 0}>
                {() => (
                  <Button label="清除目录筛选" onPress={() => selectedFolders.set([])} />
                )}
              </If>
            </View>
            <If
              when={results().models.length || results().folders.length}
              else={
                <View
                  accessibilityLiveRegion="polite"
                  style={{
                    gap: 8,
                    minHeight: 128,
                    padding: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors().panel,
                    borderColor: colors().line,
                    borderWidth: 1,
                    borderRadius: cornerRadius,
                  }}
                >
                  <Glyph
                    name={filtering() ? "search" : "model"}
                    size={25}
                    color={colors().muted}
                  />
                  <Label bold>
                    {filtering() ? "无匹配的模型或目录" : "暂无数据模型"}
                  </Label>
                  <Label wrap color={colors().muted}>
                    {filtering()
                      ? "调整搜索词或目录筛选。"
                      : "新建数据模型后，可在接口设计中复用它。"}
                  </Label>
                </View>
              }
            >
              {() => (
                <View style={{ gap: 8 }}>
                  <If when={filtering()}>
                    {() => (
                      <View accessibilityLiveRegion="polite">
                        <Label size={12} color={colors().muted}>
                          {`找到 ${results().models.length} 个模型 · ${results().folders.length} 个目录`}
                        </Label>
                      </View>
                    )}
                  </If>
                  {group("")}
                </View>
              )}
            </If>
          </View>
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
                label="模型目录"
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
                  label={caption("从样例生成")}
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
                                  popupMinWidth={112}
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
      <If when={open() === "filters"}>
        {() => (
          <ShareWindow
            title="筛选目录"
            width={450}
            height={325}
            form
            action="应用"
            focus={() => folderSearchInput?.focus()}
            close={closeFilters}
            submit={() => {
              selectedFolders.set(pendingFolders());
              closeFilters();
            }}
          >
            <View style={{ gap: 8 }}>
              <Label wrap color={colors().muted}>可选多个目录，搜索词会继续生效。</Label>
              <View style={{ ...row, gap: 6 }}>
                <Field
                  id="model-filter-directory-search"
                  bind={(input) => (folderSearchInput = input)}
                  label={caption("搜索目录选项")}
                  placeholder={caption("搜索目录选项")}
                  value={folderSearch()}
                  change={folderSearch.set}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <If when={folderSearch()}>
                  <Button
                    title={caption("清除目录搜索")}
                    icon="close"
                    onPress={clearFolderSearch}
                  />
                </If>
              </View>
              <If when={pendingFolders().length > 0}>
                <View accessibilityLiveRegion="polite">
                  <Label color={colors().muted} size={12}>{caption("已选目录")} · {pendingFolders().length}</Label>
                </View>
              </If>
              <If when={!matchingDirectoryOptions().length}>
                <View accessibilityLiveRegion="polite">
                  <EmptyState
                    compact
                    icon="search"
                    title="没有匹配的目录选项"
                    style={{ backgroundColor: colors().panel, borderRadius: cornerRadius }}
                  />
                </View>
              </If>
              <Each of={matchingDirectoryOptions()} key={(item) => item.value}>
                {(item) => (
                  <View style={{ ...row, gap: 8, minHeight: 28 }}>
                    <ShareCheck
                      label={item().label}
                      on={pendingFolders().includes(item().value)}
                      change={() => {
                        const id = item().value;
                        pendingFolders.set(pendingFolders().includes(id)
                          ? pendingFolders().filter((entry) => entry !== id)
                          : [...pendingFolders(), id]);
                      }}
                    />
                    <Label wrap style={{ flex: 1 }}>{item().label}</Label>
                  </View>
                )}
              </Each>
            </View>
          </ShareWindow>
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
            submit={() => act(save)}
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
                label="上级目录"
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
          <ShareWindow title={caption("模型预览")} height={458} width={790} close={close} notice={dialogNotice()}>
            <View style={{ flexDirection: windowSize().width < 570 ? "column" : "row", gap: 12 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 10, padding: 12, borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
                <Label bold>{caption("数据结构")}</Label>
                {structureSummary(draft()?.schema)}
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
                <View accessibilityLiveRegion="polite" style={{ padding: 10, minHeight: 92, backgroundColor: colors().panel, borderRadius: cornerRadius }}>
                  <If when={previewText()} else={<Label wrap color={colors().muted}>{caption(error() ? "示例暂不可用" : "正在生成示例…")}</Label>}>
                    <Label id="model-preview-sample" wrap style={{ fontFamily: "monospace", userSelect: "text" }}>
                      {previewText()}
                    </Label>
                  </If>
                </View>
              </View>
            </View>
          </ShareWindow>
        )}
      </If>
      <If when={open() === "import"}>
        {() => (
          <ShareWindow
            title={caption("从样例生成")}
            height={548}
            width={790}
            form
            focus={() => sampleInput?.focus()}
            action="应用到模型草稿"
            close={close}
            submit={() => act(save)}
            submitDisabled={busy() || generated() === undefined}
            notice={dialogNotice()}
          >
            {sampleFields()}
            <Label wrap color={colors().muted}>{caption(
              importMode() === "append" && format() !== "json-schema"
                ? "保留现有字段和同名定义，只追加新的顶层字段。"
                : "应用后会替换当前模型草稿中的结构。",
            )}</Label>
            <If when={format() === "xml"}>
              <Label wrap size={12} color={colors().muted}>{caption("XML 保留根元素与文本。")}</Label>
            </If>
            <View style={{ gap: 10, padding: 12, borderRadius: cornerRadius, backgroundColor: colors().panel }}>
              <Label bold>{caption("结构预览")}</Label>
              <If when={generated() !== undefined} else={<Label wrap color={colors().muted}>{caption("生成后可在这里查看字段和类型。")}</Label>}>
                {() => structureSummary(generated())}
              </If>
            </View>
            <If when={generated() !== undefined && format() === "json"}>
              <Label wrap color={colors().muted}>{caption("从单个 JSON 样例推断的字段默认为可选。")}</Label>
            </If>
          </ShareWindow>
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
            submit={() => act(save)}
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
              decorations={[]}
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
                        <Label
                          wrap
                          style={{
                            fontFamily: "monospace",
                            userSelect: "text",
                          }}
                        >
                          {JSON.stringify(generated(), null, 2)}
                        </Label>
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
