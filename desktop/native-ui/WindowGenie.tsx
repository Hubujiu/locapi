import {
  Shader,
  ShaderEffect,
  View,
  cleanup,
  createAnimatedValue,
  effect,
  platform,
  shadersAvailable,
  signal,
  type Bounds,
  type JSX,
} from "nsh";
import { windowState } from "nsh/desktop";
import { reduceAppMotion } from "./Motion";
import { colors } from "./controls";

export type GenieTarget = "taskbar" | "tray";
type GeniePhase = "open" | "expanding" | "collapsing" | "collapsed";

const WARMUP_WGSL = `
fn shade(uv: vec2f) -> vec4f {
  return vec4f(0.0);
}
`;

/**
 * Apple macOS Genie Effect (神奇缩放效果) WGSL fragment shader.
 *
 * `nsh.progress` runs from 0.0 (normal full window) to 1.0 (fully collapsed
 * into the dock/taskbar/tray anchor point along the bottom edge).
 *
 * Phase 1 (0.00 -> 0.48): Side edges bend smoothly along cosine S-curve rails
 * toward a narrow neck centered at `uniforms.anchorX` on the bottom edge.
 * Phase 2 (0.16 -> 1.00): The window slides down through the curved funnel so
 * its bottom pours into the target first while the title bar follows behind.
 */
export const GENIE_WGSL = `
struct Uniforms {
  anchorX: f32,
  neckWidth: f32,
  cornerRadius: f32,
  pad: f32,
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

fn shade(uv: vec2f) -> vec4f {
  let p = clamp(nsh.progress, 0.0, 1.0);
  if (p >= 0.999) {
    return vec4f(0.0);
  }
  if (p <= 0.0005) {
    return sample_content(uv);
  }

  let pinch = ease_in_out_cubic(p / 0.48);
  let slide = ease_in_out_cubic((p - 0.16) / 0.84);

  let y_top = slide;
  if (uv.y < y_top - 0.006 || uv.y > 1.002) {
    return vec4f(0.0);
  }

  let half_neck = uniforms.neckWidth * 0.5;
  let anchor = clamp(uniforms.anchorX, half_neck + 0.02, 1.0 - half_neck - 0.02);
  let target_left = anchor - half_neck;
  let target_right = anchor + half_neck;

  let y_clamped = clamp(uv.y, 0.0, 1.0);
  let curve = 0.5 - 0.5 * cos(PI * pow(y_clamped, 0.92));

  let tail = smoothstep(0.75, 1.0, slide);
  let eff_left = mix(target_left * pinch * curve, anchor - half_neck * 0.35, tail * 0.55);
  let eff_right = mix(1.0 - (1.0 - target_right) * pinch * curve, anchor + half_neck * 0.35, tail * 0.55);

  let span_x = max(eff_right - eff_left, 1e-4);
  let src_x = (uv.x - eff_left) / span_x;

  let visible_h = max(1.0 - y_top, 1e-4);
  let flow_scale = mix(1.0, visible_h, 0.36);
  let src_y = (uv.y - y_top) / max(flow_scale, 0.22);

  if (src_x < -0.02 || src_x > 1.02 || src_y < -0.02 || src_y > 1.02) {
    return vec4f(0.0);
  }

  let px_x = 1.35 / max(nsh.size.x, 1.0);
  let px_y = 1.35 / max(nsh.size.y, 1.0);
  let mask_l = smoothstep(eff_left - px_x, eff_left + px_x, uv.x);
  let mask_r = 1.0 - smoothstep(eff_right - px_x, eff_right + px_x, uv.x);
  let mask_t = smoothstep(y_top - px_y, y_top + px_y, uv.y);
  let mask_b = 1.0 - smoothstep(1.0 - px_y, 1.0 + px_y, uv.y);

  let src_uv = clamp(vec2f(src_x, src_y), vec2f(0.0), vec2f(1.0));
  let src_px = (src_uv - vec2f(0.5)) * nsh.size;
  let sdf = rounded_box_sdf(src_px, nsh.size * 0.5, uniforms.cornerRadius);
  let corner_mask = 1.0 - smoothstep(-0.75, 0.75, sdf);

  let end_fade = 1.0 - smoothstep(0.88, 1.0, p);
  let alpha = mask_l * mask_r * mask_t * mask_b * corner_mask * end_fade;
  if (alpha <= 0.001) {
    return vec4f(0.0);
  }

  let sample_dx = 0.35 / max(nsh.size.x * span_x, 1.0);
  let c0 = sample_content(clamp(vec2f(src_x - sample_dx, src_y), vec2f(0.0), vec2f(1.0)));
  let c1 = sample_content(clamp(vec2f(src_x + sample_dx, src_y), vec2f(0.0), vec2f(1.0)));
  var col = mix(c0, c1, 0.5);

  let neck_shade = 1.0 - 0.06 * pinch * curve * (1.0 - 0.5 * (1.0 - slide));
  col = vec4f(col.rgb * neck_shade, col.a * alpha);
  return col;
}
`;

