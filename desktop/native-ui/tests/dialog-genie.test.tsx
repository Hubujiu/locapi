import { expect, open, test } from "nsh/test";
import { safeLineHeight } from "../typography";
import {
  DIALOG_GENIE_WGSL,
  computeDialogDropPx,
  peekRecentGenieTrigger,
  recordGenieFocusAnchor,
  recordGenieTrigger,
  refreshGenieTrigger,
  resetGenieTriggers,
  resolveDialogGenieGeometry,
} from "../DialogGenie";

test("safeLineHeight enforces descender and CJK headroom without clipping tight requests", () => {
  expect(safeLineHeight(12, 14)).toBeGreaterThanOrEqual(18);
  expect(safeLineHeight(13, 14)).toBeGreaterThanOrEqual(19);
  expect(safeLineHeight(14, 18)).toBeGreaterThanOrEqual(20);
  expect(safeLineHeight(13, 24)).toBe(24);
  expect(safeLineHeight(11)).toBeGreaterThanOrEqual(16);
});

test("DIALOG_GENIE_WGSL defines the omnidirectional ShaderEffect dialog genie contract", () => {
  expect(DIALOG_GENIE_WGSL).toContain("fn shade(uv: vec2f) -> vec4f");
  expect(DIALOG_GENIE_WGSL).toContain("fn to_canonical(uv: vec2f, dir: i32) -> vec2f");
  expect(DIALOG_GENIE_WGSL).toContain("fn from_canonical(q: vec2f, dir: i32) -> vec2f");
  expect(DIALOG_GENIE_WGSL).toContain("sample_content(");
  expect(DIALOG_GENIE_WGSL).toContain("nsh.progress");
  expect(DIALOG_GENIE_WGSL).toContain("uniforms.params");
  expect(DIALOG_GENIE_WGSL).toContain("uniforms.neck");
});

test("computeDialogDropPx clamps funnel sweep distance cleanly for short and tall modals", () => {
  expect(computeDialogDropPx(560, 760)).toBe(180);
  expect(computeDialogDropPx(620, 760)).toBe(126);
  expect(computeDialogDropPx(740, 760)).toBe(88);
});

test("resolveDialogGenieGeometry selects exact direction and overflow for all 4 sides, interior, and fallback", () => {
  const win = { width: 1280, height: 800 };
  const box = { left: 300, top: 195, width: 680, height: 410 };

  // Left trigger (e.g. clicking "未命名接口" on the left side)
  const leftGeom = resolveDialogGenieGeometry(box, { x: 240, y: 184 }, win);
  expect(leftGeom.dir).toBe(3);
  expect(leftGeom.anchorFlow).toBeGreaterThan(1);
  expect(leftGeom.overflowPx).toBeGreaterThanOrEqual(60 + 28);

  // Upper-right diagonal trigger (e.g. clicking "+ 新建分享")
  const topRightGeom = resolveDialogGenieGeometry(box, { x: 1185, y: 54 }, win);
  expect(topRightGeom.dir).toBe(1);
  expect(topRightGeom.anchorCross).toBeGreaterThan(1);
  expect(topRightGeom.overflowPx).toBeGreaterThanOrEqual(205 + 28);

  // Right trigger (strictly right of dialog center)
  const rightGeom = resolveDialogGenieGeometry(box, { x: 1180, y: 400 }, win);
  expect(rightGeom.dir).toBe(2);
  expect(rightGeom.anchorFlow).toBeGreaterThan(1);

  // Bottom trigger
  const bottomGeom = resolveDialogGenieGeometry(box, { x: 640, y: 760 }, win);
  expect(bottomGeom.dir).toBe(0);
  expect(Math.abs(bottomGeom.anchorCross - 0.5)).toBeLessThan(0.01);
  expect(bottomGeom.anchorFlow).toBeGreaterThan(1);

  // Interior trigger inside dialog box
  const innerGeom = resolveDialogGenieGeometry(box, { x: 520, y: 310 }, win);
  expect(innerGeom.anchorFlow).toBeGreaterThan(0.05);
  expect(innerGeom.anchorFlow).toBeLessThan(1);

  // Fallback with no trigger -> bottom-center Dock Genie
  const fallback = resolveDialogGenieGeometry(box, null, win);
  expect(fallback.dir).toBe(0);
  expect(fallback.anchorCross).toBe(0.5);
  expect(fallback.anchorFlow).toBeGreaterThan(1);
});

