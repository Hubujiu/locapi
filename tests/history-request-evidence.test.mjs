import test from "node:test";
import assert from "node:assert/strict";
import { observeMCPActivity } from "../public/mcp-top-status.js";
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

test("activity polling stops while hidden and accepts only the newest confirmed receipt", async () => {
  const page = new EventTarget();
  page.hidden = true;
  let timer,
    polls = 0,
    failures = 0,
    ready = false,
    read;
  const receipts = [];
  const clock = {
    setInterval(fn, ms) {
      assert.equal(ms, 1000);
      assert.equal(timer, undefined);
      timer = fn;
      return 5;
    },
    clearInterval(id) {
      assert.equal(id, 5);
      timer = undefined;
    },
  };
  const invalidate = observeMCPActivity({
    page,
    clock,
    ready: () => ready,
    read: () => {
      polls++;
      return read();
    },
    onReceipt: (receipt) => receipts.push(receipt),
    onUnavailable: () => {
      failures++;
    },
  });
  const visible = (value) => {
    page.hidden = !value;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  assert.equal(timer, undefined);
  visible(true);
  assert.equal(polls, 0);
  ready = true;
  const old = Promise.withResolvers();
  read = () => old.promise;
  const pending = timer();
  const config = { enabled: false, activities: [] };
  read = async () => config;
  await timer();
  old.reject(Error("late failure"));
  await pending;
  assert.deepEqual(receipts, [config]);
  assert.equal(failures, 0);
  read = async () => ({ enabled: false });
  await timer();
  read = async () => {
    throw Error("unavailable");
  };
  await timer();
  assert.equal(failures, 2);
  const held = Promise.withResolvers();
  read = () => held.promise;
  const stale = timer();
  invalidate();
  held.resolve(config);
  await stale;
  assert.equal(receipts.length, 1);
  const late = Promise.withResolvers();
  read = () => late.promise;
  const hiding = timer();
  visible(false);
  assert.equal(timer, undefined);
  late.resolve(config);
  await hiding;
  assert.equal(receipts.length, 1);
  read = async () => config;
  visible(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(receipts.length, 2);
  visible(false);
  assert.equal(timer, undefined);
});
