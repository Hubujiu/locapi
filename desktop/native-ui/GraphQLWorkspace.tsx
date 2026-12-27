import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Picker, Scroll, View, cleanup, computed, effect, signal, windowSize } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { CodeField, CodePreview } from "./CodeEditor";
import { DesignTabs } from "./DesignTabs";
import { DesignHeading } from "./DesignMetadata";
import {
  Button,
  Choice,
  DropdownItem,
  DropdownMenu,
  Field,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import type { RecordData, Workspace } from "./workspace";
import {
  defaultNamedQuery,
  graphQLResponseFormats,
  normalizeGraphQLNamedQueries,
  prepareGraphQLNamedQueryChange,
  readGraphQLNamedQueries,
  readGraphQLNamedResponse,
} from "../../src/shared/graphql-named-queries.js";
import {
  prepareGraphQLEdit,
  readGraphQLEditor,
} from "../../src/shared/graphql-editor.js";
import {
  LOCAL_SCHEMA_LIMIT,
  readCachedGraphQLSchema,
  readLocalGraphQLSchema,
} from "../../src/shared/graphql-schema-model.js";
import {
  buildGraphQLFieldQuery,
  pathKey,
  selectedLeaves,
} from "../../src/shared/graphql-field-selection.js";

export function NamedQueries(p: { w: Workspace; compact?: boolean; design?: boolean }) {
  const w = p.w,
    request = () => w.current()!,
    data = () => readGraphQLNamedQueries(request());
  const formQuery = signal(""),
    value = signal(""),
    form = signal(""),
    format = signal("JSON");
  const pendingName = () => w.designInputs()[w.selected()]?.["graphql-query-name"];
  const available = () =>
    !w.graphqlDrafts()[w.selected()] && !w.saving() && !w.running() &&
    !w.schemaInputs()[w.selected()] && !Object.keys(w.designInputs()[w.selected()] || {}).some(
      (name) => name.startsWith("graphql-") || name === "request-schema-field"
    );
  function rename(text: string) {
    const id = data()?.activeId;
    if (!id) return;
    try {
      const patch = prepareGraphQLNamedQueryChange(request(), { type: "rename", id, name: text });
      if (patch) w.edit(patch);
      w.pendingDesign(request().id, "graphql-query-name");
    } catch (error) {
      w.pendingDesign(request().id, "graphql-query-name", { text, error: (error as Error).message });
    }
  }
  function apply(action: RecordData) {
    if (!available()) throw Error("请先完成当前编辑或请求");
    const current = request(),
      previous = data()?.activeId;
    const patch = prepareGraphQLNamedQueryChange(current, action);
    if (patch) {
      if (previous !== patch.graphqlNamedQueries.activeId)
        w.clearResult(current.id);
      w.edit(patch);
    }
    formQuery.set("");
    form.set("");
  }
  function editResponse(id: string) {
    const example = readGraphQLNamedResponse(request(), id);
    format.set(example?.format || "JSON");
    value.set(example?.body || "");
    form.set("response");
  }
  async function remove(id: string) {
    const current = request();
    const answer = await confirmDialog.show({
      title: "删除查询",
      description: "删除此条查询？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "确定", role: "destructive" },
      ],
    });
    if (answer.action === "delete" && request() === current)
      apply({ type: "delete", id });
  }
  function queryMenu(id: () => string, title: () => string) {
    return (
      <DropdownMenu
        align="end"
        onOpen={() => form.set("")}
        trigger={
          <Button
            title={title()}
            icon="more"
            size={13}
            style={{ width: 24, paddingHorizontal: 0 }}
          />
        }
        popupStyle={{
          minWidth: 144,
        }}
      >
        <Each
          of={[
            [
              "重命名",
              () => {
                formQuery.set(id());
                value.set(data()?.items.find((i) => i.id === id())?.name || "");
                form.set("rename");
              },
            ],
            ...((data()?.items.length || 0) > 1
              ? [["删除", () => w.act(() => remove(id()))] as const]
              : []),
            [
              "编辑响应示例",
              () => {
                formQuery.set(id());
                editResponse(id());
              },
            ],
          ] as const}
          key={(action) => action[0]}
        >
          {(action) => (
            <DropdownItem
              accessibilityLabel={caption(action()[0])}
              onSelect={() => action()[1]()}
              style={{ padding: 6, borderRadius: cornerRadius }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{ backgroundColor: colors().soft }}
            >
              <Label>{caption(action()[0])}</Label>
            </DropdownItem>
          )}
        </Each>
      </DropdownMenu>
    );
  }
  const compact = () => p.compact ?? windowSize().width < 790;
  const addQuery = () =>
    w.act(() =>
      apply({
        type: "add",
        id: crypto.randomUUID(),
        name: defaultNamedQuery(data()!.items),
      }),
    );
  if (p.design) return (
    <If when={data()}>
      {() => (
        <View style={{ gap: 8 }}>
          <DesignHeading label="Query" icon="design-params" />
          <View style={{ ...row, gap: 6 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <DesignTabs id="graphql-design-query" label="GraphQL 查询列表"
                tabs={(data()?.items || []).map(({ id, name }) => [id, name])}
                value={data()?.activeId || ""}
                change={(id) => w.act(() => apply({ type: "select", id }))} />
            </View>
            <Button id="graphql-add-query" icon="add" label={caption("新增")}
              disabled={!available()} onPress={addQuery} />
          </View>
          <View style={{ ...row, gap: 6 }}>
            <Field id="graphql-query-name" label={caption("查询名称")}
              value={pendingName()?.text ?? data()?.items.find((i) => i.id === data()?.activeId)?.name ?? ""}
              change={rename} style={{ flex: 1 }} />
            <If when={(data()?.items.length ?? 0) > 1}>
              {() => <Button id="graphql-delete-query" title={caption("删除查询")} icon="delete"
                disabled={!available()} onPress={() => w.act(() => remove(data()!.activeId))} />}
            </If>
          </View>
          <If when={pendingName()}>
            {() => <View style={row}>
              <Label wrap color={colors().red} style={{ flex: 1 }}>{pendingName()?.error}</Label>
              <Button label="撤回" onPress={() => w.pendingDesign(request().id, "graphql-query-name")} />
            </View>}
          </If>
        </View>
      )}
    </If>
  );
  return (
    <If when={data()}>
      {() => (
        <View
          style={{
            width: compact() ? undefined : 188,
            maxHeight: compact() ? 135 : undefined,
            padding: 8,
            gap: 5,
            backgroundColor: colors().panel,
            borderWidth: 1,
            borderColor: colors().line,
          }}
        >
          <If
            when={compact()}
            else={
              <Scroll style={{ flex: 1, minHeight: 30 }}>
                <Each of={data()?.items || []} key={(i) => i.id}>
                  {(i) => (
                    <View
                      style={{
                        ...row,
                        backgroundColor:
                          i().id === data()?.activeId
                            ? colors().hover
                            : "transparent",
                        borderRadius: cornerRadius,
                      }}
                    >
                      <Button
                        label={i().name}
                        selected={i().id === data()?.activeId}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          justifyContent: "flex-start",
                          backgroundColor: "transparent",
                        }}
                        disabled={!available()}
                        onPress={() =>
                          w.act(() => apply({ type: "select", id: i().id }))
                        }
                      />
                      {queryMenu(() => i().id, () => "查询操作 " + i().name)}
                    </View>
                  )}
                </Each>
              </Scroll>
            }
          >
            {() => (
              <View style={row}>
                <Choice
                  customNames label={caption("GraphQL 查询列表")}
                  value={data()?.activeId || ""}
                  options={(data()?.items || []).map((i) => ({
                    value: i.id,
                    label: i.name,
                  }))}
                  change={(id) => w.act(() => apply({ type: "select", id }))}
                  style={{ flex: 1 }}
                />
                <Button
                  title={caption("＋ 新建查询")}
                  icon="add"
                  disabled={!available()}
                  onPress={addQuery}
                />
                {queryMenu(() => data()!.activeId, () => caption("查询操作"))}
              </View>
            )}
          </If>
          <If when={form()}>
            {() => (
              <View style={{ gap: 4 }}>
                <If when={form() === "response"}>
                  {() => (
                    <Choice
                      label={caption("示例格式")}
                      value={format()}
                      options={graphQLResponseFormats.map((value) => ({ value, label: value }))}
                      change={format.set}
                    />
                  )}
                </If>
                <If
                  when={form() === "response"}
                  else={<Field label="查询名称" value={value()} change={value.set} style={{ height: 30 }} />}
                >
                  {() => (
                    <CodeField
                      label="响应示例正文"
                      language={format() === "Binary" ? "text" : format().toLowerCase()}
                      value={value()}
                      change={value.set}
                      style={{ height: 55 }}
                    />
                  )}
                </If>
                <View style={row}>
                  <Button
                    label={caption("取消")}
                    onPress={() => {
                      formQuery.set("");
                      form.set("");
                    }}
                  />
                  <Button
                    label="应用"
                    primary
                    onPress={() =>
                      w.act(() => {
                        const id = formQuery();
                        const old = readGraphQLNamedResponse(request(), id);
                        apply(
                          form() === "rename"
                            ? { type: "rename", id, name: value() }
                            : {
                                type: "response",
                                id,
                                response: {
                                  ...old,
                                  format: format(),
                                  body: value(),
                                },
                              },
                        );
                      })
                    }
                  />
                </View>
              </View>
            )}
          </If>
          <If when={!compact()}>
            {() => (
              <Button
                label={caption("＋ 新建查询")}
                outline
                disabled={!available()}
                style={{
                  height: 26,
                  borderStyle: "dashed",
                  borderColor: colors().blue,
                }}
                onPress={addQuery}
              />
            )}
          </If>
        </View>
      )}
    </If>
  );
}

