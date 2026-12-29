import { DraftSharePrompt } from "./DraftSharePrompt";
import { Scroll, View, signal, type InputRef } from "nsh";
import { openSavedShare } from "./share-data";
import { DirectoryList } from "./DirectoryList";
import type { DirectoryResourceControls } from "./DirectoryStructureDialog";
import { DirectoryParameters } from "./DirectoryParameters";
import { DirectorySettings } from "./DirectorySettings";
import { directoryDetails, editDirectoryDetails } from "./directory-scopes";
import { createDirectoryListState } from "./directory-list-state";
import { SegmentedTabs } from "./SegmentedTabs";
import { Button, Field, caption, colors, points, row } from "./controls";
import type { Workspace, RecordData } from "./workspace";

const panels = [
  { key: "description", label: "目录设置", id: "directory-settings-tab" },
  { key: "parameters", label: "目录参数", id: "directory-parameters-tab" },
  { key: "list", label: "接口列表", id: "directory-list-tab" },
];

export function Directory(p: {
  w: Workspace;
  path: string;
  save: () => Promise<string | void>;
  controls: DirectoryResourceControls;
  openResource: (item: RecordData) => void;
}) {
  const { w, path } = p;
  const owner = () => w.project()!;
  const draft = () => w.directoryScopeDrafts()[path];
  const creating = () => !!draft()?.creating;
  const details = () => directoryDetails(owner(), path, draft());
  const existingView = w.directoryLists.get(path);
  const state = existingView || createDirectoryListState();
  const currentDraft = () =>
    creating() && w.pane() === "directory" && w.activeFolder() === path;
  let focusName = creating() && !existingView;
  let nameField: InputRef | undefined;
  w.directoryLists.set(path, state);
  const tab = state.activePanel;
  const frame = signal({ width: 600, height: 650 });
  const compact = () => frame().width < points(490);
  const stacked = () => frame().width < points(350);
  const expanded = () => tab() === "description" && state.descriptionExpanded();
  const editorHeight = () =>
    Math.max(
      320,
      frame().height -
        31 -
        (expanded() ? 0 : compact() ? 242 : 169) -
        (stacked() && !expanded() ? 43 : 0),
    );
  const busy = () => w.lifecycle() || w.saving() || w.savingDirectoryScopes();
  let shareButton: any;
  const draftShare = signal(false);
  return (
    <Scroll
      testID="directory-workspace"
      onLayout={(event) => {
        const size = event.bounds.size;
        if (size.width !== frame().width || size.height !== frame().height)
          frame.set(size);
      }}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        paddingHorizontal: 13,
        paddingTop: 18,
        paddingBottom: 13,
        backgroundColor: colors().bg,
      }}
    >
      <View style={{ gap: 12, minWidth: 0 }}>
        <View
          style={{
            ...row,
            gap: 8,
            flexDirection: stacked() ? "column" : "row",
            display: expanded() ? "none" : "flex",
          }}
        >
          <View
            style={{
              ...row,
              flex: stacked() ? undefined : 1,
              alignSelf: "stretch",
              minWidth: 0,
            }}
          >
            <Field
              id="directory-heading"
              label={caption("名称")}
              inline
              value={details().name}
              change={(name) => editDirectoryDetails(w, path, { name })}
              disabled={busy()}
              bind={(field) => {
                nameField = field;
                if (!focusName || !field) return;
                requestAnimationFrame(() => {
                  if (focusName && currentDraft() && nameField === field)
                    field.focus();
                });
              }}
              focus={() => {
                if (!focusName) return;
                focusName = false;
                const field = nameField;
                const initialName = details().name;
                requestAnimationFrame(() => {
                  if (
                    currentDraft() &&
                    initialName === details().name &&
                    nameField === field
                  )
                    field?.setSelection(0, initialName.length);
                });
              }}
              revealStart={!creating()}
              maxLength={500}
              style={{
                width: stacked() ? undefined : 312,
                flex: stacked() ? 1 : undefined,
                flexShrink: 1,
                minWidth: 0,
                height: 37,
                fontSize: 14,
                fontWeight: "600",
              }}
            />
          </View>
          <View
            style={{
              ...row,
              alignSelf: stacked() ? "flex-end" : "auto",
              gap: 8,
            }}
          >
            <If
              when={!creating()}
              else={
                <View>
                  <Button
                    id="directory-share"
                    title={caption("分享")}
                    label={caption("分享")}
                    outline
                    style={{ height: 35, minWidth: 52, borderColor: colors().line }}
                    disabled={busy()}
                    onPress={() => draftShare.set(true)}
                  />
                  <DraftSharePrompt
                    open={draftShare()}
                    close={() => draftShare.set(false)}
                    save={() => w.act(async () => {
                      if (!currentDraft() || busy()) return;
                      const project = owner().id;
                      const destination = await p.save();
                      const active = () => w.project()?.id === project && w.pane() === "directory" &&
                        w.activeFolder() === destination;
                      if (destination && active())
                        await openSavedShare(w, "folder", destination, active);
                    })}
                  />
                </View>
              }
            >
              {() => (
                <Button
                  id="directory-share"
                  title={caption("分享")}
                  label={caption("分享")}
                  outline
                  bind={(v) => (shareButton = v)}
                  style={{ height: 35, minWidth: 52, borderColor: colors().line }}
                  disabled={busy()}
                  onPress={() => {
                    const projectId = owner().id;
                    w.act(() =>
                      openSavedShare(
                        w,
                        "folder",
                        path,
                        () => w.pane() === "directory" && w.activeFolder() === path,
                        () =>
                          requestAnimationFrame(() => {
                            if (
                              w.project()?.id === projectId &&
                              w.activeFolder() === path
                            )
                              shareButton?.focus();
                          }),
                      ),
                    );
                  }}
                />
              )}
            </If>
            <Button
              id="directory-save"
              label={caption("保存")}
              primary
              gradient
              style={{ height: 35, minWidth: 52 }}
              disabled={busy()}
              onPress={() => w.act(p.save)}
            />
          </View>
        </View>
        <SegmentedTabs
          items={panels}
          selected={tab()}
          onSelect={tab.set}
          label="目录设置"
          style={{ display: expanded() ? "none" : "flex", alignSelf: "flex-start" }}
        />
        <If when={tab() === "description"}>
          {() => (
            <DirectorySettings
              w={w}
              path={path}
              state={state}
              height={editorHeight()}
              compact={compact()}
            />
          )}
        </If>
        <If when={tab() === "parameters"}>
          {() => (
            <DirectoryParameters
              w={w}
              path={path}
              active={state.parameter()}
              choose={state.parameter.set}
            />
          )}
        </If>
        <If when={tab() === "list"}>
          {() => (
            <DirectoryList
              w={w}
              path={path}
              openResource={p.openResource}
              state={state}
              controls={p.controls}
            />
          )}
        </If>
      </View>
    </Scroll>
  );
}
