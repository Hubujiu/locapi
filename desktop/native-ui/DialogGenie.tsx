import {
  Shader,
  ShaderEffect,
  View,
  cleanup,
  createAnimatedValue,
  effect,
  shadersAvailable,
  signal,
  windowSize,
  type JSX,
  type ViewStyle,
} from "nsh";
import { cornerRadius as defaultCornerRadius } from "../../src/shared/workbench-geometry.js";
import { OriginSpringSurface, reduceAppMotion } from "./Motion";

const WARMUP_WGSL = `
fn shade(uv: vec2f) -> vec4f {
  return vec4f(0.0);
}
`;

export interface GeniePoint {
  x: number;
  y: number;
}

export interface GenieBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * 0 = DOWN  (anchor below dialog)
 * 1 = UP    (anchor above dialog)
 * 2 = RIGHT (anchor right of dialog)
 * 3 = LEFT  (anchor left of dialog)
 */
export type GenieDirection = 0 | 1 | 2 | 3;

export interface ResolvedGenieGeometry {
  dir: GenieDirection;
  anchorCross: number;
  anchorFlow: number;
  overflowPx: number;
}

const TRIGGER_MAX_AGE_MS = 2500;
const MAX_OVERFLOW_PX = 640;
const SHADOW_PAD_PX = 28;
const NECK_WIDTH = 0.075;

let lastPointerTrigger: { x: number; y: number; at: number } | null = null;
let lastFocusTrigger: { x: number; y: number; at: number } | null = null;

/**
 * Records a window-space pointer or menu interaction point as the origin anchor
 * for the next modal dialog that opens.
 */
export function recordGenieTrigger(x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x <= 0 && y <= 0) return;
  lastPointerTrigger = { x, y, at: Date.now() };
}

/**
 * Records a focused control's window-space center for keyboard-triggered modals
 * (Enter / Space on a focused button when no recent pointer click occurred).
 */
export function recordGenieFocusAnchor(x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x <= 0 && y <= 0) return;
  lastFocusTrigger = { x, y, at: Date.now() };
}

/**
 * Refreshes the timestamp of the most recent pointer trigger (for example when
 * picking an item from a dropdown/context menu opened a few seconds earlier).
 */
export function refreshGenieTrigger(fallback?: GeniePoint | null) {
  const now = Date.now();
  if (lastPointerTrigger && now - lastPointerTrigger.at < 15000) {
    lastPointerTrigger = { ...lastPointerTrigger, at: now };
    return;
  }
  if (fallback) {
    recordGenieTrigger(fallback.x, fallback.y);
  }
}

/**
 * Returns the most recent fresh trigger point in window coordinates, or `null`
 * if no trigger occurred recently (falling back to bottom-center Dock Genie).
 */
export function peekRecentGenieTrigger(
  now = Date.now(),
): GeniePoint | null {
  if (lastPointerTrigger && now - lastPointerTrigger.at <= TRIGGER_MAX_AGE_MS) {
    return { x: lastPointerTrigger.x, y: lastPointerTrigger.y };
  }
  if (lastFocusTrigger && now - lastFocusTrigger.at <= TRIGGER_MAX_AGE_MS) {
    return { x: lastFocusTrigger.x, y: lastFocusTrigger.y };
  }
  return null;
}

/** Clears recorded trigger state (used by unit tests). */
export function resetGenieTriggers() {
  lastPointerTrigger = null;
  lastFocusTrigger = null;
}

function clearStaleTriggerAtOrBefore(timestamp: number) {
  if (lastPointerTrigger && lastPointerTrigger.at <= timestamp) {
    lastPointerTrigger = null;
  }
  if (lastFocusTrigger && lastFocusTrigger.at <= timestamp) {
    lastFocusTrigger = null;
  }
}

/**
 * Omnidirectional (DOWN / UP / RIGHT / LEFT + interior) Apple macOS Genie
 * Effect (神奇缩放效果) WGSL fragment shader for `<ShaderEffect>`.
 *
 * `nsh.progress` runs from 0.0 (open full dialog card) to 1.0 (collapsed into
 * the trigger anchor point).
 *
 * `uniforms.params` = (dir, anchorCross, anchorFlow, cornerRadiusPx)
 * `uniforms.neck`   = (neckWidth, shadowPadPx, 0, 0)
 *
 * Every direction is transformed into a canonical DOWN frame where `q.x` is
 * the cross-axis (0..1 across the card) and `q.y` is the flow-axis (0 = far
 * trailing edge, 1 = leading edge toward anchor, `anchorFlow` = anchor tip).
 */
