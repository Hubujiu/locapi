import assert from "node:assert/strict";
import { runScript, runScriptSequence } from "../../../src/scripts.mjs";

const input = { variables: {}, response: { body: "{}" } };
const run = await runScript(`
  const lib=require("crypto-js");
  pm.test("same instances",()=>pm.expect([lib===CryptoJS,require("chai")===chai,apt.expect===pm.expect]).to.deep.equal([true,true,true]));
  const enc=lib.AES.encrypt("fixture","fixture-passphrase").toString();
  apt.test("decrypt",()=>apt.expect(lib.AES.decrypt(enc,"fixture-passphrase").toString(lib.enc.Utf8)).to.equal("fixture"));
  pm.test("property",()=>pm.expect({n:3}).to.have.property("n").above(2));
  pm.test("false assertion",()=>pm.expect([1]).to.have.lengthOf(2));
  apt.setVar("random",lib.lib.WordArray.random(16).toString());
  const matrix=new Uint16Array(4);
  apt.setVar("typed",crypto.getRandomValues(matrix)===matrix && matrix.length===4);
  const event=new EventTarget(); let count=0;
  event.addEventListener("seen",()=>count++);
  event.dispatchEvent(new Event("seen"));
  apt.setVar("event",count);
`, input);
assert.deepEqual(run.tests.map(t=>t.passed),[true,true,true,false]);
assert.match(run.variables.random,/^[a-f0-9]{32}$/);
assert.equal(run.variables.typed,true);
assert.equal(run.variables.event,1);
await assert.rejects(runScript("crypto.getRandomValues(new Uint8Array(65537))",input),/65536/);
for (const name of ["fs","node:crypto","worker_threads","child_process","net"])
  await assert.rejects(runScript("require("+JSON.stringify(name)+")",input),/不允许/);
await assert.rejects(
  runScriptSequence([
    {name:"ok",code:'pm.visualizer.set("<p>first</p>",{})'},
    {name:"later",code:'throw Error("fixture failure")'},
  ],input),
  error => error.scriptScope==="later" && error.visualization==null,
);
console.log("PASS in-VM library identities, salted AES round trip, deep/property/failing Chai results, random typed arrays, event dispatch, random quota and five unsupported module names; failed post-stage returned no visualization");
