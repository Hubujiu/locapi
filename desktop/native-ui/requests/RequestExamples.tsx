import { ResponseExpectationSelect } from "../ResponsePresetField";
import { BodyEditor } from "../BodyEditor";
import { createEditorFind } from "../EditorFind";
import { RawBodyDescriptions } from "../RawBodyDescriptions";
import { RawHelper } from "../RawHelper";
import { SegmentedTabs, segmentedTabsWidth } from "../SegmentedTabs";
import { formatRawJSON } from "../raw-body-json";
import { isPopulatedHTTPResponse } from "../../../src/shared/http-response-presentation.js";
import { CodeField, CodePreview, sourceCodeLanguage } from "../CodeEditor";

import { VerticalResizeGrip } from "../VerticalResizeGrip";
import {
  Scroll,
  View,
  cleanup,
  effect,
  untracked,
  keymap,
  signal,
  windowSize,
  type JSX,
} from "nsh";
import { type EditorRef } from "nsh/base";
import {
  debugExampleChoices,
  editableDebugExample,
  editableDebugExamplePreset,
  editableMedia,
  ordinaryExampleDraft,
  prepareDebugExampleMetadata,
} from "../../../src/shared/http-debug-example-model.js";
import { validateMockResponse } from "../../../src/shared/response-example.js";
import { exampleEditorBody } from "../../../src/shared/response-example-json.js";
import { sameProjectData } from "../../../src/shared/project-data-copy.js";
import {
  iconSize,
  DropdownPopover,
  DropdownMenu,
  DropdownItem,
  Glyph,
  Button,
  Field,
  Label,
  colors,
  row,
  caption,
  points,
} from "../controls";
import { projectFormDepth } from "../ProjectDialog";
import { ShareWindow } from "../ShareWindow";
import type { RecordData, Workspace } from "../workspace";

