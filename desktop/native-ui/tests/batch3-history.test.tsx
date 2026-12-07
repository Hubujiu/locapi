import { expect, open, test } from "nsh/test";

const origin = "http://127.0.0.1:4318";

function baseProject(overrides: Record<string, any> = {}) {
  return {
    id: "demo",
    revision: 1,
    configRevision: 1,
    _diskFingerprint: "fp-1",
    name: "默认项目",
    requests: [
      {
        id: "r1",
        name: "订单查询",
        method: "GET",
        url: "http://127.0.0.1:41000/orders",
        headers: [],
        query: [],
        cookies: [],
        form: [],
        examples: [],
      },
    ],
    settings: {},
    servers: [],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    documents: [
      {
        id: "doc-1",
        title: "接口文档",
        content: "# 第二版正文\n最新说明",
        folder: "",
      },
    ],
    plans: [],
    cases: [
      {
        id: "c1",
        name: "通过用例",
        sourceRequestId: "r1",
        request: {
          method: "GET",
          url: "http://127.0.0.1:41000/orders/ok",
          headers: [],
          query: [],
        },
        functions: [],
      },
      {
        id: "c2",
        name: "失败用例",
        sourceRequestId: "r1",
        request: {
          method: "GET",
          url: "http://127.0.0.1:41000/orders/fail",
          headers: [],
          query: [],
        },
        functions: [],
      },
    ],
    protocols: [],
    history: [],
    dictionary: [],
    runs: [],
    ...overrides,
  };
}

test("CaseReportsDialog queries historical pass/fail/cancel batches by result and opens single-case evidence", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  const savedReports: any[] = [
    {
      id: "batch-cancel-1",
      projectId: "demo",
      sourceRequestId: "r1",
      sourceRequestName: "订单查询",
      sourceMethod: "GET",
      source: "case-batch",
      environmentId: "dev",
      environmentName: "默认环境",
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: 145,
      status: "cancelled",
      total: 3,
      completed: 2,
      passed: 1,
      failed: 1,
      cancelledCount: 1,
      notRunCount: 0,
      cancelled: true,
      stoppedOnError: false,
      outcomes: ["passed", "failed", "cancelled"],
      items: [
        {
          caseId: "c1",
          caseName: "通过用例",
          method: "GET",
          url: "http://127.0.0.1:41000/orders/ok",
          outcome: "passed",
          status: 200,
          durationMs: 25,
          error: null,
          reason: null,
          evidence: {
            outcome: "passed",
            status: 200,
            duration: 25,
            body: '{"ok":true,"order":"A100"}',
            request: { method: "GET", url: "http://127.0.0.1:41000/orders/ok" },
            assertions: [{ name: "状态码200", passed: true }],
          },
        },
        {
          caseId: "c2",
          caseName: "失败用例",
          method: "GET",
          url: "http://127.0.0.1:41000/orders/fail",
          outcome: "failed",
          status: 500,
          durationMs: 42,
          error: null,
          reason: null,
          evidence: {
            outcome: "failed",
            status: 500,
            duration: 42,
            body: '{"error":"internal-boom"}',
            request: { method: "GET", url: "http://127.0.0.1:41000/orders/fail" },
            assertions: [{ name: "期望200", passed: false, message: "实际 500" }],
          },
        },
        {
          caseId: "c3",
          caseName: "取消用例",
          method: "GET",
          url: "http://127.0.0.1:41000/orders/slow",
          outcome: "cancelled",
          status: null,
          durationMs: null,
          error: "请求已取消",
          reason: null,
          evidence: { outcome: "cancelled", cancelled: true, error: "请求已取消" },
        },
      ],
    },
    {
      id: "batch-pass-1",
      projectId: "demo",
      sourceRequestId: "r1",
      sourceRequestName: "订单查询",
      sourceMethod: "GET",
      source: "case-single",
      environmentId: "dev",
      environmentName: "默认环境",
      startedAt: new Date(Date.now() - 3600_000).toISOString(),
      finishedAt: new Date(Date.now() - 3599_000).toISOString(),
      durationMs: 18,
      status: "passed",
      total: 1,
      completed: 1,
      passed: 1,
      failed: 0,
      cancelledCount: 0,
      notRunCount: 0,
      cancelled: false,
      stoppedOnError: false,
      outcomes: ["passed"],
      items: [
        {
          caseId: "c1",
          caseName: "通过用例",
          method: "GET",
          url: "http://127.0.0.1:41000/orders/ok",
          outcome: "passed",
          status: 200,
          durationMs: 18,
          error: null,
          reason: null,
          evidence: { outcome: "passed", status: 200, body: '{"ok":true}' },
        },
      ],
    },
  ];
  const postedReports: any[] = [];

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
      ["POST " + route + "/execute"]: (req) => {
        const body = JSON.parse(req.body!);
        const fail = String(body.request?.url || "").includes("/fail");
        return {
          body: {
            status: fail ? 500 : 200,
            outcome: fail ? "failed" : "passed",
            duration: 21,
            body: fail ? '{"err":"bad"}' : '{"ok":true}',
          },
        };
      },
      ["POST " + route + "/case-reports"]: (req) => {
        const body = JSON.parse(req.body!);
        postedReports.push(body);
        const record = {
          ...body,
          status: body.cancelled ? "cancelled" : "failed",
          total: body.items.length,
          completed: body.items.length,
          passed: body.items.filter((i: any) => i.outcome === "passed").length,
          failed: body.items.filter((i: any) => i.outcome === "failed").length,
          cancelledCount: 0,
          notRunCount: 0,
          durationMs: 42,
        };
        savedReports.unshift(record);
        return { status: 201, body: record };
      },
      ["GET " + route + "/case-reports*"]: (req) => {
        const u = new URL(req.url);
        const suffix = u.pathname.slice((`/api/projects/demo/case-reports`).length);
        if (suffix.startsWith("/")) {
          const id = decodeURIComponent(suffix.slice(1));
          const found = savedReports.find((r) => r.id === id);
          return found ? { body: found } : { status: 404, body: { error: "not found" } };
        }
        const result = u.searchParams.get("result");
        const list = result
          ? savedReports.filter((r) => r.status === result)
          : savedReports;
        return { body: { projectId: "demo", total: list.length, reports: list } };
      },
    },
  });

  await app.waitFor("label:接口用例");
  await app.press("label:接口用例");
  await app.waitFor("id:run-all-cases");
  await app.press("id:run-all-cases");
  await app.waitUntil(() => postedReports.length === 1);
  expect(postedReports[0].source).toBe("case-batch");
  expect(postedReports[0].items.length).toBe(2);

  // Open historical reports dialog
  await app.press("id:case-reports-open");
  await app.waitFor("id:case-report-result");
  await app.waitFor("id:case-report-batch-cancel-1");

  // Filter by result = 已取消
  await app.press("id:case-report-result");
  await app.press("text:已取消 >> nth=1");
  await app.waitFor("id:case-report-batch-cancel-1");
  expect(app.shows("id:case-report-batch-pass-1")).toBe(false);

  // Open single-case evidence inside the cancelled mixed batch
  await app.waitFor("id:case-report-item-c2");
  await app.press("id:case-report-item-c2");
  await app.waitFor("text:/internal-boom/");
  await app.waitFor("text:/期望200/");
  await app.press("id:case-report-item-c3");
  await app.waitFor("text:请求已取消");
});

