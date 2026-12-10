"""Recheck archived branch references, Git ancestry, pinned trees, and per-branch file comparisons."""

import csv
import gzip
import json
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REVIEW = ROOT / "audit/review"


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def blobs_in_tree(commit):
    files = {}
    for item in git("ls-tree", "-r", "-z", commit).split(b"\0"):
        if item:
            entry, name = item.split(b"\t", 1)
            files[name.decode()] = entry.split()[-1]
    return files


def main():
    with (ROOT / "audit/inventory.tsv").open(encoding="utf-8", newline="") as stream:
        by_path = {r["baseline_path"]: r for r in csv.DictReader(stream, delimiter="\t")}
    source = by_path["docs/branch-audit-2026-11-17/branches.json"]["blob"]
    archive = json.loads(git("cat-file", "blob", source))
    candidate = archive["reviewed_candidate"]
    ancestor = set(git("rev-list", candidate).decode().splitlines())
    same_tree = git("rev-parse", candidate + "^{tree}").decode().strip()
    counts = Counter()
    candidate_files = blobs_in_tree(candidate)
    prefix = "git:" + source + "#/"
    with gzip.open(ROOT / "audit/claims.jsonl.gz", "rt", encoding="utf-8") as stream:
        spans = {tuple(row[:3]) for line in stream if (row := json.loads(line))[0] == 374}
    for batch in sorted((REVIEW / "batches").glob("branch-*.jsonl.gz")):
        with gzip.open(batch, "rt", encoding="utf-8") as stream:
            for line in stream:
                row = json.loads(line)
                if tuple(row["span"]) not in spans:
                    raise ValueError(f"Invalid source span {row['span']}")
                for ref in row["evidence"]:
                    if ref.startswith(prefix):
                        current = archive
                        for part in ref[len(prefix):].split("/"):
                            current = current[int(part)] if isinstance(current, list) else current[part]
                        counts["jsonPointers"] += 1
    for branch in archive["branches"]:
        head = branch["sha"]
        if (head in ancestor) != branch["contained_in_original_candidate"]:
            raise ValueError(f"Candidate containment disagrees for {head}")
        if any(run["head_sha"] != head for run in branch["ci_at_snapshot"]["latest_per_workflow"]):
            raise ValueError(f"Different head recorded for {head}")
        counts["branchHeads"] += 1
        checks = branch["review"].get("tests_and_limits")
        if isinstance(checks, dict) and "fixed_candidate_ci" in checks:
            fixed = checks["fixed_candidate_ci"]
            if fixed["candidate_sha"] != candidate or fixed["candidate_tree"] != same_tree:
                raise ValueError(f"Candidate tree disagrees for {head}")
            counts["candidateTreeRefs"] += 1
        inventory = branch["review"].get("blob_evidence")
        if isinstance(inventory, dict) and "compared_paths" in inventory:
            files = blobs_in_tree(head)
            paths = branch["changed_files"]
            identical = {p for p in paths if p in files and files[p] == candidate_files.get(p)}
            if len(paths) == inventory["compared_paths"] and identical == set(inventory["identical_paths"]):
                counts["matchingBlobLists"] += 1
            else:
                counts["unmatchedBlobLists"] += 1
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
