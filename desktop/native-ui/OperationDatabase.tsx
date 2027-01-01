import { View, signal, computed } from "nsh";
import {
  Button,
  Label,
  Toggle,
  Glyph,
  DropdownMenu,
  DropdownItem,
  colors,
  row,
} from "./controls";
import { CodeField } from "./CodeEditor";
import { FormDynamicPopover } from "./FormDynamicPopover";
import { OperationVariables } from "./OperationVariables";
import {
  DatabaseManagerDialog,
  DatabaseEmptyMenu,
  type DatabaseContext,
} from "./database/DatabaseManager";
import { ShareWindow } from "./ShareWindow";
import type { Workspace, RecordData } from "./workspace";

export function DatabaseFields(
  p: DatabaseContext & {
    index: number;
    item: RecordData;
    patch: (values: RecordData) => void;
    manage: boolean;
    rebind: () => void;
    setManage: (on: boolean) => void;
  },
) {
  const item = () => p.item,
    selected = () => p.connections.find((v) => v.id === item().connectionId),
    open = signal(false),
    expanded = signal(false),
    sql = signal("");
  const output = () =>
    item().outputs ??
    (item().name
      ? [{ name: item().name, path: item().path, scope: "runtime" }]
      : []);
  const entry = computed(() => ({ key: "SQL", value: item().sql || "" }));
  let range: { start: number; end: number } | undefined;
  const tools = { width: 23, height: 23, paddingHorizontal: 0 };
  function insert(initial: RecordData, next: RecordData) {
    if (!p.owns() || initial.value !== item().sql || !next.dynamic) return;
    const bindings = { ...item().bindings };
    let i = 1;
    while (bindings[i] || initial.value.includes("[[动态值" + i + "]]")) i++;
    bindings[i] = next.dynamic;
    const { start, end } = range ?? {
      start: initial.value.length,
      end: initial.value.length,
    };
    const token = "[[动态值" + i + "]]";
    p.patch({
      sql: initial.value.slice(0, start) + token + initial.value.slice(end),
      bindings,
    });
    range = { start: start + token.length, end: start + token.length };
  }
  function edit(value: string) {
    const bindings = Object.fromEntries(
      Object.entries(item().bindings || {}).filter(([id]) =>
        value.includes("[[动态值" + id + "]]"),
      ),
    );
    p.patch({ sql: value, ...(item().bindings ? { bindings } : {}) });
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={{ ...row, gap: 12 }}>
        <Label>请选择数据库</Label>
        <DropdownMenu
          open={open()}
          onOpenChange={(e) => open.set(e.open)}
          align="start"
          popupStyle={{ width: 120 }}
          trigger={
            <Button
              id={"db-select-" + p.index}
              title="选择数据库"
              hasPopup
              expanded={open()}
              style={{
                ...row,
                width: 120,
                height: 32,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: open() ? colors().blue : colors().line,
                justifyContent: "space-between",
              }}
            >
              <Label style={{ flex: 1 }}>
                {selected()?.name || (item().connectionId ? "连接已失效" : "")}
              </Label>
              <Glyph name="chevron-down" size={12} />
            </Button>
          }
        >
          <If when={!p.connections.length}>{() => <DatabaseEmptyMenu />}</If>
          <Each of={p.connections} key={(v) => v.id}>
            {(v) => (
              <DropdownItem
                accessibilityLabel={v().name}
                onSelect={() => {
                  open.set(false);
                  p.patch({ connectionId: v().id, engine: v().type });
                }}
                style={{
                  height: 32,
                  paddingHorizontal: 8,
                  justifyContent: "center",
                }}
              >
                <Label>{v().name}</Label>
              </DropdownItem>
            )}
          </Each>
          <If when={!!item().connectionId}>
            {() => (
              <DropdownItem
                accessibilityLabel="编辑 / 重新绑定"
                onSelect={() => {
                  open.set(false);
                  p.rebind();
                }}
                style={{ ...row, height: 32, paddingHorizontal: 7 }}
              >
                <Label size={12}>编辑 / 重新绑定</Label>
              </DropdownItem>
            )}
          </If>
          <DropdownItem
            testID="db-manage"
            accessibilityLabel="数据库管理"
            onSelect={() => {
              open.set(false);
              p.setManage(true);
            }}
            style={{ ...row, gap: 5, height: 32, paddingHorizontal: 7 }}
          >
            <Label>≡</Label>
            <Label>数据库管理</Label>
          </DropdownItem>
        </DropdownMenu>
        <View style={{ flex: 1 }} />
        <FormDynamicPopover
          w={p.w}
          index={p.index}
          id={"db-dynamic-" + p.index}
          triggerLabel="动态值"
          insert={false}
          applyLabel="插入"
          entry={entry()}
          range={() => range}
          openChange={() => {}}
          apply={insert}
        />
      </View>
      <View>
        <CodeField
          id={"db-sql-" + p.index}
          label="只读查询"
          language="sql"
          lineNumbers
          value={item().sql || ""}
          selection={(start, end) => (range = { start, end })}
          change={edit}
          style={{ height: 200, borderRadius: 0, borderColor: colors().line }}
        />
        <Button
          title="展开 SQL 编辑器"
          icon="editor-expand"
          style={{ ...tools, position: "absolute", right: 8, top: 2 }}
          onPress={() => {
            sql.set(item().sql || "");
            expanded.set(true);
          }}
        />
      </View>
      <View style={{ ...row, gap: 6 }}>
        <Label>控制台打印结果</Label>
        <Button
          icon="info"
          title="打印说明"
          tooltip="开启后将查询结果写入控制台和执行日志，请留意敏感字段"
          style={tools}
        />
        <Toggle
          compact
          id={"db-print-" + p.index}
          label="控制台打印结果"
          checked={!!item().printResult}
          change={(printResult) => p.patch({ printResult })}
        />
      </View>
      <Label>提取结果到变量</Label>
      <OperationVariables
        database
        index={p.index}
        values={output()}
        change={(outputs) =>
          p.patch({
            outputs,
            name: outputs[0]?.name || "",
            path: outputs[0]?.path || "",
          })
        }
        pathLabel="JSONPath表达式"
      />
      <If when={p.manage}>
        {() => (
          <DatabaseManagerDialog
            w={p.w}
            owns={p.owns}
            connections={p.connections}
            refresh={p.refresh}
            close={() => p.setManage(false)}
          />
        )}
      </If>
      <If when={expanded()}>
        {() => (
          <ShareWindow
            title="SQL 编辑器"
            width={900}
            height={560}
            action="确定"
            close={() => expanded.set(false)}
            submit={(dismiss) => {
              edit(sql());
              dismiss();
            }}
          >
            <CodeField
              label="SQL 编辑器"
              lineNumbers
              value={sql()}
              language="sql"
              change={sql.set}
              style={{ height: 390 }}
            />
          </ShareWindow>
        )}
      </If>
    </View>
  );
}
