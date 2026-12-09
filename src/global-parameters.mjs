import {
  validateGlobalParameters,
  validateFolderParameters,
  globalParameterKinds,
} from "./shared/global-parameters.js";
import { globalParameterInheritance } from "./shared/parameter-inheritance.js";
export { validateGlobalParameters, validateFolderParameters };
export function applyGlobalParameters(project, request) {
  const result = structuredClone(request);
  if (
    request.parametersSnapshot === true ||
    request.inheritGlobalParameters === false
  )
    return result;
  const inherited = globalParameterInheritance(project, result);
  for (const kind of globalParameterKinds) {
    if (
      kind === "form" &&
      !["form-data", "urlencoded"].includes(request.bodyType)
    )
      continue;
    result[kind] = [
      ...inherited(kind).map(({ row }) => row),
      ...(result[kind] || []),
    ];
  }
  return result;
}
