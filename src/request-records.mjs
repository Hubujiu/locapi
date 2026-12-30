import { createHash, randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import {
  mkdir,
  lstat,
  readFile,
  rename,
  rm,
  open,
  writeFile,
  readdir,
} from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { setImmediate as yieldTurn } from "node:timers/promises";
import { acquireFileLock } from "./file-lock.mjs";

const snapshots = new WeakMap();
const segmentedHistoryRows = 16;
const digest = (text) => createHash("sha256").update(text).digest("hex");
const pattern = /^[0-9a-f]{64}$/;
const folder = (directory) =>
  path.join(directory, "history", "request-records");
const filename = (directory, key) =>
  path.join(folder(directory), key + ".json");
async function checkDirectory(directory, create = false) {
  for (const dir of [path.join(directory, "history"), folder(directory)]) {
    if (create) await mkdir(dir, { recursive: true });
    if (!(await lstat(dir)).isDirectory()) throw Error("请求历史路径无效");
  }
}
async function stamp(file) {
  const info = await lstat(file, { bigint: true });
  if (!info.isFile()) throw Error("请求历史记录必须是普通文件");
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":");
}

export async function verifyRequestRecords(directory, files, target) {
  const snapshot = snapshots.get(files);
  if (!snapshot) return true;
  try {
    await checkDirectory(directory);
    for (const [key, value] of snapshot.stamps)
      if ((await stamp(filename(directory, key))) !== value) return false;
    if (target)
      snapshots.set(target, { keys: snapshot.keys, stamps: snapshot.stamps });
    return true;
  } catch {
    return false;
  }
}

export function recentSummary(row) {
  const request = row?.request || row?.response?.request;
  return {
    id: row?.id,
    name: row?.name,
    createdAt: row?.createdAt,
    method: row?.method ?? request?.method,
    url: row?.url ?? request?.url,
    requestId: row?.requestId ?? row?.sourceRequestId ?? request?.id,
    response: { status: row?.response?.status },
  };
}

const startupTrace = channel("locapi.startup");
const pendingSummaries = new Map();
export function waitForHistorySummary(directory) {
  return (
    pendingSummaries.get(path.resolve(directory))?.done ?? Promise.resolve()
  );
}

async function publishSummaries(cache, signature, rows) {
  const text = JSON.stringify({
    signature,
    rows,
    check: digest(JSON.stringify(rows)),
  });
  if (Buffer.byteLength(text) > 1048576) return;
  const tmp = cache + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, text, { flag: "wx", mode: 0o600 });
    await rename(tmp, cache);
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
}

function scheduleSummaries(directory, records, signature, cache, firstFrame) {
  const key = path.resolve(directory);
  const previous = pendingSummaries.get(key);
  if (previous?.signature === signature) return;
  previous?.resume?.();
  const stamps = new Map();
  // Short lists can finish while the project mounts. Avoid competing with
  // native layout for longer scans. Opening Recent always takes priority.
  const gate =
    firstFrame && records.length >= segmentedHistoryRows
      ? Promise.withResolvers()
      : null;
  const job = { signature, resume: gate?.resolve };
  // Keep one record at a time. The reader never waits on the publication
  // lock: a user opening Recent may join it while already holding that lock.
  job.rows = (async () => {
    const rows = [];
    await yieldTurn();
    if (gate) {
      // A hidden, closed or older renderer might never signal its first frame.
      const fallback = setTimeout(gate.resolve, 1500);
      fallback.unref();
      try {
        await Promise.race([firstFrame, gate.promise]);
      } finally {
        clearTimeout(fallback);
      }
      if (pendingSummaries.get(key) !== job) return;
    }
    if (startupTrace.hasSubscribers)
      startupTrace.publish({ phase: "history-start", at: Date.now() });
    await checkDirectory(directory);
    for (const hash of records) {
      if (pendingSummaries.get(key) !== job) return;
      const file = filename(directory, hash);
      stamps.set(hash, await stamp(file));
      const bytes = await readFile(file);
      if (digest(bytes) !== hash) throw Error("请求历史记录内容已损坏");
      const row = recentSummary(JSON.parse(bytes.toString("utf8")));
      if (typeof row.id !== "string") return;
      rows.push(row);
      await yieldTurn();
    }
    return rows;
  })();
  job.done = job.rows
    .then(async (rows) => {
      if (!rows || pendingSummaries.get(key) !== job) return;
      const release = await acquireFileLock(key + ".json.lock");
      try {
        if (pendingSummaries.get(key) !== job) return;
        try {
          await lstat(path.join(directory, ".transaction.json"));
          return;
        } catch (e) {
          if (e.code !== "ENOENT") return;
        }
        const current = JSON.parse(
          await readFile(
            path.join(directory, "history", "requests.json"),
            "utf8",
          ),
        );
        if (
          current.format !== "request-records-v1" ||
          current.summaries ||
          !isDeepStrictEqual(current.records, records)
        )
          return;
        await checkDirectory(directory);
        for (const [hash, initial] of stamps)
          if ((await stamp(filename(directory, hash))) !== initial) return;
        await publishSummaries(cache, signature, rows);
        if (startupTrace.hasSubscribers)
          startupTrace.publish({ phase: "history-ready", at: Date.now() });
      } finally {
        await release();
      }
    })
    .catch(() => {
      /* A failed projection never prevents a canonical read. */
    })
    .finally(() => {
      if (pendingSummaries.get(key) === job) pendingSummaries.delete(key);
    });
  pendingSummaries.set(key, job);
}

