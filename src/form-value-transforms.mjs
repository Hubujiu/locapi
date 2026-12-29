import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { base64EncodingPreflight } from "./base64-encoding-preflight.mjs";
import { validDateFormat } from "./shared/date-formats.js";

const require = createRequire(import.meta.url);
function dateValue(value, [pattern, offset]) {
  if (!validDateFormat(pattern, offset)) throw Error("日期格式或时区无效");
  const moment = require("moment");
  const text = String(value);
  const date = /^\d{10}$/.test(text)
    ? moment.unix(Number(text)).utc()
    : /^\d{13}$/.test(text)
      ? moment.utc(Number(text))
      : text.length <= 64 && /^\d{4}-\d\d-\d\d(?:[ T]|$)/.test(text)
        ? moment.utc(text, moment.ISO_8601, true)
        : null;
  if (!date?.isValid()) throw Error("请使用 ISO 日期时间或秒、毫秒时间戳");
  return date.utcOffset(offset).format(pattern);
}

export function applyFormBuiltin(value, { name, args }) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  switch (name) {
    case "format":
      return dateValue(value, args);
    case "md5":
    case "sha":
      return createHash(name === "md5" ? name : args[0])
        .update(text)
        .digest("hex");
    case "lower":
      return text.toLowerCase();
    case "upper":
      return text.toUpperCase();
    case "length":
      return typeof value === "string"
        ? [...text].length
        : Array.isArray(value)
          ? value.length
          : value && typeof value === "object"
            ? Object.keys(value).length
            : 0;
    case "substr":
      return text.substr(
        Number(args[0]),
        args[1] === "" ? undefined : Number(args[1]),
      );
    case "base64":
      base64EncodingPreflight(text);
      return Buffer.from(text, "utf8").toString("base64");
    case "unbase64": {
      const normalized = text
        .replace(/[\t\n\r ]/g, "")
        .replace(/-/g, "+")
        .replace(/_/g, "/");
      const bytes = Buffer.from(normalized, "base64");
      if (
        bytes.toString("base64").replace(/=+$/, "") !==
          normalized.replace(/=+$/, "") ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)
      )
        throw Error("无效的 Base64 文本");
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    case "encodeURIComponent":
      return encodeURIComponent(text);
    case "decodeURIComponent":
      return decodeURIComponent(text);
    case "concat":
      return text + args[0];
    case "lconcat":
      return args[0] + text;
    case "number":
      return Number(value);
    case "padStart":
      return text.padStart(Number(args[0]), args[1] || " ");
    case "padEnd":
      return text.padEnd(Number(args[0]), args[1] || " ");
    default:
      throw Error("内置处理函数无效");
  }
}
