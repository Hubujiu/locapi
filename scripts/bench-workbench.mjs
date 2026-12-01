// Run on the same machine and Node version on both revisions. All fixtures are local.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { positionals, values } = parseArgs({
  options: { root: { type: "string" }, sample: { type: "boolean" } },
  allowPositionals: true,
});
const target = values.root
  ? pathToFileURL(path.resolve(values.root) + path.sep)
  : new URL("../", import.meta.url);

async function service() {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-benchmark-"));
  let app;
  try {
    const started = performance.now();
    const { createApp } = await import(new URL("src/server.mjs", target));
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
  const { renderWorkspaceTree } = await import(
    new URL("public/api-sidebar-tree.js", target)
  );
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

async function cases() {
  const { createCaseTree, caseRunOrder } = await import(
    new URL("public/case-folders.js", target)
  );
  const requests = Array.from({ length: 100 }, (_, i) => ({ id: "r" + i }));
  const caseFolders = Array.from({ length: 400 }, (_, i) => ({
    id: "f" + i,
    name: "Folder",
    sourceRequestId: requests[i % 100].id,
  }));
  const cases = Array.from({ length: 600 }, (_, i) => ({
    id: "c" + i,
    sourceRequestId: requests[i % 100].id,
    folderId: caseFolders[i % 400].id,
    ...(i % 3 ? { sort: -i } : {}),
  }));
  const project = { requests, caseFolders, cases };
  function collect() {
    // The historical entry point validates separately for each request.
    if (!createCaseTree)
      return requests.flatMap((request) => caseRunOrder(project, request.id));
    const tree = createCaseTree(project);
    return requests.flatMap((request) => tree.runOrder(request.id));
  }
  collect();
  const start = performance.now();
  let ordered;
  for (let i = 0; i < 30; i++) ordered = collect();
  const orderMs = (performance.now() - start) / 30;
  return {
    orderMs,
    sha256: createHash("sha256")
      .update(JSON.stringify(ordered.map((item) => item.id)))
      .digest("hex"),
  };
}

const scenarios = { sidebar, service, cases };
const [scenario] = positionals;
if (positionals.length !== 1 || !Object.hasOwn(scenarios, scenario))
  throw Error(
    "Usage: node scripts/bench-workbench.mjs service|sidebar|cases [--root CHECKOUT]",
  );
if (values.sample) {
  console.log(JSON.stringify(await scenarios[scenario]()));
} else {
  const samples = [];
  for (let i = 0; i < 7; i++) {
    const child = spawnSync(
      process.execPath,
      [...process.argv.slice(1), "--sample"],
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
