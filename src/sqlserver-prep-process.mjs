// Internal supervisor; host-gated preview is the only public provider wrapper.
// Each invocation owns one child and never replays.
import { fork } from "node:child_process";
import { compileSQLServerRead } from "./sqlserver-read-contract.mjs";
import {
  snapshotSQLServerInput,
  sqlServerConnectionContract,
} from "./sqlserver-driver-contract.mjs";
import { SQLSERVER_PREP_BUDGET } from "./sqlserver-prep-process-policy.mjs";
import { createIsolatedProcessRunner } from "./isolated-process.mjs";

const runSQLServer = createIsolatedProcessRunner({
  fork,
  entryUrl: new URL("./sqlserver-prep-process-entry.mjs", import.meta.url),
  budget: SQLSERVER_PREP_BUDGET,
  prefix: "SQLSERVER_PREP",
  label: "SQL Server preparation",
});

export function runSQLServerPreparationProcess(
  input,
  { signal, exactOutput = false } = {},
) {
  if (typeof exactOutput !== "boolean") {
    throw Object.assign(
      Error(
        "SQL Server preparation failed: SQLSERVER_PREP_INVALID_MODE; no result published",
      ),
      {
        code: "SQLSERVER_PREP_INVALID_MODE",
        reason: "SQLSERVER_PREP_INVALID_MODE",
      },
    );
  }
  return runSQLServer(
    async () => {
      const snapped = snapshotSQLServerInput(input);
      const config = sqlServerConnectionContract(snapped.connection);
      const plan = await compileSQLServerRead(snapped.sql, snapped.parameters);
      plan.exactOutput = exactOutput;
      return { config, plan };
    },
    { signal },
  );
}
