import { expect, open, test } from "nsh/test";

test("disabled actions are dimmed and skipped by Tab until enabled", async () => {
  const app = await open("./disabled-controls-fixture.tsx", { platform: "linux", width: 500, height: 230, reducedMotion: true });
  await app.waitFor("id:first");
  for (const name of ["main", "delete", "custom", "send", "send-options", "save", "save-options"]) {
    expect(app.accessibility("id:" + name)?.disabled).toBe(true);
    expect(app.viewStyle("id:" + name)!.effectiveOpacity).toBeLessThan(1);
  }
  await app.type("id:first", "");
  await app.keyboard.press("Tab");
  await app.keyboard.press("Enter");
  await app.waitUntil(() => app.accessibility("id:main")?.disabled === false);
  expect(app.shows("text:Count 0")).toBe(true);
  await app.hover("id:custom");
  await app.wait(150);
  expect(app.shows("id:tooltip-bubble")).toBe(false);
  await app.waitFor("id:tooltip-arrow");
  const tip = app.layout("text:Add")!;
  const bubble = app.layout("id:tooltip-bubble")!;
  expect(bubble.height).toBe(tip.height + 12);
  expect(bubble.width).toBe(tip.width + 20);
  const arrow = app.layout("id:tooltip-arrow")!;
  expect(arrow.y).toBeLessThan(tip.y);
  await app.press("id:custom");
  expect(app.shows("text:Count 1")).toBe(true);
  await app.hover("id:long-hint");
  await app.waitUntil(() => (app.layout("id:tooltip-bubble")?.height ?? 0) > bubble.height);
  expect(app.layout("id:tooltip-bubble")!.width <= 320).toBe(true);
  await app.hover("id:custom");
  await app.wait(80);
  await app.hover("id:first");
  await app.wait(650);
  expect(app.shows("id:tooltip-bubble")).toBe(false);
});

test("sweeping across toolbar controls leaves no delayed tooltips", async () => {
  const app = await open("./disabled-controls-fixture.tsx", { platform: "windows", width: 500, height: 230 });
  await app.press("id:last");
  const sweep = async () => {
    for (const id of ["custom", "send-options", "save-options", "long-hint"]) {
      await app.hover("id:" + id);
      await app.wait(35);
    }
  };
  await sweep();
  await app.hover("id:first");
  await app.wait(750);
  expect(app.count("id:tooltip-bubble")).toBe(0);
  await sweep();
  await app.wait(750);
  expect(app.count("id:tooltip-bubble")).toBe(1);
  expect(app.shows("text:Add")).toBe(false);
  await app.hover("id:first");
  await app.wait(750);
  expect(app.count("id:tooltip-bubble")).toBe(0);
});
