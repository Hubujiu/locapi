import { View, type Signal } from "nsh";
import { directoryOpenAPIVersions } from "../../src/shared/scoped-export-model.js";
import { Label, caption, colors } from "./controls";
import { RadioOption, RadioOptionGroup } from "./primitives";

type Version = keyof typeof directoryOpenAPIVersions;
const versions = Object.entries(directoryOpenAPIVersions) as [Version, string][];

export function SwaggerSettings(p: {
  version: Signal<Version>;
  includeSort: Signal<boolean>;
  folderTags: Signal<boolean>;
  disabled: boolean;
  beside: boolean;
}) {
  function toggle(name: string, label: string, setting: Signal<boolean>, items: string[]) {
    return (
      <View style={{ gap: 6 }}>
        <Label wrap>{caption(label)}</Label>
        <RadioOptionGroup label={label}>
          <Each of={items}>
            {(item, index) => (
              <RadioOption
                id={"scoped-export-" + name + (index() ? "-off" : "-on")}
                label={item()}
                checked={setting() === !index()}
                disabled={p.disabled}
                onSelect={() => setting.set(!index())}
              />
            )}
          </Each>
        </RadioOptionGroup>
      </View>
    );
  }
  return (
    <View style={{
      gap: 16, minWidth: 0,
      ...(p.beside ? { flex: 0.85, marginTop: 29, paddingLeft: 18, borderLeftWidth: 1 } : { paddingTop: 14, borderTopWidth: 1 }),
      borderColor: colors().line,
    }}>
      <Label bold>{caption("导出格式")}</Label>
      <View style={{ gap: 6 }}>
        <Label>{caption("OpenAPI 版本")}</Label>
        <RadioOptionGroup id="scoped-export-version" label="OpenAPI 版本">
          <Each of={versions}>
            {(v) => (
              <RadioOption
                id={"scoped-export-version-" + v()[0]}
                label={v()[1]}
                checked={p.version() === v()[0]}
                disabled={p.disabled}
                onSelect={() => p.version.set(v()[0])}
              />
            )}
          </Each>
        </RadioOptionGroup>
      </View>
      {toggle("sort", "包含 Apipost 扩展的 OpenAPI 字段（保留接口排序）", p.includeSort, ["包含", "不包含"])}
      {toggle("tags", "将 API 列表的目录作为 Tags 字段导出", p.folderTags, ["是", "否"])}
    </View>
  );
}
