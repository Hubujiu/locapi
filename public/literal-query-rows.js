// An editor projection, not a transport serializer: the definition URL is
// always the effective URL already used by the HTTP runtime and code/export.
export function literalQueryEffectiveURL(
  effectiveURL,
  rows,
  includeDisabled = false,
) {
  const hash = effectiveURL.indexOf("#");
  const base = hash < 0 ? effectiveURL : effectiveURL.slice(0, hash);
  const fragment = hash < 0 ? "" : effectiveURL.slice(hash);
  const at = base.indexOf("?");
  const prefix = at < 0 ? base : base.slice(0, at);
  const enabled = rows.filter(({ enabled }) => enabled || includeDisabled);
  return (
    prefix +
    (enabled.length ? "?" + enabled.map(({ token }) => token).join("&") : "") +
    fragment
  );
}

const unsafeRaw = /[^\x21-\x7e]|[\\{}<>"`']|%(?![\da-f]{2})/i;
const incompatible = [
  "nativeInheritance",
  "nativeTasks",
  "nativeMock",
  "nativeMockRoute",
  "importedNativeTaskSource",
  "importedScriptTasks",
  "postmanCollectionId",
  "postmanRawBody",
  "graphqlEditorVersion",
  "graphqlVariableTemplate",
  "scriptURLRuntime",
  "openapiExampleBindingsVersion",
  "openapiExampleSources",
];

export function inspectDebugURLQuery(raw) {
  if (typeof raw !== "string") return null;
  const fragmentAt = raw.indexOf("#");
  const head = fragmentAt < 0 ? raw : raw.slice(0, fragmentAt);
  const queryAt = head.indexOf("?");
  if (queryAt < 0) return null;
  const suffix = head.slice(queryAt + 1);
  if (
    !/^https?:\/\/[^/?#@]+(?:[/?]|$)/i.test(head) ||
    head.length > 65536 ||
    unsafeRaw.test(head) ||
    /[{}]/.test(raw) ||
    !suffix
  )
    return { opaque: true };
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.search !== "?" + suffix)
      return { opaque: true };
  } catch {
    return { opaque: true };
  }
  const tokens = suffix.split("&");
  if (
    tokens.length > 1000 ||
    tokens.some((token) => !token || token.startsWith("="))
  )
    return { opaque: true };
  return {
    start: queryAt + 1,
    end: head.length,
    rows: tokens.map((token) => {
      const eq = token.indexOf("=");
      return eq < 0
        ? { key: token, value: "", equals: false }
        : { key: token.slice(0, eq), value: token.slice(eq + 1), equals: true };
    }),
    tokens,
  };
}

export function canEditDebugURLQuery(project, request) {
  return Boolean(
    request?.query &&
      !project?.settings?.nativeInheritance &&
      !request.sourceOperationId &&
      !request.importNotes?.length &&
      !Object.keys(request.openapiOperation || {}).length &&
      !request.serviceId &&
      !project?.settings?.folderServices?.[request.folder] &&
      !request.serviceSnapshot &&
      !request.parametersSnapshot &&
      request.scriptURLMode !== "sdk" &&
      !request.query.some((row) =>
        [
          "querySerialization",
          "queryObjectSerialization",
          "reservedQuerySerialization",
        ].some((key) => Object.hasOwn(row || {}, key)),
      ) &&
      incompatible.every((key) => request[key] === undefined),
  );
}

export function changeDebugURLQueryValue(raw, index, value) {
  const parsed = inspectDebugURLQuery(raw);
  const row = parsed?.rows?.[index];
  if (!Number.isInteger(index) || !row || typeof value !== "string")
    return null;
  if (value === row.value) return raw;
  if (unsafeRaw.test(value) || /[&#]/.test(value) || value.length > 65536)
    return null;
  const next = parsed.tokens.slice();
  next[index] = row.key + "=" + value;
  const updated =
    raw.slice(0, parsed.start) + next.join("&") + raw.slice(parsed.end);
  return inspectDebugURLQuery(updated)?.rows ? updated : null;
}

export function debugURLQueryBlankState(parsed) {
  const blank = parsed?.rows?.filter((row) => row.value === "") || [];
  if (!blank.length) return null;
  if (blank.every((row) => row.equals)) return "true";
  return blank.some((row) => row.equals) ? "mixed" : "false";
}

export function setDebugURLQueryBlankEquality(raw, equals) {
  const parsed = inspectDebugURLQuery(raw);
  if (!parsed?.rows || typeof equals !== "boolean") return null;
  if (debugURLQueryBlankState(parsed) === null) return raw;
  const next = parsed.rows.map((row, index) =>
    row.value === "" ? row.key + (equals ? "=" : "") : parsed.tokens[index],
  );
  const updated =
    raw.slice(0, parsed.start) + next.join("&") + raw.slice(parsed.end);
  return inspectDebugURLQuery(updated)?.rows ? updated : null;
}
