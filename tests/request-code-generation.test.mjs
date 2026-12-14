import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { generateRequestCode } from "../src/request-code-generation.mjs";
import { requestCodeTargets } from "../src/shared/request-code-targets.js";

const base = {
  url: "http://127.0.0.1:1/a?flag&x=%2f&x=2",
  method: "POST",
  bodyType: "raw",
  body: `{"n":9007199254740993,"x":1,"x":2}`,
};

const referenceClients = {
  "shell/curl": "curl ",
  "shell/httpie": "http --ignore-stdin",
  "shell/wget": "wget ",
  "c/libcurl": "curl_easy_setopt",
  "clojure/clj_http": "clj-http.client",
  "csharp/httpclient": "new HttpClient()",
  "csharp/restsharp": "new RestClient(",
  "go/native": "net/http",
  "http/1.1": " HTTP/1.1\r\n",
  "java/asynchttp": "DefaultAsyncHttpClient",
  "java/nethttp": "java.net.http",
  "java/okhttp": "new OkHttpClient()",
  "java/unirest": "Unirest.request",
  "javascript/axios": "axios.request",
  "javascript/fetch": "fetch(",
  "javascript/jquery": "$.ajax(",
  "javascript/xhr": "new XMLHttpRequest()",
  "kotlin/okhttp": "RequestBody.Companion.toRequestBody",
  "node/axios": "axios.request",
  "node/fetch": "fetch(",
  "node/native": 'from "node:http"',
  "node/request": 'require("request")',
  "node/unirest": 'require("unirest")',
  "objc/nsurlsession": "NSURLSessionDataTask",
  "ocaml/cohttp": "Cohttp_lwt_unix.Client.call",
  "php/curl": "curl_setopt_array",
  "php/http1": "new HttpRequest(",
  "php/http2": "new http\\Client\\Request(",
  "powershell/webrequest": "Invoke-WebRequest",
  "powershell/restmethod": "Invoke-RestMethod",
  "python/python3": "http.client",
  "python/requests": "requests.request",
  "r/httr": "library(httr)",
  "ruby/native": "Net::HTTPGenericRequest",
  "swift/nsurlsession": "URLSession.shared",
};

test("all 35 reference formats have a distinct catalog entry and emit the selected client", () => {
  const keys = requestCodeTargets.map(
    ({ target, client }) => target + "/" + client,
  );
  assert.deepEqual(keys, Object.keys(referenceClients));
  assert.equal(
    new Set(requestCodeTargets.map(({ id }) => id)).size,
    keys.length,
  );
  const request = {
    ...base,
    bodyType: "json",
    body: '{ "n":9007199254740993, "x":1, "x":2, "text":"中文" }\r\n',
    headers: [{ key: "x-check", value: "it's \\ literal" }],
  };
  for (const { target, client, label } of requestCodeTargets) {
    const { code } = generateRequestCode(request, target, client);
    assert(code.includes(referenceClients[target + "/" + client]), label);
    assert(code.includes("flag&x=%2f&x=2"), label);
    assert(code.includes("x-check"), label);
    assert(code.includes("application/json"), label);
    assert(code.includes("9007199254740993"), label);
    assert(!code.includes("9007199254740992"), label);
    if (target === "java") assert(code.includes("\\u4e2d\\u6587"), label);
    assert(!code.includes("application/json\r\ncontent-type:"), label);
    const bodyless = generateRequestCode(
      { ...request, method: "GET", body: "", bodyType: "none" },
      target,
      client,
    );
    assert(bodyless.code.includes("flag&x=%2f&x=2"), label);
    assert(!bodyless.code.includes("9007199254740993"), label);
  }
});

test("raw HTTP frames the literal UTF-8 body and strips the URL fragment", () => {
  const body = "中文\r\n";
  const { code } = generateRequestCode(
    { ...base, url: base.url + "#fragment", body },
    "http",
    "1.1",
  );
  assert.equal(
    code,
    "POST /a?flag&x=%2f&x=2 HTTP/1.1\r\nHost: 127.0.0.1:1\r\nContent-Length: 8\r\n\r\n" +
      body,
  );
});

