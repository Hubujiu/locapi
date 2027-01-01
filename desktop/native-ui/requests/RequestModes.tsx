import { Scroll, View } from "nsh";
import { colors } from "../controls";
import { CaseWorkspace } from "../CaseWorkspace";
import { DesignResponses } from "../DesignResponses";
import { DesignParameters } from "../DesignParameters";
import { DesignMetadata } from "../DesignMetadata";
import { RequestDefinitionPreview } from "../RecentPreview";
import { GraphQLDesignPreview } from "../GraphQLWorkspace";
import { GraphQLDesign } from "../GraphQLDesign";
import { MockWorkspace } from "../MockWorkspace";
import type { Workspace } from "../workspace";

type Props = {
  w: Workspace;
  createPlan: () => void;
  expanded?: boolean;
  expand?: (expanded: boolean) => void;
  zoomDescription?: (opener: any) => void;
  preview?: boolean;
  narrow?: boolean;
};

export function RequestModes(p: Props) {
  const w = p.w;
  return (
    <Each
      of={[JSON.stringify([w.project()?.id, w.selected(), w.mode()])]}
      key={(owner) => owner}
    >
      {() => (
        <>
          <ModeCanvas w={w} createPlan={p.createPlan} expanded={p.expanded} expand={p.expand}
            zoomDescription={p.zoomDescription} preview={p.preview} />
          <If when={w.mode() === "设计" && p.preview}>
            {() => (
              <Scroll testID="design-preview" accessibilityLabel="接口预览"
                style={{ flex: 1, padding: p.narrow ? 12 : 24, backgroundColor: colors().bg }}>
                <RequestDefinitionPreview w={w} version={{ definition: w.current() || {} }}
                  narrow={!!p.narrow} design graphql={() => <GraphQLDesignPreview w={w} />} />
              </Scroll>
            )}
          </If>
        </>
      )}
    </Each>
  );
}
function ModeCanvas(p: Props) {
  const w = p.w;
  let canvas: any,
    y = 0,
    max = 0;
  function scrollCanvas(dy: number) {
    y = Math.max(0, Math.min(max, y + dy));
    canvas?.scrollTo({ y, animated: false });
  }
  if (w.mode() === "接口用例")
    return <CaseWorkspace w={w} createPlan={p.createPlan} />;
  if (w.mode() === "Mock") return <MockWorkspace w={w} />;
  return (
    <Scroll
      testID="design-canvas"
      ref={(v) => (canvas = v)}
      onScroll={(e) => {
        y = e.offset.y;
        max = Math.max(0, e.contentSize.height - e.size.height);
      }}
      style={{
        display: p.preview ? "none" : undefined,
        flexDirection: "column",
        flex: 1,
        paddingHorizontal: 16,
        paddingBottom: 16,
        paddingTop: w.mode() === "设计" ? 13 : 0,
        backgroundColor: colors().bg,
      }}
    >
      <If when={w.mode() === "设计"}>
        {() => (
          <View style={{ gap: 24 }}>
            <If when={!p.expanded}>
              {() => <DesignMetadata w={w} scrollCanvas={scrollCanvas} zoom={p.zoomDescription} />}
            </If>
            <DesignParameters w={w} expanded={p.expanded} expand={p.expand} />
            <If when={!p.expanded}>
              {() => <If when={w.current()?.graphqlEditorVersion === 1} else={<DesignResponses w={w} />}>
                {() => <GraphQLDesign w={w} />}
              </If>}
            </If>
          </View>
        )}
      </If>
    </Scroll>
  );
}