export const DIALOG_GENIE_WGSL = `
struct Uniforms {
  params: vec4f,
  neck: vec4f,
}

const PI: f32 = 3.14159265359;

fn ease_in_out_cubic(t: f32) -> f32 {
  let x = clamp(t, 0.0, 1.0);
  if (x < 0.5) {
    return 4.0 * x * x * x;
  }
  let f = -2.0 * x + 2.0;
  return 1.0 - (f * f * f) * 0.5;
}

fn rounded_box_sdf(p: vec2f, half_size: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(half_size.x, half_size.y));
  let q = abs(p) - half_size + vec2f(r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn to_canonical(uv: vec2f, dir: i32) -> vec2f {
  if (dir == 1) {
    return vec2f(uv.x, 1.0 - uv.y);
  }
  if (dir == 2) {
    return vec2f(uv.y, uv.x);
  }
  if (dir == 3) {
    return vec2f(uv.y, 1.0 - uv.x);
  }
  return uv;
}

fn from_canonical(q: vec2f, dir: i32) -> vec2f {
  if (dir == 1) {
    return vec2f(q.x, 1.0 - q.y);
  }
  if (dir == 2) {
    return vec2f(q.y, q.x);
  }
  if (dir == 3) {
    return vec2f(1.0 - q.y, q.x);
  }
  return q;
}

fn canonical_size(sz: vec2f, dir: i32) -> vec2f {
  if (dir == 2 || dir == 3) {
    return vec2f(sz.y, sz.x);
  }
  return sz;
}

fn curve_param(y: f32, rail_end: f32) -> f32 {
  return clamp(y / max(rail_end, 0.01), 0.0, 1.0);
}

fn shade(uv: vec2f) -> vec4f {
  let p = clamp(nsh.progress, 0.0, 1.0);
  if (p >= 0.999) {
    return vec4f(0.0);
  }
  if (p <= 0.0005) {
    return sample_content(uv);
  }

  let dir = i32(round(uniforms.params.x));
  let anchor_cross = uniforms.params.y;
  let anchor_flow = max(uniforms.params.z, 0.04);
  let corner_px = uniforms.params.w;
  let half_neck = uniforms.neck.x * 0.5;

  let q = to_canonical(uv, dir);
  let sz = canonical_size(nsh.size, dir);

  // Two-phase macOS Genie curves:
  // 1. Pinch cross-axis edges along cosine S-curves toward (anchor_cross, anchor_flow).
  // 2. Move leading edge to anchor_flow while trailing edge glides through the funnel.
  let pinch = ease_in_out_cubic(p / 0.46);
  let slide = ease_in_out_cubic((p - 0.14) / 0.86);
  let lead_reach = ease_in_out_cubic(p / 0.34);

  let y_far = mix(0.0, anchor_flow, slide);
  let y_near = mix(1.0, anchor_flow, lead_reach);
  let y_min = min(y_far, y_near);
  let y_max = max(y_far, y_near);
  let rail_end = max(anchor_flow, y_max);

  let t = curve_param(q.y, rail_end);
  let curve = 0.5 - 0.5 * cos(PI * pow(t, 0.88));
  let tail = smoothstep(0.72, 1.0, slide);

  let target_l = anchor_cross - half_neck;
  let target_r = anchor_cross + half_neck;
  let eff_left = mix(mix(0.0, target_l, pinch * curve), anchor_cross - half_neck * 0.25, tail * 0.6);
  let eff_right = mix(mix(1.0, target_r, pinch * curve), anchor_cross + half_neck * 0.25, tail * 0.6);

  // Soft curved floating shadow hugging the moving Genie silhouette cleanly.
  let y_sh = clamp(q.y, y_min, y_max);
  let t_sh = curve_param(y_sh, rail_end);
  let curve_sh = 0.5 - 0.5 * cos(PI * pow(t_sh, 0.88));
  let sh_left = mix(mix(0.0, target_l, pinch * curve_sh), anchor_cross - half_neck * 0.25, tail * 0.6);
  let sh_right = mix(mix(1.0, target_r, pinch * curve_sh), anchor_cross + half_neck * 0.25, tail * 0.6);

  let sh_x = 16.0 / max(sz.x, 1.0);
  let sh_y = 20.0 / max(sz.y, 1.0);
  let dx_out = max(max(sh_left - q.x, q.x - sh_right), 0.0) / sh_x;
  let dy_out = max(max(y_min - q.y, q.y - (y_max + 4.0 / max(sz.y, 1.0))), 0.0) / sh_y;
  let out_dist = length(vec2f(dx_out, dy_out));
  let anchor_soft = 1.0 - smoothstep(anchor_flow - 10.0 / max(sz.y, 1.0), anchor_flow + 16.0 / max(sz.y, 1.0), q.y) * step(1.0, anchor_flow);
  let shadow_a = 0.14 * (1.0 - smoothstep(0.0, 1.0, out_dist)) * (1.0 - smoothstep(0.72, 1.0, p)) * anchor_soft;

  let px_x = 1.35 / max(sz.x, 1.0);
  let px_y = 1.35 / max(sz.y, 1.0);
  if (q.y < y_min - px_y * 2.0 || q.y > y_max + px_y * 2.0 ||
      q.x < eff_left - px_x * 2.0 || q.x > eff_right + px_x * 2.0) {
    return vec4f(0.04, 0.07, 0.14, shadow_a);
  }

  let span_x = max(eff_right - eff_left, 1e-4);
  let src_x = (q.x - eff_left) / span_x;

  let cur_h = max(y_max - y_min, 1e-4);
  let flow_h = max(cur_h, mix(1.0, cur_h, 0.36));
  let src_y = (q.y - y_min) / max(flow_h, 1e-4);

  if (src_x < -0.02 || src_x > 1.02 || src_y < -0.02 || src_y > 1.02) {
    return vec4f(0.04, 0.07, 0.14, shadow_a);
  }

  let mask_l = smoothstep(eff_left - px_x, eff_left + px_x, q.x);
  let mask_r = 1.0 - smoothstep(eff_right - px_x, eff_right + px_x, q.x);
  let mask_t = smoothstep(y_min - px_y, y_min + px_y, q.y);
  let mask_b = 1.0 - smoothstep(y_max - px_y, y_max + px_y, q.y);
  let neck_lip = 1.0 - smoothstep(anchor_flow - 14.0 / max(sz.y, 1.0), anchor_flow, q.y) * smoothstep(0.18, 0.45, p) * step(1.0, anchor_flow);

  let clamped = clamp(vec2f(src_x, src_y), vec2f(0.0), vec2f(1.0));
  let card_px = (clamped - vec2f(0.5)) * sz;
  let sdf = rounded_box_sdf(card_px, sz * 0.5, corner_px);
  let corner_mask = 1.0 - smoothstep(-0.75, 0.75, sdf);

  let end_fade = 1.0 - smoothstep(0.86, 1.0, p);
  let card_a = mask_l * mask_r * mask_t * mask_b * corner_mask * neck_lip * end_fade;
  if (card_a <= 0.001) {
    return vec4f(0.04, 0.07, 0.14, shadow_a);
  }

  // Clamp strictly inside [0, 1] card bounds so 2-tap cross-axis supersampling
  // never pulls outer shadow pixels across the dialog card's crisp border.
  let pad_x = 0.55 / max(sz.x, 1.0);
  let pad_y = 0.55 / max(sz.y, 1.0);
  let min_x = min(pad_x, 0.5);
  let max_x = max(1.0 - pad_x, 0.5);
  let min_y = min(pad_y, 0.5);
  let max_y = max(1.0 - pad_y, 0.5);

  let sample_dx = 0.35 / max(sz.x * span_x, 1.0);
  let cy = clamp(clamped.y, min_y, max_y);
  let uv0 = from_canonical(vec2f(clamp(clamped.x - sample_dx, min_x, max_x), cy), dir);
  let uv1 = from_canonical(vec2f(clamp(clamped.x + sample_dx, min_x, max_x), cy), dir);
  let c0 = sample_content(uv0);
  let c1 = sample_content(uv1);
  let card_rgb = mix(c0.rgb, c1.rgb, 0.5);

  let neck_shade = 1.0 - 0.055 * pinch * curve * (1.0 - 0.5 * (1.0 - slide));
  let shaded_rgb = card_rgb * neck_shade;

  let out_a = card_a + shadow_a * (1.0 - card_a);
  let out_rgb = (shaded_rgb * card_a + vec3f(0.04, 0.07, 0.14) * shadow_a * (1.0 - card_a)) / max(out_a, 1e-4);
  return vec4f(out_rgb, out_a);
}
`;

