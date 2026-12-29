import { expect, open, test } from "nsh/test";

const origin = "http://127.0.0.1:4318";

function baseProject(overrides: Record<string, any> = {}) {
  return {
    id: "demo",
    revision: 1,
    configRevision: 1,
    _diskFingerprint: "fp-1",
    name: "默认项目",
    requests: [],
    settings: {},
    servers: [],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    documents: [],
    plans: [],
    cases: [],
    protocols: [],
    history: [],
    dictionary: [],
    runs: [],
    ...overrides,
  };
}

test("OpenAPI URL preview lets user switch servers mode, refresh preview, cancel cleanly, and confirm apply", async () => {
  const route = origin + "/api/projects/demo";
  let project = baseProject();
  const previewBodies: any[] = [];
  const appliedBodies: any[] = [];
  const specText = JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Orders", version: "1.0.0" },
    servers: [
      { url: "http://127.0.0.1:41001", description: "Primary" },
      { url: "http://127.0.0.1:41002", description: "Secondary" },
    ],
    paths: {
      "/orders": {
        get: { summary: "List Orders", responses: { "200": { description: "OK" } } },
      },
    },
  });
  const candidates = [
    { index: 0, url: "http://127.0.0.1:41001", rawUrl: "http://127.0.0.1:41001", description: "Primary", name: "Primary", bindable: true },
    { index: 1, url: "http://127.0.0.1:41002", rawUrl: "http://127.0.0.1:41002", description: "Secondary", name: "Secondary", bindable: true },
  ];

  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: {
        body: [{ id: "demo", name: "默认项目" }],
      },
      ["GET " + route]: () => ({ body: project }),
      ["POST " + route + "/import-url"]: (req) => {
        const body = JSON.parse(req.body!);
        if (body.url === "http://127.0.0.1:49999/bad") {
          return { status: 400, body: { error: "获取 OpenAPI URL 失败：HTTP 404", import_rejected: true } };
        }
        return {
          body: {
            url: body.url,
            name: "Orders",
            document: specText,
            serverCandidates: candidates,
          },
        };
      },
      ["POST " + route + "/import-preview"]: (req) => {
        const body = JSON.parse(req.body!);
        previewBodies.push(body);
        const isServices = body.options?.openAPIServers?.mode === "services";
        const items: any[] = [
          {
            key: "api:requests/0",
            kind: "api",
            action: "create",
            dependencies: isServices ? ["globals:configuration"] : [],
          },
        ];
        if (isServices) {
          items.push({
            key: "globals:configuration",
            kind: "globals",
            action: "create",
            dependencies: [],
          });
        }
        return {
          body: {
            version: 1,
            configRevision: project.configRevision,
            sourceDigest: "digest-1",
            optionsDigest: "opt-1",
            planDigest: "plan-1",
            expiresAt: Date.now() + 60000,
            items,
            warnings: [],
            blockers: [],
            counts: { created: items.length, updated: 0, reused: 0, skipped: 0, trashed: 0 },
            noOp: false,
            serverCandidates: candidates,
            historyImpact: { createdLineages: 1, addedSnapshots: 0, prunedSnapshots: 0 },
            token: isServices ? "tok-services" : "tok-inline",
          },
        };
      },
      ["POST " + route + "/import-apply"]: (req) => {
        const body = JSON.parse(req.body!);
        appliedBodies.push(body);
        project = baseProject({
          revision: 2,
          configRevision: 2,
          _diskFingerprint: "fp-2",
          servers: [
            { id: "srv-a", name: "Primary" },
            { id: "srv-b", name: "Secondary" },
          ],
          environments: [
            {
              id: "dev",
              name: "默认环境",
              variables: {},
              serverUrls: {
                "srv-a": "http://127.0.0.1:41001",
                "srv-b": "http://127.0.0.1:41002",
              },
            },
          ],
          requests: [
            {
              id: "req-1",
              name: "List Orders",
              method: "GET",
              url: "/orders",
              serviceId: "srv-a",
              headers: [],
              query: [],
              cookies: [],
              form: [],
              examples: [],
            },
          ],
        });
        return {
          body: {
            configRevision: 2,
            revision: 2,
            noOp: false,
            counts: { created: 2, updated: 0, reused: 0, skipped: 0, trashed: 0 },
          },
        };
      },
    },
  });

  await app.press("id:add-request");
  await app.press("label:其他文件导入");
  await app.waitFor("id:manual-import-url");

  // Invalid URL shows error without mutating project
  await app.type("id:manual-import-url", "http://127.0.0.1:49999/bad");
  await app.press("id:manual-preview-openapi-url");
  await app.waitFor("text:/HTTP 404/");
  expect(appliedBodies.length).toBe(0);

  // Valid loopback URL opens ImportReview with server selector
  await app.clear("id:manual-import-url");
  await app.type("id:manual-import-url", "http://127.0.0.1:41000/openapi.json");
  await app.press("id:manual-preview-openapi-url");
  await app.waitFor("id:import-openapi-servers");

  // Switch to saving servers as project services -> requires refresh before apply
  await app.press("id:openapi-server-mode-services");
  expect(app.enabled("id:project-form-submit")).toBe(false);
  await app.press("id:import-review-refresh");
  await app.waitUntil(() => app.enabled("id:project-form-submit"));
  expect(previewBodies.at(-1).options?.openAPIServers).toEqual({
    mode: "services",
    selectedIndices: [0, 1],
    defaultIndex: 0,
  });

  // Confirm apply
  await app.press("id:project-form-submit");
  await app.waitFor("text:已导入项目");
  expect(appliedBodies.length).toBe(1);
  expect(appliedBodies[0].token).toBe("tok-services");
});

