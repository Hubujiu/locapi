import { TreeActions } from "./TreeActions";
import { createListFilters, ListFilters } from "./ListFilters";
import { DictionaryImport } from "./DictionaryImport";
import { reduceAppMotion } from "./Motion";
import { cornerRadius, sidebarRowGap } from "../../src/shared/workbench-geometry.js";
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
  Button,
  Choice,
  DropdownItem,
  DropdownMenu,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import { DictionaryEntry } from "./DictionaryEntry";
import { DatabaseManager } from "./DatabaseManager";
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
type Section = SectionTab | "home" | "model-draft";

export function DictionaryWorkspace(p: {
  w: Workspace;
  sidebarWidth?: number;
  unsaved?: () => boolean;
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
    modelsExpanded = signal(true),
    modelQuery = signal(""),
    tab = signal("custom"),
    search = signal<Record<string, string>>({ custom: "", builtin: "" });
  const modal = signal(""),
    selected = signal<RecordData>({}),
    capture = signal<RecordData | null>(null),
    error = signal(""),
    busy = signal(false);
  const layoutWidth = signal(0);
  const small = () => layoutWidth() - (p.sidebarWidth ?? 0) < points(520);
  const inset = () => (windowSize().width <= 560 ? 12 : 20);
  const paneWidth = signal(0);
  const compact = () => paneWidth() - 2 * inset() < points(540);
  const custom = (): RecordData[] => w.project()?.parameterDictionary || [],
    temp = (): RecordData[] => w.dictionaryCaptures()[owner] || [];
  const folders = (): RecordData[] => w.project()?.modelFolders || [];
  const collapsedFolders = signal<string[]>([]);
  const searchCollapsed = signal<string[]>([]);
  const collapseState = () => modelQuery().trim() ? searchCollapsed : collapsedFolders;
  const collapsed = () => collapseState()();
  const allOpen = () => modelsExpanded() && !folders().some((f) => collapsed().includes(f.id));
  const modelRefs = new Map<string, ViewRef>();
  let allModelsButton: ViewRef | undefined;
  function searchModels(value: string) {
    searchCollapsed.set([]);
    modelQuery.set(value);
  }
  function toggleModelFolders() {
    const close = allOpen();
    modelsExpanded.set(true);
    collapseState().set(close ? folders().map((f) => f.id) : []);
  }
  function locateModel() {
    modelsExpanded.set(true);
    const draft = section() === "model-draft" ? w.modelState.draft() : null;
    if (draft) {
      const parents = new Map(folders().map((f) => [f.id, f.parentId]));
      const path = new Set<string>();
      let id = draft.folderId;
      while (id && !path.has(id)) {
        path.add(id);
        id = parents.get(id);
      }
      const term = modelQuery().trim().toLocaleLowerCase();
      if (term && ![draft.name, draft.alias, modelFolderPath(folders(), draft.folderId)]
        .some((value) => value?.toLocaleLowerCase().includes(term))) searchModels("");
      const state = collapseState();
      state.set(state().filter((key) => !path.has(key)));
    }
    requestAnimationFrame(() => {
      if (!alive) return;
      const target = draft ? modelRefs.get(draft.key) : allModelsButton;
      target?.reveal({ horizontal: "nearest", vertical: "nearest", animated: false });
      target?.focus();
    });
  }
  const modelPage = () => section() === "models" || section() === "model-draft";
  let modelScroll:
    | { scrollTo: (options: { y: number; animated: boolean }) => void }
    | undefined;
  let alive = true,
    baseline = "",
    refs: Record<string, any> = {},
    entryButton: ViewRef | undefined,
    importButton: ViewRef | undefined;
  const resourceTabs = new Map<string, ViewRef>();
  let homeButton: ViewRef | undefined;
  const modelReturn = signal<Section>("models");
  const focusModelName = signal(true);
  cleanup(() => { alive = false; });
  const owns = () =>
    alive && w.project()?.id === owner && w.pane() === (embedded ? "apis" : "dictionary");
  const page = signal(1);
  const filters = createListFilters([
    { key: "type", label: "字段类型" },
    { key: "format", label: "格式" },
  ], () => tab() === "custom" ? [...custom(), ...temp()] : builtinParameters, () => page.set(1));
  const visible = (): RecordData[] =>
    (tab() === "custom" ? custom() : builtinParameters).filter((e) =>
      filters.matches(e) && matchesDictionarySearch(e, search()[tab()] || ""),
    );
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
      ? temp().filter((entry) => filters.matches(entry) && matchesDictionarySearch(entry, search().custom || ""))
      : [];
  const open = (name: string) => {
    baseline = JSON.stringify(custom());
    error.set("");
    modal.set(name);
  };
  const close = () => {
    const isEntry = modal() === "entry";
    const opener = isEntry ? entryButton : importButton;
    modal.set("");
    error.set("");
    if (opener)
      setTimeout(() => {
        if (owns() && !modal()) opener.focus();
      }, isEntry ? 0 : 180);
  };
  const creatingDatabase = signal(false);
  const move = (page: Section, focusName = true) => {
    if (page === "models" || page === "model-draft") modelsExpanded.set(true);
    const key = page;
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
        placeholder="模型名/目录"
        value={modelQuery()}
        change={(value) => {
          searchModels(value);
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
  function switchTab(v: string, focus = false) {
    if (v !== tab()) filters.clearFilters();
    tab.set(v);
    if (focus) refs[v]?.focus();
  }
  const modelKey = (key: string) => "model:" + key;
  const activeResourceKey = () => section() === "model-draft"
    ? modelKey(w.modelState.active()) : section();
  function focusActiveResource() {
    const key = activeResourceKey();
    (key === "home" ? homeButton : resourceTabs.get(key))?.focus();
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
    const current = section();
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
  const navRowStyle = {
    justifyContent: "flex-start" as const,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: cornerRadius,
  };
  const nav = (
    page: SectionTab,
    label: string,
    ico: string,
  ) => page === "models" ? (
    <View style={{ ...row, gap: (p.sidebarWidth ?? 240) < 214 ? 0 : 4, minWidth: 0 }}>
      <Button id="dictionary-nav-models" label={label} icon={ico}
        expanded={modelsExpanded()} color={colors().text}
        style={{ ...navRowStyle, flexShrink: 1, minWidth: 0 }}
        onPress={() => modelsExpanded.set(!modelsExpanded())}>
        <Glyph name={modelsExpanded() ? "chevron-down" : "chevron-right"} size={12} color={colors().secondary} />
      </Button>
      <If when={!small()}>{() => <View style={{ flex: 1, minWidth: 0 }} />}</If>
      <TreeActions
        w={w}
        models
        unsaved={p.unsaved ?? (() => w.dirty() || w.modelState.hasChanges())}
        afterRefresh={() => {
          w.modelState.refreshSaved(w.project()!);
          if (alive && section() === "model-draft" && !hasDraft()) move("models");
        }}
        locate={locateModel}
        hasFolders={folders().length > 0}
        expanded={allOpen()}
        toggle={toggleModelFolders}
      />
    </View>
  ) : (
    <Button id={"dictionary-nav-" + page} title={label} label={label} icon={ico}
      color={colors().text} pressed={section() === page} selected={section() === page}
      style={navRowStyle}
      onPress={() => move(page)} />
  );
  function modelChildren() {
    return (
      <If when={modelsExpanded()}>
        {() => (
          <View style={{ gap: 0, paddingTop: 4 }}>
            <Button id="dictionary-all-models" bind={(v) => (allModelsButton = v)} label="全部模型" icon="table-columns"
              selected={section() === "models"} pressed={section() === "models"}
              style={{ ...navRowStyle, paddingLeft: 24 }}
              onPress={() => {
                modelQuery.set("");
                move("models");
              }} />
            {modelTree()}
          </View>
        )}
      </If>
    );
  }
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
              style={{ height: 32, marginTop: 6, borderStyle: "dashed" }}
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
            ["新建数据库连接", "database", () => { move("database-manager"); creatingDatabase.set(true); }],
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
    const toggle = (id: string) => {
      const state = collapseState();
      state.set(state().includes(id) ? state().filter((entry) => entry !== id) : [...state(), id]);
    };
    function branch(parent: string, indent: number): JSX.Element {
      return (
        <>
          <Each of={orderedModelItems(data().folders.filter((folder) => (folder.parentId || "") === parent),
            (folder: RecordData) => folder.sort) as RecordData[]} key={(folder) => folder.id}>
            {(folder) => {
              const expanded = () => !collapsed().includes(folder().id);
              return (
                <>
                  <View style={{ ...row, paddingLeft: indent, gap: 2 }}>
                    <Button id={"dictionary-tree-folder-" + folder().id}
                      title={folder().name} icon={expanded() ? "chevron-down" : "chevron-right"}
                      expanded={expanded()} style={{ flex: 1, height: 30, minWidth: 0, justifyContent: "flex-start" }}
                      onPress={() => toggle(folder().id)}>
                      <Glyph name="folder" size={14} color={colors().secondary} />
                      <Label size={13} style={{ flexShrink: 1 }}>{folder().name}</Label>
                    </Button>
                    <Button icon="add" title={"在 " + folder().name + " 新建数据模型"}
                      style={{ width: 24, height: 25, paddingHorizontal: 0 }}
                      onPress={() => w.act(() => openModel(null, folder().id))} />
                    <DropdownMenu align="end" popupStyle={{ width: 156 }} trigger={
                      <Button icon="more" title={"目录操作 " + folder().name}
                        style={{ width: 24, height: 25, paddingHorizontal: 0 }} />
                    }>
                      <Each of={[
                        ["新建模型目录", () => openModelFolder({ parentId: folder().id })],
                        ["编辑目录", () => openModelFolder({ edit: folder() })],
                        ["删除空目录", () => w.act(() => deleteModelFolder(folder()))],
                      ] as const}>
                        {(action) => (
                          <DropdownItem accessibilityLabel={action()[0]} onSelect={() => action()[1]()}
                            style={{ padding: 7, borderRadius: cornerRadius }}
                            hoverStyle={{ backgroundColor: colors().hover }}
                            focusVisibleStyle={{ backgroundColor: colors().soft }}>
                            <Label color={action()[0] === "删除空目录" ? colors().red : colors().text}>{action()[0]}</Label>
                          </DropdownItem>
                        )}
                      </Each>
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
                bind={(v) => {
                  if (v) modelRefs.set(model().key, v);
                  else modelRefs.delete(model().key);
                }}
                label={model().alias?.trim() || model().name?.trim() || "未命名模型"}
                icon="model" selected={section() === "model-draft" && model().key === w.modelState.active()}
                style={{ marginLeft: indent + 16, height: 30, justifyContent: "flex-start" }}
                onPress={() => model().open ? selectResource(modelKey(model().key)) :
                  w.act(() => openModel(model().model))} />
            )}
          </Each>
        </>
      );
    }
    return <View>{branch("", 16)}</View>;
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
          <ListFilters id="dictionary-filters" state={filters}
            count={visible().length + visibleTemporary().length} />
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
                title={searchText() || filters.active() ? "无匹配结果" : "暂无数据"}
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
            contentStyle={{ gap: 0 }}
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
            {modelChildren()}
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
              {picker("top")}
            </View>
          )}
        </If>
        <If when={small() && modelsExpanded()}>
          {() => (
            <Scroll style={{ maxHeight: 132, paddingHorizontal: inset(), backgroundColor: colors().panel }}>
              {modelChildren()}
            </Scroll>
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
            paddingHorizontal: section() === "models" ? 16 : inset(),
            paddingVertical: section() === "models" ? 12 : inset(),
          }}
        >
          <DataModels
            w={w}
            query={modelQuery()}
            narrow={small()}
            changeQuery={searchModels}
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
              <DatabaseManager w={w} creating={creatingDatabase()} setCreating={creatingDatabase.set} />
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
      <If when={modal() === "import"}>
        {() => (
          <DictionaryImport
            workspace={w}
            close={close}
            save={(entries) => write((previous) => [...previous, ...entries])}
          />
        )}
      </If>
    </>
  );
}
