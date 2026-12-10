import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { queryClickHouse } from "../../../src/clickhouse.mjs";
const ref = "88f70bb515c48b93536b28b7fe3ec780f2e150f3";
const source = execFileSync("git", ["show", ref + ":src/clickhouse.mjs"]);
const archived = await import("data:text/javascript;base64," + source.toString("base64"));
const body = '{"meta":[{"name":"d","type":"Decimal(38, 19)"}],"data":[{"d":0.1234567890123456789}],"rows":1}';
let count = 0;
const fixture = http.createServer((_req, res) => {count++;res.end(body);});
await new Promise((resolve) => fixture.listen(0,"127.0.0.1",resolve));
try {
 const input = {host:"127.0.0.1",port:fixture.address().port,sql:"SELECT 1"};
 const old = await archived.queryClickHouse(input);
 assert.equal(old.rows[0].d, 0.12345678901234568);
 await assert.rejects(queryClickHouse(input), /Decimal必须/);
 assert.equal(count,2);
 console.log("archived adapter",ref,"received number 0.1234567890123456789, exposed",String(old.rows[0].d));
 console.log("current adapter rejects the same unquoted decimal without fallback; two explicit calls, two HTTP exchanges");
} finally { await new Promise(resolve=>fixture.close(resolve));}
