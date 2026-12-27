import { validDateFormat } from "./date-formats.js";

export const formHashAlgorithms = [
  "sha1",
  "sha224",
  "sha256",
  "sha384",
  "sha512",
];

export const formBuiltins = {
  md5: ["MD5 摘要"],
  lower: ["转小写"],
  length: ["数据长度"],
  substr: ["截取文本", "起始位置", "长度"],
  sha: ["SHA 摘要", "算法"],
  base64: ["Base64 编码"],
  unbase64: ["Base64 解码"],
  encodeURIComponent: ["URI 编码"],
  decodeURIComponent: ["URI 解码"],
  concat: ["后置拼接", "拼接文本"],
  lconcat: ["前置拼接", "拼接文本"],
  upper: ["转大写"],
  number: ["转换为数字"],
  padStart: ["在开头填充", "目标长度", "填充文本"],
  padEnd: ["在结尾填充", "目标长度", "填充文本"],
  format: ["格式化日期", "日期格式", "时区"],
};

const boundedInt = (text, low, high) =>
  /^-?\d+$/.test(text) && Number(text) >= low && Number(text) <= high;

export function validateFormTransforms(steps, namedCount = 0) {
  if (steps === undefined) return [];
  if (!Array.isArray(steps) || steps.length + namedCount > 10)
    throw Error("动态值最多10个处理函数");
  for (const step of steps) {
    if (step?.kind === "custom") {
      if (
        typeof step.name !== "string" ||
        !/^[A-Za-z0-9_$]+$/.test(step.name) ||
        step.name.length > 200
      )
        throw Error("请选择自定义函数");
      continue;
    }
    if (step?.kind !== "builtin" || !Object.hasOwn(formBuiltins, step.name))
      throw Error("内置处理函数无效");
    const { name, args } = step;
    if (
      !Array.isArray(args) ||
      args.length !== formBuiltins[name].length - 1 ||
      args.some(
        (arg) =>
          typeof arg !== "string" ||
          new TextEncoder().encode(arg).length > 65536,
      )
    )
      throw Error("处理函数入参无效");
    if (name === "sha" && !formHashAlgorithms.includes(args[0]))
      throw Error("SHA 算法无效");
    if (name === "format" && !validDateFormat(args[0], args[1]))
      throw Error("日期格式或时区无效");
    if (
      name === "substr" &&
      (!boundedInt(args[0], -65536, 65536) ||
        (args[1] !== "" && !boundedInt(args[1], 0, 65536)))
    )
      throw Error(
        "截取起点须在 -65536 至 65536 之间，长度须在 0 至 65536 之间",
      );
    if (
      ["padStart", "padEnd"].includes(name) &&
      (!boundedInt(args[0], 0, 4096) ||
        new TextEncoder().encode(args[1]).length > 64)
    )
      throw Error("填充长度须在 0 至 4096 之间，填充文本最多64字节");
  }
  return steps;
}