test("Catalog import menus list each model and environment choice, check both removal lists, and cancel without writing", async () => {
  const project = baseProject({
    dictionary: [{ id: "m1", name: "原订单模型", schema: { type: "string" } }],
    openapiComponents: { schemas: { m1: { type: "string" } } },
  });
  const route = origin + "/api/projects/demo";
  const previews: any[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 1366, height: 956, platform: "windows", reducedMotion: true,
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: { body: [{ id: project.id, name: project.name }] },
      ["GET " + route]: () => ({ body: project }),
      ["POST " + route + "/import-preview"]: (req) => {
        const input = JSON.parse(req.body!);
        previews.push(input);
        const items = [
          { key: "model:dictionary/0", kind: "model", sourceName: "新模型", dependencies: [], action: "create", targetId: "new" },
          { key: "environment:environments/0", kind: "environment", sourceName: "新环境", dependencies: [], action: "create", targetId: "new-env" },
        ];
        if (input.policies?.models === "clear")
          items.push({ key: "clear:model:m1", kind: "model", sourceName: "", dependencies: [], targetId: "m1", action: "trash" });
        if (input.policies?.environments === "clear")
          items.push({ key: "clear:environment:dev", kind: "environment", sourceName: "", dependencies: [], targetId: "dev", action: "trash" });
        return { body: {
          version: 1, configRevision: 1, sourceDigest: "same", expiresAt: Date.now() + 60000,
          items, warnings: [], blockers: [], noOp: false,
          counts: { created: 2, updated: 0, reused: 0, skipped: 0, trashed: items.length - 2 },
          historyImpact: { createdLineages: 0, addedSnapshots: 0, prunedSnapshots: 0 },
          token: "catalog-preview-" + previews.length,
        } };
      },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-import");
  await app.press("id:import-source-apipost-file");
  app.onPick(() => [{ name: "catalog.json", type: "application/json", data: new TextEncoder().encode("{}") }]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:catalog.json");
  await app.press("id:manual-import-submit");
  await app.waitFor("id:import-review-content");
  const submit = "id:project-form-submit";
  for (const [key, choices] of [
    ["models", ["清空后导入", "模型相同时覆盖数据", "模型相同时不导入", "名称相同时保留两者"]],
    ["environments", ["环境名相同时，合并数据", "清空后导入", "追加新增环境", "不导入环境"]],
  ] as const) {
    await app.press("id:import-policy-" + key);
    const ys = choices.map((label) => app.layout("role:option[" + label + "]")!.y);
    expect(ys.every((value, i) => !i || value > ys[i - 1])).toBe(true);
    await app.press("role:option[清空后导入]");
    expect(app.enabled(submit)).toBe(false);
  }
  await app.press("id:import-review-refresh");
  await app.waitFor("id:import-policy-clear-confirm");
  expect(previews[1].resourceScope).toEqual({ models: ["m1"], environments: ["dev"] });
  expect(app.shows("id:import-review-content >> text:原订单模型")).toBe(true);
  expect(app.shows("id:import-review-content >> text:默认环境")).toBe(true);
  expect(app.enabled(submit)).toBe(false);
  await app.press("id:import-policy-clear-confirm");
  expect(app.enabled(submit)).toBe(true);
  await app.press("id:import-policy-environments");
  await app.press("role:option[不导入环境]");
  expect(app.enabled(submit)).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitFor("id:import-review-content", { state: "gone" });
  expect(app.requests().some((req) => req.url.endsWith("/import-apply"))).toBe(false);
});

test("Changing a conflict policy invalidates the previous preview and clearing needs a second check", async () => {
  const project = baseProject({
    requests: [{ id: "r1", method: "GET", name: "本地接口", url: origin + "/item",
      headers: [], query: [], cookies: [], form: [], bodyType: "none", body: "" }],
  });
  const route = origin + "/api/projects/demo";
  const previews: any[] = [];
  const app = await open("./workbench-fixture.tsx", {
    width: 1366, height: 956, platform: "windows", reducedMotion: true,
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: { body: [{ id: project.id, name: project.name }] },
      ["GET " + route]: () => ({ body: project }),
      ["POST " + route + "/import-preview"]: (req) => {
        const input = JSON.parse(req.body!);
        previews.push(input);
        const mode = input.policies?.api;
        const updating = mode === "url_and_folder";
        const items = [{
          key: "api:requests/0", kind: "api", sourceName: "传入接口", dependencies: [],
          action: updating ? "update" : "create", targetId: updating ? "r1" : "new",
        }];
        if (mode === "clear") items.push({
          key: "clear:r1", kind: "api", sourceName: "", dependencies: [], targetId: "r1", action: "trash",
        });
        return { body: {
          version: 1, configRevision: 1, sourceDigest: "same", expiresAt: Date.now() + 60000,
          items, warnings: [], blockers: [], noOp: false,
          counts: { created: updating ? 0 : 1, updated: updating ? 1 : 0, reused: 0,
            skipped: 0, trashed: mode === "clear" ? 1 : 0 },
          historyImpact: { createdLineages: 0, addedSnapshots: 0, prunedSnapshots: 0 },
          token: "preview-" + previews.length,
        } };
      },
    },
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-import");
  await app.press("id:import-source-apifox-file");
  app.onPick(() => [{ name: "fixture.json", type: "application/json", data: new TextEncoder().encode("{}") }]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:fixture.json");
  await app.press("id:manual-import-submit");
  await app.waitFor("id:import-review-content");
  const submit = "id:project-form-submit", policy = "id:import-policy-api";
  expect(previews[0].policies).toBe(undefined);
  await app.press(policy);
  const choices = ["清空后导入", "同 URL 覆盖", "同 URL 且同目录覆盖", "同 URL 不导入", "同 URL 保留两者"];
  const ys = choices.map((label) => app.layout("role:option[" + label + "]")!.y);
  expect(ys.every((value, i) => !i || value > ys[i - 1])).toBe(true);
  await app.press("role:option[" + choices[2] + "]");
  expect(app.enabled(submit)).toBe(false);
  await app.press("id:import-review-refresh");
  await app.waitUntil(() => app.enabled(submit));
  expect(previews[1].policies).toEqual({ api: "url_and_folder" });
  await app.press(policy);
  await app.press("role:option[" + choices[0] + "]");
  expect(app.enabled(submit)).toBe(false);
  await app.press("id:import-review-refresh");
  await app.waitFor("id:import-policy-clear-confirm");
  expect(previews[2].clearScope).toEqual({ folder: "" });
  expect(app.shows("id:import-review-content >> text:本地接口")).toBe(true);
  expect(app.enabled(submit)).toBe(false);
  await app.press("id:import-policy-clear-confirm");
  expect(app.enabled(submit)).toBe(true);
  await app.press(policy);
  await app.press("role:option[" + choices[4] + "]");
  expect(app.enabled(submit)).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitFor("id:import-review-content", { state: "gone" });
  expect(app.requests().some((req) => req.url.endsWith("/import-apply"))).toBe(false);
});

test("Settings import exposes Apifox, YApi, HAR, Insomnia and Apidoc cards and routes through preview", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  const seenFormats: string[] = [];

  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: {
        body: [{ id: "demo", name: "默认项目" }],
      },
      ["GET " + route]: () => ({ body: project }),
      ["GET " + route + "/location"]: {
        body: { directory: "/local/demo", path: "/local/demo/project.json" },
      },
      ["POST " + route + "/import-preview"]: (req) => {
        const body = JSON.parse(req.body!);
        seenFormats.push(body.format);
        expect(body.options?.fileParsingRules || "normal").toBe(
          body.format === "har" ? "use_case" : "normal",
        );
        return {
          body: {
            version: 1,
            configRevision: 1,
            sourceDigest: "digest-extra",
            optionsDigest: "opt-extra",
            planDigest: "plan-extra",
            expiresAt: Date.now() + 60000,
            items: [
              {
                key: "api:requests/0",
                kind: "api",
                action: "create",
                sourceName: "Imported " + body.format,
                dependencies: [],
              },
            ],
            warnings: [],
            blockers: [],
            counts: { created: 1, updated: 0, reused: 0, skipped: 0, trashed: 0 },
            noOp: false,
            historyImpact: { createdLineages: 1, addedSnapshots: 0, prunedSnapshots: 0 },
            token: "tok-" + body.format,
          },
        };
      },
    },
  });

  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.waitFor("id:settings-nav-import");
  await app.press("id:settings-nav-import");

  for (const [card, fmt, filename] of [
    ["import-source-apifox-file", "apifox", "apifox.json"],
    ["import-source-yapi-file", "yapi", "yapi.json"],
    ["import-source-har-file", "har", "capture.har"],
    ["import-source-insomnia-file", "insomnia", "insomnia.yaml"],
    ["import-source-apidoc-file", "apidoc", "api_data.json"],
  ]) {
    await app.waitFor("id:" + card);
    await app.press("id:" + card);
    await app.press("id:import-destination-current");
    expect(app.shows("id:import-parsing-rule")).toBe(false);
    if (fmt === "har") {
      await app.press("id:import-advanced");
      const field = "id:import-parsing-rule";
      await app.waitFor(field);
      expect(app.layout(field)!.y > app.layout("id:import-advanced")!.y).toBe(true);
      await app.press(field);
      const standard = "role:option[标准模式（推荐）]";
      const cases = "role:option[相同接口，作为用例解析]";
      expect(app.layout(standard)!.y < app.layout(cases)!.y).toBe(true);
      await app.press(cases);
      await app.press("id:import-advanced");
    }
    app.onPick(() => [
      {
        name: filename,
        type: "application/json",
        data: new TextEncoder().encode("{}"),
      },
    ]);
    await app.press("id:manual-import-file");
    await app.waitFor("text:" + filename);
    await app.press("id:manual-import-submit");
    await app.waitFor("id:import-review-content");
    await app.waitFor("text:Imported " + fmt);
    // Cancel review cleanly
    await app.keyboard.press("Escape");
    await app.waitUntil(() => !app.shows("id:import-review-content"));
  }
  expect(seenFormats).toEqual(["apifox", "yapi", "har", "insomnia", "apidoc"]);
});

