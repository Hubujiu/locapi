import {
  validateGlobalParameters,
  validateFolderParameters,
  globalParameterKinds,
  systemHeaderRows,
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
  if (!project.settings?.nativeInheritance) {
    const visible = globalParameterInheritance(
      project,
      { ...result, httpVersion: undefined },
      {
        display: true,
      },
    )("headers");
    const disabled = new Set(
      visible
        .filter(({ row }) => !row.enabled)
        .map(({ row }) => row.key.toLowerCase()),
    );
    result.systemHeaders = { ...project.settings?.systemHeaders };
    for (const { key } of systemHeaderRows())
      if (disabled.has(key.toLowerCase())) result.systemHeaders[key] = false;
  }
  for (const kind of globalParameterKinds) {
    if (
      kind === "form" &&
      !["form-data", "urlencoded"].includes(request.bodyType)
    )
      continue;
    result[kind] = [
      ...inherited(kind).map(({ row, scope }) =>
        kind === "query" &&
        scope === "" &&
        typeof project.settings?.globalQueryAddEqual === "boolean"
          ? { ...row, queryAddEqual: project.settings.globalQueryAddEqual }
          : row,
      ),
      ...(result[kind] || []),
    ];
  }
  return result;
}
