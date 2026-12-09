import { CodeField, CodePreview } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { VerticalResizeGrip } from "./VerticalResizeGrip";
import {
  Scroll,
  View,
  cleanup,
  effect,
  untracked,
  keymap,
  signal,
  windowSize,
} from "nsh";
import { Tab, Tabs, type EditorRef } from "nsh/base";
import {
  debugExampleChoices,
  editableDebugExample,
  editableDebugExamplePreset,
  editableMedia,
  ordinaryExampleDraft,
  prepareDebugExampleMetadata,
} from "../../src/shared/http-debug-example-model.js";
import { validateMockResponse } from "../../src/shared/response-example.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";
import { DropdownPopover, Button, Field, Label, colors, row } from "./controls";
import { projectFormDepth } from "./ProjectDialog";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

function ExampleArrayEditor(p: { w: Workspace }) {
  const w = p.w,
    rows = (): RecordData[] => w.current()?.examples || [];
  const edit = signal(false),
    raw = signal(""),
    error = signal("");
  let original: RecordData[] = [],
    owner = "",
    id = "",
    opener: any,
    field: EditorRef | undefined;
  function begin() {
    owner = w.project()!.id;
    id = w.selected();
    original = rows();
    raw.set(JSON.stringify(original, null, 2));
    error.set("");
    edit.set(true);
  }
  function close() {
    // Release both the editor and its host before returning focus to the page.
    field?.blur();
    field?.node.blur();
    field = undefined;
    edit.set(false);
    setTimeout(() => opener?.focus(), 0);
  }
  function apply() {
    try {
      if (
        w.project()?.id !== owner ||
        w.selected() !== id ||
        w.mode() !== "调试" ||
        w.responseTab() !== "响应示例" ||
        !sameProjectData(original, rows())
      )
        throw Error("响应示例已变化，请重新打开");
      original.forEach((v) => w.exampleDrafts.assertReplaceable(v));
      const list = JSON.parse(raw());
      if (!Array.isArray(list) || list.length > 1000)
        throw Error("请填写响应示例数组，最多 1000 项");
      for (const example of list)
        validateMockResponse(example, { allowInformational: true });
      if (
        list.reduce((n, v) => n + new TextEncoder().encode(v.body).length, 0) >
        8 * 1024 * 1024
      )
        throw Error("每个接口响应示例正文合计最多 8 MiB");
      w.edit({ examples: list });
      close();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <>
      <Button
        id="response-example-array"
        title="编辑响应示例数组"
        icon="more"
        bind={(v) => (opener = v)}
        style={{ alignSelf: "flex-start", height: 26 }}
        onPress={begin}
      />
      <If when={edit()}>
        {() => (
          <ShareWindow
            title="编辑响应示例"
            framed
            form
            splitEditor
            height={505}
            width={720}
            close={close}
            submit={apply}
            action="确定"
            focus={() => field?.focus()}
          >
            <CodeField
              label="响应示例 JSON"
              language="json"
              value={raw()}
              change={raw.set}
              bind={(v) => (field = v)}
              style={{ flex: 1, minHeight: 0 }}
            />
            <If when={!!error()}>
              {() => (
                <Label wrap color={colors().red}>
                  {error()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
    </>
  );
}

function Metadata(p: {
  w: Workspace;
  add?: boolean;
  current: () => RecordData | undefined;
  select: (key: string) => void;
}) {
  const w = p.w,
    open = signal(false),
    name = signal(""),
    status = signal(""),
    error = signal("");
  let owner = "",
    id = "",
    key = "",
    original: RecordData | undefined,
    field: any;
  function begin() {
    const choice = p.current();
    owner = w.project()!.id;
    id = w.selected();
    original = p.add ? undefined : choice?.row;
    key = choice?.key ?? "";
    if (original) w.exampleDrafts.assertReplaceable(original);
    name.set(p.add ? "" : choice?.name || "");
    status.set(
      String(p.add ? 200 : (original?.status ?? choice?.status ?? 200)),
    );
    error.set("");
    open.set(true);
    setTimeout(() => {
      if (open()) field?.focus();
    }, 38);
  }
  function apply() {
    try {
      const r = w.current(),
        current = p.current();
      if (
        w.project()?.id !== owner ||
        w.selected() !== id ||
        w.responseTab() !== "响应示例" ||
        !r ||
        w.mode() !== "调试" ||
        (!p.add && (key !== current?.key || original !== current?.row))
      )
        throw Error("示例或接口已变化，请重新打开");
      const next = prepareDebugExampleMetadata(r, original, name(), status()),
        rows = [...(r.examples || [])];
      let index = original ? rows.indexOf(original) : -1;
      if (original) {
        if (index < 0) throw Error("示例已变化，请重新打开");
        w.exampleDrafts.keepExample(original);
        rows[index] = next;
      } else {
        index = rows.length;
        rows.push(next);
      }
      w.edit({ examples: rows });
      if (!p.add || !current) p.select(String(index));
      open.set(false);
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  effect(() => {
    if (!open()) return;
    projectFormDepth.set(untracked(projectFormDepth) + 1);
    cleanup(() =>
      projectFormDepth.set(Math.max(0, untracked(projectFormDepth) - 1)),
    );
    cleanup(
      keymap.bind(
        { "mod+s": apply, escape: () => open.set(false) },
        { scope: "app", when: "always", overFocused: true },
      ),
    );
  });
  return (
    <DropdownPopover
      open={open()}
      onOpenChange={(e) => (e.open ? w.act(begin) : open.set(false))}
      align="start"
      offset={5}
      trigger={
        <Button
          id={p.add ? "example-add" : "example-edit"}
          title={p.add ? "新建期望" : "编辑响应示例"}
          label={p.add ? "＋ 新建期望" : "编辑"}
          color={p.add ? colors().green : colors().secondary}
          expanded={open()}
          hasPopup
          style={{
            height: 26,
            paddingHorizontal: windowSize().width <= 760 ? 5 : 8,
          }}
        />
      }
      popupStyle={{
        width: Math.min(280, windowSize().width - 16),
        padding: 12,
      }}
    >
      <View style={{ gap: 8 }}>
        <View style={row}>
          <Label style={{ width: 62 }}>名称</Label>
          <Field
            id="example-name"
            label="示例名称"
            value={name()}
            change={name.set}
            bind={(v) => (field = v)}
            style={{ height: 37, flex: 1 }}
          />
        </View>
        <View style={row}>
          <Label style={{ width: 62 }}>状态码</Label>
          <Field
            id="example-status"
            label="示例状态码"
            value={status()}
            change={status.set}
            style={{ height: 37, flex: 1 }}
          />
        </View>
        <If when={!!error()}>
          {() => (
            <Label wrap color={colors().red}>
              {error()}
            </Label>
          )}
        </If>
        <View style={{ ...row, gap: 6, justifyContent: "flex-end" }}>
          <Button
            label="取消"
            outline
            style={{ height: 35, minWidth: 52 }}
            onPress={() => open.set(false)}
          />
          <Button
            id="example-apply"
            label="确定"
            style={{ height: 35, minWidth: 52 }}
            primary
            onPress={apply}
          />
        </View>
      </View>
    </DropdownPopover>
  );
}

export function GraphQLExamples(p: { w: Workspace }) {
  return (
    <Scroll style={{ flex: 1 }}>
      <View style={{ gap: 12, paddingVertical: 13 }}>
        <ExampleArrayEditor w={p.w} />
        <If when={!(p.w.current()?.examples || []).length}>
          {() => <Label color={colors().muted}>在 Mock 页添加响应示例</Label>}
        </If>
        <Each of={(p.w.current()?.examples || []) as RecordData[]}>
          {(example) => (
            <View style={{ gap: 8 }}>
              <Label bold>
                {example().name} · {example().status}
              </Label>
              <CodePreview label="响应示例正文" value={String(example().body ?? "")} />
            </View>
          )}
        </Each>
      </View>
    </Scroll>
  );
}
export function DebugExamples(p: { w: Workspace }) {
  const w = p.w,
    id = w.selected(),
    r = () => w.current()!,
    rows = (): RecordData[] => r().examples || [];
  const selected = signal(w.exampleSelections.get(id) || ""),
    version = signal(0),
    width = signal(850);
  const state = (): { choices: RecordData[]; current?: RecordData } => {
    void version();
    const key = selected();
    return debugExampleChoices(
      r(),
      /^\d+$/.test(key) ? rows()[Number(key)] : key || undefined,
    );
  };
  const current = () => state().current,
    rowData = () => current()?.row;
  const editable = () => editableDebugExample(r(), rowData()),
    preset = () =>
      !rowData() && editableDebugExamplePreset(r(), current()?.key),
    author = () => ordinaryExampleDraft(r());
  const invalid = () => {
    void version();
    return w.exampleDrafts.read(rowData());
  };
  function select(key: string) {
    w.exampleSelections.set(id, key);
    selected.set(key);
  }
  function body(value: string) {
    const slot = current();
    if (!slot || (!editable() && !preset())) return;
    const original = slot.row,
      key = w.editExampleBody(original, slot.key, value);
    if (key !== undefined) select(key);
    version.set(version() + 1);
  }
  function undo() {
    const old = rowData();
    if (old && w.exampleDrafts.read(old)) {
      w.retractExampleBody(old);
      version.set(version() + 1);
    }
  }
  const compact = () => windowSize().width <= 760 || width() < 470;
  const sizes = signal<Record<string, number>>({});
  function measure(key: string, size: number) {
    if (sizes()[key] !== size) sizes.set({ ...sizes(), [key]: size });
  }
  const choiceWidth = () =>
    state().choices.reduce(
      (n, v, i) => n + (i ? 6 : 0) + (sizes()[v.key] || 50),
      0,
    );
  const height = signal(160);
  return (
    <Scroll style={{ flex: 1 }}>
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{ gap: 12, paddingTop: 13, paddingBottom: 10 }}
      >
        <View
          style={{
            ...row,
            gap: compact() ? 4 : 6,
            flexWrap: compact() ? "wrap" : "nowrap",
          }}
        >
          <Scroll
            horizontal
            scrollbar={false}
            style={{
              width: compact()
                ? "100%"
                : Math.min(520, width() * 0.65, choiceWidth()),
              minWidth: 0,
              height: 26,
              flexShrink: 1,
            }}
          >
            <Tabs
              orientation="horizontal"
              accessibilityLabel="期望响应示例"
              indicatorStyle={{
                top: 0,
                bottom: 0,
                borderRadius: cornerRadius,
                borderWidth: 1,
                borderColor: colors().line,
                backgroundColor: colors().panel,
              }}
              style={{ ...row, gap: 6 }}
            >
              <Each of={state().choices} key={(v) => v.key}>
                {(item) => {
                  const active = () => current()?.key === item().key;
                  return (
                    <View
                      onLayout={(e) => measure(item().key, e.bounds.size.width)}
                    >
                      <Tab
                        testID={"example-choice-" + item().key}
                        selected={active()}
                        accessibilityLabel={item().name}
                        onPress={() => select(item().key)}
                        style={{
                          ...row,
                          height: 26,
                          paddingHorizontal: compact() ? 5 : 8,
                          maxWidth: 190,
                          borderRadius: cornerRadius,
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                        hoverStyle={
                          active() ? undefined : { backgroundColor: colors().hover }
                        }
                        focusVisibleStyle={{
                          outlineWidth: 2,
                          outlineOffset: -1,
                          outlineColor: colors().blue,
                          borderRadius: cornerRadius,
                        }}
                      >
                        <Label
                          size={13}
                          color={active() ? colors().blue : colors().secondary}
                          style={{ flexShrink: 1, minWidth: 0 }}
                        >
                          {item().name}
                        </Label>
                      </Tab>
                    </View>
                  );
                }}
              </Each>
            </Tabs>
          </Scroll>
          <If when={author() && !!current() && (!rowData() || editable())}>
            {() => <Metadata w={w} current={current} select={select} />}
          </If>
          <If when={author()}>
            {() => <Metadata w={w} add current={current} select={select} />}
          </If>
          <ExampleArrayEditor w={w} />
          <If when={editable() && editableMedia(rowData())}>
            {() => (
              <Label color={colors().muted} size={12}>
                {editableMedia(rowData()) === "json" ? "JSON" : "纯文本"} ·{" "}
                {rowData().status}
              </Label>
            )}
          </If>
        </View>
        <View
          style={{
            width:
              windowSize().width <= 760 ? "100%" : Math.max(120, width() - 42),
            height: height(),
          }}
        >
          <CodeField
            id="debug-example-body"
            label="响应示例正文"
            language={editableMedia(rowData()) === "json" ? "json" : undefined}
            readonly={!editable() && !preset()}
            value={invalid()?.body ?? rowData()?.body ?? ""}
            placeholder={
              rowData()
                ? ""
                : preset()
                  ? "输入正文以创建示例草稿（纯文本）。"
                  : author()
                    ? "响应示例已达到数量上限。"
                    : "没有可显示的示例。"
            }
            change={body}
            cancel={invalid() ? undo : undefined}
            style={{
              height: "100%",
              paddingHorizontal: 10,
              paddingVertical: 8,
              borderColor: invalid() ? colors().red : colors().line,
            }}
          />
          <VerticalResizeGrip
            id="example-resize"
            label="响应示例正文高度"
            height={height()}
            change={height.set}
            min={160}
            max={2400}
          />
        </View>
        <If when={invalid()}>
          {() => (
            <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
              <Label wrap color={colors().red}>
                {invalid().message}
              </Label>
              <Button label="撤回正文修改" onPress={undo} />
            </View>
          )}
        </If>
        <If when={rowData() && !editable()}>
          {() => (
            <Label wrap color={colors().muted}>
              此示例只读。请在原响应定义或 Mock 页编辑，以保留来源和媒体信息。
            </Label>
          )}
        </If>
      </View>
    </Scroll>
  );
}
