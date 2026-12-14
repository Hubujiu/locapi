import { isUtf8 } from "node:buffer";
import { createRequire } from "node:module";
import {
  responseByteLimit,
  responseEncodings,
} from "./shared/http-response-encodings.js";
const require = createRequire(import.meta.url);
let iconvMod;
const loadIconv = () => (iconvMod ??= require("iconv-lite"));

const manualPreviews = new WeakMap();

export function captureManualResponseBytes(response, bytes) {
  if (bytes.length > responseByteLimit || response.rawBodyBase64 !== undefined)
    return;
  const type = String(response.headers?.["content-type"] || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const textType =
    !type ||
    type.startsWith("text/") ||
    /(?:[+/])(?:json|xml|javascript|x-javascript|x-www-form-urlencoded|graphql|yaml|x-yaml|ndjson|x-ndjson)$/.test(
      type,
    );
  const attachment = /^\s*attachment(?:\s*;|\s*$)/i.test(
    String(response.headers?.["content-disposition"] || ""),
  );
  // Only the live manual response receives presentation data and download bytes.
  if (type === "application/octet-stream" || (!textType && attachment)) {
    manualPreviews.set(response, {
      body: "",
      rawBodyBase64: bytes.toString("base64"),
      binaryDownload: true,
    });
  } else if (textType && bytes.length) {
    // Valid UTF-8 is losslessly reconstructible from the compatibility body.
    manualPreviews.set(response, {
      textPreviewBytes: isUtf8(bytes) ? true : bytes.toString("base64"),
    });
  }
}
export function manualResponsePreview(response) {
  return manualPreviews.get(response);
}
export function decodeResponseText(input) {
  const { encoding, base64 } = input || {};
  if (
    !responseEncodings.includes(encoding) ||
    typeof base64 !== "string" ||
    base64.length > Math.ceil(responseByteLimit / 3) * 4 ||
    base64.length % 4 !== 0
  )
    throw Error("响应编码或原始字节无效");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > responseByteLimit || bytes.toString("base64") !== base64)
    throw Error("响应字节超限或 Base64 无效");
  return { text: loadIconv().decode(bytes, encoding) };
}