const COLLAPSE_DURATION_MS = 380;
const EXPAND_DURATION_MS = 420;
const LAUNCH_WARMUP_MS = 240;
const NECK_WIDTH = 0.058;
const WINDOW_CORNER_RADIUS = 10;

export interface WindowGenieController {
  readonly enabled: boolean;
  readonly phase: () => GeniePhase;
  readonly anchorX: () => number;
  readonly progress: ReturnType<typeof createAnimatedValue>;
  readonly shaderReady: () => boolean;
  readonly effectWarm: () => boolean;
  markShaderReady(): void;
  markShaderFailed(): void;
  rememberTrayAnchor(trayBounds?: Bounds | null, winBounds?: Bounds | null): number;
  collapse(target: GenieTarget, commit: () => void, customAnchorX?: number): void;
  expand(target?: GenieTarget, customAnchorX?: number): void;
  markCollapsed(target?: GenieTarget): void;
  expandOnLaunch(): void;
  dispose(): void;
}

export function createWindowGenie(enabled = platform.os === "windows"): WindowGenieController {
  const phase = signal<GeniePhase>("open");
  const anchorX = signal(0.5);
  const shaderReady = signal(false);
  const effectWarm = signal(false);
  const shaderFailed = signal(false);
  const progress = createAnimatedValue(0);

  let lastTrayAnchor = 0.92;
  let activeTarget: GenieTarget = "taskbar";
  let generation = 0;
  let frameHandle: number | undefined;
  let waitTimer: ReturnType<typeof setTimeout> | undefined;
  let waitingForLaunch = false;

  const clearScheduled = () => {
    if (frameHandle !== undefined) {
      cancelAnimationFrame(frameHandle);
      frameHandle = undefined;
    }
    if (waitTimer !== undefined) {
      clearTimeout(waitTimer);
      waitTimer = undefined;
    }
  };

  const canUseGpu = () =>
    shadersAvailable() && shaderReady() && !shaderFailed();

  const resolveAnchor = (target: GenieTarget, custom?: number) => {
    if (typeof custom === "number" && Number.isFinite(custom)) {
      return Math.max(0.08, Math.min(0.92, custom));
    }
    return target === "tray" ? lastTrayAnchor : 0.5;
  };

  const rememberTrayAnchor = (
    trayBounds?: Bounds | null,
    winBounds?: Bounds | null,
  ) => {
    if (trayBounds && winBounds && winBounds.size.width > 0) {
      const trayCenterX = trayBounds.origin.x + trayBounds.size.width / 2;
      const normalized =
        (trayCenterX - winBounds.origin.x) / winBounds.size.width;
      if (Number.isFinite(normalized)) {
        lastTrayAnchor = Math.max(0.08, Math.min(0.92, normalized));
      }
    }
    return lastTrayAnchor;
  };

  // Gives ShaderEffect two display frames to capture its children and draw its
  // first GPU frame when freshly mounted so expand never flashes unwarped
  // children and collapse begins on frame 0 without dropping early frames.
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

  const runExpand = (target: GenieTarget, customAnchorX?: number) => {
    clearScheduled();
    waitingForLaunch = false;
    const gen = ++generation;
    activeTarget = target;
    if (!enabled || reduceAppMotion()) {
      progress.set(0);
      effectWarm.set(false);
      phase.set("open");
      return;
    }
    anchorX.set(resolveAnchor(target, customAnchorX));
    const current = phase();
    if (current === "open" || current === "collapsed") {
      progress.set(1);
    }
    phase.set("expanding");
    const settleFrames = canUseGpu() && !effectWarm() ? 2 : 1;
    afterFrames(gen, settleFrames, () => {
      if (canUseGpu()) effectWarm.set(true);
      void progress
        .timing(0, {
          duration: EXPAND_DURATION_MS,
          easing: [0.16, 1, 0.3, 1],
        })
        .then(({ finished }) => {
          if (gen !== generation) return;
          if (finished) {
            progress.set(0);
            effectWarm.set(false);
            phase.set("open");
          }
        });
    });
  };

  const collapse = (
    target: GenieTarget,
    commit: () => void,
    customAnchorX?: number,
  ) => {
    if (phase() === "collapsing" && activeTarget === target) return;
    if (phase() === "collapsed") {
      commit();
      return;
    }
    clearScheduled();
    waitingForLaunch = false;
    const gen = ++generation;
    activeTarget = target;
    if (!enabled || reduceAppMotion()) {
      progress.set(0);
      effectWarm.set(false);
      phase.set("open");
      commit();
      return;
    }
    anchorX.set(resolveAnchor(target, customAnchorX));
    if (phase() === "open") {
      progress.set(0);
    }
    phase.set("collapsing");
    const settleFrames = canUseGpu() && !effectWarm() ? 2 : 1;
    afterFrames(gen, settleFrames, () => {
      if (canUseGpu()) effectWarm.set(true);
      void progress
        .timing(1, {
          duration: COLLAPSE_DURATION_MS,
          easing: [0.36, 0, 0.2, 1],
        })
        .then(({ finished }) => {
          if (gen !== generation) return;
          if (!finished) return;
          progress.set(1);
          phase.set("collapsed");
          // Let the fully transparent frame commit to the shader bitmap so
          // restoring from taskbar/tray never flashes an unwarped frame.
          afterFrames(gen, 1, () => commit());
        });
    });
  };

  const markCollapsed = (target: GenieTarget = "taskbar") => {
    if (!enabled || reduceAppMotion()) return;
    if (phase() === "collapsed" || phase() === "collapsing") return;
    clearScheduled();
    waitingForLaunch = false;
    ++generation;
    activeTarget = target;
    anchorX.set(resolveAnchor(target));
    progress.set(1);
    effectWarm.set(false);
    phase.set("collapsed");
  };

  const expandOnLaunch = () => {
    if (!enabled || reduceAppMotion()) return;
    if (shaderReady() || shaderFailed() || !shadersAvailable()) {
      runExpand("taskbar", 0.5);
      return;
    }
    waitingForLaunch = true;
    activeTarget = "taskbar";
    anchorX.set(0.5);
    progress.set(1);
    effectWarm.set(false);
    phase.set("collapsed");
    waitTimer = setTimeout(() => {
      waitTimer = undefined;
      if (!waitingForLaunch) return;
      runExpand("taskbar", 0.5);
    }, LAUNCH_WARMUP_MS);
  };

  const markShaderReady = () => {
    shaderReady.set(true);
    if (waitingForLaunch) {
      runExpand("taskbar", 0.5);
    }
  };

  const markShaderFailed = () => {
    shaderFailed.set(true);
    shaderReady.set(false);
    effectWarm.set(false);
    if (waitingForLaunch) {
      runExpand("taskbar", 0.5);
    }
  };

  const dispose = () => {
    clearScheduled();
    waitingForLaunch = false;
    ++generation;
    void progress.stop();
  };

  return {
    enabled,
    phase,
    anchorX,
    progress,
    shaderReady,
    effectWarm,
    markShaderReady,
    markShaderFailed,
    rememberTrayAnchor,
    collapse,
    expand: (target = "taskbar", customAnchorX) => runExpand(target, customAnchorX),
    markCollapsed,
    expandOnLaunch,
    dispose,
  };
}

