import { View, Scroll, signal, windowSize } from "nsh";
import { Button, Field, Label, caption, colors, row } from "./controls";
import { CodePreview } from "./CodeEditor";
import { SidePanel } from "./SidePanel";
import { ShareWindow } from "./ShareWindow";
import { TextDiff } from "./primitives";
import { VersionTabs } from "./components/VersionTabs";
import { wireRevision, type Revision } from "./wire-design";
import type { Wire } from "./Protocols";
import type { Workspace } from "./workspace";

export function WireVersions(p: { w: Workspace; tab: Wire; close: () => void }) {
  const versions = p.tab.design.versions;
  const section = signal("history");
  const selected = signal<Revision | null>(null);
  const comparing = signal(false);
  const tagging = signal<Revision | null>(null);
  const tag = signal("");
  const list = () => versions().filter((entry) => section() === "history" || entry.tag).reverse();
  const current = () => list().find((entry) => entry === selected()) ?? (section() === "tags" ? list()[0] : undefined);
  const comparison = () => {
    if (!comparing()) return;
    const newer = current();
    if (!newer) return;
    const entries = list();
    const older = entries[entries.indexOf(newer) + 1];
    if (older) return { older, newer };
  };
  const versionLabel = (v: Revision) =>
    v.tag || (v.at ? new Date(v.at).toLocaleString() : caption("已保存版本"));
  function changeTag(version: Revision, name: string) {
    const updated = { ...version, tag: name || undefined };
    versions.set(versions().map((entry) => entry === version ? updated : entry));
    comparing.set(false);
    selected.set(updated);
  }
  return (
    <SidePanel id="wire-version-panel" title="版本管理" close={p.close}
      modal closeOnOutsidePress closePlacement="leading" locked={!!tagging()}
      width={Math.min(540, Math.max(412, Math.round(windowSize().width * 0.4)))}>
      <View style={{ flex: 1, minHeight: 0, padding: 12, gap: 10 }}>
        <VersionTabs value={section()} change={(value) => { section.set(value); selected.set(null); comparing.set(false); }} />
        <Label wrap color={colors().muted}>
          {caption("此标签页保留最近 20 个已保存版本。关闭标签页后，版本和 Tag 会清除。")}
        </Label>
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 8 }}>
            <If when={section() === "history"}>
              {() => <Button id="wire-version-draft" label={caption("当前草稿")}
                selected={!current()} onPress={() => { selected.set(null); comparing.set(false); }} style={{ alignSelf: "flex-start" }} />}
            </If>
            <If when={!list().length}>
              {() => <Label wrap color={colors().muted}>{caption(section() === "tags" ? "暂无 Tag 版本" : "保存接口后可查看版本。")}</Label>}
            </If>
            <Each of={list()} key={(v) => v.at}>
              {(entry, index) => (
                <View style={{ ...row, gap: 6 }}>
                  <Button
                    id={"wire-version-" + versions().indexOf(entry())}
                    label={versionLabel(entry())}
                    selected={current() === entry()} onPress={() => { selected.set(entry()); comparing.set(false); }}
                    style={{ flex: 1, justifyContent: "flex-start", minWidth: 0 }}
                  />
                  <Button title={caption(entry().tag ? "编辑 Tag" : "设置 Tag 名称")} icon={entry().tag ? "edit" : "tag-add"}
                    onPress={() => { tag.set(entry().tag || ""); tagging.set(entry()); }} />
                  <If when={index() + 1 < list().length}>
                    {() => <Button title={caption("对比版本")} icon="version-history" selected={comparing() && current() === entry()}
                      onPress={() => {
                        comparing.set(current() !== entry() || !comparing());
                        selected.set(entry());
                      }} />}
                  </If>
                  <If when={section() === "tags"}>
                    {() => <Button icon="delete" title={caption("移除 Tag")} onPress={() => changeTag(entry(), "")} />}
                  </If>
                </View>
              )}
            </Each>
            <If when={comparison()}>
              {(pair) => (
                <View style={{ gap: 6 }}>
                  <Label wrap>{caption("对比版本") + " · " + [pair().older, pair().newer].map(versionLabel).join(" → ")}</Label>
                  <TextDiff id="wire-version-diff" language="json" style={{ height: 320 }}
                    oldValue={JSON.stringify(pair().older.data, null, 2)}
                    newValue={JSON.stringify(pair().newer.data, null, 2)} />
                </View>
              )}
            </If>
            <If when={!comparison() && (section() === "history" || !!current())}>
              {() => <CodePreview label={caption("协议定义")}
                value={JSON.stringify(current()?.data || wireRevision(p.w, p.tab), null, 2)} />}
            </If>
          </View>
        </Scroll>
        <If when={tagging()}>
          {(entry) => (
            <ShareWindow id="wire-tag-dialog" title={caption("设置 Tag 名称")} stacked form height={192} width={544}
              action={caption("保存 Tag")} close={() => tagging.set(null)}
              submitDisabled={!tag().trim() || !versions().includes(entry())}
              submit={(dismiss) => { changeTag(entry(), tag().trim()); dismiss(); }}
              secondaryAction={
                <If when={entry().tag}>
                  {() => <Button label={caption("移除 Tag")} onPress={() => { changeTag(entry(), ""); tagging.set(null); }} />}
                </If>
              }>
              <Field id="wire-version-tag" label={caption("Tag 名称")} value={tag()} change={tag.set} maxLength={200} placeholder="v1.0.0" />
            </ShareWindow>
          )}
        </If>
      </View>
    </SidePanel>
  );
}
