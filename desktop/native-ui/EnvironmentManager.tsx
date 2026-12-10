import { Scroll, View, signal, windowSize } from "nsh";
import {
  variableMapsFromRows,
  variableRows,
} from "../../src/shared/variable-definitions.js";
import { validateGlobalParameters } from "../../src/shared/global-parameters.js";
import { validateProjectOperations } from "../../src/shared/project-operations.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import { Button, Choice, Field, Label, colors, row } from "./controls";
import { confirmDialog } from "./ConfirmDialog";
import { CookieLibrary } from "./CookieLibrary";
import { ProjectParameters } from "./ProjectParameters";
import { PagePagination } from "./primitives";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

type Variable = ReturnType<typeof variableRows>[number];
const globalPages = [
  { value: "cookies", label: "Cookie 管理器", icon: "cookie" },
  { value: "parameters", label: "全局请求参数", icon: "settings" },
  { value: "variables", label: "全局变量", icon: "env-manage" },
];

export function EnvironmentManager(p: { w: Workspace; close: () => void }) {
  const w = p.w;
  const config = (project: RecordData) => ({
    environments: (project.environments || []) as RecordData[],
    servers: (project.servers || []) as RecordData[],
    settings: (project.settings || {}) as RecordData,
    globalVariables: project.globalVariables || {},
    globalVariableDefinitions: project.globalVariableDefinitions || {},
  });
  const owner = w.project()!.id;
  const initial = config(w.project()!);
  let baseline = initial;
  const environments = signal(initial.environments);
  const servers = signal(initial.servers);
  const settings = signal(initial.settings);
  const defaultEnvironment =
    w.project()?.nativeMCPDefaults?.environmentId ||
    initial.environments.find((env) => env.name === "默认环境")?.id ||
    initial.environments[0]?.id;
  const defaultService =
    settings().defaultServerId ||
    w.project()?.nativeMCPDefaults?.serverId ||
    initial.servers.find((service) => service.name === "默认服务")?.id ||
    crypto.randomUUID();
  const activeEnvironment = () =>
    w
      .project()
      ?.environments?.find((env: RecordData) => env.id === w.environment())
      ?.id ||
    w.project()?.environments?.[0]?.id ||
    "";
  const page = signal(
    "environment:" + (activeEnvironment() || defaultEnvironment || ""),
  );
  const error = signal("");
  const busy = signal(false);
  const addService = signal(false);
  const serviceName = signal("");
  const vars = signal<Record<string, Variable[]>>({
    globals: variableRows(
      initial.globalVariables,
      initial.globalVariableDefinitions,
    ),
    ...Object.fromEntries(
      initial.environments.map((env) => [
        "environment:" + env.id,
        variableRows(env.variables, env.variableDefinitions),
      ]),
    ),
  });
  const touched = new Set<string>();
  const ownerMatches = () => w.project()?.id === owner;
  const environment = () =>
    environments().find((env) => page() === "environment:" + env.id);
  const environmentIndex = () => environments().indexOf(environment()!);
  const narrow = () => windowSize().width < 680;

  function updateEnvironment(id: string, patch: RecordData) {
    environments.set(
      environments().map((env) => (env.id === id ? { ...env, ...patch } : env)),
    );
  }
  function setVariables(key: string, items: Variable[]) {
    touched.add(key);
    vars.set({ ...vars(), [key]: items });
  }
  function createEnvironment(source?: RecordData) {
    const id = crypto.randomUUID();
    const key = "environment:" + id;
    environments.set([
      ...environments(),
      {
        ...source,
        id,
        name: source ? source.name + " 副本" : "新环境",
        serverUrls: { ...source?.serverUrls },
      },
    ]);
    if (source)
      setVariables(key, [...(vars()["environment:" + source.id] || [])]);
    page.set(key);
  }
  function moveEnvironment(offset: number) {
    const index = environmentIndex();
    const next = environments().slice();
    const target = index + offset;
    if (index < 0 || target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    environments.set(next);
  }
  async function remove(label: string, action: () => void) {
    const result = await confirmDialog.show({
      title: "删除" + label,
      description: "保存后应用此删除。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (result.action === "delete" && ownerMatches()) action();
  }
  function createService() {
    const name = serviceName().trim();
    if (!name) return;
    servers.set([...displayedServers(), { id: crypto.randomUUID(), name }]);
    serviceName.set("");
    addService.set(false);
  }
  const displayedServers = () =>
    servers().some((service) => service.id === defaultService)
      ? servers()
      : [{ id: defaultService, name: "默认服务" }, ...servers()];
  function setAddress(env: RecordData, service: RecordData, value: string) {
    updateEnvironment(env.id, {
      serverUrls: { ...env.serverUrls, [service.id]: value },
    });
    if (!servers().some((entry) => entry.id === service.id))
      servers.set([service, ...servers()]);
  }
  function deleteService(id: string) {
    if (
      w
        .project()
        ?.requests?.some((request: RecordData) => request.serviceId === id) ||
      Object.values(settings().folderServices || {}).includes(id)
    ) {
      error.set("此服务仍被接口或目录使用，请先解除绑定。");
      return;
    }
    void remove("服务", () => {
      servers.set(servers().filter((service) => service.id !== id));
      environments.set(
        environments().map((env) => {
          const urls = { ...env.serverUrls };
          delete urls[id];
          return { ...env, serverUrls: urls };
        }),
      );
    });
  }
  function mapVariables(
    key: string,
    variableKey: string,
    definitionKey: string,
  ) {
    if (!touched.has(key)) return {};
    const mapped = variableMapsFromRows(vars()[key] ?? []);
    return {
      [variableKey]: mapped.values,
      [definitionKey]: mapped.definitions,
    };
  }
  async function save(close: boolean) {
    if (busy() || !ownerMatches()) return;
    busy.set(true);
    error.set("");
    try {
      const project = w.project()!;
      if (!sameProjectData(config(project), baseline))
        throw Error("项目配置已变化，请关闭后重新打开环境管理。");
      validateGlobalParameters(settings().globalParameters);
      validateProjectOperations(settings().globalOperations);
      const checkedEnvironments = environments().map((env): RecordData => {
        if (!String(env.name).trim()) throw Error("环境名称不能为空");
        const serverUrls = Object.fromEntries(
          Object.entries(env.serverUrls || {}).map(([id, raw]) => {
            const value = String(raw).trim();
            if (value) {
              let url: URL | undefined;
              try {
                url = new URL(value);
              } catch {}
              if (
                !url ||
                !["http:", "https:"].includes(url.protocol) ||
                url.username ||
                url.password
              )
                throw Error(
                  env.name + " 的前置 URL 必须为不含凭据的 HTTP/HTTPS URL",
                );
            }
            return [id, value.replace(/\/$/, "")];
          }),
        );
        return {
          ...env,
          name: env.name.trim(),
          serverUrls,
          ...mapVariables(
            "environment:" + env.id,
            "variables",
            "variableDefinitions",
          ),
        };
      });
      const checkedServers = servers().map((service): RecordData => {
        if (!String(service.name).trim()) throw Error("服务名称不能为空");
        return { ...service, name: service.name.trim() };
      });
      const ids = new Set(checkedEnvironments.map((env) => env.id));
      const selected = ids.has(project.currentEnvironmentId)
        ? project.currentEnvironmentId
        : checkedEnvironments[0]?.id;
      const patch = {
        settings: {
          ...settings(),
          ...(checkedServers.some(
            (service) =>
              service.id === defaultService &&
              checkedEnvironments.some(
                (env) => !!env.serverUrls[defaultService],
              ),
          )
            ? { defaultServerId: defaultService }
            : {}),
        },
        environments: checkedEnvironments,
        servers: checkedServers,
        ...mapVariables(
          "globals",
          "globalVariables",
          "globalVariableDefinitions",
        ),
        ...(selected ? { currentEnvironmentId: selected } : {}),
        plans: (project.plans || []).map((plan: RecordData) =>
          !plan.environmentId ||
          ids.has(plan.environmentId) ||
          plan.steps?.some((step: RecordData) => step.nativeMCP !== undefined)
            ? plan
            : { ...plan, environmentId: selected },
        ),
      };
      await w.saveStagedProject(
        project,
        {
          apply: (live) => ({ ...live, ...patch }),
          verify: (saved) =>
            sameProjectData(config(saved), config({ ...project, ...patch })),
          error: "环境管理保存回执不完整，请重新加载原项目核对。",
        },
        "环境管理保存结果未确认，请重新加载原项目核对。",
      );
      if (!ownerMatches()) return;
      baseline = config(w.project()!);
      settings.set(baseline.settings);
      if (!ids.has(w.environment()) && selected) w.chooseEnvironment(selected);
      if (close) p.close();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  }

  const envChoices = () =>
    environments().map((env) => ({
      value: "environment:" + env.id,
      label: env.name || "新环境",
    }));
  const title = () =>
    globalPages.find(({ value }) => page() === value)?.label || "环境设置";
  const panel = () => ({
    borderWidth: 1,
    borderColor: colors().line,
    borderRadius: 6,
    padding: 10,
    gap: 8,
  });
  const nav = (item: { value: string; label: string; icon?: string }) => (
    <Button
      label={item.label}
      icon={item.icon}
      primary={page() === item.value}
      disabled={busy()}
      style={{ width: "100%", justifyContent: "flex-start", minHeight: 34 }}
      onPress={() => page.set(item.value)}
    />
  );

  return (
    <ShareWindow
      title={title()}
      width={920}
      height={640}
      framed
      splitEditor
      splitStyle={{
        padding: 0,
        gap: 0,
        flexDirection: narrow() ? "column" : "row",
      }}
      locked={busy()}
      close={p.close}
      action={page() === "cookies" ? undefined : "保存"}
      submit={() => void save(false)}
      secondaryAction={
        <Button label="保存并关闭" outline onPress={() => void save(true)} />
      }
    >
      <If
        when={narrow()}
        else={
          <View
            style={{
              width: 200,
              padding: 14,
              gap: 9,
              backgroundColor: colors().panel,
            }}
          >
            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ gap: 7 }}>
                <Label size={12} color={colors().secondary}>
                  全局
                </Label>
                <Each of={globalPages}>{(item) => nav(item())}</Each>
                <Label
                  size={12}
                  color={colors().secondary}
                  style={{ marginTop: 10 }}
                >
                  环境管理
                </Label>
                <Each of={envChoices()} key={(item) => item.value}>
                  {(item) => nav(item())}
                </Each>
              </View>
            </Scroll>
            <Button
              label="新建环境"
              icon="add"
              outline
              disabled={busy()}
              onPress={() => createEnvironment()}
            />
          </View>
        }
      >
        {() => (
          <View style={{ ...row, gap: 8, padding: 10 }}>
            <Choice
              label="环境管理导航"
              value={page()}
              options={[...globalPages, ...envChoices()]}
              change={page.set}
              style={{ flex: 1 }}
            />
            <Button
              label="新建环境"
              icon="add"
              onPress={() => createEnvironment()}
            />
          </View>
        )}
      </If>
      <Scroll style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 16 }}>
        <View testID="environment-manager" style={{ gap: 14 }}>
          <If when={!!error()}>
            {() => (
              <Label wrap color={colors().red}>
                {error()}
              </Label>
            )}
          </If>
          <If when={page() === "cookies" && !!activeEnvironment()}>
            {() => (
              <CookieLibrary
                w={w}
                grouped
                inline
                environment={activeEnvironment()}
                current={() => ownerMatches() && page() === "cookies"}
                close={p.close}
              />
            )}
          </If>
          <If when={page() === "parameters"}>
            {() => (
              <>
                <Label wrap color={colors().secondary}>
                  全局参数在当前项目生效，参数值可引用 {"{{变量名}}"}。
                </Label>
                <ProjectParameters
                  w={w}
                  draft={{ settings, update: settings.set }}
                />
              </>
            )}
          </If>
          <If when={page() === "variables"}>
            {() => (
              <>
                <Label wrap color={colors().secondary}>
                  全局变量可在当前项目的各环境中通过 {"{{变量名}}"} 引用。
                </Label>
                <VariableTable
                  label="全局变量"
                  rows={vars().globals ?? []}
                  change={(items) => setVariables("globals", items)}
                />
              </>
            )}
          </If>
          <If when={!!environment()}>
            {() => (
              <View style={{ gap: 10 }}>
                <Label wrap color={colors().secondary}>
                  在请求参数和接口 URL 中使用 {"{{变量名}}"} 引用环境变量。
                </Label>
                <Label bold>环境名称</Label>
                <Field
                  label="环境名称"
                  value={environment()!.name}
                  disabled={environment()!.id === defaultEnvironment}
                  change={(name) =>
                    updateEnvironment(environment()!.id, { name })
                  }
                />
                <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                  <Button
                    label="复制环境"
                    outline
                    onPress={() => createEnvironment(environment())}
                  />
                  <Button
                    title="上移环境"
                    icon="chevron-up"
                    disabled={environmentIndex() <= 0}
                    onPress={() => moveEnvironment(-1)}
                  />
                  <Button
                    title="下移环境"
                    icon="chevron-down"
                    disabled={environmentIndex() >= environments().length - 1}
                    onPress={() => moveEnvironment(1)}
                  />
                  <If when={environment()!.id !== defaultEnvironment}>
                    {() => (
                      <Button
                        label="删除环境"
                        color={colors().red}
                        onPress={() => {
                          const id = environment()!.id;
                          void remove("环境", () => {
                            environments.set(
                              environments().filter((env) => env.id !== id),
                            );
                            page.set("environment:" + defaultEnvironment);
                          });
                        }}
                      />
                    )}
                  </If>
                </View>
                <View style={{ ...row, justifyContent: "space-between" }}>
                  <Label bold>服务（前置 URL）</Label>
                  <Button
                    label="添加服务"
                    icon="add"
                    onPress={() => addService.set(!addService())}
                  />
                </View>
                <If when={addService()}>
                  {() => (
                    <View style={{ ...row, gap: 6 }}>
                      <Field
                        label="新服务名称"
                        placeholder="请输入服务名"
                        value={serviceName()}
                        change={serviceName.set}
                        style={{ flex: 1 }}
                      />
                      <Button
                        label="取消"
                        onPress={() => {
                          serviceName.set("");
                          addService.set(false);
                        }}
                      />
                      <Button
                        label="确定"
                        primary
                        disabled={!serviceName().trim()}
                        onPress={createService}
                      />
                    </View>
                  )}
                </If>
                <View style={panel()}>
                  <View style={{ ...row, gap: 8 }}>
                    <Label color={colors().secondary} style={{ flex: 1 }}>
                      服务名
                    </Label>
                    <Label color={colors().secondary} style={{ flex: 2 }}>
                      前置 URL
                    </Label>
                  </View>
                  <Each of={displayedServers()} key={(service) => service.id}>
                    {(service) => (
                      <View style={{ ...row, gap: 8 }}>
                        <Field
                          label="服务名"
                          value={service().name}
                          disabled={service().id === defaultService}
                          style={{ flex: 1 }}
                          change={(name) =>
                            servers.set(
                              servers().map((entry) =>
                                entry.id === service().id
                                  ? { ...entry, name }
                                  : entry,
                              ),
                            )
                          }
                        />
                        <Field
                          label={service().name + " 前置 URL"}
                          placeholder="https://api.example.com"
                          value={
                            environment()!.serverUrls?.[service().id] || ""
                          }
                          style={{ flex: 2 }}
                          change={(value) =>
                            setAddress(environment()!, service(), value)
                          }
                        />
                        <If when={service().id !== defaultService}>
                          {() => (
                            <Button
                              title="删除服务"
                              icon="close"
                              onPress={() => deleteService(service().id)}
                            />
                          )}
                        </If>
                      </View>
                    )}
                  </Each>
                </View>
                <VariableTable
                  label="环境变量"
                  rows={vars()[page()] ?? []}
                  change={(items) => setVariables(page(), items)}
                />
              </View>
            )}
          </If>
        </View>
      </Scroll>
    </ShareWindow>
  );
}