test("Settings import sends the selected destination and opens the newly imported project", async () => {
  const route = origin + "/api/projects/demo";
  const imported = baseProject({
    id: "imported",
    name: "订单项目",
    requests: [{
      id: "orders", name: "订单列表", method: "GET",
      url: "{{baseUrl}}/v2/orders", headers: [], query: [], cookies: [],
      form: [], examples: [],
    }],
  });
  let created = false;
  const counts = { created: 1, updated: 0, reused: 0, skipped: 0, trashed: 0 };
  const document = JSON.stringify({
    swagger: "2.0", host: "example.invalid", basePath: "/v2",
    paths: { "/orders": { get: { summary: "订单列表" } } },
  });
  const app = await open("./workbench-fixture.tsx", {
    width: 1363,
    height: 1023,
    platform: "linux",
    network: {
      ["GET " + origin + "/api/session"]: {
        body: { token: "a".repeat(64), instanceId: "local-fixture", version: "0.1.1" },
      },
      ["GET " + origin + "/api/projects"]: () => ({
        body: [{ id: "demo", name: "默认项目" }, ...(created ? [{ id: imported.id, name: imported.name }] : [])],
      }),
      ["GET " + route]: { body: baseProject() },
      ["GET " + origin + "/api/projects/imported"]: { body: imported },
      ["POST " + route + "/import-new-preview"]: {
        body: {
          version: 1, configRevision: 0,
          sourceDigest: "swagger-source", optionsDigest: "swagger-options", planDigest: "swagger-plan",
          expiresAt: Date.now() + 60000,
          items: [{ key: "api:requests/0", kind: "api", action: "create", dependencies: [] }],
          counts, warnings: [], blockers: [], noOp: false, token: "new-project-token",
          historyImpact: { createdLineages: 1, addedSnapshots: 0, prunedSnapshots: 0 },
        },
      },
      ["POST " + route + "/import-new-apply"]: () => {
        created = true;
        return { body: { revision: 1, configRevision: 1, noOp: false, counts, project: imported } };
      },
    },
  });
  await app.waitFor("id:new-project");
  await app.press("id:new-project");
  await app.press("id:project-menu-import");
  await app.press("id:import-destination-new");
  await app.type("id:settings-import-project-name", imported.name);
  await app.type("id:settings-import-project-path", "/local/imports");
  await app.press("id:import-path-basePath");
  app.onPick(() => [{ name: "orders.json", type: "application/json", data: new TextEncoder().encode(document) }]);
  await app.press("id:manual-import-file");
  await app.waitFor("text:orders.json");
  await app.press("id:manual-import-submit");
  await app.waitFor("id:import-review-content");
  expect(created).toBe(false);
  const input = { format: "openapi", document, selection: { mode: "all" }, options: { swaggerPath: { basePath: true, host: false } } };
  const destination = { name: imported.name, directory: "/local/imports", input };
  expect(JSON.parse(app.requests().find((req) => req.url === route + "/import-new-preview")!.body!)).toEqual(destination);
  await app.press("id:project-form-submit");
  await app.waitFor("id:http-tab-orders");
  expect(JSON.parse(app.requests().find((req) => req.url === route + "/import-new-apply")!.body!))
    .toEqual({ ...destination, token: "new-project-token" });
});
