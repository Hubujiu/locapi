import { DesignMetadata } from "./DesignMetadata";
import { codeFontFamily } from "./typography";
import { View, windowSize } from "nsh";
import { directoryOptions } from "../../src/shared/folder-tree.js";
import {
  Button,
  Field,
  Label,
  MenuChoice,
  caption,
  colors,
  row,
} from "./controls";
import { framedTCP, tcpCompletionChoices, tcpTextDelimiters } from "./tcp-workspace";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";

export function TCPSettings(p: {
  w: Workspace;
  tab: Wire;
  methods: RecordData[];
  edit: (patch: RecordData) => void;
  open: (id: string) => void;
}) {
  const { tab, w } = p;
  const editor = tab.tcp!;
  const def = tab.def;
  const compact = () => windowSize().width <= 650;
  const busy = () => tab.pending() || w.lifecycle();
  function setText(update: (value: string) => void, value: string) {
    if (busy()) return;
    update(value);
    tab.dirty.set(true);
  }
  const control = () => ({
    height: 36,
    minWidth: 0,
    maxWidth: "100%" as const,
    borderColor: colors().line,
    borderWidth: 1,
  });
  const box = (preferred = 162) => ({
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: compact() ? 135 : preferred,
    minWidth: 0,
    maxWidth: "100%" as const,
    gap: 5,
  });
  const mode = () => def().completion === "delimiter" && editor.textDelimiter()
    ? "text" : def().completion || "end";
  const lengthLabel = () => caption(
    mode() === "length-prefix" ? "包头字节长度" : "报文字节长度",
  );
  function chooseMode(value: string) {
    if (busy() || mode() === value) return;
    editor.textDelimiter.set(value === "text");
    const completion = value === "text" ? "delimiter" : value;
    if (completion === "delimiter") {
      const current = def().delimiterHex;
      const useCurrent = value !== "text" || tcpTextDelimiters.some(([hex]) => hex === current);
      p.edit({ completion, delimiterHex: useCurrent && current ? current : "0a" });
    } else if (completion === "length-prefix" || completion === "fixed-length") {
      p.edit({ completion, frameBytes: completion === "length-prefix" ? 2 : 1 });
    } else p.edit({ completion });
  }
  return (
    <View testID="tcp-settings" style={{ gap: 9, minWidth: 0 }}>
      <View
        style={{ ...row, flexWrap: "wrap", alignItems: "flex-start", gap: 8 }}
      >
        <If when={!editor.parentId}>
          {() => (
            <View style={box()}>
              <Label color={colors().muted}>{caption("目录")}</Label>
              <MenuChoice
                id="tcp-folder"
                customNames label={caption("目录")}
                value={def().folder || ""}
                options={directoryOptions(w.project()).map(
                  ([value, label]) => ({
                    value,
                    label: value ? label : caption(label),
                  }),
                )}
                change={(folder) => p.edit({ folder })}
                disabled={busy()}
                style={control()}
              />
            </View>
          )}
        </If>
        <View style={box()}>
          <Label color={colors().muted}>{caption("连接超时（秒）")}</Label>
          <Field
            id="tcp-timeout"
            label={caption("连接超时（秒）")}
            value={editor.timeout()}
            change={(value) => setText(editor.timeout.set, value)}
            disabled={busy()}
            style={control()}
          />
        </View>
        <View style={box(254)}>
          <Label color={colors().muted}>{caption("报文接收完成条件")}</Label>
          <MenuChoice
            id="tcp-completion"
            label={caption("报文接收完成条件")}
            value={mode()}
            options={tcpCompletionChoices.map(({ value, label }) => ({
              value,
              label: caption(label),
            }))}
            change={chooseMode}
            disabled={busy()}
            style={control()}
          />
        </View>
        <If when={mode() === "text"}>
          {() => (
            <View style={box()}>
              <Label color={colors().muted}>{caption("字符")}</Label>
              <MenuChoice
                id="tcp-delimiter-text"
                label={caption("字符")}
                value={def().delimiterHex}
                options={tcpTextDelimiters.map(([value, symbol, label]) => ({
                  value, label: symbol + "  " + caption(label),
                }))}
                change={(delimiterHex) => p.edit({ delimiterHex })}
                disabled={busy()}
                style={control()}
              />
            </View>
          )}
        </If>
        <If when={mode() === "delimiter"}>
          {() => (
            <View style={box()}>
              <Label color={colors().muted}>{caption("分隔符（Hex）")}</Label>
              <Field
                id="tcp-delimiter"
                label={caption("分隔符（Hex）")}
                placeholder="0d0a"
                value={def().delimiterHex || ""}
                change={(delimiterHex) => p.edit({ delimiterHex })}
                disabled={busy()}
                style={{ ...control(), fontFamily: codeFontFamily }}
              />
            </View>
          )}
        </If>
        <If when={mode() === "length-prefix" || mode() === "fixed-length"}>
          {() => (
            <View style={box()}>
              <Label color={colors().muted}>{lengthLabel()}</Label>
              <Field
                id="tcp-frame-bytes"
                label={lengthLabel()}
                placeholder={mode() === "length-prefix" ? "1–4" : "1–1048576"}
                value={String(def().frameBytes ?? "")}
                change={(frameBytes) => p.edit({ frameBytes })}
                disabled={busy()}
                style={control()}
              />
            </View>
          )}
        </If>
        <View style={box()}>
          <Label color={colors().muted}>{caption("接收编码")}</Label>
          <MenuChoice
            id="tcp-receive-encoding"
            label={caption("接收编码")}
            value={def().receiveEncoding || "utf8"}
            options={[
              { value: "utf8", label: "UTF-8" },
              { value: "hex", label: "Hex" },
              { value: "base64", label: "Base64" },
            ]}
            change={(receiveEncoding) => p.edit({ receiveEncoding })}
            disabled={busy()}
            style={control()}
          />
        </View>
      </View>
      <If when={mode() === "length-prefix"}>
        {() => <Label wrap color={colors().muted}>{caption("包头按大端无符号整数读取，长度不包含包头。")}</Label>}
      </If>
      <If when={!editor.method && framedTCP(def().completion)}>
        {() => <Label wrap color={colors().muted}>{caption("此接收条件适用于 TCP 方法，请在方法中发送报文。")}</Label>}
      </If>
      <If when={!editor.method}>
        {() => (
          <View style={{ gap: 6 }}>
            <Label color={colors().muted}>{caption("客户端说明")}</Label>
            <DesignMetadata w={w} height={compact() ? 204 : Math.max(192, windowSize().height - 444)}
              source={{
                id: tab.tabId, fieldId: "tcp-description", text: editor.description,
                set: (value) => setText(editor.description.set, value),
              }} />
            <Each of={p.methods} key={(entry) => entry.id}>
              {(entry) => (
                <Button
                  id={"tcp-method-" + entry().id}
                  label={entry().name}
                  icon="protocol-tcp"
                  outline
                  disabled={busy()}
                  onPress={() => p.open(entry().id)}
                  style={{
                    justifyContent: "flex-start",
                    minHeight: 34,
                    paddingHorizontal: 8,
                  }}
                />
              )}
            </Each>
          </View>
        )}
      </If>
    </View>
  );
}
