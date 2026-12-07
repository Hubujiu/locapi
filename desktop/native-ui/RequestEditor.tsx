import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { endpointMethods } from "../../src/shared/http-methods.js";
import { httpTimingRows } from "../../src/shared/http-timing-view.js";
import { httpMethodColor } from "./http-method-colors";
import { requestParameterItems } from "../../src/shared/http-request-tab-model.js";
import { assumedHTTPSNote } from "../../src/shared/import-notes.js";
import { BodySelector } from "./BodySelector";
import { DebugForm } from "./DebugForm";
import { DebugPairs } from "./DebugPairs";
import {
  RequestExampleList,
  DebugExamples,
  GraphQLExamples,
} from "./RequestExamples";
import { RequestAuth } from "./RequestAuth";
import { ResponseBody } from "./ResponseBody";
import { ResponseEvidence, PendingResponse } from "./ResponseEvidence";
import { isPopulatedHTTPResponse } from "../../src/shared/http-response-presentation.js";
import { httpResponseCookieLines, httpResponseHeaderRows } from "../../src/shared/http-response-headers.js";
import { RequestChecks } from "./RequestChecks";
import { DesignPairs } from "./DesignPairs";
import { usesDesignPathDraft } from "../../src/shared/design-path-model.js";
import { DictionaryParameter } from "./DictionaryParameter";
import {
  cleanup,
  computed,
  effect,
  PanResponder,
  reduceMotion,
  Scroll,
  Text,
  View,
  signal,
  windowSize,
  type JSX,
  type ViewRef,
} from "nsh";
import { BinaryBody, GraphQLBody } from "./BodyFields";
import { adjacentTab } from "./DesignTabs";
import { RequestModes } from "./RequestModes";
import { LoadWorkspace } from "./LoadWorkspace";
import {
  RequestToolbar,
  requestModeWidth,
  type RequestPanel,
} from "./RequestToolbar";
import { RequestPanels } from "./RequestPanels";
import { RequestActions } from "./RequestActions";
import { BodyEditor } from "./BodyEditor";
import { RawHelper } from "./RawHelper";
import {
  Button,
  Choice,
  DropdownArrow,
  DropdownItem,
  DropdownMenu,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  points,
  colors,
  options,
  row,
} from "./controls";
import type { RecordData, Workspace } from "./workspace";
import { codeMarks } from "./code-colors";

const responses = [
  "实时响应",
  "响应头",
  "Cookie",
  "响应示例",
  "实际请求",
  "控制台",
  "可视化",
  "脚本视图",
  "断言结果",
  "提取变量",
];
export function Strip(p: {
  items: { key: string; label: string; count?: number }[];
  current: string;
  choose: (id: string) => void;
  prefix: string;
  height?: number;
  gap?: number;
  label?: string;
}) {
  const viewport = signal(0),
    scrollWidth = signal(0),
    scroll = signal(0),
    widths = signal<Record<string, number>>({});
  const gap = p.gap ?? 5;
  const title = (item: (typeof p.items)[number]) =>
    caption(item.label) + (item.count == null ? "" : " (" + item.count + ")");
  const overflowLabel = () => caption(p.prefix === "response-" ? "更多响应标签" : "更多请求参数标签");
  const refs = new Map<string, ViewRef>();
  const overflowOpen = signal(false);
  const focusRequest = signal<string>();
  let scroller: import("nsh").ScrollRef | undefined;
  let menuSelection: string | undefined;
  const positions = computed(() => {
    let start = 0;
    return p.items.map((item) => {
      const size = widths()[item.key] || 0;
      const end = start + size;
      const position = { item, start, end, size };
      start = end + gap;
      return position;
    });
  });
  const total = () => positions().at(-1)?.end ?? 0;
  const ready = () => scrollWidth() > 0 && positions().every(({ size }) => size > 0);
  const more = () => viewport() > 0 && total() > viewport() + 1;
  const trailingSpace = () => {
    const last = positions().at(-1);
    return more() && last ? Math.max(0, scrollWidth() - last.size - gap) : 0;
  };
  function reveal(key: string) {
    if (!ready() || !scroller) return;
    const tabs = positions();
    const selected = tabs.findIndex(({ item }) => item.key === key);
    let start = 0;
    if (more() && selected >= 0) {
      let first = selected;
      while (first > 0 && tabs[selected].end - tabs[first - 1].start <= scrollWidth() + 1)
        first--;
      start = tabs[first].start;
    }
    scroller.scrollTo({ x: start, animated: false });
  }
  effect(() => {
    const key = p.current;
    if (!ready() || !viewport()) return;
    const timer = setTimeout(() => reveal(key), 16);
    cleanup(() => clearTimeout(timer));
  });
  function measure(key: string, size: number) {
    if (widths()[key] !== size) widths.set({ ...widths(), [key]: size });
  }
  const clipped = computed(() => ready() && more()
    ? positions().filter(({ start, end }) => start < scroll() - 1 || end > scroll() + scrollWidth() + 1)
        .map(({ item }) => item)
    : []);
  const hidden = (key: string) => clipped().some((item) => item.key === key);
  effect(() => {
    const key = focusRequest();
    if (!key || p.current !== key || !ready() || hidden(key)) return;
    const timer = setTimeout(() => {
      refs.get(key)?.focus();
      focusRequest.set(undefined);
    }, 24);
    cleanup(() => clearTimeout(timer));
  });
  function select(key: string, focus = false) {
    p.choose(key);
    if (focus) {
      focusRequest.set(key);
      requestAnimationFrame(() => reveal(key));
    }
  }
  function move(event: string, value: string) {
    const target = adjacentTab(
      p.items.map((item) => item.key),
      value,
      event,
    );
    if (target) select(target, true);
  }
  return (
    <View
      onLayout={(e) => viewport.set(e.bounds.size.width)}
      style={{
        ...row,
        height: p.height || 43,
        borderBottomWidth: 1,
        borderColor: colors().line,
        minWidth: 0,
      }}
    >
      <Scroll
        ref={(v) => (scroller = v)}
        onLayout={(e) => scrollWidth.set(e.bounds.size.width)}
        horizontal
        scrollbar={false}
        onScroll={(e) => scroll.set(e.offset.x)}
        style={{ flex: 1, minWidth: 0, height: "100%" }}
      >
        <View
          role="tablist"
          accessibilityLabel={
            p.label || (p.prefix === "param-" ? "请求参数" : "响应视图")
          }
          style={{ ...row, height: "100%", gap }}
        >
          <Each of={p.items} key={(x) => x.key}>
            {(item) => (
              <View
                onLayout={(e) => measure(item().key, e.bounds.size.width)}
                accessibilityElementsHidden={hidden(item().key)}
                style={{
                  height: "100%",
                  opacity: hidden(item().key) ? 0 : 1,
                  pointerEvents: hidden(item().key) ? "none" : "auto",
                  justifyContent: "center",
                  borderBottomWidth: 2,
                  borderBottomColor:
                    p.current === item().key ? colors().blue : "transparent",
                }}
              >
                <Button
                  id={p.prefix + item().key}
                  title={title(item())}
                  role="tab"
                  tabStop={p.current === item().key}
                  selected={p.current === item().key}
                  bind={(v) => refs.set(item().key, v)}
                  onKey={(k) => move(k, item().key)}
                  style={{
                    paddingHorizontal: 8,
                    backgroundColor: "transparent",
                    maxWidth: viewport() > 0 ? Math.max(56, viewport() - 34) : undefined,
                  }}
                  onPress={() => select(item().key)}
                >
                  <Label
                    size={14}
                    bold={p.current === item().key}
                    color={
                      p.current === item().key
                        ? colors().blue
                        : colors().secondary
                    }
                  >
                    {caption(item().label)}
                    <If when={item().count != null}>
                      {() => (
                        <Text
                          style={{
                            color: colors().green,
                            fontSize: points(12),
                          }}
                        >
                          {" (" + item().count + ")"}
                        </Text>
                      )}
                    </If>
                  </Label>
                </Button>
              </View>
            )}
          </Each>
          <If when={trailingSpace() > 0}>
            {() => <View style={{ width: trailingSpace(), flexShrink: 0 }} />}
          </If>
        </View>
      </Scroll>
      <If when={more()}>
        {() => (
          <DropdownMenu
            align="end"
            offset={4}
            margin={8}
            onOpenChange={(event) => overflowOpen.set(event.open)}
            onClose={() => {
              const target = menuSelection;
              menuSelection = undefined;
              if (target) requestAnimationFrame(() => select(target, true));
            }}
            trigger={
              <Button
                id={p.prefix + "overflow"}
                title={overflowLabel()}
                icon="more"
                tooltip={overflowOpen() ? false : undefined}
                style={{ width: 34 }}
              />
            }
            popupStyle={{
              backgroundColor: colors().surface,
              borderWidth: 1,
              borderColor: colors().edge,
              borderRadius: cornerRadius,
              minWidth: 142,
              padding: 4,
            }}
          >
            <Each of={clipped()} key={(item) => item.key}>
              {(item) => (
                <DropdownItem
                  testID={p.prefix + "more-" + item().key}
                  role="menuitemradio"
                  checked={p.current === item().key}
                  accessibilityLabel={title(item())}
                  onSelect={() => {
                    menuSelection = item().key;
                  }}
                  style={{ paddingHorizontal: 9, paddingVertical: 6 }}
                >
                  <Label
                    color={
                      p.current === item().key ? colors().blue : colors().text
                    }
                  >
                    {title(item())}
                  </Label>
                </DropdownItem>
              )}
            </Each>
          </DropdownMenu>
        )}
      </If>
    </View>
  );
}

