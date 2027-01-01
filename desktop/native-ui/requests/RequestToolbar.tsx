import { DraftSharePrompt } from "../DraftSharePrompt";
import { signal, View, windowSize } from "nsh";
import {
  Button, Choice, DropdownItem, DropdownMenu, Field, Glyph, Label, caption, colors, points, row,
} from "../controls";
import { InterfaceStatusMenu } from "../InterfaceStatusMenu";
import { SegmentedTabs, segmentedTabsWidth } from "../SegmentedTabs";
import type { Workspace } from "../workspace";

const modes = ["设计", "调试", "接口用例", "一键压测", "Mock"].map((label) => ({
  key: label,
  label,
}));
const graphQLModes = modes.slice(0, 2);
export const requestModeWidth = (graphql = false) =>
  segmentedTabsWidth(graphql ? graphQLModes : modes, true) + (graphql ? 42 : 0);

export type RequestPanel = "options" | "statuses" | "description" | "versions" | "code";

export function RequestToolbar(p: {
  w: Workspace;
  compact: boolean;
  inline: boolean;
  open: (panel: RequestPanel, ref?: any) => void;
  share: () => void;
}) {
  const w = p.w;
  const draftShare = signal("");
  function share() {
    const id = w.selected();
    if (!w.unlistedRequests().includes(id)) return p.share();
    draftShare.set(id);
  }
  const sharePrompt = () => (
    <DraftSharePrompt
      open={!!draftShare() && draftShare() === w.selected()}
      close={() => draftShare.set("")}
      exportDocument={p.share}
      save={() => {
        const id = w.selected(), owner = w.project()?.id;
        w.act(async () => {
          if (await w.saveRequestDraft(id)) {
            if (w.project()?.id === owner && w.selected() === id && w.pane() === "apis") p.share();
          }
        });
      }}
    />
  );
  const graphql = () => w.current()?.graphqlEditorVersion === 1;
  const wide = () => windowSize().width >= 1360;
  const actionButton = () => wide() ? { width: 24, height: 28, paddingHorizontal: 0 } : {};
  const refs: Partial<Record<RequestPanel, any>> = {};
  let overflow: any;
  const rowWidth = signal(0);
  const tight = () => p.compact && !p.inline && rowWidth() < Math.max(268, points(258));
  const status = () => (
    <InterfaceStatusMenu w={w} compact={tight()} manage={(ref) => p.open("statuses", ref)} />
  );
  const requestName = () => (
    <View
      style={{
        flex: !p.compact || p.inline ? 1 : undefined,
        minWidth: p.compact ? 0 : 94,
      }}
    >
      <Field
        id="request-name"
        label={caption("接口名称")}
        value={w.current()?.name || ""}
        change={(name) => w.edit({ name })}
        inline
        revealStart
        style={{
          height: 33,
          fontSize: 18,
          fontWeight: "700",
          paddingHorizontal: 4,
          borderBottomColor: colors().line,
        }}
      />
    </View>
  );
  const actions = () => [
    { id: "request-description", label: "接口说明", icon: "request-desc", run: () => p.open("description", overflow) },
    { id: "request-share", label: "分享接口", icon: "share", run: share },
    { id: "request-versions", label: "版本管理", icon: "version-history", run: () => p.open("versions", overflow) },
    { id: "curl-preview", label: "生成代码", icon: "generate-code", run: () => p.open("code", overflow) },
    { id: "duplicate", label: "克隆接口", icon: "copy-request", disabled: !!w.project()?.settings?.nativeInheritance, run: () => w.act(() => w.clone(w.selected(), true)) },
    { id: "delete", label: "删除接口", icon: "delete", run: () => w.act(() => w.recycle(w.selected())) },
  ];
  return (
    <If when={p.compact} else={<>
      <SegmentedTabs compact items={graphql() ? graphQLModes : modes} selected={w.mode()} onSelect={w.mode.set}
        label="接口工作模式" highlightId="request-mode-highlight" />
      {status()}
      {requestName()}
      <Button
        id="request-description"
        style={actionButton()}
        title={caption("接口说明")}
        icon="request-desc"
        bind={(v) => (refs.description = v)}
        onPress={() => p.open("description", refs.description)}
      />
      <View>
      <Button
        id="request-share"
        title={caption("分享接口")}
        style={wide() ? { width: 68, height: 28 } : {}}
        label={windowSize().width >= 1090 ? caption("分享") : undefined}
        icon="share"
        onPress={share}
      />
      {sharePrompt()}
      </View>
      <Button
        id="request-versions"
        style={actionButton()}
        title={caption("版本管理")}
        icon="version-history"
        bind={(v) => (refs.versions = v)}
        onPress={() => p.open("versions", refs.versions)}
      />
      <Button
        id="curl-preview"
        style={actionButton()}
        title={caption("生成代码")}
        icon="generate-code"
        bind={(v) => (refs.code = v)}
        onPress={() => p.open("code", refs.code)}
      />
      <Button
        id="duplicate"
        style={actionButton()}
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
      <If when={graphql()}>
        {() => (
          <DropdownMenu align="end" popupStyle={{ minWidth: 124 }}
            trigger={<Button id="graphql-mode-options" title={caption("更多工作模式")} icon="more"
              selected={modes.slice(2).some(({ key }) => key === w.mode())} />}>
            <Each of={modes.slice(2)} key={(mode) => mode.key}>
              {(mode) => (
                <DropdownItem testID={"graphql-mode-" + mode().key} accessibilityLabel={caption(mode().label)}
                  onSelect={() => w.mode.set(mode().key as ReturnType<typeof w.mode>)}
                  style={{ ...row, height: 31, paddingHorizontal: 8 }}>
                  <Label color={w.mode() === mode().key ? colors().blue : undefined}>{caption(mode().label)}</Label>
                </DropdownItem>
              )}
            </Each>
          </DropdownMenu>
        )}
      </If>
      <If when={!wide() || w.unlistedRequests().includes(w.selected())}>
        {() => (
          <Button
            id="delete"
            title={caption("删除接口")}
            icon="delete"
            hoverColor={colors().red}
            onPress={() => w.act(() => w.recycle(w.selected()))}
          />
        )}
      </If>
    </>}>
      {() => (
        <View testID="compact-request-toolbar" style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View
            onLayout={(e) => rowWidth.set(e.bounds.size.width)}
            style={{ ...row, gap: tight() ? 4 : 8 }}
          >
            <If when={p.inline}>{requestName}</If>
            {status()}
            <If when={!p.inline}>{() => <View style={{ flex: 1, minWidth: 0 }} />}</If>
            <Choice id="compact-request-mode" label={caption("接口工作模式")}
              value={w.mode()} change={(mode) => w.mode.set(mode as ReturnType<typeof w.mode>)}
              options={modes.map(({ key, label }) => ({ value: key, label: caption(label) }))}
              style={{
                borderWidth: 1,
                borderColor: colors().edge,
                maxWidth: tight() ? Math.min(114, Math.max(64, rowWidth() - 68)) : 114,
              }} />
            <View>
            <DropdownMenu align="end" popupStyle={{ width: 158 }}
              trigger={<Button id="compact-request-actions" title={caption("更多接口操作")} icon="more"
                bind={(control) => (overflow = control)} />}>
              <Each of={actions()} key={(action) => action.id}>
                {(action) => (
                  <DropdownItem testID={action().id} accessibilityLabel={caption(action().label)}
                    disabled={action().disabled} onSelect={() => action().run()}
                    style={{ ...row, gap: 8, height: 31, paddingHorizontal: 8 }}>
                    <Glyph name={action().icon} size={14} />
                    <Label>{caption(action().label)}</Label>
                  </DropdownItem>
                )}
              </Each>
            </DropdownMenu>
            {sharePrompt()}
            </View>
          </View>
          <If when={!p.inline}>{requestName}</If>
        </View>
      )}
    </If>
  );
}
