import test from "node:test";
import assert from "node:assert/strict";
import { authTypes } from "../src/shared/auth-model.js";

test("unsupported auth fails closed rather than sending an unauthenticated request", async () => {
  const { normalizeRequest } = await import("../src/core.mjs");
  assert.throws(
    () => normalizeRequest({ auth: { type: "unknown" } }),
    /不支持的认证/,
  );
  assert.equal(normalizeRequest({ auth: {} }).auth.type, "none");
  for (const type of authTypes)
    assert.equal(normalizeRequest({ auth: { type } }).auth.type, type);
});
