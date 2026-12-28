import {
  cleanup,
  context,
  effect,
  colorScheme,
  Image,
  OffscreenCanvas,
  keymap,
  platform,
  setSnapToWindowMargin,
  setTheme,
  signal,
  Text,
  View,
  windowSize,
  type JSX,
  type InputHostProps,
  type PressEvent,
  type TextProps,
  type ViewProps,
  type ViewStyle,
} from "nsh";
import { colors, cornerRadius, dialogRadius } from "./theme";
import { easeOut, pressSpring, reduceAppMotion, toggleSpring } from "./Motion";
import {
  codeFontFamily,
  codeFontFeatures,
  safeLineHeight,
  uiFontFamily,
  uiFontSmoothing,
} from "./typography";
export {
  codeFontFamily,
  codeFontFeatures,
  safeLineHeight,
  uiFontFamily,
  uiFontSmoothing,
};
import {
  Button as BaseButton,
  Checkbox,
  ContextMenu,
  Input,
  Menu,
  MenuItem,
  Popover,
  Scrollbar,
  Select,
  Switch,
  Tooltip,
  type ContextMenuProps,
  type MenuItemProps,
  type MenuProps,
  type PopoverProps,
} from "nsh/base";
import { hasFillVariant, icon } from "../../src/shared/icons.js";
import { workspaceMarkdownIcon } from "../../src/shared/workspace-markdown-icons.js";
import { english } from "../../src/shared/workbench-english.js";
import {
  DropdownFocusProbe,
  DropdownHighlightList,
  SelectHighlightSlice,
  createSelectHighlight,
  dropdownHighlight,
  dropdownRowGap,
} from "./DropdownHighlight";

export const textScale = signal(100);
export const locale = signal("zh-CN");
export const points = (base: number) => Math.round((base * textScale()) / 100);
export const caption = (value: string) =>
  locale() === "en" && Object.hasOwn(english, value)
    ? (english as Record<string, string>)[value]
    : value;

export { colors };
export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };

export function configureGlobalChrome() {
  setSnapToWindowMargin(8);
  setTheme({
    cssVars: {
      theme: {
        "font-sans": uiFontFamily,
        "font-mono": codeFontFamily,
      },
    },
  });
  effect(() => {
    const isDark = colorScheme() === "dark";
    const reduced = reduceAppMotion();
    const thumbColor = isDark
      ? "rgba(180,192,212,0.28)"
      : "rgba(67,77,97,0.22)";
    Scrollbar.setTheme({
      mode: "hover",
      minThumbLength: 36,
      motion: reduced
        ? { idle: 1200, enter: 0, exit: 0, entrance: "fade" }
        : { idle: 1400, enter: 120, exit: 240, entrance: "fade" },
      vertical: {
        style: {
          position: "absolute",
          top: 0,
          bottom: 0,
          right: 0,
          width: 12,
          padding: 4,
        },
        thumbStyle: {
          width: "100%",
          borderRadius: 3,
          backgroundColor: thumbColor,
        },
      },
      horizontal: {
        style: {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 12,
          padding: 4,
        },
        thumbStyle: {
          height: "100%",
          borderRadius: 3,
          backgroundColor: thumbColor,
        },
      },
    });
  });
}
const assets = new Map<string, string>();
const MAX_GLYPH_ASSETS = 512;
function parseHexColor(value: string): [number, number, number] | null {
  const raw = value.trim();
  if (!raw.startsWith("#")) return null;
  const hex = raw.slice(1);
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return Number.isNaN(r + g + b) ? null : [r, g, b];
  }
  if (hex.length >= 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return Number.isNaN(r + g + b) ? null : [r, g, b];
  }
  return null;
}
function mixHex(fg: string, bg: string, weight: number): string {
  const a = parseHexColor(fg);
  const b = parseHexColor(bg);
  if (!a || !b) return fg;
  const ch = (i: number) =>
    Math.round(a[i] * weight + b[i] * (1 - weight))
      .toString(16)
      .padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}
export type GlyphVariant = "outline" | "fill" | "solid-tint" | "line-duo";
export const compactIcons = context(false);
const iconSlot = (size: number | undefined, compact: boolean) =>
  Math.max(compact ? 16 : 24, size ?? 0);

