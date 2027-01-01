import { FormNameInput } from "./DebugFormOptions";
import { createRowDragMotion, rowPanActivation } from "./row-drag";
import { builtins, mockSuggestions } from "../../src/shared/mock-builtins.js";
import { fieldVariableOptions, fieldExamples, isFieldVariable } from "../../src/shared/mock-field-presets.js";
import { UnderlineTabs } from "./UnderlineTabs";
import {
  PagePagination,
  EmptyState,
  SearchField,
  RadioOption,
  RadioOptionGroup,
} from "./primitives";
import { codeFontFamily, uiFontFamily } from "./typography";
import { CodeField } from "./CodeEditor";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  type ViewStyle,
  type Signal,
  type JSX,
  View,
  Scroll,
  signal,
  computed,
  windowSize,
  cleanup,
} from "nsh";
import { BodyEditor } from "./BodyEditor";
import { parseErrorCodeList } from "../../src/error-codes.mjs";
import { confirmDialog } from "./ConfirmDialog";
import {
  iconSize,
  Button,
  Choice,
  DragHandle,
  Field,
  Glyph,
  Label,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { ProjectDialog } from "./ProjectDialog";
import { SettingRow, Toggle } from "./components/SettingRow";
import { ShareWindow } from "./ShareWindow";
import {
  attributeTypes,
  validateAttributeDefinitions,
  validateAttributeValues,
} from "../../src/shared/attribute-model.js";
import { validateParameterDescriptions } from "../../src/shared/parameter-description-model.js";
import type { RecordData, Workspace } from "./workspace";

export const importedDateClockHint = "Apipost 日期规则使用系统时钟，本地日期格式还取决于系统时区。";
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
    title: "智能Mock匹配",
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
      [
        item.kind === "transform" ? "参数处理" : "共享脚本",
        item.description ?? item.apipostSource?.description,
      ]
        .filter(Boolean)
        .join("\n"),
    ];
  if (key === "statusCodes") return [String(item.code), item.label];
  if (key === "attributes") return [item.label, item.key + " · " + item.type];
  if (key === "parameterDescriptions") return [item.key, item.description];
  return [
    item.name && item.name !== item.pattern ? item.name + " · " + item.pattern : item.pattern,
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
    ["label", "* 字段名"],
    ["type", "* 字段类型", "select"],
    ["description", "提示语"],
  ],
  functions: [],
  mockFieldRules: [],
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
      type: "",
      enabled: true,
      ...existing,
      options: existing?.options || [],
    };
  if (key === "mockFieldRules")
    return {
      id: crypto.randomUUID(),
      name: "",
      pattern: "",
      type: "",
      mock: "",
      ignoreCase: true,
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
    r.key = String(r.key || r.label || "").trim();
    r.label = String(r.label || "").trim();
    if (!["select", "multiselect"].includes(r.type)) delete r.options;
  }
  if (key === "statusCodes") {
    const code = String(r.code ?? "").trim(),
      numeric = Number(code);
    if (!code || !r.label?.trim()) throw Error("请输入错误码和说明");
    r.code = Number.isSafeInteger(numeric) && String(numeric) === code ? numeric : code;
    r.httpHint = !!r.httpHint;
  }
  if (key === "parameterDescriptions") {
    r.key = String(r.key || "").trim();
    r.description = r.description || "";
  }
  if (key === "mockFieldRules") {
    if (!r.pattern) throw Error("请输入字段通配符");
    if (!r.type) throw Error("请选择数据类型");
    if (!r.mock?.trim()) throw Error("请输入Mock规则");
    if (!r.exact || r.apipostSource) delete r.exact;
    const name = String(r.name ?? "").trim() || r.pattern;
    if (name.length > 200) throw Error("规则名称须为 1 至 200 个字符");
    r.name = name;
  }
  return r;
}
export type StatusCodeDraft = { original: string; items: RecordData[] };
export function ProjectResources(p: {
  statusDraft?: Signal<StatusCodeDraft | null>;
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
    const seedOptions =
      key === "attributes" &&
      name === "type" &&
      ["select", "multiselect"].includes(value) &&
      !record().options?.length;
    record.set({ ...record(), [name]: value, ...(seedOptions ? { options: ["", ""] } : {}) });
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
    if (key === "functions") {
      if (p.embeddedFunctions) next.input = "";
      if (i < 0) next.name = "fn_";
    }
    fromLibrary.set(key === "mockFieldRules" && next.mockVariable === true);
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
    if (JSON.stringify(previous || []) !== expected || JSON.stringify(rows()) !== expected)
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
    const current = () => active(stamp) && JSON.stringify(record()) === fingerprint;
    tested.set("");
    preview.set("");
    previewFailed.set(false);
    testing.set(true);
    try {
      const definition = readRecord(key, record());
      if (!definition.name || (index < 0 && definition.name === "fn_"))
        throw Error(caption("请输入函数名称"));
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
      if (!value || !Object.hasOwn(value, "value") || !Array.isArray(value.logs))
        throw Error("测试回执无效");
      tested.set(fingerprint);
      preview.set(
        (p.embeddedFunctions && typeof value.value === "string"
          ? value.value
          : JSON.stringify(value.value, null, 2)) +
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
      const result = await w.api(w.projectPath() + "/error-codes-preview", "POST", {
        source: text,
      });
      if (!active(stamp) || text !== source() || !Array.isArray(result.codes))
        throw Error("批量预览已过期，请重试");
      next = result.codes.map((r: RecordData) => ({
        ...r,
        httpHint: rows().find((item) => String(item.code) === String(r.code))?.httpHint === true,
      }));
    } else {
      if (key === "functions" && tested() !== JSON.stringify(record()))
        throw Error("请先测试当前函数代码和输入");
      const item = readRecord(key, record());
      if (key === "mockFieldRules") {
        if (fromLibrary() && isFieldVariable(item.mock)) item.mockVariable = true;
        else delete item.mockVariable;
      }
      next = [...rows()];
      if (index < 0) next.push(item);
      else next[index] = item;
    }
    await write(next, baseline);
  }
  async function saveEmbeddedFunction(dismiss: () => void) {
    submitting.set(true);
    saveError.set("");
    try {
      await save();
      dismiss();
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
      description:
        key === "functions"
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
  const fromLibrary = signal(false);
  const tab = signal("custom"),
    query = signal("");
  const smart = key === "mockFieldRules",
    codes = key === "statusCodes",
    attrs = key === "attributes";
  const builtin = () => smart && tab() === "builtin";
  const ruleList = (): RecordData[] => (builtin() ? builtins : rows());
  const visible = () =>
    ruleList()
      .map((item, index) => ({ item, index }))
      .filter(
        ({ item }) =>
          !smart ||
          [item.pattern, item.name, item.description, item.mock, item.type]
            .join(" ")
            .toLowerCase()
            .includes(query().trim().toLowerCase()),
      );
  const page = signal(1),
    pageSize = signal(10);
  const pages = () => Math.max(1, Math.ceil(visible().length / pageSize()));
  const pageRows = () => {
    const start = (Math.min(page(), pages()) - 1) * pageSize();
    return smart ? visible().slice(start, start + pageSize()) : visible();
  };
  const headers = () =>
    smart
      ? ["数据类型", "匹配方式", "匹配规则", "匹配大小写", "Mock规则", "备注"]
      : attrs
        ? ["字段名", "字段类型", "提示语", "启用"]
        : codes
          ? ["状态码", "描述"]
          : [spec.label, "说明"];
  const values = (v: RecordData) =>
    smart
      ? [
          v.type,
          v.exact || (v.apipostSource && v.apipostSource.matchType !== "wildcard")
            ? "完全匹配"
            : "通配符",
          v.pattern,
          v.ignoreCase ? "否" : "是",
          v.mock,
          v.name === v.pattern ? "" : (v.name ?? v.description),
        ]
      : attrs
        ? [v.label, attributeTypeLabels[v.type] || v.type, v.description]
        : key === "functions"
          ? [v.name, v.description ?? v.apipostSource?.description]
          : columns(key, v);
  const widths = (i: number) => ({
    flex: smart
      ? [0.8, 0.8, 1.8, 0.9, 1.4, 1][i]
      : attrs
        ? [1, 1, 2.3, 0.7][i]
        : codes && i === 1
          ? 2
          : 1,
    minWidth: 0,
  });
  const tableLine = () => ({
    ...row,
    minHeight: 40,
    paddingLeft: attrs || codes ? 6 : 10,
    paddingRight: 10,
    gap: 8,
    borderTopWidth: 1,
    borderColor: colors().line,
  });
  const actions = () => ({
    ...row,
    width: narrow() ? (smart ? 88 : 62) : smart ? ("14%" as const) : attrs ? 104 : 90,
    gap: 2,
  });
  const iconStyle = { width: 26, height: 28, paddingHorizontal: 0 };
  const buttonStyle = { height: 32, minWidth: 66 };
  const dirtyCodes = p.statusDraft ?? signal<StatusCodeDraft | null>(null);
  const codeRows = () => dirtyCodes()?.items ?? rows();
  function stage(next: RecordData[]) {
    const original = dirtyCodes()?.original ?? JSON.stringify(rows());
    dirtyCodes.set({ original, items: next });
  }
  function cell(i: number, field: string, value: string) {
    const next = codeRows().slice();
    next[i] = { ...next[i], [field]: value };
    if (i === next.length - 1 && !String(next[i].code ?? "") && !next[i].label) next.pop();
    stage(next);
  }
  async function applyCodes() {
    const draft = dirtyCodes();
    if (!draft) return;
    await write(
      draft.items.map((v) => readRecord("statusCodes", v)),
      draft.original,
    );
    if (dirtyCodes() === draft) dirtyCodes.set(null);
  }
  const add = () => (
    <Button
      id={"new-" + key}
      label={caption(key === "parameterDescriptions" ? spec.add : "新建")}
      title={caption(spec.add)}
      primary
      style={buttonStyle}
      bind={(v) => (addButton = v)}
      onPress={() => edit("row")}
    />
  );
  const list = () => (
    <View style={{ gap: 16 }}>
      <View
        style={{ ...row, minHeight: 32, gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}
      >
        <If when={!p.embeddedFunctions}>
          {() => (
            <Label id="project-section-heading" size={18} bold style={{ flex: 1, minWidth: 100 }}>
              {caption(spec.title)}
            </Label>
          )}
        </If>
        <If when={codes && dirtyCodes()}>
          {() => (
            <Button
              label="撤销更改"
              disabled={w.lifecycle()}
              onPress={() => dirtyCodes.set(null)}
            />
          )}
        </If>
        <If when={key === "parameterDescriptions"}>
          {() => (
            <Button
              title={caption("JSON 高级编辑")}
              icon="more"
              disabled={!!dirtyCodes()}
              bind={(v) => (jsonButton = v)}
              onPress={() => edit("json", -1, jsonButton)}
            />
          )}
        </If>
        <If when={codes}>
          {() => (
            <>
              <Button
                id="bulk-status-codes"
                label={caption("批量编辑")}
                outline
                style={{ ...buttonStyle, minWidth: 90 }}
                disabled={!!dirtyCodes()}
                bind={(v) => (bulkButton = v)}
                onPress={() => edit("bulk", -1, bulkButton)}
              />
              <Button
                id="save-status-codes"
                label={caption("保存")}
                primary
                style={buttonStyle}
                disabled={w.lifecycle()}
                onPress={() => w.act(applyCodes)}
              />
            </>
          )}
        </If>
        <If when={!codes && !smart}>{add}</If>
      </View>
      <If
        when={
          smart &&
          rows().some(
            (v) =>
              v.apipostSource &&
              /^@(date|time|datetime|now|isoTimestamp|timestamp)(?:\(|$)/i.test(v.mock),
          )
        }
      >
        {() => <Label wrap>{importedDateClockHint}</Label>}
      </If>
      <If when={smart}>
        {() => (
          <>
            <View
              style={{
                backgroundColor: colors().panel,
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: cornerRadius,
              }}
            >
              <Label wrap color={colors().secondary} style={{ lineHeight: 26 }}>
                智能Mock说明：当接口设计的返回响应（或数据模型）里的字段未配置Mock规则时，系统会自动使用智能Mock规则生成数据。自定义规则优先于内置规则，同类规则按列表顺序匹配。
              </Label>
            </View>
            <UnderlineTabs
              label="匹配规则"
              items={[
                { key: "custom", label: "自定义规则" },
                { key: "builtin", label: "内置规则" },
              ]}
              value={tab()}
              onChange={(v) => {
                page.set(1);
                tab.set(v);
                query.set("");
              }}
              height={40}
              gap={0}
              tabPadding={8}
              fontSize={14}
            />
            <View
              style={{
                ...row,
                marginVertical: -4,
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <SearchField
                label="搜索匹配规则"
                placeholder="搜索匹配规则"
                value={query()}
                change={(v) => {
                  page.set(1);
                  query.set(v);
                }}
                style={{ width: 240 }}
              />
              <If when={builtin()} else={add()}>
                {() => (
                  <View style={{ ...row, gap: 10 }}>
                    <Label>开启内置匹配规则</Label>
                    <Toggle
                      compact
                      label="启用内置规则"
                      checked={!!w.project()?.settings?.smartMockBuiltins}
                      disabled={w.lifecycle()}
                      change={(v) =>
                        w.act(() => w.commitProjectField("smartMockBuiltins", "settings", () => v))
                      }
                    />
                  </View>
                )}
              </If>
            </View>
          </>
        )}
      </If>
      <View
        style={{
          borderWidth: 1,
          borderColor: colors().line,
          borderRadius: cornerRadius,
          overflow: "hidden",
        }}
      >
        <View style={{ ...tableLine(), paddingLeft: attrs || codes ? 30 : 10, borderTopWidth: 0 }}>
          <Each of={headers()}>
            {(h, i) => (
              <Label
                wrap
                color={colors().muted}
                style={{ ...widths(i()), paddingLeft: codes ? 14 : 0 }}
              >
                {caption(h())}
              </Label>
            )}
          </Each>
          <If when={!builtin()}>
            {() => (
              <Label color={colors().muted} style={{ width: actions().width }}>
                {caption("操作")}
              </Label>
            )}
          </If>
        </View>
        <If when={codes}>
          {() => (
            <Each of={[...codeRows(), {}]} key={(_, i) => i}>
              {(item, i) => (
                <SortableRow
                  items={codeRows()}
                  index={i()}
                  id="status-code-drag-"
                  label="拖动状态码"
                  change={stage}
                  disabled={w.lifecycle()}
                  style={tableLine()}
                >
                  <Field
                    id={"status-code-" + i()}
                    cell
                    label="状态码"
                    value={String(item().code ?? "")}
                    change={(v) => cell(i(), "code", v)}
                    disabled={w.lifecycle()}
                    style={widths(0)}
                  />
                  <Field
                    id={"status-description-" + i()}
                    cell
                    label="描述"
                    placeholder="请描述下状态码含义"
                    value={item().label ?? ""}
                    change={(v) => cell(i(), "label", v)}
                    disabled={w.lifecycle()}
                    style={widths(1)}
                  />
                  <View style={actions()}>
                    <If when={i() < codeRows().length}>
                      {() => (
                        <>
                          <Button
                            title="删除"
                            icon="delete"
                            hoverColor={colors().red}
                            size={iconSize.compact}
                            style={iconStyle}
                            disabled={w.lifecycle()}
                            onPress={() => stage(codeRows().filter((_, n) => n !== i()))}
                          />
                          <Button
                            title="编辑错误码"
                            icon="edit"
                            size={14}
                            style={iconStyle}
                            disabled={!!dirtyCodes()}
                            onPress={() => edit("row", i())}
                          />
                        </>
                      )}
                    </If>
                  </View>
                </SortableRow>
              )}
            </Each>
          )}
        </If>
        <If when={!codes && !visible().length}>
          {() => (
            <EmptyState
              title={caption("暂无数据")}
              icon="body-empty"
              iconSize={38}
              iconColor={colors().edge}
              titleColor={colors().muted}
              style={{
                height: 168,
                paddingVertical: 0,
                justifyContent: "center",
                borderTopWidth: 1,
                borderColor: colors().line,
              }}
            />
          )}
        </If>
        <If when={!codes}>
          {() => (
            <Each of={pageRows()} key={(x) => x.index}>
              {(entry) => {
                const item = () => entry().item,
                  i = () => entry().index;
                let button: any;
                const enabled = () => (
                  <Toggle
                    compact
                    label={attrs ? "启用接口属性" : "启用字段规则"}
                    checked={item().enabled !== false}
                    disabled={w.lifecycle()}
                    change={(enabled) =>
                      w.act(() =>
                        write(
                          rows().map((v, n) => (n === i() ? { ...v, enabled } : v)),
                          JSON.stringify(rows()),
                        ),
                      )
                    }
                  />
                );
                return (
                  <SortableRow
                    items={rows()}
                    index={i()}
                    id="attribute-row-drag-"
                    label="拖动接口属性"
                    sortable={attrs}
                    disabled={w.lifecycle()}
                    change={(next) => w.act(() => write(next, JSON.stringify(rows())))}
                    style={{ ...tableLine(), paddingVertical: 4 }}
                    hoverStyle={{ backgroundColor: colors().subtle }}
                  >
                    <Each of={values(item())}>
                      {(value, n) => (
                        <Label wrap color={colors().secondary} style={widths(n())}>
                          {String(value() ?? "")}
                        </Label>
                      )}
                    </Each>
                    <If when={attrs}>{() => <View style={widths(3)}>{enabled()}</View>}</If>
                    <If when={!builtin()}>
                      {() => (
                        <View style={actions()}>
                          <If when={smart}>{enabled}</If>
                          <Button
                            icon="edit"
                            size={14}
                            title={caption("编辑")}
                            style={iconStyle}
                            bind={(v) => (button = v)}
                            onPress={() => edit("row", i(), button)}
                          />
                          <Button
                            icon="delete"
                            hoverColor={colors().red}
                            size={iconSize.compact}
                            title={caption("删除")}
                            style={iconStyle}
                            onPress={() => w.act(() => remove(i()))}
                          />
                        </View>
                      )}
                    </If>
                  </SortableRow>
                );
              }}
            </Each>
          )}
        </If>
      </View>
      <If when={smart && visible().length > 0}>
        {() => (
          <PagePagination
            id="mock-pagination"
            itemIdPrefix="mock-page"
            centered
            page={Math.min(page(), pages())}
            totalItems={visible().length}
            totalPages={pages()}
            onChange={page.set}
            trailing={
              <Choice
                label="每页规则数"
                bordered
                value={String(pageSize())}
                options={[10, 20, 50, 100].map((size) => ({
                  label: size + " 条/页",
                  value: String(size),
                }))}
                change={(v) => {
                  pageSize.set(Number(v));
                  page.set(1);
                }}
              />
            }
          />
        )}
      </If>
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
              submit="close"
              close={() => p.closeManager?.()}
              locked={w.lifecycle()}
            >
              {list()}
            </ShareWindow>
          )}
        </If>
      ) : (
        list()
      )}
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
            submit={saveEmbeddedFunction}
          >
            {functionForm()}
            <If when={saveError()}>
              {() => (
                <Label id="project-form-error" wrap color={colors().red}>
                  {saveError()}
                </Label>
              )}
            </If>
          </ShareWindow>
        )}
      </If>
      <If when={!p.embeddedFunctions && mode()}>
        {() => (
          <ProjectDialog
            title={
              mode() === "row"
                ? attrs || smart
                  ? spec.title
                  : index < 0
                    ? spec.add
                    : "编辑" + spec.title
                : mode() === "bulk"
                  ? "批量编辑"
                  : "JSON 高级编辑"
            }
            focus={
              mode() === "json" || key === "parameterDescriptions"
                ? () => first?.focus()
                : undefined
            }
            close={close}
            save={save}
            canSave={!bulkPreview().error}
            stableErrorLayout={key === "functions"}
            footerError={key === "functions"}
            errorKey={
              mode() !== "row" ? source() : key === "functions" ? tested() || record() : record()
            }
            blurBackdrop={mode() !== "bulk"}
            settingsForm
            width={
              mode() === "bulk" || key === "functions"
                ? Math.min(1040, Math.max(720, Math.round(windowSize().width * 0.6)))
                : 520
            }
            height={
              mode() === "bulk"
                ? windowSize().width < 650
                  ? 578
                  : largeFormHeight()
                : key === "functions"
                  ? windowSize().width < 640
                    ? 680
                    : largeFormHeight()
                  : mode() === "row" &&
                      key === "attributes" &&
                      ["select", "multiselect"].includes(record().type)
                    ? 391 + 46 * Math.min(6, record().options.length)
                    : attrs && mode() === "row"
                      ? 359
                      : smart
                        ? record().apipostSource
                          ? 530
                          : 472
                        : mode() === "row" && key === "parameterDescriptions"
                          ? 310
                          : 470
            }
          >
            <If when={mode() === "row" && key === "mockFieldRules" && record().apipostSource}>
              {() => (
                <View>
                  <Label wrap>
                    {record().apipostSource.matchType === "wildcard"
                      ? "Apipost 导入规则 · 通配符匹配"
                      : "Apipost 导入规则 · 精确匹配"}
                  </Label>
                  <If
                    when={/^@(date|time|datetime|now|isoTimestamp|timestamp)(?:\(|$)/i.test(
                      record().mock || "",
                    )}
                  >
                    {() => (
                      <Label id="imported-date-clock" wrap>
                        {importedDateClockHint}
                      </Label>
                    )}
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
                      {() => (
                        <CodeField
                          label={caption("JSON 高级编辑")}
                          language="json"
                          bind={(v) => (first = v)}
                          value={source()}
                          change={source.set}
                          style={{ height: 260, padding: 8 }}
                        />
                      )}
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
                    <View
                      style={{
                        gap: attrs ? 12 : 5,
                        marginBottom: attrs && f()[0] !== "description" ? 11 : 0,
                      }}
                    >
                      <If
                        when={f()[2] === "check"}
                        else={
                          <View style={row}>
                            <If when={f()[1].startsWith("*")}>
                              {() => <Label color={colors().red}>* </Label>}
                            </If>
                            <Label color={colors().secondary}>
                              {caption(f()[1].replace("* ", ""))}
                            </Label>
                          </View>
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
                              id={attrs ? "attribute-field-type" : undefined}
                            bordered
                            style={{ height: 32 }}
                            label={caption(f()[1])}
                            value={record()[f()[0]]}
                            change={(v) => update(f()[0], v)}
                            displayValue={attrs && !record().type ? "请输入字段类型" : undefined}
                            options={[
                              ...attributeTypes.map((value) => ({
                                value,
                                label: caption(attributeTypeLabels[value]),
                              })),
                            ]}
                          />
                        )}
                      </If>
                      <If when={!["check", "select"].includes(f()[2])}>
                        {() => (
                          <Field
                            id={"resource-input-" + f()[0]}
                            label={caption(f()[1].replace("* ", ""))}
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
                              height: ["multi", "code"].includes(f()[2]) ? 70 : attrs ? 34 : 32,
                              padding: 7,
                              fontFamily: f()[2] === "code" ? codeFontFamily : uiFontFamily,
                            }}
                          />
                        )}
                      </If>
                      <If
                        when={
                          key === "attributes" &&
                          f()[0] === "type" &&
                          ["select", "multiselect"].includes(record().type)
                        }
                      >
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
            <If when={mode() === "row" && smart}>
              {() => (
                <MockRuleForm
                  w={w}
                  record={record()}
                  change={update}
                  library={fromLibrary()}
                  chooseLibrary={fromLibrary.set}
                  bind={(v) => (first = v)}
                />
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

function SortableRow<T>(p: {
  items: T[];
  index: number;
  id: string;
  label: string;
  sortable?: boolean;
  disabled?: boolean;
  gap?: number;
  change: (items: T[]) => void;
  style: ViewStyle;
  hoverStyle?: ViewStyle;
  children: JSX.Element;
}) {
  const motion = createRowDragMotion(),
    moving = signal(false);
  let height = 40;
  function move(delta: number) {
    const from = p.index,
      to = Math.max(0, Math.min(p.items.length - 1, from + delta));
    if (p.disabled || from >= p.items.length || from === to) return;
    const next = p.items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    p.change(next);
  }
  return (
    <View
      onLayout={(e) => {
        height = e.bounds.size.height || 40;
      }}
      style={{
        ...p.style,
        ...(p.sortable === false
          ? {}
          : { zIndex: moving() ? 2 : 0, transform: [{ translateY: motion.pan.y }] }),
      }}
      hoverStyle={p.hoverStyle}
    >
      <If when={p.sortable !== false}>
        {() => (
          <If when={p.index < p.items.length} else={<View style={{ width: 16 }} />}>
            {() => (
              <View
                role="button"
                focusable
                testID={p.id + p.index}
                accessibilityLabel={p.label + " " + (p.index + 1)}
                pan={motion.pan}
                panActivation={rowPanActivation}
                onPanStart={() => moving.set(true)}
                onPanEnd={(e) => {
                  moving.set(false);
                  motion.reset(false);
                  if (!e.cancelled) move(Math.round(e.translation.y / (height + (p.gap ?? 0))));
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowDown")
                    move(e.key === "ArrowUp" ? -1 : 1);
                }}
                style={{
                  width: 16,
                  height: 34,
                  justifyContent: "center",
                  alignItems: "center",
                  cursor: "grab",
                }}
                focusVisibleStyle={{ outlineWidth: 1, outlineColor: colors().blue }}
              >
                <DragHandle />
              </View>
            )}
          </If>
        )}
      </If>
      {p.children}
    </View>
  );
}
function AttributeOptions(p: {
  options: AttributeOption[];
  change: (options: AttributeOption[]) => void;
}) {
  const optionGap = 12;
  const showLabels = signal(p.options.some((o) => typeof o !== "string" && !!o.label));
  function update(index: number, field: "value" | "label", text: string) {
    p.change(
      p.options.map((option, i) => {
        if (i !== index) return option;
        const next = typeof option === "string" ? { value: option } : { ...option };
        if (field === "label" && text === "") delete next.label;
        else next[field] = text;
        return next;
      }),
    );
  }
  return (
    <View style={{ gap: optionGap, marginTop: 8, marginBottom: -20 }}>
      <Each of={p.options.map((_, index) => index)} key={(index) => index}>
        {(index) => {
          const option = () => p.options[index()];
          const value = () => {
            const current = option();
            return typeof current === "string" ? current : (current?.value ?? "");
          };
          const label = () => {
            const current = option();
            return typeof current === "string" ? "" : (current?.label ?? "");
          };
          return (
            <SortableRow
              items={p.options}
              index={index()}
              id="attribute-drag-"
              label="拖动选项"
              gap={optionGap}
              change={p.change}
              style={{ ...row, gap: 6 }}
            >
              <Field
                label={caption("选项值") + " " + (index() + 1)}
                value={value()}
                change={(text) => update(index(), "value", text)}
                style={{ flex: 1, minWidth: 0, height: 34 }}
              />
              <If when={showLabels()}>
                {() => (
                  <Field
                    label={caption("显示文本（选填）") + " " + (index() + 1)}
                    placeholder={caption("显示文本（选填）")}
                    value={label()}
                    change={(text) => update(index(), "label", text)}
                    style={{ flex: 1, minWidth: 0, height: 34 }}
                  />
                )}
              </If>
              <Button
                icon="delete"
                size={14}
                style={{ width: 26, height: 30, paddingHorizontal: 0 }}
                title={caption("移除选项") + " " + (index() + 1)}
                onPress={() => p.change(p.options.filter((_, i) => i !== index()))}
              />
            </SortableRow>
          );
        }}
      </Each>
      <View style={row}>
        <Button
          title={caption("添加选项")}
          icon="add"
          size={14}
          label={caption("添加新选项")}
          disabled={p.options.length >= 200}
          onPress={() => p.change([...p.options, { value: "" }])}
        />
        <Button
          title="编辑显示文本"
          icon="more"
          pressed={showLabels()}
          onPress={() => showLabels.set(!showLabels())}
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

function FunctionForm(p: FunctionFormProps) {
  const compact = () => windowSize().width < 640;
  const prefix = !p.existing;
  return (
    <View style={{ flexDirection: compact() ? "column" : "row", gap: 12 }}>
      <View style={{ width: compact() ? undefined : 170, gap: 7 }}>
        <Label size={p.embedded ? 12 : 14} color={colors().muted}>
          名称
        </Label>
        <View style={{ ...row, gap: 0, borderWidth: 1, borderColor: colors().line }}>
          <If when={prefix}>
            {() => (
              <Label
                size={12}
                color={colors().muted}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  backgroundColor: colors().subtle,
                }}
              >
                fn_
              </Label>
            )}
          </If>
          <Field
            id="resource-input-name"
            cell
            label="函数名称"
            disabled={p.existing}
            value={prefix ? p.record.name.slice(3) : p.record.name}
            change={(value) => p.update("name", (prefix ? "fn_" : "") + value)}
            bind={p.existing ? undefined : p.bindFirst}
            style={{ flex: 1 }}
          />
        </View>
        <Label
          size={p.embedded ? 12 : 14}
          style={{ marginTop: p.embedded ? 0 : 10 }}
          color={colors().muted}
        >
          说明
        </Label>
        <Field
          id="resource-input-description"
          style={{ height: 34 }}
          label="说明"
          maxLength={8000}
          value={p.record.description}
          change={(value) => p.update("description", value)}
          bind={p.existing ? p.bindFirst : undefined}
        />
        <Label style={{ marginTop: p.embedded ? 4 : 9, marginBottom: p.embedded ? 0 : 5 }}>
          验证
        </Label>
        <Label size={p.embedded ? 12 : 14} color={colors().muted}>
          {p.embedded ? "输入" : "输入（JSON）"}
        </Label>
        <View style={{ ...row, gap: 8 }}>
          <Field
            id="resource-input-input"
            label="测试输入"
            value={p.record.input}
            change={(value) => p.update("input", value)}
            style={{ flex: 1, minWidth: 0, height: 34 }}
          />
          <Button
            label={p.embedded ? "测试" : "测试函数"}
            title="测试函数"
            style={{ height: 32, minWidth: 66, paddingHorizontal: 4 }}
            disabled={p.testing}
            outline
            onPress={p.test}
          />
        </View>
        <Label size={p.embedded ? 12 : 14} color={colors().muted}>
          输出
        </Label>
        <Scroll
          style={{
            height: p.embedded ? 55 : 34,
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
          }}
        >
          <Label
            id="function-test-result"
            wrap
            color={p.failed ? colors().red : colors().secondary}
            style={{ padding: 7 }}
          >
            {p.testing ? "测试中…" : p.preview || (p.passed ? "（空值）" : "—")}
          </Label>
        </Scroll>
        <If when={p.record.apipostSource}>
          {() => (
            <Label size={11} wrap color={colors().secondary}>
              导入函数遇到同步异常时返回原输入。
            </Label>
          )}
        </If>
      </View>
      <View style={{ flex: compact() ? undefined : 1, minWidth: 0, gap: 6 }}>
        <Label size={p.embedded ? 12 : 14} color={colors().muted}>
          JS代码
        </Label>
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius,
            backgroundColor: p.embedded ? colors().subtle : colors().soft,
            overflow: "hidden",
          }}
        >
          <Label size={12} color={colors().blue} style={{ padding: 9, fontFamily: codeFontFamily }}>
            function {p.record.name}(text) {"{"}
          </Label>
          <BodyEditor
            id="resource-input-body"
            label="函数主体"
            language="javascript"
            font={13}
            line={20}
            value={p.record.body}
            wrap
            style={{
              height: compact()
                ? 107
                : p.embedded
                  ? 248
                  : Math.max(145, Math.min(largeFormHeight(), windowSize().height - 24) - 218),
              backgroundColor: colors().bg,
            }}
            styles={{}}
            bind={() => {}}
            owner={() => p.record.name}
            onInput={(value) => p.update("body", value)}
          />
          <Label size={12} color={colors().blue} style={{ padding: 9, fontFamily: codeFontFamily }}>
            {"}"}
          </Label>
        </View>
      </View>
    </View>
  );
}

function largeFormHeight() {
  return Math.min(840, Math.max(480, Math.round(windowSize().height * 0.8)));
}

const fieldSuggestions = [
  ...fieldExamples,
  ...mockSuggestions.filter((item) => !fieldExamples.some(
    (example) => example.key.replaceAll(" ", "") === item.key.replaceAll(" ", ""),
  )),
];

function MockRuleForm(p: {
  w: Workspace;
  record: RecordData;
  change: (field: string, value: any) => void;
  library: boolean;
  chooseLibrary: (v: boolean) => void;
  bind: (v: any) => void;
}) {
  const r = () => p.record;
  let variableDraft = p.library ? r().mock : "";
  let expressionDraft = p.library ? "" : r().mock;
  const libraryOptions = () => {
    const type = r().type;
    const values =
      type === "boolean"
        ? ["@boolean()"]
        : builtins.filter((item) => !type || item.type === type).map((item) => item.mock);
    return [...fieldVariableOptions, ...Array.from(new Set(values), (value) => ({ label: value, value }))];
  };
  const suggestions = () => {
    if (!r().apipostSource) return fieldSuggestions;
    // Imported rules use a separate, restricted expression parser.
    const allowed =
      r().type === "string"
        ? /^@(guid|uuid|word|string|pick)\(/
        : r().type === "number"
          ? /^@(natural|integer|float)\(/
          : /^@(natural|integer)\(/;
    return mockSuggestions.filter((item) => allowed.test(item.key));
  };
  const exact = () =>
    r().apipostSource ? r().apipostSource.matchType !== "wildcard" : !!r().exact;
  const field = (label: string, child: JSX.Element) => (
    <View style={{ ...row, gap: 8, flexWrap: "wrap", minHeight: 34 }}>
      <View style={{ ...row, width: 112 }}>
        <Label>{label.replace(" *", "")}</Label>
        <If when={label.endsWith("*")}>{() => <Label color={colors().red}>*</Label>}</If>
      </View>
      <View style={{ flex: 1, minWidth: 150 }}>{child}</View>
    </View>
  );
  const radio = (
    label: string,
    items: string[],
    selected: () => string,
    select: (v: string) => void,
  ) => (
    <RadioOptionGroup label={label} style={{ gap: 16, flexWrap: "wrap" }}>
      <Each of={items}>
        {(v) => (
          <RadioOption
            style={{ paddingHorizontal: 0 }}
            label={v()}
            checked={selected() === v()}
            onSelect={() => select(v())}
          />
        )}
      </Each>
    </RadioOptionGroup>
  );
  const input = (key: string, label: string) => (
    <Field
      id={"resource-input-" + key}
      label={label}
      value={r()[key] || ""}
      change={(v) => p.change(key, v)}
      bind={key === "pattern" ? p.bind : undefined}
      style={{ height: 34 }}
    />
  );
  return (
    <View style={{ gap: 18 }}>
      {field(
        "数据类型 *",
        radio(
          "数据类型",
          r().apipostSource
            ? ["string", "number", "integer"]
            : ["string", "number", "boolean", "integer"],
          () => r().type,
          (v) => {
            p.change("type", v);
            if (p.library && !libraryOptions().some((o) => o.value === r().mock))
              p.change("mock", "");
          },
        ),
      )}
      {field(
        "匹配方式",
        radio(
          "匹配方式",
          ["通配符", "完全匹配"],
          () => (exact() ? "完全匹配" : "通配符"),
          (v) => {
            if (!r().apipostSource) return p.change("exact", v === "完全匹配");
            const source = { ...r().apipostSource };
            if (v === "通配符") source.matchType = "wildcard";
            else delete source.matchType;
            p.change("apipostSource", source);
          },
        ),
      )}
      {field("匹配规则 *", input("pattern", "匹配规则"))}
      {field(
        "匹配大小写",
        <Toggle
          compact
          label="匹配大小写"
          checked={!r().ignoreCase}
          change={(v) => p.change("ignoreCase", !v)}
        />,
      )}
      {field(
        "Mock规则 *",
        radio(
          "Mock规则",
          r().apipostSource ? ["Mock.js"] : ["Mock.js", "内置规则"],
          () => (p.library ? "内置规则" : "Mock.js"),
          (v) => {
            const library = v === "内置规则";
            if (library === p.library) return;
            if (p.library) variableDraft = r().mock;
            else expressionDraft = r().mock;
            p.chooseLibrary(library);
            p.change("mock", library
              ? libraryOptions().some((entry) => entry.value === variableDraft) ? variableDraft : ""
              : expressionDraft);
          },
        ),
      )}
      {field(
        "",
        <If
          when={p.library}
          else={
            <FormNameInput
              w={p.w}
              suggestions={suggestions()}
              id="resource-input-mock"
              label="Mock规则"
              value={r().mock || ""}
              change={(v) => p.change("mock", v)}
              style={{ height: 34 }}
            />
          }
        >
          {() => (
            <Choice
              id="resource-mock-library"
              inlineHelp optionHeight={48} popupRows={6}
              bordered
              label="内置规则"
              customNames
              displayValue={r().mock || caption("请选择")}
              value={r().mock}
              options={libraryOptions()}
              change={(v) => p.change("mock", v)}
            />
          )}
        </If>,
      )}
      {field("备注", input("name", "备注"))}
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
  const height = () =>
    stacked() ? 154 : Math.max(140, Math.min(largeFormHeight(), windowSize().height - 24) - 154);
  const heading = () => ({
    ...row,
    height: 35,
    paddingHorizontal: 6,
    gap: 4,
    borderWidth: 1,
    borderColor: colors().line,
  });
  const help = "每行输入一条，如 200: 请求成功。包含换行的说明可用 JSON 字符串。";
  return (
    <View style={{ flexDirection: stacked() ? "column" : "row", gap: 12 }}>
      <View style={{ flex: stacked() ? undefined : 1, minWidth: 0, gap: 0 }}>
        <View style={heading()}>
          <Label color={colors().secondary}>{caption("输入Key-Value")}</Label>
          <View
            testID="bulk-status-format-help"
            focusable
            accessibilityLabel={caption("批量格式说明")}
            accessibilityDescription={caption(help)}
            tooltip={<TooltipBubble text={caption(help)} />}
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
            <Glyph name="info" size={iconSize.inline} />
          </View>
        </View>
        <CodeField
          lineNumbers
          id="bulk-status-source"
          label={caption("批量编辑错误码")}
          placeholder={caption("200: 请求成功")}
          bind={p.bind}
          value={p.text}
          change={p.change}
          style={{
            height: height(),
            borderRadius: 0,
            padding: 4,
            backgroundColor: colors().bg,
          }}
        />
      </View>
      <View style={{ flex: stacked() ? undefined : 1, minWidth: 0, gap: 0 }}>
        <View style={{ ...heading(), justifyContent: "space-between" }}>
          <Label color={colors().secondary}>{caption("预览")}</Label>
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
            borderRadius: 0,
            borderWidth: 1,
            borderColor: colors().edge,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              ...row,
              gap: 12,
              height: 37,
              paddingHorizontal: 8,
              borderBottomWidth: 1,
              borderColor: colors().line,
              flexShrink: 0,
            }}
          >
            <Label color={colors().secondary} style={{ flex: 1 }}>
              {caption("状态码")}
            </Label>
            <Label color={colors().secondary} style={{ flex: 1 }}>
              {caption("描述")}
            </Label>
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
                        minHeight: 38,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        borderBottomWidth: 1,
                        borderColor: colors().line,
                      }}
                    >
                      <Label wrap style={{ flex: 1, fontFamily: codeFontFamily }}>
                        {String(entry().code)}
                      </Label>
                      <Label wrap style={{ flex: 1 }}>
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
