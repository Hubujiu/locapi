import { tableColumn } from "./theme";
import { SidebarOption } from "./components/SidebarOption";
import { createRowDragMotion, rowPanActivation } from "./row-drag";
import {
  Scroll,
  View,
  cleanup,
  effect,
  signal,
  windowSize,
  type InputRef,
  type JSX,
  type ScrollRef,
} from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  variableMapsFromRows,
  variableRows,
} from "../../src/shared/variable-definitions.js";
import { validateGlobalParameters } from "../../src/shared/global-parameters.js";
import { validateProjectOperations } from "../../src/shared/project-operations.js";
import { validateSharedAuthSettings } from "../../src/shared/shared-auth.js";
import { validateSharedScriptSettings } from "../../src/shared/shared-scripts.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import {
  Button,
  Choice,
  DragHandle,
  DropdownContextMenu,
  DropdownItem,
  DropdownMenu,
  Field,
  Label,
  colors,
  row,
} from "./controls";
import { confirmDialog } from "./ConfirmDialog";
import { CookieLibrary } from "./CookieLibrary";
import { ProjectParameters } from "./ProjectParameters";
import { ProjectDialog } from "./ProjectDialog";
import {
  VariableTable,
  tableField,
  tableFrame,
  tableHeader,
  tableRow,
  type Variable,
} from "./VariableTable";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

