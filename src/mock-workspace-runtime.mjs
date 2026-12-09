import { performance } from "node:perf_hooks";
import { resolveDynamicValue } from "./dynamic-values.mjs";
import { schemaChildMode } from "./shared/schema-positions.js";
import { createMockConditionBudget } from "./mock-condition-budget.mjs";
import { normalizeMockExpectation } from "./mock-config.mjs";
import { sampleProjectSchema, validateMockFieldValue } from "./mock-fields.mjs";
import { matchesMockConditions, selectMockResponse } from "./mock.mjs";
import {
  matchNativeMockRules,
  renderNativeMockResponse,
} from "./native-mock-runtime.mjs";
import { validateMockResponse } from "./shared/response-example.js";
import { isJsonResponseType } from "./shared/response-media.js";
import {
  editableMockConfig,
  mockAutoDefinition,
  mockDefinitionChoices,
  mockResponseKey,
} from "./shared/mock-workspace-model.js";

function literalExample(project, request, definition, data) {
  const { status, media } = definition;
  const headers = { "content-type": media };
  const definedHeaders = Object.entries(data.definition.headers || {});
  if (definedHeaders.length > 100) throw Error("响应头最多100项");
  for (const [key, header] of definedHeaders) {
    if (key.toLowerCase() === "content-type") continue;
    const value =
      header?.example ??
      header?.schema?.example ??
      (header?.schema === undefined
        ? undefined
        : sampleProjectSchema(project, header.schema));
    if (value !== undefined && value !== null)
      Object.defineProperty(headers, key, {
        value: String(value),
        enumerable: true,
      });
  }
  const explicit = (request.examples || []).find(
    (item) =>
      Number(item.status) === Number(status) &&
      (Object.entries(item.headers || {}).find(
        ([key]) => key.toLowerCase() === "content-type",
      )?.[1] || "application/json") === media,
  );
  const source = Object.hasOwn(data.data, "example")
    ? data.data.example
    : Object.values(data.data.examples || {}).find((example) =>
        Object.hasOwn(example || {}, "value"),
      )?.value;
  return {
    headers,
    example:
      explicit ??
      (source === undefined
        ? undefined
        : {
            status: Number(status),
            headers,
            body: isJsonResponseType(media)
              ? JSON.stringify(source)
              : String(source),
          }),
  };
}

function effectivePolicy(project, authored) {
  return (
    project.settings?.mockWorkspace || {
      priority: authored ? "schema" : "example",
      status: authored ? "fixed" : "expected",
    }
  );
}

async function resolveMockFieldFunctions(project, schema) {
  const deadline = performance.now() + 5000;
  let count = 0,
    visited = 0;
  async function visit(node, mode, depth) {
    if (!node || typeof node !== "object" || mode === "literal") return node;
    if (++visited > 10000 || depth > 64)
      throw Error("Mock 字段结构超过处理上限");
    if (mode === "schema" && Object.hasOwn(node, "x-local-mock-function")) {
      const field = node["x-local-mock-function"];
      if (++count > 16) throw Error("每次 Mock 响应最多执行 16 个字段函数");
      if (
        !field ||
        typeof field.name !== "string" ||
        !field.name ||
        field.name.length > 200 ||
        !Object.hasOwn(field, "value")
      )
        throw Error("Mock 字段函数配置无效");
      const value = await resolveDynamicValue(
        { source: "fixed", value: field.value, functions: [field.name] },
        {},
        project.settings?.functions || [],
        deadline,
      );
      return {
        ...node,
        const: validateMockFieldValue(value, node),
        "x-schema-mock": undefined,
      };
    }
    if (Array.isArray(node)) {
      const copy = [];
      for (const value of node)
        copy.push(
          await visit(value, mode === "list" ? "schema" : "literal", depth + 1),
        );
      return copy;
    }
    const entries = [];
    for (const [key, value] of Object.entries(node)) {
      const childMode =
        mode === "schema"
          ? schemaChildMode(key, value)
          : mode === "map"
            ? "schema"
            : "literal";
      entries.push([key, await visit(value, childMode, depth + 1)]);
    }
    return Object.fromEntries(entries);
  }
  return visit(schema, "schema", 0);
}

