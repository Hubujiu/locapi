import { CodeField } from "../CodeEditor";
import { View, signal, windowSize } from "nsh";
import { readDatabaseOperation } from "../../../src/shared/database-operation-model.js";
import { Choice, Field, Label, colors } from "../controls";
import { ShareWindow } from "../ShareWindow";
import type { Phase } from "./RequestScript";
import type { Workspace, RecordData } from "../workspace";

export function DatabaseOperationDialog(p: {
  w: Workspace;
  phase: Phase;
  index: number;
  connections: RecordData[];
  draft?: {
    rows: () => RecordData[];
    change: (rows: RecordData[]) => void;
    editable?: () => boolean;
  };
  close: () => void;
}) {
  const w = p.w,
    id = w.selected(),
    project = w.project()?.id,
    source = () => p.draft?.rows() ?? w.current()?.[p.phase] ?? [],
    original = source()[p.index];
  const existing = original?.connectionId,
    initial =
      p.connections.find((c) => c.id === existing)?.id ||
      (original ? "" : p.connections[0]?.id || "");
  const connection = signal(initial),
    sql = signal(String(original?.sql ?? "SELECT 1 AS value")),
    parameters = signal(JSON.stringify(original?.parameters ?? [])),
    path = signal(String(original?.path ?? "$.rows[0].value")),
    name = signal(String(original?.name ?? "dbResult")),
    error = signal("");
  function apply(dismiss: () => void) {
    try {
      const rows: RecordData[] = source();
      if (
        w.project()?.id !== project ||
        p.draft?.editable?.() === false ||
        (!p.draft &&
          (w.selected() !== id ||
            w.mode() !== "调试" ||
            w.pane() !== "apis" ||
            w.parameter() !== p.phase)) ||
        (original && rows[p.index] !== original)
      )
        throw Error("操作已改变，请重新打开编辑器");
      const replacement = readDatabaseOperation(
        {
          connectionId: connection(),
          sql: sql(),
          parameters: parameters(),
          path: path(),
          name: name(),
        },
        rows,
        p.index,
        p.connections,
      );
      if (original?.outputs) {
        Object.assign(replacement, {
          ...original,
          ...replacement,
          outputs: [
            {
              ...original.outputs[0],
              name: replacement.name,
              path: replacement.path,
            },
            ...original.outputs.slice(1),
          ],
          engine: p.connections.find((v) => v.id === replacement.connectionId)
            ?.type,
        });
      }
      const next = original
        ? rows.map((item, i) => (i === p.index ? replacement : item))
        : [...rows, replacement];
      if (p.draft) p.draft.change(next);
      else w.edit({ [p.phase]: next });
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  const title =
    (original ? "编辑" : "添加") +
    (p.phase === "before" ? "前置" : "后置") +
    "数据库查询";
  return (
    <ShareWindow
      title={title}
      width={770}
      height={Math.min(640, windowSize().height - 24)}
      framed
      form
      stacked={!!p.draft}
      action={original ? "保存查询" : "添加查询"}
      close={p.close}
      submit={apply}
    >
      <View style={{ gap: 6 }}>
        <Label>会话连接</Label>
        <Choice
          id="operation-db-connection"
          customNames label="会话连接"
          value={connection()}
          options={[
            ...(original && !initial
              ? [{ value: "", label: "原连接已失效，请重新选择" }]
              : []),
            ...p.connections.map((c) => ({
              value: c.id,
              label: c.name + " · " + c.type,
            })),
          ]}
          change={connection.set}
          style={{ height: 36, borderWidth: 1, borderColor: colors().edge }}
        />
        <Label>SQL / Redis或MongoDB查询JSON</Label>
        <CodeField
          id="operation-db-sql"
          label="只读查询"
          language="sql"
          value={sql()}
          change={sql.set}
          style={{ height: 85 }}
        />
        <Label>绑定参数JSON数组</Label>
        <CodeField
          id="operation-db-parameters"
          label="绑定参数JSON数组"
          language="json"
          value={parameters()}
          change={parameters.set}
          style={{ height: 56 }}
        />
        <Label>结果JSON路径</Label>
        <Field label="结果JSON路径" value={path()} change={path.set} />
        <Label>运行时变量名</Label>
        <Field label="运行时变量名" value={name()} change={name.set} />
      </View>
      <Label color={colors().muted} wrap>
        只读操作按列表顺序执行。每阶段最多 5 项，累计 10
        秒。绑定参数支持 {"{{变量}}"}。重启后需要重新选择会话连接。
      </Label>
      <If when={!!error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
