import { CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, effect, Scroll, signal, View, windowSize } from "nsh";
import { builtinVariableNames } from "../../src/shared/builtin-variable-catalog.js";
import {
  effectiveParameterDictionary,
  insertDictionaryField,
} from "../../src/shared/dictionary-parameter-model.js";
import {
  bodyDynamicToken,
  matchesRawHelperEntry,
  rawHelperVariableNames,
} from "../../src/shared/raw-helper-model.js";
import { Button, Choice, DropdownPopover, Glyph, Label, caption, colors, row } from "./controls";
import { SearchField } from "./primitives";
import { SegmentedTabs } from "./SegmentedTabs";
import { DictionaryWorkspace } from "./DictionaryWorkspace";
import {
  RawHelperPreset,
  type HelperKind,
  type HelperTarget,
} from "./RawHelperPreset";
import { RawBodyDynamic } from "./RawBodyDynamic";
import type { Workspace, RecordData } from "./workspace";

const actions = [
  [
    "variable",
    "引用变量",
    "引用已配置的环境、集合或全局变量",
    "helper-variable",
    "#7c3aed",
    "rgba(124,58,237,0.11)",
  ],
  [
    "mock",
    "Mock数据",
    "选择 Workbench 内置生成规则",
    "helper-mock",
    "#2563eb",
    "rgba(37,99,235,0.11)",
  ],
  [
    "fixed",
    "固定值",
    "插入固定文本",
    "helper-fixed",
    "#0e9f76",
    "rgba(14,159,118,0.11)",
  ],
];
export function RawHelper(p: {
  w: Workspace;
  expanded: boolean;
  split: boolean;
  open: boolean;
  toggle: () => void;
  selection: () => { start: number; end: number };
  focus: (start: number, end?: number) => void;
  designWidth?: number;
}) {
  const w = p.w,
    r = () => w.current() || {},
    body = () => String(r().body ?? "");
  const tabbed = () =>
    p.designWidth !== undefined || (
      !p.expanded &&
      !p.split &&
      r().bodyType === "json" &&
      w.theme() === "light" &&
      windowSize().width >= 1000 &&
      windowSize().height >= 720
    );
  const dictionaryWidth = () => p.designWidth === undefined ? 296 :
    Math.min(282, Math.max(138, Math.floor((p.designWidth || 636) * 0.445)));
  const visible = () => p.open;
  const tab = signal("dictionary"),
    filter = signal(""),
    help = signal(false),
    library = signal(false),
    chosenBuiltin = signal(builtinVariableNames[0]),
    dialog = signal<HelperTarget | null>(null);
  const refs = new Map<string, any>();
  let rail: any,
    mounted = true,
    lastOwner = "";
  effect(() => {
    const owner = w.project()?.id + "/" + w.selected();
    if (owner !== lastOwner) {
      lastOwner = owner;
      tab.set("dictionary");
      filter.set("");
      help.set(false);
      library.set(false);
      chosenBuiltin.set(builtinVariableNames[0]);
    }
  });
  cleanup(() => {
    mounted = false;
  });
  const entries = () =>
    effectiveParameterDictionary(w.project() || {}) as RecordData[];
  const matches = () => entries().filter((entry) => matchesRawHelperEntry(entry, filter()));
  function summary(entry: RecordData) {
    const value = [entry.hints?.constant, entry.default, entry.example].find((item) => item !== undefined);
    if (value !== undefined) return typeof value === "string" ? value : JSON.stringify(value);
    return entry.description || entry.note || entry.type;
  }
  function cursor() {
    const a = p.selection(),
      max = body().length;
    const start = Math.max(0, Math.min(max, a.start)),
      end = Math.max(start, Math.min(max, a.end));
    return { start, end };
  }
  function insert(value: string, range = cursor(), patch: RecordData = {}) {
    const before = body(),
      caret = range.start + value.length,
      id = w.selected();
    w.edit({
      ...patch,
      body: before.slice(0, range.start) + value + before.slice(range.end),
    });
    setTimeout(() => {
      if (mounted && visible() && w.selected() === id) p.focus(caret);
    }, 0);
  }
  function insertEntry(entry: RecordData) {
    if (!visible()) return;
    const live = entries().find((item) => item.id === entry.id);
    if (!live) throw Error("字典参数已不存在");
    const value = insertDictionaryField(body(), live);
    w.edit({ bodyType: "json", body: value });
  }
  function open(kind: HelperKind, id?: string) {
    if (!visible() || (kind !== "dynamic" && !tabbed())) return;
    const owner = w.project()!,
      request = w.current()!,
      environment = w.environment(),
      range = cursor(),
      initial = body();
    const bodyId = id || crypto.randomUUID(),
      previous = id ? request.bodyDynamic?.[id] : undefined;
    const names =
      kind === "variable"
        ? rawHelperVariableNames(owner, environment, request)
        : [];
    const current = () =>
      mounted &&
      visible() &&
      w.project() === owner &&
      w.current() === request &&
      w.environment() === environment &&
      body() === initial &&
      (kind === "dynamic" || tabbed());
    const validate = () => {
      if (!current())
        throw Error("正文、环境或项目草稿已变化，请重新打开参数助手");
    };
    const target: HelperTarget = {
      kind,
      id: bodyId,
      previous,
      names,
      current,
      apply(spec, name) {
        validate();
        if (kind === "variable") {
          const entry = names.find((v) => v.name === name);
          if (
            !entry ||
            !rawHelperVariableNames(
              w.project(),
              w.environment(),
              w.current(),
            ).some((v) => v.name === name && entry.scope === v.scope)
          )
            throw Error("当前变量作用域已变化，请重新选择");
          insert("{{" + name + "}}", range);
        } else {
          if (!spec) throw Error("请输入动态值");
          const patch = {
            bodyDynamic: { ...request.bodyDynamic, [bodyId]: spec },
          };
          if (id) w.edit(patch);
          else insert(bodyDynamicToken(bodyId), range, patch);
        }
      },
      remove() {
        validate();
        if (!id) return;
        const next = { ...request.bodyDynamic };
        delete next[id];
        w.edit({
          bodyDynamic: next,
          body: initial.split(bodyDynamicToken(id)).join(""),
        });
      },
    };
    dialog.set(target);
  }
  function dismiss(applied = false) {
    const t = dialog();
    dialog.set(null);
    if (!applied && t)
      setTimeout(() => {
        if (mounted && visible())
          (refs.get(t.previous ? t.id : t.kind) || rail)?.focus();
      }, 0);
  }
  function variables() {
    return Object.keys({
      ...w.project()?.globalVariables,
      ...w
        .project()
        ?.environments?.find((v: RecordData) => v.id === w.environment())
        ?.variables,
    });
  }
  function dynamic() {
    return (
      <View style={{ gap: 5, minWidth: 0 }}>
        <If when={tabbed()}>
          {() => (
            <Each of={actions} key={(a) => a[0]}>
              {(a) => (
                <Button
                  title={a()[1]}
                  id={"raw-action-" + a()[0]}
                  bind={(v) => refs.set(a()[0], v)}
                  style={{
                    height: 54,
                    width: "100%",
                    marginBottom: 3,
                    paddingHorizontal: 8,
                    gap: 9,
                    borderWidth: 1,
                    borderColor: "transparent",
                    borderRadius: cornerRadius,
                    backgroundColor: colors().subtle,
                    justifyContent: "flex-start",
                  }}
                  onPress={() => w.act(() => open(a()[0] as HelperKind))}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      marginRight: 2,
                      backgroundColor: a()[5],
                      borderRadius: cornerRadius,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Glyph name={a()[3]} size={15} color={a()[4]} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Label style={{ fontWeight: "500" }}>{a()[1]}</Label>
                    <Label size={11} color={colors().muted} wrap>
                      {a()[2]}
                    </Label>
                  </View>
                  <Glyph
                    name="helper-pane-right"
                    size={15}
                    color={colors().muted}
                  />
                </Button>
              )}
            </Each>
          )}
        </If>
        <Label bold style={{ marginTop: 8 }}>
          动态值
        </Label>
        <Button
          outline
          label="插入动态值"
          bind={(v) => refs.set("dynamic", v)}
          onPress={() => w.act(() => open("dynamic"))}
        />
        <Each of={Object.keys(r().bodyDynamic || {})} key={(id) => id}>
          {(id) => (
            <Button
              label={"编辑 " + id().slice(0, 8)}
              bind={(v) => (v ? refs.set(id(), v) : refs.delete(id()))}
              onPress={() => w.act(() => open("dynamic", id()))}
            />
          )}
        </Each>
        <If when={!tabbed()}>
          {() => (
            <View style={{ gap: 4 }}>
              <Label bold>插入环境变量</Label>
              <Each of={variables()} key={(k) => k}>
                {(v) => (
                  <Button
                    label={"{{" + v() + "}}"}
                    outline
                    onPress={() => insert("{{" + v() + "}}")}
                  />
                )}
              </Each>
              <If when={!variables().length}>
                {() => <Label color={colors().muted}>暂无变量</Label>}
              </If>
            </View>
          )}
        </If>
        <Label bold>内置动态变量</Label>
        <Choice
          label="内置动态变量"
          value={chosenBuiltin()}
          change={chosenBuiltin.set}
          options={builtinVariableNames.map((v) => ({ label: v, value: v }))}
        />
        <Button
          label="插入占位符"
          outline
          onPress={() => insert("{{" + chosenBuiltin() + "}}")}
        />
        <Label color={colors().muted} wrap>
          每次发送生成，JSON 字符串值须加引号。
        </Label>
        <If when={!tabbed()}>
          {() => (
            <View style={{ gap: 4 }}>
              <Label bold>参数字典 · 插入 JSON 字段</Label>
              <Each of={entries()} key={(v) => v.id}>
                {(v) => (
                  <Button
                    label={v().key + " · " + v().type}
                    outline
                    onPress={() => w.act(() => insertEntry(v()))}
                  />
                )}
              </Each>
              <If when={!entries().length}>
                {() => <Label color={colors().muted}>暂无字典参数</Label>}
              </If>
            </View>
          )}
        </If>
        <Label bold>共享函数</Label>
        <Label color={colors().muted}>供前后置脚本调用</Label>
        <Each
          of={(w.project()?.settings?.functions || []) as RecordData[]}
          key={(v) => v.name}
        >
          {(v) => (
            <Label style={{ fontFamily: "monospace" }}>
              {"utils." + v().name + "(...)"}
            </Label>
          )}
        </Each>
        <Label bold>请求结构</Label>
        <CodePreview
          label="请求结构"
          language="json"
          value={JSON.stringify(r().schema, null, 2)}
        />
      </View>
    );
  }
  const railButton = (compact: boolean) => (
    <Button
      id="raw-helper-toggle"
      title="参数助手"
      expanded={p.open}
      bind={(v) => (rail = v)}
      style={
        compact
          ? { width: 24, height: 24, paddingHorizontal: 0 }
          : {
              width: 42,
              height: "100%",
              paddingHorizontal: 0,
              borderLeftWidth: 1,
              borderColor: colors().line,
              borderRadius: 0,
              backgroundColor: colors().panel,
            }
      }
      onPress={p.toggle}
    >
      <If
        when={compact}
        else={
          <View style={{ alignItems: "center", gap: 3 }}>
            <Glyph
              name={p.open ? "helper-pane-right" : "helper-rail-left"}
              size={14}
              color={colors().secondary}
            />
            <Each of={["参", "数", "助", "手"]}>
              {(v) => (
                <Label color={colors().secondary} size={12}>
                  {v()}
                </Label>
              )}
            </Each>
          </View>
        }
      >
        {() => (
          <Glyph
            name="helper-pane-right"
            size={14}
            color={colors().secondary}
          />
        )}
      </If>
    </Button>
  );
  return (
    <View style={{ ...row, alignItems: "stretch", minWidth: 0, flexShrink: 0 }}>
      <If when={!p.open || !tabbed()}>{() => railButton(false)}</If>
      <If when={p.open}>
        {() => (
          <View
            testID="raw-helper-panel"
            accessibilityLabel="参数助手内容"
            style={{
              width: tabbed()
                ? dictionaryWidth()
                : Math.min(230, Math.floor(windowSize().width * 0.44)),
              minHeight: 0,
              borderLeftWidth: 1,
              borderColor: colors().line,
              paddingHorizontal: tabbed() ? 8 : 12,
              paddingVertical: tabbed() ? 7 : 12,
              backgroundColor: tabbed() ? colors().bg : colors().panel,
            }}
          >
            <If
              when={tabbed()}
              else={
                <Scroll style={{ flex: 1, minHeight: 0 }}>{dynamic()}</Scroll>
              }
            >
              {() => (
                <View style={{ flex: 1, minHeight: 0 }}>
                  <View
                    style={{
                      ...row,
                      justifyContent: "space-between",
                      marginBottom: 8,
                    }}
                  >
                    <SegmentedTabs
                      label="参数助手类别"
                      compact
                      items={[
                        { key: "dictionary", label: "字典库", id: "raw-tab-dictionary" },
                        { key: "dynamic", label: "动态值", id: "raw-tab-dynamic" },
                      ]}
                      selected={tab()}
                      onSelect={tab.set}
                    />
                    {railButton(true)}
                  </View>
                  <If
                    when={tab() === "dictionary"}
                    else={
                      <Scroll
                        testID="raw-helper-dynamic"
                        style={{ flex: 1, minHeight: 0, padding: 2 }}
                      >
                        {dynamic()}
                      </Scroll>
                    }
                  >
                    {() => (
                      <View style={{ flex: 1, minHeight: 0, gap: 5 }}>
                        <SearchField
                          id="raw-dictionary-search"
                          label="搜索参数、备注或描述"
                          placeholder="参数/备注/描述"
                          height={31}
                          iconSize={12}
                          value={filter()}
                          change={filter.set}
                          style={{ backgroundColor: colors().bg }}
                        />
                        <Scroll style={{ flex: 1, minHeight: 0, padding: 2 }}>
                          <Each
                            of={matches()}
                            key={(v) => v.id}
                          >
                            {(v) => (
                              <Button
                                title={v().description || v().note || v().key}
                                id={"raw-entry-" + v().id}
                                style={{
                                  height: 28,
                                  paddingHorizontal: 7,
                                  justifyContent: "space-between",
                                  gap: 8,
                                }}
                                onPress={() => w.act(() => insertEntry(v()))}
                              >
                                <Label size={12} style={{ flexShrink: 1, minWidth: 0 }}>
                                  {v().key}
                                </Label>
                                <Label
                                  size={12}
                                  style={{ flexShrink: 1, minWidth: 0, textAlign: "right" }}
                                  color={colors().muted}
                                >
                                  {summary(v())}
                                </Label>
                              </Button>
                            )}
                          </Each>
                          <If
                            when={!matches().length}
                          >
                            {() => (
                              <Label
                                color={colors().muted}
                                wrap
                                style={{ padding: 6 }}
                              >
                                {entries().length
                                  ? "没有匹配的字典参数"
                                  : "当前项目暂无字典参数"}
                              </Label>
                            )}
                          </If>
                        </Scroll>
                        <View testID="raw-dictionary-footer" style={{ ...row, justifyContent: "space-between",
                          borderTopWidth: 1, borderColor: colors().line, paddingTop: 6, paddingHorizontal: 4, flexShrink: 0, gap: 4 }}>
                          <Button id="raw-open-dictionary" label={caption("字典库")} icon="nav-dictionary-outline"
                            size={12} style={{ height: 27, paddingHorizontal: 3 }} onPress={() => library.set(true)} />
                          <DropdownPopover placement="top" align="end" open={help()} onOpenChange={(event) => help.set(event.open)}
                            popupStyle={{ width: Math.min(250, windowSize().width - 24), padding: 10 }}
                            trigger={<Button id="raw-dictionary-help" label={caption("如何使用？")} size={12}
                              style={{ height: 27, paddingHorizontal: 3 }} />}>
                            <Label wrap size={12} color={colors().secondary}>
                              {caption("搜索参数名、备注或描述。点击条目即可将字段和值插入 JSON 正文。")}
                            </Label>
                          </DropdownPopover>
                        </View>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={p.open && library()}>
        {() => <DictionaryWorkspace w={w} closeLibrary={() => library.set(false)} />}
      </If>
      <If when={dialog()}>
        {() => (
          <If
            when={dialog()!.kind === "dynamic"}
            else={<RawHelperPreset target={dialog()!} close={dismiss} />}
          >
            {() => <RawBodyDynamic w={w} target={dialog()!} close={dismiss} />}
          </If>
        )}
      </If>
    </View>
  );
}
