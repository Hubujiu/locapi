import { Scroll, View, computed, signal, windowSize } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  normalizeInterfaceTags,
  projectInterfaceTags,
} from "../../src/shared/resource-view.js";
import {
  Button,
  DropdownPopover,
  Field,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import type { Workspace } from "./workspace";

export function RequestTags(p: { w: Workspace }) {
  const w = p.w;
  const query = signal("");
  const opened = signal(false);
  const focused = signal(false);
  const width = signal(0);
  const tags = (): string[] => w.current()?.tags || [];
  const available = computed(() => projectInterfaceTags(w.project() || {}));
  const typed = () => query().trim();
  const suggestions = () => {
    const search = typed().toLocaleLowerCase();
    return available().filter(
      (tag) =>
        !tags().includes(tag) && tag.toLocaleLowerCase().includes(search),
    );
  };
  const canAdd = () =>
    !!typed() && !tags().includes(typed()) && !available().includes(typed());

  function close() {
    opened.set(false);
    query.set("");
  }
  function add(tag: string) {
    if (!tag || tags().includes(tag)) return;
    w.act(() => {
      w.edit({ tags: normalizeInterfaceTags([...tags(), tag]) });
      close();
    });
  }
  return (
    <View
      testID="design-request-tags"
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{
        ...row,
        flexWrap: "wrap",
        minHeight: 32,
        gap: 4,
        paddingHorizontal: 4,
        borderWidth: 1,
        borderRadius: cornerRadius,
        borderColor: opened() || focused() ? colors().blue : colors().edge,
        backgroundColor: colors().bg,
      }}
    >
      <Each of={tags()} key={(tag) => tag}>
        {(tag) => (
          <Button
            label={tag()}
            title={caption("移除标签") + " " + tag()}
            icon="close"
            size={12}
            selected
            style={{ height: 23, maxWidth: "100%", paddingHorizontal: 5 }}
            onPress={() =>
              w.edit({ tags: tags().filter((item) => item !== tag()) })
            }
          />
        )}
      </Each>
      <Field
        id="design-request-tags-input"
        label={caption("标签")}
        placeholder={tags().length ? "" : caption("请输入或选择标签")}
        value={query()}
        maxLength={100}
        focus={() => {
          focused.set(true);
          opened.set(true);
        }}
        blur={() => focused.set(false)}
        press={() => opened.set(true)}
        cancel={close}
        submit={() => add(typed() || suggestions()[0])}
        change={(text) => {
          query.set(text);
          opened.set(true);
        }}
        style={{
          flexGrow: 1,
          flexBasis: 110,
          minWidth: 0,
          height: 30,
          paddingHorizontal: 6,
          borderWidth: 0,
          backgroundColor: "transparent",
        }}
      />
      <DropdownPopover
        align="start"
        open={opened()}
        exitMotion={false}
        onOpenChange={(event) => {
          if (!event.open) close();
        }}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 1,
        }}
        popupStyle={{
          width: Math.min(width(), windowSize().width - 24),
          padding: 4,
        }}
        trigger={
          <View
            accessibilityElementsHidden
            style={{ height: 1, pointerEvents: "none" }}
          />
        }
      >
        <Scroll style={{ maxHeight: 180 }}>
          <Each of={suggestions()} key={(tag) => tag}>
            {(tag) => (
              <Button
                label={tag()}
                style={{ justifyContent: "flex-start" }}
                onPress={() => add(tag())}
              />
            )}
          </Each>
          <If when={canAdd()}>
            {() => (
              <Button
                id="design-request-tag-add"
                label={caption("添加") + "「" + typed() + "」"}
                icon="add"
                style={{ justifyContent: "flex-start" }}
                onPress={() => add(typed())}
              />
            )}
          </If>
          <If when={!suggestions().length && !canAdd()}>
            {() => (
              <Label size={12} color={colors().muted} style={{ padding: 8 }}>
                {caption("暂无标签")}
              </Label>
            )}
          </If>
        </Scroll>
      </DropdownPopover>
    </View>
  );
}
