export const shownValue = (value) =>
  typeof value === "string" ? value : JSON.stringify(value);
export const dictionaryNumberRules = {
  string: [
    ["minLength", "最小长度"],
    ["maxLength", "最大长度"],
  ],
  numeric: [
    ["minimum", "最小值"],
    ["maximum", "最大值"],
    ["multipleOf", "倍数"],
  ],
  array: [
    ["minItems", "最小元素个数"],
    ["maxItems", "最大元素个数"],
  ],
};
export const dictionaryFormats = {
  string: [
    "date",
    "date-time",
    "time",
    "duration",
    "idn-email",
    "email",
    "hostname",
    "idn-hostname",
    "ipv4",
    "ipv6",
    "uri",
    "uri-reference",
    "iri",
    "iri-reference",
    "uuid",
    "json-pointer",
    "regex",
    "password",
    "binary",
    "byte",
    "char",
  ],
  integer: [
    "int32",
    "int64",
    "int8",
    "int16",
    "uint8",
    "uint16",
    "uint32",
    "uint64",
    "long",
    "short",
    "byte",
  ],
  number: ["float", "double", "float32", "float64"],
};

export function typedDictionaryValue(raw, type, label) {
  if (type === "string") return raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed === null) return null;
    if (["any", "allOf", "anyOf", "oneOf"].includes(type)) return parsed;
    if (type === "array" && Array.isArray(parsed)) return parsed;
    if (
      type === "object" &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    )
      return parsed;
    if (type === "boolean" && typeof parsed === "boolean") return parsed;
    if (type === "number" && Number.isFinite(parsed)) return parsed;
    if (type === "integer" && Number.isSafeInteger(parsed)) return parsed;
  } catch {}
  throw Error(label + "与所选参数类型不匹配");
}

export function matchesDictionarySearch(entry, query) {
  const text = query.trim().toLowerCase();
  return [entry.key, entry.note, entry.description].some(
    (value) => typeof value === "string" && value.toLowerCase().includes(text),
  );
}

export const builtinParameters = [
  {
    id: "builtin-id",
    key: "id",
    type: "integer",
    description: "唯一标识",
    example: 1,
    note: "内置",
  },
  {
    id: "builtin-name",
    key: "name",
    type: "string",
    description: "名称",
    example: "示例",
    note: "内置",
  },
  {
    id: "builtin-email",
    key: "email",
    type: "string",
    description: "电子邮箱",
    example: "user@example.com",
    note: "内置",
  },
  {
    id: "builtin-page",
    key: "page",
    type: "integer",
    description: "页码",
    default: 1,
    note: "内置",
  },
  {
    id: "builtin-pageSize",
    key: "pageSize",
    type: "integer",
    description: "每页条数",
    default: 20,
    note: "内置",
  },
  ...[
    ["token", "认证令牌"],
    ["password", "密码"],
    ["username", "用户名"],
    ["telephone", "电话号码"],
    ["tel", "电话号码"],
    ["mobile", "手机号码"],
    ["organization", "组织机构"],
    ["account", "账户"],
    ["data", "返回数据"],
    ["msg", "消息说明"],
    ["result", "结果集"],
    ["success", "成功响应"],
    ["error", "错误响应"],
    ["authorization", "授权凭证"],
    ["article_id", "文章 ID"],
    ["date", "日期时间"],
    ["price", "价格", "number"],
  ].map(([key, description, type = "string"]) => ({
    id: "builtin-" + key,
    key,
    description,
    type,
    note: "内置",
  })),
];
export function effectiveParameterDictionary(project) {
  const custom = project.parameterDictionary || [];
  return [
    ...custom,
    ...(project.settings?.builtinDictionary
      ? builtinParameters.filter(
          (entry) =>
            !custom.some(
              (item) => item.key === entry.key && item.type === entry.type,
            ),
        )
      : []),
  ];
}

export function builtinParameterDescription(project, entry) {
  if (!project?.settings?.builtinDictionary || entry?.description) return "";
  const key = typeof entry?.key === "string" ? entry.key.trim() : "";
  if (project.parameterDictionary?.some((item) => item.key === key)) return "";
  return builtinParameters.find((item) => item.key === key)?.description || "";
}

// Refuse ambiguous edits: only insert a new own property in a JSON object.
export function insertDictionaryField(body, entry) {
  let object;
  try {
    object = JSON.parse(body.trim() || "{}");
  } catch {
    throw Error("请先修正请求体 JSON，再插入字典字段");
  }
  if (!object || typeof object !== "object" || Array.isArray(object))
    throw Error("字典字段只能插入 JSON 对象");
  if (Object.hasOwn(object, entry.key))
    throw Error("请求体已有同名字段，未覆盖现有值");
  const value = dictionaryValue(entry);
  Object.defineProperty(object, entry.key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return JSON.stringify(object, null, 2);
}

export function dictionaryValue(entry) {
  if (entry.hints?.constant !== undefined) return entry.hints.constant;
  if (entry.default !== undefined) return entry.default;
  if (entry.example !== undefined) return entry.example;
  if (entry.enum?.length) return entry.enum[0];
  return (
    {
      string: "",
      integer: 0,
      number: 0,
      boolean: false,
      object: {},
      array: [],
    }[entry.type] ?? null
  );
}
