import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { nativeCLI } from "../../../desktop/native-sdk.mjs";
import { createApp } from "../../../src/server.mjs";

const exec = promisify(execFile);
const ui = path.resolve("desktop/native-ui");
await mkdir(path.join(ui, ".nsh"), { recursive: true });
const scratch = await mkdtemp(path.join(ui, ".nsh", "audit-c-close-"));
const root = await mkdtemp(path.join(os.tmpdir(), "audit-c-close-data-"));
const service = await createApp({ root, port: 0 });
try {
  const project = await service.store.create("Close fixture");
  project.requests = [
    {
      id: "draft-test",
      name: "Draft test",
      method: "GET",
      url: "http://127.0.0.1/original",
    },
  ];
  await service.store.save(project);
  await copyFile(path.join(ui, "nsh.json"), path.join(scratch, "nsh.json"));
  await copyFile(path.join(ui, "session.js"), path.join(scratch, "session.js"));
  await copyFile(
    path.join(ui, "workbench-tray.png"),
    path.join(scratch, "workbench-tray.png"),
  );
  const app = await readFile(path.join(ui, "App.tsx"), "utf8");
  await writeFile(
    path.join(scratch, "App.tsx"),
    app.replace('"./Workbench"', '"../../Workbench"'),
  );
  const services = (
    await readFile(path.join(ui, "desktop-services.js"), "utf8")
  ).replace(/\r\n/g, "\n");
  const old = "forceQuit = false;\n        Application.cancelQuitRequest();";
  assert(services.includes(old));
  const suite = [
    'import {open,test} from "nsh/test";',
    'import {exerciseWindowClose} from "../../tests/live-window-close";',
    'test("native main window cancel then discard",async()=>exerciseWindowClose(await open("./App.tsx",{width:1188,height:848,platform:"linux",network:"live"})));',
  ].join("\n");
  await writeFile(path.join(scratch, "close.test.tsx"), suite);
  for (const variant of ["quit-on-cancel mutant", "unmodified controller"]) {
    const mutant = variant.includes("mutant");
    const code = mutant
      ? services.replace(
          old,
          "forceQuit = false;\n        await Application.quit();",
        )
      : services;
    await writeFile(path.join(scratch, "desktop-services.js"), code);
    let result;
    try {
      result = await exec(await nativeCLI(), ["test", "close.test.tsx"], {
        cwd: scratch,
        env: { ...process.env, LOCAL_API_NATIVE_SESSION: service.launchUrl },
        timeout: 35000,
      });
    } catch (error) {
      result = error;
    }
    console.log(variant, result.stdout, result.stderr);
    assert.equal(Boolean(result.code), mutant);
    if (mutant)
      assert.match(result.stdout + result.stderr, /expected true to be false/);
    const refreshed = await service.store.get(project.id);
    assert.equal(refreshed.requests[0].url, "http://127.0.0.1/original");
  }
} finally {
  await service.close();
  assert.equal(path.dirname(path.resolve(scratch)), path.resolve(ui, ".nsh"));
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  await rm(scratch, { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
}
