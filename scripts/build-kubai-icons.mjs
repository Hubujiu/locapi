// Generates zero-dependency inline Kubai Line Icons (https://icons.kubai.design/zh/icons/?style=line)
// bundles with outline (线性), fill (面性), solid-tint (面性填充), and line-duo (线性双色) variants.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const kubaiDir = process.env.KUBAI_ICONS_LINE_DIR || process.argv[2] || "";
if (!kubaiDir || !existsSync(path.join(kubaiDir, "icons.mjs"))) {
  console.error(
    "Missing kubai-icons source directory. Clone https://github.com/kubai087/kubai-icons and run:\n" +
      "  KUBAI_ICONS_LINE_DIR=/path/to/kubai-icons/styles/line npm run build:icons",
  );
  process.exit(1);
}

const load = (file) => import(pathToFileURL(path.join(kubaiDir, file)).href);
const [
  { ALL },
  kit,
  { notched },
  { tidy },
  { P, S, D, n },
  { audit },
  { pokes },
] = await Promise.all([
  load("icons.mjs"),
  load("kit.mjs"),
  load("variants.mjs"),
  load("tidy.mjs"),
  load("parts.mjs"),
  load("pixel.mjs"),
  load("poke.mjs"),
]);
const { render, shell, line, solid, badge } = kit;

