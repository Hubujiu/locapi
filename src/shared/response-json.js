export const parseLimit = 256 * 1024;
export const renderLimit = 512 * 1024;
const tokenLimit = 16000;
export const lineLimit = 4096;
const encoder = new TextEncoder();

export function prettyResponseJSON(raw) {
  if (
    typeof raw !== "string" ||
    raw.length > parseLimit ||
    encoder.encode(raw).byteLength > parseLimit
  )
    return null;
  try {
    JSON.parse(raw);
  } catch {
    return null;
  }
  const tokens = [];
  const scalar =
    /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null/y;
  for (let at = 0; at < raw.length; ) {
    const ch = raw[at];
    if (" \t\r\n".includes(ch)) {
      at++;
      continue;
    }
    const start = at;
    if ("{}[]:,".includes(ch)) at++;
    else if (ch === '"') {
      at++;
      while (at < raw.length) {
        const next = raw[at++];
        if (next === "\\") at++;
        else if (next === '"') break;
      }
    } else {
      scalar.lastIndex = at;
      if (!scalar.test(raw)) return null;
      at = scalar.lastIndex;
    }
    tokens.push(raw.slice(start, at));
    if (tokens.length > tokenLimit) return null;
  }
  let depth = 0,
    size = 0,
    lines = 1;
  const parts = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i],
      prev = tokens[i - 1],
      next = tokens[i + 1];
    let chunk = t,
      newline = false;
    if (t === "{" || t === "[") {
      if (++depth > 64) return null;
      if (next !== "}" && next !== "]") {
        chunk += "\n" + " ".repeat(depth * 4);
        newline = true;
      }
    } else if (t === "}" || t === "]") {
      depth--;
      if (prev !== "{" && prev !== "[") {
        chunk = "\n" + " ".repeat(depth * 4) + t;
        newline = true;
      }
    } else if (t === ",") {
      chunk += "\n" + " ".repeat(depth * 4);
      newline = true;
    } else if (t === ":") chunk += " ";
    size += chunk.length;
    if (newline) lines++;
    if (size > renderLimit || lines > lineLimit) return null;
    parts.push(chunk);
  }
  return parts.join("");
}

export function decodeResponseFrame(frame) {
  const split = frame.indexOf("\n");
  if (split < 1) throw Error("响应数据不完整");
  const metadata = JSON.parse(frame.slice(0, split));
  return { ...metadata, body: frame.slice(split + 1) };
}

