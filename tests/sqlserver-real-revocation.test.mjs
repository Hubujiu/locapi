import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createConnection, createServer } from "node:net";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Connection, Request, TYPES } from "tedious";
import { DatabaseSessions } from "../src/database-sessions.mjs";
import { sqlServerConnectionContract } from "../src/sqlserver-driver-contract.mjs";
import { validateGateConfig } from "./helpers/sqlserver-real-gate.mjs";

const sql =
  "SELECT id, payload FROM dbo.workbench_sqlserver_revoke_gate WHERE id=@p0";
const hold = `BEGIN TRANSACTION;
  SELECT CONVERT(int, @@SPID) AS sessionId, id
  FROM dbo.workbench_sqlserver_gate WITH (TABLOCKX, HOLDLOCK) WHERE id=1;`;
const blocked = `SELECT CONVERT(int, r.session_id) AS sessionId,
    r.total_elapsed_time AS elapsedMs
  FROM sys.dm_exec_requests AS r
  JOIN sys.dm_exec_sessions AS s ON r.session_id=s.session_id
  WHERE r.database_id=DB_ID(N'localapi_gate_ro')
    AND r.blocking_session_id=@blocker AND s.original_login_name=@reader;`;
const terminal = `SELECT CONVERT(int, COUNT(*)) AS activeSessions
  FROM sys.dm_exec_sessions WHERE session_id=@session;`;

async function controlConnection(config, close) {
  const connection = new Connection(sqlServerConnectionContract(config));
  close.push(() => connection.close());
  connection.on("error", () => {});
  await new Promise((resolve, reject) => {
    connection.connect((error) => (error ? reject(error) : resolve()));
  });
  return (statement, parameters = []) =>
    new Promise((resolve, reject) => {
      const rows = [];
      const request = new Request(statement, (error) => {
        if (error) reject(error);
        else resolve(rows);
      });
      for (const [name, type, value] of parameters) {
        request.addParameter(name, type, value);
      }
      request.on("row", (columns) => {
        rows.push(
          Object.fromEntries(columns.map((c) => [c.metadata.colName, c.value])),
        );
      });
      if (parameters.length) connection.execSql(request);
      else connection.execSqlBatch(request);
    });
}

async function countConnections(port, close) {
  const sockets = new Set();
  let count = 0;
  const server = createServer((client) => {
    count++;
    const upstream = createConnection({ host: "127.0.0.1", port });
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.once("error", () => socket.destroy());
      socket.once("close", () => {
        sockets.delete(socket);
        (socket === upstream ? client : upstream).destroy();
      });
    }
    client.pipe(upstream).pipe(client);
  });
  close.push(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { port: server.address().port, count: () => count };
}

async function waitFor(check, deadline) {
  do {
    const value = await check();
    if (value) return value;
    await delay(15);
  } while (performance.now() < deadline);
  throw Error("observation deadline");
}

