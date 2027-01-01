import { cornerRadius, disabledControl } from "./theme";
import { View, computed, effect, colorScheme, signal, windowSize, type JSX, type ViewStyle } from "nsh";
import {
  DiffView,
  MenuSeparator,
  Pagination,
  Radio,
  RadioGroup,
  Toast,
  ToastStack,
  type DiffViewProps,
  type DiffViewRef,
  type DiffDecoration,
  type PaginationItemState,
} from "nsh/base";
import { pressSpring, reduceAppMotion, toggleSpring } from "./Motion";
import { httpMethodColor } from "./http-method-colors";
import { codeFontFamily } from "./typography";
import {
  Button,
  Field,
  Glyph,
  Label,
  StatusDot,
  caption,
  colors,
  points,
  row,
} from "./controls";

export type SemanticTone = "neutral" | "info" | "success" | "warning" | "danger" | "accent" | "ai";

function toneTokens(tone: SemanticTone) {
  const c = colors(), dark = colorScheme() === "dark";
  switch (tone) {
    case "info":
    case "accent":
      return {
        ink: c.link,
        bg: dark ? "rgba(99,128,255,0.16)" : "rgba(59,91,219,0.09)",
        border: dark ? "rgba(99,128,255,0.34)" : "rgba(59,91,219,0.24)",
      };
    case "success":
      return { ink: c.mint, bg: c.greenSoft, border: c.greenBorder };
    case "warning":
      return { ink: c.amberInk, bg: c.amberSoft, border: c.amberBorder };
    case "danger":
      return { ink: c.red, bg: c.redSoft, border: c.redBorder };
    case "ai":
      return {
        ink: dark ? "#c4b5fd" : "#6d28d9",
        bg: dark ? "rgba(139,92,246,0.18)" : "rgba(109,40,217,0.09)",
        border: dark ? "rgba(167,139,250,0.36)" : "rgba(109,40,217,0.25)",
      };
    default:
      return { ink: c.secondary, bg: c.subtle, border: c.line };
  }
}

export function MenuDivider(p: { style?: ViewStyle } = {}) {
  return (
    <MenuSeparator
      style={{
        height: 1,
        marginVertical: 4,
        marginHorizontal: 8,
        backgroundColor: colors().line,
        ...p.style,
      }}
    />
  );
}

export function Badge(p: {
  id?: string;
  label: string;
  tone?: SemanticTone;
  icon?: string;
  dot?: boolean;
  dotColor?: string;
  tabular?: boolean;
  mono?: boolean;
  size?: "sm" | "md";
  style?: ViewStyle;
}) {
  const t = () => toneTokens(p.tone ?? "neutral"), sm = () => p.size !== "md";
  return (
    <View
      testID={p.id}
      style={{
        ...row,
        minHeight: sm() ? 20 : 24,
        paddingHorizontal: sm() ? 6 : 8,
        paddingVertical: 4,
        gap: 4,
        borderRadius: sm() ? 7 : 9,
        borderWidth: 1,
        borderColor: t().border,
        backgroundColor: t().bg,
        flexShrink: 0,
        ...p.style,
      }}
    >
      <If when={p.dot}>{() => <StatusDot color={p.dotColor || t().ink} size={5} />}</If>
      <If when={Boolean(p.icon)}>
        {() => <Glyph name={p.icon!} size={sm() ? 11 : 12} color={t().ink} />}
      </If>
      <Label
        size={sm() ? 11 : 12}
        color={t().ink}
        tabular={p.tabular}
        mono={p.mono}
        style={{ fontWeight: "600" }}
      >
        {caption(p.label)}
      </Label>
    </View>
  );
}

