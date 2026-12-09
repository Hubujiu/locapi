import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  Picker,
  Scroll,
  signal,
  View,
  type JSX,
} from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { RadioOption, RadioOptionGroup } from "./primitives";
import { parseLoadCSV } from "../../src/shared/load-data.js";
import { requestParameterItems } from "../../src/shared/http-request-tab-model.js";
import {
  usesDesignPathDraft,
} from "../../src/shared/design-path-model.js";
import { loadTiming } from "../../src/shared/load-timing.js";
import {
  Button,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  Toggle,
  TooltipBubble,
  row,
} from "./controls";
import { createHTTPEditorDraft } from "./http-editor-draft";
import type { RecordData, Workspace } from "./workspace";

function SetupRow(p: {
  label: string;
  labelWidth?: number;
  children: JSX.Element;
}) {
  const stacked = () => p.labelWidth == null;
  return (
    <View
      style={{
        flexDirection: stacked() ? "column" : "row",
        alignItems: stacked() ? "stretch" : "center",
        minHeight: 48,
        gap: stacked() ? 6 : 12,
        marginBottom: stacked() ? 10 : 0,
      }}
    >
      <Label wrap style={{ width: p.labelWidth, flexShrink: 0 }}>
        {p.label}
      </Label>
      <View
        style={{ flexGrow: 1, flexBasis: stacked() ? "auto" : 0, minWidth: 0 }}
      >
        {p.children}
      </View>
    </View>
  );
}
const defaults = {
  mode: "count",
  duration: "10",
  count: "1",
  concurrency: "1",
  csv: "",
  file: "",
  dataEnabled: false,
  logs: false,
};
const reasons: Record<string, string> = {
  count: "压测轮次完成",
  "count-limit": "达到请求上限",
  duration: "达到持续时长",
  cancelled: "手动停止",
  "wire-budget": "达到网络请求上限",
};
const modes = [
  { key: "count", label: "按轮次" },
  { key: "duration", label: "按压测时长" },
];
type Metric = [string, string];
const number = (value: number) => value.toFixed(2);
const segments = [10, 25, 50, 75, 90, 95, 99, 99.99];

