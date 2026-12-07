import test from "node:test";
import assert from "node:assert/strict";

import { assertHistoryRequests } from "./helpers/history-request-evidence.mjs";
const endpoint = "http://127.0.0.1:12345/api/projects/fixture";
const save = { url: endpoint, method: "PUT" },
  read = { url: endpoint, method: "GET" };
const poll = { url: "http://127.0.0.1:12345/api/mcp/config", method: "GET" };
test("reproduces old exact-array false failure with real activity-poll shape", () => {
  const actual = [save, poll];
  assert.throws(() => assert.deepEqual(actual, [save]));
  assertHistoryRequests(actual, [save], endpoint);
});
test("poll may overlap before and after either single save or held GET", () => {
  for (const expected of [save, read])
    assertHistoryRequests([poll, expected, poll], [expected], endpoint);
});
for (const [label, unexpected] of [
  ["duplicate save", save],
  ["automatic project read", read],
  ["other project read", { url: endpoint + "-other", method: "GET" }],
  ["config write", { ...poll, method: "POST" }],
  ["config HEAD", { ...poll, method: "HEAD" }],
  ["query variant", { ...poll, url: poll.url + "?other=1" }],
  ["other origin", { ...poll, url: poll.url.replace("12345", "12346") }],
  ["business execution", { url: endpoint + "/run", method: "POST" }],
  ["business read", { url: "http://127.0.0.1:9000/login", method: "GET" }],
])
  test(`still rejects ${label}`, () => {
    assert.throws(() =>
      assertHistoryRequests([save, poll, unexpected], [save], endpoint),
    );
  });
test("missing expected write is never hidden by polls", () => {
  assert.throws(() => assertHistoryRequests([poll], [save], endpoint));
});
