import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/server.mjs";
import { assembleApipostDirectory } from "../src/apipost-directory.mjs";
import { chooseImportDirectory } from "../desktop/native-import-directory.mjs";
import { nativeDirectoryFixture } from "./fixtures/apipost-directory.mjs";
import { modernApipostFixture } from "./fixtures/apipost-modern.mjs";

async function startHttpServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    server,
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

async function apiCall(app, route, method = "GET", body) {
  const res = await fetch(app.url + route, {
    method,
    headers: {
      "x-local-token": app.token,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

test("settings import applies Swagger path choices and creates a project only after confirmation", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "settings-project-import-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const { data: current } = await apiCall(app, "/api/projects", "POST", {
    name: "现有项目",
  });
  const route = "/api/projects/" + current.id;
  const document = {
    swagger: "2.0",
    info: { title: "Orders", version: "1.0" },
    host: "orders.example.invalid",
    schemes: ["http"],
    basePath: "/v2/",
    paths: {
      "/orders": { get: { responses: { 200: { description: "OK" } } } },
    },
  };
  for (const [basePath, host, url] of [
    [false, false, "{{baseUrl}}/orders"],
    [true, false, "{{baseUrl}}/v2/orders"],
    [false, true, "http://orders.example.invalid/orders"],
    [true, true, "http://orders.example.invalid/v2/orders"],
  ]) {
    const input = {
      format: "openapi",
      document,
      selection: { mode: "all" },
      options: { swaggerPath: { basePath, host } },
    };
    const args = {
      name: "订单导入",
      directory: path.join(root, "imports"),
      input,
    };
    const preview = await apiCall(
      app,
      route + "/import-new-preview",
      "POST",
      args,
    );
    assert.equal(preview.status, 200, JSON.stringify(preview.data));
    assert.deepEqual(preview.data.blockers, []);
    assert.equal(
      (await apiCall(app, "/api/projects")).data.length,
      1 + Number(basePath) + Number(host) * 2,
    );
    assert.equal(existsSync(args.directory), basePath || host);
    const token = preview.data.token;
    const changed = await apiCall(app, route + "/import-new-apply", "POST", {
      ...args,
      name: "其他名称",
      token,
    });
    assert.equal(changed.status, 400);
    const apply = await apiCall(app, route + "/import-new-apply", "POST", {
      ...args,
      token,
    });
    assert.equal(apply.status, 200, JSON.stringify(apply.data));
    const saved = apply.data.project;
    assert.equal(saved.configRevision, preview.data.configRevision + 1);
    assert.equal(saved.requests[0].url, url);
    assert.equal(
      (await apiCall(app, "/api/projects/" + saved.id)).data.requests[0].url,
      url,
    );
    assert.ok(existsSync(path.join(args.directory, saved.id, "project.json")));
    assert.equal(
      (
        await apiCall(app, route + "/import-new-apply", "POST", {
          ...args,
          token,
        })
      ).status,
      400,
    );
  }
  assert.deepEqual((await apiCall(app, route)).data.requests, []);
});

test("Apizza and Eolink exports preview and import requests, folders and Eolink environments", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "settings-native-export-"));
  const app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const { data: current } = await apiCall(app, "/api/projects", "POST", {
    name: "导入项目",
  });
  const route = "/api/projects/" + current.id;
  const apizzaRequest = {
    name: "新增订单",
    method: "POST",
    url: "/orders",
    header_params: [{ key: "Content-Type", value: "application/json" }],
    body_type: "raw",
    body_raw: '{"id":42}',
  };
  const eoRequest = {
    baseInfo: {
      apiName: "更新订单",
      apiURI: "/orders/{id}",
      apiRequestType: "2",
      apiSuccessMock: '{"ok":true}',
      apiSuccessStatusCode: "200",
    },
    urlParam: [{ paramKey: "mode", paramInfo: "test" }],
  };
  for (const [format, document] of [
    [
      "apizza",
      {
        version: "1.0",
        project_info: { name: "订单" },
        categorys: [
          {
            name: "交易",
            sub_categorys: [{ name: "订单", api_list: [apizzaRequest] }],
          },
        ],
      },
    ],
    [
      "eolink",
      {
        projectInfo: { projectName: "订单" },
        apiGroupList: [{ groupName: "订单", apiList: [eoRequest] }],
        env: [{ envName: "开发", frontURI: "https://orders.example.invalid" }],
      },
    ],
  ]) {
    const input = {
      format,
      document: JSON.stringify(document),
      selection: { mode: "all" },
    };
    const preview = await apiCall(
      app,
      route + "/import-preview",
      "POST",
      input,
    );
    assert.equal(preview.status, 200, JSON.stringify(preview.data));
    assert.deepEqual(preview.data.blockers, []);
    const apply = await apiCall(app, route + "/import-apply", "POST", {
      input,
      token: preview.data.token,
    });
    assert.equal(apply.status, 200, JSON.stringify(apply.data));
  }
  const saved = (await apiCall(app, route)).data;
  assert.deepEqual(
    saved.requests.map(({ method, folder }) => [method, folder]),
    [
      ["POST", "交易/订单"],
      ["PUT", "订单"],
    ],
  );
  assert.equal(saved.requests[0].body, '{"id":42}');
  assert.equal(saved.requests[1].query[0].key, "mode");
  assert.equal(saved.requests[1].examples[0].body, '{"ok":true}');
  assert.equal(
    saved.environments.find(({ name }) => name === "开发").variables.baseUrl,
    "https://orders.example.invalid",
  );
});

