import { effect, signal, View, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  interfaceStatuses,
  interfaceStatusQualifier,
  resolveInterfaceStatus,
} from "../../src/shared/interface-status-model.js";
import { cornerRadius } from "./theme";
import {
  DropdownArrow, DropdownItem, DropdownMenu, Glyph, Label, StatusDot,
  TooltipBubble, caption, colors, locale, row,
} from "./controls";
import { MenuDivider } from "./primitives";
import type { Workspace } from "./workspace";

type Props = { w: Workspace; id?: string; settings?: Record<string, any> } & (
  | { filter: true; compact: boolean; value: string; change: (id: string) => void }
  | { filter?: false; compact?: boolean; manage: (opener: any) => void;
      value?: string; change?: (id: string) => void }
);

export function InterfaceStatusMenu(p: Props) {
  const statuses = (): {
    id: string;
    name: string;
    color: string;
    isDefault?: boolean;
  }[] => interfaceStatuses(p.settings ?? p.w.project()?.settings);
  const id = () => p.id ?? (p.filter ? "tree-status-filter" : "request-status");
  const title = () => caption(p.filter ? "按接口状态筛选" : "接口状态");
  const compact = () => !!p.compact;
  const options = () => p.filter
    ? [{ id: "", name: "全部", color: colors().muted }, ...statuses()]
    : statuses();
  const selected = () => p.filter
    ? options().find((s) => s.id === p.value) || options()[0]
    : resolveInterfaceStatus(statuses(), p.change ? p.value : p.w.current()?.statusId);
  const name = () => caption(selected()?.name || "未设置状态");
  const shortName = () => locale() === "en" && selected()?.name === "开发中" ? "Dev" : name();
  const open = signal(false);
  const hovered = signal(false);
  const items = new Map<string, any>();
  let trigger: any;
  effect(() => {
    if (!open()) return;
    const id = selected()?.id || "";
    requestAnimationFrame(() => {
      if (open()) (items.get(id) || items.get(""))?.focus();
    });
  });
  return (
    <DropdownMenu
      align={p.filter ? "end" : "start"}
      open={open()}
      onOpenChange={(e) => {
        open.set(e.open);
        if (!e.open && e.reason === "cancel") requestAnimationFrame(() => trigger?.focus());
      }}
      popupStyle={{
        width: statuses().some((status) => interfaceStatusQualifier(statuses(), status)) ? 220 : 170,
        maxHeight: Math.min(350, windowSize().height * 0.65),
      }}
      trigger={
        <View
          testID={id()}
          role="button"
          focusable
          ref={(v) => (trigger = v)}
          accessibilityLabel={title()}
          tooltip={compact() && !open() ? <TooltipBubble text={title() + " · " + name()} /> : undefined}
          accessibilityDescription={name()}
          accessibilityState={{ expanded: open(), hasPopup: true }}
          captureKeys={["ArrowDown", "ArrowUp"]}
          onKeyDown={() => open.set(true)}
          style={{
            ...row,
            gap: compact() ? 2 : 4,
            height: 30,
            width: compact() ? 24 : undefined,
            paddingHorizontal: compact() ? 3 : p.filter ? 5 : 8,
            maxWidth: p.filter ? 92 : 126,
            borderRadius: cornerRadius,
            flexShrink: 0,
            backgroundColor: open() ? colors().soft : "transparent",
            cursor: "pointer",
            transitionProperty: reduceAppMotion() ? "none" : "background-color",
            transitionDuration: reduceAppMotion() ? 0 : 120,
          }}
          onMouseEnter={() => hovered.set(true)}
          onMouseLeave={() => hovered.set(false)}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineColor: colors().blue,
            borderRadius: cornerRadius,
          }}
        >
          <StatusDot color={selected()?.color} />
          <If when={!compact()}>
            {() => (
              <Label color={hovered() ? colors().link : colors().secondary} style={{ minWidth: 0, flexShrink: 1 }}>
                {shortName()}
              </Label>
            )}
          </If>
          <DropdownArrow open={open()} size={10} color={hovered() ? colors().link : colors().muted} />
        </View>
      }
    >
      <Each of={options()} key={(status) => status.id}>
        {(status) => {
          const qualifier = () => interfaceStatusQualifier(options(), status());
          return (
          <DropdownItem
            ref={(v) => {
              if (v) items.set(status().id, v);
              else items.delete(status().id);
            }}
            testID={id() + (status().id ? "-" + status().id : "-all-statuses")}
            accessibilityLabel={caption(status().name) + (qualifier() ? " · " + qualifier() : "")}
            role="menuitemradio"
            checked={selected()?.id === status().id}
            indicatorStyle={{ display: "none" }}
            onSelect={() => {
              if (p.change) p.change(status().id);
              else p.w.edit({ statusId: status().id });
              requestAnimationFrame(() => trigger?.focus());
            }}
            style={{ ...row, height: 30, gap: 8, paddingHorizontal: 8 }}
          >
            <StatusDot color={status().color} />
            <Label style={{ flex: 1, minWidth: 0 }}>
              {caption(status().name)}
            </Label>
            <If when={qualifier()}>
              {(text) => <Label color={colors().secondary} size={11}>{text()}</Label>}
            </If>
            <If when={selected()?.id === status().id}>
              {() => <Glyph name="check" size={12} color={colors().blue} />}
            </If>
          </DropdownItem>
          );
        }}
      </Each>
      <If when={!p.filter}>
        {() => (
          <>
            <MenuDivider />
            <DropdownItem
              ref={(v) => items.set("", v)}
              testID="request-status-manage"
              accessibilityLabel={caption("接口状态管理")}
              onSelect={() => !p.filter && p.manage(trigger)}
              style={{ ...row, height: 32, gap: 8, paddingHorizontal: 8 }}
            >
              <Glyph name="batch-status" size={14} />
              <Label>{caption("接口状态管理")}</Label>
            </DropdownItem>
          </>
        )}
      </If>
    </DropdownMenu>
  );
}
