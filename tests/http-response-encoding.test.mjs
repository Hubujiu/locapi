import { responseDownloads } from "../src/response-downloads.mjs";
import { buffer } from "node:stream/consumers";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { createApp } from "../src/server.mjs";
import { executeRequest } from "../src/runtime.mjs";
import {
  captureManualResponseBytes,
  manualResponsePreview,
  decodeResponseText,
} from "../src/http-response-encoding.mjs";
import {
  responseByteLimit,
  textPreviewBase64,
} from "../src/shared/http-response-encodings.js";
test("manual byte evidence uses final decompressed HTTP bytes and stays out of ordinary execution", async (t) => {
  const data = Buffer.from([0xd6, 0xd0, 0xce, 0xc4]);
  const peer = createServer((req, res) => {
    if (req.url === "/start") {
      res.writeHead(302, { location: "/final" });
      res.end("first");
      return;
    }
    res.writeHead(200, {
      "content-type": "text/plain",
      "content-encoding": "gzip",
    });
    res.end(gzipSync(data));
  }).listen(0, "127.0.0.1");
  await once(peer, "listening");
  t.after(() => new Promise((done) => peer.close(done)));
  const url = "http://127.0.0.1:" + peer.address().port + "/start";
  const target = {
    name: "Synthetic",
    method: "GET",
    url,
    redirect: { mode: "same-origin" },
  };
  const plain = await executeRequest(target);
  assert.equal(manualResponsePreview(plain), undefined);
  const response = await executeRequest(target, undefined, {
    captureTextPreviewBytes: captureManualResponseBytes,
  });
  assert.equal(response.body, data.toString("utf8"));
  assert.equal(response.size, data.length);
  const preview = manualResponsePreview(response);
  assert.deepEqual(preview, { textPreviewBytes: data.toString("base64") });
  assert.equal(Object.hasOwn(response, "textPreviewBytes"), false);
  assert.deepEqual(
    decodeResponseText({
      encoding: "GBK",
      base64: preview.textPreviewBytes,
    }),
    { text: "中文" },
  );
});
test("binary codecs, old history, invalid inputs and oversize bodies never fabricate a text encoding", () => {
  for (const [type, bytes] of [
    ["application/msgpack", Buffer.from([0xc0])],
    ["image/png", Buffer.from([0x89])],
    ["text/plain", Buffer.alloc(0)],
    ["text/plain", Buffer.alloc(responseByteLimit + 1)],
  ]) {
    const response = { headers: { "content-type": type } };
    captureManualResponseBytes(response, bytes);
    assert.equal(manualResponsePreview(response), undefined);
  }
  const utf8 = Buffer.from("樂");
  const response = {
    headers: { "content-type": "application/vnd.api+json" },
    size: utf8.length,
    body: utf8.toString(),
  };
  captureManualResponseBytes(response, utf8);
  assert.deepEqual(manualResponsePreview(response), { textPreviewBytes: true });
  assert.equal(
    textPreviewBase64({ ...response, textPreviewBytes: true }),
    utf8.toString("base64"),
  );
  assert.equal(
    textPreviewBase64({ ...response, textPreviewBytes: true, size: 5 }),
    null,
  );
  assert.equal(textPreviewBase64(response), null);
  assert.throws(() =>
    decodeResponseText({ encoding: "unknown", base64: "QQ==" }),
  );
  assert.throws(() =>
    decodeResponseText({ encoding: "utf16le", base64: "@#==" }),
  );
  assert.throws(() =>
    decodeResponseText({
      encoding: "hex",
      base64: Buffer.alloc(responseByteLimit + 1).toString("base64"),
    }),
  );
});