export async function readRequestRecords(
  directory,
  manifest,
  files,
  summariesOnly = false,
  startup,
) {
  if (Array.isArray(manifest)) return manifest;
  if (
    manifest?.format !== "request-records-v1" ||
    !Array.isArray(manifest.records) ||
    !manifest.records.every(
      (key) => typeof key === "string" && pattern.test(key),
    )
  )
    throw Error("请求历史索引无效");
  if (
    summariesOnly &&
    Array.isArray(manifest.summaries) &&
    manifest.summaries.length === manifest.records.length &&
    manifest.summaries.every((row) => typeof row?.id === "string")
  ) {
    return manifest.summaries.map((row, i) => ({
      ...recentSummary(row),
      _recordKey: manifest.records[i],
    }));
  }
  await checkDirectory(directory);
  // Legacy segmented projects lack inline summaries. This disposable projection
  // is never consulted by authoritative reads, recovery or detail validation.
  const cache = path.join(folder(directory), ".legacy-summary");
  const signature = summariesOnly
    ? digest(JSON.stringify(manifest.records))
    : null;
  if (signature) {
    try {
      const info = await lstat(cache);
      if (info.isFile() && info.size <= 1048576) {
        const entry = JSON.parse(await readFile(cache, "utf8"));
        if (
          entry.signature === signature &&
          Array.isArray(entry.rows) &&
          entry.rows.length === manifest.records.length &&
          entry.rows.every((row) => typeof row?.id === "string") &&
          entry.check === digest(JSON.stringify(entry.rows))
        ) {
          return entry.rows.map((row, i) => ({
            ...recentSummary(row),
            _recordKey: manifest.records[i],
          }));
        }
      }
    } catch {
      /* Missing or stale derived file. */
    }
  }
  if (signature && manifest.records.length) {
    if (startup) {
      startup.buildHistory = () =>
        scheduleSummaries(
          directory,
          manifest.records,
          signature,
          cache,
          startup.firstWorkspaceFrame,
        );
      return [];
    }
    const job = pendingSummaries.get(path.resolve(directory));
    if (job?.signature === signature) {
      job.resume?.();
      const projected = await job.rows.catch(() => undefined);
      if (projected)
        return projected.map((row, i) => ({
          ...row,
          _recordKey: manifest.records[i],
        }));
    }
  }
  const stamps = new Map(),
    rows = [];
  for (const key of manifest.records) {
    const file = filename(directory, key);
    stamps.set(key, await stamp(file));
    const text = await readFile(file, "utf8");
    if (digest(text) !== key) throw Error("请求历史记录内容已损坏");
    rows.push(JSON.parse(text));
  }
  if (
    signature &&
    rows.length &&
    rows.every((row) => typeof row?.id === "string")
  ) {
    await publishSummaries(cache, signature, rows.map(recentSummary)).catch(
      () => {},
    );
  }
  if (files) snapshots.set(files, { stamps, keys: manifest.records });
  return rows;
}

export function normalizedHistory(files) {
  return snapshots.get(files)?.normalized;
}

