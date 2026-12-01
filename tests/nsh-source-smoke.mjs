import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { openNshWindow } from "../scripts/start-nsh.mjs";
import { createApp } from "../src/server.mjs";

const root = await mkdtemp(path.join(tmpdir(), "workbench-nsh-smoke-"));
process.env.WEBVIEW2_USER_DATA_FOLDER = path.join(root, "webview");
let app, window, exited, timeout;
try {
  app = await createApp({ root: path.join(root, "projects"), port: 0 });
  const project = await app.store.create("窗口验收");
  const expected = new Set([
    "/api/session",
    "/api/projects",
    "/api/projects/" + project.id,
  ]);
  const loaded = Promise.withResolvers();
  app.server.on("request", (request, response) => {
    if (
      request.method !== "GET" ||
      request.headers["x-local-token"] !== app.token
    )
      return;
    response.once("finish", () => {
      if (response.statusCode === 200) expected.delete(request.url);
      if (!expected.size) loaded.resolve();
    });
  });
  window = openNshWindow(app.launchUrl);
  exited = once(window, "exit");
  await Promise.race([
    loaded.promise,
    exited.then(() => {
      throw Error("NSH window closed before the project loaded");
    }),
    new Promise((_, reject) => {
      timeout = setTimeout(
        () =>
          reject(
            Error(
              "NSH project load timed out, pending reads: " + expected.size,
            ),
          ),
        45000,
      );
    }),
  ]);
  console.log(
    "NSH WebView completed authenticated session, project list and project reads",
  );
} finally {
  clearTimeout(timeout);
  if (window?.pid) {
    window.kill();
    await exited;
  }
  if (app) assert.equal((await app.close()).allRecordsSaved, true);
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 200,
  });
}
