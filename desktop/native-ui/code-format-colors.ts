import { colorScheme } from "nsh";
import { colors } from "./theme";

// Match format names from the body, response, schema and code generators.
const palette = new Map<string, readonly [string, string]>();
function group(names: string[], light: string, dark: string) {
  for (const name of names) palette.set(name, [light, dark]);
}
group(["json", "json-schema", "schema", "cjson"], "#08735d", "#6ed6bd");
group(["xml", "php", "kotlin", "csharp", "scala3"], "#7441ac", "#c6a3fa");
group(["html", "java", "swift", "ocaml", "rust"], "#ae431f", "#ffa17e");
group(["sql", "mysql", "ddl", "go", "clojure"], "#096c83", "#62d2ec");
group(["javascript", "python", "yaml"], "#895800", "#ffca69");
group(["typescript", "c", "cpp", "r", "powershell", "objective-c"], "#265ba5", "#91baff");
group(["bash", "shell", "node", "http"], "#3e7127", "#a1d98a");
group(["graphql", "ruby", "dart"], "#a63068", "#ff96bc");

export function codeFormatColor(value: string) {
  const key = value.toLowerCase();
  const pair = palette.get(key.startsWith("typescript") ? "typescript" : key);
  return pair?.[colorScheme() === "dark" ? 1 : 0] ?? colors().secondary;
}
