"""Refresh the original blocker checklist from the verified audit export."""

import argparse
import csv
import gzip
import json
from collections import Counter
from pathlib import Path

AUDIT = Path(__file__).resolve().parents[1]
SCOPES = {"current", "historical", "optional-candidate", "product-decision"}
COLUMNS = (
    "path", "line", "span", "blob", "original", "missingEvidence", "evidence",
    "logs", "scope", "requiredInput", "followupBatch", "dependencies", "executionState",
)


def records(primary, supplemental):
    seen = set()
    for origin, stream in (("inventory", primary), ("supplemental", supplemental)):
        for line in stream:
            record = json.loads(line)
            key = tuple(record["span"])
            if key in seen:
                raise ValueError(f"Duplicate review {key}")
            seen.add(key)
            if origin == "supplemental":
                fields = ("status", "reason", "evidence", "logs", "followup", "omitOriginal")
                record["review"] = {field: record.pop(field) for field in fields if field in record}
                record["claim"] = record.pop("text")
            record["index"] = origin
            yield record


def rows(source):
    for record in source:
        key = record["span"]
        review = record["review"]
        if review["status"] != "blocked":
            continue
        followup = review.get("followup", {})
        if followup and (
            followup.get("scope") not in SCOPES
            or not isinstance(followup.get("requiredInput"), str)
            or not followup["requiredInput"].strip()
            or not isinstance(followup.get("batch"), str)
            or not followup["batch"].strip()
        ):
            raise ValueError(f"Incomplete follow-up for {key}")
        yield {
            "path": record["path"],
            "line": record["line"],
            "span": ":".join(map(str, key)),
            "blob": record["blob"],
            "original": record["claim"],
            "missingEvidence": review["reason"],
            "evidence": json.dumps(review["evidence"], ensure_ascii=False),
            "logs": json.dumps(review["logs"], ensure_ascii=False),
            "scope": followup.get("scope", ""),
            "requiredInput": followup.get("requiredInput", ""),
            "followupBatch": followup.get("batch", ""),
            "dependencies": ",".join(followup.get("dependencies", [])),
            "executionState": followup.get("executionState", ""),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("primary", type=Path, help="JSONL from audit/claims.py --export")
    parser.add_argument("output", type=Path, help="Existing blocked-claims.tsv")
    parser.add_argument("--combined", type=Path, help="Write combined original text and reviews to JSONL.gz")
    parser.add_argument("--require-followup", action="store_true",
                        help="Fail if any blocker still needs a follow-up decision")
    args = parser.parse_args()
    with (args.primary.open(encoding="utf-8") as primary,
          gzip.open(AUDIT / "review/supplemental.jsonl.gz", "rt", encoding="utf-8") as supplemental):
        source = list(records(primary, supplemental))
    blocked = list(rows(source))
    progress = json.loads((AUDIT / "review/progress.json").read_text("utf-8"))
    supplement_stats = progress["sourceGapsOutsideOriginalSpans"]
    origins = Counter(row["index"] for row in source)
    if origins != {"inventory": progress["sourceSpans"], "supplemental": supplement_stats["total"]}:
        raise ValueError("Verified export and source counts disagree")
    if len(blocked) != progress["blocked"] + supplement_stats["byStatus"].get("blocked", 0):
        raise ValueError("Verified export and blocker counts disagree")
    scopes = Counter(row["scope"] or "pending" for row in blocked)
    if args.require_followup and scopes.get("pending"):
        raise ValueError(f"Missing follow-up for {scopes['pending']} blockers")
    temporary = args.output.with_suffix(".tsv.tmp")
    with temporary.open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=COLUMNS, delimiter="\t", lineterminator="\n")
        writer.writeheader()
        writer.writerows(blocked)
    temporary.replace(args.output)
    if args.combined:
        compressed = args.combined.with_suffix(".gz.tmp")
        with compressed.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as output:
            for record in source:
                line = json.dumps(record, ensure_ascii=False, separators=(",", ":"))
                output.write((line + "\n").encode("utf-8"))
        compressed.replace(args.combined)
    print(json.dumps({
        "blocked": len(blocked),
        "withRequiredInput": len(blocked) - scopes.get("pending", 0),
        "scopes": dict(sorted(scopes.items())),
    }))


if __name__ == "__main__":
    main()
