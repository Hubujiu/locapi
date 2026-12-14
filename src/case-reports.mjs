import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { acquireFileLock } from "./file-lock.mjs";
import { ignoreLocalDataFiles } from "./data-root-files.mjs";
import { caseEvidence } from "./shared/case-batch.js";

const MAX_REPORTS_PER_PROJECT = 200;
const MAX_REPORT_FILE_BYTES = 16 * 1024 * 1024;
const VALID_OUTCOMES = new Set([
  "passed",
  "failed",
  "cancelled",
  "error",
  "not-run",
]);
const VALID_BATCH_STATUSES = new Set(["passed", "failed", "cancelled"]);

function projectKey(projectId) {
  if (
    typeof projectId !== "string" ||
    !projectId.trim() ||
    projectId.length > 200
  )
    throw Error("项目标识无效");
  return createHash("sha256").update(projectId).digest("hex");
}

function reportFile(root, projectId) {
  return path.join(root, ".case-reports", projectKey(projectId) + ".json");
}

function cleanText(value, maxLen) {
  if (value === undefined || value === null) return "";
  return String(value).slice(0, maxLen);
}

function isoTimestamp(value, fallback) {
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return fallback;
}

function normalizeItem(raw, index) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error(`用例报告第 ${index + 1} 项格式无效`);
  const caseId = cleanText(raw.caseId || raw.id, 200).trim();
  if (!caseId) throw Error(`用例报告第 ${index + 1} 项缺少用例 ID`);
  const evidence =
    raw.evidence &&
    typeof raw.evidence === "object" &&
    !Array.isArray(raw.evidence)
      ? caseEvidence(raw.evidence)
      : null;
  let outcome = typeof raw.outcome === "string" ? raw.outcome.trim() : "";
  if (!VALID_OUTCOMES.has(outcome)) {
    if (evidence?.cancelled || raw.cancelled) outcome = "cancelled";
    else if (VALID_OUTCOMES.has(evidence?.outcome)) outcome = evidence.outcome;
    else if (raw.error || evidence?.error) outcome = "error";
    else outcome = "failed";
  }
  const status = Number.isInteger(raw.status)
    ? raw.status
    : Number.isInteger(evidence?.status)
      ? evidence.status
      : null;
  const durationMs =
    typeof raw.durationMs === "number" &&
    Number.isFinite(raw.durationMs) &&
    raw.durationMs >= 0
      ? Math.round(raw.durationMs * 100) / 100
      : typeof evidence?.duration === "number" &&
          Number.isFinite(evidence.duration) &&
          evidence.duration >= 0
        ? Math.round(evidence.duration * 100) / 100
        : null;
  const errorText = cleanText(raw.error ?? evidence?.error ?? "", 4096) || null;
  const reasonText =
    cleanText(raw.reason ?? evidence?.reason ?? "", 1024) || null;
  return {
    caseId,
    caseName: cleanText(raw.caseName || raw.name || caseId, 300),
    method: cleanText(raw.method || evidence?.request?.method || "", 32),
    url: cleanText(raw.url || evidence?.request?.url || "", 4096),
    outcome,
    status,
    durationMs,
    error: errorText,
    reason: reasonText,
    evidence,
  };
}

export function normalizeCaseBatchReport(projectId, input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("用例批次报告格式无效");
  const sourceRequestId = cleanText(input.sourceRequestId, 200).trim();
  if (!sourceRequestId) throw Error("用例批次报告缺少来源接口 ID");
  if (
    !Array.isArray(input.items) ||
    !input.items.length ||
    input.items.length > 100
  )
    throw Error("用例批次报告须包含 1 至 100 条用例记录");

  const now = new Date().toISOString();
  const startedAt = isoTimestamp(input.startedAt, now);
  const finishedAt = isoTimestamp(input.finishedAt, now);
  const computedDuration = Math.max(
    0,
    Date.parse(finishedAt) - Date.parse(startedAt),
  );
  const durationMs =
    typeof input.durationMs === "number" &&
    Number.isFinite(input.durationMs) &&
    input.durationMs >= 0
      ? Math.round(input.durationMs)
      : computedDuration;

  const items = input.items.map((entry, idx) => normalizeItem(entry, idx));
  let passed = 0;
  let failed = 0;
  let cancelledCount = 0;
  let notRunCount = 0;
  let completed = 0;
  for (const item of items) {
    if (item.outcome === "passed") {
      passed++;
      completed++;
    } else if (item.outcome === "failed" || item.outcome === "error") {
      failed++;
      completed++;
    } else if (item.outcome === "cancelled") {
      cancelledCount++;
      completed++;
    } else if (item.outcome === "not-run") {
      notRunCount++;
    }
  }
  const cancelled = Boolean(input.cancelled) || cancelledCount > 0;
  const stoppedOnError = Boolean(input.stoppedOnError);
  let status =
    typeof input.status === "string" && VALID_BATCH_STATUSES.has(input.status)
      ? input.status
      : cancelled
        ? "cancelled"
        : failed > 0 || stoppedOnError
          ? "failed"
          : "passed";
  if (cancelled && status === "passed") status = "cancelled";
  if ((failed > 0 || stoppedOnError) && status === "passed") status = "failed";

  const id = cleanText(input.id, 200).trim() || randomUUID();
  const source =
    cleanText(input.source || "case-batch", 120).trim() || "case-batch";
  const outcomes = [...new Set(items.map((item) => item.outcome))];

  return {
    id,
    projectId,
    sourceRequestId,
    sourceRequestName: cleanText(input.sourceRequestName || "", 300),
    sourceMethod: cleanText(input.sourceMethod || "", 32),
    source,
    environmentId: cleanText(input.environmentId || "", 200),
    environmentName: cleanText(input.environmentName || "", 200),
    startedAt,
    finishedAt,
    durationMs,
    status,
    total: items.length,
    completed,
    passed,
    failed,
    cancelledCount,
    notRunCount,
    cancelled,
    stoppedOnError,
    outcomes,
    items,
  };
}