export const DIALOG_GENIE_OPEN_MS = 380;
export const DIALOG_GENIE_CLOSE_MS = 330;

const dialogShaderReady = signal(false);
const dialogShaderFailed = signal(false);

export const dialogGenieReady = () => dialogShaderReady();

export const dialogGenieActive = () =>
  !reduceAppMotion() &&
  shadersAvailable() &&
  dialogShaderReady() &&
  !dialogShaderFailed();

type GeniePhase = "opening" | "open" | "closing" | "closed";

export interface DialogGenieOptions {
  /** Dialog frame in window coordinates (reactive getter). */
  frame?: () => GenieBox;
  /** Optional explicit trigger point override (window coordinates). */
  anchor?: GeniePoint | null;
  cornerRadius?: number;
  openDuration?: number;
  closeDuration?: number;
}

export interface DialogGenieController {
  readonly active: () => boolean;
  readonly phase: () => GeniePhase;
  readonly warm: () => boolean;
  readonly closing: () => boolean;
  readonly trigger: GeniePoint | null;
  readonly progress: ReturnType<typeof createAnimatedValue>;
  readonly backdropOpacity: ReturnType<
    ReturnType<typeof createAnimatedValue>["interpolate"]
  >;
  readonly cornerRadius: number;
  resolveGeometry(measuredHeight?: number): ResolvedGenieGeometry;
  dismiss(complete: () => void): void;
  dispose(): void;
}

