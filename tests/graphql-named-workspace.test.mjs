import test from "node:test";
import assert from "node:assert/strict";
import { defaultNamedQuery } from "../src/shared/graphql-named-queries.js";

test("default display labels only consider existing display names", () => {
  assert.equal(
    defaultNamedQuery([{ name: "自定义查询" }, { name: "自定义查询 3" }]),
    "自定义查询 4",
  );
});
