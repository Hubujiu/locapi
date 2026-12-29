import { exampleMedia } from "./design-response-model.js";
import { isJsonResponseType, responseMediaEntries } from "./response-media.js";

export const autoMockResponse = { kind: "auto" };
export const mockOperations = [
  ["eq", "等于"],
  ["uneq", "不等于"],
  ["lt", "小于"],
  ["lte", "小于或等于"],
  ["gt", "大于"],
  ["gte", "大于或等于"],
  ["includes", "包含"],
  ["unincludes", "不包含"],
  ["null", "等于空"],
  ["notnull", "不等于空"],
  ["exist", "存在"],
  ["notexist", "不存在"],
  ["regularmatch", "正则匹配"],
  ["belongscollection", "属于集合"],
  ["notbelongscollection", "不属于集合"],
];
export const mockValueOptional = (op) =>
  ["null", "notnull", "exist", "notexist", "exists"].includes(op);

export function mockDefinitionChoices(request) {
  return (request.responses || []).flatMap((definition) => {
    const status = String(definition.status);
    if (!/^[2-5]\d\d$/.test(status)) return [];
    const media = responseMediaEntries(definition.content);
    return (
      media.length
        ? media
        : [[definition.contentType || "application/json", definition]]
    ).map(([contentType, data]) => ({
      value: "definition:" + status + ":" + contentType,
      label:
        (definition.description || status) +
        " (" +
        status +
        ")" +
        (media.length > 1 ? " · " + contentType : ""),
      response: { kind: "definition", status, media: contentType },
      data,
      definition,
    }));
  });
}

export function mockExampleChoices(request) {
  return (request.examples || []).flatMap((example, index) =>
    example.status >= 200
      ? [
          {
            value: "example:" + index,
            label: (example.name || "响应示例") + " (" + example.status + ")",
            response: { kind: "example", index },
            example,
          },
        ]
      : [],
  );
}

export function customMockResponse(name = "自定义期望") {
  return {
    kind: "custom",
    name,
    status: 200,
    delayMs: 0,
    media: "application/json",
    headers: {},
    schema: { type: "object", properties: {} },
  };
}

function importedResponse(response, name) {
  const { sourceStatus, headers, ...rest } = response;
  return {
    ...rest,
    kind: "custom",
    name,
    headers,
    media:
      Object.entries(headers || {}).find(
        ([key]) => key.toLowerCase() === "content-type",
      )?.[1] ||
      (response.serialization === "raw-xml"
        ? "application/xml"
        : response.serialization === "scalar-text"
          ? "text/plain"
          : "application/json"),
    ...(sourceStatus === undefined ? {} : { sourceStatus }),
  };
}

export function editableMockConfig(request) {
  const original = request.mockConfig || {};
  const native = request.nativeMock;
  return {
    enabled: original.enabled ?? native?.enabled ?? true,
    address: original.address ?? "inherit",
    ipRestricted: original.ipRestricted ?? false,
    addresses: original.addresses ?? [],
    rules:
      original.rules ??
      (native
        ? native.rules.map((rule) => ({
            ...rule,
            kind: "native",
            response: importedResponse(rule.response, rule.name || "条件响应"),
          }))
        : (request.mockRules || []).map((rule, index) => ({
            kind: "legacy",
            id: "legacy-" + index,
            name: rule.name || "触发条件",
            enabled: rule.enabled !== false,
            conditions: rule.conditions,
            response: importedResponse(rule.response, rule.name || "条件响应"),
          }))),
    fallback:
      original.fallback ??
      (native
        ? importedResponse(native.fallback, "默认期望")
        : autoMockResponse),
  };
}

export function mockResponseKey(response) {
  if (response.kind === "definition")
    return "definition:" + response.status + ":" + response.media;
  if (response.kind === "example") return "example:" + response.index;
  return response.kind;
}

export function mockAutoDefinition(request) {
  const choices = mockDefinitionChoices(request).filter(
    ({ response }) =>
      String(response.status).startsWith("2") &&
      isJsonResponseType(response.media),
  );
  return choices.find((v) => v.data.schema !== undefined) ?? choices[0];
}

export function mockResponseStructure(request, response, priority = "schema") {
  if (response.kind === "auto") {
    const definition = mockAutoDefinition(request);
    const example = mockExampleChoices(request)[0];
    response =
      (priority === "schema" ? definition || example : example || definition)
        ?.response || response;
  }
  if (response.kind === "definition") {
    const entry = mockDefinitionChoices(request).find(
      (value) => value.value === mockResponseKey(response),
    );
    if (!entry)
      return {
        name: "已移除的返回期望",
        status: Number(response.status),
        media: response.media,
        missing: true,
      };
    return {
      name: entry.definition.description || "响应 " + response.status,
      status: Number(response.status),
      media: response.media,
      schema: entry.data.schema,
      delayMs: entry.definition["x-local-mock-delay-ms"] ?? 0,
      headers: entry.definition.headers,
    };
  }
  if (response.kind === "example") {
    const example = request.examples?.[response.index];
    if (!example)
      return {
        name: "已移除的响应示例",
        status: 200,
        media: "application/json",
        missing: true,
      };
    return {
      ...example,
      media: exampleMedia(example.headers) || "application/json",
    };
  }
  if (response.kind === "auto") return customMockResponse("默认期望");
  return { ...response, status: response.sourceStatus ?? response.status };
}

export function mockConditionPath(group, name) {
  const key = String(name).trim();
  if (!key) return "";
  if (group === "body" && /^[.$\[]/.test(key))
    return "$.body" + key.replace(/^\$/, "");
  if (group === "body" && key.includes(".")) return "$.body." + key;
  return (
    "$." +
    group +
    "[" +
    JSON.stringify(group === "headers" ? key.toLowerCase() : key) +
    "]"
  );
}

export function mockConditionFields(path) {
  const match = /^\$\.(headers|query|body)(.*)$/.exec(path || "");
  if (!match) return { group: "", name: "" };
  const [, group, suffix] = match;
  if (suffix.startsWith('["') && suffix.endsWith('"]')) {
    try {
      return { group, name: JSON.parse(suffix.slice(1, -1)) };
    } catch {}
  }
  return { group, name: suffix.replace(/^\./, "") };
}

export function mockConditionParts(condition) {
  if (condition.group !== undefined)
    return { group: condition.group, name: condition.name || "" };
  if (condition.target !== undefined) {
    const [group, ...parts] = String(condition.target).split(".");
    return { group, name: parts.join(".") };
  }
  return mockConditionFields(condition.path);
}
export function compileMockRules(rules) {
  return rules.map((rule) => ({
    ...rule,
    conditions: rule.conditions.flatMap((condition) => {
      if (condition.group === undefined) return [condition];
      const { group, name } = mockConditionParts(condition);
      if (!group && !name && !condition.op && !condition.value) return [];
      if (!group || (group !== "method" && !name.trim()) || !condition.op)
        throw Error("请补齐触发条件的参数类型、参数名和运算符");
      const value = mockValueOptional(condition.op)
        ? null
        : (condition.value ?? "");
      if (rule.kind === "legacy")
        return [
          {
            target: group === "method" ? group : group + "." + name,
            op: condition.op,
            value,
          },
        ];
      return [
        { path: mockConditionPath(group, name), op: condition.op, value },
      ];
    }),
  }));
}
