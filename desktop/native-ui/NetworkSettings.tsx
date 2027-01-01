import {
  Picker,
  View,
  cleanup,
  effect,
  platform,
  signal,
  untracked,
} from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { RadioOption, RadioOptionGroup } from "./primitives";
import { Button, Field, Label, caption, colors, row } from "./controls";
import { SettingRow, Toggle } from "./components/SettingRow";
import type { RecordData, Workspace } from "./workspace";

const environmentLabel =
  "优先使用 HTTP_PROXY、HTTPS_PROXY、NO_PROXY 系统环境变量";
const actionStyle = { minWidth: 66, height: 32 };
function PasswordField(p: {
  label: string;
  value: string;
  placeholder?: string;
  change: (value: string) => void;
  disabled: boolean;
  height: number;
}) {
  const visible = signal(false);
  return (
    <View style={{ justifyContent: "center", width: "100%" }}>
      <Field
        label={caption(p.label)}
        secret={!visible()}
        disabled={p.disabled}
        value={p.value}
        placeholder={p.placeholder}
        style={{ width: "100%", height: p.height, paddingRight: 36 }}
        change={p.change}
      />
      <Button
        title={caption("显示或隐藏密码")}
        icon={visible() ? "preview" : "hide"}
        size={15}
        disabled={p.disabled}
        pressed={visible()}
        hitSlop={0}
        style={{
          position: "absolute",
          right: 3,
          top: (p.height - 26) / 2,
          width: 30,
          height: 26,
          paddingHorizontal: 0,
          backgroundColor: "transparent",
        }}
        onPress={() => visible.set(!visible())}
      />
    </View>
  );
}
function draftFor(saved: RecordData, mode = saved.mode) {
  if (mode === "custom") return { ...saved, mode };
  return {
    mode,
    auth: false,
    user: "",
    ...saved.system,
    preferEnvironment:
      mode === "environment" || !!saved.system?.preferEnvironment,
  };
}
const route = "/workbench/network";
const pendingWrites = new WeakMap<Workspace, Promise<unknown>>();
const material = {
  cert: "TLS/SSL 证书（.crt/.pem）",
  key: "证书配对私钥（.key/.pem）",
  pfx: "证书链（.pfx/.p12）",
};
export function NetworkSettings(p: {
  w: Workspace;
  page: string;
  height: number;
  bindReset: (reset?: () => void) => void;
}) {
  const state = signal<RecordData | null>(null),
    proxy = signal<RecordData>({}),
    client = signal<RecordData | null>(null);
  const busy = signal(false),
    message = signal(""),
    failed = signal(false);
  let active = true,
    ticket = 0;
  cleanup(() => {
    active = false;
    p.bindReset();
  });
  function note(v: string, error = false) {
    if (active) {
      message.set(v);
      failed.set(error);
    }
  }
  function adopt(value: RecordData) {
    if (
      !Number.isInteger(value?.revision) ||
      !value.proxy ||
      !value.ca ||
      !Array.isArray(value.clients)
    )
      throw Error("网络配置回执无效");
    state.set(value);
    proxy.set(draftFor(value.proxy));
  }
  async function load() {
    try {
      await pendingWrites.get(p.w)?.catch(() => {});
      const v = await p.w.api(route);
      if (active) adopt(v);
    } catch (e) {
      note((e as Error).message, true);
    }
  }
  void load();
  effect(() => {
    void p.page;
    ticket++;
    client.set(null);
    note("");
    const v = untracked(state);
    if (v) proxy.set(draftFor(v.proxy));
  });
  async function update(input: RecordData) {
    if (!state() || busy() || !active) return;
    busy.set(true);
    note("");
    const page = p.page,
      seq = ticket;
    const write = p.w.api(route, "POST", {
      ...input,
      revision: state()!.revision,
    });
    pendingWrites.set(p.w, write);
    try {
      const next = await write;
      if (!active) return;
      const same = seq === ticket && page === p.page;
      adopt(next);
      if (same) {
        client.set(null);
        note("");
      }
    } catch (e) {
      if (seq === ticket) note((e as Error).message, true);
    } finally {
      if (active) busy.set(false);
    }
  }
  function changeProxy(part: RecordData) {
    const next = { ...proxy(), ...part };
    if (["mode", "auth", "user", "host", "port"].some((k) => k in part)) {
      delete next.password;
      next.hasPassword = false;
    }
    proxy.set(next);
    note("");
  }
  function saveProxy() {
    const draft = proxy(),
      { mode, host, port, http, https, auth, user } = draft;
    void update({
      action: "proxy",
      mode,
      ...(mode === "custom" && {
        host: (host || "").trim(),
        port: String(port || "").trim(),
        http,
        https,
      }),
      ...(mode === "system" && {
        preferEnvironment: !!draft.preferEnvironment,
      }),
      ...(mode !== "off" && {
        auth: !!auth,
        user: user || "",
        ...(draft.password !== undefined && { password: draft.password }),
      }),
    });
  }
  const back = () => {
    ticket++;
    client.set(null);
    note("");
  };
  const editClient = (item?: RecordData) => {
    ticket++;
    note("");
    client.set(item ? { ...item } : { host: "", port: "443" });
  };
  const changeClient = (part: RecordData) =>
    client.set({ ...client(), ...part });
  async function pick(key: keyof typeof material | "ca") {
    const seq = ++ticket,
      binary = key === "pfx",
      limit = binary ? 147456 : 65536;
    try {
      const [file] = await Picker.pickFiles({
        multiple: false,
        maxSize: limit,
      });
      if (!active || seq !== ticket || !file) return;
      if (!file.file || !file.size || file.status === "tooLarge")
        throw Error("文件为空或超出大小限制");
      const bytes = new Uint8Array(await file.file.arrayBuffer());
      if (!active || seq !== ticket) return;
      let data: string;
      if (binary) {
        let raw = "";
        for (const byte of bytes) raw += String.fromCharCode(byte);
        data = btoa(raw);
      } else data = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (key === "ca") {
        await update({ action: "ca", name: file.name, pem: data });
        return;
      }
      if (!client()) return;
      const clear = binary
        ? { cert: "", certName: "", key: "", keyName: "" }
        : { pfx: "", pfxName: "" };
      changeClient({ ...clear, [key]: data, [key + "Name"]: file.name });
    } catch (e) {
      if (seq === ticket) note((e as Error).message, true);
    }
  }
  p.bindReset(() => {
    if (state() && !busy())
      void confirm(p.page === "proxy" ? "resetProxy" : "resetCertificates");
  });
  async function confirm(
    action: "resetProxy" | "resetCertificates" | "deleteClient",
    item?: RecordData,
  ) {
    const prior = state(),
      seq = ticket,
      name = item
        ? "删除客户端证书"
        : action === "resetProxy"
          ? "重置代理"
          : "重置证书";
    const answer = await confirmDialog.show({
      title: caption(name),
      description: item
        ? item.host + ":" + item.port
        : caption(
            action === "resetProxy"
              ? "将清除保存的代理配置和密码。"
              : "将清除 CA 证书和所有客户端证书。",
          ),
      actions: [
        { id: "cancel", label: caption("取消"), role: "cancel" },
        { id: "ok", label: caption("确定"), role: "destructive" },
      ],
    });
    if (active && seq === ticket && prior === state() && answer.action === "ok")
      await update({ action, ...(item && { id: item.id }) });
  }
  function proxyField(key: string, label: string) {
    return (
      <SettingRow label={label} minHeight={60}>
        <Field
          label={caption(label)}
          disabled={busy()}
          style={{ width: 280, maxWidth: "100%" }}
          value={String(proxy()[key] ?? "")}
          change={(v) => changeProxy({ [key]: v })}
        />
      </SettingRow>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <If
        when={state()}
        else={
          <Button label={caption("刷新")} outline onPress={() => void load()} />
        }
      >
        {() => (
          <View>
            <If when={p.page === "proxy"}>
              {() => (
                <View>
                  <View style={{ gap: 14, paddingTop: 8 }}>
                    <Label>{caption("代理模式")}</Label>
                    <RadioOptionGroup
                      label="代理模式"
                      axis="horizontal"
                      style={{ gap: 16 }}
                    >
                      <Each
                        of={[
                          ["system", "使用系统代理"],
                          ["off", "不使用代理"],
                          ["custom", "自定义"],
                        ]}
                      >
                        {(entry) => (
                          <RadioOption
                            label={entry()[1]}
                            id={"proxy-" + entry()[0]}
                            style={{ paddingHorizontal: 0 }}
                            checked={
                              proxy().mode === entry()[0] ||
                              (entry()[0] === "system" &&
                                proxy().mode === "environment")
                            }
                            disabled={
                              busy() ||
                              (entry()[0] === "system" &&
                                platform.os !== "windows")
                            }
                            onSelect={() => {
                              const mode = entry()[0];
                              proxy.set(draftFor(state()!.proxy, mode));
                              note("");
                              if (mode !== "custom")
                                void update({ action: "proxy", mode });
                            }}
                          />
                        )}
                      </Each>
                    </RadioOptionGroup>
                  </View>
                  <If when={proxy().mode === "custom"}>
                    {() => (
                      <View>
                        <Each of={["http", "https"]}>
                          {(v) => (
                            <SettingRow label={v().toUpperCase()}>
                              <Toggle
                                label={v().toUpperCase()}
                                disabled={busy()}
                                checked={proxy()[v()]}
                                change={(on) => changeProxy({ [v()]: on })}
                              />
                            </SettingRow>
                          )}
                        </Each>
                        {proxyField("host", "代理服务器")}
                        {proxyField("port", "端口")}
                      </View>
                    )}
                  </If>
                  <If
                    when={
                      proxy().mode === "system" ||
                      proxy().mode === "environment"
                    }
                  >
                    {() => (
                      <SettingRow label={environmentLabel} minHeight={55}>
                        <Toggle
                          id="proxy-env"
                          style={{ width: 34 }}
                          label={environmentLabel}
                          checked={!!proxy().preferEnvironment}
                          disabled={busy()}
                          change={(preferEnvironment) => {
                            proxy.set({
                              ...proxy(),
                              mode: "system",
                              preferEnvironment,
                            });
                            if (!proxy().auth)
                              void update({
                                action: "proxy",
                                mode: "system",
                                preferEnvironment,
                              });
                          }}
                        />
                      </SettingRow>
                    )}
                  </If>
                  <If when={proxy().mode !== "off"}>
                    {() => (
                      <View>
                        <SettingRow
                          label="身份验证"
                          minHeight={60}
                          borderBottom={!proxy().auth}
                        >
                          <Toggle
                            id="proxy-auth"
                            style={{ width: 34 }}
                            label="身份验证"
                            checked={!!proxy().auth}
                            disabled={busy()}
                            change={(auth) => {
                              changeProxy({ auth });
                              if (auth && proxy().mode === "environment")
                                proxy.set({ ...proxy(), mode: "system" });
                              if (!auth && proxy().mode !== "custom")
                                saveProxy();
                            }}
                          />
                        </SettingRow>
                        <If when={proxy().auth}>
                          {() => (
                            <View style={{ gap: 14 }}>
                              <View style={{ ...row, gap: 10 }}>
                                <Label style={{ width: "22%" }} wrap>
                                  {caption("用户名")}
                                </Label>
                                <Field
                                  id="proxy-user"
                                  label={caption("用户名")}
                                  disabled={busy()}
                                  style={{ flex: 1, height: 34 }}
                                  value={proxy().user || ""}
                                  change={(user) => changeProxy({ user })}
                                />
                              </View>
                              <View style={{ ...row, gap: 10 }}>
                                <Label style={{ width: "22%" }} wrap>
                                  {caption("密码")}
                                </Label>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <PasswordField
                                    label="密码"
                                    height={34}
                                    disabled={busy()}
                                    placeholder={
                                      proxy().hasPassword ? "••••••••" : ""
                                    }
                                    value={proxy().password || ""}
                                    change={(password) =>
                                      changeProxy({ password })
                                    }
                                  />
                                </View>
                              </View>
                            </View>
                          )}
                        </If>
                        <If when={proxy().mode === "custom" || proxy().auth}>
                          {() => (
                            <View
                              style={{
                                paddingVertical: 20,
                                borderBottomWidth: 1,
                                borderColor: colors().line,
                              }}
                            >
                              <Button
                                id="proxy-save"
                                label={caption("保存")}
                                primary
                                disabled={busy()}
                                onPress={saveProxy}
                                style={{
                                  ...actionStyle,
                                  alignSelf: "flex-end",
                                }}
                              />
                            </View>
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              )}
            </If>
            <If when={p.page === "certificate"}>
              {() => (
                <If
                  when={client()}
                  else={
                    <View>
                      <SettingRow minHeight={60} label="CA 证书">
                        <Toggle
                          label="CA 证书"
                          checked={state()?.ca.enabled}
                          disabled={busy()}
                          change={(enabled) =>
                            void update({ action: "ca", enabled })
                          }
                        />
                      </SettingRow>
                      <If when={state()?.ca.enabled}>
                        {() => (
                          <SettingRow label="CA 文件（PEM）">
                            <Button
                              outline
                              icon="settings-upload"
                              style={{
                                minWidth: 112,
                                maxWidth: "100%",
                                height: 32,
                              }}
                              label={state()?.ca.name || caption("上传文件")}
                              disabled={busy()}
                              onPress={() => void pick("ca")}
                            />
                          </SettingRow>
                        )}
                      </If>
                      <SettingRow
                        minHeight={92}
                        label="客户端证书"
                        borderBottom={false}
                        description="按域名添加和管理 SSL 证书，每个域名只能添加一个证书。"
                      >
                        <Button
                          outline
                          label={caption("添加证书")}
                          style={{ minWidth: 90 }}
                          disabled={busy()}
                          onPress={() => editClient()}
                        />
                      </SettingRow>
                      <Each
                        of={state()?.clients || []}
                        key={(c: RecordData) => c.id}
                      >
                        {(c) => (
                          <SettingRow label={c().host + ":" + c().port}>
                            <Button
                              label={caption("编辑")}
                              disabled={busy()}
                              onPress={() => editClient(c())}
                            />
                            <Button
                              label={caption("删除")}
                              disabled={busy()}
                              color={colors().red}
                              onPress={() => void confirm("deleteClient", c())}
                            />
                          </SettingRow>
                        )}
                      </Each>
                    </View>
                  }
                >
                  {() => (
                    <View style={{ minHeight: p.height }}>
                      <Button
                        label={caption("返回客户端证书")}
                        icon="settings-back"
                        style={{
                          alignSelf: "flex-start",
                          height: 69,
                          paddingHorizontal: 0,
                          gap: 10,
                        }}
                        onPress={back}
                      />
                      <SettingRow label="域名/HOST" minHeight={60}>
                        <View
                          style={{
                            ...row,
                            width: 298,
                            maxWidth: "100%",
                            gap: 12,
                          }}
                        >
                          <View
                            style={{
                              ...row,
                              flex: 1,
                              minWidth: 0,
                              height: 34,
                              borderWidth: 1,
                              borderRadius: 4,
                              borderColor: colors().edge,
                              overflow: "hidden",
                            }}
                          >
                            <View
                              style={{
                                height: "100%",
                                justifyContent: "center",
                                paddingHorizontal: 11,
                                borderRightWidth: 1,
                                borderColor: colors().edge,
                                backgroundColor: colors().subtle,
                              }}
                            >
                              <Label color={colors().secondary}>https://</Label>
                            </View>
                            <Field
                              id="client-host"
                              label={caption("证书域名")}
                              readonly={!!client()?.id}
                              placeholder="example.com"
                              value={client()?.host || ""}
                              style={{ flex: 1, height: 32, borderWidth: 0 }}
                              change={(host) => changeClient({ host })}
                            />
                          </View>
                          <Field
                            id="client-port"
                            label={caption("证书端口")}
                            readonly={!!client()?.id}
                            value={client()?.port || ""}
                            placeholder="443"
                            style={{ width: 66, height: 34 }}
                            change={(port) => changeClient({ port })}
                          />
                        </View>
                      </SettingRow>
                      <Each of={Object.entries(material)}>
                        {(entry) => (
                          <SettingRow label={entry()[1]} minHeight={60}>
                            <Button
                              title={caption(entry()[1])}
                              icon="settings-upload"
                              style={{
                                minWidth: 112,
                                maxWidth: "100%",
                                height: 32,
                                gap: 8,
                              }}
                              label={
                                client()?.[entry()[0] + "Name"] ||
                                caption("上传文件")
                              }
                              outline
                              disabled={busy()}
                              onPress={() =>
                                void pick(entry()[0] as keyof typeof material)
                              }
                            />
                          </SettingRow>
                        )}
                      </Each>
                      <SettingRow label="私钥密码" minHeight={60}>
                        <View style={{ width: 280, maxWidth: "100%" }}>
                          <PasswordField
                            label="私钥密码"
                            height={34}
                            disabled={busy()}
                            placeholder={caption("请输入私钥密码")}
                            value={client()?.passphrase || ""}
                            change={(passphrase) =>
                              changeClient({ passphrase })
                            }
                          />
                        </View>
                      </SettingRow>
                      <View
                        style={{
                          ...row,
                          flexGrow: 1,
                          alignItems: "flex-end",
                          justifyContent: "flex-end",
                          gap: 12,
                          paddingTop: 20,
                        }}
                      >
                        <Button
                          id="client-back"
                          outline
                          label={caption("返回")}
                          style={actionStyle}
                          onPress={back}
                        />
                        <Button
                          id="client-submit"
                          label={caption(client()?.id ? "保存" : "添加")}
                          primary
                          disabled={
                            busy() ||
                            !client()?.host ||
                            !(
                              client()?.pfxName ||
                              (client()?.certName && client()?.keyName)
                            )
                          }
                          style={actionStyle}
                          onPress={() => {
                            const d = client()!;
                            const input: RecordData = {
                              action: "client",
                              host: d.host.trim(),
                              port: d.port || "443",
                              ...(d.id && { id: d.id }),
                              ...((!d.id || d.passphrase) && {
                                passphrase: d.passphrase || "",
                              }),
                            };
                            for (const k of Object.keys(material))
                              if (d[k] !== undefined) {
                                input[k] = d[k];
                                if (d[k]) input[k + "Name"] = d[k + "Name"];
                              }
                            void update(input);
                          }}
                        />
                      </View>
                    </View>
                  )}
                </If>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={message()}>
        {() => (
          <Label wrap color={failed() ? colors().red : colors().muted}>
            {caption(message())}
          </Label>
        )}
      </If>
    </View>
  );
}
