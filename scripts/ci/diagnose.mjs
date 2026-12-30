import { readFile, rename, appendFile } from "node:fs/promises";
export function classify(tap) {
  const failures = tap.match(/^\s*not ok \d+[^\n]*/gm) ?? [];
  if (
    failures.length !== 1 ||
    !/^# fail 1$/m.test(tap) ||
    !/^# cancelled 0$/m.test(tap)
  )
    return "multiple or incomplete failures";
  if (!tap.includes("脚本执行超时"))
    return /ERR_ASSERTION/.test(tap) ? "assertion" : "runtime";
  const rows = [...tap.matchAll(/^\s*WORKER_REJECTION_METADATA (\{.*\})$/gm)];
  if (rows.length === 1)
    try {
      const {
        activityCPUTimeUs: cpu,
        activityMetrics: wall,
        scriptDiagnostics: diag,
        hostLifecycle: host,
        scriptStage,
      } = JSON.parse(rows[0][1]);
      if (
        scriptStage === "script" &&
        diag.activityBudgetMs === 250 &&
        host.exitCode === 0 &&
        host.terminalKind === "error" &&
        wall.userScriptMs >= 180 &&
        cpu.userScriptUs > 0 &&
        cpu.userScriptUs < 100000 &&
        cpu.userScriptUs < wall.userScriptMs * 400
      )
        return "scheduler delay";
    } catch {}
  return "script timeout";
}

export async function diagnose(prefix, mac) {
  const tap = await readFile(prefix + ".tap", "utf8").catch(() => "");
  const reason = classify(tap);
  const repeat = mac && reason === "scheduler delay";
  const note =
    "Core failure: " +
    reason +
    (repeat ? " (one complete shard replay, first evidence retained)" : "");
  console.error("::warning::" + note);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, note + "\n");
  if (repeat) {
    await rename(prefix + ".tap", prefix + ".initial.tap");
    await rename(prefix + ".progress.jsonl", prefix + ".initial.jsonl");
  }
  return repeat;
}
