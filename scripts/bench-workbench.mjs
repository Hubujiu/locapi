// Run on the same machine and Node version on both revisions. All fixtures are local.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

async function service() {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-benchmark-"));
  let app;
  try {
    const started = performance.now();
    const { createApp } = await import("../src/server.mjs");
    app = await createApp({ root, port: 0 });
    const readyMs = performance.now() - started;
    const cpu = process.cpuUsage();
    await delay(3200);
    const idle = process.cpuUsage(cpu);
    return {
      readyMs,
      rssMiB: process.memoryUsage().rss / 1048576,
      idleCpuMs: (idle.user + idle.system) / 1000,
    };
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true });
  }
}

async function sidebar() {
  const { renderWorkspaceTree } = await import("../public/api-sidebar-tree.js");
  const requests = Array.from({ length: 2400 }, (_, i) => ({
    id: String(i),
    name: "Request " + i,
    method: "GET",
    folder: "Group " + (i % 40) + "/Folder " + (i % 400),
  }));
  const input = {
    project: { id: "bench", requests, settings: {} },
    search: "",
    searchType: "all",
    page: "apis",
    collapsedFolders: new Set(),
  };
  const digest = (html) => createHash("sha256").update(html).digest("hex");
  const expected = digest(renderWorkspaceTree(input));
  const cpu = process.cpuUsage();
  const start = performance.now();
  let html;
  for (let i = 0; i < 10; i++) html = renderWorkspaceTree(input);
  const renderMs = (performance.now() - start) / 10;
  const usage = process.cpuUsage(cpu);
  if (digest(html) !== expected) throw Error("Non-deterministic sidebar");
  return {
    renderMs,
    cpuMs: (usage.user + usage.system) / 10000,
    sha256: expected,
  };
}

const scenario = process.argv[2];
if (!["service", "sidebar"].includes(scenario))
  throw Error("Usage: node scripts/bench-workbench.mjs service|sidebar");
if (process.argv[3] === "--sample") {
  console.log(
    JSON.stringify(await (scenario === "service" ? service() : sidebar())),
  );
} else {
  const samples = [];
  for (let i = 0; i < 7; i++) {
    const child = spawnSync(
      process.execPath,
      [process.argv[1], scenario, "--sample"],
      {
        encoding: "utf8",
        timeout: 60000,
      },
    );
    if (child.error || child.status !== 0)
      throw child.error || Error(child.stderr || "Sample failed");
    samples.push(JSON.parse(child.stdout));
  }
  const median = {};
  for (const key of Object.keys(samples[0])) {
    if (typeof samples[0][key] !== "number") continue;
    median[key] = samples.map((sample) => sample[key]).sort((a, b) => a - b)[3];
  }
  console.log(
    JSON.stringify(
      {
        scenario,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        samples,
        median,
      },
      null,
      2,
    ),
  );
}
