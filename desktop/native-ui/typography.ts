import { pixelRatio, platform, untracked } from "nsh";
import latinSans from "./fonts/IBMPlexSans-Var-Roman.woff2";
import "./fonts/IBMPlexSans-Var-Italic.woff2";
import chineseSans from "./fonts/IBMPlexSansSC-Regular.woff2";
import "./fonts/IBMPlexSansSC-Medium.woff2";
import "./fonts/IBMPlexSansSC-SemiBold.woff2";
import codeMono from "./fonts/JetBrainsMono-Variable.woff2";
import "./fonts/JetBrainsMono-Italic-Variable.woff2";

const quoteFamily = (name: string) =>
  /[\s,]/.test(name) && !/^['"].*['"]$/.test(name) ? `'${name}'` : name;

const stack = (families: readonly string[]) =>
  families.filter(Boolean).map(quoteFamily).join(", ");

const bundledUiFontFamily = stack([
  latinSans,
  chineseSans,
  "PingFang SC",
  "Hiragino Sans GB",
  "Microsoft YaHei UI",
  "Noto Sans CJK SC",
  "sans-serif",
]);

const windowsCrispUiFontFamily = stack([
  "Segoe UI",
  "Microsoft YaHei UI",
  latinSans,
  chineseSans,
  "sans-serif",
]);

const bundledCodeFontFamily = stack([
  codeMono,
  chineseSans,
  "PingFang SC",
  "Microsoft YaHei UI",
  "monospace",
]);

const windowsCrispCodeFontFamily = stack([
  "Consolas",
  "Cascadia Mono",
  "Microsoft YaHei UI",
  codeMono,
  chineseSans,
  "monospace",
]);

// On Windows at standard DPI (< 2x), DirectWrite renders text with grayscale
// symmetric antialiasing. Native Windows UI fonts (Segoe UI / Microsoft YaHei UI /
// Consolas) carry `gasp = 0x07` hints that disable vertical stroke smearing at
// 9-21 ppem and align metrics across Latin & CJK, whereas the bundled web fonts
// have `gasp = 0x0f` (vertical blur at all UI sizes) and zero hinting in the
// variable monospace font.
const preferWindowsCrispFonts = (ratio: number) =>
  platform.os === "windows" && ratio < 2;

export const resolveUiFontFamily = () =>
  preferWindowsCrispFonts(pixelRatio())
    ? windowsCrispUiFontFamily
    : bundledUiFontFamily;

export const resolveCodeFontFamily = () =>
  preferWindowsCrispFonts(pixelRatio())
    ? windowsCrispCodeFontFamily
    : bundledCodeFontFamily;

export const uiFontFamily = preferWindowsCrispFonts(untracked(pixelRatio))
  ? windowsCrispUiFontFamily
  : bundledUiFontFamily;

export const codeFontFamily = preferWindowsCrispFonts(untracked(pixelRatio))
  ? windowsCrispCodeFontFamily
  : bundledCodeFontFamily;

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
