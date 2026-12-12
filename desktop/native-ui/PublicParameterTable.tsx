import { Scroll, View, signal } from "nsh";
import { Collapsible } from "nsh/base";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { folderDisplayPath } from "../../src/shared/folder-tree.js";
import { FormCell } from "./FormCell";
import { reduceAppMotion } from "./Motion";
import { Check, Button, Label, caption, colors, row } from "./controls";
import type { RecordData, Workspace } from "./workspace";

export function PublicParameterTable(p: {
  w: Workspace;
  label: string;
  entries: { row: RecordData; scope: string }[];
  selectionWidth: number;
  nameWidth: number;
  valueWidth: number;
  mediaWidth: number;
  detailWidth: number;
  lineHeight: number;
  showType: boolean;
  embedded?: boolean;
  system?: { toggle: (row: RecordData) => void };
}) {
  const visible = signal(!p.embedded);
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
          icon={p.system ? (visible() ? "chevron-down" : "chevron-right") : visible() ? "preview" : "hide"}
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
        content={
          <If
            when={p.entries.length > 0}
            else={
              <Label
                size={12}
                color={colors().muted}
                style={{ paddingHorizontal: 10, paddingBottom: 4 }}
              >
                {caption("当前没有继承的公共参数")}
              </Label>
            }
          >
            {() => (
              <Scroll
                horizontal
                testID="public-parameter-table"
                style={{
                  height: p.entries.length * p.lineHeight + 2,
                  flexShrink: 0,
                  borderWidth: 1,
                  borderColor: colors().line,
                  borderRadius: cornerRadius,
                  backgroundColor: colors().bg,
                  overflow: "hidden",
                }}
              >
                <View role="table" accessibilityLabel={title()}>
                  <Each of={p.entries}>
                    {(entry, index) => (
                      <View
                        role="row"
                        style={{
                          ...row,
                          height: p.lineHeight,
                          borderBottomWidth:
                            index() < p.entries.length - 1 ? 1 : 0,
                          borderColor: colors().line,
                        }}
                        hoverStyle={{ backgroundColor: colors().subtle }}
                      >
                        <FormCell first compact width={p.selectionWidth}>
                          <View style={{ paddingLeft: 22 }}>
                            <Check
                              layout="cell"
                              checked={entry().row.enabled !== false}
                              disabled={!p.system}
                              label={p.system ? entry().row.key : caption("继承参数")}
                              onChange={() => p.system?.toggle(entry().row)}
                            />
                          </View>
                        </FormCell>
                        <FormCell width={p.nameWidth}>
                          <Label size={12} style={{ flex: 1, minWidth: 0 }}>
                            {String(entry().row.key)}
                          </Label>
                          <If when={p.showType}>
                            {() => (
                              <Label
                                size={12}
                                color={colors().muted}
                                style={{ width: 74 }}
                              >
                                {String(entry().row.schema?.type || "string")}
                                {entry().row.required ? " *" : ""}
                              </Label>
                            )}
                          </If>
                        </FormCell>
                        <FormCell width={p.valueWidth}>
                          <Label size={12}>
                            {String(entry().row.value ?? "")}
                          </Label>
                        </FormCell>
                        <If when={p.mediaWidth > 0}>
                          {() => <FormCell width={p.mediaWidth} />}
                        </If>
                        <FormCell width={p.detailWidth}>
                          <Label
                            size={12}
                            color={colors().muted}
                            style={{ flex: 1, minWidth: 0 }}
                          >
                            {entry().row.description || ""}
                          </Label>
                          <Label
                            size={12}
                            color={colors().blue}
                            style={{
                              maxWidth: "70%",
                              paddingHorizontal: 5,
                              borderRadius: 4,
                              backgroundColor: colors().soft,
                            }}
                          >
                            {entry().scope
                              ? folderDisplayPath(
                                  entry().scope,
                                  p.w.project()?.settings,
                                )
                              : caption("全局")}
                          </Label>
                        </FormCell>
                      </View>
                    )}
                  </Each>
                </View>
              </Scroll>
            )}
          </If>
        }
      />
    </View>
  );
}
