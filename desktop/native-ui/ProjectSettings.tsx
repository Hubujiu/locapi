import { cornerRadius, sidebarRowGap } from "../../src/shared/workbench-geometry.js";
import {
  type Signal,
  effect,
  untracked,
  Scroll,
  View,
  signal,
  windowSize,
} from "nsh";
import {
  Button,
  Choice,
  Glyph,
  Label,
  Field,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ProjectBasics } from "./ProjectBasics";
import {
  ProjectResources,
  importedDateClockHint,
  resourceDefinitions,
  type ResourceKey,
} from "./ProjectResources";
import { InterfaceStatuses } from "./InterfaceStatuses";
import { ProjectEnvironment } from "./ProjectEnvironment";
import { ProjectParameters } from "./ProjectParameters";
import { ProjectMCP } from "./ProjectMCP";
import { ProjectImport } from "./ProjectImport";
import { DatabaseConnection, DatabaseManager } from "./Database";
import { Toggle, SettingRow } from "./SettingRow";
import { reduceAppMotion, SpringStage, SPRING_SNAPPY } from "./Motion";
import type { Workspace } from "./workspace";

const groups = [
  { id: "basic", name: "基本设置", icon: "project-basic", links: [] },
  {
    id: "mock-group",
    name: "Mock 服务",
    icon: "project-mock",
    links: [
      ["mock", "Mock 设置"],
      ["mockFieldRules", "智能 Mock 匹配"],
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
      ["parameterDescriptions", "参数说明库"],
    ],
  },
  {
    id: "transfer",
    name: "导入 / 导出",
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
      ["env", "环境与服务"],
      ["parameters", "全局请求参数"],
      ["database", "数据库连接"],
    ],
  },
];
const links = groups.flatMap((g) =>
  g.links.length ? g.links : [[g.id, g.name]],
);
export function ProjectSettings(p: {
  w: Workspace;
  sidebarWidth: number;
  archive: () => Promise<void>;
  exportProject: (anchor?: any) => void;
  section: Signal<string>;
  prepareImport: () => Promise<boolean>;
}) {
  const w = p.w,
    section = p.section,
    collapsed = signal<string[]>([]);
  effect(() => {
    if (section() === "import") {
      const hidden = untracked(() => collapsed());
      if (hidden.includes("transfer"))
        collapsed.set(hidden.filter((id) => id !== "transfer"));
    }
  });
  const layoutWidth = signal(0);
  const compact = () => layoutWidth() - p.sidebarWidth < points(510);
  const smallPadding = () => (layoutWidth() < 550 ? 14 : 24);
  const narrowSidebar = () => p.sidebarWidth < points(180);
  const navStyle = () => ({
    justifyContent: "flex-start" as const,
    paddingHorizontal: narrowSidebar() ? 8 : 12,
    paddingVertical: narrowSidebar() ? 5 : undefined,
    gap: 8,
    minHeight: 32,
    height: narrowSidebar() ? ("auto" as const) : 32,
    borderRadius: cornerRadius,
  });
  let exportTrigger: any;
  function go(id: string) {
    if (id === "export") {
      p.exportProject(exportTrigger);
      return;
    }
    section.set(id);
  }
  let saveParameters: (() => Promise<void>) | undefined,
    checkSeed: (() => void) | undefined;
  function saveSection() {
    if (section() === "parameters" && saveParameters) return saveParameters();
    if (section() === "mockFieldRules") checkSeed?.();
    return w.save();
  }
  const title = () =>
    section() === "mock"
      ? "Mock 服务"
      : links.find(([key]) => key === section())?.[1] || "";
  const general = () =>
    !["basic", "statuses", "database", "database-manager"].includes(section());
  const core = () => w.project()?.settings || {};
  function update(key: string, value: any) {
    w.updateProject({ settings: { ...core(), [key]: value } });
  }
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
              borderRightWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Scroll
              style={{
                flex: 1,
                minHeight: 0,
                paddingHorizontal: windowSize().width <= 650 ? 8 : 12,
                paddingVertical: windowSize().width <= 650 ? 16 : 20,
              }}
            >
              <View style={{ gap: sidebarRowGap }}>
                <Each of={groups} key={(g) => g.id}>
                  {(g) => (
                    <View style={{ gap: sidebarRowGap }}>
                      <Button
                        id={"settings-nav-" + g().id}
                        title={caption(g().name)}
                        selected={
                          !g().links.length
                            ? section() === g().id
                            : g().links.some((l) => l[0] === section())
                        }
                        icon={g().icon}
                        style={{
                          ...navStyle(),
                          boxShadow: section() === g().id ? colors().chromeShadow : undefined,
                          backgroundColor:
                            section() === g().id
                              ? colors().navActive
                              : "transparent",
                        }}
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
                          color={
                            section() === g().id
                              ? colors().blue
                              : colors().secondary
                          }
                          bold={section() === g().id}
                          wrap={narrowSidebar()}
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          {caption(g().name)}
                        </Label>
                        <If when={g().links.length}>
                          {() => (
                            <View
                              style={{
                                rotate: collapsed().includes(g().id)
                                  ? "0deg"
                                  : "180deg",
                                transitionProperty: "transform",
                                transitionDuration: reduceAppMotion() ? 0 : 140,
                              }}
                            >
                              <Glyph name="chevron-down" size={16} />
                            </View>
                          )}
                        </If>
                      </Button>
                      <If
                        when={g().links.length && !collapsed().includes(g().id)}
                      >
                        {() => (
                          <Each of={g().links} key={(l) => l[0]}>
                            {(link) => (
                              <Button
                                id={"settings-nav-" + link()[0]}
                                bind={
                                  link()[0] === "export"
                                    ? (v) => (exportTrigger = v)
                                    : undefined
                                }
                                title={caption(link()[1])}
                                selected={section() === link()[0]}
                                style={{
                                  ...navStyle(),
                                  boxShadow: section() === link()[0] ? colors().chromeShadow : undefined,
                                  paddingLeft: narrowSidebar() ? 24 : 36,
                                  backgroundColor:
                                    section() === link()[0]
                                      ? colors().navActive
                                      : "transparent",
                                }}
                                onPress={() => go(link()[0])}
                              >
                                <Label
                                  wrap={narrowSidebar()}
                                  color={
                                    section() === link()[0]
                                      ? colors().blue
                                      : colors().secondary
                                  }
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
              bind={(v) => (exportTrigger = v)}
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
      <SpringStage
        stageKey={() => section()}
        distance={10}
        scale={0.992}
        spring={SPRING_SNAPPY}
      >
      <Each of={[section()]} key={(v) => v}>
        {() => (
          <Scroll
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              paddingHorizontal: section() === "import" ? 25 : smallPadding(),
              paddingVertical:
                section() === "import" ? 25 : section() === "basic" ? 26 : 22,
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
                    marginBottom: section() === "import" ? 7 : 18,
                  }}
                >
                  <View style={{ gap: 4 }}>
                    <Label
                      id="project-section-heading"
                      size={20}
                      style={
                        section() === "import"
                          ? { lineHeight: points(34) }
                          : undefined
                      }
                      bold
                    >
                      {caption(title())}
                    </Label>
                    <If when={!["mcp", "import"].includes(section())}>
                      {() => (
                        <Label size={12} color={colors().muted}>
                          {caption("项目配置") + " · " + w.project()?.name}
                        </Label>
                      )}
                    </If>
                  </View>
                  <If when={!["mcp", "import"].includes(section())}>
                    {() => (
                      <View style={{ ...row, gap: 6 }}>
                        <Button
                          label={caption("归档项目")}
                          outline
                          color={colors().red}
                          onPress={() => w.act(p.archive)}
                        />
                        <Button
                          label={caption("保存配置")}
                          primary
                          disabled={w.saving() || w.lifecycle()}
                          onPress={() => w.act(saveSection)}
                        />
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
            <If when={section() === "mock"}>
              {() => (
                <View
                  style={{
                    gap: 12,
                    padding: 14,
                    borderWidth: 1,
                    borderColor: colors().line,
                    borderRadius: cornerRadius,
                  }}
                >
                  <SettingRow label="启用本项目本地 Mock">
                    <Toggle
                      label="启用本项目本地 Mock"
                      checked={core().mockEnabled !== false}
                      change={(v) => update("mockEnabled", v)}
                    />
                  </SettingRow>
                  <Label wrap color={colors().muted}>
                    在接口的 Mock
                    页维护响应示例与条件响应期望。规则从上到下匹配，一条规则内所有条件必须满足。
                  </Label>
                </View>
              )}
            </If>
            <If when={section() === "mockFieldRules"}>
              {() => (
                <MockGeneration
                  w={w}
                  bindValidate={(fn) => {
                    checkSeed = fn;
                  }}
                />
              )}
            </If>
            <If when={Object.hasOwn(resourceDefinitions, section())}>
              {() => (
                <ProjectResources w={w} section={section() as ResourceKey} />
              )}
            </If>
            <If when={section() === "statuses"}>
              {() => <InterfaceStatuses w={w} />}
            </If>
            <If when={section() === "env"}>
              {() => <ProjectEnvironment w={w} />}
            </If>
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
              {() => (
                <DatabaseConnection
                  w={w}
                  manage={() => go("database-manager")}
                />
              )}
            </If>
            <If when={section() === "database-manager"}>
              {() => (
                <DatabaseManager
                  w={w}
                  back={() => go("basic")}
                  configure={() => go("database")}
                />
              )}
            </If>
          </Scroll>
        )}
      </Each>
      </SpringStage>
    </View>
  );
}
function MockGeneration(p: {
  w: Workspace;
  bindValidate: (fn: () => void) => void;
}) {
  const w = p.w,
    seed = signal(String(w.project()?.settings?.mockSeed ?? 0)),
    problem = signal("");
  p.bindValidate(() => {
    if (problem()) throw Error(problem());
  });
  return (
    <View style={{ gap: 5, marginBottom: 10 }}>
      <SettingRow label="启用内置姓名、邮箱、电话、URL、整数 ID 与离线头像规则">
        <Toggle
          label="启用内置规则"
          checked={!!w.project()?.settings?.smartMockBuiltins}
          change={(v) =>
            w.updateProject({
              settings: { ...w.project()?.settings, smartMockBuiltins: v },
            })
          }
        />
      </SettingRow>
      <SettingRow label="固定种子">
        <Field
          label="固定种子"
          value={seed()}
          change={(v) => {
            seed.set(v);
            if (!/^\d+$/.test(v) || Number(v) > 4294967295) {
              problem.set("种子须为 0 至 4294967295 的整数");
              return;
            }
            problem.set("");
            w.updateProject({
              settings: { ...w.project()?.settings, mockSeed: Number(v) },
            });
          }}
          style={{ width: 125 }}
        />
      </SettingRow>
      <Label wrap>{importedDateClockHint}</Label>
      <If when={problem()}>
        {() => <Label color={colors().red}>{problem()}</Label>}
      </If>
    </View>
  );
}
