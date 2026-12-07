import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const MSG_PREFIX = "\x00FAST_TEST_MSG:";
const TIMINGS_CACHE_REL = "test-results/.fast-test-timings.json";

const WORKER_SCRIPT = fileURLToPath(
  new URL("./fast-test-worker.mjs", import.meta.url),
);
const WEIGHTS_FILE = fileURLToPath(
  new URL("./core-test-weights.json", import.meta.url),
);

const ISOLATED_PATTERNS = [
  /\bsyncBuiltinESMExports\b/,
  /\bDate\.now\s*=/,
  /\bperformance\.now\s*=/,
  /\bprocess\.env\s*(?:\[|\.\w+\s*=)/,
  /\bdelete\s+process\.env\b/,
  /\bprocess\.exitCode\b/,
  /\bprocess\.exit\s*\(/,
  /\bprocess\.chdir\s*\(/,
  /\bprocess\.kill\s*\(/,
  /\bprocess\.(?:on|once|off|removeListener)\s*\(/,
  /\bprocess\.(?:stdout|stderr)\.write\s*=/,
  /\bglobalThis\s*(?:\.\w+\s*=|\[[^\]]+\]\s*=)/,
  /\bObject\.defineProperty\s*\(\s*globalThis\b/,
  /\bconsole\.\w+\s*=/,
  /\b(?:globalThis\.)?fetch\s*=/,
  /\bsetTimeout\s*=|\bsetInterval\s*=/,
  /\bmock\.(?:method|timers|module|fn)\s*\(/,
  /\.prototype\s*(?:\[|\.\w+\s*=)/,
  /\bNODE_TEST_CONTEXT\b/,
  /\bLOCAL_API_ACCOUNTING_PROBE\b/,
];

const ISOLATED_BASENAMES = new Set([
  "core-test-sharding.test.mjs",
  "core-worker-observer-ipc.test.mjs",
  "core-progress-reporter.test.mjs",
  "protocol-clock.test.mjs",
  "file-lock.test.mjs",
  "sqlite-process.test.mjs",
  "script-observer-accounting.test.mjs",
  "script-host-terminal-race.test.mjs",
  "cli-stdin-signal.test.mjs",
]);

export async function discoverFastTests(cwd) {
  const entries = (
    await readdir(path.join(cwd, "tests"), { withFileTypes: true })
  )
    .filter(
      (entry) =>
        !entry.name.startsWith(".") && entry.name.endsWith(".test.mjs"),
    )
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (!entries.length) throw Error("No core test files found");
  const names = [];
  for (const entry of entries) {
    if (!entry.isFile())
      throw Error(`Core test is not a regular file: ${entry.name}`);
    if (/[\\\r\n*?\[\]{}()]/.test(entry.name))
      throw Error(
        `Core test name contains a path, line or glob delimiter: ${entry.name}`,
      );
    names.push(`tests/${entry.name}`);
  }
  return names;
}

export function needsProcessIsolation(relativeFile, source) {
  const base = path.posix.basename(relativeFile.replaceAll("\\", "/"));
  if (ISOLATED_BASENAMES.has(base)) return true;
  for (const pattern of ISOLATED_PATTERNS) {
    if (pattern.test(source)) return true;
  }
  return false;
}

function loadWeightHints(cwd) {
  let weights = {};
  try {
    const parsed = JSON.parse(readFileSync(WEIGHTS_FILE, "utf8"));
    if (parsed?.weights && typeof parsed.weights === "object") {
      weights = { ...parsed.weights };
    }
  } catch {}
  try {
    const local = JSON.parse(
      readFileSync(path.join(cwd, TIMINGS_CACHE_REL), "utf8"),
    );
    if (local && typeof local === "object") {
      for (const [file, us] of Object.entries(local)) {
        if (Number.isFinite(us) && us > 0) weights[file] = Math.round(us);
      }
    }
  } catch {}
  return weights;
}

function estimateFallbackWeight(file, source, sizeBytes) {
  let weight = Math.max(500_000, sizeBytes * 400);
  if (
    /(?:workflow|entrypoints|integration|roundtrip|lifecycle|cli|sdk)/i.test(
      file,
    )
  ) {
    weight = Math.max(weight, 12_000_000);
  }
  if (/StdioClientTransport|run-plan\.mjs/.test(source)) {
    weight = Math.max(weight, 15_000_000);
  }
  return weight;
}

export function parseFastArgs(argv) {
  const cpus = os.availableParallelism();
  const options = {
    concurrency: Math.max(4, Math.min(16, Math.round(cpus * 0.67))),
    isolated: false,
    verbose: false,
    testNamePattern: null,
    files: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--isolated") {
      options.isolated = true;
    } else if (arg === "--verbose" || arg === "-v") {
      options.verbose = true;
    } else if (/^--(?:test-)?concurrency=(\d+)$/.test(arg)) {
      const value = Number(arg.split("=")[1]);
      if (!Number.isSafeInteger(value) || value < 1 || value > 128)
        throw Error(`Invalid concurrency: ${arg}`);
      options.concurrency = value;
    } else if (arg.startsWith("--test-name-pattern=")) {
      options.testNamePattern = arg.slice("--test-name-pattern=".length);
    } else if (arg === "--test-name-pattern" && i + 1 < argv.length) {
      options.testNamePattern = argv[++i];
    } else if (arg.startsWith("-")) {
      throw Error(`Unknown option: ${arg}`);
    } else {
      options.files.push(arg.replaceAll("\\", "/"));
    }
  }
  return options;
}

export async function runFastSuite(argv = [], cwd = process.cwd()) {
  const options = parseFastArgs(argv);
  const discovered = options.files.length
    ? options.files
    : await discoverFastTests(cwd);

  const startedAt = performance.now();
  const weights = loadWeightHints(cwd);

  // Classify files and attach LPT weights (fallback to file size & pattern heuristics).
  const items = await Promise.all(
    discovered.map(async (file) => {
      const abs = path.resolve(cwd, file);
      const source = readFileSync(abs, "utf8");
      const info = await stat(abs);
      let weight = Object.hasOwn(weights, file)
        ? weights[file]
        : estimateFallbackWeight(file, source, info.size);
      // Always launch protocol-clock first at t=0 so its real 30s sleep overlaps everything else.
      if (path.posix.basename(file) === "protocol-clock.test.mjs") {
        weight = 1_000_000_000;
      }
      const isolated =
        options.isolated ||
        discovered.length === 1 ||
        needsProcessIsolation(file, source);
      return { file, abs, weight, isolated };
    }),
  );

  const isolatedQueue = items
    .filter((item) => item.isolated)
    .sort((a, b) => b.weight - a.weight || (a.file < b.file ? -1 : 1));
  const pooledQueue = items
    .filter((item) => !item.isolated)
    .sort((a, b) => b.weight - a.weight || (a.file < b.file ? -1 : 1));

  const maxSlots = Math.min(options.concurrency, items.length);
  const maxConcurrentHeavy = Math.max(4, Math.floor(maxSlots * 0.85));
  const heavyThresholdUs = 5_000_000;
  let activeHeavy = 0;
  const results = [];
  const activeWorkers = new Set();
  const activeIsolatedChildren = new Set();
  let interrupted = false;
  let activeIsolated = 0;
  let nextTaskId = 1;
  const timeoutMs = 90_000;
  const maxFilesPerWorker = 35;

  const popNextPooled = () => {
    if (!pooledQueue.length) return null;
    if (
      activeHeavy >= maxConcurrentHeavy &&
      pooledQueue[0].weight >= heavyThresholdUs
    ) {
      // Pick a lighter file from the tail to avoid oversubscribing CPU with too many spawn-heavy tests at once.
      const tail = pooledQueue[pooledQueue.length - 1];
      if (tail.weight < heavyThresholdUs) return pooledQueue.pop();
    }
    return pooledQueue.shift();
  };

  let finishedCount = 0;
  const totalCount = items.length;
  const isTTY = Boolean(process.stdout.isTTY);
  let lastProgressAt = 0;

  const recordResult = (result) => {
    results.push(result);
    finishedCount++;
    if (options.verbose) {
      const mark = result.ok ? "PASS" : "FAIL";
      console.log(
        `[${finishedCount}/${totalCount}] ${mark} ${result.file} (${Math.round(result.durationMs)}ms)`,
      );
    } else if (!result.ok) {
      console.log(`FAIL ${result.file} (${Math.round(result.durationMs)}ms)`);
    } else {
      const now = performance.now();
      if (now - lastProgressAt >= 1500 || finishedCount === totalCount) {
        lastProgressAt = now;
        const elapsed = ((now - startedAt) / 1000).toFixed(1);
        const line = `Running tests: ${finishedCount}/${totalCount} files (${elapsed}s)`;
        if (isTTY) process.stdout.write(`\r${line}`);
        else console.log(line);
      }
    }
  };

  let resolveDone;
  const allDone = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const maybeFinish = () => {
    if (
      finishedCount === totalCount ||
      (interrupted && activeIsolated === 0 && activeWorkers.size === 0)
    ) {
      for (const w of activeWorkers) {
        try {
          w.sendCmd({ type: "shutdown" });
        } catch {}
      }
      resolveDone();
    }
  };

  const launchIsolated = () => {
    const item = isolatedQueue.shift();
    if (!item) return false;
    activeIsolated++;
    const started = performance.now();
    const args = ["--test", "--test-reporter=tap"];
    if (options.testNamePattern)
      args.push(`--test-name-pattern=${options.testNamePattern}`);
    args.push(item.file);
    const child = spawn(process.execPath, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeIsolatedChildren.add(child);
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d;
    });
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    let settled = false;
    const settle = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeIsolatedChildren.delete(child);
      activeIsolated--;
      recordResult(result);
      schedule();
      maybeFinish();
    };
    child.once("error", (error) => {
      settle({
        file: item.file,
        ok: false,
        pass: 0,
        fail: 1,
        skipped: 0,
        todo: 0,
        durationMs: performance.now() - started,
        failures: [{ name: item.file, error: String(error) }],
      });
    });
    child.once("close", (code, signal) => {
      const durationMs = performance.now() - started;
      const readCount = (label) => {
        const m = stdout.match(new RegExp(`^# ${label} (\\d+)\\b`, "m"));
        return m ? Number(m[1]) : 0;
      };
      const pass = readCount("pass");
      const fail = readCount("fail");
      const skipped = readCount("skipped");
      const todo = readCount("todo");
      const ok =
        !interrupted && !timedOut && !signal && code === 0 && fail === 0;
      const failures = [];
      if (!ok) {
        const reason = timedOut
          ? `Timed out after ${timeoutMs}ms`
          : signal
            ? `Terminated by signal ${signal}`
            : (stdout + "\n" + stderr).trim().slice(-2000);
        failures.push({ name: item.file, error: reason });
      }
      settle({
        file: item.file,
        ok,
        pass,
        fail: ok ? 0 : Math.max(1, fail),
        skipped,
        todo,
        durationMs,
        failures,
      });
    });
    return true;
  };

  const launchWorker = () => {
    if (!pooledQueue.length) return false;
    const child = spawn(process.execPath, [WORKER_SCRIPT], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.on("error", () => {});
    const sendCmd = (obj) => {
      if (!child.killed && child.stdin.writable) {
        child.stdin.write(JSON.stringify(obj) + "\n");
      }
    };
    const state = {
      child,
      sendCmd,
      current: null,
      timer: null,
      handledCount: 0,
      stdout: "",
      stderr: "",
      closing: false,
    };
    activeWorkers.add(state);
    child.stderr.on("data", (d) => {
      state.stderr += d;
    });

    const assignNext = () => {
      if (interrupted || state.closing) return;
      if (!pooledQueue.length || state.handledCount >= maxFilesPerWorker) {
        state.closing = true;
        try {
          sendCmd({ type: "shutdown" });
        } catch {}
        return;
      }
      const item = popNextPooled();
      if (!item) {
        state.closing = true;
        try {
          sendCmd({ type: "shutdown" });
        } catch {}
        return;
      }
      const isHeavy = item.weight >= heavyThresholdUs;
      if (isHeavy) activeHeavy++;
      const id = nextTaskId++;
      state.current = { id, item, isHeavy, started: performance.now() };
      state.stdout = "";
      state.stderr = "";
      state.timer = setTimeout(() => {
        if (!state.current || state.current.id !== id) return;
        const timedItem = state.current.item;
        if (state.current.isHeavy) activeHeavy--;
        state.current = null;
        state.closing = true;
        child.kill("SIGKILL");
        // If a pooled worker stalls (e.g. a lingering handle from an earlier file blocked beforeExit),
        // re-run that single file once in a clean isolated process rather than producing a false timeout.
        if (!timedItem.retriedIsolated) {
          timedItem.retriedIsolated = true;
          timedItem.isolated = true;
          isolatedQueue.unshift(timedItem);
          schedule();
          return;
        }
        recordResult({
          file: timedItem.file,
          ok: false,
          pass: 0,
          fail: 1,
          skipped: 0,
          todo: 0,
          durationMs: timeoutMs,
          failures: [
            {
              name: timedItem.file,
              error: `Timed out after ${timeoutMs}ms`,
            },
          ],
        });
      }, timeoutMs);
      sendCmd({
        type: "run",
        id,
        file: item.abs,
        testNamePattern: options.testNamePattern,
      });
    };

    const handleMessage = (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "ready") {
        assignNext();
      } else if (msg.type === "done") {
        if (state.current && state.current.id === msg.id) {
          clearTimeout(state.timer);
          state.timer = null;
          const item = state.current.item;
          if (state.current.isHeavy) activeHeavy--;
          state.current = null;
          state.handledCount++;
          recordResult({
            file: item.file,
            ok: msg.ok,
            pass: msg.pass,
            fail: msg.fail,
            skipped: msg.skipped,
            todo: msg.todo,
            durationMs: msg.durationMs,
            failures: msg.failures || [],
          });
          assignNext();
          maybeFinish();
        }
      } else if (msg.type === "crash") {
        if (state.current && state.current.id === msg.id) {
          clearTimeout(state.timer);
          state.timer = null;
          const item = state.current.item;
          const started = state.current.started;
          if (state.current.isHeavy) activeHeavy--;
          state.current = null;
          state.closing = true;
          recordResult({
            file: item.file,
            ok: false,
            pass: 0,
            fail: 1,
            skipped: 0,
            todo: 0,
            durationMs: performance.now() - started,
            failures: [{ name: item.file, error: msg.error }],
          });
        }
      }
    };

    const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on("line", (line) => {
      const idx = line.indexOf(MSG_PREFIX);
      if (idx !== -1) {
        if (idx > 0) state.stdout += line.slice(0, idx) + "\n";
        try {
          handleMessage(JSON.parse(line.slice(idx + MSG_PREFIX.length)));
        } catch {}
      } else {
        state.stdout += line + "\n";
      }
    });

    child.once("exit", (code, signal) => {
      clearTimeout(state.timer);
      activeWorkers.delete(state);
      if (state.current) {
        const item = state.current.item;
        const started = state.current.started;
        if (state.current.isHeavy) activeHeavy--;
        state.current = null;
        recordResult({
          file: item.file,
          ok: false,
          pass: 0,
          fail: 1,
          skipped: 0,
          todo: 0,
          durationMs: performance.now() - started,
          failures: [
            {
              name: item.file,
              error: `Worker exited unexpectedly (code=${code}, signal=${signal})\n${(state.stderr + "\n" + state.stdout).trim().slice(-1500)}`,
            },
          ],
        });
      }
      schedule();
      maybeFinish();
    });
    return true;
  };

  const schedule = () => {
    if (interrupted) return;
    const isolatedTarget = Math.min(
      isolatedQueue.length,
      Math.max(2, Math.ceil(maxSlots / 3)),
    );
    while (
      activeIsolated + activeWorkers.size < maxSlots &&
      activeIsolated < isolatedTarget &&
      isolatedQueue.length > 0
    ) {
      if (!launchIsolated()) break;
    }
    while (
      activeIsolated + activeWorkers.size < maxSlots &&
      pooledQueue.length > 0
    ) {
      if (!launchWorker()) break;
    }
    while (
      activeIsolated + activeWorkers.size < maxSlots &&
      isolatedQueue.length > 0
    ) {
      if (!launchIsolated()) break;
    }
  };

  const onSignal = (signal) => {
    interrupted = true;
    for (const child of activeIsolatedChildren) child.kill(signal);
    for (const w of activeWorkers) w.child.kill(signal);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    if (totalCount === 0) return 0;
    schedule();
    await allDone;
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  }

  if (isTTY) process.stdout.write("\n");

  const elapsedSec = (performance.now() - startedAt) / 1000;
  let totalPass = 0;
  let totalFail = 0;
  let totalSkipped = 0;
  let totalTodo = 0;
  const failedFiles = [];
  for (const r of results) {
    totalPass += r.pass;
    totalFail += r.fail;
    totalSkipped += r.skipped;
    totalTodo += r.todo;
    if (!r.ok) failedFiles.push(r);
  }

  if (failedFiles.length) {
    console.log(`\nFailed files (${failedFiles.length}):`);
    for (const r of failedFiles) {
      console.log(`\n✖ ${r.file} (${Math.round(r.durationMs)}ms)`);
      for (const f of r.failures) {
        console.log(`  - ${f.name}`);
        console.log(
          String(f.error)
            .split("\n")
            .map((line) => `    ${line}`)
            .join("\n"),
        );
      }
    }
  }

  const slowest = [...results]
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 15);
  console.log(
    `\nSummary: ${results.length}/${totalCount} files (${results.length - failedFiles.length} passed, ${failedFiles.length} failed) | tests: ${totalPass + totalFail + totalSkipped + totalTodo} (pass ${totalPass}, fail ${totalFail}, skipped ${totalSkipped}, todo ${totalTodo}) | concurrency=${maxSlots} (pooled=${items.length - items.filter((i) => i.isolated).length}, isolated=${items.filter((i) => i.isolated).length}) | time=${elapsedSec.toFixed(2)}s`,
  );
  if (slowest.length > 1) {
    console.log("Slowest files:");
    for (const s of slowest) {
      console.log(
        `  ${(s.durationMs / 1000).toFixed(2).padStart(6)}s  ${s.file}`,
      );
    }
  }

  // Persist measured timings for future LPT scheduling (best-effort, gitignored).
  if (!interrupted && !options.testNamePattern && results.length > 0) {
    try {
      const nextTimings = { ...weights };
      for (const r of results) {
        if (Number.isFinite(r.durationMs) && r.durationMs > 0) {
          nextTimings[r.file] = Math.round(r.durationMs * 1000);
        }
      }
      const cachePath = path.join(cwd, TIMINGS_CACHE_REL);
      await mkdir(path.dirname(cachePath), { recursive: true });
      await writeFile(cachePath, JSON.stringify(nextTimings) + "\n");
    } catch {}
  }

  return interrupted || failedFiles.length > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = await runFastSuite(process.argv.slice(2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