type Schema = {
  roots: readonly { name: string; role: string }[];
  types: readonly { name: string; kind: string }[];
  fields?: Map<string, RecordData[]>;
};

export function GraphQLDesignPreview(p: { w: Workspace }) {
  const request = () => p.w.current();
  const editor = computed<{
    query?: string;
    variablesSource?: string;
    operationName?: string;
  } | null>(() => readGraphQLEditor(request()));
  const queries = computed(() => {
    const current = request();
    const names = readGraphQLNamedQueries(current);
    if (!names || !current) return [];
    const stored = normalizeGraphQLNamedQueries(current);
    return names.items.map(({ id, name }) => {
      const active = names.activeId === id;
      const item = stored?.items.find((row) => row.id === id);
      const fields: RecordData | null = active ? editor() : readGraphQLEditor({ ...current, body: item?.body });
      const response = item?.response;
      const sections = [
        { title: "Query", language: "graphql", text: fields?.query },
        { title: "Variables", language: "json", text: fields?.variablesSource },
        { title: "Operation Name", language: "text", text: fields?.operationName },
        { title: caption("响应") + " · " + response?.format, language: response?.format === "Binary" ? "text" : response?.format?.toLowerCase(), text: response?.body },
        { title: caption("响应数据结构"), language: "json", text: response?.schema ? JSON.stringify(response.schema, null, 2) : "" },
      ].filter(({ text }) => text?.trim());
      return { id, name, active, sections };
    });
  });
  const schema = computed<Schema | null>(() => {
    const current = request();
    if (!current || !editor()) return null;
    const local = p.w.localGraphQLSchemas.get(current.id);
    if (local) return local;
    try {
      return current.graphqlSchemaCache
        ? readCachedGraphQLSchema(current.graphqlSchemaCache)
        : null;
    } catch {
      return null;
    }
  });
  const previewCard = () => ({
    gap: 5,
    padding: 10,
    borderRadius: cornerRadius,
    backgroundColor: colors().panel,
  });
  return (
    <>
      <Each of={queries()} key={(item) => item.id}>
        {(item) => (
          <View testID={item().active ? "graphql-design-query" : "graphql-preview-" + item().id} style={previewCard()}>
            <Label bold>{item().name}</Label>
            <Each of={item().sections}>
              {(section) => (
                <View style={{ gap: 3 }}>
                  <Label size={12} color={colors().secondary}>{section().title}</Label>
                  <CodePreview label={section().title} language={section().language} value={section().text ?? ""} />
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
      <If when={schema()}>
        {() => (
          <View testID="graphql-design-schema" style={previewCard()}>
            <Label bold>GraphQL Schema</Label>
            <Each of={schema()?.roots ?? []}>
              {(root) => {
                const fields = () => schema()?.fields?.get(root().name) ?? [];
                return (
                  <View style={{ gap: 3 }}>
                    <Label size={12} color={colors().secondary}>
                      {root().name}
                    </Label>
                    <Each of={fields().slice(0, 5)}>
                      {(field) => (
                        <Label wrap size={12}>
                          {field().name} · {field().type.label}
                        </Label>
                      )}
                    </Each>
                    <If when={fields().length > 5}>
                      {() => (
                        <Label size={12} color={colors().muted}>
                          {caption("共 {count} 个字段").replace(
                            "{count}",
                            String(fields().length),
                          )}
                        </Label>
                      )}
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
        )}
      </If>
    </>
  );
}

export function SchemaDirectory(p: { w: Workspace }) {
  const w = p.w,
    current = () => w.current()!;
  const local = signal<Schema | null>(
      w.localGraphQLSchemas.get(w.selected()) || null,
    ),
    cached = signal<Schema | null>(null),
    running = signal(false),
    picking = signal(false),
    filter = signal(""),
    limit = signal(45);
  const showRoot = signal(""),
    leaves = signal(new Map<string, string[]>()),
    message = signal<{ text: string; tone?: "success" | "error" }>(),
    fileError = signal("");
  const noticeColor = (tone: "success" | "error" | undefined) =>
    tone === "error" ? colors().red : tone === "success" ? colors().green : colors().muted;
  const schema = () => local() || cached();
  let controller: AbortController | undefined,
    active = true,
    previousCache: unknown,
    previousNamed: string | undefined,
    searchInput: { focus: () => void } | undefined;
  cleanup(() => {
    active = false;
    controller?.abort();
  });
  effect(() => {
    const cache = current().graphqlSchemaCache;
    if (cache === previousCache) return;
    previousCache = cache;
    try {
      cached.set(cache ? readCachedGraphQLSchema(cache) : null);
    } catch (e) {
      cached.set(null);
      message.set({ text: (e as Error).message, tone: "error" });
    }
  });
  effect(() => {
    const id = current().graphqlNamedQueries?.activeId || "default";
    if (previousNamed !== id) {
      previousNamed = id;
      leaves.set(new Map());
    }
  });
  function install(info: Schema) {
    filter.set("");
    limit.set(45);
    showRoot.set(info.roots[0]?.name || "");
    leaves.set(new Map());
  }
  async function fetchSchema() {
    if (
      running() ||
      picking() ||
      w.running() ||
      w.saving() ||
      w.graphqlDrafts()[w.selected()]
    )
      return;
    const request = current(),
      env = w.environment(),
      abort = new AbortController();
    controller = abort;
    running.set(true);
    message.set(undefined);
    try {
      const result = await w.api(
        w.projectPath() + "/graphql-schema",
        "POST",
        { request, environmentId: env },
        abort.signal,
      );
      if (
        abort.signal.aborted ||
        !active ||
        current() !== request ||
        w.environment() !== env
      )
        return;
      const next = readCachedGraphQLSchema(result.cache);
      w.localGraphQLSchemas.delete(request.id);
      local.set(null);
      fileError.set("");
      install(next);
      w.edit({ graphqlSchemaCache: result.cache });
      message.set({ text: "已更新 GraphQL Schema", tone: "success" });
    } catch (e) {
      if (active)
        message.set(
          abort.signal.aborted
            ? { text: "已取消获取 Schema" }
            : { text: (e as Error).message, tone: "error" },
        );
    } finally {
      if (active && controller === abort) {
        running.set(false);
        controller = undefined;
      }
    }
  }
  async function pick() {
    if (picking()) return;
    const request = current();
    picking.set(true);
    try {
      const [item] = await Picker.pickFiles({
        multiple: false,
        maxSize: LOCAL_SCHEMA_LIMIT,
      });
      if (!active || current() !== request || !item) return;
      if (!item.file || item.status === "tooLarge")
        throw Error("请选择不超过 2 MiB 的 Schema JSON 文件");
      const summary = readLocalGraphQLSchema(
        new Uint8Array(await item.file.arrayBuffer()),
      );
      if (active && current() === request) {
        w.localGraphQLSchemas.set(request.id, summary);
        local.set(summary);
        install(summary);
        fileError.set("");
        message.set({ text: "已载入本地类型目录", tone: "success" });
      }
    } catch (error) {
      if (active && current() === request)
        fileError.set(error instanceof Error ? error.message : String(error));
    } finally {
      if (active) picking.set(false);
    }
  }
  function toggle(field: RecordData) {
    const fields = schema()?.fields;
    if (!fields) return;
    const paths = selectedLeaves(fields, field, [rootName(), field.name]),
      next = new Map(leaves());
    const remove = paths.every((path: string[]) => next.has(pathKey(path)));
    for (const path of paths) {
      if (remove) next.delete(pathKey(path));
      else next.set(pathKey(path), path);
    }
    if (next.size > 500) throw Error("请选择不超过 500 个 GraphQL 字段");
    leaves.set(next);
  }
  const rootName = () => showRoot() || schema()?.roots[0]?.name || "";
  const keyword = () => filter().trim().toLowerCase();
  const matches = (name: string, type: string) =>
    `${name} ${type}`.toLowerCase().includes(keyword());
  const visibleTypes = () =>
    schema()?.types.filter((type) => matches(type.name, type.kind)) || [];
  const visibleFields = () =>
    schema()?.fields?.get(rootName())?.filter((field) =>
      matches(field.name, field.type.label),
    ) || [];
  const fieldSelected = (name: string) =>
    [...leaves().values()].some(
      ([root, field]) => root === rootName() && field === name,
    );
  function updateFilter(value: string) {
    filter.set(value);
    limit.set(45);
  }
  return (
    <Scroll
      style={{
        flex: 1,
        minWidth: 0,
        borderWidth: 1,
        borderColor: colors().line,
        padding: 7,
      }}
    >
      <View style={{ gap: 6 }}>
        <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
          <Label bold style={{ flex: 1 }}>
            GraphQL Schema
          </Label>
          <Button
            label={caption(running() ? "取消" : "刷新")}
            disabled={picking() || (!running() && !current().url)}
            onPress={() =>
              running() ? controller?.abort() : w.act(fetchSchema)
            }
          />
          <If when={schema()}>
            {() => (
              <Button
                label={caption("清除")}
                disabled={picking()}
                onPress={() => {
                  w.localGraphQLSchemas.delete(w.selected());
                  local.set(null);
                  if (current().graphqlSchemaCache)
                    w.edit({ graphqlSchemaCache: undefined });
                  filter.set("");
                  leaves.set(new Map());
                  message.set(undefined);
                  fileError.set("");
                }}
              />
            )}
          </If>
        </View>
        <If when={message()}>
          {(notice) => (
            <View
              role={notice().tone === "error" ? "alert" : undefined}
              accessibilityLiveRegion="polite"
              style={{
                borderRadius: cornerRadius,
                backgroundColor: colors().panel,
                paddingHorizontal: 8,
                paddingVertical: 5,
              }}
            >
              <Label size={12} wrap color={noticeColor(notice().tone)}>
                {caption(notice().text)}
              </Label>
            </View>
          )}
        </If>
        <If
          when={schema()}
          else={<View style={{ alignItems: "center", paddingVertical: 28, gap: 6 }}>
            <Label color={colors().muted}>{caption("暂无数据")}</Label>
            <Button id="graphql-get-schema" label={caption("获取 Schema")} outline
              disabled={running() || picking() || !current().url} onPress={() => w.act(fetchSchema)} />
          </View>}
        >
          {() => (
            <View style={{ gap: 7 }}>
              <View style={{ ...row, gap: 4 }}>
                <Field
                  id="graphql-schema-filter"
                  label={caption("筛选 Schema")}
                  placeholder={caption("名称或类别")}
                  value={filter()}
                  change={updateFilter}
                  bind={(input) => (searchInput = input)}
                  style={{ flex: 1 }}
                />
                <If when={filter()}>
                  {() => (
                    <Button
                      id="graphql-schema-clear-filter"
                      title={caption("清除筛选")}
                      icon="close"
                      onPress={() => {
                        updateFilter("");
                        searchInput?.focus();
                      }}
                    />
                  )}
                </If>
              </View>
              <If
                when={keyword() && !visibleFields().length && !visibleTypes().length}
              >
                {() => (
                  <View
                    style={{
                      padding: 9,
                      borderRadius: cornerRadius,
                      backgroundColor: colors().panel,
                    }}
                  >
                    <Label wrap color={colors().muted} size={12}>
                      {caption("未找到匹配的字段或类型")}
                    </Label>
                  </View>
                )}
              </If>
              <If when={schema()?.fields}>
                {() => (
                  <View style={{ gap: 4 }}>
                    <Choice
                      customNames label={caption("操作根类型")}
                      value={rootName()}
                      options={schema()!.roots.map((r) => ({
                        value: r.name,
                        label: r.role + " · " + r.name,
                      }))}
                      change={showRoot.set}
                    />
                    <Each
                      of={visibleFields().slice(0, limit())}
                      key={(f) => f.name}
                    >
                      {(f) => (
                        <Button
                          label={f().name + " · " + f().type.label}
                          tooltip={f().name + ": " + f().type.label}
                          pressed={fieldSelected(f().name)}
                          selected={fieldSelected(f().name)}
                          style={{ justifyContent: "flex-start", height: 28 }}
                          hoverStyle={{
                            backgroundColor: fieldSelected(f().name)
                              ? colors().soft
                              : colors().hover,
                          }}
                          onPress={() => w.act(() => toggle(f()))}
                        />
                      )}
                    </Each>
                    <Button
                      label={caption("应用所选字段")}
                      primary={!!leaves().size}
                      outline={!leaves().size}
                      disabled={
                        !leaves().size ||
                        Boolean(w.graphqlDrafts()[w.selected()])
                      }
                      onPress={() =>
                        w.act(() => {
                          const request = current(),
                            fields: RecordData =
                              readGraphQLEditor(request) || {},
                            query = buildGraphQLFieldQuery(
                              schema(),
                              {
                                leaves: leaves(),
                                arguments: new Map(),
                                root: rootName(),
                              },
                              fields.query || "",
                            );
                          w.edit({
                            body: prepareGraphQLEdit(request, { query }),
                          });
                        })
                      }
                    />
                  </View>
                )}
              </If>
              <If when={visibleTypes().length > 0}>
                {() => (
                  <View style={{ gap: 3, paddingVertical: 4 }}>
                    <Label bold color={colors().secondary} size={11}>
                      {caption("Schema 类型")}
                    </Label>
                    <Each of={visibleTypes().slice(0, limit())} key={(t) => t.name}>
                      {(t) => (
                        <Label wrap color={colors().muted} size={12}>
                          {t().name} · {t().kind}
                        </Label>
                      )}
                    </Each>
                  </View>
                )}
              </If>
              <If
                when={
                  visibleTypes().length > limit() || visibleFields().length > limit()
                }
              >
                {() => (
                  <Button
                    label={caption("显示更多")}
                    onPress={() => limit.set(limit() + 45)}
                  />
                )}
              </If>
            </View>
          )}
        </If>
        <If when={fileError()}>
          {(error) => (
            <View
              role="alert"
              accessibilityLiveRegion="polite"
              style={{
                borderRadius: cornerRadius,
                backgroundColor: colors().panel,
                paddingHorizontal: 8,
                paddingVertical: 5,
              }}
            >
              <Label size={12} wrap color={colors().red}>
                {caption(error())}
              </Label>
            </View>
          )}
        </If>
        <Button
          label={caption("打开本地 Schema JSON")}
          outline
          disabled={running() || picking()}
          onPress={() => w.act(pick)}
        />
      </View>
    </Scroll>
  );
}
