import { codeFontFamily, uiFontFamily } from "./typography";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { cleanup, computed, signal, View, windowSize, type ViewRef } from "nsh";
import { reduceAppMotion } from "./Motion";
import { Input } from "nsh/base";
import { confirmDialog } from "./ConfirmDialog";
import {
  Button,
  Field,
  Glyph,
  Label,
  Toggle,
  TooltipBubble,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import { TableRowsSkeleton } from "./Skeleton";
import type { RecordData, Workspace } from "./workspace";

const cookieNotice =
  "Cookie 明文按项目和环境保存在本机，操作立即生效。自动发送会覆盖手工填写的 Cookie 请求头。响应收录可单独控制。项目备份不含 Cookie 库，分享请求或响应历史前请检查其中的 Cookie。";
const autoSendHint = "启用后，发送请求时会自动携带管理器中匹配的 Cookie。";
const cookieURL = (domain: string) =>
  "https://" +
  (domain.includes(":") && !domain.startsWith("[")
    ? "[" + domain + "]"
    : domain);

function editableCookie(cookie: RecordData) {
  const domain = String(cookie.domain);
  const expires =
    cookie.expires && cookie.expires !== "Infinity"
      ? new Date(cookie.expires)
      : null;
  return {
    url: cookieURL(domain) + cookie.path,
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
    editorError = signal(false),
    source = signal(""),
    line = signal(""),
    domainInput = signal(""),
    collapsed = signal(new Set<string>()),
    editorDomain = signal(""),
    selectedCookie = signal<RecordData | null>(null),
    draftName = signal(""),
    editOpen = signal(!p.grouped);
  let live = true,
    generation = 0,
    urlControl: any,
    lineControl: any,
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
  const groups = computed(() => {
    const grouped = new Map<string, RecordData[]>();
    for (const domain of jar()?.domains || []) grouped.set(domain, []);
    for (const cookie of cookies()) {
      if (!grouped.has(cookie.domain)) grouped.set(cookie.domain, []);
      grouped.get(cookie.domain)!.push(cookie);
    }
    return grouped;
  });
  const environmentName = () =>
    w.project()?.environments?.find((item: RecordData) => item.id === env)
      ?.name;
  const editingInOpenGroup = () =>
    editOpen() &&
    groups().has(editorDomain()) &&
    !collapsed().has(editorDomain());
  const toggleDomain = (domain: string) => {
    const next = new Set(collapsed());
    if (next.has(domain)) next.delete(domain);
    else next.add(domain);
    collapsed.set(next);
  };
  function accept(result: RecordData) {
    if (
      typeof result?.enabled !== "boolean" ||
      !Number.isSafeInteger(result.revision) ||
      result.revision < 0 ||
      !Array.isArray(result.cookies) ||
      (result.domains !== undefined &&
        (!Array.isArray(result.domains) ||
          result.domains.some(
            (domain: unknown) => typeof domain !== "string",
          ))) ||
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
    if (p.grouped && editorDomain() && !groups().has(editorDomain()))
      resetEditor();
  }
  async function read() {
    if (!owns() || working()) return;
    const seq = ++generation;
    working.set("read");
    error.set("");
    editorError.set(false);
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
    editorError.set(input.operation === "set");
    if (input.operation === "set" && (!source().trim() || !line().trim())) {
      error.set(
        p.grouped ? "请输入 Set-Cookie。" : "请输入来源 URL 和 Set-Cookie。",
      );
      return;
    }
    const seq = ++generation;
    working.set(input.operation);
    error.set("");
    try {
      if (confirmText) {
        const { action } = await confirmDialog.show({
          title:
            input.operation === "clear"
              ? "清空当前环境Cookie"
              : input.operation === "remove-domain"
                ? "删除域名"
                : "删除 Cookie",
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
        const domain = new URL(cookieURL(input.domain)).hostname.replace(
          /^\[|\]$/g,
          "",
        );
        if (collapsed().has(domain)) toggleDomain(domain);
        if (domainInput().trim() === input.domain) domainInput.set("");
      }
      if (
        input.operation === "set" &&
        source() === snapshot.url &&
        line() === snapshot.cookie
      ) {
        if (p.grouped) cancelEdit();
        else {
          line.set("");
          selectedCookie.set(null);
          editTrigger = undefined;
        }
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
      (p.grouped ? lineControl : urlControl)?.focus();
    }, 30);
  }
  function edit(c: RecordData, trigger: ViewRef | undefined) {
    const value = editableCookie(c);
    editTrigger = trigger;
    source.set(value.url);
    line.set(value.line);
    editorDomain.set(c.domain);
    selectedCookie.set(c);
    draftName.set("");
    editOpen.set(true);
    error.set("");
    focusEditor();
  }
  function addCookie(domain: string, trigger: ViewRef | undefined) {
    const items = groups().get(domain) ?? [];
    const names = new Set(items.map((cookie) => cookie.key));
    let index = items.length + 1;
    while (names.has("newCookie_" + index)) index++;
    const name = "newCookie_" + index;
    const expires = new Date();
    expires.setUTCFullYear(expires.getUTCFullYear() + 1);
    resetEditor();
    editTrigger = trigger;
    editorDomain.set(domain);
    source.set(cookieURL(domain) + "/");
    draftName.set(name);
    line.set(name + "=value; Path=/; Expires=" + expires.toUTCString());
    editOpen.set(true);
    error.set("");
    focusEditor();
  }
  function resetEditor() {
    source.set("");
    line.set("");
    editorDomain.set("");
    selectedCookie.set(null);
    draftName.set("");
    editOpen.set(!p.grouped);
  }
  function cancelEdit() {
    const control = editTrigger ?? urlControl;
    resetEditor();
    error.set("");
    editTrigger = undefined;
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      control?.reveal({
        vertical: "nearest",
        horizontal: "nearest",
        animated: false,
      });
      (control ?? urlControl)?.focus();
    }, 0);
  }
  const removeCookie = (cookie: RecordData) =>
    change(
      {
        operation: "remove",
        domain: cookie.domain,
        path: cookie.path,
        key: cookie.key,
      },
      "删除 Cookie「" +
        cookie.key +
        "」？" +
        (p.grouped ? "\n" + cookie.domain + cookie.path : ""),
    );
  void read();
  const narrow = () => windowSize().width < 740;
  const cell = (grow: number) => ({
    flexGrow: grow,
    flexBasis: 0,
    minWidth: 0,
  });
  const saveCookie = () =>
    change({ operation: "set", url: source(), cookie: line() });
  const groupedError = () => (
    <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
      <Label wrap color={colors().red} style={{ minWidth: 0, flexShrink: 1 }}>
        {error()}
      </Label>
      <If when={!jar() || /重新加载|重新读取/.test(error())}>
        {() => (
          <Button
            id="cookie-refresh"
            label="重新加载"
            disabled={!!working()}
            onPress={read}
          />
        )}
      </If>
    </View>
  );
  const groupedEditor = () => (
    <View ref={(view) => (editorView = view)} style={{ gap: 8, minWidth: 0 }}>
      <Field
        id="cookie-line"
        label="Set-Cookie"
        value={line()}
        change={line.set}
        bind={(view) => (lineControl = view)}
        multiline
        disabled={!!working()}
        style={{ height: 44, paddingTop: 6 }}
      />
      <If when={editorError() && !!error()}>{groupedError}</If>
      <View style={{ ...row, justifyContent: "flex-end", gap: 8 }}>
        <Button
          id="cookie-cancel-edit"
          label="取消"
          outline
          disabled={!!working()}
          style={{ height: 28, minWidth: 60 }}
          onPress={cancelEdit}
        />
        <Button
          id="cookie-set"
          label="确定"
          primary
          disabled={!!working()}
          style={{ height: 28, minWidth: 60 }}
          onPress={saveCookie}
        />
      </View>
    </View>
  );
  const flatEditor = () => (
    <View ref={(view) => (editorView = view)} style={{ gap: 6, minWidth: 0 }}>
      <Label wrap>来源 URL（HTTP/HTTPS）</Label>
      <Field
        id="cookie-url"
        label="Cookie 来源 URL"
        placeholder="https://api.example.test/"
        value={source()}
        change={source.set}
        bind={(v) => (urlControl = v)}
        disabled={!!working()}
      />
      <Label wrap>Set-Cookie（同域、同路径、同名会覆盖，更改身份会新增）</Label>
      <Field
        id="cookie-line"
        label="Set-Cookie"
        placeholder="name=value; Path=/; Secure"
        multiline
        value={line()}
        change={line.set}
        disabled={!!working()}
        style={{ height: 80, fontFamily: codeFontFamily }}
      />
      <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
        <Button
          id="cookie-set"
          label="保存Cookie"
          outline
          disabled={!!working()}
          onPress={saveCookie}
        />
        <If when={selectedCookie()}>
          {() => (
            <Button
              id="cookie-cancel-edit"
              label="取消编辑"
              disabled={!!working()}
              onPress={cancelEdit}
            />
          )}
        </If>
      </View>
    </View>
  );
  const addDomain = () => {
    const domain = domainInput().trim();
    if (domain) void change({ operation: "add-domain", domain });
  };
  const groupedContent = () => (
    <View style={{ gap: 12 }}>
      <View style={{ ...row, minHeight: 34, gap: 4, paddingRight: 36 }}>
        <Label size={15} style={{ minWidth: 0, flexShrink: 1 }}>
          Cookie 管理器
        </Label>
        <View
          testID="cookie-help"
          accessibilityLabel={caption(autoSendHint)}
          focusable
          tooltip={<TooltipBubble text={caption(autoSendHint)} />}
          style={{ ...row, justifyContent: "center", width: 24, height: 28 }}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: colors().blue }}
        >
          <Glyph name="info" size={14} color={colors().secondary} />
        </View>
        <If when={jar()}>
          {() => (
            <Toggle
              id="cookie-toggle"
              label="自动发送 Cookie"
              tooltip={<TooltipBubble text={caption("自动发送 Cookie")} />}
              compact
              checked={jar()!.enabled}
              disabled={!!working()}
              change={(enabled) => change({ operation: "configure", enabled })}
            />
          )}
        </If>
      </View>
      <If when={!!error() && (!editingInOpenGroup() || !editorError())}>
        {groupedError}
      </If>
      <If when={jar()}>
        {() => (
          <View
            style={{ ...row, gap: 10, marginBottom: groups().size ? 12 : 0 }}
          >
            <Field
              id="cookie-domain-input"
              label="Cookie 域名"
              placeholder="example.com"
              value={domainInput()}
              change={domainInput.set}
              submit={addDomain}
              disabled={!!working()}
              style={{ flex: 1, minWidth: 0, height: 34 }}
            />
            <Button
              id="cookie-add-domain"
              label="添加域名"
              primary
              disabled={!!working() || !domainInput().trim()}
              style={{ height: 32, paddingHorizontal: 14 }}
              onPress={addDomain}
            />
          </View>
        )}
      </If>
      <If when={!jar() && working() === "read"}>
        {() => <TableRowsSkeleton label="正在读取Cookie…" rows={2} cols={2} />}
      </If>
      <Each of={Array.from(groups().keys())} key={(domain) => domain}>
        {(domain) => {
          const items = () => groups().get(domain()) || [];
          const open = () => !collapsed().has(domain());
          const draftInGroup = () =>
            editorDomain() === domain() && !!draftName();
          const identity = (item: RecordData) =>
            JSON.stringify([item.path, item.key]);
          const nameCounts = computed(() => {
            const counts = new Map<string, number>();
            for (const item of items())
              counts.set(item.key, (counts.get(item.key) ?? 0) + 1);
            return counts;
          });
          let addControl: ViewRef | undefined;
          return (
            <View
              testID="cookie-domain-card"
              style={{
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  ...row,
                  paddingHorizontal: 6,
                  backgroundColor: colors().panel,
                  borderBottomWidth: open() ? 1 : 0,
                  borderColor: colors().line,
                }}
              >
                <Button
                  title={domain()}
                  icon={open() ? "chevron-down" : "chevron-right"}
                  expanded={open()}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 36,
                    justifyContent: "flex-start",
                  }}
                  onPress={() => toggleDomain(domain())}
                >
                  <View style={{ ...row, flex: 1, minWidth: 0, gap: 8 }}>
                    <Label style={{ flex: 1, minWidth: 0 }}>{domain()}</Label>
                    <Label size={12} color={colors().secondary}>
                      Cookie
                    </Label>
                    <Label
                      size={12}
                      color={colors().blue}
                      style={{
                        borderColor: colors().edge,
                        borderWidth: 1,
                        paddingHorizontal: 7,
                        borderRadius: 9,
                      }}
                    >
                      {items().length + Number(draftInGroup())}
                    </Label>
                  </View>
                </Button>
                <Button
                  title={"删除域名 " + domain()}
                  icon="nav-trash"
                  size={14}
                  disabled={!!working()}
                  onPress={() =>
                    change(
                      { operation: "remove-domain", domain: domain() },
                      "删除「" + domain() + "」及其全部 Cookie？",
                    )
                  }
                />
              </View>
              <If when={open()}>
                {() => (
                  <View style={{ gap: 10, padding: 14 }}>
                    <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                      <Each of={items()} key={identity}>
                        {(item) => {
                          let control: ViewRef | undefined;
                          const chipLabel = () =>
                            nameCounts().get(item().key)! > 1
                              ? item().key + " · " + item().path
                              : item().key;
                          return (
                            <View
                              style={{
                                ...row,
                                maxWidth: "100%",
                                backgroundColor: colors().subtle,
                                borderWidth: 1,
                                borderColor:
                                  editorDomain() === domain() &&
                                  selectedCookie()?.key === item().key &&
                                  selectedCookie()?.path === item().path
                                    ? colors().blue
                                    : colors().line,
                                borderRadius: cornerRadius,
                              }}
                            >
                              <Button
                                title={"编辑 Cookie " + chipLabel()}
                                tooltip={item().key + " · " + item().path}
                                bind={(view) => (control = view)}
                                disabled={!!working()}
                                style={{
                                  height: 24,
                                  paddingLeft: 8,
                                  paddingRight: 2,
                                  flexShrink: 1,
                                  minWidth: 0,
                                }}
                                onPress={() => edit(item(), control)}
                              >
                                <Label
                                  size={12}
                                  style={{ minWidth: 0, flexShrink: 1 }}
                                >
                                  {chipLabel()}
                                </Label>
                              </Button>
                              <Button
                                title={"删除 Cookie " + chipLabel()}
                                icon="close"
                                size={10}
                                disabled={!!working()}
                                style={{
                                  height: 24,
                                  width: 20,
                                  paddingHorizontal: 0,
                                }}
                                onPress={() => removeCookie(item())}
                              />
                            </View>
                          );
                        }}
                      </Each>
                      <If when={draftInGroup()}>
                        {() => (
                          <View
                            style={{
                              ...row,
                              paddingLeft: 8,
                              borderWidth: 1,
                              borderColor: colors().blue,
                              borderRadius: cornerRadius,
                            }}
                          >
                            <Label size={12}>{draftName()}</Label>
                            <Button
                              title="取消添加 Cookie"
                              icon="close"
                              size={10}
                              disabled={!!working()}
                              style={{
                                height: 24,
                                width: 20,
                                paddingHorizontal: 0,
                              }}
                              onPress={cancelEdit}
                            />
                          </View>
                        )}
                      </If>
                      <Button
                        id="cookie-add"
                        title={"向 " + domain() + " 添加 Cookie"}
                        label="添加 Cookie"
                        outline
                        disabled={!!working()}
                        bind={(view) => (addControl = view)}
                        style={{ height: 26, borderStyle: "dashed" }}
                        onPress={() => addCookie(domain(), addControl)}
                      >
                        <Glyph
                          name="add"
                          size={12}
                          color={colors().secondary}
                        />
                      </Button>
                    </View>
                    <If when={editOpen() && editorDomain() === domain()}>
                      {groupedEditor}
                    </If>
                  </View>
                )}
              </If>
            </View>
          );
        }}
      </Each>
      <If when={jar() && !groups().size}>
        {() => (
          <Label
            size={12}
            color={colors().muted}
            style={{ paddingVertical: 14 }}
          >
            暂无域名，添加域名后可管理该域名的 Cookie。
          </Label>
        )}
      </If>
    </View>
  );
  const flatContent = () => (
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
          {cookieNotice}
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
              label={jar()!.captureEnabled ? "关闭响应收录" : "开启响应收录"}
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
            <View
              style={{
                ...row,
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <Label bold wrap style={{ minWidth: 0, flexShrink: 1 }}>
                {caption("环境")} · {environmentName()}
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
                    .replace(
                      "{state}",
                      caption(jar()!.enabled ? "已开启" : "已关闭"),
                    )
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
            <If when={!narrow() && cookies().length > 0}>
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
              of={cookies()}
              key={(c) => JSON.stringify([c.domain, c.path, c.key])}
            >
              {(item) => {
                let control: ViewRef | undefined;
                cleanup(() => {
                  if (editTrigger === control) editTrigger = undefined;
                });
                return (
                  <View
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
                          fontFamily: uiFontFamily,
                          fontWeight: "400",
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
                          onPress={() => removeCookie(item())}
                        />
                      </View>
                    </View>
                  </View>
                );
              }}
            </Each>
            {flatEditor()}
          </View>
        )}
      </If>
    </View>
  );
  const content = p.grouped ? groupedContent : flatContent;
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
      submit="close"
      locked={!!working() && working() !== "read"}
    >
      {content()}
    </ShareWindow>
  );
}
