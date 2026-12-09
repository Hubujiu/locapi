import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { endpointMethods } from "../../src/shared/http-methods.js";
import { httpTimingRows } from "../../src/shared/http-timing-view.js";
import { httpMethodColor } from "./http-method-colors";
import { requestParameterItems } from "../../src/shared/http-request-tab-model.js";
import { assumedHTTPSNote } from "../../src/shared/import-notes.js";
import { BodySelector } from "./BodySelector";
import { RequestForm } from "./RequestForm";
import { CookiePairs } from "./CookiePairs";
import {
  DebugExamples,
  GraphQLExamples,
} from "./RequestExamples";
import { RequestAuth } from "./RequestAuth";
import { ResponseBody } from "./ResponseBody";
import { ResponseEvidence, PendingResponse } from "./ResponseEvidence";
import { isPopulatedHTTPResponse } from "../../src/shared/http-response-presentation.js";
import { httpResponseCookieLines, httpResponseHeaderRows } from "../../src/shared/http-response-headers.js";
import { usesDesignPathDraft } from "../../src/shared/design-path-model.js";
import {
  cleanup,
  computed,
  effect,
  PanResponder,
  Scroll,
  Text,
  View,
  signal,
  windowSize,
  type JSX,
  type ViewRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { BinaryBody, GraphQLBody } from "./BodyFields";
import { UnderlineTabs } from "./UnderlineTabs";
import { RequestModes } from "./RequestModes";
import { LoadWorkspace } from "./LoadWorkspace";
import {
  RequestToolbar,
  requestModeWidth,
  type RequestPanel,
} from "./RequestToolbar";
import { RequestPanels } from "./RequestPanels";
import { RequestActions } from "./RequestActions";
import { RawRequestBody } from "./RawRequestBody";
import {
  Button,
  Choice,
  DropdownArrow,
  DropdownItem,
  DropdownMenu,
  DropdownPopover,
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

const responses = [
  "实时响应",
  "响应头",
  "Cookie",
  "响应示例",
  "实际请求",
  "控制台",
];
const responseTools = [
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
  return (
    <UnderlineTabs
      items={p.items}
      value={p.current}
      onChange={p.choose}
      prefix={p.prefix}
      label={p.label || (p.prefix === "param-" ? "请求参数" : "响应视图")}
      height={p.height || 43}
      gap={p.gap ?? 5}
      fontSize={14}
      tabPadding={8}
      overflow
      overflowLabel={
        p.prefix === "response-" ? "更多响应标签" : "更多请求参数标签"
      }
    />
  );
}

function RequestFields(p: { w: Workspace; casePreview?: boolean }) {
  const kind = () => p.w.parameter();
  if (kind() === "headers") return <RequestForm w={p.w} group="headers" embedded={p.casePreview} />;
  if (kind() === "query") return <RequestForm w={p.w} group="query" embedded={p.casePreview} />;
  if (kind() === "cookies") return <CookiePairs w={p.w} />;
  if (kind() === "auth")
    return (
      <Scroll style={{ flex: 1 }}>
        <View style={{ paddingTop: 10, paddingBottom: 16 }}>
          <RequestAuth w={p.w} />
        </View>
      </Scroll>
    );
  if (kind() === "path") return <RequestForm w={p.w} group="path" />;
  return null;
}
export function HTTPResponsePane(p: {
  w: Workspace;
  split: boolean;
  changeSplit?: (value: boolean) => void;
  casePreview?: boolean;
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
  const tabs = () => responses.filter((tab) => !p.casePreview || tab !== "响应示例")
    .map((k) => ({
      key: k,
      label: k,
      count: k === "响应头"
        ? httpResponseHeaderRows(result())?.length
        : k === "Cookie"
          ? httpResponseCookieLines(result())?.length
          : k === "响应示例" && (p.w.current()?.examples?.length || 0) > 0
            ? p.w.current()!.examples.length
            : undefined,
    }));
  const tools = () => [
    ...responseTools,
    ...(result()?.subrequests?.length ? ["脚本子请求"] : []),
  ];
  const active = () =>
    tabs().some((t) => t.key === selected()) || tools().includes(selected())
      ? selected()
      : "实时响应";
  const width = signal(850);
  const layoutMenu = signal(false);
  const timingOpen = signal(false);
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
    if (!res) return <PendingResponse w={p.w} section={section} compactLayout={compactIdle()} minimal={p.casePreview} />;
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
        <DropdownMenu align="end" popupStyle={{ width: 148 }} trigger={
          <Button id="response-more-views" icon="more" title={caption("更多响应视图")}
            tooltip={tools().includes(active()) ? caption(active()) : undefined}
            selected={tools().includes(active())} style={{ width: 29, height: 28, paddingHorizontal: 0 }} />
        }>
          <Each of={tools()}>{(section) => (
            <DropdownItem testID={"response-" + section()} accessibilityLabel={caption(section())}
              role="menuitemradio" checked={active() === section()} onSelect={() => p.w.responseTab.set(section())}>
              <Label size={12} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>{caption(section())}</Label>
            </DropdownItem>
          )}</Each>
        </DropdownMenu>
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
                <Label bold size={12} tabular color={statusInk()}>{statusLabel()}</Label>
              </View>
              <If when={Number.isFinite(result()!.duration)}>
                {() =>
                  result()!.timing ? (
                    <DropdownPopover
                      align="end"
                      open={timingOpen()}
                      onOpenChange={(event) => timingOpen.set(event.open)}
                      popupStyle={{ width: 270, padding: 10 }}
                      trigger={
                        <Button
                          id="http-response-timing"
                          title={caption("查看分阶段网络耗时")}
                          expanded={timingOpen()}
                          hasPopup
                          onPress={() => timingOpen.set(!timingOpen())}
                          style={{
                            height: 22,
                            gap: 3,
                            paddingHorizontal: 6,
                            paddingVertical: 0,
                          }}
                        >
                          <Label size={11} tabular color={colors().muted}>
                            {result()!.duration} ms
                          </Label>
                        </Button>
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
                                tabular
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
                          <Label bold size={12} tabular>
                            {result()!.timing.totalMs} ms
                          </Label>
                        </View>
                      </View>
                    </DropdownPopover>
                  ) : (
                    <Label size={11} tabular color={colors().muted}>
                      {result()!.duration} ms
                    </Label>
                  )
                }
              </If>
              <If when={Number.isFinite(result()!.size)}>
                {() => <Label size={11} tabular color={colors().muted}>{result()!.size} B</Label>}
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
      <If when={p.changeSplit}>{() => <View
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
            <Button
              id="response-layout"
              title={caption("响应区布局")}
              icon={p.split ? "workspace-split" : "workspace-stack"}
              size={16}
              expanded={layoutMenu()}
              hasPopup
              tooltip={layoutMenu() ? false : caption("响应区布局")}
              outline
              style={{
                width: 34,
                height: 32,
                paddingHorizontal: 0,
                borderColor: colors().line,
                backgroundColor: colors().panel,
              }}
            />
          }
          popupStyle={{
            width: 136,
          }}
        >
          <Each of={["上下分屏", "左右分屏"]}>
            {(name, i) => (
              <DropdownItem
                accessibilityLabel={caption(name())}
                role="menuitemradio"
                checked={p.split === Boolean(i())}
                disabled={i() === 1 && windowSize().width < 760}
                onSelect={() => p.changeSplit?.(Boolean(i()))}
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
      </View>}</If>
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

export function RequestSplitButton(p: {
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

export function RequestEndpoint(p: {
  w: Workspace;
  stacked?: boolean;
  disabled?: boolean;
  showVersion?: boolean;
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
      <If when={p.showVersion ?? windowSize().width > 760}>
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

export function HTTPRequestParameters(p: {
  w: Workspace;
  split: boolean;
  expanded?: boolean;
  expand?: (v: boolean) => void;
  items?: { key: string; label: string; count?: number }[];
  casePreview?: boolean;
}): JSX.Element {
  const w = p.w;
  const r = () => w.current() || {};
  const split = () => p.split;
  const raw = () => ["json", "raw", "msgpack"].includes(r().bodyType || "none");
  const form = () => ["form-data", "urlencoded"].includes(r().bodyType);
  const paramItems = () =>
    requestParameterItems(r(), usesDesignPathDraft(w.project(), r()), caption);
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
                        else={<RequestFields w={w} casePreview={p.casePreview} />}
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
                      {() => <RequestForm w={w} />}
                    </If>
                  }
                >
                  {() => (
                    <Each
                      of={[JSON.stringify([w.project()?.id, w.selected()])]}
                      key={(owner) => owner}
                    >
                      {() => <RawRequestBody w={w} split={split()} expanded={p.expanded} expand={p.expand} />}
                    </Each>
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
        transitionProperty: reduceAppMotion() ? "none" : "background-color",
        transitionDuration: reduceAppMotion() ? 0 : 120,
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
  let mode = w.mode();
  effect(() => {
    const next = w.mode();
    if (next !== mode) {
      mode = next;
      p.expand(false);
    }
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
      const rawBody = w.parameter() === "body" &&
        ["json", "raw", "msgpack"].includes(r().bodyType);
      return clampRequest(
        Math.max(185, Math.round(windowSize().height * 0.323)) + 43 + (rawBody ? 48 : 0),
      );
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
            else={<RequestModes w={w} createPlan={p.createPlan} expanded={p.expanded} expand={p.expand} />}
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
                  <HTTPResponsePane w={w} split={split()} changeSplit={p.changeSplit} />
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
