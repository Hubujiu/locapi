import { RequestOptions } from "./RequestOptions";
import {
  Clipboard,
  cleanup,
  computed,
  effect,
  keymap,
  Scroll,
  signal,
  View,
  windowSize,
  type JSX,
  type ScrollRef,
  type ViewRef,
} from "nsh";
import { OriginSpringSurface, reduceAppMotion } from "./Motion";
import { Dialog } from "nsh/base";
import { CodeEditor, CodePreview } from "./CodeEditor";
import { confirmDialog, confirmDialogOpen } from "./ConfirmDialog";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { codeFormatColor } from "./code-format-colors";
import { requestCodeTargets } from "../../src/shared/request-code-targets.js";
import {
  Button,
  Choice,
  DialogHeader,
  Field,
  Label,
  caption,
  colors,
  dialogBackdrop,
  dialogSurfaceStyle,
  points,
  row,
} from "./controls";
import { DesignMetadata } from "./DesignMetadata";
import { adjacentTab } from "./DesignTabs";
import { InterfaceStatuses } from "./InterfaceStatuses";
import { mountProjectDialog } from "./ProjectDialog";
import { SidePanel } from "./SidePanel";
import { EmptyState, TextDiff } from "./primitives";
import { CodeBlockSkeleton } from "./Skeleton";
import type { RequestPanel } from "./RequestToolbar";
import type { RecordData, Workspace } from "./workspace";

const codeTargetIds = requestCodeTargets.map((target) => target.id);
const codeTargetKeys = ["ArrowUp", "ArrowDown", "Home", "End", "Enter", "Space"];

