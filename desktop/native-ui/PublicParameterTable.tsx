import { View, signal, type JSX } from "nsh";
import { Collapsible } from "nsh/base";
import { reduceAppMotion } from "./Motion";
import { Button, caption, colors, row } from "./controls";
import type { Workspace } from "./workspace";

export function PublicParameterTable(p: {
  w: Workspace;
  label: string;
  children: JSX.Element;
  embedded?: boolean;
  system?: boolean;
}) {
  const visible = signal(!p.embedded && !p.system);
  const hovered = signal(false);
  const settingsFocused = signal(false);
  const showSettings = () => hovered() || settingsFocused();
  const title = () => p.system ? caption("系统（Header）") : caption("公共参数") + "（" + caption(p.label) + "）";
  return (
    <View testID="public-parameter-panel" style={{ gap: 6, minWidth: 0 }}
      onMouseEnter={() => hovered.set(true)} onMouseLeave={() => hovered.set(false)}>
      <View style={{ ...row, gap: 4, justifyContent: "space-between" }}>
        <Button
          id={p.system ? "global-system-headers" : "request-public-toggle"}
          label={title()}
          icon={visible() ? "preview" : "hide"}
          size={12}
          color={visible() ? colors().secondary : colors().muted}
          tooltip={caption(visible() ? "隐藏公共参数" : "显示公共参数")}
          expanded={visible()}
          onPress={() => visible.set(!visible())}
          style={{ height: 28, paddingHorizontal: 7 }}
        />
        <If when={!p.embedded && !p.system}>{() => <Button
          id="request-public-settings"
          icon="nav-settings"
          size={13}
          title={caption("管理公共参数")}
          revealOnKeyboardFocus
          onFocusChange={settingsFocused.set}
          style={{ height: 26, width: 30, paddingHorizontal: 0,
            opacity: showSettings() ? 1 : 0.48 }}
          onPress={() => {
            p.w.settingsSection.set("parameters");
            p.w.pane.set("settings");
          }}
        />}</If>
      </View>
      <Collapsible
        open={visible()}
        reveal={!reduceAppMotion()}
        content={p.children}
      />
    </View>
  );
}