export function protocolBadgeColor(kindOrMethod: string) {
  const key = (kindOrMethod || "").trim().toUpperCase();
  const dark = colorScheme() === "dark";
  if (key === "SSE" || key === "EVENT STREAM") return dark ? "#67e8f9" : "#0e7490";
  if (key === "GQL" || key === "GRAPHQL") return dark ? "#ff96bc" : "#a63068";
  if (key === "WS" || key === "WEBSOCKET")
    return dark ? "#a78bfa" : "#7c3aed";
  if (key === "GRPC") return dark ? "#c084fc" : "#7e22ce";
  if (key === "IO" || key === "SIO" || key === "SOCKET.IO" || key === "SOCKETIO")
    return dark ? "#6ed6bd" : "#08735d";
  if (key === "TCP" || key === "目录") return colors().blue;
  if (key === "DOC" || key === "MD" || key === "MARKDOWN" || key === "DOCUMENT")
    return dark ? "#91baff" : "#0968a6";
  return httpMethodColor(key);
}

export const methodFontSize = (compact = false) => compact ? 11 : 12;
export const methodWeight = "600" as const;

export function MethodBadge(p: {
  id?: string;
  method: string;
  label?: string;
  size?: "sm" | "md";
  compact?: boolean;
  style?: ViewStyle;
}) {
  const text = () => {
    if (p.label) return p.label;
    const raw = (p.method || "GET").trim().toUpperCase();
    return raw === "DELETE" && p.compact ? "DEL" : raw;
  };
  return (
    <View
      testID={p.id}
      style={{
        ...row,
        justifyContent: "center",
        height: 24,
        minWidth: p.compact ? 36 : undefined,
        flexShrink: 0,
        ...p.style,
      }}
    >
      <Label size={methodFontSize(p.size === "sm")} tabular color={protocolBadgeColor(p.method)} style={{ fontWeight: methodWeight }}>
        {text()}
      </Label>
    </View>
  );
}

export function RadioDot(p: { hovered?: boolean; checked: boolean; size?: number }) {
  const s = () => p.size ?? 15, dot = () => Math.max(6, Math.round(s() * 0.48));
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: s(),
        height: s(),
        borderRadius: s() / 2,
        borderWidth: p.checked ? 1.5 : 1,
        borderColor: p.checked || p.hovered ? colors().blue : colors().edge,
        backgroundColor: colors().bg,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        transitionProperty: reduceAppMotion() ? "none" : "border-color",
        transitionDuration: reduceAppMotion() ? 0 : 120,
      }}
    >
      <View
        style={{
          width: dot(),
          height: dot(),
          borderRadius: dot() / 2,
          backgroundColor: colors().blue,
          opacity: p.checked ? 1 : 0,
          transform: [{ scale: p.checked ? 1 : 0.35 }],
          transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
          transitionTimingFunction: toggleSpring,
        }}
      />
    </View>
  );
}

export function RadioOptionGroup(p: {
  id?: string;
  label: string;
  axis?: "horizontal" | "vertical";
  style?: ViewStyle;
  children?: JSX.Element;
}) {
  return (
    <RadioGroup
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      axis={p.axis}
      style={{
        flexDirection: p.axis === "vertical" ? "column" : "row",
        alignItems: p.axis === "vertical" ? "stretch" : "center",
        flexWrap: p.axis === "vertical" ? "nowrap" : "wrap",
        gap: p.axis === "vertical" ? 8 : 10,
        ...p.style,
      }}
    >
      {p.children}
    </RadioGroup>
  );
}

