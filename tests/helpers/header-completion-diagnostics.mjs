import { AssertionError } from "node:assert";
import { workerFailureMetadata } from "./worker-rejection-diagnostics.mjs";

// Test-only fixed-case, bounded whitelist. Never emit task source or errors.
export async function diagnoseHeaderCompletion(caseIndex, assertion, emit) {
  let observed = false;
  let rejection;
  try {
    await assertion((error) => {
      observed = true;
      rejection = error;
      throw error;
    });
  } catch (failure) {
    if (failure instanceof AssertionError && [0, 1, 2].includes(caseIndex)) {
      if (observed) {
        // Node reporters may inspect both the assertion message and its actual value.
        failure.message =
          "Header completion did not match the expected rejection";
        failure.actual = undefined;
        Error.captureStackTrace(failure);
      }
      const line =
        "HEADER_COMPLETION_DIAGNOSTIC " +
        JSON.stringify({
          version: 1,
          caseIndex,
          worker: workerFailureMetadata(rejection),
        });
      if (Buffer.byteLength(line) <= 2304) {
        try {
          emit(line);
        } catch {
          /* Diagnostics cannot replace the failure. */
        }
      }
    }
    throw failure;
  }
}
