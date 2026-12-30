import {
  workbenchLanguageKey,
  workbenchLanguages,
} from "./workbench-locale.js";
import { fontScaleKey, validatedFontScale } from "./appearance-font-scale.js";
import {
  newHTTPTimeoutKey,
  validateNewHTTPTimeout,
  readNewHTTPRedirect,
} from "./send-settings.js";
import { afterSendResponseKey } from "./after-send-settings.js";
import { readWorkbenchSettings } from "./workbench-preference-model.js";
import { sidebarWidthLimit } from "./workbench-geometry.js";

const sidebarWidthKey = "api-sidebar-width";
// Keep the existing key so selections made before this applied app-wide still work.
export const motionPreference = "appearance-tab-motion";
function normalizeSidebarWidth(value) {
  if (!/^\d{3}$/.test(value ?? "")) return;
  const width = Number(value);
  if (width >= 124 && width <= sidebarWidthLimit) return String(width);
}

const choice =
  (...values) =>
  (value) =>
    values.includes(value) ? value : undefined;
const boolean = choice("true", "false");
const switchValue = choice("on");
const preferences = new Map([
  [
    motionPreference,
    (value) => {
      if (value === "off") return value;
      if (value === "system" || value === "spring") return "system";
    },
  ],
  [workbenchLanguageKey, choice(...workbenchLanguages)],
  ["theme", choice("light", "dark")],
  ["send-recognize-mock", choice("off")],
  ["send-jsonify", switchValue],
  ["notify-updates", switchValue],
  ["redirect-limit", choice("1", "2", "3", "4", "5")],
  ["desktop-close-mode", choice("tray", "quit")],
  ["desktop-close-remember", boolean],
  ["response-layout", choice("stacked", "split")],
  ["hide-navigation", switchValue],
  ["request-form-column-type", choice("hidden")],
  ["request-form-column-description", choice("hidden")],
  ["request-form-column-media", choice("hidden")],
  [sidebarWidthKey, normalizeSidebarWidth],
  [fontScaleKey, (value) => validatedFontScale(value)?.toString()],
  [newHTTPTimeoutKey, (value) => validateNewHTTPTimeout(value)?.toString()],
  [
    "new-http-redirect",
    (value) =>
      readNewHTTPRedirect({ getItem: () => value })?.maxHops.toString(),
  ],
  [afterSendResponseKey, switchValue],
  ["after-send-example", choice("success", "failure")],
  ["after-send-pretty-response", choice("on", "off")],
  ["after-send-show-assertions", switchValue],
  [
    "local-api-workbench-defaults",
    (value) => {
      let raw;
      try {
        raw = JSON.parse(value);
      } catch {
        return;
      }
      if (raw && typeof raw === "object" && !Array.isArray(raw))
        return JSON.stringify(readWorkbenchSettings({ getItem: () => value }));
    },
  ],
]);

export function normalizeWorkbenchPreference(key, value) {
  const normalize = preferences.get(key);
  if (!normalize) return;
  if (value === null) return null;
  if (typeof value === "string" && value.length <= 2048)
    return normalize(value);
}

export async function restoreWorkbenchStorage(fallback, desktop, report) {
  if (!desktop?.readWorkbenchPreferences || !desktop?.writeWorkbenchPreference)
    return fallback;
  const values = new Map();
  try {
    for (const [key, raw] of Object.entries(
      await desktop.readWorkbenchPreferences(),
    )) {
      const value = normalizeWorkbenchPreference(key, raw);
      if (typeof value === "string") values.set(key, value);
    }
  } catch {
    report("无法读取应用偏好设置");
    return fallback;
  }
  const update = (key, value) => {
    const normalized = normalizeWorkbenchPreference(key, value);
    if (normalized === undefined) return;
    if (normalized === null) values.delete(key);
    else values.set(key, normalized);
    void desktop
      .writeWorkbenchPreference(key, normalized)
      .catch(() => report("应用偏好设置未保存"));
  };
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => update(key, String(value)),
    removeItem: (key) => update(key, null),
  };
}
