import { databaseCertificates } from "./database-ca.mjs";
import {
  compileParameterizedSelect,
  readBoundedText,
  readPlainObject,
} from "./sql-read-contract.mjs";

const fail = () => {
  throw Error("ORACLE_READ_INPUT_INVALID");
};

export function compileOracleRead(input) {
  input = readPlainObject(input, ["connection", "sql", "parameters"], fail);
  const c = readPlainObject(
    input.connection,
    ["host", "port", "user", "password", "database", "ssl", "serverDN", "ca"],
    fail,
  );
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(
      readBoundedText(c.host, fail, 253),
    ) ||
    !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(
      readBoundedText(c.database, fail, 128),
    ) ||
    c.ssl !== true
  )
    fail();
  for (const key of ["user", "serverDN"])
    if (!readBoundedText(c[key], fail).trim()) fail();
  readBoundedText(c.password, fail);
  const port = c.port === undefined ? 2484 : c.port;
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail();
  const query = compileParameterizedSelect(input.sql, input.parameters, fail);
  return {
    relation: query.relation,
    certificates: databaseCertificates(c.ca, "ORACLE_READ_INPUT_INVALID"),
    config: {
      user: c.user,
      password: c.password,
      connectString: `tcps://${c.host}:${port}/${c.database}?retry_count=0&connect_timeout=3&transport_connect_timeout=3`,
      sslServerDNMatch: true,
      sslServerCertDN: c.serverDN,
      sslAllowWeakDNMatch: false,
      externalAuth: false,
      stmtCacheSize: 0,
      configDir: "",
    },
    sql: `SELECT ${query.columnList} FROM ${query.fromClause}${query.where}${query.order} FETCH FIRST 1001 ROWS ONLY`,
    binds: query.binds,
  };
}
