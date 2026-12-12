import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  Scroll,
  View,
  cleanup,
  signal,
  windowSize,
  type InputRef,
  type ViewRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { confirmDialog } from "./ConfirmDialog";
import {
  addHTTPPreWait,
  isHTTPPreWait,
  supportsHTTPPreWait,
  validateHTTPPreWaits,
} from "../../src/shared/http-pre-wait-model.js";
import {
  scriptDialectNotice,
  scriptURLModeNotice,
  scriptSandboxHelp,
} from "../../src/shared/script-dialect-model.js";
import {
  Check,
  DropdownItem,
  DropdownMenu,
  Button,
  Choice,
  Glyph,
  Label,
  Toggle,
  colors,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import {
  InlineScript,
  ScriptDialog,
  type Phase,
  type ScriptSource,
} from "./RequestScript";
import { DatabaseOperationDialog } from "./RequestDatabaseOperation";
import { RequestActionRows } from "./RequestActionRows";
import {
  appendRequestCheck,
  checkLabels,
  newRequestCheck,
  RequestChecks,
} from "./RequestChecks";
import {
  projectWaitType,
  validateProjectOperations,
} from "../../src/shared/project-operations.js";
import type { Workspace, RecordData } from "./workspace";

function AdvancedOperations(p: {
  w: Workspace;
  phase: Phase;
  close: () => void;
  draft?: {
    rows: () => RecordData[];
    change: (rows: RecordData[]) => void;
    editable: () => boolean;
  };
}) {
  const w = p.w,
    project = w.project()?.id,
    id = w.selected(),
    rows = () => p.draft?.rows() ?? w.current()?.[p.phase],
    original = rows();
  const source = signal(JSON.stringify(original || [], null, 2)),
    error = signal("");
  let input: { focus(): void } | undefined;
  function apply() {
    try {
      if (
        w.project()?.id !== project ||
        rows() !== original ||
        (p.draft
          ? !p.draft.editable()
          : w.pane() !== "apis" ||
            w.mode() !== "调试" ||
            w.selected() !== id ||
            w.parameter() !== p.phase)
      )
        throw Error("接口或阶段已变化，请重新打开编辑器");
      const operations = JSON.parse(source());
      if (
        !Array.isArray(operations) ||
        operations.some((v) => !v || typeof v !== "object" || Array.isArray(v))
      )
        throw Error("请输入操作对象数组");
      if (p.draft) {
        validateProjectOperations({ [p.phase]: operations });
        p.draft.change(operations);
      } else {
        if (p.phase === "before") validateHTTPPreWaits(w.current(), operations);
        w.edit({ [p.phase]: operations });
      }
      p.close();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title="编辑声明式操作"
      width={760}
      height={570}
      framed
      form
      stacked={!!p.draft}
      close={p.close}
      action="应用"
      submit={apply}
      focus={() => input?.focus()}
    >
      <Label>声明式操作 JSON</Label>
      <CodeField
        label="声明式操作 JSON"
        bind={(v) => (input = v)}
        language="json"
        value={source()}
        change={source.set}
        style={{
          height: Math.max(150, Math.min(330, windowSize().height * 0.45)),
        }}
      />
      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function RequestActions(p: {
  w: Workspace;
  phase: Phase;
  draft?: {
    settings: () => RecordData;
    change: (patch: RecordData) => void;
    editable: () => boolean;
  };
}) {
  const w = p.w,
    draft = p.draft,
    phase = p.phase,
    id = w.selected(),
    project = w.project()?.id,
    viewKey = JSON.stringify([id, phase]),
    view = w.scriptViews.get(viewKey) || {},
    r = () => w.current()!,
    empty: RecordData[] = [],
    operations = () => draft?.settings().globalOperations || {},
    scripts = () => draft?.settings().globalScripts || {},
    items = (): RecordData[] =>
      draft ? operations()[phase] || empty : r()?.[phase] || empty,
    plain = () => !draft && r()?.graphqlEditorVersion === 1,
    before = phase === "before";
  if (!draft) w.scriptViews.set(viewKey, view);
  const scriptKey = phase + "Script";
  const enabledKey = phase + "Enabled";
  const scriptExists = () => Object.hasOwn(scripts(), scriptKey);
  const writeScript = (value: string) => {
    if (owns())
      draft?.change({ globalScripts: { ...scripts(), [scriptKey]: value } });
  };
  const scriptEnabled = () =>
    scripts().enabled !== false && scripts()[enabledKey] !== false;
  function toggleGlobalScript(enabled: boolean) {
    if (!owns()) return;
    draft?.change({
      globalScripts: {
        ...scripts(),
        ...(scripts().enabled === false && enabled
          ? {
              enabled: true,
              [before ? "afterEnabled" : "beforeEnabled"]: false,
            }
          : {}),
        [enabledKey]: enabled,
      },
    });
  }
  function removeGlobalScript() {
    if (!owns()) return;
    const next = { ...scripts() };
    delete next[scriptKey];
    delete next[enabledKey];
    draft?.change({ globalScripts: next });
    toggleScript(false);
    focus(() => addRef);
  }
  const scriptSource: ScriptSource | undefined = draft && {
    read: () => scripts()[scriptKey] || "",
    change: writeScript,
    editable: () => owns(),
  };
  const writeGroup = (group: string, rows: RecordData[]) => {
    if (owns())
      draft?.change({ globalOperations: { ...operations(), [group]: rows } });
  };
  const rowsDraft = draft && {
    rows: items,
    change: (rows: RecordData[]) => writeGroup(phase, rows),
    editable: () => owns(),
  };
  const menu = signal(false),
    advanced = signal(view.advanced ?? plain()),
    scriptOpen = signal(
      draft ? scriptExists() : (view.scriptOpen ?? !!r()[scriptKey]),
    ),
    folded = signal(view.folded === true),
    policy = signal(false),
    collapsed = signal(false),
    modal = signal<"script" | "json" | null>(null);
  const database = signal<{ index: number; connections: RecordData[] } | null>(
    null,
  );
  const waits = new Map<number, InputRef>(),
    width = signal(843),
    databaseError = signal("");
  let live = true,
    dbTicket = 0,
    addRef: ViewRef | undefined,
    expandRef: ViewRef | undefined,
    scriptRef: ViewRef | undefined;
  cleanup(() => {
    live = false;
    ++dbTicket;
  });
  const owns = () =>
    live &&
    w.project()?.id === project &&
    (draft
      ? draft.editable()
      : w.pane() === "apis" &&
        w.mode() === "调试" &&
        w.selected() === id &&
        w.parameter() === phase);
  function focus(get: () => ViewRef | undefined) {
    setTimeout(() => {
      if (owns()) {
        const v = get();
        v?.focus();
        v?.reveal({
          horizontal: "nearest",
          vertical: "nearest",
          animated: false,
        });
      }
    }, 0);
  }
  async function openDatabase(index: number) {
    const ticket = ++dbTicket,
      entry = items()[index];
    if (index >= 0 && entry?.type !== "database") return;
    databaseError.set("");
    let connections: RecordData[];
    try {
      connections = await w.api(w.projectPath() + "/database-connections");
    } catch (error) {
      if (!draft) throw error;
      if (owns() && ticket === dbTicket)
        databaseError.set((error as Error).message);
      return;
    }
    if (!owns() || ticket !== dbTicket || modal() || database()) return;
    if (index >= 0 && items()[index] !== entry)
      throw Error("操作已改变，请重新打开编辑器");
    if (!connections.length) {
      if (draft) {
        databaseError.set("请先在项目配置中添加数据库会话连接。");
        focus(() => addRef);
        return;
      }
      const choice = await confirmDialog.show({
        tone: "info",
        title: "当前项目没有数据库会话连接",
        description: "为当前项目配置会话连接，然后返回接口添加查询。",
        actions: [
          { id: "cancel", label: "返回", role: "cancel" },
          { id: "configure", label: "配置数据库连接", tone: "primary" },
        ],
      });
      if (!owns() || ticket !== dbTicket) return;
      if (choice.action === "configure") {
        w.settingsSection.set("database");
        w.pane.set("settings");
      } else focus(() => addRef);
      return;
    }
    database.set({ index, connections });
  }
  function toggleScript(value: boolean) {
    if (!draft) view.scriptOpen = value;
    scriptOpen.set(value);
  }
  function choose(key: string) {
    menu.set(false);
    if (!owns()) return;
    databaseError.set("");
    if (key === "script") {
      if (before || draft) {
        if (draft && !scriptExists()) writeScript("");
        toggleScript(true);
        focus(() => scriptRef);
      } else modal.set("script");
    } else if (key === "database") w.act(() => openDatabase(-1));
    else if (key === "wait") {
      if (draft) {
        const index = items().length;
        const next = [
          ...items(),
          { type: projectWaitType, enabled: true, milliseconds: 1000 },
        ];
        validateProjectOperations({ [phase]: next });
        writeGroup(phase, next);
        focus(() => waits.get(index));
      } else {
        const request = { ...r(), before: items().slice() };
        const index = addHTTPPreWait(request);
        w.edit({ before: request.before });
        focus(() => waits.get(index));
      }
    } else if (key === "assertions" || key === "extract") {
      if (draft)
        writeGroup(key, [...(operations()[key] || []), newRequestCheck(key)]);
      else appendRequestCheck(w, key);
    }
  }
  async function changeMode(
    key: "scriptDialect" | "scriptURLMode",
    value: string,
  ) {
    const request = r(),
      mode = request[key] || (key === "scriptDialect" ? "legacy" : "string");
    if (mode === value) return;
    if (
      key === "scriptURLMode" &&
      value === "sdk" &&
      request.before?.some(isHTTPPreWait)
    )
      throw Error("请先删除前置等待，再切换 SDK URL 模式");
    const choice = await confirmDialog.show({
      tone: "warning",
      title: key === "scriptURLMode" ? "切换 URL 脚本模式" : "切换脚本兼容模式",
      description:
        key === "scriptURLMode" ? scriptURLModeNotice : scriptDialectNotice,
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "change", label: "切换" },
      ],
    });
    if (choice.action !== "change" || !owns() || r() !== request) return;
    w.edit(
      key === "scriptDialect"
        ? { scriptDialect: value }
        : {
            scriptURLMode: value === "sdk" ? "sdk" : undefined,
            scriptURLRuntime: undefined,
          },
    );
  }
  const inline = () => (
    <InlineScript
      w={w}
      phase={phase}
      source={scriptSource}
      folded={folded()}
      fold={(value) => {
        view.folded = value;
        folded.set(value);
      }}
      bind={(v) => {
        scriptRef = v.node;
      }}
    />
  );
  const checkGroups = ["assertions", "extract"] as const;
  const checkCommands = checkGroups.map((key) => [key, checkLabels[key]]);
  const commands = () => {
    if (plain()) return checkCommands;
    return [
      ["script", "自定义脚本"],
      ["database", "数据库"],
      ...(!before ? checkCommands : []),
      ...(draft || (before && supportsHTTPPreWait(r()))
        ? [["wait", "等待"]]
        : []),
    ];
  };
  const selectStyle = () => ({
    height: 39,
    borderWidth: 1,
    borderColor: colors().edge,
    justifyContent: "flex-start" as const,
  });
  const addId = draft ? "add-global-operation" : "add-request-operation";
  const content = () => (
    <View
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{ paddingTop: draft ? 0 : 14, paddingBottom: 12, gap: 10 }}
    >
      <If when={!!databaseError()}>
        {() => (
          <Label wrap color={colors().red}>
            {databaseError()}
          </Label>
        )}
      </If>
      <If when={items().length > 0}>
        {() => (
          <RequestActionRows
            w={w}
            phase={phase}
            database={(i) => w.act(() => openDatabase(i))}
            collapsed={collapsed()}
            collapse={() => collapsed.set(!collapsed())}
            focusAdd={() => focus(() => addRef)}
            bindWait={(i, v) => waits.set(i, v)}
            draft={rowsDraft}
          />
        )}
      </If>
      <If when={(before || !!draft) && !plain() && scriptOpen()}>
        {() => (
          <View
            style={{
              borderWidth: 1,
              borderColor: colors().line,
              borderRadius: cornerRadius,
            }}
          >
            <View
              style={{
                ...row,
                minHeight: 40,
                paddingLeft: width() < 520 ? 7 : 12,
                paddingRight: 6,
                gap: 4,
                borderBottomWidth: 1,
                borderColor: colors().line,
                flexWrap: "wrap",
              }}
            >
              <Label bold style={{ flex: 1, minWidth: 72 }}>
                自定义脚本
              </Label>
              <If when={!!draft}>
                {() => (
                  <>
                    <Toggle
                      compact
                      label="启用全局脚本"
                      checked={scriptEnabled()}
                      change={toggleGlobalScript}
                      disabled={!owns()}
                    />
                    <Button
                      title="移除脚本"
                      icon="close"
                      onPress={removeGlobalScript}
                      disabled={!owns()}
                    />
                  </>
                )}
              </If>
              <Button
                label="展开脚本编辑器"
                bind={(v) => (expandRef = v)}
                style={{ height: 35 }}
                onPress={() => modal.set("script")}
              />
              <Button
                label="收起"
                style={{ height: 35 }}
                onPress={() => {
                  toggleScript(false);
                  focus(() => addRef);
                }}
              />
            </View>
            {inline()}
          </View>
        )}
      </If>
      <If
        when={
          !plain() &&
          (draft
            ? scriptExists() && !scriptOpen()
            : !!r()[scriptKey] && (!before || !scriptOpen()))
        }
      >
        {() => (
          <Label
            size={12}
            color={colors().muted}
            style={{ marginHorizontal: 5 }}
          >
            {before ? "已配置前置 JavaScript" : "已配置后置 JavaScript"}
          </Label>
        )}
      </If>
      <If when={!plain() || !before}>
        {() => (
          <>
            <DropdownMenu
              open={menu()}
              onOpenChange={(e) => menu.set(e.open)}
              align="center"
              offset={12}
              trigger={
                <Button
                  id={addId}
                  bind={(v) => (addRef = v)}
                  title="添加操作项"
                  label="＋ 添加操作项"
                  expanded={menu()}
                  hasPopup
                  disabled={!!draft && !owns()}
                  listItem
                  style={{
                    alignSelf: "stretch",
                    width: "100%",
                    height: 40,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: colors().line,
                    backgroundColor: menu() ? colors().panel : colors().bg,
                  }}
                  hoverStyle={{ backgroundColor: colors().panel }}
                />
              }
              popupStyle={{
                width: 218,
              }}
            >
              <Each of={commands()} key={(v) => v[0]}>
                {(cmd) => (
                  <DropdownItem
                    testID={addId + "-" + cmd()[0]}
                    accessibilityLabel={cmd()[1]}
                    onSelect={() => w.act(() => choose(cmd()[0]))}
                    style={{
                      minHeight: 34,
                      justifyContent: "center",
                      paddingHorizontal: 10,
                    }}
                  >
                    <Label>{cmd()[1]}</Label>
                  </DropdownItem>
                )}
              </Each>
            </DropdownMenu>
            <If when={!plain() && !draft}>
              <Button
                label="脚本与高级设置"
                expanded={advanced()}
                icon={advanced() ? "chevron-down" : "chevron-right"}
                style={{
                  alignSelf: "flex-start",
                  height: 25,
                  paddingHorizontal: 5,
                }}
                onPress={() => {
                  view.advanced = !advanced();
                  advanced.set(view.advanced);
                }}
              />
            </If>
          </>
        )}
      </If>
      <If when={!before}>
        <Each of={checkGroups}>
          {(group) => (
            <If when={!!(draft ? operations()[group()] : r()[group()])?.length}>
              {() => (
                <RequestChecks
                  w={w}
                  group={group()}
                  draft={
                    draft
                      ? {
                          rows: () => operations()[group()] || empty,
                          change: (items) => writeGroup(group(), items),
                        }
                      : undefined
                  }
                />
              )}
            </If>
          )}
        </Each>
      </If>
      <If when={!draft && (advanced() || plain())}>
        {() => (
          <View style={{ gap: 7 }}>
            <If when={!before || plain()}>{inline}</If>
            <View
              style={{
                flexDirection: width() < 500 ? "column" : "row",
                gap: 10,
              }}
            >
              <View
                style={{
                  flex: width() < 500 ? undefined : 1,
                  minWidth: 0,
                  gap: 3,
                }}
              >
                <Label>脚本兼容模式</Label>
                <Choice
                  label="脚本兼容模式"
                  value={r().scriptDialect || "legacy"}
                  options={[
                    {
                      value: "legacy",
                      label: "原有兼容模式（JSON 属性 / 环境变量）",
                    },
                    {
                      value: "apipost8",
                      label: "Apipost 8 子集（JSON 方法 / 请求变量）",
                    },
                  ]}
                  change={(v) => w.act(() => changeMode("scriptDialect", v))}
                  style={selectStyle()}
                />
              </View>
              <View
                style={{
                  flex: width() < 500 ? undefined : 1,
                  minWidth: 0,
                  gap: 3,
                }}
              >
                <Label>URL脚本模式</Label>
                <Choice
                  label="URL 脚本模式"
                  value={r().scriptURLMode || "string"}
                  options={[
                    { value: "string", label: "原有 URL 字符串" },
                    { value: "sdk", label: "SDK URL 对象（有界子集）" },
                  ]}
                  change={(v) => w.act(() => changeMode("scriptURLMode", v))}
                  style={selectStyle()}
                />
              </View>
            </View>
            <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
              <If when={!before || plain()}>
                {() => (
                  <Button
                    label="展开脚本编辑器"
                    outline
                    bind={(v) => (expandRef = v)}
                    onPress={() => modal.set("script")}
                  />
                )}
              </If>
              <Button
                label="编辑声明式操作"
                outline
                onPress={() => modal.set("json")}
              />
              <Button
                label="添加数据库操作"
                outline
                onPress={() => w.act(() => openDatabase(-1))}
              />
            </View>
            <Label wrap size={12} color={colors().muted}>
              {scriptDialectNotice}
            </Label>
            <View
              style={{
                ...row,
                gap: 6,
                padding: 9,
                backgroundColor: colors().panel,
              }}
            >
              <Check
                layout="cell"
                label="继承项目与当前目录脚本"
                checked={r().inheritSharedScripts !== false}
                onChange={() =>
                  w.edit({
                    inheritSharedScripts: r().inheritSharedScripts === false,
                  })
                }
              />
              <Label wrap style={{ flex: 1 }}>
                调试继承项目/当前目录脚本；执行计划不自动继承。
              </Label>
            </View>
            <Button
              label="JavaScript 沙箱 · 无文件访问 · 250ms计算 / 2s总截止"
              expanded={policy()}
              icon={policy() ? "chevron-down" : "chevron-right"}
              style={{ alignSelf: "flex-start", maxWidth: "100%" }}
              onPress={() => policy.set(!policy())}
            />
            <If when={policy()}>
              {() => (
                <View
                  style={{
                    gap: 6,
                    padding: 8,
                    backgroundColor: colors().panel,
                  }}
                >
                  <Each of={scriptSandboxHelp}>
                    {(paragraph) => (
                      <Label wrap size={12} color={colors().muted}>
                        {paragraph()}
                      </Label>
                    )}
                  </Each>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={!plain() && !draft}>
        {() => (
          <Label
            wrap
            size={12}
            color={colors().muted}
            style={{ marginHorizontal: 5 }}
          >
            脚本在沙箱运行；数据库只读操作需要单独授权。
          </Label>
        )}
      </If>
      <If when={!!draft && items().length > 0}>
        {() => (
          <Button
            label="编辑声明式操作"
            outline
            disabled={!owns()}
            style={{ alignSelf: "flex-start" }}
            onPress={() => modal.set("json")}
          />
        )}
      </If>
    </View>
  );
  return (
    <>
      {draft ? content() : <Scroll style={{ flex: 1 }}>{content()}</Scroll>}
      <If when={modal() === "script"}>
        {() => (
          <ScriptDialog
            w={w}
            phase={phase}
            source={scriptSource}
            close={() => {
              modal.set(null);
              focus(() =>
                ((before || draft) && scriptOpen()) || plain()
                  ? expandRef
                  : addRef,
              );
            }}
          />
        )}
      </If>
      <If when={modal() === "json"}>
        {() => (
          <AdvancedOperations
            w={w}
            phase={phase}
            draft={rowsDraft}
            close={() => modal.set(null)}
          />
        )}
      </If>
      <If when={database()}>
        {() => (
          <DatabaseOperationDialog
            w={w}
            phase={phase}
            index={database()!.index}
            connections={database()!.connections}
            draft={rowsDraft}
            close={() => {
              database.set(null);
              focus(() => addRef);
            }}
          />
        )}
      </If>
    </>
  );
}
