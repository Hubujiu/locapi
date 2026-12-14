import { codeFormatColor } from "./code-format-colors";
import { View, cleanup, effect, type ViewRef } from "nsh";
import {
  httpBodyFamilies,
  httpBodyFamily,
} from "../../src/shared/http-body-family.js";
import { changeBodyFamily } from "./BodyFields";
import { Choice, colors, options, points, row } from "./controls";
import { RadioOption, RadioOptionGroup } from "./primitives";
import type { Workspace } from "./workspace";

export function BodySelector(p: { w: Workspace; split: boolean; compact?: boolean }) {
  const w = p.w,
    type = () => w.current()?.bodyType,
    selected = () => httpBodyFamily(type()),
    supported = () => httpBodyFamilies.includes(selected());
  const usePicker = () => p.split || !!p.compact;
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
      style={{
        ...row,
        minHeight: p.compact ? 40 : 52,
        flexShrink: 0,
        flexWrap: "wrap",
        paddingHorizontal: p.split ? 4 : 8,
        paddingVertical: p.compact ? 4 : 8,
        gap: 8,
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
              style={{ gap: 12 }}
            >
              <Each of={httpBodyFamilies}>
                {(family) => (
                  <RadioOption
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
                minWidth: 68,
                paddingHorizontal: 8,
                borderColor: colors().line,
              }}
            />
          )}
        </If>
      </View>
      <If when={type() === "json" || type() === "raw"}>
        {() => (
          <Choice
            label="Raw 格式"
            valueColor={codeFormatColor}
            value={type() === "json" ? "JSON" : "Text"}
            options={options(["JSON", "Text"])}
            bordered
            change={(v) => w.edit({ bodyType: v === "JSON" ? "json" : "raw" })}
            style={{ width: points(96), height: 32, borderColor: colors().line }}
          />
        )}
      </If>
    </View>
  );
}
