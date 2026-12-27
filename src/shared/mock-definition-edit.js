import { editRequestResponseSettings } from "./response-definition-model.js";
import { isJsonResponseType } from "./response-media.js";
import {
  editableMockConfig,
  mockAutoDefinition,
  mockDefinitionChoices,
  mockResponseKey,
} from "./mock-workspace-model.js";

// Edit the same response as Design, including references in other branches,
// sibling media variants and OpenAPI example bindings.
export function editLinkedMockDefinition(request, selection, draft, branchId) {
  const original = mockDefinitionChoices(request).find(
    (entry) => entry.value === mockResponseKey(selection),
  );
  if (!original) throw Error("关联的返回期望已移除");
  const index = request.responses.indexOf(original.definition);
  const media = draft.media.trim();
  const status = String(draft.status);
  if (!/^[2-5]\d\d$/.test(status)) throw Error("响应状态须为200至599的整数");
  const source = original.definition;
  const legacy = !Object.keys(source.content || {}).length;
  const converted = legacy && media !== selection.media;
  // Legacy responses keep schema and example on the response itself. Include
  // them in format compatibility checks before changing their media type.
  const base = converted
    ? {
        ...request,
        responses: request.responses.map((item) =>
          item === source
            ? { ...item, content: { [selection.media]: source } }
            : item,
        ),
      }
    : request;
  const update = editRequestResponseSettings(base, index, {
    status,
    description: draft.name,
    delay: draft.delayMs,
    sourceMedia: selection.media,
    media,
  });
  const edited = update.responses[index];
  edited.headers = draft.headers;
  if (converted) {
    delete edited.content;
    edited.contentType = media;
  }
  const entry = legacy ? edited : { ...edited.content[media] };
  if (draft.schema !== undefined) entry.schema = draft.schema;
  else delete entry.schema;
  const example =
    draft.schema === undefined && draft.body
      ? isJsonResponseType(media)
        ? JSON.parse(draft.body)
        : draft.body
      : draft.example;
  if (example === undefined) delete entry.example;
  else entry.example = example;
  if (!legacy) edited.content = { ...edited.content, [media]: entry };

  // Auto chooses a successful JSON definition. If the edited response no
  // longer qualifies, keep only the branch being edited attached to it.
  const config = editableMockConfig(request);
  const current =
    branchId === undefined
      ? config.fallback
      : config.rules.find((rule) => rule.id === branchId)?.response;
  const target = { kind: "definition", status, media };
  if (
    current?.kind === "auto" &&
    mockAutoDefinition(request)?.value === original.value &&
    mockAutoDefinition({ ...request, ...update })?.value !==
      mockResponseKey(target)
  ) {
    const next = update.mockConfig || {
      enabled: config.enabled,
      address: config.address,
      ipRestricted: config.ipRestricted,
      addresses: config.addresses,
      ...request.mockConfig,
    };
    if (branchId === undefined) next.fallback = target;
    else
      next.rules = (next.rules || config.rules).map((rule) =>
        rule.id === branchId ? { ...rule, response: target } : rule,
      );
    update.mockConfig = next;
  }
  return update;
}
