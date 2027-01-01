import { lazy } from "../lazy.mjs";
import { postmanRawExportDefinition } from "../../postman-raw-body.mjs";
import { applySharedScripts } from "../../shared-scripts.mjs";
import { interpolate } from "../../builtin-variables.mjs";
import { resolveDynamicRequest } from "../../dynamic-values.mjs";
import { rejectHTTPPreWait } from "../../http-pre-wait.mjs";
import { resolveNativeInheritance } from "../../native-inheritance.mjs";
import { applySharedAuth } from "../../shared-auth.mjs";
import { applyGlobalParameters } from "../../global-parameters.mjs";
import {
  debugEnvironment,
  resolveServiceRequest,
} from "../../environments.mjs";

const loadScriptUrlExport = lazy(() => import("../../script-url-export.mjs"));

export async function handleCurlDraft({ req, res, body, json, loadCore }) {
  const input = await body(req);
  if (typeof input.document !== "string" || input.document.length > 1024 * 1024)
    throw Error("请输入有效的 cURL 命令，最多 1 MiB");
  const { importCurl } = await loadCore();
  return json(res, 200, importCurl(input.document));
}

export async function handleRequestCode({
  req,
  res,
  project,
  action,
  debugEnvironments,
  body,
  json,
  loadCore,
}) {
  const data = await body(req);
  const [{ assertSDKCurlDefinition, sdkCurlDefinition }, codeGeneration] =
    await Promise.all([
      loadScriptUrlExport(),
      action === "code-generation"
        ? import("../../request-code-generation.mjs")
        : null,
    ]);
  codeGeneration?.assertCodeTarget(data.target, data.client);
  rejectHTTPPreWait(data.request, "cURL／代码导出");
  const inheritedRequest = resolveNativeInheritance(project, data.request);
  const exportRequest =
    inheritedRequest?.scriptURLMode === "sdk" ||
    inheritedRequest?.postmanRawBody !== undefined
      ? applySharedScripts(project, inheritedRequest)
      : inheritedRequest;
  assertSDKCurlDefinition(exportRequest);
  postmanRawExportDefinition(
    exportRequest?.postmanRawBody !== undefined
      ? applyGlobalParameters(project, exportRequest)
      : exportRequest,
  );
  const context = debugEnvironment(
    project,
    data.environmentId,
    debugEnvironments,
    data.request?.postmanCollectionId,
  );
  const resolved = resolveServiceRequest(
    project,
    sdkCurlDefinition(
      await resolveDynamicRequest(
        applySharedAuth(project, applyGlobalParameters(project, exportRequest)),
        context.variables,
        project.settings?.functions || [],
        interpolate,
      ),
    ),
    context.environment.id,
  );
  return json(
    res,
    200,
    action === "curl"
      ? {
          curl: (await loadCore()).toCurl(resolved, {
            collectionResolved: true,
          }),
        }
      : codeGeneration.generateRequestCode(resolved, data.target, data.client, {
          collectionResolved: true,
        }),
  );
}
