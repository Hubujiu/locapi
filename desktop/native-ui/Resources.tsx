import { Scroll, signal, type Bounds, type ViewRef } from "nsh";
import { DocumentWorkspace } from "./DocumentWorkspace";
import { DocumentShares } from "./DocumentShares";
import { colors } from "./controls";
import { DictionaryWorkspace } from "./DictionaryWorkspace";
import { Directory } from "./Directory";
import type { DirectoryResourceControls } from "./DirectoryStructureDialog";
import { Recent } from "./Recent";
import type { RecordData, Workspace } from "./workspace";

type Props = {
  w: Workspace;
  sidebarWidth: number;
  saveDirectory: () => Promise<void>;
  directoryControls: DirectoryResourceControls;
  protocolBusy?: () => boolean;
  openProtocol?: (name: string, item: RecordData) => void;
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
            paddingHorizontal: 16,
            paddingVertical: 16,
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
                <DictionaryWorkspace w={w} sidebarWidth={p.sidebarWidth} />
              )}
            </If>
          )}
        </Each>
      )}
    </If>
  );
  return (
    <If when={w.pane() === "directory"} else={remaining}>
      {() => (
        <Each of={[w.activeFolder()]} key={(path) => path}>
          {(path) => (
            <Directory
              w={w}
              path={path()}
              save={p.saveDirectory}
              controls={p.directoryControls}
              openProtocol={p.openProtocol}
            />
          )}
        </Each>
      )}
    </If>
  );
}
