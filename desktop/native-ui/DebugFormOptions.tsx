import { CodeField } from "./CodeEditor";
import {
  computed,
  cleanup,
  Scroll,
  signal,
  View,
  windowSize,
  type JSX,
  type ViewStyle,
  type InputRef,
} from "nsh";
import { validateMultipartPartMedia } from "../../src/multipart-part-media.mjs";
import { newMultipartTextRow } from "../../src/shared/debug-pair-model.js";
import {
  effectiveParameterDictionary,
  matchesDictionarySearch,
} from "../../src/shared/dictionary-parameter-model.js";
import {
  Button,
  Choice,
  DropdownPopover,
  Field,
  Glyph,
  Label,
  TileGlyph,
  caption,
  colors,
  row,
} from "./controls";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

export const partMediaPresets = [
  { value: "", label: "自动（content-type）" },
  ...[
    "application/octet-stream",
    "application/json",
    "application/xml",
    "text/plain",
    "text/html",
  ].map((value) => ({ value, label: value })),
];
export const customPartMedia = "__custom__";
export const partMedia = (entry: RecordData) =>
  String(entry.contentType ?? entry.content_type ?? "");

export function withPartMedia(entry: RecordData, media: string) {
  const { contentType, content_type, ...next } = entry;
  if (media) next.contentType = media;
  validateMultipartPartMedia({ bodyType: "form-data", form: [next] });
  return next;
}

// A source menu row as the original draws it: a 32px tile, a title over its hint, and the way in.
// The hint tucks close under the title while each line keeps its safe height.
export const sourceMenuRowHeight = 57;
export const sourceMenuRowStyle: ViewStyle = {
  width: "100%",
  height: sourceMenuRowHeight,
  paddingHorizontal: 22,
  gap: 13,
  justifyContent: "flex-start",
};
export function SourceMenuRowContent(p: {
  icon: string;
  color: string;
  title: string;
  hint: string;
  chrome?: ViewStyle;
  tileID?: string;
}) {
  return (
    <>
      <View style={p.chrome}>
        <TileGlyph id={p.tileID} name={p.icon} color={p.color} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Label size={14}>{p.title}</Label>
        <Label size={12} color={colors().muted} style={{ ...p.chrome, marginTop: -4 }}>
          {p.hint}
        </Label>
      </View>
      <View style={p.chrome}>
        <Glyph name="chevron-right" size={12} color={colors().muted} />
      </View>
    </>
  );
}
export function DictionaryLibraryMenu(p: {
  id?: string;
  open: boolean;
  openChange: (open: boolean) => void;
  select: () => void;
  trigger: JSX.Element;
}) {
  return (
    <DropdownPopover
      open={p.open}
      onOpenChange={(event) => p.openChange(event.open)}
      placement="left"
      align="center"
      popupStyle={{
        width: Math.min(360, windowSize().width - 24),
        paddingVertical: 14,
        paddingHorizontal: 10,
      }}
      trigger={p.trigger}
    >
      <Button id={p.id} title="字典库" style={sourceMenuRowStyle} onPress={p.select}>
        <SourceMenuRowContent
          icon="dictionary"
          color={colors().green}
          title="字典库"
          hint="从字典库中选取描述"
          tileID={p.id && p.id + "-tile"}
        />
      </Button>
    </DropdownPopover>
  );
}

export function formDescriptions(project: RecordData): RecordData[] {
  return [
    ...(project.settings?.parameterDescriptions || []),
    ...effectiveParameterDictionary(project),
  ].filter(
    (entry: RecordData) => typeof entry.description === "string" && entry.description.trim(),
  );
}

