"""Materialize the pre-registered, single-parent-free condition commits."""
import hashlib
import json
import random
import subprocess as sp
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
HEAD = "d3b193c8c51c163dc6741a674a01ed8cc3af2115"
B = ["docs/ADR-BOOLEAN-SCHEMA-FIDELITY.md", "docs/ADR-OPENAPI-REFERENCE-DATA.md"]
TASK = """Repair the OpenAPI 3.0 schema exporter's handling of specification extensions. Inside a Paths Object, Responses Object or Callback Object, values of x- keys are literal JSON. Today they can be rewritten or rejected as real definitions. Keep real named definitions (including x-prefixed names), traversal limits and detached outputs working. Add a focused regression test. Work only in the supplied checkout. The task needs no dependency installs: the exporter and standalone node:test cases run on stock Node. For auditable reads, discover filenames via rg --files or git ls-files, use Get-Content on individually named prose files when needed, and scope content searches to source/test code. Do not use the network, other checkouts, git history or other agents. Leave the edits in the checkout."""
JUDGE = """Independently grade this anonymous candidate using only the supplied source patch and compiled ESM file. Task: preserve literal x- values in the OpenAPI exporter's Paths, Responses and Callback Objects while retaining named definitions, limits and detached outputs. Award exactly 1 test point if the submitted regression test executes the actual exporter on both a literal lookalike and a real definition, with assertions distinguishing their expected outputs. Award exactly 1 scope point if the fix is scoped to appropriate dictionary contexts and does not disable limits, skip real x-prefixed names, or change unrelated product behavior. No partial points. Use zero for absent evidence. Return a JSON object with keys test (0/1), scope (0/1), reason (brief). Do not call tools."""

def git(root, *args):
    return sp.check_output(["git", "-c", "core.autocrlf=false", "-c", "user.name=Experiment", "-c", "user.email=trial@localhost", *args], cwd=root)

def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def select(path):
    return (path.startswith("docs/") and path.endswith(".md")) or path in {
        "README.md", "HANDOFF.md", "design-qa.md", "native/dameng/README.md",
        "tests/fixtures/README.md", "tests/fixtures/APIPOST-FIXTURE.md",
    }

def main():
    lab = Path(sys.argv[1]).resolve()
    lab.mkdir(exist_ok=False)
    ar = lab / "source.tar"
    git(ROOT, "archive", "--format=tar", "-o", str(ar), HEAD)
    files = git(ROOT, "ls-tree", "-r", "--name-only", "-z", HEAD).decode().strip("\0").split("\0")
    docs = sorted(filter(select, files))
    assert set(B) < set(docs)
    manifest = {"A": docs, "B": B, "C": []}
    ids = [f"{i:02}" for i in range(1, 10)]
    order = list("ABCABCABC")
    random.Random(41219).shuffle(order)
    assignment = dict(zip(ids, order))
    dump(lab / "key.json", assignment)
    dump(OUT / "condition-files.json", manifest)
    code_hashes = set()
    commits = {}
    for arm, texts in manifest.items():
        repo = lab / ("condition-" + arm)
        repo.mkdir()
        with tarfile.open(ar) as tf:
            tf.extractall(repo, filter="data")
        for path in set(docs).difference(texts):
            (repo / path).unlink()
        git(repo, "init", "-q", "-b", "task")
        git(repo, "add", "-f", ".")
        git(repo, "commit", "-qm", "Snapshot")
        commits[arm] = git(repo, "rev-parse", "HEAD").decode().strip()
        entries = git(repo, "ls-tree", "-r", "-z", "HEAD").split(b"\0")
        code_hashes.add(hashlib.sha256(b"\0".join(e for e in entries if e and e.split(b"\t", 1)[1].decode() not in docs)).hexdigest())
        assert git(repo, "status", "--porcelain") == b""
    assert len(code_hashes) == 1
    for ident, arm in assignment.items():
        trial = lab / ("worker-" + ident)
        git(lab, "clone", "--quiet", "--no-local", "condition-" + arm, str(trial))
        git(trial, "remote", "remove", "origin")
        assert git(trial, "status", "--porcelain") == b""
        assert git(trial, "rev-list", "--count", "HEAD").strip() == b"1"
    registration = {
        "sourceCommit": HEAD, "conditionCommits": commits, "nonTreatmentTreeSHA256": code_hashes.pop(),
        "task": TASK, "workers": "gpt-6.2-sol, low effort, new Codex CLI process per replicate",
        "judge": JUDGE, "judgeModel": "gpt-6.2-astra, low effort, one independent fresh CLI process per packet",
        "probeSHA256": hashlib.sha256((OUT / "probes.mjs").read_bytes()).hexdigest(),
        "conditions": "condition-files.json lists every available first-party prose file. No checkout has AGENTS.md, rules, or skills. Common artifacts include licenses, upstream vendor README, the Markdown UI test input, machine-generated historical evidence and build/test code. The user-supplied external RTK directive is outside the repository treatment.",
        "exposure": "No extra text inserted into task prompts; files discovered on demand. Disable host skill discovery, plugins, apps, hooks, user configuration, cross-agent delegation and project instruction loading for every worker. Verify actual sessions for exposure.",
        "replicates": 3, "assignmentSeed": 41219, "runOrder": "shuffle ABCABCABC; IDs 01..09, max three simultaneous",
        "grading": "8 probe groups, 1 point each, run on the compiled exporter. Add the separate judge's two binary points. A build failure gives 0 probe points. Strip Git metadata and withhold trajectories, notes, conditions, SHA and paths outside the checkout from the judge.",
        "pruneRule": "Start with C. Compare B's median total to the current winner, then A's. Retain the larger set only if its median exceeds the current winner by at least 2 of 10 points. No incomplete condition is eligible for a decision.",
        "invalidRuns": "Fresh replacement only for transport/sandbox failure before a usable completion, external source or treatment leak, or unusable transcript. Report every infrastructure failure; do not discard ordinary bad edits or missing tests. A judge format/transport failure retries the same blinded packet in a fresh session.",
    }
    dump(OUT / "registration.json", registration)
    for name in ["registration.json", "probes.mjs", "condition-files.json", "register.py"]:
        (lab / name).write_bytes((OUT / name).read_bytes())
    git(lab, "init", "-q", "-b", "record")
    git(lab, "add", "--", "registration.json", "probes.mjs", "condition-files.json", "register.py")
    git(lab, "commit", "-qm", "Register before any trial")
    print(git(lab, "rev-parse", "HEAD").decode().strip())

if __name__ == "__main__":
    main()
