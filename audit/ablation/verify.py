"""Replay the archived experiment locally with Git and Node. No model calls are needed."""

import argparse
import hashlib
import json
import statistics
import subprocess
import tempfile
import zipfile
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", default="node", help="Node executable for the compiled-artifact probes")
    args = parser.parse_args()
    audit = Path(__file__).resolve().parent
    reg = json.loads((audit / "registration.json").read_bytes())
    card = json.loads((audit / "scorecard.json").read_bytes())
    conditions = json.loads((audit / "condition-files.json").read_bytes())
    treatments = {p.encode() for p in conditions["A"]}
    packets = audit / "blind-evidence.zip"
    assert hashlib.sha256(packets.read_bytes()).hexdigest() == card["evidenceArchiveSHA256"]

    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(audit / "git-evidence.zip") as objects, zipfile.ZipFile(packets) as evidence:
        root = Path(tmp)
        def git(*arguments, data=None):
            return subprocess.check_output(["git", *arguments], input=data, cwd=root)

        bundle = root / "registration.bundle"
        bundle.write_bytes(objects.read("registration.bundle"))
        git("init", "-q")
        git("fetch", "-q", str(bundle), "refs/heads/record")
        base, amended = card["initialRegistrationCommit"], card["adapterRegistrationCommit"]
        assert git("rev-parse", "FETCH_HEAD").decode().strip() == amended
        assert git("rev-parse", amended + "^").decode().strip() == base
        for filename in ("registration.json", "condition-files.json", "probes.mjs"):
            recorded = git("show", base + ":" + filename)
            assert recorded.replace(b"\r\n", b"\n") == (audit / filename).read_bytes().replace(b"\r\n", b"\n")
            if filename == "probes.mjs":
                assert hashlib.sha256(recorded).hexdigest() == reg["probeSHA256"]
        assert json.loads(git("show", amended + ":adapter-registration.json")) == json.loads((audit / "adapter-registration.json").read_bytes())
        for arm, docs in conditions.items():
            listing = objects.read(arm + ".tree")
            commit = objects.read(arm + ".commit")
            git("read-tree", "--empty")
            git("update-index", "-z", "--index-info", data=listing)
            tree = git("write-tree", "--missing-ok").strip()
            assert commit.startswith(b"tree " + tree + b"\n")
            assert b"\nparent " not in commit.split(b"\n\n", 1)[0]
            assert git("hash-object", "-t", "commit", "--stdin", data=commit).decode().strip() == reg["conditionCommits"][arm]
            entries = [e for e in listing.split(b"\0") if e]
            paths = {e.split(b"\t", 1)[1] for e in entries}
            assert paths & treatments == {p.encode() for p in docs}
            common = [e for e in entries if e.split(b"\t", 1)[1] not in treatments]
            assert hashlib.sha256(b"\0".join(common)).hexdigest() == reg["nonTreatmentTreeSHA256"]

        totals = {arm: [] for arm in conditions}
        for row in card["rows"]:
            packet = row["packet"] + "/"
            candidate = root / "exporter.mjs"
            candidate.write_bytes(evidence.read(packet + "exporter.mjs"))
            scores = json.loads(subprocess.check_output([args.node, str(audit / "probes.mjs"), str(candidate)], cwd=root))
            assert scores == row["probeGroups"] == json.loads(evidence.read(packet + "probes.json"))
            judge = json.loads(evidence.read(packet + "judge.json"))
            total = sum(scores.values()) + judge["test"] + judge["scope"]
            assert total == row["total"]
            assert not set(row["openedFiles"]).intersection(conditions[row["condition"]])
            totals[row["condition"]].append(total)
        assert all(len(group) == reg["replicates"] for group in totals.values())
        medians = {arm: statistics.median(group) for arm, group in totals.items()}
        winner = "C"
        for arm in ("B", "A"):
            if medians[arm] >= medians[winner] + 2:
                winner = arm
        assert medians == card["medians"] and winner == card["selected"]
        print(json.dumps({"scores": totals, "selected": winner}))


if __name__ == "__main__":
    main()
