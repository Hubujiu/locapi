import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import {
  cleanup,
  computed,
  effect,
  keymap,
  reduceMotion,
  signal,
  View,
  windowSize,
  type ViewRef,
} from "nsh";
import {
  Button,
  Choice,
  DropdownArrow,
  DropdownItem,
  DropdownMenu,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";

export const workspaceTabBarHeight = 38;

export type WorkspaceTab = {
  kind: "http" | "doc" | "wire" | "folder" | "interfaces";
  id: string;
  key: string;
  name: string;
  badge: string;
  draft: boolean;
};

export const tabActions = [
  ["close-all", "关闭所有标签"],
  ["force-all", "强制关闭所有标签"],
  ["close-others", "关闭其他标签"],
  ["force-others", "强制关闭其他所有标签"],
  ["save", "保存所有标签"],
] as const;

function badgeColor(tab: WorkspaceTab) {
  const light = colors().bg === "#ffffff";
  const method = tab.badge;
  if (tab.kind === "http" && method !== "GQL") return httpMethodColor(method);
  if (method === "GQL" || method === "WS")
    return light ? "#7c3aed" : "#a78bfa";
  if (method === "MD" || method === "SSE" || method === "TCP")
    return light ? "#0284c7" : "#38bdf8";
  if (method === "gRPC" || method === "IO" || method === "目录")
    return colors().blue;
  return colors().green;
}

function unsavedDotColor() {
  return colors().bg === "#ffffff" ? "#ef4444" : "#f87171";
}

export function WorkspaceTabItem(p: {
  tab: WorkspaceTab;
  active: boolean;
  availableWidth: number;
  bind: (node: any) => void;
  bindSwitch: (node: any) => void;
  select: () => void;
  close: (restoreFocus: () => void) => void;
  move: (key: string) => void;
}) {
  const tabHover = signal(false),
    closeHover = signal(false),
    closeFocused = signal(false);
  let closeButton: ViewRef | undefined;
  const t = () => p.tab;
  const isLight = () => colors().bg === "#ffffff";
  const title = () => (t().badge === "GQL" ? "GraphQL " : "") + t().name;
  const inactiveBg = () =>
    isLight()
      ? tabHover()
        ? "rgba(255,255,255,0.86)"
        : "rgba(255,255,255,0.46)"
      : tabHover()
        ? "rgba(255,255,255,0.08)"
        : "rgba(255,255,255,0.032)";
  const inactiveBorder = () =>
    isLight()
      ? tabHover()
        ? colors().chromeBorder
        : "rgba(205,212,227,0.62)"
      : tabHover()
        ? colors().edge
        : "rgba(50,62,86,0.52)";
  return (
    <View
      testID={
        t().kind === "wire" ? "wire-tab-" + t().id : "workspace-tab-" + t().key
      }
      ref={p.bind}
      onMouseEnter={() => tabHover.set(true)}
      onMouseLeave={() => tabHover.set(false)}
      style={{
        ...row,
        height: 28,
        minWidth: 0,
        maxWidth: Math.min(220, p.availableWidth || 220),
        flexShrink: 0,
        paddingRight: 4,
        borderRadius: cornerRadius,
        borderWidth: 1,
        borderColor: p.active
          ? isLight()
            ? colors().chromeBorder
            : colors().edge
          : inactiveBorder(),
        backgroundColor: p.active
          ? isLight()
            ? colors().bg
            : colors().surface
          : inactiveBg(),
        boxShadow: p.active ? colors().chromeShadow : undefined,
        transitionProperty: reduceMotion()
          ? "none"
          : "background-color, border-color",
        transitionDuration: reduceMotion() ? 0 : 120,
      }}
    >
      <Button
        role="tab"
        id={
          (t().kind === "doc" ? "document" : t().kind) +
          "-tab-" +
          t().id +
          (t().kind === "wire" ? "-switch" : "")
        }
        bind={p.bindSwitch}
        title={title()}
        selected={p.active}
        tabStop={p.active}
        pointerHighlight={false}
        onKey={p.move}
        onPress={p.select}
        style={{
          height: 26,
          minWidth: 0,
          flexShrink: 1,
          paddingLeft: 9,
          paddingRight: 4,
          gap: 6,
          backgroundColor: "transparent",
        }}
      >
        <If when={t().badge}>
          {() => (
            <Label size={10} bold color={badgeColor(t())} style={{ flexShrink: 0 }}>
              {t().badge}
            </Label>
          )}
        </If>
        <Label
          size={12}
          style={{
            minWidth: 0,
            flexShrink: 1,
            fontWeight: p.active ? "600" : "400",
          }}
          color={p.active || tabHover() ? colors().text : colors().secondary}
        >
          {t().name}
        </Label>
      </Button>
      <If when={t().draft}>
        {() => (
          <View
            testID={"unsaved-dot-" + t().key}
            accessibilityLabel={caption("未保存")}
            style={{
              width: 7,
              height: 7,
              flexShrink: 0,
              borderRadius: 3.5,
              backgroundColor: unsavedDotColor(),
            }}
          />
        )}
      </If>
      <View
        role="button"
        focusable
        ref={(node) => (closeButton = node)}
        accessibilityLabel={caption("关闭") + " " + t().name}
        testID={"close-tab-" + t().key}
        onPress={() => p.close(() => closeButton?.focus())}
        onMouseEnter={() => closeHover.set(true)}
        onMouseLeave={() => closeHover.set(false)}
        onFocus={() => closeFocused.set(true)}
        onBlur={() => closeFocused.set(false)}
        style={{
          width: 20,
          height: 20,
          borderRadius: 4,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          cursor: "pointer",
          transitionProperty: reduceMotion()
            ? "none"
            : "background-color, opacity",
          transitionDuration: reduceMotion() ? 0 : 110,
        }}
        hoverStyle={{
          backgroundColor: p.active ? colors().hover : colors().soft,
        }}
        focusVisibleStyle={{
          outlineWidth: 2,
          outlineColor: colors().blue,
          outlineOffset: -2,
        }}
      >
        <View
          style={{
            opacity:
              p.active || tabHover() || closeHover() || closeFocused()
                ? 1
                : 0.62,
          }}
        >
          <Glyph
            name="close"
            size={10}
            color={
              closeHover() || closeFocused() ? colors().text : colors().muted
            }
          />
        </View>
      </View>
    </View>
  );
}

export function WorkspaceTabMenu(p: {
  list?: boolean;
  align?: "start" | "end";
  compact?: boolean;
  tabs: WorkspaceTab[];
  selected: string;
  choose: (tab: WorkspaceTab) => void;
  action: (action: string) => void;
}) {
  const open = signal(false);
  let trigger: any, firstItem: any;
  const label = () => caption(p.list ? "已打开的标签" : "标签操作");
  const available = (id: string) =>
    id.endsWith("others")
      ? p.tabs.length >= 2 && !!p.selected
      : p.tabs.length >= 1;
  effect(() => {
    if (!open()) return;
    const dismiss = () => open.set(false);
    cleanup(
      keymap.bind({ tab: dismiss, "shift+tab": dismiss }, { passThrough: true }),
    );
  });
  return (
    <DropdownMenu
      align={p.align || "end"}
      offset={5}
      margin={10}
      open={open()}
      onOpenChange={(e) => {
        open.set(e.open);
        if (!e.open && e.reason === "cancel")
          setTimeout(() => trigger?.focus(), 0);
      }}
      trigger={
        <View
          role="button"
          focusable
          ref={(v) => (trigger = v)}
          accessibilityLabel={label()}
          accessibilityState={{ expanded: open(), hasPopup: true }}
          tooltip={open() ? undefined : <TooltipBubble text={label()} />}
          testID={p.list ? "tab-list" : "tab-actions"}
          captureKeys={["ArrowDown"]}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              open.set(true);
              setTimeout(() => {
                if (open()) firstItem?.focus();
              }, 0);
            }
          }}
          style={{
            width: p.compact || windowSize().width <= 480 ? 21 : 26,
            height: 26,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            backgroundColor: open() ? colors().soft : "transparent",
          }}
          hoverStyle={{ backgroundColor: colors().hover }}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
        >
          <If
            when={p.list}
            else={
              <Glyph
                name="more"
                size={15}
                color={open() ? colors().blue : colors().muted}
              />
            }
          >
            {() => (
              <DropdownArrow
                open={open()}
                size={13}
                color={open() ? colors().blue : colors().muted}
              />
            )}
          </If>
        </View>
      }
      popupStyle={{
        minWidth: 174,
        maxWidth: Math.min(320, windowSize().width - 24),
        maxHeight: Math.min(336, windowSize().height * 0.6),
        backgroundColor: colors().surface,
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        padding: 6,
        boxShadow: colors().shadow,
      }}
    >
      <If
        when={p.list}
        else={
          <Each of={tabActions} key={(v) => v[0]}>
            {(action, i) => (
              <DropdownItem
                ref={(v) => {
                  if (i() === 0) firstItem = v;
                }}
                testID={"workspace-action-" + action()[0]}
                accessibilityLabel={caption(action()[1])}
                disabled={!available(action()[0])}
                onSelect={() => p.action(action()[0])}
                style={{
                  height: 33,
                  paddingHorizontal: 9,
                  justifyContent: "center",
                  opacity: available(action()[0]) ? 1 : 0.45,
                }}
              >
                <Label color={colors().secondary}>{caption(action()[1])}</Label>
              </DropdownItem>
            )}
          </Each>
        }
      >
        {() => (
          <View>
            <If when={!p.tabs.length}>
              {() => (
                <Label color={colors().muted} style={{ padding: 9 }}>
                  {caption("暂无已打开的标签")}
                </Label>
              )}
            </If>
            <Each of={p.tabs} key={(v) => v.key}>
              {(tab, i) => (
                <DropdownItem
                  ref={(v) => {
                    if (i() === 0) firstItem = v;
                  }}
                  testID={"workspace-list-" + tab().key}
                  accessibilityLabel={tab().badge + " " + tab().name}
                  onSelect={() => p.choose(tab())}
                  style={{
                    ...row,
                    height: 33,
                    paddingHorizontal: 9,
                    gap: 7,
                    borderRadius: cornerRadius,
                    maxWidth: Math.min(292, windowSize().width - 50),
                  }}
                >
                  <Label size={11} bold color={badgeColor(tab())}>
                    {tab().badge}
                  </Label>
                  <Label
                    color={
                      p.selected === tab().key
                        ? colors().blue
                        : colors().secondary
                    }
                    style={{ flexShrink: 1, fontSize: 13 }}
                  >
                    {tab().name}
                  </Label>
                  <View
                    style={{
                      marginLeft: "auto",
                      width: 10,
                      alignItems: "center",
                    }}
                  >
                    <If when={tab().draft}>
                      {() => (
                        <View
                          accessibilityLabel={caption("未保存")}
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: 3.5,
                            backgroundColor: unsavedDotColor(),
                          }}
                        />
                      )}
                    </If>
                  </View>
                </DropdownItem>
              )}
            </Each>
          </View>
        )}
      </If>
    </DropdownMenu>
  );
}

