export const httpBodyFamilies = Object.freeze([
  "none",
  "form-data",
  "urlencoded",
  "binary",
  "msgpack",
  "raw",
]);

export const httpBodyFamily = (type) => (type === "json" ? "raw" : type);

export const rawBodyFormats = Object.freeze([
  { value: "json", label: "JSON", media: "application/json" },
  { value: "xml", label: "XML", media: "application/xml" },
  { value: "javascript", label: "JavaScript", media: "application/javascript" },
  { value: "plain", label: "Text", media: "text/plain" },
  { value: "html", label: "HTML", media: "text/html" },
]);

const contentType = (row) => String(row.key).toLowerCase() === "content-type";
const managedMedia = (row) =>
  row.defaultMedia &&
  row.key === "Content-Type" &&
  row.value === row.defaultMedia &&
  row.enabled === true &&
  !row.dynamic;

export function rawBodyFormat(request) {
  if (request.bodyType === "json") return "json";
  const format = request.rawFormat ?? request.postmanRawBody?.language;
  if (rawBodyFormats.some((item) => item.value === format && format !== "json"))
    return format;
  const header = request.headers?.find(
    (item) => item.enabled !== false && contentType(item),
  );
  const media = String(header?.value ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (media === "text/xml" || media.endsWith("+xml")) return "xml";
  if (media === "text/javascript") return "javascript";
  return (
    rawBodyFormats.find((item) => item.media === media && item.value !== "json")
      ?.value ?? "plain"
  );
}

// Preserve user headers (including disabled and templated entries) and body
// bytes. Only automatic media rows belong to the format picker.
export function rawFormatPatch(request, format) {
  const selected = rawBodyFormats.find((item) => item.value === format);
  if (!selected) throw Error("不支持的 Raw 格式");
  const json = format === "json";
  const headers = (request.headers || []).filter((row) => !managedMedia(row));
  const patch = {
    bodyType: json ? "json" : "raw",
    rawFormat: json ? undefined : format,
    headers,
  };
  if (request.postmanRawBody) {
    patch.postmanRawBody = {
      ...request.postmanRawBody,
      language: format === "plain" ? "text" : format,
    };
  } else if (
    !json &&
    !headers.some((row) => contentType(row) || String(row.key).includes("{{"))
  ) {
    headers.push({
      key: "Content-Type",
      value: selected.media,
      enabled: true,
      defaultMedia: selected.media,
    });
  }
  return patch;
}

export function applyBodyEdit(request, patch) {
  const next = { ...request, ...patch };
  if (request.bodyType === "raw" && next.bodyType !== "raw") {
    delete next.rawFormat;
    if (!patch.headers)
      next.headers = (request.headers || []).filter(
        (row) => !managedMedia(row),
      );
  }
  return next;
}
