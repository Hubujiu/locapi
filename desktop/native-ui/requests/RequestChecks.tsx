import { CodeField, CodePreview } from "../CodeEditor";
import { cornerRadius } from "../../../src/shared/workbench-geometry.js";
import { signal, View, windowSize, type JSX } from "nsh";
import { assertionOperatorLabels } from "../../../src/shared/assertion-state.js";
import { sameProjectData } from "../../../src/shared/project-data-copy.js";
import { validateProjectOperations } from "../../../src/shared/project-operations.js";
import { Button, Choice, Field, Label, Toggle, caption, colors, points, row } from "../controls";
import { ShareWindow } from "../ShareWindow";
import type { RecordData, Workspace } from "../workspace";

import { scopes, sources, noExtractionPath, extractionPathLabel } from "../../../src/shared/request-extraction-model.js";
export { scopes, sources, noExtractionPath, extractionPathLabel };
const examples = {
  assertions: [{ target: "status", op: "eq", value: 200 }],
  extract: [
    { name: "token", source: "json", path: "$.token" },
    {
      name: "xmlName",
      source: "xml",
      path: "/x:root/x:name/text()",
      namespaces: { x: "urn:example" },
      scope: "runtime",
    },
  ],
};
export type CheckGroup = keyof typeof examples;
type CheckDraft = { rows: () => RecordData[]; change: (rows: RecordData[]) => void };
export const checkLabels: Record<CheckGroup, string> = {
  assertions: "断言",
  extract: "提取变量",
};
export function appendRequestCheck(w: Workspace, group: CheckGroup) {
  w.edit({ [group]: [...(w.current()?.[group] || []), newRequestCheck(group)] });
}
export function newRequestCheck(group: CheckGroup) {
  return group === "assertions"
    ? { target: "status", op: "eq", value: 200 }
    : { name: "token", path: "$.token" };
}
const prefix = "debug-extract-group/";
function withOriginal(
  choices: { value: string; label: string }[],
  value: string,
) {
  return value && !choices.some((c) => c.value === value)
    ? [...choices, { value, label: value }]
    : choices;
}