function Pairs(p: {
  w: Workspace;
  group: string;
  rows: RecordData[];
  write: (next: RecordData[]) => void;
  keyField?: string;
  valueField?: string;
}) {
  const dialog = signal<{ mode: "define" | "choose"; index: number } | null>(
    null,
  );
  const key = p.keyField || "key",
    value = p.valueField || "value";
  function patch(index: number, data: RecordData) {
    const next = p.rows.slice();
    next[index] = { ...next[index], ...data };
    p.write(next);
  }
  return (
    <Scroll style={{ flex: 1, backgroundColor: colors().bg, padding: 8 }}>
      <View style={{ ...row, gap: 8, height: 30 }}>
        <Label color={colors().muted} style={{ flex: 1 }}>
          {caption("参数名")}
        </Label>
        <Label color={colors().muted} style={{ flex: 1 }}>
          {caption("参数值")}
        </Label>
      </View>
      <Each of={p.rows.map((_, i) => i)} key={(i) => i}>
        {(i) => (
          <View style={{ ...row, marginBottom: 5, gap: 6 }}>
            <Button
              title={p.rows[i()]?.enabled === false ? "启用参数" : "停用参数"}
              label={p.rows[i()]?.enabled === false ? "□" : "✓"}
              selected={p.rows[i()]?.enabled !== false}
              style={{ width: 24, height: 24, paddingHorizontal: 0 }}
              onPress={() =>
                patch(i(), { enabled: p.rows[i()]?.enabled === false })
              }
            />
            <Field
              label={caption("参数名")}
              value={String(p.rows[i()]?.[key] || "")}
              change={(v) => patch(i(), { [key]: v })}
              style={{ flex: 1 }}
            />
            <Field
              label={caption("参数值")}
              value={String(p.rows[i()]?.[value] ?? "")}
              change={(v) => patch(i(), { [value]: v })}
              style={{ flex: 1 }}
            />
            <Button
              title={"定义参数 " + (p.rows[i()]?.[key] || i() + 1)}
              icon="settings"
              onPress={() => dialog.set({ mode: "define", index: i() })}
            />
            <Button
              title={"为参数 " + (i() + 1) + " 选择字典项"}
              icon="dictionary"
              onPress={() => dialog.set({ mode: "choose", index: i() })}
            />
            <Button
              title={caption("移除参数")}
              icon="close"
              onPress={() => p.write(p.rows.filter((_, j) => j !== i()))}
            />
          </View>
        )}
      </Each>
      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
        <Button
          label={caption("＋ 添加参数")}
          outline
          onPress={() =>
            p.write([...p.rows, { [key]: "", [value]: "", enabled: true }])
          }
          style={{ alignSelf: "flex-start" }}
        />
        <Button
          label="从字典添加"
          icon="dictionary"
          onPress={() => dialog.set({ mode: "choose", index: -1 })}
        />
      </View>
      <If when={dialog()}>
        {() => (
          <DictionaryParameter
            w={p.w}
            group={p.group}
            index={dialog()!.index}
            mode={dialog()!.mode}
            close={() => dialog.set(null)}
          />
        )}
      </If>
    </Scroll>
  );
}
function RequestFields(p: { w: Workspace }) {
  const current = () => p.w.current()!;
  const kind = () => p.w.parameter();
  if (kind() === "assertions" || kind() === "extract")
    return <RequestChecks w={p.w} group={kind() as "assertions" | "extract"} />;
  if (["headers", "query", "cookies"].includes(kind()))
    return (
      <DebugPairs w={p.w} group={kind() as "headers" | "query" | "cookies"} />
    );
  if (kind() === "auth")
    return (
      <Scroll style={{ flex: 1 }}>
        <RequestAuth w={p.w} />
      </Scroll>
    );
  if (kind() === "path" && usesDesignPathDraft(p.w.project(), current()))
    return (
      <Scroll style={{ flex: 1, padding: 8 }}>
        <DesignPairs w={p.w} group="path" debug />
      </Scroll>
    );
  if (kind() === "path")
    return (
      <Pairs
        w={p.w}
        group="path"
        rows={current().path || []}
        write={(path) => p.w.edit({ path })}
      />
    );
  return <RequestExampleList w={p.w} />;
}
function Response(p: {
  w: Workspace;
  split: boolean;
  changeSplit: (value: boolean) => void;
}) {
  const selected = () => p.w.responseTab(),
    pending = () => p.w.sendingCurrent(),
    result = () => pending() ? undefined : p.w.activeResult();
  const statusInk = () => {
    const code = Number(result()?.status);
    if (result()?.cancelled) return colors().muted;
    if (code >= 400) return colors().red;
    if (code >= 300) return colors().amber;
    if (code >= 200) return colors().green;
    return result()?.error ? colors().red : colors().muted;
  };
  const statusLabel = () => {
    if (result()?.cancelled) return caption("已取消");
    const status = result()?.status;
    const custom = p.w.project()?.statusCodes?.find(
      (item: RecordData) => item.httpHint === true && String(item.code) === String(status),
    )?.label;
    return [status || (result()?.error ? caption("请求失败") : ""), custom]
      .filter(Boolean)
      .join(" ");
  };
  const statusDescription = () => String(result()?.statusText || "").trim();
  const height = signal(0);
  const idle = () => !result() && !p.w.running();
  const compactIdle = () =>
    idle() && height() > 0 && height() < 160 &&
    ["实时响应", "响应头", "Cookie"].includes(selected());
  const parked = () =>
    idle() && selected() === "实时响应" &&
    windowSize().width >= 1000 && windowSize().height >= 830;
  const tabs = () =>
    [
      ...responses,
      ...(result()?.subrequests?.length ? ["脚本子请求"] : []),
    ].map((k) => ({
      key: k,
      label: k,
      count: k === "响应头"
        ? httpResponseHeaderRows(result())?.length
        : k === "Cookie"
          ? httpResponseCookieLines(result())?.length
          : undefined,
    }));
  effect(() => {
    if (selected() === "脚本子请求" && !result()?.subrequests?.length)
      p.w.responseTab.set("实时响应");
  });
  const active = () =>
    tabs().some((t) => t.key === selected()) ? selected() : "实时响应";
  const width = signal(850);
  const layoutMenu = signal(false);
  function panel() {
    const section = active(),
      res = result();
    if (pending()) return <PendingResponse w={p.w} section={section} />;
    if (section === "响应示例")
      return p.w.current()?.graphqlEditorVersion === 1 ||
        p.w.current()?.graphqlVariableTemplate !== undefined ? (
        <GraphQLExamples w={p.w} />
      ) : (
        <DebugExamples w={p.w} />
      );
    if (!res) return <PendingResponse w={p.w} section={section} compactLayout={compactIdle()} />;
    if (section === "实时响应" && isPopulatedHTTPResponse(res))
      return <ResponseBody w={p.w} result={res} />;
    return <ResponseEvidence w={p.w} result={res} section={section} />;
  }
  return (
    <View
      onLayout={(event) => height.set(event.bounds.size.height)}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        paddingHorizontal: 16,
        backgroundColor: colors().bg,
      }}
    >
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{
          ...row,
          borderBottomWidth: result() ? 1 : 0,
          borderColor: colors().line,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Strip
            items={tabs()}
            current={active()}
            choose={p.w.responseTab.set}
            prefix="response-"
            gap={9}
            height={result() ? 44 : 43}
          />
        </View>
        <If when={!!result()}>
          {() => (
            <View
              accessibilityLabel="响应指标"
              style={{ ...row, gap: width() < 300 ? 4 : 8, paddingLeft: 4 }}
            >
              <View
                testID="http-response-status"
                focusable={!!statusDescription()}
                accessibilityLabel={statusLabel()}
                accessibilityDescription={statusDescription() || undefined}
                tooltip={statusDescription() ? (
                  <TooltipBubble text={[statusLabel(), statusDescription()].join(" · ")} wrap maxWidth={320} />
                ) : undefined}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: statusInk() + "55",
                  backgroundColor: statusInk() + "16",
                }}
                focusVisibleStyle={{ outlineWidth: 2, outlineColor: statusInk() }}
              >
                <Label bold size={12} color={statusInk()}>{statusLabel()}</Label>
              </View>
              <If when={Number.isFinite(result()!.duration)}>
                {() =>
                  result()!.timing ? (
                    <DropdownMenu
                      align="end"
                      popupStyle={{ width: 270, padding: 10 }}
                      trigger={
                        <View
                          testID="http-response-timing"
                          role="button"
                          focusable
                          accessibilityLabel={caption("查看分阶段网络耗时")}
                          style={{
                            ...row,
                            gap: 3,
                            paddingHorizontal: 5,
                            paddingVertical: 2,
                            borderRadius: cornerRadius,
                            cursor: "pointer",
                          }}
                          hoverStyle={{ backgroundColor: colors().subtle }}
                          focusVisibleStyle={{
                            outlineWidth: 2,
                            outlineColor: colors().blue,
                          }}
                        >
                          <Label size={11} color={colors().muted}>
                            {result()!.duration} ms
                          </Label>
                        </View>
                      }
                    >
                      <View testID="http-timing-breakdown" style={{ gap: 6 }}>
                        <View
                          style={{
                            ...row,
                            justifyContent: "space-between",
                            paddingBottom: 5,
                            borderBottomWidth: 1,
                            borderColor: colors().line,
                          }}
                        >
                          <Label bold size={12}>
                            {caption("网络耗时明细")}
                          </Label>
                          <Label size={11} color={colors().muted}>
                            {result()!.timing.reusedConnection
                              ? caption("复用连接")
                              : caption("新建连接")}
                          </Label>
                        </View>
                        <Each
                          of={httpTimingRows(result()!.timing)}
                          key={(item) => item.key}
                        >
                          {(item) => (
                            <View
                              testID={"http-timing-phase-" + item().key}
                              style={{ ...row, justifyContent: "space-between", gap: 8 }}
                            >
                              <Label size={12} color={colors().secondary}>
                                {caption(item().label)}
                              </Label>
                              <Label
                                size={12}
                                color={
                                  item().status === "measured"
                                    ? colors().text
                                    : colors().muted
                                }
                              >
                                {caption(item().valueText)}
                              </Label>
                            </View>
                          )}
                        </Each>
                        <View
                          style={{
                            ...row,
                            justifyContent: "space-between",
                            paddingTop: 5,
                            borderTopWidth: 1,
                            borderColor: colors().line,
                          }}
                        >
                          <Label bold size={12}>
                            {caption("总耗时")}
                          </Label>
                          <Label bold size={12}>
                            {result()!.timing.totalMs} ms
                          </Label>
                        </View>
                      </View>
                    </DropdownMenu>
                  ) : (
                    <Label size={11} color={colors().muted}>
                      {result()!.duration} ms
                    </Label>
                  )
                }
              </If>
              <If when={Number.isFinite(result()!.size)}>
                {() => <Label size={11} color={colors().muted}>{result()!.size} B</Label>}
              </If>
            </View>
          )}
        </If>
      </View>
      <Each
        of={[
          JSON.stringify([
            p.w.project()?.id,
            p.w.selected(),
            active(),
            pending(),
          ]),
        ]}
        key={(key) => key}
      >
        {() => <Each of={[result() || null]}>{() => panel()}</Each>}
      </Each>
      <View
        style={
          compactIdle()
            ? { position: "absolute", right: 10, bottom: 4 }
            : parked()
            ? { position: "absolute", right: p.split ? 10 : 26, bottom: 41 }
            : {
                ...row,
                justifyContent: "flex-end",
                height: 40,
                paddingRight: 10,
              }
        }
      >
        <DropdownMenu
          placement="left"
          align="center"
          offset={12}
          open={layoutMenu()}
          onOpenChange={(event) => layoutMenu.set(event.open)}
          trigger={
            <View
              role="button"
              focusable
              accessibilityLabel={caption("响应区布局")}
              accessibilityState={{ expanded: layoutMenu(), hasPopup: true }}
              tooltip={layoutMenu() ? undefined : <TooltipBubble text={caption("响应区布局")} />}
              testID="response-layout"
              style={{
                width: 34,
                height: 32,
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                backgroundColor: colors().panel,
                alignItems: "center",
                justifyContent: "center",
              }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
            >
              <Glyph
                name={p.split ? "workspace-split" : "workspace-stack"}
                size={16}
              />
            </View>
          }
          popupStyle={{
            width: 128,
            padding: 4,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().bg,
            boxShadow: colors().shadow,
          }}
        >
          <Each of={["上下分屏", "左右分屏"]}>
            {(name, i) => (
              <DropdownItem
                accessibilityLabel={caption(name())}
                role="menuitemradio"
                checked={p.split === Boolean(i())}
                disabled={i() === 1 && windowSize().width < 760}
                onSelect={() => p.changeSplit(Boolean(i()))}
                style={{
                  ...row,
                  gap: 5,
                  minHeight: 39,
                  paddingHorizontal: 5,
                  borderRadius: cornerRadius,
                }}
              >
                <Glyph
                  name={i() ? "workspace-split" : "workspace-stack"}
                  size={16}
                />
                <Label
                  color={
                    p.split === Boolean(i()) ? colors().blue : colors().text
                  }
                >
                  {caption(name())}
                </Label>
              </DropdownItem>
            )}
          </Each>
        </DropdownMenu>
      </View>
    </View>
  );
}
function RequestButtonLabel(p: {
  label: string;
  pending?: boolean;
  primary?: boolean;
  compact?: boolean;
}) {
  return (
    <>
      <If when={p.pending}>
        {() => (
          <View
            testID="request-save-pending"
            accessibilityElementsHidden
            style={{
              width: p.compact ? 8 : 10,
              height: p.compact ? 8 : 10,
              borderRadius: p.compact ? 4 : 5,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              backgroundColor: colors().amberRing,
            }}
          >
            <View
              style={{
                width: p.compact ? 5 : 6,
                height: p.compact ? 5 : 6,
                borderRadius: 3,
                backgroundColor: colors().amber,
              }}
            />
          </View>
        )}
      </If>
      <Label
        color={
          p.primary ? "#ffffff" : p.pending ? colors().amberInk : colors().text
        }
        style={{ fontWeight: "600", flexShrink: 1 }}
      >
        {p.label}
      </Label>
    </>
  );
}

