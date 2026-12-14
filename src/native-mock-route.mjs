import { mockRequestPath } from "./shared/mock-target.js";
// Independent, bounded segment router. No filesystem access or dynamic regex.
const plain = (x) => x && typeof x === "object" && !Array.isArray(x);
const safeId = (x) =>
  typeof x === "string" &&
  /^[A-Za-z0-9_-]{1,200}$/.test(x) &&
  !["__proto__", "prototype", "constructor"].includes(x);
function segments(path) {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    Buffer.byteLength(path) > 8192 ||
    /[\0-\x1f\x7f\\?#]/.test(path)
  )
    throw Error("Mock路径无效或超过8KiB");
  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    throw Error("Mock路径编码无效");
  }
  if (!decoded.isWellFormed() || /[\0-\x1f\x7f\\?#]/.test(decoded))
    throw Error("Mock路径包含不支持字符");
  const result = decoded.split("/").filter((x) => x.length);
  if (
    result.length > 100 ||
    result.some((x) => x === "." || x === ".." || x.length > 1000)
  )
    throw Error("Mock路径段无效或超限");
  return result;
}
export function normalizeNativeMockRoute(input) {
  if (
    !plain(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "version",
          "sourceTargetId",
          "sourceProjectId",
          "sourcePath",
        ].includes(k),
    ) ||
    input.version !== 1 ||
    !safeId(input.sourceTargetId) ||
    !safeId(input.sourceProjectId)
  )
    throw Error("原生Mock路由身份无效");
  segments(input.sourcePath);
  return {
    version: 1,
    sourceProjectId: input.sourceProjectId,
    sourceTargetId: input.sourceTargetId,
    sourcePath: input.sourcePath,
  };
}
export function nativeMockRouteFromSource(node, projectId) {
  // Older modern exports allowed opaque IDs; do not break their HTTP import.
  if (!safeId(projectId) || !safeId(String(node.target_id))) return undefined;
  if (typeof node.url !== "string" || !node.url.trim()) return undefined;
  let path = node.url.trim().split("?")[0];
  if (path.includes("://")) {
    try {
      const parsed = new URL(path);
      if (!["http:", "https:"].includes(parsed.protocol))
        throw Error("HTTP only");
      path = parsed.pathname;
    } catch {
      return undefined;
    }
  }
  if (!path.startsWith("/")) path = "/" + path;
  try {
    return normalizeNativeMockRoute({
      version: 1,
      sourceProjectId: projectId,
      sourceTargetId: String(node.target_id),
      sourcePath: path,
    });
  } catch {
    return undefined;
  }
}
const mockRouteIndexCache = new WeakMap();

function buildMockRouteIndex(requests) {
  const byTargetId = new Map();
  const byMethod = new Map();
  let count = 0;
  for (const request of requests) {
    if (request.deletedAt || !request.nativeMockRoute) continue;
    if (++count > 5000) throw Error("Mock路由候选超过5000项");
    const route = normalizeNativeMockRoute(request.nativeMockRoute);
    let targetList = byTargetId.get(route.sourceTargetId);
    if (!targetList) byTargetId.set(route.sourceTargetId, (targetList = []));
    targetList.push(request);
    if (typeof request.url === "string" && request.url.trim()) {
      const current = nativeMockRouteFromSource(
        { url: request.url, target_id: route.sourceTargetId },
        route.sourceProjectId,
      );
      if (current) {
        const expected = segments(current.sourcePath);
        const key = `${request.method}\0${expected.length}`;
        let bucket = byMethod.get(key);
        if (!bucket) byMethod.set(key, (bucket = []));
        bucket.push({ request, expected });
      }
    }
  }
  return { byTargetId, byMethod };
}

export function resolveNativeMockRoute(project, method, path, query) {
  const requests = project.requests || [];
  let index = mockRouteIndexCache.get(requests);
  if (!index) {
    index = buildMockRouteIndex(requests);
    mockRouteIndexCache.set(requests, index);
  }
  const selectors = [];
  for (const key of ["apipost_id", "echoapi_id", "target_id"])
    for (const value of query.getAll(key)) {
      if (value) {
        if (!safeId(value)) throw Error("Mock接口选择标识无效");
        selectors.push(value);
      }
    }
  if (new Set(selectors).size > 1) throw Error("Mock接口选择标识冲突");
  const selected = selectors[0];
  let matches;
  if (selected) {
    matches = index.byTargetId.get(selected) || [];
  } else {
    const incoming = segments(path);
    const bucket = index.byMethod.get(`${method}\0${incoming.length}`) || [];
    matches = [];
    for (const { request, expected } of bucket) {
      if (
        expected.every((value, i) => {
          const wildcard =
            value.length > 2 && value[0] === "{" && value.at(-1) === "}";
          return wildcard || value === incoming[i];
        })
      ) {
        matches.push(request);
      }
    }
  }
  if (matches.length > 1) {
    const error = Error("Mock路径匹配多个接口，请指定唯一接口标识");
    error.statusCode = 409;
    throw error;
  }
  return matches[0];
}

export function resolveWorkbenchMockRoute(project, method, path) {
  const incoming = segments(path);
  const requests = project.requests || [];
  if (requests.length > 5000) throw Error("Mock路由候选超过5000项");
  const matches = requests.filter((request) => {
    if (
      request.deletedAt ||
      request.method !== method ||
      !request.url?.trim() ||
      !["http", undefined].includes(request.protocol)
    )
      return false;
    const current = mockRequestPath(request.url);
    if (!current) return false;
    let expected;
    try {
      expected = segments(current);
    } catch {
      return false;
    }
    return (
      expected.length === incoming.length &&
      expected.every(
        (value, index) =>
          /^\{[^{}]+\}$/.test(value) || value === incoming[index],
      )
    );
  });
  if (matches.length > 1) {
    const error = Error("Mock路径匹配多个接口，请在 Mock 地址中显示接口 ID");
    error.statusCode = 409;
    throw error;
  }
  return matches[0];
}
