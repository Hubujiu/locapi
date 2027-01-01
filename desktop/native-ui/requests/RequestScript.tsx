import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import { Scroll, View, cleanup, signal, windowSize } from "nsh";
import type { EditorRef } from "nsh/base";
import {
  httpScriptSnippets,
  scriptSnippetInsertion,
} from "../../../src/shared/http-script-snippet-model.js";
import { Button, Glyph, Label, caption, colors, points, row } from "../controls";
import { BodyEditor } from "../BodyEditor";
import { CodeEditor, codeOffset, codeSelection } from "../CodeEditor";
import { ShareWindow } from "../ShareWindow";
import type { Workspace } from "../workspace";
import {
  createScriptDraft,
  scriptDraftPatch,
} from "../../../src/shared/script-draft.js";

export type Phase = "before" | "after";
export type ScriptSource = {
  step?: boolean;
  read: () => string;
  change: (value: string) => void;
  editable: () => boolean;
};

export function ScriptDialog(p: {
  w: Workspace;
  phase: Phase;
  close: () => void;
  source?: ScriptSource;
}) {
  const w = p.w,
    original = p.source
      ? undefined
      : createScriptDraft(w.project(), w.current(), p.phase),
    initial = p.source?.read() ?? original!.text,
    draft = signal(initial),
    error = signal(""),
    focused = signal(false);
  let input: { focus(): void } | undefined;
  function apply(dismiss: () => void) {
    if (!p.source && (w.pane() !== "apis" || w.mode() !== "调试")) {
      error.set("接口或脚本已变更，请关闭并重新打开编辑器");
      return;
    }
    try {
      if (p.source) {
        if (!p.source.editable() || p.source.read() !== initial)
          throw Error("脚本已变更，请关闭并重新打开编辑器");
        p.source.change(draft());
      } else {
        const patch = scriptDraftPatch(
          original!,
          w.project(),
          w.current(),
          w.parameter(),
          draft(),
        );
        if (patch) w.edit(patch);
      }
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title={(p.phase === "before" ? "前置" : "后置") + "脚本编辑器"}
      width={Math.min(1100, Math.round(windowSize().width * 0.92))}
      height={Math.min(800, Math.round(windowSize().height * 0.88))}
      framed
      form
      stacked={!!p.source}
      splitEditor
      focus={() => input?.focus()}
      close={p.close}
      submit={apply}
      action={p.source?.step ? "应用到当前步骤" : p.source ? "应用到全局参数" : "应用到接口"}
    >
      <Label wrap color={colors().muted} style={{ marginVertical: 12 }}>
        {p.source?.step
          ? "仅修改本步骤，保存计划后生效。"
          : p.source
          ? "应用后返回全局参数，点击保存后生效。"
          : "这是临时草稿。应用只更新当前接口，不执行脚本、不自动保存项目；取消或 Esc 放弃本次编辑。"}
      </Label>
      <View style={{ flex: 1, minHeight: 0, gap: 4 }}>
        <Label>JavaScript</Label>
        <BodyEditor
          id="expanded-script-code"
          label={p.phase === "before" ? "前置脚本" : "后置脚本"}
          bind={(v) => {
            input = v;
          }}
          value={draft()}
          onInput={draft.set}
          owner={() => p.source ?? w.current()}
          language="javascript"
          font={13}
          line={21}
          lineNumbers={true}
          wrap={false}
          onFocus={() => focused.set(true)}
          onBlur={() => focused.set(false)}
          style={{
            flex: 1,
            minHeight: 45,
            backgroundColor: colors().bg,
            borderWidth: 1,
            borderColor: focused() ? colors().blue : colors().edge,
            borderRadius: cornerRadius,
          }}
          styles={{
            content: { color: colors().text, padding: 8 },
          }}
        />
      </View>
      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function InlineScript(p: {
  w: Workspace;
  phase: Phase;
  expand?: () => void;
  folded: boolean;
  fold: (next: boolean) => void;
  bind?: (ref: EditorRef) => void;
  source?: ScriptSource;
}) {
  const w = p.w,
    id = w.selected(),
    project = w.project()?.id,
    key = p.phase + "Script";
  const r = () => w.current() || {},
    text = () => p.source?.read() ?? String(r()[key] || "");
  const write = (value: string) =>
    p.source ? p.source.change(value) : w.edit({ [key]: value });
  const help = signal(false);
  const containerWidth = signal(0);
  const compact = () =>
    containerWidth() > 0 ? containerWidth() < 500 : windowSize().width <= 760;
  const examples = httpScriptSnippets(p.phase);
  const snippets = () =>
    !!p.source ||
    [
      "graphqlEditorVersion",
      "nativeTasks",
      "nativeInheritance",
      "importedNativeTaskSource",
      "importedScriptTasks",
      "graphqlVariableTemplate",
    ].every((k) => r()[k] === undefined);
  let input: EditorRef | undefined,
    end = 0,
    mounted = true;
  const owns = () =>
    mounted &&
    w.project()?.id === project &&
    (p.source
      ? p.source.editable()
      : w.selected() === id &&
        w.mode() === "调试" &&
        w.pane() === "apis" &&
        w.parameter() === p.phase);
  cleanup(() => {
    mounted = false;
  });
  function insert(code: string) {
    if (!input || !snippets() || p.folded || !owns()) return;
    const source = text(),
      change = scriptSnippetInsertion(
        source,
        Math.min(end, source.length),
        code,
      );
    input.focus();
    codeSelection(input, source, change.start, change.end);
    input.insert(change.replacement.replace(/\r\n/g, "\n"));
  }
  const tall = () => 280;
  const sidebarWidth = () =>
    p.folded
      ? 40
      : Math.min(
          277,
          Math.max(
            172,
            Math.floor((containerWidth() || windowSize().width) * 0.3),
          ),
        );
  return (
    <View
      onLayout={(e) => containerWidth.set(e.bounds.size.width)}
      style={{
        flexDirection: compact() ? "column" : "row",
        minWidth: 0,
        alignItems: "stretch",
        borderWidth: 1,
        borderColor: colors().line,
      }}
    >
      <CodeEditor
        testID={p.source?.step ? "plan-script-code" : p.source ? "global-script-code" : "script-code"}
        readOnly={!!p.source && !p.source.editable()}
        accessibilityLabel={caption(
          p.phase === "before" ? "前置脚本" : "后置脚本",
        )}
        language="javascript"
        lineNumbers={true}
        viewState={p.source ? undefined : w.editorView(key)}
        folding={!p.source}
        softWrap
        ref={(v) => {
          input = v;
          p.bind?.(v);
        }}
        value={text()}
        onChange={({ value }) => { if (owns()) write(value); }}
        completion={snippets() && (!p.source || p.source.editable())}
        onCompletionRequest={({ id, trigger }) => {
          if (!input || !owns()) return;
          input.presentCompletions(id, trigger === "invoked" ? examples.map(item => ({
            kind: "snippet" as const,
            label: caption(item.label),
            filterText: item.code,
            documentation: item.code,
            insertText: item.code,
          })) : []);
        }}
        onInlineCompletionRequest={({ id, position }) => {
          if (!input || !owns() || !snippets() || position.column < 3) return;
          const source = text();
          const caret = codeOffset(source, position);
          if (caret < source.length && !/[\r\n]/.test(source[caret])) return;
          const prefix = source.slice(caret - position.column, caret).trimStart();
          if (prefix.length < 3) return;
          const example = examples.find(({ code }) => code.startsWith(prefix) && code.length > prefix.length);
          if (example) input.presentInlineCompletion(id, example.code.slice(prefix.length));
        }}
        onSelectionChange={({ selections }) => {
          const selection = selections.at(-1);
          if (!selection) return;
          const first = codeOffset(text(), selection.anchor);
          const last = codeOffset(text(), selection.head);
          end = Math.max(first, last);
        }}
        placeholder={
          p.phase === "before"
            ? "apt.setVar('requestId', 'demo');"
            : "pm.test('status', () => pm.expect(pm.response.code).to.equal(200));"
        }
        style={{
          flex: compact() ? undefined : 1,
          minWidth: 0,
          height: tall(),
          borderWidth: 1,
          borderColor: "transparent",
          borderRadius: 0,
          backgroundColor: colors().bg,
        }}
        styles={{ content: { padding: 8 } }}
      />
      <If when={!!p.expand}>
        {() => (
          <Button
            title="展开脚本编辑器"
            icon="editor-expand"
            onPress={p.expand}
            style={{
              position: "absolute",
              top: 3,
              right: snippets() && !compact() ? sidebarWidth() + 6 : 6,
              width: 24,
              height: 24,
              paddingHorizontal: 0,
              zIndex: 1,
            }}
          />
        )}
      </If>
      <If when={snippets()}>
        {() => (
          <View
            style={{
              minWidth: 0,
              width: compact() ? "100%" : sidebarWidth(),
              borderLeftWidth: 1,
              borderColor: colors().line,
              height: compact() ? (p.folded ? 35 : 160) : tall(),
              overflow: "hidden",
            }}
          >
            <View
              testID="script-snippets"
              role="button"
              focusable
              accessibilityLabel="常用脚本"
              accessibilityState={{ expanded: !p.folded }}
              onPress={() => p.fold(!p.folded)}
              style={{
                ...row,
                flexDirection: p.folded && !compact() ? "column" : "row",
                alignItems: "center",
                justifyContent:
                  p.folded && !compact() ? "flex-start" : "space-between",
                gap: 6,
                minHeight: 34,
                height: p.folded && !compact() ? "100%" : undefined,
                paddingHorizontal: 8,
                paddingVertical: p.folded && !compact() ? 7 : 3,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{
                outlineWidth: 2,
                outlineColor: colors().blue,
                outlineOffset: -2,
              }}
            >
              <Label
                wrap={p.folded && !compact()}
                style={{ lineHeight: points(20) }}
              >
                {p.folded && !compact() ? "常\n用\n脚\n本" : "常用脚本"}
              </Label>
              <Glyph
                name={p.folded ? "chevron-left" : "chevron-right"}
                size={12}
              />
            </View>
            <If when={!p.folded}>
              {() => (
                <>
                  <Button
                    label="如何使用脚本"
                    size={12}
                    color={colors().muted}
                    style={{
                      height: 25,
                      justifyContent: "flex-start",
                      paddingHorizontal: 9,
                    }}
                    onPress={() => help.set(true)}
                  />
                  <If when={help()}>
                    {() => (
                      <ShareWindow
                        title="如何使用脚本"
                        width={510}
                        height={310}
                        action="关闭"
                        submit="close"
                        close={() => help.set(false)}
                      >
                        <Label wrap>
                          {p.phase === "before"
                            ? "预执行脚本在发送请求之前运行，可设置请求头、参数和变量。"
                            : "后执行脚本在收到响应之后运行，可读取响应、执行断言和提取变量。"}
                        </Label>
                        <Label wrap>
                          点击常用脚本，将示例插入光标所在行的下一行。请将示例中的变量名和值换成接口实际使用的内容。
                        </Label>
                        <Label wrap>
                          发送请求时，已启用的操作按卡片顺序运行。清空变量和发送额外请求的示例会产生实际操作，请先检查脚本。
                        </Label>
                      </ShareWindow>
                    )}
                  </If>
                  <Scroll style={{ flex: 1 }}>
                    <Each of={examples} key={(v) => v.id}>
                      {(item) => (
                        <Button
                          id={"script-snippet-" + item().id}
                          label={item().label}
                          style={{
                            height: 28,
                            justifyContent: "flex-start",
                            paddingHorizontal: 9,
                            borderRadius: 0,
                          }}
                          onPress={() => insert(item().code)}
                        />
                      )}
                    </Each>
                  </Scroll>
                </>
              )}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}
