import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("vendored DM driver keeps the upstream license and marks locally changed sources", async () => {
  const source = fileURLToPath(
    new URL("../native/dameng/vendor/dm-rust/", import.meta.url),
  );
  const upstream = JSON.parse(
    await readFile(
      new URL("../native/dameng/upstream.json", import.meta.url),
      "utf8",
    ),
  );
  const files = await readdir(source, { recursive: true, withFileTypes: true });
  assert(
    files.some(
      (file) =>
        file.isFile() &&
        file.name === "LICENSE" &&
        path.resolve(file.parentPath) === path.resolve(source),
    ),
  );
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const filename = path.join(entry.parentPath, entry.name);
    const relative = path.relative(source, filename).split(path.sep).join("/");
    if (!Object.hasOwn(upstream.files, relative)) continue;
    const contents = (await readFile(filename, "utf8")).replaceAll(
      "\r\n",
      "\n",
    );
    const digest = createHash("sha256").update(contents).digest("hex");
    if (relative === "LICENSE") assert.equal(digest, upstream.files.LICENSE);
    if (digest !== upstream.files[relative]) {
      assert.match(
        contents,
        /^(?:\/\/|#|\/\*|\*)\s*.*(?:\b(?:modified|changed|adapted|patched)\b.*\bWorkbench\b|Workbench.*(?:修改|适配))/im,
        relative,
      );
    }
  }
});
