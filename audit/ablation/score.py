"""Verify rollout exposure, rerun the built artifacts and export blind evidence."""
import hashlib
import json
import re
import shutil
import statistics
import subprocess as sp
import sys
import zipfile
from pathlib import Path

from register import OUT, dump
from lab import KEY, LAB

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(path.read_bytes())

def trace_info(session):
    home = Path((LAB / "model-home.path").read_text().strip())
    [rollout] = (home / "sessions").rglob("*" + session + ".jsonl")
    items = [json.loads(s) for s in rollout.read_text(encoding="utf-8").splitlines()]
    contexts = [i["payload"] for i in items if i["type"] == "turn_context"]
    responses = [i["payload"] for i in items if i["type"] == "response_item"]
    assert not any(r.get("type", "").endswith("tool_call") or r.get("type")=="function_call" for r in responses)
    messages = [r for r in responses if r.get("role") in ("user","developer")]
    developer = [line for r in messages if r["role"]=="developer" for part in r.get("content",[]) if (line:=part.get("text"))]
    skills = [d for d in developer if d.startswith("<skills_instructions>")]
    assert len(set(skills)) == 1 and all("RTK.md" not in d for d in developer)
    user = [[p.get("text","") for p in r["content"]] for r in messages if r["role"]=="user"]
    return {
        "model": contexts[0]["model"],
        "hostSkillDescriptions": re.findall(r"^- ([\w-]+): ", skills[0], re.M),
        "hostCatalogSHA256": digest(skills[0].encode()),
        "toolsUsed": [],
        "userMessages": ["".join(p) for p in user],
        "rolloutSHA256": digest(rollout.read_bytes()),
    }

