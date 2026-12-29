import { parseNativeMockLibrary } from "./manual-mock-call.mjs";
import { fieldExamples, isFieldVariable } from "./shared/mock-field-presets.js";
import {
  parseApipostMockDate,
  parseApipostMockNow,
} from "./apipost-mock-dates.mjs";
import { randomUUID } from "node:crypto";
const types = [
  "any",
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
];
const functions = new Set([
  "ctitle",
  "province",
  "city",
  "address",
  "county",
  "cparagraph",
  "pick",
  "cname",
  "name",
  "telephone",
  "phone",
  "integer",
  "natural",
  "float",
  "email",
  "url",
  "guid",
  "uuid",
  "boolean",
  "word",
  "string",
  "date",
  "datetime",
  "ip",
  "image",
]);
function alternatives(pattern) {
  const output = [];
  function expand(value) {
    if (output.length >= 32) throw Error("通配符最多32个展开选项");
    let start = -1;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === "\\") {
        i++;
        continue;
      }
      if (value[i] === "{") {
        start = i;
        break;
      }
    }
    if (start < 0) {
      output.push(value);
      return;
    }
    const end = value.indexOf("}", start + 1);
    if (end < 0 || value.slice(start + 1, end).includes("{"))
      throw Error("通配符花括号无效");
    for (const part of value.slice(start + 1, end).split(","))
      expand(value.slice(0, start) + part + value.slice(end + 1));
  }
  expand(pattern);
  return output;
}
export function compilePattern(pattern, exact = false) {
  if (typeof pattern !== "string" || !pattern || pattern.length > 200)
    throw Error("通配符须为1–200字符");
  if (exact) return [[...pattern].map((value) => ({ kind: "literal", value }))];
  return alternatives(pattern).map((value) => {
    const tokens = [],
      symbols = [...value];
    for (let i = 0; i < symbols.length; i++) {
      const c = symbols[i];
      if (c === "*") {
        if (tokens.at(-1)?.kind !== "star") tokens.push({ kind: "star" });
      } else if (c === "?") tokens.push({ kind: "any" });
      else if (c === "\\") {
        if (++i >= symbols.length) throw Error("通配符转义不完整");
        tokens.push({ kind: "literal", value: symbols[i] });
      } else if (c === "[") {
        const end = symbols.indexOf("]", i + 1);
        if (end < 0) throw Error("通配符方括号不完整");
        let chars = symbols.slice(i + 1, end),
          negate = chars[0] === "!";
        if (negate) chars = chars.slice(1);
        if (!chars.length) throw Error("通配符字符集为空");
        const ranges = [];
        for (let j = 0; j < chars.length; j++) {
          const low = chars[j].codePointAt(0);
          if (chars[j + 1] === "-" && j + 2 < chars.length) {
            const high = chars[j + 2].codePointAt(0);
            if (low > high) throw Error("通配符范围无效");
            ranges.push([low, high]);
            j += 2;
          } else ranges.push([low, low]);
        }
        tokens.push({ kind: "class", negate, ranges });
        i = end;
      } else tokens.push({ kind: "literal", value: c });
    }
    return tokens;
  });
}
export function matchCompiled(patterns, name, budget, utf16 = false) {
  if (typeof name !== "string" || name.length > 200) return false;
  const chars = utf16 ? name.split("") : [...name];
  return patterns.some((tokens) => {
    let previous = new Uint8Array(chars.length + 1);
    previous[0] = 1;
    for (const token of tokens) {
      const next = new Uint8Array(chars.length + 1);
      if (token.kind === "star") next[0] = previous[0];
      for (let j = 1; j <= chars.length; j++) {
        if (--budget.remaining < 0) throw Error("Mock字段匹配超过计算预算");
        if (token.kind === "star") next[j] = previous[j] || next[j - 1];
        else {
          const code = chars[j - 1].codePointAt(0);
          const matches =
            token.kind === "any" ||
            (token.kind === "literal"
              ? token.value === chars[j - 1]
              : token.ranges.some(
                  ([low, high]) => code >= low && code <= high,
                ) !== token.negate);
          next[j] = previous[j - 1] && matches ? 1 : 0;
        }
      }
      previous = next;
    }
    return previous[chars.length] === 1;
  });
}
export function matchesFieldPattern(pattern, name) {
  return matchCompiled(compilePattern(pattern), name, { remaining: 2000000 });
}
export function expression(source) {
  if (typeof source !== "string" || source.length > 200)
    throw Error("Mock表达式最多200字符");
  if (!source.startsWith("@")) {
    try {
      return { literal: JSON.parse(source) };
    } catch {
      return { literal: source };
    }
  }
  const match = source.match(/^@([A-Za-z]+)(?:\(([\s\S]*)\))?$/);
  if (!match || !functions.has(match[1].toLowerCase()))
    throw Error("不支持的Mock函数");
  const name = match[1].toLowerCase();
  let args;
  try {
    // Accept a single quoted Mock.js string without executing expressions.
    const token = (match[2] || "").trim();
    args = /^'[^'\\\r\n]*'$/.test(token)
      ? [token.slice(1, -1)]
      : JSON.parse("[" + token + "]");
  } catch {
    throw Error("Mock参数使用JSON字面量，字符串使用双引号");
  }
  if (name === "pick") {
    if (
      args.length !== 1 ||
      !Array.isArray(args[0]) ||
      !args[0].length ||
      !args[0].every(
        (v) =>
          ["string", "number", "boolean"].includes(typeof v) &&
          (typeof v !== "number" || Number.isFinite(v)),
      )
    )
      throw Error("请选择非空的简单值数组");
    return { name, args };
  }
  if (
    args.length &&
    ((["image", "email", "url"].includes(name) &&
      typeof args[0] !== "string") ||
      (name === "image" && !/^[1-9]\d{0,3}x[1-9]\d{0,3}$/.test(args[0])) ||
      (name === "url" && !["http", "https"].includes(args[0])) ||
      (name === "email" && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(args[0])))
  )
    throw Error("Mock函数参数无效");
  const max = ["integer", "natural", "string"].includes(name)
    ? 2
    : name === "float"
      ? 4
      : ["word", "date", "datetime", "image", "email", "url"].includes(name)
        ? 1
        : 0;
  if (
    args.length > max ||
    args.some((value) => value !== null && typeof value === "object")
  )
    throw Error("Mock函数参数不支持");
  if (["integer", "natural", "float"].includes(name)) {
    if (
      args
        .slice(0, 2)
        .some(
          (value) => typeof value !== "number" || !Number.isFinite(value),
        ) ||
      (args.length >= 2 && args[0] > args[1])
    )
      throw Error("Mock数值参数无效");
    if (
      args
        .slice(2)
        .some((value) => !Number.isInteger(value) || value < 0 || value > 6) ||
      (args.length === 4 && args[2] > args[3])
    )
      throw Error("Mock小数位须为0–6");
  }
  if (["word", "string"].includes(name) && args.length) {
    const [pool, length] = args.length === 2 ? args : [undefined, args[0]];
    if (
      args.length === 2 &&
      (typeof pool !== "string" || !pool || !pool.isWellFormed())
    )
      throw Error("Mock字符池须为非空文本");
    if (!Number.isInteger(length) || length < 0 || length > 1000)
      throw Error("Mock字符串长度须为0–1000");
  }
  if (
    ["date", "datetime"].includes(name) &&
    args.length &&
    ![
      "yyyyMMdd",
      "T",
      "yyyy-MM-dd",
      "YYYY-MM-DD",
      "yyyy-MM-dd HH:mm:ss",
      "YYYY-MM-DD HH:mm:ss",
      "iso",
    ].includes(args[0])
  )
    throw Error("不支持的Mock日期格式");
  return { name, args };
}
function maskNativeClasses(value) {
  let valid = true;
  const masked = value.replace(/\[([^\[\]]*)\]/g, (_match, body) => {
    if (!/^!?([A-Za-z0-9_]+|[a-z]-[a-z]|[A-Z]-[A-Z]|[0-9]-[0-9])$/.test(body))
      valid = false;
    return "x";
  });
  return valid ? masked : "";
}
function nativeWildcardPattern(pattern) {
  const masked = maskNativeClasses(pattern);
  if (pattern.length > 100 || !/^[A-Za-z0-9_.*?{},-]+$/.test(masked))
    return false;
  let valid = true;
  const remaining = masked.replace(/\{([^{}]*)\}/g, (_match, body) => {
    const parts = body.split(",");
    if (parts.length < 2 || parts.some((part) => !part)) valid = false;
    return "x";
  });
  if (!valid || /[{},]/.test(remaining)) return false;
  return alternatives(pattern).every(
    (value) =>
      /^[A-Za-z_*?][A-Za-z0-9_.*?-]{0,99}$/.test(maskNativeClasses(value)) &&
      !value.includes("**"),
  );
}
export function nativeNumericExpression(value, type) {
  if (typeof value !== "string" || value.length > 200)
    throw Error("原版数值Mock表达式最多200字符");
  const builtin = /^@(timestamp|randomInt)(?:\(\s*\))?$/.exec(value);
  if (builtin)
    return {
      name:
        builtin[1] === "timestamp" ? "native-timestamp" : "native-random-int",
      args: [],
    };
  if (
    !/^@(integer|natural)\(\s*-?\d+\s*,\s*-?\d+\s*\)$/.test(value) &&
    !(
      type === "number" &&
      /^@float\(\s*-?\d+\s*,\s*-?\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(value)
    )
  )
    throw Error(
      "原版数值Mock仅支持受限integer/natural/float或无参数timestamp/randomInt",
    );
  const values = value
    .slice(value.indexOf("(") + 1, -1)
    .split(",")
    .map(Number);
  if (
    values.some(
      (value) => !Number.isSafeInteger(value) || Math.abs(value) > 1e12,
    ) ||
    values[0] > values[1] ||
    (value.startsWith("@natural") && values[0] < 0) ||
    (value.startsWith("@float") &&
      (values.slice(0, 2).some((value) => Math.abs(value) > 1e6) ||
        values.slice(2).some((value) => value < 0 || value > 6) ||
        values[2] > values[3]))
  )
    throw Error("Apipost自定义Mock数值范围无效");
  return expression(value);
}
export function nativeStringExpression(value) {
  const library = parseNativeMockLibrary(value);
  if (library) return { name: "native-library", args: library };
  const match =
    typeof value === "string" &&
    Buffer.byteLength(value, "utf8") <= 4096 &&
    /^@(string|pick|character|char|word|title|sentence|paragraph|date|time|datetime|now|guid|uuid|isoTimestamp)(?:\(([\s\S]*)\))?$/.exec(
      value,
    );
  let args;
  try {
    args = match && JSON.parse("[" + (match[2] ?? "") + "]");
  } catch {}
  if (match && ["guid", "uuid"].includes(match[1])) {
    if (!Array.isArray(args) || args.length)
      throw Error("原版UUID Mock不支持参数");
    return { name: "uuid", args: [] };
  }
  if (match && match[1] === "isoTimestamp") {
    if (!Array.isArray(args) || args.length)
      throw Error("原版isoTimestamp Mock不支持参数");
    return { name: "native-iso-timestamp", args: [] };
  }
  if (match && match[1] === "now")
    return { name: "native-now", args: parseApipostMockNow(args) };
  if (match && ["date", "time", "datetime"].includes(match[1]))
    return {
      name: "native-date",
      args: [parseApipostMockDate(match[1], args)],
    };
  if (match && ["title", "sentence", "paragraph"].includes(match[1])) {
    const limit = match[1] === "paragraph" ? 8 : 32;
    if (
      !Array.isArray(args) ||
      args.length > 2 ||
      args.some(
        (value) => !Number.isSafeInteger(value) || value < 0 || value > limit,
      ) ||
      (args.length === 2 && args[0] > args[1])
    )
      throw Error("原版文本生成数量须为有界整数且范围有序");
    const defaults = match[1] === "sentence" ? [12, 18] : [3, 7];
    return {
      name: "native-text",
      args: [
        match[1],
        ...(args.length ? [args[0], args[1] ?? args[0]] : defaults),
      ],
    };
  }
  if (match && match[1] === "word") {
    if (
      !Array.isArray(args) ||
      args.length > 2 ||
      args.some(
        (value) => !Number.isSafeInteger(value) || value < 0 || value > 64,
      ) ||
      (args.length === 2 && args[0] > args[1])
    )
      throw Error("原版word仅支持0至64的整数长度或有序长度范围");
    return {
      name: "native-word",
      args: args.length ? [args[0], args[1] ?? args[0]] : [3, 10],
    };
  }
  if (match && ["character", "char"].includes(match[1])) {
    if (Array.isArray(args) && !args.length) args = ["undefined"];
    if (
      !Array.isArray(args) ||
      args.length !== 1 ||
      typeof args[0] !== "string" ||
      args[0].length < 1 ||
      args[0].length > 64 ||
      !/^[\x20-\x7e]+$/.test(args[0]) ||
      args[0].includes("@") ||
      ["__proto__", "constructor", "prototype"].includes(args[0].toLowerCase())
    )
      throw Error("原版character/char仅支持一个有界ASCII字符池或已知池别名");
    const lower = "abcdefghijklmnopqrstuvwxyz",
      upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      number = "0123456789",
      symbol = "!@#$%^&*()[]";
    const pools = {
      lower,
      upper,
      number,
      symbol,
      alpha: lower + upper,
      undefined: lower + upper + number + symbol,
    };
    const key = args[0].toLowerCase();
    const pool = Object.hasOwn(pools, key) ? pools[key] : args[0];
    return { name: "native-pick", args: pool.split("") };
  }
  if (match && match[1] === "pick") {
    if (
      !Array.isArray(args) ||
      args.length !== 1 ||
      !Array.isArray(args[0]) ||
      args[0].length < 1 ||
      args[0].length > 64 ||
      args[0].some(
        (value) =>
          typeof value !== "string" ||
          Buffer.byteLength(value, "utf8") > 256 ||
          /[\uD800-\uDFFF]/u.test(value) ||
          value.includes("@"),
      )
    )
      throw Error(
        "原版pick仅支持1至64个有界字符串候选项，不支持嵌套表达式或额外参数",
      );
    return { name: "native-pick", args: args[0] };
  }
  if (match?.[1] === "string" && Array.isArray(args) && !args.length)
    return {
      name: "native-pick",
      args: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split(
        "",
      ),
    };
  if (
    typeof value !== "string" ||
    value.length > 200 ||
    !Array.isArray(args) ||
    ![1, 2, 3].includes(args.length) ||
    typeof args[0] !== "string" ||
    args[0].length < 1 ||
    args[0].length > 64 ||
    !/^[A-Za-z0-9 _.-]+$/.test(args[0]) ||
    args
      .slice(1)
      .some(
        (value) => !Number.isSafeInteger(value) || value < 0 || value > 64,
      ) ||
    args[1] > (args[2] ?? args[1])
  )
    throw Error(
      "原版string仅支持无参数或ASCII字符池与可选0到64整数长度，参数须使用JSON字面量",
    );
  if (args.length === 1)
    return { name: "native-pick", args: args[0].split("") };
  return {
    name: "native-string",
    args: [args[0], args[1], args[2] ?? args[1]],
  };
}
const examples = new Set(fieldExamples.map(({ key }) => key));

// Variable expansion is opt-in so a saved literal starting with $ stays literal.
export function localFieldExpression(rule) {
  if (rule.mockVariable === true) {
    if (!isFieldVariable(rule.mock)) throw Error("未支持的内置字段变量");
    return { name: "field-preset", args: [rule.mock] };
  }
  if (examples.has(rule.mock)) {
    const name = rule.mock.slice(1, rule.mock.indexOf("("));
    if (
      !functions.has(name) ||
      name === "string" ||
      rule.mock === "@county(true)"
    )
      return { name: "field-preset", args: [rule.mock] };
  }
  return expression(rule.mock);
}

export function normalizeMockFieldRules(rules = []) {
  if (!Array.isArray(rules) || rules.length > 100)
    throw Error("字段Mock规则最多100条");
  const ids = new Set();
  let tokens = 0;
  return rules.map((rule) => {
    if (!rule || typeof rule !== "object") throw Error("字段Mock规则无效");
    if (
      rule.mockVariable !== undefined &&
      (typeof rule.mockVariable !== "boolean" ||
        rule.apipostSource !== undefined)
    )
      throw Error("字段规则来源无效");
    if (rule.apipostSource !== undefined) {
      const source = rule.apipostSource;
      if (
        !source ||
        typeof source !== "object" ||
        Array.isArray(source) ||
        Object.keys(source).some(
          (key) => !["projectId", "id", "matchType"].includes(key),
        ) ||
        [source.projectId, source.id].some(
          (value) => typeof value !== "string" || !value || value.length > 200,
        ) ||
        !["integer", "number", "string"].includes(rule.type) ||
        typeof rule.pattern !== "string" ||
        (source.matchType !== undefined && source.matchType !== "wildcard") ||
        !(source.matchType === "wildcard"
          ? nativeWildcardPattern(rule.pattern)
          : /^[A-Za-z_][A-Za-z0-9_.-]{0,99}$/.test(rule.pattern)) ||
        typeof rule.mock !== "string" ||
        !(rule.type === "string"
          ? nativeStringExpression(rule.mock)
          : nativeNumericExpression(rule.mock, rule.type))
      )
        throw Error(
          "Apipost自定义Mock暂仅支持精确或星号/问号/ASCII集合/候选项字段及受限数值或字符串表达式规则",
        );
    }
    const exact = !rule.apipostSource && rule.exact === true;
    const compiled = compilePattern(rule.pattern, exact);
    tokens += compiled.reduce((sum, items) => sum + items.length, 0);
    if (tokens > 20000) throw Error("字段Mock通配符总复杂度超过上限");
    if (rule.apipostSource) {
      if (rule.type === "string") nativeStringExpression(rule.mock);
      else nativeNumericExpression(rule.mock, rule.type);
    } else localFieldExpression(rule);
    const type = rule.type || "any";
    if (!types.includes(type)) throw Error("字段Mock类型无效");
    const id = rule.id || randomUUID();
    if (typeof id !== "string" || id.length > 200 || ids.has(id))
      throw Error("字段Mock标识无效或重复");
    ids.add(id);
    return {
      id,
      name: String(rule.name || rule.pattern).slice(0, 200),
      pattern: rule.pattern,
      ...(exact ? { exact } : {}),
      type,
      mock: rule.mock,
      ...(rule.mockVariable === true ? { mockVariable: true } : {}),
      enabled: rule.enabled !== false,
      ignoreCase: rule.ignoreCase === true,
      ...(rule.apipostSource
        ? { apipostSource: { ...rule.apipostSource } }
        : {}),
    };
  });
}
export function validateMockFieldSettings(settings = {}) {
  if (
    settings.mockSeed !== undefined &&
    (!Number.isInteger(settings.mockSeed) ||
      settings.mockSeed < 0 ||
      settings.mockSeed > 4294967295)
  )
    throw Error("Mock种子须为0–4294967295整数");
  if (
    settings.smartMockBuiltins !== undefined &&
    typeof settings.smartMockBuiltins !== "boolean"
  )
    throw Error("内置Mock开关必须为布尔值");
  return normalizeMockFieldRules(settings.mockFieldRules || []);
}