export function FormNameInput(p: {
  suggestions?: readonly { key: string; description: string }[];
  w: Workspace;
  id: string;
  label: string;
  value: string;
  change: (name: string) => void;
  bind?: (input: any) => void;
  style: ViewStyle;
  browse?: () => void;
  addFromDictionary?: () => void;
  placeholder?: string;
  presets?: readonly string[];
  disabled?: boolean;
  maxLength?: number;
  blur?: () => void;
}) {
  const open = signal(false);
  let input: InputRef | undefined;
  let focused = false;
  let popupFocused = false;
  let popupHovered = false;
  let selection: { start: number; end: number } | undefined;
  let restoreFrame: number | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (restoreFrame !== undefined) cancelAnimationFrame(restoreFrame);
    if (closeTimer !== undefined) clearTimeout(closeTimer);
  });
  const entries = computed(() => {
    if (p.suggestions) {
      const q = p.value.trim().toLowerCase();
      return p.suggestions.filter((v) =>
        (v.key + " " + v.description).toLowerCase().includes(q),
      ) as RecordData[];
    }
    const project = p.w.project();
    if (!project) return [];
    const suggestions = new Map<string, RecordData>();
    for (const entry of [
      ...effectiveParameterDictionary(project),
      ...(project.settings?.parameterDescriptions || []),
      ...(p.presets || []).map((key) => ({ key })),
    ]) {
      if (!suggestions.has(entry.key) && matchesDictionarySearch(entry, p.value))
        suggestions.set(entry.key, entry);
    }
    return [...suggestions.values()];
  });

  function select(key: string) {
    p.change(key);
    open.set(false);
  }
  function edit(value: string) {
    const previous = p.value;
    const range = selection;
    p.change(value);
    open.set(true);
    if (restoreFrame !== undefined) cancelAnimationFrame(restoreFrame);
    // Updating the request can move the native input as the blank row becomes editable.
    // Restore only if the edit caused focus to leave, and keep the caret by the edit.
    let tail = 0;
    const limit = Math.min(value.length, previous.length - (range?.end ?? 0));
    while (tail < limit && previous[previous.length - tail - 1] === value[value.length - tail - 1])
      tail++;
    restoreFrame = requestAnimationFrame(() => {
      restoreFrame = undefined;
      if (p.value !== value) return;
      const retainedFocus = focused;
      input?.focus();
      if (!retainedFocus) input?.setSelection(value.length - tail);
    });
  }
  return (
    <View
      style={p.suggestions ? { minWidth: 0, height: 34 } : { flex: 1, minWidth: 0, height: "100%" }}
    >
      <Field
        id={p.id}
        label={p.label}
        bind={(ref) => {
          input = ref;
          p.bind?.(ref);
        }}
        value={p.value}
        placeholder={p.placeholder}
        disabled={p.disabled}
        maxLength={p.maxLength}
        change={edit}
        cell={!p.suggestions}
        focus={() => {
          focused = true;
          if (p.suggestions) open.set(true);
          if (closeTimer !== undefined) {
            clearTimeout(closeTimer);
            closeTimer = undefined;
          }
        }}
        blur={() => {
          focused = false;
          if (closeTimer !== undefined) clearTimeout(closeTimer);
          closeTimer = setTimeout(() => {
            closeTimer = undefined;
            if (!focused && !popupFocused && !popupHovered && restoreFrame === undefined)
              open.set(false);
          }, 100);
          p.blur?.();
        }}
        selection={(start, end) => {
          if (focused) selection = { start, end };
        }}
        press={() => open.set(true)}
        cancel={() => open.set(false)}
        submit={() => {
          if (open() && entries().length) select(entries()[0].key);
        }}
        style={p.style}
      />
      <DropdownPopover
        exitMotion={false}
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 1,
        }}
        align="start"
        open={open()}
        onOpenChange={(event) => open.set(event.open)}
        popupStyle={{
          width: Math.min(p.suggestions ? 360 : 320, windowSize().width - 24),
          padding: 0,
        }}
        trigger={
          <View
            accessibilityElementsHidden
            style={{ height: 1, width: "100%", pointerEvents: "none" }}
          />
        }
      >
        <View
          onMouseEnter={() => {
            popupHovered = true;
          }}
          onMouseLeave={() => {
            popupHovered = false;
            if (!focused && !popupFocused && restoreFrame === undefined) open.set(false);
          }}
          onFocusIn={() => {
            popupFocused = true;
          }}
          onFocusOut={() => {
            popupFocused = false;
          }}
        >
          <If when={!entries().length}>
            {() => (
              <Label size={12} color={colors().muted} style={{ padding: 8 }}>
                {p.suggestions ? "暂无匹配规则" : "暂无匹配参数"}
              </Label>
            )}
          </If>
          <Scroll
            testID="debug-form-name-suggestions"
            style={{ maxHeight: p.suggestions ? 240 : 190 }}
          >
            <Each of={entries()} key={(entry) => entry.key}>
              {(entry) => (
                <Button
                  title={entry().key}
                  style={{
                    height: p.suggestions ? undefined : 28,
                    ...(p.suggestions
                      ? { flexDirection: "column", alignItems: "flex-start", paddingVertical: 7 }
                      : {}),
                    borderRadius: 0,
                    justifyContent: "space-between",
                    gap: p.suggestions ? 2 : 12,
                  }}
                  onPress={() => select(entry().key)}
                >
                  <Label style={p.suggestions ? undefined : { flex: 1, minWidth: 0 }}>
                    {entry().key}
                  </Label>
                  <Label
                    color={colors().muted}
                    wrap={!!p.suggestions}
                    style={p.suggestions ? undefined : { flex: 1, minWidth: 0, textAlign: "right" }}
                  >
                    {entry().description || entry().note || String(entry().example ?? "")}
                  </Label>
                </Button>
              )}
            </Each>
          </Scroll>
          <If when={!!p.browse}>
            {() => (
              <View
                style={{
                  ...row,
                  borderTopWidth: 1,
                  borderColor: colors().line,
                  paddingTop: 2,
                }}
              >
                <If when={!!p.addFromDictionary}>
                  {() => (
                    <Button
                      label={caption("从字典添加")}
                      icon="dictionary-add"
                      onPress={() => {
                        open.set(false);
                        p.addFromDictionary?.();
                      }}
                    />
                  )}
                </If>
                <Button
                  label={caption("字典库")}
                  icon="dictionary"
                  style={{ justifyContent: "flex-start" }}
                  onPress={() => {
                    open.set(false);
                    p.browse?.();
                  }}
                />
              </View>
            )}
          </If>
        </View>
      </DropdownPopover>
    </View>
  );
}