function summarizeReport(report) {
  return {
    id: report.id,
    projectId: report.projectId,
    sourceRequestId: report.sourceRequestId,
    sourceRequestName: report.sourceRequestName,
    sourceMethod: report.sourceMethod,
    source: report.source,
    environmentId: report.environmentId,
    environmentName: report.environmentName,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt,
    durationMs: report.durationMs,
    status: report.status,
    total: report.total,
    completed: report.completed,
    passed: report.passed,
    failed: report.failed,
    cancelledCount: report.cancelledCount,
    notRunCount: report.notRunCount,
    cancelled: report.cancelled,
    stoppedOnError: report.stoppedOnError,
    outcomes: report.outcomes,
    items: (report.items || []).map((item) => ({
      caseId: item.caseId,
      caseName: item.caseName,
      method: item.method,
      url: item.url,
      outcome: item.outcome,
      status: item.status,
      durationMs: item.durationMs,
      error: item.error,
      reason: item.reason,
      hasEvidence: Boolean(item.evidence),
    })),
  };
}

async function readStoreUnlocked(file, projectId) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.projectId !== projectId ||
      !Array.isArray(parsed.reports)
    )
      throw Error("用例报告存储格式无效");
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") return { projectId, reports: [] };
    throw error;
  }
}

async function writeStoreUnlocked(root, file, state) {
  await mkdir(path.dirname(file), { recursive: true });
  await ignoreLocalDataFiles(root);
  const reports = state.reports.slice(0, MAX_REPORTS_PER_PROJECT);
  let payload = JSON.stringify({ projectId: state.projectId, reports });
  while (
    Buffer.byteLength(payload, "utf8") > MAX_REPORT_FILE_BYTES &&
    reports.length > 1
  ) {
    reports.pop();
    payload = JSON.stringify({ projectId: state.projectId, reports });
  }
  if (Buffer.byteLength(payload, "utf8") > MAX_REPORT_FILE_BYTES)
    throw Error("用例批次报告超过单项目存储上限（16MiB）");
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, payload, { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function saveCaseBatchReport(root, projectId, input) {
  const file = reportFile(root, projectId);
  await mkdir(path.dirname(file), { recursive: true });
  const release = await acquireFileLock(file + ".lock");
  try {
    const report = normalizeCaseBatchReport(projectId, input);
    const state = await readStoreUnlocked(file, projectId);
    const filtered = state.reports.filter((entry) => entry.id !== report.id);
    filtered.unshift(report);
    filtered.sort(
      (a, b) => Date.parse(b.startedAt || 0) - Date.parse(a.startedAt || 0),
    );
    await writeStoreUnlocked(root, file, { projectId, reports: filtered });
    return summarizeReport(report);
  } finally {
    await release();
  }
}

function parseTimeBound(value, label) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value).trim();
  if (/^\d{10,16}$/.test(text)) return Number(text);
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) throw Error(`${label}时间参数无效`);
  return parsed;
}

