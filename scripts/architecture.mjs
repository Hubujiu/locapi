import { globSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { parseSync, Visitor } from "oxc-parser";

// Runtime source is shipped from these directories. Add --all to include test
// and build callers. Vendored/generated code is an opaque dependency.
const roots = ["src", "desktop"];
if (process.argv.includes("--all")) roots.push("scripts", "tests");
const files = roots
  .flatMap((root) =>
    globSync(root + "/**/*.{js,mjs,cjs,ts,tsx}", {
      exclude: [
        "**/vendor/**",
        "**/node_modules/**",
        "**/target/**",
        "**/.nsh/**",
      ],
    }).map((file) => file.replaceAll("\\", "/")),
  )
  .sort();
const edges = [];
const violations = [];
const foundPaths = new Map();
const isNativeUI = (file) => file.startsWith("desktop/native-ui/");
const isShareReader = (file) => file.startsWith("src/share-reader/");
const isTest = (file) =>
  file.startsWith("tests/") ||
  file.includes("/tests/") ||
  /\.test\.[^/]+$/.test(file);
function resolveLocal(file, specifier, kind) {
  const request = posix.join(
    posix.dirname(file),
    specifier.split(/[?#]/, 1)[0],
  );
  if (!foundPaths.has(request)) {
    const extensions = [".ts", ".tsx", ".js", ".mjs", ".cjs"];
    const alternatives =
      kind === "module-url" || posix.extname(request)
        ? []
        : [
            ...extensions.map((ext) => request + ext),
            ...extensions.map((ext) => request + "/index" + ext),
          ];
    foundPaths.set(
      request,
      [request, ...alternatives].find((target) =>
        statSync(target, { throwIfNoEntry: false })?.isFile(),
      ),
    );
  }
  return { request, found: foundPaths.get(request) };
}
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const parsed = parseSync(file, source);
  if (parsed.errors.length) throw Error(file + ": " + parsed.errors[0].message);
  const usesNodeRequire =
    file.endsWith(".cjs") ||
    parsed.module.staticImports.some(
      (item) =>
        item.moduleRequest.value === "node:module" &&
        item.entries.some((entry) => entry.importName.name === "createRequire"),
    );
  const seen = new Set();
  function add(kind, specifier) {
    if (typeof specifier !== "string") return;
    const local = specifier.startsWith(".");
    const localPath = local ? resolveLocal(file, specifier, kind) : null;
    const target = localPath?.found ?? localPath?.request ?? specifier;
    const key = kind + ":" + target;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from: file, kind, to: target });
    if (local && !localPath.found && !target.includes("/node_modules/"))
      violations.push(file + " cannot resolve " + target);
    if (isShareReader(file) && (!local || !isShareReader(target)))
      violations.push(file + " imports outside the share reader: " + target);
    if (
      !isTest(file) &&
      /^(src|desktop)\//.test(file) &&
      (/^(scripts|tests)\//.test(target) || isTest(target))
    )
      violations.push(file + " depends on development code: " + target);
    if (!isTest(file) && file.startsWith("src/") && isNativeUI(target))
      violations.push(file + " depends on the native workbench UI: " + target);
    if (file.startsWith("src/server/routes/") && target === "src/server.mjs")
      violations.push(file + " imports the server entry point: " + target);
  }
  new Visitor({
    ObjectExpression(node) {
      if (!isShareReader(file)) return;
      const values = new Set(
        node.properties.map((property) => property.value?.value),
      );
      if (
        ["&amp;", "&lt;", "&gt;", "&quot;", "&#39;"].every((entity) =>
          values.has(entity),
        )
      )
        violations.push(
          file + " duplicates the HTML entity map; import escapeHTML",
        );
    },
    ImportDeclaration(node) {
      const typeOnly =
        node.importKind === "type" ||
        (node.specifiers.length > 0 &&
          node.specifiers.every((item) => item.importKind === "type"));
      add(typeOnly ? "type" : "static", node.source.value);
    },
    ExportNamedDeclaration(node) {
      const typeOnly =
        node.exportKind === "type" ||
        (node.specifiers.length > 0 &&
          node.specifiers.every((item) => item.exportKind === "type"));
      add(typeOnly ? "type" : "static", node.source?.value);
    },
    ExportAllDeclaration(node) {
      add(node.exportKind === "type" ? "type" : "static", node.source.value);
    },
    ImportExpression(node) {
      add("dynamic", node.source.value);
    },
    CallExpression(node) {
      if (usesNodeRequire && node.callee.name === "require")
        add("require", node.arguments[0]?.value);
    },
    NewExpression(node) {
      const [name, base] = node.arguments;
      if (
        node.callee.name === "URL" &&
        base?.property?.name === "url" &&
        base.object?.type === "MetaProperty" &&
        base.object.meta.name === "import" &&
        typeof name?.value === "string" &&
        /\.(?:mjs|cjs|js)$/.test(name.value)
      )
        add("module-url", name.value);
    },
  }).visit(parsed.program);
}

// Tarjan strongly connected components of the selected dependency graph.
function findCycles(vertices, dependencies) {
  const outgoing = new Map(vertices.map((file) => [file, []]));
  for (const { from, to } of dependencies)
    if (outgoing.has(from) && outgoing.has(to)) outgoing.get(from).push(to);
  const indices = new Map(),
    low = new Map(),
    active = new Set(),
    stack = [];
  const cycles = [];
  function visit(file) {
    indices.set(file, indices.size);
    low.set(file, indices.get(file));
    stack.push(file);
    active.add(file);
    for (const target of outgoing.get(file)) {
      if (!indices.has(target)) {
        visit(target);
        low.set(file, Math.min(low.get(file), low.get(target)));
      } else if (active.has(target)) {
        low.set(file, Math.min(low.get(file), indices.get(target)));
      }
    }
    if (low.get(file) !== indices.get(file)) return;
    const component = [];
    let item;
    do {
      item = stack.pop();
      active.delete(item);
      component.push(item);
    } while (item !== file);
    if (component.length > 1 || outgoing.get(file).includes(file))
      cycles.push(component.sort());
  }
  for (const file of vertices) if (!indices.has(file)) visit(file);
  return cycles;
}
const cycles = findCycles(
  files,
  edges.filter((edge) => edge.kind === "static"),
);
const runtimeCycles = findCycles(
  files.filter((f) => /^(src|desktop)\//.test(f) && !isTest(f)),
  edges.filter((edge) => ["static", "dynamic", "require"].includes(edge.kind)),
);
if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      { files, edges, cycles, runtimeCycles, violations },
      null,
      2,
    ),
  );
} else {
  console.log(
    files.length +
      " modules, " +
      edges.length +
      " dependencies, " +
      cycles.length +
      " static ESM cycles, " +
      runtimeCycles.length +
      " in-process runtime cycles",
  );
  for (const cycle of cycles) console.error(cycle.join(", "));
  for (const cycle of runtimeCycles)
    console.error("runtime: " + cycle.join(", "));
  for (const issue of violations) console.error(issue);
}
if (cycles.length || runtimeCycles.length || violations.length)
  process.exitCode = 1;
