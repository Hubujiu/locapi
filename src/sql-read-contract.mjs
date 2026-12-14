import { types } from "node:util";

const IDENTIFIER = "[A-Za-z_][A-Za-z0-9_]{0,29}";
const SELECT_RE = new RegExp(
  `^SELECT (${IDENTIFIER}(?: AS ${IDENTIFIER})?(?:,\\s*${IDENTIFIER}(?: AS ${IDENTIFIER})?)*) FROM (${IDENTIFIER})\\.(${IDENTIFIER})(?: WHERE (.+?))?(?: ORDER BY (.+?))?;?$`,
  "i",
);
const WHERE_PART_RE = new RegExp(
  `^(${IDENTIFIER})\\s*(=|<>|!=|<=|>=|<|>)\\s*:p(0|[1-9][0-9]*)$`,
);
const ORDER_PART_RE = new RegExp(`^(${IDENTIFIER})(?: (ASC|DESC))?$`, "i");

export function readPlainObject(value, keys, fail) {
  if (
    !value ||
    types.isProxy(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    fail();
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (
      typeof key !== "string" ||
      !keys.includes(key) ||
      !Object.hasOwn(d, "value")
    )
      fail();
    out[key] = d.value;
  }
  return out;
}

export function readBoundedText(value, fail, max = 65536) {
  if (
    typeof value !== "string" ||
    !value.isWellFormed() ||
    value.includes("\0") ||
    Buffer.byteLength(value) > max
  )
    fail();
  return value;
}

export function compileParameterizedSelect(inputSql, parameters, fail) {
  const values = parameters ?? [];
  if (
    types.isProxy(values) ||
    !Array.isArray(values) ||
    Object.getPrototypeOf(values) !== Array.prototype ||
    values.length > 64 ||
    Reflect.ownKeys(values).length !== values.length + 1
  )
    fail();
  const binds = {};
  for (let i = 0; i < values.length; i++) {
    const d = Object.getOwnPropertyDescriptor(values, String(i));
    if (!d || !Object.hasOwn(d, "value")) fail();
    const v = d.value;
    if (typeof v === "string") readBoundedText(v, fail, 32767);
    else if (v !== null && !Number.isSafeInteger(v)) fail();
    binds[`p${i}`] = v;
  }
  if (Buffer.byteLength(JSON.stringify(binds)) > 131072) fail();
  const sql = readBoundedText(inputSql, fail, 8192).trim();
  const m = SELECT_RE.exec(sql);
  if (!m) fail();
  const quote = (name) => `"${name.toUpperCase()}"`;
  const columns = m[1].split(/,\s*/).map((c) => c.split(/ AS /i));
  if (
    columns.length > 128 ||
    new Set(columns.map((c) => (c[1] ?? c[0]).toUpperCase())).size !==
      columns.length
  )
    fail();
  const used = new Set();
  let where = "";
  if (m[4]) {
    const parts = m[4].split(/ AND /i);
    if (parts.length > 64) fail();
    where =
      " WHERE " +
      parts
        .map((part) => {
          const p = WHERE_PART_RE.exec(part);
          if (!p || Number(p[3]) >= values.length) fail();
          used.add(Number(p[3]));
          return `${quote(p[1])} ${p[2]} :p${p[3]}`;
        })
        .join(" AND ");
  }
  if (used.size !== values.length) fail();
  let order = "";
  if (m[5]) {
    const parts = m[5].split(/,\s*/);
    if (parts.length > 16) fail();
    order =
      " ORDER BY " +
      parts
        .map((part) => {
          const o = ORDER_PART_RE.exec(part);
          if (!o) fail();
          return `${quote(o[1])} ${(o[2] ?? "ASC").toUpperCase()}`;
        })
        .join(", ");
  }
  return {
    sql,
    schema: m[2],
    table: m[3],
    relation: `${m[2].toUpperCase()}.${m[3].toUpperCase()}`,
    columns,
    columnList: columns
      .map((c) => quote(c[0]) + (c[1] ? ` AS ${quote(c[1])}` : ""))
      .join(", "),
    fromClause: `${quote(m[2])}.${quote(m[3])}`,
    where,
    order,
    binds,
  };
}