/**
 * Computes how far below a modal dialog (in points) the default fallback Genie
 * funnel sweeps when no pointer/button trigger anchor was captured.
 */
export function computeDialogDropPx(
  dialogBottomY: number,
  winHeight: number,
): number {
  const below = Math.max(0, winHeight - dialogBottomY - 14);
  return Math.round(Math.max(88, Math.min(180, below > 0 ? below : 120)));
}

/**
 * Resolves the Genie funnel direction (`DOWN`/`UP`/`RIGHT`/`LEFT`), canonical
 * anchor coordinates, and required `maxSampleOffset` for a dialog box and
 * trigger point in window coordinates.
 */
export function resolveDialogGenieGeometry(
  box: GenieBox,
  trigger: GeniePoint | null,
  win: { width: number; height: number },
): ResolvedGenieGeometry {
  const w = Math.max(box.width, 80);
  const h = Math.max(box.height, 80);
  const winW = Math.max(win.width, 1);
  const winH = Math.max(win.height, 1);

  if (!trigger) {
    const dropPx = computeDialogDropPx(box.top + h, winH);
    return {
      dir: 0,
      anchorCross: 0.5,
      anchorFlow: 1 + dropPx / h,
      overflowPx: dropPx + SHADOW_PAD_PX,
    };
  }

  // Clamp trigger to the window bounds and to the max shader overflow reach
  // around the dialog box so off-screen / extreme corner triggers still point
  // cleanly toward the clicked button without oversized GPU textures.
  const maxReach = MAX_OVERFLOW_PX - SHADOW_PAD_PX;
  const ax = Math.max(
    Math.max(0, box.left - maxReach),
    Math.min(Math.min(winW, box.left + w + maxReach), trigger.x),
  );
  const ay = Math.max(
    Math.max(0, box.top - maxReach),
    Math.min(Math.min(winH, box.top + h + maxReach), trigger.y),
  );

  // Normalized coordinates relative to the dialog box ([0..1] inside box).
  const u = (ax - box.left) / w;
  const v = (ay - box.top) / h;

  // Choose the natural Genie axis based on where the trigger lies relative to
  // the dialog's center (analogous to macOS Dock on Bottom / Top / Left / Right).
  const nx = (u - 0.5) * 2;
  const ny = (v - 0.5) * 2;

  let dir: GenieDirection;
  let anchorCross: number;
  let anchorFlow: number;

  if (Math.abs(nx) > Math.abs(ny)) {
    if (nx < 0) {
      dir = 3; // LEFT
      anchorCross = v;
      anchorFlow = 1 - u;
    } else {
      dir = 2; // RIGHT
      anchorCross = v;
      anchorFlow = u;
    }
  } else if (ny < 0) {
    dir = 1; // UP
    anchorCross = u;
    anchorFlow = 1 - v;
  } else {
    dir = 0; // DOWN
    anchorCross = u;
    anchorFlow = v;
  }

  // Ensure the shader's overflow canvas covers the entire path between the
  // dialog box and the trigger point (plus shadow headroom on all sides).
  const leftDist = Math.max(0, box.left - ax);
  const rightDist = Math.max(0, ax - (box.left + w));
  const topDist = Math.max(0, box.top - ay);
  const bottomDist = Math.max(0, ay - (box.top + h));
  const maxDist = Math.max(leftDist, rightDist, topDist, bottomDist);
  const overflowPx = Math.min(
    MAX_OVERFLOW_PX,
    Math.ceil(maxDist) + SHADOW_PAD_PX,
  );

  return {
    dir,
    anchorCross,
    anchorFlow: Math.max(0.06, anchorFlow),
    overflowPx,
  };
}

