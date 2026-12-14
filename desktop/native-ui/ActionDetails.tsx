import { View, signal, computed, cleanup, effect, type JSX } from "nsh";
import { Button, Field, Label, row, colors } from "./controls";
import { ShareWindow } from "./ShareWindow";
import { CodeField } from "./CodeEditor";
import { reduceAppMotion } from "./Motion";
import { jsonPathSegments } from "../../src/json-path.mjs";

export function PathTool(p: { path: string; json: string; close: () => void }) {
  const path = signal(p.path),
    input = signal(p.json || "{}"),
    large = signal(false);
  const result = computed(() => {
    try {
      if (!path().trim()) return "AssertionError: we need a path";
      let value = JSON.parse(input());
      for (const part of jsonPathSegments(path().trim())) {
        if (value == null || !Object.hasOwn(value, part)) return "未匹配到结果";
        value = value[part];
      }
      return JSON.stringify(value, null, 2);
    } catch (error) {
      return (error as Error).message;
    }
  });
  return (
    <ShareWindow
      title="JSONPath提取工具"
      width={760}
      height={508}
      splitEditor
      splitStyle={{ paddingTop: 8 }}
      close={p.close}
    >
      <Field
        id="path-expression"
        label="JSONPath表达式"
        placeholder="JSON Path表达式，如 $.data.info[0].name"
        value={path()}
        change={path.set}
        style={{ height: 34, borderRadius: 4 }}
      />
      <View style={{ flex: 1, flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, gap: 14, minWidth: 0 }}>
          <Label>JSON</Label>
          <CodeField
            id="path-input"
            label="JSON"
            language="json"
            lineNumbers
            value={input()}
            change={input.set}
            style={{ flex: 1, borderRadius: 0, borderColor: colors().line }}
          />
          <Button
            title={large() ? "恢复双栏" : "展开 JSON 编辑器"}
            icon={large() ? "chevron-left" : "editor-expand"}
            onPress={() => large.set(!large())}
            style={{
              position: "absolute",
              top: 35,
              right: 6,
              width: 24,
              height: 24,
              paddingHorizontal: 0,
            }}
          />
        </View>
        <If when={!large()}>
          {() => (
            <View style={{ flex: 1, gap: 14, minWidth: 0 }}>
              <Label>提取结果</Label>
              <CodeField
                id="path-result"
                label="提取结果"
                language="json"
                readonly
                lineNumbers
                value={result()}
                change={() => {}}
                style={{ flex: 1, borderRadius: 0, borderColor: colors().line }}
              />
            </View>
          )}
        </If>
      </View>
    </ShareWindow>
  );
}

// Measure the natural height inside the clipped viewport. The grip stays centered
// by layout, sharing the same motion as the header and the following cards.
export function ActionDetails(p: {
  open: boolean;
  enter: boolean;
  children: JSX.Element;
}) {
  const height = signal<number | undefined>(p.enter || !p.open ? 0 : undefined),
    natural = signal(0);
  let frame = 0,
    current = height();
  function setHeight(v: number | undefined) {
    current = v;
    height.set(v);
  }
  effect(() => {
    const full = natural(),
      open = p.open;
    if (!full) return;
    cancelAnimationFrame(frame);
    const from = current ?? full,
      to = open ? full : 0;
    if (reduceAppMotion() || from === to) {
      setHeight(open ? undefined : 0);
      return;
    }
    let start: number | undefined;
    function tick() {
      const now = Date.now();
      start ??= now;
      const t = Math.min(1, (now - start) / 220);
      setHeight(
        t === 1
          ? open
            ? undefined
            : 0
          : from + (to - from) * (1 - (1 - t) ** 3),
      );
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    cleanup(() => cancelAnimationFrame(frame));
  });
  return (
    <View
      style={{ height: height(), overflow: "hidden" }}
      accessibilityElementsHidden={!p.open}
    >
      <View
        style={{ flexShrink: 0, padding: 16 }}
        onLayout={(e) => natural.set(e.bounds.size.height)}
      >
        {p.children}
      </View>
    </View>
  );
}
