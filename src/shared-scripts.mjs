import { folderScopePaths } from "./shared/folder-scopes.js";
import { inheritProjectOperations } from "./shared/project-operations.js";
import {
  validateSharedScriptSettings,
  scriptStages,
} from "./shared/shared-scripts.js";
export { validateSharedScriptSettings };
export function applySharedScripts(project, request) {
  const result = structuredClone(request);
  if (request.inheritSharedScripts === false) {
    result.sharedBeforeScripts = [];
    result.sharedAfterScripts = [];
  }
  if (
    request.sharedScriptsSnapshot !== true &&
    request.inheritSharedScripts !== false
  ) {
    validateSharedScriptSettings(project.settings);
    const folders = project.settings?.folderScripts || {};
    const configs = [
      ["project", project.settings?.globalScripts],
      ...folderScopePaths(project.settings, request.folder).map((scope, i) => [
        project.settings?.recursiveFolderScopes
          ? "folder:" + i + ":" + scope.slice(-170)
          : "folder",
        Object.hasOwn(folders, scope) ? folders[scope] : undefined,
      ]),
    ];
    for (const [source, target, enabled] of [
      ["beforeScript", "sharedBeforeScripts", "beforeEnabled"],
      ["afterScript", "sharedAfterScripts", "afterEnabled"],
    ])
      result[target] = configs
        .filter(
          ([, config]) =>
            config &&
            config.enabled !== false &&
            config[enabled] !== false &&
            config[source]?.trim(),
        )
        .map(([name, config]) => ({ name, code: config[source] }));
  }
  scriptStages(result, "before");
  scriptStages(result, "after");
  return inheritProjectOperations(project.settings, result);
}
