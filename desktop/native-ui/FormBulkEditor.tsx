import { Clipboard, Scroll, View, computed, signal, windowSize, type JSX } from "nsh";
import { CodeEditor } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Button, Choice, Label, colors, row } from "./controls";
import {
  formRowsTSV,
  parseFormRows,
  renameFormRows,
  serializeFormRows,
} from "./form-bulk-model";
import { ShareWindow } from "./ShareWindow";
import { UnderlineTabs } from "./UnderlineTabs";
import type { RecordData, Workspace } from "./workspace";

const formats = [
  { key: "pairs", label: "Key-Value 格式" },
  { key: "raw", label: "Raw JSON 格式" },
  { key: "described", label: "带描述" },
];
const namingOptions = [
  { value: "original", label: "保持原样" },
  { value: "camel", label: "小驼峰" },
  { value: "pascal", label: "大驼峰" },
  { value: "snake", label: "下划线" },
];

export function FormBulkEditor(p: {
  w: Workspace;
  rows: RecordData[];
  createRow?: (key: string) => RecordData | null;
  close: () => void;
  apply: (rows: RecordData[]) => void;
  preview: (rows: () => RecordData[], write: (rows: RecordData[]) => void) => JSX.Element;
}) {
  const basis = signal(p.rows);
  const format = signal("pairs");
  const naming = signal("original");
  const initial = () => serializeFormRows(basis(), format());
  const source = signal(initial());
  const status = signal("");
  const copiedTable = signal<RecordData[] | undefined>(undefined);
  const copied = signal<string | null>(null);
  const draft = computed(() => {
    try {
      const rows =
        source() === initial()
          ? basis()
          : parseFormRows(source(), format(), basis(), p.createRow);
      return { rows, preview: renameFormRows(rows, naming()), error: "" };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
  function reset(rows: RecordData[], key: string) {
    basis.set(rows);
    format.set(key);
    source.set(initial());
    status.set("");
  }
  const stacked = () => windowSize().width < 900;
  const panel = () => ({
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    borderRadius: cornerRadius,
    borderWidth: 1,
    borderColor: colors().line,
    overflow: "hidden" as const,
  });
  const bar = () => ({
    ...row,
    backgroundColor: colors().subtle,
    minHeight: 34,
    paddingHorizontal: 10,
    gap: 8,
  });
  return (
    <ShareWindow
      title="批量编辑"
      width={1120}
      height={600}
      form
      splitEditor
      action="确定"
      close={p.close}
      submitDisabled={!draft().preview}
      submit={(dismiss) => {
        const preview = draft().preview;
        if (!preview) return;
        try {
          p.apply(preview);
          dismiss();
        } catch (e) {
          status.set((e as Error).message);
        }
      }}
      secondaryAction={
        <Button
          id="form-bulk-copy"
          label={copied() === source() ? "已复制" : "复制"}
          outline
          onPress={() =>
            p.w.act(async () => {
              const value = source();
              await Clipboard.write({ text: value });
              copiedTable.set(undefined);
              copied.set(value);
            })
          }
        />
      }
    >
      <UnderlineTabs
        label="批量编辑格式"
        items={formats}
        value={format()}
        onChange={(key) => {
          const rows = draft().rows;
          if (rows && key !== format()) reset(rows, key);
        }}
      />
      <View
        style={{
          flexDirection: stacked() ? "column" : "row",
          flex: 1,
          minHeight: 0,
          gap: 12,
        }}
      >
        <View style={panel()}>
          <View style={bar()}>
            <Label size={12} bold>
              {format() === "pairs" ? "输入 Key-Value" : "输入 JSON"}
            </Label>
            <View style={{ flex: 1 }} />
            <If when={format() !== "pairs"}>
              <Button
                label="格式化"
                size={12}
                disabled={!draft().rows}
                onPress={() => {
                  if (source().trim())
                    source.set(JSON.stringify(JSON.parse(source()), null, 2));
                }}
              />
            </If>
          </View>
          <CodeEditor
            testID="form-bulk-source"
            accessibilityLabel="批量参数内容"
            value={source()}
            onChange={({ value }) => {
              source.set(value);
              status.set("");
            }}
            language={format() === "pairs" ? "text" : "json"}
            lineNumbers
            softWrap
            autoClose
            autoIndent
            activeLine
            indentGuides
            scrollBeyondLastLine
            style={{ flex: 1, minHeight: 0 }}
          />
          <View style={bar()}>
            <Label size={12}>命名方式</Label>
            <Choice
              label="命名方式"
              options={namingOptions}
              value={naming()}
              change={naming.set}
              style={{ flex: 1 }}
            />
          </View>
        </View>
        <View style={panel()}>
          <View style={bar()}>
            <Label size={12} bold>
              预览
            </Label>
            <View style={{ flex: 1 }} />
            <Button
              id="form-bulk-copy-table"
              label={copiedTable() && copiedTable() === draft().preview ? "已复制" : "复制表格"}
              size={12}
              disabled={!draft().preview?.length}
              onPress={() => p.w.act(async () => {
                const rows = draft().preview;
                if (!rows?.length) return;
                await Clipboard.write({ text: formRowsTSV(rows) });
                copied.set(null);
                copiedTable.set(rows);
              })}
            />
          </View>
          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <If when={!draft().error}>
              {() => p.preview(() => draft().preview ?? [], (rows) => {
                naming.set("original");
                reset(rows, format());
              })}
            </If>
          </Scroll>
        </View>
      </View>
      <If when={draft().error || status()}>
        <View role="alert">
          <Label
            wrap
            size={12}
            color={draft().error ? colors().red : colors().muted}
          >
            {draft().error || status()}
          </Label>
        </View>
      </If>
    </ShareWindow>
  );
}
