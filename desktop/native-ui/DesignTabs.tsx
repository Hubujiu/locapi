import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, effect, reduceMotion, signal, windowSize, type ViewRef } from "nsh";
import { Button, Choice, Label, caption, colors, row } from "./controls";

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
  const refs = new Map<string, ViewRef>();
  const viewportWidth = signal(0);
  const tabsWidth = signal(0);
  const statusTabs = p.variant === "status";
  const overflow = () =>
    statusTabs && viewportWidth() > 0 && tabsWidth() > viewportWidth() + 1;
  let previousStatus = p.value;
  effect(() => {
    const value = p.value;
    if (!statusTabs || value === previousStatus) return;
    previousStatus = value;
    requestAnimationFrame(() => {
      if (p.value !== value) return;
      refs.get(value)?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceMotion(),
      });
    });
  });
  function move(key: string, value: string) {
    const keys = p.tabs.map((tab) => tab[0]);
    const target = adjacentTab(keys, value, key);
    if (target) {
      p.change(target);
      if (p.value !== target) return;
      const button = refs.get(target);
      button?.focus();
      button?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
    }
  }
  const tabHeight = () => p.height ?? (p.variant === "status" ? 38 : 42);
  const tabList = () => (
    <Scroll
      horizontal
      scrollbar={false}
      accessibilityLabel={p.label}
      style={{
        height: tabHeight(),
        flex: statusTabs ? 1 : undefined,
        flexShrink: 0,
        minWidth: 0,
        borderBottomWidth: p.variant ? 0 : 1,
        borderColor: colors().line,
      }}
    >
      <View
        role="tablist"
        onLayout={statusTabs
          ? (event) => tabsWidth.set(event.bounds.size.width)
          : undefined}
        style={{
          ...row,
          height: "100%",
          alignItems: p.variant === "status" ? "flex-end" : "center",
          gap: p.variant === "buttons" ? 2 : p.variant === "status" ? 4 : 6,
          padding: p.variant === "buttons" ? 2 : 0,
          borderRadius: p.variant === "buttons" ? cornerRadius : 0,
          backgroundColor:
            p.variant === "buttons" ? colors().panel : "transparent",
        }}
      >
        <Each of={p.tabs} key={(tab) => tab[0]}>
          {(tab) => {
            const active = () => p.value === tab()[0];
            if (p.variant === "status") {
              return (
                <Button
                  id={p.id + "-" + tab()[0]}
                  title={tab()[1]}
                  tooltip={tab()[1].length > 20 ? tab()[1] : undefined}
                  tooltipMaxWidth={290}
                  role="tab"
                  selected={active()}
                  tabStop={active()}
                  bind={(v) => refs.set(tab()[0], v)}
                  onKey={(key) => move(key, tab()[0])}
                  style={{
                    height: active() ? tabHeight() : tabHeight() - 2,
                    marginBottom: active() ? 0 : 1,
                    borderRadius: 0,
                    borderTopLeftRadius: cornerRadius,
                    borderTopRightRadius: cornerRadius,
                    paddingHorizontal: 16,
                    backgroundColor: active() ? colors().bg : "transparent",
                    borderWidth: active() ? 1 : 0,
                    borderBottomWidth: 0,
                    borderColor: active() ? colors().line : "transparent",
                  }}
                  hoverStyle={{
                    backgroundColor: active() ? colors().bg : colors().subtle,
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
                </Button>
              );
            }
            return (
              <Button
                id={p.id + "-" + tab()[0]}
                label={tab()[1]}
                role="tab"
                selected={active()}
                tabStop={active()}
                color={
                  p.variant
                    ? active()
                      ? colors().text
                      : colors().muted
                    : undefined
                }
                bind={(v) => refs.set(tab()[0], v)}
                onKey={(key) => move(key, tab()[0])}
                style={{
                  height: tabHeight() - (p.variant === "buttons" ? 4 : 1),
                  borderRadius: p.variant ? cornerRadius : 0,
                  paddingHorizontal: 9,
                  backgroundColor:
                    p.variant === "buttons" && active()
                      ? colors().top
                      : "transparent",
                  borderWidth: 0,
                  borderBottomWidth: p.variant ? 0 : 2,
                  borderColor: active() ? colors().blue : "transparent",
                }}
                onPress={() => p.change(tab()[0])}
              />
            );
          }}
        </Each>
      </View>
    </Scroll>
  );
  if (!statusTabs) return tabList();
  return (
    <View
      onLayout={(event) => viewportWidth.set(event.bounds.size.width)}
      style={{ ...row, minWidth: 0, height: tabHeight(), gap: 4 }}
    >
      {tabList()}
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
              width: 30,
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
