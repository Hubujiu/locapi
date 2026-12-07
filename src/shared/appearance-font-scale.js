export const baseFontScale = 100;
export const minFontScale = 80;
export const maxFontScale = 120;
export const fontScaleStep = 10;
export const fontScaleKey = "appearance-font-scale";

export function validatedFontScale(value) {
  const raw = String(value ?? "").trim();
  if (!/^\d+$/.test(raw)) return null;
  const candidate = Number(raw);
  return candidate >= minFontScale &&
    candidate <= maxFontScale &&
    candidate % fontScaleStep === 0
    ? candidate
    : null;
}

export function readFontScale(storage) {
  return validatedFontScale(storage.getItem(fontScaleKey)) ?? baseFontScale;
}
