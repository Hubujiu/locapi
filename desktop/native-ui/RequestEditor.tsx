import { assumedHTTPSNote } from "../../src/shared/import-notes.js";
import { computed, effect, PanResponder, Scroll, View, signal, windowSize, type ViewRef } from "nsh";
import { reduceAppMotion } from "./Motion";
import { RequestModes } from "./RequestModes";
import { LoadWorkspace } from "./LoadWorkspace";
import { RequestToolbar, requestModeWidth, type RequestPanel } from "./RequestToolbar";
import { RequestPanels } from "./RequestPanels";
import { Button, Label, TooltipBubble, caption, colors, row } from "./controls";
import type { Workspace } from "./workspace";
import { HTTPRequestParameters, HTTPResponsePane, RequestEndpoint, RequestSplitButton, RequestButtonLabel } from "./HTTPRequestParts";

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
