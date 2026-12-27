import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openWorkbenchPreferences } from "../desktop/workbench-preferences.mjs";
import { restoreWorkbenchStorage } from "../src/shared/workbench-storage.js";

test("workbench preferences stay bounded and survive concurrent UI edits and restart", async () => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), "workbench-preferences-"));
  const file = join(fixtureRoot, "workbench-ui.json");
  try {
    await writeFile(
      file,
      JSON.stringify({
        theme: "light",
        "appearance-tab-motion": "spring",
        "compact-ui": "true",
        "local-api-token": "fixture",
      }),
    );
    const disk = await openWorkbenchPreferences(file);
    assert.deepEqual(disk.read(), {
      theme: "light",
      "appearance-tab-motion": "system",
    });
    assert.throws(
      () => disk.write("local-api-token", "fixture"),
      /Invalid workbench preference/,
    );
    const browserStorage = new Map();
    assert.equal(await restoreWorkbenchStorage(browserStorage), browserStorage);
    const bridge = {
      readWorkbenchPreferences: async () => disk.read(),
      writeWorkbenchPreference: (key, value) => disk.write(key, value),
    };
    const errors = [];
    const settings = await restoreWorkbenchStorage(
      browserStorage,
      bridge,
      (error) => errors.push(error),
    );
    assert.equal(settings.getItem("theme"), "light");
    settings.setItem("theme", "dark");
    settings.setItem("workbench-language", "en");
    settings.setItem("workbench-language", "invalid");
    settings.setItem("compact-ui", "true");
    settings.setItem("appearance-font-scale", "110");
    settings.setItem("appearance-tab-motion", "off");
    settings.setItem("api-sidebar-width", "336");
    settings.setItem("api-sidebar-width", "420");
    settings.setItem("api-sidebar-width", "421");
    settings.setItem("hide-navigation", "on");
    settings.setItem("after-send-open-response", "on");
    settings.removeItem("after-send-open-response");
    settings.setItem("new-http-redirect", "100");
    settings.setItem("redirect-limit", "4");
    settings.setItem("notify-updates", "on");
    settings.setItem(
      "local-api-workbench-defaults",
      JSON.stringify({
        requestMethod: "GET",
        activateClone: true,
        requestBody: "xml",
        extra: "fixture",
      }),
    );
    assert.equal(settings.getItem("theme"), "dark");
    await disk.close();
    const restored = await openWorkbenchPreferences(file);
    assert.equal(restored.read().theme, "dark");
    assert.equal(restored.read()["workbench-language"], "en");
    assert.equal(restored.read()["compact-ui"], undefined);
    assert.equal(restored.read()["appearance-font-scale"], "110");
    assert.equal(restored.read()["appearance-tab-motion"], "off");
    assert.equal(restored.read()["api-sidebar-width"], "420");
    assert.equal(restored.read()["hide-navigation"], "on");
    assert.equal(restored.read()["after-send-open-response"], undefined);
    assert.equal(restored.read()["new-http-redirect"], undefined);
    assert.equal(restored.read()["redirect-limit"], "4");
    assert.equal(restored.read()["notify-updates"], "on");
    const defaults = JSON.parse(
      restored.read()["local-api-workbench-defaults"],
    );
    assert.equal(defaults.activateClone, true);
    assert.equal(defaults.requestBody, "xml");
    assert.equal(
      JSON.parse(restored.read()["local-api-workbench-defaults"]).requestMethod,
      "GET",
    );
    assert.ok(!(await readFile(file, "utf8")).includes("fixture"));
    assert.deepEqual(errors, []);
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});
