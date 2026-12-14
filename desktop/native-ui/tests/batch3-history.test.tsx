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

test("case reports stay in the workspace, filter results and open single-case evidence", async () => {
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
            headers: { "content-type": "application/json" },
            request: { method: "GET", url: "http://127.0.0.1:41000/orders/fail", headers: { "X-Report-Case": "fixture" } },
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
      ["DELETE " + route + "/case-reports/batch-cancel-1"]: () => {
        const index = savedReports.findIndex((report) => report.id === "batch-cancel-1");
        if (index !== -1) savedReports.splice(index, 1);
        return { body: { deleted: index !== -1 } };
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

  await app.press("id:case-reports-open");
  await app.waitFor("id:case-reports-view");
  expect(app.shows("id:share-window")).toBe(false);
  expect(app.shows("id:run-all-cases")).toBe(false);
  expect(app.shows("id:case-default-pool")).toBe(false);
  await app.waitFor("id:case-report-dates");
  await app.waitFor("id:case-report-batch-cancel-1");

  const reportQueries = () => app.requests()
    .filter((entry) => entry.method === "GET" && entry.url.startsWith(route + "/case-reports?"))
    .map((entry) => new URL(entry.url).searchParams);
  const initialQueries = reportQueries().length;
  const today = new Date();
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const start = `${month}-10`;
  const end = `${month}-17`;

  const startPicker = "id:case-report-dates-start";
  const endPicker = "id:case-report-dates-end";
  await app.press(startPicker);
  await app.waitFor(`${startPicker}-popup`);
  const typeKeys = async (keys: string) => {
    for (const key of keys) await app.keyboard.press(key);
  };
  await app.press(`id:date-time-day-${start}`);
  await app.press(`${startPicker}-hour`);
  await typeKeys("03");
  await app.press(`${startPicker}-minute`);
  await typeKeys("04");
  await app.press(`${startPicker}-second`);
  await typeKeys("05");
  expect(reportQueries()).toHaveLength(initialQueries);
  await app.press(`${startPicker}-confirm`);
  await app.waitUntil(() => reportQueries().length > initialQueries);
  const startQuery = reportQueries().length;
  expect(reportQueries().at(-1)!.get("from")).toBe(String(new Date(`${start}T03:04:05`).getTime()));
  expect(reportQueries().at(-1)!.has("to")).toBe(false);

  // The opposite field opens its own date and time in one click, even if a picker is open.
  await app.press(startPicker);
  await app.waitFor(`${startPicker}-popup`);
  await app.press(endPicker);
  await app.waitFor(`${endPicker}-popup`);
  await app.waitFor(`${startPicker}-popup`, { state: "gone" });
  await app.press(`id:date-time-day-${end}`);
  await app.press(`${endPicker}-minute`);
  await typeKeys("43");
  expect(reportQueries()).toHaveLength(startQuery);
  await app.press(`${endPicker}-confirm`);
  await app.waitUntil(() => reportQueries().length > startQuery);
  const applied = reportQueries().at(-1)!;
  expect(applied.get("from")).toBe(String(new Date(`${start}T03:04:05`).getTime()));
  expect(applied.get("to")).toBe(String(new Date(`${end}T23:43:59.999`).getTime()));

  const confirmedQueries = reportQueries().length;
  await app.press(endPicker);
  await app.press(`id:date-time-day-${month}-09`);
  await app.waitFor("text:结束时间不能早于开始时间");
  await app.press(`${endPicker}-cancel`);
  expect(reportQueries()).toHaveLength(confirmedQueries);
  await app.press(startPicker);
  await app.press(`${startPicker}-clear`);
  await app.press(`${startPicker}-confirm`);
  await app.waitUntil(() => reportQueries().length > confirmedQueries);
  expect(reportQueries().at(-1)!.has("from")).toBe(false);
  expect(reportQueries().at(-1)!.get("to")).toBe(applied.get("to"));

  expect(reportQueries().at(-1)!.has("sourceRequestId")).toBe(true);
  await app.press("id:case-report-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-2");
  await app.press("id:directory-filter-option-2-failed");
  await app.press("id:directory-filter-option-2-cancelled");
  await app.keyboard.press("Escape");
  await app.press("id:directory-filter-operator-2");
  await app.press("id:directory-filter-operator-2-exclude");
  await app.waitUntil(() => reportQueries().at(-1)!.getAll("excludeResult").length === 2);
  expect(reportQueries().at(-1)!.get("offset")).toBe("0");
  expect(reportQueries().at(-1)!.get("to")).toBe(applied.get("to"));
  await app.press("id:directory-filter-operator-2");
  await app.press("id:directory-filter-operator-2-include");
  await app.press("id:directory-filter-remove-value-2-failed");
  await app.keyboard.press("Escape");
  await app.waitFor("id:case-report-batch-cancel-1");
  await app.waitFor("id:case-report-batch-pass-1", { state: "gone" });

  // Open single-case evidence inside the cancelled mixed batch
  await app.press("id:case-report-batch-cancel-1");
  await app.waitFor("id:case-report-detail");
  await app.waitFor("text:测试接口数");
  await app.press("id:case-detail-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-failed");
  await app.keyboard.press("Escape");
  await app.keyboard.press("Escape");
  expect(app.shows("id:case-report-item-c1")).toBe(false);
  await app.waitFor("id:case-report-item-c2");
  await app.press("id:case-report-item-c2");
  await app.press("label:断言结果");
  await app.waitFor("text:/期望200/");
  await app.press("id:case-report-response-c2");
  await app.waitFor("id:case-report-response-panel");
  await app.waitFor("text:/internal-boom/");
  await app.waitFor("text:X-Report-Case");
  await app.press("id:case-report-response-panel >> label:关闭");
  await app.waitFor("id:case-report-response-panel", { state: "gone" });
  await app.press("id:case-detail-filters");
  await app.press("id:directory-filter-clear");
  await app.keyboard.press("Escape");
  await app.press("id:case-report-item-c3");
  await app.waitFor("text:请求已取消");
  await app.press("id:case-report-detail >> label:关闭");
  await app.waitFor("id:case-report-detail", { state: "gone" });
  const deletes = () => app.requests().filter((entry) => entry.method === "DELETE");
  await app.press("id:case-report-delete-batch-cancel-1");
  await app.press("id:confirm-dialog-action-cancel");
  expect(deletes()).toHaveLength(0);
  await app.press("id:case-report-delete-batch-cancel-1");
  await app.press("id:confirm-dialog-action-delete");
  await app.waitFor("id:case-report-row-batch-cancel-1", { state: "gone" });
  await app.waitFor("text:暂无数据");
  expect(deletes()).toHaveLength(1);
  await app.press("id:case-test-data");
  await app.press("id:case-default-pool");
  await app.waitFor("id:run-all-cases");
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

  await app.press("id:doc-version-filters");
  await app.press("id:directory-filter-add");
  await app.press("id:directory-filter-values-1");
  await app.press("id:directory-filter-option-1-v2-current");
  await app.keyboard.press("Escape");
  await app.press("id:directory-filter-operator-1");
  await app.press("id:directory-filter-operator-1-exclude");
  await app.waitUntil(() => app.requests().some((r) => r.url.includes("excludeTag=v2-current")));
  await app.press("id:directory-filter-clear");
  await app.keyboard.press("Escape");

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