function ngon(g, sides, R, cx, cy, startDeg, corner) {
  const r = R - g.h / Math.cos(Math.PI / sides);
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = ((startDeg + (i * 360) / sides) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return g.polygon(pts, Math.max(0, corner - g.h));
}

// Custom icons drawn strictly following Kubai Line Skill (GUIDE.md: 24px grid, whole-pixel strokes at s=2).
const CUSTOM_ICONS = {
  "brand-locapi": {
    label: "Locapi 品牌",
    key: "square",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      return [
        line("M6 5V14A5 5 0 0 0 11 19H19", { n: "route", role: P }),
        fill
          ? solid(g.circ(16.5, 8.5, 3.25), { n: "node", role: S })
          : shell(g.ring(16.5, 8.5, 3.5), { n: "node", role: S }),
      ];
    },
  },
  "window-minimize": {
    label: "最小化",
    key: "square",
    draw: () => [line("M5 12H19", { n: "minus", role: P })],
  },
  "window-maximize": {
    label: "最大化",
    key: "square",
    draw: (g) => [shell(g.box(4, 4, 16, 16, 3), { n: "frame", role: P })],
  },
  "window-restore": {
    label: "还原窗口",
    key: "square",
    draw: (g) => [
      line("M8 4H17A3 3 0 0 1 20 7V16", { n: "back", role: S }),
      shell(g.box(4, 8, 12, 12, 2.5), { n: "front", role: P }),
    ],
  },
  "recycle-bin": {
    label: "回收站",
    key: "portrait",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const a = fill ? 1.35 : 1.5;
      const rad = (-40 * Math.PI) / 180;
      const tipX = 12 + 3 * Math.cos(rad);
      const tipY = 14 + 3 * Math.sin(rad);
      return [
        line("M4 7H20", { n: "lid", role: S }),
        line("M9 7V5A2 2 0 0 1 11 3H13A2 2 0 0 1 15 5V7", {
          n: "handle",
          role: S,
        }),
        shell(g.box(5, 7, 14, 14, 3), { n: "bin", role: P }),
        line(
          g.arc(12, 14, 3, -40, 230) +
            g.pl([
              [tipX - a, tipY - 0.3],
              [tipX, tipY],
              [tipX + 0.3, tipY - a],
            ]),
          { n: "restore", role: D, on: "bin" },
        ),
      ];
    },
  },
  "tag-plus": tidy(notched(badge(ALL.tag, "plus", { label: "添加标签" }))),
  "tag-x": tidy(notched(badge(ALL.tag, "x", { label: "移除标签" }))),
  "protocol-grpc": {
    label: "gRPC",
    key: "landscape",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const a = fill ? 1.6 : 1.7;
      return [
        shell(g.box(8, 5, 8, 14, 3.5), { n: "core", role: P }),
        solid(g.dot(12, 12, fill ? 1.0 : 1.1), {
          n: "hub",
          role: D,
          on: "core",
        }),
        line(
          g.seg(3, 9, 8, 9) +
            g.pl([
              [3 + a, 9 - a],
              [3, 9],
              [3 + a, 9 + a],
            ]),
          { n: "in", role: S },
        ),
        line(
          g.seg(16, 15, 21, 15) +
            g.pl([
              [21 - a, 15 - a],
              [21, 15],
              [21 - a, 15 + a],
            ]),
          { n: "out", role: S },
        ),
      ];
    },
  },
  "protocol-graphql": {
    label: "GraphQL",
    key: "square",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const hexR = 9 / Math.cos(Math.PI / 6);
      const triR = fill ? 4.8 : 5.4;
      const triPts = [0, 1, 2].map((i) => {
        const a = ((-90 + i * 120) * Math.PI) / 180;
        return [12 + triR * Math.cos(a), 12.3 + triR * Math.sin(a)];
      });
      return [
        shell(ngon(g, 6, hexR, 12, 12, -90, 2.75), { n: "hex", role: P }),
        line(g.polygon(triPts, 0.8), { n: "tri", role: D, on: "hex" }),
      ];
    },
  },
  "protocol-socketio": {
    label: "Socket.IO",
    key: "circle",
    draw(g) {
      const bolt = g.pl([
        [13.6, 7.1],
        [9.5, 12],
        [14.5, 12],
        [10.4, 16.9],
      ]);
      return [
        shell(g.ring(12, 12, 10), { n: "ring", role: P }),
        line(bolt, { n: "bolt", role: D, on: "ring" }),
      ];
    },
  },
  "protocol-sse": {
    label: "SSE 事件流",
    key: "landscape",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const ox = 7.4;
      const r1 = fill ? 4.0 : 3.8;
      const r2 = fill ? 7.3 : 7.1;
      return [
        shell(g.box(2, 4, 20, 16, 4), { n: "frame", role: P }),
        solid(g.dot(ox, 12, fill ? 0.75 : 0.78), {
          n: "origin",
          role: D,
          on: "frame",
        }),
        line(g.arc(ox, 12, r1, -44, 44), { n: "w1", role: D, on: "frame" }),
        line(g.arc(ox, 12, r2, -38, 38), { n: "w2", role: D, on: "frame" }),
      ];
    },
  },
  "protocol-ws": {
    label: "WebSocket",
    key: "square",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const a = fill ? 1.65 : 1.75;
      const x0 = 8;
      const x1 = 16;
      const y1 = 9;
      const y2 = 15;
      return [
        shell(g.box(3, 3, 18, 18, 4.25), { n: "frame", role: P }),
        line(
          g.seg(x0, y1, x1, y1) +
            g.pl([
              [x1 - a, y1 - a],
              [x1, y1],
              [x1 - a, y1 + a],
            ]),
          { n: "top", role: D, on: "frame" },
        ),
        line(
          g.seg(x1, y2, x0, y2) +
            g.pl([
              [x0 + a, y2 - a],
              [x0, y2],
              [x0 + a, y2 + a],
            ]),
          { n: "bot", role: D, on: "frame" },
        ),
      ];
    },
  },
  "protocol-markdown": {
    label: "Markdown",
    key: "landscape",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const top = 9;
      const bot = 15;
      const tip = fill ? 1.55 : 1.65;
      return [
        shell(g.box(2, 4, 20, 16, 4), { n: "frame", role: P }),
        line(
          g.pl([
            [6, bot],
            [6, top],
            [9, 12],
            [12, top],
            [12, bot],
          ]),
          { n: "m", role: D, on: "frame" },
        ),
        line(
          g.seg(16, top, 16, bot) +
            g.pl([
              [16 - tip, bot - tip],
              [16, bot],
              [16 + tip, bot - tip],
            ]),
          { n: "down", role: D, on: "frame" },
        ),
      ];
    },
  },
  "circle-user": {
    label: "圆形用户",
    key: "circle",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const rOut = 10 - g.h;
      const sx = 6.3;
      const sy = 12 + Math.sqrt(rOut * rOut - sx * sx);
      const head = fill
        ? solid(g.circ(12, 9.3, 2.75), { n: "head", role: D, on: "ring" })
        : shell(g.ring(12, 9.4, 3.4), { n: "head", role: D, on: "ring" });
      const shoulder = fill
        ? solid(
            `M${n(12 - sx)} ${n(sy)}A6.4 5.2 0 0 1 ${n(12 + sx)} ${n(sy)}A${n(rOut)} ${n(rOut)} 0 0 1 ${n(12 - sx)} ${n(sy)}Z`,
            { n: "body", role: D, on: "ring" },
          )
        : line(`M${n(12 - sx)} ${n(sy)}A6.4 5.2 0 0 1 ${n(12 + sx)} ${n(sy)}`, {
            n: "body",
            role: D,
            on: "ring",
          });
      return [
        shell(g.ring(12, 12, 10), { n: "ring", role: P }),
        head,
        shoulder,
      ];
    },
  },
};

