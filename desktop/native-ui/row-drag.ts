import { createAnimatedValue } from "nsh";
import { reduceAppMotion } from "./Motion";

// The row follows both axes. Only its vertical travel determines the new order.
export const rowPanActivation = { activeOffsetX: 4, activeOffsetY: 4 };

export function createRowDragMotion() {
  const x = createAnimatedValue(0);
  const y = createAnimatedValue(0);
  function restore(axis: typeof x, animate: boolean) {
    if (!animate || reduceAppMotion()) {
      axis.set(0);
      return;
    }
    return axis.timing(0, { duration: 150, easing: "easeOut" });
  }
  return {
    pan: { x, y },
    transform: [{ translateX: x }, { translateY: y }],
    resetX: (animate: boolean) => restore(x, animate),
    reset(animate: boolean) {
      void restore(x, animate);
      return restore(y, animate);
    },
  };
}
