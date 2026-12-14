import test from "node:test";
import assert from "node:assert/strict";
import { latestRelease } from "../src/workbench-updates.mjs";

test("update checks only accept published product versions from the fixed release feed", async () => {
  const result = await latestRelease(async (url, options) => {
    assert.equal(
      url,
      "https://api.github.com/repos/Hubujiu/locapi/releases/latest",
    );
    assert.equal(options.redirect, "error");
    return Response.json({
      tag_name: "v0.12.3",
      draft: false,
      prerelease: false,
    });
  });
  assert.deepEqual(result, { version: "0.12.3" });
  const missing = await latestRelease(
    async () => new Response(null, { status: 404 }),
  );
  assert.deepEqual(missing, { version: null });
  await assert.rejects(
    latestRelease(async () => new Response(null, { status: 403 })),
  );
  for (const data of [
    { tag_name: "v1.0.0", draft: true },
    { tag_name: "v2.0.0-beta" },
    { tag_name: "v1.0.0", prerelease: true },
  ])
    await assert.rejects(latestRelease(async () => Response.json(data)));
});
