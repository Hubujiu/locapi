import { signal } from "nsh";
import { encodeTCPForm, tcpAuthoring } from "./tcp-fields";
import { wireMessage, wireTabTitles } from "../../src/shared/protocol-tab-model.js";
import type { RecordData } from "./workspace";

export type TCPMetadata = { parentId?: string; description?: string; textDelimiter?: boolean };
export type TCPParentDraft = {
  id: string;
  definition: () => RecordData;
  details: () => TCPMetadata;
  timeout: () => string;
  persisted: () => boolean;
  busy: () => boolean;
  accept: (before: RecordData, saved: RecordData) => void;
};

export const tcpCompletionChoices = [
  { value: "first-data", label: "收到数据即完成" },
  { value: "text", label: "包尾含特殊字符（文本报文）" },
  { value: "delimiter", label: "包尾含特殊字符（二进制报文）" },
  { value: "length-prefix", label: "包头 + 包体（包头存包体字节长度）" },
  { value: "fixed-length", label: "定长报文" },
  { value: "end", label: "等待服务端关闭" },
];

export const tcpTextDelimiters = [
  ["0a", "\\n", "换行符"],
  ["0d", "\\r", "回车符"],
  ["09", "\\t", "制表符"],
  ["08", "\\b", "退格符"],
  ["0c", "\\f", "换页符"],
  ["5c", "\\\\", "反斜杠"],
  ["0d0a", "\\r\\n", "回车换行"],
];

export const framedTCP = (mode?: string) =>
  mode === "delimiter" || mode === "length-prefix" || mode === "fixed-length";

export const tcpMessageFormats = [
  { value: "JSON", label: "JSON" },
  { value: "XML", label: "XML" },
  { value: "Text", label: "Text" },
  { value: "Hex", label: "Hex" },
  { value: "Base64", label: "Base64" },
];

function messageDraft(message: unknown, preferred?: string) {
  if (message && typeof message === "object" && !Array.isArray(message)) {
    const { format, fields, encoding, data, ...options } =
      message as RecordData;
    if (format === "fixed")
      return { format, body: JSON.stringify(fields, null, 2) };
    if (format === "delimited" || format === "iso8583")
      return {
        format,
        body: JSON.stringify(
          { ...(fields === undefined ? {} : { fields }), ...options },
          null,
          2,
        ),
      };
    if (encoding === "hex" || encoding === "base64")
      return {
        format: encoding === "hex" ? "Hex" : "Base64",
        body: String(data || ""),
      };
    return { format: "Text", body: String(data || "") };
  }
  return {
    format: preferred === "Text" || preferred === "JSON" ? preferred : "XML",
    body: typeof message === "string" ? message : "",
  };
}

export function createTCPWorkspace(
  definition: RecordData,
  persisted: boolean,
  metadata?: TCPMetadata,
  parent?: TCPParentDraft,
  editor?: RecordData,
  duplicateMethod = false,
) {
  const parentId = metadata?.parentId || parent?.id || "";
  const method = duplicateMethod || !!parentId || (persisted && !metadata);
  const authoring = tcpAuthoring(editor);
  const description = signal(metadata?.description || "");
  const originalMessage = messageDraft(
    definition.message,
    editor?.messageFormat,
  );
  const message = signal(originalMessage);
  const textDelimiter = signal(
    definition.completion === "delimiter" &&
      (metadata?.textDelimiter ?? parent?.details().textDelimiter ?? false) &&
      tcpTextDelimiters.some(([hex]) => definition.delimiterHex === hex),
  );
  return {
    ...authoring,
    method,
    textDelimiter,
    parentId,
    parent,
    description,
    persisted: signal(persisted),
    timeout: signal(String((definition.duration ?? 10000) / 1000)),
    panel: signal("message"),
    response: signal("result"),
    actual: signal<RecordData | null>(null),
    run: signal(""),
    stopping: signal(false),
    elapsed: signal<number | undefined>(undefined),
    message,
    payload() {
      const draft = message();
      const form = authoring.form();
      if (form && form.format === draft.format) encodeTCPForm(form);
      return draft.body === originalMessage.body &&
        draft.format === originalMessage.format
        ? definition.message
        : wireMessage(draft);
    },
    before: typeof editor?.before === "string" ? editor.before : "",
    after: signal(typeof editor?.after === "string" ? editor.after : ""),
    examples: signal<string[]>(
      Array.isArray(editor?.examples)
        ? editor.examples.filter((item: unknown) => typeof item === "string")
        : [],
    ),
    details: (): TCPMetadata => ({
      ...(parentId ? { parentId } : { description: description() }),
      ...(textDelimiter() ? { textDelimiter: true } : {}),
    }),
  };
}

export function tcpScripts(before: string, after: string) {
  if (before.length > 100000 || after.length > 100000)
    throw Error("协议脚本最多支持 100000 字符");
  return before.trim() || after.trim()
    ? { version: 1, before, after }
    : undefined;
}

export function tcpDefinition(
  fields: RecordData,
  timeout: string,
  method: boolean,
): RecordData {
  const url = fields.url.trim();
  const port = Number(fields.port);
  const duration = Math.round(Number(timeout) * 1000);
  if (
    !url ||
    /[\s/]/.test(url) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error("TCP连接地址或端口无效");
  if (!Number.isInteger(duration) || duration < 100 || duration > 30000)
    throw Error("连接超时须为 0.1 至 30 秒");
  const { delimiterHex, frameBytes, ...definition } = fields;
  const completion = fields.completion || "end";
  const prefixed = completion === "length-prefix";
  const lengthMode = prefixed || completion === "fixed-length";
  const bytes = Number(frameBytes);
  if (
    lengthMode &&
    (!/^\d+$/.test(String(frameBytes)) || bytes < 1 || bytes > (prefixed ? 4 : 1048576))
  )
    throw Error(prefixed ? "包头字节长度须为 1 至 4" : "报文字节长度须为 1 至 1048576");
  if (
    completion === "delimiter" &&
    (typeof delimiterHex !== "string" ||
      !/^(?:[0-9a-fA-F]{2}){1,64}$/.test(delimiterHex))
  )
    throw Error("TCP 结束标记须为1至64字节的完整十六进制文本");
  return {
    ...definition,
    url,
    port,
    duration,
    name: fields.name.trim() || wireTabTitles[method ? "tcp-method" : "tcp"],
    completion,
    ...(lengthMode ? { frameBytes: bytes } : {}),
    ...(completion === "delimiter"
      ? { delimiterHex: delimiterHex.toLowerCase() }
      : {}),
  };
}
