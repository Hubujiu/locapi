import { build } from "esbuild";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import path from "node:path";

const builtins = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
]);

const optionalUninstalledExternals = new Set([
  "pg-native",
  "cpu-features",
  "kerberos",
  "snappy",
  "socks",
  "gcp-metadata",
  "aws4",
  "mongodb-client-encryption",
  "@mongodb-js/zstd",
  "@aws-sdk/credential-providers",
  "@azure/identity",
  "@azure/keyvault-secrets",
  "@azure/msal-node",
  "@azure/msal-browser",
  "oci-common",
  "oci-objectstorage",
  "oci-secrets",
]);

const backendEntries = [
  "desktop/native-launch.mjs",
  "src/server.mjs",
  "src/mcp.mjs",
  "src/mcp-stdio.mjs",
  "src/database-process-entry.mjs",
  "src/database-execution-worker.mjs",
  "src/mongodb-worker.mjs",
  "src/mysql-write-parser.mjs",
  "src/oracle-read-process-entry.mjs",
  "src/oracle-read-execution-worker.mjs",
  "src/script-worker.mjs",
  "src/sqlserver-prep-process-entry.mjs",
  "src/sqlserver-prep-execution-worker.mjs",
  "src/sqlserver-read-contract-worker.mjs",
  "src/xml-extraction-worker.mjs",
];

// Follow esbuild's resolved edges, never scan generated text for imports.
// Dynamic features and worker entry points stay on disk for their normal
// loaders. The same chunks can also be shared with those entry points.
export function startupFiles(outputs, repoRoot, appDir) {
  const graph = new Map(
    Object.entries(outputs).map(([name, info]) => [
      path.resolve(repoRoot, name),
      info,
    ]),
  );
  const files = new Set();
  function add(file) {
    const name = path.relative(appDir, file).replaceAll("\\", "/");
    if (files.has(name)) return;
    const entry = graph.get(file);
    if (!entry || !/^(desktop|src)\/[\w.-]+\.mjs$/.test(name))
      throw Error("Unexpected desktop startup output: " + name);
    files.add(name);
    for (const edge of entry.imports)
      if (edge.kind === "import-statement" && !edge.external)
        add(path.resolve(repoRoot, edge.path));
  }
  add(path.resolve(appDir, "desktop/native-launch.mjs"));
  add(path.resolve(appDir, "src/server.mjs"));
  return [...files].sort();
}

function isBareSpecifier(specifier) {
  return (
    !specifier.startsWith(".") &&
    !specifier.startsWith("/") &&
    !specifier.startsWith("file:") &&
    !path.isAbsolute(specifier)
  );
}

async function collectThirdPartyNotices(prodNodeModules, outFile) {
  const notices = [];
  async function scanPackage(pkgDir, pkgName) {
    let entries;
    try {
      entries = await readdir(pkgDir);
    } catch {
      return;
    }
    const licenseFile = entries.find((name) =>
      /^licen[cs]e(\.(txt|md))?$/i.test(name),
    );
    if (!licenseFile) return;
    const text = (
      await readFile(path.join(pkgDir, licenseFile), "utf8")
    ).trim();
    if (!text) return;
    let version = "";
    try {
      version = JSON.parse(
        await readFile(path.join(pkgDir, "package.json"), "utf8"),
      ).version;
    } catch {}
    notices.push(
      `====================================================================\n` +
        `${pkgName}${version ? `@${version}` : ""}\n` +
        `====================================================================\n` +
        `${text}\n`,
    );
  }
  const top = (await readdir(prodNodeModules)).sort();
  for (const name of top) {
    if (name.startsWith(".")) continue;
    const full = path.join(prodNodeModules, name);
    if (name.startsWith("@")) {
      const scoped = (await readdir(full).catch(() => [])).sort();
      for (const child of scoped) {
        await scanPackage(path.join(full, child), `${name}/${child}`);
      }
    } else {
      await scanPackage(full, name);
    }
  }
  await writeFile(outFile, notices.join("\n"), "utf8");
}

