import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  cleanup,
  effect,
  colorScheme,
  Image,
  keymap,
  platform,
  reduceMotion,
  signal,
  Text,
  View,
  windowSize,
  type JSX,
  type PressEvent,
  type TextProps,
  type ViewProps,
  type ViewStyle,
} from "nsh";
import {
  Checkbox,
  Input,
  Menu,
  MenuItem,
  Popover,
  Select,
  Switch,
  Tooltip,
  type MenuItemProps,
  type MenuProps,
  type PopoverProps,
} from "nsh/base";
import { hasFillVariant, icon } from "../../src/shared/icons.js";
import { workspaceMarkdownIcon } from "../../src/shared/workspace-markdown-icons.js";
import { english } from "../../src/shared/workbench-english.js";
import { SPRING_BOUNCY_CSS } from "./Motion";
import {
  DropdownFocusProbe,
  DropdownHighlightList,
  SelectHighlightSlice,
  createSelectHighlight,
  dropdownHighlight,
} from "./DropdownHighlight";

export const textScale = signal(100);
export const locale = signal("zh-CN");
export const points = (base: number) => Math.round((base * textScale()) / 100);
export const caption = (value: string) =>
  locale() === "en" && Object.hasOwn(english, value)
    ? (english as Record<string, string>)[value]
    : value;

const light = {
  bg: "#ffffff",
  surface: "#ffffff",
  subtle: "#f7f9fc",
  panel: "#f4f6fa",
  top: "#eef1f7",
  shellGradient: "linear-gradient(145deg,#e5ebf8,#f4f6fa)",
  shellTint:
    "linear-gradient(145deg,rgba(225,234,252,0.75),rgba(245,248,254,0.64))",
  chromeSurface: "rgba(255,255,255,0.78)",
  chromeBorder: "rgba(196,207,228,0.85)",
  chromeDivider: "rgba(182,193,214,0.62)",
  chromeShadow: "0 1px 2px rgba(23,35,64,0.06)",
  greenSoft: "rgba(14,159,118,0.11)",
  greenBorder: "rgba(14,159,118,0.34)",
  amberSoft: "rgba(217,119,6,0.10)",
  amberBorder: "rgba(217,119,6,0.34)",
  amberEdge: "rgba(217,119,6,0.52)",
  amberDivider: "rgba(217,119,6,0.40)",
  amberRing: "rgba(217,119,6,0.22)",
  amberInk: "#b45309",
  amberSurface:
    "linear-gradient(180deg,rgba(217,119,6,0.04),rgba(217,119,6,0.10))",
  amberHover: "rgba(217,119,6,0.12)",
  amberDown: "rgba(217,119,6,0.18)",
  amberShadow: "0 1px 3px rgba(217,119,6,0.14)",
  primarySurface:
    "linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0))",
  primaryEdge: "rgba(39,65,176,0.32)",
  primaryDivider: "rgba(255,255,255,0.42)",
  primaryHoverOverlay: "rgba(0,0,0,0.10)",
  primaryDownOverlay: "rgba(0,0,0,0.18)",
  primaryShadow: "0 1px 2px rgba(59,91,219,0.28)",
  cardShadow: "0 3px 12px rgba(30,47,79,0.10)",
  line: "#e2e6ef",
  edge: "#cdd4e3",
  muted: "#687387",
  secondary: "#434d61",
  text: "#171c26",
  blue: "#3b5bdb",
  blueHover: "#314ec9",
  blueDown: "#2741b0",
  soft: "#e2e8fa",
  hover: "#e7ecf5",
  green: "#0e9f76",
  amber: "#d97706",
  red: "#dc2626",
  redHover: "#b91c1c",
  redDown: "#991b1b",
  redSoft: "rgba(220,38,38,0.10)",
  redBorder: "rgba(220,38,38,0.28)",
  redShadow: "0 1px 2px rgba(220,38,38,0.26)",
  backdrop: "rgba(15,23,42,0.36)",
  backdropStacked: "rgba(15,23,42,0.59)",
  shadow: "0 10px 28px rgba(15,23,42,0.10)",
};
const dark = {
  bg: "#141821",
  surface: "#1b2130",
  subtle: "#181d28",
  panel: "#10141c",
  top: "#0c0f16",
  shellGradient: "linear-gradient(145deg,#1c2539,#10141c)",
  shellTint:
    "linear-gradient(145deg,rgba(24,34,54,0.83),rgba(11,16,25,0.78))",
  chromeSurface: "rgba(27,33,48,0.82)",
  chromeBorder: "rgba(56,69,98,0.78)",
  chromeDivider: "rgba(68,82,112,0.60)",
  chromeShadow: "0 1px 3px rgba(0,0,0,0.28)",
  greenSoft: "rgba(52,211,153,0.13)",
  greenBorder: "rgba(52,211,153,0.35)",
  amberSoft: "rgba(251,191,36,0.12)",
  amberBorder: "rgba(251,191,36,0.36)",
  amberEdge: "rgba(251,191,36,0.50)",
  amberDivider: "rgba(251,191,36,0.38)",
  amberRing: "rgba(251,191,36,0.24)",
  amberInk: "#fcd34d",
  amberSurface:
    "linear-gradient(180deg,rgba(251,191,36,0.12),rgba(251,191,36,0.06))",
  amberHover: "rgba(251,191,36,0.14)",
  amberDown: "rgba(251,191,36,0.20)",
  amberShadow: "0 1px 4px rgba(0,0,0,0.32)",
  primarySurface:
    "linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0))",
  primaryEdge: "rgba(255,255,255,0.14)",
  primaryDivider: "rgba(255,255,255,0.42)",
  primaryHoverOverlay: "rgba(255,255,255,0.10)",
  primaryDownOverlay: "rgba(0,0,0,0.16)",
  primaryShadow: "0 1px 3px rgba(0,0,0,0.34)",
  cardShadow: "0 3px 12px rgba(0,0,0,0.28)",
  line: "#232b3c",
  edge: "#323e56",
  muted: "#8291ab",
  secondary: "#b4c0d4",
  text: "#edf2fa",
  blue: "#6380ff",
  blueHover: "#7792ff",
  blueDown: "#4f6ef2",
  soft: "#242e4c",
  hover: "#1e2636",
  green: "#34d399",
  amber: "#fbbf24",
  red: "#f87171",
  redHover: "#ef4444",
  redDown: "#dc2626",
  redSoft: "rgba(248,113,113,0.14)",
  redBorder: "rgba(248,113,113,0.32)",
  redShadow: "0 1px 3px rgba(0,0,0,0.34)",
  backdrop: "rgba(5,8,15,0.64)",
  backdropStacked: "rgba(5,8,15,0.87)",
  shadow: "0 12px 32px rgba(0,0,0,0.40)",
};
export const colors = () => (colorScheme() === "dark" ? dark : light);
export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };
const assets = new Map<string, string>();
export function Glyph(p: {
  name: string;
  size?: number;
  color?: string;
  variant?: "outline" | "fill";
}) {
  const source = () => {
    const tone = p.color || colors().muted;
    const variant = p.variant || "";
    const key = p.name + ":" + variant + "@" + tone;
    let src = assets.get(key);
    if (!src) {
      const opts = p.variant
        ? { variant: p.variant, unique: false }
        : { unique: false };
      const svg = (
        p.name.startsWith("markdown/")
          ? workspaceMarkdownIcon(p.name.slice(9), opts)
          : icon(p.name, opts)
      )
        .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
        .replace(/currentColor/g, tone);
      src = "data:image/svg+xml;base64," + btoa(svg);
      assets.set(key, src);
    }
    return src;
  };
  return (
    <Image
      src={source()}
      style={{
        width: p.size || 16,
        height: p.size || 16,
        flexShrink: 0,
      }}
    />
  );
}
export function DropdownArrow(p: {
  open: boolean;
  size?: number;
  color?: string;
}) {
  return (
    <View
      accessibilityElementsHidden
      style={{
        flexShrink: 0,
        transform: [{ rotate: p.open ? "180deg" : "0deg" }],
        transitionProperty: reduceMotion() ? "none" : "transform",
        transitionTimingFunction: SPRING_BOUNCY_CSS,
      }}
    >
      <Glyph name="chevron-down" size={p.size || 12} color={p.color} />
    </View>
  );
}

