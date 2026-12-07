import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { nativeWaitInstallerSource } from "../src/native-wait-tasks.mjs";

test("native wait completes only after its scheduler callback and retains its own Promise methods", async () => {
  const events = [];
  const install = runInNewContext("(" + nativeWaitInstallerSource + ")");
  const stage = install("[0,25]", (callback, duration) => {
    events.push({ callback, duration });
    return 73;
  });
  assert.equal(stage.run(0), undefined);
  assert.deepEqual(events, []);
  const pending = stage.run(1);
  assert.equal(events.length, 1);
  assert.equal(events[0].duration, 25);
  for (const key of ["constructor", "then"]) {
    const property = Object.getOwnPropertyDescriptor(pending, key);
    assert.equal(typeof property?.value, "function");
    assert.equal(property.writable, false);
    assert.equal(property.configurable, false);
  }
  let settled = false;
  const done = pending.then(() => {
    settled = true;
  });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.throws(() => stage.assertComplete(), /未完成/);
  events[0].callback();
  await done;
  assert.equal(settled, true);
  assert.equal(stage.assertComplete(), undefined);
});
