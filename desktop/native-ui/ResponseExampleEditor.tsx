import { View, effect, signal } from "nsh";
import type { EditorProps, EditorRef, EditorSearchResult } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { BodyEditor } from "./BodyEditor";
import { Button, Field, Label, caption, colors, row } from "./controls";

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
  const query = signal("");
  const replacement = signal("");
  const replacing = signal(false);
  const caseSensitive = signal(false);
  const wholeWord = signal(false);
  const regex = signal(false);
  const result = signal<EditorSearchResult>({ count: 0 });
  let editor: EditorRef | undefined;
  let searchInput: { focus(): void } | undefined;
  let lastOwner = p.owner();

  effect(() => {
    const owner = p.owner();
    if (owner !== lastOwner) {
      lastOwner = owner;
      query.set("");
      replacement.set("");
      replacing.set(false);
      result.set({ count: 0 });
    }
  });
  effect(() => {
    if (p.findOpen)
      requestAnimationFrame(() => { if (p.findOpen) searchInput?.focus(); });
  });

  const hasMatches = () => !!query() && result().count > 0 && !result().error;
  function findNext() {
    if (hasMatches()) editor?.run("findNext");
  }
  function replaceCurrent() {
    if (!hasMatches()) return;
    if (result().current == null) findNext();
    editor?.replace(replacement());
  }
  const toggleStyle = { width: 28, height: 28, paddingHorizontal: 0 };
  return (
    <View style={p.expanded ? { flex: 1, minHeight: 0, gap: 6 } : { gap: 6 }}>
      <If when={p.findOpen}>
        {() => (
          <View
            style={{
              gap: 6,
              padding: 6,
              backgroundColor: colors().subtle,
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
            }}
          >
            <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
              <Field
                id="design-example-find-input"
                label="查找"
                placeholder={caption("查找")}
                value={query()}
                change={query.set}
                submit={findNext}
                bind={(v) => (searchInput = v)}
                style={{ flexGrow: 1, flexBasis: 98, minWidth: 98, height: 29 }}
              />
              <View style={{ ...row, gap: 3 }}>
                <Button label="Aa" title={caption("区分大小写")} selected={caseSensitive()}
                  style={toggleStyle} onPress={() => caseSensitive.set(!caseSensitive())} />
                <Button label="ab" title={caption("全字匹配")} selected={wholeWord()}
                  style={toggleStyle} onPress={() => wholeWord.set(!wholeWord())} />
                <Button label=".*" title={caption("正则表达式")} selected={regex()}
                  style={toggleStyle} onPress={() => regex.set(!regex())} />
                <Button title={caption("上一个匹配项")} icon="arrow-up"
                  disabled={!hasMatches()} style={toggleStyle}
                  onPress={() => editor?.run("findPrevious")} />
                <Button title={caption("下一个匹配项")} icon="arrow-down"
                  disabled={!hasMatches()} style={toggleStyle} onPress={findNext} />
                <Button title={caption("切换替换栏")} icon="edit"
                  selected={replacing()} style={toggleStyle}
                  onPress={() => replacing.set(!replacing())} />
                <Button title={caption("关闭查找")} icon="close"
                  style={toggleStyle} onPress={p.closeFind} />
              </View>
            </View>
            <If when={replacing()}>
              {() => (
                <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
                  <Field
                    id="design-example-replace-input"
                    label="替换为"
                    placeholder={caption("替换为")}
                    value={replacement()}
                    change={replacement.set}
                    style={{ flexGrow: 1, flexBasis: 98, minWidth: 98, height: 29 }}
                  />
                  <Button label={caption("替换一处")} size={12} disabled={!hasMatches()}
                    onPress={replaceCurrent} />
                  <Button label={caption("全部替换")} size={12} disabled={!hasMatches()}
                    onPress={() => void editor?.replaceAll(replacement())} />
                </View>
              )}
            </If>
            <If when={!!query()}>
              {() => (
                <Label size={11} wrap color={result().error ? colors().red : colors().secondary}>
                  {result().error
                    ? caption("正则表达式无效")
                    : result().count
                      ? result().count + " " + caption("处匹配")
                      : caption("无匹配")}
                </Label>
              )}
            </If>
          </View>
        )}
      </If>
      <BodyEditor
        id={p.id}
        label={p.label}
        value={p.value}
        language={p.language}
        wrap={p.expanded || p.language !== "json"}
        font={13}
        line={18}
        decorations={[]}
        search={p.findOpen ? { query: query(), caseSensitive: caseSensitive(), wholeWord: wholeWord(), regex: regex() } : null}
        onSearchChange={(event) => result.set(event.result)}
        onFind={p.openFind}
        bind={() => {}}
        bindNative={(v) => {
          editor = v;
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
