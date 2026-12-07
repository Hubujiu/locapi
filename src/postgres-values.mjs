import { createRequire } from "node:module";
import { parseDatabaseJSON } from "./database-values.mjs";
const require = createRequire(import.meta.url);
let pgTypes, postgresArray;
const loadPgTypes = () => {
  if (!pgTypes) {
    const TypeOverrides = require("pg/lib/type-overrides.js");
    pgTypes = new TypeOverrides();
  }
  return pgTypes;
};
const loadPostgresArray = () => (postgresArray ??= require("postgres-array"));
export const postgresValueTypes = {
  getTypeParser(oid, format = "text") {
    if (format !== "text") return loadPgTypes().getTypeParser(oid, format);
    if ([20, 1700, 1082, 1114, 1184].includes(Number(oid))) return (x) => x;
    if ([1016, 1231, 1182, 1115, 1185].includes(Number(oid)))
      return (x) => loadPostgresArray().parse(x);
    if ([114, 3802].includes(Number(oid))) return parseDatabaseJSON;
    if ([199, 3807].includes(Number(oid)))
      return (x) => loadPostgresArray().parse(x, parseDatabaseJSON);
    return loadPgTypes().getTypeParser(oid, format);
  },
};
