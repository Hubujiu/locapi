import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function selection(files) {
  if (!files.length) return "full";
  if (files.every((p) => /^(?:README(?:\.zh-CN)?|docs\/[\w./-]+)\.md$/.test(p)))
    return "docs";
  if (files.every((p) => /^tests\/[\w.-]+\.test\.mjs$/.test(p))) return "core";
  if (
    files.every((p) =>
      /^tests\/(?:desktop-nsh-journey|native_[a-z_]+_input)\.py$/.test(p),
    )
  )
    return "journeys";
  return "full";
}

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", timeout: 15000 });
const api = (path) =>
  JSON.parse(
    execFileSync(
      "gh",
      ["api", "repos/" + process.env.GITHUB_REPOSITORY + path],
      { encoding: "utf8", timeout: 12000 },
    ),
  );
export function proven(run, jobs, repo, head, tree) {
  const names = new Set(
    jobs.filter((j) => j.conclusion === "success").map((j) => j.name),
  );
  return (
    run.head_repository?.full_name === repo &&
    run.head_sha === head &&
    run.event === "pull_request" &&
    run.conclusion === "success" &&
    [
      "required",
      "database-integration",
      "quickjs-reproducible",
      "source-format " + tree,
      "desktop (ubuntu-24.04)",
      "desktop (windows-latest)",
      "desktop (macos-latest)",
      "downloaded portable (ubuntu-24.04)",
      "downloaded portable (windows-latest)",
      "downloaded portable (macos-latest)",
    ].every((n) => names.has(n)) &&
    ["ubuntu", "windows", "macos"].every((os) =>
      Array.from({ length: 12 }, (_, i) =>
        names.has("core (" + os + "-latest, shard " + (i + 1) + "/12)"),
      ).every(Boolean),
    )
  );
}
function plan() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    const base = event.pull_request.base.sha;
    if (git("rev-parse", "HEAD^1").trim() !== base) return "full";
    return selection(
      git("diff", "--no-renames", "--name-only", "-z", base, "HEAD")
        .split("\0")
        .filter(Boolean),
    );
  }
  // A fresh main build always owns its own packages. Only reuse checks for
  // an exact same-repository merge from the current protected base.
  if (
    process.env.GITHUB_EVENT_NAME !== "push" ||
    process.env.GITHUB_REF !== "refs/heads/main"
  )
    return "full";
  const [base, head, extra] = git("show", "-s", "--format=%P", "HEAD")
    .trim()
    .split(" ");
  if (
    !head ||
    extra ||
    base !== event.before ||
    git("rev-parse", "HEAD^{tree}").trim() !==
      git("rev-parse", head + "^{tree}").trim()
  )
    return "full";
  const runs = api(
    "/actions/workflows/ci.yml/runs?event=pull_request&status=success&head_sha=" +
      head,
  ).workflow_runs;
  for (const r of runs.slice(0, 3)) {
    if (
      proven(
        r,
        api("/actions/runs/" + r.id + "/jobs?per_page=100").jobs,
        process.env.GITHUB_REPOSITORY,
        head,
        git("rev-parse", "HEAD^{tree}").trim(),
      )
    ) {
      console.log("Reusing validated test results from run", r.id, head);
      return "reuse";
    }
  }
  return "full";
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let mode = "full";
  try {
    mode = plan();
  } catch {
    console.warn("Unable to establish scope. Running full validation.");
  }
  console.log("Validation plan:", mode);
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    "mode=" + mode + "\ntree=" + git("rev-parse", "HEAD^{tree}").trim() + "\n",
  );
}
