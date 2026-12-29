import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import path from "node:path";
import {
  allowedDirectoryPath,
  readDirectoryEntries,
} from "../src/shared/apipost-directory-model.js";

const changed = () => Error("读取期间目录内容发生变化，请重新选择");

async function localEntry(target, name) {
  const before = await lstat(target);
  if (!before.isFile()) throw changed();
  return {
    path: name,
    size: before.size,
    async arrayBuffer() {
      if ((await realpath(target)) !== target) throw changed();
      const handle = await open(
        target,
        constants.O_RDONLY | (constants.O_NOFOLLOW || 0),
      );
      try {
        const matches = (stat) =>
          stat.isFile() &&
          stat.dev === before.dev &&
          stat.ino === before.ino &&
          stat.size === before.size &&
          stat.mtimeMs === before.mtimeMs &&
          stat.ctimeMs === before.ctimeMs;
        if (!matches(await handle.stat())) throw changed();
        const bytes = new Uint8Array(before.size);
        for (let offset = 0; offset < bytes.length; ) {
          const result = await handle.read(
            bytes,
            offset,
            bytes.length - offset,
            offset,
          );
          if (!result.bytesRead) throw changed();
          offset += result.bytesRead;
        }
        if (
          !matches(await handle.stat()) ||
          (await realpath(target)) !== target
        )
          throw changed();
        return bytes.buffer;
      } finally {
        await handle.close();
      }
    },
  };
}

export async function chooseImportDirectory(dialogs) {
  const picked = await dialogs.pickDirectory();
  if (!picked) return null;
  const root = await realpath(picked);
  const entries = [];
  const directories = new Set([
    "apis",
    "envs",
    "samples",
    "schemas",
    "settings",
    "executions",
    "executions/flows",
    "executions/runs",
  ]);
  async function walk(folder, relative) {
    if ((await realpath(folder)) !== folder) throw changed();
    for await (const entry of await opendir(folder)) {
      const name = relative ? relative + "/" + entry.name : entry.name;
      const target = path.join(folder, entry.name);
      if (entry.isDirectory() && directories.has(name))
        await walk(target, name);
      else {
        if (!entry.isFile() || !allowedDirectoryPath(name))
          throw Error("目录包含未支持的项目：" + name);
        if (entries.length >= 5000) throw Error("最多选择 5000 个 JSON 文件");
        entries.push(await localEntry(target, name));
      }
    }
  }
  await walk(root, "");
  return {
    name: path.basename(root),
    document: await readDirectoryEntries(entries),
  };
}

export async function chooseProtoDirectory(dialogs) {
  const picked = await dialogs.pickDirectory();
  if (!picked) return null;
  const root = await realpath(picked);
  const files = [];
  let total = 0,
    visited = 0;
  async function walk(folder, relative) {
    if ((await realpath(folder)) !== folder) throw changed();
    for await (const entry of await opendir(folder)) {
      if (++visited > 10000) throw Error("请选择更具体的 Proto 依赖目录");
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const name = relative ? relative + "/" + entry.name : entry.name;
      if (name.length > 240) continue;
      const target = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        await walk(target, name);
        continue;
      }
      if (!entry.isFile() || !name.endsWith(".proto")) continue;
      // The picked folder may also contain the entry file.
      if (files.length >= 33) throw Error("最多导入一个入口和 32 个依赖文件");
      const file = await localEntry(target, name);
      total += file.size;
      if (file.size > 65536 || total > 262144)
        throw Error("单个 Proto 文件不得超过 64 KiB，合计不得超过 256 KiB");
      files.push({
        name,
        source: new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      });
    }
  }
  await walk(root, "");
  return { name: path.basename(root), files };
}
