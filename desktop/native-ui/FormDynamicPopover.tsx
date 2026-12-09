import { CodeField } from "./CodeEditor";
import { Scroll, View, cleanup, signal, windowSize } from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  isFakerRule,
  parseDynamicEdits,
} from "../../src/shared/dynamic-value-model.js";
import { formFileRepresentation } from "../../src/shared/form-field-types.js";
import {
  clearFormDynamic,
  formTemplateSource,
  insertFormDynamic,
} from "../../src/shared/form-dynamic-model.js";
import {
  Button,
  DropdownPopover,
  Field,
  Glyph,
  Label,
  colors,
  row,
} from "./controls";
import { dynamicFields } from "./plan-http-form";
import { FormDynamicChooser } from "./FormDynamicChooser";
import {
  FormFunctionPicker,
  FormTransformPicker,
  FormTransformRows,
  FormValuePreview,
  projectValueFunctions,
  transformName,
  type FormTransform,
} from "./FormValueExtras";
import { ProjectResources } from "./ProjectResources";
import type { RecordData, Workspace } from "./workspace";

const sources = [
  {
    value: "variable",
    label: "引用变量",
    hint: "使用环境、全局或集合变量",
    icon: "helper-variable",
    color: "#8353b6",
  },
  {
    value: "mock",
    label: "Mock 数据",
    hint: "按 Mock 规则生成参数值",
    icon: "helper-mock",
    color: "#2778b8",
  },
  {
    value: "fixed",
    label: "固定值",
    hint: "输入固定文本，可追加处理函数",
    icon: "helper-fixed",
    color: "#137e72",
  },
  {
    value: "function",
    label: "自定义函数",
    hint: "用项目中的 JavaScript 函数生成值",
    icon: "curl-code",
    color: "#ad4f83",
  },
];
const template = "apipost-form-function";
const sourceHeight = 51;
const sourceGap = 2;
const sourceTitleLeft = 49;
const headerHeight = 34;
const liftDuration = 175;
const resizeDuration = 195;
const revealDuration = 145;
type TransitionPhase =
  | "idle"
  | "lift"
  | "expand"
  | "fade"
  | "collapse"
  | "lifted"
  | "lower";

