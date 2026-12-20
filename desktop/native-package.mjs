import { execFileSync } from "node:child_process";
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildNativeWindow } from "./native-build.mjs";

import { stageNativeHelpers } from "./native-helper-build.mjs";
const desktop = fileURLToPath(new URL(".", import.meta.url));

function pad4(buffer) {
  const rem = buffer.length & 3;
  return rem ? Buffer.concat([buffer, Buffer.alloc(4 - rem)]) : buffer;
}

function resEntry(typeId, nameId, data) {
  const header = Buffer.alloc(32);
  header.writeUInt32LE(data.length, 0);
  header.writeUInt32LE(32, 4);
  header.writeUInt16LE(0xffff, 8);
  header.writeUInt16LE(typeId, 10);
  header.writeUInt16LE(0xffff, 12);
  header.writeUInt16LE(nameId, 14);
  header.writeUInt16LE(0x0409, 24);
  return Buffer.concat([header, pad4(data)]);
}

async function writeWindowsIconRes(icoPath, resPath) {
  const ico = await readFile(icoPath);
  if (ico.length < 6 || ico.readUInt16LE(2) !== 1) return false;
  const count = ico.readUInt16LE(4);
  if (!count || ico.length < 6 + count * 16) return false;
  const emptyHeader = Buffer.alloc(32);
  emptyHeader.writeUInt32LE(32, 4);
  emptyHeader.writeUInt16LE(0xffff, 8);
  emptyHeader.writeUInt16LE(0xffff, 12);
  const parts = [emptyHeader];
  const group = Buffer.alloc(6 + count * 14);
  group.writeUInt16LE(0, 0);
  group.writeUInt16LE(1, 2);
  group.writeUInt16LE(count, 4);
  for (let i = 0; i < count; i++) {
    const dir = 6 + i * 16;
    const size = ico.readUInt32LE(dir + 8);
    const offset = ico.readUInt32LE(dir + 12);
    const id = i + 1;
    parts.push(resEntry(3, id, ico.subarray(offset, offset + size)));
    ico.copy(group, 6 + i * 14, dir, dir + 12);
    group.writeUInt16LE(id, 6 + i * 14 + 12);
  }
  parts.push(resEntry(14, 1, group));
  await writeFile(resPath, Buffer.concat(parts));
  return true;
}

export async function stageNativeDesktop(layout, scratch, version) {
  const { bundle, executable } = await buildNativeWindow(
    path.join(scratch, "window"),
    version,
  );
  const mac = layout.platform === "darwin";
  const resources = path.dirname(layout.app);
  let windowPath;
  if (mac) {
    const target = path.join(layout.root, "LocalAPI.app");
    await cp(bundle, target, { recursive: true, verbatimSymlinks: true });
    windowPath = path.join(target, "Contents", "MacOS", "WorkbenchWindow");
    await rename(
      path.join(target, path.relative(bundle, executable)),
      windowPath,
    );
    execFileSync("/usr/libexec/PlistBuddy", [
      "-c",
      "Set :CFBundleExecutable LocalAPI",
      path.join(target, "Contents", "Info.plist"),
    ]);
  } else {
    const target = path.join(resources, "native");
    await cp(bundle, target, { recursive: true, verbatimSymlinks: true });
    windowPath = path.join(target, path.relative(bundle, executable));
    const installedPath = path.join(
      target,
      layout.platform === "win32" ? "Local API.exe" : "LocalAPI",
    );
    if (windowPath !== installedPath) {
      await rename(windowPath, installedPath);
      windowPath = installedPath;
    }
  }
  const hostDir = path.join(layout.app, "desktop");
  await mkdir(hostDir, { recursive: true });
  // The local document reader only serves its own reader fonts outside the native bundle.
  const readerFontsDir = path.join(hostDir, "native-ui", "fonts");
  await mkdir(readerFontsDir, { recursive: true });
  for (const font of ["Inter.woff2", "Inter-Italic.woff2", "FiraCode.woff2"]) {
    await copyFile(
      path.join(desktop, "native-ui", "fonts", font),
      path.join(readerFontsDir, font),
    );
  }
  const node = path.join(
    resources,
    layout.platform === "win32" ? "node.exe" : "node",
  );
  await copyFile(process.execPath, node);
  if (layout.platform !== "win32") await chmod(node, 0o755);

  const bin = path.join(resources, "bin");
  await mkdir(bin, { recursive: true });
  if (layout.platform === "win32")
    await writeFile(
      path.join(bin, "locapi.cmd"),
      '@echo off\r\n"%~dp0..\\node.exe" "%~dp0..\\app\\src\\cli.mjs" %*\r\n',
    );
  else
    await writeFile(
      path.join(bin, "locapi"),
      '#!/bin/sh\nbase=$(CDPATH= cd -P "$(dirname "$0")/.." && pwd) || exit 1\nexec "$base/node" "$base/app/src/cli.mjs" "$@"\n',
      { mode: 0o755 },
    );
  await stageNativeHelpers(path.join(hostDir, "pickers"));
  const relative = path
    .relative(resources, windowPath)
    .split(path.sep)
    .join("/");
  await writeFile(
    path.join(hostDir, "main.mjs"),
    [
      'import path from "node:path";',
      'import { fileURLToPath } from "node:url";',
      'import { launchWorkbench } from "./native-launch.mjs";',
      'const resources=fileURLToPath(new URL("../../",import.meta.url));',
      "await launchWorkbench(path.resolve(resources," +
        JSON.stringify(relative) +
        "));",
      "",
    ].join("\n"),
  );
  const rustcArgs = [
    "--edition",
    "2021",
    "-C",
    "opt-level=s",
    "-C",
    "debuginfo=0",
    "-C",
    "strip=symbols",
  ];
  if (layout.platform === "win32") {
    rustcArgs.push("-C", "link-arg=/DEBUG:NONE");
    const icoPath = path.join(resources, "native", "nsh", "icon.ico");
    const resPath = path.join(scratch, "locapi-icon.res");
    try {
      if (await writeWindowsIconRes(icoPath, resPath))
        rustcArgs.push("-C", `link-arg=${resPath}`);
    } catch {}
  }
  rustcArgs.push("-o", layout.executable, path.join(desktop, "launcher.rs"));
  execFileSync("rustc", rustcArgs, { stdio: "inherit" });
}
