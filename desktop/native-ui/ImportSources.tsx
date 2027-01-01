import { disabledControl } from "./theme";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Image, signal, View, windowSize } from "nsh";
import { Radio, RadioGroup } from "nsh/base";
import { reduceAppMotion } from "./Motion";
import { Button, Glyph, Label, TooltipBubble, caption, colors, points, row } from "./controls";
import { RadioDot } from "./primitives";
import locapi from "./icon.png";
import swagger from "./import-icons/swagger.png";
import postman from "./import-icons/postman.png";
import apifox from "./import-icons/apifox.png";
import apipost from "./import-icons/apipost.png";
import yapi from "./import-icons/yapi.png";
import curl from "./import-icons/curl.png";
import markdown from "./import-icons/markdown.png";
import har from "./import-icons/har.png";
import insomnia from "./import-icons/insomnia.png";
import apidoc from "./import-icons/apidoc.png";
import apizza from "./import-icons/apizza.png";
import eolink from "./import-icons/eolink.png";

import type { LocalImportSource } from "../../src/shared/local-import-modes.js";

const cardGap = 16;
const settingsCardWidth = 178;
const icons: Partial<Record<string, typeof locapi>> = {
  "openapi-url": swagger,
  "postman-file": postman,
  "apifox-file": apifox,
  "apipost-file": apipost,
  "apipost-directory": apipost,
  "yapi-file": yapi,
  "curl-file": curl,
  "markdown-file": markdown,
  "har-file": har,
  "insomnia-file": insomnia,
  "apidoc-file": apidoc,
  "apizza-file": apizza,
  "eolink-file": eolink,
  restore: locapi,
};

export function ImportSources(p: {
  items: LocalImportSource[];
  mode: string;
  choose: (value: string) => void;
  busy: boolean;
  settings?: boolean;
  bindFocus?: (focus: () => void) => void;
}) {
  const smallWindow = () => windowSize().width <= 640;
  const narrow = () => !p.settings && smallWindow();
  const gridWidth = signal(0);
  const maxColumns = () => p.settings && gridWidth() >= points(840) ? 5 : 4;
  const columns = () =>
    gridWidth() ? Math.max(1, Math.min(maxColumns(), Math.floor((gridWidth() + cardGap) / 154))) : 4;
  const stacked = () => (p.settings ? columns() === 1 : smallWindow());
  const relaxed = () => (p.settings && stacked()) || narrow();
  const cardWidth = () => {
    if (stacked()) return "100%";
    return gridWidth()
      ? Math.min(
          settingsCardWidth,
          Math.floor((gridWidth() - cardGap * (columns() - 1)) / columns()),
        )
      : settingsCardWidth;
  };
  const active = () => p.items.find((v) => v.value === p.mode)!;
  const sourceIcon = (value: string) =>
    p.settings && value === "interfaces" ? swagger : icons[value];
  const refs = new Map<string, any>();
  p.bindFocus?.(() => refs.get(p.mode)?.focus());
  function select(value: string) {
    if (p.busy) return;
    p.choose(value);
    setTimeout(() => refs.get(value)?.focus(), 0);
  }
  return (
    <>
      <Label style={{ lineHeight: points(19) }}>{caption("数据来源")}</Label>
      <RadioGroup
        testID="import-source-grid"
        accessibilityLabel={caption("数据来源")}
        onLayout={(event) => gridWidth.set(event.bounds.size.width)}
        style={{
          flexDirection: stacked() ? "column" : "row",
          flexWrap: stacked() ? "nowrap" : "wrap",
          maxWidth: p.settings ? settingsCardWidth * 5 + cardGap * 4 : undefined,
          columnGap: cardGap,
          rowGap: p.settings ? (stacked() ? 8 : 20) : narrow() ? 21 : 16,
          marginTop: p.settings ? 16 : 24,
          marginBottom: p.settings ? 20 : 21,
        }}
      >
        <Each of={p.items} key={(v) => v.value}>
          {(item) => (
            <Radio
              ref={(v) => {
                if (v) refs.set(item().value, v);
                else refs.delete(item().value);
              }}
              testID={"import-source-" + item().value}
              accessibilityLabel={caption(item().title)}
              checked={p.mode === item().value}
              disabled={p.busy}
              onChange={(e) => {
                if (e.checked && !p.busy) select(item().value);
              }}
              style={{
                width: cardWidth(),
                maxWidth: "100%",
                minHeight: narrow() ? 92 : stacked() && p.settings ? 44 : 52,
                paddingHorizontal: p.settings && cardWidth() === 178 ? 16 : relaxed() ? 12 : 9,
                paddingVertical: relaxed() ? 6 : 5,
                flexDirection: narrow() ? "column" : "row",
                alignItems: narrow() ? "flex-start" : "center",
                justifyContent: "center",
                gap: narrow() ? 0 : relaxed() ? 8 : 6,
                borderWidth: 1,
                borderRadius: cornerRadius + 4,
                backgroundColor:
                  !p.settings && p.mode === item().value ? colors().tableHover : colors().surface,
                boxShadow: !p.settings && p.mode === item().value ? colors().focusGlow : undefined,
                borderColor: p.mode === item().value ? colors().blue : colors().line,
                cursor: "pointer",
                ...(p.busy ? disabledControl() : {}),
                transitionProperty: reduceAppMotion() ? "none" : "background-color, border-color",
                transitionDuration: reduceAppMotion() ? 0 : 110,
              }}
              hoverStyle={{ backgroundColor: colors().tableHover, borderColor: colors().mark }}
              activeStyle={{ backgroundColor: colors().soft }}
              focusVisibleStyle={{
                outlineWidth: 2,
                outlineOffset: 2,
                outlineColor: colors().blue,
              }}
            >
              <If
                when={sourceIcon(item().value)}
                else={
                  <Glyph
                    name={item().glyph}
                    variant="solid-tint"
                    color={colors().blue}
                    size={p.settings || relaxed() ? 22 : 19}
                  />
                }
              >
                {() => (
                  <Image
                    src={sourceIcon(item().value)!}
                    style={{
                      width: p.settings ? 20 : 22,
                      height: p.settings ? 20 : 22,
                      flexShrink: 0,
                    }}
                  />
                )}
              </If>
              <View style={{ minWidth: 0, flex: narrow() ? undefined : 1 }}>
                <Label
                  bold={!p.settings}
                  wrap={p.settings}
                  style={{
                    lineHeight: points(relaxed() ? 20 : 19),
                  }}
                >
                  {caption(item().title)}
                </Label>
                <If when={!p.settings}>
                  {() => (
                    <Label
                      size={relaxed() ? 12 : 11}
                      wrap={p.settings}
                      style={{
                        lineHeight: points(relaxed() ? 18 : 17),
                      }}
                      color={colors().muted}
                    >
                      {caption(item().hint)}
                    </Label>
                  )}
                </If>
              </View>
              <RadioDot checked={p.mode === item().value} size={16} />
            </Radio>
          )}
        </Each>
      </RadioGroup>
      <If when={!p.settings}>
        {() => (
          <>
            <View
              testID="import-destination"
              style={{
                ...row,
                minHeight: 45,
                flexWrap: "wrap",
                alignContent: "center",
                gap: 16,
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: colors().line,
              }}
            >
              <Label>{caption("导入位置")}</Label>
              <Label bold wrap>
                {caption(active().target)}
              </Label>
            </View>
            <Label
              id="manual-import-help"
              wrap
              color={colors().muted}
              style={{ marginVertical: 12, lineHeight: points(20) }}
            >
              {caption(active().help)}
            </Label>
          </>
        )}
      </If>
    </>
  );
}

