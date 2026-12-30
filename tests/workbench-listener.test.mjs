import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { reserveWorkbenchSession } from "../src/workbench-session.mjs";
import { createApp } from "../src/server.mjs";
import { listenForWorkbench } from "../src/workbench-listener.mjs";

test("dynamic listen rebinds restricted OS ports before exposing the application", async () => {
  const raw = new EventEmitter();
  const ports = [6667, 10080, 51001];
  let cycles = 0;
  raw.listen = (port, host, callback) => {
    assert.equal(port, 0);
    assert.equal(host, "127.0.0.1");
    callback();
  };
  raw.address = () => ({ port: ports[cycles] });
  raw.close = (callback) => {
    cycles++;
    callback();
  };
  await listenForWorkbench(raw, 0);
  assert.equal(raw.address().port, 51001);
  assert.equal(cycles, 2);
  assert.equal(raw.listenerCount("error"), 0);
});

async function pendingSession(t) {
  const root = await mkdtemp(path.join(tmpdir(), "workbench-reserved-"));
  const session = await reserveWorkbenchSession(root, 0, true);
  t.after(async () => {
    await session.discard();
    await rm(root, { recursive: true, force: true });
  });
  return { root, session, origin: new URL(session.launchUrl).origin };
}
test("early window requests wait for the real service and retain normal authentication", async (t) => {
  const { root, session, origin } = await pendingSession(t);
  const arrived = once(session.server, "request");
  const late = fetch(origin + "/api/session", {
    headers: { "x-local-token": session.token },
  });
  await arrived;
  const wrong = once(session.server, "request");
  const rejected = fetch(origin + "/api/projects");
  await wrong;
  const app = await createApp({
    root,
    port: 0,
    rememberPort: true,
    reservedSession: session,
  });
  t.after(() => app.close());
  assert.equal(app.launchUrl, session.launchUrl);
  assert.equal((await late).status, 200);
  assert.equal((await rejected).status, 403);
  assert.equal((await fetch(origin + "/api/projects")).status, 403);
});

test("a failed launch closes the waiting window request and releases the listener", async (t) => {
  const { session, origin } = await pendingSession(t);
  const arrived = once(session.server, "request");
  const failed = assert.rejects(
    fetch(origin + "/api/session", { signal: AbortSignal.timeout(4000) }),
    /fetch failed/,
  );
  await arrived;
  await session.discard();
  await failed;
  assert.equal(session.server.listening, false);
});