test("DocumentVersionsDialog inspects per-version Markdown bodies and adds/persists tags", async () => {
  const route = origin + "/api/projects/demo";
  const project = baseProject();
  const versions = [
    {
      id: "ver-2",
      version: 2,
      title: "接口文档",
      content: "# 第二版正文\n最新说明",
      createdAt: new Date().toISOString(),
      source: "save",
      note: "",
      tags: [{ id: "t-v2", name: "v2-current", createdAt: new Date().toISOString() }],
    },
    {
      id: "ver-1",
      version: 1,
      title: "接口文档（初稿）",
      content: "# 第一版正文\n初始版本内容",
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      source: "save",
      note: "",
      tags: [{ id: "t-v1", name: "v1-init", createdAt: new Date().toISOString() }],
    },
  ];
  const tagPosts: any[] = [];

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
      ["GET " + route + "/document-versions*"]: (req) => {
        const u = new URL(req.url);
        if (u.pathname.endsWith("/version")) {
          const vid = u.searchParams.get("versionId");
          const found = versions.find((v) => v.id === vid);
          return found
            ? { body: { projectId: "demo", documentId: "doc-1", version: found } }
            : { status: 404, body: { error: "not found" } };
        }
        return {
          body: {
            projectId: "demo",
            documentId: "doc-1",
            total: versions.length,
            versions,
          },
        };
      },
      ["POST " + route + "/document-versions"]: (req) => {
        const body = JSON.parse(req.body!);
        tagPosts.push(body);
        if (body.operation === "add-tag") {
          const target = versions.find((v) => v.id === body.versionId);
          if (target) {
            target.tags.push({
              id: "t-new-" + target.tags.length,
              name: body.tag,
              createdAt: new Date().toISOString(),
            });
          }
          return { body: { projectId: "demo", documentId: "doc-1", version: target } };
        }
        return { body: { ok: true } };
      },
    },
  });

  await app.waitFor("text:接口文档");
  await app.press("text:接口文档");
  await app.waitFor("id:workspace-document-versions");
  await app.press("id:workspace-document-versions");

  // Default selects latest version (v2)
  await app.waitFor("id:doc-version-v2");
  await app.waitFor("id:doc-version-v1");
  await app.waitFor("id:doc-version-content");
  expect(app.value("id:doc-version-content")).toContain("# 第二版正文");

  // Switch to v1, verify v1 body & tag, then add a new tag
  await app.press("id:doc-version-v1");
  await app.waitUntil(() =>
    (app.value("id:doc-version-content") || "").includes("# 第一版正文"),
  );
  await app.waitFor("text:v1-init");

  await app.type("id:doc-version-tag-input", "audit-approved");
  await app.press("id:doc-version-tag-add");
  await app.waitFor("text:audit-approved");
  expect(tagPosts.length).toBe(1);
  expect(tagPosts[0]).toEqual({
    operation: "add-tag",
    documentId: "doc-1",
    versionId: "ver-1",
    tag: "audit-approved",
  });
});
