import {
  createNativeMockEvaluator,
  evaluateNativeMock,
} from "./native-mock-library.mjs";
import {
  compilePattern,
  matchCompiled,
  expression,
  localFieldExpression,
  nativeNumericExpression,
  nativeStringExpression,
  matchesFieldPattern,
  normalizeMockFieldRules,
  validateMockFieldSettings,
} from "./mock-field-rules.mjs";
export {
  matchesFieldPattern,
  normalizeMockFieldRules,
  validateMockFieldSettings,
};
import {
  sampleApipostIsoTimestamp,
  sampleApipostTimestamp,
  sampleApipostMockNow,
  sampleApipostMockDate,
} from "./apipost-mock-dates.mjs";
import {
  responseMediaEntries,
  selectJsonResponseMedia,
  isJsonResponseType,
} from "./shared/response-media.js";
import { sampleFromSchema } from "./schema-sample.mjs";
import { randomUUID } from "node:crypto";
import { builtins } from "./shared/mock-builtins.js";
import { createFieldPresets } from "./mock-field-presets.mjs";
function fieldType(schema) {
  return Array.isArray(schema.type)
    ? schema.type.find((type) => type !== "null") || "null"
    : schema.type;
}
export function validateMockFieldValue(value, schema) {
  const type = fieldType(schema);
  if (value === null) {
    if (
      !type ||
      type === "null" ||
      schema.nullable ||
      (Array.isArray(schema.type) && schema.type.includes("null"))
    )
      return value;
    throw Error("Mock值与字段类型不符");
  }
  const valid =
    !type ||
    (type === "array"
      ? Array.isArray(value)
      : type === "object"
        ? typeof value === "object" && !Array.isArray(value)
        : type === "integer"
          ? Number.isSafeInteger(value)
          : type === "number"
            ? typeof value === "number" && Number.isFinite(value)
            : typeof value === type);
  if (!valid) throw Error("Mock值与字段类型不符");
  if (
    typeof value === "string" &&
    ((schema.minLength !== undefined && [...value].length < schema.minLength) ||
      (schema.maxLength !== undefined && [...value].length > schema.maxLength))
  )
    throw Error("Mock值不满足字符串长度约束");
  if (typeof value === "number") {
    if (
      (schema.minimum !== undefined && value < schema.minimum) ||
      (schema.maximum !== undefined && value > schema.maximum) ||
      (typeof schema.exclusiveMinimum === "number" &&
        value <= schema.exclusiveMinimum) ||
      (typeof schema.exclusiveMaximum === "number" &&
        value >= schema.exclusiveMaximum) ||
      (schema.exclusiveMinimum === true && value <= schema.minimum) ||
      (schema.exclusiveMaximum === true && value >= schema.maximum) ||
      (schema.multipleOf !== undefined &&
        Math.abs(
          value / schema.multipleOf - Math.round(value / schema.multipleOf),
        ) > 1e-8)
    )
      throw Error("Mock值不满足数值约束");
  }
  return value;
}
export function createFieldSampler(
  settings = {},
  { now = Date.now, nativeLibrary = evaluateNativeMock } = {},
) {
  const custom = validateMockFieldSettings(settings);
  const rules = [...custom, ...(settings.smartMockBuiltins ? builtins : [])]
    .filter((rule) => rule.enabled !== false)
    .map((rule) => ({
      ...rule,
      builtin: builtins.includes(rule),
      compiled: compilePattern(
        rule.ignoreCase ? rule.pattern.toLowerCase() : rule.pattern,
        rule.exact,
      ),
      expression: rule.apipostSource
        ? rule.type === "string"
          ? nativeStringExpression(rule.mock)
          : nativeNumericExpression(rule.mock, rule.type)
        : localFieldExpression(rule),
    }));
  const budget = { remaining: 2000000 };
  let seed = (settings.mockSeed ?? 0) >>> 0;
  if (!seed) seed = 0x9e3779b9;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const integer = (min, max) => {
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(max) ||
      min > max ||
      Math.abs(min) > 1e12 ||
      Math.abs(max) > 1e12
    )
      throw Error("Mock数值范围无效或过大");
    return min + Math.floor(random() * (max - min + 1));
  };
  const pick = (values) => values[integer(0, values.length - 1)];
  const word = (length, alphabet = "abcdefghijklmnopqrstuvwxyz") => {
    if (!Number.isInteger(length) || length < 0 || length > 1000)
      throw Error("Mock字符串长度须为0–1000");
    return Array.from({ length }, () => pick(alphabet)).join("");
  };
  const generate = (spec, schema) => {
    if (Object.hasOwn(spec, "literal")) return structuredClone(spec.literal);
    const { name, args } = spec;
    if (["integer", "natural", "float"].includes(name)) {
      const precision =
        name === "float" ? integer(args[2] ?? 2, args[3] ?? args[2] ?? 2) : 0;
      if (precision < 0 || precision > 6) throw Error("Mock小数位须为0–6");
      let min = Math.max(
        args[0] ?? schema.minimum ?? 0,
        schema.minimum ?? -Infinity,
        typeof schema.exclusiveMinimum === "number"
          ? schema.exclusiveMinimum
          : -Infinity,
      );
      let max = Math.min(
        args[1] ?? schema.maximum ?? 100,
        schema.maximum ?? Infinity,
        typeof schema.exclusiveMaximum === "number"
          ? schema.exclusiveMaximum
          : Infinity,
      );
      if (name === "natural") min = Math.max(0, min);
      const step = schema.multipleOf ?? 10 ** -precision;
      if (
        typeof step !== "number" ||
        !Number.isFinite(step) ||
        step <= 0 ||
        (name !== "float" && !Number.isInteger(step))
      )
        throw Error("Mock multipleOf组合请使用明确样例");
      let low = Math.ceil(min / step),
        high = Math.floor(max / step);
      if (
        (schema.exclusiveMinimum === true && low * step === schema.minimum) ||
        (typeof schema.exclusiveMinimum === "number" &&
          low * step === schema.exclusiveMinimum)
      )
        low++;
      if (
        (schema.exclusiveMaximum === true && high * step === schema.maximum) ||
        (typeof schema.exclusiveMaximum === "number" &&
          high * step === schema.exclusiveMaximum)
      )
        high--;
      return Number((integer(low, high) * step).toPrecision(15));
    }
    if (name === "pick") return pick(args[0]);
    if (name === "ctitle" || name === "cparagraph") {
      const title = () =>
        pick(["春日", "城市", "山间", "海边"]) +
        pick(["故事", "生活", "见闻", "时光"]);
      return name === "ctitle"
        ? title()
        : Array.from(
            { length: 3 },
            () =>
              title() +
              "记录了" +
              pick(["旅途中的风景", "日常的小事", "季节的变化"]) +
              "。",
          ).join("");
    }
    if (["province", "city", "county", "address"].includes(name)) {
      const [province, city, county] = pick([
        ["浙江省", "杭州市", "西湖区"],
        ["广东省", "广州市", "天河区"],
        ["江苏省", "南京市", "鼓楼区"],
      ]);
      return {
        province,
        city,
        county,
        address: province + city + county + "示例路" + integer(1, 200) + "号",
      }[name];
    }
    if (name === "cname")
      return (
        pick(["张", "李", "王", "陈", "赵", "林"]) +
        pick(["明", "安", "晨", "小雨", "子宁", "文清"])
      );
    if (name === "name")
      return (
        pick(["Alex", "Sam", "Taylor", "Jordan"]) +
        " " +
        pick(["Lee", "Chen", "Morgan"])
      );
    if (name === "phone" || name === "telephone")
      return "138" + Array.from({ length: 8 }, () => integer(0, 9)).join("");
    if (name === "email")
      return "user" + integer(1, 9999) + "@" + (args[0] ?? "example.test");
    if (name === "url")
      return (args[0] ?? "https") + "://example.test/" + word(8);
    if (name === "ip") return "192.0.2." + integer(1, 254);
    if (name === "boolean") return random() >= 0.5;
    if (name === "string" && args.length === 2)
      return word(args[1], [...args[0]]);
    if (name === "word" || name === "string")
      return word(
        args[0] ??
          Math.min(schema.maxLength ?? 8, Math.max(schema.minLength ?? 0, 8)),
      );
    if (name === "uuid" || name === "guid") {
      const hex = (n) =>
        Array.from({ length: n }, () => pick("0123456789abcdef")).join("");
      return (
        hex(8) +
        "-" +
        hex(4) +
        "-4" +
        hex(3) +
        "-" +
        pick("89ab") +
        hex(3) +
        "-" +
        hex(12)
      );
    }
    if (name === "image") {
      const [width, height] = (args[0] ?? "64x64").split("x");
      return (
        "data:image/svg+xml," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="' +
            width +
            '" height="' +
            height +
            '" viewBox="0 0 64 64"><rect width="64" height="64" fill="#eee"/><circle cx="32" cy="24" r="12" fill="#999"/></svg>',
        )
      );
    }
    const date = new Date(
      Date.UTC(2020, 0, 1) + integer(0, 3652) * 86400000,
    ).toISOString();
    if (args[0] === "T") return Date.parse(date);
    if (args[0] === "yyyyMMdd") return date.slice(0, 10).replaceAll("-", "");
    if (
      args[0] !== undefined &&
      ![
        "yyyy-MM-dd",
        "YYYY-MM-DD",
        "yyyy-MM-dd HH:mm:ss",
        "YYYY-MM-DD HH:mm:ss",
        "iso",
      ].includes(args[0])
    )
      throw Error("不支持的Mock日期格式");
    return args[0] === "iso"
      ? date
      : args[0]?.includes("HH")
        ? date.slice(0, 19).replace("T", " ")
        : name === "date" || args[0]
          ? date.slice(0, 10)
          : date;
  };
  const nativeFloat = (args) => {
    const whole = integer(args[0], args[1]);
    const count = integer(args[2], args[3]);
    let fraction = "";
    for (let i = 0; i < count; i++)
      fraction += integer(i === count - 1 ? 1 : 0, 9);
    return Number(String(whole) + "." + fraction);
  };
  const nativeString = ([pool, min, max]) => {
    const characters = pool.split("");
    const count = Math.min(integer(min, max), characters.length);
    for (let i = 0; i < count; i++) {
      const j = integer(i, characters.length - 1);
      [characters[i], characters[j]] = [characters[j], characters[i]];
    }
    return characters.slice(0, count).join("");
  };
  const nativeText = ([kind, min, max]) => {
    const capitalize = (value) =>
      value.charAt(0).toUpperCase() + value.slice(1);
    const words = (count) =>
      Array.from({ length: count }, () => word(integer(3, 10)));
    const sentence = (count) => capitalize(words(count).join(" ")) + ".";
    const count = integer(min, max);
    const value =
      kind === "paragraph"
        ? Array.from({ length: count }, () => sentence(integer(12, 18))).join(
            " ",
          )
        : kind === "title"
          ? words(count).map(capitalize).join(" ")
          : sentence(count);
    if (Buffer.byteLength(value, "utf8") > 2048)
      throw Error("原版文本生成结果超过2KiB");
    return value;
  };
  const generateNative = (spec, schema) => {
    switch (spec.name) {
      case "native-library":
        return nativeLibrary(spec.args, random);
      case "native-timestamp":
        return sampleApipostTimestamp(now);
      case "native-random-int":
        return integer(0, 1000);
      case "native-iso-timestamp":
        return sampleApipostIsoTimestamp(now);
      case "native-now":
        return sampleApipostMockNow(spec.args, now);
      case "native-date":
        return sampleApipostMockDate(spec.args[0], random, now);
      case "native-text":
        return nativeText(spec.args);
      case "native-word":
        return word(integer(...spec.args));
      case "native-pick":
        return pick(spec.args);
      case "native-string":
        return nativeString(spec.args);
      case "float":
        return nativeFloat(spec.args);
      default:
        return generate(spec, schema);
    }
  };
  const preset = createFieldPresets({
    integer,
    pick,
    generate,
    native: generateNative,
    now,
  });
  const nativeScope = (rule, name, schema, type) => {
    if (
      rule.type !== type ||
      schema.type !== rule.type ||
      (type !== "string" &&
        (schema.minimum !== undefined || schema.maximum !== undefined))
    )
      return false;
    if (rule.apipostSource.matchType === "wildcard") {
      if (name.startsWith(".") || name.includes("/")) return false;
      if (name.includes("\\"))
        throw Error("原版星号Mock规则暂不支持含反斜杠的字段名");
    }
    return true;
  };
  return (name, schema) => {
    if (schema.pattern) throw Error("pattern字段请提供明确example");
    const explicit = schema.mock;
    if (explicit !== undefined)
      return validateMockFieldValue(
        generate(
          typeof explicit === "string"
            ? expression(explicit)
            : { literal: explicit },
          schema,
        ),
        schema,
      );
    if (!name) return undefined;
    const type = fieldType(schema);
    for (const rule of rules)
      if (
        (!rule.apipostSource || nativeScope(rule, name, schema, type)) &&
        (rule.type === "any" ||
          rule.type === type ||
          (rule.type === "number" && type === "integer")) &&
        matchCompiled(
          rule.compiled,
          rule.ignoreCase ? name.toLowerCase() : name,
          budget,
          rule.apipostSource?.matchType === "wildcard",
        )
      ) {
        if (
          rule.apipostSource &&
          rule.type !== "string" &&
          ["exclusiveMinimum", "exclusiveMaximum", "multipleOf"].some(
            (key) => schema[key] !== undefined,
          )
        )
          throw Error(
            "原版数值Mock规则暂不支持排他边界或multipleOf组合，请提供明确example",
          );
        // Built-in defaults must not override an incompatible schema range.
        if (
          rule.builtin &&
          ["number", "integer"].includes(type) &&
          (schema.multipleOf !== undefined ||
            schema.exclusiveMinimum !== undefined ||
            schema.exclusiveMaximum !== undefined ||
            (rule.expression.name === "natural"
              ? Math.ceil(Math.max(1, schema.minimum ?? 1)) >
                Math.floor(Math.min(100, schema.maximum ?? 100))
              : schema.minimum !== undefined || schema.maximum !== undefined))
        )
          return undefined;
        if (rule.expression.name === "field-preset")
          return validateMockFieldValue(
            preset(rule.mock, schema, type),
            schema,
          );
        const value = rule.apipostSource
          ? generateNative(rule.expression, schema)
          : generate(rule.expression, schema);
        let result = value;
        if (!rule.apipostSource) {
          if (
            type === "string" &&
            ["natural", "datetime"].includes(rule.expression.name)
          )
            result = String(value);
          if (
            ["integer", "number"].includes(type) &&
            ["phone", "telephone", "date"].includes(rule.expression.name) &&
            /^\d+$/.test(value)
          )
            result = Number(value);
        }
        return validateMockFieldValue(result, schema);
      }
    return undefined;
  };
}