const environmentHeight = 38;
const sidebarGap = 5;
const environmentStep = environmentHeight + sidebarGap;
const globalPages = [
  { value: "cookies", label: "Cookie 管理器", icon: "cookie" },
  { value: "parameters", label: "全局参数", icon: "settings" },
  { value: "variables", label: "全局变量", icon: "env-manage" },
];
export function EnvironmentManager(p: { w: Workspace; initial?: "create" | "cookies"; close: () => void }) {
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
  let submitSave: () => void;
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
    p.initial === "cookies" && activeEnvironment()
      ? "cookies"
      : "environment:" + (activeEnvironment() || defaultEnvironment || ""),
  );
  const error = signal("");
  const busy = signal(false);
  const serviceEditor = signal<{ id?: string; name: string } | null>(null);
  const variableDrafts = (config: typeof initial) => ({
    globals: variableRows(
      config.globalVariables,
      config.globalVariableDefinitions,
    ),
    ...Object.fromEntries(
      config.environments.map((env) => [
        "environment:" + env.id,
        variableRows(env.variables, env.variableDefinitions),
      ]),
    ),
  });
  const vars = signal<Record<string, Variable[]>>(variableDrafts(initial));
  const touched = new Set<string>();
  const ownerMatches = () => w.project()?.id === owner;
  const environment = () =>
    environments().find((env) => page() === "environment:" + env.id);
  const defaultName = () => environment()?.id === defaultEnvironment;
  const serviceUrlColumn = { ...tableColumn, flex: 2 };
  const narrow = () => windowSize().width < 660;
  let contentScroll: ScrollRef | undefined;
  let environmentName: InputRef | undefined;
  effect(() => {
    page();
    contentScroll?.scrollTo({ x: 0, y: 0, animated: false });
  });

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
    if (busy() || environments().length >= 200) return;
    const id = crypto.randomUUID();
    const key = "environment:" + id;
    environments.set([
      ...environments(),
      {
        id,
        name: source ? String(source.name).slice(0, 197) + " 副本" : "新建环境",
        variables: {},
        serverUrls: { ...source?.serverUrls },
      },
    ]);
    if (source)
      setVariables(key, [...(vars()["environment:" + source.id] || [])]);
    page.set(key);
    requestAnimationFrame(() => {
      if (page() === key && ownerMatches()) environmentName?.focus();
    });
  }
  if (p.initial === "create") createEnvironment();

  function moveEnvironment(id: string, offset: number) {
    const index = environments().findIndex((env) => env.id === id);
    const next = environments().slice();
    const target = index + offset;
    if (busy() || index < 0 || target < 0 || target >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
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
    if (result.action === "delete" && ownerMatches() && !busy()) action();
  }
  function deleteEnvironment(id: string) {
    if (id === defaultEnvironment || environments().length < 2) return;
    void remove("环境", () => {
      const key = "environment:" + id;
      const next = environments().filter((env) => env.id !== id);
      environments.set(next);
      const remaining = { ...vars() };
      delete remaining[key];
      vars.set(remaining);
      touched.delete(key);
      if (page() === key)
        page.set("environment:" + (defaultEnvironment || next[0].id));
    });
  }
  function saveServiceName(id: string | undefined, name: string) {
    if (busy() || !ownerMatches()) throw Error("项目正在保存，请稍后重试");
    if (!id) {
      if (displayedServers().length >= 100) throw Error("共享服务最多100个");
      servers.set([...displayedServers(), { id: crypto.randomUUID(), name }]);
      return;
    }
    if (
      id === defaultService ||
      !servers().some((service) => service.id === id)
    )
      throw Error("服务不可修改，请重新打开设置");
    servers.set(
      servers().map((service) =>
        service.id === id ? { ...service, name } : service,
      ),
    );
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
  async function save(dismiss: () => void) {
    if (busy() || !ownerMatches()) return;
    busy.set(true);
    error.set("");
    try {
      const project = w.project()!;
      if (!sameProjectData(config(project), initial))
        throw Error("项目配置已变化，请关闭后重新打开环境管理。");
      validateGlobalParameters(settings().globalParameters);
      validateProjectOperations(settings().globalOperations);
      validateSharedAuthSettings(settings());
      validateSharedScriptSettings(settings());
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
      if (!ids.has(w.environment()) && selected) w.chooseEnvironment(selected);
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  }

  const envChoices = () =>
    environments().map((env) => ({
      value: "environment:" + env.id,
      label: env.name || "新建环境",
      icon: "env-manage",
    }));
  const title = () =>
    globalPages.find(({ value }) => page() === value)?.label || "环境设置";
  const nav = (
    item: { value: string; label: string; icon?: string },
  ) => (
    <SidebarOption
      label={item.label}
      icon={item.icon}
      selected={page() === item.value}
      disabled={busy()}
      onPress={() => page.set(item.value)}
    />
  );
  const environmentActions = (env: () => RecordData) => (
    <>
      <DropdownItem
        accessibilityLabel="复制环境"
        disabled={environments().length >= 200}
        onSelect={() => createEnvironment(env())}
      >
        <Label>复制环境</Label>
      </DropdownItem>
      <DropdownItem
        accessibilityLabel="上移环境"
        disabled={environments()[0]?.id === env().id}
        onSelect={() => moveEnvironment(env().id, -1)}
      >
        <Label>上移环境</Label>
      </DropdownItem>
      <DropdownItem
        accessibilityLabel="下移环境"
        disabled={environments().at(-1)?.id === env().id}
        onSelect={() => moveEnvironment(env().id, 1)}
      >
        <Label>下移环境</Label>
      </DropdownItem>
      <If when={env().id !== defaultEnvironment}>
        {() => (
          <DropdownItem
            accessibilityLabel="删除环境"
            onSelect={() => deleteEnvironment(env().id)}
          >
            <Label color={colors().red}>删除环境</Label>
          </DropdownItem>
        )}
      </If>
    </>
  );
  const dragging = signal<{ id: string; from: number; to: number } | null>(null);
  let sidebarScroll = 0;

  function environmentRow(env: () => RecordData, index: () => number) {
    const id = env().id;
    const selected = () => page() === "environment:" + id;
    const hovered = signal(false);
    const moving = () => dragging()?.id === id;
    const canMove = () => !busy();
    const motion = createRowDragMotion();
    let startScroll = 0;
    let frame = 0;
    const target = (dy: number) =>
      Math.max(0, Math.min(environments().length - 1,
        index() + Math.round((dy + sidebarScroll - startScroll) / environmentStep),
      ));
    const shift = () => {
      const drag = dragging();
      if (!drag || moving()) return motion.pan.y;
      if (drag.from < index() && index() <= drag.to) return -environmentStep;
      if (drag.to <= index() && index() < drag.from) return environmentStep;
      return 0;
    };
    async function track() {
      const active = dragging();
      const dy = await motion.pan.y.getValue();
      if (!active || active.id !== id || dragging() !== active) return;
      const to = target(dy);
      if (to !== active.to) dragging.set({ ...active, to });
      frame = requestAnimationFrame(track);
    }
    cleanup(() => {
      cancelAnimationFrame(frame);
      if (moving()) dragging.set(null);
    });
    return (
      <DropdownContextMenu
        trigger={
          <View
            testID={"environment-row-" + id}
            onMouseEnter={() => hovered.set(true)}
            onMouseLeave={() => hovered.set(false)}
            style={{
              ...row,
              height: environmentHeight,
              borderRadius: cornerRadius,
              paddingRight: 4,
              backgroundColor: selected() ? colors().soft
                : moving() || (hovered() && !dragging()) ? colors().hover : "transparent",
              transform: [{ translateX: motion.pan.x }, { translateY: shift() }],
              zIndex: moving() ? 1 : 0,
              boxShadow: moving() ? colors().cardShadow : undefined,
            }}
          >
            <View
              testID={"environment-drag-" + id}
              role="button"
              accessibilityLabel={"拖动排序环境 · " + env().name}
              accessibilityState={{ disabled: !canMove() }}
              focusable={canMove()}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown")
                  moveEnvironment(id, event.key === "ArrowUp" ? -1 : 1);
              }}
              pan={canMove() ? motion.pan : undefined}
              panActivation={rowPanActivation}
              onPanStart={() => {
                if (!canMove()) return;
                startScroll = sidebarScroll;
                dragging.set({ id, from: index(), to: index() });
                frame = requestAnimationFrame(track);
              }}
              onPanEnd={(event) => {
                if (!moving()) return;
                cancelAnimationFrame(frame);
                dragging.set(null);
                const delta = event.cancelled || !canMove()
                  ? 0
                  : target(event.translation.y) - index();
                void motion.reset(delta === 0);
                if (delta) moveEnvironment(id, delta);
              }}
              style={{
                width: 20,
                height: environmentHeight,
                alignItems: "center",
                justifyContent: "center",
                cursor: !canMove() ? "default" : moving() ? "grabbing" : "grab",
                opacity: moving() || (hovered() && !dragging()) ? canMove() ? 1 : 0.5 : 0,
              }}
              focusVisibleStyle={{ opacity: 1, outlineWidth: 1, outlineColor: colors().blue }}
            >
              <DragHandle color={colors().muted} />
            </View>
            <Button
              label={env().name || "新建环境"}
              icon="env-manage"
              selected={selected()}
              current={selected() ? "page" : undefined}
              listItem
              disabled={busy()}
              style={{
                flex: 1, minWidth: 0, height: environmentHeight,
                paddingHorizontal: 0, gap: 8, justifyContent: "flex-start",
                backgroundColor: "transparent",
              }}
              hoverColor={colors().link}
              activeStyle={{ backgroundColor: "transparent" }}
              onPress={() => page.set("environment:" + id)}
            />
            <Button
              id={"environment-copy-" + id}
              title="复制环境"
              icon="copy-request"
              size={15}
              hitSlop={0}
              disabled={busy() || environments().length >= 200}
              revealOnKeyboardFocus
              hoverColor={colors().link}
              style={{
                width: 28, height: 28, paddingHorizontal: 0,
                opacity: hovered() && !dragging() ? 1 : 0,
              }}
              onPress={() => createEnvironment(env())}
            />
          </View>
        }
      >
        {environmentActions(env)}
      </DropdownContextMenu>
    );
  }
  const sidebar = () => (
    <If
      when={narrow()}
      else={
        <View
          style={{
            width: windowSize().width >= 980 ? 272 : windowSize().width >= 900 ? 244 : 184,
            flexShrink: 0,
            paddingHorizontal: 16,
            paddingTop: 24,
            paddingBottom: 18,
            gap: 12,
            backgroundColor: colors().panel,
            borderRightWidth: 1,
            borderColor: colors().line,
          }}
        >
          <Scroll
            style={{ flex: 1, minHeight: 0 }}
            onScroll={(event) => { sidebarScroll = event.offset.y; }}
          >
            <View style={{ gap: sidebarGap }}>
              <Label
                size={12}
                color={colors().muted}
                style={{ marginBottom: 4 }}
              >
                全局
              </Label>
              <Each of={globalPages}>{(item) => nav(item())}</Each>
              <Label
                size={12}
                color={colors().muted}
                style={{ marginTop: 12, marginBottom: 4 }}
              >
                环境管理
              </Label>
              <Each of={environments()} key={(env) => env.id}>
                {(env, index) => environmentRow(env, index)}
              </Each>
            </View>
          </Scroll>
          {newEnvironmentButton()}
        </View>
      }
    >
      {() => (
        <View
          style={{
            ...row,
            gap: 8,
            padding: 12,
            backgroundColor: colors().panel,
          }}
        >
          <Choice
            customNames defaultLabel="默认环境" label="环境管理导航"
            value={page()}
            options={[...globalPages, ...envChoices()]}
            change={page.set}
            disabled={busy()}
            style={{ flex: 1, minWidth: 0 }}
          />
          {newEnvironmentButton()}
        </View>
      )}
    </If>
  );
  const newEnvironmentButton = () => (
    <Button
      label="新建环境"
      icon="add"
      outline
      disabled={busy() || environments().length >= 200}
      style={{ height: 34, borderStyle: "dashed" }}
      onPress={() => createEnvironment()}
    />
  );

  return (
    <ShareWindow
      title={title()}
      titleInContent={page() === "cookies" && !!activeEnvironment()}
      width={956}
      height={600}
      framed
      sidebar={sidebar()}
      sidebarLayout={narrow() ? "column" : "row"}
      splitEditor
      splitStyle={{ padding: 0, gap: 0 }}
      locked={busy()}
      close={p.close}
      action={page() === "cookies" ? undefined : "保存"}
      bindSubmit={(submit) => { submitSave = submit; }}
      submit={(dismiss) => {
        if (page() !== "cookies") void save(dismiss);
      }}
      secondaryAction={
        <Button
          label="保存并关闭"
          outline
          disabled={busy()}
          style={{ height: 35 }}
          onPress={() => submitSave()}
        />
      }
    >
      <Scroll
        ref={(ref) => (contentScroll = ref)}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          paddingHorizontal: 20,
          paddingTop: page() === "cookies" && activeEnvironment() ? 12 : 0,
          paddingBottom: 16,
        }}
      >
        <View testID="environment-manager" style={{ gap: 14 }}>
          <If when={!!error()}>
            {() => (
              <Label wrap color={colors().red}>
                {error()}
              </Label>
            )}
          </If>
          <Each
            of={
              page() === "cookies" && activeEnvironment()
                ? [activeEnvironment()]
                : []
            }
            key={(id) => id}
          >
            {(id) => (
              <CookieLibrary
                w={w}
                grouped
                inline
                environment={id()}
                current={() => ownerMatches() && page() === "cookies"}
                close={p.close}
              />
            )}
          </Each>
          <If when={page() === "cookies" && !activeEnvironment()}>
            {() => (
              <SettingsHint>
                新建并保存环境后即可管理该环境的 Cookie。
              </SettingsHint>
            )}
          </If>
          <If when={page() === "parameters"}>
            {() => (
              <>
                <SettingsHint>
                  同一项目的请求可引用全局和环境变量。全局 Body 参数仅适用于 form-data 和 urlencoded。
                </SettingsHint>
                <ProjectParameters
                  w={w}
                  draft={{ settings, update: settings.set, busy }}
                />
              </>
            )}
          </If>
          <If when={page() === "variables"}>
            {() => (
              <>
                <SettingsHint>
                  全局变量可在当前项目的各环境中通过 {"{{变量名}}"} 引用。
                </SettingsHint>
                <VariableTable
                  rows={vars().globals ?? []}
                  disabled={busy()}
                  change={(items) => setVariables("globals", items)}
                />
              </>
            )}
          </If>
          <Each of={environment() ? [environment()!.id] : []} key={(id) => id}>
            {() => (
              <View style={{ gap: 14 }}>
                <SettingsHint>
                  可在请求参数和接口 URL 中通过 {"{{变量名}}"} 引用环境变量。
                </SettingsHint>
                <View style={{ gap: 7 }}>
                  <Label color={colors().secondary}>环境名称</Label>
                  <View style={{ ...row, gap: 6 }}>
                    <Field
                      id="environment-name"
                      bind={(ref) => {
                        environmentName = ref;
                      }}
                      label="环境名称"
                      placeholder="环境名称"
                      value={environment()!.name}
                      maxLength={200}
                      disabled={busy() || defaultName()}
                      style={{
                        flex: 1, minWidth: 0,
                        ...(defaultName() ? {
                          backgroundColor: colors().panel,
                          borderColor: colors().line,
                          color: colors().mark,
                        } : {}),
                      }}
                      change={(name) =>
                        updateEnvironment(environment()!.id, { name })
                      }
                    />
                    <If when={narrow()}>
                      {() => (
                        <DropdownMenu
                          align="end"
                          trigger={
                            <Button
                              id={"environment-menu-" + environment()!.id}
                              title={"环境操作 · " + environment()!.name}
                              icon="more"
                              hasPopup
                              disabled={busy()}
                            />
                          }
                        >
                          {environmentActions(() => environment()!)}
                        </DropdownMenu>
                      )}
                    </If>
                  </View>
                </View>
                <View
                  style={{ ...row, justifyContent: "space-between", gap: 8 }}
                >
                  <Label>服务（前置 URL）</Label>
                  <Button
                    id="add-environment-service"
                    label="添加服务"
                    icon="add"
                    disabled={busy() || displayedServers().length >= 100}
                    onPress={() => serviceEditor.set({ name: "" })}
                  />
                </View>
                <View style={tableFrame()}>
                  <View style={tableHeader()}>
                    <Label
                      size={12}
                      bold
                      color={colors().secondary}
                      style={{ flex: 1 }}
                    >
                      服务名
                    </Label>
                    <Label
                      size={12}
                      bold
                      color={colors().secondary}
                      style={serviceUrlColumn}
                    >
                      前置 URL
                    </Label>
                    <View style={{ width: 28 }} />
                  </View>
                  <Each of={displayedServers()} key={(service) => service.id}>
                    {(service) => (
                      <View style={tableRow()}>
                        <View style={{ ...row, flex: 1, minWidth: 0, gap: 5 }}>
                          <Label style={{ minWidth: 0, flexShrink: 1 }}>
                            {service().name}
                          </Label>
                          <If when={service().id === defaultService}>
                            {() => (
                              <Label size={11} color={colors().muted}>
                                默认
                              </Label>
                            )}
                          </If>
                        </View>
                        <Field
                          cell
                          label={service().name + " 前置 URL"}
                          placeholder="https://api.example.com"
                          value={
                            environment()!.serverUrls?.[service().id] || ""
                          }
                          disabled={busy()}
                          style={{ ...tableField, ...serviceUrlColumn }}
                          change={(value) =>
                            setAddress(environment()!, service(), value)
                          }
                        />
                        <If
                          when={service().id !== defaultService}
                          else={<View style={{ width: 28 }} />}
                        >
                          {() => (
                            <DropdownMenu
                              align="end"
                              trigger={
                                <Button
                                  id={
                                    "environment-service-menu-" + service().id
                                  }
                                  title={"服务操作 · " + service().name}
                                  icon="more"
                                  disabled={busy()}
                                  style={{ width: 28 }}
                                  hasPopup
                                />
                              }
                            >
                              <DropdownItem
                                accessibilityLabel="修改名称"
                                onSelect={() =>
                                  serviceEditor.set({
                                    id: service().id,
                                    name: service().name,
                                  })
                                }
                              >
                                <Label>修改名称</Label>
                              </DropdownItem>
                              <DropdownItem
                                accessibilityLabel="删除服务"
                                onSelect={() => deleteService(service().id)}
                              >
                                <Label color={colors().red}>删除服务</Label>
                              </DropdownItem>
                            </DropdownMenu>
                          )}
                        </If>
                      </View>
                    )}
                  </Each>
                </View>
                <VariableTable
                  label="环境变量"
                  rows={vars()[page()] ?? []}
                  disabled={busy()}
                  change={(items) => setVariables(page(), items)}
                />
              </View>
            )}
          </Each>
        </View>
      </Scroll>
      <If when={serviceEditor()}>
        {() => (
          <ServiceNameDialog
            service={serviceEditor()!}
            save={saveServiceName}
            close={() => serviceEditor.set(null)}
          />
        )}
      </If>
    </ShareWindow>
  );
}

function ServiceNameDialog(p: {
  service: { id?: string; name: string };
  save: (id: string | undefined, name: string) => void;
  close: () => void;
}) {
  const name = signal(p.service.name);
  let field: InputRef | undefined;
  return (
    <ProjectDialog
      title={p.service.id ? "修改服务名称" : "添加服务"}
      height={160}
      submitLabel="确定"
      canSave={!!name().trim()}
      focus={() => field?.focus()}
      close={p.close}
      save={async () => p.save(p.service.id, name().trim())}
    >
      <Field
        id="service-name"
        label="服务名称"
        placeholder="请输入服务名"
        value={name()}
        change={name.set}
        maxLength={200}
        bind={(ref) => {
          field = ref;
        }}
      />
    </ProjectDialog>
  );
}

function SettingsHint(p: { children: JSX.Element }) {
  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: cornerRadius + 2,
        backgroundColor: colors().subtle,
      }}
    >
      <Label wrap size={12} color={colors().secondary}>
        {p.children}
      </Label>
    </View>
  );
}
