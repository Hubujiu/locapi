import { createRequestFilters, ListFilters } from "./ListFilters";
import { cleanup, computed, signal, View, Scroll, windowSize, type ViewRef } from "nsh";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { cornerRadius } from "./theme";
import { EmptyState, SearchField } from "./primitives";
import { DatabaseEmptyMenu } from "./database/DatabaseManager";
import {
  Button,
  Check,
  Choice,
  DropdownMenu,
  MenuChoice,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import { CodeField } from "./CodeEditor";
import { ShareWindow } from "./ShareWindow";
import { UnderlineTabs } from "./UnderlineTabs";
import { SegmentedTabs } from "./SegmentedTabs";
import type { Workspace, RecordData } from "./workspace";

const modes = [
  { key: "kv", label: "Key-Value格式" },
  { key: "json", label: "Raw-Json格式" },
  { key: "database", label: "从数据库导入" },
  { key: "requests", label: "已有API获取" },
];
const hints: Record<string, string> = {
  kv: "输入“参数名：参数说明”，查看预览",
  json: '输入{"参数名":"参数说明"}，查看预览',
  database: "选择「数据库连接」-「数据库表」，查看预览",
  mysql: "输入建表SQL（DDL），查看预览",
  requests: "选择接口-点击「一键获取字段」，查看预览",
};
export function DictionaryImport(p: {
  workspace: Workspace;
  close: () => void;
  save: (entries: RecordData[]) => Promise<void>;
}) {
  const w = p.workspace,
    owner = w.project()?.id;
  const owns = () => alive && w.project()?.id === owner;
  const error = signal(""),
    busy = signal(false),
    saving = signal(false);
  let alive = true,
    revision = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    importField: ViewRef | undefined,
    requestSearchField: ViewRef | undefined;
  const drafts: Record<string, string> = { json: "{}" };
  const compact = () => windowSize().width < 680;
  const showPreview = signal(false);
  const databaseMode = signal("database");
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
  const tableDisabled = () => busy() || !databaseTables().length;
  const filters = createRequestFilters(() => w.listedRequests(), () => w.project()?.settings);
  const matchingRequests = () => {
    const query = requestQuery().trim().toLowerCase();
    return w.listedRequests().filter((request) => filters.matches(request) &&
      [request.name, request.method, requestFolder(request)].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query),
      ),
    );
  };
  const requestFolder = (request: RecordData) =>
    folderDisplayPath(request.folder || "", w.project()?.settings) || "根目录";
  const matchedSelectionCount = () => {
    const selectedIds = new Set(sourceRequestIds());
    return matchingRequests().filter((request) => selectedIds.has(request.id))
      .length;
  };

  function invalidate() {
    clearTimeout(timer);
    showPreview.set(false);
    preview.set([]);
    checked.set([]);
    error.set("");
    busy.set(false);
    return ++revision;
  }
  cleanup(() => {
    alive = false;
    revision++;
    clearTimeout(timer);
  });
  async function loadDatabaseConnections() {
    const ticket = invalidate();
    busy.set(true);
    try {
      const entries = await w.api(w.projectPath() + "/database-connections");
      if (owns() && revision === ticket)
        databaseConnections.set(
          entries.filter((entry: RecordData) => entry.type === "mysql"),
        );
    } catch (e) {
      if (ticket === revision) error.set((e as Error).message);
    } finally {
      if (ticket === revision) busy.set(false);
    }
  }
  async function selectDatabaseConnection(connectionId: string) {
    databaseConnection.set(connectionId);
    databaseTable.set("");
    databaseTables.set([]);
    if (!connectionId) {
      invalidate();
      return;
    }
    const ticket = invalidate();
    busy.set(true);
    try {
      const tables = await w.api(
        w.projectPath() + "/dictionary-database",
        "POST",
        { connectionId },
      );
      if (
        owns() &&
        revision === ticket &&
        databaseConnection() === connectionId
      )
        databaseTables.set(tables);
    } catch (e) {
      if (ticket === revision) error.set((e as Error).message);
    } finally {
      if (ticket === revision) busy.set(false);
    }
  }

  function schedule() {
    const ticket = invalidate();
    if (
      format() === "requests" ||
      (format() === "database" ? !databaseTable() : !source().trim())
    )
      return;
    timer = setTimeout(() => void refresh(ticket), 220);
  }
  function changeFormat(mode: string) {
    if (saving() || mode === format()) return;
    drafts[format()] = source();
    format.set(mode);
    source.set(drafts[mode] ?? "");
    if (mode === "mysql" || mode === "database") databaseMode.set(mode);
    if (mode === "database" && !databaseConnection())
      void loadDatabaseConnections();
    else if (mode === "database" && !databaseTables().length)
      void selectDatabaseConnection(databaseConnection());
    else if (mode === "json" && source() === "{}") invalidate();
    else schedule();
    if (mode === "requests") requestSearchField?.focus();
    else if (mode !== "database") importField?.focus();
  }
  function jsonValue() {
    try {
      return JSON.parse(source());
    } catch {
      throw Error("JSON 格式有误，请检查引号、逗号和括号。");
    }
  }
  async function refresh(ticket: number) {
    const mode = format();
    busy.set(true);
    try {
      if (mode === "json") jsonValue();
      const body =
        mode === "requests"
          ? { requestIds: sourceRequestIds(), format: mode }
          : {
              ...(mode === "database"
                ? { connectionId: databaseConnection(), table: databaseTable() }
                : { source: source(), format: mode }),
              ...(naming() === "original" ? {} : { naming: naming() }),
            };
      const incoming: RecordData[] = await w.api(
        w.projectPath() +
          (mode === "database"
            ? "/dictionary-database"
            : "/dictionary-preview"),
        "POST",
        body,
      );
      if (!owns() || ticket !== revision) return;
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

      if (!incoming.length)
        throw Error(
          mode === "requests"
            ? "所选接口没有可导入的字段。"
            : "未找到可导入的字段。",
        );
      if (mode === "requests") requestSearchField?.focus();
      preview.set(incoming);
      checked.set(incoming.filter((v) => !v.duplicate).map((v) => v.entry.id));
    } catch (e) {
      if (ticket === revision) error.set((e as Error).message);
    } finally {
      if (ticket === revision) busy.set(false);
    }
  }
  async function submit(dismiss: () => void) {
    const ids = new Set(checked());
    if (!ids.size || saving()) return;
    saving.set(true);
    try {
      await p.save(
        preview()
          .filter((v) => ids.has(v.entry.id))
          .map((v) => v.entry),
      );
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      saving.set(false);
    }
  }
  const header = () => ({
    ...row,
    height: 37,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderColor: colors().line,
    gap: 4,
  });
  const namingChoice = () => (
    <Choice
      bordered
      disabled={busy() && format() === "database"}
      label="命名方式"
      value={naming()}
      style={{
        height: 32,
        ...(format() === "database" ? {} : { flex: 1 }),
      }}
      options={[
        { value: "original", label: "保持原样" },
        { value: "camel", label: "小驼峰" },
        { value: "pascal", label: "大驼峰" },
        { value: "snake", label: "下划线" },
      ]}
      change={(value) => {
        naming.set(value);
        schedule();
      }}
    />
  );
  return (
    <ShareWindow
      title="导入"
      width={880}
      height={613}
      form
      splitEditor
      splitStyle={{
        padding: 0,
        paddingHorizontal: 24,
        paddingBottom: 12,
        gap: 12,
      }}
      focus={() => importField?.focus()}
      close={p.close}
      locked={saving()}
      submitDisabled={!checked().length}
      action="导入"
      submit={(dismiss) => void submit(dismiss)}
      footerTools={
        <If when={format() === "requests"}>
          {() => (
            <View style={{ ...row, gap: 6, minWidth: 0 }}>
              <If when={windowSize().width >= 790}>
                {() => <Label color={colors().muted}>{caption("导入接口字段至字典库")}</Label>}
              </If>
              <DropdownMenu align="start" popupStyle={{ width: Math.min(354, windowSize().width - 36) }}
                trigger={<Button id="dictionary-extraction-rules" icon="info"
                  label={caption("查看获取字段规则")} color={colors().blue} />}>
                <View style={{ padding: 12, gap: 8 }}>
                  <Label bold>{caption("获取字段规则")}</Label>
                  <Label wrap>{caption("从启用的 Query、Path、Header、Cookie 和表单参数提取定义，不导入参数值。")}</Label>
                  <Label wrap color={colors().muted}>{caption("同名同类型的字段归入重复字段，默认不选。")}</Label>
                </View>
              </DropdownMenu>
            </View>
          )}
        </If>
      }
    >
      <UnderlineTabs
        label="导入格式"
        prefix="dictionary-import-format-"
        overflow
        items={modes}
        value={format() === "mysql" ? "database" : format()}
        gap={8}
        height={44}
        borderBottom
        onChange={(mode) =>
          changeFormat(mode === "database" ? databaseMode() : mode)
        }
      />
      <If when={format() === "database" || format() === "mysql"}>
        {() => (
          <SegmentedTabs
            stretch
            compact
            label="数据库导入方式"
            items={[
              { key: "database", label: "数据库连接" },
              { key: "mysql", label: "输入建表SQL(DDL)" },
            ]}
            selected={format()}
            onSelect={changeFormat}
          />
        )}
      </If>
      <If when={compact() && preview().length > 0}>
        {() => (
          <SegmentedTabs compact stretch label={caption("字典导入视图")}
            selected={showPreview() ? "preview" : "source"}
            items={[
              { key: "source", id: "dictionary-source-view", label: caption("来源") },
              { key: "preview", id: "dictionary-preview-view", label: caption("预览") + " (" + preview().length + ")" },
            ]}
            onSelect={(key) => showPreview.set(key === "preview")} />
        )}
      </If>
      <View
        style={{
          flex: 1,
          minHeight: 0,
          flexDirection: "row",
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            ...(!compact() && format() === "database" ? { width: 263 } : { flex: 1 }),
            display: compact() && showPreview() ? "none" : "flex",
            minWidth: 0,
            borderRightWidth: compact() ? 0 : 1,
            borderColor: colors().line,
          }}
        >
          <If when={format() === "database"}>
            {() => (
              <Scroll style={{ flex: 1, padding: 8 }}>
                <View style={{ gap: 10 }}>
                  <Label color={colors().muted}>数据库连接</Label>
                  <MenuChoice
                    bordered
                    customNames
                    label="选择 MySQL 会话连接"
                    value={databaseConnection()}
                    displayValue={
                      databaseConnection() ? undefined : "请选择数据库"
                    }
                    disabled={busy()}
                    style={{ height: 32 }}
                    emptyContent={<DatabaseEmptyMenu />}
                    options={
                      databaseConnections().length
                        ? [
                            { value: "", label: "请选择数据库" },
                            ...databaseConnections().map((entry) => ({
                              value: entry.id,
                              label: entry.name,
                            })),
                          ]
                        : []
                    }
                    change={(value) => void selectDatabaseConnection(value)}
                  />
                  <Label color={colors().muted}>数据库表</Label>
                  <Choice
                    bordered
                    customNames
                    label="选择要导入字段的数据库表"
                    value={databaseTable()}
                    disabled={tableDisabled()}
                    color={tableDisabled() ? colors().muted : undefined}
                    style={{
                      height: 32,
                      backgroundColor: tableDisabled()
                        ? colors().hover
                        : colors().bg,
                    }}
                    options={[
                      { value: "", label: "选择数据库表" },
                      ...databaseTables().map((name) => ({
                        value: name,
                        label: name,
                      })),
                    ]}
                    change={(value) => {
                      databaseTable.set(value);
                      schedule();
                    }}
                  />
                  <If
                    when={
                      databaseConnection() &&
                      !busy() &&
                      !databaseTables().length &&
                      !error()
                    }
                  >
                    {() => (
                      <Label color={colors().muted}>
                        当前数据库没有可导入的表。
                      </Label>
                    )}
                  </If>
                  <Label color={colors().muted}>命名方式</Label>
                  {namingChoice()}
                </View>
              </Scroll>
            )}
          </If>
          <If when={format() === "requests"}>
            {() => (
              <View style={{ flex: 1, minHeight: 0 }}>
                <View style={header()}>
                  <Label>选择接口</Label>
                  <Button
                    label="一键获取字段"
                    outline
                    disabled={!sourceRequestIds().length || busy()}
                    style={{ marginLeft: "auto", height: 26 }}
                    onPress={() => void refresh(invalidate())}
                  />
                </View>
                <View
                  style={{
                    flex: 1,
                    minHeight: 0,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    gap: 10,
                  }}
                >
                  <View style={{ ...row, gap: 6 }}>
                    <SearchField
                      style={{ flex: 1, minWidth: 0 }}
                      bind={(v) => (requestSearchField = v)}
                      label="搜索已保存接口"
                      placeholder="目录/接口"
                      value={requestQuery()}
                      change={requestQuery.set}
                    />
                    <ListFilters id="import-request-filters" state={filters} count={matchingRequests().length} />
                  </View>
                  <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
                    <Check
                      layout="cell"
                      label="全选搜索结果"
                      disabled={!matchingRequests().length}
                      checked={
                        matchingRequests().length > 0 &&
                        matchedSelectionCount() === matchingRequests().length
                      }
                      indeterminate={
                        matchedSelectionCount() > 0 &&
                        matchedSelectionCount() < matchingRequests().length
                      }
                      onChange={() => {
                        const visibleIds = matchingRequests().map(
                          (request) => request.id,
                        );
                        const selected = new Set(sourceRequestIds());
                        const clear = visibleIds.every((id) =>
                          selected.has(id),
                        );
                        for (const id of visibleIds) {
                          if (clear) selected.delete(id);
                          else selected.add(id);
                        }
                        sourceRequestIds.set([...selected]);
                        invalidate();
                      }}
                    />

                    <Label wrap color={colors().muted}>
                      {`已选择 ${sourceRequestIds().length} 项`}
                    </Label>
                  </View>
                  <If when={!matchingRequests().length}>
                    {() => (
                      <Label color={colors().muted}>没有匹配的已保存接口</Label>
                    )}
                  </If>
                  <Scroll style={{ flex: 1, minHeight: 0 }}>
                    <Each of={matchingRequests()} key={(request) => request.id}>
                      {(request) => (
                        <View
                          style={{
                            ...row,
                            gap: 12,
                            minHeight: 30,
                            paddingLeft: 20,
                          }}
                        >
                          <Check
                            layout="cell"
                            label={"选择接口 " + request().name}
                            checked={sourceRequestIds().includes(request().id)}
                            onChange={() => {
                              const id = request().id;
                              sourceRequestIds.set(
                                sourceRequestIds().includes(id)
                                  ? sourceRequestIds().filter(
                                      (item) => item !== id,
                                    )
                                  : [...sourceRequestIds(), id],
                              );
                              invalidate();
                            }}
                          />
                          <Label wrap style={{ flex: 1 }}>
                            {request().name}
                          </Label>
                        </View>
                      )}
                    </Each>
                  </Scroll>
                </View>
              </View>
            )}
          </If>
          <If when={format() !== "database" && format() !== "requests"}>
            {() => (
              <View style={{ flex: 1, minHeight: 0 }}>
                <View style={header()}>
                  <Label>
                    {format() === "json"
                      ? "输入JSON"
                      : format() === "mysql"
                        ? "输入建表SQL(DDL)"
                        : "输入Key-Value"}
                  </Label>
                  <If when={format() !== "mysql"}>
                    {() => (
                      <Button
                        icon="info"
                        title="输入说明"
                        tooltip={
                          format() === "json"
                            ? "支持参数名与说明组成的对象，或包含类型和默认值的字段定义。"
                            : "每行输入一个参数，用冒号分隔名称和说明。"
                        }
                      />
                    )}
                  </If>
                  <If when={format() === "json"}>
                    {() => (
                      <Button
                        label="格式化"
                        icon="format-json"
                        style={{ marginLeft: "auto", height: 26 }}
                        onPress={() => {
                          try {
                            source.set(JSON.stringify(jsonValue(), null, 2));
                            schedule();
                          } catch (e) {
                            error.set((e as Error).message);
                          }
                        }}
                      />
                    )}
                  </If>
                </View>
                <CodeField
                  lineNumbers
                  bind={(v) => (importField = v.node)}
                  label="字典来源"
                  value={source()}
                  change={(v) => {
                    source.set(v);
                    schedule();
                  }}
                  language={
                    format() === "mysql"
                      ? "sql"
                      : format() === "json"
                        ? "json"
                        : "text"
                  }
                  style={{
                    flex: 1,
                    minHeight: 0,
                    margin: 8,
                  }}
                />
                <If when={format() === "mysql"}>
                  {() => (
                    <Label
                      style={{ alignSelf: "center", marginBottom: 8 }}
                      color={colors().muted}
                    >
                      建表 SQL 暂时仅支持 MySQL
                    </Label>
                  )}
                </If>
                <View
                  style={{
                    ...row,
                    padding: 8,
                    gap: 12,
                    borderTopWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <Label>命名方式</Label>
                  {namingChoice()}
                </View>
              </View>
            )}
          </If>
        </View>
        <View style={{ flex: 1, minWidth: 0, display: compact() && !showPreview() ? "none" : "flex" }}>
          <If when={!compact() && !!error()}>
            {() => <Label wrap color={colors().red} style={{ margin: 12 }}>{error()}</Label>}
          </If>
          <If when={preview().length > 0}
            else={
              <View style={{ flex: 1 }}>
                <View style={header()}><Label>预览</Label></View>
                <EmptyState
                  icon="body-empty" iconSize={38}
                  title={busy() ? "加载中…" : hints[format()]}
                  titleColor={colors().muted} style={{ flex: 1 }}
                />
              </View>
            }>
            {() => <DictionaryFieldPreview entries={preview()} checked={checked()} change={checked.set} />}
          </If>
        </View>
      </View>
      <If when={compact() && !!error()}>
        {() => <Label wrap color={colors().red}>{error()}</Label>}
      </If>
    </ShareWindow>
  );
}

function DictionaryFieldPreview(p: {
  entries: RecordData[];
  checked: string[];
  change: (ids: string[]) => void;
}) {
  const duplicates = signal(false);
  const selected = computed(() => new Set(p.checked));
  const groups = computed(() => [
    p.entries.filter((v) => !v.duplicate),
    p.entries.filter((v) => v.duplicate),
  ]);
  const current = () => groups()[duplicates() ? 1 : 0];
  const count = (items: RecordData[]) =>
    items.reduce((n, v) => n + Number(selected().has(v.entry.id)), 0);
  const checkedCount = computed(() => count(current()));
  const tabs = computed(() =>
    groups().map((items, i) => ({
      key: i ? "duplicates" : "new",
      id: i ? "dictionary-import-duplicates" : "dictionary-import-new",
      label: caption(i ? "重复字段" : "新增字段") + " " + count(items) + "/" + items.length,
    })),
  );
  function toggle(items: RecordData[], checked: boolean) {
    const next = new Set(selected());
    for (const { entry } of items) {
      if (checked) next.add(entry.id);
      else next.delete(entry.id);
    }
    p.change([...next]);
  }
  const cols = [
    { key: "default", label: "默认值", width: 117 },
    { key: "note", label: "别名", width: 110 },
    { key: "description", label: "描述", width: 196 },
  ];
  const cell = (entry: RecordData, key: string) => {
    const value = entry[key];
    if (value === undefined) return "";
    return typeof value === "string" ? value : JSON.stringify(value);
  };
  return (
    <View style={{ flex: 1, minHeight: 0, padding: 8, gap: 8 }}>
      <SegmentedTabs
        label={caption("预览")}
        stretch
        compact
        items={tabs()}
        selected={duplicates() ? "duplicates" : "new"}
        onSelect={(key) => duplicates.set(key === "duplicates")}
      />
      <If
        when={current().length > 0}
        else={
          <EmptyState
            icon="body-empty"
            iconSize={38}
            title={caption(duplicates() ? "没有重复字段" : "没有新增字段，请查看重复字段")}
            titleColor={colors().muted}
            style={{ flex: 1 }}
          />
        }
      >
        {() => (
          <Scroll horizontal testID="dictionary-preview-table" style={{ flex: 1, minHeight: 0 }}>
            <View style={{ width: 646, minWidth: 646, flexShrink: 0, minHeight: 0 }}>
              <View
                style={{
                  ...row,
                  gap: 8,
                  paddingHorizontal: 4,
                  height: 36,
                  borderBottomWidth: 1,
                  borderColor: colors().line,
                }}
              >
                <Check
                  id="dictionary-preview-all"
                  label={caption("全选当前组")}
                  layout="cell"
                  checked={checkedCount() === current().length}
                  indeterminate={checkedCount() > 0 && checkedCount() < current().length}
                  onChange={() => toggle(current(), checkedCount() !== current().length)}
                />
                <Label bold style={{ width: 152 }}>
                  {caption("参数名")}
                </Label>
                <Each of={cols}>
                  {(col) => (
                    <Label bold style={{ width: col().width }}>
                      {caption(col().label)}
                    </Label>
                  )}
                </Each>
              </View>
              <Scroll style={{ flex: 1, minHeight: 0, width: 646 }} testID="dictionary-preview-fields">
                <Each of={current()} key={(v) => v.entry.id}>
                  {(v) => (
                    <View
                      style={{
                        ...row,
                        gap: 8,
                        minHeight: 44,
                        paddingHorizontal: 4,
                        paddingVertical: 6,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                        backgroundColor: selected().has(v().entry.id) ? colors().subtle : "transparent",
                      }}
                    >
                      <Check
                        layout="cell"
                        label={"导入 " + v().entry.key}
                        checked={selected().has(v().entry.id)}
                        onChange={(checked) => toggle([v()], checked)}
                      />
                      <View style={{ width: 152, gap: 2 }}>
                        <Label wrap>{v().entry.key}</Label>
                        <Label size={12} color={colors().muted}>
                          {v().entry.type +
                            (v().entry.required === true ? " · " + caption("必填") : "")}
                        </Label>
                      </View>
                      <Each of={cols}>
                        {(col) => (
                          <Label wrap style={{ width: col().width }}>
                            {cell(v().entry, col().key)}
                          </Label>
                        )}
                      </Each>
                    </View>
                  )}
                </Each>
              </Scroll>
            </View>
          </Scroll>
        )}
      </If>
    </View>
  );
}
