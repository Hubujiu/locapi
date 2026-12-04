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
import { AlertDialog } from "nsh/base";
import {
  builtinParameters,
  dictionaryValue,
  matchesDictionarySearch,
} from "../../public/dictionary-parameter-model.js";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  colors,
  points,
  row,
} from "./controls";
import { ShareCheck } from "./SharePicker";
import { ShareWindow } from "./ShareWindow";
import { DictionaryEntry } from "./DictionaryEntry";
import { DatabaseConnection, DatabaseManager } from "./Database";
import { identity } from "./dictionary-data";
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
    preview = signal<RecordData[]>([]),
    checked = signal<string[]>([]);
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
    opener: any;
  const resourceTabs = new Map<Section, ViewRef>();
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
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
    ++revision;
  });
  const owns = () =>
    alive && w.project()?.id === owner && w.pane() === "dictionary";
  const visible = (): RecordData[] =>
    (tab() === "custom" ? custom() : builtinParameters).filter((e) =>
      matchesDictionarySearch(e, search()[tab()] || ""),
    );
  const open = (name: string) => {
    baseline = JSON.stringify(custom());
    ++revision;
    error.set("");
    modal.set(name);
  };
  const close = () => {
    ++revision;
    modal.set("");
    error.set("");
    if (opener)
      setTimeout(() => {
        if (owns() && !modal()) opener?.focus();
      }, 0);
  };
  const move = (page: Section) => {
    if (
      page !== section() &&
      (page === "model-draft" || section() === "model-draft")
    )
      modelScroll?.scrollTo({ y: 0, animated: false });
    section.set(page);
    menu.set(null);
    error.set("");
  };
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
    const choice = await AlertDialog.show({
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
          ...fresh.map((v) => ({ ...v, id: crypto.randomUUID() })),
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
      body = { source: source(), format: format() };
    const incoming = await w.api(
      w.projectPath() + "/dictionary-preview",
      "POST",
      body,
    );
    if (
      !owns() ||
      revision !== ticket ||
      source() !== body.source ||
      format() !== body.format ||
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
      style={{ justifyContent: "flex-start", borderRadius: 4 }}
      onPress={() =>
        move(page === "models" && hasDraft() ? "model-draft" : page)
      }
    />
  );
  function picker(where: "top" | "bottom") {
    return (
      <If when={menu() === where}>
        {() => (
          <View style={{ gap: 2 }}>
            <Button
              label="新建数据模型"
              onPress={() => {
                void w.modelState.begin(w).then((opened) => {
                  if (opened && owns()) move("model-draft");
                });
              }}
            />
            <Button
              label="新建模型目录"
              onPress={() => {
                move("models");
                folderCommand.set(folderCommand() + 1);
              }}
            />
          </View>
        )}
      </If>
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
        style={{ borderWidth: 1, borderColor: colors().line, borderRadius: 4 }}
      >
        <View
          style={{
            ...cells,
            minHeight: 35,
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
        <Each of={visible()} key={(v) => v.id}>
          {(v) => (
            <View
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
        }}
        onPress={() => move(page)}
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
          <If when={small() || modelPage() || hasDraft()}>
            {() => resourceTab(...routes[2])}
          </If>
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
              borderColor: colors().line,
              borderRadius: 4,
              paddingHorizontal: 6,
            }}
          >
            <Glyph name="search" size={14} />
            <Field
              label={
                tab() === "custom"
                  ? "搜索自定义参数名称或描述"
                  : "搜索系统内置参数名称或描述"
              }
              value={search()[tab()] || ""}
              placeholder="搜索参数名称或参数描述"
              style={{
                flex: 1,
                minWidth: 0,
                height: 30,
                borderWidth: 0,
                paddingHorizontal: 1,
                backgroundColor: "transparent",
              }}
              change={(v) => search.set({ ...search(), [tab()]: v })}
            />
          </View>
          <If
            when={tab() === "custom"}
            else={
              <View style={{ ...row, minHeight: 32 }}>
                <Toggle
                  label="启用内置参数字典"
                  checked={!!w.project()?.settings?.builtinDictionary}
                  change={() =>
                    w.updateProject({
                      settings: {
                        ...w.project()?.settings,
                        builtinDictionary:
                          !w.project()?.settings?.builtinDictionary,
                      },
                    })
                  }
                />
                <Label>启用内置参数字典</Label>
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
                  outline
                  style={{ height: 32 }}
                  onPress={() => void perform(saveTemporary)}
                />
                <Button
                  id="dictionary-import"
                  label="导入字典"
                  outline
                  style={{ height: 32 }}
                  onPress={() => {
                    source.set("");
                    format.set("kv");
                    open("import");
                  }}
                />
                <Button
                  id="dictionary-add"
                  label="新增参数"
                  bind={(v) => (opener = v)}
                  primary
                  style={{ height: 32 }}
                  onPress={() => edit()}
                />
              </View>
            )}
          </If>
        </View>
        <If
          when={visible().length}
          else={
            <View style={{ gap: 12, alignItems: "center", paddingTop: 2 }}>
              <Glyph name="body-empty" size={48} color={colors().muted} />
              <Label size={14} color={colors().muted}>
                {search()[tab()] ? "无匹配结果" : "暂无数据"}
              </Label>
            </View>
          }
        >
          {table}
        </If>
        <If when={tab() === "custom" && temp().length}>
          {() => (
            <View style={{ gap: 6, marginTop: 24 }}>
              <Label bold>临时数据</Label>
              <Each of={temp()} key={identity}>
                {(v) => (
                  <View style={{ ...row, gap: 6 }}>
                    <Label wrap style={{ flex: 1 }}>
                      {v().key + " · " + v().type + "  " + v().description}
                    </Label>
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
              <View
                style={{
                  ...row,
                  flex: 1,
                  minWidth: 0,
                  height: 32,
                  gap: 4,
                  paddingHorizontal: 8,
                  borderWidth: 1,
                  borderColor: colors().line,
                  borderRadius: 6,
                  backgroundColor: colors().bg,
                }}
              >
                <Glyph name="search" size={14} />
                <Field
                  id="dictionary-model-search"
                  label="搜索模型名称或目录"
                  placeholder="搜索模型或目录"
                  value={modelQuery()}
                  change={(value) => {
                    modelQuery.set(value);
                    if (value.trim() && section() !== "models") move("models");
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 30,
                    paddingHorizontal: 0,
                    borderWidth: 0,
                    backgroundColor: "transparent",
                  }}
                />
              </View>
              <Button
                id="dictionary-create"
                title="新建模型或目录"
                icon="add"
                primary
                expanded={menu() === "top"}
                style={{ width: 32, height: 32, paddingHorizontal: 0 }}
                onPress={() => menu.set(menu() === "top" ? null : "top")}
              />
            </View>
            {picker("top")}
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
            <Button
              label="＋ 新建"
              outline
              expanded={menu() === "bottom"}
              style={{ height: 32, marginTop: 8, borderStyle: "dashed" }}
              onPress={() => menu.set(menu() === "bottom" ? null : "bottom")}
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
            editing={section() === "model-draft"}
            showEditor={() => move("model-draft")}
            back={() => move("dictionary")}
            afterApply={() => move("models")}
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
                back={() => move("dictionary")}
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
            height={480}
            close={close}
            locked={busy()}
            action={modal() === "import" ? "预览" : "导入选中项"}
            submit={() => void perform(importEntries)}
          >
            <If
              when={modal() === "import"}
              else={
                <View style={{ gap: 6 }}>
                  <Label wrap color={colors().muted}>
                    同名同类型的已有项默认不选。
                  </Label>
                  <Each of={preview()} key={(v) => v.entry.id}>
                    {(v) => (
                      <View style={{ ...row, gap: 5 }}>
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
                        <Label wrap style={{ flex: 1 }}>
                          {v().entry.key +
                            " · " +
                            v().entry.type +
                            "  " +
                            (v().entry.description || "") +
                            (v().duplicate ? "（已有）" : "")}
                        </Label>
                      </View>
                    )}
                  </Each>
                  <Button
                    label="返回修改"
                    onPress={() => {
                      modal.set("import");
                      error.set("");
                    }}
                  />
                </View>
              }
            >
              {() => (
                <View style={{ gap: 8 }}>
                  <Choice
                    label="导入格式"
                    options={[
                      { value: "kv", label: "key-value" },
                      { value: "json", label: "JSON" },
                      { value: "mysql", label: "MySQL CREATE TABLE" },
                    ]}
                    value={format()}
                    change={format.set}
                  />
                  <Field
                    label="字典来源"
                    placeholder="name: 姓名"
                    value={source()}
                    change={source.set}
                    multiline
                    style={{ height: 220, fontFamily: "monospace" }}
                  />
                </View>
              )}
            </If>
            <If when={!!error()}>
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