function VariableTable(p: {
  label: string;
  rows: Variable[];
  change: (rows: Variable[]) => void;
}) {
  const search = signal("");
  const page = signal(0);
  const pageSize = 30;
  const indices = () => {
    const needle = search().trim().toLowerCase();
    return p.rows.flatMap((item, index) =>
      !needle ||
      (item.key + " " + item.description).toLowerCase().includes(needle)
        ? [index]
        : [],
    );
  };
  const update = (index: number, patch: Partial<Variable>) =>
    p.change(
      p.rows.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  const pageIndex = () =>
    Math.min(page(), Math.floor(Math.max(0, indices().length - 1) / pageSize));
  function add() {
    search.set("");
    page.set(Math.floor(p.rows.length / pageSize));
    p.change([
      ...p.rows,
      {
        key: "",
        description: "",
        initialValue: "",
        initialExplicit: false,
        currentValue: "",
        currentSet: true,
      },
    ]);
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <Label bold>{p.label}</Label>
        <Field
          label="搜索变量名、描述"
          placeholder="搜索变量名、描述"
          value={search()}
          change={(value) => {
            search.set(value);
            page.set(0);
          }}
        />
        <Button label="新增变量" icon="add" onPress={add} />
      </View>
      <View
        style={{
          padding: 8,
          gap: 5,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: 6,
        }}
      >
        <View style={{ ...row, gap: 5 }}>
          <Label color={colors().secondary} style={{ flex: 1 }}>
            变量名
          </Label>
          <Label color={colors().secondary} style={{ flex: 1 }}>
            变量值
          </Label>
          <Label color={colors().secondary} style={{ flex: 1 }}>
            描述
          </Label>
          <View style={{ width: 28 }} />
        </View>
        <Each
          of={indices().slice(
            pageIndex() * pageSize,
            (pageIndex() + 1) * pageSize,
          )}
          key={(index) => index}
        >
          {(index) => (
            <View style={{ ...row, gap: 5 }}>
              <Field
                label="变量名"
                style={{ flex: 1 }}
                value={p.rows[index()].key}
                change={(key) => update(index(), { key })}
              />
              <Field
                label="变量值"
                style={{ flex: 1 }}
                value={
                  typeof p.rows[index()].currentValue === "string"
                    ? (p.rows[index()].currentValue as string)
                    : (JSON.stringify(p.rows[index()].currentValue) ?? "")
                }
                change={(value) =>
                  update(index(), {
                    currentSet: true,
                    currentValue: value,
                    ...(!p.rows[index()].initialExplicit
                      ? { initialValue: value }
                      : {}),
                  })
                }
              />
              <Field
                label="描述"
                style={{ flex: 1 }}
                value={p.rows[index()].description}
                change={(description) => update(index(), { description })}
              />
              <Button
                title="删除变量"
                icon="close"
                style={{ width: 28 }}
                onPress={() => p.change(p.rows.filter((_, i) => i !== index()))}
              />
            </View>
          )}
        </Each>
        <If when={!indices().length}>
          {() => (
            <Label color={colors().secondary}>
              {search() ? "未找到变量" : "暂无变量"}
            </Label>
          )}
        </If>
      </View>
      <If when={indices().length > pageSize}>
        {() => (
          <PagePagination
            compact
            page={pageIndex() + 1}
            totalPages={Math.ceil(indices().length / pageSize)}
            totalItems={indices().length}
            onChange={(value) => page.set(value - 1)}
          />
        )}
      </If>
    </View>
  );
}
