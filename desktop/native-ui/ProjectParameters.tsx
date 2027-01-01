import { codeFontFamily } from "./typography";
import { View, signal } from "nsh";
import { RequestAuth } from "./requests/RequestAuth";
import { confirmDialog } from "./ConfirmDialog";
import {
  activeFolderPaths,
  folderDisplayPath,
} from "../../src/shared/folder-tree.js";
import {
  globalParameterKinds,
  systemHeaderRows,
  validateGlobalParameters,
} from "../../src/shared/global-parameters.js";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";
import { Toggle, SettingRow } from "./components/SettingRow";
import { ScopedRequestForm } from "./requests/RequestForm";
import { UnderlineTabs } from "./UnderlineTabs";
import { RequestActions } from "./requests/RequestActions";
import { validateProjectOperations } from "../../src/shared/project-operations.js";
import { validateSharedAuthSettings } from "../../src/shared/shared-auth.js";
import { validateSharedScriptSettings } from "../../src/shared/shared-scripts.js";
import type { RecordData, Workspace } from "./workspace";

const phases = [
  ["beforeScript", "预执行操作"],
  ["afterScript", "后执行操作"],
];
const tabs = [
  ["headers", "Header"],
  ["form", "Body"],
  ["query", "Query"],
  ["auth", "认证"],
  ["cookies", "Cookie"],
  ...phases,
].map(([key, label]) => ({ key, label }));