export function RadioOption(p: {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  card?: boolean;
  onSelect: () => void;
  style?: ViewStyle;
  children?: JSX.Element;
}) {
  const hovered=signal(false);
  const cardBg = (hover = false) =>
    p.checked
      ? colorScheme() === "dark"
        ? hover ? "rgba(99,128,255,0.16)" : "rgba(99,128,255,0.12)"
        : hover ? "rgba(59,91,219,0.08)" : "rgba(59,91,219,0.05)"
      : hover ? colors().subtle : colors().bg;
  return (
    <Radio
      testID={p.id}
      accessibilityLabel={caption(p.label)}
      checked={p.checked}
      disabled={p.disabled}
      onMouseEnter={()=>hovered.set(true)} onMouseLeave={()=>hovered.set(false)}
      hitSlop={p.card ? 0 : 4}
      onChange={(e) => {
        if (e.checked && !p.disabled) p.onSelect();
      }}
      style={{
        ...row,
        gap: 8,
        minHeight: p.card ? 44 : 28,
        paddingHorizontal: p.card ? 12 : 4,
        paddingVertical: p.card ? 8 : 4,
        borderRadius: cornerRadius,
        borderWidth: p.card ? 1 : 0,
        borderColor: p.card ? (p.checked ? colors().blue : colors().line) : "transparent",
        backgroundColor: p.card ? cardBg() : "transparent",
        cursor: p.disabled ? "default" : "pointer",
        transitionProperty: reduceAppMotion() ? "none" : "border-color, background-color",
        transitionDuration: reduceAppMotion() ? 0 : 140,
        ...p.style,
        ...(p.disabled ? disabledControl(p.style?.opacity) : {}),
      }}
      hoverStyle={
        p.disabled || !p.card ? undefined : { backgroundColor: cardBg(true) }
      }
      focusVisibleStyle={{
        outlineWidth: 2,
        outlineOffset: 1,
        outlineColor: colors().blue,
        borderRadius: cornerRadius,
      }}
    >
      <RadioDot hovered={!p.disabled && !p.card && hovered()} checked={p.checked} />
      <If
        when={Boolean(p.children)}
        else={
          <View style={{ flexShrink: 1, minWidth: 0, gap: 4 }}>
            <Label
              size={14}
              color={p.checked ? colors().text : colors().secondary}
              style={{ fontWeight: p.checked ? "500" : "400" }}
            >
              {caption(p.label)}
            </Label>
            <If when={Boolean(p.description)}>
              {() => (
                <Label size={11} wrap color={colors().muted}>
                  {caption(p.description!)}
                </Label>
              )}
            </If>
          </View>
        }
      >
        {() => p.children}
      </If>
    </Radio>
  );
}

export const paginationBar = { flexShrink: 0, marginTop: 12 };

