import assert from "node:assert/strict";
import test from "node:test";
import { deliveryIndex } from "../scripts/delivery-index.mjs";

const repository = "Hubujiu/local-api-workbench";
const head = "a".repeat(40);
const tree = "b".repeat(40);
const digest = "c".repeat(64);
const now = Date.parse("2026-12-04T12:00:00Z");
const expiry = "2026-12-05T12:00:00Z";
const platforms = ["Windows", "macOS", "Linux"];
const runsPath =
  "/actions/workflows/ci.yml/runs?branch=main&status=success&head_sha=" + head;
const jobsPath = "/actions/runs/123/attempts/2/jobs?per_page=100";
const artifactsPath = "/actions/runs/123/artifacts?per_page=100";

function fixture() {
  const run = {
    id: 123,
    run_attempt: 2,
    head_sha: head,
    head_branch: "main",
    head_repository: { full_name: repository },
    conclusion: "success",
    event: "push",
  };
  const jobs = [{ name: "required", conclusion: "success" }];
  const artifacts = platforms.map((platform, index) => ({
    id: 90 + index,
    name: "LocalAPI-" + platform + "-portable",
    workflow_run: { head_sha: head },
    expired: false,
    expires_at: expiry,
    digest: "sha256:" + digest,
  }));
  const visited = [];
  const responses = new Map([
    [
      "/branches/main",
      { commit: { sha: head, commit: { tree: { sha: tree } } } },
    ],
    [runsPath, { workflow_runs: [run] }],
    [jobsPath, { jobs }],
    [artifactsPath, { artifacts }],
  ]);
  async function request(path) {
    visited.push(path);
    assert(responses.has(path), path);
    return responses.get(path);
  }
  return { request, visited, run, jobs, artifacts };
}

test("delivery links bind all three downloads to the exact main tree and successful attempt", async () => {
  const { request, visited } = fixture();
  assert.deepEqual(await deliveryIndex(request, now), {
    head,
    tree,
    run: 123,
    attempt: 2,
    downloads: platforms.map((platform, index) => ({
      platform,
      url: `https://github.com/${repository}/actions/runs/123/artifacts/${90 + index}`,
      sha256: digest,
      expires: expiry,
    })),
  });
  assert.deepEqual(visited, [
    "/branches/main",
    runsPath,
    jobsPath,
    artifactsPath,
  ]);
});

for (const [label, patch] of [
  ["old head", { head_sha: "d".repeat(40) }],
  ["fork", { head_repository: { full_name: "fixture/fork" } }],
  ["pull request", { event: "pull_request" }],
  ["cancelled", { conclusion: "cancelled" }],
]) {
  test(`delivery refuses a ${label} run before fetching artifacts`, async () => {
    const { request, run, visited } = fixture();
    Object.assign(run, patch);
    await assert.rejects(deliveryIndex(request, now), /尚无通过的同版本构建/);
    assert.deepEqual(visited, ["/branches/main", runsPath]);
  });
}

test("delivery rejects any attempt whose required check failed", async () => {
  const { request, jobs, visited } = fixture();
  jobs[0].conclusion = "failure";
  await assert.rejects(deliveryIndex(request, now), /缺少同次运行的 required/);
  assert.deepEqual(visited, ["/branches/main", runsPath, jobsPath]);
});

for (const [label, corrupt] of [
  ["missing", (entries) => entries.shift()],
  ["duplicate", (entries) => entries.push({ ...entries[0], id: 99 })],
  [
    "expired",
    (entries) => (entries[0].expires_at = new Date(now).toISOString()),
  ],
  ["invalid digest", (entries) => (entries[0].digest = "sha256:bad")],
]) {
  test(`delivery rejects a ${label} Windows artifact`, async () => {
    const { request, artifacts } = fixture();
    corrupt(artifacts);
    await assert.rejects(deliveryIndex(request, now), /Windows 的同版本下载/);
  });
}
