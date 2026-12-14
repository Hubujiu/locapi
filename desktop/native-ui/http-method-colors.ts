import { colorScheme } from "nsh";
import { colors } from "./controls";

// Colors distinguish reads, writes, diagnostics, and resource-control operations.
const palette = new Map([
  ["GET", ["#047857", "#34d399"]],
  ["POST", ["#97520a", "#fbbf24"]],
  ["PUT", ["#1d4ed8", "#82b5ff"]],
  ["PATCH", ["#6d28d9", "#c4a5fa"]],
  ["DELETE", ["#b91c1c", "#fca5a5"]],
  ["COPY", ["#854e14", "#f9c488"]],
  ["HEAD", ["#0e7490", "#67e8f9"]],
  ["OPTIONS", ["#475569", "#b6c5db"]],
  ["LINK", ["#4338ca", "#a5b4fc"]],
  ["UNLINK", ["#9d174d", "#f9a8d4"]],
  ["PURGE", ["#a13a12", "#fdab7d"]],
  ["LOCK", ["#765908", "#f4d675"]],
  ["UNLOCK", ["#3f6212", "#bef264"]],
  ["PROPFIND", ["#0f766e", "#5eead4"]],
  ["VIEW", ["#6b4a75", "#e3b8f3"]],
]);

export function httpMethodColor(method?: string) {
  const key = method?.toUpperCase() ?? "";
  return (
    palette.get(key === "DEL" ? "DELETE" : key)?.[
      colorScheme() === "dark" ? 1 : 0
    ] ?? colors().secondary
  );
}
