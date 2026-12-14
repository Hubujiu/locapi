import { PathTool, ActionDetails } from "./ActionDetails";
import { DatabaseFields } from "./OperationDatabase";
import { OperationVariables } from "./OperationVariables";
import {
  View,
  Scroll,
  computed,
  signal,
  cleanup,
  type JSX,
  type ViewRef,
} from "nsh";
import {
  Button,
  Choice,
  Field,
  Label,
  Glyph,
  Toggle,
  DragHandle,
  colors,
  row,
  compactIcons,
} from "./controls";
import { createRowDragMotion, rowPanActivation } from "./row-drag";
import { operationLayout } from "../../src/shared/operation-layout.js";
import {
  addHTTPPreWait,
  isHTTPPreWait,
} from "../../src/shared/http-pre-wait-model.js";
import {
  projectWaitType,
  validateProjectWaits,
} from "../../src/shared/project-operations.js";
import { checkEnabledDatabaseOperation } from "../../src/shared/database-operation-model.js";
import { assertionOperatorLabels } from "../../src/shared/assertion-state.js";
import { ScriptDialog, type Phase } from "./RequestScript";
import { type CheckGroup } from "./RequestChecks";
import { DatabaseOperationDialog } from "./RequestDatabaseOperation";
import { confirmDialog } from "./ConfirmDialog";

import type { RecordData, Workspace } from "./workspace";

type Card = {
  group: Phase | CheckGroup | "script";
  id: string;
  index: number;
  title?: string;
  disabled?: boolean;
};
const kinds: Record<string, string[]> = {
  script: ["脚本", "generate-code", "自定义脚本"],
  database: ["数据库", "database", "数据库"],
  wait: ["等待", "date-time"],
  assertions: ["断言", "check", "断言"],
  extract: ["提取变量", "helper-variable", "提取变量"],
  other: ["操作", "generate-code", "声明式操作"],
};
function tone(kind: string) {
  const c = colors();
  return (
    (
      {
        script: c.green,
        database: c.blue,
        wait: c.amber,
        assertions: c.red,
        extract: "#995AD9",
      } as Record<string, string>
    )[kind] || c.muted
  );
}
export function ActionIcon(p: { kind: string }) {
  return <Glyph name={kinds[p.kind][1]} size={16} color={tone(p.kind)} />;
}
const box = () => ({
  height: 32,
  borderRadius: 4,
  borderWidth: 1,
  borderColor: colors().line,
});
const responseSources = [
  ["json", "Response JSON"],
  ["xml", "Response XML"],
  ["body", "Response Text"],
  ["header", "Response Header"],
  ["cookie", "Response Cookie"],
];
const targets = [
  ...responseSources,
  ["status", "响应码"],
  ["duration", "响应时间"],
  ["variable", "临时变量"],
  ["environment", "环境变量"],
  ["global", "全局变量"],
].map(([value, label]) => ({ value, label }));
const sources = [
  ...responseSources,
  ["duration", "响应时间"],
  ["requestHeader", "Request Header"],
  ["requestBody", "Request Body"],
  ["regex", "文本正则"],
].map(([key, label]) => ({ value: key === "body" ? "text" : key, label }));
const paths = ["header", "cookie", "variable", "environment", "global", "xml"];
const operators = Object.entries(assertionOperatorLabels)

  .map(([value, label]) => ({ value, label }));
const prefix = "debug-extract-group/";

