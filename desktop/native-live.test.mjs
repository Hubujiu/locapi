import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { ReflectionService } from "@grpc/reflection";
import { Server as SocketIOServer } from "socket.io";
import { WebSocketServer } from "ws";
import { normalizeRequest } from "../src/core.mjs";
import { createApp } from "../src/server.mjs";
import { normalizeGrpcDefinition } from "../src/grpc.mjs";
import { nativeCLI } from "./native-sdk.mjs";
import { filterNativeTestOutput } from "./native-test-output.mjs";

const run = promisify(execFile);
const ui = fileURLToPath(new URL("./native-ui/", import.meta.url));
const fixtureSource =
  'import {mount} from "nsh"; import {Workbench} from "./Workbench"; mount(()=> <Workbench session={globalThis.process?.env?.LOCAL_API_NATIVE_SESSION}/>);';
// A test entry shares the app directory so NSH can bundle its imported images.
const fixtureEntry = (fixture, kind) =>
  path.join(ui, "." + path.basename(fixture) + "-" + kind + ".tsx");
const fixtureImport = (entry) =>
  JSON.stringify("../../" + path.basename(entry));

test(
  "native protocol controls exchange bytes with local peers and save terminal receipts",
  { timeout: 150000 },
  async (t) => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "local-api-native-live-"),
    );
    await mkdir(path.join(ui, ".nsh"), { recursive: true });
    const fixture = await mkdtemp(path.join(ui, ".nsh/live-"));
    const appEntry = fixtureEntry(fixture, "app");
    const grpcEntry = fixtureEntry(fixture, "grpc");
    const service = await createApp({ root, port: 0 });
    const hits = {
      websocket: [],
      tcp: [],
      socketio: [],
      socketAcks: [],
      socketConnections: 0,
      grpc: 0,
      streams: { Chat: [], Watch: [], Collect: [] },
      sse: [],
      graphql: [],
    };
    const planHits = [];
    const delayedRpc = Promise.withResolvers();
    const graphql = http.createServer(async (req, res) => {
      if (req.url === "/api/test-grpc-admitted") {
        await delayedRpc.promise;
        res.writeHead(204).end();
        return;
      }
      if (req.url === "/native-plan-proof") {
        planHits.push(req.headers["x-native-proof"]);
        res.writeHead(200, { "content-type": "application/json" });
        res.end('{"ok":true}');
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { query } = JSON.parse(Buffer.concat(chunks).toString());
      hits.graphql.push(query);
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          data: query.includes("__schema")
            ? {
                __schema: {
                  queryType: { name: "Query" },
                  types: [
                    {
                      kind: "OBJECT",
                      name: "Query",
                      fields: [
                        {
                          name: "hello",
                          args: [],
                          type: { kind: "SCALAR", name: "String" },
                        },
                      ],
                    },
                    { kind: "SCALAR", name: "String" },
                  ],
                  directives: [],
                },
              }
            : { hello: "本地响应" },
        }),
      );
    });
    const tcp = net.createServer((socket) =>
      socket.on("data", (data) => {
        hits.tcp.push(data);
        socket.write(data);
      }),
    );
    const events = http.createServer(async (req, res) => {
      const bytes = [];
      for await (const part of req) bytes.push(part);
      hits.sse.push([
        req.method,
        Buffer.concat(bytes).toString(),
        req.headers["x-local-demo"],
      ]);
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: local-event\n\n");
    });
    const websocket = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    websocket.on("connection", (socket) =>
      socket.on("message", (data) => {
        hits.websocket.push(data.toString());
        socket.send(data.toString());
      }),
    );
    const ioServer = http.createServer(),
      io = new SocketIOServer(ioServer);
    io.on("connection", (socket) => {
      hits.socketConnections++;
      socket.on("message", (value) => {
        hits.socketio.push(value);
        socket.emit("message", value);
      });
      socket.on("review", (value, ack) => {
        hits.socketio.push(value);
        ack("对端已确认");
        socket.emit("hidden-event", "未订阅消息");
        socket.emit("review-reply", "回执请求", (...args) =>
          hits.socketAcks.push(args),
        );
      });
    });
    const rpc = new grpc.Server();
    const streamMethods = [
      ["Watch", false, true],
      ["Collect", true, false],
      ["Chat", true, true],
    ];
    const proto =
      'syntax="proto3"; package demo; message Note { string text=1; } service Echo {rpc Say(Note) returns(Note);' +
      streamMethods
        .map(
          ([name, input, output]) =>
            "rpc " +
            name +
            "(" +
            (input ? "stream " : "") +
            "Note) returns (" +
            (output ? "stream " : "") +
            "Note);",
        )
        .join(" ") +
      "}";
    const protoPath = path.join(fixture, "fixture.proto");
    await writeFile(protoPath, proto);
    new ReflectionService(protoLoader.loadSync(protoPath)).addToServer(rpc);
    function noteText(bytes) {
      assert.equal(bytes[0], 10);
      assert.equal(bytes[1], bytes.length - 2);
      return bytes.subarray(2).toString("utf8");
    }
    rpc.addService(
      {
        ...Object.fromEntries(
          streamMethods.map(([name, requestStream, responseStream]) => [
            name,
            {
              path: "/demo.Echo/" + name,
              requestStream,
              responseStream,
              requestDeserialize: (bytes) => bytes,
              responseSerialize: (bytes) => bytes,
            },
          ]),
        ),
        say: {
          path: "/demo.Echo/Say",
          requestStream: false,
          responseStream: false,
          requestDeserialize: (bytes) => bytes,
          responseSerialize: (bytes) => bytes,
        },
      },
      {
        say(call, reply) {
          hits.grpc++;
          if (noteText(call.request) === "wait-for-cancel") {
            delayedRpc.resolve();
            return;
          }
          if (noteText(call.request) === "expect-denial") {
            reply({
              code: grpc.status.PERMISSION_DENIED,
              details: "fixture refused",
            });
            return;
          }
          reply(null, call.request);
        },
        Watch(call) {
          hits.streams.Watch.push(noteText(call.request));
          call.write(call.request);
          call.end();
        },
        Collect(call, reply) {
          let last;
          call.on("data", (bytes) => {
            hits.streams.Collect.push(noteText(bytes));
            last = bytes;
          });
          call.on("end", () => reply(null, last));
        },
        Chat(call) {
          const messages = [];
          hits.streams.Chat.push(messages);
          call.on("data", (bytes) => {
            messages.push(noteText(bytes));
            call.write(bytes);
          });
          call.on("end", () => call.end());
        },
      },
    );
    t.after(async () => {
      await service.close();
      for (const client of websocket.clients) client.terminate();
      rpc.forceShutdown();
      await Promise.all([
        new Promise((r) => websocket.close(r)),
        new Promise((r) => io.close(r)),
        ...[events, tcp, graphql].map(
          (server) => new Promise((r) => server.close(r)),
        ),
      ]);
      await Promise.all([
        rm(root, { recursive: true, force: true }),
        rm(fixture, { recursive: true, force: true }),
        rm(appEntry, { force: true }),
        rm(grpcEntry, { force: true }),
      ]);
    });
    const listen = async (server) => {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      return server.address().port;
    };
    const [tcpPort, ssePort, ioPort, rpcPort, graphqlPort] = await Promise.all([
      listen(tcp),
      listen(events),
      listen(ioServer),
      new Promise((res, rej) =>
        rpc.bindAsync(
          "127.0.0.1:0",
          grpc.ServerCredentials.createInsecure(),
          (err, port) => (err ? rej(err) : res(port)),
        ),
      ),
      listen(graphql),
    ]);
    const databaseFile = path.join(root, "native-session.sqlite");
    const database = new DatabaseSync(databaseFile);
    database.exec(
      "CREATE TABLE native_entry(value TEXT); INSERT INTO native_entry VALUES ('临时会话验证')",
    );
    database.close();
    const peers = {
      ws: "ws://127.0.0.1:" + websocket.address().port,
      tcp: tcpPort,
      sse: "http://127.0.0.1:" + ssePort,
      socketio: "http://127.0.0.1:" + ioPort,
      grpc: "grpc://127.0.0.1:" + rpcPort,
      graphql: "http://127.0.0.1:" + graphqlPort + "/graphql",
      databaseFile,
    };
    const seed = await service.store.create("协议工作台");
    seed.environments[0].variables.greeting = "本地环境";
    seed.requests.push(
      normalizeRequest({
        id: "plan-native-proof",
        name: "计划回显",
        method: "GET",
        folder: "计划样例",
        url: "http://127.0.0.1:" + graphqlPort + "/native-plan-proof",
        headers: [{ key: "X-Native-Proof", value: "example-only" }],
      }),
    );
    seed.settings.grpcDefinitions = streamMethods.map(([method]) =>
      normalizeGrpcDefinition({
        name: "本地 " + method,
        target: peers.grpc,
        proto,
        service: "demo.Echo",
        method,
        timeoutMs: 30000,
      }),
    );
    seed.protocols = [
      {
        id: "saved-native-sse",
        name: "带环境的事件流",
        type: "sse",
        url: peers.sse,
        method: "POST",
        body: "收到 {{greeting}}",
        bodyType: "text",
        templateMode: "variables",
        handshake: { requiredHeaders: ["x-local-demo"] },
      },
    ];
    await service.store.save(seed);
    await writeFile(appEntry, fixtureSource);
    await writeFile(
      grpcEntry,
      "import " +
        JSON.stringify("./" + path.basename(appEntry)) +
        '; import {Storage} from "nsh";' +
        "fetch(" +
        JSON.stringify(new URL("/api/test-grpc-admitted", peers.graphql).href) +
        ').then(r=>{if(r.ok)return Storage.setItem("fixture.rpc.admitted","yes")});',
    );
    const scenario = [
      'import {open,test} from "nsh/test";',
      'import {exerciseMessaging,exerciseGrpc,exerciseHttpAndDatabase} from "../../tests/live-transports";',
      'import {exercisePlans} from "../../tests/live-plans";',
      'import {exerciseDictionary} from "../../tests/live-dictionary";',
      'import {exerciseDocumentShares} from "../../tests/live-shares";',
      'import {exerciseProjectSettings} from "../../tests/live-project-settings";',
      'import {exerciseWindowClose} from "../../tests/live-window-close";',
      // Navigation mounts before the live project restores its initial page.
      "const launch=async(entry=" +
        fixtureImport(appEntry) +
        ')=>{const app=await open(entry,{width:1188,height:848,platform:"linux",network:"live"});await app.waitFor("text:计划样例");return app;};',
      "const peers=" + JSON.stringify(peers) + ";",
      'test("messaging sessions",async()=>exerciseMessaging(await launch(),peers));',
      'test("gRPC calls and streams",async()=>exerciseGrpc(await launch(' +
        fixtureImport(grpcEntry) +
        "),peers));",
      'test("SSE, GraphQL and database sessions",async()=>exerciseHttpAndDatabase(await launch(),peers));',
      'test("project settings",async()=>exerciseProjectSettings(await launch(),peers.databaseFile));',
      'test("document sharing",async()=>exerciseDocumentShares(await launch()));',
      'test("saved plans",async()=>exercisePlans(await launch()));',
      'test("dictionary",async()=>exerciseDictionary(await launch()));',
      'test("native window cancels dirty close then exits after discard",async()=>exerciseWindowClose(await open("../../App.tsx",{width:1188,height:848,platform:"linux",network:"live"})));',
    ].join("\n");
    await writeFile(path.join(fixture, "protocols.test.tsx"), scenario);
    await t.test("native UI journeys", async () => {
      try {
        await run(
          await nativeCLI(),
          ["test", path.relative(ui, path.join(fixture, "protocols.test.tsx"))],
          {
            cwd: ui,
            env: {
              ...process.env,
              LOCAL_API_NATIVE_SESSION: service.launchUrl,
            },
            timeout: 120000,
            maxBuffer: 512 * 1024,
          },
        );
      } catch (error) {
        const filter = filterNativeTestOutput();
        const lines = (
          (error.stdout || "") +
          "\n" +
          (error.stderr || "")
        ).split(/\r?\n/);
        assert.fail(
          lines
            .map(filter)
            .filter((line) => line !== undefined)
            .join("\n"),
        );
      }
    });
    await t.test("local peers receive the expected traffic", async () => {
      assert.deepEqual(planHits, ["example-only"]);
      assert.deepEqual(hits.websocket, ["native-ws"]);
      assert.equal(Buffer.concat(hits.tcp).toString(), "native-tcp");
      assert.deepEqual(hits.socketio, ["native-io", "native-ack"]);
      assert.deepEqual(hits.socketAcks, [["本机回应", 2]]);
      assert.equal(hits.socketConnections, 1);
      assert.deepEqual(hits.sse, [
        ["GET", "", undefined],
        ["POST", "收到 本地环境", "fixture"],
      ]);
      assert.equal(hits.grpc, 3);
      assert.deepEqual(hits.streams, {
        Watch: ["服务端初始请求"],
        Collect: ["collect-first", "collect-last"],
        Chat: [["双向一", "双向二"], ["待取消"]],
      });
      assert.equal(hits.graphql.length, 2);
      assert.match(hits.graphql[0], /__schema/);
      assert.match(hits.graphql[1], /^query Query \{\s+hello\s+\}$/);
    });
    const [first] = await service.store.list(),
      project = await service.store.get(first.id);
    await t.test(
      "saved project, share and protocol receipts match the UI",
      async () => {
        assert.equal(project.protocolRuns.length, 12);
        assert.deepEqual(
          project.protocolRuns
            .filter((run) => run.type === "grpc" && run.mode !== "session")
            .map((run) => run.result.status.code)
            .sort(),
          [0, grpc.status.CANCELLED, grpc.status.PERMISSION_DENIED],
        );
        const socket = project.settings.socketioDefinitions.find(
          (d) => d.name === "原生事件调试",
        );
        assert.deepEqual(socket.events, ["review-reply"]);
        const editor = project.settings.wireTabEditors[socket.id];
        assert.equal(editor.messages[0].body, "native-ack");
        assert.equal(editor.expectAck, true);
        assert.deepEqual(editor.listenerRows, [
          { name: "review-reply", description: "需回复", enabled: true },
        ]);
        assert.equal(project.description, "本机原生配置验证");
        assert.equal(
          project.settings.statuses.find((status) => status.isDefault)?.name,
          "已核对",
        );
        assert.equal(
          project.environments.find((item) => item.name === "核对环境")
            ?.variables.site,
          "本地",
        );
        assert.equal(
          project.settings.globalParameters.headers.find(
            (row) => row.key === "X-Review",
          )?.value,
          "native",
        );
        assert(project.requests.some((item) => item.name === "Native A"));
        assert(!project.requests.some((item) => item.name === "Native B"));
        const share = project.settings.documentShares.find(
          (r) => r.name === "原生受限文档",
        );
        assert.equal(share.access, "password");
        assert.equal(share.period, "7");
        assert.deepEqual(share.refs, [
          "http:" + project.requests.find((r) => r.name === "Native A").id,
        ]);
        assert(!JSON.stringify(project).includes("local-demo-passphrase"));
        const savedPlan = project.plans.find(
          (plan) => plan.name === "本机顺序验证",
        );
        assert.equal(savedPlan.steps.length, 1);
        assert.equal(savedPlan.steps[0].request.name, "计划回显");
        assert.equal(savedPlan.steps[0].request.beforeScript, "");
        assert.equal(savedPlan.steps[0].request.timeout, 14000);
        assert.deepEqual(
          savedPlan.steps[0].request.assertions.map(
            ({ target, op, value }) => ({
              target,
              op,
              value,
            }),
          ),
          [{ target: "status", op: "eq", value: 200 }],
        );
        const original = project.requests.find(
          (r) => r.id === "plan-native-proof",
        );
        assert.equal(original.assertions.length, 0);
        assert.notEqual(original.timeout, 14000);
        assert.equal(
          project.runs.filter(
            (r) => r.planId === savedPlan.id && r.status === "passed",
          ).length,
          1,
        );
        const address =
          service.url + "/docs/share/" + project.id + "/" + share.id;
        const challenge = await fetch(address);
        assert.match(await challenge.text(), /share-challenge/);
        for (const asset of [
          "document-share-reader.js",
          "document-share-reader.css",
        ]) {
          const response = await fetch(new URL(asset, service.url));
          assert.equal(response.status, 200);
          assert.match(
            response.headers.get("content-type"),
            asset.endsWith(".js") ? /javascript/ : /css/,
          );
        }
        const authorized = await fetch(address, {
          method: "POST",
          headers: {
            origin: service.url,
            "content-type": "application/x-www-form-urlencoded",
            accept: "application/json",
          },
          body: new URLSearchParams({ password: "local-demo-passphrase" }),
        });
        assert.equal(authorized.status, 204);
        const cookie = authorized.headers.get("set-cookie").split(";")[0];
        const html = await (
          await fetch(address, { headers: { cookie } })
        ).text();
        assert.match(html, /Native A/);
        assert.doesNotMatch(html, /原生事件调试/);
        const streamed = project.protocolRuns.filter(
          (run) => run.type === "grpc" && run.mode === "session",
        );
        assert.equal(streamed.length, 4);
        assert.deepEqual(streamed.map((run) => run.result.status.code).sort(), [
          0,
          0,
          0,
          grpc.status.CANCELLED,
        ]);
        assert(
          !JSON.stringify(project).includes(databaseFile),
          "Session connection leaked into the project",
        );
      },
    );
    await t.test("saved dictionary matches the model draft", async () => {
      assert.equal(
        project.parameterDictionary.find((e) => e.key === "reviewCode").default,
        "A-01",
      );
      assert.equal(
        project.parameterDictionary.filter((e) => e.key === "reviewImported")
          .length,
        1,
      );
      assert.ok(
        project.modelFolders?.some((f) => f.name === "订单模型"),
        "The model folder must be present in the saved project",
      );
      const order = project.dictionary.find((m) => m.name === "本机订单模型");
      assert.ok(order, "The model draft must reach the saved dictionary");
      assert.deepEqual(order.schema.required, ["orderId"]);
      assert.equal(order.schema.properties.orderId.type, "string");
    });
  },
);

