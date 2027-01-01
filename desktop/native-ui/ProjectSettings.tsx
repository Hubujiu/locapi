import { cornerRadius } from "./theme";
import { RadioOptionGroup, RadioOption } from "./primitives";
import { projectDefaults } from "./MockWorkspace";
import { ScopedExport } from "./ScopedExport";

import { type Signal, effect, untracked, Scroll, View, signal, windowSize } from "nsh";
import { iconSize, Button, Choice, Glyph, Label, caption, colors, points, row } from "./controls";
import { ProjectBasics } from "./ProjectBasics";
import {
  ProjectResources,
  resourceDefinitions,
  type ResourceKey,
  type StatusCodeDraft,
} from "./ProjectResources";
import { InterfaceStatuses } from "./InterfaceStatuses";
import { ProjectEnvironment } from "./ProjectEnvironment";
import { ProjectParameters } from "./ProjectParameters";
import { ProjectMCP } from "./ProjectMCP";
import { ProjectImport } from "./ProjectImport";
import { DatabaseConnection } from "./database/Database";
import { DatabaseManager } from "./database/DatabaseManager";
import { Toggle } from "./components/SettingRow";
import { reduceAppMotion, SpringStage, SPRING_SNAPPY } from "./Motion";
import type { Workspace } from "./workspace";

