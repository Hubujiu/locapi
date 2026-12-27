import { View, type ViewRef } from "nsh";
import type { EditorProps, EditorRef } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { BodyEditor } from "./BodyEditor";
import { Button, caption, colors } from "./controls";
import { createEditorFind } from "./EditorFind";

export function ResponseExampleEditor(p: {
  id: string;
  label: string;
  value: string;
  language: EditorProps["language"];
  owner: () => string;
  change: (value: string) => void;
  expanded: boolean;
  findOpen?: boolean;
  openFind?: () => void;
  closeFind?: () => void;
  bind: (editor: EditorRef) => void;
  height?: number;
  findPrefix?: string;
  expand?: () => void;
  bindExpand?: (control: ViewRef) => void;
  bindSelection?: (control: {
    focus(): void;
    setSelection(start: number, end: number): void;
  }) => void;
  onSelection?: (start: number, end: number) => void;
}) {
  const find = createEditorFind({
    id: p.findPrefix ?? "design-example",
    open: () => !!p.findOpen,
    owner: p.owner,
    closeFind: p.closeFind,
  });
  return (
    <View style={p.expanded ? { flex: 1, minHeight: 0, gap: 6 } : { gap: 6 }}>
      {find.panel()}
      <View style={p.expanded ? { flex: 1, minHeight: 0 } : {}}>
        <BodyEditor
          id={p.id}
          label={p.label}
          value={p.value}
          language={p.language}
          wrap={p.expanded || p.language !== "json"}
          font={13}
          line={18}
          search={find.search()}
          onSearchChange={(event) => find.showResult(event.result)}
          onFind={p.openFind}
          bind={(control) => p.bindSelection?.(control)}
          onSelection={p.onSelection}
          bindNative={(v) => {
            find.bind(v);
            p.bind(v);
          }}
          owner={p.owner}
          onInput={p.change}
          style={{
            ...(p.expanded
              ? { flex: 1, minHeight: 0 }
              : { height: p.height ?? 148 }),
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
          }}
          styles={{
            gutter: { backgroundColor: colors().panel },
            lineNumber: { color: colors().muted },
          }}
        />
        <If when={!!p.expand}>
          {() => (
            <Button
              id={(p.findPrefix ?? "design-example") + "-expand"}
              title={caption("展开编辑器")}
              icon="editor-expand"
              size={14}
              bind={p.bindExpand}
              style={{
                position: "absolute",
                top: 2,
                right: 8,
                width: 26,
                height: 24,
                paddingHorizontal: 0,
              }}
              onPress={p.expand}
            />
          )}
        </If>
      </View>
    </View>
  );
}