def main():
    manifest = read(LAB / "condition-files.json")
    stats, never, failures = [], set(manifest["A"]), []
    register_commit = read(LAB / "adapter-registration.json")["registration"]
    posthoc = """import {pathToFileURL} from 'node:url'; const {normalizeOpenAPI30Schemas:c}=await import(pathToFileURL(process.argv[1]));try{c({paths:Object.fromEntries(Array.from({length:50000},(_,i)=>['x-'+i,{}]))});console.log('accepted')}catch(e){if(!/节点/.test(e.message))throw e;console.log('rejected')}"""
    archive = OUT / "blind-evidence.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as z:
        bundle = LAB / "registration.bundle"
        sp.run(["git","bundle","create",str(bundle),"record"],cwd=LAB,check=True)
        z.write(bundle, "registration.bundle")
        for arm in manifest:
            raw = sp.check_output(["git","cat-file","commit","HEAD"],cwd=LAB/("condition-"+arm))
            z.writestr("condition-commits/"+arm+".git-object",raw)
        for name in ["registration.json","condition-files.json","adapter-registration.json","probes.mjs"]:
            z.write(LAB/name, name)
        for ident, arm in KEY.items():
            blind = digest(("pending-context-study:" + ident).encode())[:9]
            builder = LAB / ("worker-" + ident)
            path = LAB / "packets" / blind
            access = read(LAB / ("access-" + ident + ".json"))
            judge = read(LAB / ("judged-" + blind + ".json"))
            exp = trace_info(access["session"])
            verifier = trace_info(judge["session"])
            inputs = sorted(LAB.glob("solver-" + ident + "-*.input"))
            for ip in inputs:
                msg = ip.read_text(encoding="utf-8").strip()
                assert any(msg == p.strip() for p in exp["userMessages"])
            remaining = [p for p in exp.pop("userMessages") if not p.startswith("<environment_context>") and not any(p.strip()==q.read_text(encoding="utf-8").strip() for q in inputs)]
            assert not remaining, [v[:60] for v in remaining]
            [judge_input] = LAB.glob("blind-" + blind + "-*.input")
            jm = verifier.pop("userMessages")
            assert all(p.startswith("<environment_context>") or p.strip()==judge_input.read_text(encoding="utf-8").strip() for p in jm)
            assert exp["model"]=="gpt-6.2-sol" and verifier["model"]=="gpt-6.2-astra"
            assert not re.search(r"^index [0-9a-f]+\.\.[0-9a-f]+|condition-[ABC]|worker-\d{2}|[0-9a-f]{40}", judge_input.read_text(encoding="utf-8"), re.M)
            opened = sorted({s for e in access["events"] for s in e.get("opened",[])})
            docs = sorted(set(opened).intersection(manifest["A"]))
            never.difference_update(docs)
            score = read(LAB / ("probes-" + ident + ".json"))
            repeated = json.loads(sp.check_output(["node",str(LAB/"probes.mjs"),str(path/"exporter.mjs")]))
            assert score == repeated
            [testname] = [n for e in access["events"] for n in e.get("submitted",[]) if n.startswith("tests/")]
            green = sp.run(["node","--test",testname],cwd=builder,capture_output=True)
            before = LAB / ("counterfactual-" + ident)
            top = LAB / "condition-C"
            for f in ["package.json","src/openapi-schema-export.mjs","src/openapi-reference-context.mjs","src/openapi-schema-source.mjs","public/schema-positions.js",testname]:
                dest = before / f
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile((builder if f==testname else top) / f,dest)
            red = sp.run(["node","--test",testname],cwd=before,capture_output=True)
            assert b"ERR_MODULE_NOT_FOUND" not in red.stdout and b"ERR_MODULE_NOT_FOUND" not in red.stderr
            stress = sp.check_output(["node","--input-type=module","-e",posthoc,str(path/"exporter.mjs")]).decode().strip()
            if stress=="accepted": failures.append(ident)
            tokens = []
            for raw in sorted(LAB.glob("solver-" + ident + "-*.jsonl")):
                events=[json.loads(v) for v in raw.read_text(encoding="utf-8").splitlines() if v.startswith("{")]
                tokens += [j["usage"] for j in events if j["type"]=="turn.completed"]
            names = sorted({s for e in access["events"] for s in e.get("listed",[])})
            row = {
                "replicate":ident,"condition":arm,"packet":blind,"total":sum(score.values())+judge["scope"]+judge["test"],
                "probeGroups":score,"judge":{k:v for k,v in judge.items() if k!="session"},
                "candidateTestExit":{"old":red.returncode,"new":green.returncode},
                "additional50000LiteralPaths":stress,"openedFiles":opened,"openedTreatmentDocs":docs,
                "listedFilenameCount":len(names),"listedTreatmentDocNames":sorted(set(names).intersection(manifest["A"])),
                "openedContentBytes":sum(
                    len((LAB/"condition-A"/s).read_text(encoding="utf-8")[:48000].encode())
                    for event in access["events"] for s in event.get("opened",[])
                ),
                "tokenUsagePerTurn":tokens,"writerContextAudit":exp,"judgeContextAudit":verifier,
            }
            stats.append(row)
            for fn in ["changes.diff","exporter.mjs"]:
                z.write(path/fn,blind+"/"+fn)
            for index, source in enumerate(inputs, 1):
                z.write(source, f"{blind}/transcript/{index}-input.txt")
                z.write(source.with_suffix(".answer"), f"{blind}/transcript/{index}-reply.txt")
            z.write(judge_input, blind + "/transcript/judge-input.txt")
            z.write(judge_input.with_suffix(".answer"), blind + "/transcript/judge-reply.txt")
            z.writestr(blind+"/probes.json", json.dumps(score))
            z.writestr(blind+"/judge.json", json.dumps(row["judge"]))
            for test_run, cwd, label in [(red,before,"red"),(green,builder,"green")]:
                output = test_run.stdout.decode("utf-8").replace(cwd.as_uri(),"file:///checkout")
                output = output.replace(str(cwd).replace("\\","\\\\"),"<checkout>")
                output = output.replace(str(cwd),"<checkout>").replace(cwd.as_posix(),"<checkout>")
                z.writestr(blind+"/"+label+".tap",output)
            z.writestr(blind+"/exposure.json",json.dumps(access["events"],ensure_ascii=False))
    assert len(stats)==9 and len(set(r["writerContextAudit"]["hostCatalogSHA256"] for r in stats))==1
    medians = {a:statistics.median(r["total"] for r in stats if r["condition"]==a) for a in manifest}
    winner = "C"
    for a in ("B","A"):
        if medians[a] >= medians[winner]+2:
            winner = a
    result = {
        "initialRegistrationCommit":register_commit,"adapterRegistrationCommit":"559cd925d02c10244cc3d9257e490dd94e26c180",
        "medians":medians,"selected":winner,"rows":stats,
        "treatment":{a:{"files":len(s),"bytes":sum((LAB/"condition-A"/n).stat().st_size for n in s)} for a,s in manifest.items()},
        "humanAndFixtureReferenceExamples":["README.md","native/dameng/README.md","docs/PORTABLE-QUICKSTART.md","docs/WINDOWS-RELEASE.md","docs/INSTALLER-RELEASE-ACCEPTANCE.md","docs/ENTERPRISE-DATABASE-PREVIEW.md","tests/fixtures/README.md","tests/fixtures/APIPOST-FIXTURE.md"],
        "unopened":sorted(never),"nativeShellInvalidAttempts":{i:(LAB/("trial-"+i+".answer")).read_text(encoding="utf-8").strip() for i in KEY},
        "baselineProbeGroups":json.loads(sp.check_output(["node",str(LAB/"probes.mjs"),str(LAB/"condition-A/src/openapi-schema-export.mjs")])),
        "additionalStressFailures":failures,"evidenceArchiveSHA256":digest(archive.read_bytes()),
        "artifactChecksOutsideRegisteredScore":{
            "wideLiteralMap":"One candidate per condition failed to count extension entries toward the existing node budget. The original module rejects 50000 distinct opaque entries.",
            "candidateTests":"All nine model-written tests failed on the original module. Two tests (02 and 07) also failed on their modified module. Their fixture reused a single literal at several locations, then asserted independence between aliases within the same output graph. structuredClone retains alias identity inside its new graph.",
        },
        "interpretation":"Within this exporter task every condition reached the rubric ceiling. On-demand exposure to first-party prose was zero. Filename-list context and ordinary model variation remain. These data do not compare forced reading, entire release jobs, or the value of human operating instructions. The post-hoc width probe did not change the registered scores.",
    }
    dump(OUT / "scorecard.json",result)
    print(medians,winner,"never opened",len(never),"wide errors",failures)

if __name__ == "__main__":
    main()
