import { createHash } from "node:crypto";
import { scopeMap } from "../../variable-scopes.mjs";
import {
  debugEnvironment,
  applyEnvironmentOperation,
} from "../../environments.mjs";
import {
  writeDebugVariables,
  clearDebugVariables,
} from "../../debug-publication.mjs";
import { projectCookieSession } from "../../cookie-jar.mjs";

export async function handleDebugVariables({
  req,
  res,
  project,
  u,
  debugEnvironments,
  body,
  json,
}) {
  const data = req.method === "PUT" ? await body(req) : {};
  const context = debugEnvironment(
    project,
    data.environmentId || u.searchParams.get("environmentId"),
    debugEnvironments,
    data.postmanCollectionId ??
      u.searchParams.get("postmanCollectionId") ??
      undefined,
  );
  const runtimeFingerprint = createHash("sha256")
    .update(JSON.stringify(context.variables))
    .digest("hex");
  if (req.method === "PUT") {
    if (data.runtimeFingerprint !== runtimeFingerprint)
      throw Error("运行时变量已变化，请重新读取");
    if (data.fingerprint !== context.fingerprint)
      throw Error("环境变量已变化，请重新读取运行时变量");
    if (!data.variables || Object.keys(data.variables).length > 10000)
      throw Error("运行时变量最多10000项");
    const variables = scopeMap(data.variables);
    writeDebugVariables(debugEnvironments, project.id, context.cacheKey, {
      fingerprint: context.fingerprint,
      variables,
    });
    return json(res, 200, { ok: true });
  }
  return json(res, 200, {
    environmentId: context.environment.id,
    ...(context.collectionId === undefined
      ? {}
      : { postmanCollectionId: context.collectionId }),
    fingerprint: context.fingerprint,
    runtimeFingerprint,
    variables: context.variables,
  });
}

export async function handleClearSession({
  res,
  project,
  debugEnvironments,
  json,
}) {
  clearDebugVariables(debugEnvironments, project.id);
  return json(res, 200, { ok: true });
}

export async function handleEnvironmentOperation({
  req,
  res,
  project,
  store,
  body,
  json,
}) {
  const b = await body(req);
  const result = await applyEnvironmentOperation(
    store,
    project,
    b.operation,
    b.arguments || {},
  );
  return json(res, 200, { result, project: project });
}

export async function handleCookies({
  req,
  res,
  project,
  u,
  store,
  body,
  json,
}) {
  const b = req.method === "POST" ? await body(req) : {};
  const jar = projectCookieSession(
    store,
    project,
    b.environmentId || u.searchParams.get("environmentId"),
  );
  if (req.method === "POST") {
    if (b.operation === "configure") await jar.configure(b);
    else if (b.operation === "set") await jar.setCookie(b.url, b.cookie, b);
    else if (b.operation === "remove") await jar.remove(b);
    else if (b.operation === "add-domain" || b.operation === "remove-domain")
      await jar.setDomain(b, b.operation === "remove-domain");
    else if (b.operation === "clear") await jar.clear(b);
    else throw Error("未知Cookie操作");
  } else if (req.method !== "GET") throw Error("Cookie方法无效");
  return json(res, 200, await jar.inspect());
}
