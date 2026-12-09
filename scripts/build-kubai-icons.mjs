// Generates zero-dependency inline Kubai Line Icons (https://icons.kubai.design/zh/icons/?style=line)
// bundles with paired outline (线性/unselected) and fill (面性/selected) variants.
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
const [{ ALL }, kit, { notched }, { tidy }, { P, D, n }] = await Promise.all([
  load("icons.mjs"),
  load("kit.mjs"),
  load("variants.mjs"),
  load("tidy.mjs"),
  load("parts.mjs"),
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

// Custom icons drawn following the Kubai Line Skill (24px grid, whole-pixel strokes, paired outline/fill).
const CUSTOM_ICONS = {
  "window-minimize": {
    label: "最小化",
    key: "square",
    draw: () => [line("M5 12H19", { n: "minus", role: P })],
  },
  "window-maximize": {
    label: "最大化",
    key: "square",
    draw: () => [
      line(
        "M7 4H17A3 3 0 0 1 20 7V17A3 3 0 0 1 17 20H7A3 3 0 0 1 4 17V7A3 3 0 0 1 7 4Z",
        {
          n: "frame",
          role: P,
        },
      ),
    ],
  },
  "tag-plus": tidy(notched(badge(ALL.tag, "plus", { label: "添加标签" }))),
  "tag-x": tidy(notched(badge(ALL.tag, "x", { label: "移除标签" }))),
  "protocol-graphql": {
    label: "GraphQL",
    key: "square",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const hexR = 9 / Math.cos(Math.PI / 6);
      const triR = fill ? 4.8 : 5.4;
      const triPts = [0, 1, 2].map((i) => {
        const a = ((-90 + i * 120) * Math.PI) / 180;
        return [12 + triR * Math.cos(a), 12.6 + triR * Math.sin(a)];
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
      const y1 = 9.25;
      const y2 = 14.75;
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
      const top = 9.25;
      const bot = 14.75;
      const tip = fill ? 1.55 : 1.65;
      return [
        shell(g.box(2, 4, 20, 16, 4), { n: "frame", role: P }),
        line(
          g.pl([
            [6.2, bot],
            [6.2, top],
            [9, 12.2],
            [11.8, top],
            [11.8, bot],
          ]),
          { n: "m", role: D, on: "frame" },
        ),
        line(
          g.seg(16.1, top, 16.1, bot) +
            g.pl([
              [16.1 - tip, bot - tip],
              [16.1, bot],
              [16.1 + tip, bot - tip],
            ]),
          { n: "down", role: D, on: "frame" },
        ),
      ];
    },
  },
  "square-braces": {
    label: "变量",
    key: "square",
    draw(g, ctx) {
      const fill = ctx?.variant === "fill";
      const brace = (k) => {
        const x = (v) => n(12 + k * (v - 12));
        const sw = k < 0 ? 1 : 0;
        const inner = fill ? 10.3 : 10.1;
        const mid = fill ? 8.8 : 8.6;
        const tip = fill ? 7.4 : 7.2;
        return `M${x(inner)} 8.2H${x(mid + 0.4)}A1 1 0 0 ${sw} ${x(mid)} 9.2V10.8A1.2 1.2 0 0 ${1 - sw} ${x(tip)} 12A1.2 1.2 0 0 ${1 - sw} ${x(mid)} 13.2V14.8A1 1 0 0 ${sw} ${x(mid + 0.4)} 15.8H${x(inner)}`;
      };
      return [
        shell(g.box(3, 3, 18, 18, 4.25), { n: "window", role: P }),
        line(brace(1), { n: "left", role: D, on: "window" }),
        line(brace(-1), { n: "right", role: D, on: "window" }),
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

const POOL = { ...ALL, ...CUSTOM_ICONS };
const STROKE_WIDTH = 2;

function innerSvg(sourceName, variant, idPrefix) {
  const def = POOL[sourceName];
  if (!def) throw new Error(`Missing Kubai Line icon: ${sourceName}`);
  const svg = render(def, {
    s: STROKE_WIDTH,
    variant,
    color: "currentColor",
    size: 24,
    id: idPrefix,
  });
  const m = svg.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/);
  if (!m) throw new Error(`Unexpected SVG output for ${sourceName}`);
  return m[1];
}

// Each entry is either "kubaiName" (supports both outline & fill)
// or { outline: "name", fill: "name", defaultVariant?: "outline" | "fill" }.
const iconMap = {
  "workspace-stack": "panel-bottom",
  "workspace-split": "columns-2",
  "helper-mock": "wand-sparkles",
  "helper-fixed": "type-square",
  "helper-variable": "square-braces",
  "helper-pane-right": "chevron-right",
  "helper-rail-left": "chevrons-left",
  "editor-expand": "fullscreen",
  "upload-body": "cloud-upload",
  "body-empty": "inbox",
  appearance: "palette",
  search: "search",
  locate: { outline: "locate", fill: "locate-fixed" },
  restart: "rotate-cw",
  "copy-request": "copy",
  folder: "folder",
  "folder-open": "folder-open",
  "folder-add": "folder-plus",
  "folder-badge": { outline: "folder", fill: "folder", defaultVariant: "fill" },
  "folder-move": "folder-input",
  "batch-status": "square-pen",
  "tag-add": "tag-plus",
  "tag-remove": "tag-x",
  "batch-export": "export",
  "import-project": "import",
  "export-project": "export",
  "plan-play": "play-circle",
  brand: { outline: "zap", fill: "zap", defaultVariant: "fill" },
  "↗": { outline: "zap", fill: "zap", defaultVariant: "fill" },
  rocket: "rocket",
  "◷": "clock",
  "▤": "square-code",
  "▧": "file-text",
  "♧": "book-open-text",
  "☷": "list-todo",
  "⚙": "settings",
  settings: "settings",
  "⇄": "arrow-left-right",
  "▥": "database",
  "⑂": "git-branch",
  "♲": "trash",
  "nav-recent-outline": {
    outline: "clock",
    fill: "clock",
    defaultVariant: "outline",
  },
  "nav-recent-filled": {
    outline: "clock",
    fill: "clock",
    defaultVariant: "fill",
  },
  "nav-apis-outline": {
    outline: "square-code",
    fill: "square-code",
    defaultVariant: "outline",
  },
  "nav-apis-filled": {
    outline: "square-code",
    fill: "square-code",
    defaultVariant: "fill",
  },
  "nav-docs-outline": {
    outline: "file-text",
    fill: "file-text",
    defaultVariant: "outline",
  },
  "nav-docs-filled": {
    outline: "file-text",
    fill: "file-text",
    defaultVariant: "fill",
  },
  "nav-dictionary-outline": {
    outline: "book-open-text",
    fill: "book-open-text",
    defaultVariant: "outline",
  },
  "nav-dictionary-filled": {
    outline: "book-open-text",
    fill: "book-open-text",
    defaultVariant: "fill",
  },
  "nav-settings-outline": {
    outline: "settings",
    fill: "settings",
    defaultVariant: "outline",
  },
  "nav-settings-filled": {
    outline: "settings",
    fill: "settings",
    defaultVariant: "fill",
  },
  "nav-git-outline": {
    outline: "git-branch",
    fill: "git-branch",
    defaultVariant: "outline",
  },
  "nav-git-filled": {
    outline: "git-branch",
    fill: "git-branch",
    defaultVariant: "fill",
  },
  "nav-trash-outline": {
    outline: "trash",
    fill: "trash",
    defaultVariant: "outline",
  },
  "nav-trash-filled": {
    outline: "trash",
    fill: "trash",
    defaultVariant: "fill",
  },
  grpc: "cpu",
  socketio: "protocol-socketio",
  "protocol-http": "globe",
  "protocol-sse": "protocol-sse",
  "protocol-ws": "protocol-ws",
  "protocol-socketio": "protocol-socketio",
  "protocol-grpc": "cpu",
  "protocol-graphql": "protocol-graphql",
  "protocol-tcp": "plug-zap",
  "protocol-markdown": "protocol-markdown",
  "import-curl": "square-terminal",
  "import-paste": "clipboard-paste",
  "import-file": "folder-open",
  "theme-sun": "sun",
  "theme-moon": "moon",
  "env-settings": "sliders",
  "curl-code": "square-terminal",
  "user-circle": "circle-user",
  share: "share-2",
  add: "plus",
  "add-circle": "circle-plus",
  close: "x",
  more: "more-horizontal",
  "chevron-down": "chevron-down",
  "chevron-left": "chevron-left",
  "chevron-right": "chevron-right",
  "arrow-up": "arrow-up",
  "arrow-down": "arrow-down",
  "arrow-right": "arrow-right",
  cookie: "cookie",
  dictionary: "book-open-text",
  model: "blocks",
  "model-add": "circle-plus",
  send: "send",
  save: "save",
  info: "info",
  check: "check",
  image: "image",
  edit: "square-pen",
  "external-link": "external-link",
  proxy: "network",
  certificate: "shield-check",
  "after-send": "sparkles",
  extensions: "blocks",
  mcp: "cable",
  "window-minimize": "window-minimize",
  "window-maximize": "window-maximize",
  preview: "eye",
};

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

// Deduplicate underlying shapes into a compact pool so outline & fill reuse identical markup cleanly.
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
      ? { outline: spec, fill: spec, defaultVariant: "outline" }
      : { defaultVariant: "outline", ...spec };
  const safeId = `ki-${cfg.outline.replace(/[^a-z0-9]/gi, "")}`;
  const oBody = innerSvg(cfg.outline, "outline", `${safeId}o`);
  const fBody = innerSvg(cfg.fill, "fill", `${safeId}f`);
  const oi = intern(oBody);
  const fi = intern(fBody);
  if (cfg.defaultVariant === "fill") {
    resolvedIcons[key] = oi === fi ? [fi] : [fi, oi];
  } else {
    resolvedIcons[key] = oi === fi ? [oi] : [oi, fi];
  }
}

const resolvedMarkdown = {};
for (const [key, sourceName] of Object.entries(markdownMap)) {
  const safeId = `km-${sourceName.replace(/[^a-z0-9]/gi, "")}`;
  const oBody = innerSvg(sourceName, "outline", `${safeId}o`);
  const fBody = innerSvg(sourceName, "fill", `${safeId}f`);
  resolvedMarkdown[key] = oBody === fBody ? [oBody] : [oBody, fBody];
}

const iconsSource = `// Kubai Line Icons (https://icons.kubai.design/zh/icons/?style=line)
// Generated by scripts/build-kubai-icons.mjs with paired outline (线性) & fill (面性) variants.
// Zero external runtime or CDN dependency.
const pool = ${JSON.stringify(poolList, null, 2)};
const icons = ${JSON.stringify(resolvedIcons, null, 2)};
const defaultFilled = new Set(${JSON.stringify(
  Object.entries(iconMap)
    .filter(([, s]) => typeof s === "object" && s.defaultVariant === "fill")
    .map(([k]) => k),
)});

let maskCounter = 0;

function scopeMasks(body, unique) {
  if (!unique || !body.includes('id="ki-')) return body;
  const tag = "ki" + (++maskCounter) + "-";
  return body.replaceAll('id="ki-', 'id="' + tag).replaceAll("url(#ki-", "url(#" + tag);
}

function resolveBody(name, variant) {
  const key = Object.hasOwn(icons, name) ? name : "▤";
  const pair = icons[key];
  const isDefaultFill = defaultFilled.has(key);
  let idx = pair[0];
  let resolvedVariant = isDefaultFill ? "fill" : "outline";
  if (variant === "fill") {
    idx = isDefaultFill ? pair[0] : (pair[1] ?? pair[0]);
    resolvedVariant = "fill";
  } else if (variant === "outline") {
    idx = isDefaultFill ? (pair[1] ?? pair[0]) : pair[0];
    resolvedVariant = "outline";
  }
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
  const pair = Object.hasOwn(icons, name) ? icons[name] : null;
  return Boolean(pair && pair.length > 1);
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
  `Generated ${Object.keys(resolvedIcons).length} UI icons (${poolList.length} unique shapes) and ${Object.keys(resolvedMarkdown).length} Markdown icons from Kubai Line Icons.`,
);
