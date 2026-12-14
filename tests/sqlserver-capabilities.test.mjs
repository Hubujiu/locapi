import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server.mjs";

test("capabilities are owner-protected read-only live host facts and never an activation API", async (t) => {
  const old = process.env.LOCALAPI_SQLSERVER_PREVIEW;
  delete process.env.LOCALAPI_SQLSERVER_PREVIEW;
  const root = await mkdtemp(join(tmpdir(), "sqlserver-capabilities-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    if (old === undefined) delete process.env.LOCALAPI_SQLSERVER_PREVIEW;
    else process.env.LOCALAPI_SQLSERVER_PREVIEW = old;
    app.server.closeAllConnections();
    await new Promise((r) => app.server.close(r));
    await rm(root, { recursive: true, force: true });
  });
  const get = (
    path = "/api/database-capabilities",
    method = "GET",
    token = app.token,
  ) => fetch(app.url + path, { method, headers: { "x-local-token": token } });
  assert.equal((await get(undefined, undefined, "wrong")).status, 403);
  let response = await get();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { sqlserverReadOnlyPreview: false });
  for (const method of ["POST", "PUT", "PATCH", "DELETE"])
    assert.equal((await get(undefined, method)).status, 405);
  assert.equal(
    (await get("/api/database-capabilities?sqlserverReadOnlyPreview=true"))
      .status,
    400,
  );
  assert.deepEqual(await (await get()).json(), {
    sqlserverReadOnlyPreview: false,
  });
  process.env.LOCALAPI_SQLSERVER_PREVIEW = "true";
  assert.deepEqual(await (await get()).json(), {
    sqlserverReadOnlyPreview: false,
  });
  process.env.LOCALAPI_SQLSERVER_PREVIEW = "read-only";
  assert.deepEqual(await (await get()).json(), {
    sqlserverReadOnlyPreview: true,
  });
  delete process.env.LOCALAPI_SQLSERVER_PREVIEW;
  assert.deepEqual(await (await get()).json(), {
    sqlserverReadOnlyPreview: false,
  });
});