function CheckFields(p: {
  w: Workspace;
  card: Card;
  tools: () => void;
  item: RecordData;
  patch: (values: RecordData) => void;
}) {
  const w = p.w,
    id = w.selected(),
    i = () => p.card.index,
    item = () => p.item,
    patch = p.patch;
  const typed = signal<string | null>(null);
  const source = () =>
    paths.find((v) => item().target?.startsWith(v + ":")) ||
    (["status", "body", "duration"].includes(item().target)
      ? item().target
      : "json");
  const expression = () =>
    paths.includes(source())
      ? item().target.slice(source().length + 1)
      : item().target || "";
  const values = () => {
    const { name, path, scope, additional } = item();
    return name || path || scope || additional?.length
      ? [{ name, path, scope }, ...(additional || [])]
      : [];
  };
  if (p.card.group === "assertions")
    return (
      <View style={{ gap: 12 }}>
        <View style={{ ...row, gap: 12 }}>
          <Label>断言内容</Label>
          <Choice
            id={"assert-source-" + i()}
            label="断言内容"
            value={source()}
            options={targets}
            change={(v) =>
              patch({
                target: v === "json" ? "" : paths.includes(v) ? v + ":" : v,
              })
            }
            style={{ ...box(), flex: 1, minWidth: 125 }}
          />
        </View>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Label style={{ width: 60 }}>表达式</Label>
          <If when={source() === "json" || paths.includes(source())}>
            {() => (
              <View style={{ flex: 1.24, minWidth: 125 }}>
                
                <Field
                  id={"assert-target-" + i()}
                  label="断言目标"
                  placeholder={
                    source() === "json"
                      ? "JSON Path表达式，如：$.data.info[0].name"
                      : pathLabel(source())
                  }
                  value={expression()}
                  change={(target) =>
                    patch({
                      target:
                        (paths.includes(source()) ? source() + ":" : "") +
                        target,
                    })
                  }
                  style={{
                    ...box(),
                    paddingRight: source() === "json" ? 27 : 8,
                  }}
                />
                <If when={source() === "json"}>
                  {() => (
                    <Button
                      id={"assert-tool-" + i()}
                      title="JSONPath提取工具"
                      icon="generate-code"
                      onPress={p.tools}
                      style={{
                        position: "absolute",
                        right: 3,
                        top: 4,
                        width: 23,
                        height: 24,
                        paddingHorizontal: 0,
                      }}
                    />
                  )}
                </If>
              </View>
            )}
          </If>
          <Choice
            label="断言操作"
            options={operators}
            displayValue={item().op === "" ? "请选择运算符" : undefined}
            value={item().op ?? "eq"}
            change={(op) => patch({ op })}
            style={{ ...box(), width: 126 }}
          />
          <If
            when={
              !["exists", "missing", "empty", "notEmpty"].includes(item().op)
            }
          >
            {() => (
              <Field
                id={"assert-value-" + i()}
                label="预期值"
                placeholder={
                  ["in", "notIn"].includes(item().op)
                    ? "多个值用逗号分隔"
                    : item().op === "regex"
                      ? "正则表达式"
                      : ""
                }
                value={
                  typed() ??
                  (item().value === ""
                    ? ""
                    : (JSON.stringify(item().value) ?? ""))
                }
                change={(text) => {
                  typed.set(text);
                  let value = text;
                  try {
                    value = JSON.parse(text);
                  } catch {}
                  patch({ value });
                }}
                style={{ ...box(), flex: 1, minWidth: 90 }}
              />
            )}
          </If>
        </View>
      </View>
    );
  const pending = () => w.designInputs()[id]?.[prefix + i()];
  function capture(text: string) {
    const n = Number(text);
    if (!text.trim() || !Number.isInteger(n) || n < 0 || n > 99) {
      w.pendingDesign(id, prefix + i(), {
        text,
        error: "正则捕获组须为 0 至 99 的整数",
      });
      return;
    }
    w.pendingDesign(id, prefix + i());
    patch({ group: n });
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={{ ...row, gap: 12, flexWrap: "wrap" }}>
        <Label>提取来源</Label>
        <Choice
          label="提取来源"
          options={sources}
          value={item().source || "json"}
          change={(source) => {
            w.pendingDesign(id, prefix + i());
            patch({ source });
          }}
          style={{ ...box(), flex: 1, minWidth: 125 }}
        />
        <If when={!item().source || item().source === "regex" || !!pending()}>
          {() => (
            <>
              <Label>捕获组</Label>
              <Field
                label="捕获组"
                id={"extract-group-" + i()}
                value={pending()?.text ?? String(item().group ?? "")}
                change={capture}
                style={{ ...box(), width: 62 }}
              />
            </>
          )}
        </If>
      </View>
      <Label>提取变量</Label>
      <OperationVariables
        index={i()}
        values={values()}
        tools={p.tools}
        pathLabel={pathLabel(item().source)}
        change={(list) => {
          const [first, ...additional] = list;
          patch({
            name: first?.name || "",
            path: first?.path || "",
            scope: first?.scope,
            additional,
          });
        }}
      />
      <If when={!!pending()}>
        {() => <Label color={colors().red}>{pending()?.error}</Label>}
      </If>
    </View>
  );
}
function pathLabel(source: string) {
  return (
    (
      {
        variable: "临时变量名",
        environment: "环境变量名",
        global: "全局变量名",
        requestHeader: "请求头名称",
        header: "响应头名称",
        cookie: "Cookie 名称",
        regex: "正则表达式",
        xml: "XPath 表达式",
        duration: "无需路径",
        text: "无需路径",
      } as Record<string, string>
    )[source] || "JSONPath表达式"
  );
}

