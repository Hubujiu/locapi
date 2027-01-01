import { ParameterDraftTable } from "./requests/RequestForm";
import { codeFontFamily } from "./typography";
import { cornerRadius } from "./theme";
import { httpMethodColor } from "./http-method-colors";
import { Scroll, View, signal, windowSize, type ScrollRef } from "nsh";
import {
  httpRequestHeaderRows,
  httpResponseCookieFields,
  httpResponseCookieLines,
  httpResponseHeaderRows,
} from "../../src/shared/http-response-headers.js";
import { httpTimingRows } from "../../src/shared/http-timing-view.js";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import {
  assertionCounts,
  assertionOperatorLabels,
  assertionState,
} from "../../src/shared/assertion-state.js";
import { Button, Field, Glyph, Label, caption, colors, points, row } from "./controls";
import { SegmentedTabs } from "./SegmentedTabs";
import { StaticResponse } from "./StaticResponse";
import { CodePreview } from "./CodeEditor";
import { SkeletonStatusPill } from "./Skeleton";
import { EmptyState, MethodBadge } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

// The history drawer has 550 points of content at its standard width.
// Each column supplies the live flex, live minimum, and compact width.
const cookieHeadings = [
  ["Name", 1.1, 132, 66],
  ["Value", 2.2, 0, 88],
  ["Domain", 1.1, 0, 72],
  ["Path", 0.75, 70, 60],
  ["Expires", 1.6, 136, 96],
  ["HttpOnly", 0.72, 88, 74],
  ["Secure", 0.65, 80, 64],
] as const;
const historyCookieWidth = cookieHeadings.reduce((sum, column) => sum + column[3], 0);
const cookieScrollKeys = ["ArrowLeft", "ArrowRight", "Home", "End"];
const unsentSections = [
  ["header", "Header", "未定义请求头"],
  ["query", "Query", "未定义 URL 参数"],
  ["path", "Path", "未定义路径参数"],
  ["body", "Body", "未定义请求体"],
];
export function ResultLiteral(p: { value: unknown; id?: string; label?: string }) {
  return (
    <CodePreview
      id={p.id}
      label={p.label ?? "详情"}
      value={typeof p.value === "string" ? p.value : (JSON.stringify(p.value, null, 2) ?? "")}
      styles={{ content: { padding: 0 } }}
    />
  );
}
export function EmptyData(p: { message?: string }) {
  return (
    <EmptyState
      icon="body-empty"
      title={p.message || "暂无数据"}
      style={{ minHeight: 180, paddingBottom: 24 }}
    />
  );
}
export function EmptyEvidence(p: { message?: string }) {
  return (
    <View style={{ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
      <EmptyData message={p.message} />
    </View>
  );
}

function UnsentActual(p: { w: Workspace }) {
  const w = p.w,
    request = w.current()!,
    key = w.project()!.id + "/" + request.id,
    active = signal(w.unsentSections.get(key) || "header");
  const narrow = () => windowSize().width <= 760;
  const current = () => unsentSections.find(([id]) => id === active()) ?? unsentSections[0];
  return (
    <Scroll style={{ flex: 1 }}>
      <View style={{ paddingTop: narrow() ? 12 : 16 }}>
        <Label size={14}>{caption("请求URL")}</Label>
        <MethodBadge
          method={w.current()?.method || request.method}
          size="md"
          style={{ alignSelf: "flex-start", height: 24, marginTop: narrow() ? 8 : 20, marginBottom: narrow() ? 12 : 28 }}
        />
        <Label size={14}>{caption("请求参数")}</Label>
        <SegmentedTabs
          label="实际请求参数"
          items={unsentSections.map(([key, label]) => ({ key, label, id: "unsent-" + key }))}
          selected={current()[0]}
          onSelect={(id) => {
            w.unsentSections.set(key, id);
            active.set(id);
          }}
          style={{ alignSelf: "flex-start", marginTop: 8, marginBottom: 12 }}
        />
        <View
          role="tabpanel"
          focusable
          accessibilityLabel={current()[1]}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
        >
          <EmptyEvidence message={current()[2]} />
        </View>
      </View>
    </Scroll>
  );
}
export function CookieTable(p: { lines: string[]; history?: boolean }) {
  const order = p.history ? [0, 1, 5, 2, 4, 3, 6] : [0, 1, 2, 3, 4, 5, 6];
  const width = signal(0);
  const raw = signal(false);
  const scrollFocused = signal(false);
  const tableWidth = () => Math.max(points(p.history ? historyCookieWidth : 756), width());
  let viewport: ScrollRef | undefined;
  let offset = 0;
  function moveTable(key: string) {
    const last = tableWidth() - width();
    const next = {
      Home: 0,
      End: last,
      ArrowLeft: offset - 64,
      ArrowRight: offset + 64,
    }[key];
    if (next === undefined) return;
    offset = Math.min(last, Math.max(0, next));
    viewport?.scrollTo({ x: offset, animated: false });
  }
  function cells(values: (string | null)[], heading = false) {
    return (
      <View
        role="row"
        style={{
          ...row,
          alignItems: "stretch",
          minHeight: 37,
          paddingVertical: 8,
          backgroundColor: heading ? colors().panel : colors().surface,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Each of={order}>
          {(index) => (
            <View
              role={heading ? "columnheader" : "cell"}
              style={{
                flex: cookieHeadings[index()][p.history ? 3 : 1],
                minWidth: p.history ? 0 : points(cookieHeadings[index()][2]),
                paddingHorizontal: p.history ? 5 : 8,
                justifyContent: "center",
                alignItems: index() >= 5 ? "center" : "stretch",
              }}
            >
              <Label
                wrap
                size={p.history ? 13 : 14}
                color={heading || values[index()] === null ? colors().muted : colors().text}
                style={heading ? { fontWeight: "500" } : { userSelect: "text" }}
              >
                {values[index()] ?? "—"}
              </Label>
            </View>
          )}
        </Each>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <If when={p.lines.length > 0}>
        {() => (
          <Button
            id="response-cookie-view"
            label={caption(raw() ? "显示 Cookie 表格" : "显示原始值")}
            outline
            style={{ alignSelf: "flex-end" }}
            onPress={() => raw.set(!raw())}
          />
        )}
      </If>
      <If when={raw()} else={
        <View
          style={{
            overflow: "hidden",
          }}
        >
          <Scroll
            testID="response-cookie-table"
            horizontal
            focusable
            accessibilityLabel={caption("响应 Cookie 表格滚动区")}
            ref={(view) => {
              viewport = view;
              offset = 0;
            }}
            onLayout={(e) => width.set(e.bounds.size.width)}
            captureKeys={
              scrollFocused() && tableWidth() > width() ? cookieScrollKeys : undefined
            }
            onFocus={() => scrollFocused.set(true)}
            onBlur={() => scrollFocused.set(false)}
            onScroll={(e) => {
              offset = e.offset.x;
            }}
            onKeyDown={(e) => {
              if (scrollFocused()) moveTable(e.key);
            }}
            focusVisibleStyle={{
              outlineWidth: 2,
              outlineOffset: -2,
              outlineColor: colors().blue,
            }}
          >
            <View
              role="table"
              accessibilityLabel={caption("响应 Cookie")}
              style={{ width: tableWidth() }}
            >
              {cells(cookieHeadings.map(([label]) => label), true)}
              <Each of={p.lines}>
                {(line) => cells(httpResponseCookieFields(line()))}
              </Each>
            </View>
          </Scroll>
          <If when={!p.lines.length}>
            {() => <EmptyData message="暂无 Cookie" />}
          </If>
        </View>
      }>
        {() => <ResultLiteral id="response-cookie-raw" label="原始 Cookie 值" value={p.lines} />}
      </If>
    </View>
  );
}
function logText(value: unknown) {
  return typeof value === "string" ? value : (JSON.stringify(value) ?? "");
}

function consoleRow(value: unknown, index: number) {
  const item = value && typeof value === "object" ? (value as RecordData) : {};
  const phase = String(item.phase || item.level || "");
  const source =
    phase === "before" ? caption("预执行操作") : phase === "after" ? caption("后执行操作") : phase;
  const at = item.at ?? item.time ?? item.timestamp;
  const date = typeof at === "string" || typeof at === "number" ? new Date(at) : undefined;
  // Older records have no per-line clock. Never substitute the time of this preview.
  const stamp =
    date && Number.isFinite(date.getTime())
      ? [date.getHours(), date.getMinutes(), date.getSeconds()]
          .map((n) => String(n).padStart(2, "0"))
          .join(":")
      : typeof at === "string" && /^\d\d:\d\d:\d\d$/.test(at)
        ? at
        : "";
  return {
    stamp: stamp || (source ? "" : "#" + (index + 1)),
    source,
    text: logText(item.message === undefined ? value : item.message),
  };
}

export function ConsoleEntries(p: { logs: unknown; history?: boolean }) {
  const logs = p.logs;
  if (logs == null || (Array.isArray(logs) && !logs.length))
    return <EmptyData message={p.history ? "暂无数据" : "暂无脚本日志"} />;
  const raw = signal(false);
  const limit = signal(100);
  const prefix = p.history ? "sent" : "response";
  const literal = () => <ResultLiteral id={prefix + "-evidence-控制台"} label="控制台" value={logs} />;
  if (!Array.isArray(logs)) return literal();
  const rows = logs.map(consoleRow);
  const hasTimes = rows.some((item) => !!item.stamp);
  const hasSource = rows.some((item) => !!item.source);
  return (
    <View style={{ gap: 6, minWidth: 0 }}>
      <Button
        id={prefix + "-console-view"}
        outline
        label={caption(raw() ? "日志列表" : "原始 JSON")}
        pressed={raw()}
        style={{ alignSelf: "flex-end", height: 28 }}
        onPress={() => raw.set(!raw())}
      />
      <If
        when={raw()}
        else={
          <View>
            <Each of={rows.slice(0, limit())}>
              {(item) => (
                <View
                  style={{
                    ...row,
                    gap: 10,
                    minHeight: 36,
                    paddingHorizontal: 8,
                    paddingVertical: 8,
                    alignItems: "flex-start",
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <If when={hasTimes}>
                    {() => (
                      <Label
                        size={12}
                        tabular
                        color={colors().muted}
                        style={{ width: points(60), userSelect: "text" }}
                      >
                        {item().stamp}
                      </Label>
                    )}
                  </If>
                  <If when={hasSource}>
                    {() => (
                      <Label
                        wrap
                        size={13}
                        color={colors().secondary}
                        style={{ width: points(83), userSelect: "text" }}
                      >
                        {item().source}
                      </Label>
                    )}
                  </If>
                  <Label wrap style={{ flex: 1, minWidth: 0, userSelect: "text" }}>
                    {item().text}
                  </Label>
                </View>
              )}
            </Each>
            <If when={limit() < rows.length}>
              {() => <Button label={caption("加载更多")} onPress={() => limit.set(limit() + 100)} />}
            </If>
          </View>
        }
      >
        {literal}
      </If>
    </View>
  );
}

function UnsentTable(p: { cookie: boolean }) {
  return (
    <Scroll style={{ flex: 1, paddingTop: 12 }}>
      <If when={p.cookie} else={<EmptyEvidence />}>
        {() => <CookieTable lines={[]} />}
      </If>
    </Scroll>
  );
}
export function HeaderEvidence(p: { w: Workspace; rows: string[][]; prefix: string }) {
  // Keep edits in a disposable view. Raw request and response records never change.
  const draft = signal<RecordData[]>(p.rows.map(([key, value]) => ({ key, value })));
  const expanded = signal(false);
  const changes = signal(false);
  function update(next: RecordData[]) {
    draft.set(next);
    changes.set(true);
  }
  return (
    <View style={{ gap: 6 }}>
      <If
        when={expanded()}
        else={
          <View style={{ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
            <Each of={draft()} key={(_, i) => i}>
              {(item, index) => {
                const height = signal(32);
                return (
                  <View
                    style={{
                      ...row,
                      minHeight: 36,
                      borderColor: colors().line,
                      borderTopWidth: index() ? 1 : 0,
                      paddingVertical: 2,
                    }}
                  >
                    <Label
                      wrap
                      size={13}
                      color={colors().secondary}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        paddingHorizontal: 8,
                        userSelect: "text",
                      }}
                    >
                      {item().key}
                    </Label>
                    <Field
                      id={p.prefix + "-value-" + index()}
                      cell
                      multiline
                      label={item().key || caption("参数值")}
                      style={{
                        flex: 1,
                        fontSize: 13,
                        height: height(),
                        backgroundColor: "transparent",
                      }}
                      value={item().value ?? ""}
                      onContentSizeChange={(e) =>
                        height.set(Math.min(168, Math.max(32, e.size.height)))
                      }
                      change={(value) => {
                        const next = draft().slice();
                        next[index()] = { ...item(), value };
                        update(next);
                      }}
                    />
                  </View>
                );
              }}
            </Each>
          </View>
        }
      >
        {() => <ParameterDraftTable w={p.w} prefix={p.prefix} initial={draft()} change={update} />}
      </If>
      <View style={{ ...row, justifyContent: "flex-end", gap: 8 }}>
        <If when={changes() || expanded()}>
          {() => (
            <Label wrap size={12} color={colors().muted} style={{ flex: 1 }}>
              {caption("临时编辑不影响原始记录")}
            </Label>
          )}
        </If>
        <Button
          id={p.prefix + "-view"}
          label={caption(expanded() ? "简洁视图" : "临时编辑")}
          pressed={expanded()}
          color={colors().blue}
          style={{ height: 26 }}
          onPress={() => expanded.set(!expanded())}
        />
      </View>
    </View>
  );
}

function Headers(p: { w: Workspace; rows: string[][]; request?: boolean }) {
  if (!p.rows.length) return <EmptyEvidence message={p.request ? unsentSections[0][2] : undefined} />;
  return <HeaderEvidence w={p.w} prefix={p.request ? "actual-header" : "wire-header"} rows={p.rows} />;
}

type RedirectHop = { url: string; method: string; status: number };

function ActualRedirectTrace(p: { hops: RedirectHop[] }) {
  const expanded = signal(false);
  const summary = p.hops.map(({ status }) => status).join(" → ");
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        backgroundColor: colors().subtle,
      }}
    >
      <Button
        id="response-redirect-trace"
        title={caption("重定向链")}
        description={summary}
        tooltip={caption(expanded() ? "收起重定向链" : "展开重定向链")}
        expanded={expanded()}
        icon={expanded() ? "chevron-down" : "chevron-right"}
        style={{ justifyContent: "flex-start", gap: 8, minHeight: 36, height: undefined, padding: 8 }}
        onPress={() => expanded.set(!expanded())}
      >
        <Label bold wrap style={{ flex: 1 }}>
          {caption("重定向链")}
        </Label>
        <Label wrap size={11} color={colors().muted} style={{ fontFamily: codeFontFamily }}>
          {summary}
        </Label>
      </Button>
      <If when={expanded()}>
        {() => (
          <Each of={p.hops}>
            {(hop) => {
              const statusInk = () =>
                hop().status >= 400
                  ? colors().red
                  : hop().status >= 300
                    ? colors().amberInk
                    : colors().green;
              return (
                <View
                  style={{
                    ...row,
                    alignItems: "flex-start",
                    borderTopWidth: 1,
                    borderColor: colors().line,
                    padding: 8,
                    gap: 12,
                  }}
                >
                  <Label
                    bold
                    size={11}
                    color={statusInk()}
                    style={{
                      minWidth: 28,
                      paddingVertical: 4,
                      textAlign: "center",
                      borderRadius: cornerRadius,
                      backgroundColor: statusInk() + "17",
                    }}
                  >
                    {hop().status}
                  </Label>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Label bold size={11} color={httpMethodColor(hop().method)}>
                      {hop().method}
                    </Label>
                    <Label wrap size={12} style={{ fontFamily: codeFontFamily, userSelect: "text" }}>
                      {hop().url}
                    </Label>
                  </View>
                </View>
              );
            }}
          </Each>
        )}
      </If>
    </View>
  );
}

function SentActual(p: { w: Workspace; request: RecordData; timing?: RecordData }) {
  const raw = signal(false);
  const details = p.request;
  const headerRows = httpRequestHeaderRows(details);
  const timingRows = httpTimingRows(p.timing);
  const method = typeof details.method === "string" ? details.method : "";
  const accent = () => httpMethodColor(method);
  const hasBody = details.body != null && details.body !== "";
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{ ...row, flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}
      >
        <Label bold size={13}>{caption("请求详情")}</Label>
        <Button
          id="response-actual-view"
          label={caption(raw() ? "请求详情" : "原始 JSON")}
          pressed={raw()}
          outline
          size={12}
          onPress={() => raw.set(!raw())}
        />
      </View>
      <If when={raw()} else={
        <View style={{ gap: 8 }}>
          <View
            style={{
              gap: 4,
              padding: 8,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}
          >
            <View style={{ ...row, gap: 8 }}>
              <If when={!!method}>
                {() => (
                  <Label
                    bold
                    size={11}
                    color={accent()}
                    style={{
                      paddingHorizontal: 4,
                      paddingVertical: 4,
                      borderRadius: cornerRadius,
                      backgroundColor: accent() + "18",
                    }}
                  >
                    {method}
                  </Label>
                )}
              </If>
              <Label size={12} color={colors().secondary}>{caption("请求URL")}</Label>
            </View>
            <Label mono wrap style={{ userSelect: "text" }}>{details.url}</Label>
          </View>
          <If when={timingRows.length > 0}>
            {() => (
              <View
                testID="http-actual-timing"
                style={{
                  gap: 4,
                  padding: 8,
                  borderWidth: 1,
                  borderColor: colors().line,
                  borderRadius: cornerRadius,
                }}
              >
                <View style={{ ...row, justifyContent: "space-between", gap: 8 }}>
                  <Label bold size={12}>
                    {caption("网络耗时阶段")}
                  </Label>
                  <Label size={11} color={colors().muted}>
                    {caption(
                      p.timing?.reusedConnection ? "复用连接" : "新建连接",
                    ) +
                      " · " +
                      p.timing?.totalMs +
                      " ms"}
                  </Label>
                </View>
                <Each of={timingRows} key={(item) => item.key}>
                  {(item) => (
                    <View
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
              </View>
            )}
          </If>
          <If when={headerRows === null && details.headers != null} else={
            <Headers w={p.w} rows={headerRows || []} request />
          }>
            {() => <ResultLiteral value={details.headers} />}
          </If>
          <View
            style={{
              gap: 4,
              padding: 8,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
            }}
          >
            <Label bold size={12}>{caption("请求体")}</Label>
            <If when={hasBody} else={
              <Label size={12} color={colors().muted}>{caption("未定义请求体")}</Label>
            }>
              {() => <ResultLiteral value={details.body} />}
            </If>
          </View>
        </View>
      }>
        {() => <ResultLiteral id="response-actual-raw" label="实际请求 JSON" value={details} />}
      </If>
    </View>
  );
}

function RequestShortcuts() {
  const modifier = globalThis.process?.platform === "darwin" ? "⌘" : "Ctrl";
  return (
    <View style={{ ...row, gap: 16 }}>
      <Each of={[["Enter", "发送请求"], ["S", "保存接口"]]}>
        {(shortcut) => (
          <View style={{ ...row, gap: 4 }}>
            <View style={{
              paddingHorizontal: 8, paddingVertical: 4, borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}>
              <Label size={14} color={colors().secondary}>{modifier + " + " + shortcut()[0]}</Label>
            </View>
            <Label color={colors().muted} size={14}>{caption(shortcut()[1])}</Label>
          </View>
        )}
      </Each>
    </View>
  );
}

export function PendingResponse(p: { w: Workspace; section: string; compactLayout?: boolean; minimal?: boolean }) {
  const w = p.w;
  if (w.sendingCurrent()) return (
    <View testID="http-response-pending" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center" }}>
        <SkeletonStatusPill label="等待响应" />
      </View>
      <Button label={caption("取消发送")} outline onPress={() => w.act(w.cancelRun)} />
    </View>
  );
  if (p.section === "实际请求" && w.current()?.graphqlEditorVersion !== 1)
    return <UnsentActual w={w} />;
  if (p.section === "响应头" || p.section === "Cookie")
    return (
      <If when={!p.compactLayout} else={
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <Label color={colors().secondary}>{caption(p.section === "Cookie" ? "暂无 Cookie" : "暂无数据")}</Label>
        </View>
      }>
        {() => <UnsentTable cookie={p.section === "Cookie"} />}
      </If>
    );
  const height = signal(0);
  const width = signal(0);
  const spacious = () => height() >= points(150) && width() >= points(260);
  return (
    <View
      testID="http-response-empty"
      onLayout={(event) => { height.set(event.bounds.size.height); width.set(event.bounds.size.width); }}
      style={{
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        paddingRight: 0,
      }}
    >
      <If
        when={spacious()}
        else={<Label wrap color={colors().secondary}>{caption("发送请求后查看响应")}</Label>}
      >
        {() => (
          <View style={{ alignItems: "center", gap: 8 }}>
            <View testID="http-response-empty-art">
              <Glyph name="body-empty" color={colors().secondary} />
            </View>
            <Label wrap color={colors().secondary} style={{ fontWeight: "500", textAlign: "center" }}>
              {caption("发送请求后查看响应")}
            </Label>
            <If when={!p.minimal && width() >= points(360)}>{() => <RequestShortcuts />}</If>
          </View>
        )}
      </If>
    </View>
  );
}
const assertionTargetLabels: Record<string, string> = {
  status: "状态码",
  duration: "响应时间 (ms)",
  body: "响应正文",
};
const assertionOutcomes = {
  passed: "通过",
  failed: "失败",
  skipped: "跳过",
};
function assertionValue(value: unknown) {
  const text = JSON.stringify(value) ?? "";
  return text.length > 180 ? text.slice(0, 179) + "…" : text;
}
export function AssertionResults(p: { checks: RecordData[] }) {
  const raw = signal(false);
  const counts = () => assertionCounts(p.checks);
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Label wrap bold size={12}>
          {caption("通过")} {counts().passed} · {caption("失败")}{" "}
          {counts().failed} · {caption("跳过")} {counts().skipped}
        </Label>
        <Button
          id="response-assertions-view"
          label={caption(raw() ? "结果列表" : "原始 JSON")}
          pressed={raw()}
          outline
          size={12}
          onPress={() => raw.set(!raw())}
        />
      </View>
      <If when={raw()} else={
        <View style={{ gap: 8 }}>
          <Each of={p.checks}>
            {(check) => {
              const result = () =>
                assertionState(check()) as keyof typeof assertionOutcomes;
              const tone = () =>
                result() === "passed"
                  ? colors().green
                  : result() === "failed"
                    ? colors().red
                    : colors().secondary;
              const title = () => {
                const { name, target, op } = check();
                if (name) return name;
                const part = Object.hasOwn(assertionTargetLabels, target)
                  ? caption(assertionTargetLabels[target])
                  : target;
                const operator = Object.hasOwn(assertionOperatorLabels, op)
                  ? caption(assertionOperatorLabels[op as keyof typeof assertionOperatorLabels])
                  : op;
                return (
                  [part, operator].filter(Boolean).join(" · ") || caption("断言")
                );
              };
              const values = () =>
                [
                  { label: "期望值", value: check().value },
                  { label: "实际值", value: check().actual },
                ].filter(({ value }) => value !== undefined);
              return (
                <View
                  style={{
                    gap: 4,
                    padding: 8,
                    borderWidth: 1,
                    borderColor: colors().line,
                    borderRadius: cornerRadius,
                  }}
                >
                  <View style={{ ...row, gap: 8 }}>
                    <Label
                      size={11}
                      bold
                      color={tone()}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: cornerRadius,
                        backgroundColor: tone() + "16",
                      }}
                    >
                      {caption(assertionOutcomes[result()])}
                    </Label>
                    <Label wrap bold size={12} style={{ flex: 1, minWidth: 0 }}>
                      {title()}
                    </Label>
                  </View>
                  <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                    <Each of={values()}>
                      {(item) => (
                        <Label
                          wrap
                          size={12}
                          color={colors().secondary}
                          style={{ userSelect: "text", flexShrink: 1 }}
                        >
                          {caption(item().label)} {assertionValue(item().value)}
                        </Label>
                      )}
                    </Each>
                  </View>
                  <If when={check().error || result() === "skipped"}>
                    {() => (
                      <Label wrap size={12} color={tone()}>
                        {check().error || caption("跳过项未执行")}
                      </Label>
                    )}
                  </If>
                </View>
              );
            }}
          </Each>
          <If when={!p.checks.length}>
            {() => <EmptyData message="无断言记录" />}
          </If>
        </View>
      }>
        {() => <ResultLiteral id="response-assertions-raw" label="原始断言结果" value={p.checks} />}
      </If>
    </View>
  );
}
export function ResponseEvidence(p: {
  w: Workspace;
  result: RecordData;
  section: string;
}) {
  const w = p.w,
    r = p.result,
    section = p.section,
    headers = httpResponseHeaderRows(r);
  const liveBinary = section === "实时响应" && r.binaryDownload === true;
  const error = r.redirectFailure?.reason === "hops"
    ? caption("已达到自动重定向次数上限")
    : r.error;
  const savingBinary = signal(false);
  async function download() {
    if (
      savingBinary() ||
      w.activeResult() !== r ||
      (!r.downloadToken && typeof r.rawBodyBase64 !== "string")
    )
      return;
    if (!w.desktop?.saveFile) throw Error("桌面保存服务不可用");
    savingBinary.set(true);
    try {
      if (r.downloadToken) {
        const saved = await w.desktop.saveResponse(r.downloadToken);
        if (saved && w.activeResult() === r) w.say("已保存到本地");
        return;
      }
      const bytes = Uint8Array.from(atob(r.rawBodyBase64), (ch) =>
        ch.charCodeAt(0),
      );
      const saved = await w.desktop.saveFile(
        "response.bin",
        new Blob([bytes], { type: "application/octet-stream" }),
      );
      if (saved && w.activeResult() === r) w.say("已保存到本地");
    } finally {
      savingBinary.set(false);
    }
  }
  const data = () =>
    (
      ({
        响应头: r.headers,
        Cookie: r.headers?.["set-cookie"] ?? [],
        实际请求: r.request,
        控制台: r.logs,
        提取变量: r.extracted,
        脚本子请求: r.subrequests,
      }) as RecordData
    )[section];
  function content() {
    if (liveBinary)
      return (
        <View
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            gap: 12,
            backgroundColor: colors().subtle,
            borderColor: colors().line,
            borderWidth: 1,
            borderRadius: cornerRadius,
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
        >
          <View style={{ gap: 4 }}>
            <Label bold>{r.downloadToken ? "大响应 · 临时保留 30 分钟" : caption("二进制响应")}</Label>
            <Label wrap size={12} color={colors().muted}>
              {r.headers?.["content-type"]}
            </Label>
          </View>
          <Button
            outline
            icon="export-project"
            label={r.downloadToken ? "保存完整响应" : "下载原始二进制响应"}
            tooltip="按服务器返回的字节保存"
            color={colors().blue}
            disabled={savingBinary()}
            style={{ alignSelf: "flex-start" }}
            onPress={() => w.act(download)}
          />
          <If when={!!r.downloadToken && /json|text|xml/i.test(r.headers?.["content-type"] || "")}>
            {() => <Label wrap>前 4 KiB 预览 · {r.downloadPreview}</Label>}
          </If>
        </View>
      );
    if (section === "响应头" && (headers || r.headers == null))
      return <Headers w={w} rows={headers ?? []} />;
    if (section === "实际请求" && typeof r.request?.url === "string") {
      const trace = r.redirectTrace ?? r.redirectFailure?.trace;
      const hops: RedirectHop[] = Array.isArray(trace)
        ? trace.filter(
            (hop) => typeof hop?.url === "string" && typeof hop.method === "string" && Number.isFinite(hop.status),
          )
        : [];
      if (hops.length <= 1 && !(hops.length && r.redirectFailure))
        return <SentActual w={w} request={r.request} timing={r.timing} />;
      return (
        <View style={{ gap: 12 }}>
          <ActualRedirectTrace hops={hops} />
          <SentActual w={w} request={r.request} timing={r.timing} />
        </View>
      );
    }
    if (section === "Cookie") {
      const lines = httpResponseCookieLines(r);
      if (lines) return <CookieTable lines={lines} />;
    }
    if (section === "控制台") return <ConsoleEntries logs={r.logs} />;
    if (section === "断言结果") return <AssertionResults checks={r.assertions || []} />;
    if (section === "可视化")
      return typeof r.visualization === "string" ? (
        <View style={{ gap: 8 }}>
          <Label wrap color={colors().muted}>
            隔离静态预览：不执行脚本、不加载外部资源、不打开链接。可用
            apt.visualizer.set(template, data)。
          </Label>
          <StaticResponse source={r.visualization} />
        </View>
      ) : (
        <Label wrap color={colors().muted}>
          后置脚本调用 apt.visualizer.set(template, data) 后在此预览；支持
          Handlebars 表格、列表；采用内置样式。
        </Label>
      );
    if (section === "脚本视图")
      return r.scriptResponse ? (
        <View style={{ gap: 12 }}>
          <Label wrap color={colors().muted}>
            脚本处理视图，不改写网络响应、预设断言或最终成功状态。Header、耗时和大小仍属于原始网络响应。
          </Label>
          <Label>
            处理状态：{r.scriptResponse.status ?? r.status} · 网络状态：
            {r.status}
          </Label>
          <ResultLiteral value={r.scriptResponse.body ?? r.body ?? ""} />
        </View>
      ) : (
        <Label wrap color={colors().muted}>
          后置脚本可用 pm.response.setBody(value) / setCode(code)
          创建处理视图；不改写原始网络证据。
        </Label>
      );
    return (
      <ResultLiteral
        id={"response-evidence-" + section}
        label={section}
        value={
          section === "实时响应"
            ? typeof r.body === "string"
              ? (prettyResponseJSON(r.body) ?? r.body)
              : r.body
            : data()
        }
      />
    );
  }
  return (
    <Scroll style={{ flex: 1 }}>
      <View
        style={{
          gap: 12,
          paddingTop: 12,
          paddingBottom: 16,
        }}
      >
        <If when={r.cancelled || !!error}>
          {() => (
            <Label
              wrap
              color={r.cancelled ? colors().muted : colors().red}
              style={{ userSelect: "text" }}
            >
              {r.cancelled ? caption("请求已取消") : error}
            </Label>
          )}
        </If>
        <If
          when={r.binaryDownload !== true && typeof r.rawBodyBase64 === "string"}
        >
          {() => (
            <Button
              outline
              label="下载原始二进制响应"
              disabled={savingBinary()}
              style={{ alignSelf: "flex-start" }}
              onPress={() => w.act(download)}
            />
          )}
        </If>
        <If when={r.codecError}>
          {() => (
            <Label wrap color={colors().muted}>
              解码失败，以下为 Base64：{r.codecError}
            </Label>
          )}
        </If>
        {content()}
      </View>
    </Scroll>
  );
}
