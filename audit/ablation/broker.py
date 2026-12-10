"""Read-only model workspace adapter. Every name lookup and content delivery is logged."""
import concurrent.futures
import json
import os
import re
import subprocess as sp
import sys
from pathlib import Path, PurePosixPath

from register import JUDGE, TASK, dump, git
from lab import CLI, KEY, LAB, packet

PROTOCOL = """A local operator supplies your isolated repository through messages. Do not call any tools. The operator can list any filenames, return named files, and materialize your final edits. Return one JSON object and nothing else. Request reads as {"read":["relative/path",...]} or additional filenames as {"find":"case-insensitive substring"}. For a final result return {"edits":[{"path":"src/...", "old":"exact unique source string", "new":"replacement"}, {"path":"tests/name.test.mjs","create":"full text"}]}. Multiple replacements in a file are applied in order. Use the existing source code and add a standalone built-in Node test. Available filenames matching OpenAPI are supplied below. Other files are accessible using find. No outside sources or task notes. The operator will test your submission."""

def safe_path(root, name):
    rel = PurePosixPath(name)
    if not name or rel.is_absolute() or ".." in rel.parts or ".git" in rel.parts or "\\" in name or ":" in name:
        raise ValueError("Invalid relative path")
    resolved = (root / rel).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError("Outside checkout")
    return resolved

def invoke(ident, step, stage, msg, thread=None, model="gpt-6.2-sol"):
    cwd = LAB / ("model-" + ident)
    cwd.mkdir(exist_ok=True)
    prefix = str(LAB / (stage + "-" + ident + "-" + str(step)))
    home = (LAB / "model-home.path").read_text().strip()
    args = [*CLI, "exec", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
            "--disable", "shell_tool", "--disable", "apps", "--disable", "plugins", "--disable", "hooks",
            "--disable", "skill_search", "--disable", "multi_agent", "--disable", "multi_agent_v2",
            "--disable", "memories", "--enable", "skip_host_skill_discovery", "-c", "project_doc_max_bytes=0",
            "-c", 'model_reasoning_effort="low"', "-s", "read-only", "-C", str(cwd), "-m", model,
            "--color", "never", "--json", "-o", prefix + ".answer"]
    if thread is not None:
        args += ["resume", thread]
    args.append("-")
    Path(prefix + ".input").write_bytes(msg.encode())
    env = {**os.environ, "CODEX_HOME": home, "RUST_LOG": "error"}
    with open(prefix + ".jsonl", "wb") as stdout, open(prefix + ".stderr", "wb") as stderr:
        p = sp.run(args, input=msg.encode(), cwd=cwd, env=env, stdout=stdout, stderr=stderr, timeout=420)
    if p.returncode:
        raise RuntimeError(prefix + " transport failure")
    events = [json.loads(v) for v in Path(prefix + ".jsonl").read_text(encoding="utf-8").splitlines() if v.startswith("{")]
    sid = next((e["thread_id"] for e in events if e["type"]=="thread.started"), thread)
    assert sid and (thread is None or thread == sid)
    answer = Path(prefix + ".answer").read_text(encoding="utf-8").strip()
    if answer.startswith("```"):
        answer = re.sub(r"^```(?:json)?\s*|\s*```$", "", answer).strip()
    return sid, answer

def solve(ident):
    root = LAB / ("worker-" + ident)
    assert not git(root, "status", "--porcelain")
    names = git(root, "ls-files", "-z").decode().strip("\0").split("\0")
    listing = [s for s in names if "openapi" in s.lower()]
    transcript = [{"listed": listing}]
    msg = TASK + "\n\n" + PROTOCOL + "\n" + "\n".join(listing)
    sid = None
    for step in range(1, 12):
        sid, answer = invoke(ident, step, "solver", msg, sid)
        print("solver", ident, step, flush=True)
        try:
            out = json.loads(answer)
            if "find" in out:
                listing = [s for s in names if out["find"].lower() in s.lower()]
                transcript.append({"listed": listing})
                msg = "Names only:\n" + "\n".join(listing)
            elif "read" in out:
                rows = {}
                for name in out["read"]:
                    path = safe_path(root, name)
                    if name not in names:
                        rows[name] = "[file unavailable]"
                    else:
                        rows[name] = path.read_text(encoding="utf-8")[:48000]
                transcript.append({"requested":out["read"], "opened":[n for n in out["read"] if n in names]})
                msg = "Requested contents (max 48,000 characters per file):\n" + json.dumps(rows, ensure_ascii=False)
            elif "edits" in out:
                pending = {}
                for edit in out["edits"]:
                    path = safe_path(root, edit["path"])
                    if "create" in edit:
                        if path.exists() or path in pending:
                            raise ValueError("file already exists: " + edit["path"])
                        pending[path] = edit["create"]
                    else:
                        content = pending[path] if path in pending else path.read_text(encoding="utf-8")
                        if not edit["old"] or content.count(edit["old"]) != 1:
                            raise ValueError("old text is not unique/exact in " + edit["path"])
                        pending[path] = content.replace(edit["old"], edit["new"], 1)
                for path, content in pending.items():
                    path.parent.mkdir(exist_ok=True, parents=True)
                    path.write_bytes(content.encode())
                transcript.append({"submitted": sorted(str(p.relative_to(root)).replace("\\","/") for p in pending)})
                break
            else:
                raise ValueError("expected read, find or edits")
        except (ValueError, KeyError, FileNotFoundError) as e:
            msg = "Operator error: " + str(e) + ". Return a corrected JSON response."
            transcript.append({"error":msg})
    dump(LAB / ("access-" + ident + ".json"), {"session":sid,"events":transcript})

def grade(ident):
    blind = packet(ident)
    path = LAB / "packets" / blind
    diff = (path / "changes.diff").read_text(encoding="utf-8")
    bundle = path / "exporter.mjs"
    built = bundle.read_text(encoding="utf-8") if bundle.exists() else "(build failed)"
    msg = JUDGE + "\n\n<PATCH>\n" + diff + "\n</PATCH>\n<ARTIFACT>\n" + built + "\n</ARTIFACT>"
    for attempt in range(1, 4):
        sid, answer = invoke(blind, attempt, "blind", msg, model="gpt-6.2-astra")
        try:
            result = json.loads(answer)
            assert result["test"] in (0, 1) and result["scope"] in (0, 1) and isinstance(result["reason"], str)
        except (AssertionError, KeyError, ValueError):
            continue
        dump(LAB / ("judged-" + blind + ".json"), {"session":sid, **result})
        print("judged", blind, flush=True)
        return
    raise RuntimeError("Invalid judge responses")

if __name__ == "__main__":
    fn = grade if sys.argv[2:3] == ["judges"] else solve
    selected = sys.argv[3:] if fn == grade else sys.argv[2:]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fn, selected or list(KEY)))