function RequestSplitButton(p: {
  id: "send" | "save";
  label: string;
  title: string;
  actions: { label: string; disabled?: boolean; run: () => void }[];
  width: number;
  primary?: boolean;
  disabled?: boolean;
  pending?: boolean;
  description?: string;
  onPress: () => void;
}) {
  const open = signal(false);
  const compact = () => p.width < 76;
  const arrowWidth = () => (compact() ? 22 : 26);
  const hoverBg = () =>
    p.primary
      ? colors().primaryHoverOverlay
      : p.pending
        ? colors().amberHover
        : colors().hover;
  const activeBg = () =>
    p.primary
      ? colors().primaryDownOverlay
      : p.pending
        ? colors().amberDown
        : colors().soft;
  const dividerColor = () =>
    p.primary
      ? colors().primaryDivider
      : p.pending
        ? colors().amberDivider
        : colors().edge;
  const borderColor = () =>
    p.primary
      ? colors().primaryEdge
      : p.pending
        ? colors().amberEdge
        : colors().edge;
  const focusRingColor = () =>
    p.primary ? "#ffffff" : p.pending ? colors().amber : colors().blue;
  const arrowColor = () =>
    p.primary
      ? "rgba(255,255,255,0.92)"
      : p.pending
        ? colors().amberInk
        : open()
          ? colors().text
          : colors().muted;
  return (
    <View
      testID={"request-" + p.id + "-action"}
      style={{
        ...row,
        width: p.width,
        height: 40,
        borderRadius: cornerRadius,
        overflow: "hidden",
        flexShrink: 0,
        backgroundColor: p.primary ? colors().blue : colors().surface,
        backgroundImage: p.primary
          ? colors().primarySurface
          : p.pending
            ? colors().amberSurface
            : undefined,
        boxShadow: p.primary
          ? colors().primaryShadow
          : p.pending
            ? colors().amberShadow
            : colors().chromeShadow,
      }}
    >
      <Button
        id={p.id}
        title={p.label}
        description={p.description}
        primary={p.primary}
        disabled={p.disabled}
        style={{
          flex: 1,
          height: 40,
          paddingHorizontal: 0,
          gap: compact() ? 3 : 5,
          borderRadius: 0,
          backgroundColor: "transparent",
        }}
        hoverStyle={{ backgroundColor: hoverBg() }}
        activeStyle={{
          backgroundColor: activeBg(),
          transform: [{ scale: 1 }],
        }}
        focusVisibleStyle={{
          outlineOffset: -2,
          outlineColor: focusRingColor(),
        }}
        onPress={p.onPress}
      >
        <RequestButtonLabel
          label={p.label}
          pending={p.pending}
          primary={p.primary}
          compact={compact()}
        />
      </Button>
      <DropdownMenu
        align="end"
        margin={0}
        open={open()}
        onOpenChange={(e) => open.set(e.open)}
        trigger={
          <Button
            title={p.title}
            expanded={open()}
            primary={p.primary}
            style={{
              width: arrowWidth(),
              height: 40,
              paddingHorizontal: 0,
              borderRadius: 0,
              backgroundColor: open() ? activeBg() : "transparent",
            }}
            hoverStyle={{ backgroundColor: open() ? activeBg() : hoverBg() }}
            activeStyle={{
              backgroundColor: activeBg(),
              transform: [{ scale: 1 }],
            }}
            focusVisibleStyle={{
              outlineOffset: -2,
              outlineColor: focusRingColor(),
            }}
          >
            <DropdownArrow open={open()} size={12} color={arrowColor()} />
          </Button>
        }
        popupStyle={{
          width: p.width,
          padding: 4,
          backgroundColor: colors().surface,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          boxShadow: colors().shadow,
        }}
      >
        <Each of={p.actions} key={(action) => action.label}>
          {(action) => (
            <DropdownItem
              accessibilityLabel={action().label}
              disabled={action().disabled}
              onSelect={() => {
                if (!action().disabled) action().run();
              }}
              style={{
                minHeight: 28,
                justifyContent: "center",
                padding: 4,
                borderRadius: cornerRadius,
              }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{ backgroundColor: colors().soft }}
            >
              <Label wrap size={12}>
                {action().label}
              </Label>
            </DropdownItem>
          )}
        </Each>
      </DropdownMenu>
      <View
        testID={"request-" + p.id + "-divider"}
        accessibilityElementsHidden
        style={{
          position: "absolute",
          right: arrowWidth(),
          top: 9,
          bottom: 9,
          width: 1,
          borderRadius: 1,
          backgroundColor: dividerColor(),
          pointerEvents: "none",
        }}
      />
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: borderColor(),
          pointerEvents: "none",
        }}
      />
    </View>
  );
}

