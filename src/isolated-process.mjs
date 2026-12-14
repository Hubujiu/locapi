// Shared one-shot IPC child supervisor for isolated database readers.
// Each invocation owns one child process and never replays.
import { performance } from "node:perf_hooks";

export function createIsolatedProcessRunner({
  fork,
  entryUrl,
  budget,
  prefix,
  label,
  parseFailureDetail,
}) {
  const owners = new Set();
  const makeError = (code, reason = code) =>
    Object.assign(Error(`${label} failed: ${code}; no result published`), {
      code,
      reason,
    });
  const checkAborted = (signal) => {
    if (signal?.aborted) throw makeError(`${prefix}_CANCELLED`);
  };

  return async function runIsolated(preparePayload, { signal } = {}) {
    checkAborted(signal);
    if (
      owners.size >= budget.capacity ||
      [...owners].some((o) => o.quarantined)
    )
      throw makeError(`${prefix}_BUSY`);
    const owner = { quarantined: false };
    owners.add(owner);
    const started = performance.now();
    let transferred = false;
    try {
      const payload = await preparePayload(makeError);
      checkAborted(signal);
      const remaining = budget.total - (performance.now() - started);
      if (remaining <= 0) throw makeError(`${prefix}_TIMEOUT`);
      const promise = new Promise((resolve, reject) => {
        let child,
          candidate,
          closed = false,
          settled = false,
          closing = false,
          cause,
          detail,
          killRequested = false,
          closeTimer,
          killTimer,
          totalTimer;
        const settle = (err, result) => {
          if (settled) return;
          settled = true;
          clearTimeout(totalTimer);
          clearTimeout(closeTimer);
          clearTimeout(killTimer);
          signal?.removeEventListener("abort", cancel);
          if (err) reject(err);
          else resolve(result);
        };
        const unconfirmed = () => {
          owner.quarantined = true;
          settle(
            makeError(
              `${prefix}_CLEANUP_UNCONFIRMED`,
              cause || `${prefix}_CLEANUP_TIMEOUT`,
            ),
          );
        };
        const kill = () => {
          if (closed || killRequested) return;
          killRequested = true;
          candidate = undefined;
          killTimer = setTimeout(unconfirmed, budget.killReceipt);
          try {
            child.kill("SIGKILL");
          } catch {
            /* Await OS receipt or quarantine. */
          }
        };
        const beginClose = () => {
          if (closed || closing) return;
          closing = true;
          closeTimer = setTimeout(kill, budget.cleanup);
        };
        const stop = (code) => {
          if (closed || settled) return;
          cause ??= code;
          candidate = undefined;
          beginClose();
          try {
            if (child.connected) child.send({ kind: "cancel" }, () => {});
          } catch {
            kill();
          }
        };
        const cancel = () => stop(`${prefix}_CANCELLED`);
        try {
          child = fork(entryUrl, {
            execArgv: ["--max-old-space-size=160"],
            env: {
              ...(process.platform === "win32" && process.env.SystemRoot
                ? { SystemRoot: process.env.SystemRoot }
                : {}),
              ...(process.versions.electron
                ? { ELECTRON_RUN_AS_NODE: "1" }
                : {}),
            },
            serialization: "advanced",
            stdio: ["ignore", "ignore", "ignore", "ipc"],
            windowsHide: true,
          });
        } catch {
          settle(makeError(`${prefix}_SPAWN_FAILED`));
          return;
        }
        transferred = true;
        totalTimer = setTimeout(() => stop(`${prefix}_TIMEOUT`), remaining);
        child.on("error", () => stop(`${prefix}_PROCESS_FAILED`));
        child.on("message", (message) => {
          if (settled || closed || killRequested) return;
          if (message?.kind === "closing") {
            beginClose();
            return;
          }
          if (message?.kind === "failure") {
            if (parseFailureDetail) detail = parseFailureDetail(message);
            stop(`${prefix}_EXECUTION_FAILED`);
            return;
          }
          if (message?.kind !== "result" || !closing || candidate || cause) {
            stop(`${prefix}_PROTOCOL_FAILED`);
            return;
          }
          try {
            const result = message.result;
            if (
              !result ||
              !Array.isArray(result.columns) ||
              !Array.isArray(result.rows) ||
              result.rows.length > 1000 ||
              result.truncated !== false ||
              result.limit !== 1000 ||
              Buffer.byteLength(JSON.stringify(result)) > 1024 * 1024
            )
              throw Error();
            candidate = result;
          } catch {
            stop(`${prefix}_PROTOCOL_FAILED`);
          }
        });
        child.once("close", (code, exitSignal) => {
          closed = true;
          owners.delete(owner);
          if (settled) return;
          if (killRequested || exitSignal) {
            settle(
              makeError(
                `${prefix}_FORCED_TERMINATION_CONFIRMED`,
                cause ||
                  (closing
                    ? `${prefix}_CLEANUP_TIMEOUT`
                    : `${prefix}_PROCESS_TERMINATED`),
              ),
            );
            return;
          }
          if (signal?.aborted) cause = `${prefix}_CANCELLED`;
          if (cause || code !== 0 || !candidate) {
            settle(
              Object.assign(
                makeError(cause || `${prefix}_PROCESS_FAILED`),
                detail,
              ),
            );
            return;
          }
          settle(null, candidate);
        });
        signal?.addEventListener("abort", cancel, { once: true });
        if (signal?.aborted) cancel();
        else {
          try {
            child.send({ kind: "start", input: payload }, (err) => {
              if (err) stop(`${prefix}_IPC_FAILED`);
            });
          } catch {
            stop(`${prefix}_IPC_FAILED`);
          }
        }
      });
      return await promise;
    } finally {
      if (!transferred) owners.delete(owner);
    }
  };
}
