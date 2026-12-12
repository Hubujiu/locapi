import { Scroll, View, signal } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { directoryParameterTypes } from "../../src/shared/global-parameters.js";
import { FormCell } from "./FormCell";
import {
  Button,
  Check,
  Field,
  Label,
  MenuChoice,
  caption,
  colors,
  options,
  points,
  row,
} from "./controls";
import type { RecordData } from "./workspace";

const blank = { key: "", value: "", enabled: true };
const maxRows = 100;
const directoryColumns = [
  { key: "key", label: "参数名", width: 0.3 },
  { key: "type", label: "类型", width: 0.11 },
  { key: "value", label: "参数值", width: 0.3 },
  { key: "description", label: "说明", width: 0.29 },
];

export function ScopedParameterGrid(p: {
  heading: string;
  rows: RecordData[];
  change: (rows: RecordData[]) => void;
  disabled?: boolean;
}) {
  const areaWidth = signal(0);
  const gridWidth = () => Math.max(660, areaWidth() - 2);
  const cellWidth = (fraction: number) =>
    Math.round((gridWidth() - 76) * fraction);
  const lineHeight = () => Math.max(54, points(26) + 12);
  const headerHeight = () => Math.max(34, points(22) + 12);
  const indexes = () =>
    Array.from({ length: Math.min(maxRows, p.rows.length + 1) }, (_, i) => i);
  const all = () =>
    p.rows.length > 0 && p.rows.every((entry) => entry.enabled !== false);
  const id = (field: string, index: number) =>
    `directory-param-${field}-${index}`;
  const fieldLabel = (label: string, index: number) =>
    `${p.heading} ${caption(label)} ${index + 1}`;
  const fieldStyle = {
    width: "100%",
    height: "100%",
    borderWidth: 0,
    backgroundColor: "transparent",
  };

  function update(index: number, patch: RecordData) {
    const next = p.rows.slice();
    next[index] = {
      ...(next[index] || blank),
      ...patch,
    };
    p.change(next);
  }

  return (
    <View style={{ gap: 6, minWidth: 0 }}>
      <View
        testID="directory-parameter-grid"
        onLayout={(event) => areaWidth.set(event.bounds.size.width)}
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
          minWidth: 0,
        }}
      >
        <Scroll
          horizontal
          style={{ height: headerHeight() + indexes().length * lineHeight() }}
        >
          <View
            role="table"
            accessibilityLabel={caption("目录公共参数")}
            style={{ width: gridWidth() }}
          >
            <View
              role="row"
              style={{
                ...row,
                height: headerHeight(),
                backgroundImage: colors().headerFill,
                borderBottomWidth: 1,
                borderColor: colors().line,
              }}
            >
              <View style={{ width: 38, alignItems: "center" }}>
                <Check
                  id="directory-parameter-check-all"
                  label={caption("启用全部参数")}
                  checked={all()}
                  indeterminate={
                    !all() && p.rows.some((entry) => entry.enabled !== false)
                  }
                  disabled={p.disabled || !p.rows.length}
                  hoverable
                  onChange={(enabled) =>
                    p.change(p.rows.map((entry) => ({ ...entry, enabled })))
                  }
                />
              </View>
              <Each of={directoryColumns} key={(col) => col.key}>
                {(col) => (
                  <FormCell width={cellWidth(col().width)} heading>
                    <Label size={12} bold color={colors().secondary}>
                      {caption(col().label)}
                    </Label>
                  </FormCell>
                )}
              </Each>
            </View>
            <Each of={indexes()} key={(index) => index}>
              {(index) => {
                const draft = () => index() === p.rows.length;
                const record = () => p.rows[index()] || blank;
                return (
                  <View
                    role="row"
                    style={{
                      ...row,
                      height: lineHeight(),
                      borderBottomWidth:
                        index() + 1 === indexes().length ? 0 : 1,
                      borderColor: colors().line,
                    }}
                  >
                    <View style={{ width: 38, alignItems: "center" }}>
                      <Check
                        id={id("enable", index())}
                        label={caption("启用参数") + " " + (index() + 1)}
                        checked={record().enabled !== false}
                        disabled={p.disabled}
                        hoverable
                        onChange={(enabled) => update(index(), { enabled })}
                      />
                    </View>
                    <FormCell
                      width={cellWidth(directoryColumns[0].width)}
                      editing
                    >
                      <Field
                        cell
                        id={id("key", index())}
                        label={fieldLabel("参数名", index())}
                        value={record().key}
                        disabled={p.disabled}
                        maxLength={200}
                        change={(key) => update(index(), { key })}
                        style={fieldStyle}
                      />
                    </FormCell>

                    <FormCell
                      width={cellWidth(directoryColumns[1].width)}
                      compact
                    >
                      <MenuChoice
                        id={id("type", index())}
                        label={fieldLabel("参数类型", index())}
                        value={record().schema?.type || "string"}
                        options={options(directoryParameterTypes)}
                        disabled={p.disabled}
                        change={(type) =>
                          update(index(), {
                            schema: type === "string" ? undefined : { type },
                          })
                        }
                        style={{ flex: 1, height: 34 }}
                      />
                    </FormCell>

                    <FormCell
                      width={cellWidth(directoryColumns[2].width)}
                      editing
                    >
                      <Field
                        cell
                        id={id("value", index())}
                        label={fieldLabel("参数值", index())}
                        value={record().value}
                        disabled={p.disabled}
                        change={(value) => update(index(), { value })}
                        style={fieldStyle}
                      />
                    </FormCell>
                    <FormCell
                      width={cellWidth(directoryColumns[3].width)}
                      editing
                    >
                      <Field
                        cell
                        id={id("description", index())}
                        label={fieldLabel("参数说明", index())}
                        value={record().description || ""}
                        disabled={p.disabled}
                        maxLength={2000}
                        change={(description) =>
                          update(index(), { description })
                        }
                        style={fieldStyle}
                      />
                    </FormCell>
                    <If when={!draft()}>
                      {() => (
                        <Button
                          title={caption("移除参数") + " " + (index() + 1)}
                          icon="close"
                          disabled={p.disabled}
                          style={{ width: 36 }}
                          onPress={() =>
                            p.change(p.rows.filter((_, i) => i !== index()))
                          }
                        />
                      )}
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </View>
    </View>
  );
}
