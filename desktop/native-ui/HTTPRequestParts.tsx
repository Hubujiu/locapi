import { OriginSpringSurface, reduceAppMotion } from "./Motion";
import { httpMethodColor } from "./http-method-colors";
import { cornerRadius } from "./theme";
import { endpointMethods, httpVersionOptions } from "../../src/shared/http-methods.js";
import { httpTimingRows } from "../../src/shared/http-timing-view.js";
import { requestParameterItems } from "../../src/shared/http-request-tab-model.js";
import { BodySelector } from "./BodySelector";
import { RequestForm } from "./RequestForm";
import { DebugExamples, GraphQLExamples } from "./RequestExamples";
import { RequestAuth } from "./RequestAuth";
import { ResponseBody } from "./ResponseBody";
import { ResponseEvidence, PendingResponse } from "./ResponseEvidence";
import { isPopulatedHTTPResponse } from "../../src/shared/http-response-presentation.js";
import { httpResponseCookieLines, httpResponseHeaderRows } from "../../src/shared/http-response-headers.js";
import { usesDesignPathDraft } from "../../src/shared/design-path-model.js";
import { Scroll, View, signal, windowSize, type JSX } from "nsh";
import { RequestURLField } from "./RequestURLField";
import { BinaryBody, GraphQLBody } from "./BodyFields";
import { UnderlineTabs } from "./UnderlineTabs";
import { RequestActions } from "./RequestActions";
import { RawRequestBody } from "./RawRequestBody";
import { EmptyState } from "./primitives";
import { Button, Choice, DropdownArrow, DropdownItem, DropdownMenu, DropdownPopover, Glyph, Label, TooltipBubble, caption, colors, options, points, row } from "./controls";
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
  items: { key: string; label: string; count?: number; status?: string }[];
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
      height={p.height || 44}
      gap={p.gap ?? (p.prefix === "param-" ? 3 : 8)}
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
  if (kind() === "cookies") return <RequestForm w={p.w} group="cookies" embedded={p.casePreview} />;
  if (kind() === "auth")
    return (
      <Scroll style={{ flex: 1 }}>
        <View style={{ paddingTop: 12, paddingBottom: 16 }}>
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
  canSplit?: boolean;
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
    if (code >= 300) return colors().amberInk;
    if (code >= 200) return colors().mint;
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
    idle() && height() > 0 && height() < (selected() === "Cookie" ? 224 : 160) &&
    ["实时响应", "响应头", "Cookie"].includes(selected());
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
            : k === "控制台" && Array.isArray(result()?.logs)
              ? result()?.logs.length || undefined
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
  const examplePane = () => active() === "响应示例" && !pending() &&
    p.w.current()?.graphqlEditorVersion !== 1 && p.w.current()?.graphqlVariableTemplate === undefined;
  const floatingLayout = () => examplePane() ||
    (idle() && active() === "实时响应" && width() >= 350 && height() >= 220);
  const layoutControl = () => (
    <DropdownMenu
      placement={floatingLayout() ? "left" : "bottom"}
      align={floatingLayout() ? "center" : "end"}
      offset={4}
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
          style={{
            width: 30,
            height: 28,
            paddingHorizontal: 0,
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
            disabled={i() === 1 && !(p.canSplit ?? windowSize().width >= 760)}
            onSelect={() => p.changeSplit?.(Boolean(i()))}
            style={{
              ...row,
              gap: 4,
              minHeight: 39,
              paddingHorizontal: 4,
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
  );
  function panel() {
    const section = active(),
      res = result();
    if (pending()) return <PendingResponse w={p.w} section={section} />;
    if (section === "响应示例")
      return p.w.current()?.graphqlEditorVersion === 1 ||
        p.w.current()?.graphqlVariableTemplate !== undefined ? (
        <GraphQLExamples w={p.w} />
      ) : (
        <DebugExamples w={p.w} availableHeight={height() - 44} />
      );
    if (!res) return <PendingResponse w={p.w} section={section} compactLayout={compactIdle()} minimal={p.casePreview} />;
    if (section === "实时响应" && isPopulatedHTTPResponse(res))
      return <ResponseBody w={p.w} result={res} />;
    return <ResponseEvidence w={p.w} result={res} section={section} />;
  }
  return (
    <View
      onLayout={(event) => {
        height.set(event.bounds.size.height);
        width.set(event.bounds.size.width);
      }}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        paddingLeft: 16,
        paddingRight: width() >= 720 ? 8 : 16,
        backgroundColor: colors().bg,
      }}
    >
      <View
        style={{
          ...row,
          borderBottomWidth: result() || examplePane() ? 1 : 0,
          borderColor: colors().line,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Strip
            items={tabs()}
            current={active()}
            choose={p.w.responseTab.set}
            prefix="response-"
            gap={8}
            height={44}
          />
        </View>
        <DropdownMenu align="end" popupStyle={{ width: 148 }} trigger={
          <Button id="response-more-views" icon="table-columns" title={caption("更多响应视图")}
            tooltip={tools().includes(active()) ? caption(active()) : undefined}
            selected={tools().includes(active())} style={{ width: 29, height: 28, paddingHorizontal: 0 }} />
        }>
          <Each of={tools()}>{(section) => (
            <DropdownItem testID={"response-" + section()} accessibilityLabel={caption(section())}
              role="menuitemradio" checked={active() === section()} onSelect={() => p.w.responseTab.set(section())}>
              <Label size={12} style={{ paddingVertical: 8, paddingHorizontal: 8 }}>{caption(section())}</Label>
            </DropdownItem>
          )}</Each>
        </DropdownMenu>
        <If when={!!result()}>
          {() => (
            <View
              accessibilityLabel="响应指标"
              style={{
                ...row,
                flexShrink: 0,
                gap: width() < 340 ? 4 : 8,
                paddingLeft: 4,
              }}
            >
              <OriginSpringSurface fromScale={0.9} offsetY={3}>
                <View
                  testID="http-response-status"
                  focusable={!!statusDescription()}
                  accessibilityLabel={statusLabel()}
                  accessibilityDescription={statusDescription() || undefined}
                  tooltip={statusDescription() ? (
                    <TooltipBubble text={[statusLabel(), statusDescription()].join(" · ")} wrap maxWidth={320} />
                  ) : undefined}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    maxWidth: width() < 320 ? 104 : 160,
                    borderWidth: 1,
                    borderRadius: cornerRadius,
                    borderColor: statusInk() + "55",
                    backgroundColor: statusInk() + "16",
                  }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineColor: statusInk() }}
                >
                  <Label bold size={12} tabular color={statusInk()} style={{ flexShrink: 1, minWidth: 0 }}>{statusLabel()}</Label>
                </View>
              </OriginSpringSurface>
              <If when={Number.isFinite(result()!.duration) && width() >= 280}>
                {() =>
                  result()!.timing ? (
                    <DropdownPopover
                      align="end"
                      open={timingOpen()}
                      onOpenChange={(event) => timingOpen.set(event.open)}
                      popupStyle={{ width: 270, padding: 12 }}
                      trigger={
                        <Button
                          id="http-response-timing"
                          title={caption("查看分阶段网络耗时")}
                          expanded={timingOpen()}
                          hasPopup
                          onPress={() => timingOpen.set(!timingOpen())}
                          style={{
                            height: 22,
                            gap: 4,
                            paddingHorizontal: 8,
                            paddingVertical: 0,
                          }}
                        >
                          <Label size={11} tabular color={colors().muted}>
                            {result()!.duration} ms
                          </Label>
                        </Button>
                      }
                    >
                      <View testID="http-timing-breakdown" style={{ gap: 8 }}>
                        <View
                          style={{
                            ...row,
                            justifyContent: "space-between",
                            paddingBottom: 4,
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
                            paddingTop: 4,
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
              <If when={Number.isFinite(result()!.size) && width() >= 340}>
                {() => <Label size={11} tabular color={colors().muted}>{result()!.size} B</Label>}
              </If>
            </View>
          )}
        </If>
        <If when={p.changeSplit && !floatingLayout()}>{layoutControl}</If>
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
      <If when={p.changeSplit && floatingLayout()}>
        {() => (
          <View style={{
            position: "absolute", right: examplePane() ? 26 : 19,
            bottom: examplePane() ? 20 : 32, backgroundColor: colors().bg,
            borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius,
          }}>
            {layoutControl()}
          </View>
        )}
      </If>
    </View>
  );
}

export function RequestButtonLabel(p: {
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
          p.primary ? colors().onPrimary : p.pending ? colors().amberInk : colors().text
        }
        style={{ fontWeight: "500", flexShrink: 1 }}
      >
        {p.label}
      </Label>
    </>
  );
}

export function RequestSplitButton(p: {
  id: "send" | "save" | "ws-save" | "socketio-save" | "sse-save";
  height?: number;
  label: string;
  title: string;
  folderMenu?: () => JSX.Element;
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
  const arrowWidth = () => (compact() ? 24 : 28);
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
      ? colors().onPrimary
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
        height: p.height || 40,
        borderRadius: cornerRadius + 3,
        overflow: "hidden",
        flexShrink: 0,
        backgroundColor: p.primary ? colors().blue : colors().surface,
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
          height: p.height || 40,
          paddingHorizontal: 0,
          gap: 4,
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
        <If when={p.primary && p.label === caption("发送") && p.width >= points(90)}>
          {() => <Glyph name="send" color={colors().onPrimary} size={14} />}
        </If>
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
        onOpenChange={(e) => open.set(e.open && !p.disabled)}
        trigger={
          <Button
            id={p.id + "-options"}
            title={caption(p.title)}
            disabled={p.disabled}
            expanded={open()}
            primary={p.primary}
            style={{
              width: arrowWidth(),
              height: p.height || 40,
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
          minWidth: Math.max(p.folderMenu ? 212 : 152, p.width),
          ...(p.folderMenu ? {
            width: Math.min(272, windowSize().width - 24),
            maxHeight: Math.min(398, windowSize().height * 0.58),
          } : {}),
        }}
      >
        <If when={open() && !!p.folderMenu}>{() => p.folderMenu?.()}</If>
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
          borderRadius: cornerRadius + 3,
          borderWidth: 1,
          borderColor: borderColor(),
          pointerEvents: "none",
        }}
      />
    </View>
  );
}

// Reserve room for a method, a readable address and the compact version picker.
export const requestEndpointMinWidth = () => Math.max(248, points(248));

export function RequestEndpoint(p: {
  w: Workspace;
  stacked?: boolean;
  disabled?: boolean;
}) {
  const w = p.w;
  const r = () => w.current() || {};
  const endpointWidth = signal(0);
  const focused = signal(false);
  const tightEndpoint = () => endpointWidth() > 0 && endpointWidth() < points(340);
  const fixedMethod = () => r().graphqlEditorVersion === 1;
  const wrapAddress = () =>
    !fixedMethod() && p.stacked && endpointWidth() > 0 && endpointWidth() <
      (windowSize().height < 500 ? 248 : requestEndpointMinWidth());
  const shortVersion = () =>
    tightEndpoint() && (!wrapAddress() || endpointWidth() < Math.max(220, points(220)));
  const version = () => r().httpVersion || "1.1";
  const versionLabel = () =>
    httpVersionOptions.find((option) => option.value === version())?.label || version();
  function versionField() {
    return (
      <Choice
        disabled={p.disabled}
        id="http-version"
        label={caption("HTTP 版本")}
        value={version()}
        displayValue={shortVersion() ? (version() === "auto" ? "Auto" : version()) : undefined}
        valueTooltip={shortVersion() ? caption("HTTP 版本") + " · " + versionLabel() : undefined}
        options={httpVersionOptions.map((option) => ({
          ...option,
          help: option.value === "auto" ? caption("HTTPS 自动协商版本，HTTP 使用 1.1")
            : option.value === "2" ? caption("仅在服务端支持 HTTP/2 时使用") : undefined,
        }))}
        change={(v) => w.edit({ httpVersion: v })}
        style={{
          width: shortVersion() ? Math.max(60, points(60)) : Math.max(96, points(96)),
          height: 32,
          flexShrink: 0,
          ...(shortVersion() ? { paddingHorizontal: 4, gap: 2 } : {}),
        }}
      />
    );
  }
  return (
    <View
      onLayout={(e) => endpointWidth.set(e.bounds.size.width)}
      style={{
        ...row,
        borderWidth: 1,
        borderColor: focused() ? colors().blue : colors().edge,
        borderRadius: cornerRadius + 3,
        backgroundColor: colors().bg,
        boxShadow: focused() ? colors().focusGlow : colors().chromeShadow,
        transitionProperty: reduceAppMotion() ? "none" : "border-color",
        transitionDuration: reduceAppMotion() ? 0 : 150,
        paddingHorizontal: 4,
        flexDirection: wrapAddress() ? "column" : "row",
        alignItems: wrapAddress() ? "stretch" : "center",
        height: wrapAddress() ? 76 : 40,
        overflow: "hidden",
        ...(p.stacked
          ? { minHeight: 40, flexShrink: 0, alignSelf: "stretch" as const }
          : { flex: 1 }),
        minWidth: 100,
      }}
    >
      <If when={!fixedMethod()}>{() => <View style={{ ...row, height: 36, justifyContent: "space-between" }}>
        <Choice
          id="method"
          label="HTTP 方法"
          disabled={p.disabled}
          value={r().method || "GET"}
          options={options(endpointMethods)}
          popupRows={8}
          optionHeight={32}
          valueTooltip={r().method || "GET"}
          change={(v) => w.edit({ method: v })}
          valueColor={httpMethodColor}
          style={{
            width: tightEndpoint() && (r().method?.length || 0) < 7
              ? Math.max(92, points(88)) : Math.max(108, points(108)),
            gap: 2,
            paddingHorizontal: (r().method?.length || 0) >= 7 ? 4 : 8,
            flexShrink: wrapAddress() ? 1 : 0,
            height: 32,
            backgroundColor: httpMethodColor(r().method || "GET") + "16",
          }}
        />
        <If when={wrapAddress()}>{versionField}</If>
      </View>}</If>
      <View style={{ ...row, height: 36, minWidth: 0, flex: wrapAddress() ? undefined : 1 }}>
        <RequestURLField
          disabled={p.disabled}
          value={r().url || ""}
          focusChange={focused.set}
          change={w.editURL}
        />
        <If when={!wrapAddress()}>{versionField}</If>
      </View>
    </View>
  );
}

export function HTTPRequestParameters(p: {
  w: Workspace;
  split: boolean;
  short?: boolean;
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
    requestParameterItems(r(), usesDesignPathDraft(w.project(), r()), caption, w.project());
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
                  {() => <BodySelector w={w} split={split()} compact={p.short} />}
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
                              <EmptyState
                                compact
                                icon="body-empty"
                                iconSize={28}
                                title="当前请求未包含 Body"
                                titleColor={colors().muted}
                                style={{ paddingVertical: 0 }}
                              />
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
                      {() => <RawRequestBody w={w} split={split()} dense={p.short && !p.expanded}
                        expanded={p.expanded} expand={p.expand} />}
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
