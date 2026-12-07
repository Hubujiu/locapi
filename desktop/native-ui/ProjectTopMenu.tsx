import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, reduceMotion, signal } from "nsh";
import {
  DropdownItem,
  DropdownMenu,
  Label,
  Glyph,
  TooltipBubble,
  caption,
  colors,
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
  const hintDismissed = signal(false);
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
          onMouseEnter={() => hintDismissed.set(false)}
          onFocus={() => hintDismissed.set(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !p.disabled) {
              setOpen(true);
              setTimeout(() => first?.focus(), 0);
            }
          }}
          style={{
            ...row,
            width: 26,
            height: 26,
            justifyContent: "center",
            borderRadius: cornerRadius,
            backgroundColor: open() ? colors().blue : "transparent",
            cursor: p.disabled ? "default" : "pointer",
            opacity: p.disabled ? 0.48 : 1,
            flexShrink: 0,
            transitionProperty: reduceMotion()
              ? "none"
              : "background-color, opacity, transform",
            transitionDuration: reduceMotion() ? 0 : 120,
          }}
          hoverStyle={{
            backgroundColor: open() ? colors().blue : colors().hover,
          }}
          activeStyle={{
            backgroundColor: open() ? colors().blueDown : colors().soft,
            transform: reduceMotion() ? undefined : [{ scale: 0.96 }],
          }}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineOffset: 1,
            outlineColor: colors().blue,
          }}
        >
          <Glyph
            name="add"
            size={14}
            color={open() ? "#ffffff" : colors().secondary}
          />
        </View>
      }
      popupStyle={{
        width: 146,
        padding: 5,
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
        backgroundColor: colors().surface,
        boxShadow: colors().shadow,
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
              gap: 9,
              borderRadius: cornerRadius,
              paddingHorizontal: 10,
            }}
          >
            <Glyph name={item()[2]} size={14} color={colors().secondary} />
            <Label>{caption(item()[1])}</Label>
          </DropdownItem>
        )}
      </Each>
    </DropdownMenu>
  );
}
