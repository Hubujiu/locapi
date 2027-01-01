import { createRowDragMotion, rowPanActivation } from "./row-drag";
import { SettingRow } from "./components/SettingRow";
import {
  cleanup,
  Clipboard,
  Scroll,
  signal,
  View,
  type Bounds,
  type ViewRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import { workspaceMockURL } from "../../src/shared/mock-target.js";
import { editLinkedMockDefinition } from "../../src/shared/mock-definition-edit.js";
import {
  autoMockResponse,
  customMockResponse,
  editableMockConfig,
  mockDefinitionChoices,
  mockExampleChoices,
  mockResponseKey,
  mockResponseStructure,
} from "../../src/shared/mock-workspace-model.js";
import {
  Button,
  Choice,
  DragHandle,
  Field,
  Label,
  Toggle,
  TooltipBubble,
  caption,
  colors,
  row,
} from "./controls";
import { confirmDialog } from "./ConfirmDialog";
import { Badge, RadioOption, RadioOptionGroup, type SemanticTone } from "./primitives";
import {
  MockConditions,
  MockHoverAction,
  mockBorder,
  mockChoices,
} from "./MockConditions";
import { MockExpectation } from "./MockExpectation";
import { SegmentedTabs } from "./SegmentedTabs";
import { ResponseExampleDialog } from "./ResponseExampleDialog";
import { ShareWindow } from "./ShareWindow";
import { MockResponseEditor } from "./MockResponseEditor";
import { NewMockExpectation } from "./NewMockExpectation";
import { editResponseExample } from "../../src/shared/response-example.js";
import { isJsonResponseType } from "../../src/shared/response-media.js";
import type { RecordData, Workspace } from "./workspace";

const tabs = [
  { key: "structure", label: "数据结构", id: "mock-tab-structure" },
  { key: "settings", label: "设置", id: "mock-tab-settings" },
];
export const projectDefaults = {
  engine: "mockjs",
  includeId: true,
  priority: "schema",
  status: "fixed",
};
const initial = {
  id: "initial",
  name: "触发条件",
  enabled: true,
  conditions: [],
  response: autoMockResponse,
};
const card = () => ({
  ...mockBorder(),
  backgroundColor: colors().bg,
  overflow: "hidden" as const,
});
const cardHeader = () => ({
  ...row,
  flexWrap: "wrap" as const,
  backgroundColor: colors().subtle,
  paddingHorizontal: 8,
  paddingVertical: 3,
  gap: 6,
  minHeight: 37,
});

function BranchBadge(p: { kind: "if" | "else if" | "else" | "默认"; dark: boolean }) {
  const tone = (): SemanticTone =>
    p.kind === "if" ? "info" : p.kind === "else if" ? "ai" : p.kind === "else" ? "success" : "neutral";
  return <Badge label={p.kind} tone={tone()} />;
}

function ProjectMockSettings(p: {
  current: RecordData;
  close: () => void;
  saved: (settings: RecordData) => Promise<void>;
}) {
  const form = signal({ ...projectDefaults, ...p.current }),
    busy = signal(false),
    error = signal("");
  function set(patch: RecordData) {
    form.set({ ...form(), ...patch });
  }
  async function save(dismiss: () => void) {
    if (busy()) return;
    busy.set(true);
    error.set("");
    try {
      await p.saved(form());
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  }
  return (
    <ShareWindow
      title="项目 Mock 设置"
      width={560}
      height={418}
      form
      locked={busy()}
      action="确定"
      submit={save}
      close={p.close}
    >
      <Label size={12} wrap color={colors().amberInk}>
        {caption("保存后将在当前项目中立即生效。")}
      </Label>
      <SettingRow compact label="Mock 引擎">
        <Label>Mock.js</Label>
      </SettingRow>
      <SettingRow compact label="Mock 地址中显示接口 ID">
        <Toggle
          label="Mock 地址中显示接口 ID"
          checked={form().includeId}
          change={(includeId) => set({ includeId })}
        />
      </SettingRow>
      <SettingRow compact label="默认 Mock 方式">
        <RadioOptionGroup label="默认 Mock 方式">
          <RadioOption label="数据结构优先" checked={form().priority === "schema"}
            disabled={busy()} onSelect={() => set({ priority: "schema" })} />
          <RadioOption label="响应示例值优先" checked={form().priority === "example"}
            disabled={busy()} onSelect={() => set({ priority: "example" })} />
        </RadioOptionGroup>
      </SettingRow>
      <SettingRow compact label="状态码返回方式">
        <RadioOptionGroup label="状态码返回方式">
          <RadioOption label="默认 200" checked={form().status === "fixed"}
            disabled={busy()} onSelect={() => set({ status: "fixed" })} />
          <RadioOption label="跟随期望状态码" checked={form().status === "expected"}
            disabled={busy()} onSelect={() => set({ status: "expected" })} />
        </RadioOptionGroup>
      </SettingRow>
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}

function ResponseChoice(p: {
  request: RecordData;
  value: RecordData;
  change: (response: RecordData) => void;
  id: string;
  summary?: string;
}) {
  const creating = signal(false);
  const options = () => [
    { value: "defined-group", label: caption("引用已定义期望"), disabled: true },
    { value: "auto", label: "默认返回期望", response: autoMockResponse },
    ...mockDefinitionChoices(p.request),
    ...mockExampleChoices(p.request),
    { value: "custom-group", label: caption("自定义期望"), disabled: true },
    {
      value: "custom",
      label:
        p.value.kind === "custom"
          ? p.value.name || "自定义期望"
          : "新建响应期望",
      response: customMockResponse(),
    },
  ];
  return (
    <View style={{ ...row, gap: 7, minWidth: 0, flex: p.summary ? 1 : undefined }}>
      <If when={!p.summary}>{() => <Label>{caption("返回期望")}</Label>}</If>
      <Choice
        id={"mock-expectation-" + p.id}
        customNames label="返回期望"
        value={mockResponseKey(p.value)}
        displayValue={p.summary}
        valueTooltip={p.summary}
        options={options()}
        style={{ ...(p.summary ? {} : mockBorder()), flex: 1, minWidth: 0,
          maxWidth: p.summary ? 230 : 315, height: p.summary ? 30 : 33 }}
        change={(input) => {
          if (input === "custom") return creating.set(true);
          const option = options().find((entry) => entry.value === input);
          if (option?.response && input !== mockResponseKey(p.value))
            p.change(option.response);
        }}
      />
      <If when={creating()}>
        {() => <NewMockExpectation apply={p.change} close={() => creating.set(false)} />}
      </If>
    </View>
  );
}

export function MockWorkspace(p: { w: Workspace }) {
  const w = p.w,
    owner = w.project()!.id,
    id = w.selected();
  const r = () => w.current()!;
  const config = () => editableMockConfig(r());
  const tab = signal("structure"),
    width = signal(900),
    error = signal(""),
    projectDialog = signal(false),
    example = signal<number>(),
    fallbackOpen = signal(true),
    addressText = signal(config().addresses.join(", ")),
    responseEditor = signal<{
      initial: RecordData;
      linked: boolean;
      apply: (draft: RecordData) => void;
    }>();
  const projectSettings = () => w.project()?.settings?.mockWorkspace;
  const authored = () =>
    r().mockConfig?.rules !== undefined ||
    r().mockConfig?.fallback !== undefined;
  const priority = () =>
    projectSettings()?.priority ??
    (authored() || !r().examples?.length ? "schema" : "example");
  const locked = () => w.saving() || w.lifecycle() || !!w.running();
  const owns = () =>
    w.project()?.id === owner &&
    w.selected() === id &&
    w.pane() === "apis" &&
    w.mode() === "Mock";
  const route = () => workspaceMockURL(w.origin(), w.project(), r());
  const edit = (patch: RecordData) => {
    if (!owns() || locked()) return;
    error.set("");
    const current = config();
    w.edit({
      mockConfig: {
        enabled: current.enabled,
        address: current.address,
        ipRestricted: current.ipRestricted,
        addresses: current.addresses,
        ...r().mockConfig,
        ...patch,
      },
    });
  };
  async function persist() {
    if (!owns() || locked()) throw Error("请等待当前接口操作完成");
    await w.save();
  }
  async function save() {
    try {
      error.set("");
      await persist();
    } catch (e) {
      if (owns()) error.set((e as Error).message);
    }
  }
  const rules = (): RecordData[] => config().rules;
  const positions = new Map<string, Bounds>();
  const headers = new Map<string, ViewRef>();
  const dragging = signal("");
  const shifted = signal({ from: -1, to: -1, height: 0 });
  const canDrag = () => !locked();
  let fallback: Bounds | undefined;
  let scrollY = 0;
  function moveBranch(id: string, to: number) {
    if (locked()) return;
    const next = rules().slice();
    const from = next.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= next.length || from === to) return;
    const [branch] = next.splice(from, 1);
    next.splice(to, 0, branch);
    edit({ rules: next });
  }
  function addBranch() {
    const id = crypto.randomUUID();
    const existing = config().rules;
    edit({
      rules: [...existing, { ...initial, id, enabled: true }],
    });
    requestAnimationFrame(() => {
      headers.get(id)?.reveal({ vertical: "nearest", animated: !reduceAppMotion() });
    });
  }
  const updateRule = (id: string, patch: RecordData) =>
    edit({
      rules: rules().map((rule) =>
        rule.id === id ? { ...rule, ...patch } : rule,
      ),
    });
  const setFallback = (fallback: RecordData) => edit({ fallback });
  const fallbackSummary = (): RecordData =>
    mockResponseStructure(r(), config().fallback, priority());
  const summaryLabel = () =>
    fallbackSummary().name + " (" + fallbackSummary().status + ")";
  const inlineChoice = () => width() >= 500;
  const inset = () => width() < 420 ? 8 : 16;
  function editResponse(
    response: RecordData,
    current: RecordData,
    change: (response: RecordData) => void,
    branchId?: string,
  ) {
    if (!owns() || locked()) return;
    const captured = r();
    const linked =
      response.kind === "definition"
        ? (mockDefinitionChoices(captured) as RecordData[]).find(
            (item) => item.value === mockResponseKey(response),
          )
        : undefined;
    if (response.kind === "definition" && !linked) return;
    const originalExample =
      response.kind === "example" ? captured.examples?.[response.index] : null;
    const originalHeaders = linked?.definition.headers || {};
    const headerEntries = Object.entries(current.headers || {}).filter(
      ([key]) => key.toLowerCase() !== "content-type",
    );
    const headers = Object.fromEntries(
      linked
        ? headerEntries.flatMap(([key, value]) => {
            const data = value as RecordData;
            if (data?.$ref) return [];
            return [
              [key, String(data?.example ?? data?.schema?.example ?? "")],
            ];
          })
        : headerEntries,
    );
    const schema = current.schema;
    const sample =
      linked && Object.hasOwn(linked.data, "example")
        ? linked.data.example
        : schema?.example;
    const encode = (value: unknown) =>
      value === undefined
        ? ""
        : isJsonResponseType(current.media)
          ? JSON.stringify(value, null, 2)
          : String(value);
    responseEditor.set({
      linked: !!linked,
      initial: {
        name: current.name || caption("默认期望"),
        status: current.status,
        media: current.media,
        delayMs:
          current.delayMs ?? linked?.definition["x-local-mock-delay-ms"] ?? 0,
        headers,
        schema,
        example: encode(sample),
        bodyEncoding: current.bodyEncoding,
        body:
          current.body ?? (schema === undefined ? encode(sample) : undefined),
      },
      apply(next) {
        if (!owns() || locked() || captured !== r())
          throw Error("接口已变化，请重新打开编辑响应期望");
        if (linked) {
          const revisedHeaders = Object.fromEntries([
            ...Object.entries(originalHeaders).filter(
              ([name]) => !Object.hasOwn(headers, name),
            ),
            ...Object.entries(next.headers).map(([name, value]) => {
              const before = originalHeaders[name];
              return [
                name,
                before && headers[name] === value
                  ? before
                  : {
                      ...before,
                      schema: before?.schema || { type: "string" },
                      example: value,
                    },
              ];
            }),
          ]);
          const patch: RecordData = editLinkedMockDefinition(
            captured, response, { ...next, headers: revisedHeaders }, branchId,
          );
          patch.examples?.forEach((item: RecordData, index: number) => {
            const before = captured.examples?.[index];
            if (before && before !== item) w.exampleDrafts.assertReplaceable(before);
          });
          w.edit(patch);
        } else if (originalExample) {
          w.exampleDrafts.assertReplaceable(originalExample);
          const replacement = editResponseExample(originalExample, {
            ...next,
            body:
              next.body ??
              (next.example !== undefined
                ? encode(next.example)
                : (originalExample.body ?? "")),
            headers: { ...next.headers, "content-type": next.media },
          });
          if (next.schema !== undefined) replacement.schema = next.schema;
          w.edit({
            examples: captured.examples.map((item: RecordData, i: number) =>
              i === response.index ? replacement : item,
            ),
          });
        } else {
          const { example, body, schema, ...fields } = next;
          change({
            ...customMockResponse(),
            ...fields,
            ...(schema === undefined
              ? { schema: undefined, body: body ?? "" }
              : {
                  schema:
                    example === undefined || typeof schema === "boolean"
                      ? schema
                      : { ...schema, example },
                }),
          });
        }
      },
    });
  }
  const expectation = (
    value: () => RecordData,
    change: (response: RecordData) => void,
    id: string,
  ) => (
    <View style={{ gap: 8 }}>
      <If when={id !== "fallback" || !inlineChoice()}>
        {() => <ResponseChoice request={r()} value={value()} change={change} id={id} />}
      </If>
      <MockExpectation
        id={id}
        w={w}
        request={r()}
        response={value()}
        priority={priority()}
        authored={authored()}
        compact={width() < 760}
        change={change}
        editResponse={(response, current) =>
          editResponse(response, current, change, id === "fallback" ? undefined : id)
        }
      />
    </View>
  );
  async function removeExample(index: number) {
    if (locked()) return;
    const before = r().examples,
      item = before?.[index];
    if (!item) return;
    const { action } = await confirmDialog.show({
      title: "移除响应示例",
      description: "移除响应示例「" + (item.name || "未命名") + "」？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action === "delete" && owns() && !locked() && r().examples === before)
      w.edit({
        examples: before.filter((_: RecordData, i: number) => i !== index),
      });
  }
  return (
    <View
      style={{ flex: 1, minHeight: 0, backgroundColor: colors().bg }}
      onLayout={(e) => width.set(e.bounds.size.width)}
    >
      <View style={{ paddingLeft: inset(), paddingRight: 8 }}>
        <View style={{ ...row, gap: 8 }}>
          <Field
            id="mock-url"
            label="本地 Mock 地址"
            readonly
            revealStart
            value={route()}
            change={() => {}}
            style={{
              flex: 1,
              minWidth: 0,
              height: 40,
              backgroundColor: colors().subtle,
            }}
          />
          <Button
            title="复制 Mock 地址"
            icon="copy-request"
            outline
            style={{ height: 40 }}
            onPress={() =>
              w.act(async () => {
                await Clipboard.write({ text: route() });
                w.say("已复制 Mock 地址");
              })
            }
          />
          <Button
            id="mock-save"
            label={caption("保存")}
            primary
            disabled={locked()}
            style={{ height: 40, minWidth: width() < 350 ? 52 : 66 }}
            onPress={() => void save()}
          />
        </View>
        <View
          style={{
            ...row,
            minHeight: 43,
            gap: 6,
            flexWrap: "wrap",
            alignContent: "center",
            borderBottomWidth: 1,
            borderColor: colors().line,
          }}
        >
          <SegmentedTabs
            compact
            items={tabs}
            selected={tab()}
            onSelect={tab.set}
            label="Mock 工作区"
          />
          <View style={{ flex: 1 }} />
          <Button
            id="mock-project-settings"
            label={caption(
              priority() === "schema"
                ? "优先返回 · 数据结构"
                : "优先返回 · 响应示例",
            )}
            onPress={() => projectDialog.set(true)}
            disabled={locked()}
          />
        </View>
        <If when={error()}>
          {() => (
            <Label wrap color={colors().red} style={{ marginVertical: 4 }}>
              {error()}
            </Label>
          )}
        </If>
      </View>
      <Scroll
        onScroll={(e) => {
          scrollY = e.offset.y;
        }}
        style={{ flex: 1, minHeight: 0, paddingLeft: inset(), paddingRight: 8 }}
      >
        <If
          when={tab() === "settings"}
          else={
            <View style={{ gap: 12, paddingVertical: 12 }}>
              <Each of={rules()} key={(rule) => rule.id}>
                {(rule, index) => {
                  const open = signal(true),
                    hovered = signal(false),
                    naming = signal(false);
                  const motion = createRowDragMotion();
                  const offset = motion.pan.y;
                  let sequence = 0;
                  let frame = 0;
                  let startScroll = 0;
                  const id = rule().id;
                  cleanup(() => {
                    cancelAnimationFrame(frame);
                    sequence++;
                    positions.delete(id);
                    headers.delete(id);
                  });
                  function dropTarget(dy: number) {
                    const source = positions.get(id);
                    if (!source) return -1;
                    const y = source.origin.y + 18 + dy + scrollY - startScroll;
                    if (fallback && y >= fallback.origin.y) return -1;
                    const order = rules();
                    const from = order.findIndex((item) => item.id === id);
                    let to = from;
                    for (let i = 0; i < order.length; i++) {
                      const target = positions.get(order[i].id);
                      if (!target || i === from) continue;
                      if (
                        i < from &&
                        y < target.origin.y + target.size.height - 18
                      ) {
                        to = i;
                        break;
                      }
                      if (i > from && y >= target.origin.y + 18) to = i;
                    }
                    return to;
                  }
                  function showInsertion(token: number) {
                    frame = requestAnimationFrame(async () => {
                      const dy = await offset.getValue();
                      if (token !== sequence || dragging() !== id) return;
                      const from = index(),
                        to = dropTarget(dy);
                      if (shifted().from !== from || shifted().to !== to)
                        shifted.set({
                          from,
                          to,
                          height: (positions.get(id)?.size.height || 0) + 10,
                        });
                      showInsertion(token);
                    });
                  }
                  const displacement = () => {
                    const { from, to, height } = shifted();
                    const at = index();
                    if (to < 0 || at === from) return 0;
                    if (from < at && at <= to) return -height;
                    if (to <= at && at < from) return height;
                    return 0;
                  };

                  const update = (patch: RecordData) => updateRule(id, patch);
                  const change = (response: RecordData) => update({ response });
                  return (
                    <View
                      testID={"mock-branch-" + id}
                      onLayout={(e) => positions.set(id, e.bounds)}
                      onMouseEnter={() => hovered.set(true)}
                      onMouseLeave={() => hovered.set(false)}
                      style={{
                        ...card(),
                        transform: [
                          { translateX: motion.pan.x },
                          {
                            translateY:
                              dragging() === id ? offset : displacement(),
                          },
                        ],
                        transitionProperty:
                          !reduceAppMotion() && dragging() && dragging() !== id
                            ? "transform"
                            : "none",
                        transitionDuration: 150,
                        boxShadow:
                          dragging() === id ? colors().shadow : undefined,
                        zIndex: dragging() === id ? 2 : 0,
                        borderColor:
                          dragging() === id ? colors().blue : colors().line,
                      }}
                    >
                      <View
                        ref={(view) => {
                          if (view) headers.set(id, view);
                        }}
                        style={cardHeader()}
                      >
                        <View
                          testID={"mock-drag-" + id}
                          accessibilityLabel={caption("拖动排序条件分支")}
                          tooltip={canDrag() ? <TooltipBubble text={caption("拖动排序条件分支")} /> : undefined}
                          accessibilityState={{ disabled: !canDrag() }}
                          pan={canDrag() ? motion.pan : undefined}
                          panActivation={rowPanActivation}
                          onPanStart={() => {
                            startScroll = scrollY;
                            dragging.set(id);
                            showInsertion(++sequence);
                          }}
                          onPanEnd={(e) => {
                            cancelAnimationFrame(frame);
                            const token = ++sequence;
                            const target = e.cancelled
                              ? -1
                              : dropTarget(e.translation.y);
                            shifted.set({ from: -1, to: -1, height: 0 });
                            void motion.resetX(target < 0 || target === index());
                            if (target >= 0 && target !== index()) {
                              offset.set(0);
                              dragging.set("");
                              moveBranch(id, target);
                            } else if (!reduceAppMotion()) {
                              void offset
                                .timing(0, { duration: 150 })
                                .then(() => {
                                  if (token === sequence && dragging() === id)
                                    dragging.set("");
                                });
                            } else {
                              offset.set(0);
                              dragging.set("");
                            }
                          }}
                          style={{
                            ...row,
                            justifyContent: "center",
                            width: 25,
                            height: 33,
                            cursor: canDrag()
                              ? dragging() === id
                                ? "grabbing"
                                : "grab"
                              : "not-allowed",
                            opacity: canDrag() ? 1 : 0.45,
                          }}
                        >
                          <DragHandle
                            size="md"
                            color={
                              dragging() === id
                                ? colors().blue
                                : colors().muted
                            }
                          />
                        </View>
                        <Toggle
                          label="启用触发条件"
                          checked={rule().enabled}
                          change={(enabled) => update({ enabled })}
                          compact
                        />
                        <BranchBadge
                          kind={index() ? "else if" : "if"}
                          dark={w.theme() === "dark"}
                        />
                        <Button
                          label={caption(rule().name || "触发条件")}
                          icon={open() ? "chevron-down" : "chevron-right"}
                          expanded={open()}
                          onPress={() => open.set(!open())}
                        />
                        <If when={naming()}>
                          {() => (
                            <Field
                              label="条件分支名称"
                              revealStart
                              value={rule().name || ""}
                              maxLength={200}
                              bind={(view) => {
                                if (view)
                                  requestAnimationFrame(() => view.focus());
                              }}
                              change={(name) => update({ name })}
                              blur={() => naming.set(false)}
                              style={{ minWidth: 115, height: 28 }}
                            />
                          )}
                        </If>
                        <MockHoverAction
                          visible={hovered()}
                          title="重命名条件分支"
                          icon="edit"
                          onPress={() => naming.set(true)}
                        />
                        <View style={{ flex: 1 }} />
                        <MockHoverAction
                          visible={hovered()}
                          title="上移条件分支"
                          icon="arrow-up"
                          disabled={locked() || !index()}
                          onPress={() => moveBranch(id, index() - 1)}
                        />
                        <MockHoverAction
                          visible={hovered()}
                          title="下移条件分支"
                          icon="arrow-down"
                          disabled={locked() || index() >= rules().length - 1}
                          onPress={() => moveBranch(id, index() + 1)}
                        />
                        <MockHoverAction
                          id={"mock-delete-branch-" + id}
                          visible={hovered()}
                          title="移除条件分支"
                          icon="delete"
                          disabled={locked()}
                          onPress={() =>
                            edit({
                              rules: rules().filter((item) => item.id !== id),
                            })
                          }
                        />
                      </View>
                      <If when={open()}>
                        {() => (
                          <View style={{ gap: 9, padding: 10 }}>
                            <MockConditions
                              rule={rule()}
                              change={(conditions) => update({ conditions })}
                            />
                            {expectation(() => rule().response, change, id)}
                          </View>
                        )}
                      </If>
                    </View>
                  );
                }}
              </Each>
              <View
                testID="mock-branch-fallback"
                onLayout={(e) => {
                  fallback = e.bounds;
                }}
                style={{ ...card(), marginLeft: inlineChoice() ? 14 : 0 }}
              >
                <View style={{ ...cardHeader(), paddingHorizontal: inlineChoice() ? 16 : 8, minHeight: 40 }}>
                  <View
                    style={{
                      ...row,
                      justifyContent: "center",
                      width: 25,
                      height: 33,
                      cursor: "not-allowed",
                    }}
                    accessibilityLabel={caption("默认分支固定在末尾")}
                    accessibilityState={{ disabled: true }}
                    tooltip={<TooltipBubble text={caption("默认分支固定在末尾")} />}
                  >
                    <If when={rules().length > 0}>
                      {() => (
                        <View style={{ opacity: 0.45 }}>
                          <DragHandle size="md" color={colors().muted} />
                        </View>
                      )}
                    </If>
                  </View>
                  <BranchBadge
                    kind={rules().length ? "else" : "默认"}
                    dark={w.theme() === "dark"}
                  />
                  <Button
                    id="mock-fallback-toggle"
                    label={caption("返回期望") + (inlineChoice() ? "" : " · " + summaryLabel())}
                    icon={fallbackOpen() ? "chevron-down" : "chevron-right"}
                    style={{ minWidth: 0, flexShrink: 1 }}
                    expanded={fallbackOpen()}
                    onPress={() => fallbackOpen.set(!fallbackOpen())}
                  />
                  <If when={inlineChoice()}>
                    {() => <ResponseChoice request={r()} value={config().fallback}
                      summary={summaryLabel()} change={setFallback} id="fallback" />}
                  </If>
                </View>
                <If when={fallbackOpen()}>
                  {() => (
                    <View style={{ gap: 9, padding: inlineChoice() ? 16 : 8 }}>
                      {expectation(
                        () => config().fallback,
                        setFallback,
                        "fallback",
                      )}
                    </View>
                  )}
                </If>
              </View>
              <Button
                id="mock-add-branch"
                label={caption("添加触发条件")}
                icon="add"
                outline
                disabled={locked() || rules().length >= 100}
                style={{ width: "100%", height: 40, borderStyle: "dashed" }}
                onPress={addBranch}
              />
              <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                <Button
                  id="mock-debug"
                  label={caption("用 Mock 地址调试")}
                  outline
                  disabled={locked()}
                  onPress={() => w.act(() => w.useMock())}
                />
                <Button
                  id="mock-add"
                  label={caption("新增响应示例")}
                  outline
                  disabled={locked()}
                  onPress={() => example.set(-1)}
                />
              </View>
              <Each
                of={((r().examples || []) as RecordData[]).map((_, i) => i)}
                key={(i) => i}
              >
                {(i) => (
                  <View
                    style={{
                      ...cardHeader(),
                      ...mockBorder(),
                      flexWrap: "wrap",
                      height: undefined,
                      minHeight: 37,
                    }}
                  >
                    <Label wrap style={{ flex: 1, minWidth: 90 }}>
                      {r().examples?.[i()]?.name || caption("未命名示例")} ·{" "}
                      {r().examples?.[i()]?.status}
                    </Label>
                    <Button
                      id={"mock-use-" + i()}
                      label={caption("调试此示例")}
                      disabled={locked()}
                      onPress={() => w.act(() => w.useMock(i()))}
                    />
                    <Button
                      id={"mock-edit-" + i()}
                      label={caption("编辑")}
                      disabled={locked()}
                      onPress={() => example.set(i())}
                    />
                    <Button
                      id={"mock-delete-" + i()}
                      title={caption("删除示例")}
                      icon="delete"
                      disabled={locked()}
                      onPress={() => w.act(() => removeExample(i()))}
                    />
                  </View>
                )}
              </Each>
            </View>
          }
        >
          {() => (
            <View style={{ paddingVertical: 20, gap: 3 }}>
              <SettingRow compact label="启用 Mock">
                <Toggle
                  id="mock-enabled"
                  label="启用 Mock"
                  checked={config().enabled}
                  change={(enabled) => edit({ enabled })}
                />
              </SettingRow>
              <SettingRow compact
                label="IP 限制"
                description="启用后，仅允许列表中的请求来源访问此接口的 Mock。"
              >
                <Toggle
                  id="mock-ip-restrict"
                  label="IP 限制"
                  checked={config().ipRestricted}
                  change={(ipRestricted) => edit({ ipRestricted })}
                />
              </SettingRow>
              <If when={config().ipRestricted}>
                {() => (
                  <Field
                    id="mock-ip-list"
                    label="允许的 IP 地址"
                    value={addressText()}
                    change={(value) => {
                      addressText.set(value);
                      edit({
                        addresses: value.split(/[,，\s]+/).filter(Boolean),
                      });
                    }}
                    placeholder="127.0.0.1, ::1"
                    multiline
                    style={{ minHeight: 58 }}
                  />
                )}
              </If>
              <SettingRow compact
                label="Mock 地址中显示接口 ID"
                description="关闭后按 HTTP 方法和接口路径匹配，路径重复时可使用接口 ID。"
              >
                <Choice
                  id="mock-address-mode"
                  label="Mock 地址中显示接口 ID"
                  value={config().address}
                  options={mockChoices([
                    ["inherit", caption("跟随项目 Mock 设置")],
                    ["id", caption("自定义设置：开启")],
                    ["path", caption("自定义设置：关闭")],
                  ])}
                  change={(address) => edit({ address })}
                  style={{ width: width() < 420 ? "100%" : 180, height: 32,
                    borderWidth: 1, borderColor: colors().edge }}
                />
              </SettingRow>
              <Button
                label={caption("配置智能字段 Mock")}
                outline
                style={{ alignSelf: "flex-start", marginTop: 9 }}
                onPress={() => {
                  w.settingsSection.set("mockFieldRules");
                  w.pane.set("settings");
                }}
              />
            </View>
          )}
        </If>
      </Scroll>
      <If when={projectDialog()}>
        {() => (
          <ProjectMockSettings
            current={projectSettings() || {}}
            close={() => projectDialog.set(false)}
            saved={async (settings) => {
              if (!owns() || locked()) throw Error("接口项目已变化");
              w.updateProject({
                settings: { ...w.project()?.settings, mockWorkspace: settings },
              });
              await persist();
            }}
          />
        )}
      </If>
      <If when={example() !== undefined}>
        {() => (
          <ResponseExampleDialog
            w={w}
            index={example()!}
            close={() => example.set(undefined)}
          />
        )}
      </If>
      <If when={responseEditor()}>
        {() => (
          <MockResponseEditor
            w={w}
            initial={responseEditor()!.initial}
            linked={responseEditor()!.linked}
            authored={authored()}
            priority={priority()}
            apply={responseEditor()!.apply}
            close={() => responseEditor.set(undefined)}
          />
        )}
      </If>
    </View>
  );
}
