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

export const uiFontFamily = stack([
  latinSans,
  chineseSans,
  "PingFang SC",
  "Hiragino Sans GB",
  "Microsoft YaHei UI",
  "Noto Sans CJK SC",
  "sans-serif",
]);

export const codeFontFamily = stack([
  codeMono,
  chineseSans,
  "PingFang SC",
  "Microsoft YaHei UI",
  "monospace",
]);

export const uiFontSmoothing = "antialiased" as const;
export const codeFontFeatures = '"calt" 1, "liga" 1';
