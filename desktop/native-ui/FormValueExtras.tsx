import { Clipboard, Scroll, View, cleanup, effect, signal } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { dateFormatPresets, dateOffsets } from "../../src/shared/date-formats.js";
import {
  formBuiltins,
  formHashAlgorithms,
} from "../../src/shared/form-transform-model.js";
import { Button, Choice, Field, Glyph, Label, colors, row } from "./controls";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

export type FormTransform =
  | { kind: "builtin"; name: string; args: string[] }
  | { kind: "custom"; name: string };
const builtins = formBuiltins as Record<string, string[]>;
export const transformName = (step: FormTransform) =>
  step.kind === "builtin" && step.args.length
    ? `${step.name}(${step.args.map((value) => JSON.stringify(value)).join(", ")})`
    : step.name;
export const projectValueFunctions = (w: Workspace): RecordData[] =>
  (w.project()?.settings?.functions || []).filter(
    (item: RecordData) => item.kind === "transform",
  );

export function FormValueEmpty(p: { hint?: string }) {
  return (
    <View
      style={{
        flex: 1,
        minHeight: 58,
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
      }}
    >
      <Glyph name="body-empty" variant="solid-tint" size={38} color={colors().muted} />
      <Label size={12} color={colors().muted}>
        暂无数据
      </Label>
      <If when={p.hint}>
        {() => (
          <Label size={12} color={colors().muted}>
            {p.hint}
          </Label>
        )}
      </If>
    </View>
  );
}

function ValueReadback(p: {
  label: string;
  text: string;
  refresh?: () => void;
  error?: boolean;
}) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ ...row, gap: 3 }}>
        <Label size={12} color={colors().muted}>
          {p.label}
        </Label>
        <If when={p.refresh}>
          {() => (
            <Button
              title="刷新预览"
              icon="restart"
              size={11}
              style={{ height: 20, width: 22, paddingHorizontal: 0 }}
              onPress={p.refresh}
            />
          )}
        </If>
      </View>
      <View
        style={{
          ...row,
          minHeight: 28,
          paddingLeft: 8,
          borderRadius: cornerRadius,
          borderWidth: 1,
          borderColor: colors().line,
          backgroundColor: colors().subtle,
        }}
      >
        <Label
          style={{ flex: 1, minWidth: 0 }}
          size={12}
          color={p.error ? colors().red : colors().secondary}
        >
          {p.text}
        </Label>
        <Button
          title={"复制" + p.label}
          icon="copy-request"
          size={12}
          disabled={!p.text}
          style={{ width: 26, height: 25, paddingHorizontal: 0 }}
          onPress={() => void Clipboard.writeText(p.text)}
        />
      </View>
    </View>
  );
}

export function FormValuePreview(p: {
  w: Workspace;
  spec?: RecordData;
  expression: string;
}) {
  const sample = signal(""),
    pending = signal(false),
    failed = signal(false),
    refresh = signal(0);
  effect(() => {
    refresh();
    const spec = p.spec;
    const environmentId = p.w.environment();
    const postmanCollectionId = p.w.current()?.postmanCollectionId;
    sample.set("");
    failed.set(false);
    if (!spec) {
      pending.set(false);
      return;
    }
    const read = (value: unknown) =>
      typeof value === "string" ? value : (JSON.stringify(value) ?? "");
    if (
      spec.source === "fixed" &&
      !spec.functions?.length &&
      !spec.formTransforms?.length
    ) {
      sample.set(read(spec.value));
      pending.set(false);
      return;
    }
    const controller = new AbortController();
    pending.set(true);
    const pendingTimer = setTimeout(() => {
      void p.w
        .api(
          p.w.projectPath() + "/dynamic-preview",
          "POST",
          { spec, environmentId, postmanCollectionId },
          controller.signal,
        )
        .then(({ value }) => {
          if (!controller.signal.aborted) sample.set(read(value));
        })
        .catch((error: Error) => {
          if (controller.signal.aborted) return;
          sample.set(error.message);
          failed.set(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) pending.set(false);
        });
    }, 150);
    cleanup(() => {
      clearTimeout(pendingTimer);
      controller.abort();
    });
  });
  return (
    <If when={p.expression} else={<FormValueEmpty />}>
      {() => (
        <View
          style={{ flex: 1, minHeight: 0, justifyContent: "flex-end", gap: 5 }}
        >
          <ValueReadback label="表达式" text={p.expression} />
          <ValueReadback
            label="预览"
            text={
              pending() ? "正在生成…" : sample() || (p.spec ? "（空值）" : "—")
            }
            refresh={() => refresh.set(refresh() + 1)}
            error={failed()}
          />
        </View>
      )}
    </If>
  );
}

