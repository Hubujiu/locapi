import { postSample } from "./project-api";
import {
  View,
  cleanup,
  effect,
  keymap,
  signal,
  windowSize,
  type JSX,
  type ViewRef,
} from "nsh";
import { cornerRadius } from "./theme";
import { assertModelSchema } from "../../src/shared/model-edit.js";
import { rawBodyFormat } from "../../src/shared/http-body-family.js";
import { BodyEditor } from "./BodyEditor";
import { sourceCodeLanguage } from "./CodeEditor";
import { createEditorFind } from "./EditorFind";
import { RawBodyDescriptions } from "./RawBodyDescriptions";
import { RawHelper } from "./RawHelper";
import { VisualSchema } from "./VisualSchema";
import {
  Button,
  DropdownItem,
  DropdownMenu,
  Glyph,
  Label,
  caption,
  colors,
  points,
  row,
} from "./controls";
import { formatRawJSON, rawBodySchema } from "./raw-body-json";
import type { RecordData, Workspace } from "./workspace";

export function RawRequestBody(p: {
  w: Workspace;
  inputId?: string;
  design?: boolean;
  split?: boolean;
  expanded?: boolean;
  expand?: (expanded: boolean) => void;
  header?: (actions: JSX.Element) => JSX.Element;
  helperOpen?: boolean;
  onHelperChange?: (open: boolean) => void;
  dense?: boolean;
}) {
  const w = p.w;
  const request = () => w.current() || {};
  const owner = () => JSON.stringify([w.project()?.id, w.selected()]);
  const body = () => String(request().body ?? "");
  const json = () => request().bodyType !== "raw";
  const invalidSchema = () => !!w.schemaInputs()[request().id];
  const helper = signal(false);
  const helperOpen = () => p.helperOpen ?? helper();
  function toggleHelper() {
    const next = !helperOpen();
    if (p.onHelperChange) p.onHelperChange(next);
    else helper.set(next);
  }
  const curl = signal<{ text: string; insert: () => void; owner: string } | null>(null);
  const importing = signal(false);
  effect(() => {
    if (curl() && curl()!.owner !== owner()) curl.set(null);
  });
  async function importCurl() {
    const pending = curl();
    if (!pending || importing()) return;
    importing.set(true);
    try {
      if (await w.importText(pending.text, request().folder || "",
        () => mounted && pending === curl() && pending.owner === owner()))
        curl.set(null);
    } finally {
      importing.set(false);
    }
  }
  const hovered = signal(false);
  const menu = signal(false);
  const focusTool = signal("");
  const width = signal(0);
  const editorWidth = signal(0);
  const editorHeight = signal(0);
  const findOpen = signal(false);
  const descriptions = signal(false);
  const visual = signal<{ source: RecordData; schema: any } | null>(null);
  const generating = signal(false);
  const triggers = new Map<string, ViewRef>();
  const compact = () => !!p.dense || (width() > 0 && width() < points(p.header ? 704 : 608));
  const tightTools = () => compact() && width() > 0 && width() < points(220);
  const showTools = () => hovered() || menu() || !!focusTool();
  let mounted = true;
  let control:
    | { focus(): void; setSelection(start: number, end: number): void }
    | undefined;
  let selection = { start: 0, end: 0 };
  cleanup(() => {
    mounted = false;
  });

  const setBody = (value: string) => w.edit({ body: value });
  function focusBody(start?: number, end = start) {
    control?.focus();
    if (start !== undefined && end !== undefined) {
      selection = { start, end };
      control?.setSelection(start, end);
    }
  }
  function closeFind() {
    findOpen.set(false);
    focusBody();
  }
  const find = createEditorFind({
    id: "raw-body",
    owner,
    open: findOpen,
    closeFind,
  });
  effect(() => {
    if (findOpen() && !visual() && !descriptions()) {
      cleanup(
        keymap.bind(
          { escape: closeFind },
          {
            scope: "app",
            when: "always",
            overFocused: true,
          },
        ),
      );
    }
  });

  function dismiss(trigger: string) {
    visual.set(null);
    descriptions.set(false);
    requestAnimationFrame(() => {
      if (mounted)
        (
          triggers.get(compact() ? "more" : trigger) ?? triggers.get("more")
        )?.focus();
    });
  }
  function guardVisual(opening: NonNullable<ReturnType<typeof visual>>) {
    if (
      !mounted ||
      visual() !== opening ||
      w.current() !== opening.source ||
      invalidSchema()
    )
      throw Error("请求正文或数据结构已变化，请重新打开");
  }
  async function generateFromVisual(schema: any) {
    const opening = visual()!;
    guardVisual(opening);
    assertModelSchema(schema);
    const output = await postSample(w.api, w.projectPath(), { schema });
    guardVisual(opening);
    w.edit({ schema, body: JSON.stringify(output.sample, null, 2) });
  }
  async function generate() {
    if (generating()) return;
    generating.set(true);
    try {
      await w.generateBody();
    } finally {
      if (mounted) generating.set(false);
    }
  }
  const visualAction = {
    id: "raw-body-visual",
    label: "可视化编辑",
    icon: "visual-edit",
    onPress: () =>
      w.act(() => {
        const source = request();
        visual.set({ source, schema: rawBodySchema(body(), source.schema) });
      }),
  };
  const descriptionsAction = {
    id: "raw-body-descriptions",
    label: "字段描述",
    icon: "field-desc",
    onPress: () => descriptions.set(true),
  };
  const formatAction = {
    id: p.design ? "design-format-json" : "format-json",
    label: "美化",
    icon: "format-json",
    onPress: () => w.act(() => setBody(formatRawJSON(body(), false))),
  };
  const actions = () =>
    json() ? [visualAction, descriptionsAction, formatAction] : [];
  const menuItems = () => [
    ...(compact() ? actions() : []),
    {
      id: "raw-body-find",
      label: "查找替换",
      icon: "search",
      onPress: () => findOpen.set(true),
    },
    ...(json()
      ? [
          {
            id: "raw-body-compact",
            label: "简化",
            icon: "minify-json",
            onPress: () => w.act(() => setBody(formatRawJSON(body(), true))),
          },
        ]
      : []),
  ];
  const hoverStyle = () => ({
    opacity: showTools() ? 1 : 0,
    pointerEvents: showTools() ? ("auto" as const) : ("none" as const),
  });
  const trackFocus = (key: string, focused: boolean) => {
    if (focused || focusTool() === key) focusTool.set(focused ? key : "");
  };
  const toolbarButton = { height: 32, paddingHorizontal: 8, gap: 4 };
  const generateButton = () => (
    <Button
      id="generate-raw-body"
      title={caption("从设计请求参数生成")}
      label={
        width() > 0 && width() < points(360)
          ? caption("生成")
          : caption("从设计请求参数生成")
      }
      icon="restart"
      size={14}
      disabled={invalidSchema() || generating()}
      style={{
        ...toolbarButton,
        paddingHorizontal: tightTools() ? 5 : 12,
        backgroundColor: colors().subtle,
      }}
      hoverColor={colors().link}
      onPress={() => w.act(generate)}
    />
  );
  const tools = () => (
    <View style={{ ...row, gap: 4 }}>
      <If when={!compact()}>
        {() => (
          <Each of={actions()} key={(action) => action.id}>
            {(action) => (
              <Button
                id={action().id}
                icon={action().icon}
                label={caption(action().label)}
                size={14}
                disabled={action().id === visualAction.id && invalidSchema()}
                revealOnKeyboardFocus
                bind={(v) => triggers.set(action().id, v)}
                onFocusChange={(focused) => trackFocus(action().id, focused)}
                style={{ ...toolbarButton, ...hoverStyle() }}
                onPress={action().onPress}
              />
            )}
          </Each>
        )}
      </If>
      <DropdownMenu
        align="end"
        open={menu()}
        onOpenChange={(event) => menu.set(event.open)}
        popupStyle={{ width: 148 }}
        trigger={
          <Button
            id="raw-body-more"
            title={caption("更多")}
            label={tightTools() ? undefined : caption("更多")}
            icon="more"
            size={14}
            expanded={menu()}
            revealOnKeyboardFocus
            bind={(v) => triggers.set("more", v)}
            onFocusChange={(focused) => trackFocus("more", focused)}
            style={{ ...toolbarButton, ...hoverStyle() }}
          />
        }
      >
        <Each of={menuItems()} key={(action) => action.id}>
          {(action) => (
            <DropdownItem
              testID={action().id + "-menu"}
              accessibilityLabel={caption(action().label)}
              disabled={action().id === visualAction.id && invalidSchema()}
              onSelect={action().onPress}
              style={{
                ...row,
                gap: 8,
                minHeight: 30,
                paddingHorizontal: 8,
                borderRadius: cornerRadius,
              }}
            >
              <Glyph
                name={action().icon}
                size={14}
                color={colors().secondary}
              />
              <Label size={14}>{caption(action().label)}</Label>
            </DropdownItem>
          )}
        </Each>
      </DropdownMenu>
    </View>
  );
  return (
    <View
      testID="raw-request-body"
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{
        ...(p.design
          ? {
              height: p.expanded
                ? Math.max(220, windowSize().height - 190)
                : p.header
                  ? Math.min(421, Math.max(265, windowSize().height - 322))
                  : 280,
            }
          : { flex: 1 }),
        minHeight: 0,
        minWidth: 0,
        borderWidth: 0,
        borderColor: colors().line,
        borderRadius: p.header ? 0 : cornerRadius + 4,
        overflow: "hidden",
        backgroundColor: colors().bg,
      }}
    >
      {p.header ? (
        p.header(
          <View
            style={{
              ...row,
              gap: 4,
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            {tools()}
            {generateButton()}
          </View>,
        )
      ) : (
        <View
          style={{
            ...row,
            minHeight: p.dense ? 35 : 41,
            backgroundColor: colors().subtle,
            flexWrap: "wrap",
            paddingHorizontal: tightTools() ? 4 : 8,
            paddingVertical: p.dense ? 2 : 4,
            gap: 4,
            flexShrink: 0,
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          {generateButton()}
          <View style={{ flex: 1 }} />
          {tools()}
        </View>
      )}
      <If when={!!curl()}>
        {() => (
          <View style={{ ...row, gap: 6, flexWrap: "wrap", padding: 6 }}>
            <Label>{caption("检测到 cURL")}</Label>
            <Button id="paste-curl-draft" label={caption("新建请求")} disabled={importing()}
              onPress={() => w.act(importCurl)} />
            <Button id="paste-curl-text" label={caption("粘贴原文")}
              onPress={() => { curl()?.insert(); curl.set(null); }} />
            <Button id="paste-curl-cancel" label={caption("取消")} onPress={() => curl.set(null)} />
          </View>
        )}
      </If>
      <View style={{ ...row, flex: 1, minHeight: 0, alignItems: "stretch" }}>
        <View
          onLayout={(e) => {
            editorWidth.set(e.bounds.size.width);
            editorHeight.set(e.bounds.size.height);
          }}
          style={{ flex: 1, minWidth: 0, minHeight: 0 }}
        >
          <BodyEditor
            id={p.inputId || (p.design ? "design-body-code" : "body-code")}
            value={body()}
            owner={owner}
            viewState={w.editorView("body")}
            smartJSON={json() || rawBodyFormat(request()) === "plain"}
            onCurl={(text, insert) => curl.set({ text, insert, owner: owner() })}
            language={json() ? "json" : rawBodyFormat(request()) === "plain" ? sourceCodeLanguage(body()) : rawBodyFormat(request())}
            font={14}
            line={20}
            search={find.search()}
            onSearchChange={(event) => find.showResult(event.result)}
            onFind={() => findOpen.set(true)}
            bind={(v) => (control = v)}
            bindNative={find.bind}
            onInput={setBody}
            onSelection={(start, end) => {
              selection = { start, end };
            }}
            style={{ flex: 1, backgroundColor: colors().code }}
            styles={{
              content: {
                backgroundColor: colors().code,
                color: colors().text,
                paddingLeft: 16,
                paddingRight: 8,
                paddingVertical: 12,
              },
              gutter: {
                width: compact() ? 42 : 58,
                alignItems: "flex-end",
                paddingRight: compact() ? 8 : 20,
                borderRightWidth: 1,
                borderRightColor: colors().line,
                backgroundColor: colors().code,
              },
            }}
          />
          <If when={!!p.expand}>
            {() => (
              <Button
                id="expand-body"
                title={caption(p.expanded ? "收起编辑器" : "展开编辑器")}
                icon="editor-expand"
                size={14}
                style={{
                  position: "absolute",
                  top: 1,
                  right: 8,
                  width: 26,
                  height: 24,
                  paddingHorizontal: 0,
                }}
                onPress={() => {
                  p.expand?.(!p.expanded);
                  requestAnimationFrame(() => {
                    if (mounted) focusBody();
                  });
                }}
              />
            )}
          </If>
          <If when={findOpen()}>
            {() => (
              <View
                style={{
                  position: "absolute",
                  top: 3,
                  right: p.expand ? 37 : 5,
                  width: Math.min(
                    478,
                    Math.max(0, editorWidth() - (p.expand ? 42 : 10)),
                  ),
                }}
              >
                {find.panel()}
              </View>
            )}
          </If>
        </View>
        <RawHelper
          w={w}
          expanded={!!p.expanded}
          split={!!p.split}
          open={helperOpen()}
          toggle={toggleHelper}
          containerWidth={width()}
          railHeight={editorHeight()}
          compactRail={windowSize().height <= 560 || (editorHeight() > 0 && editorHeight() < 64)}
          designWidth={
            p.design && request().bodyType === "json" ? width() : undefined
          }
          selection={() => selection}
          focus={focusBody}
        />
      </View>
      <If when={descriptions()}>
        {() => (
          <RawBodyDescriptions
            w={w}
            body={body}
            schema={() => request().schema}
            close={() => dismiss(descriptionsAction.id)}
          />
        )}
      </If>
      <If when={visual()}>
        {() => (
          <VisualSchema
            title={caption("可视化编辑")}
            initial={visual()!.schema}
            models={(w.project()?.dictionary || []).filter(
              (model: RecordData) => model.id && model.schema !== undefined,
            )}
            bodyTools={{ w, generate: generateFromVisual }}
            close={() => dismiss(visualAction.id)}
            apply={(schema) => {
              guardVisual(visual()!);
              assertModelSchema(schema);
              w.edit({ schema });
            }}
          />
        )}
      </If>
    </View>
  );
}