function resolveRangeFrom(range, nowMs) {
  if (!range || range === "all") return null;
  if (range === "24h") return nowMs - 24 * 60 * 60 * 1000;
  if (range === "7d") return nowMs - 7 * 24 * 60 * 60 * 1000;
  if (range === "30d") return nowMs - 30 * 24 * 60 * 60 * 1000;
  if (range === "today") {
    const start = new Date(nowMs);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  throw Error("时间范围参数无效");
}

export async function listCaseBatchReports(root, projectId, options = {}) {
  const file = reportFile(root, projectId);
  const state = await readStoreUnlocked(file, projectId);
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const rangeFrom = resolveRangeFrom(options.range, nowMs);
  const explicitFrom = parseTimeBound(options.from, "起始");
  const fromMs =
    explicitFrom !== null && rangeFrom !== null
      ? Math.max(explicitFrom, rangeFrom)
      : (explicitFrom ?? rangeFrom);
  const toMs = parseTimeBound(options.to, "截止");

  const sourceRequestId = cleanText(options.sourceRequestId || "", 200).trim();
  const excludedRequest = cleanText(
    options.excludeSourceRequestId || "",
    200,
  ).trim();
  function values(input, length) {
    return (Array.isArray(input) ? input : [input])
      .map((value) => cleanText(value || "", length).trim())
      .filter(Boolean);
  }
  const sources = values(options.source, 200);
  const excludedSources = values(options.excludeSource, 200);
  const results = values(options.result, 40);
  if (!results.length) results.push(...values(options.status, 40));
  const allowed = new Set(results.map((value) => value.toLowerCase()));
  const excluded = new Set(
    values(options.excludeResult, 40).map((value) => value.toLowerCase()),
  );
  if (allowed.has("all")) allowed.clear();
  function matchesSource(report, source) {
    if (source === "all") return true;
    if (source === "case-batch" || source === "case-single")
      return report.source === source;
    const lower = source.toLowerCase();
    return (
      report.sourceRequestId === source ||
      (report.sourceRequestName || "").toLowerCase().includes(lower) ||
      (report.source || "").toLowerCase().includes(lower)
    );
  }
  const itemOutcome = cleanText(options.itemOutcome || "", 40)
    .trim()
    .toLowerCase();
  const query = cleanText(options.query || "", 200)
    .trim()
    .toLowerCase();

  if (
    [...allowed, ...excluded].some((value) => !VALID_BATCH_STATUSES.has(value))
  )
    throw Error("结果筛选参数无效");
  if (itemOutcome && itemOutcome !== "all" && !VALID_OUTCOMES.has(itemOutcome))
    throw Error("用例结果筛选参数无效");

  const matched = state.reports.filter((report) => {
    const startedMs = Date.parse(report.startedAt || 0);
    if (fromMs !== null && (!Number.isFinite(startedMs) || startedMs < fromMs))
      return false;
    if (toMs !== null && (!Number.isFinite(startedMs) || startedMs > toMs))
      return false;
    if (sourceRequestId && report.sourceRequestId !== sourceRequestId)
      return false;
    if (excludedRequest && report.sourceRequestId === excludedRequest)
      return false;
    if (
      sources.length &&
      !sources.some((source) => matchesSource(report, source))
    )
      return false;
    if (excludedSources.some((source) => matchesSource(report, source)))
      return false;
    if (allowed.size && !allowed.has(report.status)) return false;
    if (excluded.has(report.status)) return false;
    if (itemOutcome && itemOutcome !== "all") {
      const outcomes = Array.isArray(report.outcomes)
        ? report.outcomes
        : (report.items || []).map((i) => i.outcome);
      if (!outcomes.includes(itemOutcome)) return false;
    }
    if (query) {
      const hay = [
        report.sourceRequestName,
        report.source,
        report.environmentName,
        ...(report.items || []).map((i) => i.caseName),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const offset =
    Number.isSafeInteger(options.offset) && options.offset >= 0
      ? options.offset
      : 0;
  const limit =
    Number.isSafeInteger(options.limit) && options.limit > 0
      ? Math.min(options.limit, 200)
      : 50;

  return {
    projectId,
    total: matched.length,
    offset,
    limit,
    reports: matched.slice(offset, offset + limit).map(summarizeReport),
  };
}

export async function getCaseBatchReport(root, projectId, batchId) {
  const id = cleanText(batchId, 200).trim();
  if (!id) throw Error("批次报告 ID 无效");
  const file = reportFile(root, projectId);
  const state = await readStoreUnlocked(file, projectId);
  const found = state.reports.find((entry) => entry.id === id);
  if (!found) {
    const err = Error("未找到对应的用例批次报告");
    err.status = 404;
    throw err;
  }
  return found;
}

export async function deleteCaseBatchReport(root, projectId, batchId) {
  const id = cleanText(batchId, 200).trim();
  if (!id) throw Error("批次报告 ID 无效");
  const file = reportFile(root, projectId);
  await mkdir(path.dirname(file), { recursive: true });
  const release = await acquireFileLock(file + ".lock");
  try {
    const state = await readStoreUnlocked(file, projectId);
    const reports = state.reports.filter((entry) => entry.id !== id);
    if (reports.length === state.reports.length) return false;
    await writeStoreUnlocked(root, file, { projectId, reports });
    return true;
  } finally {
    await release();
  }
}
