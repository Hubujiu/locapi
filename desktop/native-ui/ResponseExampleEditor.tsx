import { View } from "nsh";
import type { EditorProps, EditorRef } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { BodyEditor } from "./BodyEditor";
import { colors } from "./controls";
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
}) {
  const find = createEditorFind({
    id: "design-example",
    open: () => !!p.findOpen,
    owner: p.owner,
    closeFind: p.closeFind,
  });
  return (
    <View style={p.expanded ? { flex: 1, minHeight: 0, gap: 6 } : { gap: 6 }}>
      {find.panel()}
      <BodyEditor
        id={p.id}
        label={p.label}
        value={p.value}
        language={p.language}
        wrap={p.expanded || p.language !== "json"}
        font={13}
        line={18}
        decorations={[]}
        search={find.search()}
        onSearchChange={(event) => find.showResult(event.result)}
        onFind={p.openFind}
        bind={() => {}}
        bindNative={(v) => {
          find.bind(v);
          p.bind(v);
        }}
        owner={p.owner}
        onInput={p.change}
        style={{
          ...(p.expanded ? { flex: 1, minHeight: 0 } : { height: 148 }),
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
        }}
        styles={{
          gutter: { backgroundColor: colors().panel },
          lineNumber: { color: colors().muted },
        }}
      />
    </View>
  );
}
