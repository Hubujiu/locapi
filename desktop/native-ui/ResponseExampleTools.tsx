import { postSample } from "./project-api";
import { View, cleanup, effect, signal, type JSX } from "nsh";
import {
  Button,
  DropdownItem,
  DropdownMenu,
  Glyph,
  Label,
  caption,
  colors,
  row,
} from "./controls";
import { formatRawJSON, rawBodySchema } from "./raw-body-json";
import { RawHelper } from "./RawHelper";
import { RawBodyDescriptions } from "./RawBodyDescriptions";
import type { RecordData, Workspace } from "./workspace";

type SelectionControl = {
  focus(): void;
  setSelection(start: number, end: number): void;
};

// Only edit the open example. The request body and other status codes use separate drafts.
export function createResponseExampleTools(p: {
  w: Workspace;
  id: string;
  active: () => boolean;
  key: () => string;
  read: () => string;
  write: (value: string) => void;
  schema: () => RecordData | undefined;
  openFind: () => void;
  hovered: () => boolean;
}) {
  const { w } = p;
  const menu = signal(false),
    descriptions = signal(false),
    helper = signal(false);
  const width = signal(0),
    focused = signal(""),
    busy = signal(false);
  const example = { read: p.read, write: p.write, key: p.key };
  let editor: SelectionControl | undefined;
  let selection = { start: 0, end: 0 };
  let version = 0;
  let lastOwner: string | undefined;
  effect(() => {
    const owner = p.active() ? p.key() : undefined;
    if (lastOwner === owner) return;
    lastOwner = owner;
    version++;
    selection = { start: 0, end: 0 };
    menu.set(false);
    helper.set(false);
    descriptions.set(false);
    busy.set(false);
  });
  cleanup(() => {
    version++;
  });
  async function generate() {
    const schema = p.schema();
    if (busy() || !p.active()) return;
    const initial = version,
      source = p.read(),
      request = w.current(),
      project = w.project()?.id;
    busy.set(true);
    try {
      const result = await postSample(w.api, w.projectPath(), {
        schema: schema ?? rawBodySchema(source, undefined),
      });
      if (initial !== version || !p.active()) return;
      if (
        w.current() !== request ||
        w.project()?.id !== project ||
        schema !== p.schema() ||
        source !== p.read()
      ) {
        throw Error("示例或数据结构已变化，请重新生成");
      }
      p.write(JSON.stringify(result.sample, null, 2));
    } finally {
      if (initial === version) busy.set(false);
    }
  }
  const format = (minify: boolean) =>
    w.act(() => p.write(formatRawJSON(p.read(), minify)));
  const track = (key: string, on: boolean) => {
    if (on || focused() === key) focused.set(on ? key : "");
  };
  const show = () => p.hovered() || menu() || !!focused();
  const button = { height: 28, paddingHorizontal: 6, gap: 4 };
  const actions = () => (
    <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
      <View
        style={{
          ...row,
          gap: 4,
          opacity: show() ? 1 : 0,
          pointerEvents: show() ? "auto" : "none",
        }}
      >
        <Button
          id={p.id + "-descriptions"}
          icon="field-desc"
          label={caption("字段描述")}
          revealOnKeyboardFocus
          onFocusChange={(on) => track("fields", on)}
          size={12}
          style={button}
          onPress={() => descriptions.set(true)}
        />
        <Button
          id={p.id + "-format"}
          icon="format-json"
          label={caption("美化")}
          revealOnKeyboardFocus
          onFocusChange={(on) => track("format", on)}
          size={12}
          style={button}
          onPress={() => format(false)}
        />
        <DropdownMenu
          open={menu()}
          onOpenChange={(e) => menu.set(e.open)}
          align="end"
          popupStyle={{ width: 138 }}
          trigger={
            <Button
              id={p.id + "-more"}
              label={caption("更多")}
              icon="more"
              size={12}
              style={button}
              hasPopup
              expanded={menu()}
              revealOnKeyboardFocus
              onFocusChange={(on) => track("more", on)}
            />
          }
        >
          <Each
            of={[
              {
                id: "find",
                label: "查找替换",
                icon: "search",
                run: p.openFind,
              },
              {
                id: "compact",
                label: "简化",
                icon: "minify-json",
                run: () => format(true),
              },
            ]}
            key={(item) => item.id}
          >
            {(item) => (
              <DropdownItem
                testID={p.id + "-" + item().id}
                accessibilityLabel={caption(item().label)}
                style={{ ...row, gap: 7, height: 34, paddingHorizontal: 8 }}
                onSelect={() => item().run()}
              >
                <Glyph name={item().icon} size={14} />
                <Label size={12}>{caption(item().label)}</Label>
              </DropdownItem>
            )}
          </Each>
        </DropdownMenu>
      </View>
      <Button
        id={p.id + "-generate"}
        label={caption("从设计请求参数生成")}
        icon="restart"
        size={12}
        disabled={busy() || (p.schema() == null && !p.read().trim())}
        style={{ ...button, backgroundColor: colors().subtle }}
        onPress={() => w.act(generate)}
      />
    </View>
  );
  const wrap = (content: JSX.Element) => (
    <View
      style={{ flexDirection: "row", alignItems: "stretch" }}
      onLayout={(e) => width.set(e.bounds.size.width)}
    >
      <View style={{ flex: 1, minWidth: 0 }}>{content}</View>
      <If when={p.active()}>
        {() => (
          <RawHelper
            w={w}
            expanded={false}
            split={false}
            example={example}
            open={helper()}
            toggle={() => helper.set(!helper())}
            containerWidth={width()}
            selection={() => selection}
            focus={(start, end = start) => {
              editor?.focus();
              editor?.setSelection(start, end);
            }}
          />
        )}
      </If>
      <If when={descriptions()}>
        {() => (
          <RawBodyDescriptions
            w={w}
            body={p.read}
            schema={p.schema}
            close={() => descriptions.set(false)}
          />
        )}
      </If>
    </View>
  );
  return {
    actions,
    wrap,
    descriptions,
    menu,
    bind: (control: SelectionControl) => {
      editor = control;
    },
    select: (start: number, end: number) => {
      selection = { start, end };
    },
  };
}