test("native schema-only Mock import persists through reopen and sends its generated response", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "local-api-native-mock-"));
  const service = await createApp({ root, port: 0 });
  await mkdir(path.join(ui, ".nsh"), { recursive: true });
  const fixture = await mkdtemp(path.join(ui, ".nsh/mock-"));
  const appEntry = fixtureEntry(fixture, "app");
  t.after(async () => {
    await service.close();
    await Promise.all(
      [root, fixture].map((p) => rm(p, { recursive: true, force: true })),
    );
    await rm(appEntry, { force: true });
  });
  const project = await service.store.create("Native Mock import");
  await writeFile(appEntry, fixtureSource);
  await writeFile(
    path.join(fixture, "mock.test.tsx"),
    [
      'import {open,test} from "nsh/test";',
      'import {exerciseSchemaMock} from "../../tests/live-schema-mock";',
      'test("import, reopen and send",()=>exerciseSchemaMock(()=>open(' +
        fixtureImport(appEntry) +
        ',{width:1188,height:848,platform:"linux",network:"live"})));',
    ].join("\n"),
  );
  try {
    await run(
      await nativeCLI(),
      ["test", path.relative(ui, path.join(fixture, "mock.test.tsx"))],
      {
        cwd: ui,
        env: { ...process.env, LOCAL_API_NATIVE_SESSION: service.launchUrl },
        timeout: 35000,
      },
    );
  } catch (error) {
    const filter = filterNativeTestOutput();
    assert.fail(
      (error.stdout + "\n" + error.stderr)
        .split(/\r?\n/)
        .map(filter)
        .filter(Boolean)
        .join("\n"),
    );
  }
  const saved = await service.store.get(project.id);
  const item = saved.requests.find((r) => r.name === "原生窗口 Schema Mock");
  assert.deepEqual(item.examples, []);
  assert.equal(item.responses[0].status, "201");
  assert.equal(saved.history.at(0).response.status, 201);
  assert.equal(saved.history.at(0).response.body, '"persisted-schema-reply"');
});
