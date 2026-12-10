import { codeFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, signal, View, windowSize, type ViewRef } from "nsh";
import { reduceAppMotion } from "./Motion";
import { Input } from "nsh/base";
import { confirmDialog } from "./ConfirmDialog";
import { Button, Choice, Field, Label, caption, colors, points, row } from "./controls";
import { ShareWindow } from "./ShareWindow";
import { TableRowsSkeleton } from "./Skeleton";
import type { RecordData, Workspace } from "./workspace";

function editableCookie(cookie: RecordData) {
  const domain = String(cookie.domain);
  const expires =
    cookie.expires && cookie.expires !== "Infinity"
      ? new Date(cookie.expires)
      : null;
  return {
    url:
      "https://" +
      (domain.includes(":") && !domain.startsWith("[")
        ? "[" + domain + "]"
        : domain) +
      cookie.path,
    line:
      cookie.key +
      "=" +
      cookie.value +
      "; Path=" +
      cookie.path +
      (cookie.hostOnly ? "" : "; Domain=" + domain) +
      (cookie.secure ? "; Secure" : "") +
      (cookie.httpOnly ? "; HttpOnly" : "") +
      (cookie.sameSite ? "; SameSite=" + cookie.sameSite : "") +
      (expires && Number.isFinite(expires.valueOf())
        ? "; Expires=" + expires.toUTCString()
        : "") +
      (cookie.maxAge != null ? "; Max-Age=" + cookie.maxAge : ""),
  };
}
export function CookieLibrary(p: {
  w: Workspace;
  environment: string;
  grouped?: boolean;
  inline?: boolean;
  current: () => boolean;
  close: () => void;
}) {
  const w = p.w,
    owner = w.project()!.id,
    env = p.environment,
    route = w.projectPath() + "/cookies";
  const jar = signal<RecordData | null>(null),
    working = signal(""),
    error = signal(""),
    source = signal(""),
    line = signal(""),
    domainInput = signal(""),
    domainFilter = signal(""),
    editing = signal(false),
    editOpen = signal(!p.grouped);
  let live = true,
    generation = 0,
    urlControl: any,
    formControl: any,
    editorView: ViewRef | undefined,
    editTrigger: ViewRef | undefined,
    focusTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    live = false;
    generation++;
    if (focusTimer) clearTimeout(focusTimer);
  });
  const owns = () =>
    live &&
    w.project()?.id === owner &&
    p.current() &&
    w.project()?.environments?.some((v: RecordData) => v.id === env);
  const cookies = () => (jar()?.cookies || []) as RecordData[];
  const domains = () => [...new Set<string>([
    ...(jar()?.domains || []),
    ...cookies().map((cookie) => cookie.domain),
  ])];
  const activeDomain = () => domains().includes(domainFilter()) ? domainFilter() : "";
  const visibleCookies = () => activeDomain()
    ? cookies().filter((cookie) => cookie.domain === activeDomain()) : cookies();
  function accept(result: RecordData) {
    if (
      typeof result?.enabled !== "boolean" ||
      !Number.isSafeInteger(result.revision) ||
      result.revision < 0 ||
      !Array.isArray(result.cookies) ||
      (result.domains !== undefined && (!Array.isArray(result.domains) ||
        result.domains.some((domain: unknown) => typeof domain !== "string"))) ||
      result.cookies.length > 500 ||
      result.cookies.some(
        (c: RecordData) =>
          !c ||
          typeof c.key !== "string" ||
          typeof c.value !== "string" ||
          typeof c.domain !== "string" ||
          typeof c.path !== "string",
      )
    )
      throw Error("Cookie 库回执不完整，请重新读取");
    jar.set({
      ...result,
      captureEnabled:
        typeof result.captureEnabled === "boolean"
          ? result.captureEnabled
          : result.enabled,
    });
  }
  async function read() {
    if (!owns() || working()) return;
    const seq = ++generation;
    working.set("read");
    error.set("");
    try {
      const result = await w.api(
        route + "?environmentId=" + encodeURIComponent(env),
      );
      if (seq === generation && owns()) accept(result);
    } catch (e) {
      if (seq === generation && owns()) error.set((e as Error).message);
    } finally {
      if (seq === generation && live) working.set("");
    }
  }
  async function change(input: RecordData, confirmText?: string) {
    const before = jar(),
      snapshot = { url: source(), cookie: line() };
    if (!owns() || !before || working()) return;
    if (input.operation === "set" && (!source().trim() || !line().trim())) {
      error.set("请输入来源 URL 和 Set-Cookie。");
      return;
    }
    const seq = ++generation;
    working.set(input.operation);
    error.set("");
    try {
      if (confirmText) {
        const { action } = await confirmDialog.show({
          title: input.operation === "clear" ? "清空当前环境Cookie"
            : input.operation === "remove-domain" ? "删除域名" : "删除 Cookie",
          description: confirmText,
          actions: [
            { id: "cancel", label: "取消", role: "cancel" },
            {
              id: "confirm",
              label: input.operation === "clear" ? "清空" : "删除",
              role: "destructive",
            },
          ],
        });
        if (
          action !== "confirm" ||
          !owns() ||
          generation !== seq ||
          jar() !== before
        )
          return;
      }
      const result = await w.api(route, "POST", {
        ...input,
        environmentId: env,
        expectedRevision: before.revision,
      });
      if (generation !== seq || !owns()) return;
      if (result.revision <= before.revision)
        throw Error("Cookie 库版本未确认，请重新读取");
      accept(result);
      if (input.operation === "add-domain") {
        const added = result.domains?.find((domain: string) => !before.domains?.includes(domain));
        if (added) domainFilter.set(added);
        if (domainInput().trim() === input.domain) domainInput.set("");
      }
      if (
        input.operation === "set" &&
        source() === snapshot.url &&
        line() === snapshot.cookie
      ) {
        line.set("");
        editing.set(false);
        editTrigger = undefined;
      }
    } catch (e) {
      if (seq === generation && owns()) {
        const message = (e as Error).message;
        error.set(
          message === "Cookie has domain set to a public suffix"
            ? caption(
                "此 Domain 不能用于 Cookie。省略 Domain 可将 Cookie 限定在来源主机。",
              )
            : message,
        );
      }
    } finally {
      if (seq === generation && live) working.set("");
    }
  }
  function focusEditor() {
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      editorView?.reveal({
        vertical: "nearest",
        horizontal: "nearest",
        animated: !reduceAppMotion(),
      });
      urlControl?.focus();
    }, 30);
  }
  function edit(c: RecordData, trigger: ViewRef | undefined) {
    const value = editableCookie(c);
    editTrigger = trigger;
    source.set(value.url);
    line.set(value.line);
    editing.set(true);
    editOpen.set(true);
    error.set("");
    focusEditor();
  }
  function cancelEdit() {
    source.set("");
    line.set("");
    error.set("");
    editing.set(false);
    editOpen.set(!p.grouped);
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      const control = editTrigger ?? (p.grouped ? formControl : urlControl);
      editTrigger = undefined;
      control?.reveal({
        vertical: "nearest",
        horizontal: "nearest",
        animated: false,
      });
      control?.focus();
    }, 0);
  }
  void read();
  const narrow = () => windowSize().width < 740;
  const cell = (grow: number) => ({
    flexGrow: grow,
    flexBasis: 0,
    minWidth: 0,
  });
  const content = () => (
    <View style={{ gap: 12 }}>
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 14,
          borderLeftWidth: 3,
          borderColor: colors().blue,
          backgroundColor: colors().panel,
        }}
      >
        <Label wrap color={colors().secondary} style={{ lineHeight: 22 }}>
          Cookie明文仅存当前电脑，按项目与环境隔离，Cookie库不进入项目备份，但请求/响应历史可能含Cookie，分享前请检查。可分别控制自动发送匹配Cookie与收录服务器返回的响应Cookie；开启自动发送时会覆盖请求里手工填写的Cookie。此处操作立即生效，关闭窗口不撤销。
        </Label>
      </View>
      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
      <View style={{ ...row, gap: 5, flexWrap: "wrap" }}>
        <If when={jar()}>
          {() => (
            <Button
              id="cookie-toggle"
              label={jar()!.enabled ? "关闭自动Cookie" : "开启自动Cookie"}
              outline
              style={{ height: 35 }}
              disabled={!!working()}
              onPress={() =>
                change({ operation: "configure", enabled: !jar()!.enabled })
              }
            />
          )}
        </If>
        <If when={jar()}>
          {() => (
            <Button
              id="cookie-capture-toggle"
              label={
                jar()!.captureEnabled ? "关闭响应收录" : "开启响应收录"
              }
              outline
              style={{ height: 35 }}
              disabled={!!working()}
              onPress={() =>
                change({
                  operation: "configure",
                  captureEnabled: !jar()!.captureEnabled,
                })
              }
            />
          )}
        </If>
        <Button
          id="cookie-refresh"
          label={working() === "read" ? "正在读取…" : "重新加载"}
          outline
          style={{ height: 35 }}
          disabled={!!working()}
          onPress={read}
        />
        <If when={jar()}>
          {() => (
            <Button
              id="cookie-clear"
              label="清空当前环境Cookie"
              outline
              style={{ height: 35 }}
              disabled={!!working() || cookies().length === 0}
              onPress={() =>
                change({ operation: "clear" }, "清空当前环境的全部 Cookie？")
              }
            />
          )}
        </If>
      </View>
      <If when={!jar() && working() === "read"}>
        {() => <TableRowsSkeleton label="正在读取Cookie…" rows={4} cols={4} />}
      </If>
      <If when={jar()}>
        {() => (
          <View style={{ gap: 12 }}>
            <If when={p.inline}>
              {() => (
                <View style={{ gap: 8 }}>
                  <View style={{ ...row, gap: 6 }}>
                    <Field label="Cookie 域名" placeholder="example.com" value={domainInput()}
                      change={domainInput.set} style={{ flex: 1 }} />
                    <Button label="添加域名" primary disabled={!domainInput().trim() || !!working()}
                      onPress={() => change({ operation: "add-domain", domain: domainInput().trim() })} />
                  </View>
                  <View style={{ ...row, gap: 6 }}>
                    <Choice label="按域名查看 Cookie" value={activeDomain()} style={{ flex: 1 }}
                      options={[{ value: "", label: "全部域名" }, ...domains().map((domain) => ({
                        value: domain, label: domain + " · " + cookies().filter((cookie) => cookie.domain === domain).length,
                      }))]} change={domainFilter.set} />
                    <Button label="删除域名" disabled={!activeDomain() || !!working()}
                      onPress={() => change({ operation: "remove-domain", domain: activeDomain() },
                        "删除此域名及其全部 Cookie？")} />
                  </View>
                </View>
              )}
            </If>
            <View
              style={{
                ...row,
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <Label bold wrap style={{ minWidth: 0, flexShrink: 1 }}>
                {caption("环境")} ·{" "}
                {w.project()?.environments?.find((item: RecordData) => item.id === env)
                  ?.name}
              </Label>
              <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
                <Label
                  size={12}
                  color={jar()!.enabled ? colors().green : colors().secondary}
                  style={{
                    backgroundColor: colors().panel,
                    borderRadius: cornerRadius,
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                  }}
                >
                  {caption("状态：{state} · {count}/500")
                    .replace("{state}", caption(jar()!.enabled ? "已开启" : "已关闭"))
                    .replace("{count}", String(cookies().length))}
                </Label>
                <Label
                  id="cookie-capture-status"
                  size={12}
                  color={
                    jar()!.captureEnabled ? colors().green : colors().secondary
                  }
                  style={{
                    backgroundColor: colors().panel,
                    borderRadius: cornerRadius,
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                  }}
                >
                  {caption("响应收录：{state}").replace(
                    "{state}",
                    caption(jar()!.captureEnabled ? "已开启" : "已关闭"),
                  )}
                </Label>
              </View>
            </View>
            <If when={!narrow() && visibleCookies().length > 0}>
              {() => (
                <View
                  style={{
                    ...row,
                    gap: 7,
                    padding: 7,
                    backgroundColor: colors().panel,
                  }}
                >
                  <Label bold style={cell(1)}>
                    名称
                  </Label>
                  <Label bold style={cell(1)}>
                    值
                  </Label>
                  <Label bold style={cell(1.6)}>
                    域 / 路径
                  </Label>
                  <Label bold style={cell(1)}>
                    属性
                  </Label>
                  <View style={{ width: 95 }} />
                </View>
              )}
            </If>
            <Each
              of={visibleCookies()}
              key={(c) => JSON.stringify([c.domain, c.path, c.key])}
            >
              {(item) => {
                let control: ViewRef | undefined;
                cleanup(() => {
                  if (editTrigger === control) editTrigger = undefined;
                });
                return <View
                  style={{
                    gap: 5,
                    padding: 6,
                    borderBottomWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <View
                    style={{
                      flexDirection: narrow() ? "column" : "row",
                      alignItems: narrow() ? "stretch" : "center",
                      gap: 7,
                    }}
                  >
                    <Label wrap style={narrow() ? {} : cell(1)}>
                      {item().key}
                    </Label>
                    <Input
                      readonly
                      masked
                      accessibilityLabel="Cookie值"
                      value={item().value}
                      style={{
                        ...(!narrow() ? cell(1) : {}),
                        height: 29,
                        paddingHorizontal: 5,
                        borderWidth: 1,
                        borderRadius: cornerRadius,
                        borderColor: colors().edge,
                        color: colors().text,
                        fontSize: points(13),
                      }}
                    />
                    <Label
                      wrap
                      style={{
                        ...(narrow() ? {} : cell(1.6)),
                        userSelect: "text",
                      }}
                    >
                      {item().domain}
                      {"\n"}
                      {item().path}
                    </Label>
                    <Label
                      wrap
                      size={12}
                      color={colors().muted}
                      style={narrow() ? {} : cell(1)}
                    >
                      {[
                        item().secure && "Secure",
                        item().httpOnly && "HttpOnly",
                        item().hostOnly && "HostOnly",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    </Label>
                    <View style={{ ...row, width: 95, gap: 4 }}>
                      <Button
                        label="编辑"
                        title={"编辑 Cookie " + item().key}
                        bind={(view) => {
                          control = view;
                        }}
                        outline
                        disabled={!!working()}
                        onPress={() => edit(item(), control)}
                      />
                      <Button
                        label="删除"
                        title={"删除 Cookie " + item().key}
                        outline
                        disabled={!!working()}
                        onPress={() =>
                          change(
                            {
                              operation: "remove",
                              domain: item().domain,
                              path: item().path,
                              key: item().key,
                            },
                            "删除 Cookie「" + item().key + "」？",
                          )
                        }
                      />
                    </View>
                  </View>
                </View>;
              }}
            </Each>
            <If when={p.grouped}>
              {() => (
                <Button
                  label={editing() ? "编辑 Cookie" : "添加 Cookie"}
                  bind={(v) => (formControl = v)}
                  icon={editOpen() ? "chevron-down" : "chevron-right"}
                  expanded={editOpen()}
                  style={{ alignSelf: "flex-start" }}
                  onPress={() => {
                    const open = !editOpen();
                    if (open && !editing() && activeDomain()) {
                      const domain = activeDomain();
                      source.set("https://" + (domain.includes(":") ? "[" + domain + "]" : domain) + "/");
                    }
                    editOpen.set(open);
                    if (open) focusEditor();
                  }}
                />
              )}
            </If>
            <If when={editOpen()}>
              {() => (
                <View ref={(view) => (editorView = view)} style={{ gap: 8 }}>
                  <Label wrap>来源URL（HTTP/HTTPS）</Label>
                  <Field
                    id="cookie-url"
                    label="Cookie 来源 URL"
                    placeholder="https://api.example.test/"
                    style={{ height: 36 }}
                    value={source()}
                    change={source.set}
                    bind={(v) => (urlControl = v)}
                    disabled={!!working()}
                  />
                  <Label wrap>
                    Set-Cookie（同域、同路径、同名会覆盖；更改身份会新增）
                  </Label>
                  <Field
                    id="cookie-line"
                    label="Set-Cookie"
                    placeholder="name=value; Path=/; Secure"
                    secret={p.grouped}
                    multiline={!p.grouped}
                    value={line()}
                    change={line.set}
                    disabled={!!working()}
                    style={{
                      height: p.grouped ? 34 : 80,
                      fontFamily: codeFontFamily,
                    }}
                  />
                  <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                    <Button
                      id="cookie-set"
                      label="保存Cookie"
                      outline
                      disabled={!!working()}
                      style={{ height: 35 }}
                      onPress={() =>
                        change({
                          operation: "set",
                          url: source(),
                          cookie: line(),
                        })
                      }
                    />
                    <If when={editing()}>
                      {() => (
                        <Button
                          id="cookie-cancel-edit"
                          label="取消编辑"
                          disabled={!!working()}
                          style={{ height: 35 }}
                          onPress={cancelEdit}
                        />
                      )}
                    </If>
                  </View>
                </View>
              )}
            </If>
            <If when={p.grouped && !cookies().length}>
              {() => <Label color={colors().muted}>暂无 Cookie</Label>}
            </If>
          </View>
        )}
      </If>
    </View>
  );
  if (p.inline) return content();
  return (
    <ShareWindow
      title="Cookie管理器"
      width={760}
      height={editOpen() ? 712 : 592}
      framed
      form
      action="完成"
      close={p.close}
      submit={p.close}
      locked={!!working() && working() !== "read"}
    >
      {content()}
    </ShareWindow>
  );
}
