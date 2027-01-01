import { codeFontFamily, uiFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  lifecycle as appLifecycle,
  Clipboard,
  View,
  cleanup,
  effect,
  signal,
} from "nsh";
import { Button, Check, Glyph, Label, caption, colors, row } from "./controls";
import { UnderlineTabs } from "./UnderlineTabs";
import { CodePreview } from "./CodeEditor";
import { ProjectDialog } from "./ProjectDialog";
import { ProjectMCPDatabase } from "./ProjectMCPDatabase";
import { SettingRow, Toggle } from "./components/SettingRow";
import { InlineSkeleton } from "./Skeleton";
import { Badge, Callout } from "./primitives";
import {
  clientConfiguration,
  clientSetupInstructions,
  mcpClients,
} from "../../src/shared/mcp-client-config.js";
import type { RecordData, Workspace } from "./workspace";

const taskExamples = [
  {
    title: "扫描代码并同步 API",
    detail: "从项目里的路由和数据模型整理接口定义。",
    instruction:
      "请读取当前项目的路由、参数和响应模型，与 Locapi 中已授权项目的接口定义对照。列出拟新增和修改的接口以及证据，等我确认后再同步，保留现有示例和备注。",
  },
  {
    title: "先读 API，再写代码",
    detail: "按照已授权项目中的接口约定实现调用代码。",
    instruction:
      "请先通过 Locapi 读取与需求相关的接口定义，核对方法、路径、参数、响应和异常情况，再按当前项目的代码风格实现调用。说明还需要我确认的字段，不要修改接口定义。",
  },
  {
    title: "运行完整业务流程",
    detail: "按业务顺序组织接口，核对各步骤的输入和输出。",
    instruction:
      "请从 Locapi 已授权项目中列出目标业务流程的接口、执行顺序和依赖，说明所需的测试数据与可能的写入。等我确认环境和计划后再执行，逐步汇报实际结果并隐藏敏感值。",
  },
  {
    title: "一个接口，验证多种场景",
    detail: "为同一接口整理正常、边界和异常参数。",
    instruction:
      "请通过 Locapi 读取指定接口定义，整理常规输入、可选字段、边界和错误格式的示例，列出每组预期。等我确认测试环境及示例后再调用，对照返回结果并标注差异。",
  },
];

function recentActivity(config: RecordData | null) {
  if (!config) return "读取中…";
  let latest = -Infinity;
  const records = Array.isArray(config.activities) ? config.activities : [];
  for (const record of [config.lastActivity, ...records]) {
    const values =
      record && typeof record === "object"
        ? [record.finishedAt, record.startedAt]
        : [record];
    for (const value of values) {
      if (typeof value !== "string" && typeof value !== "number") continue;
      const time = new Date(value).getTime();
      if (time > latest) latest = time;
    }
  }
  return Number.isFinite(latest)
    ? new Date(latest).toLocaleString()
    : "暂无记录";
}

