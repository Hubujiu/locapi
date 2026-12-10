import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const lib=(p)=>import(pathToFileURL(resolve(p)));
const {createApp}=await lib('src/server.mjs');
const {default:pg}=await lib('node_modules/pg/lib/index.js');
const root=await mkdtemp(join(tmpdir(),'semantic-c-pg-owner-'));
const auth={host:'127.0.0.1',port:Number(process.env.REVIEW_PG_PORT),database:'postgres',user:'reviewagent',password:'synthetic-fresh-fixture'};
const setup=new pg.Client(auth), locker=new pg.Client(auth);
let app;
try{
 await setup.connect(); await locker.connect();
 await setup.query('create table semantic_readback (id integer primary key, value text)');
 app=await createApp({root,port:0});const project=await app.store.create('Temporary PostgreSQL semantic audit');
 const endpoint=app.url+'/api/projects/'+project.id+'/database';
 const execute=async(sql,parameters=[],allowWrite=false)=>{
  const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-local-token':app.token},body:JSON.stringify({...auth,type:'postgres',sql,parameters,allowWrite})});
  return {status:response.status,data:await response.json()};
 };
 const count=async()=>Number((await setup.query('select count(*) from semantic_readback')).rows[0].count);
 assert.notEqual((await execute("INSERT INTO semantic_readback VALUES(1,'denied')")).status,200); assert.equal(await count(),0);
 let result=await execute('INSERT INTO semantic_readback VALUES($1,$2)',[1,'original'],true);assert.equal(result.data.committed,true,JSON.stringify(result));assert.equal(result.data.affectedRows,1);
 assert.equal((await execute('SELECT value FROM semantic_readback WHERE id=$1',[1])).data.rows[0].value,'original');
 result=await execute('INSERT INTO semantic_readback SELECT generate_series(100,1100),$1',['overflow'],true);assert.notEqual(result.status,200);assert.equal(await count(),1);
 result=await execute('INSERT INTO semantic_readback SELECT generate_series(100,1099),$1',['limit'],true);assert.equal(result.data.affectedRows,1000,JSON.stringify(result));
 await locker.query('BEGIN');await locker.query('SELECT id FROM semantic_readback WHERE id=$1 FOR UPDATE',[1]);
 result=await execute('UPDATE semantic_readback SET value=$1 WHERE id=$2',['denied',1],true);assert.notEqual(result.status,200);assert.match(result.data.error,/回滚|rollback/i);await locker.query('ROLLBACK');
 assert.equal((await execute('SELECT value FROM semantic_readback WHERE id=$1',[1])).data.rows[0].value,'original');console.log('PASS lock timeout rollback confirmed by service readback');
 result=await execute('UPDATE semantic_readback SET value=$1 WHERE id=$2',['edited',1],true);assert.equal(result.data.affectedRows,1);
 result=await execute('DELETE FROM semantic_readback WHERE id=$1',[1],true);assert.equal(result.data.affectedRows,1);assert.equal(await count(),1000);
 const {startSSHFixture}=await lib('tests/fixtures/ssh-server.mjs');
 const {mutatePostgres}=await lib('src/postgres-write.mjs');
 const {queryRemoteDatabase}=await lib('src/remote-database.mjs');
 const tunnel=await startSSHFixture({targets:[{host:'database.fixture',port:auth.port}]});
 try {
  const pinned={...auth,host:'database.fixture',type:'postgres',ssh:tunnel.ssh};
  const updated=await mutatePostgres({...pinned,allowWrite:true,sql:'UPDATE semantic_readback SET value=$1 WHERE id=$2',parameters:['via SSH',100]});
  assert.equal(updated.committed,true);assert.equal(updated.affectedRows,1);
  const got=await queryRemoteDatabase({...pinned,sql:'SELECT value FROM semantic_readback WHERE id=$1',parameters:[100]});
  assert.deepEqual(got.rows,[{value:'via SSH'}]);
  console.log('PASS pinned SSH PostgreSQL17 actual UPDATE committed and independent SELECT through SSH recovered exact stored data');
 } finally {await tunnel.close()}
 console.log('PASS dedicated PostgreSQL '+(await setup.query('show server_version')).rows[0].server_version+' owner authorization, parameterized DML, 1000 cap/1001 rollback, direct and owner readback');
}finally{await locker.end();await setup.end();if(app)await app.close();await rm(root,{recursive:true,force:true})}
