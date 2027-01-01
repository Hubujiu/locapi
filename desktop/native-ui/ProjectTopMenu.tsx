import { cornerRadius, disabledControl } from "./theme";
import { View, cleanup, signal } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  DropdownItem,
  DropdownMenu,
  Label,
  Glyph,
  TooltipBubble,
  caption,
  colors,
  points,
  row,
} from "./controls";

export function ProjectTopMenu(p: {
  compact?: boolean;
  disabled: boolean;
  expanded: (value: boolean) => void;
  create: (opener: any) => void;
  importProject: (opener: any) => void;
}) {
  const open = signal(false);
  const hovered = signal(false);
  const hintDismissed = signal(false);
  cleanup(() => {
    if (open()) p.expanded(false);
  });
  let trigger: any, first: any;
  function setOpen(value: boolean) {
    open.set(value);
    if (value) hintDismissed.set(true);
    p.expanded(value);
  }
  return (
    <DropdownMenu
      align="start"
      offset={8}
      margin={8}
      open={open()}
      onOpenChange={(e) => {
        setOpen(e.open && !p.disabled);
        if (!e.open && e.reason === "cancel")
          setTimeout(() => trigger?.focus(), 0);
      }}
      trigger={
        <View
          desktop={{ windowDrag: false }}
          role="button"
          accessibilityLabel={caption("新建/导入项目")}
          testID="new-project"
          accessibilityState={{ expanded: open() }}
          tooltip={
            !open() && !hintDismissed() ? (
              <TooltipBubble text={caption("新建/导入项目")} />
            ) : undefined
          }
          disabled={p.disabled}
          focusable={!p.disabled}
          ref={(v) => (trigger = v)}
          captureKeys={["ArrowDown"]}
          onMouseEnter={() => {
            hintDismissed.set(false);
            hovered.set(!p.disabled);
          }}
          onMouseLeave={() => hovered.set(false)}
          onFocus={() => hintDismissed.set(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !p.disabled) {
              setOpen(true);
              setTimeout(() => first?.focus(), 0);
            }
          }}
          style={{
            ...row,
            width: p.compact ? 26 : undefined,
            height: p.compact ? 26 : 32,
            gap: 5,
            paddingHorizontal: p.compact ? 0 : 9,
            justifyContent: "center",
            borderRadius: 6,
            backgroundColor: open() ? colors().soft : hovered() && !p.disabled ? colors().hover : p.compact ? "transparent" : colors().surface,
            borderWidth: p.compact ? 0 : 1,
            borderColor: colors().line,
            cursor: p.disabled ? "default" : "pointer",
            ...(p.disabled ? disabledControl() : {}),
            flexShrink: 0,
            transitionProperty: reduceAppMotion()
              ? "none"
              : "background-color, opacity, transform",
            transitionDuration: reduceAppMotion() ? 0 : 120,
          }}
          activeStyle={p.disabled ? undefined : {
            backgroundColor: open() ? colors().blueDown : colors().soft,
            transform: reduceAppMotion() ? undefined : [{ scale: 0.96 }],
          }}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineOffset: 1,
            outlineColor: colors().blue,
          }}
        >
          <Glyph
            name="add"
            size={16}
            color={open() || (hovered() && !p.disabled) ? colors().link : colors().secondary}
          />
          <If when={!p.compact}>
            {() => <Label size={13} color={hovered() && !p.disabled ? colors().link : colors().secondary}>{caption("新建/导入项目")}</Label>}
          </If>
        </View>
      }
      popupStyle={{
        minWidth: points(160),
      }}
    >
      <Each
        of={[
          ["create", "新建项目", "add-circle"],
          ["import", "导入项目", "import-project"],
        ]}
        key={(v) => v[0]}
      >
        {(item, i) => (
          <DropdownItem
            ref={(v) => {
              if (i() === 0) first = v;
            }}
            testID={"project-menu-" + item()[0]}
            accessibilityLabel={caption(item()[1])}
            onSelect={() => {
              if (!p.disabled)
                (item()[0] === "create" ? p.create : p.importProject)(trigger);
            }}
            style={{
              ...row,
              height: 32,
              gap: 8,
              borderRadius: cornerRadius,
              paddingHorizontal: 12,
            }}
          >
            <Glyph name={item()[2]} size={14} color={colors().secondary} />
            <Label style={{ flex: 1, minWidth: 0 }}>{caption(item()[1])}</Label>
          </DropdownItem>
        )}
      </Each>
    </DropdownMenu>
  );
}