const STROKE_WIDTH = 2;
for (const [name, def] of Object.entries(CUSTOM_ICONS)) {
  if (name === "tag-plus" || name === "tag-x") continue;
  const px = audit(def, STROKE_WIDTH);
  const pk = pokes(def, STROKE_WIDTH);
  if (px.length || pk.length) {
    throw new Error(
      `Custom Kubai icon "${name}" failed geometry audit: pixel=${JSON.stringify(px)} poke=${JSON.stringify(pk)}`,
    );
  }
}

const POOL = { ...ALL, ...CUSTOM_ICONS };
const TONES = {
  dark: "currentColor",
  light: "__KUBAI_LIGHT__",
  fill: "__KUBAI_FILL__",
};

function innerSvg(sourceName, variant, idPrefix) {
  const def = POOL[sourceName];
  if (!def) throw new Error(`Missing Kubai Line icon: ${sourceName}`);
  const opts = {
    s: STROKE_WIDTH,
    variant,
    color: "currentColor",
    tones: TONES,
    size: 24,
    id: idPrefix,
  };
  const svg = render(def, opts);
  const m = svg.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/);
  if (!m) throw new Error(`Unexpected SVG output for ${sourceName}`);
  return m[1];
}

// Every functional icon key maps to a strictly unique Kubai Line source icon.
const iconMap = {
  // Brand & window chrome
  "brand-locapi": "brand-locapi",
  "window-minimize": "window-minimize",
  "window-maximize": "window-maximize",
  "window-restore": "window-restore",

  // Primary navigation rail (single key each, paired outline/fill via DualGlyph)
  "nav-recent": "clock",
  "nav-apis": "square-code",
  "nav-docs": "file-text",
  "nav-dictionary": "book-a",
  "nav-settings": "settings",
  "nav-git": "git-branch",
  "nav-trash": "recycle-bin",

  // Protocols (each protocol has its own bespoke icon)
  "protocol-http": "globe",
  "protocol-sse": "protocol-sse",
  "protocol-ws": "protocol-ws",
  "protocol-socketio": "protocol-socketio",
  "protocol-grpc": "protocol-grpc",
  "protocol-graphql": "protocol-graphql",
  "protocol-tcp": "plug-zap",
  "protocol-markdown": "protocol-markdown",

  // Layout, editor & response tools
  "workspace-stack": "panel-bottom",
  "workspace-split": "columns-2",
  "editor-expand": "fullscreen",
  "doc-edit-only": "square-pen",
  "doc-split": "square-split-horizontal",
  preview: "eye",
  hide: "eye-off",
  "panel-collapse": "panel-right-close",
  "panel-expand": "panel-right-open",
  "wrap-text": "wrap-text",
  "response-inspect": "clipboard-check",
  "format-json": "sparkles",
  "minify-json": "chevrons-down-up",
  "visual-edit": "layout-template",
  "field-desc": "notebook-text",

  // Dynamic value helpers & protocol tools
  "helper-variable": "variable",
  "helper-mock": "wand-sparkles",
  "helper-fixed": "type-square",
  "helper-function": "function",
  "protocol-tools": "toolbox",
  "protocol-capture": "radio-tower",

  // Project, folder, import & export
  "project-hero": "folder-kanban",
  "project-switch": "folders",
  folder: "folder",
  "folder-open": "folder-open",
  "folder-add": "folder-plus",
  "folder-move": "folder-symlink",
  "import-project": "import",
  "export-project": "export",
  "batch-export": "file-output",
  "import-curl": "square-terminal",
  "import-paste": "clipboard-paste",
  "import-file": "file-input",
  "import-directory": "folder-input",
  "import-backup": "package",
  "import-har": "file-archive",
  "import-openapi": "file-diff",
  "upload-body": "cloud-upload",
  "schema-smart-import": "file-scan",
  "generate-code": "file-code",
  "json-file": "file-type",

  // Request, schema, cases, dictionary & models
  send: "send",
  save: "save",
  "copy-request": "copy",
  delete: "trash",
  edit: "pencil",
  "request-desc": "notebook-pen",
  "design-params": "list-todo",
  "design-responses": "file-check",
  "recent-examples": "braces",
  "recent-sent": "send-horizontal",
  "version-history": "history",
  "date-time": "calendar-clock",
  "batch-status": "circle-dot-dashed",
  "tag-add": "tag-plus",
  "tag-remove": "tag-x",
  filter: "filter",
  "table-columns": "layout-grid",
  dictionary: "book-open-text",
  "dictionary-add": "book-plus",
  database: "database",
  model: "layers",
  "model-add": "layers-plus",
  "plan-play": "workflow",
  "case-run": "play-circle",
  "case-add": "file-plus",
  "case-data": "file-spreadsheet",
  "case-report": "file-chart",
  share: "share-2",
  "doc-access": "file-lock",
  "load-empty": "circle-gauge",
  "body-empty": "inbox",
  rocket: "rocket",
  "user-circle": "circle-user",

  // Settings & preferences
  appearance: "palette",
  proxy: "network",
  certificate: "shield-check",
  "after-send": "inbox-arrow-down",
  extensions: "puzzle",
  mcp: "cable",
  "global-settings": "sliders",
  "env-manage": "server",
  "field-settings": "sliders-vertical",
  "project-basic": "file-sliders",
  "project-mock": "flask",
  "project-resources": "library",
  transfer: "arrow-left-right",
  "more-settings": "wrench",
  "theme-sun": "sun",
  "theme-moon": "moon",

  // Standard UI controls & status
  add: "plus",
  "add-circle": "circle-plus",
  close: "x",
  more: "more-horizontal",
  search: "search",
  locate: { outline: "locate", fill: "locate-fixed" },
  restart: "rotate-cw",
  "external-link": "external-link",
  cookie: "cookie",
  image: "image",
  info: "info",
  "status-warning": "triangle-alert",
  "status-danger": "octagon-alert",
  "status-check": "circle-check",
  check: "check",
  "chevron-down": "chevron-down",
  "chevron-left": "chevron-left",
  "chevron-right": "chevron-right",
  "arrow-up": "arrow-up",
  "arrow-down": "arrow-down",
  "arrow-right": "arrow-right",
  asterisk: "asterisk",
  "settings-license": "lock",
  "settings-back": "undo-2",
  "settings-upload": "upload",
  "drag-handle": "grip-vertical",
};