export function Glyph(p: {
  name: string;
  exactSize?: boolean;
  size?: number;
  color?: string;
  variant?: GlyphVariant;
}) {
  const source = () => {
    const scheme = colorScheme();
    const tone = p.color || colors().muted;
    const variant = p.variant || "outline";
    const surface = colors().surface;
    const key = p.name + ":" + variant + "@" + tone + ":" + scheme;
    let src = assets.get(key);
    if (!src) {
      const opts = { variant, unique: false };
      let svg = (
        p.name.startsWith("markdown/")
          ? workspaceMarkdownIcon(p.name.slice(9), opts)
          : icon(p.name, opts)
      )
        .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
        .replace(/currentColor/g, tone);
      if (svg.includes("__KUBAI_")) {
        const fillWeight = scheme === "dark" ? 0.28 : 0.2;
        const lightWeight = scheme === "dark" ? 0.5 : 0.42;
        svg = svg
          .replace(/__KUBAI_FILL__/g, mixHex(tone, surface, fillWeight))
          .replace(/__KUBAI_LIGHT__/g, mixHex(tone, surface, lightWeight));
      }
      src = "data:image/svg+xml;base64," + btoa(svg);
      if (assets.size >= MAX_GLYPH_ASSETS) {
        const oldest = assets.keys().next().value;
        if (oldest !== undefined) assets.delete(oldest);
      }
      assets.set(key, src);
    }
    return src;
  };
  const compact = compactIcons();
  const minimum = compact ? 14 : 18;
  const body = () => p.exactSize && p.size ? p.size : Math.max(minimum, p.size ?? minimum);
  const slot = () => p.exactSize ? body() : iconSlot(p.size, compact);
  return (
    <View style={{ width: slot(), height: slot(), flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
      <Image src={source()} style={{ width: body(), height: body() }} />
    </View>
  );
}
export function TileGlyph(p: {
  name: string;
  color: string;
  size?: number;
  id?: string;
}) {
  const tile = () => p.size || 32;
  return (
    <View
      testID={p.id}
      style={{
        width: tile(),
        height: tile(),
        borderRadius: cornerRadius,
        alignItems: "center",
        justifyContent: "center",
        // A tenth of the colour reads as pastel on a light surface and all but vanishes on a dark one.
        backgroundColor: p.color + (colorScheme() === "dark" ? "3d" : "1a"),
      }}
    >
      <Glyph name={p.name} color={p.color} size={tile() / 2} />
    </View>
  );
}
const dropdownEasing = easeOut;
const dropdownDuration = 180;
const dropdownPopupRadius = cornerRadius + 5;
const dropdownItemRadius = cornerRadius + 1;
const choiceSelectedBg = () => colors().soft;

export function DragHandle(p: {
  size?: "sm" | "md";
  color?: string;
}) {
  const compact = compactIcons();
  const size = compact ? 14 : p.size === "md" ? 16 : 15;
  return (
    <View
      accessibilityElementsHidden
      style={{
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Glyph
        name="drag-handle"
        exactSize
        size={size}
        color={p.color || colors().muted}
      />
    </View>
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
        transitionProperty: reduceAppMotion() ? "none" : "transform",
        transitionDuration: reduceAppMotion() ? 0 : dropdownDuration,
        transitionTimingFunction: dropdownEasing,
      }}
    >
      <Glyph name="chevron-down" size={p.size || 12} color={p.color} />
    </View>
  );
}

export const dropdownGap = 8;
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
  transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
  transitionDuration: reduceAppMotion() ? 0 : dropdownDuration,
  transitionTimingFunction: dropdownEasing,
});
const dropdownStartingStyle = (
  placement?: MenuProps["placement"],
): ViewStyle | undefined =>
  reduceAppMotion()
    ? undefined
    : { opacity: 0, transform: dropdownTransform(placement, 6, 0.96) };
const dropdownEndingStyle = (
  placement?: MenuProps["placement"],
): ViewStyle | undefined =>
  reduceAppMotion()
    ? undefined
    : { opacity: 0, transform: dropdownTransform(placement, 4, 0.96) };