export function ProjectMCP(p: { w: Workspace }) {
  const w = p.w,
    owner = w.project()!.id;
  const client = signal("Codex"),
    shown = signal<RecordData | null>(null),
    config = signal<RecordData | null>(null),
    editing = signal(false),
    draft = signal<RecordData>({}),
    problem = signal(""),
    loading = signal(false);
  const selected = signal<string[] | null>(null);
  let selectionStamp = "";
  const projects = (): string[] => selected() ?? config()?.projects ?? [];
  const projectStamp = (v: RecordData) =>
    JSON.stringify([v.enabled, v.projects, v.write, v.execute]);
  async function copyHelp(text: string) {
    await Clipboard.write({ text });
    w.say("已复制指令");
  }
  const helpCard = () => ({
    flex: 1,
    minWidth: 225,
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors().edge,
    borderRadius: cornerRadius,
    backgroundColor: colors().surface,
  });
  let live = true,
    seq = 0,
    pendingKeyRead = false,
    opener: any,
    openedStamp = "";
  cleanup(() => {
    live = false;
    seq++;
    shown.set(null);
  });
  const active = () => live && w.project()?.id === owner;
  const safe = (detail: RecordData) => {
    const { token, ...status } = detail;
    return status;
  };
  function publish(data: RecordData) {
    if (typeof data?.enabled !== "boolean" || !Array.isArray(data.projects))
      throw Error("MCP 配置回执不完整");
    if (
      shown() &&
      (!data.enabled ||
        data.token !== shown()!.token ||
        data.endpoint !== shown()!.endpoint)
    )
      shown.set(null);
    config.set(safe(data));
    w.publishMcp(data);
  }
  const stamp = (v: RecordData) =>
    JSON.stringify([
      v.enabled,
      v.write,
      v.execute,
      v.remember,
      v.projects,
      v.endpoint,
      v.token,
    ]);
  async function read(
    action: "status" | "reveal" | "copy" | "edit",
    rotate = false,
  ) {
    const ticket = ++seq;
    pendingKeyRead = action === "reveal" || action === "copy";
    problem.set("");
    loading.set(true);
    try {
      const data = await w.api("/mcp/config");
      if (!active() || ticket !== seq) return;
      if (
        (action === "reveal" || action === "copy") &&
        appLifecycle() === "background"
      )
        return;
      const previous = shown();
      publish(data);
      if (action === "edit") {
        shown.set(null);
        if (selected() && selectionStamp !== projectStamp(data)) {
          selected.set(null);
          throw Error("MCP 授权已变化，请重新选择项目");
        }
        openedStamp = stamp(data);
        draft.set({
          enabled: !!data.enabled,
          write: !!data.write,
          execute: !!data.execute,
          remember: !!data.remember,
          projects: [...(selected() ?? data.projects)],
          rotate,
        });
        editing.set(true);
      }
      if (action === "reveal" || action === "copy") {
        if (
          !data.enabled ||
          typeof data.token !== "string" ||
          !data.token ||
          typeof data.endpoint !== "string"
        )
          throw Error("本机 MCP 配置尚不可用");
        if (action === "copy") {
          if (
            !previous ||
            !shown() ||
            previous.token !== data.token ||
            previous.endpoint !== data.endpoint
          )
            throw Error("连接配置已变更，请重新查看");
          await Clipboard.write({ text: clientConfiguration(client(), data) });
          w.say("已复制配置");
        } else shown.set({ token: data.token, endpoint: data.endpoint });
      }
    } catch (e) {
      if (active() && ticket === seq) {
        shown.set(null);
        problem.set((e as Error).message);
      }
    } finally {
      if (active() && ticket === seq) {
        pendingKeyRead = false;
        loading.set(false);
      }
    }
  }
  void read("status");
  effect(() => {
    if (appLifecycle() === "background" && pendingKeyRead) {
      seq++;
      pendingKeyRead = false;
      loading.set(false);
    }
    const status = w.mcp();
    if (status) config.set(status);
    if (
      !status?.enabled ||
      w.mcpUnavailable() ||
      appLifecycle() === "background"
    )
      shown.set(null);
  });
  effect(() => {
    const visible = shown();
    if (!visible) return;
    let checking = false;
    const interval = setInterval(async () => {
      if (checking || shown() !== visible || !active()) return;
      checking = true;
      try {
        const latest = await w.api("/mcp/config");
        if (
          active() &&
          shown() === visible &&
          (!latest.enabled ||
            latest.token !== visible.token ||
            latest.endpoint !== visible.endpoint)
        )
          shown.set(null);
      } catch {
        if (active() && shown() === visible) shown.set(null);
      } finally {
        checking = false;
      }
    }, 3500);
    cleanup(() => clearInterval(interval));
  });
  const change = (key: string, value: any) =>
    draft.set({ ...draft(), [key]: value });
  const close = () => {
    editing.set(false);
    draft.set({});
    openedStamp = "";
    setTimeout(() => {
      if (active()) opener?.focus();
    }, 0);
  };
  async function save() {
    const data = await w.api("/mcp/config");
    if (!active() || !editing() || stamp(data) !== openedStamp)
      throw Error("MCP 授权已变化，请重新打开配置");
    const applied = await w.api("/mcp/config", "POST", draft());
    if (active()) {
      shown.set(null);
      selected.set(null);
      publish(applied);
      w.say(applied.enabled ? "已保存 MCP 授权" : "MCP 已关闭，令牌已撤销");
    }
  }
  const card = () => ({
    padding: 20,
    gap: 16,
    backgroundColor: colors().panel,
    borderRadius: 8,
  });
  const stepSize = 28;
  const stepGap = 10;
  const step = (number: string, title: string) => (
    <View style={{ ...row, gap: stepGap, flex: 1, minWidth: 165 }}>
      <View
        style={{
          width: stepSize,
          height: stepSize,
          flexShrink: 0,
          borderRadius: stepSize / 2,
          borderWidth: 1,
          borderColor: colors().mark,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Label size={13} tabular>{number}</Label>
      </View>
      <Label size={16} bold wrap style={{ flexShrink: 1, minWidth: 0 }}>
        {title}
      </Label>
    </View>
  );
  return (
    <View style={{ gap: 20 }}>
      <Label color={colors().muted} wrap style={{ marginBottom: 6 }}>
        让本地 AI 编程工具读取项目与接口，或将 AI 编程工具生成的接口同步到
        Locapi。
      </Label>
      <View
        style={{
          ...row,
          gap: 8,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderWidth: 1,
          borderColor: colors().edge,
          backgroundColor: colors().subtle,
        }}
      >
        <Glyph name="info" size={14} />
        <Label wrap style={{ flex: 1 }}>
          仅在本机运行。使用 MCP 时请保持 Locapi 处于打开状态。
        </Label>
      </View>
      <View
        style={{
          ...card(),
          backgroundColor: colors().soft,
          borderWidth: 1,
          borderColor: colors().edge,
        }}
      >
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          {step("1", "开启 MCP 服务")}
          <If
            when={config()}
            else={<InlineSkeleton width={72} height={14} label="读取中…" />}
          >
            {() => (
              <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                <Badge
                  label={config()!.enabled ? "已开启" : "已关闭"}
                  tone={config()!.enabled ? "success" : "neutral"}
                  dot
                />
                <If when={config()!.enabled}>
                  {() => (
                    <>
                      <If when={!config()!.write && !config()!.execute}>
                        {() => <Badge label="只读" tone="info" />}
                      </If>
                      <If when={Boolean(config()!.write)}>
                        {() => <Badge label="允许写入" tone="warning" />}
                      </If>
                      <If when={Boolean(config()!.execute)}>
                        {() => <Badge label="允许执行" tone="warning" />}
                      </If>
                    </>
                  )}
                </If>
              </View>
            )}
          </If>
          <Toggle
            label="本机 MCP 服务"
            checked={!!config()?.enabled}
            disabled={
              loading() || w.mcpToggling() || !config() || w.mcpUnavailable()
            }
            change={(v) => w.act(() => w.toggleMcp(v))}
          />
        </View>
        <View style={{ paddingLeft: stepSize + stepGap, gap: 12 }}>
          <Label wrap color={colors().muted}>
            控制本机 MCP
            服务的启停。服务关闭后，客户端配置仍可保留，重新开启后请更新连接密钥。
          </Label>
          <Label wrap size={12} color={colors().muted}>
            {"最近活动 · " +
              (w.mcpUnavailable() ? "状态不可用" : recentActivity(config()))}
          </Label>
        </View>
      </View>
      <View style={card()}>
        {step("2", "授权项目")}
        <View style={{ paddingLeft: stepSize + stepGap, gap: 12 }}>
          <Label wrap color={colors().muted}>
            选择允许 AI 客户端访问的项目。保存时可确认读写和执行权限。
          </Label>
          <View style={{ gap: 2 }}>
            <Each
              of={w.projects().filter((v) => !v.archived && !v.error)}
              key={(v) => v.id}
            >
              {(item) => (
                <Check
                  size={16}
                  label={item().name}
                  checked={projects().includes(item().id)}
                  disabled={!config() || loading()}
                  onChange={(v) => {
                    if (!selected()) selectionStamp = projectStamp(config()!);
                    selected.set(
                      v
                        ? [...projects(), item().id]
                        : projects().filter((id) => id !== item().id),
                    );
                  }}
                  style={{ minHeight: 28, gap: 8 }}
                >
                  <Label wrap style={{ flexShrink: 1 }}>
                    {item().name}
                  </Label>
                </Check>
              )}
            </Each>
          </View>
          <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
            <Button
              label="保存授权设置"
              title="配置授权"
              id="mcp-native-permissions"
              primary
              disabled={loading()}
              style={{ height: 32, minWidth: 118 }}
              bind={(v) => (opener = v)}
              onPress={() => void read("edit")}
            />
            <If when={selected()}>
              {() => (
                <Button label="重置选择" onPress={() => selected.set(null)} />
              )}
            </If>
          </View>
        </View>
      </View>
      <View style={card()}>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          {step("3", "连接 AI 客户端")}
          <Button
            id="mcp-rotate-setup"
            label="重新生成连接密钥"
            style={{ minWidth: 146, height: 32 }}
            outline
            disabled={loading()}
            onPress={() => void read("edit", true)}
          />
        </View>
        <View style={{ paddingLeft: stepSize + stepGap, gap: 12 }}>
          <Label wrap color={colors().muted}>
            使用时请保持 Locapi 打开，并开启 MCP 服务。
          </Label>
          <UnderlineTabs
            label="MCP 客户端"
            items={mcpClients.map((key, index) => ({
              key,
              label: key,
              id: "mcp-client-" + index,
            }))}
            value={client()}
            onChange={client.set}
            height={40}
            fontSize={14}
            gap={0}
            tabPadding={8}
          />
          <If when={client() === "DeepSeek Harness"}>
            <Label wrap size={12} color={colors().muted}>
              将 servers 合并到 MCP 管理器的 config 中。请在本地管理凭据。
            </Label>
          </If>
          <Label
            wrap
            style={{
              fontFamily: shown() ? codeFontFamily : uiFontFamily,
              padding: 8,
              backgroundColor: colors().soft,
            }}
          >
            {shown()
              ? clientConfiguration(client(), shown() as any)
              : "连接密钥默认隐藏。点击“查看本机配置”后才显示。"}
          </Label>
          <View
            style={{ ...row, alignItems: "stretch", flexWrap: "wrap", gap: 10 }}
          >
            <View style={helpCard()}>
              <Label bold wrap>
                让 AI 编程助手帮你配置
              </Label>
              <Label wrap color={colors().muted} style={{ flexGrow: 1 }}>
                把说明粘贴到所选客户端。连接密钥用占位符代替，由你在本机填写。
              </Label>
              <Button
                id="mcp-copy-instructions"
                label="复制给 AI 配置"
                icon="copy-request"
                outline
                style={{ alignSelf: "flex-start" }}
                disabled={
                  !config()?.enabled ||
                  !config()?.endpoint ||
                  loading() ||
                  w.mcpUnavailable()
                }
                onPress={() =>
                  w.act(() =>
                    copyHelp(
                      clientSetupInstructions(client(), config()!.endpoint),
                    ),
                  )
                }
              />
            </View>
            <View style={helpCard()}>
              <Label bold>自己手动配置</Label>
              <Label wrap color={colors().muted} style={{ flexGrow: 1 }}>
                在本机查看并复制配置，添加到客户端。请妥善保管连接密钥。
              </Label>
              <View style={{ ...row, flexWrap: "wrap", gap: 7 }}>
                <Button
                  id="mcp-view-client"
                  label={shown() ? "隐藏配置" : "查看本机配置"}
                  outline
                  disabled={!config()?.enabled || (loading() && !shown())}
                  onPress={() => {
                    if (shown()) {
                      seq++;
                      pendingKeyRead = false;
                      shown.set(null);
                      loading.set(false);
                    } else void read("reveal");
                  }}
                />
                <Button
                  id="mcp-copy-client"
                  label="复制配置"
                  outline
                  disabled={!shown() || loading()}
                  onPress={() => void read("copy")}
                />
              </View>
            </View>
          </View>
        </View>
      </View>
      <View style={card()}>
        {step("4", "连接后，试试这些任务")}
        <View style={{ paddingLeft: stepSize + stepGap, gap: 10 }}>
          <Label wrap color={colors().muted}>
            复制任务指令后，可在 AI 编程助手中选择已授权的项目。
          </Label>
          <Each of={taskExamples} key={(task) => task.title}>
            {(task, index) => (
              <View
                style={{
                  ...row,
                  flexWrap: "wrap",
                  gap: 12,
                  padding: 16,
                  borderWidth: 1,
                  borderRadius: cornerRadius,
                  borderColor: colors().edge,
                  backgroundColor: colors().surface,
                }}
              >
                <View style={{ flex: 1, minWidth: 186, gap: 6 }}>
                  <Label bold wrap>
                    {caption(task().title)}
                  </Label>
                  <Label wrap size={13} color={colors().muted}>
                    {caption(task().detail)}
                  </Label>
                </View>
                <Button
                  id={"mcp-copy-task-" + index()}
                  label="复制任务指令"
                  icon="copy-request"
                  outline
                  onPress={() => w.act(() => copyHelp(task().instruction))}
                />
              </View>
            )}
          </Each>
        </View>
      </View>
      <View style={card()}>
        <View
          style={{
            ...row,
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Label bold>stdio 独立授权方式</Label>
          <Button
            label={caption("复制命令")}
            icon="copy-request"
            size={12}
            outline
            style={{ height: 26, paddingHorizontal: 8 }}
            onPress={() => {
              void Clipboard.write({
                text: "node src/mcp.mjs --project " + owner,
              });
              w.say("已复制命令");
            }}
          />
        </View>
        <If when={config()?.dataRoot}>
          {() => (
            <Label wrap size={12} color={colors().secondary}>
              {"LOCAL_API_DATA · " + config()!.dataRoot}
            </Label>
          )}
        </If>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: cornerRadius,
            borderWidth: 1,
            borderColor: colors().line,
            backgroundColor: colors().subtle,
          }}
        >
          <CodePreview
            label="MCP 启动命令"
            language="bash"
            value={"node src/mcp.mjs --project " + owner}
            style={{ backgroundColor: "transparent" }}
            styles={{ content: { padding: 0 } }}
          />
        </View>
        <Label wrap size={12} color={colors().muted}>
          需要写入时添加 --write，需要执行时同时添加 --write 和 --execute。
        </Label>
      </View>
      <ProjectMCPDatabase w={w} config={config()} />
      <If when={problem()}>
        {() => (
          <View style={{ gap: 4 }}>
            <Label color={colors().red} wrap>
              {problem()}
            </Label>
            <Button
              label="重新读取"
              outline
              onPress={() => void read("status")}
            />
          </View>
        )}
      </If>
      <If when={editing()}>
        {() => (
          <ProjectDialog
            settingsForm
            title="配置 MCP 授权"
            save={save}
            close={close}
            height={495}
          >
            <Each
              of={
                [
                  [
                    "enabled",
                    "开启本机 MCP 服务",
                    "仅在本机回环地址提供服务，不会暴露到外部网络",
                  ],
                  [
                    "write",
                    "允许写入项目",
                    "授权 AI 修改已勾选项目中的接口、目录与文档",
                  ],
                  [
                    "execute",
                    "允许执行请求",
                    "高权限：授权 AI 发起实际网络请求并返回结果",
                  ],
                  [
                    "remember",
                    "记住本机授权",
                    "下次启动应用时自动恢复上述本机授权状态",
                  ],
                  [
                    "rotate",
                    "轮换连接密钥",
                    "立即作废现有令牌，需重新复制配置给已连接客户端",
                  ],
                ] as const
              }
            >
              {(f) => (
                <SettingRow label={f()[1]} description={f()[2]}>
                  <Toggle
                    label={f()[1]}
                    checked={!!draft()[f()[0]]}
                    activeColor={
                      f()[0] === "rotate" ? colors().amber : undefined
                    }
                    change={(v) => change(f()[0], v)}
                  />
                </SettingRow>
              )}
            </Each>
            <If when={Boolean(draft().rotate)}>
              {() => (
                <Callout
                  tone="warning"
                  message="保存后将立即作废旧连接密钥，已连接的 AI 客户端需更新配置后才能继续访问。"
                />
              )}
            </If>
            <Label bold>{caption("授权项目")}</Label>
            <Each
              of={w.projects().filter((p) => !p.archived && !p.error)}
              key={(v) => v.id}
            >
              {(item) => (
                <SettingRow label={item().name}>
                  <Toggle
                    label={item().name}
                    checked={draft().projects?.includes(item().id)}
                    change={(v) =>
                      change(
                        "projects",
                        v
                          ? [...draft().projects, item().id]
                          : draft().projects.filter(
                              (id: string) => id !== item().id,
                            ),
                      )
                    }
                  />
                </SettingRow>
              )}
            </Each>
          </ProjectDialog>
        )}
      </If>
    </View>
  );
}
