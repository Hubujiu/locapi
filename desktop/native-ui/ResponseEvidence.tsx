import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { Scroll, Text, View, signal, windowSize, type ScrollRef } from "nsh";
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
import { Button, Glyph, Label, caption, colors, points, row } from "./controls";
import { adjacentTab } from "./DesignTabs";
import { StaticResponse } from "./StaticResponse";
import { SkeletonStatusPill } from "./Skeleton";
import type { RecordData, Workspace } from "./workspace";

const cookieHeadings = [
  ["Name", 1.1, 132],
  ["Value", 2.2, 0],
  ["Domain", 1.1, 0],
  ["Path", 0.75, 70],
  ["Expires", 1.6, 136],
  ["HttpOnly", 0.72, 72],
  ["Secure", 0.65, 72],
] as const;
const cookieScrollKeys = ["ArrowLeft", "ArrowRight", "Home", "End"];
const unsentSections = [
  ["header", "Header", "未定义请求头"],
  ["query", "Query", "未定义 URL 参数"],
  ["path", "Path", "未定义路径参数"],
  ["body", "Body", "未定义请求体"],
];
export function ResultLiteral(p: { value: unknown }) {
  return (
    <Text
      style={{
        fontFamily: "monospace",
        color: colors().text,
        fontSize: points(13),
        lineHeight: points(20),
        userSelect: "text",
      }}
    >
      {typeof p.value === "string"
        ? p.value
        : (JSON.stringify(p.value, null, 2) ?? "")}
    </Text>
  );
}
function EmptyData(p: { message?: string }) {
  return (
    <View
      style={{
        minHeight: 178,
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        paddingBottom: 18,
      }}
    >
      <View style={{ opacity: 0.5 }}>
        <Glyph name="body-empty" size={50} />
      </View>
      <Label color={colors().muted}>{caption(p.message || "暂无数据")}</Label>
    </View>
  );
}
function UnsentActual(p: { w: Workspace }) {
  const w = p.w,
    request = w.current()!,
    key = w.project()!.id + "/" + request.id,
    active = signal(w.unsentSections.get(key) || "header");
  const refs = new Map<string, any>(),
    narrow = () => windowSize().width <= 760;
  function choose(id: string, focus = false) {
    w.unsentSections.set(key, id);
    active.set(id);
    if (focus) {
      refs.get(id)?.focus();
      refs.get(id)?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
    }
  }
  return (
    <Scroll style={{ flex: 1 }}>
      <View style={{ paddingTop: narrow() ? 10 : 16 }}>
        <Label
          bold
          size={14}
          style={{ lineHeight: points(narrow() ? 18 : 22) }}
        >
          {caption("请求URL")}
        </Label>
        <View
          style={{
            ...row,
            gap: 8,
            minHeight: narrow() ? 18 : 22,
            marginTop: narrow() ? 4 : 10,
            marginBottom: narrow() ? 10 : 39,
          }}
        >
          <If when={w.current()?.method}>
            {() => (
              <Label
                bold
                size={11}
                color={httpMethodColor(w.current()!.method)}
              >
                {w.current()!.method}
              </Label>
            )}
          </If>
          <Label size={12} color={colors().muted}>
            {caption("未发送")}
          </Label>
        </View>
        <Label
          bold
          size={14}
          style={{ lineHeight: points(narrow() ? 18 : 22) }}
        >
          {caption("请求参数")}
        </Label>
        <Scroll
          horizontal
          scrollbar={false}
          style={{ height: narrow() ? 36 : 43, marginTop: 2 }}
        >
          <View
            role="tablist"
            accessibilityLabel="实际请求参数"
            style={{ ...row, height: "100%", gap: narrow() ? 4 : 12 }}
          >
            <Each of={unsentSections} key={(v) => v[0]}>
              {(tab) => (
                <Button
                  id={"unsent-" + tab()[0]}
                  role="tab"
                  label={tab()[1]}
                  selected={active() === tab()[0]}
                  tabStop={active() === tab()[0]}
                  bind={(v) => refs.set(tab()[0], v)}
                  onPress={() => choose(tab()[0], true)}
                  onKey={(k) => {
                    const id = adjacentTab(
                      unsentSections.map((v) => v[0]),
                      tab()[0],
                      k,
                    );
                    if (id) choose(id, true);
                  }}
                  style={{
                    height: "100%",
                    minWidth: narrow() ? 42 : 48,
                    paddingHorizontal: narrow() ? 5 : 7,
                    borderRadius: 0,
                    backgroundColor: "transparent",
                    borderBottomWidth: 2,
                    borderBottomColor:
                      active() === tab()[0] ? colors().blue : "transparent",
                  }}
                />
              )}
            </Each>
          </View>
        </Scroll>
        <View
          role="tabpanel"
          focusable
          accessibilityLabel={unsentSections.find((v) => v[0] === active())![1]}
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
          }}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
        >
          <EmptyData
            message={unsentSections.find((v) => v[0] === active())![2]}
          />
          <If when={active() === "body"}>
            {() => (
              <Label
                color={colors().muted}
                style={{ position: "absolute", left: 10, top: 8 }}
              >
                {caption("类型:")}
              </Label>
            )}
          </If>
        </View>
      </View>
    </Scroll>
  );
}
export function CookieTable(p: { lines: string[] }) {
  const width = signal(0);
  const raw = signal(false);
  const scrollFocused = signal(false);
  const tableWidth = () => Math.max(700, width());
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
          paddingVertical: 7,
          backgroundColor: heading ? colors().panel : colors().surface,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Each of={values}>
          {(value, index) => (
            <View
              role={heading ? "columnheader" : "cell"}
              style={{
                flex: cookieHeadings[index()][1],
                minWidth: cookieHeadings[index()][2],
                paddingHorizontal: 8,
                justifyContent: "center",
                alignItems: index() >= 5 ? "center" : "stretch",
              }}
            >
              <Label
                wrap
                size={12}
                bold={heading}
                color={heading || value() === null ? colors().muted : colors().text}
                style={heading ? undefined : { userSelect: "text" }}
              >
                {value() ?? "—"}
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
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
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
        {() => <ResultLiteral value={p.lines} />}
      </If>
    </View>
  );
}
function UnsentTable(p: { cookie: boolean }) {
  return (
    <Scroll style={{ flex: 1, paddingTop: 12 }}>
      <If when={p.cookie} else={
        <View
          style={{ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}
        >
          <EmptyData />
        </View>
      }>
        {() => <CookieTable lines={[]} />}
      </If>
    </Scroll>
  );
}
function Headers(p: { rows: string[][]; request?: boolean }) {
  const width = () => (windowSize().width <= 760 ? "38%" : "25%");
  function pair(v: string[], heading = false) {
    return (
      <View
        role="row"
        style={{
          ...row,
          minHeight: 37,
          paddingVertical: 7,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <Each of={v}>
          {(t, i) => (
            <View
              role={heading ? "columnheader" : "cell"}
              style={{
                ...(i() === 0 ? { width: width() } : { flex: 1 }),
                paddingHorizontal: 8,
                minWidth: 0,
              }}
            >
              <Label
                wrap
                color={heading ? colors().muted : colors().text}
                style={{ userSelect: "text" }}
              >
                {t()}
              </Label>
            </View>
          )}
        </Each>
      </View>
    );
  }
  return (
    <View
      role="table"
      accessibilityLabel={p.request ? caption("请求头") : "网络响应头"}
      style={{
        borderWidth: 1,
        borderBottomWidth: 0,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        marginTop: p.request ? 0 : 12,
      }}
    >
      {pair([caption("参数名"), caption("参数值")], true)}
      <Each of={p.rows}>{(v) => pair(v())}</Each>
      <If when={!p.rows.length}>
        {() => (
          <Label color={colors().muted} style={{ padding: 8 }}>
            {caption(p.request ? "未定义请求头" : "暂无响应头")}
          </Label>
        )}
      </If>
    </View>
  );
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
        style={{ justifyContent: "flex-start", gap: 7, minHeight: 36, height: undefined, padding: 8 }}
        onPress={() => expanded.set(!expanded())}
      >
        <Label bold wrap style={{ flex: 1 }}>
          {caption("重定向链")}
        </Label>
        <Label wrap size={11} color={colors().muted} style={{ fontFamily: "monospace" }}>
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
                    padding: 9,
                    gap: 10,
                  }}
                >
                  <Label
                    bold
                    size={11}
                    color={statusInk()}
                    style={{
                      minWidth: 28,
                      paddingVertical: 2,
                      textAlign: "center",
                      borderRadius: cornerRadius,
                      backgroundColor: statusInk() + "17",
                    }}
                  >
                    {hop().status}
                  </Label>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Label bold size={11} color={httpMethodColor(hop().method)}>
                      {hop().method}
                    </Label>
                    <Label wrap size={12} style={{ fontFamily: "monospace", userSelect: "text" }}>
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

function SentActual(p: { request: RecordData; timing?: RecordData }) {
  const raw = signal(false);
  const details = p.request;
  const headerRows = httpRequestHeaderRows(details);
  const timingRows = httpTimingRows(p.timing);
  const method = typeof details.method === "string" ? details.method : "";
  const accent = () => httpMethodColor(method);
  const hasBody = details.body != null && details.body !== "";
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{ ...row, flexWrap: "wrap", justifyContent: "space-between", gap: 6 }}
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
        <View style={{ gap: 9 }}>
          <View
            style={{
              gap: 5,
              padding: 8,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}
          >
            <View style={{ ...row, gap: 7 }}>
              <If when={!!method}>
                {() => (
                  <Label
                    bold
                    size={11}
                    color={accent()}
                    style={{
                      paddingHorizontal: 5,
                      paddingVertical: 2,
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
            <ResultLiteral value={details.url} />
          </View>
          <If when={timingRows.length > 0}>
            {() => (
              <View
                testID="http-actual-timing"
                style={{
                  gap: 5,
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
            <Headers rows={headerRows || []} request />
          }>
            {() => <ResultLiteral value={details.headers} />}
          </If>
          <View
            style={{
              gap: 5,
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
        {() => <ResultLiteral value={details} />}
      </If>
    </View>
  );
}

export function PendingResponse(p: { w: Workspace; section: string; compactLayout?: boolean }) {
  const w = p.w;
  if (w.sendingCurrent()) return (
    <View testID="http-response-pending" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 11 }}>
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center" }}>
        <SkeletonStatusPill label="等待响应" />
      </View>
      <Button label={caption("取消发送")} outline onPress={() => w.act(w.cancelRun)} />
    </View>
  );
  if (p.section === "实际请求" && w.current()?.graphqlEditorVersion !== 1)
    return <UnsentActual w={w} />;
  if (!p.compactLayout && (p.section === "响应头" || p.section === "Cookie"))
    return <UnsentTable cookie={p.section === "Cookie"} />;
  const height = signal(0);
  const spacious = () => height() >= points(150);
  return (
    <View
      testID="http-response-empty"
      onLayout={(event) => height.set(event.bounds.size.height)}
      style={{
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        paddingRight: p.compactLayout ? 38 : 0,
      }}
    >
      <If
        when={spacious()}
        else={<Label wrap color={colors().secondary}>{caption("发送请求后查看响应")}</Label>}
      >
        {() => (
          <View style={{ alignItems: "center", gap: 13 }}>
            <View
              testID="http-response-empty-art"
              style={{
                width: 88,
                height: 88,
                borderRadius: 44,
                backgroundImage:
                  "radial-gradient(circle, " + colors().blue + "20 0%, " +
                  colors().blue + "0b 52%, transparent 74%)",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Glyph name="rocket" size={52} color={colors().blue} />
            </View>
            <Label wrap color={colors().secondary}>
              {caption("输入 URL 后点击发送获取响应结果")}
            </Label>
            <Label wrap color={colors().muted} size={11}>
              {globalThis.process?.platform === "darwin"
                ? "⌘ + Enter 发送请求 · ⌘ + S 保存接口"
                : caption("Ctrl + Enter 发送请求 · Ctrl + S 保存接口")}
            </Label>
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
function AssertionResults(p: { checks: RecordData[] }) {
  const raw = signal(false);
  const counts = () => assertionCounts(p.checks);
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 6,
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
        <View style={{ gap: 7 }}>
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
                    gap: 5,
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
                        paddingHorizontal: 6,
                        paddingVertical: 3,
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
        {() => <ResultLiteral value={p.checks} />}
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
      typeof r.rawBodyBase64 !== "string"
    )
      return;
    if (!w.desktop?.saveFile) throw Error("桌面保存服务不可用");
    savingBinary.set(true);
    try {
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
            gap: 10,
            backgroundColor: colors().subtle,
            borderColor: colors().line,
            borderWidth: 1,
            borderRadius: cornerRadius,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
        >
          <View style={{ gap: 4 }}>
            <Label bold>{caption("二进制响应")}</Label>
            <Label wrap size={12} color={colors().muted}>
              {r.headers?.["content-type"]}
            </Label>
          </View>
          <Button
            outline
            icon="export-project"
            label="下载原始二进制响应"
            tooltip="按服务器返回的字节保存"
            color={colors().blue}
            disabled={savingBinary()}
            style={{ alignSelf: "flex-start" }}
            onPress={() => w.act(download)}
          />
        </View>
      );
    if (section === "响应头" && headers) return <Headers rows={headers} />;
    if (section === "实际请求" && typeof r.request?.url === "string") {
      const trace = r.redirectTrace ?? r.redirectFailure?.trace;
      const hops: RedirectHop[] = Array.isArray(trace)
        ? trace.filter(
            (hop) => typeof hop?.url === "string" && typeof hop.method === "string" && Number.isFinite(hop.status),
          )
        : [];
      if (hops.length <= 1 && !(hops.length && r.redirectFailure))
        return <SentActual request={r.request} timing={r.timing} />;
      return (
        <View style={{ gap: 12 }}>
          <ActualRedirectTrace hops={hops} />
          <SentActual request={r.request} timing={r.timing} />
        </View>
      );
    }
    if (section === "Cookie") {
      const lines = httpResponseCookieLines(r);
      if (lines) return <CookieTable lines={lines} />;
    }
    if (
      section === "控制台" &&
      (r.logs == null || (Array.isArray(r.logs) && !r.logs.length))
    )
      return <EmptyData message="暂无脚本日志" />;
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
          gap: 10,
          paddingTop: section === "响应头" ? 0 : 12,
          paddingBottom: 12,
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