// Only the live response viewer paginates. Keep editor and preview limits
// independent. Preserve duplicate keys, numeric lexemes and escape sequences.
export function liveJSONView(raw, preview) {
  if (preview === false) return null;
  const source = (index) => responsePage(raw, index, preview?.dense === true);
  const pages = typeof raw === "string" ? source(0).pages : 0;
  const prepared =
    pages > 1 &&
    typeof preview?.first === "string" &&
    Array.isArray(preview?.states) &&
    preview.states.length === pages;
  const small = prepared ? null : prettyResponseJSON(raw);
  if (small !== null)
    return { page: (index) => responsePage(small, index), full: () => small };
  if (
    typeof raw !== "string" ||
    raw.length > 8 * 1024 * 1024 ||
    !/^\s*[\[{]/.test(raw)
  )
    return null;
  if (!prepared) {
    try {
      JSON.parse(raw);
    } catch {
      return null;
    }
  }
  // Page boundaries follow the original text. Carry just parser state, not
  // formatted pages. A string or an escape may span any number of pages.
  const states = prepared
    ? preview.states.slice()
    : [{ depth: 0, last: "", quoted: false, escape: false }];
  function render(index) {
    if (prepared && index === 0) return { pages, index, text: preview.first };
    const page = source(index),
      text = page.text;
    const result = formatJSONSlice(text, states[index]);
    states[index + 1] = result.next;
    return { ...page, text: result.text };
  }
  function page(requested) {
    const { index } = source(requested);
    while (states.length <= index) render(states.length - 1);
    return render(index);
  }
  function full() {
    const blocks = [];
    let size = 0;
    for (let i = 0; i < pages; i++) {
      const part = render(i).text;
      size += part.length;
      if (size > 16 * 1024 * 1024) return raw;
      blocks.push(part);
    }
    return blocks.join("");
  }
  function input(index) {
    if (!prepared || index <= 0 || index >= pages) return null;
    return { text: source(index).text, state: states[index] };
  }
  return { page, full, input };
}

export function formatJSONSlice(text, state) {
  if (
    typeof text !== "string" ||
    text.length > parseLimit ||
    !Number.isSafeInteger(state?.depth) ||
    state.depth < 0 ||
    state.depth > 65536 ||
    typeof state.quoted !== "boolean" ||
    typeof state.escape !== "boolean" ||
    typeof state.last !== "string" ||
    state.last.length > 6
  )
    throw Error("JSON 分页参数无效");
  let { depth, last, quoted, escape } = state;
  const tokens = /"|[{}\[\],:]|[^\s{}\[\],:"]+/g;
  const parts = [];
  let at = 0;
  while (at < text.length) {
    if (quoted) {
      let end = at;
      if (escape) {
        end++;
        escape = false;
      }
      while (end < text.length) {
        const ch = text.charCodeAt(end++);
        if (ch === 92) {
          if (end === text.length) {
            escape = true;
            break;
          }
          end++;
        } else if (ch === 34) {
          quoted = false;
          break;
        }
      }
      parts.push(text.slice(at, end));
      at = end;
      continue;
    }
    tokens.lastIndex = at;
    const match = tokens.exec(text);
    if (!match) break;
    const value = match[0],
      close = value === "]" || value === "}";
    if (close && --depth < 0) throw Error("JSON 深度无效");
    if (
      (close && last !== "[" && last !== "{") ||
      (!close && (last === "[" || last === "{" || last === ","))
    )
      parts.push("\n" + " ".repeat(Math.min(depth, 16) * 4));
    parts.push(value === ":" ? ": " : value);
    if (value === "[" || value === "{") depth++;
    quoted = value === '"';
    last = value.length > 1 ? "scalar" : value;
    at = tokens.lastIndex;
  }
  return { text: parts.join(""), next: { depth, last, quoted, escape } };
}

export function prettyLiveJSON(raw) {
  return liveJSONView(raw)?.full() ?? null;
}

// Even with 64 spaces of indentation per character, a dense page stays
// below the 512 KiB render budget, including a straddling surrogate pair.
export const responseSubpages = 16;
export function responsePage(text, requested, dense = false) {
  const pageSize = (64 * 1024) / (dense ? responseSubpages : 1);
  const pages =
    text.length <= parseLimit ? 1 : Math.ceil(text.length / pageSize);
  const index = Math.min(pages - 1, Math.max(0, requested));
  function boundary(offset) {
    const unit = text.charCodeAt(offset);
    return unit >= 0xdc00 && unit <= 0xdfff ? offset - 1 : offset;
  }
  return {
    pages,
    index,
    text:
      pages === 1
        ? text
        : text.slice(
            boundary(index * pageSize),
            boundary((index + 1) * pageSize),
          ),
  };
}

// Bound live previews separately from persisted request history. Estimate
// string storage conservatively as UTF-16, without encoding another copy.
export function cacheResponse(
  results,
  recency,
  id,
  reply,
  active,
  budget = 32 * 1024 * 1024,
) {
  const next = { ...results, [id]: reply };
  recency.delete(id);
  recency.add(id);
  let used = 0;
  const cost = (row) =>
    2 *
    ((row.body?.length || 0) +
      (row.jsonPreview?.first?.length || 0) +
      (row.rawBodyBase64?.length || 0) +
      (row.textPreviewBytes?.length || 0) +
      (row.request?.body?.length || 0));
  for (const key of recency) used += cost(next[key]);
  for (const key of recency) {
    if (used <= budget) break;
    const row = next[key];
    if (
      key === id ||
      key === active ||
      row.downloadToken ||
      row.bodyStreamed ||
      !cost(row)
    )
      continue;
    used -= cost(row);
    delete next[key];
    recency.delete(key);
  }
  return next;
}
