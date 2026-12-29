import {
  clearsResources,
  importPolicyAllows,
  verifyClearPreview,
} from "./import-policies.js";

const countKinds = {
  create: "created",
  update: "updated",
  reuse: "reused",
  skip: "skipped",
  trash: "trashed",
};
export const kindLabels = {
  api: "接口",
  model: "数据模型",
  folder: "目录",
  environment: "环境",
  globals: "项目服务与配置",
};
export const previewFormatTitles = {
  openapi: "预览 Swagger / OpenAPI",
  apipost: "预览 Apipost",
  apifox: "预览 Apifox",
  yapi: "预览 YApi",
  har: "预览 HAR",
  insomnia: "预览 Insomnia",
  apidoc: "预览 Apidoc",
  postman: "预览 Postman",
  markdown: "预览 Markdown 文档",
  curl: "预览 cURL",
  apizza: "预览 Apizza",
  eolink: "预览 Eolink",
  "apipost-directory": "预览 Apipost 本地项目目录",
  auto: "预览导入文件",
};
export const apipostImportKinds = {
  ...kindLabels,
  document: "Markdown 文档",
  case: "接口用例",
  "case-folder": "用例目录",
  "model-folder": "模型目录",
  "protocol-bundle": "关联协议定义",
  "plan-bundle": "执行计划",
  "collection-bundle": "集合配置",
  globals: "项目配置",
  artifacts: "来源目录附属文件",
};
export const actionLabels = {
  create: "新增",
  reuse: "复用",
  update: "更新",
  skip: "跳过",
  trash: "移除",
  block: "冲突",
};
const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
const MAX_FILE = 1024 * 1024;

const formatFileRules = {
  apipost: {
    pattern: /\.json$/i,
    message: "请选择不超过 1 MiB 的本地 Apipost JSON 文件",
  },
  apifox: {
    pattern: /\.json$/i,
    message: "请选择不超过 1 MiB 的本地 Apifox JSON 文件",
  },
  yapi: {
    pattern: /\.json$/i,
    message: "请选择不超过 1 MiB 的本地 YApi JSON 文件",
  },
  har: {
    pattern: /\.(har|json)$/i,
    message: "请选择不超过 1 MiB 的本地 HAR 或 JSON 文件",
  },
  insomnia: {
    pattern: /\.(json|ya?ml)$/i,
    message: "请选择不超过 1 MiB 的本地 Insomnia JSON 或 YAML 文件",
  },
  apidoc: {
    pattern: /\.json$/i,
    message: "请选择不超过 1 MiB 的本地 Apidoc JSON 文件",
  },
  postman: {
    pattern: /\.json$/i,
    limit: 12 * MAX_FILE,
    message: "请选择不超过 12 MiB 的本地 Postman JSON 文件",
  },
  markdown: {
    pattern: /\.(md|markdown)$/i,
    message: "请选择不超过 1 MiB 的本地 Markdown 文件",
  },
  apizza: {
    pattern: /\.json$/i,
    message: "请选择不超过 1 MiB 的本地 Apizza JSON 文件",
  },
  eolink: {
    pattern: /\.(json|export)$/i,
    message: "请选择不超过 1 MiB 的本地 Eolink JSON 或 EXPORT 文件",
  },
  auto: {
    pattern: /\.(json|ya?ml|har)$/i,
    message: "请选择不超过 1 MiB 的本地 JSON、YAML 或 HAR 文件",
  },
  openapi: {
    pattern: /\.(json|ya?ml)$/i,
    message: "请选择不超过 1 MiB 的本地 Swagger / OpenAPI JSON 或 YAML 文件",
  },
};

export async function readDefinitionFileReviewInput(file, format) {
  const rule = formatFileRules[format] || formatFileRules.openapi;
  if (
    !rule.pattern.test(file.name) ||
    file.size < 1 ||
    file.size > (rule.limit ?? MAX_FILE)
  )
    throw Error(rule.message);
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size)
    throw Error("文件读取结果已变化，请重新选择");
  const document = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  return Object.freeze({
    format,
    document:
      format === "markdown"
        ? {
            title: file.name.replace(/\.(md|markdown)$/i, ""),
            content: document.replace(/^\uFEFF/, ""),
          }
        : document,
    selection: Object.freeze({ mode: "all" }),
  });
}