// Enforce strict 1-to-1 uniqueness: no two distinct icon keys may share the same underlying icon.
const seenSources = new Map();
for (const [key, spec] of Object.entries(iconMap)) {
  const src = typeof spec === "string" ? spec : `${spec.outline}|${spec.fill}`;
  if (seenSources.has(src)) {
    throw new Error(
      `Duplicate icon source "${src}" shared by "${seenSources.get(src)}" and "${key}"`,
    );
  }
  seenSources.set(src, key);
}

const markdownMap = {
  heading: "heading",
  bold: "bold",
  italic: "italic",
  quote: "quote",
  link: "link-2",
  image: "image",
  code: "code",
  block: "square-code",
  bullet: "list",
  number: "list-ordered",
  strike: "strikethrough",
  task: "list-checks",
  table: "table",
};

const uniqueBodies = new Map();
const poolList = [];
function intern(body) {
  let idx = uniqueBodies.get(body);
  if (idx === undefined) {
    idx = poolList.length;
    uniqueBodies.set(body, idx);
    poolList.push(body);
  }
  return idx;
}

const resolvedIcons = {};
for (const [key, spec] of Object.entries(iconMap)) {
  const cfg =
    typeof spec === "string"
      ? { outline: spec, fill: spec }
      : { outline: spec.outline, fill: spec.fill };
  const safeId = `ki-${cfg.outline.replace(/[^a-z0-9]/gi, "")}`;
  const oi = intern(innerSvg(cfg.outline, "outline", `${safeId}o`));
  const fi = intern(innerSvg(cfg.fill, "fill", `${safeId}f`));
  const si = intern(innerSvg(cfg.outline, "solid-tint", `${safeId}s`));
  const di = intern(innerSvg(cfg.outline, "line-duo", `${safeId}d`));
  resolvedIcons[key] = [oi, fi, si, di];
}

