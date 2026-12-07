import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server.mjs";
import { normalizeProtocol } from "../src/protocol-definitions.mjs";

const base = {
  id: "saved-sse",
  name: "Existing",
  type: "sse",
  url: "http://127.0.0.1:1/events",
};
const advanced = normalizeProtocol({
  ...base,
  folder: "Synthetic",
  method: "POST",
  body: "draft {{local_fixture}}",
  templateMode: "variables",
  handshake: {
    headers: { "content-type": "text/plain" },
    requiredHeaders: ["authorization", "x-fixture"],
  },
  duration: 855,
});
const metadata = { ...base, name: "Renamed", port: 0 };
test("one real owner PUT normalizes rename and a fresh GET returns all SSE options", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "workbench-sse-metadata-owner-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const project = await app.store.create("Synthetic");
  project.protocols = [advanced];
  await app.store.save(project);
  const url = new URL(app.launchUrl);
  const token = new URLSearchParams(url.hash.slice(1)).get("token");
  const endpoint = url.origin + "/api/projects/" + project.id;
  const headers = {
    "content-type": "application/json",
    "x-local-token": token,
  };
  const read = async () => {
    const found = await fetch(endpoint, { headers });
    assert.equal(found.status, 200);
    return found.json();
  };
  const current = await read();
  const edited = { ...current.protocols[0], name: metadata.name };
  const response = await fetch(endpoint, {
    headers,
    method: "PUT",
    body: JSON.stringify({ ...current, protocols: [edited] }),
  });
  assert.equal(response.status, 200);
  const reloaded = await read();
  assert.equal(reloaded.configRevision, current.configRevision + 1);
  assert.deepEqual(reloaded.protocols, [
    { ...current.protocols[0], name: metadata.name },
  ]);
  assert.deepEqual(reloaded.history, current.history);
});
