import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, reduceMotion, signal, windowSize } from "nsh";
import { currentWindow, titleBar, windowState } from "nsh/desktop";
import { ProjectTopMenu } from "./ProjectTopMenu";
import {
  Button,
  DropdownArrow,
  Glyph,
  Label,
  Toggle,
  TooltipBubble,
  caption,
  colors,
  locale,
  row,
  textScale,
} from "./controls";
import { mcpTopStatus } from "../../src/shared/mcp-activity-model.js";
import type { RecordData } from "./workspace";

function Hairline() {
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: 1,
        height: 14,
        borderRadius: cornerRadius,
        backgroundColor: colors().chromeDivider,
        flexShrink: 0,
      }}
    />
  );
}

const windowButtonSize = 26;
const windowControlsWidth = 3 * windowButtonSize + 10;

function WindowControls(p: { height: number; onClose: () => void }) {
  const win = currentWindow();
  const maximized = () => win.state()?.mode === "maximized";
  const buttonStyle = {
    width: windowButtonSize,
    height: windowButtonSize,
    paddingHorizontal: 0,
    cursor: "default",
  } as const;
  return (
    <View
      desktop={{ windowDrag: false }}
      style={{
        ...row,
        width: windowControlsWidth,
        height: p.height,
        flexShrink: 0,
        paddingHorizontal: 3,
        gap: 2,
      }}
    >
      <Button
        id="window-minimize"
        desktop={{ windowControl: "minimize" }}
        icon="window-minimize"
        size={14}
        title={caption("最小化")}
        style={buttonStyle}
        onPress={() => win.minimize()}
      />
      <Button
        id="window-maximize"
        desktop={{ windowControl: "maximize" }}
        icon={maximized() ? "copy-request" : "window-maximize"}
        size={14}
        title={caption(maximized() ? "还原窗口" : "最大化")}
        style={buttonStyle}
        onPress={() => win.setMode(maximized() ? "normal" : "maximized")}
      />
      <Button
        id="window-close"
        desktop={{ windowControl: "close" }}
        icon="close"
        size={14}
        title={caption("关闭")}
        style={buttonStyle}
        hoverStyle={{ backgroundColor: colors().red + "24" }}
        activeStyle={{ backgroundColor: colors().red + "38" }}
        onPress={p.onClose}
      />
    </View>
  );
}

const tooltipBox = (text: string) => <TooltipBubble text={text} />;

