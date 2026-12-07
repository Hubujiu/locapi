import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { nativeCLI } from "./native-sdk.mjs";
import { filterNativeTestOutput } from "./native-test-output.mjs";

const cwd = fileURLToPath(new URL("./native-ui/", import.meta.url));
const testing = process.argv[2] === "test";
const child = spawn(await nativeCLI(), process.argv.slice(2), {
  cwd,
  stdio: testing ? ["inherit", "pipe", "pipe"] : "inherit",
});
if (testing) {
  const safeLine = filterNativeTestOutput();
  for (const [input, output] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    createInterface({ input, crlfDelay: Infinity }).on("line", (line) => {
      const filtered = safeLine(line);
      if (filtered !== undefined) output.write(filtered + "\n");
    });
  }
}
process.exitCode = await new Promise((resolve, reject) => {
  child.once("error", reject);
  child.once("close", (code) => resolve(code ?? 1));
});
