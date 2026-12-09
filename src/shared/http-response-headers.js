// The transport projection can coalesce duplicate wire lines.
export function httpHeaderRows(headers, { allowNumericValues = false } = {}) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers))
    return null;
  /** @type {[string, string][]} */
  const rows = [];
  for (const [name, value] of Object.entries(headers)) {
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (
        typeof item !== "string" &&
        !(allowNumericValues && Number.isFinite(item))
      )
        return null;
      rows.push([name, String(item)]);
    }
  }
  return rows;
}

export function httpResponseHeaderRows(response) {
  if (
    !Number.isInteger(response?.status) ||
    response.status < 100 ||
    response.status > 599
  )
    return null;
  return httpHeaderRows(response.headers);
}

export function httpRequestHeaderRows(request) {
  const headers = httpHeaderRows(request.headers, { allowNumericValues: true });
  if (headers === null && request.headers != null) return null;
  const generated = httpHeaderRows(request.transportHeaders) ?? [];
  return [...(headers ?? []), ...generated];
}

export function httpResponseCookieLines(response) {
  return httpResponseHeaderRows(response)
    ?.filter(([name]) => name.toLowerCase() === "set-cookie")
    .map(([, value]) => value);
}

// This view displays attributes as sent. It does not resolve a cookie's
// effective scope, normalize dates, or write to the cookie jar.
export function httpResponseCookieFields(line) {
  const [pair, ...parts] = line.split(";");
  const equal = pair.indexOf("=");
  const name = equal >= 0 ? pair.slice(0, equal).trim() : "";
  if (!name) return [null, line, null, null, null, null, null];
  const attributes = new Map();
  for (const part of parts) {
    const index = part.indexOf("=");
    const key = (index < 0 ? part : part.slice(0, index)).trim().toLowerCase();
    attributes.set(key, index < 0 ? null : part.slice(index + 1).trim());
  }
  return [
    name,
    pair.slice(equal + 1).trim(),
    attributes.get("domain") ?? null,
    attributes.get("path") ?? null,
    attributes.get("expires") ?? null,
    attributes.has("httponly") ? "✓" : null,
    attributes.has("secure") ? "✓" : null,
  ];
}