const dropdownGap = 6;
const dropdownTransform = (
  placement: NonNullable<MenuProps["placement"]> = "bottom",
  travel = 0,
  scale = 1,
) => [
  {
    translateX:
      placement === "left" ? travel : placement === "right" ? -travel : 0,
  },
  {
    translateY:
      placement === "top" ? travel : placement === "bottom" ? -travel : 0,
  },
  { scale },
];
const dropdownSurfaceMotion = (): ViewStyle => ({
  opacity: 1,
  transform: dropdownTransform(),
  transitionProperty: reduceMotion() ? "none" : "opacity, transform",
  transitionTimingFunction: SPRING_BOUNCY_CSS,
});
const dropdownStartingStyle = (placement?: MenuProps["placement"]): ViewStyle | undefined =>
  reduceMotion()
    ? undefined
    : { opacity: 0, transform: dropdownTransform(placement, 4, 0.94) };
export const dropdownSurface = (): ViewStyle => ({
  borderRadius: cornerRadius,
  borderWidth: 1,
  borderColor: colors().line,
  backgroundColor: colors().surface,
  boxShadow: colors().shadow,
});
export const projectFormDepth = signal(0);
export const blurredDialogs = signal(0);
export function mountProjectDialog(blur = true) {
  projectFormDepth.set(projectFormDepth() + 1);
  if (blur) blurredDialogs.set(blurredDialogs() + 1);
  cleanup(() => {
    projectFormDepth.set(Math.max(0, projectFormDepth() - 1));
    if (blur) blurredDialogs.set(Math.max(0, blurredDialogs() - 1));
  });
}
export const dialogBackdrop = (opts?: {
  blur?: boolean;
  stacked?: boolean;
  transparent?: boolean;
}): ViewStyle => ({
  backgroundColor: opts?.transparent
    ? "transparent"
    : opts?.stacked
      ? colors().backdropStacked
      : colors().backdrop,
  // Windows leaves stale backdrop tiles when native dialogs redraw or resize.
  backdropFilter:
    opts?.blur === false || platform.os === "windows" ? undefined : "blur(3px)",
});
export const dialogSurfaceStyle = (opts?: {
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  shadow?: string;
}): ViewStyle => ({
  backgroundColor: colors().surface,
  borderWidth: opts?.borderWidth ?? 1,
  borderColor: opts?.borderColor ?? colors().line,
  borderRadius: opts?.borderRadius ?? cornerRadius,
  boxShadow: opts?.shadow ?? colors().shadow,
  overflow: "hidden",
});
export function TooltipBubble(p: {
  text: string;
  wrap?: boolean;
  maxWidth?: number;
  delay?: number;
}) {
  return (
    <Tooltip
      delay={p.delay}
      style={{
        paddingHorizontal: p.wrap ? 7 : 8,
        paddingVertical: p.wrap ? 7 : 5,
        maxWidth: p.maxWidth,
        borderRadius: cornerRadius,
        backgroundColor: colors().text,
        transformOrigin: "bottom center",
        transitionProperty: reduceMotion() ? "none" : "opacity, transform",
        transitionTimingFunction: "spring(380, 26)",
      }}
      startingStyle={{ opacity: 0, transform: [{ scale: 0.9 }] }}
      endingStyle={{ opacity: 0, transform: [{ scale: 0.94 }] }}
    >
      <Label size={12} wrap={p.wrap} color={colors().bg}>
        {p.text}
      </Label>
    </Tooltip>
  );
}
export function StatusDot(p: {
  color?: string;
  size?: number;
  style?: ViewStyle;
}) {
  const s = p.size || 6;
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: s,
        height: s,
        borderRadius: s / 2,
        backgroundColor: p.color || colors().muted,
        flexShrink: 0,
        ...p.style,
      }}
    />
  );
}
export function DialogHeader(p: {
  title: string;
  onClose: () => void;
  closeDisabled?: boolean;
  closeTitle?: string;
  closeSize?: number;
  closeStyle?: ViewStyle;
  height?: number;
  titleSize?: number;
  paddingHorizontal?: number;
  paddingLeft?: number;
  paddingRight?: number;
  borderBottom?: boolean;
  id?: string;
  leading?: JSX.Element;
  style?: ViewStyle;
}) {
  return (
    <View
      testID={p.id}
      style={{
        ...row,
        height: p.height ?? 51,
        flexShrink: 0,
        paddingHorizontal:
          p.paddingLeft !== undefined || p.paddingRight !== undefined
            ? undefined
            : (p.paddingHorizontal ?? 18),
        paddingLeft: p.paddingLeft,
        paddingRight: p.paddingRight,
        justifyContent: "space-between",
        borderBottomWidth: p.borderBottom === false ? 0 : 1,
        borderColor: colors().line,
        ...p.style,
      }}
    >
      <View style={{ ...row, gap: 8, flex: 1, minWidth: 0 }}>
        {p.leading}
        <Label size={p.titleSize ?? 16} bold style={{ flexShrink: 1 }}>
          {p.title}
        </Label>
      </View>
      <Button
        title={p.closeTitle ?? caption("关闭")}
        icon="close"
        size={p.closeSize}
        style={p.closeStyle}
        disabled={p.closeDisabled}
        onPress={p.onClose}
      />
    </View>
  );
}
export function Check(p: {
  id?: string;
  label?: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  size?: number;
  hoverable?: boolean;
  hitSlop?: number;
  bind?: (ref: any) => void;
  style?: ViewStyle;
  focusVisibleStyle?: ViewStyle;
  children?: JSX.Element;
}) {
  const active = () => p.checked || !!p.indeterminate;
  const boxSize = () => p.size ?? 14;
  return (
    <Checkbox
      ref={(v) => p.bind?.(v)}
      testID={p.id}
      accessibilityLabel={p.label}
      checked={p.checked}
      indeterminate={p.indeterminate}
      disabled={p.disabled}
      hitSlop={p.hitSlop}
      onChange={(event) => p.onChange(event.checked)}
      style={{
        ...row,
        gap: 6,
        minHeight: 28,
        borderRadius: cornerRadius,
        cursor: p.disabled ? "default" : "pointer",
        opacity: p.disabled ? 0.56 : 1,
        ...(p.hoverable ? { paddingHorizontal: 5 } : undefined),
        ...p.style,
      }}
      hoverStyle={
        p.hoverable && !p.disabled
          ? { backgroundColor: colors().hover }
          : undefined
      }
      indicatorStyle={{
        width: boxSize(),
        height: boxSize(),
        borderRadius: cornerRadius,
        borderWidth: 1,
        borderColor: p.disabled
          ? colors().edge
          : active()
            ? colors().blue
            : colors().edge,
        backgroundColor: p.disabled
          ? active()
            ? colors().edge
            : colors().panel
          : active()
            ? colors().blue
            : colors().bg,
        alignItems: "center",
        justifyContent: "center",
      }}
      indicator={
        <>
          <If when={p.indeterminate}>
            {() => (
              <View
                style={{
                  width: Math.max(6, boxSize() - 6),
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: "#ffffff",
                }}
              />
            )}
          </If>
          <If when={!p.indeterminate && p.checked}>
            {() => (
              <Glyph
                name="check"
                size={Math.max(9, boxSize() - 4)}
                color="#ffffff"
              />
            )}
          </If>
        </>
      }
      focusVisibleStyle={{
        outlineWidth: 2,
        outlineColor: colors().blue,
        outlineOffset: p.hoverable ? -2 : 1,
        borderRadius: cornerRadius,
        ...p.focusVisibleStyle,
      }}
    >
      {p.children}
    </Checkbox>
  );
}
export function Toggle(p: {
  id?: string;
  label: string;
  checked: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
  compact?: boolean;
  activeColor?: string;
  tooltip?: JSX.Element;
  onMouseEnter?: () => void;
  hitSlop?: any;
  style?: ViewStyle;
}) {
  const trackW = () => (p.compact ? 28 : 34);
  const trackH = () => (p.compact ? 16 : 20);
  const thumb = () => (p.compact ? 12 : 16);
  return (
    <Switch
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      checked={p.checked}
      disabled={p.disabled}
      tooltip={p.tooltip}
      onMouseEnter={p.onMouseEnter}
      onChange={(e) => p.change(e.checked)}
      hitSlop={p.hitSlop ?? 3}
      style={{
        ...row,
        width: p.compact ? 30 : 42,
        height: p.compact ? 24 : 30,
        justifyContent: "center",
        cursor: p.disabled ? "default" : "pointer",
        opacity: p.disabled ? 0.48 : 1,
        ...p.style,
      }}
      trackStyle={{
        width: trackW(),
        height: trackH(),
        borderRadius: trackH() / 2,
        justifyContent: "center",
        paddingHorizontal: 2,
        alignItems: p.checked ? "flex-end" : "flex-start",
        backgroundColor: p.checked
          ? p.activeColor || colors().blue
          : colors().edge,
        transitionProperty: reduceMotion() ? "none" : "background-color",
        transitionDuration: reduceMotion() ? 0 : 140,
      }}
      thumbStyle={{
        width: thumb(),
        height: thumb(),
        borderRadius: thumb() / 2,
        backgroundColor: "#ffffff",
      }}
      focusVisibleStyle={{
        outlineColor: p.activeColor || colors().blue,
        outlineWidth: 2,
        borderRadius: cornerRadius,
      }}
    />
  );
}
const dropdownOrigin = {
  bottom: "top center",
  top: "bottom center",
  left: "center right",
  right: "center left",
};