const multipartForm = [
  {
    key: "tag",
    value: "中文\r\n'quoted'",
    contentType: "text/plain; charset=utf-8",
  },
  { key: "tag", value: "" },
  {
    key: "asset",
    filename: "原件.bin",
    type: "file",
    value: "/wABDQqA",
    contentType: "application/x-fixture",
  },
  { key: "skip", type: "file", requiresFile: true, enabled: false },
];

const multipartRequest = {
  ...base,
  bodyType: "form-data",
  form: multipartForm,
};

function expectedMultipart(boundary) {
  return Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="tag"\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n中文\r\n'quoted'\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="tag"\r\n\r\n\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="asset"; filename="原件.bin"\r\nContent-Type: application/x-fixture\r\n\r\n`,
    ),
    Buffer.from([255, 0, 1, 13, 10, 128]),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
}

const boundaryIn = (value) =>
  /multipart\/form-data; boundary=([-a-z0-9]+)/.exec(value)?.[1];

test("all executable clients embed the same wire format for multipart text, repeated fields and binary files", () => {
  for (const { target, client, label } of requestCodeTargets) {
    if (target === "http") continue;
    const { code } = generateRequestCode(multipartRequest, target, client);
    const boundary = boundaryIn(code);
    assert(boundary, label);
    assert(
      code
        .replaceAll("\n", "")
        .includes(expectedMultipart(boundary).toString("base64")),
      label,
    );
    assert(
      code.includes(
        client === "httpie"
          ? " | http "
          : referenceClients[target + "/" + client],
      ),
      label,
    );
    assert(!code.includes("localapi-body-"), label);
    assert(code.includes("flag&x=%2f&x=2"), label);
  }
});

test("raw HTTP represents multipart text and explains why binary file bytes require a client", () => {
  const { code } = generateRequestCode(
    { ...multipartRequest, form: multipartForm.slice(0, 2) },
    "http",
    "1.1",
  );
  const boundary = boundaryIn(code);
  assert(boundary);
  const [, ...parts] = code.split("\r\n\r\n");
  assert(
    code.includes(
      "Content-Length: " + Buffer.byteLength(parts.join("\r\n\r\n")),
    ),
  );
  assert(code.endsWith(`\r\n--${boundary}--\r\n`));
  assert(code.includes("Content-Type: text/plain; charset=utf-8\r\n\r\n中文"));
  assert.throws(
    () => generateRequestCode(multipartRequest, "http", "1.1"),
    /二进制字节/,
  );
});

test("multipart rejects unresolved imported files and ambiguous transport headers", () => {
  const missing = { ...multipartForm[2], requiresFile: true, value: "" };
  assert.throws(
    () =>
      generateRequestCode(
        { ...multipartRequest, form: [missing] },
        "node",
        "native",
      ),
    /重新选择/,
  );
  for (const target of ["node", "shell"]) {
    const client = target === "node" ? "native" : "curl";
    assert.throws(
      () =>
        generateRequestCode(
          {
            ...multipartRequest,
            headers: [{ key: "Content-Length", value: "1" }],
          },
          target,
          client,
        ),
      /自定义传输头/,
    );
    assert.throws(
      () =>
        generateRequestCode(
          {
            ...multipartRequest,
            auth: {
              type: "apiKey",
              in: "header",
              key: "Content-Type",
              value: "secret",
            },
          },
          target,
          client,
        ),
      /API-key/,
    );
  }
});

test("multipart files above the text code limit can be generated without truncation", () => {
  const bytes = Buffer.alloc(2 * 1024 * 1024, 255);
  const request = {
    ...multipartRequest,
    form: [
      {
        key: "asset",
        type: "file",
        filename: "asset.bin",
        value: bytes.toString("base64"),
      },
    ],
  };
  for (const [target, client] of [
    ["node", "native"],
    ["java", "nethttp"],
  ]) {
    const { code } = generateRequestCode(request, target, client);
    assert(code.length > 2 * 1024 * 1024);
    assert(boundaryIn(code));
    if (target === "java") {
      assert(code.includes('String.join("", new String[]'));
      assert(
        Math.max(
          ...code
            .match(/[A-Za-z\d+/]{100,}={0,2}/g)
            .map((chunk) => chunk.length),
        ) <= 48000,
      );
    }
  }
});

test(
  "generated Node and Python multipart requests match the expected bytes on a local server",
  { timeout: 20000 },
  async (t) => {
    const { spawnSync } = await import("node:child_process");
    const python = process.platform === "win32" ? "python" : "python3";
    const received = [];
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const data of req) chunks.push(data);
      received.push({
        method: req.method,
        url: req.url,
        boundary: boundaryIn(req.headers["content-type"]),
        body: Buffer.concat(chunks),
      });
      res.end("ok");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const request = {
      ...multipartRequest,
      url: `http://127.0.0.1:${server.address().port}/upload?flag&x=%2f`,
    };
    const commands = [
      ["node", "fetch"],
      ["node", "native"],
    ];
    if (spawnSync(python, ["--version"]).status === 0)
      commands.push(["python", "python3"]);
    for (const [target, client] of commands) {
      const { code } = generateRequestCode(request, target, client);
      const args =
        target === "node"
          ? [
              process.execPath,
              [
                "--input-type=module",
                "-e",
                client === "fetch" ? "await " + code : code,
              ],
            ]
          : [python, ["-c", code]];
      const child = spawn(...args, {
        stdio: ["ignore", "ignore", "pipe"],
        timeout: 6000,
      });
      let error = "";
      child.stderr.on("data", (chunk) => {
        error += chunk;
      });
      const status = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      });
      assert.equal(status, 0, error);
      const observed = received.shift();
      assert.equal(observed.method, "POST");
      assert.equal(observed.url, "/upload?flag&x=%2f");
      assert.deepEqual(
        observed.body,
        expectedMultipart(observed.boundary),
        target + "/" + client,
      );
    }
  },
);

