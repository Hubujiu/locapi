import { ignoreLocalDataFiles } from "./data-root-files.mjs";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
export async function loadMCPConfig(root, filename = ".mcp-config.json") {
  try {
    const value = JSON.parse(await readFile(path.join(root, filename), "utf8"));
    if (value.remember !== true) return null;
    if (
      !Array.isArray(value.projects) ||
      value.projects.some((id) => typeof id !== "string") ||
      (value.enabled && !/^[a-f0-9]{64}$/.test(value.token)) ||
      !Number.isInteger(value.port) ||
      value.port < 1 ||
      value.port > 65535
    )
      throw Error("持久配置格式无效");
    return {
      enabled: value.enabled === true,
      remember: true,
      projects: value.projects,
      write: value.write === true,
      execute: value.write === true && value.execute === true,
      token: value.enabled ? value.token : "",
      port: value.port,
    };
  } catch (error) {
    if (error.code === "ENOENT") return null;
    return { warning: "授权配置无法安全读取，已禁用访问。请重新授权。" };
  }
}
export async function saveMCPConfig(
  root,
  config,
  filename = ".mcp-config.json",
) {
  await ignoreLocalDataFiles(root);
  const value = config.remember
    ? config
    : filename === ".cli-config.json" && config.enabled
      ? { remember: false, port: config.port, token: config.token }
      : {
          remember: false,
          enabled: false,
          projects: [],
          write: false,
          execute: false,
          token: "",
        };
  const target = path.join(root, filename),
    temporary = target + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", {
      mode: 0o600,
    });
    await rename(temporary, target);
  } catch (error) {
    // Cleanup must not replace the primary persistence failure.
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
