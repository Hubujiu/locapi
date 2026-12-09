import { codeFontFamily } from "./typography";
import { Scroll, View, signal } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Button, Label, caption, colors, row } from "./controls";
import { rawBodyFields } from "./raw-body-json";
import { ShareWindow } from "./ShareWindow";
import type { RecordData } from "./workspace";

export function RawBodyDescriptions(p: {
  body: () => string;
  schema: () => RecordData | undefined;
  close: () => void;
}) {
  function extract() {
    try {
      return { fields: rawBodyFields(p.body(), p.schema()), error: "" };
    } catch (cause) {
      return { fields: [], error: (cause as Error).message };
    }
  }
  const result = signal(extract());
  const columns = ["参数名", "参数值", "描述"];
  return (
    <ShareWindow
      title={caption("提取字段描述")}
      width={850}
      height={Math.min(545, 190 + Math.max(1, result().fields.length) * 37)}
      splitEditor
      close={p.close}
      action={caption("关闭")}
      submit={p.close}
      footerTools={
        <Button
          id="raw-body-reextract"
          label={caption("重新提取")}
          icon="restart"
          outline
          onPress={() => result.set(extract())}
        />
      }
    >
      <View
        style={{
          flex: 1,
          minHeight: 0,
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: colors().line,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            ...row,
            minHeight: 32,
            backgroundColor: colors().panel,
            paddingHorizontal: 10,
            gap: 10,
          }}
        >
          <Each of={columns}>
            {(label) => (
              <Label size={12} bold style={{ flex: 1 }}>
                {caption(label())}
              </Label>
            )}
          </Each>
        </View>
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <If when={result().fields.length === 0}>
            {() => (
              <Label
                wrap
                size={12}
                color={result().error ? colors().red : colors().muted}
                style={{ padding: 10 }}
              >
                {caption(result().error || "未提取到字段")}
              </Label>
            )}
          </If>
          <Each of={result().fields}>
            {(field) => (
              <View
                style={{
                  ...row,
                  minHeight: 36,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  gap: 10,
                  borderTopWidth: 1,
                  borderColor: colors().line,
                }}
              >
                <View style={{ ...row, flex: 1, minWidth: 0, gap: 6 }}>
                  <Label wrap size={12} style={{ flex: 1, minWidth: 0 }}>
                    {field().path}
                  </Label>
                  <Label size={11} color={colors().blue}>
                    {field().type}
                  </Label>
                </View>
                <Label
                  wrap
                  size={12}
                  style={{ flex: 1, minWidth: 0, fontFamily: codeFontFamily }}
                >
                  {field().value}
                </Label>
                <Label
                  wrap
                  size={12}
                  color={colors().secondary}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  {field().description}
                </Label>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </ShareWindow>
  );
}