export function WindowGenie(p: {
  controller: WindowGenieController;
  children?: JSX.Element;
}) {
  const { controller } = p;
  if (!controller.enabled) {
    return <>{p.children}</>;
  }

  effect(() => {
    if (reduceAppMotion() && controller.phase() !== "open") {
      controller.expand();
    }
  });
  cleanup(() => controller.dispose());

  const mode = () => windowState()?.mode ?? "normal";
  const rounded = () => mode() === "normal";
  const corner = () => (rounded() ? WINDOW_CORNER_RADIUS : 0);
  const genieActive = () =>
    !reduceAppMotion() && controller.phase() !== "open";
  const gpuActive = () =>
    genieActive() && shadersAvailable() && controller.shaderReady();
  const hideUntilWarm = () =>
    gpuActive() &&
    !controller.effectWarm() &&
    (controller.phase() === "expanding" || controller.phase() === "collapsed");

  // Graceful non-GPU fallback (e.g. software VM or headless tests):
  // scales smoothly toward the bottom anchor with opacity fade.
  const fallbackScaleX = controller.progress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1, 0.65, 0.14],
  });
  const fallbackScaleY = controller.progress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1, 0.72, 0.08],
  });
  const fallbackOpacity = controller.progress.interpolate({
    inputRange: [0, 0.8, 1],
    outputRange: [1, 0.5, 0],
  });

  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: "transparent" }}>
      {/* Pre-warms NSH's wgpu device and compiles GENIE_WGSL once on launch */}
      <If when={shadersAvailable()}>
        {() => (
          <>
            <Shader
              source={WARMUP_WGSL}
              paused
              onReady={() => controller.markShaderReady()}
              onError={() => controller.markShaderFailed()}
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                pointerEvents: "none",
              }}
            />
            <ShaderEffect
              source={GENIE_WGSL}
              progress={1}
              uniforms={{
                anchorX: 0.5,
                neckWidth: NECK_WIDTH,
                cornerRadius: 0,
                pad: 0,
              }}
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                pointerEvents: "none",
              }}
            >
              <View style={{ width: 1, height: 1 }} />
            </ShaderEffect>
          </>
        )}
      </If>
      <ShaderEffect
        source={gpuActive() ? GENIE_WGSL : undefined}
        progress={controller.progress}
        uniforms={{
          anchorX: controller.anchorX(),
          neckWidth: NECK_WIDTH,
          cornerRadius: corner(),
          pad: 0,
        }}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          backgroundColor: "transparent",
          ...(hideUntilWarm()
            ? { opacity: 0.001 }
            : genieActive() && !gpuActive()
              ? {
                  opacity: fallbackOpacity,
                  transformOrigin: `${Math.round(controller.anchorX() * 100)}% 100%`,
                  transform: [
                    { scaleX: fallbackScaleX },
                    { scaleY: fallbackScaleY },
                  ],
                }
              : undefined),
        }}
      >
        <View
          windows={genieActive() ? undefined : { backdrop: { material: "blur" } }}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            borderRadius: corner(),
            overflow: "hidden",
            borderWidth: rounded() ? 1 : 0,
            borderColor: colors().chromeBorder,
            backgroundColor: genieActive() ? colors().top : "transparent",
          }}
        >
          {p.children}
        </View>
      </ShaderEffect>
    </View>
  );
}
