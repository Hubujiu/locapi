import { expect, open, test } from "nsh/test";

test("diff search finds literal text on both sides and wraps", async () => {
  const app = await open("./diff-search-fixture.tsx", {
    width: 540,
    height: 360,
  });
  const search = "id:versions-search";
  await app.type(search, "[a]");
  expect(app.texts()).toContain("旧版 1/2");
  await app.press("id:versions-next");
  expect(app.texts()).toContain("新版 2/2");
  await app.press("id:versions-next");
  expect(app.texts()).toContain("旧版 1/2");
  await app.press("id:versions-prev");
  expect(app.texts()).toContain("新版 2/2");
  await app.type(search, "missing");
  expect(app.texts()).toContain("无匹配");
  expect(app.enabled("id:versions-next")).toBe(false);
});
