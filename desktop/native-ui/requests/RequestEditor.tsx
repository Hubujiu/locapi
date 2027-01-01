import { assumedHTTPSNote } from "../../../src/shared/import-notes.js";
import { cleanup, computed, effect, keymap, PanResponder, View, signal, windowSize, type ViewRef } from "nsh";
import { SpringStage, reduceAppMotion } from "../Motion";
import { RequestModes } from "./RequestModes";
import { LoadWorkspace } from "../LoadWorkspace";
import { RequestToolbar, requestModeWidth, type RequestPanel } from "./RequestToolbar";
import { RequestPanels } from "./RequestPanels";
import { RequestSaveFolders } from "./RequestSaveFolders";
import { Button, Label, TooltipBubble, caption, colors, points, row } from "../controls";
import type { Workspace } from "../workspace";
import { HTTPRequestParameters, HTTPResponsePane, RequestEndpoint, RequestSplitButton, RequestButtonLabel, requestEndpointMinWidth } from "../HTTPRequestParts";

const paneDividerSize = 8;

function ResponsePaneDivider(p: {
  sideBySide: boolean;
  value: number;
  min: number;
  max: number;
  change: (value: number) => void;
}) {
  const dragging = signal(false);
  const hovered = signal(false);
  const engaged = () => hovered() || dragging();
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
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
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
          width: p.sideBySide ? 3 : 34,
          height: p.sideBySide ? 34 : 3,
          transform: [{ scale: engaged() && !reduceAppMotion() ? 1.25 : 1 }],
          transitionProperty: reduceAppMotion() ? "none" : "background-color, transform",
          transitionDuration: reduceAppMotion() ? 0 : 150,
          borderRadius: 2,
          backgroundColor: engaged() ? colors().blue : colors().mark,
        }}
      />
    </View>
  );
}

