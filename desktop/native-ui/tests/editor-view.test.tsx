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