export function EnvironmentCapsule(p: {
  environments: { id: string; name: string }[];
  value: string;
  compact?: boolean;
  onChange: (id: string) => void;
  onOpenSettings: () => void;
}) {
  const isLight = () => colors().bg === "#ffffff";
  const activeName = () =>
    p.environments.find((e) => e.id === p.value)?.name ||
    p.environments[0]?.name ||
    "";
  const environmentChoices = computed(() => {
    const counts = new Map<string, number>();
    for (const { name } of p.environments)
      counts.set(name, (counts.get(name) || 0) + 1);
    const labels = new Map<string, number>();
    const options = p.environments.map(({ id, name }) => {
      const origin = /^apipost-[a-f0-9]{20}-env-[a-f0-9]{20}$/.test(id)
        ? caption("Apipost 导入")
        : caption("项目环境");
      const label = counts.get(name)! > 1 ? origin + " · " + name : name;
      labels.set(label, (labels.get(label) || 0) + 1);
      return { label, value: id };
    });
    const appearances = new Map<string, number>();
    return {
      duplicateNames: [...counts.values()].some((count) => count > 1),
      options: options.map((option) => {
        if (labels.get(option.label) === 1) return option;
        const position = (appearances.get(option.label) || 0) + 1;
        appearances.set(option.label, position);
        return { ...option, label: position + " · " + option.label };
      }),
    };
  });
  const activeLabel = () =>
    environmentChoices().options.find((option) => option.value === p.value)
      ?.label || activeName();
  const initial = () => Array.from(activeName().trim())[0] || "环";
  return (
    <View
      testID="environment-capsule"
      style={{
        ...row,
        height: 28,
        paddingHorizontal: 2,
        borderRadius: cornerRadius,
        borderWidth: 1,
        borderColor: isLight() ? colors().chromeBorder : colors().edge,
        backgroundColor: isLight() ? colors().bg : colors().surface,
        boxShadow: colors().chromeShadow,
        flexShrink: 0,
      }}
    >
      <If when={p.environments.length > 0}>
        {() => (
          <View style={row}>
            <Choice
              id="environment"
              label="环境"
              value={p.value}
              fontSize={12}
              color={colors().text}
              valueTooltip={activeLabel()}
              popupAlign={environmentChoices().duplicateNames ? "end" : "start"}
              popupMinWidth={environmentChoices().duplicateNames ? 224 : 156}
              options={environmentChoices().options}
              change={p.onChange}
              leading={
                <View
                  accessibilityElementsHidden
                  style={{
                    width: 17,
                    height: 17,
                    borderRadius: 4,
                    backgroundColor: colors().soft,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Label size={10} bold color={colors().blue}>
                    {initial()}
                  </Label>
                </View>
              }
              style={{
                width: p.compact ? 123 : 164,
                height: 24,
                paddingHorizontal: 6,
              }}
            />
            <View
              accessibilityElementsHidden
              style={{
                width: 1,
                height: 14,
                marginHorizontal: 2,
                backgroundColor: colors().chromeDivider,
                flexShrink: 0,
              }}
            />
          </View>
        )}
      </If>
      <Button
        icon="env-settings"
        title={caption("环境管理")}
        size={14}
        style={{
          width: 24,
          height: 24,
          paddingHorizontal: 0,
          borderRadius: 4,
        }}
        onPress={p.onOpenSettings}
      />
    </View>
  );
}
