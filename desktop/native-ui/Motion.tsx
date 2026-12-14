import {
  View,
  cleanup,
  createMotion,
  effect,
  reduceMotion as systemReduceMotion,
  signal,
  type JSX,
  type MotionSpring,
  type ViewStyle,
} from "nsh";

export { motionPreference } from "../../src/shared/workbench-storage.js";
const motionOff = signal(false);
export function setAppMotionMode(value: unknown) {
  motionOff.set(value === "off");
}
export const reduceAppMotion = () => motionOff() || systemReduceMotion();

export const SPRING_SNAPPY: MotionSpring = {
  stiffness: 485,
  damping: 37,
  mass: 1,
};
export const SPRING_SMOOTH: MotionSpring = {
  stiffness: 350,
  damping: 35,
  mass: 1,
};
export const SPRING_BOUNCY: MotionSpring = {
  stiffness: 376,
  damping: 28,
  mass: 1,
};

export const pressSpring = "spring(485, 37)" as const;
export const toggleSpring = "spring(490, 30)" as const;
export const easeOut = "cubic-bezier(0.2, 0.85, 0.25, 1)" as const;

/**
 * Wraps a pane or section so every switch enters with a smooth physical spring
 * from its directional origin (up/down/left/right) and slight origin scale.
 */
export function SpringStage(p: {
  stageKey: () => string | number;
  direction?: () => -1 | 0 | 1;
  axis?: "x" | "y";
  scale?: number;
  distance?: number;
  origin?: string;
  spring?: MotionSpring;
  style?: ViewStyle;
  children?: JSX.Element;
}) {
  const motion = createMotion();
  let lastKey: string | number | undefined;
  let initialized = false;
  cleanup(() => motion.stop());

  effect(() => {
    const nextKey = p.stageKey();
    const reduced = reduceAppMotion();
    if (!initialized) {
      initialized = true;
      lastKey = nextKey;
      return;
    }
    if (reduced) {
      lastKey = nextKey;
      motion.reset();
      return;
    }
    if (nextKey === lastKey) return;
    lastKey = nextKey;
    const dir = p.direction ? p.direction() : 1;
    const dist = (p.distance ?? 10) * (dir === 0 ? 0.65 : dir);
    const startScale = p.scale ?? 0.995;
    const axis = p.axis || "y";
    motion.stop();
    motion.opacity.set(0.35);
    motion.scale.set(startScale);
    if (axis === "x") {
      motion.translateX.set(dist);
      motion.translateY.set(0);
    } else {
      motion.translateY.set(dist);
      motion.translateX.set(0);
    }
    void motion.play({
      keyframes: {
        opacity: [0.35, 1],
        scale: [startScale, 1],
        translateX: [axis === "x" ? dist : 0, 0],
        translateY: [axis === "y" ? dist : 0, 0],
      },
      spring: p.spring || SPRING_SMOOTH,
    });
  });

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        transformOrigin: p.origin || "center center",
        ...motion.style,
        ...p.style,
      }}
    >
      {p.children}
    </View>
  );
}

/**
 * Origin-anchored spring scaling surface for dialogs, menus, and popovers.
 * Enters immediately with a spring pop from its anchor origin.
 */
export function OriginSpringSurface(p: {
  origin?: string;
  fromScale?: number;
  offsetY?: number;
  offsetX?: number;
  spring?: MotionSpring;
  onEntered?: () => void;
  disabled?: boolean;
  testID?: string;
  style?: ViewStyle;
  onLayout?: (e: any) => void;
  children?: JSX.Element;
}) {
  if (p.disabled) {
    return (
      <View testID={p.testID} onLayout={p.onLayout} style={p.style}>
        {p.children}
      </View>
    );
  }
  const fromScale = p.fromScale ?? 0.95;
  const offsetY = p.offsetY ?? 6;
  const offsetX = p.offsetX ?? 0;
  const reduced = reduceAppMotion();
  const motion = createMotion(reduced ? undefined : {
    initial: { opacity: 0, scale: fromScale, translateX: offsetX, translateY: offsetY },
  });
  if (!reduced) {
    void motion.play({
      keyframes: {
        opacity: [0, 1],
        scale: [fromScale, 1],
        translateX: [offsetX, 0],
        translateY: [offsetY, 0],
      },
      spring: p.spring || SPRING_BOUNCY,
    }).then(({ finished }) => {
      if (finished) p.onEntered?.();
    });
  }
  effect(() => {
    if (reduceAppMotion()) motion.reset();
  });
  cleanup(() => motion.stop());
  return (
    <View
      testID={p.testID}
      onLayout={p.onLayout}
      style={{
        transformOrigin: p.origin || "center center",
        ...p.style,
        ...motion.style,
      }}
    >
      {p.children}
    </View>
  );
}

export function createDrawerMotion(enterDistance: number, exitDistance: () => number, duration: number) {
  const entered = signal(reduceAppMotion());
  const motion = createMotion(entered() ? undefined : {
    initial: { translateX: enterDistance },
  });
  if (!entered()) {
    void motion.play({
      keyframes: { translateX: [enterDistance, 0] },
      duration,
      easing: [0.32, 0.72, 0, 1],
    }).then(({ finished }) => {
      if (finished) entered.set(true);
    });
  }
  let close: (() => void) | undefined;

  function finish() {
    const complete = close;
    close = undefined;
    complete?.();
  }

  effect(() => {
    if (reduceAppMotion()) {
      motion.reset();
      entered.set(true);
      finish();
    }
  });
  cleanup(() => {
    close = undefined;
    motion.stop();
  });

  return {
    style: motion.style,
    entered,
    closing: () => close !== undefined,
    dismiss(complete: () => void) {
      if (close) return;
      if (reduceAppMotion()) {
        complete();
        return;
      }
      close = complete;
      void motion.translateX.timing(exitDistance(), { duration: 180, easing: "easeIn" })
        .then(({ finished }) => {
          if (close !== complete) return;
          if (finished) finish();
          else close = undefined;
        });
    },
  };
}