function CodePanel(p: { w: Workspace; close: () => void }) {
  const w = p.w;
  const selected = signal(requestCodeTargets[0]);
  const focusedTarget = signal(selected().id);
  const listFocused = signal(false);
  const targetButtons = new Map<string, ViewRef>();
  const code = signal(""),
    error = signal(""),
    copied = signal(false);
  let targetScroll: ScrollRef | undefined;
  let contentHeight = 0;
  function chooseTarget(item: (typeof requestCodeTargets)[number]) {
    focusedTarget.set(item.id);
    selected.set(item);
  }
  function moveTarget(key: string) {
    const current = focusedTarget();
    if (key === "Enter" || key === " " || key === "Space") {
      const item = requestCodeTargets[codeTargetIds.indexOf(current)];
      if (item) chooseTarget(item);
      return;
    }
    const direction =
      key === "ArrowUp" ? "ArrowLeft" : key === "ArrowDown" ? "ArrowRight" : key;
    const target = adjacentTab(codeTargetIds, current, direction);
    if (!target) return;
    focusedTarget.set(target);
    if (target === codeTargetIds[0] || target === codeTargetIds.at(-1)) {
      targetScroll?.scrollTo({
        y: target === codeTargetIds[0] ? 0 : contentHeight,
        animated: false,
      });
    } else {
      targetButtons.get(target)?.reveal({ vertical: "nearest", animated: false });
    }
  }
  effect(() => {
    const request = w.current();
    const environmentId = w.environment();
    const format = selected();
    code.set("");
    error.set("");
    copied.set(false);
    if (!request) return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    void w
      .api(
        w.projectPath() + "/code-generation",
        "POST",
        {
          request,
          environmentId,
          target: format.target,
          client: format.client,
        },
        controller.signal,
      )
      .then(
        (out) => {
          if (!controller.signal.aborted) code.set(out.code);
        },
        (e) => {
          if (!controller.signal.aborted) error.set(e.message);
        },
      );
  });
  return (
    <SidePanel
      id="request-code-panel"
      title="生成代码"
      width={810}
      close={p.close}
      action={
        <Button
          id="request-code-copy"
          label={caption(copied() ? "已复制代码" : "复制代码")}
          icon="copy-request"
          outline
          disabled={!code()}
          onPress={() =>
            w.act(async () => {
              const value = code();
              await Clipboard.write({ text: value });
              if (code() === value) copied.set(true);
            })
          }
        />
      }
    >
      <View style={{ ...row, alignItems: "stretch", flex: 1, minHeight: 0 }}>
        <Scroll
          testID="request-code-targets"
          role="tablist"
          accessibilityLabel={caption("代码格式")}
          accessibilityActiveDescendant={targetButtons.get(focusedTarget()) ?? null}
          focusable
          captureKeys={codeTargetKeys}
          ref={(view) => { targetScroll = view; }}
          onFocus={() => listFocused.set(true)}
          onBlur={() => listFocused.set(false)}
          onKeyDown={(event) => moveTarget(event.key)}
          style={{
            width: windowSize().width < 600 ? 147 : 216,
            flexShrink: 0,
            backgroundColor: colors().panel,
            borderRightWidth: 1,
            borderColor: colors().line,
          }}
        >
          <View
            onLayout={(event) => { contentHeight = event.bounds.size.height; }}
            style={{ padding: 8, paddingBottom: 32, gap: 5 }}
          >
            <Each of={requestCodeTargets} key={(item) => item.id}>
              {(item) => (
                <Button
                  id={"request-code-" + item().id}
                  title={item().label}
                  role="tab"
                  selected={selected().id === item().id}
                  tabStop={false}
                  bind={(view) => {
                    if (view) targetButtons.set(item().id, view);
                    else targetButtons.delete(item().id);
                  }}
                  onPress={() => {
                    chooseTarget(item());
                    targetScroll?.focus();
                  }}
                  style={{
                    justifyContent: "flex-start",
                    height: undefined,
                    minHeight: 36,
                    paddingVertical: 4,
                    outlineWidth: listFocused() && focusedTarget() === item().id ? 2 : 0,
                    outlineColor: colors().blue,
                    outlineOffset: -2,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Label wrap size={14} color={codeFormatColor(item().language)} style={{ fontWeight: "500" }}>
                      {item().name}
                    </Label>
                    <Label wrap size={14}>{item().title}</Label>
                  </View>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>
        <View role="tabpanel" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <If
            when={code()}
            else={
              <View style={{ padding: 16 }}>
                <If
                  when={error()}
                  else={<CodeBlockSkeleton label={caption("正在生成…")} />}
                >
                  {() => (
                    <Label wrap color={colors().red}>
                      {error()}
                    </Label>
                  )}
                </If>
              </View>
            }
          >
            {() => (
              <CodeEditor
                testID="request-code-output"
                accessibilityLabel={caption("生成的请求代码")}
                value={code()}
                language={selected().language}
                lineNumbers
                readOnly
                softWrap
                fontSize={points(12)}
                style={{ flex: 1 }}
              />
            )}
          </If>
        </View>
      </View>
    </SidePanel>
  );
}

type Version = {
  id: string;
  version: number | null;
  createdAt: string | null;
  tag: string;
  current: boolean;
};
type History = {
  current: Version | null;
  versions: Version[];
  lineageId: string | null;
  configRevision: number;
};

const versionFieldNames: Record<string, string> = {
  name: "接口名称",
  method: "HTTP 方法",
  url: "请求URL",
  description: "接口说明",
  statusId: "接口状态",
  headers: "Header",
  query: "Query",
  path: "Path",
  bodyType: "正文类型",
  body: "请求体",
};
const versionLabel = (version: Version) =>
  version.version === null ? caption("当前版本") : "v" + version.version;
const comparisonVersionLabel = (version: Version) =>
  versionLabel(version) +
  (version.current && version.version !== null ? " · " + caption("当前版本") : "");

function sameVersionValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (
    !left || !right ||
    typeof left !== "object" || typeof right !== "object" ||
    Array.isArray(left) !== Array.isArray(right)
  ) return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameVersionValue(a[key], b[key]));
}

function VersionChanges(p: {
  source: RecordData;
  target: RecordData;
  sourceVersion: Version;
  targetVersion: Version;
}) {
  const stacked = () => windowSize().width < 660;
  const fields = computed(() =>
    [...new Set([...Object.keys(p.source), ...Object.keys(p.target)])].filter(
      (key) => !sameVersionValue(p.source[key], p.target[key]),
    ),
  );
  const isMultiline = (data: unknown) =>
    data !== undefined &&
    (typeof data === "object" || String(data).includes("\n") || String(data).length > 80);
  const formatVal = (data: unknown) =>
    data === undefined
      ? caption("未设置")
      : typeof data === "string"
        ? data
        : JSON.stringify(data, null, 2);
  function value(version: Version, data: unknown, previous: boolean) {
    return (
      <View style={{
        flex: stacked() ? undefined : 1,
        minWidth: 0,
        gap: 5,
        padding: 10,
        borderRadius: cornerRadius,
        borderWidth: 1,
        borderColor: previous ? colors().redBorder : colors().greenBorder,
        backgroundColor: previous ? colors().redSoft : colors().greenSoft,
      }}>
        <Label size={11} bold color={colors().secondary}>
          {comparisonVersionLabel(version)}
        </Label>
        {data === undefined ? (
          <Label>{caption("未设置")}</Label>
        ) : (
          <CodePreview
            label="版本字段内容"
            value={JSON.stringify(data, null, 2)}
            language="json"
            style={{ backgroundColor: "transparent" }}
            styles={{ content: { padding: 0 } }}
          />
        )}
      </View>
    );
  }
  return (
    <Scroll testID="request-version-changes" style={{ flex: 1, minHeight: 0 }}>
      <View style={{ gap: 12, paddingVertical: 4 }}>
        <If when={!fields().length}>
          {() => (
            <EmptyState
              compact
              icon="check"
              title="两个版本的接口定义相同"
              description="当前对照的两个历史快照没有字段差异。"
            />
          )}
        </If>
        <Each of={fields()} key={(key) => key}>
          {(field) => {
            const left = () => p.source[field()];
            const right = () => p.target[field()];
            const useDiff = () => isMultiline(left()) || isMultiline(right());
            return (
              <View style={{ gap: 6 }}>
                <Label bold>{caption(versionFieldNames[field()] ?? field())}</Label>
                <If
                  when={useDiff()}
                  else={
                    <View style={{
                      flexDirection: stacked() ? "column" : "row",
                      alignItems: "stretch",
                      gap: 8,
                    }}>
                      {value(p.sourceVersion, left(), true)}
                      {value(p.targetVersion, right(), false)}
                    </View>
                  }
                >
                  {() => (
                    <TextDiff
                      oldValue={formatVal(left())}
                      newValue={formatVal(right())}
                      language="json"
                      layout={stacked() ? "unified" : "split"}
                      style={{ minHeight: 120, maxHeight: 320 }}
                    />
                  )}
                </If>
              </View>
            );
          }}
        </Each>
      </View>
    </Scroll>
  );
}

function VersionsPanel(p: { w: Workspace; close: () => void }) {
  const w = p.w;
  const id = w.selected();
  const path = w.projectPath() + "/definition-history";
  const history = signal<History>();
  const error = signal(""),
    pending = signal(false),
    loading = signal(false);
  const section = signal("history");
  const detail = signal<Version>();
  const definition = signal<RecordData>();
  const compareWith = signal("");
  const comparison = signal<{ target: Version; definition: RecordData }>();
  const comparisonError = signal("");
  const compareRetry = signal(0);
  const tagging = signal<Version>();
  const tag = signal("");
  const reload = signal(0);
  let active = true;
  cleanup(() => {
    active = false;
  });
  const query = (subpath: string, fields: Record<string, string>) =>
    path +
    subpath +
    "?" +
    new URLSearchParams({ requestId: id, ...fields }).toString();
  const saved = () => w.listedRequests().some((request) => request.id === id);
  const busy = () => pending() || w.lifecycle() || w.saving() || !!w.running();
  const archived = () => history()?.versions || [];
  const records = () => {
    const current = history()?.current;
    return current ? [current, ...archived()] : archived();
  };
  const versions = () => {
    return section() === "tags"
      ? records().filter((version) => version.tag)
      : records();
  };
  const alternatives = () => records().filter((version) => version.id !== detail()?.id);
  const compareTarget = () => alternatives().find((version) => version.id === compareWith());
  function fetchDefinition(version: Version, signal?: AbortSignal) {
    const lineageId = history()?.lineageId;
    return w.api(
      query("/version", {
        historyId: version.id,
        ...(lineageId ? { lineageId } : {}),
      }),
      "GET",
      undefined,
      signal,
    );
  }
  effect(() => {
    compareRetry();
    const target = compareTarget();
    comparison.set(undefined);
    comparisonError.set("");
    if (!target || !detail()) return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    void fetchDefinition(target, controller.signal).then(
      (out) => {
        if (!controller.signal.aborted) comparison.set({ target, definition: out.definition });
      },
      (e) => {
        if (!controller.signal.aborted) comparisonError.set(e.message);
      },
    );
  });
  effect(() => {
    reload();
    w.project()?.configRevision;
    if (!saved()) return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    loading.set(true);
    error.set("");
    // The service retains at most 100 historical revisions per request.
    void w
      .api(query("", { limit: "100" }), "GET", undefined, controller.signal)
      .then(
        (out: History) => {
          if (!controller.signal.aborted) history.set(out);
        },
        (e) => {
          if (!controller.signal.aborted) error.set(e.message);
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) loading.set(false);
      });
  });
  async function show(version: Version) {
    compareWith.set("");
    detail.set(version);
    definition.set(undefined);
    error.set("");
    try {
      const out = await fetchDefinition(version);
      if (active && detail() === version) definition.set(out.definition);
    } catch (e) {
      if (active && detail() === version) error.set((e as Error).message);
    }
  }
  async function change(
    kind: "tag" | "restore",
    version: Version,
    tagName?: string,
  ) {
    const state = history();
    if (busy() || !state?.lineageId) return;
    pending.set(true);
    error.set("");
    try {
      if (kind === "restore") {
        const decision = await confirmDialog.show({
          tone: "info",
          title: caption("恢复接口版本"),
          description: caption("恢复后将保存为新的当前版本。"),
          actions: [
            { id: "cancel", label: caption("取消"), role: "cancel" },
            { id: "restore", label: caption("恢复"), role: "default" },
          ],
        });
        if (!active || decision.action !== "restore") return;
      }
      await w.changeRequestVersion({
        kind,
        requestId: id,
        lineageId: state.lineageId,
        historyId: version.id,
        configRevision: state.configRevision,
        ...(tagName === undefined ? {} : { tag: tagName }),
      });
      if (!active) return;
      detail.set(undefined);
      tagging.set(undefined);
      reload.set(reload() + 1);
    } catch (e) {
      if (active) error.set((e as Error).message);
    } finally {
      if (active) pending.set(false);
    }
  }
  return (
    <SidePanel
      id="request-versions-panel"
      title="版本管理"
      width={compareTarget() ? 768 : 412}
      close={p.close}
    >
      <View style={{ flex: 1, minHeight: 0, padding: 12, gap: 10 }}>
        <View
          style={{
            ...row,
            gap: 4,
            backgroundColor: colors().panel,
            borderRadius: cornerRadius,
            padding: 3,
          }}
        >
          <Each
            of={[
              ["history", "历史记录"],
              ["tags", "Tag 版本"],
            ]}
          >
            {(item) => (
              <Button
                label={caption(item()[1])}
                pressed={section() === item()[0]}
                selected={section() === item()[0]}
                onPress={() => {
                  section.set(item()[0]);
                  compareWith.set("");
                  detail.set(undefined);
                  tagging.set(undefined);
                }}
                style={{ flex: 1 }}
              />
            )}
          </Each>
        </View>
        <If when={error()}>
          {() => (
            <View style={{ ...row, gap: 6 }}>
              <Label wrap color={colors().red} style={{ flex: 1 }}>
                {error()}
              </Label>
              <Button
                label={caption("刷新")}
                disabled={busy() || loading()}
                onPress={() => reload.set(reload() + 1)}
              />
            </View>
          )}
        </If>
        <If when={tagging()}>
          {() => (
            <View
              style={{
                gap: 6,
                padding: 9,
                backgroundColor: colors().panel,
                borderRadius: cornerRadius,
              }}
            >
              <Label bold>{caption("设置 Tag 名称")}</Label>
              <Field
                id="request-version-tag"
                label={caption("Tag 名称")}
                value={tag()}
                change={tag.set}
                maxLength={200}
                placeholder="v1.0.0"
              />
              <View style={{ ...row, justifyContent: "flex-end", gap: 5 }}>
                <Button
                  label={caption("取消")}
                  disabled={busy()}
                  onPress={() => tagging.set(undefined)}
                />
                <If when={tagging()?.tag}>
                  {() => (
                    <Button
                      label={caption("移除 Tag")}
                      disabled={busy()}
                      onPress={() => void change("tag", tagging()!, "")}
                    />
                  )}
                </If>
                <Button
                  label={caption("保存 Tag")}
                  primary
                  disabled={busy() || !tag().trim()}
                  onPress={() => void change("tag", tagging()!, tag().trim())}
                />
              </View>
            </View>
          )}
        </If>
        <If
          when={detail()}
          else={
            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ gap: 5 }}>
                <If when={!versions().length && !error()}>
                  {() => (
                    <Label wrap color={colors().muted} style={{ padding: 8 }}>
                      {caption(
                        loading()
                          ? "正在读取版本…"
                          : !saved()
                            ? "保存接口后可查看版本。"
                            : section() === "tags"
                              ? "暂无 Tag 版本"
                              : "暂无历史记录",
                      )}
                    </Label>
                  )}
                </If>
                <Each of={versions()} key={(version) => version.id}>
                  {(version) => (
                    <View
                      style={{
                        ...row,
                        height: 39,
                        gap: 4,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                      }}
                    >
                      <Button
                        title={
                          caption("查看版本") + " " + versionLabel(version())
                        }
                        selected={version().current}
                        onPress={() => void show(version())}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          justifyContent: "flex-start",
                        }}
                      >
                        <Label bold color={colors().text}>
                          {versionLabel(version())}
                        </Label>
                        <Label
                          size={12}
                          style={{ flex: 1, minWidth: 0 }}
                          color={colors().muted}
                        >
                          {version().tag ||
                            (version().createdAt
                              ? new Date(version().createdAt!).toLocaleString()
                              : "")}
                        </Label>
                      </Button>
                      <Button
                        id={"request-version-tag-" + version().id}
                        title={caption("设置 Tag 名称")}
                        icon="tag-add"
                        disabled={busy() || !history()?.lineageId}
                        onPress={() => {
                          tag.set(version().tag);
                          tagging.set(version());
                        }}
                      />
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          }
        >
          {() => (
            <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
              <View style={{ ...row, flexWrap: "wrap", gap: 5 }}>
                <Button
                  label={caption("返回列表")}
                  icon="chevron-left"
                  onPress={() => {
                    compareWith.set("");
                    detail.set(undefined);
                  }}
                />
                <View style={{ flex: 1 }} />
                <Button
                  id="request-version-compare"
                  label={caption(compareTarget() ? "查看定义" : "对比版本")}
                  outline
                  disabled={!definition() || !alternatives().length}
                  onPress={() => compareWith.set(compareTarget() ? "" : alternatives()[0]?.id ?? "")}
                />
                <If when={!detail()?.current}>
                  {() => (
                    <Button
                      label={caption("恢复此版本")}
                      outline
                      disabled={!definition() || busy() || w.requestUnsaved(id)}
                      description={
                        w.requestUnsaved(id)
                          ? caption("请先保存当前接口的修改")
                          : undefined
                      }
                      onPress={() => void change("restore", detail()!)}
                    />
                  )}
                </If>
              </View>
              <If when={compareTarget()} else={<If
                when={definition()}
                else={
                  <Label color={colors().muted}>
                    {error() ? "" : caption("正在读取版本…")}
                  </Label>
                }
              >
                {() => (
                  <CodeEditor
                    accessibilityLabel={caption("接口版本定义")}
                    value={JSON.stringify(definition(), null, 2)}
                    language="json"
                    readOnly
                    softWrap
                    fontSize={points(12)}
                    style={{ flex: 1 }}
                  />
                )}
              </If>}>
                {(target) => (
                  <>
                    <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                      <Label bold>{caption("所选版本")} {versionLabel(detail()!)}</Label>
                      <Choice
                        id="request-version-compare-with"
                        customNames label={caption("对照版本")}
                        value={target().id}
                        options={alternatives().map((version) => ({
                          value: version.id,
                          label: comparisonVersionLabel(version) +
                            (version.tag ? " · " + version.tag : ""),
                        }))}
                        change={compareWith.set}
                        style={{ minWidth: 132, maxWidth: "100%" }}
                      />
                    </View>
                    <If when={comparison()?.target === target() ? comparison()?.definition : undefined} else={
                      <View style={{ ...row, gap: 6 }}>
                        <Label wrap style={{ flex: 1 }} color={colors().muted}>
                          {comparisonError() || caption("正在读取版本…")}
                        </Label>
                        <If when={comparisonError()}>
                          {() => (
                            <Button label={caption("刷新")} onPress={() => compareRetry.set(compareRetry() + 1)} />
                          )}
                        </If>
                      </View>
                    }>
                      {(other) => (
                        <VersionChanges
                          source={definition()!}
                          target={other()}
                          sourceVersion={detail()!}
                          targetVersion={target()}
                        />
                      )}
                    </If>
                  </>
                )}
              </If>
            </View>
          )}
        </If>
      </View>
    </SidePanel>
  );
}

