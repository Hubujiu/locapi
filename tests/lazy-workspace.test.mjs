import test from "node:test";
import { createHash } from "node:crypto";
import { projectFingerprint } from "../src/project-files.mjs";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/server.mjs";
import { Store } from "../src/runtime.mjs";
import { normalizeRequest } from "../src/core.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "lazy-workspace-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    app.server.closeAllConnections();
    await new Promise((resolve) => app.server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const p = await app.store.create("lazy");
  const body = "large-secret-".repeat(10000);
  const request = normalizeRequest({
    method: "POST",
    url: "http://localhost/",
    body,
    bodyType: "raw",
    name: "large",
  });
  p.requests = [
    request,
    normalizeRequest({ url: "https://example.org", name: "small" }),
  ];
  await app.store.save(p);
  async function api(query = "", data, status = 200) {
    const res = await fetch(app.url + "/api/projects/" + p.id + query, {
      method: data ? "PUT" : "GET",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    assert.equal(res.status, status, result.error);
    return result;
  }
  return { api, app, p, root, body, request };
}
test("desktop fetches bodies on selection and a different request can be saved without losing the original", async (t) => {
  const { api, p, body, request, app, root } = await fixture(t);
  const view = await api("?workspaceView=open");
  assert.equal(view.requests[0].body, undefined);
  assert.equal(view.requests[0]._deferredBody, view._diskFingerprint);
  const url =
    "?workspaceView=body&id=" +
    request.id +
    "&fingerprint=" +
    view._diskFingerprint;
  assert.equal((await api(url)).body, body);
  view.requests[1].name = "edited";
  await api("", view);
  assert.equal((await api()).requests[0].body, body);
  await api(url, undefined, 400);
  const fresh = new Store(root);
  await fresh.workspaceView(p.id);
  await new Promise((resolve) => setTimeout(resolve, 70));
  const indexed = await new Store(root).workspaceView(p.id);
  assert.equal(typeof indexed.requests[0]._bodyFile, "string");
  assert.equal(indexed.requests[0].body, undefined);
  const file = path.join(
    app.store.directory(p.id),
    "apis",
    request.id + ".json",
  );
  const source = JSON.parse(await readFile(file, "utf8"));
  source.body = "changed";
  await writeFile(file, JSON.stringify(source));
  assert.equal(
    (await new Store(root).workspaceView(p.id)).requests[0].body,
    "changed",
  );
  assert.equal((await fresh.get(p.id)).requests[0].body, "changed");
});
test("history listing skips detached content and reads only a selected record under the project revision", async (t) => {
  const { api, p, app, root } = await fixture(t);
  for (const id of ["old", "new"])
    await app.store.append(p.id, "history", {
      id,
      name: id,
      response: { status: 200, body: id.repeat(400000) },
    });
  const view = await api("?workspaceView=recent");
  assert.equal(view.history[0].response.body, undefined);
  const query = "?workspaceView=record&id=new&revision=" + view.revision;
  assert.equal((await api(query)).record.response.body.length, 1200000);
  const dir = path.join(app.store.directory(p.id), "history");
  const manifest = JSON.parse(
    await readFile(path.join(dir, "requests.json"), "utf8"),
  );
  await rm(path.join(dir, "request-records", manifest.records[1] + ".json"));
  const fresh = new Store(root);
  assert.equal(
    (await fresh.list({ includeDescription: true }))[0].name,
    "lazy",
  );
  const list = await fresh.workspaceView(p.id);
  assert.equal(list.history.length, 2);
  assert.equal(
    (
      await fresh.workspaceView(p.id, {
        id: "new",
        hash: list.history[0]._recordKey,
        revision: String(view.revision),
      })
    ).response.body.length,
    1200000,
  );
  await assert.rejects(fresh.get(p.id), /ENOENT/);
  await api("?workspaceView=record&id=old&revision=0", undefined, 400);
});
test("cached project objects stay isolated", async (t) => {
  const { p, app, body } = await fixture(t);
  const first = await app.store.get(p.id);
  first.requests[0].body = "mutated";
  first.requests[0].headers.push({ key: "x", value: "1" });
  const other = await app.store.get(p.id);
  assert.equal(other.requests[0].body, body);
  assert.deepEqual(other.requests[0].headers, []);
});

test("large string fingerprints equal canonical JSON across Unicode and escape boundaries", () => {
  for (const middle of ["😀", "\ud800", "\udfff", '"\\\b\n', "汉字", "a"]) {
    const body =
      "a".repeat(65535) + middle + "b".repeat(65534) + "🧪" + "c".repeat(65536);
    const value = { requests: [{ body, name: "test" }] };
    const expected = createHash("sha256")
      .update(JSON.stringify(value))
      .digest("hex");
    assert.equal(projectFingerprint(value), expected);
  }
});

test("a cold startup discards the large body but preserves the authoritative snapshot", async (t) => {
  const { p, root, body, request } = await fixture(t);
  const reader = new Store(root);
  const view = await reader.workspaceView(p.id, undefined, {});
  assert.equal(typeof view.requests[0]._bodyFile, "string");
  assert.equal(view.requests[0].body, undefined);
  const detail = await reader.workspaceView(p.id, {
    id: request.id,
    bodyFingerprint: view._diskFingerprint,
  });
  assert.equal(detail.body, body);
  const full = await reader.get(p.id);
  assert.equal(full.requests[0].body, body);
  assert.equal(view._diskFingerprint, full._diskFingerprint);
});
