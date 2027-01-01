import { methodFontSize, methodWeight, protocolBadgeColor, SearchField } from "./primitives";
import { cornerRadius } from "./theme";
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
  type InputRef,
  type ScrollRef,
  type JSX,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  iconSize,
  Button,
  DropdownContextMenu,
  DropdownPopover,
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

const workspaceTabBarHeight = 36;
const compactActionWidth = 3 * 24;
const compactToolWidth = compactActionWidth + 2 * 24 + 2;
const minTabWidth = 128;
export const compactEnvironmentThreshold = compactToolWidth + 96 + minTabWidth;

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

type WorkspaceTabNavigation = {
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
  action: (action: string, target?: T) => void;
  clone?: (tab: T) => void;
  canClone?: (tab: T) => boolean;
  actionTabs?: T[];
  actions?: readonly string[];
  utilities?: (compact: boolean) => JSX.Element;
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
  const compactWidth = () => compactToolWidth + (barWidth() >= compactEnvironmentThreshold ? 96 : 24);
  const stacked = () => compactUtilities() && barWidth() > 0 && barWidth() < compactWidth() + minTabWidth;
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
        style={{ ...row, flexShrink: 0, gap: compact ? 0 : 4, paddingLeft: compact ? 0 : 4 }}
      >
        <WorkspaceTabMenu list align={compact ? "end" : "start"} compact={compact}
          tabs={actionTabs()} selected={p.active} choose={p.select} action={p.action} />
        {p.add(compact)}
        <WorkspaceTabMenu align={compact ? "end" : "start"} compact={compact}
          tabs={actionTabs()} selected={p.active} choose={p.select} action={p.action} actions={p.actions} />
      </View>
    );
  }
  const stripHovered = signal(false);
  function overflowEdge(side: "left" | "right") {
    const left = side === "left";
    const angle = left ? "270deg" : "90deg";
    return (
      <>
        <View testID={"tab-fade-" + side} accessibilityElementsHidden
          style={{
            position: "absolute", [side]: 0, top: 0, bottom: 0,
            width: stripHovered() ? 40 : 24, pointerEvents: "none",
            backgroundImage: "linear-gradient(" + angle + ", transparent 0%, " +
              colors().panel + (stripHovered() ? " 40%, " : " 95%, ") + colors().panel + " 100%)",
          }} />
        <If when={stripHovered()}>
          {() => (
            <Button id={"tab-scroll-" + side} icon={"chevron-" + side}
              title={caption(left ? "向左滚动标签" : "向右滚动标签")}
              size={13} hoverColor={colors().link} hitSlop={0}
              style={{ position: "absolute", [side]: 0, top: 0, width: 24,
                height: workspaceTabBarHeight, paddingHorizontal: 0 }}
              onPress={() => navigation.scroll(left ? -1 : 1)} />
          )}
        </If>
      </>
    );
  }
  return (
    <View testID={p.id} onLayout={(e) => barWidth.set(e.bounds.size.width)}
      style={{
        ...row, display: p.visible === false ? "none" : "flex",
        flexDirection: stacked() ? "column" : "row",
        height: workspaceTabBarHeight + (stacked() ? 30 : 0), minWidth: 0,
        paddingRight: p.compact ? 0 : 12,
        backgroundColor: colors().panel,
      }}>
      <View onLayout={(e) => zoneWidth.set(e.bounds.size.width)}
        style={{ ...row, flex: 1, minWidth: 0, width: stacked() ? "100%" : undefined, height: workspaceTabBarHeight }}>
        <View onMouseEnter={() => stripHovered.set(true)} onMouseLeave={() => stripHovered.set(false)}
          style={{
            position: "relative", flexGrow: compactUtilities() ? 1 : 0,
            flexShrink: 1, minWidth: 0, height: "100%",
          }}>
          <Scroll testID="workspace-tab-strip" horizontal scrollbar={false}
            ref={(node) => { strip = node; }}
            onLayout={(e) => { stripWidth.set(e.bounds.size.width); reveal(); }}
            onScroll={(e) => offset.set(e.offset.x)} style={{ flex: 1, minWidth: 0, height: "100%" }}>
            <View role="tablist" accessibilityLabel={p.label}
              onLayout={(e) => { contentWidth.set(e.bounds.size.width); reveal(); }}
              style={{ ...row, height: workspaceTabBarHeight, alignItems: "flex-end", gap: 4 }}>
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
                    context={p.clone ? {
                      clone: () => p.clone?.(tab()),
                      canClone: p.canClone?.(tab()) !== false,
                      others: p.tabs.length > 1,
                      action: (action) => p.action(action, tab()),
                    } : undefined}
                    select={() => p.select(tab())}
                    move={(key) => p.move(key, tab())}
                    close={p.canClose?.(tab()) === false ? undefined : (restore) => p.close(tab(), restore)} />
                )}
              </Each>
            </View>
          </Scroll>
          <If when={navigation.canScrollLeft()}>{() => overflowEdge("left")}</If>
          <If when={navigation.canScrollRight()}>{() => overflowEdge("right")}</If>
        </View>
        <If when={!compactUtilities()}>{() => actions(!!p.compact)}</If>
      </View>
      <If when={!!p.utilities}>
        <If when={compactUtilities()} else={p.utilities?.(false)}>
          <Scroll horizontal scrollbar={false} accessibilityLabel="标签工具"
            style={{ width: stacked() ? "100%" : compactWidth(),
              height: 28, flexGrow: 0, flexShrink: 0 }}>
            <View style={{ ...row, height: 28, minWidth: stacked() ? barWidth() : 0, justifyContent: "space-between" }}>
              {actions(true)}
              {p.utilities?.(true)}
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

