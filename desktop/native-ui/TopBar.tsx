import { cornerRadius } from "./theme";
import { Image, View, signal, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import locapi from "./icon.png";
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
  compactIcons,
  colors,
  locale,
  row,
  textScale,
} from "./controls";
import { mcpTopStatus } from "../../src/shared/mcp-activity-model.js";
import type { RecordData } from "./workspace";

const windowButtonSize = 26;
const windowControlsWidth = 3 * windowButtonSize + 16;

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
        paddingHorizontal: 4,
        gap: 4,
      }}
    >
      <Button
        id="window-minimize"
        hoverColor={colors().link}
        desktop={{ windowControl: "minimize" }}
        icon="window-minimize"
        size={14}
        title={caption("最小化")}
        style={buttonStyle}
        onPress={() => win.minimize()}
      />
      <Button
        id="window-maximize"
        hoverColor={colors().link}
        desktop={{ windowControl: "maximize" }}
        icon={maximized() ? "window-restore" : "window-maximize"}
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
        hoverColor={colors().red}
        activeStyle={{ backgroundColor: colors().red + "38" }}
        onPress={p.onClose}
      />
    </View>
  );
}

const tooltipBox = (text: string) => <TooltipBubble text={text} />;

const projectToolStyle = {
  width: 26,
  height: 26,
  paddingHorizontal: 0,
  borderRadius: 6,
};

function ProjectDivider() {
  return (
    <View
      accessibilityElementsHidden
      style={{ width: 1, height: 14, marginHorizontal: 3, flexShrink: 0, backgroundColor: colors().edge }}
    />
  );
}

