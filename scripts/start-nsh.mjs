import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startConsoleWorkbench } from "../src/server.mjs";

const { name } = JSON.parse(
  readFileSync(new URL("../desktop/nsh/nsh.json", import.meta.url), "utf8"),
);
const binary = path.join(
  fileURLToPath(new URL("../dist/nsh/", import.meta.url)),
  name,
  name + ".exe",
);

export function openNshWindow(launchUrl) {
  return spawn(binary, [], {
    cwd: path.dirname(binary),
    env: { ...process.env, LOCAL_API_WORKBENCH_LAUNCH_URL: launchUrl },
    windowsHide: true,
    stdio: "ignore",
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.platform !== "win32" || !existsSync(binary)) {
    console.error(
      "Windows 源码窗口需要先运行 npm run build:nsh。浏览器入口为 npm start。",
    );
    process.exitCode = 1;
  } else {
    const app = await startConsoleWorkbench();
    if (app) {
      const window = openNshWindow(app.launchUrl);
      const fallback = () =>
        console.error("窗口未能启动。可在浏览器中打开控制台显示的工作台地址。");
      window.once("error", fallback);
      window.once("exit", (code) => {
        if (code) fallback();
      });
      app.server.once("close", () => window.kill());
    }
  }
}
