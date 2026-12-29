import { builtinVariable } from "./builtin-variables.mjs";
import { fieldExamples, isFieldVariable } from "./shared/mock-field-presets.js";
import { expression, nativeStringExpression } from "./mock-field-rules.mjs";

const examples = new Set(fieldExamples.map(({ key }) => key));
const aliases = {
  $randomAdjective: "$fakerjs.Hacker.adjective",
  $randomNoun: "$fakerjs.Hacker.noun",
  $randomVerb: "$fakerjs.Hacker.verb",
  $randomIngverb: "$fakerjs.Hacker.ingverb",
  $randomPhrase: "$fakerjs.Hacker.phrase",
  $randomAvatarImage: "$fakerjs.Image.avatar",
  $randomImageUrl: "$fakerjs.Image.url",
};

// Phrases are fixed suggestions, never script source. The existing expression
// and native parsers remain the only paths for function arguments.
export function createFieldPresets({ integer, pick, generate, native, now }) {
  let sequence = 0;
  const digits = (length) =>
    Array.from({ length }, () => integer(0, 9)).join("");
  const text = (length) =>
    Array.from({ length }, () => pick("山水春夏云月草花城市清晨晚风青海")).join(
      "",
    );
  function resolve(key, schema) {
    const variable = isFieldVariable(key);
    if (!variable && !examples.has(key)) throw Error("不支持的字段规则");
    if (variable) {
      switch (key) {
        case "$timestamp":
          return Math.floor(now() / 1000);
        case "$isoTimestamp":
          return new Date(now()).toISOString();
        case "$randomPhoneNumber":
          return digits(10);
        case "$randomPhoneNumberExt":
          return digits(10) + " x" + digits(4);
        case "$randomLocale":
          return pick(["zh-CN", "en-US", "fr-FR", "ja-JP", "de-DE"]);
        case "$randomCompanySuffix":
          return pick(["Inc", "LLC", "Ltd", "Group"]);
        case "$randomCreditCardMask":
          return "**** **** **** " + digits(4);
        case "$randomImageDataUri":
          return generate(expression("@image"), schema);
        case "$randomExampleEmail":
          return generate(expression("@email"), schema);
        case "$randomUrl":
          return generate(expression("@url"), schema);
      }
      if (key.startsWith("$randomLorem"))
        return builtinVariable(key.replace("Lorem", ""));
      if (/^\$random.*Image$/.test(key) && key !== "$randomAvatarImage") {
        const topic = key.slice(7, -5).toLowerCase();
        return (
          "https://example.test/images/" + topic + "/" + digits(4) + ".jpg"
        );
      }
      const value = builtinVariable(aliases[key] || key);
      if (value !== undefined) return value;
    }
    const call = variable ? "@" + key.slice(1) + "()" : key;
    const kind = call.slice(1, call.indexOf("("));
    switch (kind) {
      case "increment":
        return ++sequence;
      case "range":
        return Array.from({ length: 99 }, (_, i) => i + 1);
      case "empty":
        return "";
      case "cword":
        return text(integer(1, 4));
      case "csentence":
        return text(integer(8, 18)) + "。";
      case "character":
        return native(nativeStringExpression('@character("alpha")'), schema);
      case "string":
        return native(
          nativeStringExpression(
            '@string("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",1,10)',
          ),
          schema,
        );
      case "time":
      case "now":
        return native(
          nativeStringExpression(call.replaceAll("'", '"')),
          schema,
        );
      case "integer":
      case "natural":
      case "float":
      case "cparagraph":
      case "ctitle":
      case "telephone":
        return generate(expression(call), schema);
      default:
        return native(nativeStringExpression(call), schema);
    }
  }
  return (key, schema, type) => {
    const value = resolve(key, schema);
    if (value === undefined) throw Error("字段生成规则不可用");
    if (type === "string")
      return Array.isArray(value) ? JSON.stringify(value) : String(value);
    if (
      (type === "integer" || type === "number") &&
      typeof value === "string" &&
      /^-?\d+(?:\.\d+)?$/.test(value)
    )
      return Number(value);
    return value;
  };
}
