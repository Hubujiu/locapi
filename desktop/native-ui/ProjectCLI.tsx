import { codeFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Clipboard, View, cleanup, effect, signal } from "nsh";
import { Button, Check, Glyph, Label, caption, colors, row } from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import { ProjectCLIDatabase } from "./ProjectCLIDatabase";
import { SettingRow, Toggle } from "./SettingRow";
import { InlineSkeleton } from "./Skeleton";
import { Badge, Callout } from "./primitives";
import type { RecordData, Workspace } from "./workspace";

function recentActivity(config: RecordData | null) {
  if (!config) return "读取中…";
  let latest = -Infinity;
  const records = Array.isArray(config.activities) ? config.activities : [];
  for (const record of [config.lastActivity, ...records]) {
    const values =
      record && typeof record === "object" ? [record.finishedAt, record.startedAt] : [record];
    for (const value of values) {
      if (typeof value !== "string" && typeof value !== "number") continue;
      const time = new Date(value).getTime();
      if (time > latest) latest = time;
    }
  }
  return Number.isFinite(latest) ? new Date(latest).toLocaleString() : "暂无记录";
}

export function ProjectCLI(p: { w: Workspace }) {
  const w = p.w,
    owner = w.project()!.id;
  const config = signal<RecordData | null>(null),
    editing = signal(false),
    draft = signal<RecordData>({}),
    problem = signal(""),
    loading = signal(false);
  const selected = signal<string[] | null>(null);
  let selectionStamp = "";
  const projects = (): string[] => selected() ?? config()?.projects ?? [];
  const projectStamp = (v: RecordData) =>
    JSON.stringify([v.enabled, v.projects, v.write, v.execute]);

  let live = true,
    seq = 0,
    opener: any,
    openedStamp = "";
  cleanup(() => {
    live = false;
    seq++;
  });
  const active = () => live && w.project()?.id === owner;
  const stamp = (v: RecordData) =>
    JSON.stringify([projectStamp(v), v.remember, v.databaseGrantEpoch]);
  function publish(data: RecordData) {
    if (typeof data?.enabled !== "boolean" || !Array.isArray(data.projects))
      throw Error("CLI 配置回执不完整");
    w.publishCli(data);
    config.set(w.cli());
  }
  async function read(action: "status" | "edit") {
    const ticket = ++seq;
    problem.set("");
    loading.set(true);
    try {
      const data = await w.api("/cli/config");
      if (!active() || ticket !== seq) return;
      publish(data);
      if (action === "edit") {
        if (selected() && selectionStamp !== projectStamp(data)) {
          selected.set(null);
          throw Error("CLI 授权已变化，请重新选择项目");
        }
        openedStamp = stamp(data);
        draft.set({
          enabled: !!data.enabled,
          write: !!data.write,
          execute: !!data.execute,
          remember: !!data.remember,
          projects: [...(selected() ?? data.projects)],
        });
        editing.set(true);
      }
    } catch (e) {
      if (active() && ticket === seq) problem.set((e as Error).message);
    } finally {
      if (active() && ticket === seq) loading.set(false);
    }
  }
  void read("status");
  effect(() => {
    const status = w.cli();
    if (status) config.set(status);
  });
  function change(key: string, value: any) {
    draft.set({
      ...draft(),
      [key]: value,
      ...(key === "write" && !value ? { execute: false } : {}),
    });
  }
  const command = () =>
    config()?.projects?.includes(owner) && /^[a-zA-Z0-9_-]+$/.test(owner)
      ? "locapi api list --project " + owner
      : "locapi project list";
  const close = () => {
    editing.set(false);
    draft.set({});
    openedStamp = "";
    setTimeout(() => {
      if (active()) opener?.focus();
    }, 0);
  };
  async function save() {
    const data = await w.api("/cli/config");
    if (!active() || !editing() || stamp(data) !== openedStamp)
      throw Error("CLI 授权已变化，请重新打开配置");
    const applied = await w.api("/cli/config", "POST", draft());
    if (active()) {
      selected.set(null);
      publish(applied);
      w.say(caption(applied.enabled ? "已保存 CLI 授权" : "CLI 访问已关闭"));
    }
  }
  const card = () => ({
    padding: 20,
    gap: 16,
    backgroundColor: colors().panel,
    borderRadius: 8,
  });
  const step = (number: string, title: string) => (
    <View style={{ ...row, gap: 12, flex: 1, minWidth: 185 }}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors().mark,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Label>{number}</Label>
      </View>
      <Label size={20} bold>
        {caption(title)}
      </Label>
    </View>
  );
  return (
    <View style={{ gap: 20 }}>
      <Label color={colors().muted} wrap style={{ marginBottom: 6 }}>
        {caption("让 Agent 使用 locapi 命令查看接口、同步定义和执行测试计划。")}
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
          {caption("请保持 Locapi 打开。同一系统用户下的本机程序共享以下授权。")}
        </Label>
      </View>
      <View
        style={{
          ...card(),
          backgroundColor: colors().soft,
          borderWidth: 1,
          borderColor: colors().edge,
          minHeight: 183,
        }}
      >
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          {step("1", "开启 CLI 访问")}
          <If when={config()} else={<InlineSkeleton width={72} height={14} label="读取中…" />}>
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
            label="本机 CLI 访问"
            checked={!!config()?.enabled}
            disabled={loading() || w.cliToggling() || !config() || w.cliUnavailable()}
            change={(v) => w.act(() => w.toggleCli(v))}
          />
        </View>
        <View style={{ paddingLeft: 48, gap: 18, marginTop: 10 }}>
          <Label wrap color={colors().muted}>
            {caption("关闭后立即撤销 CLI 访问。重新开启时沿用已保存的项目和权限。")}
          </Label>
          <Label wrap size={12} color={colors().muted}>
            {caption("最近活动") +
              " · " +
              caption(w.cliUnavailable() ? "状态不可用" : recentActivity(config()))}
          </Label>
        </View>
      </View>
      <View style={card()}>
        {step("2", "授权项目")}
        <View style={{ paddingLeft: 48, gap: 12 }}>
          <Label wrap color={colors().muted}>
            {caption("勾选允许访问的项目。默认只读，保存时可调整写入和执行权限。")}
          </Label>
          <View style={{ gap: 2 }}>
            <Each of={w.projects().filter((v) => !v.archived && !v.error)} key={(v) => v.id}>
              {(item) => (
                <Check
                  size={16}
                  label={item().name}
                  checked={projects().includes(item().id)}
                  disabled={!config() || loading()}
                  onChange={(v) => {
                    if (!selected()) selectionStamp = projectStamp(config()!);
                    selected.set(
                      v ? [...projects(), item().id] : projects().filter((id) => id !== item().id),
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
              id="cli-native-permissions"
              primary
              disabled={loading()}
              style={{ height: 32, minWidth: 118 }}
              bind={(v) => (opener = v)}
              onPress={() => void read("edit")}
            />
            <If when={selected()}>
              {() => <Button label="重置选择" onPress={() => selected.set(null)} />}
            </If>
          </View>
        </View>
      </View>
      <View style={card()}>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          {step("3", "使用 locapi 命令")}
          <Button
            label={caption("复制命令")}
            id="cli-copy-command"
            icon="copy-request"
            outline
            onPress={() =>
              w.act(async () => {
                await Clipboard.write({ text: command() });
                w.say(caption("已复制命令"));
              })
            }
          />
        </View>
        <View style={{ paddingLeft: 48, gap: 12 }}>
          <Label wrap color={colors().muted}>
            {config()?.binDirectory
              ? caption("将此目录加入 PATH，然后重启终端或 Agent。")
              : caption("在源码目录运行 npm link 安装 locapi，或直接使用 node src/cli.mjs。")}
          </Label>
          <If when={config()?.binDirectory}>
            {() => (
              <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                <Label wrap style={{ fontFamily: codeFontFamily, flex: 1, minWidth: 150 }}>
                  {config()!.binDirectory}
                </Label>
                <Button
                  id="cli-copy-bin"
                  label={caption("复制目录路径")}
                  outline
                  onPress={() =>
                    w.act(async () => {
                      await Clipboard.write({ text: config()!.binDirectory });
                      w.say(caption("已复制目录路径"));
                    })
                  }
                />
              </View>
            )}
          </If>
          <Label
            wrap
            style={{
              fontFamily: codeFontFamily,
              padding: 12,
              backgroundColor: colors().subtle,
              borderRadius: cornerRadius,
            }}
          >
            {command()}
          </Label>
          <Label wrap size={12} color={colors().secondary}>
            {caption(
              "告诉 Agent 使用 locapi。运行 locapi commands 查看已授权命令，用 --help 查看参数。",
            )}
          </Label>
        </View>
      </View>
      <If when={config()?.warning}>
        {() => <Callout tone="warning" message={config()!.warning} />}
      </If>
      <ProjectCLIDatabase w={w} config={config()} />
      <If when={problem()}>
        {() => (
          <View style={{ gap: 4 }}>
            <Label color={colors().red} wrap>
              {problem()}
            </Label>
            <Button label="重新读取" outline onPress={() => void read("status")} />
          </View>
        )}
      </If>
      <If when={editing()}>
        {() => (
          <ProjectDialog settingsForm title="配置 CLI 授权" save={save} close={close} height={495}>
            <Each
              of={
                [
                  ["enabled", "开启本机 CLI 访问", "仅在本机回环地址提供服务，不会暴露到外部网络"],
                  ["write", "允许写入项目", "允许新建项目、修改已授权项目的定义和环境变量"],
                  [
                    "execute",
                    "允许执行请求",
                    "需开启写入。允许发起实际网络请求、执行计划并保存结果",
                  ],
                  ["remember", "记住本机授权", "下次启动应用时自动恢复上述本机授权状态"],
                ] as const
              }
            >
              {(f) => (
                <SettingRow label={f()[1]} description={f()[2]}>
                  <Toggle
                    label={f()[1]}
                    checked={!!draft()[f()[0]]}
                    disabled={f()[0] === "execute" && !draft().write}
                    change={(v) => change(f()[0], v)}
                  />
                </SettingRow>
              )}
            </Each>

            <Label bold>{caption("授权项目")}</Label>
            <Each of={w.projects().filter((p) => !p.archived && !p.error)} key={(v) => v.id}>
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
                          : draft().projects.filter((id: string) => id !== item().id),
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
