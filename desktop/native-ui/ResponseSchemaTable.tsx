import { CodeField } from "./CodeEditor";
import {
  cleanup,
  computed,
  createAnimatedValue,
  Scroll,
  signal,
  View,
  windowSize,
  type Bounds,
  type JSX,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { schemaKind } from "../../src/shared/design-response-model.js";
import { orderedModelItems } from "../../src/shared/model-folders.js";
import {
  addSchemaBranch,
  addSchemaProperty,
  componentSchemaReference,
  editSchemaNode,
  moveSchemaProperty,
  removeSchemaBranch,
  removeSchemaProperty,
  replaceSchemaNode,
  schemaRows,
} from "../../src/shared/schema-edit-model.js";
import {
  Button,
  Choice,
  DragHandle,
  DropdownItem,
  DropdownMenu,
  DropdownPopover,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { MockHoverAction, mockChoices } from "./MockConditions";
import {
  MockFieldSettings,
  MockValueMenu,
  changeMockFieldType,
  isNullable,
  mockFieldTypes,
  modelType,
  setNullable,
} from "./MockSchemaField";
import { readResponseSchema } from "./mock-response-tools";
import type { RecordData } from "./workspace";

type Path = (string | number)[];
type SchemaRow = {
  path: Path;
  depth: number;
  name: string;
  schema: any;
  required: boolean;
};
export type SchemaFieldDraft = {
  anchor: string;
  parent: Path;
  after?: string;
  name: string;
  kind: string;
};

const key = (entry: SchemaRow) => JSON.stringify(entry.path);
const compositions = ["allOf", "anyOf", "oneOf"];
const fieldTypes = mockChoices(mockFieldTypes.map((item) => [item, item]));

const markerBaseStyle = () => ({
  ...row,
  justifyContent: "center" as const,
  width: 22,
  height: 22,
  borderRadius: 4,
  borderWidth: 1,
  borderColor: colors().line,
  paddingHorizontal: 0,
  backgroundColor: colors().surface,
});

const textCell = (fontSize: number, ink?: string) => ({
  flex: 1,
  minWidth: 0,
  height: 28,
  fontSize,
  color: ink || colors().text,
  borderWidth: 1,
  borderColor: "transparent",
  borderRadius: 4,
  paddingHorizontal: 4,
  backgroundColor: "transparent",
});

const typeLabel = (value: RecordData | boolean) =>
  typeof value === "object" && value ? modelType(value) : schemaKind(value);

function TypeBadge(p: {
  value: RecordData | boolean;
  compact: boolean;
  interactive?: boolean;
}) {
  const palette = () => {
    const type = typeof p.value === "object" ? modelType(p.value) : undefined;
    if (type === "string")
      return { ink: colors().green, background: colors().greenSoft };
    if (type === "integer" || type === "number")
      return { ink: colors().amberInk, background: colors().amberSoft };
    if (
      type === "object" ||
      type === "array" ||
      type === "boolean" ||
      type === "$ref"
    )
      return { ink: colors().blue, background: colors().soft };
    return { ink: colors().secondary, background: colors().panel };
  };
  return (
    <View
      style={{
        borderRadius: 11,
        paddingHorizontal: p.compact ? 5 : 9,
        height: 22,
        justifyContent: "center",
        maxWidth: "100%",
        backgroundColor: palette().background,
        transitionProperty: reduceAppMotion() ? "none" : "opacity",
        transitionDuration: 120,
      }}
      hoverStyle={p.interactive ? { opacity: 0.85 } : undefined}
      tooltip={
        p.interactive ? undefined : <TooltipBubble text={typeLabel(p.value)} />
      }
    >
      <Label size={11} color={palette().ink} style={{ fontWeight: "500" }}>
        {typeLabel(p.value)}
      </Label>
    </View>
  );
}

function Marker(p: {
  id?: string;
  title: string;
  active?: boolean;
  action?: () => void;
  children: JSX.Element;
}) {
  const borderColor = () => (p.active ? colors().amberBorder : colors().line);
  const fill = () => (p.active ? colors().amberSoft : colors().surface);
  return (
    <If
      when={p.action}
      else={
        <View
          tooltip={<TooltipBubble text={caption(p.title)} />}
          style={{
            ...markerBaseStyle(),
            borderColor: borderColor(),
            backgroundColor: fill(),
          }}
        >
          {p.children}
        </View>
      }
    >
      {() => (
        <Button
          id={p.id}
          title={caption(p.title)}
          tooltip={caption(p.title)}
          pressed={p.active}
          style={{
            ...markerBaseStyle(),
            borderColor: borderColor(),
            backgroundColor: fill(),
          }}
          hoverStyle={{
            backgroundColor: p.active ? colors().amberHover : colors().subtle,
            borderColor: p.active ? colors().amberEdge : colors().edge,
          }}
          onPress={() => p.action!()}
        >
          {p.children}
        </Button>
      )}
    </If>
  );
}

function CellText(p: {
  title: string;
  value: string;
  placeholder?: string;
  size?: number;
  ink?: string;
  change?: (value: string) => void;
}) {
  const active = signal(false);
  const draft = signal("");
  const fontSize = p.size ?? 12;
  function commit() {
    if (!active()) return;
    active.set(false);
    if (draft() !== p.value) p.change?.(draft());
  }
  return (
    <If
      when={p.change}
      else={
        <View
          tooltip={
            p.value ? (
              <TooltipBubble text={p.value} wrap maxWidth={320} />
            ) : undefined
          }
          style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}
        >
          <Label
            size={fontSize}
            color={p.value ? p.ink || colors().secondary : colors().muted}
          >
            {p.value || p.placeholder}
          </Label>
        </View>
      }
    >
      {() => (
        <Field
          label={caption(p.title)}
          placeholder={p.placeholder}
          value={active() ? draft() : p.value}
          change={draft.set}
          focus={() => {
            draft.set(p.value);
            active.set(true);
          }}
          blur={commit}
          submit={commit}
          cancel={() => active.set(false)}
          style={textCell(fontSize, p.ink)}
        />
      )}
    </If>
  );
}

function TypePicker(p: {
  entry: SchemaRow;
  models: RecordData[];
  folders: RecordData[];
  compact: boolean;
  change: (node: any) => void;
}) {
  const open = signal(false), references = signal(false);
  const tab = signal("basic"), search = signal(""), source = signal("");
  const error = signal(""), collapsed = signal<string[]>([]);
  const types = ["string", "number", "integer", ...mockFieldTypes.filter(
    (type) => !["string", "number", "integer"].includes(type),
  )];
  const rowStyle = { height: 27, justifyContent: "flex-start" as const };
  const close = () => {
    open.set(false);
    references.set(false);
  };
  function select(node: any) {
    p.change(node);
    close();
  }
  function showReferences() {
    tab.set("basic");
    search.set("");
    error.set("");
    source.set(JSON.stringify(p.entry.schema, null, 2));
    references.set(true);
  }
  const matchingModels = computed(() => {
    const query = search().trim().toLowerCase();
    return p.models.filter((model) =>
      String(model.name || model.id).toLowerCase().includes(query),
    );
  });
  const visibleFolders = computed(() => {
    const visible = new Set<string>();
    const parents = new Map(p.folders.map((folder) => [folder.id, folder.parentId]));
    for (const model of matchingModels()) {
      for (let id = model.folderId; id && !visible.has(id); id = parents.get(id)) visible.add(id);
    }
    return visible;
  });
  const folders = (parent: string): RecordData[] => orderedModelItems(
    p.folders.filter((folder) => (folder.parentId || "") === parent &&
      (!search().trim() || visibleFolders().has(folder.id))),
    (folder: RecordData) => folder.sort,
  );
  const models = (parent: string): RecordData[] => orderedModelItems(
    matchingModels().filter((model) => (model.folderId || "") === parent ||
      (!parent && !p.folders.some((folder) => folder.id === model.folderId))),
    (model: RecordData) => model.sort,
  );
  function ModelRows(props: { parent: string; depth: number }) {
    const indent = () => 12 + Math.min(props.depth, 8) * 16;
    return (
      <View style={{ gap: 2 }}>
        <Each of={folders(props.parent)} key={(folder) => folder.id}>
          {(folder) => {
            const expanded = () => !!search().trim() || !collapsed().includes(folder().id);
            return (
              <View style={{ gap: 2 }}>
                <Button
                  id={"schema-reference-folder-" + folder().id}
                  label={folder().name}
                  icon={expanded() ? "folder-open" : "folder"}
                  size={13}
                  expanded={expanded()}
                  style={{ ...rowStyle, paddingLeft: indent() }}
                  onPress={() => collapsed.set(expanded()
                    ? [...collapsed(), folder().id]
                    : collapsed().filter((id) => id !== folder().id))}
                />
                <If when={expanded()}>{() => <ModelRows parent={folder().id} depth={props.depth + 1} />}</If>
              </View>
            );
          }}
        </Each>
        <Each of={models(props.parent)} key={(model) => model.id}>
          {(model) => (
            <Button
              id={"schema-reference-model-" + model().id}
              title={model().name || model().id}
              style={{ ...rowStyle, paddingLeft: indent() }}
              selected={p.entry.schema?.$ref === componentSchemaReference(model().id)}
              onPress={() => select({ $ref: componentSchemaReference(model().id) })}
            >
              <Glyph name="dictionary" size={13} color={colors().green} />
              <Label size={13}>{model().name || model().id}</Label>
            </Button>
          )}
        </Each>
      </View>
    );
  }
  return (
    <DropdownPopover
      open={open()}
      onOpenChange={(e) => (e.open ? open.set(true) : close())}
      popupStyle={{ width: references() ? Math.min(400, windowSize().width - 24) : 112, padding: references() ? 12 : 6 }}
      align="start"
      trigger={
        <View
          testID={"mock-field-type-" + key(p.entry)}
          focusable
          role="button"
          accessibilityLabel={caption("字段类型") + " " + p.entry.name}
          accessibilityDescription={typeLabel(p.entry.schema)}
          accessibilityState={{ expanded: open(), hasPopup: true }}
          tooltip={open() ? undefined : <TooltipBubble text={typeLabel(p.entry.schema)} />}
          style={{ cursor: "pointer", alignItems: "flex-start", minWidth: 0, maxWidth: "100%", borderRadius: 11 }}
          focusVisibleStyle={{ outlineWidth: 2, outlineOffset: 1, outlineColor: colors().blue }}
        >
          <TypeBadge value={p.entry.schema} compact={p.compact} interactive />
        </View>
      }
    >
      <If when={references()} else={
        <Scroll style={{ maxHeight: 316 }}>
          <View style={{ gap: 1 }}>
            <Button id="schema-reference-type" label={caption("引用模型")} size={12} style={rowStyle} onPress={showReferences} />
            <Each of={types}>
              {(type) => (
                <Button label={type()} size={12} selected={modelType(p.entry.schema) === type()}
                  style={rowStyle} onPress={() => select(changeMockFieldType(p.entry.schema, type()))} />
              )}
            </Each>
          </View>
        </Scroll>
      }>
        {() => (
          <View testID="schema-reference-panel" style={{ height: Math.min(485, windowSize().height - 85), gap: 8 }}>
            <View role="tablist" accessibilityLabel={caption("引用模型")} style={{ ...row, gap: 4, padding: 2, borderRadius: 4, backgroundColor: colors().subtle }}>
              <Button id="schema-reference-basic" label={caption("基础设置")} role="tab" selected={tab() === "basic"}
                style={{ flex: 1, height: 28 }} onPress={() => tab.set("basic")} />
              <Button id="schema-reference-source-tab" label={caption("编辑源码")} role="tab" selected={tab() === "source"}
                style={{ flex: 1, height: 28 }} onPress={() => tab.set("source")} />
            </View>
            <If when={tab() === "basic"} else={
              <>
                <CodeField id="schema-reference-source" label={caption("编辑源码")} value={source()} change={source.set} language="json"
                  style={{ flex: 1, }} />
                <If when={!!error()}>{() => <Label size={12} wrap color={colors().red}>{error()}</Label>}</If>
                <Button label={caption("应用")} primary style={{ alignSelf: "flex-end" }} onPress={() => {
                  try { select(readResponseSchema(source())); }
                  catch (failure) { error.set((failure as Error).message); }
                }} />
              </>
            }>
              {() => (
                <>
                  <Choice label={caption("字段类型")} value="$ref"
                    options={[{ value: "$ref", label: caption("引用模型") }, ...types.map((value) => ({ value, label: value }))]}
                    style={{ height: 30, borderWidth: 1, borderColor: colors().line }}
                    change={(type) => { if (type !== "$ref") select(changeMockFieldType(p.entry.schema, type)); }} />
                  <Field id="schema-reference-search" label={caption("搜索名称")} placeholder={caption("搜索名称")}
                    value={search()} change={search.set} style={{ height: 30 }} />
                  <Scroll style={{ flex: 1, minHeight: 0 }}>
                    <ModelRows parent="" depth={0} />
                    <If when={!matchingModels().length}>{() => (
                      <Label size={12} wrap color={colors().muted} style={{ padding: 8 }}>
                        {caption(search().trim() ? "暂无匹配模型" : "项目中暂无数据模型")}
                      </Label>
                    )}</If>
                  </Scroll>
                </>
              )}
            </If>
          </View>
        )}
      </If>
    </DropdownPopover>
  );
}

export function ResponseSchemaTable(p: {
  id?: string;
  schema: any;
  inline?: boolean;
  designResponse?: boolean;
  emptyLabel?: string;
  models?: RecordData[];
  modelFolders?: RecordData[];
  functions?: RecordData[];
  change?: (schema: any) => void;
  error?: (message: string) => void;
  initialField?: SchemaFieldDraft;
  pendingChanged?: (pending: SchemaFieldDraft | undefined) => void;
}) {
  const folded = signal<Record<string, boolean>>({});
  const width = signal(560);
  const pending = signal(p.initialField);
  const dragging = signal("");
  const bounds = new Map<string, Bounds>();
  let scroll = 0;
  const tight = () => width() < 440;
  const rows = computed((): SchemaRow[] => {
    if (p.schema === undefined) return [];
    try {
      return schemaRows(p.schema);
    } catch {
      return [];
    }
  });
  const parents = computed(() => {
    const found = new Set<string>();
    for (const entry of rows())
      for (let i = 0; i < entry.path.length; i++)
        found.add(JSON.stringify(entry.path.slice(0, i)));
    return found;
  });
  const collapsed = (id: string) => folded()[id] ?? id !== "[]";
  const expand = (path: Path) =>
    folded.set({ ...folded(), [JSON.stringify(path)]: false });
  const visible = () => {
    const branches = new Set(rows().map(key));
    return rows().filter(
      (entry) =>
        !entry.path.some((_, i) => {
          const parent = JSON.stringify(entry.path.slice(0, i));
          return branches.has(parent) && collapsed(parent);
        }),
    );
  };
  const nameWidth = () =>
    Math.min(280, Math.floor(width() * (tight() ? 0.34 : p.designResponse ? 0.295 : 0.36)));

  function mutate(action: () => any, adding = false) {
    if (!p.change) return false;
    try {
      if (!adding && pending()) throw Error("请先确认或取消正在添加的字段");
      p.change(action());
      p.error?.("");
      return true;
    } catch (e) {
      p.error?.((e as Error).message);
      return false;
    }
  }
  function setPending(draft?: SchemaFieldDraft) {
    pending.set(draft);
    p.pendingChanged?.(draft);
  }
  function add(entry: SchemaRow, adjacent: boolean) {
    if (pending()) {
      p.error?.("请先确认或取消正在添加的字段");
      return;
    }
    const parent = adjacent ? entry.path.slice(0, -2) : entry.path;
    if (!adjacent) expand(parent);
    const branch = key(entry);
    const descendants =
      adjacent && !collapsed(branch)
        ? visible().filter(
            (child) =>
              child.path.length > entry.path.length &&
              entry.path.every((part, i) => child.path[i] === part),
          )
        : [];
    setPending({
      anchor: key(descendants.at(-1) ?? entry),
      parent,
      after: adjacent ? entry.name : undefined,
      name: "",
      kind: "string",
    });
  }
  function closeAdd() {
    p.error?.("");
    setPending();
  }
  function applyAdd() {
    const item = pending();
    if (!item || !item.name.trim()) return;
    const added = mutate(() => {
      const field = item.name.trim();
      const schema = addSchemaProperty(p.schema, item.parent, field, {
        after: item.after,
      });
      return replaceSchemaNode(
        schema,
        [...item.parent, "properties", field],
        changeMockFieldType({ type: "string" }, item.kind),
      );
    }, true);
    if (added) closeAdd();
  }
  if (p.initialField) {
    const anchor = JSON.parse(p.initialField.anchor) as Path;
    for (let i = 0; i < anchor.length; i++) expand(anchor.slice(0, i));
  }

  const content = () => (
    <View
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{ paddingHorizontal: p.designResponse ? 9 : 14, paddingTop: 4, paddingBottom: p.designResponse ? 30 : 10 }}
    >
      <If when={rows().length === 0}>
        {() => (
          <Label size={12} color={colors().muted} style={{ paddingVertical: 14 }}>
            {caption(p.emptyLabel || "当前期望使用原始正文")}
          </Label>
        )}
      </If>
      <Each of={visible()} key={key}>
        {(entry) => {
          const hovered = signal(false);
          const id = key(entry());
          const offset = createAnimatedValue(0);
          let startScroll = 0;
          cleanup(() => bounds.delete(id));
          const node = () => entry().schema;
          const root = () => entry().path.length === 0;
          const branch = () => parents().has(key(entry())) ||
            (p.designResponse && root() && ["object", "array"].includes(modelType(node())));
          const property = () => entry().path.at(-2) === "properties";
          const composition = () =>
            compositions.includes(String(entry().path.at(-2)));
          const child = () =>
            node() && !node().$ref && modelType(node()) === "object";
          const group = () =>
            compositions.find((kind) => Array.isArray(node()?.[kind]));
          const canAddNode = () =>
            !!p.change && (property() || child() || !!group());
          const addBranch = () => {
            if (
              mutate(() =>
                addSchemaBranch(p.schema, entry().path, group(), "string"),
              )
            )
              expand(entry().path);
          };
          const siblings = () =>
            rows().filter(
              (candidate) =>
                candidate.path.length === entry().path.length &&
                candidate.path.at(-2) === "properties" &&
                entry()
                  .path.slice(0, -2)
                  .every((part, i) => candidate.path[i] === part),
            );
          const canDrag = () =>
            !!p.change && property() && !pending() && siblings().length > 1;
          function drop(dy: number) {
            const source = bounds.get(id);
            if (!source) return;
            const y =
              source.origin.y +
              source.size.height / 2 +
              dy +
              scroll -
              startScroll;
            const peers = siblings();
            const from = peers.findIndex((item) => key(item) === id);
            let target = from;
            for (let i = 0; i < peers.length; i++) {
              const other = bounds.get(key(peers[i]));
              if (!other || i === from) continue;
              const mid = other.origin.y + other.size.height / 2;
              if (i < from && y < mid) {
                target = i;
                break;
              }
              if (i > from && y >= mid) target = i;
            }
            if (target !== from)
              mutate(() =>
                moveSchemaProperty(p.schema, entry().path, peers[target].name),
              );
          }
          const canChange = () =>
            !!p.change &&
            typeof node() === "object" &&
            node() !== null &&
            !node().$ref;
          const nullable = () => isNullable(node());
          const canToggleNullable = () =>
            canChange() && !!node()?.type && modelType(node()) !== "null";
          const mock = () =>
            String(node()?.["x-schema-mock"] ?? node()?.mock ?? "");
          const fn = () => node()?.["x-local-mock-function"]?.name;
          const description = () => String(node()?.description || "");
          const flagColor = (active: boolean) =>
            active ? colors().amberInk : colors().muted;
          const replace = (next: any) =>
            mutate(() => replaceSchemaNode(p.schema, entry().path, next));
          const updateMock = (value: string) => {
            const next = { ...node(), "x-schema-mock": value };
            delete next["x-local-mock-function"];
            replace(next);
          };
          const updateFunction = (spec: { name: string; value: unknown }) => {
            const next = { ...node(), "x-local-mock-function": spec };
            delete next["x-schema-mock"];
            replace(next);
          };
          const setRequired = (value: boolean) =>
            mutate(() =>
              editSchemaNode(p.schema, entry().path, { required: value }),
            );
          const indent = () =>
            Math.min(
              tight() ? 32 : 72,
              entry().depth * (tight() ? 12 : 16),
            );
          const gripWidth = () => (tight() ? 12 : 14);
          const addButton = () => (
            <Button
              title={caption("添加字段")}
              icon="add-circle"
              size={14}
              color={colors().green}
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                paddingHorizontal: 0,
                flexShrink: 0,
              }}
              hoverStyle={{ backgroundColor: colors().greenSoft }}
            />
          );
          return (
            <>
              <View
                testID={"mock-schema-row-" + id}
                onLayout={(e) => bounds.set(id, e.bounds)}
                style={{
                  ...row,
                  height: 38,
                  borderBottomWidth: 1,
                  borderColor: dragging() === id ? colors().blue + "66" : colors().line,
                  transform: [{ translateY: offset }],
                  boxShadow: dragging() === id ? colors().cardShadow : undefined,
                  zIndex: dragging() === id ? 10 : 0,
                  backgroundColor:
                    dragging() === id ? colors().surface : colors().surface,
                }}
                hoverStyle={{ backgroundColor: colors().subtle }}
                onMouseEnter={() => hovered.set(true)}
                onMouseLeave={() => hovered.set(false)}
              >
                {/* Name & tree column */}
                <View
                  style={{
                    ...row,
                    minWidth: 0,
                    width: nameWidth(),
                    flexShrink: 0,
                    paddingRight: 8,
                  }}
                >
                  <If
                    when={p.change && property()}
                    else={<View style={{ width: indent(), flexShrink: 0 }} />}
                  >
                    {() => (
                      <>
                        <View
                          style={{
                            width: Math.max(0, indent() - gripWidth()),
                            flexShrink: 0,
                          }}
                        />
                        <View
                          testID={"mock-field-grip-" + id}
                          accessibilityLabel={caption("拖动同级字段")}
                          accessibilityState={{ disabled: !canDrag() }}
                          pan={canDrag() ? { y: offset } : undefined}
                          panActivation={{ activeOffsetY: 4, failOffsetX: 16 }}
                          onPanStart={() => {
                            startScroll = scroll;
                            dragging.set(id);
                          }}
                          onPanEnd={(event) => {
                            offset.set(0);
                            dragging.set("");
                            if (!event.cancelled) drop(event.translation.y);
                          }}
                          style={{
                            width: gripWidth(),
                            height: 26,
                            borderRadius: 4,
                            flexShrink: 0,
                            justifyContent: "center",
                            alignItems: "center",
                            opacity:
                              (hovered() || dragging() === id) && canDrag()
                                ? 0.85
                                : 0,
                            cursor: canDrag()
                              ? dragging() === id
                                ? "grabbing"
                                : "grab"
                              : "default",
                            transitionProperty: reduceAppMotion()
                              ? "none"
                              : "opacity, background-color",
                            transitionDuration: reduceAppMotion() ? 0 : 120,
                          }}
                          hoverStyle={canDrag() ? { backgroundColor: colors().hover } : undefined}
                        >
                          <DragHandle
                            color={
                              dragging() === id
                                ? colors().blue
                                : colors().muted
                            }
                          />
                        </View>
                      </>
                    )}
                  </If>
                  <If
                    when={branch()}
                    else={<View style={{ width: 20, flexShrink: 0 }} />}
                  >
                    {() => (
                      <Button
                        title={caption("展开或收起字段")}
                        icon={
                          collapsed(key(entry()))
                            ? "chevron-right"
                            : "chevron-down"
                        }
                        size={12}
                        color={colors().muted}
                        expanded={!collapsed(key(entry()))}
                        style={{
                          width: 20,
                          height: 24,
                          borderRadius: 4,
                          paddingHorizontal: 0,
                          flexShrink: 0,
                        }}
                        onPress={() =>
                          pending()
                            ? p.error?.("请先确认或取消正在添加的字段")
                            : folded.set({
                                ...folded(),
                                [key(entry())]: !collapsed(key(entry())),
                              })
                        }
                      />
                    )}
                  </If>
                  <If
                    when={p.change && property()}
                    else={
                      <Label
                        size={13}
                        color={
                          entry().depth === 0
                            ? colors().text
                            : colors().secondary
                        }
                        style={{
                          flex: 1,
                          minWidth: 0,
                          paddingHorizontal: 4,
                        }}
                      >
                        {entry().depth === 0 ? caption("根节点") : entry().name}
                      </Label>
                    }
                  >
                    {() => (
                      <CellText
                        title="字段名称"
                        size={13}
                        ink={colors().text}
                        value={entry().name}
                        change={(name) =>
                          mutate(() =>
                            editSchemaNode(p.schema, entry().path, {
                              name: name.trim(),
                            }),
                          )
                        }
                      />
                    )}
                  </If>
                </View>

                {/* Centered vertical hairline between Name and Type */}
                <View
                  accessibilityElementsHidden
                  style={{
                    width: 1,
                    height: 16,
                    backgroundColor: colors().line,
                    marginRight: tight() ? 8 : 12,
                    flexShrink: 0,
                  }}
                />

                {/* Add node + Type column */}
                <View
                  testID={"mock-schema-type-" + key(entry())}
                  style={{
                    ...row,
                    width: p.change
                      ? tight()
                        ? 94
                        : 120
                      : tight()
                        ? 70
                        : 88,
                    flexShrink: 0,
                    minWidth: 0,
                    gap: tight() ? 5 : 8,
                    paddingRight: 6,
                  }}
                >
                  <If when={p.change}>
                    {() => (
                      <If
                        when={canAddNode()}
                        else={<View style={{ width: 22, flexShrink: 0 }} />}
                      >
                        {() => (
                          <If
                            when={property() && (child() || !!group())}
                            else={
                              <Button
                                title={caption(
                                  property()
                                    ? "添加相邻节点"
                                    : group()
                                      ? "添加组合分支"
                                      : "添加子级节点",
                                )}
                                icon="add-circle"
                                size={14}
                                color={colors().green}
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: 11,
                                  paddingHorizontal: 0,
                                  flexShrink: 0,
                                }}
                                hoverStyle={{
                                  backgroundColor: colors().greenSoft,
                                }}
                                onPress={() =>
                                  group() && !property()
                                    ? addBranch()
                                    : add(entry(), property())
                                }
                              />
                            }
                          >
                            {() => (
                              <DropdownMenu align="start" trigger={addButton()}>
                                <DropdownItem
                                  onSelect={() => add(entry(), true)}
                                >
                                  <Label size={12} style={{ padding: 6 }}>
                                    {caption("添加相邻节点")}
                                  </Label>
                                </DropdownItem>
                                <DropdownItem
                                  onSelect={() =>
                                    group() ? addBranch() : add(entry(), false)
                                  }
                                >
                                  <Label size={12} style={{ padding: 6 }}>
                                    {caption(
                                      group() ? "添加组合分支" : "添加子级节点",
                                    )}
                                  </Label>
                                </DropdownItem>
                              </DropdownMenu>
                            )}
                          </If>
                        )}
                      </If>
                    )}
                  </If>
                  <View
                    style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                  >
                    <If
                      when={p.change}
                      else={<TypeBadge value={node()} compact={tight()} />}
                    >
                      {() => (
                        <TypePicker
                          entry={entry()}
                          models={p.models || []}
                          folders={p.modelFolders || []}
                          compact={tight()}
                          change={replace}
                        />
                      )}
                    </If>
                  </View>
                </View>

                {/* Settings, Required (*), Nullable (N) flags */}
                <If
                  when={p.change}
                  else={
                    <View
                      style={{
                        ...row,
                        width: tight() ? 46 : 52,
                        flexShrink: 0,
                        gap: 4,
                        marginRight: tight() ? 6 : 12,
                      }}
                    >
                      <If when={entry().required}>
                        {() => (
                          <Marker active title="必需">
                            <Label
                              size={13}
                              color={colors().amberInk}
                              style={{ marginTop: 3, fontWeight: "600" }}
                            >
                              *
                            </Label>
                          </Marker>
                        )}
                      </If>
                      <If when={nullable()}>
                        {() => (
                          <Marker active title="允许空值">
                            <Label
                              size={11}
                              color={colors().amberInk}
                              style={{ fontWeight: "500" }}
                            >
                              N
                            </Label>
                          </Marker>
                        )}
                      </If>
                    </View>
                  }
                >
                  {() => (
                    <View
                      style={{
                        ...row,
                        width: 76,
                        flexShrink: 0,
                        gap: 5,
                        marginRight: tight() ? 8 : 14,
                      }}
                    >
                      <MockFieldSettings
                        id={key(entry())}
                        node={node()}
                        property={property()}
                        required={entry().required}
                        functions={p.functions}
                        apply={(next, required) => {
                          const changed = mutate(() => {
                            const replaced = replaceSchemaNode(
                              p.schema,
                              entry().path,
                              next,
                            );
                            return property() && required !== entry().required
                              ? editSchemaNode(replaced, entry().path, {
                                  required,
                                })
                              : replaced;
                          });
                          if (!changed) throw Error("无法应用这组字段设置");
                        }}
                      />
                      <If
                        when={property()}
                        else={p.designResponse && root() ? (
                          <Marker title="根节点" active>
                            <Label size={13} color={colors().amberInk}>*</Label>
                          </Marker>
                        ) : <View style={{ width: 22, flexShrink: 0 }} />}
                      >
                        {() => (
                          <Marker
                            id={"mock-field-required-" + key(entry())}
                            active={entry().required}
                            title={entry().required ? "取消必需" : "设为必需"}
                            action={() => setRequired(!entry().required)}
                          >
                            <Label
                              size={13}
                              color={flagColor(entry().required)}
                              style={{
                                marginTop: 3,
                                fontWeight: entry().required ? "600" : "400",
                              }}
                            >
                              *
                            </Label>
                          </Marker>
                        )}
                      </If>
                      <If
                        when={canToggleNullable()}
                        else={<View style={{ width: 22, flexShrink: 0 }} />}
                      >
                        {() => (
                          <Marker
                            id={"mock-field-nullable-" + key(entry())}
                            active={nullable()}
                            title={nullable() ? "取消可空" : "允许空值"}
                            action={() =>
                              replace(setNullable(node(), !nullable()))
                            }
                          >
                            <Label
                              size={11}
                              color={flagColor(nullable())}
                              style={{
                                fontWeight: nullable() ? "600" : "500",
                              }}
                            >
                              N
                            </Label>
                          </Marker>
                        )}
                      </If>
                    </View>
                  )}
                </If>

                {/* Mock column */}
                <View
                  style={{
                    ...row,
                    flex: 1,
                    minWidth: 44,
                    gap: 2,
                    paddingRight: tight() ? 6 : 12,
                  }}
                >
                  <CellText
                    title="字段 Mock"
                    size={12}
                    ink={colors().secondary}
                    value={mock()}
                    placeholder={fn() ? fn() + "()" : canChange() ? "Mock" : ""}
                    change={canChange() ? updateMock : undefined}
                  />
                  <If when={canChange() && !tight()}>
                    {() => (
                      <MockValueMenu
                        visible={hovered()}
                        type={modelType(node())}
                        functions={p.functions}
                        apply={updateMock}
                        applyFunction={updateFunction}
                      />
                    )}
                  </If>
                </View>

                {/* Description + hover Delete column */}
                <View style={{ ...row, flex: 1.35, minWidth: 52, gap: 2 }}>
                  <CellText
                    title="字段描述"
                    size={12}
                    ink={colors().secondary}
                    value={description()}
                    placeholder={canChange() ? caption("描述") : ""}
                    change={
                      canChange()
                        ? (description) => replace({ ...node(), description })
                        : undefined
                    }
                  />
                  <If when={p.change && (property() || composition())}>
                    {() => (
                      <MockHoverAction
                        id={"mock-field-delete-" + key(entry())}
                        visible={hovered()}
                        title="删除字段"
                        icon="♲"
                        size={13}
                        color={colors().muted}
                        style={{ width: 24, height: 24, paddingHorizontal: 0 }}
                        hoverStyle={{ backgroundColor: colors().redSoft }}
                        onPress={() =>
                          mutate(() =>
                            property()
                              ? removeSchemaProperty(p.schema, entry().path)
                              : removeSchemaBranch(p.schema, entry().path),
                          )
                        }
                      />
                    )}
                  </If>
                </View>
              </View>

              {/* Inline Add New Field Row */}
              <If when={pending()?.anchor === key(entry())}>
                {() => (
                  <View
                    testID="mock-new-schema-field"
                    style={{
                      ...row,
                      height: 40,
                      gap: 8,
                      backgroundColor: colors().subtle,
                      borderBottomWidth: 1,
                      borderColor: colors().line,
                      paddingHorizontal: 10,
                      paddingLeft: Math.min(
                        84,
                        20 + pending()!.parent.length * 8,
                      ),
                    }}
                  >
                    <Field
                      label="新字段名称"
                      placeholder={caption("请输入字段名称")}
                      value={pending()!.name}
                      change={(name) => setPending({ ...pending()!, name })}
                      bind={(view) => {
                        if (view) requestAnimationFrame(() => view.focus());
                      }}
                      submit={applyAdd}
                      cancel={closeAdd}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        maxWidth: 240,
                        height: 28,
                        fontSize: 12,
                      }}
                    />
                    <Choice
                      label="新字段类型"
                      value={pending()!.kind}
                      options={fieldTypes}
                      change={(kind) => setPending({ ...pending()!, kind })}
                      fontSize={12}
                      style={{
                        width: 96,
                        height: 28,
                        borderWidth: 1,
                        borderColor: colors().edge,
                        backgroundColor: colors().bg,
                      }}
                    />
                    <Button
                      id="mock-new-field-apply"
                      label={caption("添加")}
                      primary
                      size={12}
                      style={{ height: 26, paddingHorizontal: 10 }}
                      onPress={applyAdd}
                      disabled={!pending()!.name.trim() || !p.change}
                    />
                    <Button
                      label={caption("取消")}
                      size={12}
                      style={{ height: 26, paddingHorizontal: 8 }}
                      onPress={closeAdd}
                    />
                  </View>
                )}
              </If>
            </>
          );
        }}
      </Each>
    </View>
  );

  return p.inline ? (
    <View
      testID={p.id || "mock-schema-table"}
      style={{ backgroundColor: colors().surface }}
    >
      {content()}
    </View>
  ) : (
    <Scroll
      testID={p.id || "mock-schema-table"}
      onScroll={(e) => {
        scroll = e.offset.y;
      }}
      style={{ flex: 1, minHeight: 120, backgroundColor: colors().surface }}
    >
      {content()}
    </Scroll>
  );
}