/**
 * Creates a per-dialog Apple Genie controller that snapshots the triggering
 * click/button position on mount and animates BOTH opening (from the trigger)
 * and closing (back into the exact same trigger).
 */
export function createDialogGenie(
  opts: DialogGenieOptions = {},
): DialogGenieController {
  const active = () => dialogGenieActive();
  const initialActive = active();
  const explicitAnchor = opts.anchor !== undefined;
  const triggerSig = signal<GeniePoint | null>(
    explicitAnchor ? (opts.anchor ?? null) : peekRecentGenieTrigger(),
  );
  const phase = signal<GeniePhase>(initialActive ? "opening" : "open");
  const warm = signal(false);
  const progress = createAnimatedValue(initialActive ? 1 : 0);

  const openDuration = opts.openDuration ?? DIALOG_GENIE_OPEN_MS;
  const closeDuration = opts.closeDuration ?? DIALOG_GENIE_CLOSE_MS;
  const cornerRadius = opts.cornerRadius ?? defaultCornerRadius;

  const backdropOpacity = progress.interpolate({
    inputRange: [0, 0.85, 1],
    outputRange: [1, 0.22, 0],
  });

  let generation = 0;
  let frameHandle: number | undefined;
  let pendingClose: (() => void) | undefined;

  const clearFrame = () => {
    if (frameHandle !== undefined) {
      cancelAnimationFrame(frameHandle);
      frameHandle = undefined;
    }
  };

  const afterFrames = (gen: number, count: number, fn: () => void) => {
    if (count <= 0) {
      if (gen === generation) fn();
      return;
    }
    frameHandle = requestAnimationFrame(() => {
      frameHandle = undefined;
      if (gen !== generation) return;
      afterFrames(gen, count - 1, fn);
    });
  };

  const finishClose = () => {
    const complete = pendingClose;
    pendingClose = undefined;
    complete?.();
  };

  const resolveGeometry = (measuredHeight?: number): ResolvedGenieGeometry => {
    const win = windowSize();
    const raw = opts.frame?.();
    const box: GenieBox = raw
      ? {
          left: raw.left,
          top: raw.top,
          width: raw.width,
          height: measuredHeight && measuredHeight > 0 ? measuredHeight : raw.height,
        }
      : {
          left: win.width * 0.2,
          top: win.height * 0.2,
          width: win.width * 0.6,
          height: measuredHeight && measuredHeight > 0 ? measuredHeight : win.height * 0.6,
        };
    return resolveDialogGenieGeometry(box, triggerSig(), win);
  };

  if (initialActive) {
    const gen = ++generation;
    afterFrames(gen, 2, () => {
      // Allow an async measure() kicked off by a keyboard-activated button
      // (Enter/Space on BaseButton) to latch in during pre-warm, then freeze
      // the anchor so both open and close return to the exact same origin.
      if (!explicitAnchor && !triggerSig()) {
        const latched = peekRecentGenieTrigger();
        if (latched) triggerSig.set(latched);
      }
      warm.set(true);
      void progress
        .timing(0, {
          duration: openDuration,
          easing: [0.16, 1, 0.3, 1],
        })
        .then(({ finished }) => {
          if (gen !== generation) return;
          if (finished) {
            progress.set(0);
            warm.set(false);
            phase.set("open");
          }
        });
    });
  }

  effect(() => {
    if (reduceAppMotion()) {
      clearFrame();
      ++generation;
      void progress.stop();
      progress.set(0);
      warm.set(false);
      phase.set("open");
      finishClose();
    }
  });

  const dismiss = (complete: () => void) => {
    if (pendingClose) return;
    const dismissAt = Date.now();
    if (!active()) {
      clearStaleTriggerAtOrBefore(dismissAt);
      complete();
      return;
    }
    clearFrame();
    const gen = ++generation;
    pendingClose = () => {
      clearStaleTriggerAtOrBefore(dismissAt);
      complete();
    };
    const wasOpen = phase() === "open";
    if (wasOpen) {
      progress.set(0);
    }
    phase.set("closing");
    const settleFrames = wasOpen ? 2 : 1;
    afterFrames(gen, settleFrames, () => {
      warm.set(true);
      void progress
        .timing(1, {
          duration: closeDuration,
          easing: [0.36, 0, 0.2, 1],
        })
        .then(({ finished }) => {
          if (gen !== generation) return;
          if (!finished) {
            pendingClose = undefined;
            return;
          }
          progress.set(1);
          phase.set("closed");
          afterFrames(gen, 1, () => finishClose());
        });
    });
  };

  const dispose = () => {
    clearFrame();
    pendingClose = undefined;
    ++generation;
    void progress.stop();
  };

  cleanup(dispose);

  return {
    active,
    phase,
    warm,
    closing: () => pendingClose !== undefined,
    get trigger() {
      return triggerSig();
    },
    progress,
    backdropOpacity,
    cornerRadius,
    resolveGeometry,
    dismiss,
    dispose,
  };
}

