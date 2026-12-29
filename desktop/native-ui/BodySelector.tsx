import { codeFormatColor } from "./code-format-colors";
import { View, cleanup, effect, signal, type ViewRef } from "nsh";
import {
  httpBodyFamilies,
  httpBodyFamily,
  rawBodyFormat,
  rawBodyFormats,
  rawFormatPatch,
} from "../../src/shared/http-body-family.js";
import { changeBodyFamily } from "./BodyFields";
import { Choice, colors, options, points, row } from "./controls";
import { RadioOption, RadioOptionGroup } from "./primitives";
import type { Workspace } from "./workspace";

// Keep the same six column starts across native and fallback font metrics.
const bodyOptionWidth: Record<string, number> = {
  none: 61, "form-data": 90, urlencoded: 98, binary: 66, msgpack: 83, raw: 45,
};

export function BodySelector(p: { w: Workspace; split: boolean; compact?: boolean }) {
  const w = p.w,
    type = () => w.current()?.bodyType,
    selected = () => httpBodyFamily(type()),
    supported = () => httpBodyFamilies.includes(selected());
  const usePicker = () => p.split || !!p.compact;
  const width = signal(0);
  const withFormat = () => type() === "json" || type() === "raw";
  const format = () => rawBodyFormat(w.current() || {});
  const formatWidth = () => points(format() === "javascript" ? 128 : 96);
  const tightPair = () =>
    usePicker() && withFormat() && width() > 0 &&
    width() < Math.max(76, points(76)) + formatWidth() + 24;
  let picker: ViewRef | undefined,
    focused = false,
    previousLayout = usePicker(),
    mounted = true;
  cleanup(() => {
    mounted = false;
  });
  function focusSelected() {
    if (usePicker()) {
      picker?.focus();
      picker?.reveal({
        horizontal: "nearest",
        vertical: "nearest",
        animated: false,
      });
    }
  }
  effect(() => {
    const next = usePicker();
    if (next !== previousLayout && focused)
      setTimeout(() => {
        if (mounted && usePicker() === next) focusSelected();
      }, 0);
    previousLayout = next;
  });
  async function select(value: string, focus = false) {
    const owner = w.selected(),
      project = w.project()?.id;
    try {
      if (selected() !== value)
        await changeBodyFamily(w, value === "raw" ? "json" : value);
    } finally {
      if (
        focus &&
        mounted &&
        w.selected() === owner &&
        w.project()?.id === project
      )
        focusSelected();
    }
  }
  return (
    <View
      onLayout={(event) => width.set(event.bounds.size.width)}
      style={{
        ...row,
        minHeight: p.compact ? 40 : 52,
        flexShrink: 0,
        flexWrap: tightPair() ? "nowrap" : "wrap",
        paddingHorizontal: tightPair() ? 0 : p.split ? 4 : 8,
        paddingTop: p.compact ? 4 : usePicker() ? 8 : 12,
        paddingBottom: p.compact ? 4 : usePicker() ? 8 : 4,
        gap: tightPair() ? 4 : usePicker() ? 8 : 16,
      }}
    >
      <View
        onFocusIn={() => {
          focused = true;
        }}
        onFocusOut={() => {
          focused = false;
        }}
        style={{ ...row, flexWrap: "wrap", flexShrink: 1, minWidth: 0 }}
      >
        <If
          when={usePicker()}
          else={
            <RadioOptionGroup
              label="正文格式"
              axis="horizontal"
              style={{ gap: 6 }}
            >
              <Each of={httpBodyFamilies}>
                {(family) => (
                  <RadioOption
                    id={"body-family-" + family()}
                    style={{ minWidth: points(bodyOptionWidth[family()]), paddingHorizontal: 0, gap: 4 }}
                    label={family()}
                    checked={selected() === family()}
                    onSelect={() => w.act(() => select(family(), true))}
                  />
                )}
              </Each>
            </RadioOptionGroup>
          }
        >
          {() => (
            <Choice
              id={p.split ? "split-body-family" : "compact-body-family"}
              label="请求正文类型"
              value={supported() ? selected() : ""}
              options={[
                ...(!supported()
                  ? [{ value: "", label: "当前格式不受支持" }]
                  : []),
                ...options(httpBodyFamilies),
              ]}
              disabled={!supported()}
              bordered
              bind={(v) => {
                picker = v;
              }}
              change={(v) => w.act(() => select(v))}
              style={{
                height: 30,
                minWidth: tightPair() ? 56 : 68,
                gap: tightPair() ? 3 : 8,
                paddingHorizontal: tightPair() ? 5 : 8,
                borderColor: colors().line,
              }}
            />
          )}
        </If>
      </View>
      <If when={withFormat()}>
        {() => (
          <Choice
            label="Raw 格式"
            valueColor={codeFormatColor}
            id="raw-body-format"
            value={format()}
            valueTooltip={tightPair() ? rawBodyFormats.find((item) => item.value === format())?.label : undefined}
            options={[...rawBodyFormats]}
            bordered
            change={(v) => {
              const request = w.current();
              if (request && rawBodyFormat(request) !== v)
                w.edit(rawFormatPatch(request, v));
            }}
            style={{
              width: tightPair() ? undefined : formatWidth(),
              flex: tightPair() ? 1 : undefined,
              minWidth: 0,
              gap: tightPair() ? 3 : 8,
              paddingHorizontal: tightPair() ? 5 : 8,
              height: 32,
              borderColor: colors().line,
            }}
          />
        )}
      </If>
    </View>
  );
}
