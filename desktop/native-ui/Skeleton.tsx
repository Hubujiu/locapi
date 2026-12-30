import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Animated,
  Easing,
  View,
  cleanup,
  colorScheme,
  createAnimatedValue,
  effect,
  type ViewStyle,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { Label, caption, colors, row } from "./controls";

function useShimmer(delay = 0) {
  const phase = createAnimatedValue(0.46);
  effect(() => {
    if (reduceAppMotion()) {
      phase.set(0.46);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {
          toValue: 0.94,
          duration: 620,
          easing: Easing.inOut(Easing.sin),
        }),
        Animated.timing(phase, {
          toValue: 0.42,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
        }),
      ]),
    );
    if (delay) {
      const start = setTimeout(() => { void loop.start(); }, delay);
      cleanup(() => {
        clearTimeout(start);
        loop.stop();
      });
    } else {
      void loop.start();
      cleanup(() => loop.stop());
    }
  });
  return phase;
}

function boneColor() {
  return colorScheme() === "dark" ? "#263147" : "#e3e9f5";
}

function boneHighlight() {
  return colorScheme() === "dark" ? "#31405d" : "#eef2fa";
}

export function SkeletonBar(p: {
  width: number | `${number}%`;
  height?: number;
  style?: ViewStyle;
  phase?: ReturnType<typeof useShimmer>;
}) {
  const pulse = p.phase ?? useShimmer();
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: p.width,
        height: p.height || 12,
        borderRadius: cornerRadius,
        backgroundColor: boneColor(),
        opacity: pulse,
        overflow: "hidden",
        ...p.style,
      }}
    />
  );
}

export function SkeletonStatusPill(p: { label: string; id?: string }) {
  const pulse = useShimmer();
  return (
    <View style={{ ...row, gap: 8, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: colors().tableHover }}>
      <View
        accessibilityElementsHidden
        style={{
          width: 7,
          height: 7,
          borderRadius: cornerRadius,
          backgroundColor: colors().blue,
          opacity: pulse,
        }}
      />
      <Label id={p.id} size={12} color={colors().link} wrap>
        {caption(p.label)}
      </Label>
    </View>
  );
}

export function RecentListSkeleton(p: { label?: string; rows?: number }) {
  const count = p.rows ?? 5;
  const widths = [
    ["42%", "64%"],
    ["54%", "50%"],
    ["38%", "70%"],
    ["58%", "56%"],
    ["46%", "60%"],
  ] as const;
  return (
    <View
      accessibilityLabel={caption(p.label || "正在读取…")}
      style={{ gap: 12 }}
    >
      <View
        accessibilityElementsHidden
        style={{
          height: 36,
          borderRadius: cornerRadius,
          backgroundColor: colors().panel,
          justifyContent: "center",
          paddingHorizontal: 14,
        }}
      >
        <SkeletonBar width={88} height={13} />
      </View>
      <Each of={Array.from({ length: count }, (_, i) => i)}>
        {(idx) => (
          <View
            accessibilityElementsHidden
            style={{
              ...row,
              minHeight: 60,
              paddingHorizontal: 16,
              paddingVertical: 10,
              gap: 12,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <SkeletonBar width={34} height={34} />
            <View style={{ flex: 1, gap: 7, minWidth: 0 }}>
              <SkeletonBar
                width={widths[idx() % widths.length][0]}
                height={13}
              />
              <SkeletonBar
                width={widths[idx() % widths.length][1]}
                height={10}
              />
            </View>
            <SkeletonBar width={52} height={20} />
            <SkeletonBar width={28} height={28} />
            <SkeletonBar width={76} height={11} />
          </View>
        )}
      </Each>
    </View>
  );
}

export function PreviewDetailSkeleton(p: { label?: string }) {
  return (
    <View
      accessibilityLabel={caption(p.label || "正在读取预览…")}
      style={{ gap: 16 }}
    >
      <View accessibilityElementsHidden style={{ gap: 10 }}>
        <View style={{ ...row, gap: 10 }}>
          <SkeletonBar width="52%" height={24} />
          <SkeletonBar width={58} height={22} />
        </View>
        <View style={{ ...row, gap: 8 }}>
          <SkeletonBar width={46} height={20} />
          <SkeletonBar width="68%" height={14} />
        </View>
        <SkeletonBar width="42%" height={11} />
      </View>
      <View accessibilityElementsHidden style={{ gap: 8 }}>
        <View style={{ ...row, gap: 8 }}>
          <SkeletonBar width={18} height={18} />
          <SkeletonBar width={84} height={14} />
        </View>
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            overflow: "hidden",
          }}
        >
          <Each of={[0, 1, 2]}>
            {(i) => (
              <View
                style={{
                  ...row,
                  gap: 12,
                  padding: 10,
                  borderBottomWidth: i() < 2 ? 1 : 0,
                  borderColor: colors().line,
                }}
              >
                <SkeletonBar width="32%" height={12} />
                <SkeletonBar
                  width={i() % 2 === 0 ? "50%" : "40%"}
                  height={12}
                />
              </View>
            )}
          </Each>
        </View>
      </View>
      <View accessibilityElementsHidden style={{ gap: 8 }}>
        <View style={{ ...row, gap: 8 }}>
          <SkeletonBar width={18} height={18} />
          <SkeletonBar width={92} height={14} />
        </View>
        <View
          style={{
            padding: 12,
            borderRadius: cornerRadius,
            backgroundColor: colors().panel,
            gap: 9,
          }}
        >
          <SkeletonBar width="72%" height={11} />
          <SkeletonBar
            width="54%"
            height={11}
            style={{ marginLeft: 16 }}
          />
          <SkeletonBar
            width="84%"
            height={11}
            style={{ marginLeft: 28 }}
          />
          <SkeletonBar
            width="60%"
            height={11}
            style={{ marginLeft: 16 }}
          />
          <SkeletonBar width="44%" height={11} />
        </View>
      </View>
    </View>
  );
}

