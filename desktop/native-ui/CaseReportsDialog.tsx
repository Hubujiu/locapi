import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, effect, Scroll, signal, View } from "nsh";
import {
  Button,
  Choice,
  Field,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

const rangeOptions = [
  { value: "all", label: "全部时间" },
  { value: "today", label: "今天" },
  { value: "24h", label: "近 24 小时" },
  { value: "7d", label: "近 7 天" },
  { value: "30d", label: "近 30 天" },
];

const sourceOptions = [
  { value: "current", label: "当前接口" },
  { value: "all", label: "全部来源" },
  { value: "case-batch", label: "批量运行" },
  { value: "case-single", label: "单条运行" },
];

const resultOptions = [
  { value: "all", label: "全部结果" },
  { value: "passed", label: "通过" },
  { value: "failed", label: "失败" },
  { value: "cancelled", label: "已取消" },
];

function formatTimestamp(iso?: string) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function outcomeLabel(status: string) {
  if (status === "passed") return "通过";
  if (status === "cancelled") return "已取消";
  if (status === "not-run") return "未运行";
  if (status === "error") return "调用错误";
  return "失败";
}

function outcomeColor(status: string) {
  if (status === "passed") return colors().green;
  if (status === "cancelled" || status === "not-run") return colors().muted;
  return colors().red;
}

function sourceLabel(source: string) {
  if (source === "case-single") return "单条运行";
  if (source === "case-batch") return "批量运行";
  return source || "用例批次";
}

function ReportCaseEvidence(p: { item: RecordData }) {
  const showRaw = signal(false);
  const ev = () => p.item.evidence || {};
  const body = () => ev().body ?? ev().bodyExcerpt;
  const assertions = () =>
    (Array.isArray(ev().assertions)
      ? ev().assertions
      : Array.isArray(ev().failedAssertions)
        ? ev().failedAssertions
        : []) as RecordData[];
  const code = () => ({
    padding: 8,
    borderRadius: cornerRadius,
    backgroundColor: colors().bg,
    fontFamily: "monospace",
    lineHeight: points(18),
    userSelect: "text" as const,
  });
  return (
    <View style={{ gap: 6, paddingTop: 6, minWidth: 0 }}>
      <If when={p.item.url || ev().request?.url}>
        {() => (
          <Label wrap size={12} color={colors().secondary} style={code()}>
            {[p.item.method || ev().request?.method, p.item.url || ev().request?.url]
              .filter(Boolean)
              .join(" ")}
          </Label>
        )}
      </If>
      <If when={p.item.error || p.item.reason}>
        {() => (
          <Label
            wrap
            size={12}
            color={p.item.error ? colors().red : colors().muted}
          >
            {p.item.error || p.item.reason}
          </Label>
        )}
      </If>
      <If when={assertions().length > 0}>
        {() => (
          <View style={{ gap: 3 }}>
            <Label bold size={12}>
              {caption("断言结果")}
            </Label>
            <Each of={assertions()}>
              {(check) => (
                <Label
                  wrap
                  size={12}
                  color={check().passed ? colors().green : colors().red}
                >
                  {(check().passed ? "✓ " : "× ") +
                    (check().name || "断言") +
                    (check().message ? "：" + check().message : "")}
                </Label>
              )}
            </Each>
          </View>
        )}
      </If>
      <If when={typeof body() === "string"}>
        {() => (
          <View style={{ gap: 3 }}>
            <Label bold size={12}>
              {caption("响应正文")}
            </Label>
            <Label wrap size={12} style={code()}>
              {body().length ? body().slice(0, 4096) : caption("响应体为空")}
              {body().length > 4096 ? "…" : ""}
            </Label>
          </View>
        )}
      </If>
      <Button
        id={"case-report-evidence-json-" + p.item.caseId}
        label={caption("执行证据 JSON")}
        size={12}
        expanded={showRaw()}
        icon={showRaw() ? "chevron-down" : "chevron-right"}
        style={{ alignSelf: "flex-start" }}
        onPress={() => showRaw.set(!showRaw())}
      />
      <If when={showRaw()}>
        {() => (
          <Label wrap size={12} style={code()}>
            {JSON.stringify(p.item.evidence ?? p.item, null, 2)}
          </Label>
        )}
      </If>
    </View>
  );
}

export function CaseReportsDialog(p: {
  w: Workspace;
  sourceRequestId: string;
  version: number;
  close: () => void;
}) {
  const w = p.w;
  const owner = w.project()!.id;
  const route = w.projectPath() + "/case-reports";

  const range = signal("all");
  const sourceFilter = signal("current");
  const resultFilter = signal("all");
  const query = signal("");
  const loading = signal(false);
  const loadingDetail = signal(false);
  const error = signal("");
  const reports = signal<RecordData[]>([]);
  const total = signal(0);
  const selectedId = signal("");
  const detail = signal<RecordData | null>(null);
  const openCases = signal<string[]>([]);

  let live = true;
  let listSeq = 0;
  let detailSeq = 0;
  cleanup(() => {
    live = false;
    listSeq++;
    detailSeq++;
  });

  const owns = () => live && w.project()?.id === owner;

  async function loadDetail(batchId: string) {
    if (!owns() || !batchId) {
      detail.set(null);
      return;
    }
    const seq = ++detailSeq;
    loadingDetail.set(true);
    try {
      const data = await w.api(route + "/" + encodeURIComponent(batchId));
      if (seq === detailSeq && owns() && selectedId() === batchId) {
        detail.set(data);
      }
    } catch (e) {
      if (seq === detailSeq && owns()) error.set((e as Error).message);
    } finally {
      if (seq === detailSeq && live) loadingDetail.set(false);
    }
  }

  async function loadList() {
    if (!owns()) return;
    const seq = ++listSeq;
    loading.set(true);
    error.set("");
    try {
      const params = new URLSearchParams();
      if (range() !== "all") params.set("range", range());
      if (sourceFilter() === "current") {
        params.set("sourceRequestId", p.sourceRequestId);
      } else if (sourceFilter() !== "all") {
        params.set("source", sourceFilter());
      }
      if (resultFilter() !== "all") params.set("result", resultFilter());
      if (query().trim()) params.set("query", query().trim());
      const qs = params.toString();
      const data = await w.api(route + (qs ? "?" + qs : ""));
      if (seq !== listSeq || !owns()) return;
      const list = Array.isArray(data?.reports) ? data.reports : [];
      reports.set(list);
      total.set(Number(data?.total || list.length));
      const keep = list.some((r: RecordData) => r.id === selectedId())
        ? selectedId()
        : list[0]?.id || "";
      selectedId.set(keep);
      openCases.set([]);
      if (keep) void loadDetail(keep);
      else detail.set(null);
    } catch (e) {
      if (seq === listSeq && owns()) error.set((e as Error).message);
    } finally {
      if (seq === listSeq && live) loading.set(false);
    }
  }

  effect(() => {
    void p.version;
    void range();
    void sourceFilter();
    void resultFilter();
    void loadList();
  });

  function selectBatch(batchId: string) {
    selectedId.set(batchId);
    openCases.set([]);
    void loadDetail(batchId);
  }

  function toggleCase(caseId: string) {
    const list = openCases();
    openCases.set(
      list.includes(caseId)
        ? list.filter((id) => id !== caseId)
        : [...list, caseId],
    );
  }

  return (
    <ShareWindow
      title={caption("历史用例批次报告")}
      width={880}
      height={600}
      framed
      action={caption("关闭")}
      close={p.close}
      submit={p.close}
    >
      <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
        <Choice
          id="case-report-range"
          label={caption("时间范围")}
          options={rangeOptions}
          value={range()}
          change={range.set}
          style={{ width: 120, borderWidth: 1, borderColor: colors().edge }}
        />
        <Choice
          id="case-report-source"
          label={caption("报告来源")}
          options={sourceOptions}
          value={sourceFilter()}
          change={sourceFilter.set}
          style={{ width: 120, borderWidth: 1, borderColor: colors().edge }}
        />
        <Choice
          id="case-report-result"
          label={caption("执行结果")}
          options={resultOptions}
          value={resultFilter()}
          change={resultFilter.set}
          style={{ width: 112, borderWidth: 1, borderColor: colors().edge }}
        />
        <Field
          id="case-report-query"
          label={caption("搜索来源或用例")}
          placeholder={caption("搜索来源、环境或用例名")}
          value={query()}
          change={query.set}
          style={{ flex: 1, minWidth: 140 }}
        />
        <Button
          id="case-report-refresh"
          label={caption(loading() ? "加载中…" : "查询")}
          outline
          disabled={loading()}
          onPress={() => void loadList()}
        />
      </View>

      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>

      <View
        style={{
          flex: 1,
          minHeight: 360,
          flexDirection: "row",
          gap: 10,
          minWidth: 0,
        }}
      >
        <Scroll
          testID="case-report-list"
          style={{
            width: 300,
            flexShrink: 0,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().panel,
          }}
        >
          <View style={{ padding: 6, gap: 6 }}>
            <Label size={12} color={colors().muted}>
              {caption(`共 ${total()} 条批次报告`)}
            </Label>
            <If when={!reports().length && !loading()}>
              {() => (
                <Label size={12} color={colors().muted} wrap>
                  {caption("暂无匹配的历史批次报告")}
                </Label>
              )}
            </If>
            <Each of={reports()} key={(r) => r.id}>
              {(report) => {
                const active = () => selectedId() === report().id;
                return (
                  <Button
                    id={"case-report-" + report().id}
                    outline={!active()}
                    selected={active()}
                    style={{
                      height: undefined,
                      paddingVertical: 8,
                      paddingHorizontal: 8,
                      alignItems: "flex-start",
                      flexDirection: "column",
                      gap: 3,
                      borderColor: active() ? colors().blue : colors().line,
                      backgroundColor: active()
                        ? colors().hover
                        : colors().surface,
                    }}
                    onPress={() => selectBatch(report().id)}
                  >
                    <View
                      style={{
                        ...row,
                        width: "100%",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <Label
                        bold
                        size={12}
                        color={outcomeColor(report().status)}
                      >
                        {caption(outcomeLabel(report().status))}
                      </Label>
                      <Label size={11} color={colors().muted}>
                        {caption(sourceLabel(report().source))}
                      </Label>
                    </View>
                    <Label wrap size={12} bold>
                      {report().sourceRequestName || report().sourceRequestId}
                    </Label>
                    <Label size={11} color={colors().secondary}>
                      {`通过 ${report().passed} · 失败 ${report().failed} · 取消/未跑 ${(report().cancelledCount || 0) + (report().notRunCount || 0)} / ${report().total}`}
                    </Label>
                    <Label size={11} color={colors().muted}>
                      {formatTimestamp(report().startedAt)}
                    </Label>
                  </Button>
                );
              }}
            </Each>
          </View>
        </Scroll>

        <Scroll
          testID="case-report-detail"
          style={{
            flex: 1,
            minWidth: 0,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: colors().surface,
          }}
        >
          <View style={{ padding: 10, gap: 8, minWidth: 0 }}>
            <If
              when={detail()}
              else={
                <Label size={12} color={colors().muted}>
                  {caption(
                    loadingDetail()
                      ? "正在读取批次执行证据…"
                      : "选择左侧批次以查看单例执行证据",
                  )}
                </Label>
              }
            >
              {() => {
                const current = () => detail()!;
                return (
                  <View style={{ gap: 8, minWidth: 0 }}>
                    <View
                      style={{
                        gap: 3,
                        paddingBottom: 8,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                      }}
                    >
                      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                        <Label
                          bold
                          size={14}
                          color={outcomeColor(current().status)}
                        >
                          {caption(outcomeLabel(current().status))}
                        </Label>
                        <Label bold size={14} wrap>
                          {current().sourceRequestName ||
                            current().sourceRequestId}
                        </Label>
                      </View>
                      <Label size={12} color={colors().secondary} wrap>
                        {`${sourceLabel(current().source)} · 环境 ${current().environmentName || current().environmentId || "默认"} · ${formatTimestamp(current().startedAt)} · 耗时 ${current().durationMs ?? 0} ms`}
                      </Label>
                      <Label size={12} color={colors().muted}>
                        {`共 ${current().total} 条 · 通过 ${current().passed} · 失败 ${current().failed} · 取消 ${current().cancelledCount || 0} · 未运行 ${current().notRunCount || 0}`}
                      </Label>
                    </View>
                    <Each
                      of={(current().items || []) as RecordData[]}
                      key={(item) => item.caseId}
                    >
                      {(item) => {
                        const expanded = () =>
                          openCases().includes(item().caseId);
                        return (
                          <View
                            style={{
                              padding: 8,
                              gap: 4,
                              borderWidth: 1,
                              borderColor: colors().line,
                              borderRadius: cornerRadius,
                              backgroundColor: colors().subtle,
                            }}
                          >
                            <Button
                              id={"case-report-item-" + item().caseId}
                              expanded={expanded()}
                              icon={
                                expanded() ? "chevron-down" : "chevron-right"
                              }
                              style={{
                                justifyContent: "flex-start",
                                height: undefined,
                                paddingVertical: 4,
                                paddingHorizontal: 4,
                              }}
                              onPress={() => toggleCase(item().caseId)}
                            >
                              <View
                                style={{
                                  ...row,
                                  gap: 6,
                                  flexWrap: "wrap",
                                  flex: 1,
                                  minWidth: 0,
                                }}
                              >
                                <Label
                                  bold
                                  size={12}
                                  color={outcomeColor(item().outcome)}
                                >
                                  {caption(outcomeLabel(item().outcome))}
                                </Label>
                                <Label bold size={12} wrap>
                                  {item().caseName}
                                </Label>
                                <If when={item().status != null}>
                                  {() => (
                                    <Label size={11} color={colors().muted}>
                                      {`HTTP ${item().status}`}
                                    </Label>
                                  )}
                                </If>
                                <If when={item().durationMs != null}>
                                  {() => (
                                    <Label size={11} color={colors().muted}>
                                      {`${item().durationMs} ms`}
                                    </Label>
                                  )}
                                </If>
                              </View>
                            </Button>
                            <If when={expanded()}>
                              {() => <ReportCaseEvidence item={item()} />}
                            </If>
                          </View>
                        );
                      }}
                    </Each>
                  </View>
                );
              }}
            </If>
          </View>
        </Scroll>
      </View>
    </ShareWindow>
  );
}