export const dropdownSurface = (): ViewStyle => ({
  borderRadius: dropdownPopupRadius,
  borderWidth: 1,
  borderColor: colors().bg === "#ffffff" ? colors().line : colors().edge,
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
  borderRadius: opts?.borderRadius ?? dialogRadius,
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
        paddingHorizontal: 12,
        paddingVertical: p.wrap ? 8 : 4,
        maxWidth: p.maxWidth,
        borderRadius: cornerRadius,
        backgroundColor: colors().text,
        boxShadow: colors().chromeShadow,
        transformOrigin: "bottom center",
        transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
        transitionTimingFunction: pressSpring,
      }}
      startingStyle={reduceAppMotion() ? undefined : { opacity: 0, transform: [{ scale: 0.9 }] }}
      endingStyle={reduceAppMotion() ? undefined : { opacity: 0, transform: [{ scale: 0.94 }] }}
    >
      <Label size={14} wrap={p.wrap} color={colors().bg}>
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
  titleWeight?: "500" | "600";
  paddingHorizontal?: number;
  paddingLeft?: number;
  paddingRight?: number;
  borderBottom?: boolean;
  id?: string;
  bindClose?: (v: any) => void;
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
            : (p.paddingHorizontal ?? 24),
        paddingLeft: p.paddingLeft,
        paddingRight: p.paddingRight,
        justifyContent: "space-between",
        backgroundImage: p.borderBottom === false ? undefined : colors().headerFill,
        borderBottomWidth: p.borderBottom === false ? 0 : 1,
        borderColor: colors().line,
        ...p.style,
      }}
    >
      <View style={{ ...row, gap: 8, flex: 1, minWidth: 0 }}>
        {p.leading}
        <Label
          size={p.titleSize ?? 18}
          style={{
            flexShrink: 1,
            fontWeight: p.titleWeight ?? "600",
          }}
        >
          {p.title}
        </Label>
      </View>
      <Button
        bind={p.bindClose}
        title={p.closeTitle ?? caption("关闭")}
        icon="close"
        size={p.closeSize}
        style={{ width: 28, height: 28, paddingHorizontal: 0, borderRadius: 14, ...p.closeStyle }}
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
  layout?: "cell" | "row" | "detail";
  hitSlop?: number;
  bind?: (ref: any) => void;
  style?: ViewStyle;
  focusVisibleStyle?: ViewStyle;
  children?: JSX.Element;
}) {
  const active = () => p.checked || !!p.indeterminate;
  const boxSize = () => p.size ?? 14;
  const hoverable = () => p.hoverable ?? (p.layout === "row" || p.layout === "detail");
  const layout = (): ViewStyle => {
    switch (p.layout) {
      case "row": return { minWidth: 24 };
      case "detail": return { gap: 8, paddingHorizontal: 8 };
      case "cell":
        return {
          justifyContent: p.children ? "flex-start" : "center",
          width: p.children ? undefined : 26,
          height: p.children ? undefined : 27,
          minHeight: 27,
        };
      default: return {};
    }
  };
  const indicatorBorderColor = () => {
    if (p.disabled) return colors().edge;
    return active() ? colors().blue : colors().mark;
  };
  const indicatorBackgroundColor = () => {
    if (p.disabled) return active() ? colors().edge : colors().panel;
    return active() ? colors().blue : colors().bg;
  };
  return (
    <Checkbox
      ref={(v) => p.bind?.(v)}
      testID={p.id}
      accessibilityLabel={p.label}
      checked={p.checked}
      indeterminate={p.indeterminate}
      disabled={p.disabled}
      hitSlop={p.hitSlop ?? 4}
      onChange={(event) => p.onChange(event.checked)}
      style={{
        ...row,
        gap: 8,
        minHeight: 28,
        borderRadius: cornerRadius,
        cursor: p.disabled ? "default" : "pointer",
        opacity: p.disabled ? 0.56 : 1,
        ...(hoverable() ? { paddingHorizontal: 4 } : undefined),
        ...layout(),
        ...p.style,
      }}
      hoverStyle={
        hoverable() && !p.disabled
          ? { backgroundColor: colors().hover }
          : undefined
      }
      indicatorStyle={{
        width: boxSize(),
        height: boxSize(),
        borderRadius: 4,
        borderWidth: 1,
        borderColor: indicatorBorderColor(),
        boxShadow: active() && !p.disabled ? colors().chromeShadow : undefined,
        backgroundColor: indicatorBackgroundColor(),
        alignItems: "center",
        justifyContent: "center",
        transitionProperty: reduceAppMotion()
          ? "none"
          : "background-color, border-color",
        transitionDuration: reduceAppMotion() ? 0 : 120,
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
                  backgroundColor: colors().onPrimary,
                }}
              />
            )}
          </If>
          <If when={!p.indeterminate && p.checked}>
            {() => (
              <Glyph
                name="check"
                exactSize
                size={Math.max(1, boxSize() - 2)}
                color={colors().onPrimary}
              />
            )}
          </If>
        </>
      }
      focusVisibleStyle={{
        outlineWidth: 2,
        outlineColor: colors().blue,
        outlineOffset: hoverable() ? -2 : 1,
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
  const travel = () => trackW() - thumb() - 8;
  return (
    <Switch
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      checked={p.checked}
      disabled={p.disabled}
      tooltip={p.tooltip}
      onMouseEnter={p.onMouseEnter}
      onChange={(e) => p.change(e.checked)}
      hitSlop={p.hitSlop ?? 4}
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
        paddingHorizontal: 4,
        alignItems: "flex-start",
        backgroundColor: p.checked
          ? p.activeColor || colors().blue
          : colors().edge,
        transitionProperty: reduceAppMotion() ? "none" : "background-color",
        transitionDuration: reduceAppMotion() ? 0 : 140,
      }}
      thumbStyle={{
        width: thumb(),
        height: thumb(),
        borderRadius: thumb() / 2,
        backgroundColor: "#ffffff",
        transform: [{ translateX: p.checked ? travel() : 0 }],
        transitionProperty: reduceAppMotion() ? "none" : "transform",
        transitionTimingFunction: toggleSpring,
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

const dropdownSelectMark = context<
  { markSelected: () => void; keepTrigger: () => void } | undefined
>(undefined);

function useDropdownMenu(p: {
  open?: boolean | null;
  defaultOpen?: boolean;
  placement?: MenuProps["placement"];
  onOpenChange?: (e: any) => void;
  onPosition?: (e: any) => void;
}) {
  const placement = signal<NonNullable<MenuProps["placement"]>>(p.placement || "bottom"),
    localOpen = signal(Boolean(p.defaultOpen)),
    skipExit = signal(false);
  const controlled = () => p.open !== undefined && p.open !== null;
  const open = () => (controlled() ? p.open : localOpen());
  const keepTrigger = () => {};
  const markSelected = () => {
    skipExit.set(true);
  };
  effect(() => {
    if (open()) skipExit.set(false);
  });
  return {
    placement,
    open,
    skipExit,
    markSelected,
    keepTrigger,
    onOpenChange: (e: any) => {
      if (e.open) skipExit.set(false);
      else if (e.reason === "select") skipExit.set(true);
      if (!controlled()) localOpen.set(e.open);
      p.onOpenChange?.(e);
    },
    onPosition: (e: any) => {
      placement.set(e.placement);
      p.onPosition?.(e);
    },
    popupStyle: (extra: MenuProps["popupStyle"]) => [
      { padding: 4 },
      extra,
      dropdownSurface(),
      dropdownSurfaceMotion(),
      { transformOrigin: dropdownOrigin[placement()] },
    ],
  };
}

export function DropdownMenu(p: MenuProps) {
  const m = useDropdownMenu(p);
  return (
    <Menu
      {...p}
      open={m.open()}
      offset={Math.max(dropdownGap, p.offset ?? 0)}
      onOpenChange={m.onOpenChange}
      onPosition={m.onPosition}
      popupStyle={m.popupStyle(p.popupStyle)}
      popupStartingStyle={dropdownStartingStyle(m.placement())}
      popupEndingStyle={m.skipExit() ? undefined : dropdownEndingStyle(m.placement())}
    >
      <dropdownSelectMark.Provider
        value={{ markSelected: m.markSelected, keepTrigger: m.keepTrigger }}
      >
        <DropdownHighlightList color={colors().hover}>{p.children}</DropdownHighlightList>
      </dropdownSelectMark.Provider>
    </Menu>
  );
}

export function DropdownContextMenu(p: ContextMenuProps) {
  const m = useDropdownMenu(p);
  return (
    <ContextMenu
      {...p}
      open={m.open()}
      offset={Math.max(4, p.offset ?? 0)}
      onOpenChange={m.onOpenChange}
      onPosition={m.onPosition}
      popupStyle={m.popupStyle(p.popupStyle)}
      popupStartingStyle={dropdownStartingStyle(m.placement())}
      popupEndingStyle={m.skipExit() ? undefined : dropdownEndingStyle(m.placement())}
    >
      <dropdownSelectMark.Provider
        value={{ markSelected: m.markSelected, keepTrigger: m.keepTrigger }}
      >
        <DropdownHighlightList color={colors().hover}>{p.children}</DropdownHighlightList>
      </dropdownSelectMark.Provider>
    </ContextMenu>
  );
}

export function DropdownPopover(
  p: PopoverProps & { exitMotion?: boolean },
) {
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
      popupEndingStyle={
        p.exitMotion === false ? undefined : dropdownEndingStyle(placement())
      }
    />
  );
}

export function DropdownItem(p: MenuItemProps) {
  const highlight = dropdownHighlight();
  const menuCtx = dropdownSelectMark();
  const transparent = { backgroundColor: "transparent" };
  return (
    <MenuItem
      {...p}
      onSelect={() => {
        if (p.closeOnSelect !== false) menuCtx?.markSelected();
        else menuCtx?.keepTrigger();
        p.onSelect?.();
      }}
      class={["group", p.class].filter(Boolean).join(" ")}
      style={[p.style, { borderRadius: dropdownItemRadius }]}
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
  const compact = compactIcons();
  const size = () => iconSlot(p.size, compact);
  const dual = () => !p.name.startsWith("markdown/") && hasFillVariant(p.name);
  const layer = (visible: boolean, hiddenScale: number): ViewStyle => ({
    opacity: visible ? 1 : 0,
    transform: [{ scale: visible ? 1 : hiddenScale }],
    transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
    transitionTimingFunction: toggleSpring,
  });
  return (
    <If
      when={dual()}
      else={
        <Glyph
          name={p.name}
          size={p.size}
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
              size={p.size}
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
              size={p.size}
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
  tabular?: boolean;
  mono?: boolean;
  id?: string;
  onTextLayout?: TextProps["onTextLayout"];
  style?: any;
}) {
  const fontSize = () => points(p.style?.fontSize || p.size || 14);
  return (
    <Text
      testID={p.id}
      onTextLayout={p.onTextLayout}
      style={{
        fontFamily: p.mono ? codeFontFamily : uiFontFamily,
        fontSmoothing: uiFontSmoothing,
        ...(p.mono ? { fontFeatureSettings: codeFontFeatures } : undefined),
        fontWeight: p.bold ? "700" : "400",
        color: p.color || colors().text,
        numberOfLines: p.wrap ? undefined : 1,
        ...(p.tabular ? { fontVariant: ["tabular-nums"] as const } : undefined),
        ...p.style,
        fontSize: fontSize(),
        lineHeight: safeLineHeight(fontSize(), p.style?.lineHeight),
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
  iconVariant?: GlyphVariant;
  size?: number;
  primary?: boolean;
  danger?: boolean;
  gradient?: boolean;
  selected?: boolean;
  pressed?: boolean;
  busy?: boolean;
  hasPopup?: boolean;
  listItem?: boolean;
  hitSlop?: ViewProps["hitSlop"];
  current?: "page";
  role?: "button" | "tab";
  expanded?: boolean;
  outline?: boolean;
  disabled?: boolean;
  onPress?: (event: PressEvent) => void;
  revealOnKeyboardFocus?: boolean;
  pointerHighlight?: boolean;
  hoverColor?: string;
  onHoverChange?: (hovered: boolean) => void;
  onFocusChange?: (focused: boolean) => void;
  onKey?: (key: string) => void;
  keys?: readonly string[];
  tabStop?: boolean;
  style?: ViewStyle;
  labelStyle?: any;
  hoverStyle?: ViewStyle;
  activeStyle?: ViewStyle;
  focusVisibleStyle?: ViewStyle;
  color?: string;
  children?: JSX.Element;
  bind?: (v: any) => void;
  onLayout?: ViewProps["onLayout"];
  desktop?: ViewProps["desktop"];
}) {
  const hintDismissed = signal(false);
  const hasInk = "hoverColor" in p || "icon" in p || "label" in p;
  const hovered = hasInk ? signal(false) : undefined;
  const hoverColor = () => {
    if (p.hoverColor) return p.hoverColor;
    // Keep surface feedback for filled actions, rows and custom content.
    if (!hasInk || p.primary || p.danger || p.gradient || p.outline || p.listItem ||
        p.children || p.hoverStyle || p.pointerHighlight === false || p.color ||
        p.labelStyle?.color || (p.style?.backgroundColor && p.style.backgroundColor !== "transparent"))
      return undefined;
    return colors().link;
  };
  const hoverInk = () => !p.disabled && hovered?.() ? hoverColor() : undefined;
  const enter = () => {
    hintDismissed.set(false);
    hovered?.set(true);
    p.onHoverChange?.(true);
  };
  const leave = () => {
    hovered?.set(false);
    p.onHoverChange?.(false);
  };
  const ink = () =>
    hoverInk() ||
    p.color ||
    (p.primary || p.danger
      ? p.danger ? colors().onDanger : colors().onPrimary
      : p.selected
        ? colors().link
        : colors().secondary);
  const tooltip = () =>
    p.tooltip === false
      ? undefined
      : p.tooltip || p.description || (p.icon ? p.title : undefined);
  const pointerHighlight = () => !p.current && p.pointerHighlight !== false;
  const iconOnly = () => Boolean(p.icon && !p.label && !p.children);
  const resolvedHitSlop = () => p.hitSlop ?? (iconOnly() ? 4 : undefined);
  const pressScale = () => (p.listItem ? 0.995 : iconOnly() ? 0.91 : 0.968);
  const needsHostView =
    "desktop" in p ||
    "onKey" in p ||
    "onFocusChange" in p ||
    "current" in p ||
    "pressed" in p ||
    "tabStop" in p ||
    "description" in p ||
    Boolean(p.onPress && p.onPress.length > 0);
  const baseStyle = (): ViewStyle => ({
    ...row,
    height: 32,
    paddingHorizontal: iconOnly() ? 4 : 8,
    gap: 4,
    borderRadius: p.primary || p.outline || p.danger ? cornerRadius + 2 : cornerRadius,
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
    opacity: p.disabled ? 0.48 : 1,
    transitionProperty: reduceAppMotion()
      ? "none"
      : "background-color, opacity, transform",
    transitionDuration: reduceAppMotion() ? 0 : 140,
    transitionTimingFunction: pressSpring,
    cursor: p.disabled ? "default" : "pointer",
    ...p.style,
  });
  const hover = (): ViewStyle => {
    if (hoverColor()) return p.hoverStyle ?? {};
    return {
      backgroundColor: !pointerHighlight()
        ? "transparent"
        : p.danger
          ? colors().redHover
          : p.primary
            ? colors().blueHover
            : colors().hover,
      ...p.hoverStyle,
    };
  };
  const active = (): ViewStyle => ({
    backgroundColor: !pointerHighlight()
      ? "transparent"
      : p.danger
        ? colors().redDown
        : p.primary
          ? colors().blueDown
          : colors().soft,
    transform: reduceAppMotion() ? undefined : [{ scale: pressScale() }],
    ...p.activeStyle,
  });
  const focusVisible = (): ViewStyle => ({
    outlineWidth: 2,
    outlineOffset: 1,
    outlineColor: colors().blue,
    opacity: p.revealOnKeyboardFocus ? 1 : undefined,
    ...p.focusVisibleStyle,
  });
  const tooltipEl = () =>
    tooltip() && !hintDismissed() ? (
      <TooltipBubble
        text={tooltip()!}
        wrap={p.tooltipMaxWidth !== undefined}
        maxWidth={p.tooltipMaxWidth}
      />
    ) : undefined;
  const content = () => (
    <>
      <If when={p.icon}>
        {() => (
          <If
            when={
              !p.iconVariant &&
              (p.selected !== undefined ||
                p.pressed !== undefined ||
                p.current !== undefined ||
                p.expanded !== undefined)
            }
            else={
              <Glyph
                name={p.icon!}
                variant={p.iconVariant}
                color={ink()}
                size={p.size}
              />
            }
          >
            {() => (
              <DualGlyph
                name={p.icon!}
                selected={Boolean(
                  p.selected || p.pressed || p.current || p.expanded,
                )}
                color={
                  hoverInk() || p.color || (p.primary ? colors().onPrimary : colors().secondary)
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
          <Label
            size={p.size || 14}
            color={ink()}
            style={{ flexShrink: 1, minWidth: 0, fontWeight: p.primary || p.danger ? "500" : "400", ...p.labelStyle }}
          >
            {p.label}
          </Label>
        )}
      </If>
      {p.children}
    </>
  );
  if (!needsHostView) {
    return (
      <BaseButton
        ref={(v) => p.bind?.(v)}
        onLayout={p.onLayout}
        testID={p.id}
        accessibilityLabel={p.title || p.label}
        tooltip={tooltipEl()}
        role={p.role || "button"}
        selected={p.selected}
        busy={p.busy}
        expanded={p.expanded}
        hasPopup={p.hasPopup}
        hitSlop={resolvedHitSlop()}
        disabled={p.disabled}
        onPress={
          p.onPress
            ? () => {
                hintDismissed.set(true);
                (p.onPress as () => void)();
              }
            : undefined
        }
        onMouseEnter={enter}
        onMouseLeave={hovered || p.onHoverChange ? leave : undefined}
        style={baseStyle()}
        hoverStyle={hover()}
        activeStyle={active()}
        focusVisibleStyle={focusVisible()}
      >
        {content()}
      </BaseButton>
    );
  }
  return (
    <View
      ref={(v) => p.bind?.(v)}
      onLayout={p.onLayout}
      testID={p.id}
      desktop={p.desktop}
      accessibilityLabel={p.title || p.label}
      accessibilityDescription={p.description}
      tooltip={tooltipEl()}
      role={p.role || "button"}
      hitSlop={resolvedHitSlop()}
      accessibilityState={
        p.role === "tab"
          ? { selected: !!p.selected }
          : p.pressed !== undefined
            ? { pressed: p.pressed }
            : p.current
              ? { current: p.current }
              : p.expanded === undefined
                ? p.busy
                  ? { busy: true }
                  : undefined
                : { expanded: p.expanded, hasPopup: p.hasPopup }
      }
      focusable={!p.disabled && p.tabStop !== false}
      captureKeys={
        p.onKey
          ? p.keys || ["ArrowLeft", "ArrowRight", "Home", "End"]
          : undefined
      }
      disabled={p.disabled}
      onPress={
        p.onPress &&
        ((event) => {
          hintDismissed.set(true);
          p.onPress?.(event);
        })
      }
      onMouseEnter={enter}
      onMouseLeave={hovered || p.onHoverChange ? leave : undefined}
      onFocus={() => {
        hintDismissed.set(false);
        p.onFocusChange?.(true);
      }}
      onBlur={p.onFocusChange ? () => p.onFocusChange!(false) : undefined}
      onKeyDown={p.onKey ? (e) => p.onKey!(e.key) : undefined}
      style={baseStyle()}
      hoverStyle={hover()}
      activeStyle={active()}
      focusVisibleStyle={focusVisible()}
    >
      {content()}
    </View>
  );
}
const tableInputHover = (): ViewStyle => ({ backgroundColor: colors().tableHover });
const tableInputFocus = (): ViewStyle => ({
  backgroundColor: colors().bg,
  outlineWidth: 1.5,
  outlineColor: colors().blue,
  outlineOffset: -1.5,
});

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
  cell?: boolean;
  inline?: boolean;
  mono?: boolean;
  selection?: (start: number, end: number) => void;
  onCaretMove?: InputHostProps["onCaretMove"];
  onContentSizeChange?: InputHostProps["onContentSizeChange"];
  press?: () => void;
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
        globalThis.process?.platform === "linux" || p.press
          ? () => {
              if (p.disabled) return;
              if (globalThis.process?.platform === "linux" && !focused())
                control?.focus();
              p.press?.();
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
      onCaretMove={p.onCaretMove}
      onContentSizeChange={p.onContentSizeChange}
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
        fontFamily: p.mono ? codeFontFamily : uiFontFamily,
        fontSmoothing: uiFontSmoothing,
        ...(p.mono ? { fontFeatureSettings: codeFontFeatures } : undefined),
        fontWeight: "400",
        height: 32,
        minWidth: 0,
        paddingHorizontal: p.inline ? 0 : 8,
        borderWidth: p.cell || p.inline ? 0 : 1,
        borderColor: colors().edge,
        borderBottomWidth: p.inline ? 1 : undefined,
        borderBottomColor: p.inline ? "transparent" : undefined,
        borderRadius: p.cell || p.inline ? 0 : cornerRadius + 2,
        transitionProperty: reduceAppMotion() ? "none" : "border-color, background-color",
        transitionDuration: reduceAppMotion() ? 0 : 140,
        transitionTimingFunction: easeOut,
        color: colors().text,
        backgroundColor: p.inline ? "transparent" : colors().bg,
        ...p.style,
        fontSize: points(p.style?.fontSize || 14),
      }}
      hoverStyle={p.cell ? tableInputHover() : p.disabled || p.inline ? undefined : { borderColor: colors().mark }}
      focusStyle={
        p.cell
          ? tableInputFocus()
          : p.inline
            ? { borderBottomColor: colors().blue }
            : { borderColor: colors().blue, boxShadow: p.style?.borderWidth === 0 ? undefined : colors().focusGlow }
      }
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
  labelStyle?: ViewStyle;
  color?: string;
  valueColor?: (value: string) => string;
  disabled?: boolean;
  leading?: JSX.Element;
  fontSize?: number;
  // Custom names use the empty-value option or an explicit default label.
  customNames?: boolean;
  defaultLabel?: string;
  popupAlign?: "start" | "end";
  popupRows?: number;
  optionHeight?: number;
  inlineHelp?: boolean;
  valueTooltip?: string;
  displayValue?: string;
  bordered?: boolean;
  cell?: boolean;
  bind?: (v: any) => void;
};
let choiceMeasure: ReturnType<OffscreenCanvas["getContext"]> | undefined;
const choiceWidths = new Map<string, number>();
function choicePopupWidth(p: ChoiceProps, triggerWidth: number) {
  const fontSize = points(14);
  const maxWidth = Math.max(1, windowSize().width - 24);
  const fit = (width: number) => Math.min(maxWidth, Math.max(triggerWidth, width));
  const defaultLabel = p.customNames
    ? p.defaultLabel ?? p.options.find((item) => item.value === "")?.label
    : undefined;
  const entries = p.customNames
    ? (defaultLabel ? [{ label: defaultLabel }] : [])
    : p.options;
  if (!entries.length) return fit(160);
  if (choiceMeasure === undefined) {
    try {
      choiceMeasure = new OffscreenCanvas(1, 1).getContext("2d");
    } catch {
      choiceMeasure = null;
    }
  }
  if (choiceMeasure) choiceMeasure.font = "500 " + fontSize + "px " + uiFontFamily;
  let longest = 0;
  for (const { label } of entries) {
    const key = fontSize + ":" + label;
    let width = choiceWidths.get(key);
    if (width === undefined) {
      width = choiceMeasure?.measureText(label).width || Array.from(label).reduce(
        (sum, char) => sum + (/^[ -~]$/.test(char) ? 0.62 : 1) * fontSize, 0,
      );
      if (choiceWidths.size >= 512) choiceWidths.clear();
      choiceWidths.set(key, width);
    }
    longest = Math.max(longest, width);
  }
  // Border and popup padding (10), row padding (12), check and gap (20).
  const help = p.options.some((item) => item.help) ? 20 : 0;
  return fit(Math.ceil(longest) + 42 + help + 2);
}

function ChoiceOptionLabel(p: {
  title: string;
  color: string;
  selected: boolean;
}) {
  const viewportWidth = signal(0);
  const textWidth = signal(0);
  const hovered = signal(false);
  const overflow = () => Math.max(0, textWidth() - viewportWidth());
  const scrolled = () => hovered() && overflow() > 0;
  const duration = () => Math.max(160, overflow() * 22);
  return (
    <View
      onLayout={(e) => viewportWidth.set(e.bounds.size.width)}
      style={{
        ...row,
        flex: 1,
        minWidth: 0,
        overflow: "hidden",
      }}
    >
      {/* The native Select owns the option's hover state. */}
      <View
        accessibilityElementsHidden
        class="w-0 group-hover:w-[1px]"
        onLayout={(e) => hovered.set(e.bounds.size.width > 0)}
        style={{ position: "absolute", height: 1, pointerEvents: "none" }}
      />
      <Label
        style={{
          width: "max-content",
          flexShrink: 0,
          fontWeight: p.selected ? "500" : "400",
          transform: [{ translateX: scrolled() ? -overflow() : 0 }],
          transitionProperty: reduceAppMotion() ? "none" : "transform",
          transitionDuration: duration(),
          transitionTimingFunction: "linear",
        }}
        color={p.color}
        onTextLayout={({ lines }) =>
          textWidth.set(lines[0]?.bounds.size.width ?? 0)
        }
      >
        {p.title}
      </Label>
    </View>
  );
}

export function Choice(p: ChoiceProps) {
  const open = signal(false);
  const skipExit = signal(false);
  const itemHeight = () => Math.max(p.optionHeight ?? 0, safeLineHeight(points(14)) + 6);
  const highlight = createSelectHighlight(itemHeight);
  const selected = () =>
    p.displayValue ?? (p.options.find((x) => x.value === p.value)?.label || p.value);
  const bordered = () => Boolean(p.bordered || p.style?.borderWidth);
  const triggerWidth = signal(0);
  const popupWidth = () => choicePopupWidth(p, triggerWidth());
  return (
    <Select
      ref={p.bind}
      testID={p.id}
      disabled={p.disabled}
      cover={false}
      align={p.popupAlign || "start"}
      offset={dropdownGap}
      margin={0}
      open={open()}
      onOpenChange={(e) => {
        skipExit.set(!e.open && e.reason === "select");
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
      hoverStyle={
        p.cell
          ? tableInputHover()
          : bordered()
            ? { backgroundColor: colors().subtle }
            : { backgroundColor: colors().hover }
      }
      style={{
        ...row,
        height: 30,
        justifyContent: "center",
        borderRadius: p.cell ? 0 : cornerRadius + 2,
        backgroundColor:
          p.cell && open()
            ? colors().soft
            : p.bordered
              ? colors().bg
              : undefined,
        cursor: p.disabled ? "default" : "pointer",
        transitionProperty: reduceAppMotion()
          ? "none"
          : "background-color, border-color",
        transitionDuration: reduceAppMotion() ? 0 : 140,
        ...p.style,
        borderWidth: 0,
        paddingHorizontal: 0,
      }}
      popupStyle={{
        width: popupWidth(),
        maxHeight: Math.min(itemHeight() * (p.popupRows ?? 12) + 10, windowSize().height * 0.54),
        padding: 4,
        transformOrigin: "top center",
        ...dropdownSurface(),
        ...dropdownSurfaceMotion(),
      }}
      popupStartingStyle={dropdownStartingStyle("bottom")}
      popupEndingStyle={
        skipExit() ? undefined : dropdownEndingStyle("bottom")
      }
      itemClass="group"
      itemStyle={{ height: itemHeight() }}
      renderItem={(item) => {
        const isSelected = () => item.value === p.value;
        const itemInk = () =>
          p.valueColor?.(item.value) ??
          (isSelected() ? colors().blue : colors().text);
        return (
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
              paddingHorizontal: 6,
              gap: 4,
              borderRadius: dropdownItemRadius,
              justifyContent: "space-between",
              overflow: "hidden",
              opacity: item.disabled ? 0.45 : 1,
            }}
          >
            <If when={isSelected()}>
              {() => (
                <View
                  accessibilityElementsHidden
                  style={{
                    position: "absolute",
                    top: dropdownRowGap / 2,
                    bottom: dropdownRowGap / 2,
                    left: 0,
                    right: 0,
                    pointerEvents: "none",
                    borderRadius: dropdownItemRadius,
                    backgroundColor: choiceSelectedBg(),
                  }}
                />
              )}
            </If>
            <SelectHighlightSlice
              highlight={highlight}
              index={item.index}
              height={itemHeight()}
              color={colors().hover}
            />
            <DropdownFocusProbe
              onChange={(focused) => highlight.track(item.index, focused)}
            />
            <If when={p.inlineHelp && !!p.options[item.index]?.help}
              else={<ChoiceOptionLabel title={item.title} color={itemInk()} selected={isSelected()} />}>
              {() => (
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Label color={itemInk()}>{item.title}</Label>
                  <Label size={12} color={colors().muted}>{p.options[item.index]?.help}</Label>
                </View>
              )}
            </If>
            <compactIcons.Provider value={true}>
              <View style={{ ...row, gap: 4, flexShrink: 0 }}>
                <If when={!p.inlineHelp && p.options[item.index]?.help}>
                  {() => <Glyph name="info" size={13} color={colors().muted} />}
                </If>
                <If when={isSelected()}>
                  {() => (
                    <Glyph
                      name="check"
                      size={12}
                      color={p.valueColor?.(p.value) ?? colors().blue}
                    />
                  )}
                </If>
              </View>
            </compactIcons.Provider>
          </View>
        );
      }}
      trigger={
        <View
          onLayout={(e) => triggerWidth.set(e.bounds.size.width)}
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
            gap: p.style?.gap ?? 8,
            paddingHorizontal: p.style?.paddingHorizontal ?? 8,
            borderWidth: p.bordered ? 1 : p.style?.borderWidth,
            borderColor:
              open() && bordered()
                ? colors().blue
                : (p.style?.borderColor ?? (p.bordered ? colors().edge : undefined)),
            borderRadius: p.cell ? 0 : cornerRadius + 2,
            transitionProperty: reduceAppMotion() ? "none" : "border-color",
            transitionDuration: reduceAppMotion() ? 0 : 140,
          }}
        >
          {p.leading}
          <Label
            size={p.fontSize}
            style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, fontWeight: p.valueColor ? "500" : "400", ...p.labelStyle }}
            color={p.valueColor?.(p.value) ?? p.color ?? colors().secondary}
          >
            {selected()}
          </Label>
          <DropdownArrow
            open={open()}
            size={11}
            color={p.valueColor?.(p.value) ?? colors().muted}
          />
        </View>
      }
    />
  );
}
export function MenuChoice(
  p: ChoiceProps & {
    emptyContent?: JSX.Element;
    onFocusChange?: (focused: boolean) => void;
    fontSize?: number;
    triggerStyle?: ViewStyle;
  },
) {
  const open = signal(false);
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
  const bordered = () => Boolean(p.bordered || p.style?.borderWidth || p.triggerStyle?.borderWidth);
  const triggerWidth = signal(0);
  const popupWidth = () => choicePopupWidth(p, triggerWidth());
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
          onLayout={(e) => triggerWidth.set(e.bounds.size.width)}
          role="button"
          focusable={!p.disabled}
          disabled={p.disabled}
          ref={(v) => {
            trigger = v;
            p.bind?.(v);
          }}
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
            gap: 8,
            borderRadius: p.cell ? 0 : cornerRadius + 2,
            cursor: p.disabled ? "default" : "pointer",
            transitionProperty: reduceAppMotion()
              ? "none"
              : "background-color, border-color",
            transitionDuration: reduceAppMotion() ? 0 : 140,
            ...p.style,
            ...p.triggerStyle,
            borderWidth:
              p.triggerStyle?.borderWidth ??
              p.style?.borderWidth ??
              (p.bordered ? 1 : undefined),
            backgroundColor:
              p.triggerStyle?.backgroundColor ??
              p.style?.backgroundColor ??
              (p.bordered ? colors().bg : undefined),
            borderColor:
              open() && bordered()
                ? colors().blue
                : (p.triggerStyle?.borderColor ??
                  p.style?.borderColor ??
                  (p.bordered ? colors().edge : undefined)),
          }}
          hoverStyle={
            p.cell
              ? tableInputHover()
              : bordered()
                ? { backgroundColor: colors().subtle }
                : { backgroundColor: colors().hover }
          }
          focusVisibleStyle={{
            outlineColor: colors().blue,
            outlineWidth: 2,
            outlineOffset: -2,
          }}
        >
          <Label
            style={{ flex: 1, minWidth: 0 }}
            size={p.fontSize || 14}
            color={ink()}
          >
            {p.displayValue ?? (p.options.find((item) => item.value === p.value)?.label || p.value)}
          </Label>
          <DropdownArrow open={open()} size={11} color={p.valueColor?.(p.value) ?? colors().muted} />
        </View>
      }
      popupStyle={{
        width: popupWidth(),
        maxHeight: Math.min(268, windowSize().height * 0.54),
        padding: 4,
      }}
    >
      <View style={{ gap: 3 }}>
        <If when={!p.options.length}>{() => p.emptyContent}</If>
        <Each of={p.options} key={(option) => option.value}>
          {(option) => {
            const key = option().value;
            const isSelected = () => p.value === key;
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
                checked={isSelected()}
                indicatorStyle={{ display: "none" }}
                onSelect={() => {
                  p.change(key);
                  requestAnimationFrame(() => trigger?.focus());
                }}
                style={{
                  ...row,
                  minHeight: safeLineHeight(points(14)) + 2,
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  gap: 4,
                  backgroundColor: isSelected() ? choiceSelectedBg() : "transparent",
                  opacity: option().disabled ? 0.45 : 1,
                }}
              >
                <Label
                  wrap
                  size={14}
                  color={
                    p.valueColor?.(key) ??
                    (isSelected() ? colors().blue : colors().text)
                  }
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontWeight: isSelected() ? "500" : "400",
                  }}
                >
                  {option().label}
                </Label>
                <If when={isSelected()}>
                  {() => (
                    <compactIcons.Provider value={true}>
                      <Glyph
                        name="check"
                        size={12}
                        color={p.valueColor?.(key) ?? colors().blue}
                      />
                    </compactIcons.Provider>
                  )}
                </If>
              </DropdownItem>
            );
          }}
        </Each>
      </View>
    </DropdownMenu>
  );
}
export const options = (items: readonly string[]) =>
  items.map((x) => ({ label: x, value: x }));
