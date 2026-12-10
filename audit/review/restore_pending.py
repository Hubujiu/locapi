"""Restore original source documents that still have unresolved claims, without overwriting edits."""

import argparse
import csv
import subprocess
from pathlib import Path

AUDIT = Path(__file__).resolve().parents[1]
ROOT = AUDIT.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ids", nargs="*", type=int, help="specific inventory file IDs (default: all)")
    args = parser.parse_args()
    selected = set(args.ids)
    created = []
    with (AUDIT / "inventory.tsv").open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            if selected and int(row["id"]) not in selected:
                continue
            if not (int(row["review_open"]) or int(row["review_blocked"])):
                continue
            if row["role"] != "repository guidance" or not row["disposition"].startswith(("retired", "provisional")):
                continue
            path = ROOT / row["baseline_path"]
            if path.exists():
                continue
            source = subprocess.check_output(["git", "cat-file", "blob", row["blob"]], cwd=ROOT)
            if len(source) != int(row["git_bytes"]):
                raise ValueError(f"Source size mismatch for {path}")
            checkout_bytes = subprocess.check_output(
                ["git", "cat-file", "--filters", f"--path={row['baseline_path']}", row["blob"]], cwd=ROOT,
            )
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as target:
                target.write(checkout_bytes)
            created.append(row["baseline_path"])
    print(f"Restored {len(created)} original documents with unresolved claims")
    for path in created:
        print(path)


if __name__ == "__main__":
    main()
