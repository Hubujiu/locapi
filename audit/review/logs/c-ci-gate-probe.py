import copy, gzip, json, os, pathlib, re, subprocess, sys
import yaml
from pathlib import Path

root = Path.cwd()
jobs = yaml.safe_load((root / '.github/workflows/ci.yml').read_text(encoding='utf8'))['jobs']
gate = jobs['required']
step = gate['steps'][0]
names = step['env']['EXPECTED_JOBS'].split()
assert set(names) == set(gate['needs'])
assert all(name in jobs for name in names)
assert step['env']['VALIDATION_RESULTS'] == '${{ toJSON(needs) }}'
node = sys.argv[1]

def run_gate(results, expect):
    proc = subprocess.run([node,'-e',step['run']],capture_output=True,env={**os.environ,'EXPECTED_JOBS':' '.join(names),'VALIDATION_RESULTS':json.dumps(results)})
    assert (proc.returncode == 0) == expect, (proc.returncode,proc.stderr)

ok = {name:{'result':'success'} for name in names}
run_gate(ok,True)
for name in names:
    for state in ['failure','cancelled','skipped',None]:
        bad = copy.deepcopy(ok)
        if state is None: del bad[name]
        else: bad[name]['result'] = state
        run_gate(bad,False)
run_gate({**ok,'not_declared':{'result':'success'}},False)
print('PASS required job native JS: six successes accepted; each missing/failed/cancelled/skipped job and unexpected job refused')
assert any('scripts/run-core-tests.mjs --shard=' in s.get('run','') for s in jobs['core']['steps'])
plan = json.loads(next((root/'test-results').glob('core-review-shard-1-of-12.json')).read_text(encoding='utf8'))
expected_files = sorted(str(p.relative_to(root)).replace('\\','/') for p in (root/'tests').glob('*.test.mjs'))
assert sorted(plan['files']) == expected_files
groups = {
    'plan type':['plan-step-types','plan-step-types-lifecycle','plan-step-types-root'],
    'dynamic and auth':['dynamic-values','shared-auth','oauth','asap-auth','edgegrid-auth','hawk-auth','jwt-auth'],
    'failure policy':['plan-failure-policy','plan-failure-policy-mcp-cli','plan-failure-policy-owner','plan-failure-policy-root-owner','plan-failure-policy-boundaries','plan-failure-policy-root-boundaries','plan-failure-policy-root-scripts'],
    'collection load':['load-collection-scopes','staged-load-collection-admission','staged-load-collection-owner-review'],
    'Postman OAuth1':['postman-oauth1-workflow','postman-oauth1-root-exports','postman-oauth1-root-sdk'],
}
for category,stems in groups.items():
    assert all('tests/'+stem+'.test.mjs' in plan['files'] for stem in stems)
    print('PASS CI shard inventory',category,','.join(stems))
runtime = jobs['database-integration']
assert 'postgres' in runtime['services']
commands = [s.get('run','') for s in runtime['steps']]
assert 'node tests/remote-database.mjs' in commands
assert 'await verifySSHDatabaseFlows(common)' in (root/'tests/remote-database.mjs').read_text(encoding='utf8')
print('PASS PostgreSQL service and real remote database/SSH scenarios included in required job')
desktop = jobs['desktop'];down = jobs['downloaded-portable']
assert 'desktop' in down['needs']
assert {entry['platform'] for entry in down['strategy']['matrix']['include']} == {'win32','darwin','linux'}
download = next(i for i,s in enumerate(down['steps']) if s.get('uses','').startswith('actions/download-artifact'))
verify = next(i for i,s in enumerate(down['steps']) if 'scripts/verify_portable_download.py' in s.get('run',''))
actual = down['steps'][verify]['run'];assert download < verify
assert 'github.event.pull_request.head.sha || github.sha' in actual and '--head ' in actual and '--platform ' in actual
assert any('node scripts/verify-portable.mjs' in s.get('run','') for s in desktop['steps'])
print('PASS portable staging, downloaded per-platform verifier and declared candidate SHA are requirements of the aggregate gate')
historical=json.load(gzip.open(root/'audit/review/logs/hosted-run-metadata.json.gz','rt',encoding='utf8'))['39743195242']
assert historical['head_sha']=='dde1ea720242bb9dda15eae985563fa05a7146b6' and historical['conclusion']=='success'
assert any(j['name']=='database-integration' and j['conclusion']=='success' for j in historical['jobs'])
print('PASS historical database-integration run 39743195242 head',historical['head_sha'],'jobs',len(historical['jobs']))

