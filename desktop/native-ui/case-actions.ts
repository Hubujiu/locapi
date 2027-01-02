import { postExecute } from "./project-api";
import { confirmDialog } from "./ConfirmDialog";
import { caseRunOrder } from "../../src/shared/case-folder-model.js";
import { caseEvidence, runCaseBatch } from "../../src/shared/case-batch.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import type { RecordData, Workspace } from "./workspace";

export function createCaseActions(
  w: Workspace,
  project: string,
  source: string,
  owns: () => boolean,
) {
  const key = JSON.stringify([project, source]),
    state = w.caseSession(key);
  const rows = () => caseRunOrder(w.project()!, source) as RecordData[];
  const locked = () => w.saving() || w.lifecycle() || !!w.running();
  async function prepare(confirmDraft = false) {
    if (!owns() || locked()) throw Error("请等待当前请求或保存结束");
    w.checkDraft();
    if (w.dirty()) {
      if (confirmDraft) {
        const { action } = await confirmDialog.show({
          tone: "info",
          title: "保存当前改动",
          description: "当前有未保存修改，先保存再保存用例？",
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            { id: "save", label: "保存" },
          ],
        });
        if (action !== "save") throw Error("已取消，当前草稿仍保留");
        if (!owns() || locked()) throw Error("当前接口已变化");
      }
      await w.save();
    }
    if (!owns() || locked() || w.dirty())
      throw Error("项目或接口草稿已变化，请重新确认");
  }
  async function changeList(
    field: "cases" | "caseFolders",
    mutate: (p: RecordData) => void,
  ) {
    const opened = w.project()!,
      previous = opened[field] || [];
    await prepare();
    await w.commitProjectField(field, "project", (value, snapshot) => {
      if (!owns() || !sameProjectData(value || [], previous))
        throw Error("用例或分组已变化，请重新选择");
      const next = { ...snapshot };
      mutate(next);
      return next[field];
    });
  }
  function record(id: string, data: RecordData, open: boolean) {
    state.evidence.set({ ...state.evidence(), [id]: { data, open } });
  }
  async function run(ids: string[], single = false) {
    const env = w.environment(),
      selected = new Set(ids);
    const intended = rows().filter((item) => selected.has(item.id));
    if (
      !ids.length ||
      ids.length > 100 ||
      selected.size !== ids.length ||
      intended.length !== ids.length
    )
      throw Error("单次运行须选择当前接口的1至100个不同用例");
    await prepare();
    if (!owns() || locked()) return;
    const items = rows().filter((item) => selected.has(item.id));
    if (!sameProjectData(items, intended) || w.environment() !== env)
      throw Error("用例或环境已变化，请重新确认");
    const batchId = crypto.randomUUID(),
      path = w.projectPath(),
      startedAt = new Date().toISOString(),
      sourceReq = w.project()?.requests?.find((r: RecordData) => r.id === source),
      envObj = w.project()?.environments?.find((e: RecordData) => e.id === env);
    let dispatched = "",
      cancelled = false,
      stopping = false,
      batchSummary: RecordData | null = null,
      stoppedOnError = false;
    async function stop() {
      cancelled = true;
      if (stopping || !dispatched) return;
      stopping = true;
      try {
        await w.api("/cancel", "POST", { id: dispatched });
      } finally {
        stopping = false;
      }
    }
    const previous = { ...state.evidence() };
    for (const id of ids) delete previous[id];
    state.evidence.set(previous);
    w.caseRun.set({ key, stop });
    w.running.set(batchId);
    const initial = {
      running: true,
      total: items.length,
      completed: 0,
      passed: 0,
      failed: 0,
      cancelled: false,
      stoppedOnError: false,
    };
    state.batch.set(single ? null : initial);
    async function execute(item: RecordData) {
      dispatched = crypto.randomUUID();
      try {
        const result = await postExecute(w.api, path, {
          request: { ...item.request, name: item.name, serviceSnapshot: true },
          functions: item.functions,
          environmentId: env,
          runId: dispatched,
        });
        const recordedResult =
          result?.cancelled && !result?.outcome
            ? { ...result, outcome: "cancelled" }
            : result;
        record(
          item.id,
          single ? recordedResult : caseEvidence(recordedResult),
          single,
        );
        await w.refreshCaseRun(project, result);
        return recordedResult;
      } finally {
        dispatched = "";
      }
    }
    try {
      if (single) {
        try {
          await execute(items[0]);
        } catch (e) {
          if (!state.evidence()[items[0].id])
            record(
              items[0].id,
              { outcome: "error", error: (e as Error).message },
              true,
            );
          throw e;
        }
      } else {
        const summary = await runCaseBatch(items, execute, {
          shouldStop: () => cancelled || w.project()?.id !== project,
          onProgress: (progress: RecordData) =>
            state.batch.set({ ...initial, ...progress }),
        });
        batchSummary = summary;
        if (summary.cancelled) cancelled = true;
        if (summary.stoppedOnError) stoppedOnError = true;
        state.batch.set({
          ...initial,
          ...summary,
          running: false,
          currentName: undefined,
        });
        for (const entry of summary.results as RecordData[])
          if (entry.error && !state.evidence()[entry.id])
            record(entry.id, { outcome: "error", error: entry.error }, false);
        for (const item of items)
          if (!state.evidence()[item.id])
            record(
              item.id,
              {
                outcome: "not-run",
                reason: summary.cancelled
                  ? "本批次已取消，未发送此用例"
                  : "本批次已停止，未发送此用例",
              },
              false,
            );
      }
    } catch (e) {
      stoppedOnError = true;
      if (!single && state.batch()?.running)
        state.batch.set({
          ...state.batch()!,
          running: false,
          stoppedOnError: true,
          currentName: undefined,
        });
      throw e;
    } finally {
      const finishedAt = new Date().toISOString();
      const reportItems = items.map((item) => {
        const entry = state.evidence()[item.id]?.data;
        const outcome =
          entry?.outcome ||
          (entry?.cancelled
            ? "cancelled"
            : entry?.error
              ? "error"
              : "not-run");
        return {
          caseId: item.id,
          caseName: item.name,
          method: String(item.request?.method || ""),
          url: String(item.request?.url || ""),
          outcome,
          status: Number.isInteger(entry?.status) ? entry.status : null,
          durationMs:
            typeof entry?.duration === "number" && Number.isFinite(entry.duration)
              ? entry.duration
              : null,
          error: entry?.error ?? null,
          reason: entry?.reason ?? null,
          evidence: entry ?? null,
        };
      });
      if (w.running() === batchId) {
        w.running.set("");
        w.caseRun.set(null);
      }
      if (reportItems.length) {
        void w
          .api(path + "/case-reports", "POST", {
            id: batchId,
            sourceRequestId: source,
            sourceRequestName: String(sourceReq?.name || ""),
            sourceMethod: String(sourceReq?.method || ""),
            source: single ? "case-single" : "case-batch",
            environmentId: env,
            environmentName: String(envObj?.name || ""),
            startedAt,
            finishedAt,
            cancelled: Boolean(cancelled || batchSummary?.cancelled),
            stoppedOnError: Boolean(stoppedOnError || batchSummary?.stoppedOnError),
            items: reportItems,
          })
          .then(() => state.reportVersion.set(state.reportVersion() + 1))
          .catch(() => {});
      }
    }
  }
  return { key, state, rows, locked, prepare, changeList, run };
}
export type CaseActions = ReturnType<typeof createCaseActions>;
