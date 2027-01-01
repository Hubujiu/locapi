import { CodeField, CodePreview } from "../CodeEditor";
import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import { View, signal, cleanup } from "nsh";
import {
  applyVisualControls,
  conditionOps,
  controlKey,
  controlNodes,
  isControlStep,
  sources,
  visualControlValues,
} from "../../../src/shared/plan-control-model.js";
import {
  isHTTPPlanStep,
  parsePlanStepJSON,
  planStepSummary,
} from "../../../src/shared/plan-step-types.js";
import { changePlanStructure } from "../../../src/shared/plan-structure-model.js";
import { stepRowField, stepRowSources } from "../../../src/shared/plan-step-rows.js";
import { PlanHTTPFields } from "./PlanHTTPFields";
import { createHTTPForm } from "./plan-http-form";
import { ShareWindow } from "../ShareWindow";
import { Check, Button, Choice, Field, Label, caption, colors, row } from "../controls";
import { copyPlanData, type NativePlans } from "./plan-state";
import type { RecordData, Workspace } from "../workspace";

const choices = (data: Record<string, string>) =>
  Object.entries(data).map(([value, label]) => ({ value, label }));
export function PlanStepEditor(p: {
  w: Workspace;
  previous?: RecordData[];
  step: RecordData;
  save: (step: RecordData) => Promise<void>;
  close: () => void;
}) {
  const initial = p.step,
    control = isControlStep(initial),
    http = isHTTPPlanStep(initial);
  const mode = signal(control || http ? "form" : "json"),
    raw = signal(JSON.stringify(initial, null, 2)),
    form = signal<RecordData>(copyPlanData(initial)),
    values = signal<RecordData>(visualControlValues(initial));
  const error = signal(""),
    pending = signal(false);
  const httpForm = signal(http ? createHTTPForm(initial) : null);
  const outputs = new Map<string, string>();
  const earlier = (p.previous || []).flatMap((step, index) =>
    step.enabled !== false && isHTTPPlanStep(step)
      ? [{ value: step.id, label: (index + 1) + ". " + (step.name || step.request.name || step.id) }]
      : [],
  );
  for (const step of p.previous || []) {
    if (step.enabled === false || !Array.isArray(step.request?.extract)) continue;
    for (const rule of step.request.extract) {
      if (!rule?.name || rule.enabled === false || (rule.scope || "runtime") !== "runtime") continue;
      outputs.set(rule.name, (step.name || step.request.name || step.id) + " · " + rule.name);
    }
  }
  function candidate() {
    return mode() === "json"
      ? parsePlanStepJSON(initial, raw())
      : control
        ? applyVisualControls(form(), values(), copyPlanData)
        : httpForm()
          ? httpForm()!.candidate()
          : form();
  }
  function switchMode() {
    try {
      const next = candidate();
      if (mode() === "form") {
        raw.set(JSON.stringify(next, null, 2));
        mode.set("json");
      } else {
        form.set(next);
        if (http) httpForm.set(createHTTPForm(next));
        values.set(visualControlValues(next));
        mode.set("form");
      }
      error.set("");
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  async function save(dismiss: () => void) {
    if (pending()) return;
    pending.set(true);
    try {
      await p.save(candidate());
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      pending.set(false);
    }
  }
  function group(node: RecordData, path: number[]) {
    const get = (field: string) => values()[controlKey(path, field)],
      set = (field: string, val: any) =>
        values.set({ ...values(), [controlKey(path, field)]: val });
    const has = (field: string) =>
      Object.hasOwn(values(), controlKey(path, field));
    const f = (field: string, label: string, disabled = false) => (
      <View style={{ gap: 4 }}>
        <Label>{label}</Label>
        <Field
          label={label}
          value={String(get(field) ?? "")}
          disabled={disabled || pending()}
          change={(v) => set(field, v)}
        />
      </View>
    );
    const select = (
      field: string,
      label: string,
      opts: Record<string, string>,
      disabled = false,
    ) => (
      <View style={{ gap: 4 }}>
        <Label>{label}</Label>
        <Choice
          label={label}
          options={choices(opts)}
          disabled={disabled || pending()}
          value={get(field)}
          change={(v) => set(field, v)}
          style={{ borderWidth: 1, borderColor: colors().line }}
        />
      </View>
    );
    const checkbox = (field: string, label: string) => (
      <View style={row}>
        <Check
          layout="cell"
          label={label}
          checked={!!get(field)}
          onChange={() => set(field, !get(field))}
        />
        <Label>{label}</Label>
      </View>
    );
    const off = () => node.type === "repeat" && !get("untilEnabled");
    const runtimeData = () => get("useData") && get("dataSource") !== "fixed";
    const fromStep = () => get("dataSource") === "step";
    const extractionField = () => stepRowField(get("rowSource"));
    return (
      <View
        style={{
          gap: 7,
          padding: 9,
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
        }}
      >
        <Label bold>
          {(path.length ? path.map((i) => i + 1).join(".") : "当前步骤") +
            " · " +
            planStepSummary(node).kind}
        </Label>
        {f("name", "名称")}
        {checkbox("enabled", "启用此步骤")}
        <If when={node.type === "repeat"}>
          {() => (
            <View style={{ gap: 5 }}>
              <If when={has("useData")} else={<Label wrap color={colors().muted}>数据来源可在 JSON 中编辑</Label>}>
                {() => (
                  <View style={{ gap: 6 }}>
                    {checkbox("useData", caption("是否使用测试数据"))}
                    <If when={get("useData")} else={f(has("count") ? "count" : "dataCount", "最多循环次数（1–100）")}>
                      {() => (
                        <View style={{ gap: 6 }}>
                          {select("dataSource", caption("数据源"), {
                            ...(!path.length && (earlier.length || node.rowsFrom?.scope === "step")
                              ? { step: caption("前序步骤") } : {}),
                            runtime: caption("运行时变量"), fixed: caption("固定值"),
                          })}
                          <If when={runtimeData()} else={
                            <View style={{ gap: 5 }}>
                              <Label>{caption("填写固定值")}</Label>
                              <CodeField
                                id={"plan-rows-" + (path.join("-") || "root")}
                                label={caption("循环数据")} language="json" value={get("dataRows")}
                                change={(text) => set("dataRows", text)}
                                style={{ height: 112 }}
                              />
                              <Label wrap color={colors().muted}>{caption("每个 JSON 对象执行一轮，最多 100 行。")}</Label>
                            </View>
                          }>
                            {() => (
                              <View style={{ gap: 5 }}>
                                <If when={fromStep()}>
                                  {() => (
                                    <View style={{ gap: 5 }}>
                                      <Label>{caption("选择步骤")}</Label>
                                      <Choice id="plan-row-step" customNames bordered
                                        label={caption("选择步骤")} disabled={pending()}
                                        value={get("rowStep")}
                                        options={[{ value: "", label: caption("请选择前序 HTTP 步骤") }, ...earlier]}
                                        change={(value) => set("rowStep", value)}
                                      />
                                      <Label>{caption("提取")}</Label>
                                      <Choice id="plan-row-source" bordered
                                        label={caption("提取")} disabled={pending()}
                                        value={get("rowSource")}
                                        options={Object.entries(stepRowSources).map(([value, label]) => ({ value, label: caption(label) }))}
                                        change={(value) => {
                                          if (value === get("rowSource")) return;
                                          set("rowSource", value);
                                          set("rowPath", "");
                                        }}
                                      />
                                      <If when={extractionField() !== "none"}>
                                        {() => (
                                          <Field id="plan-row-path" disabled={pending()}
                                            label={caption(extractionField() === "json" ? "JSONPath 表达式" : "参数名")}
                                            placeholder={caption(extractionField() === "json" ? "JSONPath 表达式，留空提取全部" : "参数名")}
                                            value={get("rowPath")} change={(value) => set("rowPath", value)}
                                          />
                                        )}
                                      </If>
                                    </View>
                                  )}
                                </If>
                                <If when={!fromStep() && !path.length && outputs.size > 0}>
                                  {() => (
                                    <Choice
                                      id="plan-previous-output" bordered
                                      label={caption("前序步骤提取")}
                                      options={[
                                        { value: "", label: caption("手动输入变量名") },
                                        ...Array.from(outputs, ([value, label]) => ({ value, label })),
                                      ]}
                                      value={outputs.has(get("rowVariable")) ? get("rowVariable") : ""}
                                      change={(value) => set("rowVariable", value)}
                                    />
                                  )}
                                </If>
                                <If when={!fromStep()}>{() => f("rowVariable", caption("数据行变量名"))}</If>
                                {f("maxRows", caption("最大行数（1–100）"))}
                                {f("maxRowBytes", caption("每行字节上限（留空使用 16384）"))}
                                <Label wrap color={get("untilEnabled") ? colors().red : colors().muted}>
                                  {caption(get("untilEnabled")
                                    ? "使用运行时数据前请先关闭提前结束条件"
                                    : fromStep() ? "数组逐项循环，单个值放在当前数据行的 value 字段。"
                                    : "变量值须为对象数组，按变量名读取，无需双花括号。")}
                                </Label>
                              </View>
                            )}
                          </If>
                        </View>
                      )}
                    </If>
                  </View>
                )}
              </If>
              {f("intervalMs", "轮次间隔（毫秒，0–10000）")}
            </View>
          )}
        </If>
        <If when={isControlStep(node) && has("op") && (!runtimeData() || get("untilEnabled"))}>
          {() => (
            <View style={{ gap: 5 }}>
              <If when={node.type === "repeat"}>
                {() => checkbox("untilEnabled", "每轮后满足条件则提前结束")}
              </If>
              {select(
                "op",
                node.type === "if" ? "执行条件" : "提前结束条件",
                conditionOps,
                off(),
              )}
              <Each of={["left", "right"]}>
                {(side) => (
                  <View style={{ gap: 4 }}>
                    {select(
                      side() + ".kind",
                      side() === "left" ? "左侧来源" : "右侧来源",
                      sources,
                      off(),
                    )}
                    <If
                      when={
                        !!get(side() + ".kind") &&
                        !["true", "false", "null"].includes(
                          get(side() + ".kind"),
                        )
                      }
                    >
                      {() =>
                        f(
                          side() + ".value",
                          side() === "left" ? "左侧值" : "右侧值",
                          off(),
                        )
                      }
                    </If>
                  </View>
                )}
              </Each>
            </View>
          )}
        </If>
      </View>
    );
  }
  return (
    <ShareWindow
      title="编辑步骤快照"
      height={614}
      locked={pending()}
      close={p.close}
      action="保存"
      submit={save}
    >
      <If when={control || http}>
        {() => (
          <Button
            label={mode() === "form" ? "编辑 JSON" : "返回表单"}
            outline
            onPress={switchMode}
          />
        )}
      </If>
      <If
        when={mode() === "json"}
        else={
          <View style={{ gap: 8 }}>
            <If
              when={control}
              else={
                <If when={httpForm()}>
                  {() => <PlanHTTPFields w={p.w} f={httpForm()!} />}
                </If>
              }
            >
              {() => (
                <Each of={controlNodes(form())} key={(n) => n.path.join(".")}>
                  {(n) => group(n().node, n().path)}
                </Each>
              )}
            </If>
          </View>
        }
      >
        {() => (
          <CodeField
            id="plan-step-json"
            label="步骤 JSON"
            value={raw()}
            language="json"
            change={raw.set}
            style={{ height: 365, }}
          />
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

export function PlanStructure(p: {
  w: Workspace;
  s: NativePlans;
  initial: RecordData;
  save: (plan: RecordData) => Promise<void>;
  close: () => void;
}) {
  const draft = signal<RecordData>(copyPlanData(p.initial)),
    selected = signal(p.w.requests().find((r) => r.url?.trim())?.id || ""),
    kind = signal("http"),
    error = signal(""),
    pending = signal(false),
    raw = signal(false);
  let mounted = true;
  cleanup(() => {
    mounted = false;
  });
  function verify() {
    if (!mounted || p.s.current() !== p.initial)
      throw Error("计划已变化，请重新打开步骤结构");
  }
  async function change(action: string, parentPath: number[], index?: number) {
    if (pending()) return;
    pending.set(true);
    error.set("");
    try {
      verify();
      const candidate = changePlanStructure(
        draft(),
        {
          action,
          kind: kind(),
          parentPath,
          index,
          request: p.w.requests().find((r) => r.id === selected()),
        },
        () => crypto.randomUUID(),
        copyPlanData,
      );
      await p.s.validate(candidate);
      verify();
      draft.set(candidate);
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      pending.set(false);
    }
  }
  async function save(dismiss: () => void) {
    if (pending()) return;
    pending.set(true);
    try {
      await p.save(draft());
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      pending.set(false);
    }
  }
  function nodes(list: RecordData[], path: number[]): any {
    return (
      <View style={{ gap: 5, paddingLeft: path.length ? 12 : 0 }}>
        <Each of={list} key={(n) => n.id}>
          {(n, i) => (
            <View
              style={{
                gap: 4,
                padding: 6,
                borderColor: colors().line,
                borderWidth: 1,
                borderRadius: cornerRadius,
              }}
            >
              <View style={{ ...row, flexWrap: "wrap", gap: 4 }}>
                <Label bold style={{ flexGrow: 1 }}>
                  {[...path, i()].map((v) => v + 1).join(".") +
                    "  " +
                    (n().name || planStepSummary(n()).kind)}
                </Label>
                <Button
                  label="上移"
                  disabled={i() === 0 || pending()}
                  onPress={() => void change("up", path, i())}
                />
                <Button
                  label="下移"
                  disabled={i() === list.length - 1 || pending()}
                  onPress={() => void change("down", path, i())}
                />
                <Button
                  label="移除"
                  disabled={(!!path.length && list.length === 1) || pending()}
                  onPress={() => void change("remove", path, i())}
                />
              </View>
              <If
                when={isControlStep(n())}
                else={
                  <Label wrap color={colors().muted}>
                    {planStepSummary(n()).detail}
                  </Label>
                }
              >
                {() => nodes(n().steps, [...path, i()])}
              </If>
            </View>
          )}
        </Each>
        <Button
          label={path.length ? "添加子步骤" : "添加顶层步骤"}
          outline
          disabled={!selected() || pending()}
          onPress={() => void change("add", path)}
        />
      </View>
    );
  }
  return (
    <ShareWindow
      title="编辑步骤结构"
      height={630}
      close={p.close}
      locked={pending()}
      action="保存结构"
      submit={save}
    >
      <View style={{ gap: 6 }}>
        <Label>新建步骤</Label>
        <Choice
          label="步骤类型"
          value={kind()}
          options={choices({
            http: "HTTP 接口",
            repeat: "循环组",
            if: "条件组",
          })}
          change={kind.set}
        />
        <Choice
          customNames label="来源接口"
          value={selected()}
          options={p.w
            .requests()
            .filter((r) => r.url?.trim())
            .map((r) => ({ value: r.id, label: r.name }))}
          change={selected.set}
        />
      </View>
      {nodes(draft().steps, [])}
      <Button label="完整草稿 JSON" onPress={() => raw.set(!raw())} />
      <If when={raw()}>
        {() => (
          <CodePreview
            label="完整草稿 JSON"
            language="json"
            value={JSON.stringify(draft(), null, 2)}
          />
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
