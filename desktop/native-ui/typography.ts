import { platform } from "nsh";
import geist from "./fonts/Geist.woff2";
import geistMono from "./fonts/GeistMono.woff2";

const quoteFamily = (name: string) =>
  /[\s,]/.test(name) && !/^['"].*['"]$/.test(name) ? `'${name}'` : name;

const stack = (families: readonly string[]) =>
  families.filter(Boolean).map(quoteFamily).join(", ");

// Latin and digits use the first face. Chinese uses the same face in UI and code.
const chinese = ["Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC"];
export const uiFontFamily = stack([geist, ...chinese, "sans-serif"]);
export const codeFontFamily = stack([geistMono, ...chinese, "monospace"]);

export const uiFontSmoothing =
  platform.os === "macos" ? ("antialiased" as const) : ("auto" as const);
export const codeFontFeatures = '"calt" 1, "liga" 1';

/**
 * Computes a clip-safe line height for `<Text>` views. NSH clips each `<Text>`
 * to its laid-out bounds and snaps baselines to whole device pixels, so tight
 * line heights or fractional baseline shifts can slice descenders (`g`, `p`,
 * `y`) or tall CJK glyphs unless vertical headroom is guaranteed.
 */
export function safeLineHeight(fontSize: number, requested?: number) {
  const minimum = Math.max(fontSize + 5, Math.ceil(fontSize * 1.42));
  return requested && requested > 0 ? Math.max(requested, minimum) : minimum;
}