const resolvedMarkdown = {};
for (const [key, sourceName] of Object.entries(markdownMap)) {
  const safeId = `km-${sourceName.replace(/[^a-z0-9]/gi, "")}`;
  const oBody = innerSvg(sourceName, "outline", `${safeId}o`);
  const fBody = innerSvg(sourceName, "fill", `${safeId}f`);
  resolvedMarkdown[key] = oBody === fBody ? [oBody] : [oBody, fBody];
}

const iconsSource = `// Kubai Line Icons (https://icons.kubai.design/zh/icons/?style=line)
// Generated by scripts/build-kubai-icons.mjs with outline (线性), fill (面性),
// solid-tint (面性填充) and line-duo (线性双色) variants. Zero external runtime or CDN dependency.
const pool = ${JSON.stringify(poolList, null, 2)};
// Each entry is [outlineIdx, fillIdx, solidTintIdx, lineDuoIdx].
const icons = ${JSON.stringify(resolvedIcons, null, 2)};

let maskCounter = 0;

function scopeMasks(body, unique) {
  if (!unique || !body.includes('id="ki-')) return body;
  const tag = "ki" + (++maskCounter) + "-";
  return body.replaceAll('id="ki-', 'id="' + tag).replaceAll("url(#ki-", "url(#" + tag);
}

const variantIndex = {
  outline: 0,
  fill: 1,
  "solid-tint": 2,
  "line-duo": 3,
};

function resolveBody(name, variant) {
  const key = Object.hasOwn(icons, name) ? name : "nav-apis";
  const tuple = icons[key];
  const resolvedVariant = Object.hasOwn(variantIndex, variant) ? variant : "outline";
  const idx = tuple[variantIndex[resolvedVariant]] ?? tuple[0];
  return { body: pool[idx], variant: resolvedVariant };
}

export function icon(name, options) {
  const variant = typeof options === "string" ? options : options?.variant;
  const unique = typeof options === "object" ? options.unique !== false : true;
  const { body, variant: resolvedVariant } = resolveBody(name, variant);
  return \`<svg class="kubai-icon solar-icon" data-icon-variant="\${resolvedVariant}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">\${scopeMasks(body, unique)}</svg>\`;
}

export function dualIcon(name, className = "") {
  const extra = className ? " " + className : "";
  return \`<span class="kubai-dual-icon\${extra}" aria-hidden="true"><span class="kubai-icon-line">\${icon(name, "outline")}</span><span class="kubai-icon-fill">\${icon(name, "fill")}</span></span>\`;
}

export function hasFillVariant(name) {
  const tuple = Object.hasOwn(icons, name) ? icons[name] : null;
  return Boolean(tuple && tuple[1] !== tuple[0]);
}

export function hasIcon(name) {
  return Object.hasOwn(icons, name);
}
`;

const markdownIconsSource = `// Kubai Line Icons (https://icons.kubai.design/zh/icons/?style=line) for the local Markdown formatting toolbar.
// Generated by scripts/build-kubai-icons.mjs with outline & fill variants.
const shapes = ${JSON.stringify(resolvedMarkdown, null, 2)};
let maskCounter = 0;

function scopeMasks(body, unique) {
  if (!unique || !body.includes('id="km-')) return body;
  const tag = "km" + (++maskCounter) + "-";
  return body.replaceAll('id="km-', 'id="' + tag).replaceAll("url(#km-", "url(#" + tag);
}

export function workspaceMarkdownIcon(action, options) {
  if (!Object.hasOwn(shapes, action)) throw Error("未知文档格式图标");
  const variant = typeof options === "string" ? options : options?.variant;
  const unique = typeof options === "object" ? options.unique !== false : true;
  const pair = shapes[action];
  const body = variant === "fill" ? (pair[1] ?? pair[0]) : pair[0];
  return \`<svg class="kubai-icon solar-icon" data-icon-variant="\${variant === "fill" ? "fill" : "outline"}" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">\${scopeMasks(body, unique)}</svg>\`;
}
`;

await writeFile("src/shared/icons.js", iconsSource, "utf8");
await writeFile(
  "src/shared/workspace-markdown-icons.js",
  markdownIconsSource,
  "utf8",
);
console.log(
  `Generated ${Object.keys(resolvedIcons).length} unique UI icons (${poolList.length} shapes across 4 variants) and ${Object.keys(resolvedMarkdown).length} Markdown icons from Kubai Line Icons.`,
);