export function TopBar(p: {
  onWindowClose?: () => void;
  projectName?: string;
  projectsOpen: boolean;
  hasProject: boolean;
  projectMenuDisabled: boolean;
  unsaved: boolean;
  plansActive: boolean;
  appearanceOpen: boolean;
  theme: "dark" | "light";
  mcp: RecordData | null;
  mcpUnavailable: boolean;
  mcpToggling: boolean;
  onTopMenuOpen: (open: boolean) => void;
  onCreateProject: (opener: any) => void;
  onImportProject: (opener: any) => void;
  onOpenProjects: () => void;
  onOpenLocation: () => void;
  onReloadProject: () => void;
  onSaveProject: () => void;
  onOpenPlans: () => void;
  onOpenMcpSettings: () => void;
  onToggleMcp: (enabled: boolean) => void;
  onToggleTheme: () => void;
  onOpenAppearance: () => void;
  bindProject: (node: any) => void;
  bindAppearance: (node: any) => void;
}) {
  const mcpSwitchHintDismissed = signal(false);
  const clippedProjectName = signal<string | undefined>(undefined);
  const showWindowControls = () =>
    Boolean(p.onWindowClose) && windowState()?.mode !== "fullScreen";
  const toolbarWidth = () =>
    windowSize().width -
    titleBar().left -
    titleBar().right -
    (showWindowControls() ? windowControlsWidth + 6 : 0);
  const scaled = (px: number) => (px * textScale()) / 100;
  const compact = () => toolbarWidth() < scaled(610);
  const showEdition = () => toolbarWidth() >= scaled(960) && !compact();
  const showOpenLocation = () => toolbarWidth() >= scaled(740) && !compact();
  const showPlanLabel = () => toolbarWidth() >= scaled(980) && !compact();
  const showMcp = () => toolbarWidth() >= scaled(680) && !compact();

  const mcpStatus = () => mcpTopStatus(p.mcp, p.mcpUnavailable);
  const mcpRunning = () =>
    Array.isArray(p.mcp?.activities)
      ? p.mcp!.activities.filter((item: any) => item?.status === "running")
          .length
      : 0;
  const mcpEnabled = () => Boolean(p.mcp?.enabled) && !p.mcpUnavailable;
  const mcpDisabled = () => !p.mcp || p.mcpUnavailable || p.mcpToggling;
  const mcpStatusText = () => {
    const running = mcpRunning();
    if (running > 0 && locale() === "en") return `MCP · ${running} running`;
    return caption(mcpStatus().text);
  };
  const mcpDotColor = () =>
    mcpEnabled()
      ? colors().green
      : mcpRunning() > 0
        ? colors().blue
        : p.mcpUnavailable
          ? colors().amber
          : colors().edge;
  const mcpInkColor = () =>
    mcpEnabled()
      ? colors().green
      : mcpRunning() > 0
        ? colors().blue
        : p.mcpUnavailable
          ? colors().amber
          : colors().secondary;
  const mcpPillBg = () =>
    mcpEnabled()
      ? colors().greenSoft
      : mcpRunning() > 0
        ? colors().soft
        : p.mcpUnavailable
          ? colors().amberSoft
          : colors().chromeSurface;
  const mcpPillBorder = () =>
    mcpEnabled()
      ? colors().greenBorder
      : mcpRunning() > 0
        ? colors().blue + "55"
        : p.mcpUnavailable
          ? colors().amberBorder
          : colors().chromeBorder;
  const mcpSwitchTooltip = () =>
    p.mcpUnavailable
      ? caption("MCP · 状态不可用")
      : !p.mcp
        ? caption("MCP · 读取中")
        : caption(mcpEnabled() ? "关闭本机 MCP 服务" : "开启本机 MCP 服务");

  const capsuleHeight = () => (compact() ? 30 : 32);

  return (
    <View
      testID="workbench-topbar"
      desktop={{ windowDrag: true }}
      style={{
        ...row,
        height: titleBar().height || 48,
        flexShrink: 0,
        gap: compact() ? 4 : 10,
        paddingLeft: titleBar().left + (compact() ? 8 : 14),
        paddingRight: titleBar().right + (compact() ? 4 : 10),
      }}
    >
      {/* Left Zone: Brand Identity */}
      <View
        style={{
          ...row,
          flexShrink: 0,
          gap: compact() ? 4 : 8,
        }}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: cornerRadius,
            alignItems: "center",
            justifyContent: "center",
            backgroundImage: "linear-gradient(145deg,#6380ff,#3b5bdb)",
            boxShadow: "0 2px 6px rgba(59,91,219,0.28)",
          }}
        >
          <Glyph name="brand" size={16} color="#ffffff" />
        </View>
        <If when={!compact()}>
          {() => (
            <Label size={15} bold color={colors().text}>
              Local API
            </Label>
          )}
        </If>
        <If when={showEdition()}>
          {() => (
            <View
              style={{
                height: 19,
                paddingHorizontal: 6,
                borderRadius: cornerRadius,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors().soft,
                borderWidth: 1,
                borderColor: colors().blue + "28",
              }}
            >
              <Label color={colors().blue} size={11} bold>
                {caption("单机版")}
              </Label>
            </View>
          )}
        </If>
      </View>

      {/* Center Zone: Unified Project Workspace Capsule */}
      <View
        style={{
          ...row,
          flex: 1,
          minWidth: 0,
          justifyContent: "center",
        }}
      >
        <View
          testID="project-toolbar-capsule"
          desktop={{ windowDrag: false }}
          style={{
            ...row,
            height: capsuleHeight(),
            minWidth: 0,
            flexShrink: 1,
            ...(compact() ? { flex: 1 } : {}),
            paddingHorizontal: 3,
            gap: compact() ? 2 : 3,
            borderRadius: cornerRadius,
            backgroundColor: colors().chromeSurface,
            borderWidth: 1,
            borderColor: colors().chromeBorder,
            boxShadow: colors().chromeShadow,
          }}
        >
          <ProjectTopMenu
            compact
            expanded={p.onTopMenuOpen}
            disabled={p.projectMenuDisabled}
            create={p.onCreateProject}
            importProject={p.onImportProject}
          />
          <Button
            id="project-search-trigger"
            title={caption("选择项目")}
            description={p.projectName || undefined}
            tooltip={
              p.projectName &&
              !p.projectsOpen &&
              clippedProjectName() === p.projectName
                ? p.projectName
                : false
            }
            tooltipMaxWidth={320}
            expanded={p.projectsOpen}
            style={
              compact()
                ? {
                    flex: 1,
                    minWidth: 0,
                    height: 26,
                    paddingHorizontal: 5,
                    gap: 4,
                    borderRadius: cornerRadius,
                    justifyContent: "flex-start",
                  }
                : {
                    minWidth: Math.min(140, toolbarWidth() * 0.22),
                    flexShrink: 1,
                    maxWidth: Math.min(
                      220,
                      Math.max(110, toolbarWidth() * 0.22),
                    ),
                    height: 26,
                    paddingHorizontal: 8,
                    gap: 5,
                    borderRadius: cornerRadius,
                  }
            }
            bind={p.bindProject}
            onPress={p.onOpenProjects}
          >
            <Glyph name="folder" size={14} color={colors().blue} />
            <Label
              size={13}
              color={colors().text}
              onTextLayout={({ lines }) => {
                const name = p.projectName;
                clippedProjectName.set(
                  lines.length === 1 && lines[0].text === name
                    ? undefined
                    : name,
                );
              }}
              style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, fontWeight: "600" }}
            >
              {p.projectName || caption("选择项目")}
            </Label>
            <DropdownArrow open={p.projectsOpen} size={11} />
          </Button>
          <If when={!compact()}>{() => <Hairline />}</If>
          <If when={showOpenLocation()}>
            {() => (
              <Button
                icon="folder-open"
                size={14}
                title={caption("打开位置")}
                style={{
                  width: 26,
                  height: 26,
                  paddingHorizontal: 0,
                  borderRadius: cornerRadius,
                }}
                onPress={p.onOpenLocation}
              />
            )}
          </If>
          <Button
            icon="restart"
            size={14}
            title={caption("重新加载项目")}
            style={{
              width: 26,
              height: 26,
              paddingHorizontal: 0,
              borderRadius: cornerRadius,
            }}
            onPress={p.onReloadProject}
          />
          <If when={!compact()}>{() => <Hairline />}</If>
          <Button
            id="save-project"
            title={caption("保存项目")}
            description={caption(p.unsaved ? "未保存" : "已保存")}
            tooltip={
              caption("保存项目") +
              " · " +
              caption(p.unsaved ? "未保存" : "已保存")
            }
            primary={p.unsaved}
            icon="save"
            size={13}
            label={compact() ? undefined : caption("保存")}
            style={{
              height: 26,
              borderRadius: cornerRadius,
              ...(compact()
                ? { width: 26, paddingHorizontal: 0 }
                : { paddingHorizontal: 9, gap: 5 }),
              ...(p.unsaved
                ? { boxShadow: "0 1px 2px rgba(59,91,219,0.28)" }
                : {}),
            }}
            onPress={p.onSaveProject}
          />
        </View>
      </View>

      {/* Right Zone: AI Plans + MCP Control Pill + Utility Capsule */}
      <View
        style={{
          ...row,
          flexShrink: 0,
          gap: compact() ? 3 : 6,
        }}
      >
        <View desktop={{ windowDrag: false }}>
          <Button
            id="top-plans"
            title={caption("AI执行计划")}
            label={showPlanLabel() ? caption("AI执行计划") : undefined}
            icon="plan-play"
            size={showPlanLabel() ? 13 : 14}
            selected={p.plansActive}
            disabled={!p.hasProject}
            style={{
              height: capsuleHeight(),
              borderRadius: cornerRadius,
              borderWidth: 1,
              borderColor: p.plansActive
                ? colors().blue + "55"
                : colors().chromeBorder,
              backgroundColor: p.plansActive
                ? colors().soft
                : colors().chromeSurface,
              boxShadow: colors().chromeShadow,
              ...(showPlanLabel()
                ? { paddingHorizontal: 10, gap: 5 }
                : { width: compact() ? 28 : 32, paddingHorizontal: 0 }),
            }}
            onPress={p.onOpenPlans}
          />
        </View>

        <If when={showMcp()}>
          {() => (
            <View
              testID="mcp-pill"
              desktop={{ windowDrag: false }}
              style={{
                ...row,
                height: capsuleHeight(),
                paddingLeft: 3,
                paddingRight: 7,
                gap: 5,
                borderRadius: cornerRadius,
                borderWidth: 1,
                borderColor: mcpPillBorder(),
                backgroundColor: mcpPillBg(),
                boxShadow: colors().chromeShadow,
                transitionProperty: reduceMotion()
                  ? "none"
                  : "background-color, border-color",
                transitionDuration: reduceMotion() ? 0 : 160,
              }}
            >
              <Button
                id="mcp-status"
                title={caption("打开 MCP 连接设置")}
                description={mcpStatusText()}
                tooltip={mcpStatusText() + " · " + caption("打开 MCP 连接设置")}
                style={{
                  height: 26,
                  paddingHorizontal: 6,
                  gap: 5,
                  borderRadius: cornerRadius,
                  backgroundColor: "transparent",
                }}
                onPress={p.onOpenMcpSettings}
              >
                <View
                  accessibilityElementsHidden
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: mcpDotColor(),
                    flexShrink: 0,
                    transitionProperty: reduceMotion()
                      ? "none"
                      : "background-color",
                    transitionDuration: reduceMotion() ? 0 : 160,
                  }}
                />
                <Label
                  size={12}
                  color={mcpInkColor()}
                  style={{ fontWeight: "600" }}
                >
                  {mcpRunning() > 0 ? `MCP · ${mcpRunning()}` : "MCP"}
                </Label>
              </Button>
              <Toggle
                compact
                id="mcp-toggle"
                label="本机 MCP 开关"
                checked={mcpEnabled()}
                disabled={mcpDisabled()}
                activeColor={colors().green}
                tooltip={
                  !mcpSwitchHintDismissed()
                    ? tooltipBox(mcpSwitchTooltip())
                    : undefined
                }
                onMouseEnter={() => mcpSwitchHintDismissed.set(false)}
                change={(checked) => {
                  mcpSwitchHintDismissed.set(true);
                  p.onToggleMcp(checked);
                }}
                hitSlop={{ top: 6, bottom: 6, left: 3, right: 5 }}
              />
            </View>
          )}
        </If>

        <View
          testID="utility-toolbar-capsule"
          desktop={{ windowDrag: false }}
          style={{
            ...row,
            height: capsuleHeight(),
            paddingHorizontal: 3,
            gap: 2,
            borderRadius: cornerRadius,
            backgroundColor: colors().chromeSurface,
            borderWidth: 1,
            borderColor: colors().chromeBorder,
            boxShadow: colors().chromeShadow,
          }}
        >
          <Button
            id="theme"
            title={caption("切换主题")}
            icon={p.theme === "dark" ? "theme-sun" : "theme-moon"}
            size={14}
            style={{
              width: 26,
              height: 26,
              paddingHorizontal: 0,
              borderRadius: cornerRadius,
            }}
            onPress={p.onToggleTheme}
          />
          <If when={!compact()}>{() => <Hairline />}</If>
          <Button
            id="appearance-settings"
            title={caption("设置")}
            icon="env-settings"
            size={14}
            expanded={p.appearanceOpen}
            selected={p.appearanceOpen}
            style={{
              width: 26,
              height: 26,
              paddingHorizontal: 0,
              borderRadius: cornerRadius,
            }}
            bind={p.bindAppearance}
            onPress={p.onOpenAppearance}
          />
        </View>
        <If when={showWindowControls()}>
          {() => (
            <WindowControls height={capsuleHeight()} onClose={p.onWindowClose!} />
          )}
        </If>
      </View>
    </View>
  );
}