test("genie trigger store prioritizes fresh pointer triggers, falls back to focus anchors, and refreshes menus", () => {
  resetGenieTriggers();
  expect(peekRecentGenieTrigger()).toBeNull();

  // Invalid (0, 0) or non-finite coords are ignored
  recordGenieTrigger(0, 0);
  recordGenieTrigger(Number.NaN, 100);
  expect(peekRecentGenieTrigger()).toBeNull();

  // Focus anchor works when no pointer trigger exists
  recordGenieFocusAnchor(240, 184);
  expect(peekRecentGenieTrigger()).toEqual({ x: 240, y: 184 });

  // Pointer trigger takes precedence over focus anchor
  recordGenieTrigger(1185, 54);
  expect(peekRecentGenieTrigger()).toEqual({ x: 1185, y: 54 });

  // Menu refresh preserves pointer trigger and falls back to menu bounds when empty
  refreshGenieTrigger({ x: 500, y: 200 });
  expect(peekRecentGenieTrigger()).toEqual({ x: 1185, y: 54 });

  resetGenieTriggers();
  refreshGenieTrigger({ x: 500, y: 200 });
  expect(peekRecentGenieTrigger()).toEqual({ x: 500, y: 200 });
  resetGenieTriggers();
});

test("ShareWindow captures trigger anchor on click, opens and closes cleanly, and preserves clip-safe text layout", async () => {
  resetGenieTriggers();
  const app = await open("./dialog-genie-fixture.tsx", {
    platform: "windows",
    width: 1120,
    height: 760,
  });

  await app.waitFor("id:clamped-swagger");
  const clamped = app.layout("id:clamped-swagger")!;
  expect(clamped.height).toBeGreaterThanOrEqual(19);
  await app.waitFor("text:Swagger");

  const leftBtn = app.layout("id:open-share-dialog")!;
  const rightBtn = app.layout("id:open-share-right")!;
  expect(rightBtn.x).toBeGreaterThan(leftBtn.x + 500);

  // Open modal dialog from left button ("未命名接口")
  await app.press("id:open-share-dialog");
  await app.waitFor("id:share-dialog-body");
  expect(app.shows("text:分享接口")).toBe(true);

  const leftTriggerText = app.accessibility("id:genie-captured")?.name ?? "";
  expect(/^trigger:\d+,\d+$/.test(leftTriggerText)).toBe(true);
  const [lx, ly] = leftTriggerText.replace("trigger:", "").split(",").map(Number);
  expect(lx).toBeGreaterThanOrEqual(leftBtn.x - 10);
  expect(lx).toBeLessThanOrEqual(leftBtn.x + leftBtn.width + 10);
  expect(ly).toBeGreaterThanOrEqual(leftBtn.y - 10);
  expect(ly).toBeLessThanOrEqual(leftBtn.y + leftBtn.height + 10);

  // Close modal dialog cleanly via button
  await app.press("id:close-share-dialog");
  await app.waitFor("id:share-dialog-body", { state: "gone", timeout: 3000 });

  // Open from top-right button ("+ 新建分享") and dismiss via Escape
  await app.press("id:open-share-right");
  await app.waitFor("id:share-dialog-body");
  const rightTriggerText = app.accessibility("id:genie-captured")?.name ?? "";
  expect(/^trigger:\d+,\d+$/.test(rightTriggerText)).toBe(true);
  const [rx] = rightTriggerText.replace("trigger:", "").split(",").map(Number);
  expect(rx).toBeGreaterThanOrEqual(rightBtn.x - 10);

  await app.keyboard.press("Escape");
  await app.waitFor("id:share-dialog-body", { state: "gone", timeout: 3000 });
});
