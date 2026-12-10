"""Display classified prose from the original Git blob without duplicating it in the checkout."""

import argparse
import csv
import gzip
import hashlib
import json
import re
import subprocess
from collections import Counter, defaultdict
from contextlib import nullcontext
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple
if __package__:
    from .review.source_gaps import verify_supplemental
else:
    from review.source_gaps import verify_supplemental


class Claim(NamedTuple):
    file_id: int
    start: int
    end: int
    category: str
    purpose: str
    basis: str
    evidence: str
    pending_text: str | None = None

    @property
    def pending(self):
        return self.category == "enforceable" and self.purpose == "guidance" and self.basis != "checked"


@lru_cache(maxsize=None)
def line_count(path):
    return len(path.read_bytes().splitlines())


@lru_cache(maxsize=32)
def evidence_json(path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8-sig") as stream:
        return json.load(stream)


def resolve_evidence_field(document, fragment):
    if fragment.startswith("/"):
        for token in fragment[1:].split("/"):
            token = token.replace("~1", "/").replace("~0", "~")
            if isinstance(document, list):
                if not re.fullmatch(r"0|[1-9]\d*", token):
                    raise KeyError(token)
                document = document[int(token)]
            else:
                document = document[token]
        return document
    while isinstance(document, dict):
        if fragment in document:
            return document[fragment]
        key, separator, fragment = fragment.partition(".")
        if not separator:
            break
        document = document[key]
    raise KeyError(fragment)


@lru_cache(maxsize=None)
def verify_local_reference(root, reference):
    pointer = re.fullmatch(r"(audit/review/logs/[\w.-]+\.json(?:\.gz)?)#(.+)", reference)
    if pointer:
        try:
            resolve_evidence_field(evidence_json(root / pointer[1]), pointer[2])
        except (IndexError, KeyError, TypeError, OSError) as error:
            raise ValueError(f"Invalid audit evidence field: {reference}") from error
        return
    location = re.fullmatch(
        r"((?:src|tests|desktop|scripts|native|audit|\.github)/[^#:,;\n]+"
        r"\.(?:[cm]?js|jsx|tsx?|rs|py|sh|json|ya?ml|toml))(?::(\d+)(?:-(\d+))?)?",
        reference,
    )
    if location:
        name, first, last = location.groups()
        path = (root / name).resolve()
        if (not path.is_relative_to(root) or not path.is_file()
                or (first and not 1 <= int(first) <= int(last or first) <= line_count(path))):
            raise ValueError(f"Invalid local source location: {reference}")


def read_reviews(audit, by_file, batches=None):
    spans = {(c.file_id, c.start, c.end) for group in by_file.values() for c in group}
    decisions = {}
    for batch in sorted((audit / "review" / "batches").glob("*.jsonl.gz")):
        keys = []
        with gzip.open(batch, "rt", encoding="utf-8") as stream:
            for line in stream:
                record = json.loads(line)
                key = tuple(record["span"])
                if key not in spans or key in decisions:
                    raise ValueError(f"Unknown or repeated span {key} in {batch}")
                if record["status"] not in {"checked", "restatement", "superseded", "historical", "judgment", "duplicate", "blocked"}:
                    raise ValueError(f"Unknown verdict for {key}")
                if record.get("omitOriginal") and record["status"] == "blocked":
                    raise ValueError(f"A blocked row must retain its original text: {key}")
                if not record.get("reason") or not record.get("evidence"):
                    raise ValueError(f"Missing reasons or references for {key}")
                for reference in record["evidence"]:
                    verify_local_reference(audit.parent, reference)
                if record["status"] == "checked" and not record.get("logs"):
                    raise ValueError(f"Missing validation log for {key}")
                for name in record.get("logs", []):
                    log = (audit / "review" / "logs" / name).resolve()
                    if log.parent != (audit / "review" / "logs").resolve() or not log.is_file():
                        raise ValueError(f"Missing validation log {name} for {key}")
                    if record["status"] == "checked" and not log.stat().st_size:
                        raise ValueError(f"Empty validation log {name} for {key}")
                decisions[key] = record
                keys.append(key)
        if batches is not None:
            batches[batch.name] = keys
    for key, row in decisions.items():
        for reference in row["evidence"]:
            if reference.startswith("span:"):
                target = tuple(map(int, reference.split(":")[1:]))
                if target == key or target not in decisions or decisions[target]["status"] == "blocked":
                    raise ValueError(f"Unresolved source-span reference {reference} at {key}")
    return decisions


def verify_git_references(root, reviews):
    """Resolve explicit Git object paths and line citations in one repository lookup."""
    locations = defaultdict(set)
    for row in reviews.values():
        for reference in row["evidence"]:
            match = re.fullmatch(r"git:([0-9a-f]{7,40}(?:\^\d*|~\d+)?):([^#:\s]+)"
                                 r"(?::(\d+)(?:-(\d+))?)?(?:#.*)?", reference)
            if match:
                rev, path, first, last = match.groups()
                if path.isdigit() and first is None:
                    locations[rev].add((int(path), int(path)))
                else:
                    locations[rev + ":" + path].add((int(first or 0), int(last or first or 0)))
    if not locations:
        return
    objects = subprocess.check_output(
        ["git", "cat-file", "--batch-check"], input=("\n".join(locations) + "\n").encode(), cwd=root,
    ).decode().splitlines()
    for location, meta in zip(locations, objects, strict=True):
        if meta.endswith(" missing") or meta.endswith(" ambiguous"):
            raise ValueError("Invalid Git evidence location: " + location)
        limits = locations[location] - {(0, 0)}
        if limits:
            oid, kind, _ = meta.split()
            if kind != "blob":
                raise ValueError("Expected Git blob for line citations: " + location)
            size = len(subprocess.check_output(["git", "cat-file", "blob", oid], cwd=root).splitlines())
            if any(not 1 <= first <= last <= size for first, last in limits):
                raise ValueError(f"Git evidence line outside {location} ({size} lines): {sorted(limits)}")


def write_table(target, fieldnames, rows):
    temporary = target.with_suffix(target.suffix + ".tmp")
    with temporary.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fieldnames, delimiter="\t", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    temporary.replace(target)


def write_batch_results(audit, batches, reviews, total):
    root = audit / "review"
    target = root / "batches.tsv"
    order = []
    if target.exists():
        with target.open(encoding="utf-8", newline="") as stream:
            order = [row["batch"] for row in csv.DictReader(stream, delimiter="\t") if row["batch"] in batches]
    order.extend(name for name in batches if name not in order)
    remaining = total
    rows = []
    logs = set()
    for name in order:
        keys = batches[name]
        blocked = sum(reviews[key]["status"] == "blocked" for key in keys)
        results = sorted({log for key in keys for log in reviews[key]["logs"]})
        remaining -= len(keys)
        logs.update(results)
        rows.append(dict(batch=name, source_files=len({key[0] for key in keys}), spans=len(keys),
                         final=len(keys)-blocked, blocked=blocked, open_after_in_table_order=remaining,
                         logs=" ".join(results)))
    write_table(target, ["batch", "source_files", "spans", "final", "blocked", "open_after_in_table_order", "logs"], rows)
    with gzip.open(root / "supplemental.jsonl.gz", "rt", encoding="utf-8") as stream:
        for line in stream:
            logs.update(json.loads(line)["logs"])
    logs.update(path.name for path in (root / "logs").iterdir()
                if path.is_file() and path.suffix not in {".tmp", ".partial"})
    rows = []
    for name in sorted(logs):
        raw = (root / "logs" / name).read_bytes()
        counts = {}
        if name.endswith((".tap", ".log", ".txt")):
            content = raw.decode("utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig", errors="replace")
            counts = Counter()
            for key, value in re.findall(r"^(?:#|ℹ) (tests|pass|fail|cancelled|skipped) (\d+)\s*$", content, re.M):
                counts[key] += int(value)
            for match in re.findall(r"(?m)^(?:✓|error) (\d+) tests?: (\d+) passed, (\d+) failed", content):
                for key, value in zip(("tests", "pass", "fail"), match):
                    counts[key] += int(value)
            for match in re.finditer(
                r"(?m)^Ran (\d+) tests? in [\d.]+s\s+^(OK|FAILED)(?: \(([^)]+)\))?\s*$", content
            ):
                total = int(match[1])
                details = {key: int(value) for key, value in re.findall(r"(\w+(?: \w+)?)=(\d+)", match[3] or "")}
                failed = sum(details.get(key, 0) for key in ("failures", "errors", "unexpected successes"))
                skipped = details.get("skipped", 0)
                counts.update({"tests": total, "pass": total-failed-skipped-details.get("expected failures", 0),
                               "fail": failed, "skipped": skipped})
        rows.append(dict(log=name, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest(), **counts))
    write_table(root / "verification.tsv", ["log", "bytes", "sha256", "tests", "pass", "fail", "cancelled", "skipped"], rows)


def verify(audit, inventory, by_file, reviews, export=None):
    """Verify archived bytes, span boundaries and classifications against the inventory."""
    verify_git_references(audit.parent, reviews)
    counts = Counter()
    total = 0
    registration = json.loads((audit / "ablation" / "registration.json").read_text("utf-8"))
    tree = subprocess.check_output(
        ["git", "ls-tree", "-r", "-z", registration["sourceCommit"]], cwd=audit.parent,
    )
    files = {}
    for entry in tree.split(b"\0"):
        if entry:
            attributes, path = entry.split(b"\t", 1)
            files[path.decode()] = attributes.split()[-1].decode("ascii")
    names = {row["baseline_path"] for row in inventory}
    required = {name for name in files if name.startswith(("docs/", ".cursor/", ".agents/", ".claude/"))
                or name.lower().endswith((".md", ".mdc", ".rst", ".adoc", ".txt", ".rules"))
                or Path(name).name in {"LICENSE", ".cursorrules", ".clinerules", ".windsurfrules"}}
    if len(names) != len(inventory) or required - names:
        raise ValueError(f"Missing or duplicate inventory paths: {sorted(required - names)}")
    blobs = subprocess.check_output(
        ["git", "cat-file", "--batch"], cwd=audit.parent,
        input="".join(row["blob"] + "\n" for row in inventory).encode("ascii"),
    )
    offset = 0
    for index, row in enumerate(inventory):
        if files.get(row["baseline_path"]) != row["blob"]:
            raise ValueError("Wrong source blob for " + row["baseline_path"])
        header_end = blobs.index(b"\n", offset)
        sha, kind, length = blobs[offset:header_end].decode("ascii").split()
        size = int(length)
        start = header_end + 1
        end = start + size
        if (sha, kind, size, index) != (row["blob"], "blob", int(row["git_bytes"]), int(row["id"])) or blobs[end:end + 1] != b"\n":
            raise ValueError("Git inventory mismatch for " + row["baseline_path"])
        offset = end + 1
        claims = by_file.get(index, [])
        source = blobs[start:end].decode("utf-8").replace("\r\n", "\n") if claims else ""
        previous = 0
        line = 1
        for claim in claims:
            if not (previous <= claim.start < claim.end <= len(source)) or not source[claim.start:claim.end].strip():
                raise ValueError(f"Invalid span in {row['baseline_path']} at {claim.start}")
            key = (claim.file_id, claim.start, claim.end)
            review = reviews.get(key, {"status": "open"})
            keep_text = not review.get("omitOriginal")
            if claim.pending_text != (source[claim.start:claim.end] if claim.pending and keep_text else None):
                raise ValueError(f"Pending contract disagrees with its source in {row['baseline_path']} at {claim.start}")
            if export is not None:
                line += source.count("\n", previous, claim.start)
                record = {"path": row["baseline_path"], "line": line,
                          "claim": source[claim.start:claim.end] if keep_text else None,
                          "category": claim.category, "purpose": claim.purpose, "evidenceType": claim.basis,
                          "evidence": claim.evidence, "pendingGuidance": claim.pending}
                record.update(span=list(key), blob=row["blob"], review=review)
                export.write(json.dumps(record, ensure_ascii=False) + "\n")
                line += source.count("\n", claim.start, claim.end)
            previous = claim.end
        categories = Counter(c.category for c in claims)
        if categories != Counter({k: int(row[k]) for k in ("descriptive", "enforceable", "judgment")}):
            raise ValueError("Classification counts disagree in " + row["baseline_path"])
        if "reviewed" in row and (int(row["reviewed"]), int(row["review_open"]), int(row["review_blocked"])) != file_counts(claims, reviews):
            raise ValueError("Review counts disagree in " + row["baseline_path"])
        counts.update(categories)
        total += len(claims)
    if offset != len(blobs) or set(by_file) - set(range(len(inventory))):
        raise ValueError("Unexpected unindexed data")
    done, opened, blocked = file_counts((c for group in by_file.values() for c in group), reviews)
    additional = verify_supplemental(reviews, verify_reference=verify_local_reference,
                                     verify_git=verify_git_references)
    print(json.dumps({"files": len(inventory), "spans": total, "initialCategories": counts,
                      "originalPendingGuidance": sum(c.pending for group in by_file.values() for c in group),
                      "reviewed": done, "open": opened, "blocked": blocked,
                      "supplemental": additional}))


def file_counts(claims, reviews):
    counts = Counter(reviews.get((c.file_id, c.start, c.end), {}).get("status", "open") for c in claims)
    return sum(counts.values()) - counts["open"] - counts["blocked"], counts["open"], counts["blocked"]


def progress(inventory, by_file, reviews):
    by_initial = defaultdict(Counter)
    statuses = Counter()
    pending_candidates = Counter()
    formerly_non_enforceable = Counter()
    blocked = []
    for index, claims in by_file.items():
        for c in claims:
            key = (index, c.start, c.end)
            review = reviews.get(key, {})
            status = review.get("status", "open")
            statuses[status] += 1
            by_initial[c.category][status] += 1
            if c.pending:
                pending_candidates[status] += 1
            if c.category != "enforceable" and status == "checked":
                formerly_non_enforceable[c.category] += 1
            if status == "blocked":
                blocked.append({"path": inventory[index]["baseline_path"], "blob": inventory[index]["blob"], **review})
    supplement_path = Path(__file__).parent / "review" / "supplemental.jsonl.gz"
    with gzip.open(supplement_path, "rt", encoding="utf-8") as stream:
        supplemental = [json.loads(line) for line in stream]
    supplement = Counter(row["status"] for row in supplemental)
    return {
        "sourceSpans": sum(statuses.values()),
        "final": sum(statuses.values()) - statuses["open"] - statuses["blocked"],
        "open": statuses["open"],
        "blocked": statuses["blocked"],
        "byReviewStatus": statuses,
        "byInitialClassification": by_initial,
        "initial5080Candidates": pending_candidates,
        "checkedOutsideInitialEnforceable": formerly_non_enforceable,
        "currentFileDispositions": Counter(r["disposition"] for r in inventory),
        "blockedClaims": blocked,
        "sourceGapsOutsideOriginalSpans": {
            "total": sum(supplement.values()), "byStatus": supplement,
            "blockedClaims": [row for row in supplemental if row["status"] == "blocked"],
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", nargs="?", help="baseline_path from inventory.tsv")
    parser.add_argument("--category", choices=["descriptive", "enforceable", "judgment"])
    parser.add_argument("--unchecked", action="store_true", help="show spans without independently checked evidence")
    parser.add_argument("--pending", action="store_true", help="list outstanding enforceable guidance by file, or show its text for a given path")
    parser.add_argument("--verify", action="store_true", help="validate the entire index against baseline Git blobs")
    parser.add_argument("--export", type=Path, help="write a verified JSONL report with the original text of every span")
    parser.add_argument("--open", action="store_true", help="show all unresolved spans regardless of their initial classification")
    parser.add_argument("--update-counts", action="store_true", help="refresh the per-file review counts in inventory.tsv")
    args = parser.parse_args()
    audit = Path(__file__).resolve().parent
    with (audit / "inventory.tsv").open(encoding="utf-8", newline="") as stream:
        inventory = list(csv.DictReader(stream, delimiter="\t"))
    by_file = defaultdict(list)
    with gzip.open(audit / "claims.jsonl.gz", "rt", encoding="utf-8") as stream:
        for line in stream:
            claim = Claim(*json.loads(line))
            by_file[claim.file_id].append(claim)
    batches = {}
    reviews = read_reviews(audit, by_file, batches)
    if args.update_counts:
        retired = {entry["file"] for entry in json.loads(
            (audit / "review" / "logs" / "retired-files.json").read_text("utf-8")
        )}
        for row in inventory:
            row["reviewed"], row["review_open"], row["review_blocked"] = file_counts(by_file[int(row["id"])], reviews)
            if int(row["id"]) in retired and not (audit.parent / row["baseline_path"]).exists():
                if row["review_open"] or row["review_blocked"]:
                    raise ValueError(f"Unresolved retired file {row['baseline_path']}")
                row["disposition"] = "retired (baseline blob retained in Git)"
            if (row["role"] == "repository guidance"
                    and row["disposition"].startswith(("retired", "provisional", "retained human",
                                                       "retained with"))):
                if not (audit.parent / row["baseline_path"]).is_file():
                    row["disposition"] = "retired (baseline blob retained in Git)"
                elif row["review_open"]:
                    row["disposition"] = "provisional source restored pending final disposition"
                elif row["review_blocked"]:
                    row["disposition"] = "retained with blocked evidence"
                else:
                    row["disposition"] = "retained human or historical reference"
        verify(audit, inventory, by_file, reviews)
        target = audit / "inventory.tsv"
        tmp = target.with_suffix(".tsv.tmp")
        with tmp.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=inventory[0], delimiter="\t", lineterminator="\n")
            writer.writeheader()
            writer.writerows(inventory)
        tmp.replace(target)
        report = audit / "review" / "progress.json"
        tmp = report.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(progress(inventory, by_file, reviews), ensure_ascii=False, indent=2) + "\n", "utf-8")
        tmp.replace(report)
        write_batch_results(audit, batches, reviews, sum(map(len, by_file.values())))
        return
    if args.verify or args.export:
        with (args.export.open("x", encoding="utf-8") if args.export else nullcontext()) as stream:
            return verify(audit, inventory, by_file, reviews, stream)
    def unresolved(claim):
        return reviews.get((claim.file_id, claim.start, claim.end), {}).get("status") in {None, "blocked"}
    if (args.pending or args.open) and not args.path:
        for row in inventory:
            count = sum(unresolved(claim) and (args.open or claim.pending) for claim in by_file[int(row["id"])])
            if count:
                print(f"{count}\t{row['baseline_path']}")
        return
    row = next((r for r in inventory if r["baseline_path"] == args.path), None)
    if row is None:
        parser.error("path absent from inventory")

    if args.pending:
        for claim in by_file[int(row["id"])]:
            if claim.pending and unresolved(claim):
                print(f"[{claim.start}:{claim.end}, {claim.basis}] {claim.evidence}")
                print(" ".join(claim.pending_text.split()))
        return
    source = subprocess.check_output(["git", "cat-file", "blob", row["blob"]], cwd=audit.parent)
    source = source.decode("utf-8").replace("\r\n", "\n")
    for claim in by_file[int(row["id"])]:
        if args.open and not unresolved(claim):
            continue
        if args.category and claim.category != args.category:
            continue
        if args.unchecked and claim.basis == "checked":
            continue
        line_number = 1 + source.count("\n", 0, claim.start)
        print(f"L{line_number} [{claim.category}, {claim.purpose}, {claim.basis}] {claim.evidence}")
        review = reviews.get((claim.file_id, claim.start, claim.end))
        if not review or not review.get("omitOriginal"):
            print(" ".join(source[claim.start:claim.end].split()))
        if review:
            print(json.dumps(review, ensure_ascii=False))


if __name__ == "__main__":
    main()
