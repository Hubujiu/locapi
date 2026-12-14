export function isResponseMediaType(type) {
  return (
    typeof type === "string" &&
    type.length <= 8192 &&
    !/[^\t\x20-\x7e\x80-\xff]/.test(type) &&
    /^[!#$%&'*+.^_`|~0-9a-z-]+\/[!#$%&'*+.^_`|~0-9a-z-]+$/i.test(
      type.split(";")[0].trim(),
    )
  );
}
export function isJsonResponseType(type) {
  if (!isResponseMediaType(type)) return false;
  return /^[!#$%&'*+.^_`|~0-9a-z-]+\/(?:json|[!#$%&'*+.^_`|~0-9a-z-]+\+json)$/i.test(
    type.split(";")[0].trim(),
  );
}

export function isTextResponseType(type) {
  if (!isResponseMediaType(type)) return false;
  const base = type.split(";")[0].trim().toLowerCase();
  return (
    base.startsWith("text/") ||
    base.endsWith("+xml") ||
    [
      "application/xml",
      "application/javascript",
      "application/graphql",
      "application/x-www-form-urlencoded",
    ].includes(base)
  );
}

export function isBinaryResponseType(type) {
  return (
    isResponseMediaType(type) &&
    type.split(";")[0].trim().toLowerCase() === "application/octet-stream"
  );
}

const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export function responseMediaEntries(content) {
  if (content === undefined) return [];
  if (!object(content)) throw Error("响应content必须是媒体类型映射");
  const entries = Object.entries(content);
  for (const [, media] of entries)
    if (!object(media)) throw Error("响应媒体定义必须是对象");
  return entries;
}
export function selectJsonResponseMedia(content, predicate = () => true) {
  const entries = responseMediaEntries(content).filter(
    ([type, media]) => isJsonResponseType(type) && predicate(media),
  );
  return (
    entries.find(
      ([type]) =>
        type.split(";")[0].trim().toLowerCase() === "application/json",
    ) || entries[0]
  );
}

// Select the representation format from the media subtype, never parameters
// (for example, text/plain; note="msgpack" is still plain text).
export function isMessagePackResponseType(type) {
  if (!isResponseMediaType(type)) return false;
  return /^[!#$%&'*+.^_`|~0-9a-z-]+\/(?:msgpack|vnd\.msgpack|x-msgpack|[!#$%&'*+.^_`|~0-9a-z-]+\+msgpack)$/i.test(
    type.split(";")[0].trim(),
  );
}