export function TopBar(p: {
  onWindowClose?: () => void;
  projectName?: string;
  projectsOpen: boolean;
  hasProject: boolean;
  projectMenuDisabled: boolean;
  unsaved: boolean;
  plansActive: boolean;
  appearanceOpen: boolean;
  footerVisible: boolean;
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
  const projectHovered = signal(false);
  const mcpHovered = signal(false);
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
  const showOpenLocation = () => toolbarWidth() >= scaled(740) && !compact();
  const showPlanLabel = () => toolbarWidth() >= scaled(980) && !compact();
  const showProjectLabel = () => toolbarWidth() >= scaled(1040);
  const showToolLabels = () => toolbarWidth() >= scaled(locale() === "en" ? 1260 : 1140);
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
  const mcpLabel = () => {
    if (mcpRunning() > 0) return "MCP · " + mcpRunning();
    if (!showToolLabels()) return "MCP";
    if (!p.mcp || p.mcpUnavailable) return mcpStatusText();
    return caption("MCP 连接") + " " + caption(mcpEnabled() ? "已开启" : "未开启");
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
          : "transparent";
  const mcpSwitchTooltip = () =>
    p.mcpUnavailable
      ? caption("MCP · 状态不可用")
      : !p.mcp
        ? caption("MCP · 读取中")
        : caption(mcpEnabled() ? "关闭本机 MCP 服务" : "开启本机 MCP 服务");

  const capsuleHeight = () => (compact() ? 30 : 32);
  const projectMenu = () => (
    <ProjectTopMenu
      compact={!showProjectLabel()}
      expanded={p.onTopMenuOpen}
      disabled={p.projectMenuDisabled}
      create={p.onCreateProject}
      importProject={p.onImportProject}
    />
  );

  return (
    <View
      testID="workbench-topbar"
      desktop={{ windowDrag: true }}
      style={{
        ...row,
        height: titleBar().height || 48,
        flexShrink: 0,
        gap: compact() ? 4 : 12,
        paddingLeft: titleBar().left + (compact() ? 8 : 16),
        paddingRight: titleBar().right + (compact() ? 4 : 12),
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
        <Image src={locapi} style={{ width: 28, height: 28, flexShrink: 0 }} />
        <If when={!compact()}>
          {() => (
            <Label size={18} bold color={colors().text} style={{ letterSpacing: -0.4 }}>
              Locapi
            </Label>
          )}
        </If>
        <If when={showProjectLabel()}>{projectMenu}</If>
      </View>

      {/* Project controls */}
      <View
        style={{
          ...row,
          flex: 1,
          minWidth: 0,
          justifyContent: "center",
        }}
      >
        <compactIcons.Provider value={true}>
          <View
            testID="project-toolbar-capsule"
            desktop={{ windowDrag: false }}
            style={{
              ...row,
              height: capsuleHeight(),
              minWidth: 0,
              flexShrink: 1,
              ...(compact() ? { flex: 1 } : {}),
              paddingHorizontal: compact() ? 1 : 2,
              gap: 2,
              borderRadius: 9,
              borderWidth: 1,
              borderColor: colors().line,
              backgroundColor: colors().surface,
            }}
          >
            <If when={!showProjectLabel()}>{projectMenu}</If>
            <Button
              id="project-search-trigger"
              onHoverChange={projectHovered.set}
              hoverStyle={{ backgroundColor: colors().hover }}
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
              style={{
                height: 26,
                paddingHorizontal: compact() ? 4 : 7,
                gap: 6,
                borderRadius: 6,
                backgroundColor: p.projectsOpen ? colors().soft : "transparent",
                ...(compact()
                  ? { flex: 1, minWidth: 0 }
                  : { minWidth: 100, maxWidth: Math.min(242, toolbarWidth() * 0.28), flexShrink: 1 }),
              }}
              bind={p.bindProject}
              onPress={p.onOpenProjects}
            >
              <Glyph name="project-switch" size={16} color={projectHovered() ? colors().link : colors().blue} />
              <Label
                size={14}
                color={projectHovered() ? colors().link : colors().text}
                onTextLayout={({ lines }) => {
                  const name = p.projectName;
                  clippedProjectName.set(
                    lines.length === 1 && lines[0].text === name
                      ? undefined
                      : name,
                  );
                }}
                style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, fontWeight: "500" }}
              >
                {p.projectName || caption("选择项目")}
              </Label>
              <DropdownArrow open={p.projectsOpen} size={11} color={projectHovered() ? colors().link : colors().muted} />
            </Button>
            <ProjectDivider />
            <If when={showOpenLocation()}>
              {() => (
                <Button
                  icon="folder-open"
                  hoverColor={colors().link}
                  hoverStyle={{ backgroundColor: colors().hover }}
                  size={16}
                  title={caption("打开位置")}
                  label={showToolLabels() ? caption("打开位置") : undefined}
                  style={showToolLabels()
                    ? { height: 26, paddingHorizontal: 6, gap: 4, borderRadius: 6 }
                    : projectToolStyle}
                  onPress={p.onOpenLocation}
                />
              )}
            </If>
            <Button
              icon="restart"
              hoverColor={colors().link}
              hoverStyle={{ backgroundColor: colors().hover }}
              size={16}
              title={caption("重新加载项目")}
              style={projectToolStyle}
              onPress={p.onReloadProject}
            />
            <If when={!compact()}>{() => <ProjectDivider />}</If>
            <Button
              id="save-project"
              hoverStyle={p.unsaved ? undefined : { backgroundColor: colors().hover }}
              hoverColor={p.unsaved ? undefined : colors().link}
              title={caption("保存项目")}
              description={caption(p.unsaved ? "未保存" : "保存")}
              tooltip={caption("保存")}
              primary={p.unsaved}
              icon="save"
              size={16}
              labelStyle={{ fontSize: 14, fontWeight: "500" }}
              label={compact() ? undefined : caption("保存")}
              style={{
                height: 26,
                borderRadius: 6,
                ...(compact()
                  ? { width: 26, paddingHorizontal: 0 }
                  : { paddingHorizontal: 8, gap: 4 }),
              }}
              onPress={p.onSaveProject}
            />
          </View>
        </compactIcons.Provider>
      </View>

      {/* Workspace and window controls */}
      <View
        style={{
          ...row,
          flexShrink: 0,
          gap: compact() ? 4 : 8,
        }}
      >
        <View desktop={{ windowDrag: false }}>
          <Button
            id="top-plans"
            hoverColor={colors().link}
            title={caption("AI执行计划")}
            label={showPlanLabel() ? caption("AI执行计划") : undefined}
            icon="plan-play"
            size={14}
            selected={p.plansActive}
            disabled={!p.hasProject}
            style={{
              height: capsuleHeight(),
              borderRadius: cornerRadius,
              backgroundColor: p.plansActive
                ? colors().soft
                : "transparent",
              ...(showPlanLabel()
                ? { paddingHorizontal: 12, gap: 4 }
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
                paddingLeft: 4,
                paddingRight: 8,
                gap: 4,
                borderRadius: cornerRadius,
                backgroundColor: mcpPillBg(),
                transitionProperty: reduceAppMotion()
                  ? "none"
                  : "background-color, border-color",
                transitionDuration: reduceAppMotion() ? 0 : 160,
              }}
            >
              <Button
                id="mcp-status"
                onHoverChange={mcpHovered.set}
                hoverStyle={{ backgroundColor: "transparent" }}
                title={caption("打开 MCP 连接设置")}
                description={mcpStatusText()}
                tooltip={mcpStatusText() + " · " + caption("打开 MCP 连接设置")}
                style={{
                  height: 26,
                  paddingHorizontal: 8,
                  gap: 4,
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
                    transitionProperty: reduceAppMotion()
                      ? "none"
                      : "background-color",
                    transitionDuration: reduceAppMotion() ? 0 : 160,
                  }}
                />
                <Label
                  size={14}
                  color={mcpHovered() ? colors().link : mcpInkColor()}
                  style={{ fontWeight: "500" }}
                >
                  {mcpLabel()}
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
            paddingHorizontal: 4,
            gap: 4,
            borderRadius: cornerRadius + 4,
            backgroundColor: "transparent",
          }}
        >
          <Button
            id="theme"
            hoverColor={colors().link}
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
          <If when={!p.footerVisible}>
            {() => <AppearanceButton compact open={p.appearanceOpen}
              bind={p.bindAppearance} show={p.onOpenAppearance} />}
          </If>
        </View>
        <If when={showWindowControls()}>
          {() => (
            <WindowControls
              height={capsuleHeight()}
              onClose={p.onWindowClose!}
            />
          )}
        </If>
      </View>
    </View>
  );
}

export function AppearanceButton(p: {
  compact?: boolean;
  open: boolean;
  bind: (node: any) => void;
  show: () => void;
}) {
  return (
    <Button
      id="appearance-settings"
      hoverColor={colors().link}
      title={caption("设置")}
      label={p.compact ? undefined : caption("设置")}
      icon="global-settings"
      size={14}
      expanded={p.open}
      selected={p.open}
      style={{ width: p.compact ? 26 : undefined, height: 26,
        paddingHorizontal: p.compact ? 0 : 6, borderRadius: cornerRadius }}
      bind={p.bind}
      onPress={p.show}
    />
  );
}
