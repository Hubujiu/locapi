# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "codehygiene @ git+https://github.com/brianbell-x/codehygiene.git@d56e737afef4f2362c45794e073599de86492a9b",
#   "numpy==2.5.5",
# ]
# ///
"""Report codehygiene findings in first-party production and build sources."""
from pathlib import Path
import subprocess

from codehygiene import lint


def main():
    files = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard",
         "--", "src", "public", "desktop", "native", "scripts"]
    ).decode().split("\0")
    inspected = findings = 0
    extensions = {".js", ".mjs", ".cjs", ".tsx", ".ts", ".rs", ".py", ".sh", ".ps1"}
    for filename in sorted(set(files)):
        path = Path(filename)
        if (path.suffix not in extensions or "vendor" in path.parts or
                "node_modules" in path.parts or not path.is_file()):
            continue
        inspected += 1
        issues = lint(path.read_text(encoding="utf-8-sig"))
        for issue in issues:
            print(f"{filename}:{issue.line}  {issue.kind}  {issue.probability:.2f}")
        findings += len(issues)
    print(f"{inspected} files, {findings} readability findings")


if __name__ == "__main__":
    main()