export function ImportChooser(p: {
  label: string;
  filename: string;
  help?: string;
  height: number;
  directory: boolean;
  busy: boolean;
  settings?: boolean;
  pick: (uris?: string[]) => Promise<void>;
  bind?: (value: any) => void;
}) {
  let picker: any;
  return (
    <View
      testID="import-drop-zone"
      tooltip={p.directory || p.busy ? undefined : <TooltipBubble text={caption("点击选择或拖入一个文件")} />}
      onFileDrop={p.directory || p.busy ? undefined : ({ uris, links }) =>
        void p.pick(links.length ? [] : uris)}
    >
      <Button
        id="manual-import-file"
        title={caption(p.label)}
        disabled={p.busy}
        style={{
          height: p.height,
          flexDirection: "column",
          gap: 9,
          backgroundColor: colors().panel,
          borderWidth: 1,
          borderColor: colors().line,
          borderStyle: "dashed",
          borderRadius: cornerRadius,
          paddingHorizontal: 16,
        }}
        bind={(v) => {
          picker = v;
          p.bind?.(v);
        }}
        onPress={async () => {
          await p.pick();
          setTimeout(() => picker?.focus(), 0);
        }}
      >
        <View
          style={
            p.settings
              ? {
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors().soft,
                  marginBottom: 10,
                }
              : {}
          }
        >
          <Glyph
            name={p.directory ? "import-directory" : "upload-body"}
            variant="solid-tint"
            size={p.settings ? 20 : 28}
            color={p.settings ? colors().secondary : colors().blue}
          />
        </View>
        <View
          style={{
            flexDirection: p.settings ? "column" : "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: p.settings ? 9 : 4,
          }}
        >
          <Label bold={!p.settings}>{caption(p.label)}</Label>
          <If when={p.filename || p.directory || !p.help}>
            {() => (
              <Label id="manual-import-filename" wrap size={12} color={colors().muted}>
                {p.filename || caption(p.directory ? "未选择目录" : "未选择文件")}
              </Label>
            )}
          </If>
          <If when={!!p.help}>
            {() => (
              <Label wrap size={12} color={colors().muted} style={{ textAlign: "center" }}>
                {caption(p.help!)}
              </Label>
            )}
          </If>
        </View>
      </Button>
    </View>
  );
}
