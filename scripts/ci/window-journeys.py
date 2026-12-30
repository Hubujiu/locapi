"""Parallel, isolated desktop checks. Keep complete output for every scenario."""
import concurrent.futures
import os
from pathlib import Path
import subprocess
import sys

JOURNEYS = "clean crash http-modes http-debug http-forms http-actions documents raw-helper workspace-tabs manual-import settings-import project-creation workspace-tree folder-actions scoped-export directory-list directory-parameters retained-directory-parameters directory-settings retained-directory-settings directory-batch-metadata directory-structure directory-export directory-share directory-clipboard directory-creation retained-directory-creation sse-request sse-response websocket tcp-workspace tcp-method protocol-tools protocol-managers global-sse".split()
ROOT = Path("dist/native-desktop-evidence")


def exercise(pair):
    index, name = pair
    evidence = ROOT / name
    evidence.mkdir(parents=True, exist_ok=True)
    runtime = evidence / "runtime"
    runtime.mkdir(mode=0o700, exist_ok=True)
    args = [] if name == "clean" else ["--" + name, "--reduced-motion"]
    command = ["xvfb-run", "-n", str(100 + index), "-s", "-screen 0 1440x1100x24",
               "dbus-run-session", "--", "/usr/bin/python3", "tests/desktop-nsh-journey.py",
               "--package-root", "dist/LocalAPI", "--evidence", str(evidence), *args]
    log = evidence / "journey.log"
    with log.open("w") as output:
        code = subprocess.call(command, stdout=output, stderr=subprocess.STDOUT,
                               env=dict(os.environ, XDG_RUNTIME_DIR=str(runtime.resolve())))
    message = log.read_text(errors="replace")
    if code:
        reason = "control wait" if "Timed out waiting for" in message else "assertion" if "AssertionError" in message else "runtime"
        print(f"::error::Failed Linux desktop journey: {name} ({reason})", flush=True)
    print(f"::group::{name}\n{message}\n::endgroup::", flush=True)
    return name if code else None


if __name__ == "__main__":
    if len(set(JOURNEYS)) != len(JOURNEYS):
        sys.exit("Duplicate desktop scenario")
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        failed = list(filter(None, pool.map(exercise, enumerate(JOURNEYS))))
    if failed:
        sys.exit("Failed journeys: " + " ".join(failed))
