import { View, cleanup, signal } from "nsh";
import { projectWaitType } from "../../src/shared/project-operations.js";
import { checkEnabledDatabaseOperation } from "../../src/shared/database-operation-model.js";
import { CodeField } from "./CodeEditor";
import { Button, Choice, Field, Label, colors, row } from "./controls";
import {
  RequestChecks,
  newRequestCheck,
  type CheckGroup,
} from "./RequestChecks";
import { DatabaseOperationDialog } from "./RequestDatabaseOperation";
import { Toggle } from "./SettingRow";
import type { Phase } from "./RequestScript";
import type { RecordData, Workspace } from "./workspace";

const choices = [
  { value: "script", label: "自定义脚本" },
  { value: "database", label: "数据库" },
  { value: "wait", label: "等待" },
];
const afterChoices = [
  { value: "assertions", label: "断言" },
  { value: "extract", label: "提取变量" },
];

export function ProjectOperations(p: {
  w: Workspace;
  phase: Phase;
  settings: () => RecordData;
  change: (patch: RecordData) => void;
}) {
  const stage = p.phase;
  const scriptKey = stage === "before" ? "beforeScript" : "afterScript";
  const enabledKey = stage === "before" ? "beforeEnabled" : "afterEnabled";
  const otherEnabledKey = stage === "before" ? "afterEnabled" : "beforeEnabled";
  const data = () => p.settings().globalOperations || {};
  const scripts = () => p.settings().globalScripts || {};
  const rows = (group: string = stage): RecordData[] => data()[group] || [];
  const write = (group: string, items: RecordData[]) =>
    p.change({ globalOperations: { ...data(), [group]: items } });
  const update = (index: number, patch: RecordData) =>
    write(
      stage,
      rows().map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  const scriptOpen = signal(Object.hasOwn(scripts(), scriptKey));
  const database = signal<{ index: number; connections: RecordData[] } | null>(
    null,
  );
  const error = signal("");
  let live = true;
  cleanup(() => {
    live = false;
  });
  async function openDatabase(index: number) {
    try {
      error.set("");
      const connections = await p.w.api(
        p.w.projectPath() + "/database-connections",
      );
      if (!live) return;
      if (!connections.length)
        throw Error("请先在项目配置中添加数据库会话连接。");
      database.set({ index, connections });
    } catch (e) {
      if (live) error.set((e as Error).message);
    }
  }
  function add(kind: string) {
    error.set("");
    if (kind === "script") scriptOpen.set(true);
    else if (kind === "database") void openDatabase(-1);
    else if (kind === "wait")
      write(stage, [
        ...rows(),
        { type: projectWaitType, enabled: true, milliseconds: 1000 },
      ]);
    else if (kind === "assertions" || kind === "extract")
      write(kind, [...rows(kind), newRequestCheck(kind)]);
  }
  function move(index: number, offset: number) {
    const items = rows().slice();
    const [item] = items.splice(index, 1);
    items.splice(index + offset, 0, item);
    write(stage, items);
  }
  function toggle(index: number, enabled: boolean) {
    try {
      error.set("");
      if (enabled && rows()[index].type === "database")
        checkEnabledDatabaseOperation(rows(), index);
      update(index, { enabled });
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <View style={{ gap: 10 }}>
      <Choice
        label="添加操作项"
        value=""
        options={[
          { value: "", label: "＋ 添加操作项" },
          ...choices,
          ...(stage === "after" ? afterChoices : []),
        ]}
        change={add}
      />
      <If when={!!error()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
      <Each of={rows().map((_, index) => index)} key={(index) => index}>
        {(index) => (
          <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
            <Toggle
              label="启用操作"
              checked={rows()[index()].enabled !== false}
              change={(value) => toggle(index(), value)}
            />
            <If
              when={rows()[index()].type === "database"}
              else={
                <>
                  <Label>等待（毫秒）</Label>
                  <Field
                    label="等待时长（毫秒）"
                    value={String(rows()[index()].milliseconds)}
                    change={(value) =>
                      update(index(), {
                        milliseconds: /^\d{1,5}$/.test(value)
                          ? Number(value)
                          : value,
                      })
                    }
                    style={{ width: 108 }}
                  />
                </>
              }
            >
              {() => (
                <Button
                  label={"数据库 · " + rows()[index()].name}
                  outline
                  onPress={() => void openDatabase(index())}
                />
              )}
            </If>
            <Button
              title="上移操作"
              icon="chevron-up"
              disabled={index() === 0}
              onPress={() => move(index(), -1)}
            />
            <Button
              title="下移操作"
              icon="chevron-down"
              disabled={index() === rows().length - 1}
              onPress={() => move(index(), 1)}
            />
            <Button
              title="删除操作"
              icon="close"
              onPress={() =>
                write(
                  stage,
                  rows().filter((_, i) => i !== index()),
                )
              }
            />
          </View>
        )}
      </Each>
      <If when={stage === "after"}>
        {() => (
          <Each
            of={afterChoices.filter(({ value }) => rows(value).length)}
            key={(item) => item.value}
          >
            {(item) => {
              const group = item().value as CheckGroup;
              return (
                <RequestChecks
                  w={p.w}
                  group={group}
                  draft={{
                    rows: () => rows(group),
                    change: (items) => write(group, items),
                  }}
                />
              );
            }}
          </Each>
        )}
      </If>
      <If when={scriptOpen()}>
        {() => (
          <View style={{ gap: 7 }}>
            <View style={{ ...row, gap: 7 }}>
              <Label bold>自定义脚本</Label>
              <Toggle
                label="启用全局脚本"
                checked={
                  scripts().enabled !== false && scripts()[enabledKey] !== false
                }
                change={(enabled) =>
                  p.change({
                    globalScripts: {
                      ...scripts(),
                      ...(scripts().enabled === false && enabled
                        ? { enabled: true, [otherEnabledKey]: false }
                        : {}),
                      [enabledKey]: enabled,
                    },
                  })
                }
              />
              <Button
                title="移除脚本"
                icon="close"
                onPress={() => {
                  const next = { ...scripts() };
                  delete next[scriptKey];
                  delete next[enabledKey];
                  p.change({ globalScripts: next });
                  scriptOpen.set(false);
                }}
              />
            </View>
            <CodeField
              label="自定义脚本"
              language="javascript"
              value={scripts()[scriptKey] || ""}
              change={(code) =>
                p.change({ globalScripts: { ...scripts(), [scriptKey]: code } })
              }
              style={{ height: 160 }}
            />
          </View>
        )}
      </If>
      <If when={!!database()}>
        {() => (
          <DatabaseOperationDialog
            w={p.w}
            phase={stage}
            index={database()!.index}
            connections={database()!.connections}
            draft={{ rows, change: (items) => write(stage, items) }}
            close={() => database.set(null)}
          />
        )}
      </If>
    </View>
  );
}
