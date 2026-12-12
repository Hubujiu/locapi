import { reduceAppMotion } from "./Motion";
import { CodeField } from "./CodeEditor";
import { cornerRadius, sidebarRowGap } from "../../src/shared/workbench-geometry.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { modelFolderPath, orderedModelItems } from "../../src/shared/model-folders.js";
import { removeEmptyModelFolder } from "../../src/shared/model-folder-actions.js";
import { Toggle } from "./SettingRow";
import { DataModels } from "./DataModels";
import { EmptyState, PagePagination, SearchField } from "./primitives";
import {
  Scroll,
  View,
  cleanup,
  computed,
  signal,
  windowSize,
  type JSX,
  type ViewRef,
} from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import {
  builtinParameters,
  dictionaryValue,
  matchesDictionarySearch,
} from "../../src/shared/dictionary-parameter-model.js";
import {
  Check,
  Button,
  Choice,
  DropdownItem,
  DropdownMenu,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import { DictionaryEntry } from "./DictionaryEntry";
import { DatabaseConnection, DatabaseManager } from "./Database";
import { identity } from "./dictionary-data";
import { UnderlineTabs } from "./UnderlineTabs";
import { adjacentTab } from "./DesignTabs";
import {
  WorkspaceTabAdd, WorkspaceTabBar, type WorkspaceSectionTab,
} from "./WorkspaceTabs";
import type { Workspace, RecordData } from "./workspace";

const routes = [
  ["dictionary", "数据字典", "dictionary"],
  ["database-manager", "数据库管理", "database"],
  ["models", "数据模型", "model"],
] as const;
type SectionTab = (typeof routes)[number][0];
type Section = SectionTab | "home" | "database" | "model-draft";

export function DictionaryWorkspace(p: {
  w: Workspace;
  sidebarWidth?: number;
  closeLibrary?: () => void;
}) {
  const w = p.w,
    owner = w.project()!.id;
  const embedded = !!p.closeLibrary;
  const hasDraft = () => w.modelState.draft()?.owner === owner;
  const modelTabs = () => w.modelState.tabs().filter((model) => model.owner === owner);
  const folderCommand = signal<{ parentId?: string; edit?: RecordData } | null>(null);
  const section = signal<Section>(embedded ? "dictionary" : hasDraft() ? "model-draft" : "home"),
    openSections = signal<SectionTab[]>([]),
    menu = signal<"top" | "bottom" | "tabs" | null>(null),
    modelQuery = signal(""),
    tab = signal("custom"),
    search = signal<Record<string, string>>({ custom: "", builtin: "" });
  const modal = signal(""),
    selected = signal<RecordData>({}),
    capture = signal<RecordData | null>(null),
    error = signal(""),
    busy = signal(false);
  const source = signal(""),
    format = signal("kv"),
    naming = signal("original"),
    requestQuery = signal(""),
    sourceRequestIds = signal<string[]>([]),
    databaseConnections = signal<RecordData[]>([]),
    databaseConnection = signal(""),
    databaseTables = signal<string[]>([]),
    databaseTable = signal(""),
    preview = signal<RecordData[]>([]),
    checked = signal<string[]>([]);
  const matchingRequests = () => {
    const query = requestQuery().trim().toLowerCase();
    return w.listedRequests().filter((request) =>
      [request.name, request.method, requestFolder(request)]
        .some((value) => String(value || "").toLowerCase().includes(query)),
    );
  };
  const requestFolder = (request: RecordData) =>
    folderDisplayPath(request.folder || "", w.project()?.settings) || "根目录";
  const matchedSelectionCount = () => {
    const selectedIds = new Set(sourceRequestIds());
    return matchingRequests().filter((request) => selectedIds.has(request.id)).length;
  };
  const layoutWidth = signal(0);
  const small = () => layoutWidth() - (p.sidebarWidth ?? 0) < points(520);
  const inset = () => (windowSize().width <= 560 ? 12 : 20);
  const paneWidth = signal(0);
  const compact = () => paneWidth() - 2 * inset() < points(540);
  const custom = (): RecordData[] => w.project()?.parameterDictionary || [],
    temp = (): RecordData[] => w.dictionaryCaptures()[owner] || [];
  const collapsedFolders = signal<string[]>([]);
  const modelPage = () => section() === "models" || section() === "model-draft";
  let modelScroll:
    | { scrollTo: (options: { y: number; animated: boolean }) => void }
    | undefined;
  let alive = true,
    revision = 0,
    baseline = "",
    refs: Record<string, any> = {},
    entryButton: ViewRef | undefined,
    importButton: ViewRef | undefined,
    importField: ViewRef | undefined,
    requestSearchField: ViewRef | undefined;
  const resourceTabs = new Map<string, ViewRef>();
  let homeButton: ViewRef | undefined;
  const modelReturn = signal<Section>("models");
  const focusModelName = signal(true);
  let sourceFocusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    alive = false;
    if (sourceFocusTimer) clearTimeout(sourceFocusTimer);
    ++revision;
  });
  const owns = () =>
    alive && w.project()?.id === owner && w.pane() === (embedded ? "apis" : "dictionary");
  function focusImportSource() {
    if (sourceFocusTimer) clearTimeout(sourceFocusTimer);
    const mode = format();
    sourceFocusTimer = setTimeout(() => {
      if (owns() && modal() === "import" && format() === mode)
        (mode === "requests" ? requestSearchField : importField)?.focus();
    }, 45);
  }
  const visible = (): RecordData[] =>
    (tab() === "custom" ? custom() : builtinParameters).filter((e) =>
      matchesDictionarySearch(e, search()[tab()] || ""),
    );
  const page = signal(1);
  const pageSize = signal(10);
  const builtinEnabled = () => !!w.project()?.settings?.builtinDictionary;
  const paginated = () => embedded || tab() === "builtin";
  const pageCount = () => Math.max(1, Math.ceil(visible().length / pageSize()));
  const currentPage = () => Math.min(page(), pageCount());
  const pageStart = () => (currentPage() - 1) * pageSize();
  const dictionaryRows = () => paginated()
    ? visible().slice(pageStart(), pageStart() + pageSize())
    : visible();
  let dictionarySearchField: ViewRef | undefined;
  const searchText = () => search()[tab()] || "";
  function searchDictionary(value: string) {
    search.set({ ...search(), [tab()]: value });
    if (paginated()) page.set(1);
  }
  function clearDictionarySearch() {
    searchDictionary("");
    requestAnimationFrame(() => {
      if (owns() && section() === "dictionary" && !modal()) dictionarySearchField?.focus();
    });
  }
  const visibleTemporary = () =>
    tab() === "custom"
      ? temp().filter((entry) => matchesDictionarySearch(entry, search().custom || ""))
      : [];
  const open = (name: string) => {
    baseline = JSON.stringify(custom());
    ++revision;
    error.set("");
    modal.set(name);
  };
  const close = () => {
    const isEntry = modal() === "entry";
    const opener = isEntry ? entryButton : importButton;
    ++revision;
    modal.set("");
    error.set("");
    if (opener)
      setTimeout(() => {
        if (owns() && !modal()) opener.focus();
      }, isEntry ? 0 : 180);
  };
  const sectionTab = (page: Section) => page === "database" ? "database-manager" : page;
  const move = (page: Section, focusName = true) => {
    const key = sectionTab(page);
    if (key !== "home" && key !== "model-draft" && !openSections().includes(key))
      openSections.set([...openSections(), key]);
    if (
      page !== section() &&
      (page === "model-draft" || section() === "model-draft")
    )
      modelScroll?.scrollTo({ y: 0, animated: false });
    if (page === "model-draft") focusModelName.set(focusName);
    section.set(page);
    menu.set(null);
    error.set("");
  };
  function modelSearch() {
    let input: ViewRef | undefined;
    const clear = () => {
      modelQuery.set("");
      input?.focus();
    };
    return (
      <SearchField
        id="dictionary-model-search"
        bind={(value) => (input = value)}
        label="搜索模型名称、别名或目录"
        placeholder="搜索名称、别名或目录"
        value={modelQuery()}
        change={(value) => {
          modelQuery.set(value);
          if (value.trim() && section() !== "models") move("models");
        }}
        cancel={modelQuery() ? clear : undefined}
        clearId="dictionary-model-search-clear"
        clearLabel="清空模型搜索"
        onClear={clear}
        style={{
          flex: small() ? undefined : 1,
          maxWidth: small() ? 360 : undefined,
          backgroundColor: colors().bg,
        }}
      />
    );
  }
  function edit(entry: RecordData = {}, temporary = false) {
    selected.set(entry);
    capture.set(temporary ? entry : null);
    open("entry");
  }
  const removeCaptures = (saved: RecordData[]) => {
    w.dictionaryCaptures.set({
      ...w.dictionaryCaptures(),
      [owner]: temp().filter((v) => !saved.includes(v)),
    });
  };
  async function write(
    create: (previous: RecordData[]) => RecordData[],
    expected = baseline,
  ) {
    if (!owns()) throw Error("项目已变化，请重新打开字典");
    await w.commitProjectField("parameterDictionary", "project", (v) => {
      const list: RecordData[] = v || [];
      if (JSON.stringify(list) !== expected)
        throw Error("字典已有其他修改，请重新打开");
      return create(list);
    });
  }
  async function saveEntry(value: RecordData) {
    const id = selected().id,
      source = capture(),
      next = { ...value, id: id || crypto.randomUUID() };
    await write((previous) =>
      id ? previous.map((v) => (v.id === id ? next : v)) : [...previous, next],
    );
    if (owns() && source) removeCaptures([source]);
  }
  async function remove(v: RecordData) {
    const expected = JSON.stringify(custom());
    const choice = await confirmDialog.show({
      title: "删除字典参数",
      description: "删除「" + v.key + "」？已应用到接口的参数仍保留。",
      actions: [
        { id: "back", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (choice.action === "delete")
      await write((list) => list.filter((e) => e.id !== v.id), expected);
  }
  async function saveTemporary() {
    const values = temp().slice();
    if (!values.length) {
      w.say("暂无临时数据");
      return;
    }
    const expected = JSON.stringify(custom()),
      known = new Set(custom().map(identity));
    const fresh = values.filter((v) => !known.has(identity(v)));
    if (fresh.length)
      await write(
        (list) => [
          ...list,
          ...fresh.map((v) => ({ ...v, id: crypto.randomUUID(), note: v.note || "" })),
        ],
        expected,
      );
    if (owns()) removeCaptures(values);
  }
  async function perform(action: () => Promise<void>) {
    if (busy()) return;
    busy.set(true);
    error.set("");
    try {
      await action();
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  }
  async function loadDatabaseConnections() {
    const ticket = revision;
    const entries = await w.api(w.projectPath() + "/database-connections");
    if (owns() && revision === ticket)
      databaseConnections.set(entries.filter((entry: RecordData) => entry.type === "mysql"));
  }
  async function selectDatabaseConnection(connectionId: string) {
    databaseConnection.set(connectionId);
    databaseTable.set("");
    databaseTables.set([]);
    if (!connectionId) return;
    const ticket = revision;
    const tables = await w.api(w.projectPath() + "/dictionary-database", "POST", { connectionId });
    if (owns() && revision === ticket && databaseConnection() === connectionId)
      databaseTables.set(tables);
  }
  async function importEntries() {
    if (modal() === "preview") {
      const ids = new Set(checked());
      if (!ids.size) throw Error("请选择导入项");
      const added = preview()
        .filter((v) => ids.has(v.entry.id))
        .map((v) => v.entry);
      await write((prev) => [...prev, ...added]);
      close();
      return;
    }
    const ticket = revision,
      ids = sourceRequestIds(),
      sourceText = source(),
      namingMode = naming(),
      connectionId = databaseConnection(),
      table = databaseTable(),
      importFormat = format(),
      body = importFormat === "requests"
        ? { requestIds: ids, format: importFormat }
        : {
            source: sourceText,
            format: importFormat,
            ...(importFormat === "kv" && namingMode !== "original" ? { naming: namingMode } : {}),
          };
    if (body.format === "json") {
      if (!sourceText.trim()) {
        importField?.focus();
        throw Error("请输入要导入的 JSON。");
      }
      try {
        JSON.parse(sourceText);
      } catch {
        importField?.focus();
        throw Error("JSON 格式有误，请检查引号、逗号和括号。");
      }
    }
    if (body.format === "mysql" && !sourceText.trim()) {
      focusImportSource();
      throw Error("请输入要预览的 MySQL CREATE TABLE 语句。");
    }
    const incoming = await w.api(
      w.projectPath() + (body.format === "database" ? "/dictionary-database" : "/dictionary-preview"),
      "POST", body.format === "database" ? { connectionId, table } : body,
    ).catch((failure: unknown) => {
      if (body.format === "mysql" && revision === ticket && format() === body.format && source() === sourceText)
        focusImportSource();
      throw failure;
    });
    if (
      !owns() ||
      revision !== ticket ||
      (body.format === "requests" ? sourceRequestIds() !== ids : source() !== sourceText) ||
      format() !== body.format ||
      (body.format === "kv" && naming() !== namingMode) ||
      (body.format === "database" && (databaseConnection() !== connectionId || databaseTable() !== table)) ||
      JSON.stringify(custom()) !== baseline
    )
      throw Error("导入内容或字典已变化，请重新预览");
    if (
      !Array.isArray(incoming) ||
      incoming.some(
        (v) =>
          typeof v?.entry?.id !== "string" ||
          typeof v.entry.key !== "string" ||
          typeof v.entry.type !== "string",
      ) ||
      new Set(incoming.map((v) => v.entry.id)).size !== incoming.length
    )
      throw Error("字典预览结果无效");
    if (!incoming.length) {
      if (body.format === "requests") focusImportSource();
      else importField?.focus();
      throw Error(body.format === "requests"
        ? "所选接口没有可导入的字段。"
        : "未找到可导入的字段。");
    }
    preview.set(incoming);
    checked.set(incoming.filter((v) => !v.duplicate).map((v) => v.entry.id));
    modal.set("preview");
  }
  function switchTab(v: string, focus = false) {
    if (embedded && v !== tab()) page.set(1);
    tab.set(v);
    if (focus) refs[v]?.focus();
  }
  const activeSection = () => sectionTab(section());
  const modelKey = (key: string) => "model:" + key;
  const activeResourceKey = () => activeSection() === "model-draft"
    ? modelKey(w.modelState.active()) : activeSection();
  function focusActiveResource() {
    const key = activeResourceKey();
    requestAnimationFrame(() => {
      if (!owns() || key !== activeResourceKey()) return;
      if (key === "home") homeButton?.focus();
      else resourceTabs.get(key)?.focus();
    });
  }
  function focusResource(page: Section) {
    move(page, false);
    focusActiveResource();
  }
  function selectResource(key: string) {
    if (key.startsWith("model:")) {
      w.modelState.active.set(key.slice("model:".length));
      focusResource("model-draft");
    } else focusResource(key as Section);
  }
  function restoreModelTab() {
    if (section() === "model-draft")
      focusResource(hasDraft() ? "model-draft" : openSections().at(-1) ?? "home");
  }
  async function closeResourceTabs(keys: string[], restoreFocus?: () => void) {
    const targets = new Set(keys);
    const modelKeys = modelTabs().filter((tab) => targets.has(modelKey(tab.key))).map((tab) => tab.key);
    if (modelKeys.length && !(await w.modelState.close(w, modelKeys))) {
      if (owns()) restoreFocus?.();
      return;
    }
    if (!owns()) return;
    openSections.set(openSections().filter((key) => !targets.has(key)));
    if (section() === "model-draft") {
      restoreModelTab();
    } else if (targets.has(activeResourceKey())) {
      const next = resourceItems().at(-1);
      if (next) selectResource(next.key);
      else focusResource("home");
    } else {
      focusActiveResource();
    }
  }
  function tabAction(action: string) {
    w.act(async () => {
      if (action === "save") {
        w.modelState.applyAll(w);
        await w.save();
        return;
      }
      const selectedKey = activeResourceKey();
      const targets = resourceItems().filter((tab) => action !== "close-others" || tab.key !== selectedKey);
      await closeResourceTabs(targets.map((tab) => tab.key));
    });
  }
  function openModelDraft() {
    const current = activeSection();
    if (current !== "model-draft") modelReturn.set(current === "home" ? "models" : current);
    if (!w.modelState.draft()?.base) modelQuery.set("");
    move("model-draft");
  }
  async function openModel(model: RecordData | null = null, folderId = "") {
    if (await w.modelState.begin(w, model, folderId) && owns()) {
      if (folderId) collapsedFolders.set(collapsedFolders().filter((id) => id !== folderId));
      openModelDraft();
    }
  }
  function openModelFolder(command: { parentId?: string; edit?: RecordData } = {}) {
    move("models");
    if (!command.edit) modelQuery.set("");
    if (command.parentId) collapsedFolders.set(collapsedFolders().filter((id) => id !== command.parentId));
    folderCommand.set(command);
  }
  const modelBackLabel = () =>
    modelReturn() === "models" ? "返回数据模型"
      : modelReturn() === "database-manager" ? "返回数据库管理"
        : "返回数据字典";
  const nav = (
    page: SectionTab,
    label: string,
    ico: string,
  ) => (
    <Button
      id={"dictionary-nav-" + page}
      title={label}
      label={label}
      icon={ico}
      color={colors().text}
      pressed={activeSection() === page || (page === "models" && modelPage())}
      selected={activeSection() === page || (page === "models" && modelPage())}
      style={{ justifyContent: "flex-start", borderRadius: cornerRadius }}
      onPress={() =>
        move(page === "models" && !small() && hasDraft() ? "model-draft" : page)
      }
    />
  );
  function picker(where: "top" | "bottom" | "tabs", compact = false) {
    const width = signal<number>();
    return (
      <DropdownMenu
        align={where === "top" ? "end" : "start"}
        open={menu() === where}
        onOpenChange={(e) => menu.set(e.open ? where : null)}
        trigger={
          where === "tabs" ? (
            <WorkspaceTabAdd id="dictionary-tab-create" title="新建标签页" compact={compact} />
          ) : where === "top" ? (
            <Button
              id="dictionary-create"
              title="新建字典工作区资源"
              icon="add"
              primary
              expanded={menu() === where}
              style={{ width: 32, height: 32, paddingHorizontal: 0 }}
            />
          ) : (
            <Button
              id="dictionary-create-bottom"
              label="＋ 新建"
              outline
              expanded={menu() === where}
              onLayout={(e) => width.set(e.bounds.size.width)}
              style={{ height: 32, marginTop: sidebarRowGap, borderStyle: "dashed" }}
            />
          )
        }
        popupStyle={{
          width: where === "bottom" ? width() : 180,
        }}
      >
        <Each
          of={[
            ["新建数据模型", "model", () => w.act(() => openModel())],
            ["新建模型目录", "folder", () => openModelFolder()],
            ["新建数据字段", "dictionary", () => {
              move("dictionary");
              switchTab("custom");
              edit();
            }],
            ["新建数据库连接", "database", () => move("database")],
          ] as const}
          key={(action) => action[0]}
        >
          {(action) => (
            <DropdownItem
              accessibilityLabel={action()[0]}
              onSelect={() => action()[2]()}
              style={{ ...row, gap: 7, padding: 7, borderRadius: cornerRadius }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{ backgroundColor: colors().soft }}
            >
              <Glyph name={action()[1]} size={14} />
              <Label>{action()[0]}</Label>
            </DropdownItem>
          )}
        </Each>
      </DropdownMenu>
    );
  }
  function table() {
    const stacked = () => compact() && tab() === "custom";
    const customColumns = () => embedded && tab() === "custom" && !stacked();
    const columns = () => ({
      key: compact()
        ? { flex: 1, minWidth: 0 }
        : { width: points(200), flexShrink: 0 },
      description: { flex: 1.2, minWidth: 0 },
      type: { width: points(90), flexShrink: 0 },
      value: { flex: 1, minWidth: 0 },
      actions: { width: points(92), flexShrink: 0 },
    });
    const cells = { ...row, paddingHorizontal: 8, gap: 8 };
    return (
      <View
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius + 1,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            ...cells,
            minHeight: 35,
            backgroundColor: colors().subtle,
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Label bold style={columns().key}>
            参数名称
          </Label>
          <Label bold style={columns().description}>{customColumns() ? "备注名" : "参数描述"}</Label>
          <If when={customColumns()}>
            {() => <Label bold style={columns().type}>字段类型</Label>}
          </If>
          <If when={tab() === "custom" && !stacked()}>
            {() => (
              <>
                <Label bold style={columns().value}>
                  {customColumns() ? "默认值" : "参数值"}
                </Label>
                <Label bold style={columns().actions}>
                  操作
                </Label>
              </>
            )}
          </If>
        </View>
        <Each of={dictionaryRows()} key={(v) => v.id}>
          {(v) => (
            <View
              hoverStyle={embedded || tab() === "builtin" ? { backgroundColor: colors().hover } : undefined}
              style={{
                gap: 4,
                paddingVertical: 7,
                borderBottomWidth: 1,
                borderColor: colors().line,
                minHeight: embedded ? 36 : 42,
              }}
            >
              <View style={cells}>
                <View style={{ ...columns().key, gap: 3 }}>
                  <View
                    style={{
                      ...row,
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 4,
                    }}
                  >
                    <Label wrap style={{ flexShrink: 1, minWidth: 0 }}>
                      {v().key}
                    </Label>
                    <If when={!customColumns()}>{() => <Label
                      size={11}
                      color={colors().blue}
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 3,
                        backgroundColor: colors().panel,
                      }}
                    >
                      {v().type}
                    </Label>}</If>
                  </View>
                  <If when={tab() === "custom" && !customColumns() && v().note}>
                    {() => (
                      <Label wrap size={12} color={colors().muted}>
                        {v().note}
                      </Label>
                    )}
                  </If>
                </View>
                <Label wrap style={columns().description}>
                  {customColumns() ? v().note || "" : v().description || ""}
                </Label>
                <If when={customColumns()}>
                  {() => <Label style={columns().type} color={colors().muted}>{v().type}</Label>}
                </If>
                <If when={tab() === "custom" && !stacked()}>
                  {() => (
                    <>
                      <Label wrap style={columns().value}>
                        {customColumns() ? (JSON.stringify(v().default) ?? "") : JSON.stringify(dictionaryValue(v()))}
                      </Label>
                      <View style={columns().actions}>{actions(v())}</View>
                    </>
                  )}
                </If>
              </View>
              <If when={stacked()}>
                {() => (
                  <View style={cells}>
                    <Label wrap style={columns().value}>
                      {JSON.stringify(dictionaryValue(v()))}
                    </Label>
                    {actions(v())}
                  </View>
                )}
              </If>
            </View>
          )}
        </Each>
      </View>
    );
  }
  function actions(v: RecordData) {
    return (
      <View style={row}>
        <Button title={"编辑 " + v.key} label="编辑" onPress={() => edit(v)} />
        <Button
          title={"删除 " + v.key}
          label="删除"
          color={colors().red}
          onPress={() => void perform(() => remove(v))}
        />
      </View>
    );
  }
  function resourceItems(): WorkspaceSectionTab[] {
    const models: WorkspaceSectionTab[] = modelTabs().map((model) => ({
      key: modelKey(model.key),
      id: "dictionary-resource-model-" + model.key,
      kind: "section",
      name: model.alias.trim() || model.name.trim() || "未命名模型",
      icon: small() ? undefined : "model",
      draft: model.changed,
    }));
    return [
      ...routes.filter(([page]) => openSections().includes(page)).map(([page, label, icon]) => ({
        key: page,
        id: "dictionary-resource-" + page,
        kind: "section" as const,
        name: page === "models" ? "全部模型" : label,
        title: "切换到" + (page === "models" ? "全部模型" : label),
        icon: small() ? undefined : icon,
      })),
      ...models,
    ];
  }
  function heading() {
    return (
      <WorkspaceTabBar
        id="dictionary-resource-tabs"
        label="字典工作区"
        compact={windowSize().width <= 650}
        tabs={resourceItems()}
        active={activeResourceKey()}
        bindSwitch={(key, node) => {
          if (node) resourceTabs.set(key, node);
          else resourceTabs.delete(key);
        }}
        select={(item) => selectResource(item.key)}
        move={(key, item) => {
          const target = adjacentTab(resourceItems().map((entry) => entry.key), item.key, key);
          if (target) selectResource(target);
        }}
        close={(item, restoreFocus) => w.act(() => closeResourceTabs([item.key], restoreFocus))}
        add={(compact) => picker("tabs", compact)}
        action={tabAction}
        actions={["close-all", "close-others", "save"]}
      />
    );
  }
  function welcome() {
    const accent = (id: string) => id === "database" ? colors().mint : id === "model" ? colors().amberInk : colors().link;
    const actions = [
      ["dictionary", "数据字典管理", "dictionary", () => focusResource("dictionary")],
      ["model", "新建数据模型", "model", () => w.act(() => openModel())],
      ["database", "数据库管理", "database", () => focusResource("database-manager")],
    ] as const;
    return (
      <View testID="dictionary-welcome" style={{
        ...row, flex: 1, flexWrap: "wrap", alignContent: "center",
        justifyContent: "center", gap: 18, padding: inset(), backgroundColor: colors().subtle,
      }}>
        <Each of={actions} key={(action) => action[0]}>
          {(action) => (
            <Button id={"dictionary-welcome-" + action()[0]} title={caption(action()[1])}
              bind={(node) => { if (action()[0] === "dictionary") homeButton = node; }}
              outline onPress={action()[3]}
              style={{
                flexDirection: "column", gap: 16, width: 160, height: small() ? 104 : 160,
                backgroundColor: colors().surface, borderColor: colors().line,
                borderRadius: 16, boxShadow: colors().chromeShadow,
              }}
              hoverStyle={{
                borderColor: accent(action()[0]) + "77", backgroundColor: colors().surface,
                boxShadow: colors().cardShadow,
                transform: reduceAppMotion() ? undefined : [{ translateY: -3 }],
              }}>
              <View style={{
                width: 44, height: 44, alignItems: "center", justifyContent: "center",
                borderRadius: 14, backgroundColor: accent(action()[0]) + "18",
              }}>
                <Glyph name={action()[2]} variant="solid-tint" size={25} color={accent(action()[0])} />
              </View>
              <Label bold>{action()[1]}</Label>
            </Button>
          )}
        </Each>
      </View>
    );
  }

  async function deleteModelFolder(folder: RecordData) {
    const result = await confirmDialog.show({
      title: "删除空模型目录",
      description: "删除「" + folder.name + "」？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (result.action !== "delete" || !owns()) return;
    if (modelTabs().some((model) => model.folderId === folder.id))
      throw Error("目录中仍有打开的模型，请先移动模型或关闭草稿");
    const next = { ...w.project()! };
    removeEmptyModelFolder(next, folder.id);
    w.updateProject({ modelFolders: next.modelFolders });
  }

  function modelTree() {
    const folders = (): RecordData[] => w.project()?.modelFolders || [];
    const rows = (): RecordData[] => {
      const saved = (w.project()?.dictionary || []).map((model: RecordData) => {
        const tab = modelTabs().find((item) => item.base &&
          (model.id ? item.base.id === model.id : !item.base.id && item.base.name === model.name));
        return { ...model, model, key: tab?.key ?? model.id ?? model.name,
          ...(tab ? { open: true, name: tab.name, alias: tab.alias, folderId: tab.folderId } : {}) };
      });
      return [...saved, ...modelTabs().filter((item) => !item.base).map((item) => ({ ...item, open: true }))];
    };
    const data = computed(() => {
      const term = modelQuery().trim().toLocaleLowerCase();
      const allFolders = folders();
      const allRows = rows();
      if (!term) return { folders: allFolders, rows: allRows };
      const includes = (value: unknown) => String(value ?? "").toLocaleLowerCase().includes(term);
      const matching = allRows.filter((model) => includes(model.name) || includes(model.alias) ||
        includes(model.folderId && modelFolderPath(allFolders, model.folderId)));
      const byId = new Map(allFolders.map((folder) => [folder.id, folder]));
      const visible = new Set<string>();
      const addParents = (id: string) => {
        while (id && !visible.has(id) && byId.has(id)) {
          visible.add(id);
          id = byId.get(id)!.parentId;
        }
      };
      matching.forEach((model) => addParents(model.folderId));
      allFolders.filter((folder) => includes(modelFolderPath(allFolders, folder.id)))
        .forEach((folder) => addParents(folder.id));
      return { folders: allFolders.filter((folder) => visible.has(folder.id)), rows: matching };
    });
    const toggle = (id: string) => collapsedFolders.set(
      collapsedFolders().includes(id) ? collapsedFolders().filter((entry) => entry !== id) :
        [...collapsedFolders(), id],
    );
    function branch(parent: string, indent: number): JSX.Element {
      return (
        <>
          <Each of={orderedModelItems(data().folders.filter((folder) => (folder.parentId || "") === parent),
            (folder: RecordData) => folder.sort) as RecordData[]} key={(folder) => folder.id}>
            {(folder) => {
              const expanded = () =>
                !!modelQuery().trim() ||
                !collapsedFolders().includes(folder().id);
              return (
                <>
                  <View style={{ ...row, paddingLeft: indent, gap: 2 }}>
                    <Button id={"dictionary-tree-folder-" + folder().id}
                      label={folder().name} icon={expanded() ? "chevron-down" : "chevron-right"}
                      expanded={expanded()} style={{ flex: 1, minWidth: 0, justifyContent: "flex-start" }}
                      onPress={() => toggle(folder().id)} />
                    <Button icon="add" title={"在 " + folder().name + " 新建数据模型"}
                      style={{ width: 24, height: 25, paddingHorizontal: 0 }}
                      onPress={() => w.act(() => openModel(null, folder().id))} />
                    <DropdownMenu align="end" trigger={
                      <Button icon="more" title={"目录操作 " + folder().name}
                        style={{ width: 24, height: 25, paddingHorizontal: 0 }} />
                    }>
                      <DropdownItem onSelect={() => openModelFolder({ parentId: folder().id })}>
                        <Label>新建模型目录</Label>
                      </DropdownItem>
                      <DropdownItem onSelect={() => openModelFolder({ edit: folder() })}>
                        <Label>编辑目录</Label>
                      </DropdownItem>
                      <DropdownItem onSelect={() => w.act(() => deleteModelFolder(folder()))}>
                        <Label color={colors().red}>删除空目录</Label>
                      </DropdownItem>
                    </DropdownMenu>
                  </View>
                  <If when={expanded()}>{() => branch(folder().id, Math.min(94, indent + 12))}</If>
                </>
              );
            }}
          </Each>
          <Each of={orderedModelItems(data().rows.filter((model) => (model.folderId || "") === parent),
            (model: RecordData) => model.sort) as RecordData[]} key={(model) => model.key}>
            {(model) => (
              <Button id={"dictionary-tree-model-" + model().key}
                label={model().alias?.trim() || model().name?.trim() || "未命名模型"}
                icon="model" selected={section() === "model-draft" && model().key === w.modelState.active()}
                style={{ marginLeft: indent, justifyContent: "flex-start" }}
                onPress={() => model().open ? selectResource(modelKey(model().key)) :
                  w.act(() => openModel(model().model))} />
            )}
          </Each>
        </>
      );
    }
    return <View style={{ gap: sidebarRowGap }}>{branch("", 10)}</View>;
  }
  const pagination = () => (
    <If when={paginated() && visible().length > 0}>
      {() => (
        <View
          role="group"
          accessibilityLabel={caption(
            tab() === "builtin" ? "系统内置字典分页" : "自定义字典分页",
          )}
          style={{
            ...row,
            justifyContent: embedded ? "center" : "flex-end",
            gap: 8,
            flexWrap: "wrap",
            minHeight: 44,
            marginBottom: 4,
          }}
        >
          <PagePagination
            page={currentPage()}
            totalPages={pageCount()}
            totalItems={visible().length}
            compact={embedded}
            onChange={(next) => page.set(next)}
          />
          <Choice
            label="每页条数"
            value={String(pageSize())}
            bordered
            options={[10, 20, 50, 100].map((size) => ({
              value: String(size),
              label: size + " " + caption("条/页"),
            }))}
            style={{ width: 104, height: 28, borderColor: colors().line }}
            change={(value) => {
              pageSize.set(Number(value));
              page.set(1);
            }}
          />
        </View>
      )}
    </If>
  );
  function dictionary() {
    return (
      <View style={{ paddingHorizontal: embedded ? 4 : inset() }}>
        <UnderlineTabs
          id="dictionary-parameter-tabs"
          label="数据字典"
          prefix="dictionary-tab-"
          items={[
            { key: "custom", label: "自定义" },
            { key: "builtin", label: "系统内置" },
          ]}
          value={tab()}
          onChange={(next) => switchTab(next)}
          height={44}
          gap={8}
          fontSize={14}
          tabPadding={10}
          style={{ marginTop: 8 }}
          onBindTab={(key, el) => {
            refs[key] = el;
          }}
        />
        <View
          testID="dictionary-toolbar"
          style={{
            ...row,
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
            marginTop: 12,
            marginBottom: 15,
          }}
        >
          <SearchField
            containerId="dictionary-search-box"
            id="dictionary-parameter-search"
            bind={(field) => {
              dictionarySearchField = field;
            }}
            label={
              tab() === "custom"
                ? "搜索自定义参数名称或描述"
                : "搜索系统内置参数名称或描述"
            }
            value={searchText()}
            placeholder={
              tab() === "builtin" ? "搜索名称或描述" : "搜索名称、备注或描述"
            }
            change={searchDictionary}
            clearId="dictionary-parameter-search-clear"
            clearLabel="清空搜索"
            onClear={clearDictionarySearch}
            style={{
              width: compact() ? undefined : 220,
              flex: compact() ? 1 : undefined,
              minWidth: 142,
              backgroundColor: colors().bg,
            }}
          />
          <If
            when={tab() === "custom"}
            else={
              <View style={{ ...row, minHeight: 32, gap: 5 }}>
                <Toggle
                  label="在接口中使用内置参数"
                  checked={builtinEnabled()}
                  change={() =>
                    w.updateProject({
                      settings: {
                        ...w.project()?.settings,
                        builtinDictionary: !builtinEnabled(),
                      },
                    })
                  }
                />
                <Label>在接口中使用内置参数</Label>
              </View>
            }
          >
            {() => (
              <View
                style={{
                  ...row,
                  gap: 8,
                  flexWrap: "wrap",
                  maxWidth: "100%",
                  marginLeft: "auto",
                  justifyContent: "flex-end",
                }}
              >
                <Button
                  id="dictionary-save-temporary"
                  label="保存临时数据"
                  tooltip="将全部临时字段保存到当前项目的字典"
                  outline
                  disabled={busy() || !temp().length}
                  style={{ height: 32 }}
                  onPress={() => void perform(saveTemporary)}
                />
                <Button
                  id="dictionary-import"
                  label="导入字典"
                  bind={(v) => (importButton = v)}
                  outline
                  style={{ height: 32 }}
                  onPress={() => {
                    source.set("");
                    format.set("kv");
                    naming.set("original");
                    requestQuery.set("");
                    sourceRequestIds.set([]);
                    databaseConnections.set([]);
                    databaseConnection.set("");
                    databaseTable.set("");
                    databaseTables.set([]);
                    open("import");
                  }}
                />
                <Button
                  id="dictionary-add"
                  label={embedded ? "新建" : "新增参数"}
                  bind={(v) => (entryButton = v)}
                  primary
                  style={{ height: 32 }}
                  onPress={() => edit()}
                />
              </View>
            )}
          </If>
        </View>
        <If when={tab() === "builtin"}>
          {() => (
            <View style={{ ...row, gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <Label color={builtinEnabled() ? colors().blue : colors().muted} style={{
                backgroundColor: colors().panel,
                borderRadius: cornerRadius,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}>
                {builtinEnabled() ? "已启用" : "已停用"}
              </Label>
              <Label wrap style={{ flex: 1, minWidth: 140 }} color={colors().muted}>
                {builtinEnabled()
                  ? "内置字段可在接口中选用，调试 Query 可补全空白说明。"
                  : "仍可浏览内置字段。开启后可选用字段并补全调试 Query 说明。"}
              </Label>
            </View>
          )}
        </If>
        {embedded ? undefined : pagination()}
        <If
          when={visible().length}
          else={
            visibleTemporary().length ? undefined : (
              <EmptyState
                compact={!searchText()}
                icon={searchText() ? "search" : "body-empty"}
                iconSize={searchText() ? 28 : 38}
                title={searchText() ? "无匹配结果" : "暂无数据"}
                titleColor={colors().muted}
                action={
                  searchText() ? (
                    <Button label="清空搜索" outline onPress={clearDictionarySearch} />
                  ) : undefined
                }
                style={{
                  paddingVertical: searchText() ? 22 : 8,
                  backgroundColor: searchText() ? colors().panel : undefined,
                  borderRadius: cornerRadius,
                }}
              />
            )
          }
        >
          {table}
        </If>
        {embedded ? pagination() : undefined}
        <If when={visibleTemporary().length}>
          {() => (
            <View style={{
              gap: 6,
              marginTop: 12,
              padding: 12,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}>
              <Label bold>临时数据</Label>
              <Label wrap color={colors().muted}>
                {`显示 ${visibleTemporary().length} / ${temp().length} 项 · 保存后可在接口中复用`}
              </Label>
              <Each of={visibleTemporary()} key={identity}>
                {(v) => (
                  <View style={{ ...row, gap: 8, paddingVertical: 4 }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Label bold wrap>{v().key}</Label>
                      <Label wrap color={colors().muted}>
                        {v().type + " · " + v().description}
                      </Label>
                    </View>
                    <Button
                      label="保存至字典"
                      onPress={() => edit(v(), true)}
                    />
                  </View>
                )}
              </Each>
            </View>
          )}
        </If>
      </View>
    );
  }
  const workspace = () => (
    <View
      onLayout={(e) => layoutWidth.set(e.bounds.size.width)}
      style={{
        flex: 1,
        flexDirection: small() ? "column" : "row",
        minHeight: 0,
      }}
    >
      <If when={!small()}>
        {() => (
          <Scroll
            testID="dictionary-sidebar"
            contentStyle={{ gap: sidebarRowGap }}
            style={{
              width: p.sidebarWidth,
              flexShrink: 0,
              paddingHorizontal: (p.sidebarWidth ?? 240) < 214 ? 8 : 12,
              paddingVertical: 12,
              backgroundColor: colors().panel,
              borderRightWidth: 1,
              borderColor: colors().line,
            }}
          >
            <View style={{ ...row, gap: sidebarRowGap, marginBottom: sidebarRowGap }}>
              {modelSearch()}
              {picker("top")}
            </View>
            <Each of={routes}>{(r) => nav(r()[0], r()[1], r()[2])}</Each>
            <Button
              id="dictionary-all-models"
              label="全部模型"
              icon="folder"
              style={{ justifyContent: "flex-start", paddingLeft: 24 }}
              onPress={() => {
                modelQuery.set("");
                move("models");
              }}
            />
            {modelTree()}
            {picker("bottom")}
          </Scroll>
        )}
      </If>
      <View
        style={{ flex: 1, minWidth: 0, minHeight: 0 }}
        onLayout={(e) => paneWidth.set(e.bounds.size.width)}
      >
        <If when={small()}>
          {() => (
            <View style={{
              ...row, flexWrap: "wrap", gap: 4, paddingHorizontal: inset(),
              backgroundColor: colors().panel, borderBottomWidth: 1, borderColor: colors().line,
            }}>
              <Each of={routes}>{(r) => nav(r()[0], r()[1], r()[2])}</Each>
            </View>
          )}
        </If>
        <If when={resourceItems().length}>{heading}</If>
        <If when={section() === "home"}>{welcome}</If>
        <Scroll
          testID="dictionary-scroll"
          contentStyle={{ width: "100%" }}
          style={{
            display: section() === "dictionary" ? "flex" : "none",
            flex: 1,
            minHeight: 0,
            width: "100%",
          }}
        >
          {dictionary()}
        </Scroll>
        <Scroll
          testID="dictionary-models-scroll"
          ref={(v) => (modelScroll = v)}
          contentStyle={{ width: "100%" }}
          style={{
            display: modelPage() ? "flex" : "none",
            flex: 1,
            minHeight: 0,
            width: "100%",
            padding: inset(),
          }}
        >
          <DataModels
            w={w}
            query={modelQuery()}
            listSearch={<If when={small()}>{modelSearch}</If>}
            editing={section() === "model-draft"}
            focusName={focusModelName()}
            showEditor={openModelDraft}
            backLabel={modelBackLabel()}
            back={() => focusResource(modelReturn())}
            afterDelete={restoreModelTab}
            folderCommand={folderCommand()}
            consume={() => folderCommand.set(null)}
          />
        </Scroll>
        <If when={section() === "database-manager"}>
          {() => (
            <Scroll
              testID="dictionary-database-scroll"
              style={{ flex: 1, minHeight: 0, padding: inset() }}
            >
              <DatabaseManager
                w={w}
                back={() => focusResource("dictionary")}
                configure={() => move("database")}
              />
            </Scroll>
          )}
        </If>
        <If when={section() === "database"}>
          {() => (
            <Scroll style={{ flex: 1, minHeight: 0, padding: inset() }}>
              <DatabaseConnection
                w={w}
                manage={() => move("database-manager")}
              />
            </Scroll>
          )}
        </If>
        <If when={!!error() && !modal()}>
          {() => (
            <Label wrap color={colors().red} style={{ padding: 8 }}>
              {error()}
            </Label>
          )}
        </If>
      </View>
    </View>
  );
  return (
    <>
      {embedded ? (
        <ShareWindow
          title="字典库"
          width={880}
          height={714}
          close={() => p.closeLibrary?.()}
          locked={busy() || !!modal()}
        >
          <View onLayout={(e) => paneWidth.set(e.bounds.size.width)}>
            {dictionary()}
            <If when={error() && !modal()}>
              {() => <Label wrap color={colors().red}>{error()}</Label>}
            </If>
          </View>
        </ShareWindow>
      ) : workspace()}
      <If when={modal() === "entry"}>
        {() => (
          <DictionaryEntry
            entry={selected()}
            editing={!!selected().id}
            save={saveEntry}
            close={close}
          />
        )}
      </If>
      <If when={modal() === "import" || modal() === "preview"}>
        {() => (
          <ShareWindow
            title={modal() === "import" ? "导入参数字典" : "确认字典导入"}
            height={modal() === "preview" ? 390 : 420}
            width={640}
            form
            focus={() => {
              if (modal() === "import" && format() === "kv") importField?.focus();
            }}
            close={close}
            locked={busy()}
            submitDisabled={modal() === "preview"
              ? !checked().length
              : (format() === "kv" && !source().trim()) ||
                (format() === "requests" && !sourceRequestIds().length) ||
                (format() === "database" && !databaseTable())}
            action={modal() === "preview" ? "导入选中项" : format() === "requests" ? "提取字段" : "预览"}
            submit={() => void perform(importEntries)}
            footerTools={
              modal() === "preview" ? (
                <Label wrap color={colors().muted}>
                  {`已选 ${checked().length} / ${preview().length} 项`}
                </Label>
              ) : undefined
            }
          >
            <If
              when={modal() === "import"}
              else={
                <View style={{ gap: 8 }}>
                  <Label wrap color={colors().muted}>
                    同名同类型的已有项默认不选。
                  </Label>
                  <Each of={preview()} key={(v) => v.entry.id}>
                    {(v) => (
                      <View
                        style={{
                          ...row,
                          minHeight: 44,
                          gap: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderWidth: 1,
                          borderColor: colors().line,
                          borderRadius: cornerRadius,
                        }}
                      >
                        <Check
                          layout="cell"
                          label={"导入 " + v().entry.key}
                          checked={checked().includes(v().entry.id)}
                          onChange={() =>
                            checked.set(
                              checked().includes(v().entry.id)
                                ? checked().filter((id) => id !== v().entry.id)
                                : [...checked(), v().entry.id],
                            )
                          }
                        />
                        <View style={{ flex: 1, gap: 3 }}>
                          <Label bold wrap>{v().entry.key}</Label>
                          <Label wrap color={colors().muted}>
                            {[
                              v().entry.type,
                              v().entry.required === true ? "必填" : "",
                              v().entry.description,
                              v().duplicate ? "已有" : "",
                            ].filter(Boolean).join(" · ")}
                          </Label>
                          <If when={v().entry.default !== undefined}>
                            {() => (
                              <Label wrap color={colors().muted}>
                                {`默认值 ${JSON.stringify(v().entry.default)}`}
                              </Label>
                            )}
                          </If>
                          <If when={!!v().entry.note}>
                            {() => (
                              <Label wrap color={colors().muted}>
                                {v().entry.note}
                              </Label>
                            )}
                          </If>
                        </View>
                      </View>
                    )}
                  </Each>
                  <Button
                    label="返回修改"
                    style={{ alignSelf: "flex-start" }}
                    onPress={() => {
                      modal.set("import");
                      error.set("");
                      if (format() !== "database") focusImportSource();
                    }}
                  />
                </View>
              }
            >
              {() => (
                <View style={{ gap: 8 }}>
                  <Label bold>导入来源</Label>
                  <Choice
                    label="导入格式"
                    disabled={busy()}
                    style={{ borderWidth: 1, borderColor: colors().line }}
                    options={[
                      { value: "kv", label: "key-value" },
                      { value: "json", label: "JSON" },
                      { value: "mysql", label: "MySQL CREATE TABLE" },
                      { value: "database", label: "从 MySQL 连接导入" },
                      { value: "requests", label: "从已保存接口提取" },
                    ]}
                    value={format()}
                    change={(value) => {
                      format.set(value);
                      error.set("");
                      if (value === "database") void perform(loadDatabaseConnections);
                      else focusImportSource();
                    }}
                  />
                  <If when={format() === "database"}>
                    {() => (
                      <View style={{ gap: 8 }}>
                        <Label wrap color={colors().muted}>
                          从当前项目的 MySQL 会话读取表的列定义。
                        </Label>
                        <Label bold>数据库连接</Label>
                        <Choice
                          label="选择 MySQL 会话连接"
                          value={databaseConnection()}
                          disabled={busy() || !databaseConnections().length}
                          options={[
                            { value: "", label: "选择连接" },
                            ...databaseConnections().map((entry) => ({ value: entry.id, label: entry.name })),
                          ]}
                          change={(value) => void perform(() => selectDatabaseConnection(value))}
                        />
                        <If when={!busy() && !databaseConnections().length && !error()}>
                          {() => <Label wrap color={colors().muted}>请先在数据库管理中添加 MySQL 会话连接。</Label>}
                        </If>
                        <Label bold>数据库表</Label>
                        <Choice
                          label="选择要导入字段的数据库表"
                          value={databaseTable()}
                          disabled={busy() || !databaseTables().length}
                          options={[
                            { value: "", label: "选择数据库表" },
                            ...databaseTables().map((name) => ({ value: name, label: name })),
                          ]}
                          change={(value) => {
                            databaseTable.set(value);
                            error.set("");
                          }}
                        />
                        <If when={databaseConnection() && !busy() && !databaseTables().length && !error()}>
                          {() => <Label color={colors().muted}>当前数据库没有可导入的表。</Label>}
                        </If>
                      </View>
                    )}
                  </If>
                  <If when={format() === "requests"}>
                    {() => (
                      <View style={{ gap: 6 }}>
                        <Label wrap color={colors().muted}>
                          从启用的 Query、Path、Header、Cookie 和表单参数提取定义，不导入参数值。
                        </Label>
                        <Field
                          bind={(v) => (requestSearchField = v)}
                          label="搜索已保存接口"
                          placeholder="搜索接口名称或目录"
                          value={requestQuery()}
                          change={requestQuery.set}
                        />
                        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                          <Check
                            layout="cell"
                            label="全选搜索结果"
                            disabled={!matchingRequests().length}
                            checked={
                              matchingRequests().length > 0 &&
                              matchedSelectionCount() === matchingRequests().length
                            }
                            indeterminate={matchedSelectionCount() > 0 && matchedSelectionCount() < matchingRequests().length}
                            onChange={() => {
                              const visibleIds = matchingRequests().map((request) => request.id);
                              const selected = new Set(sourceRequestIds());
                              const clear = visibleIds.every((id) => selected.has(id));
                              for (const id of visibleIds) {
                                if (clear) selected.delete(id);
                                else selected.add(id);
                              }
                              sourceRequestIds.set([...selected]);
                              error.set("");
                            }}
                          />
                          <Label>全选搜索结果</Label>
                          <Label wrap color={colors().muted} style={{ marginLeft: "auto" }}>
                            {`已选 ${sourceRequestIds().length} 个接口 · 其中 ${matchedSelectionCount()} 个符合筛选`}
                          </Label>
                        </View>
                        <If when={!matchingRequests().length}>
                          {() => <Label color={colors().muted}>没有匹配的已保存接口</Label>}
                        </If>
                        <If when={!!error()}>
                          {() => <Label color={colors().red} wrap>{error()}</Label>}
                        </If>
                        <Each of={matchingRequests()} key={(request) => request.id}>
                          {(request) => (
                            <View style={{ ...row, gap: 8, paddingVertical: 4, borderBottomWidth: 1, borderColor: colors().line }}>
                              <Check
                                layout="cell"
                                label={"选择接口 " + request().name}
                                checked={sourceRequestIds().includes(request().id)}
                                onChange={() => {
                                  const id = request().id;
                                  sourceRequestIds.set(sourceRequestIds().includes(id)
                                    ? sourceRequestIds().filter((item) => item !== id)
                                    : [...sourceRequestIds(), id]);
                                  error.set("");
                                }}
                              />
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Label bold wrap>{request().name}</Label>
                                <Label wrap color={colors().muted}>
                                  {request().method + " · " + requestFolder(request())}
                                </Label>
                              </View>
                            </View>
                          )}
                        </Each>
                      </View>
                    )}
                  </If>
                  <If when={format() !== "requests" && format() !== "database"}>
                    {() => (
                      <View style={{ gap: 8 }}>
                        <If when={format() === "kv"}>
                          {() => (
                            <Label wrap color={colors().muted}>
                              每行输入一个参数，用冒号分隔名称和说明。
                            </Label>
                          )}
                        </If>
                        <If when={format() === "json" || format() === "mysql"}>
                          {() => (
                            <Label wrap color={colors().muted}>
                              {format() === "mysql"
                                ? "粘贴 MySQL 建表语句以预览列类型、默认值和注释。此处仅解析文本。"
                                : "支持字段名与说明组成的对象，或包含类型和默认值的字段定义。"}
                            </Label>
                          )}
                        </If>
                        <CodeField
                          bind={(v) => (importField = v.node)}
                          label="字典来源"
                          placeholder={format() === "json" ? '{"name": "姓名"}'
                            : format() === "mysql" ? "CREATE TABLE example (id INT NOT NULL);" : "name: 姓名"}
                          value={source()}
                          change={(value) => {
                            source.set(value);
                            error.set("");
                          }}
                          language={format() === "mysql" ? "sql" : format() === "json" ? "json" : "text"}
                          style={{ height: format() === "kv" ? 162 : 190, }}
                        />
                        <If when={format() === "kv"}>
                          {() => (
                            <View style={{ ...row, gap: 10 }}>
                              <Label bold>命名方式</Label>
                              <Choice
                                label="命名方式"
                                value={naming()}
                                disabled={busy()}
                                style={{ width: 148, borderWidth: 1, borderColor: colors().line }}
                                options={[
                                  { value: "original", label: "保持原样" },
                                  { value: "camel", label: "小驼峰" },
                                  { value: "pascal", label: "大驼峰" },
                                  { value: "snake", label: "下划线" },
                                ]}
                                change={(value) => {
                                  naming.set(value);
                                  error.set("");
                                }}
                              />
                            </View>
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
            <If when={!!error() && !(modal() === "import" && format() === "requests")}>
              {() => (
                <Label color={colors().red} wrap>
                  {error()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
    </>
  );
}