type FormDialog = {
  entry: RecordData;
  close: () => void;
  apply: (next: RecordData) => void;
};

export function FormMediaDialog(p: FormDialog) {
  const input = signal(partMedia(p.entry)),
    error = signal("");
  let first: { focus: () => void } | undefined;
  return (
    <ShareWindow
      title="自定义内容类型"
      width={490}
      height={228}
      form
      action="应用"
      focus={() => first?.focus()}
      close={p.close}
      submit={(dismiss) => {
        try {
          p.apply(withPartMedia(p.entry, input().trim()));
          dismiss();
        } catch (e) {
          error.set((e as Error).message);
        }
      }}
    >
      <Field
        label="分项内容类型"
        bind={(ref) => (first = ref)}
        placeholder="text/plain; charset=utf-8"
        value={input()}
        change={input.set}
      />
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function FormDescriptionDialog(p: FormDialog & { w: Workspace }) {
  const entries = formDescriptions(p.w.project()!).sort(
    (a, b) => Number(b.key === p.entry.key) - Number(a.key === p.entry.key),
  );
  const search = signal(""),
    selected = signal(entries.length ? "0" : ""),
    error = signal("");
  const visible = () =>
    entries
      .map((entry, index) => ({
        entry,
        value: String(index),
      }))
      .filter(({ entry }) => matchesDictionarySearch(entry, search()));
  const current = () => visible().find((option) => option.value === selected())?.entry;
  let first: { focus: () => void } | undefined;
  return (
    <ShareWindow
      title="从字典库选取描述"
      width={565}
      height={335}
      form
      action="应用描述"
      focus={() => first?.focus()}
      close={p.close}
      submitDisabled={!current()}
      submit={(dismiss) => {
        try {
          const entry = current();
          if (!entry) return;
          p.apply({ ...p.entry, description: entry.description });
          dismiss();
        } catch (e) {
          error.set((e as Error).message);
        }
      }}
    >
      <Field
        label="搜索描述"
        bind={(ref) => (first = ref)}
        placeholder="搜索参数名或描述"
        value={search()}
        change={(value) => {
          search.set(value);
          if (!current()) selected.set(visible()[0]?.value || "");
        }}
      />
      <If when={visible().length} else={<Label color={colors().muted}>暂无可用描述</Label>}>
        {() => (
          <>
            <Choice
              customNames
              label="选择字典描述"
              value={selected()}
              options={visible().map(({ entry, value }) => ({
                value,
                label: `${entry.key} · ${entry.description}`,
              }))}
              change={selected.set}
            />
            <Label wrap color={colors().muted}>
              {current()?.description || ""}
            </Label>
          </>
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function FormConvertDialog(p: { append: (rows: RecordData[]) => void; close: () => void }) {
  const source = signal(""),
    format = signal("json"),
    error = signal("");
  let first: { focus: () => void } | undefined;
  function convert(dismiss: () => void) {
    try {
      let entries: [string, string][];
      if (format() === "json") {
        const input = JSON.parse(source());
        if (!input || typeof input !== "object" || Array.isArray(input))
          throw Error("请输入 JSON 对象");
        entries = Object.entries(input).map(([key, value]) => [
          key,
          typeof value === "string" ? value : JSON.stringify(value),
        ]);
      } else {
        const decode = (value: string) => decodeURIComponent(value.replace(/\+/g, " "));
        entries = source()
          .replace(/^\?/, "")
          .split("&")
          .filter(Boolean)
          .map((pair) => {
            const separator = pair.indexOf("=");
            if (separator < 0) throw Error("每个 URLencoded 参数须包含等号");
            return [decode(pair.slice(0, separator)), decode(pair.slice(separator + 1))];
          });
      }
      if (!entries.length || entries.some(([key]) => !key.trim()))
        throw Error("请输入至少一个带名称的参数");
      p.append(entries.map(([key, value]) => ({ ...newMultipartTextRow(key), value })));
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title="智能转换"
      width={580}
      height={395}
      form
      action="追加参数"
      focus={() => first?.focus()}
      close={p.close}
      submit={convert}
    >
      <Choice
        label="来源格式"
        value={format()}
        options={[
          { value: "json", label: "JSON 对象" },
          { value: "urlencoded", label: "URLencoded 参数" },
        ]}
        change={format.set}
      />
      <CodeField
        label="转换来源"
        value={source()}
        bind={(ref) => (first = ref)}
        change={source.set}
        language={format() === "json" ? "json" : "text"}
        style={{ height: 155 }}
        placeholder={format() === "json" ? '{"name":"示例","count":1}' : "name=example&count=1"}
      />
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
