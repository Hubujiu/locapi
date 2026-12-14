import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import { exportOpenAPI, importCurl, toCurl } from "../src/core.mjs";
import { executeRequest } from "../src/runtime.mjs";
import {
  endpointMethods,
  openAPIHTTPMethods,
} from "../src/shared/http-methods.js";
import { preferences } from "../src/shared/workbench-preference-model.js";

const extensions = endpointMethods.filter(
  (method) => !openAPIHTTPMethods.includes(method),
);

test("new request defaults offer all 15 methods in screenshot order", () => {
  assert.deepEqual(
    preferences.requestMethod.options.map(([method]) => method),
    "POST GET PUT PATCH DELETE COPY HEAD OPTIONS LINK UNLINK PURGE LOCK UNLOCK PROPFIND VIEW".split(
      " ",
    ),
  );
});

test("extended HTTP methods survive cURL import and are sent over HTTP/1.1", async (t) => {
  const seen = [];
  // A raw HTTP fixture accepts VIEW even if Node's server parser rejects it.
  const origin = createServer((socket) => {
    let request = "";
    socket.on("data", (chunk) => {
      request += chunk.toString();
      const end = request.indexOf("\r\n\r\n");
      if (end === -1) return;
      const headers = request.slice(0, end);
      const body = request.slice(end + 4);
      const length = Number(
        headers.match(/^content-length: (\d+)$/im)?.[1] || 0,
      );
      if (Buffer.byteLength(body) < length) return;
      seen.push({ line: headers.split("\r\n")[0], body });
      socket.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
    });
  });
  origin.listen(0, "127.0.0.1");
  await once(origin, "listening");
  t.after(() => new Promise((resolve) => origin.close(resolve)));
  const url = `http://127.0.0.1:${origin.address().port}/resource`;

  for (const method of extensions) {
    const request = importCurl(`curl -X ${method} ${url}`);
    assert.equal(importCurl(toCurl(request)).method, method);
    const body = method === "PROPFIND" ? "<propfind/>" : "";
    const result = await executeRequest({
      ...request,
      bodyType: body ? "raw" : "none",
      body,
    });
    assert.equal(result.status, 204);
    assert.deepEqual(seen.at(-1), {
      line: `${method} /resource HTTP/1.1`,
      body,
    });
  }
});

test("OpenAPI export explicitly rejects HTTP methods it cannot represent", () => {
  const request = importCurl("curl -X PROPFIND http://localhost/resource");
  assert.throws(
    () => exportOpenAPI({ requests: [request] }),
    /OpenAPI.*PROPFIND/,
  );
});
