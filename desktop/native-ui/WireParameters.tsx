import { View, signal } from "nsh";
import { Button, Field, Label, caption, colors, row } from "./controls";
import { codeFontFamily } from "./typography";
import { CodeField } from "./CodeEditor";
import { PublicParameterTable } from "./PublicParameterTable";
import { ScopedRequestForm } from "./requests/RequestForm";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";

type Group = "query" | "headers" | "path" | "cookies" | "form";
type Codec = "lines" | "json" | "cookie";
const separator = (kind: Group) => kind === "headers" ? ":" : "=";

// Use the text editor for inputs a two-column table could not round-trip.
function decode(value: string, kind: Group, codec: Codec) {
  if (!value.trim()) return [];
  const rows: RecordData[] = [];
  if (codec === "json") {
    try {
      const object = JSON.parse(value);
      if (!object || Array.isArray(object) || typeof object !== "object") return;
      for (const [key, value] of Object.entries(object)) {
        if (typeof value !== "string" || !key.trim() || /[\r\n]/.test(key + value)) return;
        rows.push({ key, value, enabled: true });
      }
    } catch { return; }
  } else {
    for (const part of value.split(codec === "cookie" ? ";" : /\r?\n/)) {
      if (!part.trim()) continue;
      const offset = part.indexOf(separator(kind));
      const key = part.slice(0, offset).trim();
      if (offset < 1 || !key) return;
      rows.push({ key, value: part.slice(offset + 1).trim(), enabled: true });
    }
  }
  return rows;
}

export function WireParameters(p: {
  w: Workspace; tab: Wire; kind: Group; id: string;
  value: string; label: string; placeholder?: string;
  codec?: Codec; change: (value: string) => void; disabled: boolean;
}) {
  const codec = p.codec || "lines";
  const cache = p.tab.design.parameterRows;
  const existing = cache.get(p.id);
  const initial = existing?.value === p.value ? existing.rows : decode(p.value, p.kind, codec);
  const rows = signal<RecordData[]>(initial || []);
  const text = signal(!initial);
  const problem = signal("");
  const global = (): RecordData[] =>
    p.w.project()?.settings?.globalParameters?.[p.kind] || [];
  function write(items: RecordData[]) {
    if (p.disabled) return;
    const list = items.filter((item) => item.enabled !== false && item.key?.trim());
    const entries = list.map((item) => [item.key.trim(), String(item.value ?? "")]);
    const delimiter = separator(p.kind);
    if (entries.some(([k, v]) => /[\r\n]/.test(k + v) || (codec !== "json" && k.includes(delimiter)) ||
      (codec === "cookie" && (k + v).includes(";"))))
      throw Error(caption("参数包含分隔符或换行，请切到文本编辑"));
    if (codec === "json" && new Set(entries.map(([key]) => key)).size !== entries.length)
      throw Error(caption("JSON 对象中不能有重名参数"));
    const value = codec === "json" ? JSON.stringify(Object.fromEntries(entries), null, 2)
      : entries.map(([k, v]) => k + delimiter + v).join(codec === "cookie" ? "; " : "\n");
    p.change(value);
    rows.set(items);
    cache.set(p.id, { value, rows: items });
  }
  function toggle() {
    problem.set("");
    if (text()) {
      const saved = cache.get(p.id);
      const next = saved?.value === p.value ? saved.rows : decode(p.value, p.kind, codec);
      if (!next) {
        problem.set(caption("当前文本无法转成参数表，请先检查格式"));
        return;
      }
      rows.set(next);
    }
    text.set(!text());
  }
  const rawStyle = () => ({ height: 144, borderColor: colors().line });
  return (
    <View style={{ gap: 5, minWidth: 0 }}>
      <View style={{ ...row, gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <If when={p.kind === "headers" && !text()}>
          {() => (
            <View style={{ flex: 1, minWidth: 130 }}>
              <PublicParameterTable w={p.w} label="Header" embedded>
                <View style={{ gap: 3 }}>
                  <Each of={global().map((_,i) => i)} key={(i) => i}>
                    {(i) => <View style={{ ...row, gap: 5 }}>
                      <Label style={{ flex: 1 }}>{global()[i()]?.key}</Label>
                      <Button label={caption("引用")} disabled={p.disabled}
                        onPress={() => p.w.act(() => write([...rows(), { ...global()[i()], enabled: true }]))} />
                    </View>}
                  </Each>
                  <If when={!global().length}>{() => <Label color={colors().muted}>{caption("暂无数据")}</Label>}</If>
                </View>
              </PublicParameterTable>
            </View>
          )}
        </If>
        <Button id={p.id + "-text"} label={caption(text() ? "表格编辑" : codec === "json" ? "JSON 编辑" : "文本编辑")}
          size={12} style={{ height: 26 }} disabled={p.disabled} onPress={toggle} />
      </View>
      <If when={!!problem()}>{() => <Label color={colors().red} wrap>{problem()}</Label>}</If>
      <If when={text() || p.disabled} else={
        <ScopedRequestForm w={p.w} source={{
          prefix: p.id, tableId: p.id + "-table", kind: p.kind, transient: true,
          rows: rows(), write,
        }} />
      }>
        {() => codec === "json" ? (
          <CodeField id={p.id} label={p.label} language="json" disabled={p.disabled}
            value={p.value} change={p.change} style={rawStyle()} />
        ) : (
          <Field id={p.id} label={p.label} placeholder={p.placeholder} value={p.value}
            change={p.change} disabled={p.disabled} multiline
            style={{ ...rawStyle(), fontFamily: codeFontFamily, textAlignVertical: "top" }} />
        )}
      </If>
    </View>
  );
}
