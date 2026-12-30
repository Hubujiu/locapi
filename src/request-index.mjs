import { createHash, randomUUID } from "node:crypto";
import { stat, readFile, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";

import { setImmediate as yieldTurn } from "node:timers/promises";

const pending = new Map();
export function waitForRequestIndex(directory) {
  return pending.get(path.resolve(directory)) ?? Promise.resolve();
}

const hash = (value) => createHash("sha256").update(value).digest("hex");
const limit = 16 * 1024 * 1024;
// Only self-contained summaries may stand in for the original bytes. Never
// duplicate request payloads, scripts, credentials, or parameter values.
const fields = new Set([
  "id",
  "name",
  "folder",
  "method",
  "url",
  "bodyType",
  "timeout",
  "description",
  "httpVersion",
  "scriptDialect",
  "cookieEncoding",
]);
function simple(row) {
  if (typeof row.url !== "string" || /[?#@]/.test(row.url)) return false;
  return Object.entries(row).every(([key, value]) => {
    if (fields.has(key))
      return typeof value === "string" || typeof value === "number";
    if (key === "auth")
      return value?.type === "none" && Object.keys(value).length === 1;
    return (
      typeof value === "boolean" ||
      value === "" ||
      value === null ||
      (typeof value === "object" && !Object.keys(value).length)
    );
  });
}
function stamp(info) {
  return [info.size, info.mtimeMs, info.ctimeMs, info.ino, info.dev].join("/");
}
export async function openRequestIndex(root, directory) {
  const file = path.join(
    root,
    ".request-index-" + hash(path.resolve(directory)),
  );
  let previous = new Map();
  try {
    if ((await stat(file)).size <= limit) {
      const data = await readFile(file, "utf8");
      const payload = data.slice(64);
      if (hash(payload) === data.slice(0, 64))
        previous = new Map(JSON.parse(payload));
    }
  } catch {
    /* Missing or unreadable indexes are cache misses. */
  }
  const next = new Map();
  let changed = false;
  return {
    has: (id) => previous.has(id),
    schedule(entries, texts) {
      if (next.size === previous.size && next.size === entries.length) return;
      const key = path.resolve(directory);
      const prior = pending.get(key);
      const job = (async () => {
        await prior;
        // Use only immutable text and the stamp observed before the read.
        // Never retain a mutable project or take its lock in a background job.
        for (let i = 0; i < entries.length; i++) {
          if (i % 128 === 0) await yieldTurn();
          const entry = entries[i];
          if (
            entry.key === "requests" &&
            !next.has(entry.id) &&
            entry.info?.size <= 2048
          )
            this.add(entry.id, entry.info, texts[i], JSON.parse(texts[i]));
        }
        await this.publish();
      })()
        .catch(() => {})
        .finally(() => {
          if (pending.get(key) === job) pending.delete(key);
        });
      pending.set(key, job);
    },
    lookup(id, info) {
      if (!info?.isFile() || Date.now() - info.mtimeMs <= 50) return;
      const old = previous.get(id);
      if (
        !Array.isArray(old) ||
        old[0] !== stamp(info) ||
        typeof old[1] !== "string"
      )
        return;
      next.set(id, old);
      return old[1];
    },
    add(id, info, text, row) {
      if (next.has(id) || !info?.isFile() || info.size > 2048 || !simple(row))
        return;
      // Reject shadowed keys and other noncanonical encodings.
      if (
        text !== JSON.stringify(row) &&
        text !== JSON.stringify(row, null, 2) + "\n"
      )
        return;
      next.set(id, [stamp(info), text]);
      changed = true;
    },
    async publish() {
      if (!changed && next.size === previous.size) return;
      const tmp = file + "." + randomUUID();
      try {
        const batches = [];
        let batch = [];
        for (const pair of next) {
          batch.push(JSON.stringify(pair));
          if (batch.length === 128) {
            batches.push(batch.join(","));
            batch = [];
            await yieldTurn();
          }
        }
        if (batch.length) batches.push(batch.join(","));
        const payload = "[" + batches.join(",") + "]";
        if (Buffer.byteLength(payload) + 64 > limit) return;
        await writeFile(tmp, hash(payload) + payload, {
          flag: "wx",
          mode: 0o600,
        });
        await rename(tmp, file);
      } catch {
        await rm(tmp, { force: true }).catch(() => {});
      }
    },
  };
}

// A disposable projection for large, otherwise simple requests. The canonical
// request file remains portable and is always read for edits and exports.
export async function openBodyIndex(root, directory) {
  const file = path.join(root, ".body-index-" + hash(path.resolve(directory)));
  let cache,
    rows = new Map();
  try {
    if ((await stat(file)).size <= limit) {
      const data = await readFile(file, "utf8");
      if (hash(data.slice(64)) === data.slice(0, 64)) {
        cache = JSON.parse(data.slice(64));
        rows = new Map(cache.entries);
      }
    }
  } catch {
    cache = undefined;
  }
  const deferred = new Map();
  return {
    has: (id) => rows.has(id),
    lookup(id, info) {
      const item = rows.get(id);
      if (
        !item ||
        !info?.isFile() ||
        Date.now() - info.mtimeMs < 50 ||
        item.stamp !== stamp(info) ||
        item.row?.id !== id
      )
        return;
      deferred.set(id, item);
      return JSON.stringify(item.row);
    },
    async finish(project, entries, texts, fingerprint, startupFiles) {
      if (deferred.size) {
        if (
          cache.projection !== fingerprint(project) ||
          deferred.size !== rows.size
        )
          return false;
        project._diskFingerprint = cache.original;
        return true;
      }
      const large = new Map();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.key !== "requests" || !e.info?.isFile() || e.info.size < 65536)
          continue;
        const { body, ...fields } = project.requests[e.index];
        if (
          typeof body !== "string" ||
          body.length < 65536 ||
          fields.deletedAt ||
          fields.graphqlEditorVersion ||
          !simple(fields) ||
          JSON.stringify(fields).length > 4096
        )
          continue;
        large.set(e.id, {
          stamp: stamp(e.info),
          row: { ...fields, _bodyFile: hash(texts[i]) },
        });
      }
      if (!large.size) return true;
      const projected = {
        ...project,
        requests: project.requests.map((row) => large.get(row.id)?.row ?? row),
      };
      // A new desktop session only needs the projection. Drop the large
      // source texts before scheduling the history scan and caching the view.
      if (startupFiles) {
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (e.key !== "requests" || !large.has(e.id)) continue;
          const item = large.get(e.id);
          deferred.set(e.id, item);
          texts[i] = JSON.stringify(item.row);
          startupFiles.set(e.file, texts[i]);
        }
        project.requests = projected.requests;
      }
      const payload = JSON.stringify({
        original: project._diskFingerprint,
        projection: fingerprint(projected),
        entries: [...large],
      });
      if (Buffer.byteLength(payload) + 64 <= limit) {
        const tmp = file + "." + randomUUID();
        try {
          await writeFile(tmp, hash(payload) + payload, {
            flag: "wx",
            mode: 0o600,
          });
          await rename(tmp, file);
        } catch {
          await rm(tmp, { force: true }).catch(() => {});
        }
      }
      return true;
    },
    partial: () => deferred.size > 0,
  };
}
