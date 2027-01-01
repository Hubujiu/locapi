import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, effect, Scroll, signal, View } from "nsh";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import { confirmDialog } from "./ConfirmDialog";
import { DateTimeRangePicker, type DateTimeRange } from "./DateTimeRangePicker";
import {
  CaseReportDetail,
  formatReportTime,
  ReportOutcome,
  reportSourceLabel,
} from "./CaseReportDetail";
import { EmptyData } from "./ResponseEvidence";
import { PagePagination, paginationBar } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

import { DirectoryFiltersMenu } from "./DirectoryListMenus";
import { createFilterState } from "./directory-list-state";

const reportFields = new Map([
  ["sourceRequestId", "报告来源"],
  ["result", "执行结果"],
  ["source", "报告类型"],
]);
const reportOptions = new Map([
  ["sourceRequestId", new Map([["current", "当前接口"]])],
  ["result", new Map([
    ["passed", "通过"],
    ["failed", "失败"],
    ["cancelled", "已取消"],
  ])],
  ["source", new Map([
    ["case-batch", "批量运行"],
    ["case-single", "单条运行"],
  ])],
]);

export function CaseReports(p: {
  w: Workspace;
  sourceRequestId: string;
  version: number;
}) {
  const w = p.w;
  const owner = w.project()!.id;
  const route = w.projectPath() + "/case-reports";
  const dates = signal<DateTimeRange>([null, null]);
  const query = signal("");
  const loading = signal(true);
  const loadingDetail = signal(false);
  const error = signal("");
  const detailError = signal("");
  const reports = signal<RecordData[]>([]);
  const total = signal(0);
  const page = signal(0);
  const conditions = createFilterState(reportFields, () => page.set(0));
  conditions.addFilter();
  conditions.updateFilter(conditions.filters()[0].id, { options: new Set(["current"]) });
  const sourceFilter = () => conditions.filters().find(({ field }) => field === "source");
  const reportType = () => {
    const filter = sourceFilter();
    if (!filter?.options.size || filter.operator === "exclude") return "";
    return filter.options.size > 1 ? "manual" : [...filter.options][0];
  };
  function setReportType(value: string) {
    let filter = sourceFilter();
    if (!value) {
      if (filter) conditions.removeFilter(filter.id);
      return;
    }
    if (!filter) {
      conditions.addFilter();
      filter = conditions.filters().at(-1);
    }
    if (filter) conditions.updateFilter(filter.id, {
      field: "source",
      operator: "include",
      options: new Set(value === "manual" ? ["case-single", "case-batch"] : [value]),
    });
  }
  const pageSize = signal(10);
  const tableWidth = signal(0);
  const selectedId = signal("");
  const detail = signal<RecordData | null>(null);
  const deleting = signal(false);
  const reload = signal(0);

  let live = true,
    listSeq = 0,
    detailSeq = 0;
  cleanup(() => {
    live = false;
    listSeq++;
    detailSeq++;
  });

  const owns = () => live && w.project()?.id === owner;
  const lastPage = () => Math.max(0, Math.ceil(total() / pageSize()) - 1);
  const reportColumns = ["序号", "报告类型", "执行结果", "开始时间", "结束时间", "操作"];
  const columnWidth = (index: number) =>
    index === 0
      ? { width: 72 }
      : index === 5
        ? { width: 74, flexShrink: 0 }
        : { flex: 1, minWidth: 0 };
  const control = () => ({
    height: 32,
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: cornerRadius,
    backgroundColor: colors().bg,
  });
  const rowStyle = () => ({
    ...row,
    minHeight: 37,
    borderBottomWidth: 1,
    borderColor: colors().line,
  });

  async function loadList(params: URLSearchParams) {
    if (!owns()) return;
    const seq = ++listSeq;
    loading.set(true);
    error.set("");
    try {
      const data = await w.api(route + "?" + params.toString());
      if (seq !== listSeq || !owns()) return;
      const list = Array.isArray(data?.reports) ? data.reports : [];
      total.set(Number(data?.total ?? list.length));
      if (page() > lastPage()) page.set(lastPage());
      else reports.set(list);
    } catch (e) {
      if (seq === listSeq && owns()) {
        reports.set([]);
        total.set(0);
        error.set((e as Error).message);
      }
    } finally {
      if (seq === listSeq && live) loading.set(false);
    }
  }

  effect(() => {
    void p.version;
    void reload();
    const params = new URLSearchParams({
      offset: String(page() * pageSize()),
      limit: String(pageSize()),
    });
    for (const { field, operator, options } of conditions.filters()) {
      const key = operator === "exclude"
        ? "exclude" + field[0].toUpperCase() + field.slice(1)
        : field;
      for (const value of options)
        params.append(key, field === "sourceRequestId" ? p.sourceRequestId : value);
    }
    if (query().trim()) params.set("query", query().trim());
    const [start, end] = dates();
    if (start) params.set("from", String(new Date(start).getTime()));
    if (end) params.set("to", String(new Date(end + ".999").getTime()));
    void loadList(params);
  });

  async function selectBatch(batchId: string) {
    const seq = ++detailSeq;
    selectedId.set(batchId);
    detail.set(null);
    detailError.set("");
    loadingDetail.set(true);
    try {
      const data = await w.api(route + "/" + encodeURIComponent(batchId));
      if (seq === detailSeq && owns()) detail.set(data);
    } catch (e) {
      if (seq === detailSeq && owns()) detailError.set((e as Error).message);
    } finally {
      if (seq === detailSeq && owns()) loadingDetail.set(false);
    }
  }

  function closeDetail() {
    detailSeq++;
    selectedId.set("");
    detail.set(null);
  }

  async function deleteReport(report: RecordData) {
    if (deleting() || !owns()) return;
    const decision = await confirmDialog.show({
      title: "删除测试报告",
      description: `删除 ${report.sourceRequestName || report.sourceRequestId} 在 ${formatReportTime(report.startedAt)} 的测试报告？`,
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (decision.action !== "delete" || !owns() || deleting()) return;
    deleting.set(true);
    try {
      await w.api(route + "/" + encodeURIComponent(report.id), "DELETE");
      if (owns()) reload.set(reload() + 1);
    } catch (cause) {
      if (owns()) error.set((cause as Error).message);
    } finally {
      if (owns()) deleting.set(false);
    }
  }

  return (
    <Scroll
      testID="case-reports-view"
      style={{ flex: 1, minWidth: 0, minHeight: 0 }}
    >
      <View style={{ gap: 12, paddingBottom: 16, minWidth: 0 }}>
        <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
          <View style={{ ...row, gap: 6 }}>
            <Label>{caption("报告类型")}</Label>
            <Choice id="case-report-type" label={caption("报告类型")} bordered
              value={reportType()}
              options={[
                { value: "", label: "全部" },
                { value: "manual", label: "手动创建" },
                { value: "case-batch", label: "批量运行" },
                { value: "case-single", label: "单条运行" },
              ]}
              change={setReportType} style={{ width: 116, height: 32 }} />
          </View>
          <DateTimeRangePicker
            id="case-report-dates"
            label={caption("报告日期范围")}
            width={Math.min(328, Math.max(190, tableWidth() - 32))}
            value={dates()}
            change={(range) => {
              page.set(0);
              dates.set(range);
            }}
          />
          <Field
            id="case-report-query"
            label={caption("搜索来源或用例")}
            placeholder={caption("搜索来源、环境或用例名")}
            value={query()}
            change={(value) => {
              page.set(0);
              query.set(value);
            }}
            style={{ ...control(), flex: 1, minWidth: 160 }}
          />
          <DirectoryFiltersMenu
            triggerId="case-report-filters"
            fields={reportFields}
            choices={(field) => reportOptions.get(field)!}
            rows={[]}
            items={conditions.filters()}
            resultCount={total()}
            update={conditions.updateFilter}
            add={conditions.addFilter}
            remove={conditions.removeFilter}
            clear={conditions.clearFilters}
          />
        </View>
        <If when={error()}>
          {() => (
            <Label wrap color={colors().red}>
              {error()}
            </Label>
          )}
        </If>
        <View
          testID="case-report-list"
          onLayout={(event) => tableWidth.set(event.bounds.size.width)}
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            overflow: "hidden",
            minWidth: 0,
          }}
        >
          <Scroll horizontal style={{ flexGrow: 0, minWidth: 0 }}>
            <View style={{ width: Math.max(744, tableWidth() - 2) }}>
              <View style={{ ...rowStyle(), backgroundColor: colors().subtle }}>
                <Each of={reportColumns}>
                  {(label, index) => (
                    <Label
                      size={12}
                      color={colors().secondary}
                      style={{ ...columnWidth(index()), paddingHorizontal: 10 }}
                    >
                      {caption(label())}
                    </Label>
                  )}
                </Each>
              </View>
              <Each of={reports()} key={(report) => report.id}>
                {(report, index) => (
                  <View
                    testID={"case-report-row-" + report().id}
                    style={{
                      ...rowStyle(),
                      borderBottomWidth:
                        index() === reports().length - 1 ? 0 : 1,
                    }}
                    hoverStyle={{ backgroundColor: colors().hover }}
                  >
                    <Label
                      size={12}
                      tabular
                      style={{ ...columnWidth(0), paddingHorizontal: 10 }}
                    >
                      {page() * pageSize() + index() + 1}
                    </Label>
                    <Label
                      size={12}
                      style={{ ...columnWidth(1), paddingHorizontal: 10 }}
                    >
                      {caption(reportSourceLabel(report().source))}
                    </Label>
                    <View style={{ ...columnWidth(2), paddingHorizontal: 10 }}>
                      <ReportOutcome status={report().status} />
                    </View>
                    <Label
                      size={12}
                      tabular
                      style={{ ...columnWidth(3), paddingHorizontal: 10 }}
                    >
                      {formatReportTime(report().startedAt)}
                    </Label>
                    <Label size={12} tabular style={{ ...columnWidth(4), paddingHorizontal: 10 }}>
                      {formatReportTime(report().finishedAt)}
                    </Label>
                    <View
                      style={{
                        ...row,
                        ...columnWidth(5),
                        gap: 4,
                        paddingHorizontal: 6,
                      }}
                    >
                      <Button
                        id={"case-report-" + report().id}
                        title={caption("查看报告")}
                        icon="external-link"
                        disabled={loading() || deleting()}
                        style={{ width: 27, height: 27, paddingHorizontal: 0 }}
                        onPress={() => void selectBatch(report().id)}
                      />
                      <Button
                        id={"case-report-delete-" + report().id}
                        title={caption("删除测试报告")}
                        icon="delete"
                        disabled={loading() || deleting()}
                        style={{ width: 27, height: 27, paddingHorizontal: 0 }}
                        onPress={() => w.act(() => deleteReport(report()))}
                      />
                    </View>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
          <If when={!reports().length}>
            {() => <EmptyData message={loading() ? "加载中…" : undefined} />}
          </If>
        </View>
        <If when={total() > 0}>
          {() => (
            <View
              style={{
                ...row,
                ...paginationBar,
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <PagePagination embedded
                page={page() + 1}
                totalPages={lastPage() + 1}
                totalItems={total()}
                disabled={loading()}
                onChange={(nextPage) => page.set(nextPage - 1)}
                style={{ flex: 1 }}
              />
              <Choice
                label={caption("每页条数")}
                value={String(pageSize())}
                options={[10, 20, 50].map((size) => ({
                  value: String(size),
                  label: caption(`${size} 条/页`),
                }))}
                change={(value) => {
                  page.set(0);
                  pageSize.set(Number(value));
                }}
                style={{ ...control(), minWidth: 104 }}
              />
            </View>
          )}
        </If>
      </View>
      <If when={selectedId()}>
        {() => (
          <CaseReportDetail
            w={w}
            report={detail()}
            error={detailError()}
            loading={loadingDetail()}
            close={closeDetail}
          />
        )}
      </If>
    </Scroll>
  );
}
