import assert from "node:assert/strict";
import { normalizeRequest } from "../../src/core.mjs";
import { Store } from "../../src/runtime.mjs";
import { randomUUID } from "node:crypto";

const [root, address, marker] = process.argv.slice(2);
const peer = new URL(address);
assert.equal(peer.hostname, "127.0.0.1");
assert.equal(peer.protocol, "http:");
const store = new Store(root);
await store.init();
assert.deepEqual(await store.list(), []);
const project = await store.create("原生窗口回归");
const environment = {
  id: randomUUID(),
  name: "Packaged window",
  variables: { csvCell: "selected" },
};
project.environments = [environment];
project.currentEnvironmentId = environment.id;
const request = normalizeRequest({
  id: randomUUID(),
  name: "Native window request",
  method: "POST",
  url: peer.href,
  bodyType: "json",
  body: JSON.stringify({ marker }),
  scriptDialect: "apipost8",
  beforeScript: [
    'apt.variables.set("onlyInRequest", "local");',
    `const receipt = await pm.sendRequest(${JSON.stringify(new URL("/script-response", peer).href)});`,
    "pm.test('packaged async HTTP', async () => {",
    "  await Promise.resolve();",
    "  pm.expect(receipt.code).to.equal(200);",
    `  pm.expect(receipt.json().marker).to.equal(${JSON.stringify(marker)});`,
    '  pm.expect({ sha256: require("crypto-js").SHA256("abc").toString() }).to.deep.equal({ sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" });',
    "});",
  ].join("\n"),
  afterScript: [
    'pm.Visualizing("<p>{{label}}</p>", { label: "packaged & private" });',
    'pm.test("packaged selected context", () => {',
    "  pm.expect(apt.response.json()).to.deep.equal({ok:true});",
    '  pm.expect(apt.response.headers.get("content-type")).to.equal("application/json");',
    '  pm.expect(apt.variables.get("onlyInRequest")).to.equal("local");',
    '  pm.expect(apt.environment.getCollection()).to.deep.equal({csvCell:"selected"});',
    `  pm.expect(pm.environment.id).to.equal(${JSON.stringify(environment.id)});`,
    `  pm.expect(pm.environment.getName()).to.equal(${JSON.stringify(environment.name)});`,
    '  pm.expect([pm.info.eventName,pm.info.iteration,pm.info.iterationCount]).to.deep.equal(["test",0,1]);',
    "  pm.expect(pm.iterationData.toObject()).to.deep.equal({});",
    '  pm.expect(csv2array(\'name,value\\r\\n"quoted,field",=1+1\')).to.deep.equal([["name","value"],["quoted,field","=1+1"]]);',
    "});",
  ].join("\n"),
});
project.requests = [request];
await store.save(project);
console.log(JSON.stringify({ project: project.id, request: request.id }));
