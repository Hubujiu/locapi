import { View, type JSX } from "nsh";
import { Label, Toggle, caption, colors, row } from "./controls";

export function ConnectionOption(p: { name: string; hint?: string; children: JSX.Element }) {
  return (
    <View style={{ ...row, gap: 10, flexWrap: "wrap", justifyContent: "space-between", minHeight: 39 }}>
      <View style={{ flexGrow: 1, flexBasis: 168, minWidth: 124, gap: 3 }}>
        <Label wrap>{caption(p.name)}</Label>
        <If when={!!p.hint}>
          {() => <Label wrap size={12} color={colors().muted}>{caption(p.hint!)}</Label>}
        </If>
      </View>
      <View style={{ width: 148, maxWidth: "100%" }}>{p.children}</View>
    </View>
  );
}

export function ServerVerification(p: { id: string }) {
  return (
    <ConnectionOption name="启用服务器证书验证" hint="安全连接始终验证服务器证书。">
      <View style={{ ...row, justifyContent: "flex-start" }}>
        <Toggle id={p.id} label="启用服务器证书验证" checked disabled change={() => {}} />
      </View>
    </ConnectionOption>
  );
}
