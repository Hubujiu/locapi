import { codeFormatColor } from "./code-format-colors";
import { codeFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Clipboard,
  Scroll,
  View,
  cleanup,
  computed,
  signal,
  windowSize,
} from "nsh";
import { CodeEditor, CodePreview } from "./CodeEditor";
import {
  assertionCounts,
  assertionState,
} from "../../src/shared/assertion-state.js";
import { debugExampleChoices } from "../../src/shared/http-debug-example-model.js";
import { readGraphQLNamedQueries } from "../../src/shared/graphql-named-queries.js";
import {
  detectedFormat,
  formats,
} from "../../src/shared/http-response-presentation.js";

function withinLineLimit(text: string, limit = 4096) {
  let lines = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10 && ++lines > limit) return false;
  }
  return true;
}
import {
  responseEncodings,
  textPreviewBase64,
} from "../../src/shared/http-response-encodings.js";
import { liveJSONView, responsePage } from "../../src/shared/response-json.js";
import {
  Button,
  DropdownItem,
  DropdownMenu,
  Choice,
  Label,
  caption,
  colors,
  options,
  points,
  row,
} from "./controls";
import { ResponseCapture } from "./ResponseCapture";
import { SegmentedTabs } from "./SegmentedTabs";
import { StaticResponse } from "./StaticResponse";
import type { RecordData, Workspace } from "./workspace";

const modes = [
  { key: "pretty", id: "response-view-pretty", label: "美化" },
  { key: "raw", id: "response-view-raw", label: "原生" },
  { key: "preview", id: "response-view-preview", label: "预览" },
  { key: "visualize", id: "response-view-visualize", label: "可视化" },
] as const;
const viewMemory = new WeakMap<
  RecordData,
  {
    format: string;
    wrap: boolean;
    inspection: boolean;
    text: string;
    encoding: string;
  }