export function PagePagination(p: {
  embedded?: boolean;
  id?: string;
  itemIdPrefix?: string;
  label?: string;
  page: number;
  totalPages: number;
  totalItems?: number;
  totalSuffix?: string;
  compact?: boolean;
  currentPageOnly?: boolean;
  centered?: boolean;
  disabled?: boolean;
  trailing?: JSX.Element;
  onChange: (page: number) => void;
  style?: ViewStyle;
}) {
  const safeTotal = () => Math.max(1, p.totalPages);
  const safePage = () => Math.min(Math.max(1, p.page), safeTotal());
  const itemId = (item: PaginationItemState) => {
    if (!p.itemIdPrefix) return undefined;
    if (item.kind === "previous") return `${p.itemIdPrefix}-prev`;
    if (item.kind === "next") return `${p.itemIdPrefix}-next`;
    if (item.kind === "page") return `${p.itemIdPrefix}-${item.page}`;
    return undefined;
  };
  return (
    <View
      testID={p.id}
      role={p.label ? "group" : undefined}
      accessibilityLabel={p.label ? caption(p.label) : undefined}
      style={{
        ...row,
        ...(p.embedded ? undefined : paginationBar),
        justifyContent: p.centered ? "center" : "space-between",
        flexWrap: "wrap",
        gap: 8,
        ...p.style,
      }}
    >
      <If when={p.totalItems !== undefined}>
        {() => (
          <Label size={12} tabular color={colors().muted}>
            {caption("共") +
              " " +
              p.totalItems +
              " " +
              caption(p.totalSuffix ?? "条")}
          </Label>
        )}
      </If>
      <Pagination
        page={safePage()}
        totalPages={safeTotal()}
        compact={p.compact || p.currentPageOnly}
        disabled={p.disabled}
        accessibilityLabel={caption("分页导航")}
        previousAccessibilityLabel={caption("上一页")}
        nextAccessibilityLabel={caption("下一页")}
        onChange={(e) => p.onChange(e.page)}
        style={{ ...row, gap: 4 }}
        itemStyle={{
          height: 28,
          minWidth: 28,
          paddingHorizontal: 8,
          borderRadius: cornerRadius,
          alignItems: "center",
          justifyContent: "center",
          fontSize: points(12),
          fontVariant: ["tabular-nums"],
        }}
        renderItem={(item: PaginationItemState) => {
          const disabled = () => item.disabled, active = () => item.current;
          if (item.kind === "ellipsis") {
            return (
              <View style={{ ...row, height: 28, minWidth: 24, justifyContent: "center" }}>
                <Label size={12} color={colors().muted}>…</Label>
              </View>
            );
          }
          if (item.kind === "previous" || item.kind === "next") {
            return (
              <View
                testID={itemId(item)}
                disabled={disabled()}
                style={{
                  ...row,
                  height: 28,
                  paddingHorizontal: 8,
                  borderRadius: cornerRadius,
                  borderWidth: 1,
                  borderColor: colors().line,
                  backgroundColor: colors().bg,
                  ...(disabled() ? disabledControl() : {}),
                  cursor: disabled() ? "default" : "pointer",
                  pointerEvents: "none",
                }}
              >
                <Glyph
                  name={item.kind === "previous" ? "chevron-left" : "chevron-right"}
                  size={12}
                  color={colors().secondary}
                />
              </View>
            );
          }
          return (
            <View
              testID={itemId(item)}
              disabled={disabled()}
              style={{
                ...row,
                height: 28,
                minWidth: 28,
                paddingHorizontal: 8,
                justifyContent: "center",
                borderRadius: cornerRadius,
                borderWidth: 1,
                borderColor: active() ? colors().blue : colors().line,
                backgroundColor: active() ? colors().blue : colors().bg,
                ...(disabled() ? disabledControl() : {}),
                cursor: disabled() ? "default" : "pointer",
                pointerEvents: "none",
              }}
            >
              <Label
                size={12}
                tabular
                color={active() ? "#ffffff" : colors().secondary}
                style={{ fontWeight: active() ? "600" : "400" }}
              >
                {String(item.page ?? "")}
              </Label>
            </View>
          );
        }}
      >
        <If when={p.currentPageOnly}>
          {() => (
            <View style={{ minWidth: 32, height: 32, justifyContent: "center", alignItems: "center",
              borderWidth: 1, borderRadius: cornerRadius, borderColor: colors().blue }}>
              <Label size={13} tabular color={colors().blue}>{String(safePage())}</Label>
            </View>
          )}
        </If>
        <If when={p.compact}>
          {() => (
            <Label size={12} tabular color={colors().secondary} style={{ paddingHorizontal: 8 }}>
              {safePage() + " / " + safeTotal()}
            </Label>
          )}
        </If>
      </Pagination>
      {p.trailing}
    </View>
  );
}

