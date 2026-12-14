// One-shot transport for authorised Oracle reads. Each invocation owns one child and never replays.
import { fork } from "node:child_process";
import { compileOracleRead } from "./oracle-read-contract.mjs";
import { ORACLE_READ_BUDGET } from "./oracle-read-process-policy.mjs";
import { createIsolatedProcessRunner } from "./isolated-process.mjs";

const ORACLE_STAGES = new Set([
  "connect",
  "transaction",
  "select",
  "metadata",
  "fetch",
  "cursor-close",
  "rollback",
  "disconnect",
]);

const runOracle = createIsolatedProcessRunner({
  fork,
  entryUrl: new URL("./oracle-read-process-entry.mjs", import.meta.url),
  budget: ORACLE_READ_BUDGET,
  prefix: "ORACLE_READ",
  label: "Oracle read",
  parseFailureDetail(message) {
    if (!ORACLE_STAGES.has(message.stage)) return undefined;
    const detail = { stage: message.stage };
    if (/^(ORA|NJS|DPI)-[0-9]{3,5}$/.test(message.driverCode))
      detail.driverCode = message.driverCode;
    return detail;
  },
});

export function queryOracleRead(input, { signal } = {}) {
  return runOracle(
    () => {
      compileOracleRead(input);
      return structuredClone(input);
    },
    { signal },
  );
}