export function ProjectParameters(p: {
  w: Workspace;
  bindSave?: (fn: () => Promise<void>) => void;
  draft?: {
    settings: () => RecordData;
    update: (settings: RecordData) => void;
    busy?: () => boolean;
  };
}) {
  const w = p.w,
    folder = signal(""),
    owner = w.project()!.id,
    err = signal(""),
    tab = signal("headers");
  const authDrafts = new Map<string, Map<string, RecordData>>();
  const noAuth = { type: "none" };
  const editable = () => w.project()?.id === owner && !p.draft?.busy?.();
  const settings = (): RecordData =>
    p.draft?.settings() ?? w.project()?.settings ?? {};
  const replaceSettings = (next: RecordData) => {
    if (!editable()) return;
    if (p.draft) p.draft.update(next);
    else w.updateProject({ settings: next });
  };
  const paths = () =>
    Array.from(activeFolderPaths(w.project()) as Set<string>).filter(Boolean);
  function read(global: string, scoped: string) {
    return folder() ? settings()[scoped]?.[folder()] : settings()[global];
  }
  function write(global: string, scoped: string, value: any) {
    if (!editable() || settings().nativeInheritance) return;
    const next = { ...settings() };
    const obj = folder() ? { ...next[scoped] } : next;
    const key = folder() || global;
    if (value === undefined) delete obj[key];
    else obj[key] = value;
    if (folder()) next[scoped] = obj;
    replaceSettings(next);
    err.set("");
  }
  const params = (): RecordData =>
    read("globalParameters", "folderParameters") || {};
  const changeRows = (kind: string, items: RecordData[]) =>
    write("globalParameters", "folderParameters", {
      ...params(),
      [kind]: items,
    });
  const auth = () => read("globalAuth", "folderAuth"),
    scripts = () => read("globalScripts", "folderScripts");
  const authentication = () => (
    <Each of={[folder()]} key={(scope) => scope}>
      {(current) => {
        const scope = current();
        const methods = authDrafts.get(scope) ?? new Map<string, RecordData>();
        authDrafts.set(scope, methods);
        return (
          <RequestAuth
            w={w}
            draft={{
              auth: () => auth() ?? noAuth,
              editable: () => editable() && folder() === scope,
              methods,
              change: (value) =>
                write(
                  "globalAuth",
                  "folderAuth",
                  value.type === "none" && !scope ? undefined : value,
                ),
            }}
          />
        );
      }}
    </Each>
  );
  function operationStatus(key: string) {
    if (folder() || (key !== "beforeScript" && key !== "afterScript")) return;
    const before = key === "beforeScript";
    const script = scripts();
    const text = script?.[key];
    const operations = settings().globalOperations;
    const groups = before ? ["before"] : ["after", "assertions", "extract"];
    if (
      (typeof text === "string" &&
        text.trim() &&
        script.enabled !== false &&
        script[before ? "beforeEnabled" : "afterEnabled"] !== false) ||
      groups.some((group) =>
        operations?.[group]?.some((item: RecordData) => item.enabled !== false),
      )
    )
      return "已配置";
  }
  async function save() {
    try {
      validateGlobalParameters(settings().globalParameters);
      validateProjectOperations(settings().globalOperations);
      validateSharedAuthSettings(settings());
      validateSharedScriptSettings(settings());
      for (const [name, value] of Object.entries(
        settings().folderParameters || {},
      )) {
        try {
          validateGlobalParameters(value!, { folder: true });
        } catch (e) {
          throw Error(name + " · " + (e as Error).message);
        }
      }
      await w.save();
      err.set("");
    } catch (e) {
      err.set((e as Error).message);
    }
  }
  p.bindSave?.(save);
  return (
    <View style={{ gap: 10 }}>
      <UnderlineTabs
        label="全局请求参数"
        prefix="global-parameter-"
        items={tabs.map((item) => ({
          ...item,
          status: operationStatus(item.key),
        }))}
        value={tab()}
        onChange={tab.set}
        overflow
        height={38}
      />
      <If
        when={settings().nativeInheritance}
        else={
          <View style={{ gap: 14 }}>
            <If when={!p.draft}>
              {() => (
                <>
                  <SettingRow label="参数作用范围">
                    <Choice
                      label="参数作用范围"
                      value={folder()}
                      options={[
                        { value: "", label: "整个项目" },
                        ...paths().map((path) => ({
                          value: path,
                          label: folderDisplayPath(path, settings()),
                        })),
                      ]}
                      change={folder.set}
                    />
                  </SettingRow>
                  <SettingRow label="祖先目录的参数、认证和脚本递归作用于子目录">
                    <Toggle
                      label="目录递归继承"
                      checked={!!settings().recursiveFolderScopes}
                      change={(enabled) =>
                        w.act(async () => {
                          if (
                            enabled &&
                            (
                              await confirmDialog.show({
                                tone: "warning",
                                title: "启用目录递归继承",
                                description:
                                  "祖先目录的参数、认证和脚本将用于后代接口。请确认这些接口都值得信任。",
                                actions: [
                                  {
                                    id: "cancel",
                                    label: "取消",
                                    role: "cancel",
                                  },
                                  { id: "enable", label: "启用" },
                                ],
                              })
                            ).action !== "enable"
                          )
                            return;
                          if (w.project()?.id === owner)
                            w.updateProject({
                              settings: {
                                ...settings(),
                                recursiveFolderScopes: enabled,
                              },
                            });
                        })
                      }
                    />
                  </SettingRow>
                </>
              )}
            </If>
            <Each
              of={
                globalParameterKinds.includes(tab())
                  ? [{ kind: tab(), folder: folder() }]
                  : []
              }
              key={({ kind, folder }) => JSON.stringify([kind, folder])}
            >
              {(scope) => (
                <ScopedRequestForm
                  w={w}
                  source={{
                    kind: scope().kind,
                    rows: params()[scope().kind] || [],
                    write: (items) => changeRows(scope().kind, items),
                    focusAdd: !p.draft,
                    folder: !!scope().folder,
                    queryEqual:
                      scope().kind === "query" && !scope().folder
                        ? {
                            checked: settings().globalQueryAddEqual !== false,
                            change: (checked) =>
                              replaceSettings({
                                ...settings(),
                                globalQueryAddEqual: checked,
                              }),
                          }
                        : undefined,
                    systemHeaders:
                      scope().kind === "headers" && !scope().folder
                        ? {
                            rows: systemHeaderRows(settings()),
                            toggle: (entry) =>
                              replaceSettings({
                                ...settings(),
                                systemHeaders: {
                                  ...settings().systemHeaders,
                                  [entry.key]: !entry.enabled,
                                },
                              }),
                          }
                        : undefined,
                  }}
                />
              )}
            </Each>
            <If when={tab() === "auth"}>
              {() => (
                <If
                  when={!folder()}
                  else={
                    <>
                      <SettingRow label="为本作用域设置认证覆盖">
                        <Toggle
                          label="共享认证"
                          checked={!!auth()}
                          change={(enabled) =>
                            write(
                              "globalAuth",
                              "folderAuth",
                              enabled ? { type: "none" } : undefined,
                            )
                          }
                        />
                      </SettingRow>
                      <If when={auth()}>{authentication}</If>
                    </>
                  }
                >
                  {authentication}
                </If>
              )}
            </If>
            <Each
              of={
                folder()
                  ? []
                  : (["before", "after"] as const).filter(
                      (phase) => tab() === phase + "Script",
                    )
              }
              key={(phase) => phase}
            >
              {(phase) => (
                <RequestActions
                  w={w}
                  phase={phase()}
                  draft={{
                    settings,
                    editable,
                    change: (patch) =>
                      replaceSettings({ ...settings(), ...patch }),
                  }}
                />
              )}
            </Each>
            <If when={!!folder() && phases.some(([key]) => key === tab())}>
              {() => (
                <SettingRow label="启用本作用域脚本">
                  <Toggle
                    label="共享前后置脚本"
                    checked={!!scripts() && scripts().enabled !== false}
                    change={(enabled) =>
                      write("globalScripts", "folderScripts", {
                        ...scripts(),
                        enabled,
                      })
                    }
                  />
                </SettingRow>
              )}
            </If>
            <Each of={folder() ? phases.filter(([key]) => key === tab()) : []}>
              {(pair) => (
                <View style={{ gap: 4 }}>
                  <Label>{caption(pair()[1])}</Label>
                  <Field
                    multiline
                    label={pair()[1]}
                    value={scripts()?.[pair()[0]] || ""}
                    change={(value) =>
                      write("globalScripts", "folderScripts", {
                        ...(scripts() ?? { enabled: false }),
                        [pair()[0]]: value,
                      })
                    }
                    style={{
                      height: 70,
                      padding: 8,
                      fontFamily: codeFontFamily,
                    }}
                  />
                </View>
              )}
            </Each>
            <If when={err()}>
              {() => (
                <Label color={colors().red} wrap>
                  {err()}
                </Label>
              )}
            </If>
          </View>
        }
      >
        {() => (
          <Label wrap color={colors().muted}>
            此项目保留了原生继承图，不能混入项目公共参数。
          </Label>
        )}
      </If>
    </View>
  );
}