function Metrics(p: { title: string; values: Metric[] }) {
  return (
    <View style={{ gap: 7 }}>
      <Label bold>{caption(p.title)}</Label>
      <View
        style={{
          ...row,
          flexWrap: "wrap",
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().bg,
        }}
      >
        <Each of={p.values} key={(entry) => entry[0]}>
          {(entry) => (
            <View
              testID={"load-metric-" + entry()[0]}
              style={{ flexGrow: 1, minWidth: 100, padding: 8, gap: 8 }}
            >
              <Label size={12} wrap color={colors().muted}>
                {caption(entry()[0])}
              </Label>
              <Label size={13} tabular>
                {entry()[1]}
              </Label>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}

function LoadReport(p: { w: Workspace; data: RecordData; logs: boolean }) {
  const seconds = () => p.data.elapsed / 1000;
  const rate = (value: number) => number(seconds() > 0 ? value / seconds() : 0);
  const results = () => p.data.results as RecordData[];
  const timings = () =>
    results()
      .filter((entry) => !entry.interrupted)
      .map((entry) => entry.duration)
      .filter((value): value is number => Number.isFinite(value))
      .sort((a, b) => a - b);
  const megabytes = () => (p.data.receivedBytes || 0) / 1000000;
  const duration = (value: number | undefined) =>
    value === undefined ? "—" : number(value);
  const percentile = (p: number) => {
    const values = timings();
    return duration(
      values[Math.max(0, Math.ceil((values.length * p) / 100) - 1)],
    );
  };
  const summary = (): Metric[] => {
    const { count, passed } = p.data;
    const interrupted = results().filter((entry) => entry.interrupted).length;
    const completed = count - interrupted;
    const failed = completed - passed;
    return [
      ["总请求数", String(count)],
      ["执行时间（s）", number(seconds())],
      ["成功请求数", String(passed)],
      ["失败请求数", String(failed)],
      ...(interrupted ? [["中断请求数", String(interrupted)] as Metric] : []),
      ["错误率", completed ? number((failed * 100) / completed) + "%" : "—"],
      ["总接收数据（MB）", number(megabytes())],
    ];
  };
  const showLogs = signal(false);
  const exporting = signal(false);
  const exportStatus = signal<{ text: string; error?: boolean } | null>(null);
  async function exportLogs() {
    if (exporting() || !p.w.desktop?.saveFile) return;
    exporting.set(true);
    exportStatus.set(null);
    try {
      const saved = await p.w.desktop.saveFile(
        "load-log.json",
        new Blob([JSON.stringify(results(), null, 2)], {
          type: "application/json",
        }),
      );
      exportStatus.set({ text: saved ? "已导出压测日志" : "已取消导出" });
    } catch (error) {
      exportStatus.set({ text: (error as Error).message, error: true });
    } finally {
      exporting.set(false);
    }
  }
  return (
    <View testID="load-report" style={{ gap: 14, paddingBottom: 16 }}>
      <Label bold size={14} color={colors().blue}>
        {caption("压测结果")}
      </Label>
      <View style={{ ...row, gap: 10, flexWrap: "wrap" }}>
        <Each
          of={[
            ["每秒请求数", rate(p.data.count) + " r/s"],
            ["下载速度", rate(megabytes()) + " MB/s"],
          ]}
          key={(item) => item[0]}
        >
          {(item) => (
            <View
              style={{
                minWidth: 144,
                gap: 5,
                padding: 12,
                borderRadius: cornerRadius,
                backgroundColor: colors().subtle,
              }}
            >
              <Label color={colors().secondary}>{caption(item()[0])}</Label>
              <Label color={colors().blue} size={19} bold tabular>
                {item()[1]}
              </Label>
            </View>
          )}
        </Each>
        <Label color={colors().muted}>
          {caption(reasons[p.data.stopReason] || "未知")}
        </Label>
      </View>
      <Metrics title="总结果" values={summary()} />
      <Metrics
        title="主要指标"
        values={[
          ["每秒请求数", rate(p.data.count)],
          ["每秒成功请求数", rate(p.data.passed)],
          ["每秒接收数据（MB）", rate(megabytes())],
          ["最大响应时间（ms）", duration(timings().at(-1))],
          ["最小响应时间（ms）", duration(timings()[0])],
          [
            "平均响应时间（ms）",
            duration(
              timings().length
                ? timings().reduce((sum, value) => sum + value, 0) /
                    timings().length
                : undefined,
            ),
          ],
        ]}
      />
      <Metrics
        title="分段指标（ms）"
        values={segments.map((value) => [
          value.toFixed(2) + "%",
          percentile(value),
        ])}
      />
      <If when={p.logs}>
        {() => (
          <View style={{ gap: 8 }}>
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Button
                id="load-log-toggle"
                label={caption(showLogs() ? "收起压测日志" : "查看压测日志")}
                expanded={showLogs()}
                outline
                onPress={() => showLogs.set(!showLogs())}
              />
              <Button
                id="load-log-export"
                label={caption(exporting() ? "等待选择保存位置…" : "导出日志")}
                outline
                disabled={!p.w.desktop?.saveFile || exporting()}
                onPress={() => void exportLogs()}
              />
            </View>
            <If when={exportStatus()}>
              {() => (
                <Label
                  id="load-log-export-status"
                  wrap
                  color={exportStatus()!.error ? colors().red : colors().muted}
                >
                  {caption(exportStatus()!.text)}
                </Label>
              )}
            </If>
            <If when={showLogs()}>
              {() => (
                <Label
                  id="load-records"
                  wrap
                  size={12}
                  style={{ fontFamily: "monospace", userSelect: "text" }}
                >
                  {JSON.stringify(p.data.results, null, 2)}
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

type Tab = { key: string; label: string; count?: number };
export function LoadWorkspace(p: {
  w: Workspace;
  endpoint: (
    draft: Workspace,
    disabled: () => boolean,
    stacked: () => boolean,
  ) => JSX.Element;
  parameters: (draft: Workspace, items: () => Tab[]) => JSX.Element;
}) {
  const w = p.w,
    owner = w.project()!.id,
    id = w.selected(),
    key = JSON.stringify([owner, id]);
  const form = signal({ ...defaults, ...w.loadOptions.get(key) }),
    request = signal<RecordData | undefined>(
      w.loadDrafts.get(key) || w.current(),
    ),
    parameter = signal("setup"),
    editCSV = signal(false),
    problem = signal(""),
    confirming = signal(false),
    picking = signal(false);
  const receipt = () => (w.loadRun()?.owner === key ? w.loadRun() : null),
    busy = () => !!w.running() || w.saving() || w.lifecycle(),
    disabled = () => busy() || confirming(),
    owns = () =>
      live &&
      w.pane() === "apis" &&
      w.mode() === "一键压测" &&
      w.project()?.id === owner &&
      w.selected() === id;
  function replace(next: RecordData) {
    request.set(next);
    w.loadDrafts.set(key, next);
    problem.set("");
  }
  const { draft, issue, reset } = createHTTPEditorDraft(w, request, {
    available: () => owns() && !disabled(),
    parameter,
    replace,
  });
  const items = () => [
    { key: "setup", label: "压测设置" },
    ...requestParameterItems(
      { bodyType: "none", ...request() },
      usesDesignPathDraft(w.project(), request()),
      caption,
    ).filter((item) =>
      [
        "headers",
        "query",
        "graphql",
        "path",
        "body",
        "auth",
        "cookies",
      ].includes(item.key),
    ),
  ];
  let live = true;
  cleanup(() => {
    live = false;
  });
  function update(values: Partial<typeof defaults>) {
    const next = { ...form(), ...values };
    form.set(next);
    w.loadOptions.set(key, next);
    problem.set("");
  }
  async function pick() {
    if (disabled() || picking()) return;
    const before = form().csv;
    picking.set(true);
    problem.set("");
    try {
      const [chosen] = await Picker.pickFiles({
        multiple: false,
        maxSize: 65536,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      });
      if (!chosen) return;
      if (!chosen.file || chosen.file.size > 65536)
        throw Error("压测CSV超过64 KiB");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await chosen.file.arrayBuffer(),
      );
      parseLoadCSV(text);
      if (owns() && !disabled() && form().csv === before)
        update({ csv: text, file: chosen.name, dataEnabled: true });
    } catch (e) {
      if (owns()) problem.set((e as Error).message);
    } finally {
      picking.set(false);
    }
  }
  async function start() {
    if (disabled() || picking() || !owns()) return;
    confirming.set(true);
    problem.set("");
    const scope = request()!,
      env = w.environment(),
      options = form(),
      path = w.projectPath();
    try {
      w.checkDraft(id);
      const draftError = issue();
      if (draftError) throw Error(draftError);
      const timing = loadTiming({
        mode: options.mode,
        durationSeconds: Number(options.duration),
      });
      if (!scope.url?.trim()) throw Error("请先输入压测 URL");
      const dataCSV = options.dataEnabled ? options.csv : "";
      if (options.dataEnabled && !dataCSV.trim())
        throw Error("请先选择或填写测试数据");
      parseLoadCSV(dataCSV);
      const rounds = Number(options.count),
        concurrency = Number(options.concurrency),
        count = timing.mode === "duration" ? 100 : rounds * concurrency;
      if (
        !Number.isInteger(count) ||
        (timing.mode === "count" && !Number.isInteger(rounds)) ||
        count < 1 ||
        count > 100 ||
        !Number.isInteger(concurrency) ||
        concurrency < 1 ||
        concurrency > 10
      )
        throw Error(
          "并发数须为 1 至 10 的整数，轮次 × 并发数最多为 100 次请求",
        );
      const { action } = await confirmDialog.show({
        tone: "warning",
        title: "开始压测",
        description:
          "确认你有权对当前接口执行此次压测，以及其中脚本和子请求可能产生的副作用？\n" +
          scope.method +
          " " +
          scope.url +
          "\n最多 " +
          count +
          " 次，并发 " +
          concurrency +
          (timing.mode === "duration"
            ? "，最多 " + timing.durationSeconds + " 秒"
            : "") +
          "。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "run", label: "开始压测" },
        ],
      });
      if (
        action !== "run" ||
        !owns() ||
        busy() ||
        request() !== scope ||
        w.environment() !== env ||
        form() !== options
      )
        return;
      w.checkDraft(id);
      const runId = crypto.randomUUID(),
        attempt = {
          id: runId,
          owner: key,
          running: true,
          stopping: false,
          logs: options.logs,
        };
      w.loadRun.set(attempt);
      w.running.set(runId);
      try {
        const result = await w.api(path + "/load", "POST", {
          ...timing,
          request: scope,
          environmentId: env,
          runId,
          count,
          concurrency,
          dataCSV,
          logs: options.logs,
        });
        if (
          !Array.isArray(result?.results) ||
          !Number.isInteger(result.count) ||
          result.count !== result.results.length
        )
          throw Error("压测结果回执不完整");
        if (w.loadRun()?.id === runId)
          w.loadRun.set({ ...attempt, running: false, result });
      } catch (e) {
        if (w.loadRun()?.id === runId)
          w.loadRun.set({
            ...attempt,
            running: false,
            error: (e as Error).message,
          });
      } finally {
        if (w.running() === runId) w.running.set("");
      }
    } catch (e) {
      if (owns()) problem.set((e as Error).message);
    } finally {
      confirming.set(false);
    }
  }
  async function stop() {
    const attempt = receipt();
    if (
      !owns() ||
      !attempt?.running ||
      attempt.stopping ||
      w.running() !== attempt.id
    )
      return;
    try {
      await w.cancelRun();
    } catch (e) {
      if (owns()) problem.set((e as Error).message);
    }
  }
  const paneWidth = signal(0);
  const compact = () => paneWidth() < 510;
  const setupLabelWidth = () =>
    paneWidth() < 335
      ? undefined
      : Math.min(300, Math.round((paneWidth() - 32) / 3));
  const numeric = { width: 104, height: 33 };
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        backgroundColor: colors().bg,
      }}
      onLayout={(e) => paneWidth.set(e.bounds.size.width)}
    >
      <View style={{ paddingHorizontal: 16, gap: 6 }}>
        <View
          style={{
            ...row,
            gap: 6,
            flexDirection: compact() ? "column" : "row",
            alignItems: compact() ? "stretch" : "center",
          }}
        >
          {p.endpoint(draft, disabled, compact)}
          <View style={{ ...row, gap: 6, justifyContent: "flex-end" }}>
            <Button
              id={receipt()?.running ? "load-stop" : "load-start"}
              label={caption(
                receipt()?.running
                  ? receipt()?.stopping
                    ? "正在停止…"
                    : "停止"
                  : "压测",
              )}
              primary
              disabled={
                receipt()?.running
                  ? receipt()?.stopping
                  : disabled() || picking()
              }
              style={{ height: 40, minWidth: 65 }}
              onPress={() => (receipt()?.running ? void stop() : void start())}
            />
            <Button
              id="load-refresh"
              label={caption("更新数据")}
              outline
              disabled={disabled()}
              style={{ height: 40 }}
              description={caption(
                "从当前接口重新载入请求参数，替换压测中的临时修改",
              )}
              onPress={() => {
                if (!owns() || !w.current()) return;
                reset();
                replace(w.current()!);
                w.say("已更新压测请求数据");
              }}
            />
          </View>
        </View>
        <If when={problem()}>
          {() => (
            <Label wrap color={colors().red}>
              {problem()}
            </Label>
          )}
        </If>
      </View>
      <View
        style={{
          flex:
            compact() && parameter() === "setup" && !receipt()?.result ? 1.35 : 1,
          minHeight: 120,
          paddingHorizontal: 16,
        }}
      >
        {p.parameters(draft, items)}
        <If when={parameter() === "setup"}>
          {() => (
            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ paddingVertical: 8 }}>
                <SetupRow
                  label={caption("公共压测数据")}
                  labelWidth={setupLabelWidth()}
                >
                  <View style={{ gap: 3, paddingVertical: 4, minWidth: 0 }}>
                    <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                      <Toggle
                        id="load-data-enabled"
                        label="公共压测数据"
                        compact
                        checked={form().dataEnabled}
                        disabled={disabled()}
                        change={(dataEnabled) => update({ dataEnabled })}
                      />
                      <Button
                        id="load-file"
                        label={caption("测试数据")}
                        disabled={disabled() || picking()}
                        onPress={pick}
                        description={caption(
                          "选择 UTF-8 CSV，首行为变量名，后续数据行循环使用",
                        )}
                      />
                      <Button
                        id="load-csv-edit"
                        label={caption("编辑 CSV")}
                        disabled={disabled()}
                        expanded={editCSV()}
                        onPress={() => editCSV.set(!editCSV())}
                      />
                    </View>
                    <If when={form().file}>
                      {() => (
                        <Label wrap size={12} color={colors().muted}>
                          {form().file}
                        </Label>
                      )}
                    </If>
                  </View>
                </SetupRow>
                <If when={editCSV()}>
                  {() => (
                    <SetupRow
                      label={caption("参数化 CSV 数据")}
                      labelWidth={setupLabelWidth()}
                    >
                      <Field
                        id="load-csv"
                        label="参数化 CSV 数据"
                        value={form().csv}
                        change={(csv) =>
                          update({ csv, file: "", dataEnabled: !!csv.trim() })
                        }
                        multiline
                        disabled={disabled()}
                        placeholder={"id,name\n1,示例"}
                        style={{
                          height: 92,
                          marginBottom: 8,
                          maxWidth: 440,
                          fontFamily: "monospace",
                        }}
                      />
                    </SetupRow>
                  )}
                </If>
                <SetupRow
                  label={caption("并发数")}
                  labelWidth={setupLabelWidth()}
                >
                  <Field
                    id="load-concurrency"
                    label="压测并发数"
                    value={form().concurrency}
                    change={(concurrency) => update({ concurrency })}
                    disabled={disabled()}
                    style={numeric}
                  />
                </SetupRow>
                <SetupRow label={caption("模式")} labelWidth={setupLabelWidth()}>
                  <View style={{ ...row, gap: 7, flexWrap: "wrap" }}>
                    <RadioOptionGroup
                      label="压测模式"
                      axis="horizontal"
                      style={{ gap: 10 }}
                    >
                      <Each of={modes} key={(item) => item.key}>
                        {(item) => (
                          <RadioOption
                            id={"load-mode-" + item().key}
                            label={item().label}
                            checked={form().mode === item().key}
                            disabled={disabled()}
                            onSelect={() => update({ mode: item().key })}
                          />
                        )}
                      </Each>
                    </RadioOptionGroup>
                    <If
                      when={form().mode === "duration"}
                      else={
                        <View style={{ ...row, gap: 5 }}>
                          <Label color={colors().secondary}>
                            {caption("压测轮次")}
                          </Label>
                          <Field
                            id="load-count"
                            label="压测轮次"
                            value={form().count}
                            change={(count) => update({ count })}
                            disabled={disabled()}
                            style={numeric}
                          />
                        </View>
                      }
                    >
                      {() => (
                        <View style={{ ...row, gap: 5 }}>
                          <Label color={colors().secondary}>
                            {caption("持续时长")}
                          </Label>
                          <Field
                            id="load-duration"
                            label="持续时长（秒）"
                            value={form().duration}
                            change={(duration) => update({ duration })}
                            disabled={disabled()}
                            style={numeric}
                          />
                          <Label color={colors().muted}>s</Label>
                        </View>
                      )}
                    </If>
                  </View>
                </SetupRow>
                <SetupRow
                  label={caption("调试日志")}
                  labelWidth={setupLabelWidth()}
                >
                  <Toggle
                    id="load-logging"
                    label="开启日志"
                    compact
                    checked={form().logs}
                    disabled={disabled()}
                    tooltip={
                      <TooltipBubble text={caption("开启日志（仅用于调试）")} />
                    }
                    change={(logs) => update({ logs })}
                  />
                </SetupRow>
              </View>
            </Scroll>
          )}
        </If>
      </View>
      <View
        style={{
          flex: 1,
          minHeight: 135,
          borderTopWidth: 1,
          borderColor: colors().line,
        }}
      >
        <If
          when={receipt()?.result}
          else={
            <View
              style={{
                flex: 1,
                gap: 8,
                justifyContent: "center",
                alignItems: "center",
                padding: 16,
              }}
            >
              <View
                accessibilityElementsHidden
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: colors().subtle,
                  borderWidth: 1,
                  borderColor: colors().line,
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 4,
                }}
              >
                <Glyph
                  name="body-empty"
                  size={24}
                  color={receipt()?.error ? colors().red : colors().blue}
                />
              </View>
              <Label
                id="load-status"
                size={14}
                wrap
                color={receipt()?.error ? colors().red : colors().secondary}
                style={{ fontWeight: "500", textAlign: "center" }}
              >
                {receipt()?.error ||
                  caption(
                    receipt()?.running
                      ? receipt()?.stopping
                        ? "正在停止压测…"
                        : "压测运行中…"
                      : "点击压测查看结果",
                  )}
              </Label>
              <If when={!receipt()?.running && !receipt()?.error}>
                {() => (
                  <Label
                    size={12}
                    wrap
                    color={colors().muted}
                    style={{ textAlign: "center" }}
                  >
                    {caption("在上方设置并发数与轮次或时长，压测临时修改不会改写接口定义")}
                  </Label>
                )}
              </If>
            </View>
          }
        >
          {() => (
            <Scroll style={{ flex: 1, padding: 16 }}>
              <LoadReport
                w={w}
                data={receipt()!.result!}
                logs={!!receipt()?.logs}
              />
            </Scroll>
          )}
        </If>
      </View>
    </View>
  );
}
