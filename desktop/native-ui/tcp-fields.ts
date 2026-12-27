import { signal } from "nsh";
import type { RecordData } from "./workspace";

export type TCPRow = {
  key: string;
  value: string;
  description: string;
  enabled: boolean;
  width: string;
  pad: string;
  align: "left" | "right";
  delimiter: string;
  number: string;
  profile?: RecordData;
};
export type TCPForm = {
  format: string;
  rows: TCPRow[];
  trailing: boolean;
  mti: string;
  profile?: RecordData;
};

export const tcpDelimiters = [
  [",", "逗号 (,)"], ["|", "竖线 (|)"], [";", "分号 (;)"], ["\t", "制表符 (\\t)"],
  [" ", "空格 (space)"], [":", "冒号 (:)"], ["\n", "换行符 (\\n)"],
  ["\r", "回车符 (\\r)"], ["\r\n", "换行回车组合 (\\r\\n)"],
];
export const tcpPads = [
  [" ", "空格 (space)"], ["0", "零 (0)"], ["#", "井号 (#)"], ["+", "加号 (+)"],
  ...tcpDelimiters.filter(([value]) => ![" ", "\r", "\r\n"].includes(value)),
];

export function blankTCPRow(): TCPRow {
  return {
    key: "", value: "", description: "", enabled: true, width: "", pad: " ",
    align: "left", delimiter: "", number: "",
  };
}

export function readTCPForm(format: string, text: string): TCPForm | undefined {
  if (!["fixed", "delimited", "iso8583"].includes(format)) return;
  const form: TCPForm = { format, rows: [], trailing: false, mti: "0200" };
  if (!text.trim()) return form;
  try {
    const data = JSON.parse(text);
    if (format === "fixed") {
      if (!Array.isArray(data) || data.some((item) => !item || typeof item.value !== "string" ||
        !Number.isInteger(item.width) || Object.keys(item).some((k) => !["value","width","pad","align"].includes(k)))) return;
      form.rows = data.map((item: RecordData) => ({ ...blankTCPRow(), ...item, width: String(item.width) }));
    } else if (format === "delimited") {
      if (!Array.isArray(data.fields) || typeof data.delimiter !== "string" ||
        data.fields.some((entry: unknown) => typeof entry !== "string") ||
        Object.keys(data).some((k) => !["fields","delimiter","trailing"].includes(k))) return;
      form.rows = data.fields.map((value: string) => ({ ...blankTCPRow(), value, delimiter: data.delimiter }));
      form.trailing = !!data.trailing;
    } else {
      if (!data.fields || !data.profile?.fields || typeof data.mti !== "string" ||
        Object.keys(data).some((k) => !["fields","profile","mti"].includes(k))) return;
      form.mti = data.mti;
      form.profile = data.profile;
      for (const [number, value] of Object.entries(data.fields)) {
        const profile = data.profile.fields[number];
        if (!profile || typeof value !== "string") return;
        form.rows.push({ ...blankTCPRow(), number, key: profile.name || "", value, profile });
      }
    }
    return form;
  } catch { return; }
}

export function encodeTCPForm(form: TCPForm, validate = true) {
  const active = form.rows.filter((entry) => entry.enabled);
  const stringify = (data: unknown) => JSON.stringify(data, null, 2);
  if (form.format === "fixed") {
    return stringify(active.map(({ width, pad, value, align }) => {
      if (validate && (!/^\d+$/.test(width) || Number(width) > 1048576))
        throw Error("请设置有效的定长规则");
      return { width: Number(width), pad, value, align };
    }));
  }
  if (form.format === "delimited") {
    const common = active[0]?.delimiter || "";
    const uniform = active.every(({ delimiter }) => delimiter === common);
    const fields = active.map(({ value, delimiter }, i) => value +
      (!uniform && (i < active.length - 1 || form.trailing) ? delimiter : ""));
    return stringify({ fields, delimiter: uniform ? common : "", trailing: uniform && form.trailing });
  }
  const specs = { ...form.profile?.fields };
  const values: RecordData = {};
  for (const entry of active) {
    const key = entry.number;
    if (!/^(?:[2-9]|[1-9]\d|1[01]\d|12[0-8])$/.test(key) || key === "65" || Object.hasOwn(values, key)) {
      if (validate) throw Error("请填写有效且不重复的 ISO 8583 域编号");
      continue;
    }
    values[key] = entry.value;
    specs[key] = { ...(entry.profile || { kind: "llvarText", length: 99 }), name: entry.key };
  }
  return stringify({ mti: form.mti, fields: values, profile: { ...form.profile, fields: specs } });
}

export type TCPProcessor = { kind: "append" | "prefix" | "strip" | "trim" | "xml"; value: string };
export type TCPProcessing = { encoding: string; request: TCPProcessor[]; response: TCPProcessor[] };
export function tcpAuthoring(editor?: RecordData) {
  const input = editor?.tcpProcessing;
  const processing = signal<TCPProcessing>({
    encoding: typeof input?.encoding === "string" ? input.encoding : "utf8",
    request: Array.isArray(input?.request) ? input.request : [],
    response: Array.isArray(input?.response) ? input.response : [],
  });
  const active = () => {
    const data = processing();
    return data.encoding !== "utf8" || data.request.length || data.response.length ? data : undefined;
  };
  const stored = editor?.tcpForm;
  const form = signal<TCPForm | undefined>(
    stored && Array.isArray(stored.rows) && stored.rows.every((r: RecordData) => r &&
      typeof r.key === "string" && typeof r.value === "string" &&
      typeof r.number === "string" && typeof r.delimiter === "string" &&
      typeof r.width === "string" && typeof r.description === "string") ? stored : undefined,
  );
  return {
    form, processing, activeProcessing: active,
    drafts: new Map<string, { body: string; form?: TCPForm }>(),
    authoring: () => ({
      ...(form() ? { tcpForm: form() } : {}),
      ...(active() ? { tcpProcessing: active() } : {}),
    }),
  };
}
