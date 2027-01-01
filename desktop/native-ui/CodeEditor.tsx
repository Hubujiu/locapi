import { cleanup, effect, keymap, signal, type ViewStyle } from "nsh";
import {
  Editor,
  type EditorPosition,
  type EditorSelection,
  type EditorFoldRange,
  type EditorProps,
  type EditorRef,
} from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { prettyResponseJSON } from "../../src/shared/response-json.js";
import { caption, colors, points } from "./controls";
import { codeFontFamily } from "./typography";

export type EditorViewState = {
  selections?: EditorSelection[];
  folds?: EditorFoldRange[];
  offset?: { x: number; y: number };
};

export function CodeEditor(p: EditorProps & { viewState?: EditorViewState }) {
  let editor: EditorRef | undefined;
  let view = p.viewState;
  function restore(node: EditorRef, state: EditorViewState) {
    node.setFolds(state.folds ?? []);
    const origin = { line: 0, column: 0 };
    node.setSelections(state.selections ?? [{ anchor: origin, head: origin }]);
    node.setScrollOffset(state.offset ?? { x: 0, y: 0 });
  }
  // NSH preserves the caret on value updates. Only switching documents
  // needs an explicit selection, fold and scroll restoration.
  effect(() => {
    const next = p.viewState;
    if (view === next) return;
    view = next;
    if (editor && view) restore(editor, view);
  });
  const bindRef = (node: EditorRef) => {
    editor = node;
    if (view && node) restore(node, view);
    if (typeof p.ref === "function") p.ref(node);
  };
  return (
    <Editor
      activeLine={false}
      autoClose={false}
      autoIndent={false}
      indentGuides={false}
      scrollBeyondLastLine={false}
      fontFamily={codeFontFamily}
      {...p}
      styles={{
        selection: { backgroundColor: colors().blue + "36" },
        caret: { backgroundColor: colors().link },
        activeLine: { backgroundColor: colors().tableHover },
        activeLineNumber: { color: colors().link, fontWeight: "600" },
        lineNumber: { color: colors().muted },
        indentGuide: { backgroundColor: colors().line },
        matchingBracket: { backgroundColor: colors().soft, color: colors().link },
        currentSearchMatch: { backgroundColor: colors().amberRing },
        ...p.styles,
      }}
      onSelectionChange={(event) => {
        if (view) view.selections = event.selections;
        p.onSelectionChange?.(event);
      }}
      onFoldChange={(event) => {
        if (view) view.folds = event.folds;
        p.onFoldChange?.(event);
      }}
      onScroll={(event) => {
        if (view) view.offset = event.offset;
        p.onScroll?.(event);
      }}
      ref={bindRef}
      value={p.value?.replace(/\r\n/g, "\n") ?? p.value}
      defaultValue={p.defaultValue?.replace(/\r\n/g, "\n") ?? p.defaultValue}
      onChange={p.onChange ? ({ value, edits }) => {
        const previous = p.value;
        if (previous === value) return;
        const next = codeLineEndings(value, previous);
        if (previous === next) return;
        p.onChange?.({
          value: next,
          edits: next === value ? edits : edits.map(edit => ({
            ...edit, text: edit.text.replace(/\r?\n/g, "\r\n"),
          })),
        });
      } : undefined}
    />
  );
}

export function codeLineEndings(value: string, previous?: string | null) {
  return previous?.includes("\r\n") && !/(?<!\r)\n/.test(previous)
    ? value.replace(/\r?\n/g, "\r\n")
    : value;
}

export function CodePreview(p: {
  value: string;
  id?: string;
  label: string;
  language?: EditorProps["language"];
  softWrap?: boolean;
  foldRanges?: EditorProps["foldRanges"];
  initialFolds?: EditorProps["foldRanges"];
  style?: EditorProps["style"];
  styles?: EditorProps["styles"];
}) {
  return (
    <CodeEditor
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      value={p.value}
      language={p.language ?? sourceCodeLanguage(p.value)}
      readOnly
      lineNumbers={!!p.foldRanges?.length}
      folding={!!p.foldRanges?.length}
      foldRanges={p.foldRanges}
      ref={(editor) => {
        if (editor && p.initialFolds?.length) editor.setFolds(p.initialFolds);
      }}
      softWrap={p.softWrap ?? true}
      minRows={1}
      maxRows={18}
      fontSize={points(12)}
      lineHeight={points(19)}
      style={p.style ?? { backgroundColor: colors().bg }}
      styles={
        p.styles ?? {
          content: { paddingHorizontal: 12, paddingVertical: 10 },
        }
      }
    />
  );
}

