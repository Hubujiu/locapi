import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("architecture gate distinguishes runtime cycles and enforces browser and tooling boundaries", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-graph-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["public", "src", "scripts", "desktop", "desktop/target"])
    await mkdir(path.join(root, dir));
  const fixtures = {
    "public/a.ts": 'import "./b.ts"; import "node:fs"; import "./gone.js";',
    "public/b.ts": 'export * from "./a.ts";',
    "src/a.ts":
      'import { type B } from "./b.ts"; import "../scripts/build.mjs"; export type A = B;',
    "src/b.ts": 'import type { A } from "./a.ts"; export type B = A;',
    "src/shared.mjs": 'import "../public/fields.js";',
    "public/fields.js": 'export * from "./sample-view.js";',
    "public/sample-view.js": "export {};",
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
  assert.deepEqual(graph.cycles, [["public/a.ts", "public/b.ts"]]);
  assert.deepEqual(graph.runtimeCycles.sort(), [
    ["public/a.ts", "public/b.ts"],
    ["src/late.mjs"],
  ]);
  assert.deepEqual(graph.violations.sort(), [
    "public/a.ts cannot resolve public/gone.js",
    "public/a.ts imports outside the browser distribution: node:fs",
    "server depends on browser view: src/shared.mjs -> public/fields.js -> public/sample-view.js",
    "src/a.ts depends on development code: scripts/build.mjs",
  ]);
  assert.equal(graph.edges.filter((edge) => edge.kind === "type").length, 2);
});

test("starting the local service leaves optional feature libraries unloaded", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-idle-"));
  t.after(() => rm(root, { recursive: true, force: true }));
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
    const { createApp } = await import("../src/server.mjs");
    app = await createApp({ root, port: 0 });
    assert.deepEqual([...requested], []);
    await import("../src/request-code-generation.mjs");
    assert.ok(requested.has("@scalar/snippetz"));
  } finally {
    hook.deregister();
    await app?.close();
  }
});
