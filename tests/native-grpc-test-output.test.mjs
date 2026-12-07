import assert from "node:assert/strict";
import test from "node:test";
import { filterNativeTestOutput } from "../desktop/native-test-output.mjs";

test("gRPC assertion failures omit arbitrary fixture content and retain other case diagnostics", () => {
  const filter = filterNativeTestOutput();
  const line = "✗ protocols.test.tsx › gRPC calls and streams (2.3s)";
  const secret = "fixture-only-header-token";
  const output = [
    line,
    "    failed matcher: " + secret,
    '    on screen: ["http://127.0.0.1:9999/session", "fixture payload"]',
    "✗ protocols.test.tsx › TCP feedback (1.2s)",
    "    unexpected close",
    "error 2 tests: 0 passed, 2 failed (4s)",
  ]
    .map(filter)
    .filter((item) => item !== undefined)
    .join("\n");
  assert.ok(output.includes(line) && output.includes("unexpected close"));
  assert.ok(output.includes("2 failed"));
  assert.equal(
    /fixture-only-header-token|127\.0\.0\.1|fixture payload/.test(output),
    false,
  );
});
