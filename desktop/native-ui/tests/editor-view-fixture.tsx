import { mount, signal, View } from "nsh";
import type { EditorRef } from "nsh/base";
import { CodeEditor, type EditorViewState } from "../CodeEditor";
import { Button, Label } from "../controls";

mount(() => {
  const states: EditorViewState[] = [{}, {}];
  const tab = signal(0);
  const result = signal("");
  const text = signal(JSON.stringify(
    Array.from({ length: 120 }, (_, n) => ({ n })),
    null,
    2,
  ));
  let editor: EditorRef;
  return (
    <View style={{ flex: 1 }}>
      <Button
        id="prepare"
        label="定位"
        onPress={() => {
          editor.setFolds([{ startLine: 1, endLine: 3 }]);
          editor.revealLineAtTop(90);
        }}
      />
      <Button id="switch" label="切换" onPress={() => tab.set(1 - tab())} />
      <Button
        id="inspect"
        label="检查"
        onPress={async () => {
          const folds = await editor.folds();
          const pos = await editor.scrollOffset();
          result.set(folds.length + "/" + Math.round(pos.y));
        }}
      />
      <Label>{result()}</Label>
      <CodeEditor
        testID="editable-code"
        value={text()}
        language="json"
        folding
        viewState={states[tab()]}
        ref={(ref) => {
          editor = ref;
        }}
        onChange={({ value, edits }) => {
          text.set(value);
          result.set(JSON.stringify(edits.map(edit => edit.text)));
        }}
        style={{ flex: 1 }}
      />
    </View>
  );
});
