import { View, effect, signal } from "nsh";
import type { EditorRef, EditorSearchResult } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Button, Field, Label, caption, colors, row } from "./controls";

export function createEditorFind(p: {
  id: string;
  open: () => boolean;
  owner: () => string;
  closeFind?: () => void;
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
    if (p.open())
      requestAnimationFrame(() => {
        if (p.open()) searchInput?.focus();
      });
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
  const panel = () => (
    <If when={p.open()}>
      {() => (
        <View
          style={{
            gap: 6,
            padding: 6,
            backgroundColor: colors().subtle,
            backgroundImage: colors().headerFill,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
          }}
        >
          <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
            <Field
              id={p.id + "-find-input"}
              label="查找"
              placeholder={caption("查找")}
              value={query()}
              change={query.set}
              submit={findNext}
              bind={(v) => (searchInput = v)}
              style={{ flexGrow: 1, flexBasis: 64, minWidth: 64, height: 29 }}
            />
            <View style={{ ...row, gap: 3, flexWrap: "wrap", flexShrink: 1, minWidth: 0 }}>
              <Button
                label="Aa"
                title={caption("区分大小写")}
                selected={caseSensitive()}
                style={toggleStyle}
                onPress={() => caseSensitive.set(!caseSensitive())}
              />
              <Button
                label="ab"
                title={caption("全字匹配")}
                selected={wholeWord()}
                style={toggleStyle}
                onPress={() => wholeWord.set(!wholeWord())}
              />
              <Button
                label=".*"
                title={caption("正则表达式")}
                selected={regex()}
                style={toggleStyle}
                onPress={() => regex.set(!regex())}
              />
              <Button
                title={caption("上一个匹配项")}
                icon="arrow-up"
                disabled={!hasMatches()}
                style={toggleStyle}
                onPress={() => editor?.run("findPrevious")}
              />
              <Button
                title={caption("下一个匹配项")}
                icon="arrow-down"
                disabled={!hasMatches()}
                style={toggleStyle}
                onPress={findNext}
              />
              <Button
                title={caption("切换替换栏")}
                icon="edit"
                selected={replacing()}
                style={toggleStyle}
                onPress={() => replacing.set(!replacing())}
              />
              <Button
                title={caption("关闭查找")}
                icon="close"
                style={toggleStyle}
                onPress={p.closeFind}
              />
            </View>
          </View>
          <If when={replacing()}>
            {() => (
              <View style={{ ...row, gap: 4, flexWrap: "wrap" }}>
                <Field
                  id={p.id + "-replace-input"}
                  label="替换为"
                  placeholder={caption("替换为")}
                  value={replacement()}
                  change={replacement.set}
                  style={{
                    flexGrow: 1,
                    flexBasis: 64,
                    minWidth: 64,
                    height: 29,
                  }}
                />
                <Button
                  label={caption("替换一处")}
                  size={12}
                  disabled={!hasMatches()}
                  onPress={replaceCurrent}
                />
                <Button
                  label={caption("全部替换")}
                  size={12}
                  disabled={!hasMatches()}
                  onPress={() => void editor?.replaceAll(replacement())}
                />
              </View>
            )}
          </If>
          <If when={!!query()}>
            {() => (
              <Label
                size={11}
                wrap
                color={result().error ? colors().red : colors().secondary}
              >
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
  );
  return {
    panel,
    bind: (value: EditorRef) => {
      editor = value;
    },
    search: () =>
      p.open()
        ? {
            query: query(),
            caseSensitive: caseSensitive(),
            wholeWord: wholeWord(),
            regex: regex(),
          }
        : null,
    showResult: (value: EditorSearchResult) => result.set(value),
  };
}