test("browser-only restricted headers fail while server clients can represent them", () => {
  const request = { ...base, cookies: [{ key: "session", value: "example" }] };
  for (const client of ["axios", "fetch", "jquery", "xhr"])
    assert.throws(
      () => generateRequestCode(request, "javascript", client),
      /浏览器.*cookie/i,
    );
  assert.match(
    generateRequestCode(request, "node", "native").code,
    /session=example/,
  );
});

test("generation preserves literal raw bodies and encoded URLs without running a request", () => {
  for (const [target, client] of [
    ["node", "fetch"],
    ["python", "python3"],
    ["go", "native"],
  ]) {
    const result = generateRequestCode(base, target, client);
    assert.equal(typeof result.code, "string");
    assert(result.code.includes("flag&x=%2f&x=2"));
    assert(result.code.includes("9007199254740993"));
    assert(result.warnings.length);
  }
});

test("Node Fetch and native snippets send the intended query, headers and literal body locally", async (t) => {
  const seen = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (x) => chunks.push(x));
    req.on("end", () => {
      seen.push({
        url: req.url,
        method: req.method,
        header: req.headers["x-check"],
        body: Buffer.concat(chunks).toString(),
      });
      res.end("ok");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = {
    ...base,
    url: `http://127.0.0.1:${server.address().port}/a?flag&x=%2f&x=2`,
    headers: [{ key: "x-check", value: "it's \\ test" }],
  };
  for (const client of ["fetch", "native"]) {
    const { code } = generateRequestCode(request, "node", client);
    const child = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        client === "fetch" ? `await ${code}` : code,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (x) => {
      stderr += x;
    });
    const status = await new Promise((resolve) => child.once("close", resolve));
    assert.equal(status, 0, stderr);
    assert.deepEqual(
      seen.shift(),
      {
        url: "/a?flag&x=%2f&x=2",
        method: "POST",
        header: "it's \\ test",
        body: request.body,
      },
      client,
    );
  }
});

