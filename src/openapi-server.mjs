import { createHash } from "node:crypto";

const maxBytes = 65536;
const maxServers = 100;
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function resolveOpenAPIServerEntry(server) {
  if (
    !record(server) ||
    typeof server.url !== "string" ||
    !server.url ||
    Buffer.byteLength(server.url) > maxBytes
  )
    throw Error("OpenAPI server URL须为非空文本且不超过64KiB");
  const variables = server.variables === undefined ? {} : server.variables;
  if (!record(variables) || Object.keys(variables).length > 1000)
    throw Error("OpenAPI server variables须为对象且最多1000项");
  for (const [name, variable] of Object.entries(variables)) {
    if (
      !name ||
      /[{}]/.test(name) ||
      !record(variable) ||
      !Object.hasOwn(variable, "default") ||
      typeof variable.default !== "string"
    )
      throw Error("OpenAPI server variable必须具有字符串default");
    // Braces would become path/runtime placeholders (including on export).
    // Reject rather than recursively expanding or changing literal URL bytes.
    if (/[{}]|%7[bd]/i.test(variable.default))
      throw Error("OpenAPI server variable default暂不支持花括号字面量");
    if (Buffer.byteLength(variable.default) > maxBytes)
      throw Error("OpenAPI server variable default超过64KiB");
  }
  let bytes = Buffer.byteLength(server.url),
    tokens = 0;
  const resolved = server.url.replace(
    /\{\{[^{}]+\}\}|\{[^{}]+\}|[{}]/g,
    (token) => {
      if (++tokens > 1000) throw Error("OpenAPI server URL最多1000个占位符");
      if (token.startsWith("{{")) {
        const name = token.slice(2, -2).trim();
        if (!name || Object.hasOwn(variables, name))
          throw Error("OpenAPI server URL双花括号变量存在歧义");
        // Native interchange may contain an existing workbench base variable.
        return token;
      }
      if (token.length < 3) throw Error("OpenAPI server URL花括号格式无效");
      const name = token.slice(1, -1);
      if (!Object.hasOwn(variables, name))
        throw Error("OpenAPI server URL变量缺少default定义");
      const value = variables[name].default;
      bytes += Buffer.byteLength(value) - Buffer.byteLength(token);
      if (bytes > maxBytes) throw Error("OpenAPI server URL展开后超过64KiB");
      // A callback preserves $&, $`, $' and performs no recursive substitution.
      return value;
    },
  );
  const literal = resolved.replace(/\{\{[^{}]+\}\}/g, "workbench");
  if (/[\u0000-\u001f\u007f]/.test(resolved))
    throw Error("OpenAPI server URL不能包含控制字符");
  if (literal.includes("\\"))
    throw Error("OpenAPI server URL暂不支持反斜杠字面量");
  if (/%7[bd]/i.test(literal))
    throw Error("OpenAPI server URL暂不支持编码后的花括号字面量");
  if (/[?#]/.test(literal))
    throw Error("OpenAPI server URL暂不支持Query或片段，请使用操作参数");
  if (/%(?![0-9a-f]{2})/i.test(literal))
    throw Error("OpenAPI server URL百分号编码无效");
  if (!resolved.includes("{{") && /^https?:\/\//i.test(resolved)) {
    try {
      new URL(resolved);
    } catch {
      throw Error("OpenAPI server URL展开后无效");
    }
  }
  return resolved;
}

export function isBindableOpenAPIServerURL(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.includes("{{") ||
    /[?#]/.test(value)
  )
    return false;
  try {
    const parsed = new URL(value);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function normalizeSwaggerPathOptions(value) {
  if (value === undefined) return undefined;
  if (
    !record(value) ||
    Object.keys(value).length !== 2 ||
    typeof value.basePath !== "boolean" ||
    typeof value.host !== "boolean"
  )
    throw Error("Swagger 路径选项无效");
  return { basePath: value.basePath, host: value.host };
}

export function openAPIServerCandidates(doc, swaggerPath) {
  if (!record(doc)) return [];
  const title =
    typeof doc.info?.title === "string" && doc.info.title.trim()
      ? doc.info.title.trim()
      : "";
  const rawList = [];
  if (doc.openapi) {
    if (doc.servers === undefined) return [];
    if (!Array.isArray(doc.servers)) throw Error("OpenAPI servers必须为数组");
    if (doc.servers.length > maxServers)
      throw Error("OpenAPI servers最多支持100项");
    doc.servers.forEach((server, index) => {
      const resolved = resolveOpenAPIServerEntry(server);
      const description =
        typeof server.description === "string" ? server.description.trim() : "";
      rawList.push({
        index,
        url: resolved.replace(/\/$/, ""),
        rawUrl: server.url,
        description,
        bindable: isBindableOpenAPIServerURL(resolved),
      });
    });
  } else if (
    doc.swagger === "2.0" &&
    typeof doc.host === "string" &&
    doc.host.trim()
  ) {
    const schemes =
      Array.isArray(doc.schemes) && doc.schemes.length
        ? doc.schemes.filter((s) => s === "http" || s === "https")
        : ["https"];
    const effective = schemes.length ? schemes : ["https"];
    effective.forEach((scheme, index) => {
      const resolved = `${scheme}://${doc.host.trim()}${swaggerPath ? "" : doc.basePath || ""}`;
      rawList.push({
        index,
        url: resolved.replace(/\/$/, ""),
        rawUrl: resolved,
        description: `${scheme.toUpperCase()} ${doc.host.trim()}`,
        bindable: isBindableOpenAPIServerURL(resolved),
      });
    });
  }
  const seenNames = new Map();
  return rawList.map((entry) => {
    let hostLabel = "";
    try {
      const u = new URL(entry.url);
      hostLabel = u.host + (u.pathname && u.pathname !== "/" ? u.pathname : "");
    } catch {
      hostLabel = entry.url;
    }
    const baseName = (
      entry.description ||
      (title ? `${title} · ${hostLabel}` : hostLabel) ||
      `OpenAPI 服务 ${entry.index + 1}`
    ).slice(0, 180);
    const count = (seenNames.get(baseName) || 0) + 1;
    seenNames.set(baseName, count);
    const name = count > 1 ? `${baseName} (${count})` : baseName;
    return { ...entry, name: name.slice(0, 200) };
  });
}

export function normalizeOpenAPIServerImportOptions(raw) {
  if (raw === undefined) return undefined;
  if (!record(raw)) throw Error("OpenAPI 服务导入配置无效");
  const allowed = ["mode", "selectedIndices", "defaultIndex", "serviceName"];
  if (Object.keys(raw).some((key) => !allowed.includes(key)))
    throw Error("OpenAPI 服务导入配置包含未知字段");
  if (!["inline", "services", "environments"].includes(raw.mode))
    throw Error("OpenAPI 服务导入模式无效");
  if (
    !Array.isArray(raw.selectedIndices) ||
    !raw.selectedIndices.length ||
    raw.selectedIndices.length > maxServers ||
    new Set(raw.selectedIndices).size !== raw.selectedIndices.length ||
    raw.selectedIndices.some((i) => !Number.isSafeInteger(i) || i < 0)
  )
    throw Error("请选择至少一个有效的 OpenAPI 服务地址");
  const defaultIndex =
    raw.defaultIndex === undefined ? raw.selectedIndices[0] : raw.defaultIndex;
  if (
    !Number.isSafeInteger(defaultIndex) ||
    !raw.selectedIndices.includes(defaultIndex)
  )
    throw Error("默认 OpenAPI 服务必须位于已选服务列表中");
  if (raw.mode === "inline" && raw.selectedIndices.length !== 1)
    throw Error("仅展开地址模式只能选择一个 OpenAPI 服务");
  let serviceName;
  if (raw.serviceName !== undefined) {
    if (
      typeof raw.serviceName !== "string" ||
      !raw.serviceName.trim() ||
      raw.serviceName.trim().length > 200 ||
      raw.serviceName.includes("\0")
    )
      throw Error("OpenAPI 共享服务名称无效");
    serviceName = raw.serviceName.trim();
  }
  return {
    mode: raw.mode,
    selectedIndices: [...raw.selectedIndices],
    defaultIndex,
    ...(serviceName ? { serviceName } : {}),
  };
}

export function openAPIServerStableId(kind, seed) {
  return (
    `openapi-${kind}-` +
    createHash("sha256").update(seed).digest("hex").slice(0, 16)
  );
}

// Select first, then materialize only that server. Never consult runtime scopes.
export function openAPIServerURL(...levels) {
  for (const servers of levels) {
    if (servers === undefined) continue;
    if (!Array.isArray(servers)) throw Error("OpenAPI servers必须为数组");
    if (!servers.length) continue;
    return resolveOpenAPIServerEntry(servers[0]);
  }
  return undefined;
}
