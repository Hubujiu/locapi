import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
  chmod,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { stageNativeDesktop } from "../desktop/native-package.mjs";
import { desktopLayout } from "../desktop/build-layout.mjs";
import { inspectPortableTree } from "./portable-integrity.mjs";
import { desktopSourceVersion } from "./desktop-package-version.mjs";
import { bundleDesktopBackend } from "./bundle-desktop-backend.mjs";
const version = await desktopSourceVersion();
const destination = desktopLayout().root;
await mkdir(path.dirname(destination), { recursive: true });
const stage = await mkdtemp(
  path.join(path.dirname(destination), ".native-build-"),
);
const layout = desktopLayout(process.platform, path.join(stage, "LocalAPI"));
let preservePrevious = false;
try {
  await stageNativeDesktop(layout, stage, version);
  await bundleDesktopBackend({ appDir: layout.app });
  await writeFile(
    path.join(layout.app, "package.json"),
    JSON.stringify({
      name: "local-api-workbench",
      version,
      type: "module",
      main: "desktop/main.mjs",
    }),
  );
  // Validate the complete graph before chmod, codesign, hashing or any smoke run.
  await inspectPortableTree(layout.root);
  if (process.platform !== "win32") await chmod(layout.executable, 0o755);
  if (process.platform === "darwin") {
    const plist = path.join(layout.root, "LocalAPI.app/Contents/Info.plist");
    execFileSync("/usr/libexec/PlistBuddy", [
      "-c",
      "Set :CFBundleDisplayName Locapi",
      plist,
    ]);
    execFileSync("/usr/libexec/PlistBuddy", [
      "-c",
      "Set :CFBundleName Locapi",
      plist,
    ]);
    execFileSync(
      "codesign",
      [
        "--force",
        "--deep",
        "--sign",
        "-",
        path.join(layout.root, "LocalAPI.app"),
      ],
      { stdio: "inherit" },
    );
  }
  const integrity = await inspectPortableTree(layout.root);
  const previous = path.join(stage, "previous");
  let moved = false;
  try {
    await rename(destination, previous);
    moved = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await rename(layout.root, destination);
  } catch (error) {
    if (moved) {
      try {
        await rename(previous, destination);
      } catch (restoreFailure) {
        preservePrevious = true;
        throw new AggregateError(
          [error, restoreFailure],
          "构建替换失败。上一个可用版本保存在 " + previous,
        );
      }
    }
    throw error;
  }
  console.log(`PORTABLE_LINK_INTEGRITY_PASS ${integrity.links.length}`);
  console.log(
    JSON.stringify({
      platform: process.platform,
      arch: process.arch,
      executable: desktopLayout().executable,
    }),
  );
} finally {
  if (!preservePrevious) await rm(stage, { recursive: true, force: true });
}