test("rejects unsupported or unsafe inputs instead of silently changing them", () => {
  assert.throws(() => generateRequestCode(base, "node", "missing"), /不支持/);
  assert.throws(
    () =>
      generateRequestCode(
        { ...base, url: "http://example.test/path?" },
        "python",
        "python3",
      ),
    /查询分隔符/,
  );
  assert.throws(
    () => generateRequestCode({ ...base, body: "\ud800" }, "go", "native"),
    /Unicode/,
  );
  assert.throws(
    () =>
      generateRequestCode(
        {
          ...base,
          headers: [{ key: "x-context", value: '{"enabled": true,"n": 1}' }],
        },
        "python",
        "python3",
      ),
    /保真/,
  );
  for (const [key, value] of [
    ["x-\ud800", "v"],
    ["x-key", "v\r\nInjected: x"],
  ]) {
    assert.throws(() =>
      generateRequestCode(
        { ...base, auth: { type: "apiKey", in: "header", key, value } },
        "go",
        "native",
      ),
    );
  }
  const code = generateRequestCode(
    {
      ...base,
      auth: { type: "apiKey", in: "header", key: "x-key", value: 123 },
    },
    "go",
    "native",
  ).code;
  assert(code.includes('req.Header.Add("x-key", "123")'));
  assert.throws(
    () =>
      generateRequestCode(
        { ...base, url: "http://alice:secret@example.test/a" },
        "node",
        "fetch",
      ),
    /认证/,
  );
  for (const key of ["__proto__", "constructor"]) {
    assert.throws(
      () =>
        generateRequestCode(
          { ...base, headers: [{ key, value: "x" }] },
          "node",
          "fetch",
        ),
      /请求头/,
    );
  }
  assert.throws(
    () =>
      generateRequestCode(
        { ...base, url: "http://example.com/a'b" },
        "node",
        "fetch",
      ),
    /安全/,
  );
  assert.throws(
    () =>
      generateRequestCode(
        { ...base, proxy: "http://127.0.0.1:10" },
        "node",
        "fetch",
      ),
    /代理/,
  );
  assert.throws(
    () => generateRequestCode({ ...base, httpVersion: "2" }, "node", "fetch"),
    /HTTP\/2/,
  );
  assert.throws(
    () => generateRequestCode({ ...base, body: "\ud800" }, "python", "python3"),
    /Unicode/,
  );
});

test("Python standard-library example preserves raw JSON bytes on the wire", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const binary = process.platform === "win32" ? "python" : "python3";
  if (spawnSync(binary, ["--version"]).error)
    return t.skip("Python is not installed on this host");
  let resolveSeen;
  const seen = new Promise((resolve) => {
    resolveSeen = resolve;
  });
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (x) => chunks.push(x));
    req.on("end", () => {
      resolveSeen({ url: req.url, body: Buffer.concat(chunks).toString() });
      res.end("ok");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { code } = generateRequestCode(
    {
      ...base,
      url: `http://127.0.0.1:${server.address().port}/a?flag&x=%2f&x=2`,
    },
    "python",
    "python3",
  );
  const child = spawn(binary, ["-c", code], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (x) => {
    stderr += x;
  });
  const status = await new Promise((resolve) => child.once("close", resolve));
  assert.equal(status, 0, stderr);
  assert.deepEqual(await seen, { url: "/a?flag&x=%2f&x=2", body: base.body });
});

