import { View, signal, windowSize } from "nsh";
import { ColorArea, ColorField, ColorPicker, ColorSlider, ColorSwatch, type ColorFormat } from "nsh/base";
import { isInterfaceStatusColor } from "../../src/shared/interface-status-model.js";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Button, Choice, DropdownArrow, DropdownPopover, Label, StatusDot, caption, colors, row } from "./controls";

const swatches = ["#3858df", "#199779", "#ba7522", "#c24c62", "#7354cc", "#e87b28", "#147e91", "#6b7280"];
const formats = [
  { value: "hex", label: "HEX" },
  { value: "hsb", label: "HSB" },
  { value: "rgb", label: "RGB" },
];
const thumbFocus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

export function StatusColorPicker(p: { onOpen?: (value:boolean)=>void; value: string; disabled: boolean; change: (value: string) => void }) {
  const open = signal(false);
  function setOpen(value:boolean){ open.set(value);p.onOpen?.(value); }
  const format = signal<ColorFormat>("hex");
  let trigger: any;
  const valid = () => isInterfaceStatusColor(p.value.trim());
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger?.focus());
  };
  const outline = () => ({ borderWidth: 1, borderColor: colors().edge, borderRadius: cornerRadius });
  const fieldStyle = () => ({ color: colors().text, height: 30, paddingHorizontal: 6 });
  const thumb = {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#ffffff",
    boxShadow: "0 0 0 1px #111827",
  };
  const track = { height: 9, borderRadius: 5 };
  const slider = { height: 20, paddingHorizontal: 7, justifyContent: "center" as const };
  return (
    <DropdownPopover
      align="start"
      open={open()}
      onCancel={close}
      onOpenChange={({ open: next }) => setOpen(next)}
      popupStyle={{ width: Math.min(302, Math.max(240, windowSize().width - 24)), padding: 12 }}
      trigger={<Button id="interface-status-palette" title={caption("选择状态颜色")} outline
        expanded={open()} keys={["ArrowDown", "ArrowUp"]} onKey={() => setOpen(true)}
        bind={(control) => (trigger = control)} disabled={p.disabled}>
        <StatusDot color={valid() ? p.value.trim() : colors().muted} size={12} />
        <DropdownArrow open={open()} size={12} />
      </Button>}
    >
      <ColorPicker testID="interface-status-color-picker" value={valid() ? p.value.trim() : "#e87b28"}
        onChange={({ formatted }) => {
          const hex = formatted.toLowerCase();
          if (isInterfaceStatusColor(hex)) p.change(hex.length === 9 && hex.endsWith("ff") ? hex.slice(0, 7) : hex);
        }}
        style={{ gap: 8 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <Label bold>{caption("状态颜色")}</Label>
          <ColorSwatch accessibilityLabel={caption("当前颜色")} checkerboardColor={colors().edge}
            style={{ ...outline(), borderColor: colors().muted, width: 30, height: 18 }} />
        </View>
        <ColorArea testID="interface-status-color-area" accessibilityLabel={caption("饱和度与明度")}
          style={{ height: 91 }} panelStyle={{ borderRadius: cornerRadius }}
          thumbClass={thumbFocus} thumbStyle={thumb} fillThumb />
        <View style={{ gap: 1 }}>
          <Label size={11} color={colors().secondary}>{caption("色相")}</Label>
          <ColorSlider testID="interface-status-color-hue" accessibilityLabel={caption("色相")}
            style={slider} trackStyle={track} thumbClass={thumbFocus} thumbStyle={thumb} fillThumb />
        </View>
        <View style={{ gap: 1 }}>
          <View style={{ ...row, justifyContent: "space-between" }}>
            <Label size={11} color={colors().secondary}>{caption("不透明度")}</Label>
            <View style={{ ...row, ...outline(), width: 52, height: 26, paddingRight: 6 }}>
              <ColorField testID="interface-status-alpha-value" accessibilityLabel={caption("不透明度")} channel="alpha"
                style={{ ...fieldStyle(), height: 24, flex: 1, minWidth: 0, paddingRight: 0 }} />
              <Label size={11} tabular color={colors().secondary}>%</Label>
            </View>
          </View>
          <ColorSlider testID="interface-status-color-alpha" channel="alpha" accessibilityLabel={caption("不透明度")}
            style={slider} trackStyle={track} thumbClass={thumbFocus} thumbStyle={thumb}
            checkerboardColor={colors().edge} fillThumb />
        </View>
        <View style={{ ...row, gap: 5 }}>
          <Choice id="interface-status-color-format" label={caption("颜色格式")} value={format()}
            change={(value) => format.set(value as ColorFormat)} options={formats}
            style={{ ...outline(), width: 92, paddingHorizontal: 6, gap: 4 }} />
          <ColorField testID="interface-status-formatted-color" accessibilityLabel={caption("颜色值")} format={format()}
            style={{ ...outline(), ...fieldStyle(), flex: 1, minWidth: 0 }} />
        </View>
        <View style={{ ...row, justifyContent: "space-between", gap: 5 }}>
          <Each of={swatches} key={(value) => value}>
            {(hex) => <ColorSwatch testID={"interface-status-swatch-" + hex().slice(1)}
              color={hex()} accessibilityLabel={hex()} onPress={() => {
                p.change(hex());
                close();
              }}
              style={{ ...outline(), width: 23, height: 22 }}
              selectedStyle={{ borderColor: colors().text, borderWidth: 2 }} />}
          </Each>
        </View>
      </ColorPicker>
    </DropdownPopover>
  );
}
