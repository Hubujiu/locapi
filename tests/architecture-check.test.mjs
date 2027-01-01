import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("architecture gate distinguishes runtime cycles and enforces UI and tooling boundaries", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-graph-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of [
    "src/share-reader",
    "src/server/routes",
    "scripts",
    "desktop/native-ui",
    "desktop/target",
  ])
    await mkdir(path.join(root, dir), { recursive: true });
  const fixtures = {
    "src/share-reader/a.ts":
      'import "./b"; import "node:fs"; import "./gone.js";',
    "src/share-reader/b.ts": 'export * from "./a";',
    "src/a.ts":
      'import { type B } from "./b.ts"; import "../scripts/build.mjs"; export type A = B;',
    "src/b.ts": 'import type { A } from "./a.ts"; export type B = A;',
    "src/service.mjs": 'import "../desktop/native-ui/View";',
    "src/server.mjs": 'import "./server/routes/sample.mjs";',
    "src/server/routes/sample.mjs": 'import "../../domain.mjs";',
    "src/domain.mjs": "export {};",
    "src/server/routes/invalid.mjs": 'void import("../../server.mjs");',
    "desktop/native-ui/View.tsx": "export {};",
    "scripts/build.mjs": "export const build = 1;",
    "desktop/job.mjs": 'new URL("./job.mjs", import.meta.url);',
    "desktop/target/generated.js": "this file is not JavaScript",
    "src/late.mjs": 'void import("./late.mjs");',
  };
  for (const [file, source] of Object.entries(fixtures))
    await writeFile(path.join(root, file), source);
  const script = fileURLToPath(
    new URL("../scripts/architecture.mjs", import.meta.url),
  );
  const result = spawnSync(process.execPath, [script, "--all", "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 1, result.stderr);
  const graph = JSON.parse(result.stdout);
  assert.deepEqual(graph.cycles, [
    ["src/share-reader/a.ts", "src/share-reader/b.ts"],
  ]);
  assert.deepEqual(graph.runtimeCycles.sort(), [
    ["src/late.mjs"],
    ["src/share-reader/a.ts", "src/share-reader/b.ts"],
  ]);
  assert.deepEqual(graph.violations.sort(), [
    "src/a.ts depends on development code: scripts/build.mjs",
    "src/server/routes/invalid.mjs imports the server entry point: src/server.mjs",
    "src/service.mjs depends on the native workbench UI: desktop/native-ui/View.tsx",
    "src/share-reader/a.ts cannot resolve src/share-reader/gone.js",
    "src/share-reader/a.ts imports outside the share reader: node:fs",
  ]);
  assert.equal(graph.edges.filter((edge) => edge.kind === "type").length, 2);
});

test("starting the local service leaves optional feature libraries unloaded", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-idle-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      "(" + checkLazyStart.toString() + ")(...process.argv.slice(1))",
      root,
      new URL("../src/server.mjs", import.meta.url).href,
      new URL("../src/request-code-generation.mjs", import.meta.url).href,
    ],
    { encoding: "utf8", timeout: 15000 },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

async function checkLazyStart(root, serverURL, codeURL) {
  const { default: assert } = await import("node:assert/strict");
  const { registerHooks } = await import("node:module");
  const featureLibraries = [
    "@scalar/snippetz",
    "@smithy/signature-v4",
    "hawk",
    "jose",
    "ssh2",
  ];
  const requested = new Set();
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      for (const name of featureLibraries) {
        if (specifier === name || specifier.startsWith(name + "/"))
          requested.add(name);
      }
      return nextResolve(specifier, context);
    },
  });
  let app;
  try {
    const { createApp } = await import(serverURL);
    app = await createApp({ root, port: 0 });
    assert.deepEqual([...requested], []);
    const { generateRequestCode } = await import(codeURL);
    assert.deepEqual([...requested], []);
    const snippet = generateRequestCode(
      { url: "http://127.0.0.1/", method: "GET" },
      "node",
      "fetch",
    );
    assert.match(snippet.code, /fetch/);
    assert.ok(requested.has("@scalar/snippetz"));
  } finally {
    hook.deregister();
    await app?.close();
  }
}
