import { Scroll, View, signal, cleanup } from "nsh";
import { Button, Field, Label, Choice, colors, row } from "../controls";
import { EmptyState, RadioOption, RadioOptionGroup } from "../primitives";
import { UnderlineTabs } from "../UnderlineTabs";
import { SidebarOption } from "../components/SidebarOption";
import { DatabaseConnectionFields, pickSSHKey } from "./Database";
import {
  supportsSSH,
  databaseChoices,
  engineInfo,
  newConnection,
  readConnection,
  readGrants,
  type Engine,
  type Connection,
} from "./database-form";
import { ShareWindow } from "../ShareWindow";
import { confirmDialog } from "../ConfirmDialog";
import type { Workspace, RecordData } from "../workspace";

import { TableRowsSkeleton } from "../Skeleton";
import { cornerRadius } from "../theme";
export type DatabaseContext = {
  w: Workspace;
  connections: RecordData[];
  refresh: (list: RecordData[]) => void;
  owns: () => boolean;
};
function ConnectionDialog(
  p: DatabaseContext & { close: () => void; stacked?: boolean },
) {
  const ssh = signal(false);
  const w = p.w,
    base = signal<Connection>({
      ...newConnection("mysql"),
      host: "",
      port: "3306",
    }),
    profiles = signal(new Map<string, Connection>()),
    selected = signal(""),
    environments = () => [
      { id: "", name: "默认配置" },
      ...(w.project()?.environments || []),
    ],
    inherited = () => !!selected() && !profiles().has(selected()),
    form = () => profiles().get(selected()) ?? base(),
    name = signal(""),
    note = signal(""),
    caps = signal<RecordData>({}),
    busy = signal(false),
    message = signal("");
  // Keep inactive drafts local to this dialog. Only active profiles are submitted.
  const drafts = new Map<string, Connection>();
  function configureEnvironment(custom: boolean) {
    const id = selected();
    if (!id || custom === profiles().has(id)) return;
    const next = new Map(profiles());
    if (custom) next.set(id, drafts.get(id) ?? { ...base() });
    else {
      drafts.set(id, form());
      next.delete(id);
    }
    profiles.set(next);
    ssh.set(false);
    message.set("");
  }
  let live = true;
  const controller = new AbortController();
  cleanup(() => {
    live = false;
    controller.abort();
  });
  const current = () => live && p.owns();
  function updateProfile(patch: Partial<Connection>) {
    const next = { ...form(), ...patch };
    if (selected()) profiles.set(new Map(profiles()).set(selected(), next));
    else base.set(next);
    message.set("");
  }
  async function chooseKey() {
    if (busy() || !current()) return;
    const owner = form(), id = selected();
    const active = () => current() && !busy() && ssh() && selected() === id && form() === owner;
    const value = await pickSSHKey(active);
    if (value && active()) updateProfile({ privateKey: value });
  }
  w.act(async () => {
    const result = await w.api("/database-capabilities");
    if (current()) caps.set(result);
  });
  async function save(dismiss?: () => void) {
    if (busy() || !current()) return;
    busy.set(true);
    message.set("");
    try {
      const config = readConnection(dismiss ? base() : form(), caps());
      const environmentConfigs = dismiss
        ? Array.from(profiles(), ([environmentId, profile]) => ({
            environmentId,
            config: readConnection(profile, caps()),
          }))
        : [];
      const path = w.projectPath();
      if (!dismiss) {
        const result = await w.api(
          path + "/database-test",
          "POST",
          config,
          controller.signal,
        );
        if (current()) message.set(result.connected ? "连接成功" : "连接失败");
        return;
      }
      if (!name().trim()) throw Error("请输入数据库名称");
      const answer = await confirmDialog.show({
        title: "授权只读会话连接",
        description:
          "允许本项目使用「" +
          name().trim() +
          "」进行只读查询？结果可进入变量、HTTP 请求、控制台和历史。凭据仅在本次应用会话内保存。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "grant", label: "确认授权" },
        ],
      });
      if (answer.action !== "grant" || !current()) return;
      const value = await w.api(path + "/database-connections", "POST", {
        ...config,
        ...(environmentConfigs.length ? { environmentConfigs } : {}),
        name: name().trim(),
        ...(note().trim() ? { description: note().trim() } : {}),
      });
      if (current()) {
        p.refresh([...p.connections, value]);
        dismiss();
      }
    } catch (e) {
      if (current()) message.set((e as Error).message);
    } finally {
      if (current()) busy.set(false);
    }
  }
  return (
    <ShareWindow
      stacked={p.stacked}
      title="数据库连接"
      width={600}
      height={inherited() ? 468 : selected() ? 688 : 650}
      form
      close={p.close}
      action="确定"
      submitDisabled={busy()}
      submit={(dismiss) => void save(dismiss)}
      footerTools={
        <Button
          label="测试连接"
          disabled={busy()}
          onPress={() => void save()}
        />
      }
    >
      <View style={{ ...row }}>
        <View style={{ ...row, width: 135, gap: 4 }}>
          <Label color={colors().red}>*</Label>
          <Label>名称</Label>
        </View>
        <Field
          id="grant-name"
          label="数据库名称"
          value={name()}
          maxLength={100}
          change={name.set}
          placeholder="请输入数据库名称"
          style={{ flex: 1, borderRadius: 4 }}
        />
      </View>
      <View style={{ ...row }}>
        <Label style={{ width: 135 }}>说明</Label>
        <Field
          label="说明"
          value={note()}
          maxLength={240}
          change={note.set}
          style={{ flex: 1, borderRadius: 4 }}
        />
      </View>
      <View style={{ ...row }}>
        <View style={{ ...row, width: 135, gap: 4 }}>
          <Label color={colors().red}>*</Label>
          <Label>数据库类型</Label>
        </View>
        <Choice
          id="grant-engine"
          label="数据库类型"
          value={form().type}
          options={databaseChoices(caps())}
          change={(value) => {
            const type = value as Engine;
            ssh.set(false);
            drafts.clear();
            profiles.set(new Map());
            selected.set("");
            base.set({
              ...newConnection(type),
              host: "",
              port: engineInfo(type)[2],
            });
            message.set("");
          }}
          bordered
          style={{ flex: 1, height: 32, borderRadius: 4 }}
        />
      </View>
      <View style={{ ...row }}>
        <Label style={{ width: 135 }}>连接配置</Label>
        <Label
          wrap
          style={{ flex: 1, padding: 12, backgroundColor: colors().panel }}
          size={12}
        >
          未单独配置的环境使用默认配置。用户名、密码和私钥仅保存在当前会话中，重启后需要重新授权。
        </Label>
      </View>
      <View
        style={{
          flexDirection: "row",
          borderColor: colors().line,
          borderWidth: 1,
          borderRadius: 4,
          minHeight: inherited() ? 126 : 284,
        }}
      >
        <Scroll
          contentStyle={{ gap: 5, padding: 7 }}
          style={{
            width: 132,
            flexShrink: 0,
            alignSelf: "stretch",
            backgroundColor: colors().panel,
            borderRightWidth: 1,
            borderColor: colors().line,
            borderRadius: 4,
          }}
        >
          <Each of={environments()} key={(v) => v.id}>
            {(env) => (
              <SidebarOption
                compact
                id={"db-profile-" + (env().id || "default")}
                label={env().name}
                icon={env().id ? "env-manage" : "database"}
                selected={selected() === env().id}
                disabled={busy()}
                onPress={() => {
                  selected.set(env().id);
                  ssh.set(false);
                  message.set("");
                }}
              />
            )}
          </Each>
        </Scroll>
        <View
          style={{
            flex: 1,
            minWidth: 0,
            gap: 9,
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <If when={!!selected()}>
            {() => (
              <RadioOptionGroup label="环境连接配置" style={{ gap: 16 }}>
                <RadioOption
                  label="使用默认配置"
                  checked={inherited()}
                  disabled={busy()}
                  onSelect={() => configureEnvironment(false)}
                />
                <RadioOption
                  label="单独配置"
                  checked={!inherited()}
                  disabled={busy()}
                  onSelect={() => configureEnvironment(true)}
                />
              </RadioOptionGroup>
            )}
          </If>
          <If when={!inherited()}>
            {() => (
              <>
                <UnderlineTabs
                  label="数据库连接方式"
                  items={
                    form().type !== "sqlite"
                      ? [
                          { key: "general", label: "常规" },
                          { key: "ssh", label: "SSH", disabled: !supportsSSH(form().type) },
                        ]
                      : [{ key: "general", label: "常规" }]
                  }
                  value={ssh() ? "ssh" : "general"}
                  onChange={(key) => ssh.set(key === "ssh")}
                  height={38}
                  gap={8}
                  tabPadding={8}
                  fontSize={14}
                />
                <DatabaseConnectionFields
                  tab={ssh() ? "ssh" : "general"}
                  connection={form}
                  idPrefix="db"
                  locked={busy()}
                  pickKey={() => w.act(chooseKey)}
                  change={updateProfile}
                />
              </>
            )}
          </If>
        </View>
      </View>
      <If when={!!message()}>
        {() => (
          <Label
            wrap
            color={message() === "连接成功" ? colors().green : colors().red}
          >
            {message()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function DatabaseEmptyMenu() {
  return (
    <EmptyState
      compact
      icon="body-empty"
      iconSize={32}
      iconColor={colors().edge}
      title="暂无数据"
      titleColor={colors().muted}
      style={{ paddingVertical: 10 }}
    />
  );
}

export function DatabaseManager(p: {
  w: Workspace;
  creating?: boolean;
  setCreating?: (value: boolean) => void;
  back?: () => void;
}) {
  const w = p.w,
    owner = w.project()?.id;
  const entries = signal<RecordData[]>([]),
    loading = signal(true),
    error = signal("");
  let live = true;
  cleanup(() => {
    live = false;
  });
  const owns = () => live && w.project()?.id === owner;
  async function load() {
    loading.set(true);
    error.set("");
    try {
      const grants = readGrants(
        await w.api(w.projectPath() + "/database-connections"),
      );
      if (owns()) entries.set(grants);
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    } finally {
      if (owns()) loading.set(false);
    }
  }
  void load();
  return (
    <DatabaseList
      w={w}
      connections={entries()}
      owns={owns}
      refresh={entries.set}
      creating={p.creating}
      setCreating={p.setCreating}
      back={p.back}
      loading={loading()}
      error={error()}
      retry={() => void load()}
    />
  );
}

export function DatabaseManagerDialog(
  p: DatabaseContext & { close: () => void },
) {
  return (
    <ShareWindow
      title="数据库管理"
      titleInContent
      closeOnly
      width={880}
      height={552}
      form
      close={p.close}
      action="关闭"
      submit="close"
    >
      <DatabaseList
        w={p.w}
        owns={p.owns}
        connections={p.connections}
        refresh={p.refresh}
        stacked
      />
    </ShareWindow>
  );
}

function DatabaseList(
  p: DatabaseContext & {
    stacked?: boolean;
    creating?: boolean;
    setCreating?: (value: boolean) => void;
    back?: () => void;
    loading?: boolean;
    error?: string;
    retry?: () => void;
  },
) {
  const local = signal(false),
    adding = () => p.creating ?? local(),
    setAdding = (value: boolean) =>
      p.setCreating ? p.setCreating(value) : local.set(value);
  const w = p.w;
  const columns = {
    display: "grid" as const,
    gridTemplateColumns: "1fr 1fr 1fr 88px",
    paddingHorizontal: 12,
    minHeight: 40,
    alignItems: "center" as const,
  };
  async function revoke(entry: RecordData) {
    const answer = await confirmDialog.show({
      title: "撤销授权",
      description: "撤销「" + entry.name + "」的只读会话授权？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "revoke", label: "撤销", role: "destructive" },
      ],
    });
    if (answer.action !== "revoke" || !p.owns()) return;
    await w.api(w.projectPath() + "/database-connections", "DELETE", {
      id: entry.id,
    });
    if (p.owns()) p.refresh(p.connections.filter((v) => v.id !== entry.id));
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ ...row, justifyContent: "flex-end", gap: 8 }}>
        <If when={p.stacked}>
          {() => (
            <Label bold size={16} style={{ marginRight: "auto" }}>
              数据库管理
            </Label>
          )}
        </If>
        <If when={!!p.back}>
          {() => (
            <Button
              label="返回数据库连接"
              onPress={p.back}
              style={{ marginRight: "auto" }}
            />
          )}
        </If>
        <Button
          id="grant-new"
          label="新建"
          primary
          style={{ minWidth: 66, height: 32 }}
          disabled={p.loading}
          onPress={() => setAdding(true)}
        />
      </View>
      <View
        role="table"
        accessibilityLabel="数据库连接列表"
        style={{
          borderColor: colors().line,
          borderWidth: 1,
          borderRadius: cornerRadius,
          overflow: "hidden",
        }}
      >
        <View
          role="row"
          style={{
            ...columns,
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Each of={["名称", "数据库类型", "说明", "操作"]}>
            {(label) => <Label color={colors().secondary}>{label()}</Label>}
          </Each>
        </View>
        <If when={p.loading}>
          {() => (
            <TableRowsSkeleton label="正在读取会话授权" rows={3} cols={4} />
          )}
        </If>
        <If when={!!p.error}>
          {() => (
            <EmptyState
              title={p.error!}
              titleColor={colors().red}
              action={<Button label="重试" outline onPress={p.retry} />}
            />
          )}
        </If>
        <If when={!p.loading && !p.error && !p.connections.length}>
          {() => (
            <EmptyState
              title="暂无数据"
              icon="body-empty"
              iconSize={38}
              titleColor={colors().muted}
              style={{ height: 160 }}
            />
          )}
        </If>
        <Each of={p.connections} key={(v) => v.id}>
          {(v) => (
            <View
              role="row"
              style={{
                ...columns,
                paddingVertical: 4,
                borderTopWidth: v().id === p.connections[0]?.id ? 0 : 1,
                borderColor: colors().line,
              }}
            >
              <Label wrap style={{ paddingRight: 8 }}>
                {v().name}
              </Label>
              <Label wrap>
                {engineInfo(v().type as Engine)?.[0] || v().type}
              </Label>
              <Label wrap style={{ paddingRight: 8 }}>
                {v().description || ""}
              </Label>
              <Button
                label="撤销"
                title={"撤销 " + v().name}
                style={{ width: 48 }}
                onPress={() => w.act(() => revoke(v()))}
              />
            </View>
          )}
        </Each>
      </View>
      <If when={adding()}>
        {() => (
          <ConnectionDialog
            w={w}
            stacked={p.stacked}
            owns={p.owns}
            refresh={p.refresh}
            connections={p.connections}
            close={() => setAdding(false)}
          />
        )}
      </If>
    </View>
  );
}