export function RequestPanels(p: {
  w: Workspace;
  panel: RequestPanel;
  close: () => void;
}) {
  if (p.panel === "options")
    return (
      <SidePanel id="request-options-panel" title="请求选项" width={680} close={p.close}
        action={<Button id="request-options-save" label={caption("保存接口")} outline
          disabled={p.w.saving()} onPress={() => p.w.act(p.w.save)} />}>
        <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
          <RequestOptions w={p.w} />
        </Scroll>
      </SidePanel>
    );
  if (p.panel === "code") return <CodePanel w={p.w} close={p.close} />;
  if (p.panel === "versions") return <VersionsPanel w={p.w} close={p.close} />;
  if (p.panel === "statuses")
    return (
      <InterfaceStatuses
        w={p.w}
        layout={(addAction, content) => (
          <SidePanel
            id="request-status-panel"
            title="接口状态管理"
            width={760}
            close={p.close}
            action={addAction}
            closePlacement="footer"
          >
            <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
              {content}
            </Scroll>
          </SidePanel>
        )}
      />
    );
  return <DescriptionPanel w={p.w} close={p.close} />;
}

function DescriptionPanel(p: { w: Workspace; close: () => void }) {
  mountProjectDialog();
  let input: any;
  const width = () => Math.min(850, windowSize().width - 24);
  const height = () => Math.min(568, windowSize().height - 24);
  const left = () => (windowSize().width - width()) / 2;
  const top = () => (windowSize().height - height()) / 2;
  const close = () => p.close();
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (!confirmDialogOpen()) close();
        },
      },
      { scope: "app", when: "always", overFocused: true },
    ),
  );
  return (
    <Dialog
      testID="request-description-panel"
      accessibilityLabel={caption("接口说明")}
      animation={reduceAppMotion() ? "none" : "fade"}
      closeOnBackdropPress
      closeOnEscape={false}
      onOpen={() => input?.focus()}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      backdropStyle={dialogBackdrop()}
      style={{
        position: "absolute",
        left: left(),
        top: top(),
        width: width(),
        height: height(),
        ...dialogSurfaceStyle(),
      }}
    >
      <OriginSpringSurface
        style={{
          flex: 1,
          minHeight: 0,
        }}
      >
        <DialogHeader
          title={caption("接口说明")}
          titleSize={15}
          height={48}
          paddingHorizontal={12}
          onClose={close}
        />
        <View style={{ padding: 12 }}>
          <DesignMetadata
            w={p.w}
            height={height() - 132}
            bindInput={(v) => (input = v)}
          />
        </View>
      </OriginSpringSurface>
    </Dialog>
  );
}
