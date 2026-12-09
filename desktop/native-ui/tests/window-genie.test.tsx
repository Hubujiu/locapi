import { expect, open, test } from "nsh/test";
import { safeLineHeight } from "../typography";
import { GENIE_WGSL, createWindowGenie } from "../WindowGenie";

test("safeLineHeight enforces descender and CJK headroom without clipping tight requests", () => {
  expect(safeLineHeight(12, 14)).toBeGreaterThanOrEqual(18);
  expect(safeLineHeight(13, 14)).toBeGreaterThanOrEqual(19);
  expect(safeLineHeight(14, 18)).toBeGreaterThanOrEqual(20);
  expect(safeLineHeight(13, 24)).toBe(24);
  expect(safeLineHeight(11)).toBeGreaterThanOrEqual(16);
});

test("GENIE_WGSL defines the curved window funnel shader contract", () => {
  expect(GENIE_WGSL).toContain("fn shade(uv: vec2f) -> vec4f");
  expect(GENIE_WGSL).toContain("sample_content(");
  expect(GENIE_WGSL).toContain("nsh.progress");
  expect(GENIE_WGSL).toContain("uniforms.anchorX");
});

test("disabled genie controller commits immediately and clamps tray anchor bounds", () => {
  const genie = createWindowGenie(false);
  expect(genie.phase()).toBe("open");
  expect(
    genie.rememberTrayAnchor(
      { origin: { x: 1850, y: 1040 }, size: { width: 24, height: 24 } },
      { origin: { x: 100, y: 80 }, size: { width: 1200, height: 760 } },
    ),
  ).toBe(0.92);
  const middleAnchor = genie.rememberTrayAnchor(
    { origin: { x: 400, y: 1040 }, size: { width: 20, height: 20 } },
    { origin: { x: 100, y: 80 }, size: { width: 1000, height: 760 } },
  );
  expect(Math.abs(middleAnchor - 0.31)).toBeLessThan(0.01);

  let committed = 0;
  genie.collapse("taskbar", () => {
    committed += 1;
  });
  expect(committed).toBe(1);
  expect(genie.phase()).toBe("open");
  genie.dispose();
});

test("ImportSources and clamped Label keep clip-safe height while WindowGenie drives collapse and expand cycles", async () => {
  const app = await open("./window-genie-fixture.tsx", {
    platform: "windows",
    width: 1100,
    height: 700,
  });

  await app.waitFor("id:clamped-swagger");
  const clamped = app.layout("id:clamped-swagger")!;
  expect(clamped.height).toBeGreaterThanOrEqual(19);

  // ImportSources settings card renders "Swagger" with clip-safe vertical height
  await app.waitFor("text:Swagger");
  expect(app.shows("text:phase:open")).toBe(true);
  expect(app.shows("text:commits:0")).toBe(true);

  // Collapse to system tray toward computed right-side anchor
  await app.press("id:btn-collapse-tray");
  await app.waitFor("text:phase:collapsed", { timeout: 3000 });
  await app.waitFor("text:commits:1", { timeout: 3000 });
  expect(app.shows("text:tray:0.92")).toBe(true);
  expect(app.shows("text:anchor:0.92")).toBe(true);

  // Expand back out of tray to open state
  await app.press("id:btn-expand-tray");
  await app.waitFor("text:phase:open", { timeout: 3000 });

  // External minimize marks collapsed immediately, then restore expands to open
  await app.press("id:btn-mark-collapsed");
  await app.waitFor("text:phase:collapsed", { timeout: 3000 });
  expect(app.shows("text:anchor:0.50")).toBe(true);

  await app.press("id:btn-expand-taskbar");
  await app.waitFor("text:phase:open", { timeout: 3000 });
});
