import { expect, open, test } from "nsh/test";

test("editor restores folds and scroll offset per tab", async () => {
  const app = await open("./editor-view-fixture.tsx", {
    width: 500,
    height: 360,
  });
  await app.press("id:prepare");
  await app.press("id:inspect");
  const first = app.texts().find((t) => /^1\/[1-9]/.test(t));
  expect(!!first).toBe(true);
  await app.press("id:switch");
  await app.press("id:inspect");
  expect(app.texts()).toContain("0/0");
  await app.press("id:switch");
  await app.press("id:inspect");
  expect(app.texts()).toContain(first!);
});

test("controlled editor reports the inserted text and keeps the caret on undo", async () => {
  const app = await open("./editor-view-fixture.tsx", { width: 500, height: 360 });
  const id = "id:editable-code";
  const before = app.value(id);
  await app.type(id, "");
  await app.keyboard.press("mod+home");
  await app.type(id, "x");
  expect(app.texts()).toContain('["x"]');
  expect(app.value(id)).toBe("x" + before);
  await app.keyboard.press("mod+z");
  expect(app.value(id)).toBe(before);
});