test("HTTP generation resolves the project environment without mutating the project", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { createApp } = await import("../src/server.mjs");
  const root = await mkdtemp(join(tmpdir(), "request-code-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    app.server.closeAllConnections();
    await new Promise((resolve) => app.server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const project = await app.store.create("Code");
  project.globalVariables = { value: "abc" };
  await app.store.save(project);
  const before = await app.store.get(project.id);
  const call = (data, headers = {}) =>
    fetch(`${app.url}/api/projects/${project.id}/code-generation`, {
      method: "POST",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify(data),
    });
  const input = {
    request: { url: "http://example.test/{{value}}", method: "GET" },
    target: "node",
    client: "fetch",
  };
  const response = await call(input);
  assert.equal(response.status, 200);
  assert((await response.json()).code.includes("http://example.test/abc"));
  for (const { target, client } of requestCodeTargets) {
    const reply = await call({ ...input, target, client });
    assert.equal(reply.status, 200, await reply.clone().text());
    const generated = await reply.json();
    assert.equal(generated.target, target);
    assert.equal(generated.client, client);
    assert(generated.code.includes(referenceClients[target + "/" + client]));
  }
  const multipartReply = await call({
    request: { ...multipartRequest, url: input.request.url },
    target: "node",
    client: "native",
  });
  assert.equal(multipartReply.status, 200, await multipartReply.clone().text());
  const multipartCode = (await multipartReply.json()).code;
  assert(multipartCode.includes("http://example.test/abc"));
  assert(
    multipartCode.includes(
      expectedMultipart(boundaryIn(multipartCode)).toString("base64"),
    ),
  );
  assert.deepEqual(await app.store.get(project.id), before);
  const pythonInput = {
    request: {
      ...base,
      body: "中文😀 {{value}}",
      preScript: 'throw new Error("SCRIPT_MUST_NOT_EXECUTE")',
      postScript: 'throw new Error("SCRIPT_MUST_NOT_EXECUTE")',
    },
    target: "python",
    client: "python3",
  };
  const pythonResponse = await call(pythonInput);
  assert.equal(pythonResponse.status, 200);
  const generated = await pythonResponse.json();
  assert(generated.code.includes("abc"));
  assert(!JSON.stringify(generated).includes("SCRIPT_MUST_NOT_EXECUTE"));
  assert.deepEqual(await app.store.get(project.id), before);
  const rejected = await call({
    ...pythonInput,
    request: { ...base, body: "private-body-secret\ud800" },
  });
  assert.equal(rejected.status, 400);
  assert(!(await rejected.text()).includes("private-body-secret"));
  assert.deepEqual(await app.store.get(project.id), before);

  assert.equal(
    (await call(input, { Origin: "https://untrusted.example" })).status,
    403,
  );
  assert.equal((await call({ ...input, client: "other" })).status, 400);
});

test("Go example sends the intended literal request on the local wire", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const version = spawnSync("go", ["version"], { encoding: "utf8" });
  if (
    version.error ||
    version.status !== 0 ||
    !/^go version go/.test(version.stdout)
  )
    return t.skip("Go toolchain is not available on this host");
  const dir = await mkdtemp(join(tmpdir(), "codegen-go-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let resolveSeen;
  const seen = new Promise((resolve) => {
    resolveSeen = resolve;
  });
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (x) => chunks.push(x));
    req.on("end", () => {
      resolveSeen({
        url: req.url,
        body: Buffer.concat(chunks).toString(),
        header: req.headers["x-key"],
      });
      res.end("ok");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { code } = generateRequestCode(
    {
      ...base,
      url: `http://127.0.0.1:${server.address().port}/a?flag&x=%2f&x=2`,
      auth: { type: "apiKey", in: "header", key: "x-key", value: 123 },
    },
    "go",
    "native",
  );
  const source = join(dir, "main.go");
  await writeFile(source, code);
  const child = spawn("go", ["run", source], {
    env: { ...process.env, GO111MODULE: "off" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (x) => {
    stderr += x;
  });
  const status = await new Promise((resolve) => child.once("close", resolve));
  assert.equal(status, 0, stderr);
  assert.deepEqual(await seen, {
    url: "/a?flag&x=%2f&x=2",
    body: base.body,
    header: "123",
  });
});

test(
  "Python UTF-8 bodies execute as exact bytes, not JSON or Python source",
  { timeout: 30000 },
  async (t) => {
    const { spawnSync } = await import("node:child_process");
    const binary = process.platform === "win32" ? "python" : "python3";
    const version = spawnSync(binary, ["--version"], { encoding: "utf8" });
    // This regression must actually execute Python; missing Python is a failure.
    assert.equal(version.status, 0, version.error?.message);
    assert.match(version.stdout, /^Python 3\./);
    const received = [];
    const server = createServer((req, res) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        received.push({
          body: Buffer.concat(chunks),
          headers: req.headers,
          url: req.url,
          method: req.method,
        });
        res.end("ok");
      });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const samples = [
      ["raw", '中文😀 e\u0301 é "quote" \\path\r\n\0\b\f\t\x7f\u2028\u2029'],
      ["json", '  {"中文":"😀","n":900719925474099312345,"x":1,"x":2} \r\n'],
      ["xml", '<根 属性="😀">e\u0301 &amp; 中文</根>\r\n'],
      ["raw", '\"); __import__("sys").stdout.write("EXECUTED"); #\\\n\0'],
      ["raw", ""],
      ["raw", "ASCII true false null 123"],
    ];
    for (const [bodyType, body] of samples) {
      const request = {
        ...base,
        bodyType,
        body,
        url: `http://127.0.0.1:${server.address().port}/a?flag&x=%2f&x=2#ignored`,
        headers: [{ key: "x-check", value: 'quote" slash\\ true false null' }],
        auth: { type: "basic", username: "user", password: "secret" },
      };
      const before = structuredClone(request);
      const count = received.length;
      const { code, warnings } = generateRequestCode(
        request,
        "python",
        "python3",
      );
      assert.deepEqual(request, before);
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(
        received.length,
        count,
        "generation must not send a request",
      );
      assert(!warnings.join().includes("secret"));
      assert(!code.includes("json.loads") && !code.includes("json.dumps"));
      const child = spawn(binary, ["-c", code], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "",
        stderr = "";
      child.stdout.on("data", (data) => {
        stdout += data;
      });
      child.stderr.on("data", (data) => {
        stderr += data;
      });
      const status = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      });
      assert.equal(status, 0, stderr);
      assert.match(stdout, /^ok\r?\n$/);
      assert.equal(stderr, "");
      const seen = received[count];
      assert.deepEqual(seen.body, Buffer.from(body, "utf8"));
      assert.equal(
        seen.headers["content-length"],
        String(Buffer.byteLength(body)),
      );
      assert.equal(
        seen.headers.authorization,
        "Basic " + Buffer.from("user:secret").toString("base64"),
      );
      assert.equal(seen.headers["x-check"], request.headers[0].value);
      assert.equal(seen.url, "/a?flag&x=%2f&x=2");
      assert.equal(seen.method, "POST");
    }
  },
);

test("Python Unicode support retains transport boundaries and source budgets", () => {
  for (const body of ["\ud800", "\udfff", "ok\ud800end"]) {
    assert.throws(
      () => generateRequestCode({ ...base, body }, "python", "python3"),
      /Unicode/,
    );
  }
  for (const change of [
    { bodyType: "binary" },
    { protocolScripts: { pre: 'throw new Error("must not execute")' } },
    { form: [{ key: "upload", value: "secret-file", type: "file" }] },
    { method: "GET" },
    { method: "HEAD" },
    { headers: [{ key: "content-length", value: "1" }] },
    { headers: [{ key: "transfer-encoding", value: "chunked" }] },
    { auth: { type: "digest", username: "u", password: "private-secret" } },
  ]) {
    assert.throws(() =>
      generateRequestCode({ ...base, ...change }, "python", "python3"),
    );
  }
  for (const body of ["a".repeat(1024 * 1024), "中".repeat(100000)]) {
    assert.throws(
      () => generateRequestCode({ ...base, body }, "python", "python3"),
      /1 MiB/,
    );
  }
  for (const method of ["GET", "HEAD"]) {
    const { code } = generateRequestCode(
      { url: "https://[::1]:8443/a?x=%2f&x=2", method, bodyType: "none" },
      "python",
      "python3",
    );
    assert(code.includes('HTTPSConnection("[::1]:8443")'));
    assert(code.includes(`conn.request("${method}", "/a?x=%2f&x=2")`));
    assert(!code.includes("payload"));
  }
});
