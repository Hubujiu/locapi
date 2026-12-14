import test from "node:test";
import assert from "node:assert/strict";
import { parseParameterImport } from "../src/parameter-dictionary.mjs";

test("MySQL DDL dictionary import enforces exact input, token, column and unevaluated-note limits", () => {
  const parse = (sql) => parseParameterImport(sql, "mysql");
  const base = "CREATE TABLE t(a INT)";
  const size = base + " ".repeat(1024 * 1024 - base.length);
  assert.equal(parse(size)[0].key, "a");
  assert.throws(() => parse(size + " "), /1MiB/);
  const cols = Array.from(
    { length: 1000 },
    (_, i) => "field" + i + " INT",
  ).join(",");
  assert.equal(parse("CREATE TABLE t(" + cols + ")").length, 1000);
  assert.throws(
    () => parse("CREATE TABLE t(" + cols + ",one_more INT)"),
    /1000个字段/,
  );
  // Nine syntax tokens, 9,996 literals and 9,995 commas total 20,000.
  const enums = Array(9996).fill("'x'").join(",");
  const exact = "CREATE TABLE t(a ENUM(" + enums + "))";
  assert.equal(parse(exact)[0].enum.length, 9996);
  assert.throws(() => parse(exact + ";"), /20000个词元/);
  const expression = "x".repeat(1001);
  assert.equal(
    parse("CREATE TABLE t(a INT DEFAULT " + expression + ")")[0].note,
    "默认表达式未求值: " + "x".repeat(1000),
  );
});
