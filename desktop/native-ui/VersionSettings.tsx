import { Image, openUrl, View } from "nsh";
import { Button, Check, Label, caption, colors } from "./controls";
import locapi from "./icon.png";
import type { Workspace } from "./workspace";

export function VersionSettings(p: { w: Workspace; height: number }) {
  const w = p.w;
  const status = () => {
    switch (w.updateStatus()) {
      case "new": return caption("发现新版本") + " " + w.latestVersion();
      case "current": return caption("已是最新版本");
      case "unavailable": return caption("未找到公开发布的版本");
      case "error": return caption("无法检查更新，请稍后重试");
      default: return "";
    }
  };
  return (
    <View testID="version-settings" style={{
      minHeight: p.height, justifyContent: "center", alignItems: "center", gap: 14,
    }}>
      <Image src={locapi} style={{ width: 72, height: 72 }} />
      <Label bold size={16}>{caption("Locapi 单机版")}</Label>
      <Label color={colors().secondary}>{caption("当前版本") + "  " + (w.version() || "—")}</Label>
      <Button id="check-updates" style={{ minWidth: 88, height: 32 }} primary disabled={w.updateStatus() === "checking"}
        label={caption(w.updateStatus() === "checking" ? "正在检查更新" : "检查更新")}
        onPress={() => void w.checkUpdates()} />
      <Check id="notify-updates" label={caption("每次更新通知我")} layout="row"
        checked={w.preferences()["notify-updates"] === "on"}
        onChange={(on) => w.act(() => w.prefer("notify-updates", on ? "on" : null))}>
        <Label>{caption("每次更新通知我")}</Label>
      </Check>
      <If when={!!status()}>
        {() => <Label wrap color={colors().secondary}>{status()}</Label>}
      </If>
      <If when={w.updateStatus() === "new"}>
        {() => <Button outline label={caption("查看新版本")} onPress={() => w.act(async () => {
          const url = "https://github.com/Hubujiu/local-api-workbench/releases/tag/v" + w.latestVersion();
          if (!(await openUrl(url)).opened) throw Error(caption("未能打开链接"));
        })} />}
      </If>
    </View>
  );
}