function RequestEndpoint(p: {
  w: Workspace;
  stacked?: boolean;
  disabled?: boolean;
}) {
  const w = p.w;
  const r = () => w.current() || {};
  return (
    <View
      style={{
        ...row,
        borderWidth: 1,
        borderColor: colors().edge,
        borderRadius: cornerRadius,
        backgroundColor: colors().subtle,
        height: 40,
        ...(p.stacked
          ? { minHeight: 40, flexShrink: 0, alignSelf: "stretch" as const }
          : { flex: 1 }),
        minWidth: 100,
      }}
    >
      <Choice
        id="method"
        label="HTTP 方法"
        disabled={p.disabled || r().graphqlEditorVersion === 1}
        value={r().method || "GET"}
        options={options(endpointMethods)}
        change={(v) => w.edit({ method: v })}
        valueColor={httpMethodColor}
        style={{
          width: 118,
          height: 34,
          backgroundColor: colors().bg,
        }}
      />
      <Field
        id="url"
        disabled={p.disabled}
        revealStart
        label={caption("请求 URL")}
        value={r().url || ""}
        placeholder="输入请求地址，支持 {{变量}}"
        change={w.editURL}
        style={{
          flex: 1,
          minWidth: 40,
          height: 36,
          borderWidth: 0,
          backgroundColor: "transparent",
        }}
      />
      <If when={windowSize().width > 760}>
        {() => (
          <Choice
            disabled={p.disabled}
            label="HTTP 版本"
            value={r().httpVersion || "1.1"}
            options={[
              { value: "1.1", label: "http/1.1" },
              { value: "2", label: "http/2" },
            ]}
            change={(v) => w.edit({ httpVersion: v })}
            style={{ width: 94 }}
          />
        )}
      </If>
    </View>
  );
}

