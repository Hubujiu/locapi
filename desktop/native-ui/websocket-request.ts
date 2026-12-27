import { signal } from "nsh";
import { wireMessage } from "../../src/shared/protocol-tab-model.js";
import { wireHTTPHeaders, wireHTTPURL } from "../../src/shared/wire-http-model.js";
import type { RecordData } from "./workspace";

export const websocketFormats = ["Text", "JSON", "XML", "HTML", "Binary"] as const;
export const websocketEncodings = [
  { value: "Base64", label: "Base64" },
  { value: "Hex", label: "Hexadecimal" },
];
export function websocketLanguage(format: string) {
  switch (format) {
    case "JSON": return "json";
    case "XML": return "xml";
    case "HTML": return "html";
    default: return "text";
  }
}
export type WebSocketMessage = {
  name: string;
  format: string;
  body: string;
  requestSchema?: RecordData;
  response?: { body: string; format: string; schema?: RecordData };
};

export type WebSocketFields = {
  headers: string;
  query: string;
  cookies: string;
  subprotocols: string;
  timeout: string;
  retries: string;
  interval: string;
  size: string;
};

export const websocketDefaults = {
  timeout: "3000", retries: "0", interval: "1000", size: "1",
};

export function websocketLimits(fields: WebSocketFields) {
  function integer(value: string, min: number, max: number, label: string) {
    const n = Number(value);
    if (!/^\d+$/.test(value) || !Number.isInteger(n) || n < min || n > max)
      throw Error(label + "须为 " + min + " 至 " + max);
    return n;
  }
  const size = Number(fields.size);
  if (!Number.isFinite(size) || size < 0.001 || size > 1)
    throw Error("最大内容大小须为 0.001 至 1 MiB");
  return {
    handshakeTimeout: integer(fields.timeout, 100, 30000, "连接超时（毫秒）"),
    attempts: integer(fields.retries, 0, 10, "重连尝试次数"),
    interval: integer(fields.interval, 500, 60000, "重新连接间隔（毫秒）"),
    maxPayload: Math.floor(size * 1048576),
  };
}

function initialMessage(source: unknown): WebSocketMessage {
  if (source && typeof source === "object") {
    const body = source as RecordData;
    const format =
      body.encoding === "hex"
        ? "Hex"
        : body.encoding === "base64"
          ? "Base64"
          : "Text";
    return {
      name: "消息",
      format,
      body:
        format === "Text"
          ? JSON.stringify(source, null, 2)
          : String(body.data ?? ""),
    };
  }
  return { name: "消息", format: "Text", body: String(source ?? "") };
}

export function createWebSocketRequest(
  definition: RecordData,
  editor?: RecordData,
) {
  const messages = Array.isArray(editor?.messages)
    ? editor.messages.filter(
        (entry: RecordData) =>
          entry &&
          typeof entry.name === "string" &&
          typeof entry.body === "string" &&
          typeof entry.format === "string",
      )
    : [];
  return {
    panel: signal("message"),
    retrying: signal(false),
    response: signal("result"),
    actual: signal<RecordData | null>(null),
    operation: signal<"start" | "stop" | "">(""),
    refreshError: signal(""),
    activeMessage: signal(0),
    messages: signal<WebSocketMessage[]>(
      messages.length ? messages : [initialMessage(definition.message)],
    ),
    fields: signal<WebSocketFields>({
      ...websocketDefaults,
      ...Object.fromEntries(
        Object.keys(websocketDefaults)
          .filter((key) => typeof editor?.connection?.[key] === "string")
          .map((key) => [key, editor!.connection[key]]),
      ),
      headers: "",
      query: "",
      cookies: "",
      subprotocols:
        typeof editor?.subprotocols === "string" ? editor.subprotocols : "",
    }),
  };
}

export function websocketDefinition(
  draft: RecordData,
  fields: WebSocketFields,
  messages: WebSocketMessage[],
): RecordData {
  const { message, ...original } = draft;
  const first = messages[0];
  const stored = initialMessage(message);
  const existing =
    message !== undefined &&
    stored.body === first.body &&
    stored.format === first.format;
  return {
    ...original,
    url:
      draft.templateMode === "variables" && !fields.query.trim()
        ? draft.url.trim()
        : wireHTTPURL({ ...fields, address: draft.url }, "websocket"),
    ...(existing
      ? { message }
      : messages.some((entry) => entry.body)
        ? { message: wireMessage(first) }
        : {}),
  };
}

export function websocketSessionInput(
  definition: RecordData,
  fields: WebSocketFields,
  persisted: boolean,
  environmentId: string,
) {
  const headers = wireHTTPHeaders(fields, definition.handshake);
  const { handshakeTimeout, maxPayload } = websocketLimits(fields);
  const target: RecordData = persisted
    ? { definitionId: definition.id }
    : {
        type: "websocket",
        url:
          definition.templateMode === "variables" && !fields.query.trim()
            ? definition.url.trim()
            : wireHTTPURL({ ...fields, address: definition.url }, "websocket"),
        templateMode: definition.templateMode,
      };
  if (Object.keys(headers).length) target.headers = headers;
  if (handshakeTimeout !== 3000) target.handshakeTimeout = handshakeTimeout;
  if (maxPayload !== 1048576) target.maxPayload = maxPayload;
  if (fields.subprotocols.trim())
    target.protocols = fields.subprotocols
      .split(",")
      .map((entry) => entry.trim());
  if (definition.templateMode === "variables")
    target.environmentId = environmentId;
  return target;
}
