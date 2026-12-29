import { createRequire } from "node:module";
import { protocolPayload } from "./protocol-payload.mjs";
import { checkTCPProcessing } from "./shared/tcp-method-options.js";

const require = createRequire(import.meta.url);
const limit = 1024 * 1024;
const unescapeText = (value) =>
  value.replace(
    /\\([rntbf\\])/g,
    (_, key) =>
      ({ r: "\r", n: "\n", t: "\t", b: "\b", f: "\f", "\\": "\\" })[key],
  );

function encode(data, encoding) {
  if (encoding === "hex" || encoding === "base64")
    return protocolPayload({ encoding, data }).buffer;
  if (encoding === "utf8") return Buffer.from(data);
  const iconv = require("iconv-lite");
  const codec = encoding === "binary" ? "latin1" : encoding;
  if (!iconv.encodingExists(codec)) throw Error("当前编码不可用");
  const bytes = iconv.encode(data, codec);
  if (iconv.decode(bytes, codec) !== data)
    throw Error("所选编码不能无损表示当前请求内容");
  return bytes;
}

// Only change a method's outgoing bytes when its editor explicitly requested
// processing. Keep the resulting payload in the normal evidence/hash path.
export function formatTCPRequest(definition, processing) {
  checkTCPProcessing(processing);
  if (processing.encoding === "utf8" && !processing.request.length)
    return definition;
  const payload = protocolPayload(definition.message);
  if (payload.decode) throw Error("ISO 8583 请在域配置中设置编码和包头");
  if (
    processing.encoding !== "utf8" &&
    (payload.binary || definition.message?.format === "fixed")
  )
    throw Error("当前报文已设定字节格式，不能重复转换编码");
  let bytes =
    processing.encoding === "utf8"
      ? payload.buffer
      : encode(payload.buffer.toString("utf8"), processing.encoding);
  for (const { kind, value } of processing.request) {
    if (kind === "append") {
      const charset = ["base64", "hex"].includes(processing.encoding)
        ? "utf8"
        : processing.encoding;
      bytes = Buffer.concat([bytes, encode(unescapeText(value), charset)]);
    } else {
      const width = Number(value);
      const length = String(bytes.length);
      if (length.length > width) throw Error("包头字节长度不足");
      bytes = Buffer.concat([
        Buffer.from(length.padStart(width, "0"), "ascii"),
        bytes,
      ]);
    }
  }
  if (bytes.length > limit) throw Error("处理后报文超过 1 MiB");
  return {
    ...definition,
    message: { encoding: "base64", data: bytes.toString("base64") },
  };
}

// The original body and captured bytes are always retained, including when
// a display conversion fails.
export async function formatTCPResponse(base64, steps) {
  try {
    let data = Buffer.from(base64, "base64");
    for (const { kind, value } of steps) {
      if (kind === "strip") {
        if (Number(value) > data.length)
          throw Error("包头长度超过返回报文长度");
        data = data.subarray(Number(value));
      } else if (kind === "trim") {
        let end = data.length;
        while (end && (data[end - 1] === 10 || data[end - 1] === 13)) end--;
        data = data.subarray(0, end);
      } else if (kind === "xml") {
        const { xmlJSONPreview } = await import("./xml-extraction.mjs");
        data = Buffer.from(await xmlJSONPreview(data.toString("utf8")));
      }
    }
    return {
      processedBody: new TextDecoder("utf-8", { fatal: true }).decode(data),
    };
  } catch (error) {
    return { processingError: String(error.message || error).slice(0, 500) };
  }
}
