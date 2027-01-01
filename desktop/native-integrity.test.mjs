import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { localSession, serviceFetch } from "./native-ui/session.js";
import { primeDesktopModules } from "./packaged-startup.mjs";
import { startupFiles } from "../scripts/bundle-desktop-backend.mjs";

const desktop = fileURLToPath(new URL("./", import.meta.url));

test("the packaged startup graph includes only static dependencies of the launcher and server", () => {
  const shared = {
    path: "out/src/_chunk-shared.mjs",
    kind: "import-statement",
  };
  const graph = {
    "out/desktop/native-launch.mjs": {
      imports: [shared, { kind: "dynamic-import", path: "out/src/server.mjs" }],
    },
    "out/src/server.mjs": {
      imports: [
        shared,
        { kind: "dynamic-import", path: "out/src/optional.mjs" },
      ],
    },
    "out/src/_chunk-shared.mjs": {
      imports: [{ kind: "import-statement", external: true, path: "node:fs" }],
    },
    "out/src/optional.mjs": { imports: [] },
    "out/src/script-worker.mjs": { imports: [shared] },
  };
  const out = path.join(desktop, "out");
  assert.deepEqual(startupFiles(graph, desktop, out), [
    "desktop/native-launch.mjs",
    "src/_chunk-shared.mjs",
    "src/server.mjs",
  ]);
  graph["out/src/server.mjs"].imports.push({
    ...shared,
    path: "unrelated.mjs",
  });
  assert.throws(() => startupFiles(graph, desktop, out), /Unexpected desktop/);
});

test("startup modules retain file URLs, singletons and normal lazy imports after release", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "workbench launch #"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Match the packaged launcher's import.meta.url. Node resolves directory
  // aliases such as macOS /var -> /private/var before loading file URLs.
  const root = pathToFileURL((await realpath(dir)) + path.sep);
  const entry = new URL("./main.mjs", root);
  const shared = new URL("./shared.mjs", root);
  const later = new URL("./later.mjs", root);
  await writeFile(entry, 'throw Error("unexpected disk load");');
  await writeFile(shared, "export const state = {};");
  await writeFile(later, 'export { state } from "./shared.mjs";');
  const release = primeDesktopModules(root, {
    "main.mjs":
      'export { state } from "./shared.mjs"; export const href = import.meta.url;',
    "shared.mjs": "export const state = { cached: true };",
    "later.mjs": 'throw Error("startup hook survived");',
  });
  t.after(release);
  const first = await import(entry.href);
  assert.equal(first.href, entry.href);
  assert.equal(first.state.cached, true);
  release();
  release();
  assert.equal((await import(shared.href)).state, first.state);
  assert.equal((await import(later.href)).state, first.state);
});

test("the actual native window bundles NSH views and cannot pull in the browser workbench", async () => {
  const { metafile } = await build({
    absWorkingDir: desktop,
    entryPoints: ["native-ui/App.tsx"],
    bundle: true,
    metafile: true,
    write: false,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    jsx: "preserve",
    external: ["nsh", "nsh/*", "kubai-icons-nsh/line", "fs/promises", "url"],
    loader: { ".png": "dataurl", ".woff2": "empty" },
  });
  const inputs = Object.keys(metafile.inputs).map((p) =>
    p.replaceAll("\\", "/"),
  );
  assert(inputs.includes("native-ui/requests/RequestEditor.tsx"));
  assert(inputs.includes("native-ui/BodyEditor.tsx"));
  for (const input of inputs) {
    assert.doesNotMatch(
      input,
      /node_modules\/(?:electron|linkedom|playwright|puppeteer|jsdom)|\.html$|\.css$|\.generated\/|public\/app\.js$/,
    );
    if (!/\.[jt]sx?$/.test(input)) continue;
    const source = await readFile(path.join(desktop, input), "utf8");
    assert.doesNotMatch(
      source,
      /\b(?:document\.(?:createElement|querySelector|getElementById)|new BrowserWindow|loadURL|innerHTML|dangerouslySetInnerHTML|WebView)\b/,
      input,
    );
  }
  const { capabilities } = JSON.parse(
    await readFile(path.join(desktop, "native-ui/nsh.json"), "utf8"),
  );
  assert.equal(
    Object.hasOwn(capabilities, "webview"),
    false,
    "A WebView capability can preload WebKit on macOS",
  );
  assert.deepEqual(capabilities.openUrl, {
    schemes: ["http", "https", "mailto"],
  });
  assert.deepEqual(capabilities.network.http, [
    { host: "127.0.0.1", schemes: ["http"], pathPrefixes: ["/api"] },
  ]);
  const manifest = await readFile(
    path.join(desktop, "native-ui/package.json"),
    "utf8",
  );
  const lock = JSON.parse(
    await readFile(path.join(desktop, "package-lock.json"), "utf8"),
  );
  const browserPackage =
    /"(?:electron(?:\/[^"]*)?|playwright(?:-core)?|puppeteer(?:-core)?|linkedom|jsdom)"/;
  assert.doesNotMatch(manifest, browserPackage);
  assert.doesNotMatch(
    JSON.stringify(lock.packages["native-ui"]),
    browserPackage,
  );
});

test("the native window requests only the local data API", async () => {
  const { url } = localSession(
    "http://127.0.0.1:41682/#token=" + "a".repeat(64),
  );
  const requests = [];
  const call = serviceFetch(url.origin, (...args) => requests.push(args));
  for (const page of [
    "/",
    "/index.html",
    "/app.js",
    "/api/../app.js",
    "http://example.com/api/projects",
  ])
    assert.throws(() => call(page));
  call("/api/projects");
  assert.deepEqual(requests, [
    ["http://127.0.0.1:41682/api/projects", { redirect: "error" }],
  ]);
});
