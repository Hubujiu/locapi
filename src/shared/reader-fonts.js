// Only the local reader can fetch assets. Offline exports remain self-contained.
export const readerFonts = [
  ["Inter", "Inter", "100 900", "normal"],
  ["Inter-Italic", "Inter", "100 900", "italic"],
  ["FiraCode", "Fira Code", "300 700", "normal"],
];
export const readerFontStyles = readerFonts
  .map(
    ([file, family, weight, style]) =>
      `@font-face{font-family:"${family}";src:url("/fonts/${file}.woff2") format("woff2");font-weight:${weight};font-style:${style};font-display:swap}`,
  )
  .join("\n");