export function RequestEditor(p: {
  createPlan: () => void;
  saveAll: () => Promise<void>;
  w: Workspace;
  width: number;
  expanded: boolean;
  expand: (v: boolean) => void;
  popup: (name: string) => void;
  overlayOpen: boolean;
  showRequestPanel: (kind: "versions" | "code", opener?: ViewRef) => void;
  split: boolean;
  changeSplit: (value: boolean) => void;
}) {
  const editorWidth = signal(0);
  const canSplit = () =>
    editorWidth() > 0 ? editorWidth() >= 600 : windowSize().width >= 760;
  const split = () => p.split && canSplit();
  const actionWidth = () =>
    (editorWidth() > 0 ? editorWidth() < 480 : windowSize().width < 630)
      ? Math.max(72, points(68))
      : Math.max(93, points(93));
  const w = p.w,
    r = () => w.current() || {};
  const requestNeedsSave = computed(() => w.requestUnsaved(w.selected()));
  const saveDescription = () =>
    caption(
      w.saving() ? "正在保存项目" : requestNeedsSave() ? "未保存" : "保存",
    );
  const panel = signal<{ kind: RequestPanel; id: string; opener?: any; full?: boolean }>();
  const preview = signal(false);
  let previewButton: ViewRef | undefined;
  const previewOwner = computed(() => JSON.stringify([w.project()?.id, w.selected(), w.mode()]));
  effect(() => {
    previewOwner();
    preview.set(false);
  });
  effect(() => {
    if (!preview() || panel() || p.overlayOpen) return;
    cleanup(keymap.bind({
      escape: () => {
        preview.set(false);
        requestAnimationFrame(() => previewButton?.focus());
      },
    }, { scope: "app", when: "always" }));
  });
  function openPanel(kind: RequestPanel, opener?: any) {
    if (kind === "versions" || kind === "code") return p.showRequestPanel(kind, opener);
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
  const contentWidth = () => editorWidth() || p.width;
  const gutters = () => ({ paddingLeft: 16, paddingRight: contentWidth() >= 720 ? 8 : 16 });
  const compactToolbar = () => contentWidth() < requestModeWidth(r().graphqlEditorVersion === 1) + points(456) + 48;
  const inlineToolbar = () => contentWidth() >= points(400);
  const toolbarHeight = () => compactToolbar() && !inlineToolbar() ? 80 : 54;
  const stackedURL = () => {
    const actions = w.mode() === "设计" ? 220 : actionWidth() * 2 + 8;
    return contentWidth() < requestEndpointMinWidth() + actions + 40;
  };
  const paneSize = signal({ width: 0, height: 0 });
  const short = () => paneSize().height > 0 && paneSize().height < 365;
  const widthShare = signal(0.5);
  const heightShare = signal<number>();
  const editingBody = () => ["body", "graphql"].includes(w.parameter());
  const sharedSize = () =>
    Math.max(
      0,
      Math.floor((split() ? paneSize().width : paneSize().height) - paneDividerSize),
    );
  const requestMin = () =>
    split()
      ? Math.min(240, Math.floor(sharedSize() * 0.36))
      : editingBody()
        ? Math.min(points(180), Math.floor(sharedSize() * 0.54))
        : Math.min(112, Math.floor(sharedSize() * 0.33));
  const requestMax = () =>
    sharedSize() - Math.min(
      split() ? 248 : 176,
      Math.floor(sharedSize() * (!split() && short() && windowSize().height >= 500 ? 0.4 : 0.45)),
    );
  const clampRequest = (value: number) =>
    Math.max(requestMin(), Math.min(requestMax(), Math.round(value)));
  function requestSize() {
    if (split()) return clampRequest(sharedSize() * widthShare());
    const share = heightShare();
    if (share === undefined) {
      if (editingBody() && editorWidth() < points(685))
        return clampRequest(Math.max(sharedSize() * 0.52, 205));
      if (short())
        return clampRequest(Math.max(sharedSize() * 0.44, editingBody() ? 190 : 154));
      if (windowSize().width < 1000) return clampRequest(sharedSize() * 0.44);
      // Switching parameter tabs or body formats must not move the divider.
      return clampRequest(Math.max(185, Math.round(windowSize().height * 0.323)) + 58);
    }
    return clampRequest(sharedSize() * share);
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
          <View style={gutters()}>
            <View style={{ ...row, height: toolbarHeight(), minWidth: 0, gap: 8 }}>
              <RequestToolbar
                w={w}
                compact={compactToolbar()}
                inline={inlineToolbar()}
                open={openPanel}
                share={() => p.popup("share")}
              />
            </View>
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
                    height: stackedURL() ? undefined : 40,
                    gap: 8,
                    flexDirection: stackedURL() ? "column" : "row",
                    alignItems: stackedURL() ? "flex-end" : "center",
                  }}
                >
                  <RequestEndpoint w={w} stacked={stackedURL()} />
                  <If
                    when={w.mode() === "设计"}
                    else={
                      <View style={{ ...row, gap: 8 }}>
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
                              label: caption("请求选项"),
                              run: () => openPanel("options"),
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
                          folderMenu={() => <RequestSaveFolders w={w} />}
                          width={actionWidth()}
                          disabled={w.saving()}
                          pending={requestNeedsSave()}
                          description={saveDescription()}
                          onPress={() => w.act(w.saveCurrentRequest)}
                          actions={[
                            {
                              label: caption("创建接口副本"),
                              disabled: !!w.project()?.settings?.nativeInheritance,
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
                      <View style={{ ...row, gap: 8 }}>
                        <Button id="request-options-open" title={caption("请求选项")}
                          icon="field-settings" onPress={() => openPanel("options")} />
                        <Button
                          id="request-preview"
                          label={caption(preview() ? "编辑" : "预 览")}
                          outline
                          bind={(node) => (previewButton = node)}
                          style={{ height: 40, minWidth: stackedURL() ? 56 : 76 }}
                          onPress={() => preview.set(!preview())}
                        />
                        <Button
                          id="design-save"
                          title={caption("保存")}
                          description={saveDescription()}
                          primary
                          disabled={w.saving()}
                          style={{ height: 40, minWidth: stackedURL() ? 56 : 76, gap: 4 }}
                          onPress={() => w.act(w.saveCurrentRequest)}
                        >
                          <RequestButtonLabel
                            label={caption("保存")}
                            primary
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
      <SpringStage stageKey={w.mode} distance={7} scale={1} origin="top center">
        <If
          when={w.mode() === "调试"}
          else={
            <If
              when={w.mode() === "一键压测"}
              else={<RequestModes w={w} createPlan={p.createPlan} expanded={p.expanded}
                zoomDescription={(opener) => panel.set({ kind: "description", id: w.selected(), opener, full: true })}
                expand={p.expand} preview={preview()} narrow={contentWidth() < 580} />}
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
                  ...gutters(),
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
                  short={short() || editorWidth() < points(685)}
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
                    <HTTPResponsePane
                      w={w}
                      split={split()}
                      canSplit={canSplit()}
                      changeSplit={p.changeSplit}
                    />
                  </>
                )}
              </If>
            </View>
          )}
        </If>
      </SpringStage>
      <Each of={panel() ? [panel()!] : []} key={(entry) => entry.kind}>
        {(entry) => (
          <RequestPanels w={w} panel={entry().kind} full={entry().full} close={closePanel} />
        )}
      </Each>
    </View>
  );
}
