const names = new Set(
  "boolean bool natural integer int float character char string str date time datetime now image img color hex rgb rgba hsl paragraph cparagraph sentence csentence word cword title ctitle first last name cfirst clast cname url protocol domain tld email ip region province city county zip capitalize upper lower pick d4 d6 d8 d12 d20 d100 guid uuid id".split(
    " ",
  ),
);
export function parseManualMockCall(token) {
  const match = /^@([a-z][a-z0-9]*)(?:\(([^()\r\n]{0,512})\))?$/i.exec(token);
  const name = match?.[1].toLowerCase();
  if (!names.has(name)) return null;
  const source = match[2]?.trim();
  let args = [];
  if (source) {
    try {
      args = JSON.parse("[" + source + "]");
    } catch {
      const words = source.split(",").map((x) => x.trim());
      if (!words.every((x) => /^[-\w .:#/]{1,128}$/.test(x))) return null;
      args = words.map((x) => (/^[+-]?\d+(?:\.\d+)?$/.test(x) ? Number(x) : x));
    }
  }
  if (
    args.length > 8 ||
    args.some(
      (x) =>
        !(
          (typeof x === "string" && x.length <= 256) ||
          typeof x === "boolean" ||
          (typeof x === "number" && Number.isSafeInteger(x))
        ),
    )
  )
    return null;
  return { name, args };
}
const nativeZero = new Set([
  "cfirst",
  "clast",
  "first",
  "last",
  "protocol",
  "tld",
  "ip",
  "region",
  "province",
  "zip",
  "hex",
  "rgb",
  "rgba",
  "hsl",
]);
const nativeFlags = new Set(["name", "cname", "city", "county"]);
const nativeStrings = new Set(["email", "domain", "url", "color"]);
const nativeColors = new Set([
  "navy",
  "blue",
  "aqua",
  "teal",
  "olive",
  "green",
  "lime",
  "yellow",
  "orange",
  "red",
  "maroon",
  "fuchsia",
  "purple",
  "silver",
  "gray",
  "black",
  "white",
]);
export function parseNativeMockLibrary(value) {
  if (typeof value !== "string") return null;
  const match = /^@([A-Za-z]+)(?:\(([\s\S]*)\))?$/.exec(value);
  if (
    !match ||
    ![nativeZero, nativeFlags, nativeStrings].some((set) => set.has(match[1]))
  )
    return null;
  if (Buffer.byteLength(value) > 1024) throw Error("原版库Mock表达式最多1KiB");
  let args;
  try {
    args = JSON.parse("[" + (match[2] || "") + "]");
  } catch {
    throw Error("原版库Mock参数必须是JSON字面量");
  }
  const name = match[1];
  if (
    (nativeZero.has(name) && args.length) ||
    (nativeFlags.has(name) &&
      (args.length > 1 || args.some((x) => typeof x !== "boolean")))
  )
    throw Error("原版库Mock参数不支持");
  if (
    nativeStrings.has(name) &&
    (args.length > (name === "url" ? 2 : 1) ||
      args.some(
        (x) =>
          typeof x !== "string" ||
          !x ||
          Buffer.byteLength(x) > 256 ||
          x.includes("@") ||
          /[\u0000-\u001f\u007f]/.test(x),
      ))
  )
    throw Error("原版库Mock仅支持有界字面字符串参数，不支持嵌套表达式");
  if (name === "color" && args.length && !nativeColors.has(args[0]))
    throw Error("原版颜色名称不支持");
  return { name, args };
}