export function FormDynamicPopover(p: {
  w: Workspace;
  index: number;
  entry: RecordData;
  range: () => { start: number; end: number } | undefined;
  openChange: (open: boolean) => void;
  apply: (initial: RecordData, next: RecordData) => void;
}) {
  const open = signal(false),
    page = signal(""),
    phase = signal<TransitionPhase>("idle"),
    animatedHeight = signal<number | undefined>(undefined),
    error = signal(""),
    stages = signal<FormTransform[]>([]),
    text = signal(""),
    functionName = signal(""),
    overlay = signal<"" | "stages" | "functions">("");
  const fields = signal(dynamicFields());
  const set = (patch: Partial<ReturnType<typeof fields>>) => {
    error.set("");
    fields.set({ ...fields(), ...patch });
  };
  let initial: RecordData = p.entry;
  let insertionRange: ReturnType<typeof p.range>;
  let initialText = "";
  let initialTyped: unknown;
  let returnToPicker = false;
  let menuHeight = sources.length * (sourceHeight + sourceGap) - sourceGap;
  let transitionTimer: ReturnType<typeof setTimeout> | undefined;
  let transitionFrame: number | undefined;
  const active = () => sources.find((source) => source.value === page());
  const titleAtTop = () => phase() === "lift" || phase() === "lifted";
  const movingMenu = () => titleAtTop() || phase() === "lower";
  const resizing = () => phase() === "expand" || phase() === "collapse";
  const bodyHidden = () => resizing() || phase() === "fade";
  const detailHeight = () =>
    Math.min(512, Math.max(headerHeight, windowSize().height - 40));
  const sourceChrome = () => ({
    opacity: titleAtTop() ? 0 : 1,
    transitionProperty: reduceAppMotion() ? "none" : "opacity",
    transitionDuration: liftDuration - 30,
    transitionTimingFunction: "ease-out" as const,
  });
  const selectedSource = () =>
    initial?.dynamic?.source === "fixed" &&
    initial.dynamic.functions?.length === 1 &&
    !initial.dynamic.formTransforms?.length
      ? "function"
      : initial?.dynamic?.source === "faker"
        ? "mock"
        : initial?.dynamic?.source;
  const choosing = () => page() === "variable" || page() === "mock";
  const hasStages = () =>
    page() === "fixed" ? text().length > 0 : page() === "mock" && canApply();
  const canApply = () => {
    if (page() === "fixed") return text().length > 0 || initialTyped === "";
    if (page() === "function")
      return projectValueFunctions(p.w).some(
        (fn) => fn.name === functionName(),
      );
    return (
      !!fields().value.trim() &&
      (fields().source !== "faker" || isFakerRule(fields().value))
    );
  };
  const popupWidth = () => Math.min(362, windowSize().width - 24);
  function stopTransition() {
    if (transitionTimer !== undefined) clearTimeout(transitionTimer);
    if (transitionFrame !== undefined) cancelAnimationFrame(transitionFrame);
    transitionTimer = undefined;
    transitionFrame = undefined;
    animatedHeight.set(undefined);
    phase.set("idle");
  }
  cleanup(stopTransition);
  function resizePanel(
    direction: "expand" | "collapse",
    from: number,
    to: () => number,
    done: () => void,
  ) {
    if (reduceAppMotion()) {
      done();
      return;
    }
    animatedHeight.set(from);
    phase.set(direction);
    let start: number | undefined;
    function resize(now: number) {
      start ??= now;
      const progress = Math.min(1, (now - start) / resizeDuration);
      if (progress === 1 || reduceAppMotion()) {
        transitionFrame = undefined;
        done();
        return;
      }
      // Update layout on each frame so the popover stays within the window.
      const eased = 1 - (1 - progress) ** 3;
      animatedHeight.set(from + (to() - from) * eased);
      transitionFrame = requestAnimationFrame(resize);
    }
    transitionFrame = requestAnimationFrame(resize);
  }
  function finishReturning() {
    page.set("");
    error.set("");
    stopTransition();
  }
  function lowerTitle() {
    if (reduceAppMotion()) {
      finishReturning();
      return;
    }
    phase.set("lifted");
    // Paint the returned menu once with its title at the top before sliding it down.
    transitionFrame = requestAnimationFrame(() => {
      transitionFrame = requestAnimationFrame(() => {
        transitionFrame = undefined;
        phase.set("lower");
        transitionTimer = setTimeout(finishReturning, liftDuration);
      });
    });
  }
  function returnToSources() {
    if (phase() !== "idle" && phase() !== "expand") return;
    if (!active() || reduceAppMotion()) {
      finishReturning();
      return;
    }
    if (phase() === "expand") {
      const from = animatedHeight() ?? detailHeight();
      if (transitionFrame !== undefined) cancelAnimationFrame(transitionFrame);
      resizePanel("collapse", from, () => menuHeight, lowerTitle);
      return;
    }
    phase.set("fade");
    transitionTimer = setTimeout(() => {
      resizePanel("collapse", detailHeight(), () => menuHeight, lowerTitle);
    }, revealDuration);
  }
  function changeOpen(value: boolean) {
    stopTransition();
    if (value) {
      initial = p.entry;
      insertionRange = p.range();
      if (formFileRepresentation(initial)) {
        p.w.say("文件参数不能配置动态文本值");
        return;
      }
      page.set("");
      error.set("");
    }
    open.set(value);
    p.openChange(value);
  }
  function enter(source: string) {
    if (phase() !== "idle") return;
    const animate = !page() && source !== template && !reduceAppMotion();
    const kind = source === "function" ? "fixed" : source;
    const previous =
      initial.dynamic?.source === kind ||
      (source === "mock" && initial.dynamic?.source === "faker")
        ? initial.dynamic
        : undefined;
    initialTyped = previous?.source === "fixed" ? previous.value : undefined;
    initialText =
      typeof initialTyped === "string"
        ? initialTyped
        : (JSON.stringify(initialTyped) ?? "");
    text.set(initialText);
    functionName.set(
      source === "function" && previous?.functions?.length === 1
        ? previous.functions[0]
        : "",
    );
    stages.set(
      source === "function"
        ? []
        : [
            ...(previous?.functions || []).map((name: string) => ({
              kind: "custom" as const,
              name,
            })),
            ...(previous?.formTransforms || []),
          ],
    );
    fields.set({
      ...dynamicFields(previous || { source: kind, value: "" }),
      enabled: true,
    });
    error.set("");
    if (animate) {
      phase.set("lift");
      transitionTimer = setTimeout(() => {
        resizePanel("expand", menuHeight, detailHeight, stopTransition);
      }, liftDuration);
    }
    page.set(source);
  }
  function spec() {
    const fixed = page() === "fixed" || page() === "function";
    return (
      parseDynamicEdits(
        {
          ...fields(),
          value: fixed
            ? JSON.stringify(
                text() === initialText && initialTyped !== undefined
                  ? initialTyped
                  : text(),
              )
            : fields().value,
          functions:
            page() === "function"
              ? functionName()
              : page() === template
                ? fields().functions
                : "",
          formTransforms:
            page() === "function" || page() === template ? [] : stages(),
        },
        initial.dynamic?.source === formTemplateSource
          ? undefined
          : initial.dynamic,
      ) || undefined
    );
  }
  function previewSpec() {
    if (!canApply()) return undefined;
    try {
      return spec();
    } catch {
      return undefined;
    }
  }
  function expression() {
    if (!canApply()) return "";
    const base =
      page() === "function"
        ? `$function.${functionName()}(${JSON.stringify(text())})`
        : page() === "fixed"
          ? JSON.stringify(text())
          : fields().value;
    const chain = page() === "function" ? [] : stages().map(transformName);
    return `{{${[base, ...chain].join(" | ")}}}`;
  }
  const preview = () => (
    <FormValuePreview w={p.w} spec={previewSpec()} expression={expression()} />
  );
  const processing = () => (
    <>
      <If when={hasStages()}>
        {() => (
          <FormTransformRows
            stages={stages()}
            change={stages.set}
            add={() => showOverlay("stages")}
          />
        )}
      </If>
      {preview()}
    </>
  );
  function showOverlay(kind: "stages" | "functions") {
    returnToPicker = kind === "functions" && overlay() === "stages";
    changeOpen(false);
    overlay.set(kind);
  }
  function closeOverlay() {
    if (returnToPicker && overlay() === "functions") {
      returnToPicker = false;
      overlay.set("stages");
      return;
    }
    overlay.set("");
    if (p.entry === initial) {
      open.set(true);
      p.openChange(true);
    }
  }
  function apply(mode: "replace" | "insert" | "remove" = "replace") {
    try {
      const literal = clearFormDynamic(initial);
      let next = literal;
      if (mode !== "remove") {
        if (!canApply()) return;
        const selected = spec();
        if (!selected) return;
        next =
          mode === "insert"
            ? insertFormDynamic(initial, selected, insertionRange)
            : { ...literal, dynamic: selected };
      }
      p.apply(initial, next);
      changeOpen(false);
    } catch (e) {
      error.set((e as Error).message);
    }
  }

  const details = () => (
    <>
      <If
        when={choosing()}
        else={
          <If
            when={page() === "fixed"}
            else={
              <If
                when={page() === "function"}
                else={
                  <Scroll
                    style={{
                      maxHeight: Math.min(320, windowSize().height * 0.52),
                    }}
                  >
                    <View style={{ gap: 7 }}>
                      <Label size={12}>ApiPost 表单函数模板</Label>
                      <CodeField
                        label="ApiPost 表单函数模板"
                        value={fields().value}
                        change={(value) => set({ value })}
                        language="javascript"
                        style={{ height: 66 }}
                      />
                    </View>
                  </Scroll>
                }
              >
                {() => (
                  <FormFunctionPicker
                    w={p.w}
                    name={functionName()}
                    choose={functionName.set}
                    input={text()}
                    change={text.set}
                    manage={() => showOverlay("functions")}
                    legacy={() => enter(template)}
                  >
                    {preview()}
                  </FormFunctionPicker>
                )}
              </If>
            }
          >
            {() => (
              <View
                style={{
                  flex: 1,
                  minHeight: 0,
                  paddingHorizontal: 8,
                  gap: 6,
                }}
              >
                <Label size={12} color={colors().muted}>
                  固定值
                </Label>
                <Field
                  id="form-fixed-input"
                  label="固定值"
                  placeholder="请输入"
                  value={text()}
                  change={text.set}
                />
                {processing()}
              </View>
            )}
          </If>
        }
      >
        {() => (
          <FormDynamicChooser
            w={p.w}
            kind={page() === "variable" ? "variable" : "mock"}
            value={fields().value}
            change={(value, type) =>
              set(
                page() === "mock"
                  ? {
                      value,
                      type: type || "string",
                      source: value.startsWith("$fakerjs.") ? "faker" : "mock",
                    }
                  : { value },
              )
            }
          >
            {processing()}
          </FormDynamicChooser>
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label wrap color={colors().red}>
            {error()}
          </Label>
        )}
      </If>
      <If
        when={page() !== template}
        else={
          <View style={{ ...row, justifyContent: "flex-end", gap: 6 }}>
            <Button label="取消" onPress={() => changeOpen(false)} />
            <Button label="应用动态值" primary onPress={() => apply()} />
          </View>
        }
      >
        {() => (
          <View
            style={{
              ...row,
              gap: 10,
              paddingHorizontal: 8,
              paddingBottom: 5,
            }}
          >
            <Button
              label="替换"
              outline
              disabled={!canApply()}
              style={{ flex: 1, height: 28 }}
              onPress={() => apply("replace")}
            />
            <Button
              label="插入"
              outline
              disabled={!canApply()}
              style={{ flex: 1, height: 28 }}
              onPress={() => apply("insert")}
            />
          </View>
        )}
      </If>
    </>
  );

  return (
    <>
      <DropdownPopover
        open={open()}
        onOpenChange={(event) => changeOpen(event.open)}
        placement="right"
        align="center"
        popupStyle={{ width: popupWidth(), padding: 10 }}
        trigger={
          <Button
            id={"debug-form-dynamic-" + p.index}
            title={
              p.entry.dynamic || formFileRepresentation(p.entry)
                ? "编辑动态值 " + (p.entry.key || p.index + 1)
                : "添加动态值"
            }
            icon="helper-mock"
            size={13}
            expanded={open()}
            color={p.entry.dynamic || open() ? colors().blue : colors().muted}
            style={{ width: 23, height: 26, paddingHorizontal: 0 }}
          />
        }
      >
        <If
          when={page() && !movingMenu()}
          else={
            <View
              testID={movingMenu() ? undefined : "debug-form-dynamic-menu"}
              accessibilityElementsHidden={movingMenu()}
              onLayout={(e) => {
                if (!movingMenu() && e.bounds.size.height > 0)
                  menuHeight = e.bounds.size.height;
              }}
              style={{
                gap: sourceGap,
                pointerEvents: movingMenu() ? "none" : "auto",
              }}
            >
              <Each of={sources} key={(source) => source.value}>
                {(source, index) => {
                  const selected = () =>
                    movingMenu() && source().value === page();
                  return (
                    <View
                      style={{
                        opacity: !titleAtTop() || selected() ? 1 : 0,
                        transform: [
                          {
                            translateY:
                              titleAtTop() && selected()
                                ? -index() * (sourceHeight + sourceGap)
                                : 0,
                          },
                        ],
                        zIndex: selected() ? 1 : 0,
                        transitionProperty: reduceAppMotion() ? "none" : "opacity, transform",
                        transitionDuration: liftDuration,
                        transitionTimingFunction: "ease-out",
                      }}
                    >
                      <Button
                        title={source().label}
                        id={"debug-form-dynamic-" + source().value}
                        selected={
                          !movingMenu() && selectedSource() === source().value
                        }
                        tabStop={!movingMenu()}
                        hoverStyle={
                          movingMenu()
                            ? { backgroundColor: "transparent" }
                            : undefined
                        }
                        style={{
                          width: "100%",
                          height: sourceHeight,
                          paddingHorizontal: 10,
                          gap: 9,
                          justifyContent: "flex-start",
                        }}
                        onPress={() => enter(source().value)}
                      >
                        <View
                          style={{
                            ...sourceChrome(),
                            width: 30,
                            height: 30,
                            borderRadius: 5,
                            backgroundColor: colors().soft,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Glyph
                            name={source().icon}
                            color={source().color}
                            size={15}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Label>{source().label}</Label>
                          <Label
                            size={11}
                            color={colors().muted}
                            style={sourceChrome()}
                          >
                            {source().hint}
                          </Label>
                        </View>
                        <View style={sourceChrome()}>
                          <Glyph
                            name="chevron-right"
                            size={12}
                            color={colors().muted}
                          />
                        </View>
                      </Button>
                    </View>
                  );
                }}
              </Each>
              <If when={!!initial?.dynamic}>
                {() => (
                  <View style={{ ...sourceChrome(), gap: sourceGap }}>
                    <If when={initial?.dynamic?.source === template}>
                      {() => (
                        <Button
                          label="编辑 ApiPost 函数模板"
                          tabStop={!movingMenu()}
                          onPress={() => enter(template)}
                        />
                      )}
                    </If>
                    <Button
                      label="移除动态值"
                      tabStop={!movingMenu()}
                      onPress={() => apply("remove")}
                    />
                  </View>
                )}
              </If>
            </View>
          }
        >
          {() => (
            <View
              testID="debug-form-dynamic-details"
              style={{
                gap: 8,
                height:
                  page() !== template
                    ? (animatedHeight() ?? detailHeight())
                    : undefined,
              }}
            >
              <View style={{ ...row, height: headerHeight, flexShrink: 0 }}>
                <Button
                  title="返回动态值来源"
                  icon="chevron-left"
                  style={{
                    width: sourceTitleLeft,
                    justifyContent: "flex-start",
                    paddingLeft: 9,
                  }}
                  onPress={returnToSources}
                />
                <Label bold style={{ flex: 1 }}>
                  {active()?.label || "ApiPost 表单函数模板"}
                </Label>
                <Button
                  title="关闭"
                  icon="close"
                  onPress={() => changeOpen(false)}
                />
              </View>
              <View
                testID="debug-form-dynamic-content"
                accessibilityElementsHidden={bodyHidden()}
                style={{
                  flex: page() === template ? undefined : 1,
                  minHeight: 0,
                  gap: 8,
                  opacity: bodyHidden() ? 0 : 1,
                  pointerEvents: bodyHidden() ? "none" : "auto",
                  transitionProperty: reduceAppMotion() ? "none" : "opacity",
                  transitionDuration: revealDuration,
                  transitionTimingFunction: "ease-out",
                }}
              >
                <If when={!resizing()}>{details}</If>
              </View>
            </View>
          )}
        </If>
      </DropdownPopover>
      <If when={overlay() === "stages"}>
        {() => (
          <FormTransformPicker
            w={p.w}
            close={closeOverlay}
            add={(stage) => {
              stages.set([...stages(), stage]);
              closeOverlay();
            }}
            manage={() => showOverlay("functions")}
          />
        )}
      </If>
      <If when={overlay() === "functions"}>
        {() => (
          <ProjectResources
            w={p.w}
            section="functions"
            embeddedFunctions
            closeManager={closeOverlay}
          />
        )}
      </If>
    </>
  );
}
