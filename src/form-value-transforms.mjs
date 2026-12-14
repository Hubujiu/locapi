import { createHash } from "node:crypto";
import { base64EncodingPreflight } from "./base64-encoding-preflight.mjs";

export function applyFormBuiltin(value, { name, args }) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  switch (name) {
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
