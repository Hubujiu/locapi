import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let sseMod;
const loadSSE = () => (sseMod ??= require("eventsource-parser"));
export function assertSSEHandshake(response) {
  if (response.status !== 200) {
    throw Error(`服务端返回 HTTP ${response.status}，SSE 连接需要 HTTP 200`);
  }
  const type = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (type === "text/event-stream") return "sse";
  if (type === "application/x-ndjson" || type === "application/ndjson")
    return "ndjson";
  const problem = type
    ? `响应类型为 ${type}`
    : "响应缺少 Content-Type";
  throw Error(
    `${problem}，SSE 连接需要 text/event-stream 或 application/x-ndjson`,
  );
}

export function boundedNDJSONParser(
  onEvent,
  { maxWireBytes = 1024 * 1024 } = {},
) {
  let bytes = 0;
  let buffer = "";
  let finished = false;
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

  const emitLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, "");
    if (!line.trim()) return;
    if (Buffer.byteLength(line) > 1024 * 1024)
      throw Error("单个 SSE 事件超过 1 MiB");
    onEvent({ event: "message", id: "", data: line });
  };

  return {
    feed(chunk) {
      if (finished) throw Error("SSE 解析器已结束");
      bytes += chunk.byteLength;
      if (bytes > maxWireBytes) throw Error("SSE 事件流超过字节上限");
      buffer += decoder.decode(chunk, { stream: true });
      if (Buffer.byteLength(buffer) > 1024 * 1024)
        throw Error("单个 SSE 事件超过 1 MiB 缓冲限制");
      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        emitLine(line);
        newlineIndex = buffer.indexOf("\n");
      }
    },
    finish() {
      if (finished) return;
      finished = true;
      buffer += decoder.decode();
      if (buffer.trim()) emitLine(buffer);
      buffer = "";
    },
  };
}
// One parser and UTF-8 decoder per explicit connection. There is no reconnect,
// redirect, credential forwarding or shared Last-Event-ID state in this adapter.
export function boundedSSEParser(onEvent, { maxWireBytes = 1024 * 1024 } = {}) {
  let bytes = 0,
    lastId = "",
    retry,
    finished = false;
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const parser = loadSSE().createParser({
    maxBufferSize: 1024 * 1024,
    onId(id) {
      lastId = id;
    },
    onRetry(value) {
      if (Number.isSafeInteger(value) && value >= 0) retry = value;
    },
    onError(error) {
      if (error.type === "max-buffer-size-exceeded")
        throw Error("单个 SSE 事件超过 1 MiB 缓冲限制");
    },
    onEvent(event) {
      const value = {
        event: event.event || "message",
        id: lastId,
        data: event.data,
        ...(retry !== undefined ? { retry } : {}),
      };
      if (
        Buffer.byteLength(value.data) +
          Buffer.byteLength(value.id) +
          Buffer.byteLength(value.event) >
        1024 * 1024
      )
        throw Error("单个 SSE 事件超过 1 MiB");
      onEvent(value);
    },
  });
  return {
    feed(chunk) {
      if (finished) throw Error("SSE 解析器已结束");
      bytes += chunk.byteLength;
      if (bytes > maxWireBytes) throw Error("SSE 事件流超过字节上限");
      parser.feed(decoder.decode(chunk, { stream: true }));
    },
    finish() {
      if (finished) return;
      finished = true;
      parser.feed(decoder.decode());
      // EOF is not an event delimiter. Discard unfinished data, do not invent
      // a final blank line or dispatch a partially received event.
      parser.reset();
    },
  };
}
export function sseEventText(event) {
  return `event: ${event.event}\nid: ${event.id}\n${event.data
    .split("\n")
    .map((line) => "data: " + line)
    .join("\n")}`;
}
