// Opt in with: node --import ./scripts/trace-desktop-startup.mjs desktop/native-start.mjs
// A staged app can instead run resources/app/desktop/main.mjs with the same import.
// Report only fixed milestone names and times. Renderer timestamps may arrive out
// of order, and requestAnimationFrame does not measure compositor presentation.
import { channel } from "node:diagnostics_channel";

let start;
channel("locapi.startup").subscribe(({ phase, at }) => {
  if (phase === "launcher") start = at;
  if (start !== undefined)
    process.stderr.write(
      JSON.stringify({ phase, elapsedMs: at - start }) + "\n",
    );
});
