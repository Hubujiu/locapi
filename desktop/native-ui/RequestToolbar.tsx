import { effect, signal, View, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  interfaceStatuses,
  interfaceStatusQualifier,
  resolveInterfaceStatus,
} from "../../src/shared/interface-status-model.js";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Button,
  Choice,
  DropdownArrow,
  DropdownItem,
  DropdownMenu,
  Field,
  Glyph,
  Label,
  StatusDot,
  caption,
  colors,
  row,
} from "./controls";
import { SegmentedTabs, segmentedTabsWidth } from "./SegmentedTabs";
import { MenuDivider } from "./primitives";
import type { Workspace } from "./workspace";

const modes = ["设计", "调试", "接口用例", "一键压测", "Mock"].map((label) => ({
  key: label,
  label,
}));
export const requestModeWidth = () => segmentedTabsWidth(modes);

export const InterfaceStatusDot = StatusDot;

function RequestStatus(p: { w: Workspace; manage: (opener: any) => void }) {
  const statuses = (): {
    id: string;
    name: string;
    color: string;
    isDefault?: boolean;
  }[] => interfaceStatuses(p.w.project()?.settings);
  const selected = () =>
    resolveInterfaceStatus(statuses(), p.w.current()?.statusId);
  const name = () => caption(selected()?.name || "未设置状态");
  const open = signal(false);
  const items = new Map<string, any>();
  let trigger: any;
  effect(() => {
    if (!open()) return;
    const id = selected()?.id || "";
    requestAnimationFrame(() => {
      if (open()) (items.get(id) || items.get(""))?.focus();
    });
  });
  return (
    <DropdownMenu
      align="start"
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      popupStyle={{
        width: statuses().some((status) => interfaceStatusQualifier(statuses(), status)) ? 220 : 170,
        maxHeight: Math.min(350, windowSize().height * 0.65),
      }}
      trigger={
        <View
          testID="request-status"
          role="button"
          focusable
          ref={(v) => (trigger = v)}
          accessibilityLabel={caption("接口状态")}
          accessibilityDescription={name()}
          accessibilityState={{ expanded: open(), hasPopup: true }}
          captureKeys={["ArrowDown", "ArrowUp"]}
          onKeyDown={() => open.set(true)}
          style={{
            ...row,
            gap: 5,
            height: 30,
            paddingHorizontal: 7,
            maxWidth: 126,
            borderRadius: cornerRadius,
            flexShrink: 0,
            backgroundColor: open() ? colors().soft : "transparent",
            cursor: "pointer",
            transitionProperty: reduceAppMotion() ? "none" : "background-color",
            transitionDuration: reduceAppMotion() ? 0 : 120,
          }}
          hoverStyle={{
            backgroundColor: open() ? colors().soft : colors().hover,
          }}
          focusVisibleStyle={{
            outlineWidth: 2,
            outlineColor: colors().blue,
            borderRadius: cornerRadius,
          }}
        >
          <InterfaceStatusDot color={selected()?.color} />
          <Label color={colors().secondary} style={{ flexShrink: 1 }}>
            {name()}
          </Label>
          <DropdownArrow open={open()} size={10} />
        </View>
      }
    >
      <Each of={statuses()} key={(status) => status.id}>
        {(status) => {
          const qualifier = () => interfaceStatusQualifier(statuses(), status());
          return (
          <DropdownItem
            ref={(v) => {
              if (v) items.set(status().id, v);
              else items.delete(status().id);
            }}
            testID={"request-status-" + status().id}
            accessibilityLabel={caption(status().name) + (qualifier() ? " · " + qualifier() : "")}
            role="menuitemradio"
            checked={selected()?.id === status().id}
            indicatorStyle={{ display: "none" }}
            onSelect={() => {
              p.w.edit({ statusId: status().id });
              requestAnimationFrame(() => trigger?.focus());
            }}
            style={{ ...row, height: 30, gap: 8, paddingHorizontal: 8 }}
          >
            <InterfaceStatusDot color={status().color} />
            <Label style={{ flex: 1, minWidth: 0 }}>
              {caption(status().name)}
            </Label>
            <If when={qualifier()}>
              {(text) => <Label color={colors().secondary} size={11}>{text()}</Label>}
            </If>
            <If when={selected()?.id === status().id}>
              {() => <Glyph name="check" size={12} color={colors().blue} />}
            </If>
          </DropdownItem>
          );
        }}
      </Each>
      <MenuDivider />
      <DropdownItem
        ref={(v) => items.set("", v)}
        testID="request-status-manage"
        accessibilityLabel={caption("接口状态管理")}
        onSelect={() => p.manage(trigger)}
        style={{ ...row, height: 32, gap: 7, paddingHorizontal: 8 }}
      >
        <Glyph name="batch-status" size={14} />
        <Label>{caption("接口状态管理")}</Label>
      </DropdownItem>
    </DropdownMenu>
  );
}

export type RequestPanel = "statuses" | "description" | "versions" | "code";

