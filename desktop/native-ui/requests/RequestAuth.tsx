import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import { Picker, View, cleanup, openUrl, signal, type JSX } from "nsh";
import { confirmDialog } from "../ConfirmDialog";
import {
  debugAuthChoices,
  debugAuthChoice,
  updateDebugAuthChoice,
  usesDebugAuthChoice,
} from "../../../src/shared/debug-auth-choice.js";
import {
  commonHTTPFields,
  authNotes,
  fields,
  hints,
  httpMethodLabels,
  httpRequestMethodLabels,
  secret,
} from "../../../src/shared/auth-field-model.js";
import { authTypes } from "../../../src/shared/auth-model.js";
import { asapAlgorithms } from "../../../src/shared/asap-auth-model.js";
import { digestAlgorithms } from "../../../src/shared/digest-policy-model.js";
import { jwtAlgorithms } from "../../../src/shared/jwt-auth-model.js";
import {
  Check,
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "../controls";
import { CodeEditor } from "../CodeEditor";
import { authChoices } from "../AuthScope";
import { ShareWindow } from "../ShareWindow";
import type { RecordData, Workspace } from "../workspace";

function AuthCodeBox(p: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  height?: number;
  stacked?: boolean;
  change: (v: string) => void;
}) {
  const expanded = signal(false);
  const editorStyles = () => ({
    gutter: {
      width: 42,
      alignItems: "flex-end" as const,
      paddingRight: 10,
      borderRightWidth: 1,
      borderRightColor: colors().line,
      backgroundColor: colors().bg,
    },
    content: {
      paddingLeft: 10,
      paddingRight: 32,
      paddingVertical: 6,
    },
  });
  return (
    <View style={{ position: "relative", width: "100%" }}>
      <CodeEditor
        testID={p.id}
        accessibilityLabel={p.label}
        value={p.value}
        language="json"
        placeholder={p.placeholder}
        onChange={({ value }) => p.change(value)}
        readOnly={p.disabled}
        focusable={!p.disabled}
        accessibilityState={{ disabled: p.disabled }}
        lineNumbers
        folding={false}
        softWrap
        fontSize={points(13)}
        lineHeight={points(20)}
        style={{
          width: "100%",
          height: p.height ?? 148,
          minWidth: 0,
          borderWidth: 1,
          borderColor: colors().edge,
          borderRadius: cornerRadius + 2,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
        focusStyle={{
          borderColor: colors().blue,
          boxShadow: colors().focusGlow,
        }}
        styles={editorStyles()}
      />
      <Button
        id={p.id + "-expand"}
        title="展开编辑器"
        icon="editor-expand"
        size={13}
        style={{
          position: "absolute",
          top: 4,
          right: 6,
          width: 24,
          height: 24,
          paddingHorizontal: 0,
        }}
        onPress={() => expanded.set(true)}
      />
      <If when={expanded()}>
        {() => (
          <ShareWindow
            title={p.label}
            framed
            stacked={p.stacked}
            width={680}
            height={460}
            close={() => expanded.set(false)}
          >
            <CodeEditor
              accessibilityLabel={p.label}
              value={p.value}
              language="json"
              placeholder={p.placeholder}
              onChange={({ value }) => p.change(value)}
              readOnly={p.disabled}
              focusable={!p.disabled}
              lineNumbers
              folding={false}
              softWrap
              fontSize={points(13)}
              lineHeight={points(20)}
              style={{
                flex: 1,
                minHeight: 320,
                minWidth: 0,
                borderWidth: 1,
                borderColor: colors().edge,
                borderRadius: cornerRadius + 2,
                backgroundColor: colors().bg,
                overflow: "hidden",
              }}
              focusStyle={{
                borderColor: colors().blue,
                boxShadow: colors().focusGlow,
              }}
              styles={{
                ...editorStyles(),
                content: {
                  paddingLeft: 12,
                  paddingRight: 12,
                  paddingVertical: 8,
                },
              }}
            />
          </ShareWindow>
        )}
      </If>
    </View>
  );
}

function address(raw: unknown) {
  if (typeof raw !== "string") throw Error("授权服务没有返回有效网址");
  const url = new URL(raw);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("授权网址须为 HTTP 或 HTTPS");
  return url.href;
}
type Authorization = {
  one: boolean;
  id: string;
  url: string;
  callback: string;
};
function Grant(p: {
  w: Workspace;
  auth: () => RecordData;
  current: () => boolean;
  change: (v: RecordData) => void;
  scoped?: boolean;
  align?: "start" | "end";
}) {
  const w = p.w,
    owner = w.project()!.id,
    type = p.auth().type,
    one = type === "oauth1";
  const flow = signal<Authorization | null>(null),
    pin = signal(""),
    busy = signal(false),
    error = signal("");
  let live = true,
    original: RecordData | null = null,
    opener: any;
  const owns = () =>
    live && w.project()?.id === owner && p.current() && p.auth() === original;
  function cancel(id: string) {
    void w.api("/oauth1/cancel", "POST", { id }).catch(() => {});
  }
  let pendingGrant: string | undefined;
  function abandonGrant() {
    if (pendingGrant) cancel(pendingGrant);
    pendingGrant = undefined;
  }
  cleanup(() => {
    live = false;
    abandonGrant();
  });
  function close() {
    abandonGrant();
    flow.set(null);
    pin.set("");
    error.set("");
    setTimeout(() => {
      if (live) opener?.focus();
    }, 0);
  }
  function apply(result: RecordData) {
    if (!owns()) throw Error("原接口认证已变化，请重新授权");
    if (
      typeof result?.accessToken !== "string" ||
      !result.accessToken ||
      (one && typeof result.tokenSecret !== "string") ||
      (!one &&
        result.refreshToken != null &&
        typeof result.refreshToken !== "string")
    )
      throw Error("授权服务返回的令牌字段不完整");
    const next = one
      ? { accessToken: result.accessToken, tokenSecret: result.tokenSecret }
      : {
          token: result.accessToken,
          ...(result.refreshToken ? { refreshToken: result.refreshToken } : {}),
        };
    p.change({ ...original, ...next });
    w.say(
      one
        ? "OAuth1 令牌已获取，尚未保存到磁盘"
        : "OAuth 令牌已获取，尚未保存到磁盘",
    );
  }
  async function start() {
    if (busy() || flow() || !p.current() || p.auth().type !== type) return;
    original = p.auth();
    busy.set(true);
    error.set("");
    try {
      if (one) {
        const { action } = await confirmDialog.show({
          tone: "warning",
          title: "OAuth1 授权",
          description:
            "将向填写的 OAuth1 端点请求临时令牌，并在授权后交换访问令牌。",
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            { id: "begin", label: "继续" },
          ],
        });
        if (action !== "begin" || !owns()) return;
      }
      if (
        !one &&
        original!.grantType !== "authorization_code" &&
        original!.grantType !== "authorization_code_with_pkce"
      ) {
        const result = await w.api("/oauth/token", "POST", original);
        if (owns()) {
          apply(result);
          close();
        }
        return;
      }
      const result = await w.api(
        one ? "/oauth1/start" : "/oauth/start",
        "POST",
        original,
      );
      if (typeof result.id !== "string" || !result.id)
        throw Error("授权服务未返回流程标识");
      if (!owns()) {
        if (one) cancel(result.id);
        return;
      }
      try {
        flow.set({
          id: result.id,
          one,
          url: address(result.authorizationUrl),
          callback: one ? "" : address(result.redirectUri),
        });
        if (one) pendingGrant = result.id;
      } catch (e) {
        if (one) cancel(result.id);
        throw e;
      }
    } catch (e) {
      if (live) error.set((e as Error).message);
    } finally {
      if (live) busy.set(false);
    }
  }
  async function finish(dismiss: () => void) {
    const current = flow();
    if (busy() || !current) return;
    if (!owns()) {
      error.set("原接口认证已变化，请重新授权");
      return;
    }
    if (one && !pin().trim()) {
      error.set("请输入 Verifier / PIN");
      return;
    }
    busy.set(true);
    error.set("");
    try {
      const reply = one
        ? await w.api("/oauth1/complete", "POST", {
            id: current.id,
            verifier: pin().trim(),
          })
        : await w.api("/oauth/status/" + encodeURIComponent(current.id));
      if (!owns() || flow() !== current) return;
      if (!one && reply.status !== "completed")
        throw Error(
          reply.status === "error" ? reply.error || "授权失败" : "授权尚未完成",
        );
      pendingGrant = undefined;
      apply(one ? reply : reply.result);
      dismiss();
    } catch (e) {
      if (live && flow() === current) error.set((e as Error).message);
    } finally {
      if (live) busy.set(false);
    }
  }
  return (
    <View
      style={{
        gap: 8,
        alignItems: p.align === "end" ? "flex-end" : "flex-start",
      }}
    >
      <Button
        id="auth-grant"
        bind={(v) => (opener = v)}
        primary
        disabled={busy() || !!flow() || !p.current()}
        label={one ? "OAuth1 授权（OOB/PIN）" : "获取Token"}
        style={{ height: 32 }}
        onPress={start}
      />
      <If when={!!error() && !flow()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
      <If when={flow()}>
        {() => (
          <ShareWindow
            title={one ? "OAuth1 OOB/PIN 授权" : "OAuth 授权"}
            framed
            form
            stacked={p.scoped}
            height={365}
            width={640}
            action={one ? "交换访问令牌" : "检查授权结果"}
            close={close}
            submit={finish}
            locked={busy()}
          >
            <If when={!one}>
              {() => (
                <>
                  <Label>请先在身份提供方登记此回调地址</Label>
                  <Field
                    label="回调地址"
                    value={flow()!.callback}
                    change={() => {}}
                    readonly
                    revealStart
                  />
                </>
              )}
            </If>
            <Button
              outline
              label={one ? "打开服务授权页面" : "打开授权页面"}
              style={{ alignSelf: "flex-start" }}
              onPress={() => {
                const current = flow();
                if (current && owns())
                  w.act(async () => {
                    if (one) {
                      const reply = await w.api(
                        "/oauth1/status/" + encodeURIComponent(current.id),
                      );
                      if (flow() !== current || !owns()) return;
                      if (reply.status !== "pending") {
                        error.set("授权流程已结束，请重新授权");
                        return;
                      }
                    }
                    if (!(await openUrl(current.url)).opened)
                      throw Error("未能打开授权页面");
                  });
              }}
            />
            <Label wrap color={colors().muted}>
              {one
                ? "在服务页面授权后复制验证码。流程 5 分钟后过期，临时令牌密钥仅保留在内存。"
                : "授权结束后返回这里检查结果。流程 5 分钟后过期。"}
            </Label>
            <If when={one}>
              {() => (
                <Field
                  label="Verifier / PIN"
                  value={pin()}
                  change={pin.set}
                  secret
                />
              )}
            </If>
            <If when={!!error()}>
              {() => (
                <Label color={colors().red} wrap>
                  {error()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
    </View>
  );
}

type OAuth2ParamRow = {
  key?: string;
  value?: string;
  sendIn?: string;
  enabled?: boolean;
};

const oauth2MoreTabs = [
  {
    id: "auth" as const,
    label: "Auth Request",
    field: "authRequestParams",
    note: "添加为授权请求的请求 URL 中的查询参数。",
    withSendIn: false,
  },
  {
    id: "token" as const,
    label: "Token Request",
    field: "tokenRequestParams",
    note: "添加为令牌请求的请求 URL 中的查询参数。",
    withSendIn: true,
  },
  {
    id: "refresh" as const,
    label: "Refresh Request",
    field: "refreshRequestParams",
    note: "在添加或更新参数时，需要生成并使用新的访问令牌以应用更改。",
    withSendIn: true,
  },
];

const oauth2SendInOptions = [
  { value: "body", label: "Request Body" },
  { value: "query", label: "Request URL" },
  { value: "header", label: "Request Headers" },
];

function OAuth2RequestParamsPanel(p: {
  authorization: boolean;
  tab: () => "auth" | "token" | "refresh";
  setTab: (next: "auth" | "token" | "refresh") => void;
  auth: () => RecordData;
  disabled: () => boolean;
  updateRows: (field: string, rows: OAuth2ParamRow[]) => void;
}) {
  const tabs = () => p.authorization ? oauth2MoreTabs : oauth2MoreTabs.slice(1);
  const currentTab = () => tabs().find((item) => item.id === p.tab()) ?? tabs()[0];
  const storedRows = (): OAuth2ParamRow[] => {
    const raw = p.auth()[currentTab().field];
    return Array.isArray(raw) ? raw : [];
  };
  const displayRows = () => {
    const list = storedRows();
    const withSendIn = currentTab().withSendIn;
    return [
      ...list.map((item, index) => ({
        index,
        draft: false,
        key: String(item?.key ?? ""),
        value: String(item?.value ?? ""),
        sendIn: String(item?.sendIn ?? "body"),
        enabled: item?.enabled !== false,
      })),
      {
        index: list.length,
        draft: true,
        key: "",
        value: "",
        sendIn: withSendIn ? "body" : "",
        enabled: true,
      },
    ];
  };
  const editRow = (index: number, patchRow: Partial<OAuth2ParamRow>) => {
    if (p.disabled()) return;
    const field = currentTab().field;
    const withSendIn = currentTab().withSendIn;
    const list = [...storedRows()];
    const base: OAuth2ParamRow =
      index < list.length
        ? { ...list[index] }
        : {
            key: "",
            value: "",
            enabled: true,
            ...(withSendIn ? { sendIn: "body" } : {}),
          };
    const nextRow = { ...base, ...patchRow };
    if (index < list.length) list[index] = nextRow;
    else list.push(nextRow);
    p.updateRows(field, list);
  };
  const removeRow = (index: number) => {
    if (p.disabled()) return;
    const field = currentTab().field;
    const list = storedRows().filter((_, i) => i !== index);
    p.updateRows(field, list);
  };
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          padding: 3,
          gap: 2,
          borderRadius: cornerRadius + 2,
          backgroundColor: colors().subtle,
        }}
      >
        <Each of={tabs()} key={(item) => item.id}>
          {(item) => {
            const active = () => currentTab().id === item().id;
            return (
              <Button
                id={"oauth2-more-tab-" + item().id}
                label={item().label}
                selected={active()}
                onPress={() => p.setTab(item().id)}
                style={{
                  height: 28,
                  paddingHorizontal: 12,
                  borderRadius: cornerRadius,
                  backgroundColor: active() ? colors().bg : "transparent",
                }}
                hoverStyle={{
                  backgroundColor: active() ? colors().bg : colors().hover,
                }}
                labelStyle={{
                  color: active() ? colors().text : colors().muted,
                  fontWeight: active() ? "500" : "400",
                }}
              />
            );
          }}
        </Each>
      </View>
      <Label wrap color={colors().muted}>
        {currentTab().note}
      </Label>
      <View
        style={{
          width: "100%",
          borderWidth: 1,
          borderColor: colors().edge,
          borderRadius: cornerRadius + 2,
          backgroundColor: colors().bg,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            height: 32,
            borderBottomWidth: 1,
            borderBottomColor: colors().line,
            backgroundColor: colors().bg,
          }}
        >
          <View style={{ width: 40, flexShrink: 0 }} />
          <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 8 }}>
            <Label color={colors().secondary}>Key</Label>
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 8 }}>
            <Label color={colors().secondary}>Value</Label>
          </View>
          <If when={currentTab().withSendIn}>
            {() => (
              <View style={{ width: 152, flexShrink: 0, paddingHorizontal: 8 }}>
                <Label color={colors().secondary}>Send In</Label>
              </View>
            )}
          </If>
          <View style={{ width: 30, flexShrink: 0 }} />
        </View>
        <Each
          of={displayRows()}
          key={(item) => currentTab().id + "-" + item.index}
        >
          {(item) => {
            const last = () => item().index === displayRows().length - 1;
            return (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  minHeight: 36,
                  borderBottomWidth: last() ? 0 : 1,
                  borderBottomColor: colors().line,
                }}
              >
                <View
                  style={{
                    width: 40,
                    flexShrink: 0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Check
                    id={"oauth2-param-enabled-" + item().index}
                    layout="cell"
                    label="启用参数"
                    checked={item().enabled}
                    disabled={p.disabled() || item().draft}
                    onChange={(checked) =>
                      editRow(item().index, { enabled: checked })
                    }
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Field
                    id={"oauth2-param-key-" + item().index}
                    cell
                    disabled={p.disabled()}
                    label="Key"
                    placeholder=""
                    value={item().key}
                    change={(v) => editRow(item().index, { key: v })}
                    style={{ width: "100%", height: 34 }}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Field
                    id={"oauth2-param-value-" + item().index}
                    cell
                    disabled={p.disabled()}
                    label="Value"
                    placeholder=""
                    value={item().value}
                    change={(v) => editRow(item().index, { value: v })}
                    style={{ width: "100%", height: 34 }}
                  />
                </View>
                <If when={currentTab().withSendIn}>
                  {() => (
                    <View style={{ width: 152, flexShrink: 0 }}>
                      <Choice
                        id={"oauth2-param-sendin-" + item().index}
                        cell
                        label="Send In"
                        color={colors().text}
                        disabled={p.disabled()}
                        value={item().sendIn || "body"}
                        options={oauth2SendInOptions}
                        change={(v) => editRow(item().index, { sendIn: v })}
                        style={{ width: "100%", height: 34 }}
                      />
                    </View>
                  )}
                </If>
                <View
                  style={{
                    width: 30,
                    flexShrink: 0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <If when={!item().draft && !p.disabled()}>
                    {() => (
                      <Button
                        id={"oauth2-param-remove-" + item().index}
                        title="删除参数"
                        icon="delete"
                        hoverColor={colors().red}
                        size={14}
                        onPress={() => removeRow(item().index)}
                        style={{
                          width: 24,
                          height: 24,
                          paddingHorizontal: 0,
                        }}
                      />
                    )}
                  </If>
                </View>
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

export function RequestAuth(p: {
  w: Workspace;
  eventStream?: boolean;
  editable?: () => boolean;
  draft?: {
    auth: () => RecordData;
    change: (auth: RecordData) => void;
    editable: () => boolean;
    methods: Map<string, RecordData>;
  };
}) {
  const w = p.w,
    owner = w.project()?.id,
    selected = w.selected(),
    mode = w.mode(),
    request = () => w.current()!,
    auth = () => p.draft?.auth() ?? request().auth ?? {},
    type = () => auth().type || "none";
  const ordinary = () =>
      !!p.draft || usesDebugAuthChoice(w.project(), request()),
    choice = () =>
      ordinary() && !p.draft ? debugAuthChoice(request()) : type();
  const width = signal(700),
    narrow = () => width() < 500,
    moreOpen = signal(false),
    oauth2MoreTab = signal<"auth" | "token" | "refresh">("auth");
  const disabled = () => Boolean((p.editable && !p.editable()) || (p.draft && !p.draft.editable()));
  const selectStyle = () => ({
    width: "100%" as const,
    height: 32,
    borderWidth: 1,
    borderColor: colors().edge,
    borderRadius: cornerRadius + 2,
  });
  const change = (v: RecordData) => {
      if (p.draft) {
        if (p.draft.editable()) p.draft.change(v);
      } else w.edit({ auth: v });
    },
    patch = (key: string, value: unknown) =>
      change({ ...auth(), [key]: value });
  function choose(next: string) {
    moreOpen.set(false);
    oauth2MoreTab.set("auth");
    const initial = (value: RecordData, methods?: Map<string, RecordData>) =>
      next === "oauth2" && !methods?.has(next)
        ? { ...value, grantType: "authorization_code" }
        : value;
    if (p.draft) {
      const config = { auth: auth(), inheritAuth: false };
      if (updateDebugAuthChoice(config, next, p.draft.methods))
        change(initial(config.auth, p.draft.methods));
      return;
    }
    if (!ordinary()) {
      if (type() !== next) change(initial({ type: next }));
      return;
    }
    const config = { ...request() },
      drafts = w.inactiveAuth.get(request().id) || new Map();
    if (updateDebugAuthChoice(config, next, drafts)) {
      w.inactiveAuth.set(request().id, drafts);
      w.edit({ auth: initial(config.auth, drafts), inheritAuth: config.inheritAuth });
    }
  }
  function withFallback(
    list: { value: string; label: string; disabled?: boolean }[],
    value: string,
  ) {
    return list.some((v) => v.value === value)
      ? list
      : [{ value, label: "已有值（保留）", disabled: true }, ...list];
  }
  function field(
    name: string,
    control: JSX.Element,
    opts?: { align?: "center" | "top" },
  ) {
    const top = opts?.align === "top";
    return (
      <View
        style={{
          flexDirection: narrow() ? "column" : "row",
          gap: narrow() ? 4 : 20,
          alignItems: narrow() ? "stretch" : top ? "flex-start" : "center",
        }}
      >
        {narrow() ? (
          name ? (
            <Label wrap>{name}</Label>
          ) : null
        ) : top ? (
          <View
            style={{
              width: "26.3%",
              minHeight: 32,
              justifyContent: "center",
            }}
          >
            <Label wrap>{name}</Label>
          </View>
        ) : (
          <Label wrap style={{ width: "26.3%" }}>
            {name}
          </Label>
        )}
        <View style={{ ...(narrow() ? {} : { flex: 1 }), minWidth: 0 }}>
          {control}
        </View>
      </View>
    );
  }
  const title = (key: string) =>
    ordinary() ? (commonHTTPFields as RecordData)[type()]?.[key] : undefined;
  const input = (key: string, value: unknown) =>
    typeof value === "object"
      ? JSON.stringify(value)
      : String(
          value ??
            (
              {
                payload: "{}",
                header: "{}",
                claims: "{}",
                headerPrefix: "Bearer",
                queryParamKey: "token",
                ttlSeconds: "60",
              } as RecordData
            )[key] ??
            "",
        );
  const jsonCodeValue = (value: unknown) =>
    value === undefined || value === null
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value, null, 2)
        : String(value);
  const jwtAddTo = () => String(auth().addTokenTo ?? "header");
  const jwtAlgorithm = () => String(auth().algorithm ?? "HS256");
  const jwtAsymmetric = () => !jwtAlgorithm().startsWith("HS");
  const jwtBase64 = () =>
    auth().isSecretBase64Encoded === true ||
    auth().isSecretBase64Encoded === "true";
  const jwtLocations = [
    { value: "header", label: "Request Header" },
    { value: "queryParam", label: "Query Param" },
  ];
  const jwtAlgorithmOptions = jwtAlgorithms.map((v) => ({
    value: v,
    label: v,
  }));
  const digestAlgorithm = () =>
    String(auth().challengePolicy?.algorithm ?? "MD5");
  const digestDisableRetry = () => auth().challengePolicy?.retry === false;
  const digestAlgorithmOptions = digestAlgorithms.map((v) => ({
    value: v,
    label: v,
  }));
  const patchDigestPolicy = (next: { algorithm?: string; retry?: boolean }) =>
    patch("challengePolicy", {
      algorithm: next.algorithm ?? digestAlgorithm(),
      retry: next.retry ?? !digestDisableRetry(),
    });
  const patchOptional = (key: string, value: string) => {
    const next = { ...auth() };
    if (value === "") delete next[key];
    else next[key] = value;
    change(next);
  };
  const grantCurrent = () =>
    w.project()?.id === owner &&
    (p.editable
      ? p.editable()
      : p.draft
      ? p.draft.editable()
      : w.pane() === "apis" &&
        w.selected() === selected &&
        w.mode() === mode &&
        (mode !== "调试" || w.parameter() === "auth"));
  const oauth1Placement = () =>
    String(auth().parameterPolicy?.placement ?? "auto");
  const oauth1IncludeBodyHash = () =>
    auth().parameterPolicy?.includeBodyHash !== false;
  const oauth1IncludeEmpty = () =>
    auth().parameterPolicy?.includeEmptyParams !== false;
  const oauth1HeaderEncoding = () =>
    String(auth().parameterPolicy?.headerEncoding ?? "percent");
  const oauth1SigMethod = () => String(auth().signatureMethod ?? "HMAC-SHA1");
  const oauth1HasOobEndpoints = () =>
    Boolean(
      auth().requestTokenEndpoint ||
        auth().authorizationEndpoint ||
        auth().tokenEndpoint,
    );
  const oauth1Locations = [
    { value: "header", label: "Request Headers" },
    { value: "auto", label: "Request Body / Request URL" },
  ];
  const oauth1SigMethods = [
    "HMAC-SHA1",
    "HMAC-SHA256",
    "HMAC-SHA512",
    "RSA-SHA1",
    "RSA-SHA256",
    "RSA-SHA512",
    "PLAINTEXT",
  ].map((v) => ({ value: v, label: v }));
  const oauth1IsRsa = () => oauth1SigMethod().startsWith("RSA-");
  const patchOAuth1Policy = (next: {
    placement?: string;
    includeBodyHash?: boolean;
    includeEmptyParams?: boolean;
    headerEncoding?: string;
  }) => {
    const updated: RecordData = { ...auth() };
    delete updated.requestTokenEndpoint;
    delete updated.authorizationEndpoint;
    delete updated.tokenEndpoint;
    updated.parameterPolicy = {
      placement: next.placement ?? oauth1Placement(),
      includeBodyHash: next.includeBodyHash ?? oauth1IncludeBodyHash(),
      includeEmptyParams: next.includeEmptyParams ?? oauth1IncludeEmpty(),
      headerEncoding: next.headerEncoding ?? oauth1HeaderEncoding(),
    };
    change(updated);
  };
  const oauth2AddTo = () => String(auth().addTokenTo ?? "header");
  const oauth2Locations = [
    { value: "queryParams", label: "Request URL" },
    { value: "header", label: "Request Headers" },
  ];
  const oauth2GrantType = () =>
    String(auth().grantType ?? "client_credentials");
  const authorizationCode = () => ["authorization_code", "authorization_code_with_pkce"].includes(oauth2GrantType());
  const oauth2GrantOptions = [
    { value: "authorization_code", label: "Authorization Code" },
    {
      value: "authorization_code_with_pkce",
      label: "Authorization Code (With PKCE)",
    },
    { value: "password", label: "Password Credentials" },
    { value: "client_credentials", label: "Client Credentials" },
    { value: "refresh_token", label: "Refresh Token" },
  ];
  const oauth2ClientAuth = () => String(auth().clientAuthentication ?? "basic");
  const oauth2ClientAuthOptions = [
    { value: "basic", label: "Send as Basic Auth header" },
    { value: "body", label: "Send client credentials in body" },
  ];
  const hawkAlgorithm = () => String(auth().algorithm ?? "sha256");
  const hawkAlgorithmOptions = [
    { value: "sha256", label: "sha256" },
    { value: "sha1", label: "sha1" },
  ];
  const hawkPayloadHash = () => auth().payloadHash === "enabled";
  const awsAddTo = () =>
    auth().addAuthDataToQuery === true ? "query" : "header";
  const awsLocations = [
    { value: "header", label: "Request Headers" },
    { value: "query", label: "Request URL" },
  ];
  const ntlmDisableRetry = () => auth().disableRetryRequest === true;
  const asapAlgorithm = () => String(auth().alg ?? "RS256");
  const asapAlgorithmOptions = jwtAlgorithms.map((v) => ({
    value: v,
    label: v,
    disabled: !asapAlgorithms.includes(v),
    help: asapAlgorithms.includes(v) ? undefined : caption("本机 ASAP 仅支持非对称签名"),
  }));
  const customTypes = new Set([
    "apiKey",
    "jwt",
    "digest",
    "oauth1",
    "oauth2",
    "hawk",
    "aws",
    "ntlm",
    "edgegrid",
    "asap",
  ]);
  const choosingFile = signal(false);
  let mounted = true;
  cleanup(() => { mounted = false; });
  async function pickKeyFile() {
    if (!mounted || disabled() || choosingFile()) return;
    const current = auth();
    const owns = () => mounted && !disabled() && current === auth() &&
      owner === w.project()?.id && selected === w.selected() && mode === w.mode();
    choosingFile.set(true);
    try {
      const [file] = await Picker.pickFiles({ multiple: false, maxSize: 64 * 1024 });
      if (!owns() || !file) return;
      if (!file.file || file.status === "tooLarge") throw Error("请选择不超过 64 KiB 的 PEM 文件");
      const bytes = await file.file.arrayBuffer();
      if (!owns()) return;
      const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (!/-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/.test(content))
        throw Error("请选择 PEM 格式的私钥文件");
      patch("privateKey", content);
    } finally {
      if (mounted) choosingFile.set(false);
    }
  }
  const privateKeyField = () => field(
    "Private Key",
    <View style={{ gap: 6 }}>
      <Field id="auth-field-privateKey" disabled={disabled()} label="Private Key"
        placeholder="" multiline value={input("privateKey", auth().privateKey)}
        change={(v) => patch("privateKey", v)} style={{ width: "100%", height: 96 }} />
      <Button id="auth-select-key-file" label="Select File" title={caption("选择私钥文件")}
        disabled={disabled() || choosingFile()} outline style={{ alignSelf: "flex-start" }}
        onPress={() => w.act(pickKeyFile)} />
      <Label size={12} wrap color={colors().muted}>{caption(p.eventStream
        ? "选择的内容仅保留在当前编辑器中"
        : "保存时私钥将以明文写入项目，请勿提交到版本库")}</Label>
    </View>,
    { align: "top" },
  );
  const moreToggle = () => (
    <Button
      id="auth-more-toggle"
      title={moreOpen() ? "收起更多选项" : "展开更多选项"}
      expanded={moreOpen()}
      onPress={() => moreOpen.set(!moreOpen())}
      style={{
        alignSelf: "flex-start",
        height: 28,
        paddingHorizontal: 0,
        gap: 6,
        backgroundColor: "transparent",
      }}
      hoverStyle={{ backgroundColor: "transparent" }}
    >
      <Label color={colors().secondary}>更多</Label>
      <Glyph
        name={moreOpen() ? "chevron-down" : "chevron-right"}
        size={12}
        color={colors().muted}
      />
    </Button>
  );
  return (
    <View
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{
        width: "100%",
        maxWidth: 700,
        alignSelf: "center",
        gap: narrow() ? 10 : 18,
        paddingVertical: 12,
      }}
    >
      {field(
        "类型",
        <Choice
          id={p.eventStream ? "sse-auth-type" : "request-auth"}
          label="认证方式"
          value={choice()}
          color={colors().text}
          disabled={disabled()}
          style={selectStyle()}
          options={(ordinary() ? debugAuthChoices : authTypes)
            .filter((value) => !p.draft || p.eventStream || value !== "inherit")
            .map((value) => ({
              value,
              label:
                (
                  (ordinary()
                    ? httpRequestMethodLabels
                    : httpMethodLabels) as RecordData
                )[value] || value,
              disabled: value === "inherit" && (p.eventStream || request().authSnapshot === true),
            }))}
          change={(next) => w.act(() => choose(next))}
        />,
      )}
      <If when={type() === "jwt"}>
        {() => (
          <>
            {field(
              "添加位置",
              <Choice
                id="auth-field-addTokenTo"
                label="添加位置"
                color={colors().text}
                disabled={disabled()}
                value={jwtAddTo()}
                style={selectStyle()}
                options={withFallback(jwtLocations, jwtAddTo())}
                change={(v) => patch("addTokenTo", v)}
              />,
            )}
            {field(
              "Algorithm",
              <Choice
                id="auth-field-algorithm"
                label="Algorithm"
                color={colors().text}
                disabled={disabled()}
                value={jwtAlgorithm()}
                style={selectStyle()}
                options={withFallback(jwtAlgorithmOptions, jwtAlgorithm())}
                change={(v) => patch("algorithm", v)}
              />,
            )}
            {field(
              "Secret",
              <View style={{ gap: 8 }}>
                <If
                  when={jwtAsymmetric()}
                  else={
                    <Field
                      id="auth-field-secret"
                      disabled={disabled()}
                      label="Secret"
                      placeholder=""
                      value={input("secret", auth().secret)}
                      change={(v) => patch("secret", v)}
                      style={{ width: "100%", height: 32 }}
                    />
                  }
                >
                  {() => (
                    <Field
                      id="auth-field-secret"
                      disabled={disabled()}
                      label="Secret"
                      placeholder="粘贴未加密 PEM 私钥，支持 {{变量}}"
                      value={input("secret", auth().secret)}
                      multiline
                      change={(v) => patch("secret", v)}
                      style={{ width: "100%", height: 96 }}
                    />
                  )}
                </If>
                <Check
                  id="auth-field-isSecretBase64Encoded"
                  label="Secret Base64 encoded"
                  checked={jwtBase64()}
                  disabled={disabled()}
                  hoverable={false}
                  style={{
                    paddingHorizontal: 0,
                    alignSelf: "flex-start",
                    minHeight: 22,
                  }}
                  onChange={(checked) =>
                    patch("isSecretBase64Encoded", checked)
                  }
                >
                  <Label color={colors().secondary}>
                    Secret Base64 encoded
                  </Label>
                </Check>
              </View>,
              { align: "top" },
            )}
            {field(
              "Payload",
              <AuthCodeBox
                id="auth-field-payload"
                label="Payload"
                value={jsonCodeValue(auth().payload)}
                disabled={disabled()}
                stacked={!!p.draft}
                change={(v) => patch("payload", v)}
              />,
              { align: "top" },
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  <If
                    when={jwtAddTo() === "queryParam"}
                    else={field(
                      "Request header prefix",
                      <Field
                        id="auth-field-headerPrefix"
                        disabled={disabled()}
                        label="Request header prefix"
                        placeholder="Bearer"
                        value={input("headerPrefix", auth().headerPrefix)}
                        change={(v) => patch("headerPrefix", v)}
                        style={{ width: "100%", height: 32 }}
                      />,
                    )}
                  >
                    {() =>
                      field(
                        "Query param key",
                        <Field
                          id="auth-field-queryParamKey"
                          disabled={disabled()}
                          label="Query param key"
                          placeholder="token"
                          value={input("queryParamKey", auth().queryParamKey)}
                          change={(v) => patch("queryParamKey", v)}
                          style={{ width: "100%", height: 32 }}
                        />,
                      )
                    }
                  </If>
                  {field(
                    "JWT headers",
                    <AuthCodeBox
                      id="auth-field-header"
                      label="JWT headers"
                      value={jsonCodeValue(auth().header)}
                      disabled={disabled()}
                      stacked={!!p.draft}
                      change={(v) => patch("header", v)}
                    />,
                    { align: "top" },
                  )}
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "digest"}>
        {() => (
          <>
            <View style={{ gap: 10 }}>
              <Label wrap color={colors().muted}>
                Locapi默认会从接收到的响应中提取值，将其添加到请求中，然后重试，是否禁用?
              </Label>
              <Check
                id="auth-field-disableRetryRequest"
                label="禁用重试请求"
                checked={digestDisableRetry()}
                disabled={disabled()}
                hoverable={false}
                style={{
                  paddingHorizontal: 0,
                  alignSelf: "flex-start",
                  minHeight: 22,
                }}
                onChange={(checked) => patchDigestPolicy({ retry: !checked })}
              >
                <Label color={colors().text}>禁用重试请求</Label>
              </Check>
            </View>
            {field(
              "Username",
              <Field
                id="auth-field-username"
                disabled={disabled()}
                label="Username"
                placeholder="Username"
                value={input("username", auth().username)}
                change={(v) => patch("username", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Password",
              <Field
                id="auth-field-password"
                disabled={disabled()}
                label="Password"
                placeholder="Password"
                secret
                value={input("password", auth().password)}
                change={(v) => patch("password", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "Realm",
                    <Field
                      id="auth-field-realm"
                      disabled={disabled()}
                      label="Realm"
                      placeholder="testrealm@example.com"
                      value={input("realm", auth().realm)}
                      change={(v) => patchOptional("realm", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Nonce",
                    <Field
                      id="auth-field-nonce"
                      disabled={disabled()}
                      label="Nonce"
                      placeholder="Nonce"
                      value={input("nonce", auth().nonce)}
                      change={(v) => patchOptional("nonce", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Algorithm",
                    <Choice
                      id="auth-field-algorithm"
                      label="Algorithm"
                      color={colors().text}
                      disabled={disabled()}
                      value={digestAlgorithm()}
                      style={selectStyle()}
                      options={withFallback(
                        digestAlgorithmOptions,
                        digestAlgorithm(),
                      )}
                      change={(v) => patchDigestPolicy({ algorithm: v })}
                    />,
                  )}
                  {field(
                    "qop",
                    <Field
                      id="auth-field-qop"
                      disabled={disabled()}
                      label="qop"
                      placeholder="e.g. auth-int"
                      value={input("qop", auth().qop)}
                      change={(v) => patchOptional("qop", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Nonce Count",
                    <Field
                      id="auth-field-nc"
                      disabled={disabled()}
                      label="Nonce Count"
                      placeholder="e.g. 00000001"
                      value={input("nc", auth().nc)}
                      change={(v) => patchOptional("nc", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Client Nonce",
                    <Field
                      id="auth-field-cnonce"
                      disabled={disabled()}
                      label="Client Nonce"
                      placeholder="e.g. 0a4f113b"
                      value={input("cnonce", auth().cnonce)}
                      change={(v) => patchOptional("cnonce", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Opaque",
                    <Field
                      id="auth-field-opaque"
                      disabled={disabled()}
                      label="Opaque"
                      placeholder="Opaque"
                      value={input("opaque", auth().opaque)}
                      change={(v) => patchOptional("opaque", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "apiKey"}>
        {() => {
          const loc = () => String(auth().in ?? "header");
          const list = () => [
            {
              value: "header",
              label: "Header",
              disabled: auth().queryEncoding !== undefined,
            },
            { value: "query", label: "Query Params" },
          ];
          return (
            <>
              {field(
                "Key",
                <Field
                  id="auth-field-key"
                  disabled={disabled()}
                  label="Key"
                  placeholder="键"
                  value={input("key", auth().key)}
                  change={(v) => patch("key", v)}
                  style={{ width: "100%", height: 32 }}
                />,
              )}
              {field(
                "Value",
                <Field
                  id="auth-field-value"
                  disabled={disabled()}
                  label="Value"
                  placeholder="值（支持变量）"
                  secret
                  value={input("value", auth().value)}
                  change={(v) => patch("value", v)}
                  style={{ width: "100%", height: 32 }}
                />,
              )}
              {field(
                "添加位置",
                <Choice
                  id="auth-field-in"
                  label="API Key 位置"
                  color={colors().text}
                  disabled={disabled()}
                  value={loc()}
                  style={selectStyle()}
                  options={withFallback(list(), loc())}
                  change={(v) => patch("in", v)}
                />,
              )}
            </>
          );
        }}
      </If>
      <If when={type() === "oauth1"}>
        {() => (
          <>
            {field(
              "添加位置",
              <Choice
                id="auth-field-placement"
                label="添加位置"
                color={colors().text}
                disabled={disabled()}
                value={oauth1Placement()}
                style={selectStyle()}
                options={withFallback(oauth1Locations, oauth1Placement())}
                change={(v) => patchOAuth1Policy({ placement: v })}
              />,
            )}
            {field(
              "Signature Method",
              <Choice
                id="auth-field-signatureMethod"
                label="签名算法"
                color={colors().text}
                disabled={disabled()}
                value={oauth1SigMethod()}
                style={selectStyle()}
                options={withFallback(oauth1SigMethods, oauth1SigMethod())}
                change={(v) => patch("signatureMethod", v)}
              />,
            )}
            {field(
              "Consumer Key",
              <Field
                id="auth-field-consumerKey"
                disabled={disabled()}
                label="Consumer Key"
                placeholder=""
                value={input("consumerKey", auth().consumerKey)}
                change={(v) => patch("consumerKey", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            <If
              when={oauth1IsRsa()}
              else={
                <>
                  {field(
                    "Consumer Secret",
                    <Field
                      id="auth-field-consumerSecret"
                      disabled={disabled()}
                      label="Consumer Secret"
                      placeholder=""
                      secret
                      value={input("consumerSecret", auth().consumerSecret)}
                      change={(v) => patch("consumerSecret", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Token Secret",
                    <Field
                      id="auth-field-tokenSecret"
                      disabled={disabled()}
                      label="Token Secret"
                      placeholder=""
                      secret
                      value={input("tokenSecret", auth().tokenSecret)}
                      change={(v) => patch("tokenSecret", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Access Token",
                    <Field
                      id="auth-field-accessToken"
                      disabled={disabled()}
                      label="Access Token"
                      placeholder=""
                      secret
                      value={input("accessToken", auth().accessToken)}
                      change={(v) => patch("accessToken", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </>
              }
            >
              {() => (
                <>
                  {privateKeyField()}
                  <If when={Boolean(auth().privateKeyPassphrase)}>
                    {() =>
                      field(
                        "Private Key Passphrase",
                        <Field
                          id="auth-field-privateKeyPassphrase"
                          disabled={disabled()}
                          label="Private Key Passphrase"
                          placeholder=""
                          secret
                          value={input(
                            "privateKeyPassphrase",
                            auth().privateKeyPassphrase,
                          )}
                          change={(v) =>
                            patchOptional("privateKeyPassphrase", v)
                          }
                          style={{ width: "100%", height: 32 }}
                        />,
                      )
                    }
                  </If>
                </>
              )}
            </If>
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "Callback Url",
                    <Field
                      id="auth-field-callback"
                      disabled={disabled()}
                      label="Callback Url"
                      placeholder=""
                      value={input("callback", auth().callback)}
                      change={(v) => patchOptional("callback", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Verifier",
                    <Field
                      id="auth-field-verifier"
                      disabled={disabled()}
                      label="Verifier"
                      placeholder=""
                      value={input("verifier", auth().verifier)}
                      change={(v) => patchOptional("verifier", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Timestamp",
                    <Field
                      id="auth-field-timestamp"
                      disabled={disabled()}
                      label="Timestamp"
                      placeholder=""
                      value={input("timestamp", auth().timestamp)}
                      change={(v) => patchOptional("timestamp", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Nonce",
                    <Field
                      id="auth-field-nonce"
                      disabled={disabled()}
                      label="Nonce"
                      placeholder=""
                      value={input("nonce", auth().nonce)}
                      change={(v) => patchOptional("nonce", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Version",
                    <Field
                      id="auth-field-version"
                      disabled={disabled()}
                      label="Version"
                      placeholder=""
                      value={String(auth().version ?? "1.0")}
                      change={(v) => patchOptional("version", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Realm",
                    <Field
                      id="auth-field-realm"
                      disabled={disabled()}
                      label="Realm"
                      placeholder=""
                      value={input("realm", auth().realm)}
                      change={(v) => patchOptional("realm", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  <View style={{ gap: 10 }}>
                    <Check
                      id="auth-field-includeBodyHash"
                      label="Include body hash"
                      checked={oauth1IncludeBodyHash()}
                      disabled={disabled()}
                      hoverable={false}
                      style={{
                        paddingHorizontal: 0,
                        alignSelf: "flex-start",
                        minHeight: 22,
                      }}
                      onChange={(checked) =>
                        patchOAuth1Policy({ includeBodyHash: checked })
                      }
                    >
                      <Label color={colors().secondary}>
                        Include body hash
                      </Label>
                    </Check>
                    <Check
                      id="auth-field-includeEmptyParams"
                      label="Add empty parameters to signature"
                      checked={oauth1IncludeEmpty()}
                      disabled={disabled()}
                      hoverable={false}
                      style={{
                        paddingHorizontal: 0,
                        alignSelf: "flex-start",
                        minHeight: 22,
                      }}
                      onChange={(checked) =>
                        patchOAuth1Policy({ includeEmptyParams: checked })
                      }
                    >
                      <Label color={colors().secondary}>
                        Add empty parameters to signature
                      </Label>
                    </Check>
                  </View>
              <If when={oauth1HasOobEndpoints() && !p.eventStream}>
                    {() =>
                      field(
                        "",
                        <Grant
                          w={w}
                          auth={auth}
                          current={grantCurrent}
                          change={change}
                          scoped={!!p.draft}
                        />,
                        { align: "top" },
                      )
                    }
                  </If>
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "oauth2"}>
        {() => (
          <>
            {field(
              "添加位置",
              <Choice
                id="auth-field-addTokenTo"
                label="添加位置"
                color={colors().text}
                disabled={disabled()}
                value={oauth2AddTo()}
                style={selectStyle()}
                options={withFallback(oauth2Locations, oauth2AddTo())}
                change={(v) => patch("addTokenTo", v)}
              />,
            )}
            {field(
              "Header Prefix",
              <Field
                id="auth-field-headerPrefix"
                disabled={disabled()}
                label="Header Prefix"
                placeholder="Bearer"
                value={input("headerPrefix", auth().headerPrefix)}
                change={(v) => patch("headerPrefix", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Token",
              <Field
                id="auth-field-token"
                disabled={disabled()}
                label="Token"
                placeholder=""
                secret
                value={input("token", auth().token)}
                change={(v) => patch("token", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            <View style={{ height: 1, backgroundColor: colors().line }} />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <Label style={{ fontWeight: "500" }}>获取Token</Label>
                <If when={!p.eventStream} else={<Button label="获取Token" disabled onPress={() => {}} />}>
                  {() => <Grant w={w} auth={auth} current={grantCurrent} change={change}
                    scoped={!!p.draft} align="end" />}
                </If>
            </View>
            {field(
              "Grant type",
              <Choice
                id="auth-field-grantType"
                label="授权方式"
                color={colors().text}
                disabled={disabled()}
                value={oauth2GrantType()}
                style={selectStyle()}
                options={withFallback(oauth2GrantOptions, oauth2GrantType())}
                change={(v) => {
                  oauth2MoreTab.set("auth");
                  patch("grantType", v);
                }}
              />,
            )}
            <If when={authorizationCode()}>{() => <>
            {field(
              "Callback URL",
              <Field
                id="auth-field-redirectUri"
                disabled={disabled()}
                label="Callback URL"
                placeholder=""
                value={input("redirectUri", auth().redirectUri)}
                change={(v) => patchOptional("redirectUri", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Auth URL",
              <Field
                id="auth-field-authorizationEndpoint"
                disabled={disabled()}
                label="Auth URL"
                placeholder=""
                value={input(
                  "authorizationEndpoint",
                  auth().authorizationEndpoint,
                )}
                change={(v) => patch("authorizationEndpoint", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            </>}</If>
            {field(
              "Access Token URL",
              <Field
                id="auth-field-tokenEndpoint"
                disabled={disabled()}
                label="Access Token URL"
                placeholder=""
                value={input("tokenEndpoint", auth().tokenEndpoint)}
                change={(v) => patch("tokenEndpoint", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Client ID",
              <Field
                id="auth-field-clientId"
                disabled={disabled()}
                label="Client ID"
                placeholder=""
                value={input("clientId", auth().clientId)}
                change={(v) => patch("clientId", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Client Secret",
              <Field
                id="auth-field-clientSecret"
                disabled={disabled()}
                label="Client Secret"
                placeholder=""
                secret
                value={input("clientSecret", auth().clientSecret)}
                change={(v) => patch("clientSecret", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            <If when={oauth2GrantType() === "password"}>
              {() => (
                <>
                  {field(
                    "Username",
                    <Field
                      id="auth-field-username"
                      disabled={disabled()}
                      label="Username"
                      placeholder=""
                      value={input("username", auth().username)}
                      change={(v) => patchOptional("username", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Password",
                    <Field
                      id="auth-field-password"
                      disabled={disabled()}
                      label="Password"
                      placeholder=""
                      secret
                      value={input("password", auth().password)}
                      change={(v) => patchOptional("password", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </>
              )}
            </If>
            <If when={oauth2GrantType() === "authorization_code_with_pkce"}>
              {() => (
                <>
                  {/* The authorization service owns both values. Never persist a verifier in the draft. */}
                  {field(
                    "Code Challenge Method",
                    <Choice
                      id="auth-field-challengeAlgorithm"
                      label="Code Challenge Method"
                      value="S256"
                      disabled={disabled()}
                      style={selectStyle()}
                      color={colors().text}
                      options={[
                        { value: "S256", label: "SHA-256" },
                        {
                          value: "plain",
                          label: "Plain",
                          disabled: true,
                          help: caption("本机授权流程仅支持 SHA-256（S256）"),
                        },
                      ]}
                      change={() => {}}
                    />,
                  )}
                  {field(
                    "Code Verifier",
                    <Field
                      id="auth-field-codeVerifier"
                      label="Code Verifier"
                      value=""
                      placeholder={caption("授权时自动生成")}
                      readonly
                      change={() => {}}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </>
              )}
            </If>
            {field(
              "Scope",
              <Field
                id="auth-field-scope"
                disabled={disabled()}
                label="Scope"
                placeholder=""
                value={input("scope", auth().scope)}
                change={(v) => patch("scope", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            <If when={authorizationCode()}>{() => field(
              "State",
              <Field
                id="auth-field-state"
                disabled={disabled()}
                label="State"
                placeholder=""
                value={input("state", auth().state)}
                change={(v) => patchOptional("state", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}</If>
            <If
              when={
                oauth2GrantType() === "refresh_token" ||
                Boolean(auth().refreshToken)
              }
            >
              {() =>
                field(
                  "Refresh Token",
                  <Field
                    id="auth-field-refreshToken"
                    disabled={disabled()}
                    label="Refresh Token"
                    placeholder=""
                    secret
                    value={input("refreshToken", auth().refreshToken)}
                    change={(v) => patch("refreshToken", v)}
                    style={{ width: "100%", height: 32 }}
                  />,
                )
              }
            </If>
            {field(
              "Client Authentication",
              <Choice
                id="auth-field-clientAuthentication"
                label="Client Authentication"
                color={colors().text}
                disabled={disabled()}
                value={oauth2ClientAuth()}
                style={selectStyle()}
                options={withFallback(
                  oauth2ClientAuthOptions,
                  oauth2ClientAuth(),
                )}
                change={(v) => patch("clientAuthentication", v)}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  {field(
                    "Refresh Token URL",
                    <Field
                      id="auth-field-refreshTokenUrl"
                      disabled={disabled()}
                      label="Refresh Token URL"
                      placeholder=""
                      value={input("refreshTokenUrl", auth().refreshTokenUrl)}
                      change={(v) => patchOptional("refreshTokenUrl", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  <OAuth2RequestParamsPanel
                    authorization={authorizationCode()}
                    tab={oauth2MoreTab}
                    setTab={oauth2MoreTab.set}
                    auth={auth}
                    disabled={disabled}
                    updateRows={(fieldKey, rows) => {
                      const next = { ...auth() };
                      if (!rows.length) delete next[fieldKey];
                      else next[fieldKey] = rows;
                      change(next);
                    }}
                  />
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "hawk"}>
        {() => (
          <>
            {field(
              "Hawk Auth ID",
              <Field
                id="auth-field-id"
                disabled={disabled()}
                label="Hawk Auth ID"
                placeholder="Auth Id"
                value={input("id", auth().id)}
                change={(v) => patch("id", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Hawk Auth Key",
              <Field
                id="auth-field-key"
                disabled={disabled()}
                label="Hawk Auth Key"
                placeholder="Auth Key"
                secret
                value={input("key", auth().key)}
                change={(v) => patch("key", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Algorithm",
              <Choice
                id="auth-field-algorithm"
                label="Algorithm"
                color={colors().text}
                disabled={disabled()}
                value={hawkAlgorithm()}
                style={selectStyle()}
                options={withFallback(hawkAlgorithmOptions, hawkAlgorithm())}
                change={(v) => patch("algorithm", v)}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "User",
                    <Field
                      id="auth-field-user"
                      disabled={disabled()}
                      label="User"
                      placeholder="Username"
                      value={input("user", auth().user)}
                      change={(v) => patchOptional("user", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Nonce",
                    <Field
                      id="auth-field-nonce"
                      disabled={disabled()}
                      label="Nonce"
                      placeholder="Nonce"
                      value={input("nonce", auth().nonce)}
                      change={(v) => patchOptional("nonce", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "ext",
                    <Field
                      id="auth-field-ext"
                      disabled={disabled()}
                      label="ext"
                      placeholder="e.g. some-app-extra-data"
                      value={input("ext", auth().ext)}
                      change={(v) => patchOptional("ext", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "app",
                    <Field
                      id="auth-field-app"
                      disabled={disabled()}
                      label="app"
                      placeholder="Application ID"
                      value={input("app", auth().app)}
                      change={(v) => patchOptional("app", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "dlg",
                    <Field
                      id="auth-field-dlg"
                      disabled={disabled()}
                      label="dlg"
                      placeholder="e.g. delegated-by"
                      value={input("dlg", auth().dlg)}
                      change={(v) => patchOptional("dlg", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Timestamp",
                    <Field
                      id="auth-field-timestamp"
                      disabled={disabled()}
                      label="Timestamp"
                      placeholder="TimeStamp"
                      value={input("timestamp", auth().timestamp)}
                      change={(v) => patchOptional("timestamp", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  <Check
                    id="auth-field-payloadHash"
                    label="include payload hash"
                    checked={hawkPayloadHash()}
                    disabled={disabled()}
                    hoverable={false}
                    style={{
                      paddingHorizontal: 0,
                      alignSelf: "flex-start",
                      minHeight: 22,
                    }}
                    onChange={(checked) =>
                      patch("payloadHash", checked ? "enabled" : "disabled")
                    }
                  >
                    <Label color={colors().secondary}>
                      include payload hash
                    </Label>
                  </Check>
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "aws"}>
        {() => (
          <>
            {field(
              "添加位置",
              <Choice
                id="auth-field-addAuthDataToQuery"
                label="添加位置"
                color={colors().text}
                disabled={disabled()}
                value={awsAddTo()}
                style={selectStyle()}
                options={awsLocations}
                change={(v) => patch("addAuthDataToQuery", v === "query")}
              />,
            )}
            {field(
              "AccessKey",
              <Field
                id="auth-field-accessKey"
                disabled={disabled()}
                label="AccessKey"
                placeholder="Access Key"
                value={input("accessKey", auth().accessKey)}
                change={(v) => patch("accessKey", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "SecretKey",
              <Field
                id="auth-field-secretKey"
                disabled={disabled()}
                label="SecretKey"
                placeholder="Secret Key"
                secret
                value={input("secretKey", auth().secretKey)}
                change={(v) => patch("secretKey", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "AWS Region",
                    <Field
                      id="auth-field-region"
                      disabled={disabled()}
                      label="AWS Region"
                      placeholder="e.g. us-east-1"
                      value={input("region", auth().region)}
                      change={(v) => patch("region", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Service Name",
                    <Field
                      id="auth-field-service"
                      disabled={disabled()}
                      label="Service Name"
                      placeholder="e.g. s3"
                      value={input("service", auth().service)}
                      change={(v) => patch("service", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Session Token",
                    <Field
                      id="auth-field-sessionToken"
                      disabled={disabled()}
                      label="Session Token"
                      placeholder="Session Token"
                      secret
                      value={input("sessionToken", auth().sessionToken)}
                      change={(v) => patchOptional("sessionToken", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  <If when={Boolean(auth().signingDate)}>
                    {() =>
                      field(
                        "Signing Date",
                        <Field
                          id="auth-field-signingDate"
                          disabled={disabled()}
                          label="Signing Date"
                          placeholder=""
                          value={input("signingDate", auth().signingDate)}
                          change={(v) => patchOptional("signingDate", v)}
                          style={{ width: "100%", height: 32 }}
                        />,
                      )
                    }
                  </If>
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "ntlm"}>
        {() => (
          <>
            <View style={{ gap: 10 }}>
              <Label wrap color={colors().muted}>
                Locapi默认会从接收到的响应中提取值，将其添加到请求中，然后重试，是否禁用?
              </Label>
              <Check
                id="auth-field-disableRetryRequest"
                label="禁用重试请求"
                checked={ntlmDisableRetry()}
                disabled={disabled()}
                hoverable={false}
                style={{
                  paddingHorizontal: 0,
                  alignSelf: "flex-start",
                  minHeight: 22,
                }}
                onChange={(checked) => {
                  const next = { ...auth() };
                  if (checked) next.disableRetryRequest = true;
                  else delete next.disableRetryRequest;
                  change(next);
                }}
              >
                <Label color={colors().text}>禁用重试请求</Label>
              </Check>
            </View>
            {field(
              "Username",
              <Field
                id="auth-field-username"
                disabled={disabled()}
                label="Username"
                placeholder="Username"
                value={input("username", auth().username)}
                change={(v) => patch("username", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Password",
              <Field
                id="auth-field-password"
                disabled={disabled()}
                label="Password"
                placeholder="password"
                secret
                value={input("password", auth().password)}
                change={(v) => patch("password", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "Domain",
                    <Field
                      id="auth-field-domain"
                      disabled={disabled()}
                      label="Domain"
                      placeholder="e.g. example.com"
                      value={input("domain", auth().domain)}
                      change={(v) => patchOptional("domain", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Workstation",
                    <Field
                      id="auth-field-workstation"
                      disabled={disabled()}
                      label="Workstation"
                      placeholder="e.g. someone-PC"
                      value={input("workstation", auth().workstation)}
                      change={(v) => patchOptional("workstation", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "edgegrid"}>
        {() => (
          <>
            {field(
              "Access Token",
              <Field
                id="auth-field-accessToken"
                disabled={disabled()}
                label="Access Token"
                placeholder="Access Token"
                secret
                value={input("accessToken", auth().accessToken)}
                change={(v) => patch("accessToken", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Client Token",
              <Field
                id="auth-field-clientToken"
                disabled={disabled()}
                label="Client Token"
                placeholder="Client Token"
                value={input("clientToken", auth().clientToken)}
                change={(v) => patch("clientToken", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Client Secret",
              <Field
                id="auth-field-clientSecret"
                disabled={disabled()}
                label="Client Secret"
                placeholder="Client Secret"
                secret
                value={input("clientSecret", auth().clientSecret)}
                change={(v) => patch("clientSecret", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  <Label wrap color={colors().muted}>
                    Locapi会自动为其中某些字段生成默认值，除非指定了值
                  </Label>
                  {field(
                    "Nonce",
                    <Field
                      id="auth-field-nonce"
                      disabled={disabled()}
                      label="Nonce"
                      placeholder="Nonce"
                      value={input("nonce", auth().nonce)}
                      change={(v) => patchOptional("nonce", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Timestamp",
                    <Field
                      id="auth-field-timestamp"
                      disabled={disabled()}
                      label="Timestamp"
                      placeholder="Timestamp"
                      value={input("timestamp", auth().timestamp)}
                      change={(v) => patchOptional("timestamp", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Base URi",
                    <Field
                      id="auth-field-baseURL"
                      disabled={disabled()}
                      label="Base URi"
                      placeholder="Base Url"
                      value={input("baseURL", auth().baseURL)}
                      change={(v) => patchOptional("baseURL", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Headers to Sign",
                    <Field
                      id="auth-field-headersToSign"
                      disabled={disabled()}
                      label="Headers to Sign"
                      placeholder="Header To Sign"
                      value={input("headersToSign", auth().headersToSign)}
                      change={(v) => patchOptional("headersToSign", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  <If when={Boolean(auth().maxBodySize)}>
                    {() =>
                      field(
                        "Max Body Size",
                        <Field
                          id="auth-field-maxBodySize"
                          disabled={disabled()}
                          label="Max Body Size"
                          placeholder="131072"
                          value={input("maxBodySize", auth().maxBodySize)}
                          change={(v) => patchOptional("maxBodySize", v)}
                          style={{ width: "100%", height: 32 }}
                        />,
                      )
                    }
                  </If>
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={type() === "asap"}>
        {() => (
          <>
            {field(
              "Algorithm",
              <Choice
                id="auth-field-alg"
                label="Algorithm"
                color={colors().text}
                disabled={disabled()}
                value={asapAlgorithm()}
                style={selectStyle()}
                options={withFallback(asapAlgorithmOptions, asapAlgorithm())}
                change={(v) => patch("alg", v)}
              />,
            )}
            {field(
              "issuer",
              <Field
                id="auth-field-iss"
                disabled={disabled()}
                label="issuer"
                placeholder=""
                value={input("iss", auth().iss)}
                change={(v) => patch("iss", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Audience",
              <Field
                id="auth-field-aud"
                disabled={disabled()}
                label="Audience"
                placeholder=""
                value={input("aud", auth().aud)}
                change={(v) => patch("aud", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {field(
              "Key ID",
              <Field
                id="auth-field-kid"
                disabled={disabled()}
                label="Key ID"
                placeholder=""
                value={input("kid", auth().kid)}
                change={(v) => patch("kid", v)}
                style={{ width: "100%", height: 32 }}
              />,
            )}
            {privateKeyField()}
            {moreToggle()}
            <If when={moreOpen()}>
              {() => (
                <View style={{ gap: narrow() ? 10 : 18 }}>
                  {field(
                    "Subject",
                    <Field
                      id="auth-field-sub"
                      disabled={disabled()}
                      label="Subject"
                      placeholder=""
                      value={input("sub", auth().sub)}
                      change={(v) => patchOptional("sub", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                  {field(
                    "Additional claims",
                    <AuthCodeBox
                      id="auth-field-claims"
                      label="Additional claims"
                      value={jsonCodeValue(auth().claims)}
                      disabled={disabled()}
                      stacked={!!p.draft}
                      change={(v) => patch("claims", v)}
                    />,
                    { align: "top" },
                  )}
                  {field(
                    "Expiry",
                    <Field
                      id="auth-field-ttlSeconds"
                      disabled={disabled()}
                      label="Expiry"
                      placeholder=""
                      value={input("ttlSeconds", auth().ttlSeconds)}
                      change={(v) => patchOptional("ttlSeconds", v)}
                      style={{ width: "100%", height: 32 }}
                    />,
                  )}
                </View>
              )}
            </If>
          </>
        )}
      </If>
      <If when={!customTypes.has(type())}>
        {() => (
          <>
            <Each of={authChoices[type()] || []} key={(item) => item[0]}>
              {(item) => {
                const key = () => item()[0],
                  location = () => type() === "apiKey" && key() === "in",
                  value = () => String(auth()[key()] ?? item()[2][0]);
                const list = () =>
                  item()[2].map((v) => ({
                    value: v,
                    label: location()
                      ? v === "header"
                        ? "Header"
                        : "Query Params"
                      : v,
                    disabled:
                      location() &&
                      v === "header" &&
                      auth().queryEncoding !== undefined,
                  }));
                return field(
                  location() ? "添加位置" : item()[1],
                  <Choice
                    label={item()[1]}
                    color={colors().text}
                    disabled={disabled()}
                    value={value()}
                    style={selectStyle()}
                    options={withFallback(list(), value())}
                    change={(v) =>
                      patch(
                        key(),
                        key() === "isSecretBase64Encoded" ? v === "true" : v,
                      )
                    }
                  />,
                );
              }}
            </Each>
            <Each
              of={
                ((fields as RecordData)[type()] || []).filter(
                  (k: string) =>
                    !authChoices[type()]?.some((item) => item[0] === k),
                ) as string[]
              }
              key={(k) => type() + "/" + k}
            >
              {(key) => {
                const name = () => title(key())?.[0] || key(),
                  code = () => key() === "claims",
                  multi = () =>
                    ["privateKey", "header", "payload", "secret"].includes(
                      key(),
                    );
                return field(
                  name(),
                  code() ? (
                    <AuthCodeBox
                      id={"auth-field-" + key()}
                      label={name()}
                      value={jsonCodeValue(auth()[key()])}
                      disabled={disabled()}
                      stacked={!!p.draft}
                      change={(v) => patch(key(), v)}
                    />
                  ) : (
                    <Field
                      id={"auth-field-" + key()}
                      disabled={disabled()}
                      label={name()}
                      placeholder={
                        title(key())?.[1] ||
                        (hints as RecordData)[key()] ||
                        "支持 {{变量}}"
                      }
                      value={input(key(), auth()[key()])}
                      multiline={multi()}
                      secret={
                        title(key())?.[2] === "password" ||
                        secret.has(key()) ||
                        (type() === "hawk" && key() === "key")
                      }
                      change={(v) => patch(key(), v)}
                      style={{ width: "100%", height: multi() ? 88 : 32 }}
                    />
                  ),
                  { align: code() || multi() ? "top" : "center" },
                );
              }}
            </Each>
          </>
        )}
      </If>
      <If when={!p.draft && ordinary() && request().authSnapshot === true}>
        {() => (
          <Label wrap color={colors().muted}>
            此请求的认证已固定，不能继承父级。
          </Label>
        )}
      </If>
      <If when={!ordinary()}>
        {() => (
          <View style={{ ...row, gap: 4 }}>
            <Check
              layout="cell"
              label="继承项目或目录认证"
              checked={request().inheritAuth !== false}
              onChange={() =>
                w.edit({ inheritAuth: request().inheritAuth === false })
              }
            />
            <Label wrap style={{ flex: 1 }} color={colors().muted}>
              接口未设置具体认证时，继承项目/目录认证；取消勾选则明确不使用共享认证。
            </Label>
          </View>
        )}
      </If>
      <If when={type() === "aws" && !!(authNotes as RecordData)[type()]}>
        {() => (
          <View
            style={{
              padding: 12,
              borderLeftWidth: 3,
              borderColor: colors().blue,
              borderRadius: cornerRadius,
              backgroundColor: colors().panel,
            }}
          >
            <Label wrap color={colors().secondary}>
              {(authNotes as RecordData)[type()]}
            </Label>
          </View>
        )}
      </If>
    </View>
  );
}