export function DropdownMenu(p: MenuProps) {
  const placement = signal(p.placement || "bottom");
  return (
    <Menu
      {...p}
      offset={Math.max(dropdownGap, p.offset ?? 0)}
      onPosition={(e) => {
        placement.set(e.placement);
        p.onPosition?.(e);
      }}
      popupStyle={[
        { padding: 6 },
        p.popupStyle,
        dropdownSurface(),
        dropdownSurfaceMotion(),
        { transformOrigin: dropdownOrigin[placement()] },
      ]}
      popupStartingStyle={dropdownStartingStyle(placement())}
    >
      <DropdownHighlightList color={colors().hover}>
        {p.children}
      </DropdownHighlightList>
    </Menu>
  );
}

export function DropdownPopover(p: PopoverProps) {
  const placement = signal(p.placement || "bottom");
  return (
    <Popover
      {...p}
      offset={Math.max(dropdownGap, p.offset ?? 0)}
      onPosition={(e) => {
        placement.set(e.placement);
        p.onPosition?.(e);
      }}
      popupStyle={[
        p.popupStyle,
        dropdownSurface(),
        dropdownSurfaceMotion(),
        { transformOrigin: dropdownOrigin[placement()] },
      ]}
      popupStartingStyle={dropdownStartingStyle(placement())}
    />
  );
}