const groups = [
  { id: "basic", name: "基本设置", icon: "project-basic", links: [] },
  {
    id: "mock-group",
    name: "Mock服务",
    icon: "project-mock",
    links: [
      ["mock", "Mock设置"],
      ["mockFieldRules", "智能Mock匹配"],
    ],
  },
  {
    id: "resources",
    name: "公共资源维护",
    icon: "project-resources",
    links: [
      ["functions", "自定义函数"],
      ["statusCodes", "状态码字典"],
      ["attributes", "接口属性"],
      ["statuses", "接口状态"],
    ],
  },
  {
    id: "transfer",
    name: "导入/导出",
    icon: "transfer",
    links: [
      ["import", "导入项目（手动）"],
      ["export", "导出项目"],
    ],
  },
  { id: "mcp", name: "MCP 连接", icon: "mcp", links: [] },
  {
    id: "more",
    name: "更多配置",
    icon: "more-settings",
    links: [
      ["parameterDescriptions", "参数说明库"],
      ["env", "环境与服务"],
      ["parameters", "全局请求参数"],
      ["database", "数据库连接"],
    ],
  },
];
const links = groups.flatMap((g) => (g.links.length ? g.links : [[g.id, g.name]]));
export function ProjectSettings(p: {
  w: Workspace;
  divider: () => import("nsh").JSX.Element;
  sidebarWidth: number;
  archive: () => Promise<void>;
  exportReview: Signal<null | (() => import("nsh").JSX.Element)>;
  exportReady: () => boolean;
  section: Signal<string>;
  prepareImport: () => Promise<boolean>;
}) {
  const w = p.w,
    section = p.section,
    collapsed = signal<string[]>(["more"]);
  effect(() => {
    const group = groups.find((g) => g.links.some(([id]) => id === section()));
    if (group) {
      const hidden = untracked(() => collapsed());
      if (hidden.includes(group.id)) collapsed.set(hidden.filter((id) => id !== group.id));
    }
  });
  const statusDraft = signal<StatusCodeDraft | null>(null);
  const layoutWidth = signal(0);
  const compact = () => layoutWidth() - p.sidebarWidth < points(510);
  const smallPadding = () => layoutWidth() < 550 ? 14 : layoutWidth() >= 1180 ? 27 : 24;
  const narrowSidebar = () => p.sidebarWidth < points(180);
  const navStyle = () => ({
    justifyContent: "flex-start" as const,
    paddingHorizontal: 8,
    paddingVertical: narrowSidebar() ? 5 : undefined,
    gap: 8,
    borderRadius: cornerRadius,
    minHeight: 30,
    height: narrowSidebar() ? ("auto" as const) : 30,
  });
  function go(id: string) {
    section.set(id);
  }
  let saveParameters: (() => Promise<void>) | undefined;
  function saveSection() {
    if (section() === "parameters" && saveParameters) return saveParameters();

    return w.save();
  }
  const title = () => links.find(([key]) => key === section())?.[1] || "";
  const general = () =>
    ["mock", "import", "export", "mcp", "parameters", "env"].includes(section());
  return (
    <View
      onLayout={(event) => layoutWidth.set(event.bounds.size.width)}
      style={{
        flex: 1,
        minHeight: 0,
        flexDirection: compact() ? "column" : "row",
      }}
    >
      <If
        when={compact()}
        else={
          <View
            testID="project-settings-sidebar"
            style={{
              width: p.sidebarWidth,
              flexShrink: 0,
              backgroundColor: colors().panel,
              paddingRight: 1,
            }}
          >
            <Scroll
              style={{
                flex: 1,
                minHeight: 0,
                paddingHorizontal: windowSize().width <= 650 ? 8 : 12,
                paddingVertical: 16,
              }}
            >
              <View style={{ gap: 4 }}>
                <Each of={groups} key={(g) => g.id}>
                  {(g) => (
                    <View
                      style={{
                        gap: 4,
                        marginBottom: g().links.length && !collapsed().includes(g().id) ? 4 : 0,
                      }}
                    >
                      <Button
                        id={"settings-nav-" + g().id}
                        title={caption(g().name)}
                        selected={
                          !g().links.length
                            ? section() === g().id
                            : g().links.some((l) => l[0] === section())
                        }
                        color={colors().secondary}
                        icon={g().icon}
                        size={iconSize.tool}
                        style={{
                          ...navStyle(),
                          backgroundColor: section() === g().id ? colors().soft : "transparent",
                        }}
                        hoverStyle={{ backgroundColor: colors().hover }}
                        onPress={() =>
                          g().links.length
                            ? collapsed.set(
                                collapsed().includes(g().id)
                                  ? collapsed().filter((v) => v !== g().id)
                                  : [...collapsed(), g().id],
                              )
                            : go(g().id)
                        }
                      >
                        <Label
                          color={colors().secondary}
                          size={14}
                          wrap={narrowSidebar()}
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          {caption(g().name)}
                        </Label>
                        <If when={g().links.length}>
                          {() => (
                            <View
                              style={{
                                rotate: collapsed().includes(g().id) ? "0deg" : "180deg",
                                transitionProperty: "transform",
                                transitionDuration: reduceAppMotion() ? 0 : 140,
                              }}
                            >
                              <Glyph name="chevron-down" size={12} />
                            </View>
                          )}
                        </If>
                      </Button>
                      <If when={g().links.length && !collapsed().includes(g().id)}>
                        {() => (
                          <Each of={g().links} key={(l) => l[0]}>
                            {(link) => (
                              <Button
                                id={"settings-nav-" + link()[0]}
                                title={caption(link()[1])}
                                color={colors().secondary}
                                selected={section() === link()[0]}
                                style={{
                                  ...navStyle(),
                                  marginLeft: 4,
                                  marginTop: link()[0] === g().links[0][0] ? 4 : 0,
                                  paddingLeft: narrowSidebar() ? 24 : 28,
                                  backgroundColor:
                                    section() === link()[0] ? colors().soft : "transparent",
                                }}
                                hoverStyle={{ backgroundColor: colors().hover }}
                                onPress={() => go(link()[0])}
                              >
                                <Label
                                  size={14}
                                  wrap={narrowSidebar()}
                                  color={colors().secondary}
                                  style={{ flex: 1, minWidth: 0 }}
                                >
                                  {caption(link()[1])}
                                </Label>
                              </Button>
                            )}
                          </Each>
                        )}
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
            {p.divider()}
          </View>
        }
      >
        {() => (
          <View
            style={{
              ...row,
              paddingHorizontal: smallPadding(),
              height: 42,
              backgroundColor: colors().panel,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Choice
              id="settings-navigation"
              label={caption("项目配置")}
              value={section() === "database-manager" ? "database" : section()}
              options={links.map(([value, name]) => ({
                value,
                label: caption(name),
              }))}
              change={go}
              style={{ minWidth: 125 }}
            />
          </View>
        )}
      </If>
      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <SpringStage stageKey={() => section()} distance={10} scale={0.992} spring={SPRING_SNAPPY}>
          <Each of={[section()]} key={(v) => v}>
            {() => (
              <Scroll
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 0,
                  paddingLeft: smallPadding(),
                  paddingRight: compact() ? smallPadding() : 28,
                  paddingVertical: 24,
                }}
              >
                <If when={section() === "basic"}>
                  {() => <ProjectBasics w={w} archive={p.archive} />}
                </If>
                <If when={general()}>
                  {() => (
                    <View
                      style={{
                        ...row,
                        flexWrap: "wrap",
                        gap: 8,
                        justifyContent: "space-between",
                        minHeight: 32,
                        marginBottom: section() === "mcp" ? 6 : section() === "import" ? 12 : 16,
                      }}
                    >
                      <Label id="project-section-heading" size={18} bold>
                        {caption(title())}
                      </Label>
                      <If when={["mock", "parameters", "env"].includes(section())}>
                        {() => (
                          <Button
                            id="save-project-settings"
                            label={caption(section() === "mock" ? "保存" : "保存配置")}
                            title={caption("保存配置")}
                            primary
                            style={{ minWidth: 66, height: 32 }}
                            disabled={
                              w.saving() || w.lifecycle() || (section() === "mock" && !w.dirty())
                            }
                            onPress={() => w.act(saveSection)}
                          />
                        )}
                      </If>
                    </View>
                  )}
                </If>
                <If when={section() === "export"}>
                  {() => (
                    <Each
                      of={[w.project()!]}
                      key={(v) =>
                        JSON.stringify([v.id, v.configRevision, v.revision, v._diskFingerprint])
                      }
                    >
                      {(owner) => (
                        <ScopedExport
                          reviewHost={p.exportReview}
                          w={w}
                          owner={owner()}
                          ready={p.exportReady}
                          close={() => go("basic")}
                        />
                      )}
                    </Each>
                  )}
                </If>
                <If when={section() === "mock"}>{() => <MockPolicy w={w} />}</If>
                <If when={Object.hasOwn(resourceDefinitions, section())}>
                  {() => (
                    <ProjectResources
                      w={w}
                      statusDraft={section() === "statusCodes" ? statusDraft : undefined}
                      section={section() as ResourceKey}
                    />
                  )}
                </If>
                <If when={section() === "statuses"}>{() => <InterfaceStatuses w={w} />}</If>
                <If when={section() === "env"}>{() => <ProjectEnvironment w={w} />}</If>
                <If when={section() === "parameters"}>
                  {() => (
                    <ProjectParameters
                      w={w}
                      bindSave={(fn) => {
                        saveParameters = fn;
                      }}
                    />
                  )}
                </If>
                <If when={section() === "mcp"}>{() => <ProjectMCP w={w} />}</If>
                <If when={section() === "import"}>
                  {() => <ProjectImport w={w} prepare={p.prepareImport} />}
                </If>
                <If when={section() === "database"}>
                  {() => <DatabaseConnection w={w} manage={() => go("database-manager")} />}
                </If>
                <If when={section() === "database-manager"}>
                  {() => <DatabaseManager w={w} back={() => go("database")} />}
                </If>
              </Scroll>
            )}
          </Each>
        </SpringStage>
      </View>
    </View>
  );
}
function MockPolicy(p: { w: Workspace }) {
  const w = p.w;
  const settings = () => w.project()?.settings || {};
  const policy = () => ({ ...projectDefaults, ...settings().mockWorkspace });
  const update = (key: string, value: any) =>
    w.updateProject({ settings: { ...settings(), [key]: value } });
  const set = (key: string, value: any) => update("mockWorkspace", { ...policy(), [key]: value });
  const line = () => ({
    ...row,
    flexWrap: "wrap" as const,
    justifyContent: "space-between" as const,
    gap: 12,
    minHeight: 72,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderColor: colors().line,
  });
  return (
    <View>
      <View style={line()}>
        <Label>Mock引擎库</Label>
        <Choice
          label="Mock 引擎"
          bordered
          value={policy().engine}
          options={[{ value: "mockjs", label: "Mock.js" }]}
          change={(v) => set("engine", v)}
          style={{ width: 240, height: 32 }}
        />
      </View>
      <View style={{ ...line(), minHeight: 85 }}>
        <View style={{ gap: 8, flex: 1, minWidth: 140 }}>
          <Label>Mock地址中显示接口ID</Label>
          <Label wrap size={12} color={colors().muted}>
            开启后，Mock地址包含接口ID，通过ID匹配响应期望。关闭时，则通过接口路径匹配响应期望。
          </Label>
        </View>
        <Toggle
          label="Mock 地址中显示接口 ID"
          checked={policy().includeId}
          change={(v) => set("includeId", v)}
        />
      </View>
      <Each
        of={[
          {
            key: "priority",
            label: "默认Mock方式",
            choices: [
              ["schema", "数据结构优先"],
              ["example", "响应示例值优先"],
            ],
          },
          {
            key: "status",
            label: "状态码返回方式",
            choices: [
              ["fixed", "默认200"],
              ["expected", "跟随期望状态码"],
            ],
          },
        ]}
      >
        {(item) => (
          <View style={line()}>
            <Label>{item().label}</Label>
            <RadioOptionGroup label={item().label} style={{ gap: 16, marginRight: 16 }}>
              <Each of={item().choices}>
                {(choice) => (
                  <RadioOption
                    style={{ paddingHorizontal: 0 }}
                    label={choice()[1]}
                    checked={policy()[item().key] === choice()[0]}
                    onSelect={() => set(item().key, choice()[0])}
                  />
                )}
              </Each>
            </RadioOptionGroup>
          </View>
        )}
      </Each>
    </View>
  );
}