export function SearchField(p: {
  id?: string;
  containerId?: string;
  label: string;
  value: string;
  change: (value: string) => void;
  placeholder?: string;
  height?: number;
  fontSize?: number;
  iconSize?: number;
  disabled?: boolean;
  clearable?: boolean;
  clearId?: string;
  clearLabel?: string;
  onClear?: () => void;
  cancel?: () => void;
  focused?: boolean;
  onFocusChange?: (focused: boolean) => void;
  trailing?: JSX.Element;
  bind?: (v: any) => void;
  style?: ViewStyle;
}) {
  const selfFocused = signal(false);
  const isFocused = () => Boolean(p.focused || selfFocused());
  const h = () => p.height ?? 32;
  const canClear = () => (p.clearable ?? !p.trailing) && Boolean(p.value) && !p.disabled;
  return (
    <View
      testID={p.containerId}
      style={{
        ...row,
        height: h(),
        paddingLeft: 8,
        paddingRight: canClear() || p.trailing ? 4 : 8,
        gap: 8,
        borderWidth: 1,
        borderRadius: cornerRadius + 3,
        backgroundColor: colors().surface,
        minWidth: 0,
        boxShadow: isFocused() ? colors().focusGlow : colors().chromeShadow,
        transitionProperty: reduceAppMotion() ? "none" : "border-color",
        transitionDuration: reduceAppMotion() ? 0 : 150,
        overflow: "hidden",
        ...p.style,
        borderColor: isFocused() ? colors().blue : (p.style?.borderColor ?? colors().line),
      }}
    >
      <Glyph
        name="search"
        size={p.iconSize ?? 14}
        color={isFocused() ? colors().blue : colors().muted}
      />
      <Field
        id={p.id}
        label={caption(p.label)}
        value={p.value}
        change={p.change}
        placeholder={p.placeholder ? caption(p.placeholder) : undefined}
        disabled={p.disabled}
        cancel={p.cancel}
        bind={p.bind}
        focus={() => {
          selfFocused.set(true);
          p.onFocusChange?.(true);
        }}
        blur={() => {
          selfFocused.set(false);
          p.onFocusChange?.(false);
        }}
        style={{
          flex: 1,
          minWidth: 0,
          height: h() - 2,
          fontSize: p.fontSize,
          paddingHorizontal: 0,
          borderWidth: 0,
          backgroundColor: "transparent",
        }}
      />
      <If when={canClear()}>
        {() => (
          <Button
            id={p.clearId}
            title={caption(p.clearLabel ?? "清空搜索")}
            icon="close"
            size={12}
            hitSlop={4}
            style={{ width: 22, height: 22, paddingHorizontal: 0, flexShrink: 0 }}
            onPress={() => (p.onClear ? p.onClear() : p.change(""))}
          />
        )}
      </If>
      {p.trailing}
    </View>
  );
}

export function EmptyState(p: {
  id?: string;
  titleId?: string;
  icon?: string;
  iconSize?: number;
  iconColor?: string;
  title: string;
  titleColor?: string;
  description?: string;
  compact?: boolean;
  liveRegion?: "polite" | "assertive";
  action?: JSX.Element;
  style?: ViewStyle;
}) {
  const compact = () => Boolean(p.compact);
  return (
    <View
      testID={p.id}
      accessibilityLiveRegion={p.liveRegion}
      style={{
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: compact() ? 16 : 32,
        paddingHorizontal: 20,
        gap: compact() ? 8 : 12,
        ...p.style,
      }}
    >
      <If when={Boolean(p.icon)}>
        {() => (
          <Glyph name={p.icon!} size={p.iconSize ?? 18} color={p.iconColor ?? colors().secondary} />
        )}
      </If>
      <Label
        id={p.titleId}
        size={14}
        color={p.titleColor ?? colors().secondary}
        wrap
        style={{ fontWeight: "500", textAlign: "center" }}
      >
        {caption(p.title)}
      </Label>
      <If when={Boolean(p.description)}>
        {() => (
          <Label size={12} color={colors().muted} wrap style={{ maxWidth: 360, textAlign: "center" }}>
            {caption(p.description!)}
          </Label>
        )}
      </If>
      <If when={Boolean(p.action)}>
        {() => <View style={{ ...row, gap: 8, marginTop: 4 }}>{p.action}</View>}
      </If>
    </View>
  );
}

export function Callout(p: {
  id?: string;
  tone?: SemanticTone;
  icon?: string;
  title?: string;
  message?: string;
  action?: JSX.Element;
  children?: JSX.Element;
  style?: ViewStyle;
}) {
  const t = () => toneTokens(p.tone ?? "info");
  return (
    <View
      testID={p.id}
      accessibilityLiveRegion={p.tone === "danger" || p.tone === "warning" ? "polite" : undefined}
      style={{
        ...row,
        alignItems: "flex-start",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: cornerRadius + 3,
        borderWidth: 1,
        borderColor: t().border,
        backgroundColor: t().bg,
        ...p.style,
      }}
    >
      <If when={p.icon !== ""}>
        {() => (
          <View style={{ paddingTop: 4, flexShrink: 0 }}>
            <Glyph name={p.icon || "info"} size={14} color={t().ink} />
          </View>
        )}
      </If>
      <View style={{ flex: 1, minWidth: 0, gap: p.children ? 6 : 2 }}>
        <If when={Boolean(p.title)}>
          {() => <Label size={12} bold wrap color={t().ink}>{caption(p.title!)}</Label>}
        </If>
        <If when={Boolean(p.message)}>
          {() => <Label size={12} wrap color={colors().secondary}>{caption(p.message!)}</Label>}
        </If>
        {p.children}
      </View>
      <If when={Boolean(p.action)}>
        {() => <View style={{ flexShrink: 0 }}>{p.action}</View>}
      </If>
    </View>
  );
}

