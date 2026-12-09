import { codeFontFamily, uiFontFamily } from "./typography";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, Scroll, signal, computed, windowSize, cleanup } from "nsh";
import { BodyEditor } from "./BodyEditor";
import { parseErrorCodeList } from "../../src/error-codes.mjs";
import { confirmDialog } from "./ConfirmDialog";
import {
  Button,
  Choice,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import { SettingRow, Toggle } from "./SettingRow";
import { ShareWindow } from "./ShareWindow";
import {
  attributeTypes,
  validateAttributeDefinitions,
  validateAttributeValues,
} from "../../src/shared/attribute-model.js";
import { validateParameterDescriptions } from "../../src/shared/parameter-description-model.js";
import type { RecordData, Workspace } from "./workspace";

export const importedDateClockHint =
  "Apipost 日期规则使用系统时钟，本地日期格式还取决于系统时区。";
export const resourceDefinitions = {
  functions: {
    title: "自定义函数",
    add: "新建函数",
    label: "名称",
    detail: "类型 / 说明",
    help: "参数处理函数使用 text 作为输入。保存前请测试当前代码与输入。",
  },
  statusCodes: {
    title: "状态码字典",
    add: "新增错误码",
    label: "代码",
    detail: "说明",
    help: "当前接口文档会使用最新的业务错误码及说明。",
  },
  attributes: {
    title: "接口属性",
    add: "新增接口属性",
    label: "显示名称",
    detail: "稳定标识",
    help: "维护在接口与文档中使用的属性。停用属性会保留已有值。",
  },
  parameterDescriptions: {
    title: "参数说明库",
    add: "新增说明",
    label: "参数名",
    detail: "说明",
    help: "在参数定义窗口中选择要复用的说明。更改说明库不会改写已采用的说明。",
  },
  mockFieldRules: {
    title: "智能 Mock 匹配",
    add: "新建字段规则",
    label: "名称 / 匹配字段",
    detail: "Mock 数据",
    help: "按字段名通配符和字段类型选择数据生成规则。规则从上到下匹配。",
  },
} as const;
export type ResourceKey = keyof typeof resourceDefinitions;
const attributeTypeLabels: Record<string, string> = {
  string: "文本",
  number: "数字",
  select: "单选",
  multiselect: "多选",
  date: "日期",
  url: "链接",
  email: "邮箱",
  boolean: "布尔值",
};
function columns(key: ResourceKey, item: RecordData) {
  if (key === "functions")
    return [
      item.name,
      [item.kind === "transform" ? "参数处理" : "共享脚本", item.description ?? item.apipostSource?.description].filter(Boolean).join("\n"),
    ];
  if (key === "statusCodes") return [String(item.code), item.label];
  if (key === "attributes") return [item.label, item.key + " · " + item.type];
  if (key === "parameterDescriptions") return [item.key, item.description];
  return [
    item.name && item.name !== item.pattern
      ? item.name + " · " + item.pattern
      : item.pattern,
    item.mock,
  ];
}
const formFields: Record<ResourceKey, string[][]> = {
  statusCodes: [
    ["code", "错误码"],
    ["label", "说明", "multi"],
    ["httpHint", "同时用于 HTTP 状态提示（仅100至599）", "check"],
  ],
  parameterDescriptions: [
    ["key", "参数名"],
    ["description", "说明", "multi"],
  ],
  attributes: [
    ["key", "稳定标识"],
    ["label", "显示名称"],
    ["type", "类型", "select"],
    ["enabled", "在接口与文档中启用", "check"],
    ["description", "填写提示", "multi"],
  ],
  functions: [],
  mockFieldRules: [
    ["name", "规则名称"],
    ["pattern", "字段通配符"],
    ["type", "字段类型", "select"],
    ["mock", "Mock 表达式 / JSON 常量"],
    ["ignoreCase", "忽略字段名大小写", "check"],
  ],
};
function draft(key: ResourceKey, existing?: RecordData): RecordData {
  if (key === "functions")
    return {
      ...existing,
      name: existing?.name || "",
      kind: existing?.kind || (existing ? "script" : "transform"),
      body: existing?.body ?? "return text;",
      description: existing?.description ?? existing?.apipostSource?.description ?? "",
      input: '"示例"',
    };
  if (key === "attributes")
    return {
      type: "string",
      enabled: true,
      ...existing,
      options: existing?.options || [],
    };
  if (key === "mockFieldRules")
    return {
      id: crypto.randomUUID(),
      name: "",
      pattern: "{name,*_name}",
      type: "string",
      mock: "@cname()",
      ignoreCase: false,
      enabled: true,
      ...existing,
    };
  return { ...existing };
}
function readRecord(key: ResourceKey, record: RecordData) {
  const r = { ...record };
  if (key === "functions") {
    delete r.input;
    r.name = r.name.trim();
    r.description = r.description.trim();
    if (!r.description && !r.apipostSource?.description) delete r.description;
  }
  if (key === "attributes") {
    r.key = String(r.key || "").trim();
    r.label = String(r.label || "").trim();
    if (!["select", "multiselect"].includes(r.type)) delete r.options;
  }
  if (key === "statusCodes") {
    const code = String(r.code ?? "").trim(),
      numeric = Number(code);
    if (!code || !r.label?.trim()) throw Error("请输入错误码和说明");
    r.code =
      Number.isSafeInteger(numeric) && String(numeric) === code
        ? numeric
        : code;
    r.httpHint = !!r.httpHint;
  }
  if (key === "parameterDescriptions") {
    r.key = String(r.key || "").trim();
    r.description = r.description || "";
  }
  if (key === "mockFieldRules") {
    if (!r.pattern) throw Error("请输入字段通配符");
    const name = String(r.name ?? "").trim() || r.pattern;
    if (name.length > 200) throw Error("规则名称须为 1 至 200 个字符");
    r.name = name;
  }
  return r;
}
export function ProjectResources(p: {
  w: Workspace;
  section: ResourceKey;
  embeddedFunctions?: boolean;
  closeManager?: () => void;
}) {
  const w = p.w,
    key = p.section,
    spec = resourceDefinitions[key],
    owner = w.project()!.id;
  const rows = (): RecordData[] => w.project()?.settings?.[key] || [];
  const mode = signal<"row" | "json" | "bulk" | "">(""),
    record = signal<RecordData>({}),
    source = signal(""),
    preview = signal(""),
    previewFailed = signal(false),
    tested = signal(""),
    testing = signal(false),
    submitting = signal(false),
    saveError = signal("");
  const bulkPreview = computed(() => {
    if (mode() !== "bulk") return { codes: [], error: "" };
    try {
      return { codes: parseErrorCodeList(source()), error: "" };
    } catch (e) {
      return { codes: [], error: (e as Error).message };
    }
  });
  let index = -1,
    baseline = "",
    first: any,
    opener: any,
    addButton: any,
    bulkButton: any,
    jsonButton: any,
    sequence = 0;
  const update = (name: string, value: any) => {
    record.set({ ...record(), [name]: value });
    if (key === "functions") {
      sequence++;
      testing.set(false);
    }
    tested.set("");
    preview.set("");
    previewFailed.set(false);
    saveError.set("");
  };
  function edit(which: "row" | "json" | "bulk", i = -1, from?: any) {
    baseline = JSON.stringify(rows());
    index = i;
    opener = from || addButton;
    sequence++;
    const next = draft(key, rows()[i]);
    if (p.embeddedFunctions) {
      next.input = "";
      if (i < 0) next.name = "fn_";
    }
    record.set(next);
    preview.set("");
    previewFailed.set(false);
    tested.set("");
    testing.set(false);
    saveError.set("");
    source.set(
      which === "bulk"
        ? rows()
            .map((r) => String(r.code) + ": " + JSON.stringify(r.label))
            .join("\n")
        : JSON.stringify(rows(), null, 2),
    );
    mode.set(which);
  }
  function close() {
    sequence++;
    mode.set("");
    if (!p.embeddedFunctions) setTimeout(() => opener?.focus(), 0);
  }
  let live = true;
  cleanup(() => {
    live = false;
    sequence++;
  });
  function active(stamp: number) {
    return (
      live &&
      w.project()?.id === owner &&
      w.pane() === (p.embeddedFunctions ? "apis" : "settings") &&
      sequence === stamp &&
      !!mode()
    );
  }
  function guarded(previous: RecordData[] | undefined, expected: string) {
    if (
      JSON.stringify(previous || []) !== expected ||
      JSON.stringify(rows()) !== expected
    )
      throw Error("资源已变化，请重新打开编辑");
  }
  async function write(next: RecordData[], expected: string) {
    await w.commitProjectField(key, "settings", (previous, snapshot) => {
      guarded(previous, expected);
      if (!Array.isArray(next)) throw Error("请输入 JSON 数组");
      if (key === "attributes") {
        validateAttributeDefinitions(next);
        for (const document of [
          ...snapshot.requests,
          ...snapshot.documents,
          ...w.project()!.requests,
          ...w.project()!.documents,
        ])
          validateAttributeValues(document.attributes, next);
      }
      if (key === "parameterDescriptions") validateParameterDescriptions(next);
      return next;
    });
  }
  async function testFunction() {
    const stamp = ++sequence,
      fingerprint = JSON.stringify(record());
    const current = () =>
      active(stamp) && JSON.stringify(record()) === fingerprint;
    tested.set("");
    preview.set("");
    previewFailed.set(false);
    testing.set(true);
    try {
      const definition = readRecord(key, record());
      if (!definition.name || (p.embeddedFunctions && index < 0 && definition.name === "fn_")) throw Error(caption("请输入函数名称"));
      let input: unknown = record().input;
      if (!p.embeddedFunctions) {
        try {
          input = JSON.parse(record().input);
        } catch {
          throw Error(caption("测试输入须为有效的 JSON"));
        }
      }
      const value = await w.api(w.projectPath() + "/function-preview", "POST", {
        function: definition,
        value: input,
      });
      if (!current()) return;
      if (
        !value ||
        !Object.hasOwn(value, "value") ||
        !Array.isArray(value.logs)
      )
        throw Error("测试回执无效");
      tested.set(fingerprint);
      preview.set(
        (p.embeddedFunctions && typeof value.value === "string" ? value.value : JSON.stringify(value.value, null, 2)) +
          (value.logs.length ? "\n" + value.logs.join("\n") : ""),
      );
    } catch (e) {
      if (current()) {
        previewFailed.set(true);
        preview.set((e as Error).message);
      }
    } finally {
      if (active(stamp)) testing.set(false);
    }
  }
  async function save() {
    const stamp = sequence;
    if (!active(stamp)) throw Error("项目已变化，请重新打开编辑");
    let next: RecordData[];
    if (mode() === "json") next = JSON.parse(source());
    else if (mode() === "bulk") {
      const text = source();
      const result = await w.api(
        w.projectPath() + "/error-codes-preview",
        "POST",
        { source: text },
      );
      if (!active(stamp) || text !== source() || !Array.isArray(result.codes))
        throw Error("批量预览已过期，请重试");
      next = result.codes.map((r: RecordData) => ({
        ...r,
        httpHint:
          rows().find((item) => String(item.code) === String(r.code))
            ?.httpHint === true,
      }));
    } else {
      if (key === "functions" && tested() !== JSON.stringify(record()))
        throw Error("请先测试当前函数代码和输入");
      const item = readRecord(key, record());
      next = [...rows()];
      if (index < 0) next.push(item);
      else next[index] = item;
    }
    await write(next, baseline);
  }
  async function saveEmbeddedFunction() {
    submitting.set(true);
    saveError.set("");
    try {
      await save();
      close();
    } catch (e) {
      saveError.set((e as Error).message);
    } finally {
      submitting.set(false);
    }
  }
  async function remove(i: number) {
    const existing = rows(),
      expected = JSON.stringify(existing);
    const choice = await confirmDialog.show({
      title: caption("确认删除"),
      description: key === "functions"
        ? existing[i].name + "\n" + caption("删除后，引用该函数的动态值将无法执行。")
        : columns(key, existing[i]).join(" · "),
      actions: [
        { id: "cancel", label: caption("取消"), role: "cancel" },
        { id: "delete", label: caption("删除"), role: "destructive" },
      ],
    });
    if (choice.action === "delete" && w.project()?.id === owner)
      await write(
        existing.filter((_, n) => n !== i),
        expected,
      );
  }
  const options = () =>
    key === "attributes"
      ? attributeTypes
      : record().apipostSource
        ? ["integer", "number", "string"]
        : ["any", "string", "integer", "number", "boolean", "object", "array"];
  const narrow = () => windowSize().width < 690;
  const functionForm = () => (
    <FunctionForm
      record={record()}
      update={update}
      existing={index >= 0}
      bindFirst={(control) => (first = control)}
      test={() => void testFunction()}
      testing={testing()}
      preview={preview()}
      failed={previewFailed()}
      passed={Boolean(tested())}
      embedded={p.embeddedFunctions}
    />
  );
  const list = () => (
    <View style={{ gap: 14 }}>
      <If when={!p.embeddedFunctions}>{() => <Label wrap color={colors().secondary}>{caption(spec.help)}</Label>}</If>
      <View style={{ ...row, flexWrap: "wrap", gap: 8, justifyContent: p.embeddedFunctions ? "flex-end" : "flex-start" }}>
        <Button
          id={"new-" + key}
          label={caption(p.embeddedFunctions ? "新建" : spec.add)}
          title={p.embeddedFunctions ? "新建函数" : undefined}
          primary
          bind={(v) => {
            addButton = v;
          }}
          onPress={() => edit("row")}
        />
        <If when={key === "statusCodes"}>
          {() => (
            <Button
              id="bulk-status-codes"
              label={caption("批量编辑")}
              outline
              bind={(v) => (bulkButton = v)}
              onPress={() => edit("bulk", -1, bulkButton)}
            />
          )}
        </If>
        <If
          when={["statusCodes", "parameterDescriptions", "attributes"].includes(
            key,
          )}
        >
          {() => (
            <Button
              label={caption("JSON 高级编辑")}
              outline
              bind={(v) => (jsonButton = v)}
              onPress={() => edit("json", -1, jsonButton)}
            />
          )}
        </If>
      </View>
      <View
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            ...row,
            gap: 12,
            minHeight: 35,
            paddingHorizontal: 10,
            backgroundColor: colors().subtle,
          }}
        >
          <Label bold style={{ flex: 1 }}>
            {caption(spec.label)}
          </Label>
          <Label bold style={{ flex: 1 }}>
            {caption(p.embeddedFunctions ? "说明" : spec.detail)}
          </Label>
          <Label size={12} color={colors().muted}>
            {caption("操作")}
          </Label>
        </View>
        <If when={!rows().length}>
          {() => (
            <View style={{ minHeight: p.embeddedFunctions ? 155 : 74, gap: 7, alignItems: "center", justifyContent: "center" }}>
              <If when={p.embeddedFunctions}>{() => <Glyph name="body-empty" variant="solid-tint" size={38} color={colors().muted} />}</If>
              <Label color={colors().muted}>{caption("暂无数据")}</Label>
            </View>
          )}
        </If>
        <Each of={rows()}>
          {(item, i) => {
            let button: any;
            return (
              <View
                style={{
                  ...row,
                  minHeight: 42,
                  gap: narrow() ? 4 : 10,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderTopWidth: 1,
                  borderColor: colors().line,
                }}
              >
                <If when={key === "mockFieldRules"}>
                  {() => (
                    <Toggle
                      label="启用字段规则"
                      checked={item().enabled !== false}
                      change={(enabled) =>
                        w.act(() =>
                          write(
                            rows().map((v, n) =>
                              n === i() ? { ...v, enabled } : v,
                            ),
                            JSON.stringify(rows()),
                          ),
                        )
                      }
                    />
                  )}
                </If>
                <Label wrap style={{ flex: 1, minWidth: 0 }}>
                  {columns(key, item())[0]}
                </Label>
                <Label
                  wrap
                  color={colors().secondary}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  {p.embeddedFunctions ? item().description ?? item().apipostSource?.description ?? "" : columns(key, item())[1]}
                </Label>
                <Button
                  title={caption("编辑")}
                  label={narrow() ? undefined : caption("编辑")}
                  icon={narrow() ? "edit" : undefined}
                  bind={(v) => {
                    button = v;
                  }}
                  onPress={() => edit("row", i(), button)}
                />
                <Button
                  title={caption("删除")}
                  icon="delete"
                  color={colors().muted}
                  onPress={() => w.act(() => remove(i()))}
                />
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
  return (
    <>
      {p.embeddedFunctions ? (
        <If when={!mode()}>
          {() => (
            <ShareWindow
              title={caption(spec.title)}
              width={630}
              height={538}
              action={caption("关闭")}
              submit={p.closeManager}
              close={() => p.closeManager?.()}
              locked={w.lifecycle()}
            >
              {list()}
            </ShareWindow>
          )}
        </If>
      ) : list()}
      <If when={p.embeddedFunctions && mode()}>
        {() => (
          <ShareWindow
            title={caption(index < 0 ? spec.add : "编辑" + spec.title)}
            width={752}
            height={narrow() ? 588 : 488}
            form
            focus={() => first?.focus()}
            close={close}
            action={caption(submitting() ? "保存中…" : "确定")}
            locked={submitting()}
            submitDisabled={!tested()}
            submit={() => void saveEmbeddedFunction()}
          >
            {functionForm()}
            <If when={saveError()}>
              {() => <Label id="project-form-error" wrap color={colors().red}>{saveError()}</Label>}
            </If>
          </ShareWindow>
        )}
      </If>
      <If when={!p.embeddedFunctions && mode()}>
        {() => (
          <ProjectDialog
            title={
              mode() === "row"
                ? index < 0
                  ? spec.add
                  : "编辑" + spec.title
                : mode() === "bulk"
                  ? "批量编辑错误码"
                  : "JSON 高级编辑"
            }
            focus={() => first?.focus()}
            close={close}
            save={save}
            canSave={!bulkPreview().error}
            stableErrorLayout={key === "functions"}
            footerError={key === "functions"}
            errorKey={mode() !== "row" ? source() : key === "functions" ? tested() || record() : record()}
            blurBackdrop={mode() !== "bulk"}
            width={mode() === "bulk" ? 760 : key === "functions" ? 840 : undefined}
            height={
              mode() === "bulk"
                ? (windowSize().width < 650 ? 578 : 444)
                : key === "functions" ? (windowSize().width < 700 ? 588 : 490)
                  : mode() === "row" && key === "attributes" &&
                    ["select", "multiselect"].includes(record().type) ? 590
                  : mode() === "row" && key === "parameterDescriptions" ? 310 : 470
            }
          >
            <If
              when={
                mode() === "row" &&
                key === "mockFieldRules" &&
                record().apipostSource
              }
            >
              {() => (
                <View>
                  <Label wrap>
                    {record().apipostSource.matchType === "wildcard"
                      ? "Apipost 导入规则 · 通配符匹配"
                      : "Apipost 导入规则 · 精确匹配"}
                  </Label>
                  <If when={/^@(date|time|datetime|now|isoTimestamp|timestamp)(?:\(|$)/i.test(record().mock || "")}>
                    {() => <Label id="imported-date-clock" wrap>{importedDateClockHint}</Label>}
                  </If>
                </View>
              )}
            </If>
            <If
              when={mode() === "row" && key !== "functions"}
              else={
                <If
                  when={mode() === "bulk"}
                  else={
                    <If when={key !== "functions"}>
                      {() => <CodeField
                      label={caption("JSON 高级编辑")}
                      language="json"
                      bind={(v) => (first = v)}
                      value={source()}
                      change={source.set}
                      style={{ height: 260, padding: 8 }}
                      />}
                    </If>
                  }
                >
                  {() => (
                    <StatusCodeBatch
                      text={source()}
                      change={source.set}
                      bind={(v) => (first = v)}
                      codes={bulkPreview().codes}
                      error={bulkPreview().error}
                    />
                  )}
                </If>
              }
            >
              {() => (
                <Each of={formFields[key]} key={(x) => x[0]}>
                  {(f, i) => (
                    <View style={{ gap: 5 }}>
                      <If
                        when={f()[2] === "check"}
                        else={
                          <Label color={colors().secondary}>
                            {caption(f()[1])}
                          </Label>
                        }
                      >
                        {() => (
                          <SettingRow label={f()[1]}>
                            <Toggle
                              label={f()[1]}
                              checked={!!record()[f()[0]]}
                              change={(v) => update(f()[0], v)}
                            />
                          </SettingRow>
                        )}
                      </If>
                      <If when={f()[2] === "select"}>
                        {() => (
                          <Choice
                            label={caption(f()[1])}
                            value={record()[f()[0]]}
                            change={(v) => update(f()[0], v)}
                            options={options().map((value) => ({
                              value,
                              label: key === "attributes" ? caption(attributeTypeLabels[value]) : value,
                            }))}
                          />
                        )}
                      </If>
                      <If when={!["check", "select"].includes(f()[2])}>
                        {() => (
                          <Field
                            id={"resource-input-" + f()[0]}
                            label={caption(f()[1])}
                            placeholder={key === "mockFieldRules" && f()[0] === "name"
                              ? caption("留空时使用字段通配符")
                              : undefined}
                            value={String(record()[f()[0]] ?? "")}
                            change={(v) => update(f()[0], v)}
                            bind={(v) => {
                              if (i() === 0) first = v;
                            }}
                            disabled={
                              index >= 0 &&
                              ((key === "functions" && f()[0] === "name") ||
                                (key === "attributes" && f()[0] === "key"))
                            }
                            multiline={["multi", "code"].includes(f()[2])}
                            style={{
                              height: ["multi", "code"].includes(f()[2])
                                ? 70
                                : 32,
                              padding: 7,
                              fontFamily:
                                f()[2] === "code" ? codeFontFamily : uiFontFamily,
                            }}
                          />
                        )}
                      </If>
                      <If when={key === "attributes" && f()[0] === "type" &&
                        ["select", "multiselect"].includes(record().type)}>
                        {() => (
                          <AttributeOptions
                            options={record().options}
                            change={(options) => update("options", options)}
                          />
                        )}
                      </If>
                    </View>
                  )}
                </Each>
              )}
            </If>
            <If when={key === "functions"}>{functionForm}</If>
          </ProjectDialog>
        )}
      </If>
    </>
  );
}

type AttributeOption = string | { value: string; label?: string };

function AttributeOptions(p: {
  options: AttributeOption[];
  change: (options: AttributeOption[]) => void;
}) {
  function update(index: number, field: "value" | "label", text: string) {
    p.change(p.options.map((option, i) => {
      if (i !== index) return option;
      const next = typeof option === "string" ? { value: option } : { ...option };
      if (field === "label" && text === "") delete next.label;
      else next[field] = text;
      return next;
    }));
  }
  return (
    <View style={{ gap: 8 }}>
      <Label bold>{caption("选项")}</Label>
      <Each of={p.options.map((_, index) => index)} key={(index) => index}>
        {(index) => {
          const option = () => p.options[index()];
          const value = () => {
            const current = option();
            return typeof current === "string" ? current : current?.value ?? "";
          };
          const label = () => {
            const current = option();
            return typeof current === "string" ? "" : current?.label ?? "";
          };
          return (
            <View style={{ ...row, gap: 6 }}>
              <Field
                label={caption("选项值") + " " + (index() + 1)}
                placeholder={caption("选项值")}
                value={value()}
                change={(text) => update(index(), "value", text)}
                style={{ flex: 1, minWidth: 0, height: 32 }}
              />
              <Field
                label={caption("显示文本（选填）") + " " + (index() + 1)}
                placeholder={caption("显示文本（选填）")}
                value={label()}
                change={(text) => update(index(), "label", text)}
                style={{ flex: 1, minWidth: 0, height: 32 }}
              />
              <Button
                icon="close"
                title={caption("移除选项") + " " + (index() + 1)}
                onPress={() => p.change(p.options.filter((_, i) => i !== index()))}
              />
            </View>
          );
        }}
      </Each>
      <View style={row}>
        <Button
          label={caption("添加选项")}
          disabled={p.options.length >= 200}
          onPress={() => p.change([...p.options, { value: "" }])}
        />
      </View>
    </View>
  );
}

type FunctionFormProps = {
  record: RecordData;
  update: (key: string, value: string) => void;
  existing: boolean;
  bindFirst: (control: any) => void;
  test: () => void;
  testing: boolean;
  preview: string;
  failed: boolean;
  passed: boolean;
  embedded?: boolean;
};

function EmbeddedFunctionForm(p: FunctionFormProps) {
  const compact = () => windowSize().width < 640;
  const prefix = !p.existing;
  return (
    <View style={{ flexDirection: compact() ? "column" : "row", gap: 13 }}>
      <View style={{ width: compact() ? undefined : 170, gap: 7 }}>
        <Label size={12} color={colors().muted}>名称</Label>
        <View style={{ ...row, gap: 4 }}>
          <If when={prefix}>{() => <Label size={12} color={colors().muted} style={{ paddingHorizontal: 5 }}>fn_</Label>}</If>
          <Field
            id="resource-input-name" label="函数名称" disabled={p.existing}
            value={prefix ? p.record.name.slice(3) : p.record.name}
            change={(value) => p.update("name", "fn_" + value)}
            bind={p.existing ? undefined : p.bindFirst}
            style={{ flex: 1 }}
          />
        </View>
        <Label size={12} color={colors().muted}>说明</Label>
        <Field id="resource-input-description" label="说明" maxLength={8000} value={p.record.description} change={(value) => p.update("description", value)} bind={p.existing ? p.bindFirst : undefined} />
        <Label style={{ marginTop: 4 }}>验证</Label>
        <Label size={12} color={colors().muted}>输入</Label>
        <View style={{ ...row, gap: 5 }}>
          <Field id="resource-input-input" label="测试输入" value={p.record.input} change={(value) => p.update("input", value)} style={{ flex: 1 }} />
          <Button label="测试" title="测试函数" disabled={p.testing} outline onPress={p.test} />
        </View>
        <Label size={12} color={colors().muted}>输出</Label>
        <Scroll style={{ height: 55, borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius }}>
          <Label id="function-test-result" wrap color={p.failed ? colors().red : colors().secondary} style={{ padding: 7 }}>{p.testing ? "测试中…" : p.preview || (p.passed ? "（空值）" : "—")}</Label>
        </Scroll>
      </View>
      <View style={{ flex: compact() ? undefined : 1, minWidth: 0, gap: 6 }}>
        <Label size={12} color={colors().muted}>JS 代码</Label>
        <View style={{ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius, backgroundColor: colors().subtle, overflow: "hidden" }}>
          <Label size={12} color={colors().blue} style={{ padding: 9, fontFamily: codeFontFamily }}>function {p.record.name}(text) {"{"}</Label>
          <BodyEditor id="resource-input-body" label="函数主体" language="javascript" font={13} line={20} value={p.record.body} wrap style={{ height: compact() ? 107 : 248, backgroundColor: colors().bg }} styles={{}} bind={() => {}} owner={() => p.record.name} onInput={(value) => p.update("body", value)} />
          <Label size={12} color={colors().blue} style={{ padding: 9, fontFamily: codeFontFamily }}>{"}"}</Label>
        </View>
      </View>
    </View>
  );
}

function FunctionForm(p: FunctionFormProps) {
  if (p.embedded) return <EmbeddedFunctionForm {...p} />;
  const compact = () => windowSize().width < 700;
  const status = () => p.testing ? "测试中…" : p.failed ? "测试失败" : p.passed ? "测试通过" : "尚未测试";
  const statusColor = () => p.failed ? colors().red : p.passed ? colors().green : colors().secondary;
  const panel = () => ({ borderWidth: 1, borderColor: colors().line, borderRadius: cornerRadius });
  return (
    <View style={{ gap: 14 }}>
      <View style={{ ...row, gap: 12 }}>
        <View style={{ gap: 5, flex: 1, minWidth: 0 }}>
          <Label color={colors().secondary}>{caption("函数名称")}</Label>
          <Field id="resource-input-name" label={caption("函数名称")} disabled={p.existing}
            value={p.record.name} change={(value) => p.update("name", value)} bind={p.existing ? undefined : p.bindFirst}
            placeholder="fn_formatText" />
        </View>
        <View style={{ gap: 5, flex: 1.5, minWidth: 0 }}>
          <Label color={colors().secondary}>{caption("说明")}</Label>
          <Field id="resource-input-description" label={caption("说明")} maxLength={8000}
            value={p.record.description} change={(value) => p.update("description", value)}
            bind={p.existing ? p.bindFirst : undefined} />
        </View>
      </View>
      <View style={{ flexDirection: compact() ? "column" : "row", gap: 12 }}>
        <View style={{ ...panel(), flex: compact() ? undefined : 1, minWidth: 0, overflow: "hidden" }}>
          <View style={{ ...row, gap: 8, paddingHorizontal: 11, height: 34, backgroundColor: colors().subtle }}>
            <Label bold>{caption("函数主体")}</Label>
            <Label size={11} color={colors().secondary}>JavaScript</Label>
          </View>
          <BodyEditor id="resource-input-body" label="函数主体" language="javascript" font={13} line={20}
            value={p.record.body} wrap style={{ height: compact() ? 112 : 252 }}
            styles={{}} bind={() => {}} owner={() => p.record.name} onInput={(value) => p.update("body", value)} />
        </View>
        <View style={{ ...panel(), width: compact() ? undefined : 252, padding: 11, gap: 8 }}>
          <View style={{ ...row, gap: 8, justifyContent: "space-between" }}>
            <Label bold>{caption("函数验证")}</Label>
            <Label size={11} color={statusColor()}>{caption(status())}</Label>
          </View>
          <Label size={12} color={colors().secondary}>{caption("测试输入（JSON）")}</Label>
          <CodeField id="resource-input-input" label={caption("测试输入（JSON）")} language="json"
            value={p.record.input} change={(value) => p.update("input", value)}
            style={{ height: 52, padding: 7, }} />
          <View style={{ ...row, gap: 8, justifyContent: "space-between" }}>
            <Label size={12} color={colors().secondary}>{caption("测试输出")}</Label>
            <Button label={caption("测试函数")} outline disabled={p.testing} onPress={p.test} />
          </View>
          <Scroll style={{ ...panel(), height: compact() ? 54 : 75, backgroundColor: colors().subtle }}>
            <View accessibilityLiveRegion="polite" style={{ padding: 8 }}>
              <Label id="function-test-result" wrap color={statusColor()}>
                {p.preview || "—"}
              </Label>
            </View>
          </Scroll>
          <If when={p.record.apipostSource}>
            {() => <Label size={11} wrap color={colors().secondary}>{caption("导入函数遇到同步异常时返回原输入。")}</Label>}
          </If>
        </View>
      </View>
    </View>
  );
}

function StatusCodeBatch(p: {
  text: string;
  change: (text: string) => void;
  bind: (control: any) => void;
  codes: { code: string | number; label: string }[];
  error: string;
}) {
  const stacked = () => windowSize().width < 650;
  const height = () => stacked() ? 154 : 266;
  const heading = () => ({ ...row, height: 34, paddingHorizontal: 10, gap: 6 });
  const help = "每行输入一条，如 200: 请求成功。包含换行的说明可用 JSON 字符串。";
  return (
    <View style={{ flexDirection: stacked() ? "column" : "row", gap: 14 }}>
      <View style={{ flex: stacked() ? undefined : 1, minWidth: 0, gap: 6 }}>
        <View style={heading()}>
          <Label bold>{caption("输入文本")}</Label>
          <View
            testID="bulk-status-format-help"
            focusable
            accessibilityLabel={caption("批量格式说明")}
            accessibilityDescription={caption(help)}
            tooltip={<TooltipBubble text={caption(help)} wrap maxWidth={280} />}
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              alignItems: "center",
              justifyContent: "center",
            }}
            hoverStyle={{ backgroundColor: colors().hover }}
            focusVisibleStyle={{ outlineColor: colors().blue, outlineWidth: 2 }}
          >
            <Glyph name="info" size={15} />
          </View>
        </View>
        <Field
          id="bulk-status-source"
          label={caption("批量编辑错误码")}
          placeholder={caption("200: 请求成功")}
          multiline
          bind={p.bind}
          value={p.text}
          change={p.change}
          style={{
            height: height(),
            fontFamily: codeFontFamily,
            padding: 12,
            backgroundColor: colors().panel,
          }}
        />
      </View>
      <View style={{ flex: stacked() ? undefined : 1, minWidth: 0, gap: 6 }}>
        <View style={{ ...heading(), justifyContent: "space-between" }}>
          <Label bold>{caption("实时预览")}</Label>
          <If when={p.codes.length > 0}>
            {() => (
              <Label size={12} color={colors().muted}>
                {p.codes.length + " " + caption("条记录")}
              </Label>
            )}
          </If>
        </View>
        <View
          testID="bulk-status-preview"
          style={{
            height: height(),
            borderRadius: cornerRadius,
            borderWidth: 1,
            borderColor: colors().edge,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              ...row,
              gap: 12,
              height: 34,
              paddingHorizontal: 12,
              backgroundColor: colors().subtle,
              flexShrink: 0,
            }}
          >
            <Label bold style={{ flex: 1 }}>{caption("代码")}</Label>
            <Label bold style={{ flex: 2 }}>{caption("说明")}</Label>
          </View>
          <If
            when={p.codes.length > 0}
            else={
              <View accessibilityLiveRegion="polite" style={{ padding: 12 }}>
                <Label
                  id={p.error ? "bulk-status-error" : undefined}
                  wrap
                  color={p.error ? colors().red : colors().muted}
                >
                  {p.error || caption("输入后可在此核对错误码和说明。")}
                </Label>
              </View>
            }
          >
            {() => (
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <Each of={p.codes} key={(entry) => String(entry.code)}>
                  {(entry) => (
                    <View
                      style={{
                        ...row,
                        gap: 12,
                        minHeight: 34,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                      }}
                    >
                      <Label wrap style={{ flex: 1, fontFamily: codeFontFamily }}>
                        {String(entry().code)}
                      </Label>
                      <Label wrap style={{ flex: 2 }}>
                        {entry().label}
                      </Label>
                    </View>
                  )}
                </Each>
              </Scroll>
            )}
          </If>
        </View>
      </View>
    </View>
  );
}
