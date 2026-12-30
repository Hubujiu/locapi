import { channel } from "node:diagnostics_channel";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reserveWorkbenchSession } from "../src/workbench-session.mjs";
import { createHostShutdown } from "../src/host-shutdown.mjs";
import { openNativeHost } from "./native-host.mjs";
import { openWorkbenchPreferences } from "./workbench-preferences.mjs";
import { windowsSystemProxy } from "./windows-system-proxy.mjs";

const configHome = () => {
  if (process.platform === "darwin")
    return path.join(homedir(), "Library", "Application Support");
  if (process.platform === "win32")
    return process.env.APPDATA || path.join(homedir(), "AppData", "Roaming");
  return process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config");
};

export async function launchWorkbench(
  executable,
  helperDirectory = fileURLToPath(new URL("./pickers/", import.meta.url)),
  { args = [], cwd, onModulesLoaded } = {},
) {
  const startup = channel("locapi.startup");
  const mark = (phase) => {
    if (startup.hasSubscribers) startup.publish({ phase, at: Date.now() });
  };
  mark("launcher");
  const data =
    process.env.LOCAL_API_DESKTOP_DATA ||
    path.join(configHome(), "local-api-desktop-nsh");
  const root = path.resolve(data, "projects");
  let child,
    host,
    session,
    service,
    stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    child?.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    // Start NSH as soon as both local addresses exist. It can load its
    // bytecode, preferences and window while Node imports the main service.
    const [reserved, preferences] = await Promise.all([
      reserveWorkbenchSession(root, 0, true),
      openWorkbenchPreferences(path.join(data, "workbench-ui.json")),
    ]);
    session = reserved;
    host = await openNativeHost({
      preferences,
      pickerDirectory: helperDirectory,
      pickerOwnerProcess: () => child?.pid,
    });
    if (stopping) return;
    // The renderer's network access is limited to the local service.
    const rendererEnvironment = Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !/^(?:https?|all|no)_proxy$/i.test(name),
      ),
    );
    const env = {
      ...rendererEnvironment,
      LOCAL_API_NATIVE_SESSION: session.launchUrl,
      LOCAL_API_NATIVE_HOST: host.session,
    };
    mark("spawn");
    child = spawn(executable, args, { cwd, env, stdio: "inherit" });
    const windowDone = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        if (code === 0 || stopping) resolve();
        else reject(Error("原生窗口意外退出 (" + (code ?? signal) + ")"));
      });
    });
    const ready = import("../src/server.mjs").then(async ({ createApp }) => {
      onModulesLoaded?.();
      mark("modules");
      const app = await createApp({
        root,
        reservedSession: session,
        firstWorkspaceFrame: host.firstWorkspaceFrame,
        port: 0,
        rememberPort: true,
        legacyEnvironmentProxy: true,
        resolveSystemProxy:
          process.platform === "win32"
            ? windowsSystemProxy(helperDirectory)
            : undefined,
      });
      host.attachStore(app.store);
      mark("service");
      return app;
    });
    // Observe both outcomes immediately, including errors before the first
    // renderer request and a second-instance window exiting during startup.
    const [serviceResult, windowResult] = await Promise.allSettled([
      ready.catch((error) => {
        stop();
        throw error;
      }),
      windowDone,
    ]);
    if (serviceResult.status === "rejected") throw serviceResult.reason;
    service = serviceResult.value;
    if (windowResult.status === "rejected") throw windowResult.reason;
  } finally {
    if (!service) await session?.discard();
    if (service || host) {
      const shutdown = createHostShutdown({
        async close() {
          const [receipt] = await Promise.all([
            service?.close(),
            host?.close(),
          ]);
          return receipt ?? { allRecordsSaved: true };
        },
      });
      process.exitCode = (await shutdown()) || process.exitCode || 0;
    }
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
