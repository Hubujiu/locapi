import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { auditDependencies } from "../scripts/audit-dependencies.mjs";
const clean = {
  code: 0,
  stdout: JSON.stringify({
    metadata: { vulnerabilities: { high: 0, critical: 0 } },
  }),
  stderr: "",
};
const network = {
  code: 1,
  stdout: JSON.stringify({ error: { code: "ETIMEDOUT" } }),
  stderr: "network timeout",
};

test("audit retries a transient network failure once but only a genuine clean report passes", async () => {
  let calls = 0,
    sleeps = 0;
  assert.equal(
    await auditDependencies(async () => (++calls === 1 ? network : clean), {
      sleep: async (delay) => {
        assert.equal(delay, 2000);
        sleeps++;
      },
    }),
    0,
  );
  assert.equal(calls, 2);
  assert.equal(sleeps, 1);
});
test("audit rejects security findings and malformed success without retrying", async () => {
  for (const result of [
    {
      code: 1,
      stdout: JSON.stringify({
        metadata: { vulnerabilities: { high: 1, critical: 0 } },
      }),
      stderr: "",
    },
    { code: 0, stdout: "", stderr: "" },
    {
      code: 0,
      stdout: JSON.stringify({
        metadata: { vulnerabilities: { high: 0, critical: 1 } },
      }),
      stderr: "",
    },
    {
      code: 0,
      stdout: JSON.stringify({
        metadata: { vulnerabilities: { high: 1, critical: 0 } },
      }),
      stderr: "",
    },
    { code: 1, stdout: "", stderr: "permission denied" },
  ]) {
    let calls = 0;
    assert.equal(
      await auditDependencies(
        async () => {
          calls++;
          return result;
        },
        { sleep: async () => assert.fail("must not retry") },
      ),
      1,
    );
    assert.equal(calls, 1);
  }
});
test("audit keeps repeated network failure as failure and never retries indefinitely", async () => {
  let calls = 0;
  assert.equal(
    await auditDependencies(
      async () => {
        calls++;
        return network;
      },
      { sleep: async () => {} },
    ),
    1,
  );
  assert.equal(calls, 2);
});

test("both install scopes skip implicit audits and inherit bounded npm fetches", () => {
  const workflow = parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  );
  const job = workflow.jobs.desktop;
  const expected = {
    NPM_CONFIG_FETCH_TIMEOUT: "30000",
    NPM_CONFIG_FETCH_RETRIES: "1",
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT: "2000",
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT: "5000",
  };
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(workflow.env[key], value);
    assert.equal(job.env?.[key] ?? workflow.env[key], value);
  }
  const commands = job.steps.map((step) => step.run);
  for (const [install, audit] of [
    ["npm ci --ignore-scripts --no-audit", "npm run audit:ci"],
    [
      "npm ci --prefix desktop --no-audit",
      "npm run audit:ci -- --prefix desktop",
    ],
  ]) {
    assert.ok(commands.indexOf(install) >= 0);
    assert.ok(commands.indexOf(install) < commands.indexOf(audit));
  }
});

test("audit CLI forwards both scopes to npm with a high threshold and bounded child lifetime", () => {
  const intercept = `
    import cp from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    cp.execFile = (executable, args, options, done) => {
      process.stderr.write(JSON.stringify({ executable, args, timeout: options.timeout }));
      done(null, JSON.stringify({ metadata: { vulnerabilities: { high: 0, critical: 0 } } }), '');
    };
    syncBuiltinESMExports();
  `;
  const wrapper = fileURLToPath(
    new URL("../scripts/audit-dependencies.mjs", import.meta.url),
  );
  for (const scope of [[], ["--prefix", "desktop"]]) {
    const child = spawnSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(intercept),
        wrapper,
        ...scope,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, npm_execpath: "fixture-npm" },
      },
    );
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stderr), {
      executable: process.execPath,
      args: [
        "fixture-npm",
        "audit",
        "--json",
        "--audit-level=high",
        "--fetch-timeout=30000",
        "--fetch-retries=1",
        "--fetch-retry-mintimeout=2000",
        "--fetch-retry-maxtimeout=5000",
        ...scope,
      ],
      timeout: 90000,
    });
  }
});
