import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  computed,
  effect,
  keymap,
  Scroll,
  signal,
  View,
  windowSize,
  type ViewRef,
  type ScrollRef,
  type JSX,
} from "nsh";
import { reduceAppMotion } from "./Motion";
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
import { protocolBadgeColor } from "./primitives";

const workspaceTabBarHeight = 38;

export type WorkspaceTab = {
  kind: "http" | "doc" | "wire" | "folder" | "interfaces";
  id: string;
  key: string;
  name: string;
  badge: string;
  draft: boolean;
};
export type WorkspaceSectionTab = Pick<WorkspaceTab, "id" | "key" | "name"> & {
  kind: "section";
  icon?: string;
  title?: string;
  draft?: boolean;
};

export type WorkspaceTabNavigation = {
  canScrollLeft: () => boolean;
  canScrollRight: () => boolean;
  scroll: (direction: -1 | 1) => void;
};

export function WorkspaceTabBar<T extends WorkspaceTab | WorkspaceSectionTab>(p: {
  id: string;
  label: string;
  tabs: T[];
  active: string;
  compact?: boolean;
  visible?: boolean;
  select: (tab: T) => void;
  move: (key: string, tab: T) => void;
  bindSwitch: (key: string, node: ViewRef | undefined) => void;
  canClose?: (tab: T) => boolean;
  close: (tab: T, restoreFocus: () => void) => void;
  add: (compact: boolean) => JSX.Element;
  action: (action: string) => void;
  actionTabs?: T[];
  actions?: readonly string[];
  utilities?: (compact: boolean, navigation: WorkspaceTabNavigation) => JSX.Element;
}) {
  const zoneWidth = signal(0);
  const barWidth = signal(0);
  const inlineWidth = signal(0);
  const stripWidth = signal(0);
  const contentWidth = signal(0);
  const offset = signal(0);
  const tabs = new Map<string, ViewRef>();
  let strip: ScrollRef | undefined;
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  const compactUtilities = () => !!p.compact && !!p.utilities;
  const availableWidth = () => {
    if (compactUtilities()) return stripWidth();
    return zoneWidth() ? Math.max(48, Math.floor(zoneWidth() - inlineWidth())) : 220;
  };
  const overflows = () => stripWidth() > 0 && contentWidth() > stripWidth() + 2;
  const navigation: WorkspaceTabNavigation = {
    canScrollLeft: () => overflows() && offset() > 2,
    canScrollRight: () => overflows() && offset() + stripWidth() < contentWidth() - 2,
    scroll(direction) {
      strip?.scrollTo({
        x: Math.max(0, offset() + direction * Math.max(100, stripWidth() * 0.7)),
        animated: !reduceAppMotion(),
      });
    },
  };
  function reveal() {
    if (revealTimer !== undefined) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      if (p.visible === false) return;
      if (contentWidth() > 0 && contentWidth() <= stripWidth()) {
        if (offset() > 0) strip?.scrollTo({ x: 0, animated: false });
        return;
      }
      tabs.get(p.active)?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: !reduceAppMotion(),
      });
    }, 0);
  }
  effect(() => {
    void p.active;
    if (p.visible !== false) reveal();
  });
  cleanup(() => {
    if (revealTimer !== undefined) clearTimeout(revealTimer);
    tabs.clear();
  });
  function actions(compact: boolean) {
    const actionTabs = () => p.actionTabs ?? p.tabs;
    return (
      <View
        testID="workspace-tab-inline-actions"
        onLayout={(e) => {
          if (!compactUtilities()) inlineWidth.set(e.bounds.size.width);
        }}
        style={{ ...row, flexShrink: 0, gap: compact ? 0 : 2, paddingLeft: compact ? 0 : 4 }}
      >
        {p.add(compact)}
        <WorkspaceTabMenu align={compact ? "end" : "start"} compact={compact}
          tabs={actionTabs()} selected={p.active} choose={p.select} action={p.action} actions={p.actions} />
        <WorkspaceTabMenu list align={compact ? "end" : "start"} compact={compact}
          tabs={actionTabs()} selected={p.active} choose={p.select} action={p.action} />
      </View>
    );
  }
  function fade(side: "left" | "right") {
    const direction = side === "left" ? 90 : 270;
    const rgb = () => colors().bg === "#ffffff" ? "244,246,250" : "16,20,28";
    return (
      <View testID={"tab-fade-" + side} accessibilityElementsHidden
        style={{
          position: "absolute", [side]: 0, top: 0, bottom: 0,
          width: side === "left" ? 28 : 32, pointerEvents: "none",
          backgroundImage: `linear-gradient(${direction}deg,rgba(${rgb()},0.98) 0%,rgba(${rgb()},0.74) 46%,rgba(${rgb()},0) 100%)`,
        }} />
    );
  }
  return (
    <View testID={p.id} onLayout={(e) => barWidth.set(e.bounds.size.width)}
      style={{
        ...row, display: p.visible === false ? "none" : "flex",
        height: workspaceTabBarHeight, minWidth: 0,
        paddingLeft: p.compact ? 0 : 8, paddingRight: p.compact ? 1 : 10,
        backgroundColor: colors().panel, borderBottomWidth: 1, borderColor: colors().line,
      }}>
      <View onLayout={(e) => zoneWidth.set(e.bounds.size.width)}
        style={{ ...row, flex: 1, minWidth: 0, height: "100%" }}>
        <View style={{
          position: "relative", flexGrow: compactUtilities() ? 1 : 0,
          flexShrink: 1, minWidth: 0, height: "100%",
        }}>
          <Scroll testID="workspace-tab-strip" horizontal scrollbar={false}
            ref={(node) => { strip = node; }}
            onLayout={(e) => { stripWidth.set(e.bounds.size.width); reveal(); }}
            onScroll={(e) => offset.set(e.offset.x)} style={{ flex: 1, minWidth: 0, height: "100%" }}>
            <View role="tablist" accessibilityLabel={p.label}
              onLayout={(e) => { contentWidth.set(e.bounds.size.width); reveal(); }}
              style={{ ...row, height: workspaceTabBarHeight - 1, alignItems: "center", gap: 4 }}>
              <Each of={p.tabs} key={(tab) => tab.key}>
                {(tab) => (
                  <WorkspaceTabItem tab={tab()} active={p.active === tab().key} availableWidth={availableWidth()}
                    bind={(node) => {
                      const key = tab().key;
                      if (node) tabs.set(key, node);
                      else tabs.delete(key);
                      if (node && key === p.active) reveal();
                    }}
                    bindSwitch={(node) => p.bindSwitch(tab().key, node)}
                    select={() => p.select(tab())}
                    move={(key) => p.move(key, tab())}
                    close={p.canClose?.(tab()) === false ? undefined : (restore) => p.close(tab(), restore)} />
                )}
              </Each>
            </View>
          </Scroll>
          <If when={navigation.canScrollLeft()}>{() => fade("left")}</If>
          <If when={navigation.canScrollRight()}>{() => fade("right")}</If>
        </View>
        <If when={!compactUtilities()}>{() => actions(!!p.compact)}</If>
      </View>
      <If when={!!p.utilities}>
        <If when={compactUtilities()} else={p.utilities?.(false, navigation)}>
          <Scroll horizontal scrollbar={false} accessibilityLabel="标签工具"
            style={{ width: barWidth() >= 440 ? 256 : "35%", minWidth: 94,
              height: 28, flexGrow: 0, flexShrink: 0 }}>
            <View style={{ ...row, height: 28 }}>
              {actions(true)}
              {p.utilities?.(true, navigation)}
            </View>
          </Scroll>
        </If>
      </If>
    </View>
  );
}

