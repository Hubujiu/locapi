import test from "node:test";
import assert from "node:assert/strict";
import { selection, proven, windowRun } from "../scripts/ci/plan.mjs";
import { classify } from "../scripts/ci/diagnose.mjs";
test("CI limits selection to homogeneous non-production edits", () => {
  for (const files of [
    [],
    ["docs/x.md", "src/server.mjs"],
    ["tests/helper.mjs"],
    ["tests/enterprise-database.test.mjs"],
    [".github/workflows/ci.yml"],
    ["desktop/native-ui/app.tsx"],
  ])
    assert.equal(selection(files), "full");
  assert.equal(selection(["docs/x.md", "README.md"]), "docs");
  assert.equal(selection(["tests/a.test.mjs"]), "core");
  assert.equal(selection(["tests/native_window_input.py"]), "journeys");
});
test("window-only checks use a current matching base artifact or build locally", () => {
  const run = {
    head_repository: { full_name: "repo" },
    head_sha: "base",
    id: 42,
    conclusion: "success",
    event: "push",
  };
  const asset = {
    name: "LocalAPI-Linux-portable",
    expires_at: "2099-01-01",
    expired: false,
  };
  const lookup = (extra = {}, meta = {}) =>
    windowRun("base", "repo", () => ({
      workflow_runs: [{ ...run, ...extra }],
      artifacts: [{ ...asset, ...meta }],
    }));
  assert.equal(lookup(), "42");
  assert.equal(lookup({ head_sha: "other" }), "");
  assert.equal(lookup({}, { expired: true }), "");
  assert.equal(lookup({}, { name: "another" }), "");
});
test("reuse requires a complete same-tree same-repository PR", () => {
  const run = {
    head_repository: { full_name: "repo" },
    head_sha: "head",
    event: "pull_request",
    conclusion: "success",
  };
  const jobs = [
    "required",
    "source-format tree",
    "database-integration",
    "quickjs-reproducible",
    ...["macos-latest", "windows-latest", "ubuntu-24.04"].flatMap((o) => [
      "desktop (" + o + ")",
      "downloaded portable (" + o + ")",
      ...Array.from(
        { length: 12 },
        (_, i) =>
          "core (" +
          o.replace("24.04", "latest") +
          ", shard " +
          (i + 1) +
          "/12)",
      ),
    ]),
  ].map((name) => ({ name, conclusion: "success" }));
  assert.ok(proven(run, jobs, "repo", "head", "tree"));
  for (const args of [
    [jobs, "other", "head", "tree"],
    [jobs, "repo", "head", "old"],
    [jobs, "repo", "other", "tree"],
    [jobs.slice(0, -1), "repo", "head", "tree"],
  ])
    assert.ok(!proven(run, ...args));
});
test("only an isolated, measured low-CPU script timeout permits replay", () => {
  const report = (cpu) =>
    "not ok 1 - example\n脚本执行超时\nWORKER_REJECTION_METADATA " +
    JSON.stringify({
      scriptStage: "script",
      scriptDiagnostics: { activityBudgetMs: 250 },
      activityCPUTimeUs: { userScriptUs: cpu },
      activityMetrics: { userScriptMs: 245 },
      hostLifecycle: { exitCode: 0, terminalKind: "error" },
    }) +
    "\n# fail 1\n# cancelled 0\n";
  assert.equal(classify(report(81000)), "scheduler delay");
  for (const log of [
    report(200000),
    report(undefined),
    report(10) + "not ok 2 - other",
    report(10).replace("脚本执行超时", "ERR_ASSERTION"),
    report(10).replace("cancelled 0", "cancelled 1"),
  ])
    assert.notEqual(classify(log), "scheduler delay");
});
