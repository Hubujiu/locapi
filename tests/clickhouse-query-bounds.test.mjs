import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import test from "node:test";
import { clickhouseRequest, queryClickHouse } from "../src/clickhouse.mjs";

test("ClickHouse enforces parameter and encoded URL limits at their stated boundaries", () => {
  const input = { host: "127.0.0.1", sql: "SELECT 1" };
  const url = (parameters) => clickhouseRequest({ ...input, parameters }).url;
  assert.doesNotThrow(() => url(Array(1000).fill(0)));
  assert.throws(() => url(Array(1001).fill(0)), /1000/);
  const length = 262144 - Buffer.byteLength(url([""]).href);
  assert.equal(Buffer.byteLength(url(["a".repeat(length)]).href), 262144);
  assert.throws(() => url(["a".repeat(length + 1)]), /256KiB/);
});

test("ClickHouse admits 16 Decimal wrappers, 4096 type characters and 1 MiB responses", async (t) => {
  let type = "Decimal(9,2)",
    value = "1.25",
    responseBytes;
  const server = http.createServer((_req, res) => {
    const body = JSON.stringify({
      meta: [{ name: "d", type }],
      data: [{ d: value }],
      rows: 1,
    });
    res.end(body.padEnd(responseBytes ?? body.length, " "));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const query = () =>
    queryClickHouse({
      host: "127.0.0.1",
      port: server.address().port,
      sql: "SELECT 1",
    });
  type = type.padEnd(4096, " ");
  assert.equal((await query()).rows[0].d, "1.25");
  type += " ";
  await assert.rejects(query, /类型无效/);
  type = "Nullable(".repeat(16) + "Decimal(9,2)" + ")".repeat(16);
  assert.equal((await query()).rows[0].d, "1.25");
  type = "Nullable(" + type + ")";
  await assert.rejects(query, /嵌套过深/);
  type = "Decimal256(0)";
  value = "9".repeat(76);
  responseBytes = 1024 * 1024;
  assert.equal((await query()).rows[0].d, value);
  responseBytes++;
  await assert.rejects(query, /1MiB|中断|aborted/i);
});