export const tabActions = [
  ["close-all", "关闭所有标签"],
  ["force-all", "强制关闭所有标签"],
  ["close-others", "关闭其他标签"],
  ["force-others", "强制关闭其他所有标签"],
  ["save", "保存所有标签"],
] as const;

function badgeColor(tab: WorkspaceTab) {
  return protocolBadgeColor(tab.badge);
}

function unsavedDotColor() {
  return colors().bg === "#ffffff" ? "#ef4444" : "#f87171";
}

export function WorkspaceTabItem(p: {
  tab: WorkspaceTab | WorkspaceSectionTab;
  active: boolean;
  availableWidth: number;
  bind?: (node: any) => void;
  bindSwitch: (node: any) => void;
  select: () => void;
  close?: (restoreFocus: () => void) => void;
  move: (key: string) => void;
}) {
  const tabHover = signal(false),
    closeHover = signal(false),
    closeFocused = signal(false);
  let closeButton: ViewRef | undefined;
  const t = () => p.tab;
  const isLight = () => colors().bg === "#ffffff";
  const resource = () => p.tab.kind === "section" ? undefined : p.tab;
  const draft = () => p.tab.draft ?? false;
  const title = () => p.tab.kind === "section"
    ? p.tab.title ?? p.tab.name
    : (p.tab.badge === "GQL" ? "GraphQL " : "") + p.tab.name;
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
        transitionProperty: reduceAppMotion()
          ? "none"
          : "background-color, border-color",
        transitionDuration: reduceAppMotion() ? 0 : 120,
      }}
    >
      <Button
        role="tab"
        id={
          t().kind === "section" ? t().id :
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
          paddingRight: p.close ? 4 : 9,
          gap: 6,
          backgroundColor: "transparent",
        }}
      >
        <If when={p.tab.kind === "section" && !!p.tab.icon}>
          {() => <Glyph name={p.tab.kind === "section" ? p.tab.icon! : ""} size={14}
            color={p.active ? colors().blue : colors().muted} />}
        </If>
        <If when={resource()?.badge}>
          {() => (
            <Label size={10} bold color={badgeColor(resource()!)} style={{ flexShrink: 0 }}>
              {resource()?.badge}
            </Label>
          )}
        </If>
        <Label
          size={12}
          style={{
            minWidth: 0,
            flexShrink: 1,
            fontWeight: resource() && p.active ? "600" : "400",
          }}
          color={p.active || tabHover() ? colors().text : colors().secondary}
        >
          {t().name}
        </Label>
      </Button>
      <If when={!!p.close}>
        <View
          role="button"
          focusable
          ref={(node) => (closeButton = node)}
          accessibilityLabel={caption("关闭") + " " + t().name}
          testID={"close-tab-" + t().key}
          onPress={() => p.close?.(() => closeButton?.focus())}
          onMouseEnter={() => closeHover.set(true)}
          onMouseLeave={() => closeHover.set(false)}
          onFocus={() => closeFocused.set(true)}
          onBlur={() => closeFocused.set(false)}
          style={{
            position: "relative",
            width: 20,
            height: 20,
            borderRadius: 4,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            cursor: "pointer",
            transitionProperty: reduceAppMotion()
              ? "none"
              : "background-color, opacity",
            transitionDuration: reduceAppMotion() ? 0 : 120,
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
          <If when={draft()}>
            {() => {
              const showDot = () =>
                !tabHover() && !closeHover() && !closeFocused();
              return (
                <View
                  testID={"unsaved-dot-" + t().key}
                  accessibilityLabel={caption("未保存")}
                  style={{
                    position: "absolute",
                    width: 7,
                    height: 7,
                    borderRadius: 3.5,
                    backgroundColor: unsavedDotColor(),
                    pointerEvents: "none",
                    opacity: showDot() ? 1 : 0,
                    transform: [{ scale: showDot() ? 1 : 0.4 }],
                    transitionProperty: reduceAppMotion()
                      ? "none"
                      : "opacity, transform",
                    transitionDuration: reduceAppMotion() ? 0 : 140,
                    transitionTimingFunction: "cubic-bezier(0.2, 0.9, 0.3, 1)",
                  }}
                />
              );
            }}
          </If>
          <View
            accessibilityElementsHidden
            style={{
              position: "absolute",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              opacity:
                draft() && !tabHover() && !closeHover() && !closeFocused()
                  ? 0
                  : p.active || tabHover() || closeHover() || closeFocused()
                    ? 1
                    : 0.56,
              transform: [
                {
                  scale:
                    draft() && !tabHover() && !closeHover() && !closeFocused()
                      ? 0.55
                      : 1,
                },
              ],
              transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
              transitionDuration: reduceAppMotion() ? 0 : 140,
              transitionTimingFunction: "cubic-bezier(0.2, 0.9, 0.3, 1)",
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
      </If>
    </View>
  );
}

export function WorkspaceTabAdd(p: {
  id?: string;
  title: string;
  compact?: boolean;
  bind?: (node: ViewRef | undefined) => void;
  onPress?: () => void;
}) {
  return (
    <Button id={p.id} title={p.title} icon="add" size={14}
      style={{ width: p.compact ? 23 : 26, height: 26, paddingHorizontal: 0 }}
      bind={p.bind} onPress={p.onPress} />
  );
}

export function WorkspaceTabMenu<T extends WorkspaceTab | WorkspaceSectionTab>(p: {
  id?: string;
  list?: boolean;
  align?: "start" | "end";
  compact?: boolean;
  tabs: T[];
  selected: string;
  choose: (tab: T) => void;
  action: (action: string) => void;
  actions?: readonly string[];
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
          testID={p.id ?? (p.list ? "tab-list" : "tab-actions")}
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
        minWidth: 176,
        maxWidth: Math.min(320, windowSize().width - 24),
        maxHeight: Math.min(280, windowSize().height * 0.54),
      }}
    >
      <If
        when={p.list}
        else={
          <Each of={p.actions ? tabActions.filter(([key]) => p.actions!.includes(key)) : tabActions} key={(v) => v[0]}>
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
                  accessibilityLabel={(tab().kind === "section" ? "" : (tab() as WorkspaceTab).badge + " ") + tab().name}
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
                  <If when={tab().kind !== "section"}>
                    {() => <Label size={11} bold color={badgeColor(tab() as WorkspaceTab)}>
                      {(tab() as WorkspaceTab).badge}
                    </Label>}
                  </If>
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
  onOpenSettings: (opener?: ViewRef) => void;
}) {
  let settingsButton: ViewRef | undefined;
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
        id="open-environment-manager"
        icon="env-manage"
        bind={(value) => { settingsButton = value; }}
        title={caption("环境管理")}
        size={14}
        style={{
          width: 24,
          height: 24,
          paddingHorizontal: 0,
          borderRadius: 4,
        }}
        onPress={() => p.onOpenSettings(settingsButton)}
      />
    </View>
  );
}
