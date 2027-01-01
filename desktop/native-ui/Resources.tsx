import { Scroll, View, signal, windowSize, type Bounds, type ViewRef } from "nsh";
import { DocumentWorkspace } from "./DocumentWorkspace";
import { DocumentShares } from "./DocumentShares";
import { colors } from "./controls";
import { DictionaryWorkspace } from "./DictionaryWorkspace";
import { Directory } from "./Directory";
import { DirectoryList } from "./DirectoryList";
import { createDirectoryListState } from "./directory-list-state";
import type { DirectoryResourceControls } from "./DirectoryStructureDialog";
import { Recent } from "./Recent";
import type { RecentFolders } from "./recent-folders";
import type { RecordData, Workspace } from "./workspace";

type Props = {
  w: Workspace;
  divider: () => import("nsh").JSX.Element;
  sidebarWidth: number;
  unsaved: () => boolean;
  saveDirectory: () => Promise<string | void>;
  directoryControls: DirectoryResourceControls;
  recentFolders: RecentFolders;
  protocolBusy?: () => boolean;
  openDirectoryResource: (item: RecordData) => void;
  openDebug: (id: string) => void;
};
export function Resources(p: Props) {
  const w = p.w;
  const recentFrame = signal<Bounds | null>(null);
  let recentScroll: ViewRef | undefined;
  function measureRecent() {
    const view = recentScroll;
    void view?.measure().then((layout) => {
      if (layout && recentScroll === view)
        recentFrame.set({
          origin: layout.pagePosition,
          size: layout.bounds.size,
        });
    });
  }
  const remaining = (
    <If
      when={
        w.pane() === "docs" ||
        w.pane() === "shares" ||
        w.pane() === "dictionary"
      }
      else={
        <Scroll
          testID="recent-content-frame"
          ref={(view) => {
            recentScroll = view;
          }}
          onLayout={measureRecent}
          style={{
            flex: 1,
            paddingLeft: 16,
            paddingRight: windowSize().width >= 1360 ? 8 : 16,
            paddingTop: windowSize().width >= 1360 ? 11 : 16,
            paddingBottom: 16,
            backgroundColor: colors().bg,
          }}
        >
          <Each
            of={w.project() ? [w.project()!.id as string] : []}
            key={(id) => id}
          >
            {() => (
              <Recent
                w={w}
                frame={recentFrame()}
                folders={p.recentFolders}
                protocolBusy={p.protocolBusy}
                openDebug={p.openDebug}
              />
            )}
          </Each>
        </Scroll>
      }
    >
      {() => (
        <Each of={w.project()?.id ? [w.project()!.id] : []} key={(id) => id}>
          {() => (
            <If
              when={w.pane() === "dictionary"}
              else={
                <If when={w.pane() === "docs"} else={<DocumentShares w={w} />}>
                  {() => (
                    <Each
                      of={
                        w.documentById(w.documentId()) ? [w.documentId()] : []
                      }
                      key={(id) => id}
                    >
                      {(id) => <DocumentWorkspace w={w} id={id()} />}
                    </Each>
                  )}
                </If>
              }
            >
              {() => (
                <DictionaryWorkspace divider={p.divider} w={w} sidebarWidth={p.sidebarWidth} unsaved={p.unsaved} />
              )}
            </If>
          )}
        </Each>
      )}
    </If>
  );
  const directory = (
    <If when={w.pane() === "directory"} else={remaining}>
      {() => (
        <Each of={[w.activeFolder()]} key={(path) => path}>
          {(path) => (
            <Directory
              w={w}
              path={path()}
              save={p.saveDirectory}
              controls={p.directoryControls}
              openResource={p.openDirectoryResource}
            />
          )}
        </Each>
      )}
    </If>
  );
  return (
    <If when={w.pane() === "interfaces"} else={directory}>
      {() => {
        const state = w.directoryLists.get("") ?? createDirectoryListState();
        w.directoryLists.set("", state);
        return (
          <View
            testID="project-interface-list"
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              padding: 14,
              backgroundColor: colors().bg,
            }}
          >
            <DirectoryList
              w={w}
              path={null}
              state={state}
              controls={p.directoryControls}
              openResource={p.openDirectoryResource}
            />
          </View>
        );
      }}
    </If>
  );
}
