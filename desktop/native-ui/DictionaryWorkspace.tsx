import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { Toggle } from "./SettingRow";
import { DataModels } from "./DataModels";
import {
  Scroll,
  View,
  cleanup,
  effect,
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
  Field,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ShareCheck } from "./SharePicker";
import { ShareWindow } from "./ShareWindow";
import { DictionaryEntry } from "./DictionaryEntry";
import { DatabaseConnection, DatabaseManager } from "./Database";
import { identity } from "./dictionary-data";
import { adjacentTab } from "./DesignTabs";
import { workspaceTabBarHeight } from "./WorkspaceTabs";
import type { Workspace, RecordData } from "./workspace";

type Section =
  | "dictionary"
  | "database-manager"
  | "database"
  | "models"
  | "model-draft";
const routes = [
  ["dictionary", "数据字典", "dictionary"],
  ["database-manager", "数据库管理", "▥"],
  ["models", "数据模型", "model"],
] as const;

export function DictionaryWorkspace(p: { w: Workspace; sidebarWidth: number }) {
  const w = p.w,
    owner = w.project()!.id;
  const folderCommand = signal(0);
  const section = signal<Section>("dictionary"),
    menu = signal<"top" | "bottom" | null>(null),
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
  const small = () => windowSize().width <= 790;
  const inset = () => (windowSize().width <= 560 ? 12 : 20);
  const paneWidth = signal(0);
  const compact = () => paneWidth() - 2 * inset() < points(540);
  const custom = (): RecordData[] => w.project()?.parameterDictionary || [],
    temp = (): RecordData[] => w.dictionaryCaptures()[owner] || [];
  const hasDraft = () => w.modelState.draft()?.owner === owner;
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
  const resourceTabs = new Map<Section, ViewRef>();
  const modelReturn = signal<Section>("models");
  const focusModelName = signal(true);
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  let sourceFocusTimer: ReturnType<typeof setTimeout> | undefined;
  function revealResourceTab() {
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      resourceTabs.get(activeSection())?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
    }, 0);
  }
  cleanup(() => {
    alive = false;
    if (revealTimer) clearTimeout(revealTimer);
    if (sourceFocusTimer) clearTimeout(sourceFocusTimer);
    ++revision;
  });
  const owns = () =>
    alive && w.project()?.id === owner && w.pane() === "dictionary";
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
  const builtinPage = signal(1);
  const builtinPageSize = signal(10);
  const builtinEnabled = () => !!w.project()?.settings?.builtinDictionary;
  const builtinPageCount = () => Math.max(1, Math.ceil(visible().length / builtinPageSize()));
  const builtinStart = () => (builtinPage() - 1) * builtinPageSize();
  const dictionaryRows = () => tab() === "builtin"
    ? visible().slice(builtinStart(), builtinStart() + builtinPageSize())
    : visible();
  let dictionarySearchField: ViewRef | undefined;
  const searchFocused = signal(false);
  const searchText = () => search()[tab()] || "";
  function searchDictionary(value: string) {
    search.set({ ...search(), [tab()]: value });
    if (tab() === "builtin") builtinPage.set(1);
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
  const move = (page: Section, focusName = true) => {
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
      <View
        style={{
          ...row,
          flex: small() ? undefined : 1,
          minWidth: 0,
          maxWidth: small() ? 360 : undefined,
          height: 32,
          gap: 4,
          paddingHorizontal: 8,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().bg,
        }}
      >
        <Glyph name="search" size={14} color={colors().muted} />
        <Field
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
          style={{
            flex: 1,
            minWidth: 0,
            height: 30,
            paddingHorizontal: 0,
            borderWidth: 0,
            backgroundColor: "transparent",
          }}
        />
        <If when={modelQuery()}>
          {() => (
            <Button
              id="dictionary-model-search-clear"
              title="清空模型搜索"
              icon="close"
              size={12}
              onPress={clear}
              style={{ width: 24, height: 24, paddingHorizontal: 0 }}
            />
          )}
        </If>
      </View>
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
    tab.set(v);
    if (focus) refs[v]?.focus();
  }
  const activeSection = () =>
    section() === "database" ? "database-manager" : section();
  const resourcePages = (): Section[] => [
    ...routes.map(([page]) => page),
    ...(hasDraft() ? ["model-draft" as const] : []),
  ];
  function focusResource(page: Section) {
    move(page, false);
    requestAnimationFrame(() => {
      if (owns() && activeSection() === page) resourceTabs.get(page)?.focus();
    });
  }
  function openModelDraft() {
    const current = activeSection();
    if (current !== "model-draft") modelReturn.set(current);
    move("model-draft");
  }
  const modelBackLabel = () =>
    modelReturn() === "models" ? "返回数据模型"
      : modelReturn() === "database-manager" ? "返回数据库管理"
        : "返回数据字典";
  effect(() => {
    void activeSection();
    void paneWidth();
    void points(100);
    revealResourceTab();
  });
  const nav = (
    page: (typeof routes)[number][0],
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
        move(page === "models" && hasDraft() ? "model-draft" : page)
      }
    />
  );
  function picker(where: "top" | "bottom") {
    const width = signal<number>();
    return (
      <DropdownMenu
        align={where === "top" ? "end" : "start"}
        open={menu() === where}
        onOpenChange={(e) => menu.set(e.open ? where : null)}
        trigger={
          where === "top" ? (
            <Button
              id="dictionary-create"
              title="新建模型或目录"
              icon="add"
              primary
              expanded={menu() === where}
              style={{ width: 32, height: 32, paddingHorizontal: 0 }}
            />
          ) : (
            <Button
              label="＋ 新建"
              outline
              expanded={menu() === where}
              onLayout={(e) => width.set(e.bounds.size.width)}
              style={{ height: 32, marginTop: 8, borderStyle: "dashed" }}
            />
          )
        }
        popupStyle={{
          width: where === "top" ? 136 : width(),
          padding: 4,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().surface,
          boxShadow: colors().shadow,
        }}
      >
        <Each
          of={[
            [
              "新建数据模型",
              () => {
                void w.modelState.begin(w).then((opened) => {
                  if (opened && owns()) openModelDraft();
                });
              },
            ],
            [
              "新建模型目录",
              () => {
                move("models");
                folderCommand.set(folderCommand() + 1);
              },
            ],
          ] as const}
          key={(action) => action[0]}
        >
          {(action) => (
            <DropdownItem
              accessibilityLabel={action()[0]}
              onSelect={() => action()[1]()}
              style={{ padding: 6, borderRadius: cornerRadius }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{ backgroundColor: colors().soft }}
            >
              <Label>{action()[0]}</Label>
            </DropdownItem>
          )}
        </Each>
      </DropdownMenu>
    );
  }
  function table() {
    const stacked = () => compact() && tab() === "custom";
    const columns = () => ({
      key: compact()
        ? { flex: 1, minWidth: 0 }
        : { width: points(200), flexShrink: 0 },
      description: { flex: 1.2, minWidth: 0 },
      value: { flex: 1, minWidth: 0 },
      actions: { width: points(92), flexShrink: 0 },
    });
    const cells = { ...row, paddingHorizontal: 8, gap: 8 };
    return (
      <View
        style={{ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}
      >
        <View
          style={{
            ...cells,
            minHeight: 35,
            backgroundColor: tab() === "builtin" ? colors().panel : undefined,
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Label bold style={columns().key}>
            参数名称
          </Label>
          <Label bold style={columns().description}>
            参数描述
          </Label>
          <If when={tab() === "custom" && !stacked()}>
            {() => (
              <>
                <Label bold style={columns().value}>
                  参数值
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
              hoverStyle={tab() === "builtin" ? { backgroundColor: colors().hover } : undefined}
              style={{
                gap: 4,
                paddingVertical: 7,
                borderBottomWidth: 1,
                borderColor: colors().line,
                minHeight: 42,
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
                    <Label
                      size={11}
                      color={colors().blue}
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 3,
                        backgroundColor: colors().panel,
                      }}
                    >
                      {v().type}
                    </Label>
                  </View>
                  <If when={tab() === "custom" && v().note}>
                    {() => (
                      <Label wrap size={12} color={colors().muted}>
                        {v().note}
                      </Label>
                    )}
                  </If>
                </View>
                <Label wrap style={columns().description}>
                  {v().description || ""}
                </Label>
                <If when={tab() === "custom" && !stacked()}>
                  {() => (
                    <>
                      <Label wrap style={columns().value}>
                        {JSON.stringify(dictionaryValue(v()))}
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
  function resourceTab(page: Section, label: string, icon: string) {
    return (
      <Button
        id={"dictionary-resource-" + page}
        bind={(node) => {
          if (node) resourceTabs.set(page, node);
          else resourceTabs.delete(page);
          if (page === activeSection()) revealResourceTab();
        }}
        title={"切换到" + label}
        role="tab"
        tabStop={activeSection() === page}
        selected={activeSection() === page}
        icon={small() ? undefined : icon}
        label={label}
        style={{
          height: 32,
          paddingHorizontal: small() ? 8 : 12,
          backgroundColor:
            activeSection() === page ? colors().bg : "transparent",
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          borderBottomWidth: 2,
          borderColor: activeSection() === page ? colors().blue : "transparent",
        }}
        onKey={(key) => {
          const target = adjacentTab(resourcePages(), page, key) as Section | null;
          if (target) focusResource(target);
        }}
        onPress={() => focusResource(page)}
      />
    );
  }
  function heading() {
    return (
      <Scroll
        horizontal
        scrollbar={false}
        testID="dictionary-resource-tabs"
        style={{
          height: workspaceTabBarHeight,
          flexShrink: 0,
          backgroundColor: colors().panel,
        }}
      >
        <View
          role="tablist"
          accessibilityLabel="字典工作区"
          style={{
            ...row,
            height: workspaceTabBarHeight,
            gap: 2,
            alignItems: "flex-end",
          }}
        >
          {resourceTab(...routes[0])}
          {resourceTab(...routes[1])}
          {resourceTab(...routes[2])}
          <If when={hasDraft()}>
            {() => resourceTab("model-draft", "模型草稿", "model")}
          </If>
        </View>
      </Scroll>
    );
  }
  function dictionary() {
    return (
      <View style={{ paddingHorizontal: inset() }}>
        <View
          role="tablist"
          accessibilityLabel="数据字典"
          testID="dictionary-parameter-tabs"
          style={{
            ...row,
            height: 55,
            gap: 8,
            alignItems: "flex-end",
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Each
            of={[
              ["custom", "自定义"],
              ["builtin", "系统内置"],
            ]}
          >
            {(v) => (
              <View
                onKeyDown={(e) => {
                  if (
                    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
                  )
                    switchTab(
                      e.key === "Home"
                        ? "custom"
                        : e.key === "End"
                          ? "builtin"
                          : tab() === "custom"
                            ? "builtin"
                            : "custom",
                      true,
                    );
                }}
              >
                <Button
                  role="tab"
                  id={"dictionary-tab-" + v()[0]}
                  bind={(el) => (refs[v()[0]] = el)}
                  selected={tab() === v()[0]}
                  label={v()[1]}
                  style={{
                    height: 42,
                    borderRadius: 0,
                    backgroundColor: "transparent",
                    borderBottomWidth: 2,
                    borderColor:
                      tab() === v()[0] ? colors().blue : "transparent",
                  }}
                  onPress={() => switchTab(v()[0])}
                />
              </View>
            )}
          </Each>
        </View>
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
          <View
            testID="dictionary-search-box"
            style={{
              ...row,
              gap: 3,
              width: compact() ? undefined : 220,
              flex: compact() ? 1 : undefined,
              minWidth: 142,
              height: 32,
              borderWidth: 1,
              borderColor: searchFocused() ? colors().blue : colors().line,
              borderRadius: cornerRadius,
              paddingHorizontal: 6,
            }}
          >
            <Glyph name="search" size={14} />
            <Field
              id="dictionary-parameter-search"
              bind={(field) => { dictionarySearchField = field; }}
              label={
                tab() === "custom"
                  ? "搜索自定义参数名称或描述"
                  : "搜索系统内置参数名称或描述"
              }
              value={searchText()}
              placeholder={tab() === "builtin" ? "搜索名称或描述" : "搜索名称、备注或描述"}
              style={{
                flex: 1,
                minWidth: 0,
                height: 30,
                borderWidth: 0,
                paddingHorizontal: 1,
                backgroundColor: "transparent",
              }}
              change={searchDictionary}
              focus={() => searchFocused.set(true)}
              blur={() => searchFocused.set(false)}
            />
            <If when={!!searchText()}>
              {() => (
                <Button
                  id="dictionary-parameter-search-clear"
                  title="清空搜索"
                  tooltip="清空搜索"
                  icon="close"
                  size={13}
                  style={{ width: 24, height: 24, paddingHorizontal: 0, flexShrink: 0 }}
                  onPress={clearDictionarySearch}
                />
              )}
            </If>
          </View>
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
                  label="新增参数"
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
        <If when={tab() === "builtin" && visible().length > 0}>
          {() => (
            <View role="group" accessibilityLabel={caption("系统内置字典分页")} style={{
              ...row,
              justifyContent: "flex-end",
              gap: 8,
              flexWrap: "wrap",
              minHeight: 44,
              marginBottom: 4,
            }}>
              <Label color={colors().muted}>
                {builtinStart() + 1}–{Math.min(builtinStart() + builtinPageSize(), visible().length)} / {visible().length}
              </Label>
              <Button title="上一页" icon="chevron-left" disabled={builtinPage() === 1}
                onPress={() => builtinPage.set(builtinPage() - 1)} />
              <Button title="下一页" icon="chevron-right" disabled={builtinPage() >= builtinPageCount()}
                onPress={() => builtinPage.set(builtinPage() + 1)} />
              <Choice label="每页条数" value={String(builtinPageSize())}
                options={[10, 20, 50, 100].map((size) => ({
                  value: String(size),
                  label: size + " " + caption("条/页"),
                }))}
                style={{ width: 104, borderWidth: 1, borderColor: colors().line }}
                change={(value) => {
                  builtinPageSize.set(Number(value));
                  builtinPage.set(1);
                }} />
            </View>
          )}
        </If>
        <If
          when={visible().length}
          else={visibleTemporary().length ? undefined : (
            <View style={{
              gap: 8,
              alignItems: "center",
              padding: searchText() ? 22 : 2,
              backgroundColor: searchText() ? colors().panel : undefined,
              borderRadius: cornerRadius,
            }}>
              <Glyph name={searchText() ? "search" : "body-empty"} size={searchText() ? 27 : 48} color={colors().muted} />
              <Label size={14} color={colors().muted}>
                {searchText() ? "无匹配结果" : "暂无数据"}
              </Label>
              <If when={!!searchText()}>
                {() => (
                  <Button label="清空搜索" outline onPress={clearDictionarySearch} />
                )}
              </If>
            </View>
          )}
        >
          {table}
        </If>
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
  return (
    <View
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
            style={{
              width: p.sidebarWidth,
              flexShrink: 0,
              paddingHorizontal: 12,
              paddingVertical: 12,
              backgroundColor: colors().panel,
              borderRightWidth: 1,
              borderColor: colors().line,
            }}
          >
            <View style={{ ...row, gap: 4, marginBottom: 8 }}>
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
            {picker("bottom")}
          </Scroll>
        )}
      </If>
      <View
        style={{ flex: 1, minWidth: 0, minHeight: 0 }}
        onLayout={(e) => paneWidth.set(e.bounds.size.width)}
      >
        {heading()}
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
            afterApply={() => focusResource("models")}
            folderCommand={folderCommand()}
            consume={() => folderCommand.set(0)}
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
                        <ShareCheck
                          label={"导入 " + v().entry.key}
                          on={checked().includes(v().entry.id)}
                          change={() =>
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
                          <ShareCheck
                            label="全选搜索结果"
                            disabled={!matchingRequests().length}
                            on={matchingRequests().length > 0 && matchedSelectionCount() === matchingRequests().length}
                            mixed={matchedSelectionCount() > 0 && matchedSelectionCount() < matchingRequests().length}
                            change={() => {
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
                              <ShareCheck
                                label={"选择接口 " + request().name}
                                on={sourceRequestIds().includes(request().id)}
                                change={() => {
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
                        <Field
                          bind={(v) => (importField = v)}
                          label="字典来源"
                          placeholder={format() === "json" ? '{"name": "姓名"}'
                            : format() === "mysql" ? "CREATE TABLE example (id INT NOT NULL);" : "name: 姓名"}
                          value={source()}
                          change={(value) => {
                            source.set(value);
                            error.set("");
                          }}
                          multiline
                          style={{ height: format() === "kv" ? 162 : 190, fontFamily: "monospace" }}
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
    </View>
  );
}
