# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "codehygiene @ git+https://github.com/brianbell-x/codehygiene.git@d56e737afef4f2362c45794e073599de86492a9b",
#   "numpy==2.5.5",
# ]
# ///
"""Report codehygiene findings for first-party sources, optionally scoped to paths."""
from pathlib import Path
import subprocess
import sys

from codehygiene import lint


def main():
    paths = sys.argv[1:] or ["src", "public", "desktop", "native", "scripts"]
    names = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", *paths]
    ).decode().split("\0")
    extensions = {".js", ".mjs", ".cjs", ".tsx", ".ts", ".rs", ".py", ".sh", ".ps1"}
    ignored = {"vendor", "node_modules", ".nsh", "target"}
    inspected = findings = 0
    for filename in sorted(set(names)):
        path = Path(filename)
        if path.suffix not in extensions or ignored.intersection(path.parts) or not path.is_file():
            continue
        inspected += 1
        issues = lint(path.read_text(encoding="utf-8-sig"))
        for issue in issues:
            print(f"{filename}:{issue.line}  {issue.kind}  {issue.probability:.2f}")
        findings += len(issues)
    print(f"{inspected} files, {findings} readability findings")


if __name__ == "__main__":
    main()
