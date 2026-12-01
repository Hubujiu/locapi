import { spawnSync } from "node:child_process";
import toolchain from "./nsh-toolchain.json" with { type: "json" };
import { fileURLToPath } from "node:url";
import { desktopSourceVersion } from "./desktop-package-version.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
if (process.platform !== "win32")
  throw Error("The source launcher currently packages Windows.");
const version = spawnSync("nsh", ["--version"], {
  cwd: root,
  encoding: "utf8",
});
if (
  version.status !== 0 ||
  version.stdout.trim().split(" ")[1] !== toolchain.version
)
  throw Error(
    "Install Native Shell v" +
      toolchain.version +
      " to build this desktop host.",
  );
const packaging = spawnSync(
  "nsh",
  [
    "package",
    "--target",
    "windows",
    "desktop/nsh",
    "--app-version",
    await desktopSourceVersion(root),
    "--out",
    "dist/nsh",
  ],
  { cwd: root, stdio: "inherit" },
);
if (packaging.error) throw packaging.error;
process.exitCode = packaging.status ?? 1;
