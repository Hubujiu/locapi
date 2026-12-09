export function formatFieldName(key, naming) {
  if (naming === "original") return key;
  const words = key
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .match(/[\p{L}\p{N}\p{M}]+/gu);
  if (!words) return key;
  const [first, ...rest] = words.map((word) => word.toLowerCase());
  if (naming === "snake") return [first, ...rest].join("_");
  const capitalized = (word) =>
    word.replace(/^./u, (letter) => letter.toUpperCase());
  if (naming === "pascal") return [first, ...rest].map(capitalized).join("");
  return first + rest.map(capitalized).join("");
}