function HTTPRequestParameters(p: {
  w: Workspace;
  split: boolean;
  expanded?: boolean;
  expand?: (v: boolean) => void;
  items?: { key: string; label: string; count?: number }[];
}): JSX.Element {
  const w = p.w;
  const r = () => w.current() || {};
  const split = () => p.split;
  const wide = () => windowSize().width >= 1000 && !split();
  const helper = signal(false);
  let control:
    | { focus(): void; setSelection(start: number, end: number): void }
    | undefined;
  let bodySelection = { start: 0, end: 0 };
  effect(() => {
    void w.selected();
    bodySelection = { start: 0, end: 0 };
  });
  function focusBody(start: number, end = start) {
    control?.focus();
    control?.setSelection(start, end);
    bodySelection = { start, end };
  }
  const toggle = () => {
    p.expand?.(!p.expanded);
    setTimeout(() => control?.focus(), 0);
  };
  const setBody = (v: string) => w.edit({ body: v });
  const raw = () => ["json", "raw", "msgpack"].includes(r().bodyType || "none");
  const form = () => ["form-data", "urlencoded"].includes(r().bodyType);
  const paramItems = () =>
    requestParameterItems(r(), usesDesignPathDraft(w.project(), r()), caption);
  const config = () => r().bodyType === "json";
  const resize = () => p.expanded || !wide();
  return (
    <>
      <If when={!p.expanded}>
        {() => (
          <Strip
            items={p.items || paramItems()}
            current={w.parameter()}
            choose={w.parameter.set}
            prefix={p.items ? "load-param-" : "param-"}
            label="请求参数"
          />
        )}
      </If>
      <If when={w.parameter() !== "setup"}>
        {() => (
          <If
            when={w.parameter() === "body"}
            else={
              <Each
                of={[
                  JSON.stringify([
                    w.project()?.id,
                    w.selected(),
                    w.parameter(),
                  ]),
                ]}
                key={(id) => id}
              >
                {() => (
                  <If
                    when={w.parameter() === "graphql"}
                    else={
                      <If
                        when={
                          w.parameter() === "before" ||
                          w.parameter() === "after"
                        }
                        else={<RequestFields w={w} />}
                      >
                        {() => (
                          <RequestActions
                            w={w}
                            phase={w.parameter() as "before" | "after"}
                          />
                        )}
                      </If>
                    }
                  >
                    {() => <GraphQLBody w={w} />}
                  </If>
                )}
              </Each>
            }
          >
            {() => (
              <View style={{ flex: 1, minHeight: 0, paddingBottom: 12 }}>
                <If when={!p.expanded}>
                  {() => <BodySelector w={w} split={split()} />}
                </If>
                <If
                  when={raw()}
                  else={
                    <If
                      when={form()}
                      else={
                        <View
                          style={{
                            flex: 1,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <If
                            when={r().bodyType === "binary"}
                            else={
                              <View style={{ alignItems: "center", gap: 8 }}>
                                <Glyph
                                  name="body-empty"
                                  size={26}
                                  color={colors().muted}
                                />
                                <Label color={colors().muted}>
                                  {caption("当前请求未包含 Body")}
                                </Label>
                              </View>
                            }
                          >
                            {() => <BinaryBody w={w} />}
                          </If>
                        </View>
                      }
                    >
                      {() => (
                        <Each
                          of={[
                            JSON.stringify([
                              w.project()?.id,
                              w.selected(),
                              r().bodyType,
                            ]),
                          ]}
                          key={(key) => key}
                        >
                          {() => <DebugForm w={w} />}
                        </Each>
                      )}
                    </If>
                  }
                >
                  {() => (
                    <View style={{ flex: 1, minHeight: 0 }}>
                      <View
                        style={{
                          ...row,
                          height: 42,
                          borderWidth: 1,
                          borderColor: colors().line,
                          borderTopLeftRadius: cornerRadius,
                          borderTopRightRadius: cornerRadius,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Button
                          label={caption("基于数据结构生成")}
                          outline
                          size={12}
                          style={{
                            height: 28,
                            backgroundColor: colors().subtle,
                            minWidth: 153,
                          }}
                          onPress={() => w.act(w.generateBody)}
                        />
                        <View style={{ flex: 1 }} />
                        <Button
                          id="format-json"
                          label={caption("美化")}
                          onPress={() =>
                            w.act(() =>
                              setBody(
                                JSON.stringify(
                                  JSON.parse(r().body || ""),
                                  null,
                                  wide() && !p.expanded ? 4 : 2,
                                ),
                              ),
                            )
                          }
                        />
                        <View style={{ width: 80 }} />
                      </View>
                      <View
                        style={{
                          ...row,
                          flex: 1,
                          minHeight: 0,
                          alignItems: "stretch",
                        }}
                      >
                        <View
                          style={{
                            flex: 1,
                            minWidth: 0,
                            borderWidth: 1,
                            borderTopWidth: 0,
                            borderBottomWidth: 0,
                            borderColor: colors().line,
                          }}
                        >
                          <BodyEditor
                            bind={(c) => {
                              control = c;
                            }}
                            owner={() => w.selected()}
                            value={r().body || ""}
                            language={config() ? "json" : "text"}
                            font={resize() ? 13 : 12}
                            line={resize() ? 18 : 16}
                            decorations={
                              config()
                                ? codeMarks(
                                    r().body || "",
                                    !resize() ? "debug" : "design",
                                  )
                                : []
                            }
                            onInput={setBody}
                            onSelection={(start, end) => {
                              bodySelection = { start, end };
                            }}
                            onFocus={() => {}}
                            onBlur={() => {}}
                            onLayout={() => {}}
                            style={{
                              flex: 1,
                              backgroundColor: colors().bg,
                            }}
                            styles={{
                              content: {
                                backgroundColor: colors().bg,
                                color: colors().text,
                                padding: resize() ? 10 : 0,
                              },
                              gutter: {
                                width: wide() ? 62 : 42,
                                alignItems: "flex-end",
                                paddingRight: wide() ? 24 : 9,
                                borderRightWidth: 1,
                                borderRightColor: colors().line,
                                backgroundColor: colors().bg,
                              },
                              lineNumber: { color: colors().muted },
                              activeLineNumber: { color: colors().muted },
                            }}
                          />
                          <If when={!!p.expand}>
                            {() => (
                              <Button
                                id="expand-body"
                                title={p.expanded ? "收起编辑器" : "展开编辑器"}
                                icon="editor-expand"
                                size={14}
                                onPress={toggle}
                                style={{
                                  position: "absolute",
                                  top: 0,
                                  right: 10,
                                  width: 26,
                                  height: 24,
                                  paddingHorizontal: 0,
                                }}
                              />
                            )}
                          </If>
                        </View>
                        <RawHelper
                          w={w}
                          expanded={!!p.expanded}
                          split={split()}
                          open={helper()}
                          toggle={() => helper.set(!helper())}
                          selection={() => bodySelection}
                          focus={focusBody}
                        />
                      </View>
                    </View>
                  )}
                </If>
              </View>
            )}
          </If>
        )}
      </If>
    </>
  );
}

const paneDividerSize = 8;

function ResponsePaneDivider(p: {
  sideBySide: boolean;
  value: number;
  min: number;
  max: number;
  change: (value: number) => void;
}) {
  const dragging = signal(false);
  let handle: ViewRef | undefined;
  let start = 0;
  const drag = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      start = p.value;
      dragging.set(true);
    },
    onPanResponderMove: (_event, gesture) => {
      p.change(start + (p.sideBySide ? gesture.dx : gesture.dy));
    },
    onPanResponderRelease: () => dragging.set(false),
    onPanResponderTerminate: () => dragging.set(false),
  });
  const decrease = () => (p.sideBySide ? "ArrowLeft" : "ArrowUp");
  const increase = () => (p.sideBySide ? "ArrowRight" : "ArrowDown");
  const hint = () =>
    caption(p.sideBySide ? "左右拖动调整分栏宽度" : "上下拖动调整面板高度");
  return (
    <View
      {...drag.panHandlers}
      ref={(node) => (handle = node)}
      testID="request-response-divider"
      role="adjustable"
      accessibilityLabel={caption("调整请求与响应区域")}
      accessibilityDescription={hint()}
      accessibilityValue={{ min: p.min, max: p.max, now: p.value }}
      focusable
      tooltip={dragging() ? undefined : <TooltipBubble text={hint()} />}
      onPress={() => handle?.focus()}
      captureKeys={[decrease(), increase(), "Home", "End"]}
      onKeyDown={(e) => {
        if (e.key === "Home") p.change(p.min);
        if (e.key === "End") p.change(p.max);
        if (e.key === decrease()) p.change(p.value - 16);
        if (e.key === increase()) p.change(p.value + 16);
      }}
      style={{
        width: p.sideBySide ? paneDividerSize : "100%",
        height: p.sideBySide ? "100%" : paneDividerSize,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        cursor: p.sideBySide ? "ew-resize" : "ns-resize",
        backgroundColor: dragging() ? colors().soft : colors().panel,
        transitionProperty: reduceMotion() ? "none" : "background-color",
        transitionDuration: reduceMotion() ? 0 : 120,
      }}
      hoverStyle={{ backgroundColor: colors().hover }}
      focusVisibleStyle={{
        outlineWidth: 2,
        outlineColor: colors().blue,
        outlineOffset: -2,
      }}
    >
      <View
        accessibilityElementsHidden
        style={{
          pointerEvents: "none",
          width: p.sideBySide ? 2 : 26,
          height: p.sideBySide ? 26 : 2,
          borderRadius: 2,
          backgroundColor: dragging() ? colors().blue : colors().muted,
        }}
      />
    </View>
  );
}

export function RequestEditor(p: {
  createPlan: () => void;
  saveAll: () => Promise<void>;
  w: Workspace;
  expanded: boolean;
  expand: (v: boolean) => void;
  popup: (name: string) => void;
  split: boolean;
  changeSplit: (value: boolean) => void;
}) {
  const split = () => p.split && windowSize().width >= 760;
  const actionWidth = () => (windowSize().width < 630 ? 66 : 94);
  const w = p.w,
    r = () => w.current() || {};
  const requestNeedsSave = computed(() => w.requestUnsaved(w.selected()));
  const saveDescription = () =>
    caption(
      w.saving() ? "正在保存项目" : requestNeedsSave() ? "未保存" : "已保存",
    );
  const panel = signal<{ kind: RequestPanel; id: string; opener?: any }>();
  function openPanel(kind: RequestPanel, opener?: any) {
    panel.set({ kind, id: w.selected(), opener });
  }
  function closePanel() {
    const opener = panel()?.opener;
    panel.set(undefined);
    requestAnimationFrame(() => opener?.focus());
  }
  effect(() => {
    const active = panel();
    if (active && active.id !== w.selected()) panel.set(undefined);
  });
  const editorWidth = signal(0);
  const compactToolbar = () => editorWidth() > 0 && editorWidth() < 650;
  const stackedURL = () => editorWidth() > 0 && editorWidth() < 320;
  const paneSize = signal({ width: 0, height: 0 });
  const widthShare = signal(0.5);
  const heightShare = signal<number>();
  const sharedSize = () =>
    Math.max(
      0,
      Math.floor((split() ? paneSize().width : paneSize().height) - paneDividerSize),
    );
  const requestMin = () =>
    Math.min(split() ? 216 : 112, Math.floor(sharedSize() * 0.33));
  const requestMax = () =>
    sharedSize() - Math.min(split() ? 248 : 176, Math.floor(sharedSize() * 0.45));
  const clampRequest = (value: number) =>
    Math.max(requestMin(), Math.min(requestMax(), Math.round(value)));
  function requestSize() {
    if (split()) return clampRequest(sharedSize() * widthShare());
    const share = heightShare();
    if (share === undefined && windowSize().width >= 1000) {
      return clampRequest(Math.max(185, Math.round(windowSize().height * 0.323)) + 43);
    }
    return clampRequest(sharedSize() * (share ?? 0.44));
  }
  function resizeRequest(value: number) {
    const size = sharedSize();
    if (!size) return;
    (split() ? widthShare : heightShare).set(clampRequest(value) / size);
  }
  const sizedRequest = () => !p.expanded && sharedSize() > 0;
  return (
    <View
      onLayout={(e) => editorWidth.set(e.bounds.size.width)}
      style={{ flex: 1, minWidth: 0, backgroundColor: colors().bg }}
    >
      <If when={!p.expanded}>
        {() => (
          <View style={{ paddingHorizontal: 16 }}>
            <Scroll
              horizontal
              scrollbar={false}
              style={{ height: compactToolbar() ? 80 : 56, flexGrow: 0, flexShrink: 0 }}
            >
              <View
                style={{
                  ...row,
                  height: compactToolbar() ? 80 : 56,
                  gap: 6,
                  width: compactToolbar() ? Math.max(0, editorWidth() - 32) : Math.max(
                    editorWidth() - 32,
                    requestModeWidth() +
                      (windowSize().width >= 1090 ? 465 : 430),
                  ),
                }}
              >
                <RequestToolbar
                  w={w}
                  compact={compactToolbar()}
                  open={openPanel}
                  share={() => p.popup("share")}
                />
              </View>
            </Scroll>
            <If
              when={
                w.mode() === "调试" &&
                /^https:\/\//i.test(r().url) &&
                r().importNotes?.includes(assumedHTTPSNote)
              }
            >
              {() => <Label wrap>{assumedHTTPSNote}</Label>}
            </If>
            <If when={w.mode() === "调试" || w.mode() === "设计"}>
              {() => (
                <View
                  style={{
                    ...row,
                    height: stackedURL() ? 86 : 40,
                    gap: 6,
                    flexDirection: stackedURL() ? "column" : "row",
                    alignItems: stackedURL() ? "flex-end" : "center",
                  }}
                >
                  <RequestEndpoint w={w} stacked={stackedURL()} />
                  <If
                    when={w.mode() === "设计"}
                    else={
                      <View style={{ ...row, gap: 6 }}>
                        <RequestSplitButton
                          id="send"
                          label={caption(w.running() ? "取消" : "发送")}
                          title="发送选项"
                          primary
                          width={actionWidth()}
                          onPress={() =>
                            w.act(() =>
                              w.running() ? w.cancelRun() : w.send(),
                            )
                          }
                          actions={[
                            {
                              label: caption("发送并保存响应"),
                              disabled: !!w.running(),
                              run: () => w.act(() => w.send({ saveExample: true })),
                            },
                            {
                              label: caption("生成 cURL"),
                              run: () => p.popup("curl-preview"),
                            },
                            {
                              label: caption("创建执行计划"),
                              run: p.createPlan,
                            },
                          ]}
                        />
                        <RequestSplitButton
                          id="save"
                          label={caption("保存")}
                          title="保存选项"
                          width={actionWidth()}
                          disabled={w.saving()}
                          pending={requestNeedsSave()}
                          description={saveDescription()}
                          onPress={() => w.act(w.save)}
                          actions={[
                            {
                              label: caption("创建接口副本"),
                              run: () =>
                                w.act(() => w.clone(w.selected(), true)),
                            },
                            {
                              label: caption("保存整个项目"),
                              run: () => w.act(p.saveAll),
                            },
                          ]}
                        />
                      </View>
                    }
                  >
                    {() => (
                      <View style={{ ...row, gap: 6 }}>
                        <Button
                          id="request-preview"
                          label={caption("预 览")}
                          outline
                          style={{ height: 40, minWidth: 65 }}
                          onPress={() => p.popup("design-preview")}
                        />
                        <Button
                          title={caption("保存")}
                          description={saveDescription()}
                          outline
                          disabled={w.saving()}
                          style={{
                            height: 40,
                            minWidth: 65,
                            gap: 5,
                            backgroundColor: colors().surface,
                            backgroundImage: requestNeedsSave()
                              ? colors().amberSurface
                              : undefined,
                            borderColor: requestNeedsSave()
                              ? colors().amberEdge
                              : colors().edge,
                            boxShadow: requestNeedsSave()
                              ? colors().amberShadow
                              : colors().chromeShadow,
                          }}
                          hoverStyle={
                            requestNeedsSave()
                              ? { backgroundColor: colors().amberHover }
                              : undefined
                          }
                          activeStyle={
                            requestNeedsSave()
                              ? { backgroundColor: colors().amberDown }
                              : undefined
                          }
                          onPress={() => w.act(w.save)}
                        >
                          <RequestButtonLabel
                            label={caption("保存")}
                            pending={requestNeedsSave()}
                          />
                        </Button>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If
        when={w.mode() === "调试"}
        else={
          <If
            when={w.mode() === "一键压测"}
            else={<RequestModes w={w} createPlan={p.createPlan} />}
          >
            {() => (
              <Each
                of={[JSON.stringify([w.project()?.id, w.selected()])]}
                key={(id) => id}
              >
                {() => (
                  <LoadWorkspace
                    w={w}
                    endpoint={(draft, disabled, stacked) => (
                      <RequestEndpoint
                        w={draft}
                        disabled={disabled()}
                        stacked={stacked()}
                      />
                    )}
                    parameters={(draft, items) => (
                      <HTTPRequestParameters
                        w={draft}
                        split={false}
                        items={items()}
                      />
                    )}
                  />
                )}
              </Each>
            )}
          </If>
        }
      >
        {() => (
          <View
            onLayout={(e) => {
              const { width, height } = e.bounds.size;
              const previous = paneSize();
              if (width !== previous.width || height !== previous.height)
                paneSize.set({ width, height });
            }}
            style={{
              flex: 1,
              minHeight: 0,
              flexDirection: split() && !p.expanded ? "row" : "column",
            }}
          >
            <View
              style={{
                paddingHorizontal: 16,
                width: sizedRequest() && split() ? requestSize() : undefined,
                height: sizedRequest() && !split() ? requestSize() : undefined,
                flex: sizedRequest() ? undefined : 1,
                flexShrink: 0,
                minWidth: 0,
                minHeight: 0,
              }}
            >
              <HTTPRequestParameters
                w={w}
                split={split()}
                expanded={p.expanded}
                expand={p.expand}
              />
            </View>
            <If when={!p.expanded}>
              {() => (
                <>
                  <ResponsePaneDivider
                    sideBySide={split()}
                    value={requestSize()}
                    min={requestMin()}
                    max={requestMax()}
                    change={resizeRequest}
                  />
                  <Response w={w} split={split()} changeSplit={p.changeSplit} />
                </>
              )}
            </If>
          </View>
        )}
      </If>
      <Each of={panel() ? [panel()!] : []} key={(entry) => entry.kind}>
        {(entry) => (
          <RequestPanels w={w} panel={entry().kind} close={closePanel} />
        )}
      </Each>
    </View>
  );
}
