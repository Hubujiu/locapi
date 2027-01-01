import { lazy } from "../lazy.mjs";
import { resolveDynamicValue } from "../../dynamic-values.mjs";
import { debugEnvironment } from "../../environments.mjs";

const loadErrorCodes = lazy(() => import("../../error-codes.mjs"));
const loadCustomFunctions = lazy(() => import("../../custom-functions.mjs"));

export async function handleErrorCodesPreview({ req, res, body, json }) {
  const data = await body(req);
  const { parseErrorCodeList } = await loadErrorCodes();
  return json(res, 200, { codes: parseErrorCodeList(data.source) });
}

export async function handleDictionaryPreview({
  req,
  res,
  project,
  body,
  json,
  loadParameterDictionary,
}) {
  const data = await body(req);
  const {
    parseParameterImport,
    previewParameterImport,
    parameterDefinitionsFromRequests,
  } = await loadParameterDictionary();
  return json(
    res,
    200,
    previewParameterImport(
      data.format === "requests"
        ? parameterDefinitionsFromRequests(project.requests, data.requestIds)
        : parseParameterImport(data.source, data.format),
      project.parameterDictionary || [],
      data.naming,
    ),
  );
}

export async function handleMockPreview({ req, res, project, body, json }) {
  const { request, response } = await body(req);
  if (
    !request ||
    !Array.isArray(request.responses) ||
    !Array.isArray(request.examples)
  )
    throw Error("Mock 预览缺少接口响应定义");
  const { previewWorkspaceMock } = await import(
    "../../mock-workspace-runtime.mjs"
  );
  return json(res, 200, await previewWorkspaceMock(project, request, response));
}

export async function handleDynamicPreview({
  req,
  res,
  project,
  debugEnvironments,
  body,
  json,
}) {
  const b = await body(req);
  const context = debugEnvironment(
    project,
    b.environmentId,
    debugEnvironments,
    b.postmanCollectionId,
  );
  return json(res, 200, {
    value: await resolveDynamicValue(
      b.spec,
      context.variables,
      b.functions || project.settings?.functions || [],
    ),
  });
}

export async function handleFunctionPreview({ req, res, body, json }) {
  const b = await body(req);
  const { previewFunction } = await loadCustomFunctions();
  return json(res, 200, await previewFunction(b.function, b.value));
}
