import { CodeField } from "./CodeEditor";
import {
  Scroll,
  View,
  cleanup,
  signal,
  windowSize,
  type Bounds,
  type ViewRef,
} from "nsh";
import { reduceAppMotion } from "./Motion";
import {
  isFakerRule,
  parseDynamicEdits,
} from "../../src/shared/dynamic-value-model.js";
import { formFileRepresentation } from "../../src/shared/form-field-types.js";
import { isApipostFunctionSource } from "../../src/shared/apipost-function-template.js";
import {
  clearFormDynamic,
  formTemplateSource,
  insertFormDynamic,
} from "../../src/shared/form-dynamic-model.js";
import {
  Button,
  DropdownPopover,
  Field,
  Label,
  colors,
  dropdownGap,
  row,
} from "./controls";
import {
  SourceMenuRowContent,
  sourceMenuRowHeight,
  sourceMenuRowStyle,
} from "./DebugFormOptions";
import { dynamicFields } from "./plans/plan-http-form";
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
    icon: "helper-function",
    color: "#ad4f83",
  },
];
const templateNames: Record<string, string> = {
  "apipost-function": "ApiPost Query 函数模板",
  "apipost-header-function": "ApiPost Header 函数模板",
  "apipost-form-function": "ApiPost 表单函数模板",
};
const sourceHeight = sourceMenuRowHeight;
const sourceGap = 0;
// The detail title takes the x of the source titles inside the popup: row inset, tile and gap.
const sourceTitleLeft = 67;
const headerHeight = 34;
const popupPadding = 10;
// What the popup adds around its content, both ways: its padding and its 1px border.
const popupFrame = 2 * (popupPadding + 1);
const popupMaxHeight = 512;
// The margin a placed overlay keeps from the window's edges (`setSnapToWindowMargin`).
const windowEdge = 8;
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
  id?: string;
  triggerLabel?: string;
  applyLabel?: string;
  // The Apipost function template its parameter group takes; none where the runtime rejects them.
  template?: string;
  // Only a form row's value may hold several dynamic parts; any other row's is replaced whole.
  insert?: boolean;
  range: () => { start: number; end: number } | undefined;
  openChange: (open: boolean) => void;
  apply: (initial: RecordData, next: RecordData) => void;
}) {
  const open = signal(false),
    skipExit = signal(false),
    page = signal(""),
    phase = signal<TransitionPhase>("idle"),
    animatedHeight = signal<number | undefined>(undefined),
    error = signal(""),
    stages = signal<FormTransform[]>([]),
    text = signal(""),
    functionName = signal(""),
    overlay = signal<"" | "stages" | "functions">(""),
    side = signal<"left" | "right">("right"),
    valign = signal<"start" | "center" | "end">("center"),
    room = signal<Bounds["size"] | undefined>(undefined);
  // The trigger's view: where it sits in the window decides where the popup goes.
  let anchor: ViewRef | undefined;
  let opening = false;
  let gone = false;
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
  const templatePage = () => isApipostFunctionSource(page());
  const templateName = () => templateNames[page()] || "ApiPost 函数模板";
  const titleAtTop = () => phase() === "lift" || phase() === "lifted";
  const movingMenu = () => titleAtTop() || phase() === "lower";
  const resizing = () => phase() === "expand" || phase() === "collapse";
  const bodyHidden = () => resizing() || phase() === "fade";
  // The height and the width the window has for the popup on the side it was given.
  const detailHeight = () =>
    Math.min(
      popupMaxHeight,
      Math.max(headerHeight, room()?.height ?? windowSize().height - 40),
    );
  const popupWidth = () =>
    room()?.width ?? Math.min(360, windowSize().width - 24);
  // The function template's code field scrolls where the panel is too short to show it whole:
  // what is left under the header, the two gaps and the buttons.
  const templateScroll = () =>
    Math.max(
      66,
      Math.min(
        320,
        windowSize().height * 0.52,
        (room()?.height ?? windowSize().height - 40) - headerHeight - 16 - 33,
      ),
    );
  // The Windows host measures an overlay's room against the display rather than the window, so
  // one that would cross the window's edge is cut off there instead of flipping or sliding.
  // This popup is placed from the trigger's own frame instead: the side that has room for it,
  // and centred on the row, hung from its top or from its bottom by where the row is; the panel
  // takes no more height than that leaves.
  function place(frame: Bounds) {
    const win = windowSize(),
      wanted = Math.min(360, win.width - 24),
      toRight = win.width - windowEdge - (frame.origin.x + frame.size.width + dropdownGap),
      toLeft = frame.origin.x - dropdownGap - windowEdge,
      right = toRight >= wanted || (toLeft < wanted && toRight >= toLeft),
      middle = frame.origin.y + frame.size.height / 2,
      below = win.height - windowEdge - frame.origin.y,
      above = frame.origin.y + frame.size.height - windowEdge,
      centred = 2 * Math.min(middle, win.height - middle) - 2 * windowEdge,
      whole = popupMaxHeight + popupFrame,
      around = Math.max(below, above);
    // Centred while the whole panel fits there; otherwise the longer way round, and where even
    // that comes up short, wherever there is the most room.
    let alignment: "start" | "center" | "end" = "center",
      height = centred;
    if (centred < whole && (around >= whole || around > centred)) {
      alignment = below >= above ? "start" : "end";
      height = below >= above ? below : above;
    }
    if (side() !== (right ? "right" : "left")) side.set(right ? "right" : "left");
    if (valign() !== alignment) valign.set(alignment);
    const width = Math.max(240, Math.min(wanted, right ? toRight : toLeft)),
      kept = Math.max(headerHeight, height - popupFrame),
      had = room();
    if (!had || had.width !== width || had.height !== kept)
      room.set({ width, height: kept });
  }
  function placeAgain() {
    void anchor?.measure().then((frame) => {
      if (frame && open())
        place({ origin: frame.pagePosition, size: frame.bounds.size });
    });
  }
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
  function stopTransition() {
    if (transitionTimer !== undefined) clearTimeout(transitionTimer);
    if (transitionFrame !== undefined) cancelAnimationFrame(transitionFrame);
    transitionTimer = undefined;
    transitionFrame = undefined;
    animatedHeight.set(undefined);
    phase.set("idle");
  }
  cleanup(() => {
    gone = true;
    stopTransition();
  });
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
    if (!value) {
      opening = false;
      open.set(false);
      p.openChange(false);
      return;
    }
    // A second press before it showed closes it again.
    if (opening) {
      opening = false;
      return;
    }
    skipExit.set(false);
    initial = p.entry;
    insertionRange = p.range();
    if (formFileRepresentation(initial)) {
      p.w.say("文件参数不能配置动态文本值");
      return;
    }
    page.set("");
    error.set("");
    // It shows once the trigger's frame is read, on the side it then stays.
    opening = true;
    void (anchor?.measure() ?? Promise.resolve(null)).then((frame) => {
      opening = false;
      if (gone) return;
      if (frame) place({ origin: frame.pagePosition, size: frame.bounds.size });
      open.set(true);
      p.openChange(true);
    });
  }
  function enter(source: string) {
    if (phase() !== "idle") return;
    const animate = !page() && !isApipostFunctionSource(source) && !reduceAppMotion();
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
              : templatePage()
                ? fields().functions
                : "",
          formTransforms:
            page() === "function" || templatePage() ? [] : stages(),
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
      skipExit.set(true);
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
                  <Scroll style={{ maxHeight: templateScroll() }}>
                    <View style={{ gap: 7 }}>
                      <Label size={12}>{templateName()}</Label>
                      <CodeField
                        label={templateName()}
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
                    legacy={
                      p.template
                        ? { name: templateNames[p.template], run: () => enter(p.template!) }
                        : undefined
                    }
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
        when={!templatePage()}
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
              label={p.applyLabel||"替换"}
              outline
              disabled={!canApply()}
              style={{ flex: 1, height: 28 }}
              onPress={() => apply("replace")}
            />
            <If when={p.insert !== false}>
              {() => (
                <Button
                  label="插入"
                  outline
                  disabled={!canApply()}
                  style={{ flex: 1, height: 28 }}
                  onPress={() => apply("insert")}
                />
              )}
            </If>
          </View>
        )}
      </If>
    </>
  );

  return (
    <>
      <DropdownPopover
        open={open()}
        exitMotion={!skipExit()}
        onOpenChange={(event) => changeOpen(event.open)}
        placement={side()}
        align={valign()}
        // It follows the trigger: place it again once a scroll or a resize took it out of the window.
        onPosition={(e) => {
          const win = windowSize();
          if (
            open() &&
            (e.bounds.origin.x < 0 ||
              e.bounds.origin.y < 0 ||
              e.bounds.origin.x + e.bounds.size.width > win.width ||
              e.bounds.origin.y + e.bounds.size.height > win.height)
          )
            placeAgain();
        }}
        popupStyle={{ width: popupWidth(), padding: popupPadding }}
        trigger={
          <Button
            id={p.id || "debug-form-dynamic-" + p.index}
            bind={(view) => (anchor = view)}
            title={
              p.entry.dynamic || formFileRepresentation(p.entry)
                ? "编辑动态值 " + (p.entry.key || p.index + 1)
                : "添加动态值"
            }
            label={p.triggerLabel}
            icon="helper-mock"
            size={13}
            expanded={open()}
            color={p.entry.dynamic || open() ? colors().blue : colors().muted}
            style={{ width: p.triggerLabel?76:23, height: 26, paddingHorizontal: 0 }}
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
                paddingVertical: 4,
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
                        style={sourceMenuRowStyle}
                        onPress={() => enter(source().value)}
                      >
                        <SourceMenuRowContent
                          icon={source().icon}
                          color={source().color}
                          title={source().label}
                          hint={source().hint}
                          chrome={sourceChrome()}
                          tileID={"debug-form-dynamic-tile-" + source().value}
                        />
                      </Button>
                    </View>
                  );
                }}
              </Each>
              <If when={!!initial?.dynamic}>
                {() => (
                  <View style={{ ...sourceChrome(), gap: sourceGap }}>
                    <If when={isApipostFunctionSource(initial?.dynamic?.source)}>
                      {() => (
                        <Button
                          label={"编辑 " + templateNames[initial.dynamic.source]}
                          tabStop={!movingMenu()}
                          onPress={() => enter(initial.dynamic.source)}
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
                height: templatePage()
                  ? undefined
                  : (animatedHeight() ?? detailHeight()),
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
                  {active()?.label || templateName()}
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
                  flex: templatePage() ? undefined : 1,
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
