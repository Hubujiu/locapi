"""Shared experiment paths, pinned probes and anonymous build packets."""
import hashlib
import json
import shutil
import subprocess as sp
import sys
from pathlib import Path

from register import ROOT, git

LAB = Path(sys.argv[1]).resolve()
REG = json.loads((LAB / "registration.json").read_text(encoding="utf-8"))
KEY = json.loads((LAB / "key.json").read_text(encoding="utf-8"))
assert hashlib.sha256((LAB / "probes.mjs").read_bytes()).hexdigest() == REG["probeSHA256"]
CLI = ["node", str(Path(shutil.which("codex.cmd")).parent / "node_modules/@openai/codex/bin/codex.js")]

def packet(ident):
    cwd = LAB / ("worker-" + ident)
    blind = hashlib.sha256(("pending-context-study:" + ident).encode()).hexdigest()[:9]
    git(cwd, "add", "-A")
    raw = git(cwd, "diff", "--cached", "--no-color", "--no-ext-diff", "--", ".").decode()
    diff = "\n".join(line for line in raw.splitlines() if not line.startswith("index ")) + "\n"
    assert "condition-" not in diff and str(LAB) not in diff
    path = LAB / "packets" / blind
    path.mkdir(parents=True, exist_ok=True)
    (path / "changes.diff").write_text(diff, encoding="utf-8")
    bundle = path / "exporter.mjs"
    exe = ROOT / "node_modules/esbuild/bin/esbuild"
    result = sp.run(["node", str(exe), "src/openapi-schema-export.mjs", "--bundle", "--platform=node",
                     "--format=esm", "--log-level=error", "--outfile=" + str(bundle)], cwd=cwd, capture_output=True)
    if result.returncode:
        (LAB / ("build-" + ident + ".stderr")).write_bytes(result.stderr)
    else:
        scores = sp.check_output(["node", str(LAB / "probes.mjs"), str(bundle)], cwd=cwd)
        (LAB / ("probes-" + ident + ".json")).write_bytes(scores)
    return blind