test("manual execute returns complete binary download bytes without storing them in history", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "response-download-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const payload = Buffer.alloc(2_500_013);
  for (let index = 0; index < payload.length; index++)
    payload[index] = index % 251;
  const peer = createServer((req, res) => {
    if (req.url === "/start") {
      res.writeHead(302, { location: "/file" });
      res.end();
      return;
    }
    if (req.url === "/frame") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ text: '\n中😀"'.repeat(70000) }));
      return;
    }
    if (req.url === "/large") {
      res.writeHead(200, {
        "content-type": "text/plain",
        "content-encoding": "gzip",
      });
      res.end(gzipSync(Buffer.alloc(10 * 1024 * 1024, 65)));
      return;
    }
    if (req.url === "/empty") {
      res.writeHead(200, {
        "content-type": "application/x-example",
        "content-disposition": 'attachment; filename="empty.bin"',
      });
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/octet-stream" });
    res.end(payload);
  }).listen(0, "127.0.0.1");
  await once(peer, "listening");
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await Promise.all(
      [peer, app.server].map((server) => {
        server.closeAllConnections();
        return new Promise((done) => server.close(done));
      }),
    );
  });
  async function api(route, body) {
    const response = await fetch(app.url + "/api" + route, {
      method: body ? "POST" : "GET",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.ok, true, result.error);
    return result;
  }
  const project = await api("/projects", { name: "Binary response download" });
  const projectRoute = `/projects/${project.id}`;
  const target = `http://127.0.0.1:${peer.address().port}`;
  for (const [endpoint, bytes] of [
    ["/file", payload],
    ["/start", payload],
    ["/empty", Buffer.alloc(0)],
  ]) {
    const result = await api(projectRoute + "/execute", {
      request: {
        method: "GET",
        name: "Download",
        url: target + endpoint,
        redirect: endpoint === "/start" ? { mode: "same-origin" } : undefined,
      },
    });
    assert.equal(result.status, 200);
    assert.equal(result.size, bytes.length);
    assert.equal(result.body, "");
    assert.equal(result.binaryDownload, true);
    assert.equal(result.textPreviewBytes, undefined);
    assert(Buffer.from(result.rawBodyBase64, "base64").equals(bytes));
  }
  const downloads = responseDownloads();
  app.store.responseDownloads = downloads;
  t.after(() => downloads.close());
  const large = await api(projectRoute + "/execute", {
    request: { method: "GET", name: "Large", url: target + "/large" },
  });
  assert.equal(large.size, 10 * 1024 * 1024, large.error);
  assert.equal(large.outcome, "passed");
  assert.equal(large.downloadPreview, "A".repeat(4096));
  assert.ok(
    (await buffer(downloads.open(large.downloadToken))).equals(
      Buffer.alloc(large.size, 65),
    ),
  );
  await downloads.close();
  assert.throws(() => downloads.open(large.downloadToken), /过期/);
  const stored = await api(projectRoute);
  assert.ok(!JSON.stringify(stored).includes(large.downloadToken));
  assert.equal(stored.history.length, 4);
  const framed = await fetch(app.url + "/api" + projectRoute + "/execute", {
    method: "POST",
    headers: {
      "x-local-token": app.token,
      "x-locapi-frame": "1",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      request: { method: "GET", name: "frame", url: target + "/frame" },
    }),
  });
  assert.equal(framed.headers.get("x-locapi-frame"), "1");
  const { decodeResponseFrame, prettyLiveJSON } = await import(
    "../src/shared/response-json.js"
  );
  const result = decodeResponseFrame(await framed.text());
  assert.equal(result.status, 200);
  assert.ok(result.jsonPreview.first.startsWith('{\n    "text": '));
  assert.equal(
    (await api(projectRoute)).history[0].response.jsonPreview,
    undefined,
  );
  assert.equal(
    result.body === JSON.stringify({ text: '\n中😀"'.repeat(70000) }),
    true,
  );
  assert.equal(
    JSON.parse(prettyLiveJSON(result.body)).text === '\n中😀"'.repeat(70000),
    true,
  );
  assert.throws(() => decodeResponseFrame("bad"));
  for (const { response } of stored.history) {
    assert.ok(response);
    assert.equal(response.binaryDownload, undefined);
    assert.equal(response.rawBodyBase64, undefined);
    assert.equal(response.textPreviewBytes, undefined);
  }
});

test("sized response reuses its buffer across writes and never exposes unfilled bytes on HEAD", async (t) => {
  const data = Buffer.from("你好😀".repeat(100000));
  const peer = createServer((req, res) => {
    res.writeHead(200, { "content-length": data.length });
    if (req.method === "HEAD") return res.end();
    res.write(data.subarray(0, 65535));
    res.end(data.subarray(65535));
  });
  peer.listen(0, "127.0.0.1");
  await once(peer, "listening");
  t.after(() => new Promise((done) => peer.close(done)));
  for (const method of ["GET", "HEAD"]) {
    const reply = await executeRequest({
      name: "Buffer",
      method,
      url: "http://127.0.0.1:" + peer.address().port,
    });
    assert.equal(
      reply.body === (method === "GET" ? data.toString() : ""),
      true,
    );
  }
});
test("live response budget evicts oldest previews without dropping active or downloadable results", async () => {
  const { cacheResponse } = await import("../src/shared/response-json.js");
  const recent = new Set(["a", "b", "c"]);
  const initial = {
    a: { body: "abc" },
    b: { body: "def" },
    c: { bodyStreamed: true },
  };
  const next = cacheResponse(initial, recent, "d", { body: "ghi" }, "a", 12);
  assert.deepEqual(Object.keys(next), ["a", "c", "d"]);
  assert.equal(initial.b.body, "def");
  assert.deepEqual([...recent], ["a", "c", "d"]);
});
