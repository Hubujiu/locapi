import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View } from "nsh";
import { DatePicker } from "nsh/base";
import {
  attributeOptions,
  validateAttributeValues,
} from "../../src/shared/attribute-model.js";
import { Check, Button, Choice, Field, Label, caption, colors, row } from "./controls";
import type { RecordData, Workspace } from "./workspace";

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
                        displayValue={val() == null ? "" : undefined}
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
                      <View style={{ ...row, flexWrap: "wrap", gap: 8 }}>
                        <Each of={opts()} key={(v) => v.value}>
                          {(v) => (
                            <View style={row}>
                              <Check
                                layout="cell"
                                label={v().label}
                                checked={(val() || []).includes(v().value)}
                                onChange={() => {
                                  const selected = new Set(val() || []);
                                  if (selected.has(v().value))
                                    selected.delete(v().value);
                                  else selected.add(v().value);
                                  change(
                                    opts()
                                      .filter((o: { value: string }) =>
                                        selected.has(o.value),
                                      )
                                      .map((o: { value: string }) => o.value),
                                  );
                                }}
                              />
                              <Label>{v().label}</Label>
                            </View>
                          )}
                        </Each>
                      </View>
                    )}
                  </If>
                  <If when={f().type === "date"}>
                    {() => (
                      <DatePicker
                        testID={"design-attribute-" + f().key}
                        accessibilityLabel={f().label}
                        value={val() || null}
                        cleanable
                        onChange={(e) => change(e.value || undefined)}
                        trigger={
                          <View
                            style={{
                              height: 32,
                              paddingHorizontal: 8,
                              justifyContent: "center",
                              borderRadius: cornerRadius,
                              borderWidth: 1,
                              borderColor: colors().edge,
                            }}
                          >
                            <Label>{val() || caption("选择日期")}</Label>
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
