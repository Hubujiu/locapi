import { bodyDynamicToken } from "./raw-helper-model.js";
import { isApipostFunctionSource } from "./apipost-function-template.js";

const token = /^\{\{@value:([A-Za-z0-9_-]{1,100})\}\}$/;
export const formTemplateSource = "form-template";

export function formTemplateParts(value) {
  return String(value ?? "")
    .split(/(\{\{@value:[A-Za-z0-9_-]{1,100}\}\})/g)
    .map((text) => ({ text, id: token.exec(text)?.[1] }));
}

export function clearFormDynamic(row) {
  const { dynamic, ...next } = row;
  if (dynamic?.source === formTemplateSource)
    next.value = formTemplateParts(row.value)
      .filter(({ id }) => !id || !Object.hasOwn(dynamic.values ?? {}, id))
      .map(({ text }) => text)
      .join("");
  return next;
}

export function insertFormDynamic(row, spec, range) {
  const previous = row.dynamic;
  if (isApipostFunctionSource(previous?.source))
    throw Error("原版函数模板不能与其他动态值混用");
  const composite = previous?.source === formTemplateSource;
  const values = Object.create(null);
  const parts = formTemplateParts(row.value);
  let value = String(row.value ?? "");
  if (composite) {
    for (const { id } of parts)
      if (id && Object.hasOwn(previous.values, id))
        values[id] = previous.values[id];
  } else if (previous) {
    values.v1 = previous;
    value = bodyDynamicToken("v1");
    range = undefined;
  }
  let start = Math.max(0, Math.min(value.length, range?.start ?? value.length));
  let end = Math.max(start, Math.min(value.length, range?.end ?? start));
  let offset = 0;
  const ids = new Set();
  for (const part of formTemplateParts(value)) {
    const after = offset + part.text.length;
    if (part.id) ids.add(part.id);
    if (part.id && Object.hasOwn(values, part.id)) {
      if (start === end && offset < start && start < after) start = end = after;
      else {
        if (offset < start && start < after) start = offset;
        if (offset < end && end < after) end = after;
      }
    }
    offset = after;
  }
  let index = 1;
  while (ids.has("v" + index)) index++;
  const id = "v" + index;
  values[id] = spec;
  const nextValue =
    value.slice(0, start) + bodyDynamicToken(id) + value.slice(end);
  const retained = Object.fromEntries(
    formTemplateParts(nextValue)
      .filter((part) => part.id && Object.hasOwn(values, part.id))
      .map((part) => [part.id, values[part.id]]),
  );
  if (Object.keys(retained).length > 100)
    throw Error("表单参数最多100个动态值");
  return {
    ...row,
    value: nextValue,
    dynamic: { source: formTemplateSource, values: retained },
  };
}