export function sampleProjectSchema(project, schema) {
  let scope;
  try {
    const components = project.openapiComponents || schema?.components;
    const models = Object.fromEntries(
      (project.dictionary || [])
        .filter((entry) => entry.id && entry.schema !== undefined)
        .map((entry) => [entry.id, entry.schema]),
    );
    const valueForField = createFieldSampler(project.settings || {}, {
      nativeLibrary: (spec, random) => {
        scope ??= createNativeMockEvaluator(random);
        return scope.evaluate(spec);
      },
    });
    return sampleFromSchema(
      schema,
      0,
      {
        ...(schema || {}),
        components: {
          ...components,
          schemas: { ...models, ...components?.schemas },
        },
      },
      {
        valueForField,
        explicitValueForField: (name, node) =>
          typeof node["x-schema-mock"] === "string" &&
          node["x-schema-mock"].trim()
            ? valueForField(name, {
                ...node,
                mock: node["x-schema-mock"].trim(),
              })
            : undefined,
      },
    );
  } finally {
    scope?.dispose();
  }
}

export function schemaMockResponse(project, request) {
  for (const definition of request.responses || []) {
    if (!/^2\d\d$/.test(String(definition.status))) continue;
    let schema, contentType;
    if (definition.schema !== undefined) {
      schema = definition.schema;
      contentType = definition.contentType || "application/json";
    } else {
      const hasSchema = (media) => media.schema !== undefined;
      if (
        !responseMediaEntries(definition.content).some(([, media]) =>
          hasSchema(media),
        )
      )
        continue;
      const selected = selectJsonResponseMedia(definition.content, hasSchema);
      if (selected) [contentType, { schema }] = selected;
    }
    if (!isJsonResponseType(contentType))
      throw Error("自动Schema Mock仅支持JSON响应，请提供显式响应示例");
    return {
      status: Number(definition.status),
      body: JSON.stringify(sampleProjectSchema(project, schema)),
      headers: { "content-type": contentType },
      delayMs: 0,
    };
  }
  return {
    status: 200,
    body: "{}",
    headers: { "content-type": "application/json" },
    delayMs: 0,
  };
}