export function TableRowsSkeleton(p: {
  label: string;
  rows?: number;
  cols?: number;
}) {
  const count = p.rows ?? 4;
  const cols = p.cols ?? 4;
  const colWidths = ["66%", "52%", "48%", "70%"] as const;
  return (
    <View
      accessibilityLabel={caption(p.label)}
      style={{ width: "100%", gap: 10, paddingVertical: 4 }}
    >
      <Each of={Array.from({ length: count }, (_, i) => i)}>
        {(r) => (
          <View
            accessibilityElementsHidden
            style={{
              ...row,
              gap: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Each of={Array.from({ length: cols }, (_, c) => c)}>
              {(c) => (
                <View style={{ flex: 1, minWidth: 0 }}>
                  <SkeletonBar
                    width={colWidths[(r() + c()) % colWidths.length]}
                    height={12}
                  />
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}

export function CodeBlockSkeleton(p: { label?: string }) {
  return (
    <View
      accessibilityLabel={caption(p.label || "正在生成…")}
      style={{ gap: 10, padding: 6 }}
    >
      <View
        accessibilityElementsHidden
        style={{
          padding: 10,
          borderRadius: cornerRadius,
          backgroundColor: colors().panel,
          gap: 8,
        }}
      >
        <SkeletonBar width="78%" height={11} />
        <SkeletonBar
          width="60%"
          height={11}
          style={{ marginLeft: 16 }}
        />
        <SkeletonBar
          width="84%"
          height={11}
          style={{ marginLeft: 16 }}
        />
        <SkeletonBar
          width="46%"
          height={11}
          style={{ marginLeft: 16 }}
        />
      </View>
    </View>
  );
}

export function InlineSkeleton(p: {
  width?: number | `${number}%`;
  height?: number;
  label?: string;
  id?: string;
}) {
  return (
    <View
      testID={p.id}
      accessibilityLabel={p.label ? caption(p.label) : undefined}
      style={{ ...row, gap: 8, alignItems: "center", minHeight: 22 }}
    >
      <SkeletonBar width={p.width || 190} height={p.height || 13} />
    </View>
  );
}

export function WorkbenchShellSkeleton() {
  // Most projects finish before the first visible frame. Share one delayed
  // pulse across the placeholder bars when a slow project is still opening.
  const phase = useShimmer(350);
  return (
    <View
      testID="workbench-loading-skeleton"
      accessibilityLabel={caption("正在准备本地工作台…")}
      style={{ flex: 1, padding: 20, gap: 18 }}
    >
      <View accessibilityElementsHidden style={{ ...row, gap: 10 }}>
        <SkeletonBar phase={phase} width={86} height={32} />
        <SkeletonBar phase={phase} width="58%" height={32} />
        <SkeletonBar phase={phase} width={76} height={32} />
      </View>
      <View
        accessibilityElementsHidden
        style={{
          ...row,
          gap: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderColor: colors().line,
        }}
      >
        <SkeletonBar phase={phase} width={60} height={14} />
        <SkeletonBar phase={phase} width={54} height={14} />
        <SkeletonBar phase={phase} width={68} height={14} />
        <SkeletonBar phase={phase} width={50} height={14} />
      </View>
      <View
        accessibilityElementsHidden
        style={{
          flex: 1,
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: colors().line,
          backgroundColor: boneHighlight(),
          padding: 16,
          gap: 12,
          opacity: 0.72,
        }}
      >
        <SkeletonBar phase={phase} width="64%" height={14} />
        <SkeletonBar phase={phase} width="82%" height={12} />
        <SkeletonBar phase={phase} width="48%" height={12} />
        <SkeletonBar phase={phase} width="74%" height={12} />
      </View>
    </View>
  );
}
