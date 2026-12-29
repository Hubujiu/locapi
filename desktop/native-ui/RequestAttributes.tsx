import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, signal, windowSize } from "nsh";
import { DatePicker } from "nsh/base";
import {
  attributeOptions,
  validateAttributeValues,
} from "../../src/shared/attribute-model.js";
import {
  Check, Button, Choice, DropdownPopover, Field, Glyph, Label, caption, colors,
  dropdownGap, dropdownSurface, row,
} from "./controls";
import { calendarItem } from "./DateTimeRangePicker";
import type { RecordData, Workspace } from "./workspace";

type AttributeChoice = { label: string; value: string };

function AttributeMultiSelect(p: {
  id: string;
  label: string;
  placeholder?: string;
  options: AttributeChoice[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const open = signal(false);
  const query = signal("");
  const width = signal(225);
  let input: any;
  const chosen = () => p.options.filter(({ value }) => p.selected.includes(value));
  const matches = () => p.options.filter(({ label, value }) =>
    (label + " " + value).toLocaleLowerCase().includes(query().trim().toLocaleLowerCase()),
  );
  function close() {
    open.set(false);
    query.set("");
  }
  function toggle(value: string) {
    const set = new Set(p.selected);
    if (!set.delete(value)) set.add(value);
    p.onChange(p.options.filter((entry) => set.has(entry.value)).map((entry) => entry.value));
    query.set("");
  }
  return (
    <View
      onLayout={(e) => width.set(e.bounds.size.width)}
      style={{
        ...row, gap: 4, flexWrap: "wrap", minHeight: 32, paddingLeft: 5,
        paddingRight: 28, borderWidth: 1, borderRadius: cornerRadius,
        borderColor: open() ? colors().blue : colors().edge, backgroundColor: colors().bg,
      }}
    >
      <Each of={chosen()} key={(entry) => entry.value}>
        {(entry) => (
          <Button
            title={caption("移除选项") + " " + entry().label}
            label={entry().label}
            selected size={12} labelStyle={{ minWidth: 0, flexShrink: 1 }}
            style={{ height: 23, paddingHorizontal: 5, maxWidth: "100%" }}
            onPress={() => toggle(entry().value)}
          >
            <Glyph name="close" color={colors().blue} size={11} />
          </Button>
        )}
      </Each>
      <Field
        id={p.id}
        label={p.label}
        bind={(ref) => (input = ref)}
        value={query()}
        placeholder={chosen().length ? "" : p.placeholder || caption("请选择")}
        focus={() => open.set(true)}
        press={() => open.set(true)}
        change={(value) => { query.set(value); open.set(true); }}
        submit={() => {
          const candidate = matches().find((entry) => !p.selected.includes(entry.value));
          if (candidate) toggle(candidate.value);
          else close();
        }}
        cancel={close}
        style={{
          height: 30, flexBasis: 24, minWidth: 0, flexGrow: 1,
          paddingHorizontal: 5, borderWidth: 0, backgroundColor: "transparent",
        }}
      />
      <Button
        id={p.id + "-toggle"}
        title={p.label}
        icon={open() ? "chevron-up" : "chevron-down"}
        expanded={open()} hasPopup size={12} color={colors().muted}
        style={{ position: "absolute", right: 1, width: 24, height: 27, paddingHorizontal: 0 }}
        onPress={() => {
          if (open()) close();
          else { input?.focus(); open.set(true); }
        }}
      />
      <DropdownPopover
        open={open()} align="start" exitMotion={false}
        onOpenChange={(event) => { if (!event.open) close(); }}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1 }}
        popupStyle={{ width: Math.min(width(), windowSize().width - 24), padding: 4 }}
        trigger={<View accessibilityElementsHidden style={{ height: 1, pointerEvents: "none" }} />}
      >
        <Scroll style={{ maxHeight: 210 }}>
          <Each of={matches()} key={(entry) => entry.value}>
            {(entry) => (
              <Button
                id={p.id + "-option-" + entry().value}
                label={entry().label}
                title={entry().label}
                selected={p.selected.includes(entry().value)}
                pressed={p.selected.includes(entry().value)}
                icon={p.selected.includes(entry().value) ? "check" : undefined}
                onPress={() => toggle(entry().value)}
                style={{ justifyContent: "flex-start" }}
              />
            )}
          </Each>
          <If when={!matches().length}>
            {() => <Label color={colors().muted} style={{ padding: 8 }}>{caption("暂无数据")}</Label>}
          </If>
        </Scroll>
      </DropdownPopover>
    </View>
  );
}

