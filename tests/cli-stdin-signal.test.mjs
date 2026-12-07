import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Store } from "../src/runtime.mjs";
import { snapshotPlan } from "../src/core.mjs";

test(
  "CLI interrupt abandons pending credential stdin, while an unflagged run ignores the open pipe",
  { timeout: 60000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "cli-stdin-signal-"));
    const store = new Store(root);
    let hits = 0;
    const peer = http.createServer((req, res) => {
      hits++;
      res.end("ok");
    });
    peer.listen(0, "127.0.0.1");
    await once(peer, "listening");
    t.after(async () => {
      await new Promise((resolve) => peer.close(resolve));
      await rm(root, { recursive: true, force: true });
    });
    const project = await store.create("stdin");
    project.plans = [
      snapshotPlan({
        id: "p",
        name: "p",
        steps: [
          {
            id: "s",
            request: {
              method: "GET",
              url: "http://127.0.0.1:" + peer.address().port,
            },
          },
        ],
      }),
    ];
    await store.save(project);
    for (const flagged of [true, false]) {
      const ready =
        "const input=process.stdin;const iterator=input[Symbol.asyncIterator].bind(input);input[Symbol.asyncIterator]=()=>{process.send('reading');return iterator()};if(process.platform==='win32')process.once('message',()=>process.emit('SIGINT'));process.channel.unref()";
      const child = fork(
        new URL("../scripts/run-plan.mjs", import.meta.url),
        [
          "--project",
          project.id,
          "--plan",
          "p",
          ...(flagged ? ["--credentials-stdin"] : []),
        ],
        {
          env: { ...process.env, LOCAL_API_DATA: root },
          execArgv: flagged
            ? ["--import", "data:text/javascript," + encodeURIComponent(ready)]
            : [],
          stdio: ["pipe", "pipe", "pipe", "ipc"],
        },
      );
      const closed = once(child, "close");
      t.after(() => {
        if (child.exitCode === null && !child.signalCode) child.kill();
      });
      let stderr = "";
      child.stderr.on("data", (data) => {
        stderr += data;
      });
      child.stdout.resume();
      child.stdin.on("error", () => {});
      child.stdin.write('{"private-fixture":');
      if (flagged) {
        const [state] = await Promise.race([
          once(child, "message"),
          closed.then(([code]) => {
            throw Error(
              "CLI exited before reading credentials (code " + code + ")",
            );
          }),
        ]);
        assert.equal(state, "reading");
        if (process.platform === "win32") child.send("interrupt");
        else child.kill("SIGINT");
      }
      const [code, signal] = await closed;
      assert.equal(signal, null);
      assert.equal(code, flagged ? 2 : 0);
      if (flagged) assert.match(stderr, /取消/);
      assert.equal(stderr.includes("private-fixture"), false);
      assert.equal(hits, flagged ? 0 : 1);
      assert.equal((await store.get(project.id)).runs.length, flagged ? 0 : 1);
    }
  },
);