test("Batch 1.1 & 1.2: OpenAPI URL import + servers as services & environments + switch target & restart persistence", async (t) => {
  const hitsA = [];
  const hitsB = [];
  const serverA = await startHttpServer((req, res) => {
    hitsA.push({ method: req.method, url: req.url });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ backend: "A", path: req.url }));
  });
  const serverB = await startHttpServer((req, res) => {
    hitsB.push({ method: req.method, url: req.url });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ backend: "B", path: req.url }));
  });
  t.after(async () => {
    await serverA.close();
    await serverB.close();
  });

  const openApiSpec = {
    openapi: "3.0.3",
    info: { title: "Order Service", version: "1.0.0" },
    servers: [
      { url: `${serverA.url}/v1`, description: "Primary Cluster" },
      { url: `${serverB.url}/v2`, description: "Backup Cluster" },
    ],
    paths: {
      "/orders": {
        get: {
          summary: "List Orders",
          operationId: "listOrders",
          responses: {
            200: {
              description: "OK",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { ok: { type: "boolean" } },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
  const openApiYaml = [
    "openapi: 3.0.3",
    "info:",
    "  title: YAML Spec",
    "  version: '1.0'",
    "servers:",
    `  - url: ${serverA.url}`,
    "    description: YAML Primary",
    "paths:",
    "  /yaml-ping:",
    "    get:",
    "      summary: YAML Ping",
    "      responses:",
    "        '200':",
    "          description: OK",
  ].join("\n");

  const specServer = await startHttpServer((req, res) => {
    if (req.url === "/openapi.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(openApiSpec));
    } else if (req.url === "/openapi.yaml") {
      res.writeHead(200, { "content-type": "application/yaml" });
      res.end(openApiYaml);
    } else if (req.url === "/not-openapi") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ hello: "world" }));
    } else if (req.url === "/slow") {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify(openApiSpec));
        }
      }, 2000);
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not Found");
    }
  });
  t.after(() => specServer.close());

  const root = await mkdtemp(path.join(tmpdir(), "batch1-openapi-"));
  let app = await createApp({ root, port: 0 });
  const stop = async () => {
    await app.close();
  };
  t.after(async () => {
    await stop();
    await rm(root, { recursive: true, force: true });
  });

  // --- Project 1: URL import + save servers as project services + switch service ---
  const projSvc = await app.store.create("OpenAPI Services Project");
  const baselineBefore = await app.store.get(projSvc.id);

  // Invalid inputs & errors leave zero partial state
  for (const badBody of [
    { url: "" },
    { url: "ftp://127.0.0.1/spec.json" },
    { url: "http://user:pass@127.0.0.1/spec.json" },
    { url: `${specServer.url}/missing` },
    { url: `${specServer.url}/not-openapi` },
  ]) {
    const failed = await apiCall(
      app,
      `/api/projects/${projSvc.id}/import-url`,
      "POST",
      badBody,
    );
    assert.equal(failed.status, 400, JSON.stringify(failed));
  }

  // Cancelled fetch leaves zero partial state
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  await assert.rejects(
    fetch(app.url + `/api/projects/${projSvc.id}/import-url`, {
      method: "POST",
      headers: {
        "x-local-token": app.token,
        "content-type": "application/json",
      },
      body: JSON.stringify({ url: `${specServer.url}/slow` }),
      signal: ac.signal,
    }),
  );
  assert.deepEqual(
    (await app.store.get(projSvc.id)).requests,
    baselineBefore.requests,
  );

  // Valid JSON URL fetch
  const fetched = await apiCall(
    app,
    `/api/projects/${projSvc.id}/import-url`,
    "POST",
    { url: `${specServer.url}/openapi.json` },
  );
  assert.equal(fetched.status, 200, JSON.stringify(fetched));
  assert.equal(fetched.data.name, "Order Service");
  assert.equal(fetched.data.serverCandidates.length, 2);
  assert.equal(fetched.data.serverCandidates[0].bindable, true);
  assert.equal(fetched.data.serverCandidates[1].bindable, true);

  // Preview without apply (cancel scenario) leaves zero changes
  const cancelledPreview = await apiCall(
    app,
    `/api/projects/${projSvc.id}/import-preview`,
    "POST",
    {
      format: "openapi",
      document: fetched.data.document,
      selection: { mode: "all" },
      options: {
        openAPIServers: {
          mode: "services",
          selectedIndices: [0, 1],
          defaultIndex: 0,
        },
      },
    },
  );
  assert.equal(cancelledPreview.status, 200, JSON.stringify(cancelledPreview));
  assert.equal(cancelledPreview.data.blockers.length, 0);
  assert.equal(cancelledPreview.data.serverCandidates.length, 2);
  assert.equal((await app.store.get(projSvc.id)).requests.length, 0);
  assert.equal((await app.store.get(projSvc.id)).servers.length, 0);

  // Apply with servers saved as project services
  const svcInput = {
    format: "openapi",
    document: fetched.data.document,
    selection: { mode: "all" },
    options: {
      openAPIServers: {
        mode: "services",
        selectedIndices: [0, 1],
        defaultIndex: 0,
      },
    },
  };
  const applied = await apiCall(
    app,
    `/api/projects/${projSvc.id}/import-apply`,
    "POST",
    { input: svcInput, token: cancelledPreview.data.token },
  );
  assert.equal(applied.status, 200, JSON.stringify(applied));

  // Restart server and read back project
  await stop();
  app = await createApp({ root, port: 0 });
  const reopenedSvc = (await apiCall(app, `/api/projects/${projSvc.id}`, "GET"))
    .data;
  assert.equal(reopenedSvc.servers.length, 2);
  assert.equal(reopenedSvc.servers[0].name, "Primary Cluster");
  assert.equal(reopenedSvc.servers[1].name, "Backup Cluster");
  assert.equal(reopenedSvc.requests.length, 1);
  const orderReq = reopenedSvc.requests[0];
  assert.equal(orderReq.url, "/orders");
  assert.equal(orderReq.serviceId, reopenedSvc.servers[0].id);

  // Execute request -> goes to Server A (/v1/orders)
  const runA = await apiCall(
    app,
    `/api/projects/${projSvc.id}/execute`,
    "POST",
    { request: orderReq },
  );
  assert.equal(runA.status, 200, JSON.stringify(runA));
  assert.equal(JSON.parse(runA.data.body).backend, "A");
  assert.equal(hitsA.at(-1).url, "/v1/orders");

  // Switch bound OpenAPI service to Backup Cluster, save, restart, execute -> goes to Server B (/v2/orders)
  reopenedSvc.requests[0].serviceId = reopenedSvc.servers[1].id;
  const savedSwitch = await apiCall(
    app,
    `/api/projects/${projSvc.id}`,
    "PUT",
    reopenedSvc,
  );
  assert.equal(savedSwitch.status, 200, JSON.stringify(savedSwitch));
  await stop();
  app = await createApp({ root, port: 0 });
  const afterSwitch = (await apiCall(app, `/api/projects/${projSvc.id}`, "GET"))
    .data;
  assert.equal(afterSwitch.requests[0].serviceId, afterSwitch.servers[1].id);
  const runB = await apiCall(
    app,
    `/api/projects/${projSvc.id}/execute`,
    "POST",
    { request: afterSwitch.requests[0] },
  );
  assert.equal(runB.status, 200, JSON.stringify(runB));
  assert.equal(JSON.parse(runB.data.body).backend, "B");
  assert.equal(hitsB.at(-1).url, "/v2/orders");

  // --- Project 2: URL YAML + save servers as project environments + switch environment ---
  const projEnv = await app.store.create("OpenAPI Environments Project");
  const yamlFetched = await apiCall(
    app,
    `/api/projects/${projEnv.id}/import-url`,
    "POST",
    { url: `${specServer.url}/openapi.yaml` },
  );
  assert.equal(yamlFetched.status, 200, JSON.stringify(yamlFetched));
  assert.equal(yamlFetched.data.name, "YAML Spec");
  assert.equal(yamlFetched.data.serverCandidates.length, 1);

  const envInput = {
    format: "openapi",
    document: fetched.data.document,
    selection: { mode: "all" },
    options: {
      openAPIServers: {
        mode: "environments",
        selectedIndices: [0, 1],
        defaultIndex: 1,
      },
    },
  };
  const envPreview = await apiCall(
    app,
    `/api/projects/${projEnv.id}/import-preview`,
    "POST",
    envInput,
  );
  assert.equal(envPreview.status, 200, JSON.stringify(envPreview));
  assert.equal(envPreview.data.blockers.length, 0);
  const envApplied = await apiCall(
    app,
    `/api/projects/${projEnv.id}/import-apply`,
    "POST",
    { input: envInput, token: envPreview.data.token },
  );
  assert.equal(envApplied.status, 200, JSON.stringify(envApplied));

  await stop();
  app = await createApp({ root, port: 0 });
  const reopenedEnv = (await apiCall(app, `/api/projects/${projEnv.id}`, "GET"))
    .data;
  assert.equal(reopenedEnv.servers.length, 1);
  const primaryEnv = reopenedEnv.environments.find(
    (e) => e.name === "Primary Cluster",
  );
  const backupEnv = reopenedEnv.environments.find(
    (e) => e.name === "Backup Cluster",
  );
  assert.ok(primaryEnv && backupEnv);
  assert.equal(reopenedEnv.requests[0].serviceId, reopenedEnv.servers[0].id);

  // Execute with Backup environment -> Server B
  const envRunB = await apiCall(
    app,
    `/api/projects/${projEnv.id}/execute`,
    "POST",
    { request: reopenedEnv.requests[0], environmentId: backupEnv.id },
  );
  assert.equal(envRunB.status, 200, JSON.stringify(envRunB));
  assert.equal(JSON.parse(envRunB.data.body).backend, "B");

  // Switch to Primary environment -> Server A
  const envRunA = await apiCall(
    app,
    `/api/projects/${projEnv.id}/execute`,
    "POST",
    { request: reopenedEnv.requests[0], environmentId: primaryEnv.id },
  );
  assert.equal(envRunA.status, 200, JSON.stringify(envRunA));
  assert.equal(JSON.parse(envRunA.data.body).backend, "A");
});

