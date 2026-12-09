import { computed, Scroll, signal, View } from "nsh";
import { Progress } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { assertionCounts } from "../../src/shared/assertion-state.js";
import { Button, Label, caption, colors, row } from "./controls";
import { httpMethodColor } from "./http-method-colors";
import { SentRequestEvidence } from "./RecentPreview";
import { AssertionResults, EmptyData, ResultLiteral } from "./ResponseEvidence";
import { SegmentedTabs } from "./SegmentedTabs";
import { SidePanel } from "./SidePanel";
import { UnderlineTabs } from "./UnderlineTabs";
import type { RecordData, Workspace } from "./workspace";

export function formatReportTime(iso?: string) {
  if (!iso) return "—";
  const time = new Date(iso);
  if (!Number.isFinite(time.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`;
}

export function reportSourceLabel(source: string) {
  if (source === "case-single") return "单条运行";
  if (source === "case-batch") return "批量运行";
  return source || "用例批次";
}

const outcomeLabels: Record<string, string> = {
  passed: "通过",
  failed: "失败",
  cancelled: "已取消",
  error: "调用错误",
  "not-run": "未运行",
};
const caseFilters = [
  { key: "all", label: "全部" },
  { key: "passed", label: "成功" },
  { key: "failed", label: "失败" },
  { key: "unfinished", label: "未完成" },
];
const sections = [
  { key: "logs", label: "调试输出" },
  { key: "variables", label: "变量追踪" },
  { key: "assertions", label: "断言结果" },
];
const border = () => ({
  borderWidth: 1,
  borderColor: colors().line,
  borderRadius: cornerRadius,
});
const failed = (outcome: string) => outcome === "failed" || outcome === "error";
const duration = (value: number | null) =>
  Number.isFinite(value) ? `${Math.round(value! * 100) / 100} ms` : "—";
const bytes = (value: number | null) =>
  Number.isFinite(value)
    ? value! < 1024
      ? `${value} B`
      : `${(value! / 1024).toFixed(2)} KB`
    : "—";
const percentage = (count: number, total: number) =>
  total > 0 ? (count * 100) / total : 0;
const percent = (value: number) => `${Math.round(value * 10) / 10}%`;

export function ReportOutcome(p: { status: string }) {
  const color = () =>
    p.status === "passed"
      ? colors().green
      : failed(p.status)
        ? colors().red
        : colors().muted;
  return (
    <Label
      size={12}
      color={color()}
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: cornerRadius,
        backgroundColor: color() + "19",
      }}
    >
      {caption(outcomeLabels[p.status] ?? p.status)}
    </Label>
  );
}

function checks(item: RecordData): RecordData[] {
  const recorded = item.evidence?.assertions ?? item.evidence?.failedAssertions;
  return Array.isArray(recorded) ? recorded : [];
}

function statusSummary(items: RecordData[]) {
  let count = 0,
    failureCount = 0,
    caseCount = 0,
    totalTime = 0,
    timed = 0,
    totalBytes = 0,
    sized = 0;
  for (const item of items) {
    const evidence = item.evidence;
    const assertions = checks(item);
    const observed = evidence?.assertionCount ?? assertions.length;
    count += observed;
    if (observed) caseCount++;
    failureCount +=
      evidence?.failedAssertionCount ?? assertionCounts(assertions).failed;
    if (Number.isFinite(item.durationMs)) {
      timed++;
      totalTime += item.durationMs;
    }
    if (Number.isFinite(evidence?.size)) {
      sized++;
      totalBytes += evidence.size;
    }
  }
  return {
    count,
    failureCount,
    caseCount,
    duration: timed ? totalTime : null,
    meanDuration: timed ? totalTime / timed : null,
    bytes: sized ? totalBytes : null,
  };
}

function RateBar(p: {
  label: string;
  text: string;
  value: number;
  color: string;
  trackColor: string;
}) {
  return (
    <View style={{ ...row, gap: 12 }}>
      <Label size={12} color={colors().blue} style={{ width: 50 }}>
        {caption(p.label)}
      </Label>
      <View style={{ gap: 6, flex: 1, minWidth: 0 }}>
        <Label size={12} wrap>
          {p.text}
        </Label>
        <Progress
          value={p.value}
          accessibilityLabel={caption(p.label)}
          trackStyle={{
            height: 7,
            borderRadius: 4,
            backgroundColor: p.trackColor,
          }}
          indicatorStyle={{
            height: 7,
            borderRadius: 4,
            backgroundColor: p.color,
          }}
        />
      </View>
    </View>
  );
}

function InfoRows(p: { values: [string, string][] }) {
  return (
    <Each of={p.values} key={(value) => value[0]}>
      {(entry) => (
        <View
          style={{
            ...row,
            alignItems: "flex-start",
            gap: 8,
            minHeight: 26,
            minWidth: 0,
          }}
        >
          <Label size={12} color={colors().muted} style={{ width: 100 }}>
            {caption(entry()[0])}
          </Label>
          <Label size={12} wrap style={{ flex: 1, minWidth: 0 }}>
            {entry()[1]}
          </Label>
        </View>
      )}
    </Each>
  );
}

function CaseEntry(p: {
  item: RecordData;
  index: number;
  showResponse: () => void;
}) {
  const isOpen = signal(false);
  const section = signal("logs");
  const showJson = signal(false);
  const evidence = () => p.item.evidence ?? {};
  const sectionTabs = () =>
    sections.filter(
      ({ key }) => key !== "assertions" || checks(p.item).length > 0,
    );
  return (
    <View style={{ ...border(), overflow: "hidden" }}>
      <Button
        id={"case-report-item-" + p.item.caseId}
        title={p.item.caseName}
        expanded={isOpen()}
        icon={isOpen() ? "chevron-down" : "chevron-right"}
        style={{
          justifyContent: "flex-start",
          minHeight: 40,
          height: undefined,
          paddingVertical: 6,
          paddingHorizontal: 10,
          backgroundColor: colors().panel,
        }}
        onPress={() => isOpen.set(!isOpen())}
      >
        <View
          style={{ ...row, gap: 8, flex: 1, minWidth: 0, flexWrap: "wrap" }}
        >
          <Label size={12} color={colors().muted}>
            {p.index + 1}
          </Label>
          <Label size={12} color={httpMethodColor(p.item.method)}>
            {p.item.method}
          </Label>
          <Label size={13} wrap style={{ flex: 1, minWidth: 88 }}>
            {p.item.caseName}
          </Label>
          <If when={p.item.status != null}>
            {() => <Label size={12}>HTTP {p.item.status}</Label>}
          </If>
          <Label size={12} color={colors().muted}>
            {duration(p.item.durationMs)}
          </Label>
          <ReportOutcome status={p.item.outcome} />
        </View>
      </Button>
      <If when={isOpen()}>
        {() => (
          <View style={{ padding: 10, gap: 8 }}>
            <If when={p.item.error || p.item.reason}>
              {() => (
                <Label size={12} wrap color={colors().secondary}>
                  {p.item.error || p.item.reason}
                </Label>
              )}
            </If>
            <SegmentedTabs
              label={caption("用例执行证据")}
              items={sectionTabs()}
              selected={section()}
              onSelect={section.set}
            />
            <If when={section() === "assertions"}>
              {() => (
                <AssertionResults
                  checks={checks(p.item).map((check) => ({
                    ...check,
                    error: check.error ?? check.message,
                  }))}
                />
              )}
            </If>
            <If when={section() !== "assertions"}>
              {() => {
                const value = () =>
                  section() === "logs" ? evidence().logs : evidence().extracted;
                return (
                  <If
                    when={!!value() && Object.keys(value()).length > 0}
                    else={<EmptyData />}
                  >
                    {() => <ResultLiteral value={value()} />}
                  </If>
                );
              }}
            </If>
            <View
              style={{
                ...row,
                gap: 6,
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              <If when={p.item.evidence}>
                {() => (
                  <Button
                    id={"case-report-evidence-json-" + p.item.caseId}
                    label={caption("执行证据 JSON")}
                    expanded={showJson()}
                    onPress={() => showJson.set(!showJson())}
                  />
                )}
              </If>
              <If when={p.item.evidence || p.item.url}>
                {() => (
                  <Button
                    id={"case-report-response-" + p.item.caseId}
                    label={caption("查看响应详情")}
                    icon="external-link"
                    onPress={p.showResponse}
                  />
                )}
              </If>
            </View>
            <If when={showJson()}>
              {() => <ResultLiteral value={evidence()} />}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

function CaseReportResponse(p: {
  w: Workspace;
  item: RecordData;
  close: () => void;
}) {
  const item = p.item;
  const evidence = item.evidence ?? {};
  const saving = signal(false);
  const request = { method: item.method, url: item.url, ...evidence.request };
  const response = {
    status: item.status,
    duration: item.durationMs,
    ...evidence,
  };
  const canSave =
    !!p.w.desktop?.saveFile &&
    !evidence.evidenceTruncated &&
    (typeof evidence.body === "string" ||
      typeof evidence.rawBodyBase64 === "string");
  async function download() {
    if (saving() || !canSave) return;
    saving.set(true);
    try {
      const raw = typeof evidence.rawBodyBase64 === "string";
      const data = raw
        ? Uint8Array.from(atob(evidence.rawBodyBase64), (ch) =>
            ch.charCodeAt(0),
          )
        : evidence.body;
      const saved = await p.w.desktop.saveFile(
        raw ? "response.bin" : "response.txt",
        new Blob([data], {
          type: raw ? "application/octet-stream" : "text/plain;charset=utf-8",
        }),
      );
      if (saved) p.w.say("已保存到本地");
    } finally {
      saving.set(false);
    }
  }
  return (
    <SidePanel
      id="case-report-response-panel"
      title="接口详情"
      width={600}
      modal
      stacked
      closePlacement="leading"
      closeOnOutsidePress
      locked={saving()}
      close={p.close}
    >
      <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
        <If when={evidence.evidenceTruncated}>
          {() => (
            <Label wrap color={colors().muted}>
              {caption("当前报告保留了响应摘要")}
            </Label>
          )}
        </If>
        <SentRequestEvidence
          idPrefix="case-report"
          record={{ request, response, failure: item.error || item.reason }}
          onDownload={canSave ? () => p.w.act(download) : undefined}
        />
      </Scroll>
    </SidePanel>
  );
}

export function CaseReportDetail(p: {
  w: Workspace;
  report: RecordData | null;
  loading: boolean;
  error: string;
  close: () => void;
}) {
  const filter = signal("all");
  const selected = signal<RecordData>();
  const items = () => (p.report?.items ?? []) as RecordData[];
  const summary = computed(() => statusSummary(items()));
  const visible = () =>
    items()
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const outcome = item.outcome;
        if (filter() === "all") return true;
        if (filter() === "failed") return failed(outcome);
        if (filter() === "unfinished")
          return outcome === "cancelled" || outcome === "not-run";
        return outcome === "passed";
      });
  const title = () =>
    [p.report?.sourceRequestName || p.report?.sourceRequestId,
      caption("用例测试报告")].filter(Boolean).join(" · ");
  return (
    <>
      <SidePanel
        id="case-report-detail"
        title="测试结果"
        width={960}
        modal
        closePlacement="leading"
        closeOnOutsidePress
        locked={!!selected()}
        close={p.close}
      >
        <Scroll style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 16 }}>
          <If
            when={p.report}
            else={
              <EmptyData
                message={
                  p.error || (p.loading ? "正在读取批次执行证据…" : undefined)
                }
              />
            }
          >
            {() => {
              const report = () => p.report!;
              const pass = () => percentage(report().passed, report().total);
              const fail = () => percentage(report().failed, report().total);
              const failedAssertions = () =>
                percentage(summary().failureCount, summary().count);
              return (
                <View style={{ gap: 14 }}>
                  <View
                    style={{
                      ...border(),
                      ...row,
                      flexWrap: "wrap",
                      alignItems: "flex-start",
                      padding: 12,
                      gap: 16,
                      borderTopWidth: 3,
                      borderTopColor:
                        report().status === "passed"
                          ? colors().green
                          : colors().blue,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 245, gap: 6 }}>
                      <InfoRows
                        values={[
                          ["报告名称", title()],
                          [
                            "报告类型",
                            caption(reportSourceLabel(report().source)),
                          ],
                          [
                            "运行环境",
                            report().environmentName ||
                              report().environmentId ||
                              caption("默认"),
                          ],
                          ["执行时间", formatReportTime(report().startedAt)],
                        ]}
                      />
                      <ReportOutcome status={report().status} />
                    </View>
                    <View
                      style={{ flex: 1, minWidth: 245, gap: 16, paddingTop: 6 }}
                    >
                      <RateBar
                        label="接口"
                        text={`${caption("通过率")} ${percent(pass())} · ${caption("失败率")} ${percent(fail())}`}
                        value={pass()}
                        color={colors().green}
                        trackColor={
                          fail() > 0 ? colors().redSoft : colors().panel
                        }
                      />
                      <RateBar
                        label="断言"
                        text={
                          summary().count
                            ? `${caption("失败率")} ${percent(failedAssertions())}`
                            : caption("未包含断言")
                        }
                        value={failedAssertions()}
                        color={colors().red}
                        trackColor={colors().panel}
                      />
                    </View>
                  </View>
                  <View style={{ ...row, flexWrap: "wrap", gap: 10 }}>
                    <Each
                      of={[
                        ["测试接口数", report().total],
                        ["接口失败数", report().failed],
                        ["断言接口数", summary().caseCount],
                        ["断言失败数", summary().failureCount],
                      ]}
                    >
                      {(metric) => (
                        <View
                          style={{
                            ...border(),
                            flex: 1,
                            minWidth: 105,
                            padding: 10,
                            gap: 5,
                            backgroundColor: colors().panel,
                          }}
                        >
                          <Label size={12} color={colors().muted}>
                            {caption(String(metric()[0]))}
                          </Label>
                          <Label size={18}>{metric()[1]}</Label>
                        </View>
                      )}
                    </Each>
                  </View>
                  <View
                    style={{
                      ...border(),
                      ...row,
                      flexWrap: "wrap",
                      alignItems: "flex-start",
                      gap: 14,
                      padding: 12,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 220 }}>
                      <InfoRows
                        values={[
                          ["开始时间", formatReportTime(report().startedAt)],
                          ["总耗时", duration(report().durationMs)],
                          ["平均响应时间", duration(summary().meanDuration)],
                          [
                            "已取消 / 未运行",
                            `${report().cancelledCount || 0} / ${report().notRunCount || 0}`,
                          ],
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 220 }}>
                      <InfoRows
                        values={[
                          ["结束时间", formatReportTime(report().finishedAt)],
                          ["总响应时间", duration(summary().duration)],
                          ["总响应数据大小", bytes(summary().bytes)],
                          ["断言执行数", String(summary().count)],
                        ]}
                      />
                    </View>
                  </View>
                  <UnderlineTabs
                    items={caseFilters}
                    value={filter()}
                    onChange={filter.set}
                    label={caption("用例执行结果")}
                    prefix="case-report-filter-"
                    height={34}
                  />
                  <If when={visible().length > 0} else={<EmptyData />}>
                    <Each of={visible()} key={({ item }) => item.caseId}>
                      {(entry) => (
                        <CaseEntry
                          item={entry().item}
                          index={entry().index}
                          showResponse={() => selected.set(entry().item)}
                        />
                      )}
                    </Each>
                  </If>
                </View>
              );
            }}
          </If>
        </Scroll>
      </SidePanel>
      <If when={selected()}>
        {() => (
          <CaseReportResponse
            w={p.w}
            item={selected()!}
            close={() => selected.set(undefined)}
          />
        )}
      </If>
    </>
  );
}
