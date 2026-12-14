import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { check, conform } from "everystate";
import { createHostShutdown } from "../src/host-shutdown.mjs";

const read = (ext) =>
  readFileSync(
    new URL("./models/HostShutdown." + ext, import.meta.url),
    "utf8",
  );
const model = {
  root: "HostShutdown",
  modules: { HostShutdown: read("tla") },
  config: read("cfg"),
};

test("shutdown model checks every reachable state", () => {
  const { result } = check(model);
  assert.equal(result.status, "ok", JSON.stringify(result));
  assert.ok(result.distinct > 1);
});

test("host close traces conform across readiness, persistence and report failures", async () => {
  for (const readyFirst of [true, false]) {
    for (const outcome of [
      "saved",
      "unknown",
      "close-error",
      "startup-error",
    ]) {
      for (const reportFails of [true, false]) {
        const startup = Promise.withResolvers(),
          drain = Promise.withResolvers();
        // A rejected startup can be observed before the host receives a signal.
        startup.promise.catch(() => {});
        let drains = 0,
          reports = 0;
        const trace = [{ state: { requested: false, drains, code: -1 } }];
        const close = createHostShutdown(startup.promise, () => {
          reports++;
          if (reportFails) throw Error("report failed");
        });
        function ready() {
          if (outcome === "startup-error") {
            startup.reject(Error("startup failed"));
            trace.push({
              action: "StartupFailure",
              state: { service: "failed" },
            });
          } else {
            startup.resolve({
              close() {
                trace.push({
                  action: "BeginDrain",
                  state: { drains: ++drains },
                });
                return drain.promise;
              },
            });
            trace.push({ action: "Ready", state: { service: "ready" } });
          }
        }
        if (readyFirst) ready();
        const pending = close();
        trace.push({ action: "Request", state: { requested: true } });
        if (!readyFirst) ready();
        assert.equal(close(), pending);
        trace.push({ action: "Again", state: { drains } });
        await nextTurn();
        if (outcome !== "startup-error") {
          if (outcome === "close-error") drain.reject(Error("close failed"));
          else drain.resolve({ allRecordsSaved: outcome === "saved" });
          trace.push({
            action: "Finish",
            params: [outcome === "saved" ? "saved" : "unknown"],
            state: { drains },
          });
        }
        trace.push({
          action: reportFails ? "ReportFailure" : "Report",
          state: { code: await pending, drains },
        });
        assert.equal(close(), pending);
        assert.equal(reports, 1);
        const result = conform({ ...model, trace });
        assert.equal(
          result.status,
          "conforms",
          JSON.stringify({ readyFirst, outcome, reportFails, result }),
        );
      }
    }
  }
});
