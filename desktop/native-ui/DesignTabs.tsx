import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, effect, signal, windowSize, type ViewRef } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { reduceAppMotion } from "./Motion";
import { Choice, Label, TooltipBubble, caption, colors, row } from "./controls";
import { SegmentedTabs } from "./SegmentedTabs";
import { UnderlineTabs } from "./UnderlineTabs";

export function adjacentTab(
  keys: readonly string[],
  value: string,
  key: string,
) {
  const index = keys.indexOf(value);
  return key === "Home"
    ? keys[0]
    : key === "End"
      ? keys.at(-1)
      : key === "ArrowLeft"
        ? keys[(index + keys.length - 1) % keys.length]
        : key === "ArrowRight"
          ? keys[(index + 1) % keys.length]
          : null;
}

export function DesignTabs(p: {
  id: string;
  label: string;
  tabs: readonly (readonly string[])[];
  value: string;
  change: (value: string) => void;
  height?: number;
  variant?: "status" | "buttons";
}) {
  if (!p.variant) {
    return (
      <UnderlineTabs
        label={p.label}
        prefix={p.id + "-"}
        items={p.tabs.map(([key, label]) => ({ key, label }))}
        value={p.value}
        onChange={p.change}
        height={p.height ?? 42}
        gap={6}
        tabPadding={9}
        fontSize={13}
      />
    );
  }
  if (p.variant === "buttons") {
    return (
      <SegmentedTabs
        label={p.label}
        items={p.tabs.map(([key, label]) => ({
          key,
          label,
          id: p.id + "-" + key,
        }))}
        selected={p.value}
        onSelect={p.change}
        compact={p.height !== undefined && p.height <= 30}
      />
    );
  }
  const refs = new Map<string, ViewRef>();
  const viewportWidth = signal(0);
  const tabsWidth = signal(0);
  const overflow = () =>
    viewportWidth() > 0 && tabsWidth() > viewportWidth() + 1;
  let previousStatus = p.value;
  effect(() => {
    const value = p.value;
    if (value === previousStatus) return;
    previousStatus = value;
    requestAnimationFrame(() => {
      if (p.value !== value) return;
      refs.get(value)?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceAppMotion(),
      });
    });
  });
  const tabHeight = () => p.height ?? 38;
  return (
    <View
      onLayout={(event) => viewportWidth.set(event.bounds.size.width)}
      style={{ ...row, minWidth: 0, height: tabHeight(), gap: 4 }}
    >
      <Scroll
        horizontal
        scrollbar={false}
        accessibilityLabel={p.label}
        style={{
          height: tabHeight(),
          flex: 1,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <Tabs
          orientation="horizontal"
          accessibilityLabel={caption(p.label)}
          onLayout={(event) => tabsWidth.set(event.bounds.size.width)}
          style={{
            ...row,
            height: "100%",
            alignItems: "flex-end",
            gap: 4,
          }}
        >
          <Each of={p.tabs} key={(tab) => tab[0]}>
            {(tab) => {
              const active = () => p.value === tab()[0];
              return (
                <Tab
                  testID={p.id + "-" + tab()[0]}
                  accessibilityLabel={tab()[1]}
                  tooltip={
                    tab()[1].length > 20 ? (
                      <TooltipBubble text={tab()[1]} wrap maxWidth={290} />
                    ) : undefined
                  }
                  selected={active()}
                  ref={(v) => {
                    if (v) refs.set(tab()[0], v);
                    else refs.delete(tab()[0]);
                  }}
                  style={{
                    ...row,
                    justifyContent: "center",
                    height: active() ? tabHeight() : tabHeight() - 1,
                    marginBottom: active() ? 0 : 1,
                    borderRadius: 0,
                    borderTopLeftRadius: cornerRadius,
                    borderTopRightRadius: cornerRadius,
                    minWidth: 110,
                    paddingHorizontal: 16,
                    backgroundColor: active() ? colors().bg : colors().panel,
                    borderWidth: 1,
                    borderBottomWidth: 0,
                    borderColor: colors().line,
                    cursor: "pointer",
                    transitionProperty: reduceAppMotion()
                      ? "none"
                      : "background-color",
                    transitionDuration: reduceAppMotion() ? 0 : 140,
                  }}
                  hoverStyle={{
                    backgroundColor: active() ? colors().bg : colors().subtle,
                  }}
                  focusVisibleStyle={{
                    outlineWidth: 2,
                    outlineOffset: -2,
                    outlineColor: colors().blue,
                  }}
                  onPress={() => p.change(tab()[0])}
                >
                  <Label
                    size={13}
                    color={active() ? colors().text : colors().muted}
                    style={{ fontWeight: active() ? "500" : "400" }}
                  >
                    {tab()[1]}
                  </Label>
                </Tab>
              );
            }}
          </Each>
        </Tabs>
      </Scroll>
      <If when={overflow()}>
        {() => (
          <Choice
            id={p.id + "-overflow"}
            label={caption("更多响应状态")}
            value=""
            options={p.tabs.map(([value, label]) => ({ value, label }))}
            change={p.change}
            valueTooltip={caption("更多响应状态")}
            popupMinWidth={Math.min(290, windowSize().width - 32)}
            popupAlign="end"
            style={{
              width: 34,
              paddingHorizontal: 6,
              height: 28,
              borderWidth: 1,
              borderColor: colors().line,
              backgroundColor: colors().subtle,
            }}
          />
        )}
      </If>
    </View>
  );
}
