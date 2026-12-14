import { Scroll, View, mount, signal } from "nsh";
import { variableRows } from "../../src/shared/variable-definitions.js";
import { Label, colors, configureGlobalChrome } from "./controls";
import { VariableTable } from "./VariableTable";

function VariablePreview() {
  const rows = signal(
    variableRows(
      { region: "Shanghai", timeout: 3000 },
      {
        region: { initialValue: "Shanghai", description: "默认区域" },
        timeout: { initialValue: 3000, description: "超时时间（毫秒）" },
      },
    ),
  );
  return (
    <View style={{ gap: 16 }}>
      <Label size={18} style={{ fontWeight: "500" }}>
        全局变量
      </Label>
      <VariableTable rows={rows()} change={rows.set} />
    </View>
  );
}

mount(() => {
  configureGlobalChrome();
  return (
    <Scroll style={{ flex: 1, backgroundColor: colors().bg }}>
      <View style={{ padding: 24, gap: 20, maxWidth: 920 }}>
        <Label color={colors().secondary}>组件预览 · 仅使用示例数据</Label>
        <VariablePreview />
      </View>
    </Scroll>
  );
});