function Badge(p: { kind: string }) {
  return (
    <View
      style={{
        height: 22,
        paddingHorizontal: 8,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: tone(p.kind) + "35",
        backgroundColor: tone(p.kind) + "10",
        justifyContent: "center",
      }}
    >
      <Label size={12} color={tone(p.kind)}>
        {kinds[p.kind][0]}
      </Label>
    </View>
  );
}
export function HTTPActionCards(p: {
  w: Workspace;
  phase: Phase;
  menu: (select: (kind: string) => void) => JSX.Element;
  owns: () => boolean;
  inline: (expand: () => void) => JSX.Element;
  focusScript: () => void;
  database: (ready: (rows: RecordData[]) => void) => Promise<void>;
}) {
  const { w, phase } = p,
    id = w.selected(),
    r = () => w.current() || {},
    cards = computed(() => operationLayout(r(), phase) as Card[]);
  const expanded = signal(false),
    toolPath = signal<string | null>(null),
    db = signal<string | null>(null),
    connections = signal<RecordData[]>([]),
    manager = signal<string | null>(null);
  const closed = signal<Record<string, boolean>>({}),
    nodes = new Map<string, ViewRef>(),
    heights = new Map<string, number>();
  const rows = (group: string): RecordData[] => r()[group] || [];
  const item = (c: Card) => rows(c.group)[c.index] || {};
  const kind = (c: Card) => {
    if (c.group !== phase) return c.group;
    const v = item(c);
    return isHTTPPreWait(v) || v.type === projectWaitType
      ? "wait"
      : v.type === "database"
        ? "database"
        : "other";
  };
  const card = (group: Card["group"]): Card => ({
    group,
    id: crypto.randomUUID(),
    index: rows(group).length,
  });
  if (rows(phase).some((v) => v.type === "database"))
    w.act(async () => {
      const list = await w.api(w.projectPath() + "/database-connections");
      if (p.owns()) connections.set(list);
    });
  function write(next: Card[], patch: RecordData = {}) {
    if (!p.owns()) return;
    w.edit({
      ...patch,
      operationLayout: {
        ...r().operationLayout,
        [phase]: next.map(({ index, ...data }) => data),
      },
    });
  }
  function update(c: Card, values: Partial<Card>) {
    write(cards().map((v) => (v.id === c.id ? { ...v, ...values } : v)));
  }
  function patch(c: Card, values: RecordData) {
    if (p.owns())
      w.edit({
        [c.group]: rows(c.group).map((v, i) =>
          i === c.index ? { ...v, ...values } : v,
        ),
      });
  }
  function reorder(next: Card[], group: Card["group"]) {
    const retained = next.filter((c) => c.group === group);
    if (group === "extract") {
      const invalid = w.designInputs()[id] || {};
      rows(group).forEach((_, i) => w.pendingDesign(id, prefix + i));
      retained.forEach((c, i) => {
        const value = invalid[prefix + c.index];
        if (value) w.pendingDesign(id, prefix + i, value);
      });
    }
    write(
      next,
      group === "script"
        ? retained.length
          ? {}
          : { [phase + "Script"]: "" }
        : { [group]: retained.map(item) },
    );
  }
  function move(from: number, to: number) {
    const next = cards().slice();
    if (!p.owns() || from === to || to < 0 || to >= next.length) return;
    const [c] = next.splice(from, 1);
    next.splice(to, 0, c);
    reorder(next, c.group);
  }
  function reveal(key: string) {
    setTimeout(() => {
      if (p.owns())
        nodes.get(key)?.reveal({
          vertical: "nearest",
          horizontal: "nearest",
          animated: false,
        });
    }, 40);
  }
  const entering = new Set<string>();
  function append(c: Card, values: RecordData) {
    entering.add(c.id);
    write([...cards(), c], values);
    reveal(c.id);
  }
  function add(key: string) {
    if (!p.owns()) return;
    if (key === "script") {
      const existing = cards().find((c) => c.group === "script");
      if (existing) {
        closed.set({ ...closed(), [existing.id]: false });
        reveal(existing.id);
      } else append(card("script"), {});
      p.focusScript();
    } else if (key === "database") {
      return p.database((list) => {
        connections.set(list);
        checkEnabledDatabaseOperation(rows(phase), -1);
        append(card(phase), {
          [phase]: [
            ...rows(phase),
            {
              type: "database",
              enabled: true,
              connectionId: "",
              sql: "",
              parameters: [],
              outputs: [],
            },
          ],
        });
      });
    } else if (key === "wait") {
      const next = rows(phase).slice();
      if (phase === "before") addHTTPPreWait({ ...r(), before: next });
      else {
        next.push({ type: projectWaitType, enabled: true, milliseconds: 1000 });
        validateProjectWaits(next);
      }
      append(card(phase), { [phase]: next });
    } else if (key === "assertions" || key === "extract") {
      const value =
        key === "assertions"
          ? { target: "", op: "", value: "" }
          : { name: "", source: "json", path: "" };
      append(card(key), { [key]: [...rows(key), value] });
    }
  }
  async function remove(c: Card) {
    const original = item(c);
    if (c.group === phase || c.group === "script") {
      const result = await confirmDialog.show({
        title: kind(c) === "wait" ? "删除等待" : "移除操作",
        description: "确定移除此操作项？",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "remove", label: "移除", role: "destructive" },
        ],
      });
      if (
        result.action !== "remove" ||
        !p.owns() ||
        (c.group === phase && original !== item(c))
      )
        return;
    }
    reorder(
      cards().filter((v) => v.id !== c.id),
      c.group,
    );
    if (c.group === phase) w.waitDrafts.clear(original);
  }
  function toggle(c: Card, on: boolean) {
    if (!p.owns()) return;
    if (kind(c) === "wait") {
      w.waitDrafts.toggle(r(), item(c), on);
      w.edit({ [phase]: rows(phase).slice() });
    } else if (kind(c) === "database") {
      if (on) checkEnabledDatabaseOperation(rows(phase), c.index);
      patch(c, { enabled: on });
    } else update(c, { disabled: !on });
  }
  function waitError(c: Card) {
    w.waitRevision();
    return w.waitDrafts.read(item(c));
  }
  function editWait(c: Card, text: string) {
    if (!p.owns()) return;
    const op = item(c),
      was = w.waitDrafts.read(op);
    if (w.waitDrafts.edit(r(), op, text))
      w.edit({ [phase]: rows(phase).slice() });
    if (was || w.waitDrafts.read(op)) w.waitInputChanged();
  }
  const dragging = signal<{
    key: string;
    from: number;
    to: number;
    height: number;
  } | null>(null);
  let scrollY = 0;
  function target(from: number, dy: number) {
    const direction = Math.sign(dy),
      list = cards();
    let distance = Math.abs(dy),
      to = from;
    while (direction && list[to + direction]) {
      const h = (heights.get(list[to + direction].id) || 42) + 12;
      if (distance < h / 2) break;
      distance -= h;
      to += direction;
    }
    return to;
  }
  const tool = { height: 24, width: 24, paddingHorizontal: 0 };
  return (
    <compactIcons.Provider value={true}>
      <Scroll
        style={{ flex: 1 }}
        onScroll={(e) => {
          scrollY = e.offset.y;
        }}
      >
        <View style={{ paddingVertical: 12, gap: 12 }}>
          <Each of={cards()} key={(v) => v.id}>
            {(c, i) => {
              const key = c().id,
                enter = entering.delete(key),
                k = () => kind(c()),
                op = () => item(c()),
                open = () => !closed()[key],
                motion = createRowDragMotion(),
                moving = () => dragging()?.key === key,
                hover = signal(false),
                editing = signal(false),
                name = signal("");
              const title = () => c().title || kinds[k()][2] || "";
              const enabled = () =>
                c().group === phase ? op().enabled !== false : !c().disabled;
              let frame = 0,
                startScroll = 0;
              const position = () => {
                const active = dragging();
                if (!active || moving()) return motion.pan.y;
                if (active.from < i() && i() <= active.to)
                  return -active.height;
                if (active.to <= i() && i() < active.from) return active.height;
                return 0;
              };
              async function follow() {
                const active = dragging();
                const dy = await motion.pan.y.getValue();
                if (!active || active.key !== key || active !== dragging())
                  return;
                const to = target(active.from, dy + scrollY - startScroll);
                if (to !== active.to) dragging.set({ ...active, to });
                frame = requestAnimationFrame(follow);
              }
              function commit() {
                if (!editing()) return;
                editing.set(false);
                update(c(), { title: name().trim() });
              }
              cleanup(() => {
                cancelAnimationFrame(frame);
                if (moving()) dragging.set(null);
                nodes.delete(key);
                heights.delete(key);
              });
              return (
                <View
                  ref={(v) => nodes.set(key, v)}
                  onLayout={(e) => heights.set(key, e.bounds.size.height)}
                  onMouseEnter={() => hover.set(true)}
                  onMouseLeave={() => hover.set(false)}
                  style={{
                    ...row,
                    zIndex: moving() ? 10 : 0,
                    transform: [{ translateY: position() }],
                  }}
                >
                  <View
                    testID={"operation-drag-" + i()}
                    role="button"
                    focusable
                    accessibilityLabel={"拖动排序操作 " + (i() + 1)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown")
                        move(i(), i() + (e.key === "ArrowUp" ? -1 : 1));
                    }}
                    pan={motion.pan}
                    panActivation={rowPanActivation}
                    onPanStart={() => {
                      startScroll = scrollY;
                      dragging.set({
                        key,
                        from: i(),
                        to: i(),
                        height: (heights.get(key) || 42) + 12,
                      });
                      frame = requestAnimationFrame(follow);
                    }}
                    onPanEnd={(e) => {
                      if (!moving()) return;
                      cancelAnimationFrame(frame);
                      dragging.set(null);
                      motion.reset(false);
                      if (!e.cancelled)
                        move(
                          i(),
                          target(i(), e.translation.y + scrollY - startScroll),
                        );
                    }}
                    style={{
                      width: 16,
                      alignSelf: "stretch",
                      justifyContent: "center",
                      alignItems: "center",
                      cursor: "grab",
                    }}
                  >
                    <DragHandle />
                  </View>
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      borderWidth: 1,
                      borderRadius: 4,
                      borderColor: moving() ? colors().blue : colors().line,
                      backgroundColor: colors().bg,
                    }}
                  >
                    <View
                      style={{
                        ...row,
                        minHeight: 40,
                        alignContent: "center",
                        gap: 10,
                        paddingHorizontal: 10,
                        backgroundColor: colors().panel,
                        flexWrap: "wrap",
                      }}
                    >
                      <If when={k() !== "other"}>
                        {() => (
                          <Toggle
                            compact
                            label={
                              k() === "database"
                                ? enabled()
                                  ? "停用"
                                  : "启用"
                                : "启用" + kinds[k()][0]
                            }
                            checked={enabled()}
                            change={(on) => w.act(() => toggle(c(), on))}
                          />
                        )}
                      </If>
                      <Badge kind={k()} />
                      <If
                        when={k() === "wait"}
                        else={
                          <>
                            <Button
                              title={open() ? "折叠操作" : "展开操作"}
                              expanded={open()}
                              icon={open() ? "chevron-down" : "chevron-right"}
                              style={tool}
                              onPress={() =>
                                closed.set({ ...closed(), [key]: open() })
                              }
                            />
                            <If
                              when={editing()}
                              else={
                                <>
                                  <Label>{title()}</Label>
                                  <Button
                                    title="重命名操作"
                                    icon="edit"
                                    style={{
                                      ...tool,
                                      opacity: hover() ? 1 : 0,
                                    }}
                                    onPress={() => {
                                      name.set(title());
                                      editing.set(true);
                                    }}
                                  />
                                </>
                              }
                            >
                              {() => (
                                <Field
                                  label="操作名称"
                                  value={name()}
                                  change={name.set}
                                  maxLength={100}
                                  bind={(v) => setTimeout(() => v?.focus(), 0)}
                                  submit={commit}
                                  blur={commit}
                                  cancel={() => editing.set(false)}
                                  style={{ ...box(), width: 158 }}
                                />
                              )}
                            </If>
                          </>
                        }
                      >
                        {() => (
                          <View style={{ ...row, ...box(), width: 208 }}>
                            <Field
                              cell
                              id={"wait-ms-" + c().index}
                              label="等待时长（毫秒）"
                              value={
                                waitError(c())?.raw ?? String(op().milliseconds)
                              }
                              change={(text) => editWait(c(), text)}
                              style={{
                                flex: 1,
                                height: 30,
                                paddingHorizontal: 10,
                              }}
                            />
                            <View
                              style={{
                                height: 30,
                                width: 40,
                                alignItems: "center",
                                justifyContent: "center",
                                borderLeftWidth: 1,
                                borderColor: colors().line,
                              }}
                            >
                              <Label size={12}>ms</Label>
                            </View>
                          </View>
                        )}
                      </If>
                      <View style={{ flex: 1 }} />
                      <View
                        style={{ ...row, gap: 2, opacity: hover() ? 1 : 0 }}
                      >
                        <Button
                          title={"上移操作 " + (i() + 1)}
                          icon="arrow-up"
                          style={tool}
                          disabled={!i()}
                          onPress={() => move(i(), i() - 1)}
                        />
                        <Button
                          title={"下移操作 " + (i() + 1)}
                          icon="arrow-down"
                          style={tool}
                          disabled={i() === cards().length - 1}
                          onPress={() => move(i(), i() + 1)}
                        />
                        <Button
                          id={c().group + "-remove-" + c().index}
                          title={k() === "wait" ? "删除等待" : "移除操作"}
                          icon="delete"
                          style={tool}
                          onPress={() => w.act(() => remove(c()))}
                        />
                      </View>
                    </View>
                    <If when={k() === "wait" && !!waitError(c())}>
                      {() => (
                        <Label color={colors().red} wrap>
                          {waitError(c())?.message}
                        </Label>
                      )}
                    </If>
                    <If when={k() !== "wait"}>
                      {() => (
                        <ActionDetails open={open()} enter={enter}>
                          <If when={k() === "script"}>
                            {() => p.inline(() => expanded.set(true))}
                          </If>
                          <If when={k() === "database"}>
                            {() => (
                              <DatabaseFields
                                w={w}
                                owns={p.owns}
                                refresh={connections.set}
                                rebind={() =>
                                  w.act(() =>
                                    p.database((list) => {
                                      connections.set(list);
                                      if (list.length) db.set(key);
                                      else manager.set(key);
                                    }),
                                  )
                                }
                                manage={manager() === key}
                                setManage={(on) => manager.set(on ? key : null)}
                                index={c().index}
                                connections={connections()}
                                item={op()}
                                patch={(v) => patch(c(), v)}
                              />
                            )}
                          </If>
                          <If when={k() === "assertions" || k() === "extract"}>
                            {() => (
                              <CheckFields
                                tools={() =>
                                  toolPath.set(
                                    String(
                                      c().group === "extract"
                                        ? op().path || ""
                                        : op().target || "",
                                    ),
                                  )
                                }
                                w={w}
                                card={c()}
                                item={op()}
                                patch={(v) => patch(c(), v)}
                              />
                            )}
                          </If>
                          <If when={k() === "other"}>
                            {() => <Label wrap>{JSON.stringify(op())}</Label>}
                          </If>
                        </ActionDetails>
                      )}
                    </If>
                  </View>
                </View>
              );
            }}
          </Each>
          {p.menu(add)}
        </View>
      </Scroll>
      <If when={expanded()}>
        {() => (
          <ScriptDialog w={w} phase={phase} close={() => expanded.set(false)} />
        )}
      </If>
      <If when={toolPath() !== null}>
        {() => (
          <PathTool
            path={toolPath() || ""}
            json={String(w.activeResult()?.body || "{}")}
            close={() => toolPath.set(null)}
          />
        )}
      </If>
      <If when={!!db()}>
        {() => (
          <DatabaseOperationDialog
            w={w}
            phase={phase}
            index={cards().find((c) => c.id === db())!.index}
            connections={connections()}
            close={() => db.set(null)}
          />
        )}
      </If>
    </compactIcons.Provider>
  );
}
