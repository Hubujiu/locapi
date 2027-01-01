import { lazy } from "../lazy.mjs";
import { resolveNativeInheritance } from "../../native-inheritance.mjs";
import { applySharedAuth } from "../../shared-auth.mjs";
import { applyGlobalParameters } from "../../global-parameters.mjs";
import {
  debugEnvironment,
  resolveServiceRequest,
} from "../../environments.mjs";

const loadGraphQLIntrospection = lazy(
  () => import("../../graphql-schema-introspection.mjs"),
);

export async function handleGraphQLSchema({
  req,
  res,
  project,
  debugEnvironments,
  manualHttpRequest,
  body,
  json,
}) {
  const input = await body(req);
  if (input.request?.graphqlEditorVersion !== 1)
    throw Error("请选择 GraphQL 接口后获取 Schema");
  const context = debugEnvironment(
    project,
    input.environmentId,
    debugEnvironments,
    input.request.postmanCollectionId,
  );
  const inherited = resolveNativeInheritance(project, input.request);
  const { interpolateManualParameters } = await import(
    "../../manual-send-parameters.mjs"
  );
  const resolved = resolveServiceRequest(
    project,
    interpolateManualParameters(
      applySharedAuth(project, applyGlobalParameters(project, inherited)),
      context.variables,
    ),
    context.environment.id,
  );
  const transport = Object.fromEntries(
    [
      "url",
      "query",
      "queryAddEqual",
      "path",
      "cookies",
      "cookieEncoding",
      "auth",
      "proxy",
      "tls",
      "timeout",
    ].map((key) => [key, resolved[key]]),
  );
  const controller = new AbortController();
  const abort = () => controller.abort();
  res.once("close", abort);
  try {
    const { graphQLSchemaRequestBody, schemaCacheFromResponse } =
      await loadGraphQLIntrospection();
    const headers = (resolved.headers || []).filter(
      ({ key }) => String(key).toLowerCase() !== "content-type",
    );
    const result = await manualHttpRequest(
      {
        ...transport,
        headers,
        method: "POST",
        bodyType: "json",
        body: graphQLSchemaRequestBody,
      },
      controller.signal,
    );
    return json(res, 200, { cache: schemaCacheFromResponse(result) });
  } finally {
    res.off("close", abort);
  }
}
