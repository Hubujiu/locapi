import { tableColumn } from "./theme";
import { View, signal } from "nsh";
import {
  Button,
  Choice,
  Field,
  Label,
  DragHandle,
  colors,
  row,
} from "./controls";
import { createRowDragMotion, rowPanActivation } from "./row-drag";
import { scopes } from "./requests/RequestChecks";
import type { RecordData } from "./workspace";

const types = [
  { value: "runtime", label: "临时变量" },
  { value: "global", label: "全局变量" },
  { value: "environment", label: "环境变量" },
];
export function OperationVariables(p: {
  index: number;
  database?: boolean;
  pathLabel: string;
  noPath?: boolean;
  values: RecordData[];
  change: (v: RecordData[]) => void;
  tools?: () => void;
}) {
  const rows = () => p.values,
    count = () => rows().length;
  const prefix = () => (p.database ? "db-result-" : "extract-");
  const suffix = (i: number) => p.index + (i ? "-" + i : "");
  function edit(i: number, patch: RecordData) {
    const next = rows().slice();
    next[i] = { name: "", path: "", ...next[i], ...patch };
    if (
      !next[i].name &&
      !next[i].path &&
      !next[i].scope &&
      i === next.length - 1
    )
      next.pop();
    p.change(next);
  }
  function move(i: number, to: number) {
    if (i === to || i >= count() || to < 0 || to >= count()) return;
    const copy = rows().slice();
    copy.splice(to, 0, ...copy.splice(i, 1));
    p.change(copy);
  }
  const grid = () => ({
    display: "grid" as const,
    gridTemplateColumns: p.database
      ? "24px 1fr 25% 1fr 24px"
      : "20px 1fr 25% 2.5fr 32px",
    alignItems: "center" as const,
    height: 36,
  });
  const cell = {
    height: 35,
    minWidth: 0,
    borderRadius: 0,
  };
  const tool = { height: 24, width: 24, paddingHorizontal: 0 };
  return (
    <View
      style={{ borderWidth: 1, borderRadius: 4, borderColor: colors().line }}
    >
      <View style={grid()}>
        <View />
        <Label style={{ paddingLeft: tableColumn.paddingHorizontal }} color={colors().muted}>
          变量名
        </Label>
        <Label color={colors().muted} style={{ paddingLeft: tableColumn.paddingHorizontal }}>
          变量类型
        </Label>
        <View style={{ ...row, paddingLeft: tableColumn.paddingHorizontal }}>
          <Label color={colors().muted}>{p.pathLabel}</Label>
          <If when={!p.noPath}>
            {() => (
              <Button
                icon="info"
                title="路径说明"
                tooltip={p.database || p.pathLabel === "JSONPath表达式"
                  ? "使用 JSONPath 选择值，例如 $.rows[0].value" : p.pathLabel}
                style={tool}
              />
            )}
          </If>
        </View>
        <If when={!!p.tools}>
          {() => (
            <Button
              id={"extract-tool-" + p.index}
              icon="generate-code"
              title="JSONPath提取工具"
              style={tool}
              onPress={p.tools}
            />
          )}
        </If>
      </View>
      <Each
        of={Array.from({ length: count() + 1 }, (_, i) => i)}
        key={(i) => i}
      >
        {(i) => {
          const hover = signal(false),
            focus = signal(""),
            moving = signal(false),
            motion = createRowDragMotion(),
            v = () => rows()[i()] || {},
            active = () => hover() || moving() || !!focus();
          const style = (key: string) => ({
            ...cell,
            borderWidth: 1,
            borderColor: focus() === key ? colors().blue : "transparent",
            backgroundColor: "transparent",
          });
          return (
            <View
              testID={prefix() + "row-" + suffix(i())}
              onMouseEnter={() => hover.set(true)}
              onMouseLeave={() => hover.set(false)}
              style={{
                ...grid(),
                borderTopWidth: 1,
                borderColor: colors().line,
                backgroundColor: active() ? colors().panel : colors().bg,
                zIndex: moving() ? 2 : 0,
                transform: [{ translateY: motion.pan.y }],
              }}
            >
              <View
                role="button"
                focusable
                testID={prefix() + "drag-" + suffix(i())}
                accessibilityLabel={"拖动变量 " + (i() + 1)}
                pan={motion.pan}
                panActivation={rowPanActivation}
                onPanStart={() => moving.set(true)}
                onPanEnd={(e) => {
                  moving.set(false);
                  motion.reset(false);
                  if (!e.cancelled)
                    move(
                      i(),
                      Math.min(
                        count() - 1,
                        Math.max(0, i() + Math.round(e.translation.y / 36)),
                      ),
                    );
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowDown")
                    move(i(), i() + (e.key === "ArrowUp" ? -1 : 1));
                }}
                style={{
                  height: 35,
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "grab",
                  opacity: active() ? 1 : 0,
                }}
              >
                <DragHandle />
              </View>
              <Field
                cell
                id={prefix() + "name-" + suffix(i())}
                label="变量名"
                value={v().name || ""}
                focus={() => focus.set("name")}
                blur={() => focus.set("")}
                change={(name) => edit(i(), { name })}
                style={style("name")}
              />
              <Choice
                id={prefix() + "scope-" + suffix(i())}
                label="变量类型"
                options={
                  !p.database ? scopes : v().scope === "local"
                    ? [...types, { value: "local", label: "本请求" }]
                    : types
                }
                displayValue={!v().scope ? "请选择变量类型" : undefined}
                value={v().scope || ""}
                change={(scope) => edit(i(), { scope })}
                style={{ height: 35, minWidth: 0, borderRadius: 0 }}
              />
              <Field
                cell
                id={prefix() + "path-" + suffix(i())}
                label="提取路径"
                disabled={p.noPath}
                value={p.noPath ? "" : v().path || ""}
                focus={() => focus.set("path")}
                blur={() => focus.set("")}
                change={(path) => edit(i(), { path })}
                style={style("path")}
              />
              <Button
                title="删除变量"
                icon="delete"
                style={{ ...tool, opacity: p.database && !active() ? 0 : 1 }}
                onPress={() => {
                  if (i() < count())
                    p.change(rows().filter((_, j) => i() !== j));
                }}
              />
            </View>
          );
        }}
      </Each>
    </View>
  );
}