test(
  "real SQL Server stops an already blocked read when its project grant is revoked",
  { timeout: 20000 },
  async (t) => {
    const configPath = process.env.LOCALAPI_SQLSERVER_REVOKE_CONTROL;
    if (!configPath)
      return t.skip("isolated SQL Server revocation fixture not opted in");
    let stage = "config";
    const close = [];
    const previousPreview = process.env.LOCALAPI_SQLSERVER_PREVIEW;
    process.env.LOCALAPI_SQLSERVER_PREVIEW = "read-only";
    const sessions = new DatabaseSessions();
    try {
      const gate = validateGateConfig(
        JSON.parse(
          await readFile(process.env.LOCALAPI_SQLSERVER_REAL_CONFIG, "utf8"),
        ),
      );
      const control = JSON.parse(await readFile(configPath, "utf8"));
      assert.deepEqual(Object.keys(control).sort(), ["blocker", "observer"]);
      const reader = gate.readOnly;
      for (const config of [reader, control.blocker, control.observer]) {
        assert.equal(config.host, "127.0.0.1");
        assert.equal(config.port ?? 1433, reader.port ?? 1433);
        assert.equal(config.ca, reader.ca);
      }
      assert.equal(control.blocker.database, "localapi_gate_rw");
      assert.equal(control.observer.database, "master");
      assert.equal(
        new Set([reader.user, control.blocker.user, control.observer.user])
          .size,
        3,
      );

      stage = "control-connect";
      const lock = await controlConnection(control.blocker, close);
      const observe = await controlConnection(control.observer, close);
      stage = "server-build-and-observer";
      const [server] = await observe(`SELECT
        CONVERT(nvarchar(32), SERVERPROPERTY('ProductVersion')) AS productVersion,
        HAS_PERMS_BY_NAME(NULL, NULL, 'VIEW SERVER PERFORMANCE STATE') AS canObserve`);
      assert.equal(server.productVersion, "16.0.4225.2");
      assert.equal(server.canObserve, 1);
      const relay = await countConnections(reader.port ?? 1433, close);
      const grant = sessions.register("real-revocation", {
        ...reader,
        port: relay.port,
        type: "sqlserver",
        name: "owned-real-revocation-fixture",
      });
      const operation = { connectionId: grant.id, sql, parameters: [1] };
      stage = "positive-read";
      assert.deepEqual(
        (await sessions.query("real-revocation", operation)).rows,
        [
          {
            id: 1,
            payload: "workbench-sqlserver-real-gate",
          },
        ],
      );
      stage = "fixture-lock";
      const [holder] = await lock(hold);
      assert.equal(holder.id, 1);
      assert(Number.isInteger(holder.sessionId));
      const issuedBefore = relay.count();
      const watch = () =>
        observe(blocked, [
          ["blocker", TYPES.Int, holder.sessionId],
          ["reader", TYPES.NVarChar, reader.user],
        ]);

      stage = "server-in-flight";
      const query = sessions.query("real-revocation", operation).then(
        () => ({ resolved: true }),
        (error) => ({ error }),
      );
      const seen = await waitFor(async () => {
        const rows = await watch();
        assert(rows.length < 2);
        return rows[0];
      }, performance.now() + 7000);
      await delay(100);
      const [stillRunning] = await watch();
      assert.equal(stillRunning?.sessionId, seen.sessionId);
      assert(stillRunning.elapsedMs < 650);
      assert.equal(relay.count(), issuedBefore + 1);

      stage = "server-cancelled";
      const revokedAt = performance.now();
      sessions.revoke("real-revocation", grant.id);
      await waitFor(async () => {
        const [row] = await observe(terminal, [
          ["session", TYPES.Int, seen.sessionId],
        ]);
        return row.activeSessions === 0;
      }, revokedAt + 850);
      const serverGoneAfterMs = performance.now() - revokedAt;
      assert(serverGoneAfterMs < 850);

      stage = "no-result-no-retry";
      const result = await query;
      assert.equal(result.resolved, undefined);
      assert.match(result.error.message, /已撤销，结果未应用/);
      await assert.rejects(
        sessions.query("real-revocation", operation),
        /会话|撤销/,
      );
      const [blockerOpen] = await lock(
        "SELECT CONVERT(int, @@TRANCOUNT) AS transactions",
      );
      assert.equal(blockerOpen.transactions, 1);
      const connectionAttempts = relay.count() - issuedBefore;
      assert.equal(connectionAttempts, 1);
      console.log(
        `SQLSERVER_REAL_REVOCATION_PASS ${server.productVersion} server-blocked/session-closed/no-result/no-reconnect`,
        JSON.stringify({
          sessionId: seen.sessionId,
          elapsedBeforeRevokeMs: stillRunning.elapsedMs,
          serverGoneAfterMs: Math.round(serverGoneAfterMs),
          connectionAttempts,
        }),
      );
    } catch {
      throw Error(`SQLSERVER_REAL_REVOCATION_FAILED_NO_ACCEPTANCE:${stage}`);
    } finally {
      sessions.close();
      for (const release of close.reverse()) release();
      if (previousPreview === undefined)
        delete process.env.LOCALAPI_SQLSERVER_PREVIEW;
      else process.env.LOCALAPI_SQLSERVER_PREVIEW = previousPreview;
    }
  },
);
