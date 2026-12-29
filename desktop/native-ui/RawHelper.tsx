import { codeFontFamily } from "./typography";
import { CodePreview } from "./CodeEditor";
import { cornerRadius } from "./theme";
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
import { Button, Choice, DropdownPopover, Glyph, Label, TileGlyph, caption, colors, locale, row } from "./controls";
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
  ],
  [
    "mock",
    "Mock数据",
    "选择 Workbench 内置生成规则",
    "helper-mock",
    "#2563eb",
  ],
  [
    "fixed",
    "固定值",
    "插入固定文本",
    "helper-fixed",
    "#0e9f76",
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
  containerWidth?: number;
  designWidth?: number;
  compactRail?: boolean;
  railHeight?: number;
  example?: { read: () => string; write: (value: string) => void; key: () => string };
}) {
  const w = p.w,
    r = () => w.current() || {},
    body = () => p.example ? p.example.read() : String(r().body ?? "");
  const tabbed = () =>
    !!p.example || p.designWidth !== undefined || (
      !p.expanded &&
      !p.split &&
      r().bodyType === "json" &&
      windowSize().width >= 1000 &&
      windowSize().height >= 720
    );
  const availablePanelWidth = (target: number) =>
    p.containerWidth && p.containerWidth > 0
      ? Math.max(120, Math.min(target, Math.floor(p.containerWidth - 150)))
      : target;
  const dictionaryWidth = () =>
    availablePanelWidth(
      p.example ? 250 : p.designWidth === undefined
        ? 296
        : Math.min(282, Math.max(138, Math.floor((p.designWidth || 636) * 0.445))),
    );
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
    const next = before.slice(0, range.start) + value + before.slice(range.end);
    if (p.example) p.example.write(next);
    else w.edit({ ...patch, body: next });
    setTimeout(() => {
      if (mounted && visible() && w.selected() === id) p.focus(caret);
    }, 0);
  }
  function insertEntry(entry: RecordData) {
    if (!visible()) return;
    const live = entries().find((item) => item.id === entry.id);
    if (!live) throw Error("字典参数已不存在");
    const value = insertDictionaryField(body(), live);
    if (p.example) p.example.write(value);
    else w.edit({ bodyType: "json", body: value });
  }
  function open(kind: HelperKind, id?: string) {
    if (!visible() || (kind !== "dynamic" && !tabbed())) return;
    const owner = w.project()!,
      request = w.current()!,
      environment = w.environment(),
      range = cursor(),
      exampleKey = p.example?.key(),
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
      p.example?.key() === exampleKey &&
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
          // Response examples store literal output. Never add tokens to the request.
          if (p.example) {
            w.act(async () => {
              const value = spec.source === "fixed" ? spec.value : (await w.api(
                w.projectPath() + "/dynamic-preview", "POST", {
                  spec, functions: owner.settings?.functions || [], environmentId: environment,
                  postmanCollectionId: request.postmanCollectionId,
                }
              )).value;
              validate();
              insert(spec.format === "json" ? JSON.stringify(value) ?? "null" : String(value), range);
            });
            return;
          }
          const patch = {
            bodyDynamic: { ...request.bodyDynamic, [bodyId]: spec },
          };
          if (id) w.edit(patch);
          else insert(bodyDynamicToken(bodyId), range, patch);
        }
      },
      remove() {
        validate();
        if (!id || p.example) return;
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
      <View style={{ gap: 4, minWidth: 0 }}>
        <If when={tabbed()}>
          {() => (
            <Each of={actions} key={(a) => a[0]}>
              {(a) => (
                <Button
                  title={a()[1]}
                  id={"raw-action-" + a()[0]}
                  bind={(v) => refs.set(a()[0], v)}
                  style={{
                    minHeight: 54,
                    width: "100%",
                    marginBottom: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 8,
                    gap: 8,
                    borderWidth: 1,
                    borderColor: "transparent",
                    borderRadius: cornerRadius,
                    backgroundColor: colors().subtle,
                    justifyContent: "flex-start",
                  }}
                  onPress={() => w.act(() => open(a()[0] as HelperKind))}
                >
                  <TileGlyph name={a()[3]} color={a()[4]} />
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Label style={{ fontWeight: "500" }}>{a()[1]}</Label>
                    <Label size={11} color={colors().muted} wrap>
                      {a()[2]}
                    </Label>
                  </View>
                  <Glyph
                    name="chevron-right"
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
        <Each of={p.example ? [] : Object.keys(r().bodyDynamic || {})} key={(id) => id}>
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
          {p.example ? "示例保留占位符原文。" : "每次发送生成，JSON 字符串值须加引号。"}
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
        <If when={!p.example}>{() => <>
        <Label bold>共享函数</Label>
        <Label color={colors().muted}>供前后置脚本调用</Label>
        <Each
          of={(w.project()?.settings?.functions || []) as RecordData[]}
          key={(v) => v.name}
        >
          {(v) => (
            <Label style={{ fontFamily: codeFontFamily }}>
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
        </>}</If>
      </View>
    );
  }
  const tallRail = () => !p.example && !p.compactRail && locale() !== "en" &&
    (p.railHeight || 0) >= 114 && (p.containerWidth || 0) >= 480;
  const railButton = (compact: boolean, onPress?: () => void) => (
    <Button
      id={p.example ? "example-helper-toggle" : "raw-helper-toggle"}
      title="参数助手"
      expanded={p.open}
      bind={(v) => (rail = v)}
      style={
        compact
          ? { width: 24, height: 24, paddingHorizontal: 0, alignSelf: "flex-start" }
          : {
              width: tallRail() ? 46 : p.example ? 36 : 34,
              flexDirection: "column",
              height: "100%",
              paddingHorizontal: 0,
              borderLeftWidth: 1,
              borderColor: colors().line,
              borderRadius: 0,
              backgroundColor: colors().panel,
            }
      }
      onPress={onPress}
    >
      <Glyph
        name={p.example
          ? (p.open ? "chevron-right" : "chevron-left")
          : (p.open ? "panel-collapse" : "panel-expand")}
        size={14}
        color={colors().secondary}
      />
      <If when={(!!p.example || tallRail()) && !compact && !p.compactRail}>
        {() => (
          <Label wrap size={14} color={colors().secondary} style={{ textAlign: "center", lineHeight: 18 }}>
            {Array.from(caption("参数助手")).join("\n")}
          </Label>
        )}
      </If>
    </Button>
  );
  return (
    <View style={{ ...row, alignItems: "stretch", minWidth: 0, flexShrink: 0 }}>
      <If when={p.compactRail && !tabbed()} else={
        <If when={!p.open || !tabbed()}>{() => railButton(false, p.toggle)}</If>
      }>
        {() => (
          <DropdownPopover
            open={p.open}
            onOpenChange={({ open }) => { if (open !== p.open) p.toggle(); }}
            placement="top"
            align="end"
            trigger={railButton(true)}
            popupStyle={{ width: Math.min(300, windowSize().width - 24), padding: 12 }}
          >
            <Scroll
              testID={p.example ? "example-helper-panel" : "raw-helper-panel"}
              accessibilityLabel="参数助手内容"
              style={{ maxHeight: Math.min(260, windowSize().height * 0.44) }}
            >
              {dynamic()}
            </Scroll>
          </DropdownPopover>
        )}
      </If>
      <If when={p.open && (!p.compactRail || tabbed())}>
        {() => (
          <View
            testID={p.example ? "example-helper-panel" : "raw-helper-panel"}
            accessibilityLabel="参数助手内容"
            style={{
              width: tabbed()
                ? dictionaryWidth()
                : availablePanelWidth(
                    Math.min(230, Math.floor(windowSize().width * 0.44)),
                  ),
              minHeight: 0,
              borderLeftWidth: 1,
              borderColor: colors().line,
              paddingHorizontal: 12,
              paddingVertical: 12,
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
                      scrollable
                      items={[
                        { key: "dictionary", label: "字典库", id: "raw-tab-dictionary" },
                        { key: "dynamic", label: "动态值", id: "raw-tab-dynamic" },
                      ]}
                      selected={tab()}
                      onSelect={tab.set}
                    />
                    {railButton(true, p.toggle)}
                  </View>
                  <If
                    when={tab() === "dictionary"}
                    else={
                      <Scroll
                        testID="raw-helper-dynamic"
                        style={{ flex: 1, minHeight: 0, padding: 4, paddingBottom: p.example ? 52 : 4 }}
                      >
                        {dynamic()}
                      </Scroll>
                    }
                  >
                    {() => (
                      <View style={{ flex: 1, minHeight: 0, gap: 4 }}>
                        <SearchField
                          id="raw-dictionary-search"
                          label="搜索参数、备注或描述"
                          placeholder="参数/备注/描述"
                          height={32}
                          iconSize={12}
                          value={filter()}
                          change={filter.set}
                          style={{ backgroundColor: colors().bg }}
                        />
                        <Scroll style={{ flex: 1, minHeight: 0, padding: 4 }}>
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
                                  paddingHorizontal: 8,
                                  justifyContent: "space-between",
                                  gap: 8,
                                }}
                                onPress={() => w.act(() => insertEntry(v()))}
                              >
                                <Label size={14} style={{ flexShrink: 1, minWidth: 0 }}>
                                  {v().key}
                                </Label>
                                <Label
                                  size={14}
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
                                style={{ padding: 8 }}
                              >
                                {entries().length
                                  ? "没有匹配的字典参数"
                                  : "当前项目暂无字典参数"}
                              </Label>
                            )}
                          </If>
                        </Scroll>
                        <View testID="raw-dictionary-footer" style={{ ...row, flexWrap: "wrap", justifyContent: "space-between",
                          paddingTop: 8, paddingLeft: 4,
                          paddingRight: p.example ? 44 : 4, flexShrink: 0, gap: 4 }}>
                          <Button id="raw-open-dictionary" label={caption("字典库")} icon="dictionary"
                            size={14} style={{ height: 27, paddingHorizontal: 4 }} onPress={() => library.set(true)} />
                          <DropdownPopover placement="top" align="end" open={help()} onOpenChange={(event) => help.set(event.open)}
                            popupStyle={{ width: Math.min(250, windowSize().width - 24), padding: 12 }}
                            trigger={<Button id="raw-dictionary-help" label={caption("如何使用？")} size={14}
                              style={{ height: 27, paddingHorizontal: 4 }} />}>
                            <Label wrap size={14} color={colors().secondary}>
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
