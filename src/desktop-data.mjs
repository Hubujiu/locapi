import path from "node:path";
import { homedir } from "node:os";
const configHome = () => {
  if (process.platform === "darwin")
    return path.join(homedir(), "Library", "Application Support");
  if (process.platform === "win32")
    return process.env.APPDATA || path.join(homedir(), "AppData", "Roaming");
  return process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config");
};

export const desktopData = () =>
  process.env.LOCAL_API_DESKTOP_DATA ||
  path.join(configHome(), "local-api-desktop-nsh");
