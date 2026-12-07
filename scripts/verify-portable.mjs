import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { desktopLayout } from "../desktop/build-layout.mjs";
import { verifyPortableManifest } from "./portable-integrity.mjs";

const layout = desktopLayout();
const excludedHashes = new Set();
for (const name of ["localhost.crt", "localhost.key"]) {
  const pem = await readFile(
    new URL("../tests/fixtures/" + name, import.meta.url),
    "utf8",
  );
  const body = pem.trim().replaceAll("\r\n", "\n");
  for (const newline of ["\n", "\r\n"]) {
    const encoded = body.replaceAll("\n", newline);
    for (const text of [encoded, encoded + newline]) {
      excludedHashes.add(createHash("sha256").update(text).digest("hex"));
    }
  }
}
const verified = await verifyPortableManifest(layout.root, { excludedHashes });
const notice = await readFile(
  path.join(layout.app, "src/vendor/dameng-native/THIRD-PARTY-NOTICES.txt"),
  "utf8",
);
const license = await readFile(
  new URL("../native/dameng/vendor/dm-rust/LICENSE", import.meta.url),
  "utf8",
);
const normalized = notice.replaceAll("\r\n", "\n");
const entry = /^dm-rust · [^·\n]+ · Apache-2\.0 · [^\n]+\n/m.exec(normalized);
if (
  !entry ||
  !normalized.startsWith(
    license.replaceAll("\r\n", "\n"),
    entry.index + entry[0].length,
  )
) {
  throw Error("Packaged dm-rust notice must include the upstream license");
}
console.log(`PORTABLE_MANIFEST_INTEGRITY_PASS ${JSON.stringify(verified)}`);
