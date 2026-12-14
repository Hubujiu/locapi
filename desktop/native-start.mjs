import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nativeCLI } from "./native-sdk.mjs";
import { devArgs } from "./native-dev.mjs";
import { stageNativeHelpers } from "./native-helper-build.mjs";
import { launchWorkbench } from "./native-launch.mjs";

const packaged = process.argv.includes("--packaged");
const args = packaged ? [] : await devArgs();
const output = await mkdtemp(path.join(tmpdir(), "local-api-native-"));
try {
  const helpers = path.join(output, "pickers");
  await stageNativeHelpers(helpers);
  if (packaged) {
    const { buildNativeWindow } = await import("./native-build.mjs");
    const { executable } = await buildNativeWindow(output);
    await launchWorkbench(executable, helpers);
  } else {
    await launchWorkbench(await nativeCLI(), helpers, {
      cwd: fileURLToPath(new URL("./native-ui/", import.meta.url)),
      args,
    });
  }
} finally {
  await rm(output, { recursive: true, force: true });
}
