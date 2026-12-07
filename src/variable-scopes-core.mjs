export function variableName(name) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 200 ||
    ["__proto__", "prototype", "constructor"].includes(name)
  )
    throw Error("变量名无效");
  return name;
}
export function copyVariableValue(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
export function scopeMap(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("变量层必须是对象");
  const result = Object.create(null);
  for (const [name, item] of Object.entries(value)) {
    variableName(name);
    result[name] = copyVariableValue(item);
  }
  return result;
}
export function createScopes(variables = {}, input) {
  return {
    ...(input?.collectionId === undefined
      ? {}
      : {
          collectionId: input.collectionId,
          collection: scopeMap(input.collection || {}),
          collectionTypes: scopeMap(input.collectionTypes || {}),
        }),
    globals: scopeMap(input?.globals || {}),
    environment: scopeMap(input?.environment || variables),
    runtime: scopeMap(input?.runtime || {}),
    hidden: [...(input?.hidden || [])].map(variableName),
  };
}
export function effectiveScopes(state) {
  const result = Object.assign(
    Object.create(null),
    state.globals,
    state.collection,
    state.environment,
    state.runtime,
  );
  for (const name of state.hidden) delete result[name];
  return result;
}
export function applyLegacyVariables(state, before, after) {
  const hidden = new Set(state.hidden);
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    variableName(name);
    if (Object.hasOwn(after, name) && after[name] !== undefined) {
      if (
        !Object.hasOwn(before, name) ||
        JSON.stringify(before[name]) !== JSON.stringify(after[name])
      ) {
        state.runtime[name] = copyVariableValue(after[name]);
        hidden.delete(name);
      }
    } else if (Object.hasOwn(before, name)) {
      delete state.runtime[name];
      hidden.add(name);
    }
  }
  state.hidden = [...hidden];
}
export const scopeRuntimeSource = [
  variableName,
  copyVariableValue,
  scopeMap,
  createScopes,
  effectiveScopes,
  applyLegacyVariables,
]
  .map((fn) => fn.toString())
  .join("\n");