export async function bundleDesktopBackend({
  repoRoot = process.cwd(),
  appDir,
  platform = process.platform,
}) {
  const prodDir = path.resolve(repoRoot, "production");
  const prodNodeModules = path.join(prodDir, "node_modules");
  const rootNodeModules = path.resolve(repoRoot, "node_modules");
  const lockfile = JSON.parse(
    await readFile(path.join(repoRoot, "package-lock.json"), "utf8"),
  );
  const allowedRootProdPaths = new Set(
    Object.entries(lockfile.packages || {})
      .filter(
        ([key, meta]) => key.startsWith("node_modules/") && meta && !meta.dev,
      )
      .map(([key]) => path.resolve(repoRoot, key)),
  );
  const isAllowedProdPath = (resolvedPath) => {
    const abs = path.resolve(resolvedPath);
    if (abs.startsWith(prodNodeModules + path.sep)) return true;
    if (!abs.startsWith(rootNodeModules + path.sep)) return false;
    let dir = path.dirname(abs);
    while (dir.startsWith(rootNodeModules + path.sep)) {
      if (allowedRootProdPaths.has(dir)) return true;
      dir = path.dirname(dir);
    }
    return false;
  };
  const srcRoot = path.resolve(repoRoot, "src");
  const desktopRoot = path.resolve(repoRoot, "desktop");
  const v2EngineDir = path.join(
    prodNodeModules,
    "socket.io-client-v2",
    "node_modules",
  );

  // Synchronous protocol APIs need require(). Keep optional implementations
  // out of the static ESM graph instead of merely delaying their factories.
  const groups = {
    ssh: ["ssh2"],
    markdown: ["markdown-it"],
    cookie: ["tough-cookie"],
    yaml: ["yaml"],
    time: ["moment"],
    hawk: ["hawk"],
    text: ["iconv-lite"],
    faker: ["@faker-js/faker/locale/en"],
    socket: [
      "socket.io-client",
      "./socketio-polling.mjs",
      "./socketio-legacy.mjs",
    ],
    websocket: ["ws"],
    msgpack: ["@msgpack/msgpack"],
    grpc: [
      "@grpc/grpc-js",
      "@grpc/proto-loader",
      "protobufjs",
      "protobufjs/ext/descriptor/index.js",
    ],
  };
  const deferred = new Map(
    Object.entries(groups).flatMap(([group, names]) =>
      names.map((name) => [name, group]),
    ),
  );
  const plugin = {
    name: "locapi-desktop-backend",
    setup(pluginBuild) {
      // Stub upstream quickjs WASM packages (tracked-quickjs loads its own verified WASM)
      // and browser-only MSAL / native .node addons unused on Node runtime.
      pluginBuild.onResolve(
        {
          filter:
            /^(@jitl\/quickjs-wasmfile-(debug|release-asyncify)|@jitl\/quickjs-wasmfile-release-sync\/emscripten-module|@azure\/msal-browser|.*\.node$)/,
        },
        (args) => ({
          path: args.path,
          namespace: "locapi-stub",
        }),
      );
      pluginBuild.onLoad(
        { filter: /.*/, namespace: "locapi-stub" },
        (args) => ({
          contents: `export default function () { throw new Error("Stubbed optional module: " + ${JSON.stringify(args.path)}); }`,
          loader: "js",
        }),
      );

      // Match actual require calls, never embedded user script templates.
      if (pluginBuild.initialOptions.format === "esm") {
        pluginBuild.onResolve({ filter: /^[^/]/ }, (args) => {
          if (
            args.kind === "require-call" &&
            deferred.has(args.path) &&
            path.dirname(args.importer) === srcRoot
          )
            // The wrapper exports a CommonJS value even for local .mjs code.
            return {
              path: args.path + ".cjs",
              namespace: "locapi-deferred",
              pluginData: args.path,
            };
        });
      }
      pluginBuild.onLoad(
        { filter: /.*/, namespace: "locapi-deferred" },
        (args) => ({
          contents:
            'module.exports=__locapiCreateRequire(__filename)("../src/_lazy-' +
            deferred.get(args.pluginData) +
            '.cjs")[' +
            JSON.stringify(args.pluginData) +
            "]();",
          loader: "js",
        }),
      );

      // Resolve socket.io-client-v2's nested Engine.IO 3 explicitly.
      pluginBuild.onResolve(
        { filter: /^__locapi_socketio_v2_engine__$/ },
        async () =>
          pluginBuild.resolve("engine.io-client", {
            resolveDir: v2EngineDir,
            kind: "require-call",
          }),
      );

      // Force all bare third-party imports to resolve strictly from production/node_modules.
      pluginBuild.onResolve({ filter: /^[^./]/ }, async (args) => {
        if (args.namespace === "locapi-stub") return null;
        if (builtins.has(args.path)) return { path: args.path, external: true };
        if (!isBareSpecifier(args.path)) return null;
        if (args.pluginData?.fromProdResolve) return null;

        // If resolving from inside production/node_modules, let esbuild resolve nested node_modules first,
        // then fall back to production/node_modules (never root dev node_modules).
        const resolved = await pluginBuild.resolve(args.path, {
          resolveDir: args.resolveDir.startsWith(prodNodeModules)
            ? args.resolveDir
            : prodDir,
          kind: args.kind,
          pluginData: { fromProdResolve: true },
        });
        if (resolved.errors.length === 0 && resolved.path) {
          if (resolved.path.startsWith(prodNodeModules)) return resolved;
          // Retry strictly from production/ if nested resolution climbed to root node_modules.
          const strict = await pluginBuild.resolve(args.path, {
            resolveDir: prodDir,
            kind: args.kind,
            pluginData: { fromProdResolve: true },
          });
          if (
            strict.errors.length === 0 &&
            strict.path?.startsWith(prodNodeModules)
          ) {
            return strict;
          }
          if (isAllowedProdPath(resolved.path)) return resolved;
          if (optionalUninstalledExternals.has(args.path)) {
            return { path: args.path, external: true };
          }
          return {
            errors: [
              {
                text: `Disallowed non-production dependency: ${args.path} -> ${resolved.path}`,
              },
            ],
          };
        }
        if (optionalUninstalledExternals.has(args.path)) {
          return { path: args.path, external: true };
        }
        return null;
      });

      // Unshadow `const require = createRequire(import.meta.url);` in local src/*.mjs
      // so esbuild statically bundles all lazy require("pkg") calls.
      pluginBuild.onLoad({ filter: /\.mjs$/ }, async (args) => {
        const resolved = path.resolve(args.path);
        if (
          !resolved.startsWith(srcRoot) &&
          !resolved.startsWith(desktopRoot)
        ) {
          return null;
        }
        let text = await readFile(resolved, "utf8");
        let changed = false;
        if (text.includes("const require = createRequire(import.meta.url);")) {
          text = text.replace(
            "const require = createRequire(import.meta.url);",
            "/* bundled createRequire */",
          );
          changed = true;
        }
        if (resolved.endsWith(path.join("src", "socketio-legacy.mjs"))) {
          text = text.replace(
            /const legacyRequire = createRequire\(\s*require\.resolve\("socket\.io-client-v2\/package\.json"\),\s*\);\s*const Engine = legacyRequire\("engine\.io-client"\);/,
            'const Engine = require("__locapi_socketio_v2_engine__");',
          );
          changed = true;
        }
        return changed ? { contents: text, loader: "js" } : null;
      });
    },
  };

  const result = await build({
    absWorkingDir: repoRoot,
    entryPoints: backendEntries,
    outdir: appDir,
    outbase: ".",
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "node",
    target: "node24",
    outExtension: { ".js": ".mjs" },
    chunkNames: "src/_chunk-[name]-[hash]",
    minifySyntax: true,
    minifyWhitespace: true,
    minifyIdentifiers: false,
    legalComments: "none",
    metafile: true,
    banner: {
      js: [
        'import { createRequire as __locapiCreateRequire } from "node:module";',
        'import { fileURLToPath as __locapiFileURLToPath } from "node:url";',
        'import __locapiPath from "node:path";',
        "const require = __locapiCreateRequire(import.meta.url);",
        "const __filename = __locapiFileURLToPath(import.meta.url);",
        "const __dirname = __locapiPath.dirname(__filename);",
      ].join("\n"),
    },
    plugins: [plugin],
  });

  for (const [group, packages] of Object.entries(groups)) {
    await build({
      absWorkingDir: repoRoot,
      stdin: {
        contents: packages
          .map((name) => {
            const key = JSON.stringify(name);
            return "exports[" + key + "]=()=>require(" + key + ");";
          })
          .join("\n"),
        resolveDir: srcRoot,
      },
      bundle: true,
      format: "cjs",
      platform: "node",
      target: "node24",
      outfile: path.join(appDir, "src", "_lazy-" + group + ".cjs"),
      minifyWhitespace: true,
      legalComments: "none",
      plugins: [plugin],
    });
  }
  // Safety check: ensure desktop/system-pickers.mjs (which resolves `./pickers/`) stays under desktop/.
  for (const [output, info] of Object.entries(result.metafile.outputs)) {
    const rel = path
      .relative(appDir, path.resolve(repoRoot, output))
      .replaceAll("\\", "/");
    if (
      !rel.startsWith("desktop/") &&
      Object.keys(info.inputs).some((input) =>
        input.replaceAll("\\", "/").endsWith("desktop/system-pickers.mjs"),
      )
    ) {
      throw Error(`desktop/system-pickers.mjs leaked outside desktop/: ${rel}`);
    }
  }

  if (platform === "win32") {
    const names = startupFiles(result.metafile.outputs, repoRoot, appDir);
    const sources = await Promise.all(
      names.map(async (name) => [
        name,
        await readFile(path.join(appDir, name), "utf8"),
      ]),
    );
    await writeFile(
      path.join(appDir, "desktop/startup.json"),
      JSON.stringify(Object.fromEntries(sources)),
    );
  }

  // Copy required runtime non-JS assets (share reader, licenses, vendor sandbox/proto/quickjs/dameng).
  await cp(path.join(repoRoot, "LICENSE"), path.join(appDir, "LICENSE"));
  await cp(
    path.join(repoRoot, "src/share-reader"),
    path.join(appDir, "src/share-reader"),
    { recursive: true },
  );
  await cp(
    path.join(repoRoot, "src/licenses"),
    path.join(appDir, "src/licenses"),
    { recursive: true },
  );

  const vendorExcluded = new Set([
    path.resolve(repoRoot, "src/vendor/dameng-native"),
    path.resolve(repoRoot, "src/vendor/url-sdk.js"),
    path.resolve(repoRoot, "src/vendor/url-sdk-host.js"),
    path.resolve(repoRoot, "src/vendor/url-sdk-manifest.json"),
  ]);
  await cp(path.join(repoRoot, "src/vendor"), path.join(appDir, "src/vendor"), {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source) => {
      const abs = path.resolve(source);
      if (vendorExcluded.has(abs)) return false;
      if (/\.patch$/i.test(source)) return false;
      if (path.basename(source) === "__pycache__" || /\.py[co]$/i.test(source))
        return false;
      return true;
    },
  });

  // Stage platform-specific dameng helper + its required notice file.
  const nativeDirectory = path.resolve(repoRoot, "src/vendor/dameng-native");
  const nativeTarget = path.join(appDir, "src/vendor/dameng-native");
  await mkdir(nativeTarget, { recursive: true });
  for (const file of [
    platform === "win32"
      ? "workbench-dameng-read.exe"
      : "workbench-dameng-read",
    "THIRD-PARTY-NOTICES.txt",
  ]) {
    await cp(path.join(nativeDirectory, file), path.join(nativeTarget, file));
  }

  // Retain MCP SDK package metadata + LICENSE for production smoke verification and compliance.
  const mcpSdkSource = path.join(
    prodNodeModules,
    "@modelcontextprotocol",
    "sdk",
  );
  const mcpSdkTarget = path.join(
    appDir,
    "node_modules",
    "@modelcontextprotocol",
    "sdk",
  );
  await mkdir(mcpSdkTarget, { recursive: true });
  for (const file of ["package.json", "LICENSE"]) {
    await cp(path.join(mcpSdkSource, file), path.join(mcpSdkTarget, file));
  }

  // Collect third-party open-source license notices from production/node_modules.
  await collectThirdPartyNotices(
    prodNodeModules,
    path.join(appDir, "THIRD-PARTY-LICENSES.txt"),
  );

  return {
    outputCount:
      Object.keys(result.metafile.outputs).length +
      Object.keys(groups).length +
      Number(platform === "win32"),
  };
}
