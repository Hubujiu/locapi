import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { httpMethodColor } from "./http-method-colors";
import { platform, Scroll, View, signal, windowSize } from "nsh";
import { Dialog, Radio, RadioGroup } from "nsh/base";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  colors,
  caption,
  dialogBackdrop,
  dialogSurfaceStyle,
  locale,
  points,
  row,
  textScale,
} from "./controls";
import { confirmDialogOpen } from "./ConfirmDialog";
import { SettingRow, Toggle } from "./components/SettingRow";
import { NetworkSettings } from "./NetworkSettings";
import { VersionSettings } from "./VersionSettings";
import {
  motionPreference,
  OriginSpringSurface,
  reduceAppMotion,
  SpringStage,
  SPRING_SNAPPY,
} from "./Motion";
import {
  preferences as extensionSettings,
  settingsKey,
} from "../../src/shared/workbench-preference-model.js";
import type { Workspace } from "./workspace";

// Bundled for offline viewing in the native app. See LICENSE.
const licenseParagraphs = [
  "Copyright (c) 2026 Local API Workbench contributors",
  "Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:",
  "The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.",
  "THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE."
];
const tabs = [
  ["appearance", "外观", "appearance"],
  ["send", "发送设置", "send"],
  ["proxy", "代理", "proxy"],
  ["certificate", "证书", "certificate"],
  ["after", "发送后设置", "after-send"],
  ["extension", "扩展设置", "extensions"],
  ["version", "版本信息", "info"],
  ["license", "License 管理", "settings-license"],
] as const;
const extensionEntries: [string, { label: string; options?: string[][] }][] =
  Object.entries(extensionSettings);
