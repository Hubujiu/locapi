import { Clipboard, cleanup, effect, keymap, signal } from "nsh";
import { caption, points } from "./controls";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import {
  type EditorViewState,
  CodeEditor,
  codeOffset,
  codeSelection,
} from "./CodeEditor";
import { codeFontFamily } from "./typography";
import { type EditorProps, type EditorRef } from "nsh/base";

type Props = {
  id?: string;
  label?: string;
  value: string;
  language: EditorProps["language"];
  font: number;
  lineNumbers?: boolean;
  wrap?: boolean;
  readOnly?: boolean;
  line: number;
  search?: EditorProps["search"];
  onSearchChange?: EditorProps["onSearchChange"];
  onFind?: () => void;
  bindNative?: (control: EditorRef) => void;
  style: EditorProps["style"];
  styles: EditorProps["styles"];
  bind: (control: {
    focus(): void;
    setSelection(start: number, end: number): void;
  }) => void;
  owner: () => unknown;
  viewState?: EditorViewState;
  smartJSON?: boolean;
  onCurl?: (text: string, insert: () => void) => void;
  onInput: (text: string) => void;
  onSelection?: (start: number, end: number) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onLayout?: EditorProps["onLayout"];
  onScroll?: EditorProps["onScroll"];
};

export function BodyEditor(p: Props) {
  const focused = signal(false);
  let editor: EditorRef | undefined;
  cleanup(() => {
    focused.set(false);
    editor = undefined;
  });
  function paste(text: string) {
    if (!text || !editor || p.readOnly) return;
    const owner = p.owner();
    const insert = () => {
      if (owner === p.owner() && !p.readOnly) editor?.insert(text);
    };
    if (p.onCurl && /^\s*curl\s+/i.test(text)) return p.onCurl(text, insert);
    if (p.smartJSON && /^\s*[\[{]/.test(text)) {
      const selections = p.viewState?.selections;
      const range = selections?.length === 1 ? selections[0] : undefined;
      if (
        !p.value ||
        (range &&
          Math.abs(
            codeOffset(p.value, range.head) - codeOffset(p.value, range.anchor),
          ) === p.value.length)
      ) {
        editor.insert(prettyResponseJSON(text) ?? text);
        return;
      }
    }
    insert();
  }
  const bind = (control: EditorRef) => {
    editor = control;
    p.bindNative?.(control);
    p.bind({
      focus: () => control.focus(),
      setSelection: (start, end) => codeSelection(control, p.value, start, end),
    });
  };
  effect(() => {
    if (!focused() || p.readOnly) return;
    const unbind = keymap.bind(
      {
        "mod+a": () => {
          if (editor) codeSelection(editor, p.value, 0, p.value.length);
        },
        // Keyboard paste must also work in expanded editors and headless NSH.
        "mod+v": async () => {
          const owner = p.owner();
          const text = await Clipboard.readText();
          if (text && focused() && p.owner() === owner) paste(text);
        },
        ...(p.onFind ? { "mod+f": p.onFind } : {}),
      },
      { scope: "app", when: "always", overFocused: true },
    );
    cleanup(unbind);
  });
  return (
    <CodeEditor
      ref={bind}
      testID={p.id || "body-code"}
      accessibilityLabel={caption(p.label || "请求正文")}
      value={p.value}
      language={p.language}
      readOnly={p.readOnly}
      search={p.search}
      onSearchChange={p.onSearchChange}
      lineNumbers={p.lineNumbers ?? true}
      softWrap={p.wrap}
      tabSize={2}
      fontFamily={codeFontFamily}
      fontSize={points(p.font)}
      lineHeight={points(p.line)}
      viewState={p.viewState}
      folding={!!p.viewState}
      pasteBehavior={p.onCurl || p.smartJSON ? "report" : "insert"}
      onPaste={p.onCurl || p.smartJSON ? ({ text }) => paste(text) : undefined}
      indentGuides={!p.readOnly && p.lineNumbers !== false}
      activeLine={focused() && !p.readOnly}
      scrollBeyondLastLine={false}
      autoClose={false}
      autoIndent={false}
      style={p.style}
      styles={p.styles}
      onChange={({ value }) => p.onInput(value)}
      onSelectionChange={({ selections }) => {
        const selection = selections.at(-1);
        if (!selection || !p.onSelection) return;
        const anchor = codeOffset(p.value, selection.anchor),
          head = codeOffset(p.value, selection.head);
        p.onSelection(Math.min(anchor, head), Math.max(anchor, head));
      }}
      onFocus={() => {
        focused.set(true);
        p.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        p.onBlur?.();
      }}
      onLayout={p.onLayout}
      onScroll={p.onScroll}
    />
  );
}