export function FormTransformRows(p: {
  stages: FormTransform[];
  change: (next: FormTransform[]) => void;
  add: () => void;
}) {
  function move(index: number, step: number) {
    const next = p.stages.slice(),
      other = index + step;
    if (!next[other]) return;
    [next[index], next[other]] = [next[other], next[index]];
    p.change(next);
  }
  function argsAt(index: number, arg: number, value: string) {
    p.change(
      p.stages.map((step, i) =>
        i === index && step.kind === "builtin"
          ? {
              ...step,
              args: step.args.map((original, j) =>
                j === arg ? value : original,
              ),
            }
          : step,
      ),
    );
  }
  return (
    <View style={{ gap: 4 }}>
      <If when={p.stages.length}>
        {() => (
          <Scroll style={{ maxHeight: 154 }}>
            <View style={{ gap: 4 }}>
              <Each
                of={p.stages.map((_, index) => index)}
                key={(index) => index}
              >
                {(index) => {
                  const step = () => p.stages[index()];
                  const args = () => {
                    const current = step();
                    return current?.kind === "builtin" ? current.args : [];
                  };
                  return (
                    <View
                      testID={"form-transform-" + index()}
                      style={{
                        gap: 4,
                        padding: 4,
                        borderRadius: cornerRadius,
                        backgroundColor: colors().subtle,
                      }}
                    >
                      <View style={{ ...row, gap: 3 }}>
                        <Label style={{ flex: 1 }} size={12}>
                          {index() + 1}. {step()?.name}
                        </Label>
                        <Button
                          title="上移处理函数"
                          icon="arrow-up"
                          disabled={index() === 0}
                          onPress={() => move(index(), -1)}
                        />
                        <Button
                          title="下移处理函数"
                          icon="arrow-down"
                          disabled={index() === p.stages.length - 1}
                          onPress={() => move(index(), 1)}
                        />
                        <Button
                          title="移除处理函数"
                          icon="close"
                          onPress={() =>
                            p.change(p.stages.filter((_, i) => i !== index()))
                          }
                        />
                      </View>
                      <View style={{ ...row, gap: 4 }}>
                        <Each of={args().map((_, n) => n)} key={(n) => n}>
                          {(n) => (
                            <If
                              when={step()?.name === "sha" || step()?.name === "format"}
                              else={
                                <Field
                                  label={builtins[step().name]?.[n() + 1]}
                                  placeholder={builtins[step().name]?.[n() + 1]}
                                  value={args()[n()] || ""}
                                  style={{ flex: 1, height: 26 }}
                                  change={(value) =>
                                    argsAt(index(), n(), value)
                                  }
                                />
                              }
                            >
                              {() => (
                                <Choice
                                  id={"form-transform-" + index() + "-arg-" + n()}
                                  label={step().name === "sha" ? "SHA 算法" : builtins[step().name][n() + 1]}
                                  value={args()[n()] || ""}
                                  options={(step().name === "sha" ? formHashAlgorithms : n() ? dateOffsets : dateFormatPresets).map((value) => ({
                                    value,
                                    label: value,
                                  }))}
                                  style={{ flex: step().name === "format" && !n() ? 2 : 1, minWidth: 0, height: 26 }}
                                  change={(value) =>
                                    argsAt(index(), n(), value)
                                  }
                                />
                              )}
                            </If>
                          )}
                        </Each>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        )}
      </If>
      <Button
        label="添加处理函数"
        icon="add-circle"
        outline
        disabled={p.stages.length >= 10}
        style={{ height: 29 }}
        onPress={p.add}
      />
    </View>
  );
}

export function FormTransformPicker(p: {
  w: Workspace;
  close: () => void;
  add: (step: FormTransform) => void;
  manage: () => void;
}) {
  const selected = signal<FormTransform>();
  function builtin(name: string) {
    if (name === "format") {
      selected.set({ kind: "builtin", name, args: [dateFormatPresets[1], "+00:00"] });
      return;
    }
    const args = builtins[name]
      .slice(1)
      .map((label) =>
        label === "起始位置" || label === "目标长度"
          ? "0"
          : label === "算法"
            ? "sha1"
            : "",
      );
    selected.set({ kind: "builtin", name, args });
  }
  return (
    <ShareWindow
      title="处理函数"
      width={565}
      height={630}
      form
      action="添加"
      close={p.close}
      submitDisabled={!selected()}
      submit={(dismiss) => {
        const step = selected();
        if (!step) return;
        p.add(step);
        dismiss();
      }}
    >
      <Label size={12} color={colors().muted}>
        内置函数
      </Label>
      <Each of={Object.keys(formBuiltins)}>
        {(name) => (
          <Button
            title={name()}
            selected={
              selected()?.kind === "builtin" && selected()?.name === name()
            }
            style={{ height: 28, justifyContent: "space-between" }}
            onPress={() => builtin(name())}
          >
            <Label>{name()}</Label>
            <Label size={12} color={colors().muted}>
              {builtins[name()][0]}
            </Label>
          </Button>
        )}
      </Each>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Label size={12} color={colors().muted}>
          自定义函数
        </Label>
        <Button label="自定义函数管理" onPress={p.manage} />
      </View>
      <Each of={projectValueFunctions(p.w)} key={(item) => item.name}>
        {(item) => (
          <Button
            label={item().name}
            selected={
              selected()?.kind === "custom" && selected()?.name === item().name
            }
            style={{ justifyContent: "flex-start", height: 28 }}
            onPress={() => selected.set({ kind: "custom", name: item().name })}
          />
        )}
      </Each>
    </ShareWindow>
  );
}

export function FormFunctionPicker(p: {
  w: Workspace;
  name: string;
  choose: (name: string) => void;
  input: string;
  change: (input: string) => void;
  manage: () => void;
  legacy?: { name?: string; run: () => void };
  children: import("nsh").JSX.Element;
}) {
  const open = signal(false);
  const query = signal("");
  const functions = () =>
    projectValueFunctions(p.w).filter((item) =>
      (
        item.name +
        " " +
        (item.description ?? item.apipostSource?.description ?? "")
      )
        .toLowerCase()
        .includes(query().trim().toLowerCase()),
    );
  function show(value: boolean) {
    if (value && !open()) query.set("");
    open.set(value);
  }
  function select(name: string) {
    p.choose(name);
    show(false);
  }
  return (
    <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 8, gap: 6 }}>
      <View style={{ position: "relative", zIndex: 2, gap: 5 }}>
        <Label size={12} color={colors().muted}>
          函数名称
        </Label>
        <View
          style={{
            ...row,
            height: 33,
            borderWidth: 1,
            borderColor: open() ? colors().blue : colors().edge,
            borderRadius: cornerRadius,
          }}
        >
          <Field
            id="form-function-search"
            label="函数名称"
            placeholder="选择一个自定义函数"
            value={open() ? query() : p.name}
            press={() => show(true)}
            change={(value) => {
              show(true);
              query.set(value);
            }}
            cancel={() => show(false)}
            submit={() => {
              if (!open()) show(true);
              else if (functions().length) select(functions()[0].name);
            }}
            style={{
              flex: 1,
              height: 30,
              borderWidth: 0,
              backgroundColor: "transparent",
            }}
          />
          <Button
            title="选择自定义函数"
            icon={open() ? "search" : "chevron-down"}
            expanded={open()}
            size={12}
            style={{ width: 29, height: 29, paddingHorizontal: 0 }}
            onPress={() => show(!open())}
          />
        </View>
        <If when={open()}>
          {() => (
            <View
              testID="form-function-menu"
              style={{
                position: "absolute",
                top: 58,
                left: 0,
                right: 0,
                padding: 6,
                gap: 6,
                borderWidth: 1,
                borderColor: colors().line,
                borderRadius: cornerRadius,
                backgroundColor: colors().surface,
                boxShadow: "0 8px 22px #00000019",
              }}
            >
              <If
                when={functions().length}
                else={
                  <View style={{ height: 119 }}>
                    <FormValueEmpty
                      hint={
                        projectValueFunctions(p.w).length
                          ? "没有匹配的自定义函数"
                          : "可在自定义函数管理中添加"
                      }
                    />
                  </View>
                }
              >
                {() => (
                  <Scroll style={{ maxHeight: 153 }}>
                    <Each of={functions()} key={(item) => item.name}>
                      {(item) => (
                        <Button
                          title={item().name}
                          selected={p.name === item().name}
                          onPress={() => select(item().name)}
                          style={{ justifyContent: "flex-start", gap: 8 }}
                        >
                          <Label>{item().name}</Label>
                          <Label
                            size={11}
                            color={colors().muted}
                            style={{ flex: 1, minWidth: 0 }}
                          >
                            {item().description ??
                              item().apipostSource?.description ??
                              ""}
                          </Label>
                        </Button>
                      )}
                    </Each>
                  </Scroll>
                )}
              </If>
              <View
                style={{
                  borderTopWidth: 1,
                  borderColor: colors().line,
                  paddingTop: 3,
                }}
              >
                <Button
                  label="自定义函数管理"
                  icon="field-settings"
                  style={{ justifyContent: "flex-start" }}
                  onPress={() => {
                    show(false);
                    p.manage();
                  }}
                />
                <If when={!!p.legacy}>
                  {() => (
                    <Button
                      label={"使用 " + (p.legacy!.name || "ApiPost 函数模板")}
                      size={11}
                      color={colors().muted}
                      style={{ justifyContent: "flex-start", height: 24 }}
                      onPress={() => {
                        show(false);
                        p.legacy!.run();
                      }}
                    />
                  )}
                </If>
              </View>
            </View>
          )}
        </If>
      </View>
      <Label size={12} color={colors().muted}>
        函数入参
      </Label>
      <Field
        id="form-function-input"
        label="函数入参"
        placeholder="输入固定值"
        value={p.input}
        change={p.change}
        focus={() => show(false)}
      />
      {p.children}
    </View>
  );
}
