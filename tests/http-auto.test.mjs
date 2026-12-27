import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import http2 from "node:http2";
import https from "node:https";
import net from "node:net";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { executeRequest } from "../src/runtime.mjs";
import { normalizeRequest } from "../src/core.mjs";
import { applyStepEdits } from "../src/shared/step-snapshot-model.js";

const key = await readFile(
  new URL("./fixtures/localhost.key", import.meta.url),
);
const cert = await readFile(
  new URL("./fixtures/localhost.crt", import.meta.url),
  "utf8",
);
const post = {
  method: "POST",
  bodyType: "raw",
  body: "原样发送一次",
  httpVersion: "auto",
  tls: { ca: cert },
};
async function serve(t, server) {
  const sockets = new Set();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "127.0.0.1:" + server.address().port;
}

test("Auto is explicit in a definition and a plan, absent versions remain 1.1", () => {
  assert.equal(normalizeRequest({}).httpVersion, "1.1");
  assert.equal(normalizeRequest(post).httpVersion, "auto");
  assert.throws(() => normalizeRequest({ httpVersion: "3" }), /协议版本/);
  const step = { request: normalizeRequest({}) };
  const next = applyStepEdits(step, { name: "Auto", httpVersion: "auto" }, {});
  assert.equal(next.request.httpVersion, "auto");
  assert.equal(step.request.httpVersion, "1.1");
});

for (const [name, create, expected] of [
  ["plain HTTP", () => http.createServer(), "1.1"],
  ["HTTPS without h2", () => https.createServer({ key, cert }), "1.1"],
  [
    "HTTPS with h2",
    () => http2.createSecureServer({ key, cert, allowHTTP1: true }),
    "2.0",
  ],
]) {
  test(
    "Auto negotiates " + name + " without probing or replaying POST",
    async (t) => {
      const server = create();
      let connections = 0;
      const seen = [];
      server.on("connection", () => connections++);
      server.on("request", async (req, res) => {
        let bytes = "";
        req.setEncoding("utf8");
        for await (const piece of req) bytes += piece;
        seen.push([req.httpVersion, req.method, req.url, bytes]);
        if (req.url === "/redirect") res.writeHead(307, { location: "/done" });
        res.end("ok");
      });
      const base =
        (name === "plain HTTP" ? "http://" : "https://") +
        (await serve(t, server));
      const response = await executeRequest({ ...post, url: base + "/first" });
      assert.equal(response.protocol, expected);
      assert.equal(response.body, "ok");
      assert.equal(connections, 1);
      assert.equal(response.timing.reusedConnection, false);
      assert.deepEqual(seen, [[expected, "POST", "/first", post.body]]);
      const redirected = await executeRequest({
        ...post,
        url: base + "/redirect",
        redirect: { mode: "same-origin" },
      });
      assert.equal(redirected.protocol, expected);
      assert.deepEqual(seen.slice(1), [
        [expected, "POST", "/redirect", post.body],
        [expected, "POST", "/done", post.body],
      ]);
      if (expected === "2.0") {
        const explicit = await executeRequest({
          ...post,
          url: base + "/explicit",
          headers: [{ key: "Connection", value: "close" }],
        });
        assert.equal(explicit.protocol, "1.1");
        await assert.rejects(
          executeRequest({ ...post, url: base + "/untrusted", tls: {} }),
          /certificate|self.signed/i,
        );
        assert.equal(seen.length, 4);
      }
    },
  );
}

test("Auto observes cancellation and the request deadline during TLS negotiation", async (t) => {
  const server = net.createServer((socket) => socket.resume());
  const url = "https://" + (await serve(t, server));
  const abort = new AbortController();
  server.once("connection", () => abort.abort());
  await assert.rejects(
    executeRequest({ ...post, url }, abort.signal),
    /取消|abort/i,
  );
  await assert.rejects(
    executeRequest({ ...post, url, timeout: 150 }),
    /请求超时/,
  );
});
