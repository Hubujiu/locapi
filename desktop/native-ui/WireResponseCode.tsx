import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Clipboard, View, computed, signal } from "nsh";
import { Editor } from "nsh/base";
import { codeMarks } from "./code-colors";
import { Button, Label, caption, colors, points, row } from "./controls";

export function WireResponseCode(p: {
  id: string;
  label: string;
  text: string;
  json?: boolean;
  height?: number;
  title?: string;
  framed?: boolean;
  copyable?: boolean;
}) {
  const copied = signal(false);
  const marks = computed(() => (p.json ? codeMarks(p.text, "response") : []));
  const editor = () => (
    <Editor
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      readOnly
      value={p.text}
      language={p.json ? "json" : "text"}
      decorations={marks()}
      highlighting={false}
      softWrap
      lineNumbers={false}
      folding={false}
      activeLine={false}
      indentGuides={false}
      scrollBeyondLastLine={false}
      fontFamily="monospace"
      fontSize={points(12)}
      lineHeight={points(17)}
      style={{
        height: p.height ?? 235,
        backgroundColor: p.framed ? colors().subtle : colors().bg,
      }}
      styles={{
        line: { color: colors().text },
        content: { paddingHorizontal: 10, paddingVertical: 9 },
      }}
    />
  );
  if (!p.title && !p.framed && !p.copyable) return editor();
  return (
    <View
      style={{
        borderWidth: p.framed ? 1 : 0,
        borderColor: colors().line,
        borderRadius: p.framed ? cornerRadius : 0,
        overflow: "hidden",
        backgroundColor: p.framed ? colors().subtle : colors().bg,
      }}
    >
      <If when={Boolean(p.title || p.copyable)}>
        {() => (
          <View
            style={{
              ...row,
              justifyContent: "space-between",
              gap: 8,
              minHeight: 30,
              paddingHorizontal: 10,
              paddingVertical: 3,
              backgroundColor: colors().subtle,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Label size={12} color={colors().secondary} style={{ fontWeight: "500" }}>
              {caption(p.title || p.label)}
            </Label>
            <If when={Boolean(p.copyable)}>
              {() => (
                <Button
                  title={caption(copied() ? "已复制" : "复制")}
                  label={caption(copied() ? "已复制" : "复制")}
                  icon={copied() ? "check" : "copy-request"}
                  size={11}
                  disabled={!p.text}
                  style={{ height: 22, paddingHorizontal: 6 }}
                  onPress={() => {
                    void Clipboard.write({ text: p.text });
                    copied.set(true);
                    setTimeout(() => copied.set(false), 1600);
                  }}
                />
              )}
            </If>
          </View>
        )}
      </If>
      {editor()}
    </View>
  );
}