/**
 * Wraps a modal dialog card inside `<ShaderEffect>` so it emerges from and
 * collapses back into its triggering anchor point via GPU Apple Genie Effect,
 * while rendering 1:1 natively at rest.
 */
export function GenieDialogSurface(p: {
  genie: DialogGenieController;
  testID?: string;
  autoHeight?: boolean;
  fallbackOrigin?: string;
  fallbackScale?: number;
  fallbackOffsetY?: number;
  style?: ViewStyle;
  onLayout?: (e: any) => void;
  children?: JSX.Element;
}) {
  if (!p.genie.active()) {
    return (
      <OriginSpringSurface
        testID={p.testID}
        origin={p.fallbackOrigin ?? "center center"}
        fromScale={p.fallbackScale ?? 0.94}
        offsetY={p.fallbackOffsetY ?? 10}
        onLayout={p.onLayout}
        style={p.style}
      >
        {p.children}
      </OriginSpringSurface>
    );
  }
  const measuredHeight = signal(0);
  const shaderOn = () => p.genie.active() && p.genie.phase() !== "open";
  const hideUntilWarm = () =>
    shaderOn() && !p.genie.warm() && p.genie.phase() === "opening";
  const geom = () => p.genie.resolveGeometry(measuredHeight());

  return (
    <ShaderEffect
      source={shaderOn() ? DIALOG_GENIE_WGSL : undefined}
      progress={p.genie.progress}
      maxSampleOffset={shaderOn() ? geom().overflowPx : 0}
      uniforms={{
        params: [
          geom().dir,
          geom().anchorCross,
          geom().anchorFlow,
          p.genie.cornerRadius,
        ],
        neck: [NECK_WIDTH, SHADOW_PAD_PX, 0, 0],
      }}
      style={{
        ...(p.autoHeight
          ? { width: "100%" }
          : { flex: 1, minWidth: 0, minHeight: 0 }),
        backgroundColor: "transparent",
        ...(hideUntilWarm() ? { opacity: 0.001 } : undefined),
      }}
    >
      <View
        testID={p.testID}
        onTouchStartCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
        onTouchEndCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
        onMouseUp={(e) =>
          recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
        }
        onContextMenu={(e) =>
          recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
        }
        onLayout={(e) => {
          if (e.bounds.size.height > 0) {
            measuredHeight.set(e.bounds.size.height);
          }
          p.onLayout?.(e);
        }}
        style={p.style}
      >
        {p.children}
      </View>
    </ShaderEffect>
  );
}

/**
 * Hidden 1x1 pre-warmer mounted once inside the workbench so NSH opens its GPU
 * shader device and compiles `DIALOG_GENIE_WGSL` before the user opens their
 * first modal dialog. Renders once at startup, then idles at 0%.
 */
export function DialogGenieWarmup() {
  return (
    <If when={shadersAvailable()}>
      {() => (
        <View
          style={{
            position: "absolute",
            width: 1,
            height: 1,
            pointerEvents: "none",
          }}
        >
          <Shader
            source={WARMUP_WGSL}
            paused
            onReady={() => dialogShaderReady.set(true)}
            onError={() => dialogShaderFailed.set(true)}
            style={{ width: 1, height: 1 }}
          />
          <ShaderEffect
            source={DIALOG_GENIE_WGSL}
            progress={1}
            maxSampleOffset={0}
            uniforms={{
              params: [0, 0.5, 1.35, defaultCornerRadius],
              neck: [NECK_WIDTH, SHADOW_PAD_PX, 0, 0],
            }}
            style={{ width: 1, height: 1 }}
          >
            <View style={{ width: 1, height: 1 }} />
          </ShaderEffect>
        </View>
      )}
    </If>
  );
}
