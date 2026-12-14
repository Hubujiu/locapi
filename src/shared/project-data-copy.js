// Stored project data is JSON. QuickJS does not expose the host structured clone API.
export function copyProjectData(value) {
  if (typeof globalThis.structuredClone === "function")
    return globalThis.structuredClone(value);
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function normalizedPrimitive(value) {
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  if (typeof value === "function" || typeof value === "symbol")
    return undefined;
  return value;
}

function sameValue(left, right) {
  if (left === right) return true;
  const a = normalizedPrimitive(left);
  const b = normalizedPrimitive(right);
  if (a === b) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== "object" ||
    typeof b !== "object"
  )
    return false;
  if (typeof a.toJSON === "function") return sameValue(a.toJSON(), b);
  if (typeof b.toJSON === "function") return sameValue(a, b.toJSON());
  const aArr = Array.isArray(a);
  if (aArr !== Array.isArray(b)) return false;
  if (aArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const av = normalizedPrimitive(a[i]);
      const bv = normalizedPrimitive(b[i]);
      if (
        !sameValue(av === undefined ? null : av, bv === undefined ? null : bv)
      )
        return false;
    }
    return true;
  }
  let aCount = 0;
  for (const key in a) {
    if (!Object.hasOwn(a, key)) continue;
    const av = normalizedPrimitive(a[key]);
    if (av === undefined) continue;
    aCount++;
    if (!Object.hasOwn(b, key)) return false;
    const bv = normalizedPrimitive(b[key]);
    if (bv === undefined || !sameValue(av, bv)) return false;
  }
  let bCount = 0;
  for (const key in b) {
    if (!Object.hasOwn(b, key)) continue;
    if (normalizedPrimitive(b[key]) !== undefined) bCount++;
  }
  return aCount === bCount;
}

// Object member order is not part of stored project data. Array order is significant.
export function sameProjectData(left, right) {
  return sameValue(left, right);
}