test("Batch 1.3: Import Apifox, YApi, HAR, Insomnia (v4 & v5) and Apidoc through preview, apply and restart", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "batch1-extra-formats-"));
  let app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });

  const fixtures = [
    {
      format: "apifox",
      document: JSON.stringify({
        apifoxProject: "1.0.0",
        info: { name: "Apifox Sample" },
        projectSetting: {
          servers: [{ id: "main", name: "Apifox 主服务" }],
        },
        environments: [
          {
            id: "env1",
            name: "Apifox 测试",
            baseUrls: { main: "http://127.0.0.1:41100" },
            variables: [{ name: "tenant", value: "acme" }],
          },
        ],
        globalVariables: [{ name: "gKey", value: "gVal" }],
        apiCollection: [
          {
            name: "Root",
            items: [
              {
                name: "Users",
                items: [
                  {
                    name: "Create User",
                    api: {
                      method: "post",
                      path: "/users/{id}",
                      serverId: "main",
                      parameters: {
                        path: [{ name: "id", example: "7", required: true }],
                        query: [{ name: "dry", example: "true", enable: true }],
                        header: [{ name: "X-Role", example: "admin" }],
                      },
                      auth: { type: "bearer", bearer: { token: "tok-apifox" } },
                      requestBody: {
                        type: "application/json",
                        example: '{"name":"Ada"}',
                        jsonSchema: {
                          type: "object",
                          properties: { name: { type: "string" } },
                        },
                      },
                      responses: [
                        {
                          id: "r200",
                          name: "OK",
                          code: 200,
                          contentType: "json",
                        },
                      ],
                      responseExamples: [
                        {
                          responseId: "r200",
                          name: "Created",
                          data: '{"ok":true}',
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
        docCollection: [
          {
            name: "Guides",
            items: [{ name: "Auth Guide", content: "# Auth\nBearer" }],
          },
        ],
        schemaCollection: [
          {
            name: "Models",
            items: [
              {
                name: "UserModel",
                schema: {
                  jsonSchema: {
                    type: "object",
                    properties: { id: { type: "string" } },
                  },
                },
              },
            ],
          },
        ],
      }),
      verify(proj) {
        assert.equal(proj.requests.length, 1);
        assert.equal(proj.requests[0].name, "Create User");
        assert.equal(proj.requests[0].folder, "Users");
        assert.equal(proj.requests[0].auth.type, "bearer");
        assert.equal(proj.requests[0].auth.token, "tok-apifox");
        assert.equal(proj.requests[0].examples.length, 1);
        assert.equal(proj.documents.length, 1);
        assert.equal(proj.documents[0].title, "Auth Guide");
        assert.equal(proj.dictionary.length, 1);
        assert.equal(proj.dictionary[0].name, "UserModel");
        assert.equal(proj.servers.length, 1);
        assert.equal(proj.globalVariables.gKey, "gVal");
        assert.ok(proj.environments.some((e) => e.name === "Apifox 测试"));
      },
    },
    {
      format: "yapi",
      document: JSON.stringify([
        {
          name: "订单模块",
          list: [
            {
              title: "创建订单",
              method: "POST",
              path: "/api/orders/:orderId",
              req_params: [{ name: "orderId", example: "99", desc: "订单号" }],
              req_query: [{ name: "source", example: "app", required: "1" }],
              req_headers: [{ name: "X-App", value: "ios" }],
              req_body_type: "json",
              req_body_is_json_schema: true,
              req_body_other: JSON.stringify({
                type: "object",
                properties: { amount: { type: "number" } },
              }),
              res_body_type: "json",
              res_body_is_json_schema: false,
              res_body: '{"code":0,"id":99}',
              markdown: "## 创建订单说明",
            },
          ],
        },
      ]),
      verify(proj) {
        assert.equal(proj.requests.length, 1);
        const r = proj.requests[0];
        assert.equal(r.name, "创建订单");
        assert.equal(r.folder, "订单模块");
        assert.equal(r.url, "{{baseUrl}}/api/orders/{orderId}");
        assert.equal(r.bodyType, "json");
        assert.equal(r.schema.properties.amount.type, "number");
        assert.equal(r.examples.length, 1);
        assert.equal(r.description, "## 创建订单说明");
      },
    },
    {
      format: "har",
      document: JSON.stringify({
        log: {
          version: "1.2",
          creator: { name: "Audit", version: "1" },
          entries: [
            {
              request: {
                method: "POST",
                url: "http://127.0.0.1:41200/items?page=2",
                headers: [
                  { name: ":authority", value: "127.0.0.1:41200" },
                  { name: "Content-Type", value: "application/json" },
                  { name: "X-Trace", value: "har-1" },
                ],
                queryString: [{ name: "page", value: "2" }],
                cookies: [{ name: "sid", value: "cookie-1" }],
                postData: {
                  mimeType: "application/json",
                  text: '{"item":"book"}',
                },
              },
              response: {
                status: 201,
                headers: [{ name: "Content-Type", value: "application/json" }],
                content: {
                  mimeType: "application/json",
                  text: '{"created":true}',
                },
              },
            },
          ],
        },
      }),
      verify(proj) {
        assert.equal(proj.requests.length, 1);
        const r = proj.requests[0];
        assert.equal(r.method, "POST");
        assert.equal(r.url, "http://127.0.0.1:41200/items");
        assert.equal(r.query[0].key, "page");
        assert.equal(r.cookies[0].key, "sid");
        assert.equal(r.bodyType, "json");
        assert.equal(r.body, '{"item":"book"}');
        assert.equal(r.examples[0].status, 201);
        assert.ok(!r.headers.some((h) => h.key.startsWith(":")));
      },
    },
    {
      format: "insomnia",
      document: JSON.stringify({
        _type: "export",
        __export_format: 4,
        resources: [
          { _id: "wrk_1", _type: "workspace", name: "Insomnia WS" },
          {
            _id: "fld_1",
            _type: "request_group",
            parentId: "wrk_1",
            name: "Auth",
          },
          {
            _id: "env_base",
            _type: "environment",
            parentId: "wrk_1",
            name: "Base",
            data: { baseUrl: "http://127.0.0.1:41300", common: "yes" },
          },
          {
            _id: "env_sub",
            _type: "environment",
            parentId: "env_base",
            name: "Staging",
            data: { baseUrl: "http://127.0.0.1:41301" },
          },
          {
            _id: "req_1",
            _type: "request",
            parentId: "fld_1",
            name: "Sign In",
            method: "POST",
            url: "{{ _.baseUrl }}/login",
            headers: [{ name: "X-Client", value: "insomnia" }],
            parameters: [{ name: "lang", value: "zh" }],
            authentication: { type: "bearer", token: "ins-tok" },
            body: { mimeType: "application/json", text: '{"user":"alice"}' },
          },
        ],
      }),
      verify(proj) {
        assert.equal(proj.requests.length, 1);
        const r = proj.requests[0];
        assert.equal(r.name, "Sign In");
        assert.equal(r.folder, "Auth");
        assert.equal(r.url, "{{baseUrl}}/login");
        assert.equal(r.auth.type, "bearer");
        assert.equal(r.auth.token, "ins-tok");
        const staging = proj.environments.find((e) => e.name === "Staging");
        assert.ok(staging);
        assert.equal(staging.variables.baseUrl, "http://127.0.0.1:41301");
        assert.equal(staging.variables.common, "yes");
      },
    },
    {
      format: "apidoc",
      document: JSON.stringify([
        {
          type: "post",
          url: "/members/:memberId",
          title: "Update Member",
          group: "Member",
          groupTitle: "会员管理",
          description: "<p>Update member profile</p>",
          header: {
            fields: {
              Header: [
                {
                  field: "X-Api-Key",
                  type: "String",
                  defaultValue: "k1",
                  optional: false,
                },
              ],
            },
          },
          parameter: {
            fields: {
              Parameter: [
                { field: "memberId", type: "String", optional: false },
                {
                  field: "nickname",
                  type: "String",
                  defaultValue: "Bob",
                  optional: false,
                },
              ],
            },
            examples: [
              { title: "Req", type: "json", content: '{"nickname":"Bob"}' },
            ],
          },
          query: [
            {
              field: "notify",
              type: "Boolean",
              defaultValue: "true",
              optional: true,
            },
          ],
          success: {
            examples: [
              {
                title: "Success 200",
                type: "json",
                content: 'HTTP/1.1 200 OK\n{"saved":true}',
              },
            ],
          },
        },
      ]),
      verify(proj) {
        assert.equal(proj.requests.length, 1);
        const r = proj.requests[0];
        assert.equal(r.name, "Update Member");
        assert.equal(r.folder, "会员管理");
        assert.equal(r.url, "{{baseUrl}}/members/{memberId}");
        assert.equal(r.headers[0].key, "X-Api-Key");
        assert.equal(r.query[0].key, "notify");
        assert.equal(r.path[0].key, "memberId");
        assert.equal(r.bodyType, "json");
        assert.equal(r.body, '{"nickname":"Bob"}');
        assert.equal(r.examples[0].status, 200);
        assert.equal(r.examples[0].body, '{"saved":true}');
      },
    },
  ];

  const createdIds = [];
  for (const fx of fixtures) {
    const project = await app.store.create(`Format ${fx.format}`);
    createdIds.push({ id: project.id, fx });

    // Format mismatch must reject cleanly without modifying project
    const wrongFormat = fx.format === "har" ? "yapi" : "har";
    const mismatch = await apiCall(
      app,
      `/api/projects/${project.id}/import-preview`,
      "POST",
      {
        format: wrongFormat,
        document: fx.document,
        selection: { mode: "all" },
      },
    );
    assert.equal(mismatch.status, 400);

    // Valid preview + apply
    const input = {
      format: fx.format,
      document: fx.document,
      selection: { mode: "all" },
    };
    const preview = await apiCall(
      app,
      `/api/projects/${project.id}/import-preview`,
      "POST",
      input,
    );
    assert.equal(
      preview.status,
      200,
      `${fx.format} preview: ${JSON.stringify(preview)}`,
    );
    assert.equal(preview.data.blockers.length, 0);
    assert.ok(
      preview.data.items.some((item) => item.kind === "api" && item.sourceName),
    );

    const applied = await apiCall(
      app,
      `/api/projects/${project.id}/import-apply`,
      "POST",
      { input, token: preview.data.token },
    );
    assert.equal(
      applied.status,
      200,
      `${fx.format} apply: ${JSON.stringify(applied)}`,
    );
  }

  // Restart server and verify all 5 projects survived persistence intact
  await app.close();
  app = await createApp({ root, port: 0 });
  for (const { id, fx } of createdIds) {
    const reopened = (await apiCall(app, `/api/projects/${id}`, "GET")).data;
    fx.verify(reopened);
  }
});

test("Batch 1.4: Apipost full directory tolerates known Markdown & default-zero sort differences while still rejecting identity/ownership conflicts", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "batch1-apipost-dir-"));
  let app = await createApp({ root, port: 0 });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });

  // Build full Apipost directory modeled on real Apipost 2.0.1 Markdown & API records
  const source = modernApipostFixture();
  source.apis.push(
    {
      target_id: "doc_zero_sort",
      target_type: "doc",
      project_id: source.project_id,
      parent_id: "0",
      name: "未命名Markdown文档",
      description: "# Audit Notes\n\n测试文档用于确认编辑与预览。",
      mark_id: "1",
      sort: 0,
      status: 1,
      version: 0,
      attribute_info: {},
      tags: [],
    },
    {
      target_id: "doc_reordered",
      target_type: "doc",
      project_id: source.project_id,
      parent_id: "folder",
      name: "ui-audit.markdown",
      description: "# UI Audit Markdown",
      mark_id: "1",
      sort: 2,
      status: 1,
      version: 1,
      attribute_info: {},
      tags: [],
    },
  );
  const directory = nativeDirectoryFixture(source);
  // Set realistic Apipost outer sort values differing from inner data.sort
  const indexFile = directory.files.find((f) => f.path === "apis/index.json");
  const indexObj = JSON.parse(indexFile.text);
  for (const item of indexObj.items) {
    const recFile = directory.files.find(
      (f) => f.path === `apis/${item.target_id}.json`,
    );
    const rec = JSON.parse(recFile.text);
    if (item.target_id === "doc_zero_sort") {
      item.sort = 4;
      rec.sort = 4;
      rec.parent_id = "0";
      rec.target_type = "doc";
      rec.data.sort = 0;
    } else if (item.target_id === "doc_reordered") {
      item.sort = 10;
      rec.sort = 10;
      rec.parent_id = "folder";
      rec.target_type = "doc";
      rec.data.sort = 2;
    } else if (item.target_id === "api") {
      item.sort = 6;
      rec.sort = 6;
      rec.parent_id = "folder";
      rec.target_type = "api";
      rec.data.sort = 0;
    }
    recFile.text = JSON.stringify(rec);
  }
  indexFile.text = JSON.stringify(indexObj);

  // Assemble succeeds and picks outer canonical sort
  const assembled = assembleApipostDirectory(directory);
  assert.equal(
    assembled.apis.find((a) => a.target_id === "doc_zero_sort").sort,
    4,
  );
  assert.equal(
    assembled.apis.find((a) => a.target_id === "doc_reordered").sort,
    10,
  );

  // Identity, ownership, index mismatch, and non-doc non-zero sort tampering MUST STILL REJECT
  for (const tamper of [
    (d) => {
      const f = d.files.find((x) => x.path === "apis/doc_zero_sort.json");
      const r = JSON.parse(f.text);
      r.data.target_id = "other_doc";
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/doc_zero_sort.json");
      const r = JSON.parse(f.text);
      r.data.project_id = "foreign_project";
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/doc_zero_sort.json");
      const r = JSON.parse(f.text);
      r.data.parent_id = "folder";
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/doc_zero_sort.json");
      const r = JSON.parse(f.text);
      r.data.name = "Tampered Title";
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/doc_zero_sort.json");
      const r = JSON.parse(f.text);
      r.data.sort = -1;
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/api.json");
      const r = JSON.parse(f.text);
      r.data.sort = 99;
      f.text = JSON.stringify(r);
    },
    (d) => {
      const f = d.files.find((x) => x.path === "apis/index.json");
      const idx = JSON.parse(f.text);
      idx.items.find((i) => i.target_id === "doc_zero_sort").sort = 999;
      f.text = JSON.stringify(idx);
    },
  ]) {
    const bad = structuredClone(directory);
    tamper(bad);
    assert.throws(() => assembleApipostDirectory(bad));
  }

  // Import full directory through preview + apply + restart
  const project = await app.store.create("Apipost Directory Import");
  const input = {
    format: "apipost-directory",
    document: directory,
    selection: { mode: "all" },
  };
  const preview = await apiCall(
    app,
    `/api/projects/${project.id}/import-preview`,
    "POST",
    input,
  );
  assert.equal(preview.status, 200, JSON.stringify(preview));
  assert.equal(preview.data.blockers.length, 0);
  const applied = await apiCall(
    app,
    `/api/projects/${project.id}/import-apply`,
    "POST",
    { input, token: preview.data.token },
  );
  assert.equal(applied.status, 200, JSON.stringify(applied));

  await app.close();
  app = await createApp({ root, port: 0 });
  const reopened = (await apiCall(app, `/api/projects/${project.id}`, "GET"))
    .data;
  assert.equal(reopened.requests.length, 1);
  assert.equal(reopened.documents.length, 2);
  assert.ok(
    reopened.documents.some(
      (doc) =>
        doc.title === "未命名Markdown文档" &&
        doc.content.includes("测试文档用于确认编辑与预览"),
    ),
  );
  assert.ok(
    reopened.documents.some(
      (doc) => doc.title === "ui-audit.markdown" && doc.folder === "Group",
    ),
  );

  // Also verify real Apipost reference directories when present in test-results
  const realSortDir = path.resolve(
    "test-results/apipost-reference-data/69f1c0d3c5b5d",
  );
  if (existsSync(realSortDir)) {
    const picked = await chooseImportDirectory({
      pickDirectory: async () => realSortDir,
    });
    const realProj = await app.store.create("Real Apipost Ref Dir");
    const importedReal = await apiCall(
      app,
      `/api/projects/${realProj.id}/import`,
      "POST",
      { document: picked.document },
    );
    assert.equal(importedReal.status, 200, JSON.stringify(importedReal));
    assert.equal(importedReal.data.requests.length, 1);
  }
});
