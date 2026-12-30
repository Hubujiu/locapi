import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

// A fresh Windows installation can spend longer opening the individual ESM
// chunks than executing them. Only prime the known static startup graph.
// Keep the original file URLs so workers, import.meta.url, lazy imports and
// singletons continue to refer to exactly the same modules after startup.
export function primeDesktopModules(root, sources) {
  const files = new Map(
    Object.entries(sources).map(([name, source]) => [
      new URL(name, root).href,
      source,
    ]),
  );
  if (!files.size) return () => {};
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name.startsWith(".") && context.parentURL?.startsWith("file:")) {
        const url = new URL(name, context.parentURL).href;
        if (files.has(url))
          return { url, format: "module", shortCircuit: true };
      }
      return next(name, context);
    },
    load(url, context, next) {
      const source = files.get(url);
      if (source === undefined) return next(url, context);
      return { source, format: "module", shortCircuit: true };
    },
  });
  return () => {
    if (!files.size) return;
    hooks.deregister();
    files.clear();
  };
}

export async function launchPackaged(executable) {
  const release = primeDesktopModules(
    new URL("../", import.meta.url),
    JSON.parse(
      await readFile(new URL("./startup.json", import.meta.url), "utf8"),
    ),
  );
  try {
    const { launchWorkbench } = await import("./native-launch.mjs");
    return await launchWorkbench(executable, undefined, {
      onModulesLoaded: release,
    });
  } finally {
    // Includes failure to reserve a session or import the main service.
    release();
  }
}