>();
const formatted = new WeakMap<RecordData, ReturnType<typeof liveJSONView>>();
function liveJSON(result: RecordData) {
  if (!formatted.has(result)) formatted.set(result, liveJSONView(result.body, result.jsonPreview));
  return formatted.get(result) ?? null;
}
export function ResponseBody(p: { w: Workspace; result: RecordData }) {
  const w = p.w,
    r = p.result,
    owner = w.project()!.id,
    id = w.selected(),
    initial = liveJSON(r);
  const saved = viewMemory.get(r) || {
    format: detectedFormat(r, initial),
    wrap: false,
    inspection: w.preferences()["after-send-show-assertions"] === "on",
    text: r.body,
    encoding: "UTF-8",
  };
  viewMemory.set(r, saved);
  const raw = signal<string>(saved.text),
    pretty = computed(() =>
      raw() === r.body ? initial : liveJSONView(raw()),
    );
  const format = signal(saved.format),
    encoding = signal(saved.encoding),
    requested = signal(saved.encoding),
    wrap = signal(saved.wrap),
    inspected = signal(saved.inspection);
  const mode = () =>
      w.responseFormats()[id] || (initial === null ? "raw" : "pretty"),
    graphical = () => ["preview", "visualize"].includes(mode());
  const language = () =>
    format() === "auto" ? detectedFormat(r, pretty()) : format();
  const content = () =>
    mode() === "raw" || !["json", "auto"].includes(format())
      ? raw()
      : (pretty()?.full() ?? raw());
  const pageIndex = signal(0);
  const renderedPage = signal<{
    index: number;
    pages: number;
    text: string;
  } | null>(null);
  let pageTicket = 0;
  const formattedMode = () =>
    mode() === "preview" ||
    (mode() !== "raw" && ["json", "auto"].includes(format()));
  const page = computed(() => {
    if (formattedMode() && pretty()) {
      const cached = renderedPage();
      if (raw() === r.body && cached && cached.index === pageIndex())
        return cached;
      return pretty()!.page(pageIndex());
    }
    return responsePage(raw(), pageIndex(), raw() === r.body && r.jsonPreview?.dense === true);
  });
  // Raw pages can start in the middle of a line. Cache only line offsets,
  // so paging forward scans each preceding chunk at most once.
  const rawLineStarts = computed(() => {
    const text = raw();
    const dense = text === r.body && r.jsonPreview?.dense === true;
    const starts = [1];
    return (index: number) => {
      while (starts.length <= index) {
        const prev = starts.length - 1;
        const chunk = responsePage(text, prev, dense).text;
        let line = starts[prev];
        for (let i = 0; i < chunk.length; i++) if (chunk.charCodeAt(i) === 10) line++;
        starts.push(line);
      }
      return starts[index];
    };
  });
  const lineNumbers = computed(() => {
    const current = page();
    if (!withinLineLimit(current.text)) return false;
    if (!current.index || (formattedMode() && pretty())) return true;
    const first = rawLineStarts()(current.index);
    return (line: number) => String(first + line);
  });
  async function turnPage(index: number) {
    const current = ++pageTicket;
    const view = pretty();
    const input = formattedMode() && raw() === r.body && view && "input" in view
      ? view.input?.(index)
      : null;
    const active = () => current === pageTicket && owns() && view === pretty();
    if (input && w.desktop?.formatResponsePage) {
      try {
        const text = await w.desktop.formatResponsePage(input);
        if (!active()) return;
        if (typeof text === "string") renderedPage.set({ index, pages: page().pages, text });
      } catch {
        // Older hosts and interrupted IPC use the local one-page formatter.
      }
    }
    if (active()) pageIndex.set(index);
  }
  const width = signal(850),
    height = signal(253),
    compact = () => width() < points(620),
    stackedInspection = () => compact() || height() < 150;
  const target = signal<{
    key: string;
    name: string;
    row?: RecordData;
    status?: number;
    named?: boolean;
  } | null>(null);
  const canDecode = () => r.textPreviewBytes !== undefined,
    counts = () => assertionCounts(r.assertions);
  let live = true,
    ticket = 0;
  cleanup(() => {
    live = false;
    ticket++;
  });
  const owns = () =>
    live &&
    w.project()?.id === owner &&
    w.selected() === id &&
    w.activeResult() === r &&
    w.pane() === "apis" &&
    w.mode() === "调试" &&
    w.responseTab() === "实时响应";
  async function decode(next: string) {
    if (!canDecode() || !owns()) return;
    const version = ++ticket;
    requested.set(next);
    try {
      let value = r.body;
      if (next !== "UTF-8") {
        const base64 = textPreviewBase64(r);
        if (base64 === null) throw Error("响应的原始字节不完整");
        const decoded = await w.api("/http-response/decode", "POST", {
          encoding: next,
          base64,
        });
        if (typeof decoded?.text !== "string") throw Error("响应解码结果无效");
        value = decoded.text;
      }
      if (version !== ticket || !owns()) return;
      pageTicket++;
      renderedPage.set(null);
      saved.text = value;
      saved.encoding = next;
      encoding.set(next);
      raw.set(value);
      w.responseEncodings.set(id, next);
    } catch (e) {
      if (version === ticket && owns()) {
        requested.set(encoding());
        w.say((e as Error).message);
      }
    }
  }
  const preferred = w.responseEncodings.get(id);
  if (preferred && preferred !== saved.encoding) void decode(preferred);
  const choices = () => {
    const request = w.current()!,
      named =
        request.graphqlEditorVersion === 1
          ? readGraphQLNamedQueries(request)
          : null;
    if (named)
      return named.items.map((i) => ({ key: i.id, name: i.name, named: true }));
    return [
      ...debugExampleChoices(request).choices.map((i) => ({
        ...i,
        status: i.row?.status ?? i.status,
      })),
      { key: "new", name: caption("新增响应示例") },
    ];
  };
  function capture(key: string) {
    if (!owns()) return;
    const item = choices().find((v) => v.key === key);
    if (!item) throw Error("响应示例已变化");
    if (item.row) w.exampleDrafts.assertReplaceable(item.row);
    target.set(
      key === "new"
        ? { key, name: r.status < 400 ? "成功" : "失败", status: r.status }
        : item,
    );
  }
  function copyResponse(text: string, status: string) {
    w.act(async () => {
      if (!owns()) return;
      await Clipboard.write({ text });
      if (owns()) w.say(status);
    });
  }
  function toggleInspection() {
    saved.inspection = !inspected();
    inspected.set(saved.inspection);
  }
  function changeMode(key: string) {
    pageTicket++;
    w.responseFormats.set({ ...w.responseFormats(), [id]: key });
  }
  function toolbar() {
    return (
      <View
        role="toolbar"
        accessibilityLabel="响应显示格式"
        style={{
          ...row,
          minHeight: 41,
          paddingVertical: 4,
          gap: compact() ? 4 : 8,
          rowGap: 4,
          flexWrap: "wrap",
          alignContent: "center",
          flexShrink: 0,
        }}
      >
        <If when={compact()} else={
          <SegmentedTabs compact label="响应显示模式" items={modes}
            selected={mode()} onSelect={changeMode} />
        }>
          {() => (
            <Choice id="response-mode" label={caption("响应显示模式")}
              value={mode()} change={changeMode}
              options={modes.map(({ key, label }) => ({ value: key, label: caption(label) }))}
              style={{ width: points(80), height: 30, paddingHorizontal: 4, gap: 4, borderWidth: 1, borderColor: colors().edge }} />
          )}
        </If>
        <Choice
          id="response-format"
          label={caption("响应格式")}
          valueColor={codeFormatColor}
          value={format()}
          disabled={["raw", "visualize"].includes(mode())}
          options={formats.map(([value, label]) => ({ value, label }))}
          change={(v) => {
            pageTicket++;
            saved.format = v;
            format.set(v);
          }}
          style={{
            height: 30,
            width: points(compact() ? 84 : 96),
            ...(compact() ? { paddingHorizontal: 4, gap: 4 } : {}),
            borderWidth: 1,
            borderColor: colors().edge,
          }}
        />
        <Choice
          label={caption("响应字符编码")}
          value={requested()}
          options={options(responseEncodings)}
          disabled={!canDecode()}
          change={(v) => void decode(v)}
          style={{
            height: 30,
            width: compact() ? points(80) : 113,
            ...(compact() ? { paddingHorizontal: 4, gap: 4 } : {}),
            borderWidth: 1,
            borderColor: colors().edge,
          }}
        />
        <Button
          title={caption("复制响应正文")}
          description={
            encoding() === "UTF-8" ? undefined : caption("复制初始响应正文")
          }
          icon="copy-request"
          disabled={mode() === "visualize"}
          style={{ height: 32, width: 28, paddingHorizontal: 0 }}
          onPress={() =>
            copyResponse(
              encoding() === "UTF-8" ? content() : r.body,
              "已复制响应正文",
            )
          }
        />
        <If
          when={encoding() !== "UTF-8" && raw() !== r.body && mode() !== "visualize"}
        >
          {() => (
            <Button
              id="response-copy-decoded"
              title={caption("复制转码正文")}
              label={compact() ? undefined : caption("复制转码正文")}
              icon={compact() ? "copy-request" : undefined}
              color={colors().blue}
              style={{ height: 32, width: compact() ? 24 : undefined, paddingHorizontal: compact() ? 0 : 8 }}
              onPress={() => copyResponse(content(), "已复制转码正文")}
            />
          )}
        </If>
        <Button
          id="response-wrap"
          title={caption("自动换行")}
          icon="wrap-text"
          disabled={graphical()}
          selected={wrap()}
          style={{ height: 32, width: 28, paddingHorizontal: 0 }}
          onPress={() => {
            saved.wrap = !wrap();
            wrap.set(saved.wrap);
          }}
        />
        <Button
          id="response-inspection"
          title={caption("断言与校验")}
          icon="response-inspect"
          expanded={inspected()}
          selected={inspected()}
          style={{ marginLeft: "auto", height: 30, width: 28, paddingHorizontal: 0 }}
          onPress={toggleInspection}
        />
        <DropdownMenu
          align="end"
          offset={4}
          trigger={
            <Button
              id="response-capture"
              title={caption("保存为响应示例")}
              label={compact() ? undefined : caption("保存为响应示例")}
              icon={compact() ? "save" : undefined}
              hasPopup
              style={{
                height: 30,
                width: compact() ? 28 : undefined,
                paddingHorizontal: compact() ? 0 : 12,
                backgroundColor: colors().subtle,
              }}
              hoverStyle={{ backgroundColor: colors().soft }}
            />
          }
          popupStyle={{
            width: Math.min(236, windowSize().width * 0.76),
            maxHeight: Math.min(244, windowSize().height * 0.4),
            padding: 7,
          }}
        >
          <Each of={choices()} key={(item) => item.key}>
            {(item) => (
              <DropdownItem
                testID={"capture-choice-" + item().key}
                accessibilityLabel={item().name}
                onSelect={() => w.act(() => capture(item().key))}
                style={{
                  ...row,
                  paddingHorizontal: 7,
                  paddingVertical: 6,
                  minHeight: 32,
                  justifyContent: "space-between",
                }}
              >
                <Label
                  color={item().key === "new" ? colors().blue : colors().text}
                >
                  {item().name}
                </Label>
                <If when={item().status != null}>
                  {() => (
                    <Label size={12} tabular color={colors().muted}>
                      ({item().status})
                    </Label>
                  )}
                </If>
              </DropdownItem>
            )}
          </Each>
        </DropdownMenu>
      </View>
    );
  }
  function inspection() {
    return (
      <Scroll
        style={{
          width: stackedInspection() ? "100%" : Math.min(270, width() * 0.33),
          maxHeight: stackedInspection() ? Math.max(55, Math.min(156, height() - 42)) : undefined,
          flexShrink: 0,
          backgroundColor: colors().subtle,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
        }}
      >
        <View style={{ padding: 11, gap: 8 }}>
          <Label bold>{caption("断言与校验")}</Label>
          <Label wrap tabular color={colors().muted}>
            {caption("通过")} {counts().passed} · {caption("失败")}{" "}
            {counts().failed} · {caption("跳过")} {counts().skipped}
          </Label>
          <If when={!r.assertions?.length}>
            {() => (
              <Label wrap color={colors().muted}>
                {caption("当前响应没有断言结果")}
              </Label>
            )}
          </If>
          <Each of={(r.assertions || []) as RecordData[]}>
            {(a) => {
              const state = assertionState(a());
              return (
                <View style={{ ...row, gap: 4 }}>
                  <Label
                    color={
                      state === "passed"
                        ? colors().green
                        : state === "failed"
                          ? colors().red
                          : colors().muted
                    }
                  >
                    {caption(
                      { passed: "通过", failed: "失败", skipped: "跳过" }[
                        state
                      ],
                    )}
                  </Label>
                  <Label wrap style={{ flex: 1 }}>
                    {String(
                      a().name || a().message || a().target || "断言",
                    )}
                  </Label>
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>
    );
  }
  function canvas() {
    return (
      <If
        when={graphical()}
        else={
          <CodeEditor
            testID="response-code"
            accessibilityLabel={caption("响应正文")}
            readOnly
            value={page().text}
            language={language()}
            softWrap={wrap()}
            lineNumbers={lineNumbers()}
            folding={false}
            activeLine={false}
            indentGuides={false}
            completion={false}
            scrollBeyondLastLine={false}
            fontFamily={codeFontFamily}
            fontSize={points(12)}
            lineHeight={points(16)}
            style={{ flex: 1, minHeight: 0, backgroundColor: colors().bg }}
            styles={{
              line: { color: colors().text },
              gutter: {
                minWidth: compact() ? 34 : 62,
                paddingRight: compact() ? 8 : 24,
                borderRightWidth: 1,
                borderColor: colors().line,
                backgroundColor: colors().bg,
              },
              lineNumber: { color: colors().muted },
              content: {
                paddingHorizontal: 10,
                paddingVertical: 8,
              },
            }}
          />
        }
      >
        {() => (
          <Scroll
            style={{
              flex: 1,
              minHeight: 0,
              borderWidth: 1,
              borderColor: colors().line,
              padding: 10,
              borderRadius: cornerRadius,
              backgroundColor: colors().subtle,
            }}
          >
            <If
              when={
                mode() === "visualize"
                  ? typeof r.visualization === "string"
                  : language() === "html"
              }
              else={mode() === "visualize" ? (
                <Label wrap>{caption("当前响应暂无可视化内容")}</Label>
              ) : (
                <CodePreview label="响应正文" value={page().text} language={language()} />
              )}
            >
              {() => (
                <StaticResponse
                  source={mode() === "visualize" ? r.visualization : raw()}
                />
              )}
            </If>
          </Scroll>
        )}
      </If>
    );
  }
  return (
    <View
      onLayout={(e) => {
        width.set(e.bounds.size.width);
        height.set(e.bounds.size.height);
      }}
      style={{ flex: 1, minHeight: 0 }}
    >
      {toolbar()}
      <If when={page().pages > 1 && mode() !== "visualize" && !(mode() === "preview" && language() === "html")}>
        {() => (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Button label="上一页" disabled={page().index === 0} onPress={() => void turnPage(page().index - 1)} />
            <Label>大响应分段显示 · {page().index + 1} / {page().pages}</Label>
            <Button label="下一页" disabled={page().index + 1 >= page().pages} onPress={() => void turnPage(page().index + 1)} />
          </View>
        )}
      </If>
      <If
        when={inspected() && stackedInspection()}
        else={
          <View style={{ flex: 1, minHeight: 0, flexDirection: "row", gap: 7 }}>
            <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{canvas()}</View>
            <If when={inspected()}>{inspection}</If>
          </View>
        }
      >
        {() => (
          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <View style={{ gap: 6 }}>
              {inspection()}
              <View style={{ height: Math.max(112, height() - 42) }}>{canvas()}</View>
            </View>
          </Scroll>
        )}
      </If>
      <If when={!!target()}>
        {() => (
          <ResponseCapture
            w={w}
            source={r}
            target={target()!}
            close={() => target.set(null)}
          />
        )}
      </If>
    </View>
  );
}