export function RequestToolbar(p: {
  w: Workspace;
  compact: boolean;
  inline: boolean;
  open: (panel: RequestPanel, ref?: any) => void;
  share: () => void;
}) {
  const w = p.w;
  const nameFocused = signal(false);
  const refs: Partial<Record<RequestPanel, any>> = {};
  let overflow: any;
  const status = () => <RequestStatus w={w} manage={(ref) => p.open("statuses", ref)} />;
  const requestName = () => <View
        style={{
          flex: !p.compact || p.inline ? 1 : undefined,
          minWidth: p.compact ? 0 : 94,
          borderBottomWidth: 1,
          borderBottomColor: nameFocused() ? colors().text : colors().edge,
        }}
      >
        <Field
          id="request-name"
          label={caption("接口名称")}
          value={w.current()?.name || ""}
          change={(name) => w.edit({ name })}
          focus={() => nameFocused.set(true)}
          blur={() => nameFocused.set(false)}
          style={{
            height: 27,
            paddingHorizontal: 2,
            borderWidth: 0,
            backgroundColor: "transparent",
          }}
        />
      </View>
  const actions = () => [
    { id: "request-description", label: "接口说明", icon: "request-desc", run: () => p.open("description", overflow) },
    { id: "request-share", label: "分享接口", icon: "share", run: p.share },
    { id: "request-versions", label: "版本管理", icon: "version-history", run: () => p.open("versions", overflow) },
    { id: "curl-preview", label: "生成代码", icon: "generate-code", run: () => p.open("code", overflow) },
    { id: "duplicate", label: "克隆接口", icon: "copy-request", disabled: !!w.project()?.settings?.nativeInheritance, run: () => w.act(() => w.clone(w.selected(), true)) },
    { id: "delete", label: "删除接口", icon: "delete", run: () => w.act(() => w.recycle(w.selected())) },
  ];
  return (
    <If when={p.compact} else={<>
      <SegmentedTabs items={modes} selected={w.mode()} onSelect={w.mode.set}
        label="接口工作模式" highlightId="request-mode-highlight" />
      {status()}
      {requestName()}
      <Button
        id="request-description"
        title={caption("接口说明")}
        icon="request-desc"
        bind={(v) => (refs.description = v)}
        onPress={() => p.open("description", refs.description)}
      />
      <Button
        title={caption("分享接口")}
        label={windowSize().width >= 1090 ? caption("分享") : undefined}
        icon="share"
        onPress={p.share}
      />
      <Button
        id="request-versions"
        title={caption("版本管理")}
        icon="version-history"
        bind={(v) => (refs.versions = v)}
        onPress={() => p.open("versions", refs.versions)}
      />
      <Button
        id="curl-preview"
        title={caption("生成代码")}
        icon="generate-code"
        bind={(v) => (refs.code = v)}
        onPress={() => p.open("code", refs.code)}
      />
      <Button
        id="duplicate"
        title={caption("克隆接口")}
        icon="copy-request"
        disabled={!!w.project()?.settings?.nativeInheritance}
        description={
          w.project()?.settings?.nativeInheritance
            ? caption("原生继承项目需通过支持继承关系的导入或目录粘贴添加接口")
            : undefined
        }
        onPress={() => w.act(() => w.clone(w.selected(), true))}
      />
      <Button
        id="delete"
        title={caption("删除接口")}
        icon="delete"
        onPress={() => w.act(() => w.recycle(w.selected()))}
      />
    </>}>
      {() => (
        <View testID="compact-request-toolbar" style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <View style={{ ...row, gap: p.inline ? 8 : 5 }}>
            <If when={p.inline}>{requestName}</If>
            {status()}
            <If when={!p.inline}>{() => <View style={{ flex: 1, minWidth: 0 }} />}</If>
            <Choice id="compact-request-mode" label={caption("接口工作模式")}
              value={w.mode()} change={(mode) => w.mode.set(mode as ReturnType<typeof w.mode>)}
              options={modes.map(({ key, label }) => ({ value: key, label: caption(label) }))}
              popupMinWidth={120}
              style={{ borderWidth: 1, borderColor: colors().edge, maxWidth: 114 }} />
            <DropdownMenu align="end" popupStyle={{ width: 158 }}
              trigger={<Button id="compact-request-actions" title={caption("更多接口操作")} icon="more"
                bind={(control) => (overflow = control)} />}>
              <Each of={actions()} key={(action) => action.id}>
                {(action) => (
                  <DropdownItem testID={action().id} accessibilityLabel={caption(action().label)}
                    disabled={action().disabled} onSelect={() => action().run()}
                    style={{ ...row, gap: 8, height: 31, paddingHorizontal: 9 }}>
                    <Glyph name={action().icon} size={14} />
                    <Label>{caption(action().label)}</Label>
                  </DropdownItem>
                )}
              </Each>
            </DropdownMenu>
          </View>
          <If when={!p.inline}>{requestName}</If>
        </View>
      )}
    </If>
  );
}
