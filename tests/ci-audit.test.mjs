import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";

test("every validation job feeds the check required by the main ruleset", () => {
  const workflow = parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  const ruleset = JSON.parse(
    readFileSync(
      new URL("../.github/rulesets/main-protection.json", import.meta.url),
      "utf8",
    ),
  );
  const checks = ruleset.rules.find(
    (rule) => rule.type === "required_status_checks",
  );
  const { required, ...jobs } = workflow.jobs;
  assert.deepEqual(required.needs.toSorted(), Object.keys(jobs).sort());
  assert.deepEqual(
    checks.parameters.required_status_checks.map((check) => check.context),
    [required.name],
  );
  assert.equal(required.if, "always()");

  const gate = required.steps.find((step) => step.env?.VALIDATION_RESULTS);
  assert.deepEqual(
    gate.env.EXPECTED_JOBS.split(/\s+/).sort(),
    required.needs.toSorted(),
  );
  assert.equal(gate.env.VALIDATION_RESULTS, "${{ toJSON(needs) }}");
  assert.equal(gate.shell, "node {0}");
  const success = Object.fromEntries(
    required.needs.map((name) => [name, { result: "success" }]),
  );
  const run = (results) => {
    const child = spawnSync(process.execPath, ["-e", gate.run], {
      env: {
        ...process.env,
        GITHUB_STEP_SUMMARY: "",
        EXPECTED_JOBS: gate.env.EXPECTED_JOBS,
        VALIDATION_RESULTS: JSON.stringify(results),
      },
      encoding: "utf8",
    });
    assert.ifError(child.error);
    return child.status;
  };
  success.plan.outputs = { mode: "full" };
  success.journeys.result = "skipped";
  assert.equal(run(success), 0);
  for (const [mode, selected] of Object.entries({
    docs: [],
    core: ["core"],
    journeys: ["journeys"],
    reuse: Object.keys(jobs).filter((n) => /^(desktop|downloaded-)/.test(n)),
  })) {
    const result = Object.fromEntries(
      Object.keys(jobs).map((n) => [
        n,
        {
          result: ["plan", "source-format", ...selected].includes(n)
            ? "success"
            : "skipped",
        },
      ]),
    );
    result.plan.outputs = { mode };
    assert.equal(run(result), 0);
    assert.equal(run({ ...result, "source-format": { result: "failure" } }), 1);
  }
  assert.equal(run({ ...success, plan: { result: "success" } }), 1);
  const { core, ...missing } = success;
  for (const invalid of [
    {},
    missing,
    { ...missing, unexpected: core },
    ...["cancelled", "skipped", "failure"].map((result) => ({
      ...success,
      core: { result },
    })),
  ]) {
    assert.equal(run(invalid), 1);
  }
  const versions = [];
  for (const [name, job] of Object.entries(jobs)) {
    if (job.uses) {
      assert.equal(job.uses, "./.github/workflows/nsh-desktop.yml");
      continue;
    }
    const setup = job.steps.filter((step) =>
      step.uses?.startsWith("actions/setup-node@"),
    );
    if (job.steps.some((step) => /\b(?:npm|node)\s/.test(step.run ?? ""))) {
      assert.ok(setup.length, `Missing pinned Node runtime in ${name}`);
    }
    versions.push(...setup.map((step) => step.with["node-version"]));
  }
  assert.match(versions[0], /^\d+\.\d+\.\d+$/);
  assert.deepEqual([...new Set(versions)], [versions[0]]);
});

test("desktop dependency audits remain mandatory before building despite bounded network waits", () => {
  const jobs = parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ).jobs;
  const job = jobs.desktop;
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(pkg.scripts["audit:ci"], "node scripts/audit-dependencies.mjs");
  assert.equal(job["continue-on-error"], undefined);
  assert.equal(job["timeout-minutes"], 55);
  assert.equal(jobs["desktop-macos"]["timeout-minutes"], 55);
  assert.equal(jobs["desktop-windows"]["timeout-minutes"], 90);
  assert.equal(job.env.NPM_CONFIG_FETCH_TIMEOUT, "30000");
  assert.equal(job.env.NPM_CONFIG_FETCH_RETRIES, "1");
  const build = job.steps.findIndex(
    (s) => s.run === "node scripts/build-desktop.mjs",
  );
  for (const command of [
    "npm run audit:ci",
    "npm run audit:ci -- --prefix desktop",
  ]) {
    const at = job.steps.findIndex((s) => s.run === command);
    assert.ok(at >= 0 && at < build);
    assert.equal(job.steps[at]["continue-on-error"], undefined);
    assert.equal(job.steps[at].if, undefined);
  }
  assert.equal(job.env.NPM_CONFIG_AUDIT, undefined);
});

