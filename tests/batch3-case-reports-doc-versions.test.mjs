import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/server.mjs";
import { saveCaseBatchReport } from "../src/case-reports.mjs";

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

async function startWorkbench(dataDir) {
  const app = await createApp({ dataDir, host: "127.0.0.1", port: 0 });
  const api = async (urlPath, method = "GET", body) => {
    const res = await fetch(`${app.url}${urlPath}`, {
      method,
      headers: {
        "x-local-token": app.token,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  };
  return { app, api };
}

test("Batch 3 · case-run-reports persists pass/fail/cancel batches across restart with time, source, result queries and single-case evidence", async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "law-batch3-cases-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const receivedSlowRequest = Promise.withResolvers();
  const target = http.createServer((req, res) => {
    if (req.url === "/pass") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, evidence: "pass-case-body" }));
      return;
    }
    if (req.url === "/fail") {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, evidence: "fail-case-body" }));
      return;
    }
    if (req.url === "/slow") {
      receivedSlowRequest.resolve();
      const timer = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { "content-type": "text/plain" });
          res.end("too-late");
        }
      }, 4000);
      req.on("close", () => clearTimeout(timer));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const targetPort = await listen(target);
  t.after(() => closeServer(target));

  let wb = await startWorkbench(dataDir);
  t.after(() => wb.app.close());

  const p1Res = await wb.api("/api/projects", "POST", {
    name: "Case Reports P1",
  });
  assert.equal(p1Res.status, 201);
  const p1 = p1Res.data;
  const p2Res = await wb.api("/api/projects", "POST", {
    name: "Case Reports P2",
  });
  assert.equal(p2Res.status, 201);
  const p2 = p2Res.data;
  const envId = p1.environments[0].id;

  // Execute real pass, fail, and cancelled requests through /execute + /cancel
  const passExec = await wb.api(`/api/projects/${p1.id}/execute`, "POST", {
    environmentId: envId,
    request: {
      id: "case-pass",
      name: "Pass Case",
      method: "GET",
      url: `http://127.0.0.1:${targetPort}/pass`,
      headers: [],
      query: [],
      assertions: [
        { name: "状态码为 200", target: "status", op: "eq", value: 200 },
      ],
    },
  });
  assert.equal(passExec.status, 200);
  assert.equal(passExec.data.outcome, "passed");

  const failExec = await wb.api(`/api/projects/${p1.id}/execute`, "POST", {
    environmentId: envId,
    request: {
      id: "case-fail",
      name: "Fail Case",
      method: "GET",
      url: `http://127.0.0.1:${targetPort}/fail`,
      headers: [],
      query: [],
      assertions: [
        { name: "期望 200", target: "status", op: "eq", value: 200 },
      ],
    },
  });
  assert.equal(failExec.status, 200);
  assert.equal(failExec.data.outcome, "failed");

  const cancelRunId = "batch3-cancel-run";
  const slowPromise = wb.api(`/api/projects/${p1.id}/execute`, "POST", {
    environmentId: envId,
    runId: cancelRunId,
    request: {
      id: "case-slow",
      name: "Slow Cancel Case",
      method: "GET",
      url: `http://127.0.0.1:${targetPort}/slow`,
      headers: [],
      query: [],
      timeout: 5000,
    },
  });
  await Promise.race([
    receivedSlowRequest.promise,
    slowPromise.then(() =>
      assert.fail("Cancellation fixture never received its request"),
    ),
  ]);
  const cancelRes = await wb.api("/api/cancel", "POST", { id: cancelRunId });
  assert.equal(cancelRes.status, 200);
  const cancelExec = await slowPromise;
  assert.equal(cancelExec.status, 200);
  assert.equal(cancelExec.data.cancelled, true);

  const now = Date.now();
  // Batch 1 (mixed pass + fail + cancel + not-run, today, source=case-batch on req-orders)
  const batchMixed = await wb.api(
    `/api/projects/${p1.id}/case-reports`,
    "POST",
    {
      id: "batch-mixed",
      sourceRequestId: "req-orders",
      sourceRequestName: "订单查询",
      sourceMethod: "GET",
      source: "case-batch",
      environmentId: envId,
      environmentName: "默认环境",
      startedAt: new Date(now - 5000).toISOString(),
      finishedAt: new Date(now - 1000).toISOString(),
      cancelled: true,
      items: [
        {
          caseId: "c-pass",
          caseName: "正常订单",
          method: "GET",
          url: `http://127.0.0.1:${targetPort}/pass`,
          outcome: passExec.data.outcome,
          status: passExec.data.status,
          durationMs: passExec.data.duration,
          evidence: passExec.data,
        },
        {
          caseId: "c-fail",
          caseName: "异常 500 订单",
          method: "GET",
          url: `http://127.0.0.1:${targetPort}/fail`,
          outcome: failExec.data.outcome,
          status: failExec.data.status,
          durationMs: failExec.data.duration,
          evidence: failExec.data,
        },
        {
          caseId: "c-cancel",
          caseName: "超时手动取消",
          method: "GET",
          url: `http://127.0.0.1:${targetPort}/slow`,
          outcome: "cancelled",
          error: cancelExec.data.error,
          evidence: cancelExec.data,
        },
        {
          caseId: "c-notrun",
          caseName: "后续未发送用例",
          method: "GET",
          url: `http://127.0.0.1:${targetPort}/pass`,
          outcome: "not-run",
          reason: "本批次已取消，未发送此用例",
          evidence: {
            outcome: "not-run",
            reason: "本批次已取消，未发送此用例",
          },
        },
      ],
    },
  );
  assert.equal(batchMixed.status, 201);
  assert.equal(batchMixed.data.status, "cancelled");
  assert.equal(batchMixed.data.passed, 1);
  assert.equal(batchMixed.data.failed, 1);
  assert.equal(batchMixed.data.cancelledCount, 1);
  assert.equal(batchMixed.data.notRunCount, 1);

  // Batch 2 (all passed, 3 days ago, source=case-single on req-orders)
  const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
  const batchPassedOld = await wb.api(
    `/api/projects/${p1.id}/case-reports`,
    "POST",
    {
      id: "batch-passed-old",
      sourceRequestId: "req-orders",
      sourceRequestName: "订单查询",
      sourceMethod: "GET",
      source: "case-single",
      environmentId: envId,
      environmentName: "默认环境",
      startedAt: new Date(threeDaysAgo).toISOString(),
      finishedAt: new Date(threeDaysAgo + 120).toISOString(),
      items: [
        {
          caseId: "c-pass",
          caseName: "正常订单",
          method: "GET",
          url: `http://127.0.0.1:${targetPort}/pass`,
          outcome: "passed",
          status: 200,
          durationMs: 12,
          evidence: passExec.data,
        },
      ],
    },
  );
  assert.equal(batchPassedOld.status, 201);
  assert.equal(batchPassedOld.data.status, "passed");

  // Batch 3 (failed, today, different source API req-users)
  const batchUsersFail = await wb.api(
    `/api/projects/${p1.id}/case-reports`,
    "POST",
    {
      id: "batch-users-fail",
      sourceRequestId: "req-users",
      sourceRequestName: "用户详情",
      sourceMethod: "POST",
      source: "case-batch",
      environmentId: envId,
      environmentName: "默认环境",
      startedAt: new Date(now - 2000).toISOString(),
      finishedAt: new Date(now - 500).toISOString(),
      items: [
        {
          caseId: "c-user-fail",
          caseName: "无效用户",
          method: "POST",
          url: `http://127.0.0.1:${targetPort}/fail`,
          outcome: "failed",
          status: 500,
          durationMs: 18,
          evidence: failExec.data,
        },
      ],
    },
  );
  assert.equal(batchUsersFail.status, 201);
  assert.equal(batchUsersFail.data.status, "failed");

  // Full process restart (close app & start fresh app on same dataDir)
  await wb.app.close();
  wb = await startWorkbench(dataDir);

  // 1. All batches survive restart
  const all = await wb.api(`/api/projects/${p1.id}/case-reports`);
  assert.equal(all.status, 200);
  assert.equal(all.data.total, 3);
  assert.deepEqual(
    all.data.reports.map((r) => r.id),
    ["batch-users-fail", "batch-mixed", "batch-passed-old"],
  );

  // 2. Query by time (range=24h excludes 3-day-old batch; from/to selects only 3-day-old batch)
  const recent24h = await wb.api(
    `/api/projects/${p1.id}/case-reports?range=24h`,
  );
  assert.equal(recent24h.status, 200);
  assert.deepEqual(
    recent24h.data.reports.map((r) => r.id),
    ["batch-users-fail", "batch-mixed"],
  );
  const oldWindow = await wb.api(
    `/api/projects/${p1.id}/case-reports?from=${encodeURIComponent(new Date(threeDaysAgo - 60000).toISOString())}&to=${encodeURIComponent(new Date(threeDaysAgo + 60000).toISOString())}`,
  );
  assert.equal(oldWindow.status, 200);
  assert.deepEqual(
    oldWindow.data.reports.map((r) => r.id),
    ["batch-passed-old"],
  );

  // 3. Query by source (source=case-single, sourceRequestId=req-users, source keyword)
  const singleOnly = await wb.api(
    `/api/projects/${p1.id}/case-reports?source=case-single`,
  );
  assert.deepEqual(
    singleOnly.data.reports.map((r) => r.id),
    ["batch-passed-old"],
  );
  const usersOnly = await wb.api(
    `/api/projects/${p1.id}/case-reports?sourceRequestId=req-users`,
  );
  assert.deepEqual(
    usersOnly.data.reports.map((r) => r.id),
    ["batch-users-fail"],
  );
  const bySourceName = await wb.api(
    `/api/projects/${p1.id}/case-reports?source=${encodeURIComponent("用户详情")}`,
  );
  assert.deepEqual(
    bySourceName.data.reports.map((r) => r.id),
    ["batch-users-fail"],
  );

  // 4. Query by result (passed / failed / cancelled) and itemOutcome
  const passedOnly = await wb.api(
    `/api/projects/${p1.id}/case-reports?result=passed`,
  );
  assert.deepEqual(
    passedOnly.data.reports.map((r) => r.id),
    ["batch-passed-old"],
  );
  const failedOnly = await wb.api(
    `/api/projects/${p1.id}/case-reports?result=failed`,
  );
  assert.deepEqual(
    failedOnly.data.reports.map((r) => r.id),
    ["batch-users-fail"],
  );
  const cancelledOnly = await wb.api(
    `/api/projects/${p1.id}/case-reports?result=cancelled`,
  );
  assert.deepEqual(
    cancelledOnly.data.reports.map((r) => r.id),
    ["batch-mixed"],
  );
  const combined = await wb.api(
    `/api/projects/${p1.id}/case-reports?result=passed&result=failed&source=case-batch&source=case-single&excludeSourceRequestId=req-users&limit=1`,
  );
  assert.equal(combined.data.total, 1);
  assert.equal(combined.data.reports[0].id, "batch-passed-old");
  const excluded = await wb.api(
    `/api/projects/${p1.id}/case-reports?excludeSource=case-single&excludeResult=failed&excludeResult=passed`,
  );
  assert.deepEqual(
    excluded.data.reports.map((r) => r.id),
    ["batch-mixed"],
  );
  const hasFailedCase = await wb.api(
    `/api/projects/${p1.id}/case-reports?itemOutcome=failed`,
  );
  assert.deepEqual(
    hasFailedCase.data.reports.map((r) => r.id),
    ["batch-users-fail", "batch-mixed"],
  );

  // 5. Open single-case execution evidence from historical mixed batch
  const detail = await wb.api(
    `/api/projects/${p1.id}/case-reports/batch-mixed`,
  );
  assert.equal(detail.status, 200);
  assert.equal(detail.data.items.length, 4);
  const passItem = detail.data.items.find((i) => i.caseId === "c-pass");
  assert.equal(passItem.outcome, "passed");
  assert.equal(passItem.status, 200);
  assert.match(passItem.evidence.body, /pass-case-body/);
  const failItem = detail.data.items.find((i) => i.caseId === "c-fail");
  assert.equal(failItem.outcome, "failed");
  assert.equal(failItem.status, 500);
  assert.match(failItem.evidence.body, /fail-case-body/);
  assert.equal(failItem.evidence.assertions[0].passed, false);
  const cancelItem = detail.data.items.find((i) => i.caseId === "c-cancel");
  assert.equal(cancelItem.outcome, "cancelled");
  assert.equal(cancelItem.evidence.cancelled, true);
  const notRunItem = detail.data.items.find((i) => i.caseId === "c-notrun");
  assert.equal(notRunItem.outcome, "not-run");
  assert.match(notRunItem.reason, /已取消/);

  // 6. Verify strict project isolation
  const p2Reports = await wb.api(`/api/projects/${p2.id}/case-reports`);
  assert.equal(p2Reports.status, 200);
  assert.equal(p2Reports.data.total, 0);
  const crossFetch = await wb.api(
    `/api/projects/${p2.id}/case-reports/batch-mixed`,
  );
  assert.equal(crossFetch.status, 404);
  const crossDelete = await wb.api(
    `/api/projects/${p2.id}/case-reports/batch-mixed`,
    "DELETE",
  );
  assert.deepEqual(crossDelete, { status: 200, data: { deleted: false } });
  assert.equal(
    (await wb.api(`/api/projects/${p1.id}/case-reports/batch-mixed`)).status,
    200,
  );
  const deleted = await wb.api(
    `/api/projects/${p1.id}/case-reports/batch-mixed`,
    "DELETE",
  );
  assert.deepEqual(deleted, { status: 200, data: { deleted: true } });
  await wb.app.close();
  wb = await startWorkbench(dataDir);
  assert.equal(
    (await wb.api(`/api/projects/${p1.id}/case-reports/batch-mixed`)).status,
    404,
  );
  assert.equal(
    (await wb.api(`/api/projects/${p1.id}/case-reports`)).data.total,
    2,
  );
  assert.equal(typeof saveCaseBatchReport, "function");
});