// Keep the JSON representation and digest identical to JSON.stringify, but
// round-trip only metadata. Large immutable strings can be shared safely.
async function streamRecord(directory, row, known) {
  const marker = randomUUID() + ":";
  const strings = [];
  const template = JSON.stringify(row, (_, value) =>
    typeof value === "string" && value.length >= 65536
      ? marker + strings.push(value)
      : value,
  );
  const tokens = new Map(strings.map((text, i) => [marker + (i + 1), text]));
  const normalized = JSON.parse(template, (_, value) =>
    typeof value === "string" ? (tokens.get(value) ?? value) : value,
  );
  function* parts() {
    let offset = 0;
    for (const [token, text] of tokens) {
      const quoted = JSON.stringify(token);
      const start = template.indexOf(quoted, offset);
      if (start < 0) throw Error("请求历史编码失败");
      yield template.slice(offset, start + 1);
      for (let i = 0; i < text.length; ) {
        let end = Math.min(text.length, i + 262144);
        // Keep paired surrogates together, including at a chunk boundary.
        if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800)
          end--;
        yield JSON.stringify(text.slice(i, end)).slice(1, -1);
        i = end;
      }
      offset = start + quoted.length - 1;
    }
    yield template.slice(offset);
  }
  const tmp = path.join(folder(directory), randomUUID() + ".tmp");
  const hash = createHash("sha256");
  const handle = await open(tmp, "wx", 0o600);
  try {
    try {
      for (const part of parts()) {
        const chunk = Buffer.from(part);
        hash.update(chunk);
        await handle.writeFile(chunk);
      }
    } finally {
      await handle.close();
    }
    const key = hash.digest("hex");
    if (!known(key)) await rename(tmp, filename(directory, key));
    return { key, normalized };
  } finally {
    await rm(tmp, { force: true });
  }
}

// Publish immutable records before the transaction. Up to the journal rename,
// the previous manifest remains authoritative. Never prune while recovery is pending.
export async function stageRequestRecords(directory, project, files, previous) {
  const rows = project.history;
  if (!Array.isArray(rows)) {
    if (rows != null) throw Error("请求历史格式无效");
    return project;
  }
  const prior = snapshots.get(files);
  if (
    !rows.length ||
    (!prior &&
      rows.length < segmentedHistoryRows &&
      !rows.some(
        (row) =>
          row?.response?.body?.length >= 1024 * 1024 ||
          row?.request?.body?.length >= 1024 * 1024,
      ) &&
      Buffer.byteLength(JSON.stringify(rows)) < 1024 * 1024)
  ) {
    snapshots.delete(files);
    return project;
  }
  await checkDirectory(directory, true);
  const keys = [],
    stamps = new Map(),
    normalized = [];
  const old = new Map(previous?.map((row, i) => [row?.id, i]));
  for (const row of rows) {
    const i = old.get(row?.id);
    let key = prior?.keys[i];
    if (key && isDeepStrictEqual(row, previous[i])) {
      stamps.set(key, prior.stamps.get(key));
      normalized.push(previous[i]);
    } else if (
      row?.response?.body?.length >= 262144 ||
      row?.request?.body?.length >= 262144 ||
      row?.response?.rawBodyBase64?.length >= 262144
    ) {
      const saved = await streamRecord(
        directory,
        row,
        (hash) => stamps.has(hash) || prior?.stamps.has(hash),
      );
      key = saved.key;
      stamps.set(key, await stamp(filename(directory, key)));
      normalized.push(saved.normalized);
    } else {
      const text = JSON.stringify(row ?? null);
      key = digest(text);
      const file = filename(directory, key);
      if (!stamps.has(key) && !prior?.stamps.has(key)) {
        const tmp = file + "." + randomUUID() + ".tmp";
        try {
          await writeFile(tmp, text, { flag: "wx", mode: 0o600 });
          await rename(tmp, file);
        } finally {
          await rm(tmp, { force: true });
        }
      }
      stamps.set(key, await stamp(file));
      normalized.push(JSON.parse(text));
    }
    keys.push(key);
  }
  if (files) snapshots.set(files, { keys, stamps, normalized });
  return {
    ...project,
    history: {
      format: "request-records-v1",
      records: keys,
      summaries: normalized.map(recentSummary),
    },
  };
}

export async function pruneRequestRecords(directory, manifest) {
  try {
    await checkDirectory(directory);
    const key = path.resolve(directory);
    pendingSummaries.get(key)?.resume?.();
    pendingSummaries.delete(key);
    const keep = new Set(manifest?.records ?? []);
    await rm(path.join(folder(directory), ".legacy-summary"), {
      force: true,
    }).catch(() => {});
    for (const name of await readdir(folder(directory))) {
      if (/^[0-9a-f]{64}\.json$/.test(name) && !keep.has(name.slice(0, 64)))
        await rm(path.join(folder(directory), name), { force: true });
    }
  } catch {
    /* Cleanup can be retried on the next successful commit. */
  }
}
