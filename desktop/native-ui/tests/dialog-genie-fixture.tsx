import { View, mount, signal } from "nsh";
import { localImportFileModes } from "../../../src/shared/local-import-modes.js";
import { Button, Label, configureGlobalChrome } from "../controls";
import {
  DialogGenieWarmup,
  dialogGenieActive,
  dialogGenieReady,
  peekRecentGenieTrigger,
  recordGenieTrigger,
} from "../DialogGenie";
import { ImportSources } from "../ImportSources";
import { ShareWindow } from "../ShareWindow";

mount(() => {
  configureGlobalChrome();
  const open = signal(false);
  const captured = signal("none");

  const openFromTrigger = () => {
    const pt = peekRecentGenieTrigger();
    captured.set(pt ? `${Math.round(pt.x)},${Math.round(pt.y)}` : "none");
    open.set(true);
  };

  return (
    <View
      onTouchStartCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
      onTouchEndCapture={(e) => recordGenieTrigger(e.pageX, e.pageY)}
      onMouseUp={(e) => recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)}
      onContextMenu={(e) =>
        recordGenieTrigger(e.pagePosition.x, e.pagePosition.y)
      }
      style={{
        flex: 1,
        padding: 20,
        gap: 14,
        backgroundColor: "#f8fafc",
      }}
    >
      <DialogGenieWarmup />
      <Label id="clamped-swagger" size={13} style={{ lineHeight: 14 }}>
        Swagger
      </Label>
      <ImportSources
        items={localImportFileModes.slice(0, 2)}
        mode={localImportFileModes[0].value}
        choose={() => {}}
        busy={false}
        settings
      />
      <Label id="genie-ready" size={12}>
        {() => `ready:${dialogGenieReady() ? "yes" : "no"}`}
      </Label>
      <Label id="genie-active" size={12}>
        {() => `active:${dialogGenieActive() ? "yes" : "no"}`}
      </Label>
      <Label id="genie-captured" size={12}>
        {() => `trigger:${captured()}`}
      </Label>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Button
          id="open-share-dialog"
          label="未命名接口"
          onPress={openFromTrigger}
        />
        <Button
          id="open-share-right"
          primary
          label="+ 新建分享"
          onPress={openFromTrigger}
        />
      </View>
      <If when={open()}>
        {() => (
          <ShareWindow
            title="分享接口"
            height={420}
            width={680}
            close={() => open.set(false)}
          >
            <Label id="share-dialog-body" size={13}>
              已选择 1 项 · 未命名接口
            </Label>
            <Button
              id="close-share-dialog"
              outline
              onPress={() => open.set(false)}
            >
              关闭弹窗
            </Button>
          </ShareWindow>
        )}
      </If>
    </View>
  );
});