const tabContextActions = [
  ["clone", "克隆当前标签"],
  ["close", "关闭当前标签"],
  ...tabActions,
] as const;

function unsavedDotColor() {
  return colors().amber;
}

export function WorkspaceTabItem(p: {
  tab: WorkspaceTab | WorkspaceSectionTab;
  active: boolean;
  availableWidth: number;
  bind?: (node: any) => void;
  bindSwitch: (node: any) => void;
  select: () => void;
  close?: (restoreFocus: () => void) => void;
  context?: {
    clone: () => void;
    canClone: boolean;
    others: boolean;
    action: (action: string) => void;
  };
  move: (key: string) => void;
}) {
  const tabHover = signal(false),
    closeHover = signal(false),
    closeFocused = signal(false);
  let closeButton: ViewRef | undefined;
  const t = () => p.tab;
  const resource = () => p.tab.kind === "section" ? undefined : p.tab;
  const tabFocused = signal(false);
  const showClose = () => tabHover() || tabFocused() || closeHover() || closeFocused();
  const draft = () => p.tab.draft ?? false;
  const title = () => p.tab.kind === "section"
    ? p.tab.title ?? p.tab.name
    : (p.tab.badge === "GQL" ? "GraphQL " : "") + p.tab.name;
  let switchButton: ViewRef | undefined;
  const trigger = (
    <View
      testID={
        t().kind === "wire" ? "wire-tab-" + t().id : "workspace-tab-" + t().key
      }
      ref={p.bind}
      onFocusIn={() => tabFocused.set(true)}
      onFocusOut={() => tabFocused.set(false)}
      onMouseEnter={() => tabHover.set(true)}
      onMouseLeave={() => tabHover.set(false)}
      style={{
        ...row,
        height: 32,
        minWidth: 0,
        maxWidth: Math.min(220, p.availableWidth || 220),
        flexShrink: 0,
        paddingRight: 4,
        borderTopLeftRadius: cornerRadius,
        borderTopRightRadius: cornerRadius,
        backgroundColor: p.active ? colors().bg : "transparent",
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
        bind={(node) => { switchButton = node; p.bindSwitch(node); }}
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
          paddingLeft: 10,
          paddingRight: p.close ? 2 : 12,
          gap: 6,
          backgroundColor: "transparent",
        }}
      >
        <If when={p.tab.kind === "section" && !!p.tab.icon}>
          {() => <Glyph name={p.tab.kind === "section" ? p.tab.icon! : ""} size={14}
            color={p.active ? colors().blue : tabHover() ? colors().link : colors().muted} />}
        </If>
        <If when={resource()?.badge}>
          {() => (
            <Label size={methodFontSize()} color={protocolBadgeColor(resource()?.badge ?? "")} style={{ flexShrink: 0, fontWeight: methodWeight }}>
              {resource()?.badge}
            </Label>
          )}
        </If>
        <Label
          size={14}
          style={{
            minWidth: 0,
            flexShrink: 1,
            fontWeight: p.active ? "500" : "400",
          }}
          color={p.active ? colors().text : tabHover() ? colors().link : colors().secondary}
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
            width: 24,
            height: 24,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            cursor: "pointer",
            transitionProperty: reduceAppMotion()
              ? "none"
              : "background-color, opacity",
            transitionDuration: reduceAppMotion() ? 0 : 120,
          }}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineColor: colors().blue,
            outlineOffset: -2,
          }}
        >
          <If when={draft()}>
            {() => {
              const showDot = () => !showClose();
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
            testID={"close-icon-" + t().key}
            accessibilityElementsHidden
            style={{
              position: "absolute",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              opacity: showClose() ? 1 : 0,
              transform: [{ scale: showClose() ? 1 : 0.8 }],
              transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
              transitionDuration: reduceAppMotion() ? 0 : 140,
              transitionTimingFunction: "cubic-bezier(0.2, 0.9, 0.3, 1)",
            }}
          >
            <Glyph
              name="close"
              size={iconSize.inline}
              color={
                closeHover() ? colors().link : closeFocused() ? colors().text : colors().muted
              }
            />
          </View>
        </View>
      </If>
    </View>
  );
  if (!p.context) return trigger;
  const enabled = (action: string) =>
    action === "clone" ? p.context!.canClone :
    action === "close" ? !!p.close :
    !action.endsWith("others") || p.context!.others;
  function choose(action: string) {
    if (!p.context || !enabled(action)) return;
    if (action === "clone") p.context.clone();
    else if (action === "close") p.close?.(() => switchButton?.focus());
    else p.context.action(action);
  }
  return (
    <DropdownContextMenu trigger={trigger} popupStyle={{ minWidth: 166 }}>
      <Each of={tabContextActions} key={(entry) => entry[0]}>
        {(entry) => (
          <DropdownItem
            testID={"workspace-context-" + entry()[0]}
            accessibilityLabel={caption(entry()[1])}
            disabled={!enabled(entry()[0])}
            onSelect={() => choose(entry()[0])}
            style={{
              height: 32,
              paddingHorizontal: 10,
              justifyContent: "center",
            }}
          >
            <Label color={colors().secondary}>{caption(entry()[1])}</Label>
          </DropdownItem>
        )}
      </Each>
    </DropdownContextMenu>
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
      hoverColor={colors().link}
      style={{ width: p.compact ? 24 : 28, height: 26, paddingHorizontal: 0 }}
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
  const hovered = signal(false);
  const triggerColor = () => open() ? colors().blue : hovered() ? colors().link : colors().muted;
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
      margin={8}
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
          tooltip={open() ? undefined : <TooltipBubble anchor={() => trigger} text={label()} />}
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
            width: p.compact || windowSize().width <= 480 ? 24 : 28,
            height: 26,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            backgroundColor: open() ? colors().soft : "transparent",
          }}
          onMouseEnter={() => hovered.set(true)}
          onMouseLeave={() => hovered.set(false)}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
        >
          <If
            when={p.list}
            else={
              <Glyph
                name="more"
                size={15}
                color={triggerColor()}
              />
            }
          >
            {() => (
              <DropdownArrow
                open={open()}
                size={13}
                color={triggerColor()}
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
          <>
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
                    paddingHorizontal: 8,
                    justifyContent: "center",
                  }}
                >
                  <Label color={colors().secondary}>{caption(action()[1])}</Label>
                </DropdownItem>
              )}
            </Each>
          </>
        }
      >
        {() => (
          <View>
            <If when={!p.tabs.length}>
              {() => (
                <Label color={colors().muted} style={{ padding: 8 }}>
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
                    paddingHorizontal: 8,
                    gap: 8,
                    borderRadius: cornerRadius,
                    maxWidth: Math.min(292, windowSize().width - 50),
                  }}
                >
                  <If when={tab().kind !== "section"}>
                    {() => <Label size={methodFontSize()} color={protocolBadgeColor((tab() as WorkspaceTab).badge)} style={{ fontWeight: methodWeight }}>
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
  iconOnly?: boolean;
  onChange: (id: string) => void;
  onOpenSettings: (opener?: ViewRef, initial?: "create" | "cookies") => void;
}) {
  let settingsButton: ViewRef | undefined, cookiesButton: ViewRef | undefined;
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
    return options.map((option) => {
      if (labels.get(option.label) === 1) return option;
      const position = (appearances.get(option.label) || 0) + 1;
      appearances.set(option.label, position);
      return { ...option, label: position + " · " + option.label };
    });
  });
  const activeLabel = () =>
    environmentChoices().find((option) => option.value === p.value)
      ?.label || activeName();
  const open = signal(false);
  const search = signal("");
  let field: InputRef | undefined;
  let trigger: ViewRef | undefined;
  const matches = computed(() => {
    const query = search().trim().toLowerCase();
    return environmentChoices().filter(({ label }) => label.toLowerCase().includes(query));
  });
  return (
    <View
      testID="environment-capsule"
      style={{
        ...row,
        height: 28,
        borderWidth: 1,
        borderColor: colors().line,
        backgroundColor: colors().surface,
        borderRadius: cornerRadius,
        flexShrink: 0,
      }}
    >
      <Button
        id="open-environment-manager"
        hoverColor={colors().link}
        icon="nav-settings"
        bind={(value) => { settingsButton = value; }}
        title={caption("环境管理")}
        size={14}
        style={{
          width: 24,
          height: 24,
          paddingHorizontal: 0,
          borderRadius: cornerRadius,
        }}
        onPress={() => p.onOpenSettings(settingsButton)}
      />
      <If when={p.environments.length > 0}>
        {() => (
          <DropdownPopover
            align="end"
            margin={8}
            open={open()}
            onOpen={() => field?.focus()}
            onOpenChange={(event) => {
              if (event.open) search.set("");
              open.set(event.open);
              if (event.reason === "cancel") requestAnimationFrame(() => trigger?.focus());
            }}
            trigger={
              <View
                testID="environment"
                role="button"
                focusable
                ref={(v) => (trigger = v)}
                accessibilityLabel={caption("环境") + " · " + activeLabel()}
                accessibilityState={{ expanded: open(), hasPopup: true }}
                tooltip={open() ? undefined : <TooltipBubble anchor={() => trigger} text={activeLabel()} />}
                hoverStyle={{ backgroundColor: colors().hover }}
                focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
                style={{
                  ...row, width: p.iconOnly ? 24 : p.compact ? 96 : 106, height: 24,
                  paddingHorizontal: p.iconOnly ? 0 : 8, gap: 6, borderRadius: cornerRadius, cursor: "pointer",
                  justifyContent: "center",
                }}
              >
                <If when={!p.iconOnly}>
                  {() => <Label size={14} color={colors().text} style={{ flex: 1, minWidth: 0 }}>
                    {activeLabel()}
                  </Label>}
                </If>
                <DropdownArrow open={open()} size={11} color={colors().muted} />
              </View>
            }
            popupStyle={{ width: Math.min(240, windowSize().width - 16), padding: 8, gap: 8 }}
          >
            <SearchField
              id="environment-search"
              bind={(v) => (field = v)}
              label="请输入环境名称"
              placeholder="请输入环境名称"
              height={34}
              value={search()}
              change={search.set}
            />
            <Scroll style={{ height: Math.min(256, Math.max(1, matches().length) * 32) }}>
              <If when={!matches().length}>
                {() => <Label color={colors().muted} style={{ padding: 8 }}>{caption("没有匹配的选项")}</Label>}
              </If>
              <Each of={matches()} key={(option) => option.value}>
                {(option) => (
                  <Button
                    label={option().label}
                    listItem
                    selected={option().value === p.value}
                    revealOnKeyboardFocus
                    style={{ height: 32, justifyContent: "flex-start", paddingHorizontal: 8 }}
                    onPress={() => {
                      open.set(false);
                      p.onChange(option().value);
                      trigger?.focus();
                    }}
                  />
                )}
              </Each>
            </Scroll>
            <View style={{ borderTopWidth: 1, borderColor: colors().line, paddingTop: 4 }}>
              <Button
                id="environment-create"
                icon="add"
                label={caption("新建环境")}
                disabled={p.environments.length >= 200}
                style={{ height: 28, justifyContent: "flex-start", paddingHorizontal: 8 }}
                onPress={() => {
                  open.set(false);
                  p.onOpenSettings(trigger, "create");
                }}
              />
            </View>
          </DropdownPopover>
        )}
      </If>
      <Button
        id="open-cookie-manager"
        hoverColor={colors().link}
        icon="cookie"
        bind={(value) => { cookiesButton = value; }}
        title={caption("打开 Cookie 管理器")}
        size={14}
        style={{
          width: 24,
          height: 24,
          paddingHorizontal: 0,
          borderRadius: cornerRadius,
        }}
        onPress={() => p.onOpenSettings(cookiesButton, "cookies")}
      />
    </View>
  );
}
