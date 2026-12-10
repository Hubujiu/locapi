"""List source lines with meaningful text between the originally indexed spans."""

import csv
import gzip
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

AUDIT = Path(__file__).resolve().parents[1]


def source_gaps():
    with (AUDIT / "inventory.tsv").open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream, delimiter="\t"))
    by_id = defaultdict(list)
    with gzip.open(AUDIT / "claims.jsonl.gz", "rt", encoding="utf-8") as stream:
        for line in stream:
            index, start, end, *_ = json.loads(line)
            by_id[index].append((start, end))
    originals = subprocess.check_output(
        ["git", "cat-file", "--batch"], cwd=AUDIT.parent,
        input="".join(rows[i]["blob"] + "\n" for i in by_id).encode("ascii"),
    )
    offset = 0
    for i, spans in by_id.items():
        line_end = originals.index(b"\n", offset)
        length = int(originals[offset:line_end].split()[-1])
        start = line_end + 1
        text = originals[start:start + length].decode().replace("\r\n", "\n")
        offset = start + length + 1
        last = 0
        for lo, hi in [*spans, (len(text), len(text))]:
            for match in re.finditer(r"[^\n]*[^\n\s][^\n]*", text[last:lo]):
                if re.search(r"\w", match[0]):
                    pos = last + match.start()
                    yield {"span": [i, pos, last + match.end()], "blob": rows[i]["blob"],
                           "path": rows[i]["baseline_path"], "line": text.count("\n", 0, pos) + 1,
                           "text": match[0].strip()}
            last = hi


def verify_supplemental(reviews=None, *, verify_reference=None, verify_git=None):
    exact = AUDIT / "review" / "supplemental.jsonl.gz"
    decisions = {}
    with gzip.open(AUDIT / "claims.jsonl.gz", "rt", encoding="utf-8") as stream:
        original_keys = {tuple(json.loads(line)[:3]) for line in stream}
    with gzip.open(exact, "rt", encoding="utf-8") as stream:
        for line in stream:
            review = json.loads(line)
            key = tuple(review["span"])
            status = review["status"]
            if key in decisions or status not in {"open", "checked", "duplicate", "historical", "restatement", "superseded", "judgment", "blocked"}:
                raise ValueError(f"Duplicate key or unknown status at {key}")
            if review.get("omitOriginal") and status in {"open", "blocked"}:
                raise ValueError(f"Unresolved supplemental row must retain original text at {key}")
            if status != "open" and (not review["reason"] or not review["evidence"]):
                raise ValueError(f"Missing justification at {key}")
            if status == "checked" and not review["logs"]:
                raise ValueError(f"Missing verification at {key}")
            for ref in review["evidence"]:
                if verify_reference is not None:
                    verify_reference(AUDIT.parent, ref)
                if ref.startswith("span:") and tuple(map(int, ref.split(":")[1:])) not in original_keys:
                    raise ValueError(f"Unknown body reference at {key}: {ref}")
                if ref.startswith("span:") and reviews is not None:
                    body = reviews.get(tuple(map(int, ref.split(":")[1:])), {})
                    if body.get("status") in {None, "blocked"}:
                        raise ValueError(f"Unresolved body reference at {key}: {ref}")
            for name in review["logs"]:
                log = AUDIT / "review/logs" / name
                if Path(name).name != name or not log.is_file():
                    raise ValueError(f"Unknown log at {key}: {name}")
                if status == "checked" and not log.stat().st_size:
                    raise ValueError(f"Empty validation log {name} for {key}")
            decisions[key] = review
    if verify_git is not None:
        verify_git(AUDIT.parent, decisions)
    counts = Counter()
    for row in source_gaps():
        k = tuple(row["span"])
        if k not in decisions:
            raise ValueError(f"No supplemental row for {k}")
        review = decisions.pop(k)
        expected_text = None if review.get("omitOriginal") else row["text"]
        if (review["text"] != expected_text
                or any(row[field] != review[field] for field in ("blob", "path", "line"))):
            raise ValueError(f"Source differs at {k}")
        counts[review["status"]] += 1
    if decisions:
        raise ValueError("Supplemental records outside source gaps")
    return counts


if __name__ == "__main__":
    print(json.dumps(verify_supplemental()))
