import { object, schemaRows } from "./schema-edit-model.js";
import { copyProjectData } from "./project-data-copy.js";
import { exampleMedia } from "./design-response-model.js";
import {
  isBinaryResponseType,
  isJsonResponseType,
  isTextResponseType,
} from "./response-media.js";
const delayKey = "x-local-mock-delay-ms";
const mediaPattern = /^[a-zA-Z0-9!#$&^_.+*-]+\/[a-zA-Z0-9!#$&^_.+*-]+$/;
function responseMetadata(responses, index, fields) {
  if (
    !Array.isArray(responses) ||
    !Number.isInteger(index) ||
    index < -1 ||
    index >= responses.length ||
    (index >= 0 && !object(responses[index]))
  )
    throw Error("响应索引无效");
  const status = String(fields.status).trim();
  if (!/^(default|[1-5](?:[0-9]{2}|XX))$/.test(status))
    throw Error("响应状态须为100至599、1XX至5XX或default");
  if (
    responses.some((item, i) => i !== index && String(item?.status) === status)
  )
    throw Error("此响应状态已存在，请编辑已有响应");
  if (index === -1 && responses.length >= 100)
    throw Error("可视响应定义最多100项");
  const description = String(fields.description || "");
  if (description.length > 8192) throw Error("响应说明最多8192字符");
  return { status, description };
}

export function editResponseDefinition(responses, index, fields) {
  const { status, description } = responseMetadata(responses, index, fields);
  const mediaType = String(fields.mediaType).trim();
  if (!mediaPattern.test(mediaType))
    throw Error("Content-Type须为不含参数的类型/子类型");
  schemaRows(fields.schema);
  const next = copyProjectData(responses),
    item = index < 0 ? {} : next[index];
  if (item.content !== undefined && !object(item.content))
    throw Error("响应content格式无效，请先用JSON修正");
  if (
    fields.sourceMediaType !== undefined &&
    fields.sourceMediaType !== mediaType &&
    Object.keys(item.content || {}).some(
      (type) => type.toLowerCase() === mediaType.toLowerCase(),
    )
  )
    throw Error("Content-Type 已存在，请切换到该类型后直接编辑");
  if (
    item.content?.[mediaType] !== undefined &&
    !object(item.content[mediaType])
  )
    throw Error("响应媒体定义格式无效，请先用JSON修正");
  item.status = status;
  item.description = description;
  item.content = {
    ...item.content,
    [mediaType]: {
      ...item.content?.[mediaType],
      schema: copyProjectData(fields.schema),
    },
  };
  if (index < 0) next.push(item);
  return next;
}

export function editRequestResponseDefinition(request, index, fields) {
  return responseUpdate(
    request,
    index,
    editResponseDefinition(request.responses || [], index, fields),
  );
}

export function editRequestResponseSettings(request, index, fields) {
  const original = request.responses || [];
  if (index < 0) throw Error("请先选择响应");
  const metadata = responseMetadata(original, index, fields);
  const nextItem = { ...original[index], ...metadata };
  const sourceMedia = fields.sourceMedia;
  const media = fields.media?.trim();
  if (fields.delay !== undefined) {
    const text = String(fields.delay).trim();
    const delay = Number(text);
    if (!/^\d+$/.test(text) || !Number.isInteger(delay) || delay > 5000)
      throw Error("Mock延迟须为0至5000ms");
    if (delay) nextItem[delayKey] = delay;
    else delete nextItem[delayKey];
  }
  const changeMedia = media !== undefined && media !== sourceMedia;
  if (changeMedia) {
    if (!mediaPattern.test(media))
      throw Error("Content-Type须为不含参数的类型/子类型");
    if (nextItem.content !== undefined && !object(nextItem.content))
      throw Error("响应content格式无效，请先用JSON修正");
    const content = nextItem.content || {};
    if (
      Object.keys(content).some(
        (type) =>
          type !== sourceMedia && type.toLowerCase() === media.toLowerCase(),
      )
    )
      throw Error("Content-Type 已存在，请切换到该类型后直接编辑");
    const current = content[sourceMedia];
    if (
      current &&
      (Object.hasOwn(current, "example") || Object.hasOwn(current, "examples"))
    ) {
      const sameFormat = [
        isJsonResponseType,
        isTextResponseType,
        isBinaryResponseType,
      ].some((test) => test(sourceMedia) && test(media));
      if (!sameFormat)
        throw Error("当前内容格式含有示例，请先处理示例后再更改格式");
    }
    nextItem.content =
      current !== undefined
        ? Object.fromEntries(
            Object.entries(content).map(([type, entry]) => [
              type === sourceMedia ? media : type,
              entry,
            ]),
          )
        : {
            ...content,
            [media]: {
              schema: isJsonResponseType(media)
                ? { type: "object", properties: {} }
                : {
                    type: "string",
                    ...(isBinaryResponseType(media)
                      ? { format: "binary" }
                      : {}),
                  },
            },
          };
  }
  const responses = original.map((item, i) => (i === index ? nextItem : item));
  return responseUpdate(
    request,
    index,
    responses,
    changeMedia ? { from: sourceMedia, to: media } : undefined,
  );
}

function remapMockReferences(config, map) {
  if (!config) return {};
  const update = { ...config };
  const fallback = map(config.fallback);
  if (fallback !== config.fallback) update.fallback = fallback;
  if (config.rules)
    update.rules = config.rules.map((rule) => {
      const response = map(rule.response);
      return response === rule.response
        ? rule
        : {
            ...rule,
            response,
            ...(response.kind === "auto" ? { enabled: false } : {}),
          };
    });
  return { mockConfig: update };
}

export function removeRequestResponseDefinition(request, index) {
  const original = request.responses || [];
  const definition = original[index];
  const status = String(definition?.status ?? "");
  if (!status || status === "200") throw Error("此响应期望不可删除");
  const matches = (source) => String(source?.status) === status;
  const media = new Set(Object.keys(definition.content || {}));
  if (!media.size) media.add(definition.contentType || "application/json");
  const exampleIndices = new Map();
  const examples = (request.examples || []).filter((example, index) => {
    if (
      example.openapiExampleSource
        ? matches(example.openapiExampleSource)
        : matches(example) && media.has(exampleMedia(example.headers))
    )
      return false;
    exampleIndices.set(index, exampleIndices.size);
    return true;
  });
  return {
    responses: original.filter((_, i) => i !== index),
    ...(request.examples && { examples }),
    ...(request.openapiExampleBindingsVersion === 1 && {
      openapiExampleSources: (request.openapiExampleSources || []).filter(
        (entry) => !matches(entry),
      ),
    }),
    ...remapMockReferences(request.mockConfig, (ref) => {
      if (ref?.kind === "definition" && matches(ref)) return { kind: "auto" };
      if (ref?.kind !== "example") return ref;
      const index = exampleIndices.get(ref.index);
      return index === undefined
        ? { kind: "auto" }
        : index === ref.index
          ? ref
          : { ...ref, index };
    }),
  };
}

function responseUpdate(request, index, responses, mediaChange) {
  const oldStatus = request.responses?.[index]?.status;
  const status = responses[index < 0 ? responses.length - 1 : index].status;
  const update = { responses };
  if (index < 0 || (String(oldStatus) === status && !mediaChange))
    return update;
  Object.assign(
    update,
    remapMockReferences(request.mockConfig, (ref) => {
      if (
        ref?.kind !== "definition" ||
        String(ref.status) !== String(oldStatus)
      )
        return ref;
      return /^[2-5]\d\d$/.test(status)
        ? {
            ...ref,
            status,
            media:
              mediaChange && ref.media === mediaChange.from
                ? mediaChange.to
                : ref.media,
          }
        : { kind: "auto" };
    }),
  );
  if (request.openapiExampleBindingsVersion !== 1) return update;
  const sources = request.openapiExampleSources || [];
  if (
    sources.some((source) => String(source.status) === String(oldStatus)) &&
    !/^[1-5]\d\d$/.test(status)
  )
    throw Error("含绑定示例的响应只能改为具体状态码，请先处理这些示例");
  const move = (source) =>
    source && String(source.status) === String(oldStatus)
      ? {
          ...source,
          status,
          ...(mediaChange && source.mediaType === mediaChange.from
            ? { mediaType: mediaChange.to }
            : {}),
        }
      : source;
  update.openapiExampleSources = sources.map(move);
  update.examples = (request.examples || []).map((example) => {
    if (String(example.openapiExampleSource?.status) !== String(oldStatus))
      return example;
    return {
      ...example,
      openapiExampleSource: move(example.openapiExampleSource),
      ...(mediaChange &&
        example.openapiExampleSource.mediaType === mediaChange.from && {
          headers: Object.fromEntries(
            Object.entries(example.headers || {}).map(([key, value]) => [
              key,
              key.toLowerCase() === "content-type" && value === mediaChange.from
                ? mediaChange.to
                : value,
            ]),
          ),
        }),
      ...(String(example.status) === String(oldStatus)
        ? { status: Number(status) }
        : {}),
    };
  });
  return update;
}