async function renderMockExpectation(project, request, value, policy) {
  normalizeMockExpectation(value);
  let selection = value;
  if (value.kind === "auto") {
    const definition = mockAutoDefinition(request);
    const exampleIndex = (request.examples || []).findIndex(
      (item) => Number(item.status) >= 200,
    );
    if (exampleIndex >= 0 && (policy.priority === "example" || !definition))
      selection = { kind: "example", index: exampleIndex };
    else if (definition) selection = definition.response;
    else
      return validateMockResponse({
        status: 200,
        body: "{}",
        headers: { "content-type": "application/json" },
      });
  }
  let response;
  if (selection.kind === "example") {
    const example = request.examples?.[selection.index];
    if (!example) throw Error("返回期望关联的响应示例已移除");
    response = {
      status: Number(example.status),
      headers: example.headers || {},
      body: example.body ?? "",
      ...(example.bodyEncoding === undefined
        ? {}
        : { bodyEncoding: example.bodyEncoding }),
      delayMs: example.delayMs ?? 0,
    };
  } else if (selection.kind === "definition") {
    const data = mockDefinitionChoices(request).find(
      (entry) => entry.value === mockResponseKey(selection),
    );
    if (!data) throw Error("关联的返回期望已移除");
    const { headers, example } = literalExample(
      project,
      request,
      selection,
      data,
    );
    const schema = data.data.schema;
    if (
      example &&
      (policy.priority === "example" ||
        schema === undefined ||
        !isJsonResponseType(selection.media))
    )
      response = {
        ...example,
        headers: Object.fromEntries(
          [
            ...Object.entries(headers),
            ...Object.entries(example.headers || {}),
          ].map(([key, value]) => [key.toLowerCase(), value]),
        ),
      };
    else {
      const resolved =
        schema === undefined
          ? undefined
          : await resolveMockFieldFunctions(project, schema);
      response = {
        status: Number(selection.status),
        headers,
        body:
          resolved === undefined
            ? isJsonResponseType(selection.media)
              ? "{}"
              : ""
            : isJsonResponseType(selection.media)
              ? JSON.stringify(sampleProjectSchema(project, resolved))
              : String(sampleProjectSchema(project, resolved) ?? ""),
      };
    }
    response.delayMs ??= data.definition["x-local-mock-delay-ms"] ?? 0;
  } else {
    const headers = Object.fromEntries(
      Object.entries(selection.headers || {}).filter(
        ([name]) => name.toLowerCase() !== "content-type",
      ),
    );
    response = renderNativeMockResponse(project, {
      ...selection,
      ...(selection.schema === undefined
        ? {}
        : {
            schema: await resolveMockFieldFunctions(project, selection.schema),
          }),
      headers: { ...headers, "content-type": selection.media },
      status: selection.sourceStatus ?? selection.status,
    });
  }
  return validateMockResponse({
    ...response,
    status: policy.status === "fixed" ? 200 : response.status,
  });
}

export async function previewWorkspaceMock(project, request, value) {
  const response = await renderMockExpectation(
    project,
    request,
    value,
    effectivePolicy(project, !!request.mockConfig || !!request.nativeMock),
  );
  if ([204, 205, 304].includes(response.status))
    return { ...response, body: "" };
  return response;
}

export async function workspaceMockResponse(project, request, input) {
  const config = editableMockConfig(request);
  const hasAuthoredBranches =
    request.mockConfig?.rules !== undefined ||
    request.mockConfig?.fallback !== undefined;
  if (
    (!request.nativeMock || hasAuthoredBranches) &&
    Object.hasOwn(input.query, "example")
  )
    return selectMockResponse({ examples: request.examples }, input);
  const budget = createMockConditionBudget();
  const selected = await matchNativeMockRules(
    config.rules.filter((rule) => rule.kind || rule.conditions.length),
    input,
    (conditions) => matchesMockConditions(input, conditions, budget),
  );
  return renderMockExpectation(
    project,
    request,
    selected?.response || config.fallback,
    project.settings?.mockWorkspace ||
      (selected?.kind === "legacy" ||
      (request.nativeMock && !hasAuthoredBranches)
        ? {
            priority: "example",
            status: request.nativeMock ? "fixed" : "expected",
          }
        : effectivePolicy(project, hasAuthoredBranches)),
  );
}