export function AdvancedChecks(p: {
  w: Workspace;
  group: CheckGroup;
  draft?: CheckDraft;
  apply: (rows: RecordData[]) => void;
  close: () => void;
}) {
  const w = p.w,
    owner = w.project()!.id,
    id = w.selected(),
    rows = () => p.draft?.rows() ?? w.current()?.[p.group] ?? [],
    original = rows();
  const raw = signal(JSON.stringify(original, null, 2)),
    error = signal("");
  let field: any;
  function apply(dismiss: () => void) {
    try {
      if (
        w.project()?.id !== owner ||
        (!p.draft && (w.selected() !== id ||
          w.mode() !== "调试" ||
          w.parameter() !== "after")) ||
        !sameProjectData(rows(), original)
      )
        throw Error("接口或操作规则已变化，请重新打开编辑器");
      const rules = JSON.parse(raw());
      if (
        !Array.isArray(rules) ||
        rules.some((v) => !v || typeof v !== "object" || Array.isArray(v))
      )
        throw Error("请填写规则对象数组");
      if (p.draft) validateProjectOperations({ [p.group]: rules });
      p.apply(rules);
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title={"编辑 " + p.group}
      width={760}
      height={575}
      framed
      form
      stacked={!!p.draft}
      action="确定"
      submit={apply}
      close={p.close}
      focus={() => field?.focus()}
    >
      <Label>示例</Label>
      <CodePreview
        label="规则示例"
        language="json"
        value={JSON.stringify(examples[p.group], null, 2)}
      />
      <CodeField
        id="debug-rules-json"
        label="规则 JSON"
        language="json"
        value={raw()}
        change={raw.set}
        bind={(v) => (field = v)}
        style={{
          height: Math.max(160, Math.min(270, windowSize().height * 0.37)),
        }}
      />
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
export function RequestChecks(p: { w: Workspace; group: CheckGroup; draft?: CheckDraft }) {
  const w = p.w,
    id = w.selected(),
    group = p.group,
    assertion = group === "assertions";
  const rows = () => (p.draft?.rows() ?? w.current()?.[group] ?? []) as RecordData[],
    width = signal(850),
    advanced = signal(false);
  const typed = signal<Record<number, string>>({});
  let advancedButton: any;
  const labels = assertion
    ? ["目标", "操作", "预期值（JSON 或文本）", ""]
    : ["变量名", "保存至", "来源", "路径 / 头名 / Cookie / 正则", "捕获组", ""];
  const small = () => width() < (assertion ? 525 : 740),
    grid = () => ({
      display: "grid" as const,
      gridTemplateColumns: width() < 340
        ? "1fr"
        : small()
        ? "1fr 1fr"
        : assertion
          ? "3fr 1.78fr 3fr .76fr"
          : "2fr 1.5fr 1.8fr 2fr .65fr .52fr",
      gap: 8,
      alignItems: "center" as const,
      paddingHorizontal: 7,
    });
  const edit = (list: RecordData[]) => p.draft ? p.draft.change(list) : w.edit({ [group]: list });
  const invalid = (i: number) => p.draft
    ? typeof rows()[i]?.group === "string" ? { text: rows()[i].group } : undefined
    : w.designInputs()[id]?.[prefix + i];
  const pending = () =>
    Object.entries(p.draft ? {} : w.designInputs()[id] || {}).filter(([k]) =>
      k.startsWith(prefix),
    );
  function patch(i: number, values: RecordData) {
    edit(rows().map((r, index) => (index === i ? { ...r, ...values } : r)));
  }
  function remove(i: number) {
    if (!assertion) {
      const affected = pending().filter(
        ([key]) => Number(key.slice(prefix.length)) >= i,
      );
      for (const [key] of affected) w.pendingDesign(id, key);
      for (const [key, value] of affected) {
        const index = Number(key.slice(prefix.length));
        if (index > i) w.pendingDesign(id, prefix + (index - 1), value);
      }
    } else typed.set({});
    edit(rows().filter((_, index) => index !== i));
  }
  function groupNumber(i: number, text: string) {
    const n = Number(text);
    if (p.draft) {
      patch(i, { group: text.trim() && Number.isInteger(n) && n >= 0 && n <= 99 ? n : text });
      return;
    }
    if (!text.trim() || !Number.isInteger(n) || n < 0 || n > 99) {
      w.pendingDesign(id, prefix + i, {
        text,
        error: "正则捕获组须为 0 至 99 的整数",
      });
      return;
    }
    w.pendingDesign(id, prefix + i);
    patch(i, { group: n });
  }
  const selectStyle = {
    borderWidth: 1,
    borderColor: colors().edge,
    borderRadius: cornerRadius,
    height: 37,
  };
  function cell(label: string, control: JSX.Element) {
    return (
      <View style={{ minWidth: 0, gap: 3 }}>
        <If when={small() && !!label}>
          {() => (
            <Label size={12} color={colors().muted}>
              {label}
            </Label>
          )}
        </If>
        {control}
      </View>
    );
  }
  return (
    <View style={{ padding: 10, borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{ gap: 12 }}
      >
        <Label bold>{checkLabels[group]}</Label>
        <View style={{ borderBottomWidth: 1, borderColor: colors().line }}>
          <If when={!small()}>
            {() => (
              <View
                style={{
                  ...grid(),
                  minHeight: 32,
                  backgroundColor: colors().panel,
                }}
              >
                <Each of={labels}>
                  {(text) => <Label bold>{text()}</Label>}
                </Each>
              </View>
            )}
          </If>
          <Each of={rows().map((_, i) => i)} key={(i) => i}>
            {(index) => {
              const item = () => rows()[index()] || {},
                update = (values: RecordData) => patch(index(), values);
              const removeButton = () => (
                <Button
                  id={group + "-remove-" + index()}
                  title={assertion ? "删除断言" : "删除提取变量"}
                  icon="close"
                  outline
                  style={{
                    alignSelf: small() ? "flex-end" : "center",
                    width: 30,
                    height: 27,
                  }}
                  onPress={() => remove(index())}
                />
              );
              return (
                <View
                  style={{
                    ...grid(),
                    paddingVertical: 8,
                    borderTopWidth: 1,
                    borderColor: colors().line,
                  }}
                >
                  <If
                    when={assertion}
                    else={
                      <>
                        {cell(
                          labels[0],
                          <Field
                            id={"extract-name-" + index()}
                            label="提取变量名"
                            value={item().name || ""}
                            change={(name) => update({ name })}
                          />,
                        )}
                        {cell(
                          labels[1],
                          <Choice
                            id={(p.draft ? "global-" : "") + "extract-scope-" + index()}
                            label="变量保存至"
                            value={item().scope || "runtime"}
                            options={withOriginal(
                              scopes,
                              item().scope || "runtime",
                            )}
                            change={(scope) => update({ scope })}
                            style={selectStyle}
                          />,
                        )}
                        {cell(
                          labels[2],
                          <Choice
                            id={(p.draft ? "global-" : "") + "extract-source-" + index()}
                            label="提取来源"
                            value={item().source || "json"}
                            options={withOriginal(
                              sources,
                              item().source || "json",
                            )}
                            change={(source) => update({ source })}
                            style={selectStyle}
                          />,
                        )}
                        {cell(
                          labels[3],
                          <Field
                            id={"extract-path-" + index()}
                            label="提取路径"
                            placeholder={caption(extractionPathLabel(item().source))}
                            disabled={noExtractionPath(item().source)}
                            value={noExtractionPath(item().source) ? "" : item().path ?? ""}
                            change={(path) => update({ path })}
                          />,
                        )}
                        {cell(
                          labels[4],
                          <Field
                            id={"extract-group-" + index()}
                            label="正则捕获组"
                            placeholder="0"
                            value={
                              invalid(index())?.text ??
                              String(item().group ?? "")
                            }
                            change={(text) => groupNumber(index(), text)}
                          />,
                        )}
                      </>
                    }
                  >
                    {() => (
                      <>
                        {cell(
                          labels[0],
                          <Field
                            id={"assert-target-" + index()}
                            label="断言目标"
                            placeholder="status / $.data.id / duration"
                            value={item().target ?? ""}
                            change={(target) => update({ target })}
                          />,
                        )}
                        {cell(
                          labels[1],
                          <Choice
                            label="断言操作"
                            value={item().op || "eq"}
                            options={withOriginal(
                              Object.entries(assertionOperatorLabels).map(
                                ([value, label]) => ({ value, label: caption(label) }),
                              ),
                              item().op || "eq",
                            )}
                            change={(op) => update({ op })}
                            style={{ ...selectStyle, maxWidth: points(130) }}
                          />,
                        )}
                        {cell(
                          labels[2],
                          <Field
                            id={"assert-value-" + index()}
                            label="断言预期值"
                            value={
                              typed()[index()] ??
                              JSON.stringify(item().value) ??
                              ""
                            }
                            change={(text) => {
                              typed.set({ ...typed(), [index()]: text });
                              let value: any = text;
                              try {
                                value = JSON.parse(text);
                              } catch {}
                              update({ value });
                            }}
                          />,
                        )}
                      </>
                    )}
                  </If>
                  <If when={!!p.draft} else={removeButton()}>
                    {() => (
                      <View style={{ gap: 5 }}>
                        <Toggle
                          label={assertion ? "启用断言" : "启用提取变量"}
                          checked={item().enabled !== false}
                          change={(enabled) => update({ enabled })}
                        />
                        {removeButton()}
                      </View>
                    )}
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
        <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
          <Button
            id={"advanced-" + group}
            label="JSON 高级编辑"
            outline
            style={{ height: 35 }}
            bind={(v) => (advancedButton = v)}
            onPress={() => advanced.set(true)}
          />
        </View>
        <If when={!assertion && (pending().length > 0 || rows().some((_, i) => !!invalid(i)))}>
          {() => (
            <Label wrap color={colors().red}>
              正则捕获组须为 0 至 99 的整数
            </Label>
          )}
        </If>
        <View
          style={{
            padding: 12,
            backgroundColor: colors().panel,
            borderLeftWidth: 3,
            borderColor: colors().blue,
          }}
        >
          <Label wrap color={colors().secondary}>
            {assertion
              ? "status 为状态码，duration 为毫秒，body 为原文；JSON 路径如 $.data.id；响应头使用 header:content-type。"
              : "默认运行时变量可传递给后续步骤；本请求变量不跨请求。环境或全局变量会保存到项目。响应时间与完整文本不需要路径。正则捕获组 0 为完整匹配，XML/XPath 从 1 开始，可在高级 JSON 中设置 namespaces。"}
          </Label>
        </View>
        <If when={advanced()}>
          {() => (
            <AdvancedChecks
              w={w}
              group={group}
              draft={p.draft}
              apply={(list) => {
                if (!assertion)
                  for (const [key] of pending()) w.pendingDesign(id, key);
                typed.set({});
                edit(list);
              }}
              close={() => {
                advanced.set(false);
                setTimeout(() => advancedButton?.focus(), 0);
              }}
            />
          )}
        </If>
      </View>
    </View>
  );
}
