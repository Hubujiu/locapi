import assert from "node:assert/strict";
import test from "node:test";
import {
  fontScaleKey,
  readFontScale,
  validatedFontScale,
} from "../src/shared/appearance-font-scale.js";

test("font scale accepts only the locally supported ten-point grid", () => {
  assert.deepEqual(
    [80, 90, 100, 110, 120].map(validatedFontScale),
    [80, 90, 100, 110, 120],
  );
  for (const value of [
    "",
    0,
    130,
    75,
    105,
    "100.5",
    "1e2",
    "-100",
    "90%",
    "Infinity",
    null,
  ]) {
    assert.equal(validatedFontScale(value), null, String(value));
  }
  assert.equal(validatedFontScale(" 110 "), 110);
});

test("font scale reads the default for 100 or invalid storage", () => {
  let stored;
  const storage = {
    getItem(key) {
      assert.equal(key, fontScaleKey);
      return stored;
    },
  };
  for (const input of [undefined, "99", "110", "100", "bad"]) {
    stored = input;
    assert.equal(readFontScale(storage), input === "110" ? 110 : 100);
  }
});