export function DropdownItem(p: MenuItemProps) {
  const highlight = dropdownHighlight();
  const transparent = { backgroundColor: "transparent" };
  return (
    <MenuItem
      {...p}
      class={["group", p.class].filter(Boolean).join(" ")}
      style={[p.style, { borderRadius: cornerRadius }]}
      hoverStyle={[p.hoverStyle, transparent]}
      focusStyle={[p.focusStyle, transparent]}
      focusVisibleStyle={[p.focusVisibleStyle, transparent]}
      activeStyle={[p.activeStyle, transparent]}
    >
      <DropdownFocusProbe onChange={(focused, node) => highlight?.(node, focused)} />
      {p.children}
    </MenuItem>
  );
}

export function DualGlyph(p: {
  name: string;
  selected: boolean;
  size?: number;
  color?: string;
  selectedColor?: string;
}) {
  const size = () => p.size || 16;
  const dual = () => !p.name.startsWith("markdown/") && hasFillVariant(p.name);
  const layer = (visible: boolean, hiddenScale: number): ViewStyle => ({
    opacity: visible ? 1 : 0,
    transform: [{ scale: visible ? 1 : hiddenScale }],
    transitionProperty: reduceMotion() ? "none" : "opacity, transform",
    transitionTimingFunction: "spring(320, 22)",
  });
  return (
    <If
      when={dual()}
      else={
        <Glyph
          name={p.name}
          size={size()}
          color={p.selected ? p.selectedColor || p.color : p.color}
        />
      }
    >
      {() => (
        <View
          accessibilityElementsHidden
          style={{ width: size(), height: size(), flexShrink: 0 }}
        >
          <View style={layer(!p.selected, 0.82)}>
            <Glyph
              name={p.name}
              variant="outline"
              size={size()}
              color={p.color}
            />
          </View>
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              ...layer(p.selected, 0.68),
            }}
          >
            <Glyph
              name={p.name}
              variant="fill"
              size={size()}
              color={p.selectedColor || p.color || colors().blue}
            />
          </View>
        </View>
      )}
    </If>
  );
}
export function Label(p: {
  children?: JSX.Element;
  size?: number;
  color?: string;
  bold?: boolean;
  wrap?: boolean;
  id?: string;
  onTextLayout?: TextProps["onTextLayout"];
  style?: any;
}) {
  return (
    <Text
      testID={p.id}
      onTextLayout={p.onTextLayout}
      style={{
        fontFamily: "sans-serif",
        fontWeight: p.bold ? "700" : "400",
        color: p.color || colors().text,
        numberOfLines: p.wrap ? undefined : 1,
        ...p.style,
        fontSize: points(p.style?.fontSize || p.size || 13),
      }}
    >
      {p.children}
    </Text>
  );
}
export function Button(p: {
  id?: string;
  label?: string;
  title?: string;
  description?: string;
  tooltip?: string | false;
  tooltipMaxWidth?: number;
  icon?: string;
  size?: number;
  primary?: boolean;
  danger?: boolean;
  gradient?: boolean;
  selected?: boolean;
  pressed?: boolean;
  current?: "page";
  role?: "button" | "tab";
  expanded?: boolean;
  outline?: boolean;
  disabled?: boolean;
  onPress?: (event: PressEvent) => void;
  revealOnKeyboardFocus?: boolean;
  pointerHighlight?: boolean;
  onFocusChange?: (focused: boolean) => void;
  onKey?: (key: string) => void;
  keys?: readonly string[];
  tabStop?: boolean;
  style?: ViewStyle;
  hoverStyle?: ViewStyle;
  activeStyle?: ViewStyle;
  focusVisibleStyle?: ViewStyle;
  color?: string;
  children?: JSX.Element;
  bind?: (v: any) => void;
  onLayout?: ViewProps["onLayout"];
  desktop?: ViewProps["desktop"];
}) {
  const ink = () =>
    p.color ||
    (p.primary || p.danger
      ? "#ffffff"
      : p.selected
        ? colors().blue
        : colors().secondary);
  const tooltip = () =>
    p.tooltip === false
      ? undefined
      : p.tooltip || p.description || (p.icon ? p.title : undefined);
  const hintDismissed = signal(false);
  const pointerHighlight = () => !p.current && p.pointerHighlight !== false;
  return (
    <View
      ref={(v) => p.bind?.(v)}
      onLayout={p.onLayout}
      testID={p.id}
      desktop={p.desktop}
      accessibilityLabel={p.title || p.label}
      accessibilityDescription={p.description}
      tooltip={
        tooltip() && !hintDismissed() ? (
          <TooltipBubble
            text={tooltip()!}
            wrap={p.tooltipMaxWidth !== undefined}
            maxWidth={p.tooltipMaxWidth}
          />
        ) : undefined
      }
      role={p.role || "button"}
      accessibilityState={
        p.role === "tab"
          ? { selected: !!p.selected }
          : p.pressed !== undefined
            ? { pressed: p.pressed }
            : p.current
              ? { current: p.current }
              : p.expanded === undefined
                ? undefined
                : { expanded: p.expanded }
      }
      focusable={!p.disabled && p.tabStop !== false}
      captureKeys={
        p.onKey
          ? p.keys || ["ArrowLeft", "ArrowRight", "Home", "End"]
          : undefined
      }
      disabled={p.disabled}
      onPress={
        p.onPress && ((event) => {
          hintDismissed.set(true);
          p.onPress?.(event);
        })
      }
      onMouseEnter={() => hintDismissed.set(false)}
      onFocus={() => {
        hintDismissed.set(false);
        p.onFocusChange?.(true);
      }}
      onBlur={p.onFocusChange ? () => p.onFocusChange!(false) : undefined}
      onKeyDown={p.onKey ? (e) => p.onKey!(e.key) : undefined}
      style={{
        ...row,
        height: 30,
        paddingHorizontal: 8,
        gap: 5,
        borderRadius: cornerRadius,
        justifyContent: "center",
        flexShrink: 0,
        borderWidth: p.outline || p.gradient ? 1 : 0,
        borderColor: p.gradient
          ? p.danger
            ? colors().red
            : colors().blue
          : colors().edge,
        backgroundColor: p.danger
          ? colors().red
          : p.primary
            ? colors().blue
            : p.selected
              ? colors().soft
              : "transparent",
        backgroundImage: p.gradient
          ? "linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0))"
          : undefined,
        boxShadow: p.gradient
          ? p.danger
            ? colors().redShadow
            : colors().primaryShadow
          : undefined,
        opacity: p.disabled ? 0.48 : 1,
        transitionProperty: reduceMotion()
          ? "none"
          : "background-color, opacity, transform",
        transitionDuration: reduceMotion() ? 0 : 140,
        transitionTimingFunction: "spring(450, 28)",
        cursor: p.disabled ? "default" : "pointer",
        ...p.style,
      }}
      hoverStyle={{
        backgroundColor: !pointerHighlight()
          ? "transparent"
          : p.danger
            ? colors().redHover
            : p.primary
              ? colors().blueHover
              : colors().hover,
        ...p.hoverStyle,
      }}
      activeStyle={{
        backgroundColor: !pointerHighlight()
          ? "transparent"
          : p.danger
            ? colors().redDown
            : p.primary
              ? colors().blueDown
              : colors().soft,
        transform: reduceMotion() ? undefined : [{ scale: 0.97 }],
        ...p.activeStyle,
      }}
      focusVisibleStyle={{
        outlineWidth: 2,
        outlineOffset: 1,
        outlineColor: colors().blue,
        opacity: p.revealOnKeyboardFocus ? 1 : undefined,
        ...p.focusVisibleStyle,
      }}
    >
      <If when={p.icon}>
        {() => (
          <If
            when={
              p.selected !== undefined ||
              p.pressed !== undefined ||
              p.current !== undefined ||
              p.expanded !== undefined
            }
            else={<Glyph name={p.icon!} color={ink()} size={p.size} />}
          >
            {() => (
              <DualGlyph
                name={p.icon!}
                selected={Boolean(
                  p.selected || p.pressed || p.current || p.expanded,
                )}
                color={
                  p.color || (p.primary ? "#ffffff" : colors().secondary)
                }
                selectedColor={ink()}
                size={p.size}
              />
            )}
          </If>
        )}
      </If>
      <If when={p.label}>
        {() => (
          <Label size={p.size || 13} color={ink()}>
            {p.label}
          </Label>
        )}
      </If>
      {p.children}
    </View>
  );
}
export function Field(p: {
  id?: string;
  label: string;
  value: string;
  change: (v: string) => void;
  placeholder?: string;
  style?: any;
  multiline?: boolean;
  maxLength?: number;
  readonly?: boolean;
  disabled?: boolean;
  secret?: boolean;
  revealStart?: boolean;
  selection?: (start: number, end: number) => void;
  focus?: () => void;
  blur?: () => void;
  submit?: () => void;
  cancel?: () => void;
  bind?: (v: any) => void;
  onLayout?: ViewProps["onLayout"];
}) {
  let control: any, timer: ReturnType<typeof setTimeout> | undefined;
  const focused = signal(false),
    composing = signal(false);
  effect(() => {
    if (!p.cancel || !focused() || composing()) return;
    const keys: Record<string, () => void> = { escape: () => p.cancel?.() };
    if (p.submit) keys.enter = () => p.submit?.();
    cleanup(
      keymap.bind(keys, {
        scope: "app",
        when: "always",
        forFocus: true,
        overFocused: true,
      }),
    );
  });
  const reveal = () => {
    if (!p.revealStart || focused()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!focused()) control?.setSelection(0, 0);
    }, 0);
  };
  effect(() => {
    void p.value;
    reveal();
  });
  cleanup(() => {
    if (timer) clearTimeout(timer);
  });
  return (
    <Input
      ref={(v) => {
        control = v;
        p.bind?.(v);
        reveal();
      }}
      onLayout={p.onLayout}
      role="textbox"
      // GTK may focus a clipped native input behind the hit that NSH delivered.
      onPress={
        globalThis.process?.platform === "linux"
          ? () => {
              if (!p.disabled && !focused()) control?.focus();
            }
          : undefined
      }
      onFocus={() => {
        focused.set(true);
        p.focus?.();
      }}
      onCompositionChange={(e) => composing.set(e.composing)}
      onBlur={() => {
        focused.set(false);
        composing.set(false);
        reveal();
        p.blur?.();
      }}
      testID={p.id}
      onSubmit={p.submit}
      onSelectionChange={
        p.selection ? (e) => p.selection!(e.start, e.end) : undefined
      }
      accessibilityLabel={p.label}
      value={p.value}
      placeholder={p.placeholder}
      masked={p.secret}
      readonly={p.readonly}
      disabled={p.disabled}
      multiline={p.multiline}
      maxLength={p.maxLength}
      autoCapitalize="none"
      autoCorrect={false}
      style={{
        height: 32,
        minWidth: 0,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderColor: colors().edge,
        borderRadius: cornerRadius,
        color: colors().text,
        backgroundColor: colors().bg,
        ...p.style,
        fontSize: points(p.style?.fontSize || 13),
      }}
      focusStyle={{ borderColor: colors().blue }}
      onChange={(e) => p.change(e.value)}
    />
  );
}
type ChoiceProps = {
  id?: string;
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean; help?: string }[];
  change: (v: string) => void;
  style?: any;
  color?: string;
  valueColor?: (value: string) => string;
  disabled?: boolean;
  leading?: JSX.Element;
  fontSize?: number;
  popupMinWidth?: number;
  popupAlign?: "start" | "end";
  valueTooltip?: string;
  bind?: (v: any) => void;
};
export function Choice(p: ChoiceProps) {
  const open = signal(false);
  const width = signal<number>();
  const itemHeight = () => points(17) + 10;
  const highlight = createSelectHighlight(itemHeight);
  const selected = () =>
    p.options.find((x) => x.value === p.value)?.label || p.value;
  return (
    <Select
      ref={p.bind}
      onLayout={(e) => width.set(e.bounds.size.width)}
      testID={p.id}
      disabled={p.disabled}
      cover={false}
      align={p.popupAlign || "start"}
      offset={dropdownGap}
      margin={0}
      open={open()}
      onOpenChange={(e) => {
        if (!e.open) highlight.reset();
        open.set(e.open);
      }}
      accessibilityLabel={p.label}
      items={p.options.map((x) => ({
        value: x.value,
        title: x.label,
        disabled: x.disabled,
      }))}
      value={p.value}
      onChange={(e) => {
        if (e.value !== null) p.change(e.value);
      }}
      style={{
        ...row,
        height: 30,
        justifyContent: "center",
        borderRadius: cornerRadius,
        ...p.style,
        borderWidth: 0,
        paddingHorizontal: 0,
      }}
      popupStyle={{
        width: p.popupMinWidth
          ? Math.max(p.popupMinWidth, width() || 0)
          : width(),
        maxHeight: Math.min(340, windowSize().height * 0.6),
        padding: 6,
        ...dropdownSurface(),
        ...dropdownSurfaceMotion(),
      }}
      popupStartingStyle={dropdownStartingStyle()}
      itemClass="group"
      itemStyle={{ height: itemHeight() }}
      renderItem={(item) => (
        <View
          tooltip={
            p.options[item.index]?.help ? (
              <TooltipBubble
                text={p.options[item.index].help!}
                wrap
                maxWidth={255}
              />
            ) : undefined
          }
          style={{
            ...row,
            width: "100%",
            height: itemHeight(),
            paddingHorizontal: 8,
            justifyContent: "space-between",
            overflow: "hidden",
            opacity: item.disabled ? 0.48 : 1,
          }}
        >
          <SelectHighlightSlice
            highlight={highlight}
            index={item.index}
            height={itemHeight()}
            color={colors().hover}
          />
          <DropdownFocusProbe
            onChange={(focused) => highlight.track(item.index, focused)}
          />
          <Label
            bold={!!p.valueColor && item.value === p.value}
            style={{ flexShrink: 1, minWidth: 0 }}
            color={
              p.valueColor?.(item.value) ??
              (item.value === p.value ? colors().blue : colors().text)
            }
          >
            {item.title}
          </Label>
          <If when={p.options[item.index]?.help}>
            {() => <Glyph name="info" size={13} color={colors().muted} />}
          </If>
          <If when={p.valueColor && item.value === p.value}>
            {() => (
              <Glyph name="check" size={12} color={p.valueColor?.(p.value)} />
            )}
          </If>
        </View>
      )}
      trigger={
        <View
          accessibilityState={{ expanded: open(), hasPopup: true }}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineOffset: -2,
            outlineColor: colors().blue,
          }}
          tooltip={
            p.valueTooltip && !open()
              ? <TooltipBubble text={p.valueTooltip} wrap maxWidth={280} />
              : undefined
          }
          style={{
            ...row,
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            gap: 6,
            paddingHorizontal: p.style?.paddingHorizontal ?? 8,
            borderWidth: p.style?.borderWidth,
            borderColor: p.style?.borderColor,
            borderRadius: cornerRadius,
          }}
        >
          {p.leading}
          <Label
            size={p.fontSize}
            style={{ flexGrow: 1, flexShrink: 1, minWidth: 0 }}
            color={p.valueColor?.(p.value) ?? p.color ?? colors().secondary}
          >
            {selected()}
          </Label>
          <DropdownArrow
            open={open()}
            size={11}
            color={p.valueColor?.(p.value)}
          />
        </View>
      }
    />
  );
}
export function MenuChoice(
  p: ChoiceProps & {
    onFocusChange?: (focused: boolean) => void;
    fontSize?: number;
    triggerStyle?: ViewStyle;
  },
) {
  const open = signal(false),
    width = signal<number>();
  const entries = new Map<string, any>();
  let trigger: any;
  effect(() => {
    if (!open()) return;
    requestAnimationFrame(() => {
      if (open())
        (entries.get(p.value) || entries.values().next().value)?.focus();
    });
  });
  const ink = () => p.valueColor?.(p.value) ?? p.color ?? colors().secondary;
  return (
    <DropdownMenu
      align={p.popupAlign ?? "start"}
      margin={0}
      open={open()}
      onOpenChange={(event) => {
        open.set(event.open);
        if (!event.open && event.reason === "cancel")
          requestAnimationFrame(() => trigger?.focus());
      }}
      trigger={
        <View
          testID={p.id}
          role="button"
          focusable={!p.disabled}
          disabled={p.disabled}
          ref={(v) => {
            trigger = v;
            p.bind?.(v);
          }}
          onLayout={(e) => width.set(e.bounds.size.width)}
          accessibilityLabel={p.label}
          accessibilityState={{ expanded: open(), hasPopup: true }}
          captureKeys={["ArrowDown", "ArrowUp"]}
          onKeyDown={(event) => {
            if (
              !p.disabled &&
              (event.key === "ArrowDown" || event.key === "ArrowUp")
            )
              open.set(true);
          }}
          onFocus={() => p.onFocusChange?.(true)}
          onBlur={() => p.onFocusChange?.(false)}
          style={{
            ...row,
            height: 30,
            paddingHorizontal: 8,
            gap: 5,
            borderRadius: cornerRadius,
            cursor: "pointer",
            ...p.style,
            ...p.triggerStyle,
          }}
          focusVisibleStyle={{
            outlineColor: colors().blue,
            outlineWidth: 2,
            outlineOffset: -2,
          }}
        >
          <Label
            style={{ flex: 1, minWidth: 0 }}
            size={p.fontSize || 13}
            color={ink()}
          >
            {p.options.find((item) => item.value === p.value)?.label || p.value}
          </Label>
          <DropdownArrow open={open()} color={ink()} />
        </View>
      }
      popupStyle={{
        width: p.popupMinWidth ? Math.max(p.popupMinWidth, width() || 0) : width(),
        maxHeight: Math.min(340, windowSize().height * 0.6),
        padding: 4,
        ...dropdownSurface(),
      }}
    >
      <Each of={p.options} key={(option) => option.value}>
        {(option) => {
          const key = option().value;
          return (
            <DropdownItem
              ref={(v) => {
                if (v) entries.set(key, v);
                else entries.delete(key);
              }}
              testID={p.id ? p.id + "-" + key : undefined}
              accessibilityLabel={option().label}
              role="menuitemradio"
              disabled={option().disabled}
              checked={p.value === key}
              indicatorStyle={{ display: "none" }}
              onSelect={() => {
                p.change(key);
                requestAnimationFrame(() => trigger?.focus());
              }}
              style={{
                ...row,
                minHeight: 28,
                paddingHorizontal: 8,
                paddingVertical: 4,
                gap: 4,
                borderRadius: cornerRadius,
              }}
              hoverStyle={{ backgroundColor: colors().hover }}
              focusVisibleStyle={{
                backgroundColor: colors().soft,
                outlineColor: colors().blue,
                outlineWidth: 1,
                outlineOffset: -1,
              }}
            >
              <Label
                wrap
                size={13}
                color={p.valueColor?.(key)}
                style={{ flex: 1, minWidth: 0 }}
              >
                {option().label}
              </Label>
              <If when={p.value === key}>
                {() => (
                  <Glyph
                    name="check"
                    size={12}
                    color={p.valueColor?.(key) ?? colors().blue}
                  />
                )}
              </If>
            </DropdownItem>
          );
        }}
      </Each>
    </DropdownMenu>
  );
}
export const options = (items: readonly string[]) =>
  items.map((x) => ({ label: x, value: x }));
