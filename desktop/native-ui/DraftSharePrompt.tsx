import { View, windowSize } from "nsh";
import { Button, DropdownPopover, Label, caption, colors, row } from "./controls";

// Anchored to the same toolbar button in both the full and compact layouts.
export function DraftSharePrompt(p: {
  open: boolean;
  close: () => void;
  save: () => void;
  exportDocument?: () => void;
}) {
  return (
    <DropdownPopover
      open={p.open}
      align="end"
      exitMotion={false}
      onOpenChange={(event) => { if (!event.open) p.close(); }}
      style={{ position: "absolute", right: 0, bottom: 0, width: 1, height: 1 }}
      trigger={<View accessibilityElementsHidden style={{ height: 1, pointerEvents: "none" }} />}
      popupStyle={{ width: Math.min(290, windowSize().width - 24), padding: 14 }}
    >
      <View style={{ gap: 9 }}>
        <Label bold>{caption("保存请求以分享")}</Label>
        <Label wrap color={colors().secondary}>{caption("请先保存当前内容，再设置分享范围。")}</Label>
        <View style={{ ...row, gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <If when={!!p.exportDocument}>
            {() => (
              <Button label={caption("离线导出")} onPress={() => { p.close(); p.exportDocument?.(); }} />
            )}
          </If>
          <Button
            id="save-before-share"
            label={caption("保存并分享")}
            primary
            onPress={() => { p.close(); p.save(); }}
          />
        </View>
      </View>
    </DropdownPopover>
  );
}
