import { View, signal, windowSize } from "nsh";
import { Button, Field, Label, MenuChoice, DropdownMenu, DropdownItem, caption, colors, options, row } from "./controls";
import { tcpRequestEncodings, tcpProcessingOptions } from "../../src/shared/tcp-method-options.js";
import type { Wire } from "./Protocols";
import type { TCPProcessing as State, TCPProcessor } from "./tcp-fields";

export function TCPProcessing(p: { tab: Wire; disabled: boolean }) {
  const state = p.tab.tcp!.processing;
  function edit(patch: Partial<State>) {
    if (p.disabled) return;
    state.set({ ...state(), ...patch });
    p.tab.dirty.set(true);
  }
  function section(side: "request" | "response") {
    const title = caption(side === "request" ? "请求数据处理函数" : "返回数据处理函数");
    const steps = () => state()[side];
    const choices = tcpProcessingOptions[side];
    function add(kind: string) {
      if (!choices.some((item) => item.value === kind) || steps().length >= 10) return;
      const value = kind === "append" ? "\\n" : ["prefix", "strip"].includes(kind) ? "5" : "";
      edit({ [side]: [...steps(), { kind, value }] });
    }
    const prefix = "tcp-" + side + "-function";
    const open = signal(false);
    return (
      <View style={{ gap: 5 }}>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Label style={{ width: 145 }}>{title}</Label>
          <DropdownMenu open={open()} onOpenChange={(e) => open.set(e.open)}
            popupStyle={{ width: Math.min(318, windowSize().width - 24) }}
            trigger={<Button id={prefix} icon="add-circle" label={caption("添加函数")} expanded={open()}
              color={colors().blue} disabled={p.disabled || steps().length >= 10} />}>
            <Each of={choices} key={(v) => v.value}>
              {(v) => <DropdownItem testID={prefix + "-" + v().value} accessibilityLabel={caption(v().label)}
                onSelect={() => add(v().value)} style={{ minHeight: 32, padding: 7 }}>
                <Label wrap>{caption(v().label)}</Label>
              </DropdownItem>}
            </Each>
          </DropdownMenu>
        </View>
        <Each of={steps().map((_, i) => i)} key={(i) => i}>
          {(i) => {
            const step = (): TCPProcessor | undefined => steps()[i()];
            const suffix = () => step()?.kind === "append";
            const label = () => caption(suffix() ? "字符" : "包头字节长度");
            return (
              <View style={{ ...row, gap: 8, flexWrap: "wrap", padding: 6,
                borderWidth: 1, borderColor: colors().line }}>
                <Label style={{ flex: 1, minWidth: 115 }} wrap>
                  {caption(choices.find((item) => item.value === step()?.kind)?.label || "")}
                </Label>
                <If when={["append", "prefix", "strip"].includes(step()?.kind || "")}>
                  {() => <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                    <Label color={colors().muted}>{label()}</Label>
                    <Field id={prefix + "-value-" + i()} label={label()} value={step()?.value || ""}
                      style={{ width: 97 }} disabled={p.disabled} maxLength={suffix() ? 100 : 2}
                      change={(value) => edit({ [side]: steps().map((v, index) => index === i() ? { ...v, value } : v) })} />
                  </View>}
                </If>
                <Button icon="delete" title={caption("删除")} disabled={p.disabled}
                  onPress={() => edit({ [side]: steps().filter((_, index) => index !== i()) })} />
              </View>
            );
          }}
        </Each>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
        <Label style={{ width: 145 }}>{caption("请求报文编码格式")}</Label>
        <MenuChoice id="tcp-request-encoding" bordered label={caption("请求报文编码格式")}
          value={state().encoding} options={options([...tcpRequestEncodings])}
          change={(encoding) => edit({ encoding })} disabled={p.disabled} style={{ width: 162, height: 32 }} />
      </View>
      {section("request")}
      {section("response")}
    </View>
  );
}