test("main ruleset requires a current Actions check and resolved PR discussions", () => {
  const policy = JSON.parse(
    readFileSync(
      new URL("../.github/rulesets/main-protection.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(policy.target, "branch");
  assert.equal(policy.enforcement, "active");
  assert.deepEqual(policy.bypass_actors, []);
  assert.deepEqual(policy.conditions.ref_name, {
    include: ["refs/heads/main"],
    exclude: [],
  });
  const rules = Object.fromEntries(
    policy.rules.map((rule) => [rule.type, rule.parameters ?? {}]),
  );
  assert.deepEqual(Object.keys(rules).sort(), [
    "deletion",
    "non_fast_forward",
    "pull_request",
    "required_status_checks",
  ]);
  assert.equal(rules.pull_request.required_review_thread_resolution, true);
  assert.equal(rules.pull_request.required_approving_review_count, 0);
  assert.deepEqual(rules.required_status_checks, {
    strict_required_status_checks_policy: true,
    required_status_checks: [{ context: "required", integration_id: 15368 }],
  });
});

test("database readiness uses fixture identities, TCP, and the MongoDB ping result", () => {
  const workflow = parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  const database = workflow.jobs["database-integration"];
  assert.equal(database["runs-on"], "ubuntu-22.04");
  const { postgres, mysql, mongodb } = database.services;
  const command = (service) =>
    /--health-cmd "([^"]+)"/.exec(service.options)?.[1];
  assert.equal(
    command(postgres),
    `pg_isready -U ${postgres.env.POSTGRES_USER} -d ${postgres.env.POSTGRES_DB}`,
  );
  assert.equal(
    command(mysql),
    `mysql --protocol=tcp -h 127.0.0.1 -u ${mysql.env.MYSQL_USER} -p${mysql.env.MYSQL_PASSWORD} ${mysql.env.MYSQL_DATABASE} -e 'SELECT 1'`,
  );
  const expression = /^mongosh --quiet --eval '([^']+)'$/.exec(
    command(mongodb),
  )?.[1];
  assert.ok(expression);
  for (const [ok, exit] of [
    [1, 0],
    [0, 1],
    [undefined, 1],
  ]) {
    const probe = spawnSync(process.execPath, [
      "-e",
      `
      const assert = require("node:assert/strict");
      const db = { runCommand(query) { assert.deepEqual(query, { ping: 1 }); return { ok: ${ok} }; } };
      const quit = (value) => process.exit(value);
      ${expression};
      process.exit(99);
    `,
    ]);
    assert.ifError(probe.error);
    assert.equal(probe.status, exit);
  }
  for (const run of [
    "uname -r",
    "node tests/remote-database.mjs",
    "node tests/mongodb-integration.mjs",
    "node tests/redis-integration.mjs",
    "node tests/mongodb-tls-integration.mjs",
    "node tests/database-real-tls-integration.mjs",
  ]) {
    const step = database.steps.find((step) => step.run === run);
    assert.ok(step, run);
    assert.equal(step.if, undefined);
    assert.equal(step["continue-on-error"], undefined);
  }
  assert.equal(database.if, "needs.plan.outputs.mode == 'full'");
  assert.equal(database["continue-on-error"], undefined);
  assert.doesNotMatch(JSON.stringify(database), /\$\{\{[^}]*\bsecrets\b/i);
  for (const service of Object.values(database.services)) {
    for (const [key, value] of Object.entries(service.env ?? {})) {
      if (key.endsWith("_PASSWORD")) {
        assert.match(value, /^local-(?:root-)?fixture-only$/, key);
      }
    }
  }
  const tlsSetup = database.steps.find((step) =>
    step.run?.includes("--name localapi-mongo-tls"),
  );
  assert.match(tlsSetup.run, /--auth --tlsMode requireTLS\b/);
});

test("each desktop build is verified from its own portable artifact in the same run", () => {
  const workflow = parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(workflow.on.push.branches.includes("main"));
  assert.ok(Object.hasOwn(workflow.on, "pull_request"));
  const build = workflow.jobs.desktop;
  const lane = workflow.jobs["downloaded-portable"];
  assert.ok([lane.needs].flat().includes("desktop"));
  const targets = ["", "-windows", "-macos"].map((s) => {
    const b = workflow.jobs["desktop" + s],
      d = workflow.jobs["downloaded-portable" + s];
    assert.equal(d.needs, "desktop" + s);
    assert.deepEqual(b.steps, build.steps);
    assert.deepEqual(d.steps, lane.steps);
    assert.equal(d.strategy.matrix.include.length, 1);
    assert.deepEqual(b.strategy.matrix.os, [d.strategy.matrix.include[0].os]);
    return d.strategy.matrix.include[0];
  });
  assert.deepEqual(targets.map((row) => row.os).sort(), [
    "macos-latest",
    "ubuntu-24.04",
    "windows-latest",
  ]);
  assert.deepEqual(
    targets
      .map(({ os, artifact, platform }) => [
        os.split("-")[0],
        artifact,
        platform,
      ])
      .sort(),
    [
      ["macos", "macOS", "darwin"],
      ["ubuntu", "Linux", "linux"],
      ["windows", "Windows", "win32"],
    ],
  );
  const download = lane.steps.findIndex((step) =>
    step.uses?.startsWith("actions/download-artifact@"),
  );
  assert.notEqual(download, -1);
  const input = lane.steps[download].with;
  assert.equal(input.name, "LocalAPI-${{ matrix.artifact }}-portable");
  assert.equal(input.path, "${{ runner.temp }}/localapi-downloaded-portable");
  assert.equal(
    input.repository ?? "${{ github.repository }}",
    "${{ github.repository }}",
  );
  assert.equal(
    input["run-id"] ?? "${{ github.run_id }}",
    "${{ github.run_id }}",
  );
  const test = lane.steps.findIndex((step) =>
    step.run?.includes("unittest discover"),
  );
  const verify = lane.steps.findIndex((step) =>
    step.run?.includes("scripts/verify_portable_download.py"),
  );
  assert.ok(test >= 0 && test < download && download < verify);
  assert.ok(lane.steps[verify].run.includes(input.path));
});