export function assertOpenAPIReview(
  preview,
  revision,
  excluded,
  apipost = false,
  policies,
  project,
  targetFolder = "",
) {
  const receiptInvalid = () => {
    throw Error("预览回执无效或项目版本已变化，请重新加载后预览");
  };
  if (
    preview?.version !== 1 ||
    preview.configRevision !== revision ||
    !validCount(preview.expiresAt) ||
    !Array.isArray(preview.items) ||
    !Array.isArray(preview.blockers) ||
    !Array.isArray(preview.warnings) ||
    typeof preview.noOp !== "boolean" ||
    !preview.counts ||
    preview.items.length > 5000
  )
    receiptInvalid();
  const tallies = Object.fromEntries(
    Object.values(countKinds).map((key) => [key, 0]),
  );
  for (const item of preview.items) {
    if (
      !item ||
      typeof item.kind !== "string" ||
      !Object.hasOwn(actionLabels, item.action)
    )
      receiptInvalid();
    const tally = Object.hasOwn(countKinds, item.action)
      ? countKinds[item.action]
      : null;
    if (tally) tallies[tally]++;
  }
  if (Object.keys(tallies).some((key) => tallies[key] !== preview.counts[key]))
    receiptInvalid();
  if (!preview.blockers.length && !preview.noOp) {
    if (
      typeof preview.token !== "string" ||
      !preview.token ||
      preview.token.length > 4096 ||
      !["createdLineages", "addedSnapshots", "prunedSnapshots"].every((key) =>
        validCount(preview.historyImpact?.[key]),
      )
    )
      receiptInvalid();
  }
  const clear = clearsResources(policies);
  return (
    !preview.blockers.length &&
    !preview.noOp &&
    (tallies.created > 0 || tallies.updated > 0) &&
    (!clear ||
      verifyClearPreview(preview.items, project, policies, targetFolder)) &&
    preview.historyImpact.prunedSnapshots === 0 &&
    preview.items.every(
      (item) =>
        (clear && item.action === "trash") ||
        (Object.hasOwn(apipost ? apipostImportKinds : kindLabels, item.kind) &&
          (excluded?.has(item.key)
            ? item.action === "skip" && item.reason === "not_selected"
            : item.action === "create" ||
              item.action === "reuse" ||
              importPolicyAllows(item, policies))),
    )
  );
}

export function assertOpenAPIApplyReceipt(applied, preview) {
  if (
    !applied ||
    applied.noOp !== false ||
    applied.configRevision !== preview.configRevision + 1 ||
    !validCount(applied.revision) ||
    applied.revision < applied.configRevision ||
    Object.values(countKinds).some(
      (key) => applied.counts?.[key] !== preview.counts[key],
    )
  )
    throw Error("导入回执缺失或版本不匹配");
}

// Only a single direct JSON operation can be unambiguously labeled with
// source metadata; otherwise present the authoritative planned row counts.
function singleOperationHint(document) {
  let source;
  try {
    source = JSON.parse(document.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (!source?.openapi && !source?.swagger) return null;
  const methods = ["get", "post", "put", "patch", "delete", "head", "options"];
  let found;
  for (const [path, item] of Object.entries(source.paths || {})) {
    if (!path.startsWith("/") || !item || typeof item !== "object" || item.$ref)
      return null;
    for (const [method, descriptor] of Object.entries(item)) {
      if (!methods.includes(method)) continue;
      if (found || !descriptor || typeof descriptor !== "object") return null;
      found = {
        method: method.toUpperCase(),
        label:
          typeof descriptor.summary === "string" && descriptor.summary
            ? descriptor.summary
            : path,
      };
    }
  }
  return found && { method: found.method, label: found.label.slice(0, 180) };
}

export function importReviewPresentation(
  preview,
  input,
  scope,
  canApply,
  translate = (value) => value,
) {
  const apipost = input.format !== "openapi";
  const labels = apipost ? apipostImportKinds : kindLabels;
  const groups = new Map();
  for (const row of preview.items) {
    if (!groups.has(row.kind)) groups.set(row.kind, []);
    groups.get(row.kind).push(row);
  }
  const count = (kind) =>
    groups.get(kind)?.filter((row) => row.action !== "trash").length || 0;
  const hint =
    !apipost && count("api") === 1 ? singleOperationHint(input.document) : null;
  const counters = new Map();
  const rows = [
    ...Object.keys(labels).flatMap((kind) => groups.get(kind) || []),
    ...preview.items.filter((item) => !Object.hasOwn(labels, item.kind)),
  ].map((row) => {
    const index = (counters.get(row.kind) || 0) + 1;
    counters.set(row.kind, index);
    const kind = translate(
      Object.hasOwn(labels, row.kind) ? labels[row.kind] : "其他资源",
    );
    const choice = scope?.labels.get(row.key);
    const operation = choice || (row.kind === "api" && hint);
    return {
      row,
      choice: !!choice,
      method:
        row.kind === "api" &&
        typeof row.sourceMethod === "string" &&
        row.sourceMethod
          ? row.sourceMethod
          : operation
            ? (operation.method ?? kind)
            : "",
      name: operation ? operation.label : row.sourceName || kind + " " + index,
    };
  });
  const notice = preview.blockers.length
    ? "发现冲突，未导入任何内容。"
    : preview.noOp
      ? "没有需要导入的变化。"
      : scope
        ? apipost
          ? "只导入所选资源及必要依赖，改变选择后需先更新预览。"
          : "只导入所选接口及必要依赖，改变选择后需先更新预览。"
        : canApply
          ? "本次确认将导入全部计划项，不支持逐项选择。"
          : "该计划包含本安全导入入口不支持的变更，未导入任何内容。";
  return { apipost, rows, count, notice };
}
