import { run } from "node:test";
import { performance } from "node:perf_hooks";
import { createInterface } from "node:readline";

const MSG_PREFIX = "\x00FAST_TEST_MSG:";
const sendProto = (obj) => {
  process.stdout.write(MSG_PREFIX + JSON.stringify(obj) + "\n");
};

let activeId = null;
let activeFile = null;

function formatError(err) {
  if (!err) return "Unknown test failure";
  const cause = err.cause && err.cause !== err ? err.cause : err;
  if (typeof cause === "string") return cause;
  const parts = [];
  if (cause.name && cause.message)
    parts.push(`${cause.name}: ${cause.message}`);
  else if (cause.message) parts.push(String(cause.message));
  else parts.push(String(cause));
  if (cause.stack) {
    const stackLines = String(cause.stack).split("\n").slice(0, 12);
    parts.push(stackLines.join("\n"));
  }
  return parts.join("\n");
}

function crashAndExit(label, err) {
  try {
    process.stdout.write(
      MSG_PREFIX +
        JSON.stringify({
          type: "crash",
          id: activeId,
          file: activeFile,
          error: `${label}: ${formatError(err)}`,
        }) +
        "\n",
    );
  } catch {}
  process.exit(1);
}

process.on("uncaughtException", (err) =>
  crashAndExit("uncaughtException", err),
);
process.on("unhandledRejection", (err) =>
  crashAndExit("unhandledRejection", err),
);

async function runFile({ id, file, testNamePattern }) {
  activeId = id;
  activeFile = file;
  const started = performance.now();
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  let todo = 0;
  const failures = [];

  try {
    // Allow Node's `beforeExit` to fire once the test file's own handles finish,
    // which signals `node:test` run({ isolation: "none" }) to close its stream.
    process.stdin.pause();
    process.stdin.unref?.();
    const options = {
      files: [file],
      isolation: "none",
    };
    if (testNamePattern) {
      options.testNamePatterns = [new RegExp(testNamePattern)];
    }
    const stream = run(options);
    for await (const event of stream) {
      const data = event.data;
      if (event.type === "test:pass") {
        if (data?.details?.type !== "suite") {
          if (data?.skip) skipped++;
          else if (data?.todo) todo++;
          else pass++;
        }
      } else if (event.type === "test:fail") {
        if (data?.details?.type !== "suite") {
          fail++;
          failures.push({
            name: data?.name || file,
            error: formatError(data?.details?.error),
          });
        }
      }
    }
    process.stdin.ref?.();
    process.stdin.resume();
    const durationMs = performance.now() - started;
    activeId = null;
    activeFile = null;
    sendProto({
      type: "done",
      id,
      file,
      ok: fail === 0,
      pass,
      fail,
      skipped,
      todo,
      durationMs,
      failures,
    });
  } catch (error) {
    const durationMs = performance.now() - started;
    activeId = null;
    activeFile = null;
    sendProto({
      type: "done",
      id,
      file,
      ok: false,
      pass,
      fail: fail + 1,
      skipped,
      todo,
      durationMs,
      failures: [...failures, { name: file, error: formatError(error) }],
    });
    process.exit(1);
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.type === "shutdown") {
    process.exit(0);
  }
  if (message.type === "run") {
    runFile(message);
  }
});
rl.on("close", () => process.exit(0));

sendProto({ type: "ready" });
