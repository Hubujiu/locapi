import { folderScopePaths } from "./folder-scopes.js";
import {
  systemHeaderRows,
  validateFolderParameters,
  validateGlobalParameters,
} from "./global-parameters.js";

export function mergeParameterLayers(kind, layers) {
  const key = (row) =>
    kind === "headers" ? String(row.key).toLowerCase() : String(row.key);
  let merged = [];
  for (const { rows, scope, activeOverrides } of layers) {
    const overrides = new Set(
      rows.filter((row) => !activeOverrides || row.enabled !== false).map(key),
    );
    merged = [
      ...merged.filter(({ row }) => !overrides.has(key(row))),
      ...rows.map((row) => ({ row, scope })),
    ];
  }
  return merged;
}

export function requestParameterInheritance(project, request) {
  if (request.parametersSnapshot === true) return () => [];
  const settings = project.settings;
  const graph = settings?.nativeInheritance;
  if (graph && request.nativeInheritance) {
    const layers = [];
    const folders = new Map(
      graph.folders.map((folder) => [folder.sourceId, folder]),
    );
    const seen = new Set();
    for (
      let folder = graph.folders.find((entry) => entry.path === request.folder);
      folder && !seen.has(folder.sourceId);
      folder = folders.get(folder.parentId)
    ) {
      seen.add(folder.sourceId);
      layers.unshift({ layer: folder.layer, scope: folder.path });
    }
    layers.unshift({ layer: graph.projectLayer, scope: "" });
    return (kind) =>
      mergeParameterLayers(kind, [
        ...layers.map(({ layer, scope }) => ({
          rows: layer[kind] || [],
          scope,
          activeOverrides: true,
        })),
        { rows: request[kind] || [], activeOverrides: true },
      ]).filter(({ scope }) => scope !== undefined);
  }
  return globalParameterInheritance(project, request, { display: true });
}

export function globalParameterInheritance(
  project,
  request,
  { display = false } = {},
) {
  if (
    request.parametersSnapshot === true ||
    request.inheritGlobalParameters === false
  )
    return () => [];
  const settings = project.settings;
  const defaults = validateGlobalParameters(settings?.globalParameters);
  const system =
    !display || settings?.nativeInheritance
      ? []
      : systemHeaderRows(settings, request.httpVersion);
  const folders = validateFolderParameters(settings?.folderParameters);
  const scopes = folderScopePaths(settings, request.folder);
  const root = scopes.findIndex(
    (path) => settings?.folderInheritanceRoots?.[path] === true,
  );
  return (kind) =>
    mergeParameterLayers(kind, [
      ...(kind === "headers" ? [{ rows: system, scope: "" }] : []),
      { rows: defaults[kind], scope: "" },
      ...scopes.map((path, index) => ({
        rows: Object.hasOwn(folders, path) ? folders[path][kind] || [] : [],
        scope: path,
        activeOverrides: root >= 0 && index >= root,
      })),
      { rows: request[kind] || [], activeOverrides: root >= 0 },
    ]).filter(
      ({ scope, row }) =>
        scope !== undefined && (row.enabled || (display && kind === "headers")),
    );
}
