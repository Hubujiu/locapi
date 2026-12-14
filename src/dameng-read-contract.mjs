import { createPrivateKey, X509Certificate } from "node:crypto";
import { databaseCertificates } from "./database-ca.mjs";
import {
  compileParameterizedSelect,
  readBoundedText,
  readPlainObject,
} from "./sql-read-contract.mjs";

const fail = () => {
  throw Error("DAMENG_READ_INPUT_INVALID");
};
const PEM_KEY_RE =
  /^-----BEGIN (PRIVATE KEY|RSA PRIVATE KEY|EC PRIVATE KEY)-----[A-Za-z0-9+/=\r\n]+-----END \1-----\s*$/;

export function compileDamengRead(input) {
  input = readPlainObject(input, ["connection", "sql", "parameters"], fail);
  const c = readPlainObject(
    input.connection,
    [
      "host",
      "port",
      "user",
      "password",
      "ssl",
      "serverName",
      "ca",
      "clientCert",
      "clientKey",
    ],
    fail,
  );
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(
      readBoundedText(c.host, fail, 253),
    ) ||
    c.ssl !== true
  )
    fail();
  if (readBoundedText(c.serverName, fail, 253) !== c.host) fail();
  if (
    !readBoundedText(c.user, fail).trim() ||
    !readBoundedText(c.ca, fail).trim()
  )
    fail();
  let identity = {};
  if (c.clientCert !== undefined || c.clientKey !== undefined) {
    const certs = databaseCertificates(
      readBoundedText(c.clientCert, fail),
      "DAMENG_READ_INPUT_INVALID",
    );
    const key = readBoundedText(c.clientKey, fail);
    if (!certs.length || !PEM_KEY_RE.test(key)) fail();
    try {
      if (!new X509Certificate(certs[0]).checkPrivateKey(createPrivateKey(key)))
        fail();
      identity = { clientCert: c.clientCert, clientKey: key };
      if (certs.length > 1) {
        const last = new X509Certificate(certs.at(-1));
        if (last.ca && last.checkIssued(last) && last.verify(last.publicKey))
          identity.clientRoot = certs.at(-1);
      }
    } catch {
      fail();
    }
  }
  readBoundedText(c.password, fail);
  const port = c.port === undefined ? 5236 : c.port;
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail();
  const query = compileParameterizedSelect(input.sql, input.parameters, fail);
  return {
    relation: query.relation,
    config: {
      host: c.host,
      port,
      user: c.user,
      password: c.password,
      ca: c.ca,
      serverName: c.serverName,
      ...identity,
      ssl: true,
    },
    inputSql: query.sql,
    columns: query.columns.map((col) => (col[1] ?? col[0]).toUpperCase()),
    sql: `SELECT TOP 1001 ${query.columnList} FROM ${query.fromClause}${query.where}${query.order}`,
    binds: query.binds,
  };
}