export function TextDiff(p: {
  id: string;
  oldValue: string;
  newValue: string;
  language?: string;
  layout?: DiffViewProps["layout"];
  softWrap?: boolean;
  expandAll?: boolean;
  style?: ViewStyle;
}) {
  const dark = () => colorScheme() === "dark";
  const limit = 5000;
  const query = signal("");
  const index = signal(0);
  let diff: DiffViewRef | undefined;
  const matches = computed(() => {
    const hits: DiffDecoration[] = [];
    const term = query();
    if (!term) return hits;
    const pattern = new RegExp(
      term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    for (const side of ["old", "new"] as const) {
      const lines = (side === "old" ? p.oldValue : p.newValue).split(/\r?\n/);
      for (let line = 0; line < lines.length; line++) {
        for (const hit of lines[line].matchAll(pattern)) {
          const column = hit.index!;
          hits.push({
            side,
            range: {
              start: { line, column },
              end: { line, column: column + hit[0].length },
            },
          });
          if (hits.length === limit) return hits;
        }
      }
    }
    return hits;
  });
  effect(() => {
    matches();
    index.set(0);
  });
  const active = () => matches()[index()];
  effect(() => {
    const hit = active();
    if (hit)
      diff?.revealLine(hit.side, hit.range.start.line, {
        vertical: "center",
        animated: false,
      });
  });
  function step(delta: number) {
    const count = matches().length;
    if (count) index.set((index() + delta + count) % count);
  }
  return (
    <View
      style={{
        flex: p.style?.height ? undefined : 1,
        minHeight: 160,
        gap: 4,
        ...p.style,
      }}
    >
      <View style={{ ...row, gap: 4 }}>
        <Field
          id={p.id + "-search"}
          label={caption("搜索版本差异")}
          placeholder={caption("搜索两个版本")}
          value={query()}
          change={query.set}
          submit={() => step(1)}
          cancel={() => query.set("")}
          style={{ flex: 1, minWidth: 0 }}
        />
        <Label color={colors().muted}>
          {active()
            ? (active().side === "old" ? caption("旧版") : caption("新版")) +
              " " +
              (index() + 1) +
              "/" +
              matches().length +
              (matches().length === limit ? "+" : "")
            : query()
              ? caption("无匹配")
              : ""}
        </Label>
        <Button
          id={p.id + "-prev"}
          title={caption("上一个")}
          icon="arrow-up"
          disabled={!active()}
          onPress={() => step(-1)}
        />
        <Button
          id={p.id + "-next"}
          title={caption("下一个")}
          icon="arrow-down"
          disabled={!active()}
          onPress={() => step(1)}
        />
      </View>
      <DiffView
        ref={(node) => {
          diff = node;
        }}
        decorations={
          active()
            ? [{ ...active(), style: { backgroundColor: colors().amberRing } }]
            : []
        }
        testID={p.id}
        oldValue={p.oldValue}
        newValue={p.newValue}
        language={p.language}
        layout={p.layout ?? "unified"}
        softWrap={p.softWrap ?? true}
        expandAll={p.expandAll ?? false}
        lineNumbers
        inline="word"
        indicators="bars"
        fontFamily={codeFontFamily}
        fontSize={points(12)}
        lineHeight={20}
        style={{
          flex: 1,
          minHeight: 0,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
        styles={{
          gutter: {
            backgroundColor: colors().subtle,
            borderRightWidth: 1,
            borderColor: colors().line,
          },
          lineNumber: { color: colors().muted, fontVariant: ["tabular-nums"] },
          lineAdded: {
            backgroundColor: dark()
              ? "rgba(52,211,153,0.14)"
              : "rgba(14,159,118,0.11)",
          },
          lineDeleted: {
            backgroundColor: dark()
              ? "rgba(248,113,113,0.15)"
              : "rgba(220,38,38,0.10)",
          },
          wordAdded: {
            backgroundColor: dark()
              ? "rgba(52,211,153,0.28)"
              : "rgba(14,159,118,0.22)",
          },
          wordDeleted: {
            backgroundColor: dark()
              ? "rgba(248,113,113,0.30)"
              : "rgba(220,38,38,0.22)",
          },
          indicatorAdded: { backgroundColor: colors().green },
          indicatorDeleted: { backgroundColor: colors().red },
        }}
      />
    </View>
  );
}

export function NoticeToast(p: { message: string; onDismiss?: () => void; progress?: number; onUndo?: () => void }) {
  const tone = (): SemanticTone => {
    const m = p.message || "";
    if (/失败|错误|无效|无法|拒绝|取消|超时|冲突|未保存/.test(m)) return "danger";
    if (/保存成功|已保存|已复制|已恢复|已导入|已导出|已创建|已粘贴|已完成|已删除|已移|已切换|已更新|已清空/.test(m))
      return "success";
    return "info";
  };
  const t = () => toneTokens(tone());
  return (
    <If when={Boolean(p.message)}>
      {() => (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 36,
            alignItems: "center",
            pointerEvents: "box-none",
          }}
        >
          <ToastStack
            placement="bottomCenter"
            closeOnEscape={false}
            style={{ width: Math.min(360, Math.max(220, windowSize().width - 32)), minHeight: 42, pointerEvents: "box-none" }}
          >
            <Toast
              transitionStatus="present"
              swipeDirection="down"
              accessibilityLabel={p.message}
              onDismissRequest={p.onDismiss}
              style={{
                ...row,
                width: "100%",
                justifyContent: "center",
                gap: 8,
                paddingHorizontal: 16,
                paddingVertical: 8,
                pointerEvents: "box-none",
                backgroundColor: colors().surface,
                borderWidth: 1,
                borderColor: t().border,
                borderRadius: 15,
                boxShadow: colors().shadow,
                transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
                transitionTimingFunction: pressSpring,
              }}
              startingClass={reduceAppMotion() ? undefined : "opacity-0 translate-y-2 scale-95"}
              endingClass={reduceAppMotion() ? undefined : "opacity-0 translate-y-1 scale-95"}
            >
              <View style={{ pointerEvents: "none", padding: 4, backgroundColor: t().bg, borderRadius: 12 }}>
                <Glyph name={tone() === "success" ? "check" : "info"} color={t().ink} size={13} />
              </View>
              <Label wrap style={{ flexShrink: 1, minWidth: 0, pointerEvents: "none" }}>{p.message}</Label>
              <If when={!!p.progress}>
                {() => (
                  <Button id="undo-request-save" title="撤回保存" icon="settings-back"
                    style={{ width: 28, height: 28, paddingHorizontal: 0 }}
                    onPress={() => p.onUndo?.()} />
                )}
              </If>
              <If when={!!p.progress}>
                {() => (
                  <View style={{ position: "absolute", bottom: 0, left: 14, right: 14, height: 3,
                    borderRadius: 2, overflow: "hidden", backgroundColor: t().bg, pointerEvents: "none" }}>
                    <View testID="save-countdown" style={{ height: 3, width: ((p.progress || 0) * 100 + "%") as `${number}%`,
                      borderRadius: 2, backgroundColor: t().ink }} />
                  </View>
                )}
              </If>
              <If when={!!p.onDismiss && !p.progress}>
                {() => (
                  <Button
                    title={caption("关闭")}
                    icon="close"
                    size={12}
                    style={{ width: 24, height: 24, paddingHorizontal: 0 }}
                    onPress={() => p.onDismiss?.()}
                  />
                )}
              </If>
            </Toast>
          </ToastStack>
        </View>
      )}
    </If>
  );
}
