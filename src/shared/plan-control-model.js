import { stepRowField, stepRowSources } from "./plan-step-rows.js";

export const conditionOps = {
  eq: "等于",
  neq: "不等于",
  gt: "大于",
  gte: "大于或等于",
  lt: "小于",
  lte: "小于或等于",
  contains: "包含文本",
  notContains: "不包含文本",
};
export const sources = {
  text: "文本",
  number: "数字",
  true: "布尔 true",
  false: "布尔 false",
  null: "null",
  globals: "全局变量",
  environment: "环境变量",
  runtime: "运行时变量",
  iterationData: "当前数据行字段",
};
const owns = (o, k) => Object.hasOwn(o, k);
const exact = (o, keys) =>
  o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).length === keys.length &&
  keys.every((k) => owns(o, k));
export const isControlStep = (step) =>
  step && ["repeat", "if"].includes(step.type);
function operandFields(o) {
  if (exact(o, ["literal"])) {
    const v = o.literal;
    if (v === null) return { kind: "null", value: "" };
    if (typeof v === "boolean") return { kind: String(v), value: "" };
    if (typeof v === "number" && Number.isFinite(v))
      return { kind: "number", value: String(v) };
    if (typeof v === "string") return { kind: "text", value: v };
  }
  if (
    exact(o, ["scope", "name"]) &&
    ["globals", "environment", "runtime", "iterationData"].includes(o.scope) &&
    typeof o.name === "string"
  )
    return { kind: o.scope, value: o.name };
  return null;
}
export function visualCondition(condition) {
  if (
    !exact(condition, ["op", "left", "right"]) ||
    !owns(conditionOps, condition.op)
  )
    return null;
  const left = operandFields(condition.left),
    right = operandFields(condition.right);
  return left && right ? { op: condition.op, left, right } : null;
}
const defaultCondition = () => ({
  op: "eq",
  left: { literal: true },
  right: { literal: true },
});
function nodes(step) {
  const out = [];
  const visit = (node, path, depth) => {
    if (
      !node ||
      typeof node !== "object" ||
      Array.isArray(node) ||
      depth > 8 ||
      out.length >= 200
    )
      return;
    out.push({ node, path });
    if (isControlStep(node) && Array.isArray(node.steps))
      node.steps.forEach((child, i) => visit(child, [...path, i], depth + 1));
  };
  visit(step, [], 0);
  return out;
}
const key = (path, field) => `${path.join(".") || "root"}:${field}`;
export function visualControlValues(step) {
  const values = {};
  for (const { node, path } of nodes(step)) {
    values[key(path, "name")] = node.name ?? "";
    values[key(path, "enabled")] = node.enabled !== false;
    if (node.type === "repeat") {
      if (!owns(node, "rowsFrom") && !owns(node, "rows"))
        values[key(path, "count")] = String(node.count);
      const runtime = owns(node, "rowsFrom");
      const earlier =
        !path.length &&
        runtime &&
        exact(node.rowsFrom, ["scope", "stepId", "source", "path"]) &&
        node.rowsFrom.scope === "step" &&
        owns(stepRowSources, node.rowsFrom.source);
      const fixed = owns(node, "rows");
      if (
        (!runtime ||
          earlier ||
          (exact(node.rowsFrom, ["name", "scope"]) &&
            node.rowsFrom.scope === "runtime")) &&
        (!fixed || Array.isArray(node.rows)) &&
        !(runtime && fixed)
      ) {
        values[key(path, "useData")] = runtime || fixed;
        values[key(path, "dataSource")] = earlier
          ? "step"
          : runtime
            ? "runtime"
            : "fixed";
        values[key(path, "rowStep")] = node.rowsFrom?.stepId ?? "";
        values[key(path, "rowSource")] =
          node.rowsFrom?.source ?? "responseBody";
        values[key(path, "rowPath")] = node.rowsFrom?.path ?? "";
        values[key(path, "dataCount")] = String(node.count ?? 1);
        values[key(path, "dataRows")] = fixed
          ? JSON.stringify(node.rows, null, 2)
          : "[{}]";
        values[key(path, "rowVariable")] = node.rowsFrom?.name ?? "";
        values[key(path, "maxRows")] = String(node.maxRows ?? 100);
        values[key(path, "maxRowBytes")] = String(node.maxRowBytes ?? "");
      }
      values[key(path, "intervalMs")] = String(node.intervalMs ?? 0);
    }
    if (!isControlStep(node)) continue;
    const field = node.type === "if" ? "condition" : "untilCondition";
    const c =
        node[field] ?? (node.type === "repeat" ? defaultCondition() : null),
      v = visualCondition(c);
    if (!v) continue;
    if (node.type === "repeat")
      values[key(path, "untilEnabled")] = owns(node, field);
    values[key(path, "op")] = v.op;
    for (const side of ["left", "right"])
      for (const part of ["kind", "value"])
        values[key(path, `${side}.${part}`)] = v[side][part];
  }
  return values;
}
function parseOperand(kind, value) {
  if (kind === "true" || kind === "false") return { literal: kind === "true" };
  if (kind === "null") return { literal: null };
  if (kind === "number") {
    let number;
    try {
      number = JSON.parse(value);
    } catch {
      throw Error("条件数字须填写有效的有限数字");
    }
    if (typeof number !== "number" || !Number.isFinite(number))
      throw Error("条件数字须填写有效的有限数字");
    return { literal: number };
  }
  if (kind === "text") {
    if (
      !value ||
      !value.isWellFormed() ||
      new TextEncoder().encode(value).length > 8192
    )
      throw Error("条件文本须为1至8192 UTF-8字节");
    return { literal: value };
  }
  if (
    !["globals", "environment", "runtime", "iterationData"].includes(kind) ||
    !value.trim() ||
    value.length > 200 ||
    !value.isWellFormed() ||
    ["__proto__", "prototype", "constructor"].includes(value)
  )
    throw Error("条件变量来源或名称无效");
  return { scope: kind, name: value };
}
function parseCondition(values, path) {
  const op = values[key(path, "op")];
  if (!owns(conditionOps, op)) throw Error("条件操作无效");
  const left = parseOperand(
      values[key(path, "left.kind")],
      values[key(path, "left.value")],
    ),
    right = parseOperand(
      values[key(path, "right.kind")],
      values[key(path, "right.value")],
    );
  const literals = [left, right]
    .filter((x) => owns(x, "literal"))
    .map((x) => x.literal);
  if (
    literals.length === 2 &&
    (typeof literals[0] !== typeof literals[1] ||
      (literals[0] === null) !== (literals[1] === null))
  )
    throw Error("条件两侧类型必须一致，不会自动转换文本和数字");
  if (
    ["gt", "gte", "lt", "lte"].includes(op) &&
    literals.some((x) => typeof x !== "number")
  )
    throw Error("顺序比较只支持数字");
  if (
    ["contains", "notContains"].includes(op) &&
    literals.some((x) => typeof x !== "string")
  )
    throw Error("包含比较只支持文本");
  return { op, left, right };
}
function integer(value, min, max, label) {
  if (!/^\d+$/.test(value)) throw Error(`${label}须为${min}至${max}的整数`);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw Error(`${label}须为${min}至${max}的整数`);
  return n;
}
function parseRows(input) {
  if (
    typeof input !== "string" ||
    input.length > 4 * 1024 * 1024 ||
    new TextEncoder().encode(input).length > 4 * 1024 * 1024
  )
    throw Error("循环数据不能超过 4MiB");
  let rows;
  try {
    rows = JSON.parse(input);
  } catch {
    throw Error("固定值须为有效的 JSON 对象数组");
  }
  if (
    !Array.isArray(rows) ||
    rows.length < 1 ||
    rows.length > 100 ||
    rows.some((row) => !row || typeof row !== "object" || Array.isArray(row))
  )
    throw Error("固定值须包含 1 至 100 行 JSON 对象");
  const visit = (value, depth) => {
    if (
      depth > 32 ||
      (typeof value === "number" &&
        (!Number.isFinite(value) || Object.is(value, -0)))
    )
      throw Error("数据行须为有限深度的 JSON 数据");
    if (!value || typeof value !== "object") return;
    for (const field of Object.keys(value)) {
      if (["__proto__", "prototype", "constructor"].includes(field))
        throw Error("数据行字段无效");
      visit(value[field], depth + 1);
    }
  };
  for (const row of rows) visit(row, 0);
  return rows;
}
function editRepeatData(node, path, values, changed) {
  const get = (field) => values[key(path, field)];
  if (
    ![
      "useData",
      "dataSource",
      "dataRows",
      "rowVariable",
      "rowStep",
      "rowSource",
      "rowPath",
      "maxRows",
      "maxRowBytes",
      "dataCount",
    ].some(changed)
  )
    return;
  if (get("useData") === false) {
    if (!changed("useData")) return;
    delete node.rows;
    delete node.rowsFrom;
    delete node.maxRows;
    delete node.maxRowBytes;
    node.count = integer(get("dataCount"), 1, 100, "循环次数");
    return;
  }
  if (get("useData") !== true) throw Error("测试数据设置无效");
  if (get("dataSource") === "fixed") {
    if (!changed("useData") && !changed("dataSource") && !changed("dataRows"))
      return;
    const rows = parseRows(get("dataRows"));
    delete node.rowsFrom;
    delete node.maxRows;
    delete node.maxRowBytes;
    node.rows = rows;
    node.count = rows.length;
    return;
  }
  if (!["runtime", "step"].includes(get("dataSource")))
    throw Error("循环数据源无效");
  if (
    get("untilEnabled") ||
    (owns(node, "untilCondition") && !changed("untilEnabled"))
  )
    throw Error("使用运行时数据前请先关闭提前结束条件");
  delete node.rows;
  delete node.count;
  if (get("dataSource") === "step") {
    const stepId = get("rowStep"),
      source = get("rowSource");
    if (
      path.length ||
      typeof stepId !== "string" ||
      !stepId ||
      !owns(stepRowSources, source)
    )
      throw Error("请选择前序 HTTP 步骤和提取来源");
    const field = stepRowField(source);
    const expression = field === "none" ? "" : get("rowPath").trim();
    if (field === "name" && !expression) throw Error("请填写提取参数名");
    node.rowsFrom = { scope: "step", stepId, source, path: expression };
  } else {
    node.rowsFrom = parseOperand("runtime", get("rowVariable"));
  }
  node.maxRows = integer(get("maxRows"), 1, 100, "最大行数");
  if (get("maxRowBytes") === "") delete node.maxRowBytes;
  else
    node.maxRowBytes = integer(get("maxRowBytes"), 1, 524288, "每行字节上限");
}
export function applyVisualControls(step, supplied, clone = structuredClone) {
  const before = visualControlValues(step),
    values = { ...before, ...supplied },
    candidate = clone(step);
  for (const { node, path } of nodes(candidate)) {
    const changed = (field) =>
      owns(before, key(path, field)) &&
      values[key(path, field)] !== before[key(path, field)];
    if (changed("name")) node.name = String(values[key(path, "name")]);
    if (changed("enabled")) {
      if (typeof values[key(path, "enabled")] !== "boolean")
        throw Error("启用状态无效");
      node.enabled = values[key(path, "enabled")];
    }
    if (node.type === "repeat") editRepeatData(node, path, values, changed);
    if (changed("count") && !values[key(path, "useData")])
      node.count = integer(values[key(path, "count")], 1, 100, "循环次数");
    if (changed("intervalMs"))
      node.intervalMs = integer(
        values[key(path, "intervalMs")],
        0,
        10000,
        "循环间隔",
      );
    if (!isControlStep(node)) continue;
    const field = node.type === "if" ? "condition" : "untilCondition";
    if (
      !visualCondition(
        node[field] ?? (node.type === "repeat" ? defaultCondition() : null),
      )
    )
      continue;
    const conditionChanged = [
      "op",
      "left.kind",
      "left.value",
      "right.kind",
      "right.value",
    ].some(changed);
    if (node.type === "repeat") {
      if (
        changed("untilEnabled") &&
        typeof values[key(path, "untilEnabled")] !== "boolean"
      )
        throw Error("提前结束状态无效");
      if (values[key(path, "untilEnabled")] === false) {
        if (changed("untilEnabled")) delete node.untilCondition;
        continue;
      }
    }
    if (conditionChanged || changed("untilEnabled"))
      node[field] = parseCondition(values, path);
  }
  return candidate;
}

export { nodes as controlNodes, key as controlKey };