export function CodeField(p: {
  id?: string;
  lineNumbers?: boolean;
  selection?: (start: number, end: number) => void;
  label: string;
  value: string;
  language?: EditorProps["language"];
  change: (value: string) => void;
  bind?: (editor: EditorRef) => void;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  cancel?: () => void;
  style?: ViewStyle;
}) {
  const focused = signal(false);
  const layout = () => {
    const {
      padding,
      paddingHorizontal,
      paddingVertical,
      paddingTop,
      paddingRight,
      paddingBottom,
      paddingLeft,
      ...style
    } = p.style ?? {};
    return {
      style,
      content: {
        padding: padding ?? 8,
        paddingHorizontal,
        paddingVertical,
        paddingTop,
        paddingRight,
        paddingBottom,
        paddingLeft,
      },
    };
  };
  effect(() => {
    if (!focused() || !p.cancel) return;
    cleanup(
      keymap.bind(
        { escape: () => p.cancel?.() },
        {
          scope: "app",
          when: "always",
          overFocused: true,
        },
      ),
    );
  });
  return (
    <CodeEditor
      ref={p.bind}
      onSelectionChange={({ selections }) => {
        const v = selections.at(-1);
        if (!v || !p.selection) return;
        const a = codeOffset(p.value, v.anchor),
          b = codeOffset(p.value, v.head);
        p.selection(Math.min(a, b), Math.max(a, b));
      }}
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      value={p.value}
      language={p.language ?? sourceCodeLanguage(p.value)}
      onChange={({ value }) => p.change(value)}
      onFocus={() => focused.set(true)}
      onBlur={() => focused.set(false)}
      placeholder={p.placeholder}
      readOnly={p.disabled || p.readonly}
      focusable={!p.disabled}
      accessibilityState={{ disabled: p.disabled }}
      softWrap
      lineNumbers={!!p.lineNumbers}
      folding={false}
      fontSize={points(13)}
      lineHeight={points(19)}
      style={[
        {
          height: 110,
          minWidth: 0,
          borderWidth: 1,
          borderColor: colors().edge,
          borderRadius: cornerRadius,
          backgroundColor: colors().bg,
        },
        layout().style,
      ]}
      focusStyle={{ borderColor: colors().blue, boxShadow: colors().focusGlow }}
      styles={{ content: layout().content }}
    />
  );
}

export function sourceCodeLanguage(value: string) {
  const start = value.trimStart();
  if (
    /^[{\[]/.test(start) ||
    (start.length < 1024 && prettyResponseJSON(start) !== null)
  )
    return "json";
  if (/^<!doctype\s+html\b|^<html[\s>]/i.test(start)) return "html";
  if (/^<[!?/A-Za-z]/.test(start)) return "xml";
  return "text";
}

export function codeOffset(value: string, point: EditorPosition) {
  let line = 0;
  let index = 0;
  while (line < point.line && index < value.length) {
    const next = value.indexOf("\n", index);
    if (next === -1) return value.length + point.column;
    index = next + 1;
    line++;
  }
  return index + point.column;
}

export function codeSelection(
  editor: EditorRef,
  value: string,
  start: number,
  end: number,
) {
  const point = (offset: number) => {
    const limit = Math.min(Math.max(0, offset), value.length);
    let line = 0;
    let column = 0;
    for (let i = 0; i < limit; i++) {
      const ch = value.charCodeAt(i);
      if (ch === 10) {
        line++;
        column = 0;
      } else if (ch === 13 && i + 1 < limit && value.charCodeAt(i + 1) === 10) {
        continue;
      } else {
        column++;
      }
    }
    return { line, column };
  };
  editor.setSelections([{ anchor: point(start), head: point(end) }]);
}
