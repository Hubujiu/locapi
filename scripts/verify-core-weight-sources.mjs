import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadWeights } from "./core-test-allocation.mjs";

// The extraction directory contains <runId>/<source.file> for each pinned stream.
export async function verifyCoreWeightSources(directory, table) {
  const observed = new Map();
  let observations = 0;
  for (const source of table.sources) {
    const file = join(directory, String(source.runId), source.file);
    const bytes = await readFile(file);
    if (createHash("sha256").update(bytes).digest("hex") !== source.sha256)
      throw Error("Progress source digest mismatch: " + file);
    for (const line of bytes.toString("utf8").split("\n")) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      if (
        row.type !== "test:complete" ||
        typeof row.name !== "string" ||
        row.name.replaceAll("\\", "/") !== row.file
      )
        continue;
      if (!Number.isFinite(row.durationMs) || row.durationMs <= 0)
        throw Error("Invalid whole-file duration: " + row.file);
      observed.set(
        row.file,
        Math.max(observed.get(row.file) ?? 0, Math.ceil(row.durationMs * 1000)),
      );
      observations++;
    }
  }
  if (
    observed.size !== Object.keys(table.weights).length ||
    [...observed].some(([file, weight]) => table.weights[file] !== weight)
  )
    throw Error("Published weights differ from reconstructed source durations");
  return { files: observed.size, observations };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 3)
    throw Error(
      "Usage: node scripts/verify-core-weight-sources.mjs <extracted-source-directory>",
    );
  console.log(
    await verifyCoreWeightSources(process.argv[2], await loadWeights()),
  );
}