export function Appearance(p: { w: Workspace; close: () => void }) {
  const w = p.w,
    tab = signal<string>("appearance"),
    sendFeedback = signal<{ message: string; error: boolean } | null>(null);
  let resetNetwork: (() => void) | undefined;
  const pref = (key: string) => w.preferences()[key];
  const save = (key: string, value: string | null) =>
    w.act(() => w.prefer(key, value));
  const redirectLimit = () => Number(pref("new-http-redirect") || pref("redirect-limit") || 5);
  function stepRedirect(delta: number) {
    const next = Math.min(5, Math.max(1, redirectLimit() + delta));
    save(pref("new-http-redirect") ? "new-http-redirect" : "redirect-limit", String(next));
  }
  function toggleRedirect(enabled: boolean) {
    const limit = String(redirectLimit());
    w.act(async () => {
      if (!enabled) await w.prefer("redirect-limit", limit);
      await w.prefer("new-http-redirect", enabled ? limit : null);
    });
  }
  let closeButton: any;

  const compact = () => windowSize().width < 620;
  const timeout = signal(String(pref("new-http-request-timeout-ms") || 10000));
  function commitTimeout() {
    const value = timeout().trim(),
      ms = Number(value);
    if (!/^\d{1,5}$/.test(value) || ms < 100 || ms > 60000) {
      sendFeedback.set({
        message: "请输入 100 至 60000 毫秒的整数",
        error: true,
      });
      return;
    }
    if (String(ms) === String(pref("new-http-request-timeout-ms") || 10000)) return;
    sendFeedback.set(null);
    void w.act(async () => {
      await w.prefer(
        "new-http-request-timeout-ms",
        ms === 10000 ? null : String(ms),
      );
      if (tab() === "send" && timeout().trim() === value) {
        sendFeedback.set({ message: "已应用默认超时", error: false });
      }
    });
  }
  function select(id: string) {
    tab.set(id);
    sendFeedback.set(null);
  }
  function changeDefault(key: string, value: string | boolean) {
    save(settingsKey, JSON.stringify({ ...w.defaults(), [key]: value }));
  }
  function toggleRow(label: string, key: string, on = "on", inverted = false) {
    return (
      <SettingRow minHeight={60} label={label}>
        <Toggle
          label={label}
          checked={inverted ? pref(key) !== on : pref(key) === on}
          change={(checked) => save(key, checked !== inverted ? on : null)}
        />
      </SettingRow>
    );
  }
  const extensionWidths: Record<string, number> = {
    requestBody: 180, folderClick: 154, cookieEncoding: 154,
  };
  const selectStyle = (minWidth = 112) => ({
    minWidth: Math.min(minWidth, windowSize().width - (compact() ? 120 : 280)),
    borderWidth: 1,
    borderColor: colors().edge,
    backgroundColor: colors().bg,
  });
  async function reset() {
    const id = tab();
    if (id === "proxy" || id === "certificate") return resetNetwork?.();
    if (id === "version") return w.prefer("notify-updates", null);
    if (id === "appearance") {
      await w.prefer("workbench-language", null);
      if (w.theme() !== "light") await w.setTheme("light");
      await w.prefer("appearance-font-scale", null);
      await w.prefer(motionPreference, null);
      return;
    }
    let keys: string[];
    if (id === "send") {
      keys = [
        "new-http-request-timeout-ms",
        "new-http-redirect",
        "redirect-limit",
        "send-recognize-mock",
        "send-jsonify",
      ];
      timeout.set("10000");
      sendFeedback.set(null);
    } else if (id === "after")
      keys = [
        "after-send-open-response",
        "after-send-example",
        "after-send-pretty-response",
        "after-send-show-assertions",
      ];
    else if (id === "extension")
      keys = [settingsKey, "desktop-close-mode", "desktop-close-remember"];
    else return;
    for (const key of keys) await w.prefer(key, null);
    if (id === "send" && tab() === id && timeout() === "10000") {
      sendFeedback.set({ message: "已恢复默认发送设置", error: false });
    }
  }
  const selected = () => tabs.find(([id]) => id === tab())!;
  const dialogWidth = () => Math.min(880, windowSize().width - 24);
  const dialogHeight = () => Math.min(600, windowSize().height - 24);
  const dialogLeft = () => Math.max(12, (windowSize().width - 880) / 2);
  const dialogTop = () => Math.max(12, (windowSize().height - 600) / 2);
  const close = () => {
    if (!confirmDialogOpen()) p.close();
  };
  return (
    <Dialog
      testID="appearance-dialog"
      accessibilityLabel={caption("全局应用设置")}
      animation={reduceAppMotion() ? "none" : "fade"}
      closeOnBackdropPress
      closeOnEscape
      onOpen={() => closeButton?.focus()}
      onOpenChange={(e) => {
        if (!e.open && !confirmDialogOpen()) close();
      }}
      backdropStyle={dialogBackdrop()}
      style={{
        position: "absolute",
        left: dialogLeft(),
        top: dialogTop(),
        width: dialogWidth(),
        height: dialogHeight(),
        ...dialogSurfaceStyle(),
      }}
    >
      <OriginSpringSurface
        testID="appearance-frame"
        origin="top right"
        fromScale={0.94}
        offsetY={-8}
        style={{
          flex: 1,
          minHeight: 0,
          flexDirection: compact() ? "column" : "row",
        }}
      >
        <If
          when={compact()}
          else={
            <View
              style={{
                width: 200,
                padding: 16,
                gap: 10,
                backgroundColor: colors().panel,
                borderRightWidth: 1,
                borderColor: colors().line,
              }}
            >
              <Label bold size={18} style={{ marginLeft: 24, marginBottom: 6 }}>
                {caption("设置")}
              </Label>
              <Scroll scrollbar={false} style={{ flex: 1 }}>
                <View style={{ gap: 8 }}>
                  <Each of={tabs} key={(t) => t[0]}>
                    {(t) => (
                      <Button
                        id={"settings-tab-" + t()[0]}
                        label={caption(t()[1])}
                        icon={t()[2]}
                        selected={tab() === t()[0]}
                        style={{
                          minHeight: 36,
                          justifyContent: "flex-start",
                          paddingHorizontal: locale() === "en" || textScale() > 100 ? 10 : 22,
                        }}
                        onPress={() => select(t()[0])}
                      />
                    )}
                  </Each>
                </View>
              </Scroll>
              <Button disabled={tab() === "license"} label={caption("恢复默认设置")} icon="settings-back"
                color={colors().secondary} onPress={() => w.act(reset)} />
            </View>
          }
        >
          {() => (
            <View
              style={{
                ...row,
                gap: 10,
                minHeight: 50,
                paddingLeft: 14,
                paddingRight: 50,
                backgroundColor: colors().panel,
                borderBottomWidth: 1,
                borderColor: colors().line,
              }}
            >
              <Label bold size={15} style={{ flex: 1, minWidth: 0 }}>
                {caption("设置")}
              </Label>
              <Choice
                id="settings-category"
                label={caption("设置分类")}
                value={tab()}
                options={tabs.map(([value, label]) => ({ value, label: caption(label) }))}
                change={select}
                popupAlign="end"
                style={{ ...selectStyle(126), width: 148, maxWidth: "58%" }}
              />
            </View>
          )}
        </If>
        <Scroll
          testID="appearance-content"
          style={{
            flex: 1,
            minHeight: 0,
            paddingHorizontal: compact() ? 14 : 30,
            paddingVertical: 18,
          }}
        >
          <SpringStage
            stageKey={() => tab()}
            distance={10}
            scale={0.99}
            spring={SPRING_SNAPPY}
          >
          <Label bold size={16} style={{ marginBottom: 18 }}>
            {caption(selected()[1])}
          </Label>
          <If when={tab() === "appearance"}>
            {() => (
              <View>
                <View
                  style={{
                    ...row,
                    justifyContent: "space-between",
                    gap: 12,
                    height: 104,
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <Label>{caption("背景")}</Label>
                  <RadioGroup
                    axis="horizontal"
                    accessibilityLabel={caption("背景")}
                    style={{ ...row, gap: 18 }}
                  >
                    <Each of={["light", "dark"] as const}>
                      {(scheme) => (
                        <Radio
                          accessibilityLabel={caption(
                            scheme() === "dark" ? "深色" : "浅色",
                          )}
                          checked={w.theme() === scheme()}
                          onChange={(e) => {
                            if (e.checked) w.act(() => w.setTheme(scheme()));
                          }}
                          style={{
                            width: 60,
                            height: 40,
                            padding: 4,
                            borderRadius: cornerRadius,
                            borderWidth: w.theme() === scheme() ? 2 : 1,
                            borderColor:
                              w.theme() === scheme()
                                ? colors().blue
                                : scheme() === "dark"
                                  ? "#283247"
                                  : "#dce2ee",
                            backgroundColor:
                              scheme() === "dark" ? "#141821" : "#ffffff",
                            cursor: "pointer",
                          }}
                          focusVisibleStyle={{
                            outlineColor: colors().blue,
                            outlineWidth: 2,
                            outlineOffset: 2,
                          }}
                        >
                          <View
                            style={{
                              flex: 1,
                              borderTopWidth: 3,
                              borderLeftWidth: 11,
                              borderColor:
                                scheme() === "dark" ? "#283247" : "#e6ebf4",
                            }}
                          />
                          <If when={w.theme() === scheme()}>
                            {() => (
                              <View
                                style={{
                                  position: "absolute",
                                  bottom: 3,
                                  right: 3,
                                }}
                              >
                                <Glyph
                                  name="status-check"
                                  variant="fill"
                                  size={14}
                                  color={colors().blue}
                                />
                              </View>
                            )}
                          </If>
                        </Radio>
                      )}
                    </Each>
                  </RadioGroup>
                </View>
                <SettingRow minHeight={60} label="字体缩放">
                  <View style={{ ...row, gap: 4 }}>
                    <Button
                      label="−"
                      title={caption("减小字体")}
                      outline
                      disabled={textScale() <= 80}
                      onPress={() =>
                        save("appearance-font-scale", String(textScale() - 10))
                      }
                    />
                    <Label
                      id="native-font-scale"
                      tabular
                      style={{ width: Math.max(48, points(50)), textAlign: "center" }}
                    >
                      {textScale()}%
                    </Label>
                    <Button
                      label="+"
                      title={caption("增大字体")}
                      outline
                      disabled={textScale() >= 120}
                      onPress={() =>
                        save("appearance-font-scale", String(textScale() + 10))
                      }
                    />
                  </View>
                </SettingRow>
                <SettingRow minHeight={60} label="语言">
                  <Choice
                    label={caption("语言")}
                    value={locale()}
                    options={[
                      { value: "zh-CN", label: "简体中文 / CN" },
                      { value: "en", label: "English / EN" },
                    ]}
                    change={(v) => save("workbench-language", v)}
                    style={selectStyle()}
                  />
                </SettingRow>
                <SettingRow minHeight={60} label="动画效果">
                  <Choice
                    id="settings-motion"
                    label="动画效果"
                    value={pref(motionPreference) === "off" ? "off" : "system"}
                    options={[
                      { value: "system", label: "跟随系统" },
                      { value: "off", label: "关闭动画" },
                    ]}
                    change={(value) =>
                      save(motionPreference, value === "off" ? value : null)
                    }
                    style={selectStyle()}
                  />
                </SettingRow>
                <If when={pref(motionPreference) !== "off" && reduceAppMotion()}>
                  <Label wrap size={12} color={colors().muted} style={{ marginTop: 8 }}>
                    {caption(
                      platform.os === "windows"
                        ? "在 Windows 的「设置 → 辅助功能 → 视觉效果」中开启动画效果。"
                        : "系统已减少动态效果。",
                    )}
                  </Label>
                </If>
                <If when={locale() === "en"}>
                  {() => (
                    <Label
                      wrap
                      size={12}
                      color={colors().muted}
                      style={{ marginTop: 8 }}
                    >
                      Some advanced screens and messages are available in
                      Chinese.
                    </Label>
                  )}
                </If>
              </View>
            )}
          </If>
          <If when={tab() === "send"}>
            {() => (
              <View>
                <SettingRow minHeight={60} label="默认请求超时时间">
                  <View style={{ ...row, borderWidth: 1, borderColor: colors().edge,
                    borderRadius: cornerRadius, overflow: "hidden" }}>
                    <Field
                      id="settings-timeout"
                      label={caption("默认请求超时时间")}
                      value={timeout()}
                      change={(value) => {
                        timeout.set(value);
                        sendFeedback.set(null);
                      }}
                      blur={commitTimeout}
                      submit={commitTimeout}
                      style={{
                        width: 72, borderWidth: 0,
                        backgroundColor: sendFeedback()?.error
                          ? colors().redSoft
                          : colors().bg,
                      }}
                    />
                    <View style={{ paddingHorizontal: 11, height: 32, justifyContent: "center",
                      borderLeftWidth: 1, borderColor: colors().edge, backgroundColor: colors().panel }}>
                      <Label color={colors().secondary}>ms</Label>
                    </View>
                  </View>
                </SettingRow>
                <If when={sendFeedback()}>
                  {(feedback) => (
                    <Label
                      wrap
                      size={12}
                      color={feedback().error ? colors().red : colors().secondary}
                      style={{ paddingTop: 4 }}
                    >
                      {caption(feedback().message)}
                    </Label>
                  )}
                </If>
                <SettingRow minHeight={60} label="请求自动重定向">
                  <Toggle
                    label="请求自动重定向"
                    checked={!!pref("new-http-redirect")}
                    change={toggleRedirect}
                  />
                </SettingRow>
                <SettingRow minHeight={60} label="最大自动重定向次数">
                  <View style={{ ...row, borderWidth: 1, borderColor: colors().edge, borderRadius: cornerRadius }}>
                    <Label id="settings-redirect-limit" style={{ width: 62, paddingLeft: 10 }}>{String(redirectLimit())}</Label>
                    <View style={{ borderLeftWidth: 1, borderColor: colors().edge }}>
                      <Each of={[1, -1]}>
                        {(delta) => (
                          <Button title={caption(delta() > 0 ? "增加重定向次数" : "减少重定向次数")}
                            disabled={delta() > 0 ? redirectLimit() >= 5 : redirectLimit() <= 1}
                            style={{ height: 16, minHeight: 16, width: 24, paddingHorizontal: 0, paddingVertical: 0 }}
                            onPress={() => stepRedirect(delta())}>
                            <View style={{ transform: [{ rotate: delta() > 0 ? "180deg" : "0deg" }] }}>
                              <Glyph name="chevron-down" size={10} color={colors().secondary} />
                            </View>
                          </Button>
                        )}
                      </Each>
                    </View>
                  </View>
                </SettingRow>
                {toggleRow(
                  "自动识别请求参数的 Mock 变量",
                  "send-recognize-mock",
                  "off",
                  true,
                )}
                {toggleRow("发送数据 JSON 化", "send-jsonify")}
              </View>
            )}
          </If>
          <If when={tab() === "after"}>
            {() => (
              <View>
                <SettingRow minHeight={60} label="将响应保存为示例">
                  <Choice
                    label={caption("将响应保存为示例")}
                    value={pref("after-send-example") || "off"}
                    options={[
                      ["off", "不保存（默认）"],
                      ["success", "自动保存到成功示例"],
                      ["failure", "自动保存到失败示例"],
                    ].map(([value, label]) => ({
                      value,
                      label: caption(label),
                    }))}
                    style={selectStyle(points(locale() === "en" ? 285 : 155))}
                    change={(v) =>
                      save("after-send-example", v === "off" ? null : v)
                    }
                  />
                </SettingRow>
                {toggleRow("发送后切换到实时响应", "after-send-open-response")}
                {toggleRow(
                  "发送后自动切换至美化面板",
                  "after-send-pretty-response",
                  "off",
                  true,
                )}
                {toggleRow(
                  "默认展示断言与校验结果",
                  "after-send-show-assertions",
                )}
              </View>
            )}
          </If>
          <If when={tab() === "extension"}>
            {() => (
              <View>
                <Each of={extensionEntries} key={([id]) => id}>
                  {(entry) => (
                    <SettingRow minHeight={60} label={entry()[1].label}>
                      <If
                        when={entry()[1].options}
                        else={
                          <Toggle
                            label={entry()[1].label}
                            checked={w.defaults()[entry()[0]] === true}
                            change={(on) => changeDefault(entry()[0], on)}
                          />
                        }
                      >
                        {() => (
                          <Choice
                            label={caption(entry()[1].label)}
                            value={String(w.defaults()[entry()[0]])}
                            options={entry()[1].options!.map(
                              ([value, label]) => ({
                                value,
                                label: caption(label),
                              }),
                            )}
                            change={(v) => changeDefault(entry()[0], v)}
                            valueColor={
                              entry()[0] === "requestMethod"
                                ? httpMethodColor
                                : undefined
                            }
                            style={selectStyle(points(extensionWidths[entry()[0]] || 90))}
                          />
                        )}
                      </If>
                    </SettingRow>
                  )}
                </Each>
                <SettingRow minHeight={60} label="客户端点击关闭按钮后">
                  <Choice
                    label={caption("客户端点击关闭按钮后")}
                    value={pref("desktop-close-mode") || "tray"}
                    options={[
                      { value: "tray", label: caption("最小化到托盘") },
                      { value: "quit", label: caption("退出") },
                    ]}
                    change={(v) => save("desktop-close-mode", v)}
                    style={selectStyle()}
                  />
                </SettingRow>
              </View>
            )}
          </If>
          <If when={["proxy", "certificate"].includes(tab())}>
            {() => <NetworkSettings w={w} page={tab()} height={dialogHeight() - (compact() ? 146 : 92)} bindReset={(reset) => { resetNetwork = reset; }} />}
          </If>
          <If when={tab() === "license"}>
            {() => (
              <View style={{ gap: 14 }}>
                <Label bold>MIT License</Label>
                <Each of={licenseParagraphs}>
                  {(paragraph) => <Label wrap color={colors().secondary}>{paragraph()}</Label>}
                </Each>
              </View>
            )}
          </If>
          <If when={tab() === "version"}>
            {() => <VersionSettings w={w} height={dialogHeight() - (compact() ? 158 : 96)} />}
          </If>
          <If when={compact()}>
            {() => (
              <Button disabled={tab() === "license"} label={caption("恢复默认设置")} icon="settings-back"
                style={{ alignSelf: "flex-start", marginTop: 14 }}
                onPress={() => w.act(reset)} />
            )}
          </If>
          </SpringStage>
        </Scroll>
        <Button
          id="appearance-close"
          title={caption("关闭外观设置")}
          icon="close"
          size={14}
          bind={(v) => {
            closeButton = v;
          }}
          style={{ position: "absolute", top: 13, right: 12, width: 30 }}
          onPress={close}
        />
      </OriginSpringSurface>
    </Dialog>
  );
}
