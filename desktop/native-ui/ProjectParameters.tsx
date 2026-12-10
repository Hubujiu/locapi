import { codeFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, signal } from "nsh";
import {
  fields,
  secret,
  hints,
  httpMethodLabels,
} from "../../src/shared/auth-field-model.js";
import { authTypes } from "../../src/shared/auth-model.js";
import { asapAlgorithms } from "../../src/shared/asap-auth-model.js";
import { jwtAlgorithms } from "../../src/shared/jwt-auth-model.js";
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
import { Toggle, SettingRow } from "./SettingRow";
import { ShareCheck } from "./SharePicker";
import { UnderlineTabs } from "./UnderlineTabs";
import { ProjectOperations } from "./ProjectOperations";
import type { RecordData, Workspace } from "./workspace";

const groups: Record<string, string> = {
  headers: "Header",
  query: "Query",
  cookies: "Cookie",
  form: "表单文本",
};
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
  };
}) {
  const w = p.w,
    folder = signal(""),
    owner = w.project()!.id,
    err = signal(""),
    tab = signal("headers"),
    showSystem = signal(true);
  const settings = (): RecordData =>
    p.draft?.settings() ?? w.project()?.settings ?? {};
  const replaceSettings = (next: RecordData) =>
    p.draft ? p.draft.update(next) : w.updateProject({ settings: next });
  const paths = () =>
    Array.from(activeFolderPaths(w.project()) as Set<string>).filter(Boolean);
  function read(global: string, scoped: string) {
    return folder() ? settings()[scoped]?.[folder()] : settings()[global];
  }
  function write(global: string, scoped: string, value: any) {
    if (w.project()?.id !== owner || settings().nativeInheritance) return;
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
  const updateRow = (kind: string, i: number, patch: RecordData) =>
    changeRows(
      kind,
      params()[kind].map((r: RecordData, n: number) =>
        n === i ? { ...r, ...patch } : r,
      ),
    );
  const auth = () => read("globalAuth", "folderAuth"),
    scripts = () => read("globalScripts", "folderScripts");
  async function save() {
    try {
      validateGlobalParameters(settings().globalParameters);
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
    <View style={{ gap: 14 }}>
      <UnderlineTabs
        label="全局请求参数"
        prefix="global-parameter-"
        items={tabs}
        value={tab()}
        onChange={tab.set}
        overflow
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
              of={globalParameterKinds.filter((kind) => tab() === kind)}
              key={(kind) => kind}
            >
              {(kind) => (
                <View
                  style={{
                    gap: 4,
                    padding: 12,
                    borderWidth: 1,
                    borderRadius: cornerRadius,
                    borderColor: colors().line,
                  }}
                >
                  <If when={kind() === "headers" && !folder()}>
                    {() => (
                      <View style={{ gap: 4, paddingBottom: 10 }}>
                        <Button
                          label="系统（Header）"
                          icon={showSystem() ? "chevron-down" : "chevron-right"}
                          expanded={showSystem()}
                          style={{ alignSelf: "flex-start" }}
                          onPress={() => showSystem.set(!showSystem())}
                        />
                        <If when={showSystem()}>
                          {() => (
                            <Each
                              of={systemHeaderRows(settings())}
                              key={(item) => item.key}
                            >
                              {(item) => (
                                <View
                                  style={{
                                    ...row,
                                    gap: 10,
                                    minHeight: 28,
                                    paddingHorizontal: 6,
                                  }}
                                >
                                  <ShareCheck
                                    label={item().key}
                                    on={item().enabled}
                                    change={() =>
                                      replaceSettings({
                                        ...settings(),
                                        systemHeaders: {
                                          ...settings().systemHeaders,
                                          [item().key]: !item().enabled,
                                        },
                                      })
                                    }
                                  />
                                  <Label style={{ width: 120 }}>
                                    {item().key}
                                  </Label>
                                  <Label wrap style={{ flex: 1 }}>
                                    {item().value}
                                  </Label>
                                </View>
                              )}
                            </Each>
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                  <View style={{ ...row, justifyContent: "space-between" }}>
                    <Label bold>{groups[kind()]}</Label>
                    <Button
                      label="新增参数"
                      title={"新增 " + groups[kind()] + " 参数"}
                      icon="add"
                      onPress={() =>
                        changeRows(kind(), [
                          ...(params()[kind()] || []),
                          { key: "", value: "", enabled: true },
                        ])
                      }
                    />
                  </View>
                  <Each
                    of={Array.from(
                      { length: params()[kind()]?.length || 0 },
                      (_, i) => i,
                    )}
                    key={(i) => i}
                  >
                    {(i) => (
                      <View style={{ ...row, gap: 4 }}>
                        <Toggle
                          label="启用全局参数"
                          checked={params()[kind()][i()].enabled !== false}
                          change={(enabled) =>
                            updateRow(kind(), i(), { enabled })
                          }
                        />
                        <Field
                          label={groups[kind()] + "参数名"}
                          placeholder="参数名"
                          value={params()[kind()][i()].key}
                          change={(key) => updateRow(kind(), i(), { key })}
                          style={{ flex: 1 }}
                        />
                        <Field
                          label={groups[kind()] + "参数值"}
                          placeholder="参数值 / {{变量}}"
                          value={params()[kind()][i()].value}
                          change={(value) => updateRow(kind(), i(), { value })}
                          style={{ flex: 1 }}
                        />
                        <Field
                          label={groups[kind()] + "参数描述"}
                          placeholder="描述"
                          value={params()[kind()][i()].description || ""}
                          change={(description) =>
                            updateRow(kind(), i(), { description })
                          }
                          style={{ flex: 1 }}
                        />
                        <Button
                          title="删除全局参数"
                          icon="close"
                          onPress={() =>
                            changeRows(
                              kind(),
                              params()[kind()].filter(
                                (_: any, n: number) => n !== i(),
                              ),
                            )
                          }
                        />
                      </View>
                    )}
                  </Each>
                </View>
              )}
            </Each>
            <If when={tab() === "auth"}>
              {() => (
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
                  <If when={auth()}>
                    {() => (
                      <AuthScope
                        value={auth()}
                        change={(v) => write("globalAuth", "folderAuth", v)}
                      />
                    )}
                  </If>
                </>
              )}
            </If>
            <If when={!!p.draft && tab() === "beforeScript"}>
              {() => (
                <ProjectOperations
                  w={w}
                  phase="before"
                  settings={settings}
                  change={(patch) =>
                    replaceSettings({ ...settings(), ...patch })
                  }
                />
              )}
            </If>
            <If when={!!p.draft && tab() === "afterScript"}>
              {() => (
                <ProjectOperations
                  w={w}
                  phase="after"
                  settings={settings}
                  change={(patch) =>
                    replaceSettings({ ...settings(), ...patch })
                  }
                />
              )}
            </If>
            <If when={!p.draft && phases.some(([key]) => key === tab())}>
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
            <Each of={p.draft ? [] : phases.filter(([key]) => key === tab())}>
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

export const authChoices: Record<string, [string, string, string[]][]> = {
  asap: [["alg", "ASAP 算法", asapAlgorithms]],
  jwt: [
    ["algorithm", "JWT 算法", jwtAlgorithms],
    ["addTokenTo", "发送位置", ["header", "queryParam"]],
    ["isSecretBase64Encoded", "Secret 为 Base64", ["false", "true"]],
  ],
  hawk: [
    ["algorithm", "Hawk 算法", ["sha256", "sha1"]],
    ["payloadHash", "请求体 Hash", ["enabled", "disabled"]],
  ],
  oauth1: [
    ["signatureMethod", "签名算法", ["HMAC-SHA1", "HMAC-SHA256", "RSA-SHA1"]],
  ],
  oauth2: [
    [
      "grantType",
      "授权方式",
      ["client_credentials", "authorization_code", "refresh_token"],
    ],
  ],
  apiKey: [["in", "API Key 位置", ["header", "query"]]],
};
export function AuthScope(p: {
  value: RecordData;
  disabled?: boolean;
  change: (v: RecordData) => void;
}) {
  const id = () => String(p.value.type || "none");
  const set = (key: string, value: any) =>
    p.change({ ...p.value, [key]: value });
  return (
    <View style={{ gap: 8 }}>
      <Choice
        label="认证类型"
        disabled={p.disabled}
        value={id()}
        options={authTypes.map((type) => ({
          value: type,
          label: (httpMethodLabels as RecordData)[type] || type,
        }))}
        change={(type) => p.change({ type })}
      />
      <Each of={authChoices[id()] || []} key={(f) => f[0]}>
        {(f) => (
          <SettingRow label={f()[1]}>
            <Choice
              label={f()[1]}
              disabled={p.disabled}
              value={String(p.value[f()[0]] ?? f()[2][0])}
              options={f()[2].map((value) => ({ value, label: value }))}
              change={(v) =>
                set(
                  f()[0],
                  f()[0] === "isSecretBase64Encoded" ? v === "true" : v,
                )
              }
            />
          </SettingRow>
        )}
      </Each>
      <Each
        of={
          ((fields as RecordData)[id()] || []).filter(
            (key: string) => !authChoices[id()]?.some((f) => f[0] === key),
          ) as string[]
        }
        key={(key) => key}
      >
        {(key) => (
          <View style={{ gap: 4 }}>
            <Label color={colors().secondary}>{key()}</Label>
            <Field
              label={key()}
              disabled={p.disabled}
              placeholder={(hints as RecordData)[key()] || key()}
              value={
                typeof p.value[key()] === "object"
                  ? JSON.stringify(p.value[key()])
                  : String(p.value[key()] ?? "")
              }
              multiline={[
                "privateKey",
                "secret",
                "payload",
                "header",
                "claims",
              ].includes(key())}
              secret={secret.has(key())}
              change={(v) => set(key(), v)}
              style={{
                height: [
                  "privateKey",
                  "secret",
                  "payload",
                  "header",
                  "claims",
                ].includes(key())
                  ? 75
                  : 32,
                padding: 7,
              }}
            />
          </View>
        )}
      </Each>
    </View>
  );
}
