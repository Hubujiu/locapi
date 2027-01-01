import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, signal } from "nsh";
import { Button, Choice, Field, Label, colors, row } from "./controls";
import { DatabaseConnectionFields } from "./database/Database";
import {
  databaseChoices,
  engineInfo,
  newConnection,
  readConnection,
  readGrants,
  type Engine,
  type Grant,
} from "./database/database-form";
import { ProjectDialog } from "./ProjectDialog";
import { SettingRow, Toggle } from "./components/SettingRow";
import type { RecordData, Workspace } from "./workspace";

type ListedGrant = Pick<Grant, "id" | "type" | "name"> & { bindingId?: string };
function listed(value: unknown): ListedGrant[] {
  return readGrants(value).map((grant: Grant & { bindingId?: string }) => ({
    id: grant.id,
    type: grant.type,
    name: grant.name,
    ...(typeof grant.bindingId === "string" && { bindingId: grant.bindingId }),
  }));
}

export function ProjectMCPDatabase(p: {
  w: Workspace;
  config: RecordData | null;
}) {
  const w = p.w,
    projectId = w.project()!.id;
  const path = w.projectPath() + "/mcp-database-connections";
  const grants = signal<ListedGrant[]>([]),
    ready = signal(false),
    busy = signal(false);
  const editing = signal(false),
    notice = signal("");
  const connection = signal(newConnection()),
    name = signal(""),
    binding = signal(""),
    consent = signal(false);
  const capabilities = signal<RecordData>({});
  let active = true,
    generation = 0,
    previous = "";
  const allowed = () => {
    const config = p.config;
    return (
      !w.mcpUnavailable() &&
      w.project()?.id === projectId &&
      config?.enabled === true &&
      config.write === true &&
      config.execute === true &&
      Number.isSafeInteger(config.databaseGrantEpoch) &&
      config.databaseGrantEpoch >= 0 &&
      Array.isArray(config.projects) &&
      config.projects.includes(projectId)
    );
  };
  const authority = () =>
    JSON.stringify([
      allowed(),
      p.config?.databaseGrantEpoch,
      p.config?.endpoint,
      w.serviceInstance(),
    ]);
  const current = (ticket: number) =>
    active && ticket === generation && allowed() && previous === authority();
  function clearDraft() {
    editing.set(false);
    connection.set(newConnection());
    name.set("");
    binding.set("");
    consent.set(false);
  }
  async function load(ticket: number) {
    try {
      const result = listed(await w.api(path));
      if (current(ticket)) {
        grants.set(result);
        ready.set(true);
      }
    } catch {
      if (current(ticket)) {
        ready.set(false);
        grants.set([]);
        notice.set("授权列表未能读取。请刷新列表后再操作。");
      }
    } finally {
      if (current(ticket)) busy.set(false);
    }
  }
  function refresh() {
    if (!allowed() || busy()) return;
    busy.set(true);
    ready.set(false);
    notice.set("");
    void load(++generation);
  }
  cleanup(() => {
    active = false;
    generation++;
  });
  effect(() => {
    const key = authority();
    if (key === previous) return;
    previous = key;
    const ticket = ++generation;
    clearDraft();
    grants.set([]);
    ready.set(false);
    notice.set("");
    busy.set(!!allowed());
    if (allowed()) void load(ticket);
  });
  void w
    .api("/database-capabilities")
    .then((value) => {
      if (active && value) capabilities.set(value);
    })
    .catch(() => {});
  async function mutate(method: "POST" | "DELETE", input: RecordData) {
    if (!active || !allowed() || !ready() || busy() || previous !== authority())
      return;
    const ticket = ++generation;
    busy.set(true);
    ready.set(false);
    notice.set("");
    try {
      const receipt = await w.api(path, method, input);
      if (method === "POST") listed([receipt]);
      else if (receipt?.revoked !== true) throw Error();
      if (current(ticket))
        notice.set(method === "POST" ? "已授权此连接。" : "已撤销此连接。");
    } catch {
      if (current(ticket)) notice.set("操作回执未确认。请核对最新授权列表。");
    } finally {
      if (current(ticket)) await load(ticket);
    }
  }
  async function create() {
    if (!consent() || !editing() || !allowed() || !name().trim()) return false;
    const form = connection();
    if (form.type === "sqlite" && !form.filename.trim())
      throw Error("请输入 SQLite 文件路径");
    if (form.type !== "sqlite" && !form.host.trim()) throw Error("请输入主机");
    const data = readConnection(form, capabilities());
    if (!form.port.trim()) delete data.port;
    else if (!Number.isInteger(data.port) || data.port < 1 || data.port > 65535)
      throw Error("端口须为 1 至 65535 的整数");
    data.name = name().trim();
    if (binding()) data.bindingId = binding();
    // The parent tracks the pending grant and reconciles its receipt.
    void mutate("POST", data);
    return true;
  }
  return (
    <View
      style={{
        padding: 14,
        gap: 10,
        borderWidth: 1,
        borderColor: colors().line,
        borderRadius: cornerRadius,
      }}
    >
      <Label bold size={16}>
        MCP 数据库临时授权
      </Label>
      <Label wrap>
        {allowed()
          ? "授权仅对本项目的 MCP 客户端生效。更改 MCP 授权或重启服务后连接失效。"
          : "请先开启本机 MCP 服务，并为当前项目授予写入和执行权限。"}
      </Label>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <Button
          id="mcp-db-add"
          label="新增数据库授权"
          outline
          disabled={!allowed() || !ready() || busy()}
          onPress={() => {
            clearDraft();
            editing.set(true);
          }}
        />
        <Button
          id="mcp-db-refresh"
          label="刷新授权列表"
          outline
          disabled={!allowed() || busy()}
          onPress={refresh}
        />
      </View>
      <If when={notice()}>{() => <Label wrap>{notice()}</Label>}</If>
      <If when={allowed() && ready() && !grants().length}>
        {() => (
          <Label color={colors().muted}>当前项目暂无 MCP 数据库授权。</Label>
        )}
      </If>
      <Each of={grants()} key={(g) => g.id}>
        {(g) => (
          <View style={{ ...row, gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Label wrap>{g().name + " · " + engineInfo(g().type)[0]}</Label>
              <Label wrap color={colors().muted}>
                {g().id + (g().bindingId ? " · 绑定 " + g().bindingId : "")}
              </Label>
            </View>
            <Button
              id={"mcp-db-revoke-" + g().id}
              label="撤销授权"
              outline
              disabled={!allowed() || !ready() || busy()}
              onPress={() => void mutate("DELETE", { id: g().id })}
            />
          </View>
        )}
      </Each>
      <If when={editing()}>
        {() => (
          <ProjectDialog
            title="新增 MCP 数据库授权"
            submitLabel="授权连接"
            height={580}
            close={clearDraft}
            save={create}
            canSave={
              allowed() && ready() && !busy() && !!name().trim() && consent()
            }
          >
            <Field
              id="mcp-db-name"
              label="连接名称"
              placeholder="连接名称"
              maxLength={100}
              value={name()}
              change={(v) => {
                name.set(v);
                consent.set(false);
              }}
            />
            <SettingRow label="数据库类型">
              <Choice
                label="MCP 数据库类型"
                value={connection().type}
                options={databaseChoices(capabilities())}
                change={(v) => {
                  connection.set(newConnection(v as Engine));
                  binding.set("");
                  consent.set(false);
                }}
              />
            </SettingRow>
            <If
              when={w
                .project()
                ?.settings?.apipostDatabases?.some(
                  (item: RecordData) => item.type === connection().type,
                )}
            >
              {() => (
                <SettingRow label="原生导入连接绑定">
                  <Choice
                    customNames label="原生导入连接绑定"
                    value={binding()}
                    options={[
                      { value: "", label: "不绑定" },
                      ...(w.project()?.settings?.apipostDatabases || [])
                        .filter((v: RecordData) => v.type === connection().type)
                        .map((v: RecordData) => ({
                          value: v.id,
                          label: v.name || v.id,
                        })),
                    ]}
                    change={(v) => {
                      binding.set(v);
                      consent.set(false);
                    }}
                  />
                </SettingRow>
              )}
            </If>
            <DatabaseConnectionFields
              connection={connection}
              idPrefix="mcp-db"
              change={(patch) => {
                connection.set({ ...connection(), ...patch });
                consent.set(false);
              }}
            />
            <Label wrap>
              查询结果可进入客户端、变量、HTTP
              请求和历史。手动数据库调试使用独立授权。
            </Label>
            <SettingRow label="允许本项目 MCP 客户端读取查询结果">
              <Toggle
                label="允许本项目 MCP 客户端读取查询结果"
                checked={consent()}
                change={consent.set}
              />
            </SettingRow>
          </ProjectDialog>
        )}
      </If>
    </View>
  );
}