export function RequestAttributes(p: { w: Workspace }) {
  const w = p.w,
    r = () => w.current()!,
    fields = (): RecordData[] =>
      (w.project()?.settings?.attributes || []).filter(
        (f: RecordData) => f.enabled !== false,
      );
  const invalid = (key: string) => w.designInputs()[r().id]?.[key];
  function parse(key: string, text: string, edit: () => void) {
    try {
      edit();
      w.pendingDesign(r().id, key);
    } catch (e) {
      w.pendingDesign(r().id, key, { text, error: (e as Error).message });
    }
  }
  function issue(key: string) {
    return (
      <If when={!!invalid(key)}>
        {() => (
          <View style={{ ...row, gap: 6 }}>
            <Label wrap color={colors().red} style={{ flex: 1 }}>
              {invalid(key)?.error}
            </Label>
            <Button
              label={caption("撤回输入")}
              onPress={() => w.pendingDesign(r().id, key)}
            />
          </View>
        )}
      </If>
    );
  }
  function setAttribute(f: RecordData, value: any) {
    validateAttributeValues({ [f.key]: value }, [f]);
    const attributes = { ...r().attributes };
    if (value === undefined) delete attributes[f.key];
    else attributes[f.key] = value;
    w.edit({ attributes });
  }
  return (
    <If when={fields().length > 0}>
      {() => (
        <View
          testID="design-request-attributes"
          style={{
            ...row,
            flexWrap: "wrap",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <Each of={fields()} key={(f) => f.key}>
            {(f) => {
              const key = () => "attribute." + f().key,
                val = () => r().attributes?.[f().key];
              const change = (v: any) => w.act(() => setAttribute(f(), v)),
                opts = (): { value: string; label: string }[] =>
                  attributeOptions(f());
              return (
                <View
                  style={{ width: 225, maxWidth: "100%", minWidth: 0, gap: 5 }}
                >
                  <Label wrap size={13} color={colors().muted}>
                    {f().label}
                  </Label>
                  <If when={f().type === "boolean"}>
                    {() => (
                      <Check
                        layout="cell"
                        label={f().label}
                        checked={val() === true}
                        onChange={() => change(val() !== true)}
                      />
                    )}
                  </If>
                  <If when={f().type === "select"}>
                    {() => (
                      <Choice
                        id={"design-attribute-" + f().key}
                        label={f().label}
                        value={val() ?? ""}
                        displayValue={val() == null ? f().description || "" : undefined}
                        color={val() == null ? colors().muted : undefined}
                        style={{
                          height: 32,
                          borderWidth: 1,
                          borderColor: colors().edge,
                          backgroundColor: colors().bg,
                        }}
                        options={[
                          { value: "", label: caption("未选择") },
                          ...opts(),
                        ]}
                        change={(v) => change(v || undefined)}
                      />
                    )}
                  </If>
                  <If when={f().type === "multiselect"}>
                    {() => (
                      <AttributeMultiSelect
                        id={"design-attribute-" + f().key}
                        label={f().label}
                        placeholder={f().description}
                        options={opts()}
                        selected={Array.isArray(val()) ? val() : []}
                        onChange={change}
                      />
                    )}
                  </If>
                  <If when={f().type === "date"}>
                    {() => (
                      <DatePicker
                        testID={"design-attribute-" + f().key}
                        accessibilityLabel={f().label}
                        value={val() || null}
                        cleanable
                        firstDayOfWeek={1}
                        align="start"
                        offset={dropdownGap}
                        margin={8}
                        popupStyle={{
                          ...dropdownSurface(),
                          width: Math.min(270, windowSize().width - 16),
                          padding: 8,
                        }}
                        previousAccessibilityLabel={caption("上个月")}
                        nextAccessibilityLabel={caption("下个月")}
                        headerStyle={{ height: 32, borderBottomWidth: 1, borderColor: colors().line }}
                        itemClass="group focus-visible:ring-2 rounded-md"
                        itemStyle={{
                          height: 30,
                          minWidth: 30,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        renderItem={(item) => calendarItem(item, () => val() || null)}
                        clearButtonAccessibilityLabel={caption("清除日期")}
                        clearButtonStyle={{
                          position: "absolute",
                          top: 4,
                          right: 3,
                          width: 24,
                          height: 24,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: cornerRadius,
                          cursor: "pointer",
                        }}
                        clearButton={<Glyph name="close" size={12} color={colors().muted} />}
                        onChange={(e) => change(e.value || undefined)}
                        trigger={
                          <View
                            style={{
                              ...row,
                              height: 32,
                              paddingLeft: 8,
                              paddingRight: val() ? 30 : 8,
                              gap: 4,
                              backgroundColor: colors().bg,
                              borderRadius: cornerRadius,
                              borderWidth: 1,
                              borderColor: colors().edge,
                            }}
                          >
                            <Label
                              style={{ flex: 1, minWidth: 0 }}
                              color={val() ? colors().text : colors().muted}
                            >
                              {val() || f().description || caption("选择日期")}
                            </Label>
                            <If when={!val()}>
                              {() => <Glyph name="date-time" size={14} color={colors().muted} />}
                            </If>
                          </View>
                        }
                      />
                    )}
                  </If>
                  <If
                    when={["string", "number", "url", "email"].includes(
                      f().type,
                    )}
                  >
                    {() => (
                      <Field
                        id={"design-attribute-" + f().key}
                        label={f().label}
                        value={invalid(key())?.text ?? String(val() ?? "")}
                        placeholder={f().description || ""}
                        change={(v) =>
                          parse(key(), v, () =>
                            setAttribute(
                              f(),
                              v === ""
                                ? undefined
                                : f().type === "number"
                                  ? Number(v)
                                  : v,
                            ),
                          )
                        }
                      />
                    )}
                  </If>
                  {issue(key())}
                </View>
              );
            }}
          </Each>
        </View>
      )}
    </If>
  );
}
