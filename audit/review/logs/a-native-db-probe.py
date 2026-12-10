from pathlib import Path
import subprocess as sp,os,tempfile,secrets,socket,time,json,sys
root=Path.cwd();pg=Path('D:/Environment/PostgreSQL/bin');my=Path('D:/Services/MySQL/bin')
no_win=getattr(sp,'CREATE_NO_WINDOW',0)
def run(cmd,**kw):return sp.run([str(x) for x in cmd],check=True,creationflags=no_win,**kw)
def port():
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0));return sock.getsockname()[1]
from hashlib import sha256
def probe(cfg):
 provider=cfg['type']; script=(root/'tests/remote-database.mjs').read_text(encoding='utf8'); lines=script.splitlines()
 def between(first,after):
  start=next(i for i,line in enumerate(lines) if line.startswith(first));end=next(i for i in range(start+1,len(lines)) if lines[i].startswith(after))
  print('executing original tests/remote-database.mjs',start+1,'through',end,'SHA256',sha256('\n'.join(lines[start:end]).encode()).hexdigest(),flush=True)
  return '\n'.join(lines[start:end])
 js="import assert from 'node:assert/strict';import { Client } from 'pg';import {queryRemoteDatabase} from './src/remote-database.mjs';import {verifyCLIDatabaseFlow} from './tests/cli-database-integration.mjs';const common=JSON.parse(process.env.AUDIT_FIXTURE_DB);\n"
 js+=between('const exactParameters','const pgValues')+'\n'
 if provider=='postgres':js+=between('const pgValues','const mysqlValues')
 else:js+=between('const mysqlValues','for (const type of')
 js+='\n'+between('for (const type of','assert.deepEqual(JSON.parse(JSON.stringify(pgValues))').replace('["postgres", "mysql"]','[common.type]')+'\n'
 symbol='pgValues' if provider=='postgres' else 'mysqlValues'
 js+='assert.deepEqual(JSON.parse(JSON.stringify('+symbol+')),'+symbol+');\n'
 if provider=='postgres':js+=between('const typesSetup','const { verifySSHDatabaseFlows }')+'\n'
 js=js.replace('port: 5432','port: common.port').replace('port: 3306','port: common.port').replace('"../src/', '"./src/')
 js+='console.log(common.type,"real exact-value, alias and JSON readback passed");\n'
 js+='await verifyCLIDatabaseFlow(common, common.type==="postgres"?"SELECT $1::text AS value":"SELECT ? AS value", ["fixture-value"]); await verifyCLIDatabaseFlow(common,"SELECT \'fixture-value\' AS value",[],{native:true}); console.log(common.type,"actual CLI both modes: preflight, query + HTTP + post assertion, denied reuse, fresh regrant and persisted result passed");'
 env=dict(os.environ,AUDIT_FIXTURE_DB=json.dumps(cfg),PATH=str(root/'dist/LocalAPI/resources')+os.pathsep+os.environ['PATH'])
 run([root/'dist/LocalAPI/resources/node.exe','--input-type=module'],input=js,encoding='utf-8',env=env,timeout=210)
provider=sys.argv[1]
with tempfile.TemporaryDirectory(prefix='a-audit-'+provider+'-') as tmp:
 base=Path(tmp).resolve();assert base.is_relative_to(Path(tempfile.gettempdir()).resolve()) and base.name.startswith('a-audit-');data=base/'data';pw=secrets.token_hex(20);p=port()
 cfg=dict(type=provider,host='127.0.0.1',port=p,user='tester',password=pw,database='fixture')
 if provider=='postgres':
  secret=base/'fixture-password';secret.write_text(pw+'\n',encoding='ascii')
  run([pg/'initdb.exe','-D',data,'--no-locale','--encoding=UTF8','-U','tester','--auth=scram-sha-256','--pwfile',secret],stdout=sp.DEVNULL)
  run([pg/'pg_ctl.exe','-D',data,'-l',base/'pg.log','-o',f'-p {p} -h 127.0.0.1','-w','start'],stdout=sp.DEVNULL)
  try:
   run([pg/'createdb.exe','-h','127.0.0.1','-p',str(p),'-U','tester','fixture'],env=dict(os.environ,PGPASSWORD=pw))
   print('Started isolated PostgreSQL on a random loopback port',flush=True);probe(cfg)
  finally:
   run([pg/'pg_ctl.exe','-D',data,'-m','immediate','-w','stop'],stdout=sp.DEVNULL)
 elif provider=='mysql':
  cmd=[str(my/'mysqld.exe'),'--no-defaults','--basedir='+str(my.parent),'--datadir='+str(data)]
  run([*cmd,'--initialize-insecure'],stdout=sp.DEVNULL,stderr=sp.DEVNULL,timeout=180)
  setup=base/'init.sql'
  setup.write_text("ALTER USER 'root'@'localhost' IDENTIFIED BY '"+pw+"';\nCREATE DATABASE fixture;\nCREATE USER 'tester'@'127.0.0.1' IDENTIFIED BY '"+pw+"';\nGRANT SELECT ON fixture.* TO 'tester'@'127.0.0.1';\nCREATE USER 'audit_stopper'@'127.0.0.1' IDENTIFIED BY '"+pw+"';\nGRANT SHUTDOWN ON *.* TO 'audit_stopper'@'127.0.0.1';\n",encoding='ascii')
  proc=sp.Popen([*cmd,'--port='+str(p),'--bind-address=127.0.0.1','--mysqlx=0','--skip-name-resolve','--init-file='+str(setup),'--log-error='+str(base/'server.log')],creationflags=no_win)
  env=dict(os.environ,MYSQL_PWD=pw)
  options=['--no-defaults','--protocol=tcp','-h127.0.0.1','-P'+str(p)]
  try:
   for _ in range(100):
    if proc.poll() is not None:raise RuntimeError('disposable mysqld stopped before readiness')
    if sp.run([str(my/'mysql.exe'),*options,'-utester','fixture','-NBe','SELECT 1'],env=env,stdout=sp.DEVNULL,stderr=sp.DEVNULL,creationflags=no_win).returncode==0:break
    time.sleep(.2)
   else:raise RuntimeError('disposable mysqld failed readiness')
   print('Started isolated MySQL on a random loopback port',flush=True);probe(cfg)
  finally:
   if True:
    run([str(my/'mysql.exe'),*options,'-uaudit_stopper','-e','SHUTDOWN'],env=env)
    for i in range(120):
     if sp.run([str(my/'mysqladmin.exe'),*options,'-uroot','ping'],env=env,stdout=sp.DEVNULL,stderr=sp.DEVNULL,creationflags=no_win).returncode:break
     time.sleep(.25)
    time.sleep(2)
    try:proc.wait(20)
    except sp.TimeoutExpired:proc.terminate();proc.wait()




