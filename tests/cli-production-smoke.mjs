// Run after packaging, outside the checkout so no development dependency can leak in.
import assert from "node:assert/strict";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { desktopLayout } from "../desktop/build-layout.mjs";

const root = await mkdtemp(path.join(tmpdir(), "locapi-production-cli-"));
const resources = path.join(root, "resources");
const isolated = path.join(resources, "app");
const data = path.join(root, "data");
let app;
try {
  const layout = desktopLayout();
  for (const file of [
    "app",
    "bin",
    process.platform === "win32" ? "node.exe" : "node",
  ])
    await cp(
      path.join(path.dirname(layout.app), file),
      path.join(resources, file),
      { recursive: true },
    );
  const { createApp } = await import(
    pathToFileURL(path.join(isolated, "src", "server.mjs"))
  );
  app = await createApp({ root: data, port: 0 });
  const project = await app.store.create("production isolated");
  const auth = await fetch(app.url + "/api/cli/config", {
    method: "POST",
    headers: { "content-type": "application/json", "x-local-token": app.token },
    body: JSON.stringify({ enabled: true, projects: [project.id] }),
  });
  assert.equal(auth.status, 200);
  assert.equal(
    await realpath((await auth.json()).binDirectory),
    await realpath(path.join(resources, "bin")),
  );
  const windows = process.platform === "win32";
  const { stdout } = await promisify(execFile)(
    windows ? "cmd.exe" : path.join(resources, "bin", "locapi"),
    windows
      ? ["/d", "/c", "locapi.cmd", "project", "list"]
      : ["project", "list"],
    {
      cwd: path.join(resources, "bin"),
      env: { ...process.env, LOCAL_API_DATA: data },
      timeout: 15000,
    },
  );
  assert.deepEqual(
    JSON.parse(stdout).map((p) => p.id),
    [project.id],
  );
  console.log("PRODUCTION_CLI_SMOKE_PASS");
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
