import { signal, View } from "nsh";
import { Button, Glyph, caption, colors } from "./controls";
import type { Workspace } from "./workspace";

const buttonStyle = { width: 24, height: 26, paddingHorizontal: 0 };

export function TreeActions(p: {
  w: Workspace;
  models?: boolean;
  afterRefresh?: () => void;
  unsaved: () => boolean;
  locate: () => void;
  hasFolders: boolean;
  expanded: boolean;
  toggle: () => void;
}) {
  const w = p.w;
  const treeRefreshing = signal(false);
  const expandHovered = signal(false);
  async function refreshWorkspaceTree() {
    const owner = w.project()?.id;
    if (!owner || treeRefreshing() || w.saving() || w.lifecycle()) return;
    if (p.unsaved())
      throw Error(
        caption(
          p.models
            ? "请先保存当前项目草稿，再刷新模型列表"
            : "请先保存当前项目草稿，再刷新接口列表",
        ),
      );
    treeRefreshing.set(true);
    try {
      await w.refresh();
      if (w.project()?.id === owner && !p.unsaved()) {
        p.afterRefresh?.();
        w.say(caption(p.models ? "已刷新模型列表" : "已刷新接口列表"));
      }
    } finally {
      treeRefreshing.set(false);
    }
  }
  return (
    <>
      <Button
        id={p.models ? "models-refresh" : "sidebar-refresh"}
        hoverColor={colors().link}
        icon="restart"
        title={caption(p.models ? "刷新模型列表" : "刷新接口列表")}
        size={15}
        disabled={
          !w.project() || treeRefreshing() || w.saving() || !!w.lifecycle()
        }
        busy={treeRefreshing()}
        style={buttonStyle}
        onPress={() => w.act(refreshWorkspaceTree)}
      />
      <Button
        icon="locate"
        title={caption(p.models ? "定位当前模型" : "定位当前资源")}
        size={13}
        style={buttonStyle}
        id={p.models ? "models-locate" : "locate-request"}
        hoverColor={colors().link}
        onPress={p.locate}
      />
      <Button
        id={p.models ? "models-expand" : "sidebar-expand"}
        onHoverChange={expandHovered.set}
        hoverStyle={{ backgroundColor: "transparent" }}
        title={caption(
          !p.hasFolders
            ? "没有目录"
            : p.expanded
              ? "折叠全部目录"
              : "展开全部目录",
        )}
        tooltip={caption(p.expanded ? "折叠全部目录" : "展开全部目录")}
        expanded={!!p.hasFolders && p.expanded}
        style={buttonStyle}
        onPress={() => {
          if (p.hasFolders) p.toggle();
        }}
      >
        <View style={{ flexShrink: 0 }}>
          <View
            style={{
              flexShrink: 0,
              transform: [
                { rotate: p.expanded ? "0deg" : "180deg" },
                { scaleY: 0.8 },
              ],
            }}
          >
            <Glyph
              name="chevron-down"
              size={16}
              color={expandHovered() ? colors().link : colors().secondary}
            />
          </View>
          <View
            style={{
              flexShrink: 0,
              marginTop: -16,
              transform: [
                { rotate: p.expanded ? "180deg" : "0deg" },
                { scaleY: 0.8 },
              ],
            }}
          >
            <Glyph
              name="chevron-down"
              size={16}
              color={expandHovered() ? colors().link : colors().secondary}
            />
          </View>
        </View>
      </Button>
    </>
  );
}