test("Batch 3 · document-versions saves per-document Markdown snapshots and tags across restart with strict document and project isolation", async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "law-batch3-docs-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  let wb = await startWorkbench(dataDir);
  t.after(() => wb.app.close());

  const p1Created = await wb.api("/api/projects", "POST", {
    name: "Docs Project 1",
  });
  const p2Created = await wb.api("/api/projects", "POST", {
    name: "Docs Project 2",
  });
  assert.equal(p1Created.status, 201);
  assert.equal(p2Created.status, 201);
  let p1 = p1Created.data;
  let p2 = p2Created.data;

  // Save 1: Create doc-a (v1) and doc-b in Project 1
  const save1 = await wb.api(`/api/projects/${p1.id}`, "PUT", {
    ...p1,
    documents: [
      {
        id: "doc-a",
        title: "API 指南",
        content: "# API 指南 v1\n初始正文内容",
        folder: "",
      },
      {
        id: "doc-b",
        title: "变更日志",
        content: "# 变更日志\n仅属于 doc-b",
        folder: "",
      },
    ],
  });
  assert.equal(save1.status, 200, JSON.stringify(save1.data));
  p1 = save1.data;

  // Save 2: Update doc-a body (v2) while doc-b stays untouched
  const save2 = await wb.api(`/api/projects/${p1.id}`, "PUT", {
    ...p1,
    documents: [
      {
        id: "doc-a",
        title: "API 指南",
        content: "# API 指南 v2\n补充鉴权与错误码说明",
        folder: "",
      },
      {
        id: "doc-b",
        title: "变更日志",
        content: "# 变更日志\n仅属于 doc-b",
        folder: "",
      },
    ],
  });
  assert.equal(save2.status, 200);
  p1 = save2.data;

  // Save 3: Save project without editing doc-a -> MUST NOT create duplicate version
  const saveNoop = await wb.api(`/api/projects/${p1.id}`, "PUT", {
    ...p1,
    description: "unrelated metadata change",
  });
  assert.equal(saveNoop.status, 200);
  p1 = saveNoop.data;

  // Save 4: Update doc-a body again (v3)
  const save3 = await wb.api(`/api/projects/${p1.id}`, "PUT", {
    ...p1,
    documents: [
      {
        id: "doc-a",
        title: "API 指南（发布版）",
        content: "# API 指南 v3\n正式发布正文",
        folder: "",
      },
      {
        id: "doc-b",
        title: "变更日志",
        content: "# 变更日志\n仅属于 doc-b",
        folder: "",
      },
    ],
  });
  assert.equal(save3.status, 200);
  p1 = save3.data;

  // Project 2 creates a document with the EXACT SAME documentId ("doc-a")
  const p2Save = await wb.api(`/api/projects/${p2.id}`, "PUT", {
    ...p2,
    documents: [
      {
        id: "doc-a",
        title: "项目2同名文档",
        content: "# Project 2 doc-a\n隔离正文",
        folder: "",
      },
    ],
  });
  assert.equal(p2Save.status, 200);

  // Verify 3 versions exist for Project 1 doc-a and attach tags to each version
  const p1List = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-a`,
  );
  assert.equal(p1List.status, 200);
  assert.equal(p1List.data.total, 3);
  const [v3, v2, v1] = p1List.data.versions;
  assert.equal(v1.version, 1);
  assert.equal(v2.version, 2);
  assert.equal(v3.version, 3);

  const tag1 = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "add-tag",
      documentId: "doc-a",
      versionId: v1.id,
      tag: "draft-v1",
    },
  );
  assert.equal(tag1.status, 200);
  const tag2a = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "add-tag",
      documentId: "doc-a",
      versionId: v2.id,
      tag: "review-v2",
    },
  );
  assert.equal(tag2a.status, 200);
  const tag2b = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "add-tag",
      documentId: "doc-a",
      versionId: v2.id,
      tag: "temp-rc",
    },
  );
  assert.equal(tag2b.status, 200);
  // Duplicate tag on same version rejected
  const dupTag = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "add-tag",
      documentId: "doc-a",
      versionId: v2.id,
      tag: "review-v2",
    },
  );
  assert.equal(dupTag.status, 400);
  // Remove temp-rc tag from v2
  const rmTag = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "remove-tag",
      documentId: "doc-a",
      versionId: v2.id,
      tag: "temp-rc",
    },
  );
  assert.equal(rmTag.status, 200);
  const tag3 = await wb.api(
    `/api/projects/${p1.id}/document-versions`,
    "POST",
    {
      operation: "add-tag",
      documentId: "doc-a",
      versionId: v3.id,
      tag: "release-1.0",
    },
  );
  assert.equal(tag3.status, 200);

  // Add a tag to Project 1 doc-b and Project 2 doc-a
  const p1DocBList = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-b`,
  );
  assert.equal(p1DocBList.data.total, 1);
  await wb.api(`/api/projects/${p1.id}/document-versions`, "POST", {
    operation: "add-tag",
    documentId: "doc-b",
    versionId: p1DocBList.data.versions[0].id,
    tag: "doc-b-only",
  });
  const p2DocAList = await wb.api(
    `/api/projects/${p2.id}/document-versions?documentId=doc-a`,
  );
  assert.equal(p2DocAList.data.total, 1);
  await wb.api(`/api/projects/${p2.id}/document-versions`, "POST", {
    operation: "add-tag",
    documentId: "doc-a",
    versionId: p2DocAList.data.versions[0].id,
    tag: "project-2-only",
  });

  // Full process restart!
  await wb.app.close();
  wb = await startWorkbench(dataDir);

  // Read back every version body and tags for Project 1 doc-a after restart
  const afterP1DocA = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-a`,
  );
  assert.equal(afterP1DocA.status, 200);
  assert.equal(afterP1DocA.data.total, 3);
  const [rv3, rv2, rv1] = afterP1DocA.data.versions;
  assert.deepEqual(
    rv1.tags.map((x) => x.name),
    ["draft-v1"],
  );
  assert.deepEqual(
    rv2.tags.map((x) => x.name),
    ["review-v2"],
  );
  assert.deepEqual(
    rv3.tags.map((x) => x.name),
    ["release-1.0"],
  );

  const body1 = await wb.api(
    `/api/projects/${p1.id}/document-versions/version?documentId=doc-a&versionId=${encodeURIComponent(rv1.id)}`,
  );
  assert.equal(body1.status, 200);
  assert.equal(body1.data.version.content, "# API 指南 v1\n初始正文内容");
  const body2 = await wb.api(
    `/api/projects/${p1.id}/document-versions/version?documentId=doc-a&versionId=${encodeURIComponent(rv2.id)}`,
  );
  assert.equal(body2.status, 200);
  assert.equal(
    body2.data.version.content,
    "# API 指南 v2\n补充鉴权与错误码说明",
  );
  const body3 = await wb.api(
    `/api/projects/${p1.id}/document-versions/version?documentId=doc-a&versionId=${encodeURIComponent(rv3.id)}`,
  );
  assert.equal(body3.status, 200);
  assert.equal(body3.data.version.title, "API 指南（发布版）");
  assert.equal(body3.data.version.content, "# API 指南 v3\n正式发布正文");

  // Tag query returns only matching version
  const filteredByTag = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-a&tag=review-v2`,
  );
  assert.equal(filteredByTag.data.total, 1);
  assert.equal(filteredByTag.data.versions[0].id, rv2.id);

  const combinedTags = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-a&tag=DRAFT-v1&tag=review-v2&excludeTag=draft-v1&source=${rv2.source}`,
  );
  assert.deepEqual(
    combinedTags.data.versions.map((v) => v.id),
    [rv2.id],
  );
  assert.deepEqual(combinedTags.data.availableTags.sort(), [
    "draft-v1",
    "release-1.0",
    "review-v2",
  ]);

  // Strict cross-document isolation (doc-b in same project)
  const afterP1DocB = await wb.api(
    `/api/projects/${p1.id}/document-versions?documentId=doc-b`,
  );
  assert.equal(afterP1DocB.data.total, 1);
  assert.deepEqual(
    afterP1DocB.data.versions[0].tags.map((x) => x.name),
    ["doc-b-only"],
  );
  const docBBody = await wb.api(
    `/api/projects/${p1.id}/document-versions/version?documentId=doc-b&versionId=${encodeURIComponent(afterP1DocB.data.versions[0].id)}`,
  );
  assert.equal(docBBody.data.version.content, "# 变更日志\n仅属于 doc-b");
  const crossDocVersion = await wb.api(
    `/api/projects/${p1.id}/document-versions/version?documentId=doc-b&versionId=${encodeURIComponent(rv1.id)}`,
  );
  assert.equal(crossDocVersion.status, 404);

  // Strict cross-project isolation (same documentId "doc-a" in Project 2)
  const afterP2DocA = await wb.api(
    `/api/projects/${p2.id}/document-versions?documentId=doc-a`,
  );
  assert.equal(afterP2DocA.data.total, 1);
  assert.deepEqual(
    afterP2DocA.data.versions[0].tags.map((x) => x.name),
    ["project-2-only"],
  );
  const p2Body = await wb.api(
    `/api/projects/${p2.id}/document-versions/version?documentId=doc-a&versionId=${encodeURIComponent(afterP2DocA.data.versions[0].id)}`,
  );
  assert.equal(p2Body.data.version.content, "# Project 2 doc-a\n隔离正文");
  const crossProjectVersion = await wb.api(
    `/api/projects/${p2.id}/document-versions/version?documentId=doc-a&versionId=${encodeURIComponent(rv1.id)}`,
  );
  assert.equal(crossProjectVersion.status, 404);
});