function ExampleArrayEditor(p: {
  w: Workspace;
  trigger?: (begin: () => void, bind: (v: any) => void) => JSX.Element;
}) {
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
  function apply(dismiss: () => void) {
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
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <>
      {p.trigger ? (
        p.trigger(begin, (v) => (opener = v))
      ) : (
        <Button
          id="response-example-array"
          title="编辑响应示例数组"
          icon="more"
          bind={(v) => (opener = v)}
          style={{ alignSelf: "flex-start", height: 26 }}
          onPress={begin}
        />
      )}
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
    name.set(p.add ? caption("成功") : choice?.name || "");
    status.set(
      String(p.add ? 200 : (original?.status ?? choice?.status ?? 200)),
    );
    error.set("");
    open.set(true);
    setTimeout(() => {
      if (open()) {
        field?.focus();
        if (p.add) field?.setSelection(0, name().length);
      }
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
          color={colors().secondary}
          expanded={open()}
          hasPopup
          style={{
            height: 26,
            gap: 4,
            paddingHorizontal: 6,
          }}
        >
          <Glyph
            name={p.add ? "add-circle" : "edit"}
            size={13}
            color={p.add ? colors().green : colors().secondary}
          />
          <Label size={12} color={colors().secondary}>
            {caption(p.add ? "新建期望" : "编辑")}
          </Label>
        </Button>
      }
      popupStyle={{
        width: Math.min(304, windowSize().width - 16),
        padding: 16,
      }}
    >
      <View style={{ gap: 8 }}>
        <View style={row}>
          <Glyph name="asterisk" color={colors().red} size={iconSize.mark} />
          <Label style={{ width: 74 }}>{caption("期望名称")}</Label>
          <Field
            id="example-name"
            label="示例名称"
            value={name()}
            change={name.set}
            bind={(v) => (field = v)}
            style={{ height: 34, flex: 1 }}
          />
        </View>
        <View style={row}>
          <Glyph name="asterisk" color={colors().red} size={iconSize.mark} />
          <Label style={{ width: 74 }}>{caption("状态码")}</Label>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ResponseExpectationSelect
              id="example-status"
              kind="status"
              label="示例状态码"
              value={status()}
              change={status.set}
              submit={apply}
            />
          </View>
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
            id="example-apply"
            label="确定"
            style={{ height: 27, minWidth: 61 }}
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
              <CodePreview
                label="响应示例正文"
                value={String(example().body ?? "")}
              />
            </View>
          )}
        </Each>
      </View>
    </Scroll>
  );
}
export function DebugExamples(p: { w: Workspace; availableHeight: number; responseBody?: () => string | undefined }) {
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
  const writable = () => editable() || preset();
  const read = () => invalid()?.body ?? exampleEditorBody(rowData());
  const key = () => current()?.key ?? "";
  const items = () =>
    state().choices.map(({ key, name }) => ({
      key,
      label: name,
      id: "example-choice-" + key,
    }));
  const hovered = signal(false),
    menu = signal(false),
    focused = signal(""),
    helper = signal(false);
  const show = () => hovered() || menu() || !!focused();
  const compact = () => width() < points(760);
  const narrow = () => width() < points(530);
  const toolsInMenu = () => width() < points(430);
  const measured = signal(0);
  const manualHeight = signal(0);
  const height = () => manualHeight() || Math.max(160, p.availableHeight - 64);
  const editorWidth = signal(0),
    descriptions = signal(false),
    findOpen = signal(false),
    editing = signal(false);
  const expandedText = signal(""),
    expandedError = signal("");
  let control:
    | { focus(): void; setSelection(start: number, end: number): void }
    | undefined;
  let expandedControl: EditorRef | undefined;
  let selection = { start: 0, end: 0 };
  let expandedOwner: RecordData | undefined,
    expandedKey = "";
  const editorFocused = signal(false);
  function closeFind() {
    findOpen.set(false);
    control?.focus();
  }
  const find = createEditorFind({
    id: "example",
    open: findOpen,
    owner: key,
    closeFind,
  });
  effect(() => {
    const exit = findOpen()
      ? closeFind
      : editorFocused() && invalid()
        ? undo
        : undefined;
    if (exit && !editing() && !descriptions() && !menu())
      cleanup(
        keymap.bind(
          { escape: exit },
          { scope: "app", when: "always", overFocused: true },
        ),
      );
  });
  function expand() {
    expandedOwner = r();
    expandedKey = key();
    expandedText.set(read());
    expandedError.set("");
    editing.set(true);
  }
  function importResponse() {
    if (p.responseBody) {
      const source = p.responseBody();
      if (!source) w.say(caption("没有可导入的响应正文"));
      else body(source);
      return;
    }
    const response = w.activeResult();
    if (!isPopulatedHTTPResponse(response) || response?.truncated) {
      w.say(caption("没有可导入的响应正文"));
      return;
    }
    body(response!.body);
  }
  function format(compact: boolean) {
    w.act(() => body(formatRawJSON(read(), compact)));
  }
  const actions = () => [
    {
      id: "example-import",
      label: "从现有响应导入",
      icon: "import-project",
      run: importResponse,
      disabled: !writable(),
    },
    {
      id: "example-descriptions",
      label: "字段描述",
      icon: "field-desc",
      run: () => descriptions.set(true),
      disabled: false,
    },
    {
      id: "example-format",
      label: "美化",
      icon: "format-json",
      run: () => format(false),
      disabled: !writable(),
    },
  ];
  const track = (id: string, on: boolean) => {
    if (on || focused() === id) focused.set(on ? id : "");
  };
  const buttonStyle = { height: 26, gap: 4, paddingHorizontal: 6 };
  const tools = () => (
    <View
      testID="example-tools"
      style={{
        ...row,
        gap: compact() ? 2 : 12,
        opacity: show() ? 1 : 0,
        pointerEvents: show() ? "auto" : "none",
      }}
    >
      <Each of={toolsInMenu() ? [] : actions()} key={(a) => a.id}>
        {(a) => (
          <Button
            revealOnKeyboardFocus
            id={a().id}
            title={caption(a().label)}
            icon={a().icon}
            label={compact() ? undefined : caption(a().label)}
            disabled={a().disabled}
            onFocusChange={(on) => track(a().id, on)}
            color={colors().secondary}
            hoverColor={colors().link}
            size={12}
            style={buttonStyle}
            onPress={() => a().run()}
          />
        )}
      </Each>
      <ExampleArrayEditor
        w={w}
        trigger={(begin, bind) => (
          <DropdownMenu
            open={menu()}
            onOpenChange={(e) => menu.set(e.open)}
            align="end"
            popupStyle={{ width: 178 }}
            trigger={
              <Button
                revealOnKeyboardFocus
                id="example-more"
                title={caption("更多")}
                icon="more"
                size={12}
                bind={bind}
                label={compact() ? undefined : caption("更多")}
                expanded={menu()}
                hasPopup
                color={colors().secondary}
                onFocusChange={(on) => track("more", on)}
                style={buttonStyle}
              />
            }
          >
            <Each
              of={[
                ...(toolsInMenu() ? actions() : []),
                {
                  id: "example-find",
                  label: "查找替换",
                  icon: "search",
                  run: () => findOpen.set(true),
                  disabled: false,
                },
                {
                  id: "example-compact",
                  label: "简化",
                  icon: "minify-json",
                  run: () => format(true),
                  disabled: !writable(),
                },
                {
                  id: "response-example-array",
                  label: "编辑响应示例数组",
                  icon: "edit",
                  run: begin,
                  disabled: false,
                },
              ]}
              key={(item) => item.id}
            >
              {(a) => (
                <DropdownItem
                  testID={a().id}
                  accessibilityLabel={caption(a().label)}
                  disabled={a().disabled}
                  style={{ ...row, gap: 7, height: 34, paddingHorizontal: 8 }}
                  onSelect={() => a().run()}
                >
                  <Glyph name={a().icon} size={14} />
                  <Label size={12}>{caption(a().label)}</Label>
                </DropdownItem>
              )}
            </Each>
          </DropdownMenu>
        )}
      />
    </View>
  );
  return (
    <Scroll style={{ flex: 1, minHeight: 0 }}>
      <View
        testID="debug-examples"
        onLayout={(e) => width.set(e.bounds.size.width)}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => {
          hovered.set(false);
          focused.set("");
        }}
        style={{ gap: 10, paddingTop: 12, paddingBottom: 10 }}
      >
        <View style={{ ...row, gap: 3, flexWrap: "wrap" }}>
          <SegmentedTabs
            compact
            scrollable
            items={items()}
            selected={key()}
            onSelect={select}
            label="期望响应示例"
            onMeasure={measured.set}
            style={{
              width: Math.min(
                measured() || segmentedTabsWidth(items()),
                Math.max(
                  70,
                  width() -
                    (toolsInMenu()
                      ? 195
                      : narrow()
                        ? 292
                        : compact()
                          ? 320
                          : 548),
                ),
              ),
            }}
          />
          <If when={author() && !!current() && (!rowData() || editable())}>
            {() => <Metadata w={w} current={current} select={select} />}
          </If>
          <If when={author()}>
            {() => <Metadata w={w} add current={current} select={select} />}
          </If>
          <View style={{ flex: 1, minWidth: 0 }} />
          {tools()}
        </View>
        <View
          style={{
            ...row,
            alignItems: "stretch",
            height: height() + 2,
            borderWidth: 1,
            borderColor: invalid() ? colors().red : colors().line,
            overflow: "hidden",
          }}
        >
          <View
            style={{ flex: 1, minWidth: 0 }}
            onLayout={(e) => editorWidth.set(e.bounds.size.width)}
          >
            <BodyEditor
              id="debug-example-body"
              label="响应示例正文"
              value={read()}
              language={
                editableMedia(rowData()) === "json"
                  ? "json"
                  : sourceCodeLanguage(read())
              }
              owner={key}
              font={12}
              line={16}
              readOnly={!writable()}
              wrap
              onFocus={() => editorFocused.set(true)}
              onBlur={() => editorFocused.set(false)}
              search={find.search()}
              onSearchChange={(e) => find.showResult(e.result)}
              onFind={() => findOpen.set(true)}
              bind={(v) => (control = v)}
              bindNative={find.bind}
              onInput={body}
              onSelection={(start, end) => (selection = { start, end })}
              style={{ flex: 1, minHeight: 0, backgroundColor: colors().code }}
              styles={{
                content: {
                  backgroundColor: colors().code,
                  color: colors().text,
                  paddingLeft: 8,
                  paddingRight: 30,
                  paddingVertical: 2,
                },
                gutter: {
                  width: narrow() ? 36 : 58,
                  paddingRight: narrow() ? 8 : 19,
                  alignItems: "flex-end",
                  borderRightWidth: 1,
                  borderRightColor: colors().line,
                  backgroundColor: colors().code,
                },
              }}
            />
            <Button
              id="example-expand"
              title={caption("展开编辑器")}
              icon="editor-expand"
              size={15}
              style={{
                position: "absolute",
                top: 1,
                right: 8,
                width: 26,
                height: 24,
                paddingHorizontal: 0,
              }}
              onPress={expand}
            />
            <If when={findOpen()}>
              {() => (
                <View
                  style={{
                    position: "absolute",
                    top: 2,
                    right: 4,
                    width: Math.min(478, Math.max(0, editorWidth() - 8)),
                  }}
                >
                  {find.panel()}
                </View>
              )}
            </If>
            <VerticalResizeGrip
              id="example-resize"
              label="响应示例正文高度"
              height={height()}
              change={manualHeight.set}
              min={160}
              max={2400}
            />
          </View>
          <If when={writable()}>
            {() => (
              <RawHelper
                w={w}
                expanded={false}
                split={false}
                example={{ read, write: body, key }}
                open={helper()}
                toggle={() => helper.set(!helper())}
                containerWidth={width()}
                compactRail={height() < 90 + caption("参数助手").length * 18}
                selection={() => selection}
                focus={(start, end = start) => {
                  control?.focus();
                  control?.setSelection(start, end);
                }}
              />
            )}
          </If>
        </View>
        <If when={descriptions()}>
          {() => (
            <RawBodyDescriptions
              w={w}
              body={read}
              schema={() => rowData()?.schema}
              close={() => descriptions.set(false)}
            />
          )}
        </If>
        <If when={editing()}>
          {() => (
            <ShareWindow
              title={caption("编辑")}
              width={720}
              height={568}
              framed
              form
              splitEditor
              close={() => {
                editing.set(false);
                control?.focus();
              }}
              focus={() => expandedControl?.focus()}
              action={caption(writable() ? "确定" : "关闭")}
              submit={
                writable()
                  ? (dismiss) => {
                      if (expandedOwner !== r() || expandedKey !== key())
                        return expandedError.set(
                          "示例或接口已变化，请重新打开",
                        );
                      try {
                        if (expandedText() !== read()) body(expandedText());
                        dismiss();
                      } catch (e) {
                        expandedError.set((e as Error).message);
                      }
                    }
                  : "close"
              }
            >
              <BodyEditor
                id="example-expanded-body"
                label="响应示例正文"
                owner={key}
                value={expandedText()}
                language={sourceCodeLanguage(expandedText())}
                font={13}
                line={17}
                wrap
                readOnly={!writable()}
                bind={() => {}}
                bindNative={(v) => (expandedControl = v)}
                onInput={expandedText.set}
                style={{ flex: 1, minHeight: 0 }}
                styles={{
                  gutter: {
                    width: 58,
                    borderRightWidth: 1,
                    borderRightColor: colors().line,
                  },
                  content: { paddingLeft: 8 },
                }}
              />
              <If when={expandedError()}>
                {() => <Label color={colors().red}>{expandedError()}</Label>}
              </If>
            </ShareWindow>
          )}
        </If>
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
