import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Scroll, View, cleanup, effect, signal } from "nsh";
import {
  debugPairFromKey,
  debugPairSelection,
} from "../../src/shared/debug-pair-model.js";
import { Button, Choice, Field, Label, colors, row } from "./controls";
import { CookieLibrary } from "./CookieLibrary";
import { PairCommands, PairDialog, type PairCommand } from "./PairCommands";
import { ShareCheck } from "./SharePicker";
import type { RecordData, Workspace } from "./workspace";

const encoding = [
  { value: "raw", label: "保持原值" },
  { value: "apipost", label: "名称和值：避免重复编码" },
  { value: "apipost-name", label: "仅名称：避免重复编码" },
];
const smallButton = {
  height: 26,
  paddingHorizontal: 5,
  borderRadius: cornerRadius,
};
export function CookiePairs(p: { w: Workspace }) {
  const w = p.w,
    group = "cookies",
    owner = w.project()!.id,
    id = w.selected(),
    r = () => w.current()!;
  const rows = (): RecordData[] => r()?.cookies || [];
  const label = "Cookie";
  const compact = r().graphqlEditorVersion !== 1;
  const blank = signal(""),
    nextEnabled = signal(true),
    dialog = signal<PairCommand | null>(null);
  const jar = signal<string | null>(null),
    width = signal(850),
    refs = new Map<number, any>();
  let opener: any,
    live = true;
  cleanup(() => {
    live = false;
  });
  const owns = () =>
    live &&
    w.project()?.id === owner &&
    w.selected() === id &&
    w.pane() === "apis" &&
    (w.mode() === "调试" || w.mode() === "一键压测") &&
    w.parameter() === group;
  effect(() => {
    if (jar() !== null && jar() !== w.environment()) jar.set(null);
  });
  function write(list: RecordData[]) {
    if (owns()) w.edit({ [group]: list });
  }
  function patch(index: number, fields: RecordData) {
    if (owns() && rows()[index])
      w.replacePair(group, index, { ...rows()[index], ...fields });
  }
  function name(index: number, key: string) {
    if (!owns()) return;
    if (index < rows().length) {
      patch(index, { key });
      return;
    }
    const entry = debugPairFromKey(key);
    if (!entry) {
      blank.set(key);
      return;
    }
    write([...rows(), { ...entry, enabled: nextEnabled() }]);
    blank.set("");
    nextEnabled.set(true);
  }
  const aggregate = () => debugPairSelection(rows());
  const cell = { flex: 1, minWidth: 0 };
  const fieldStyle = {
    ...cell,
    height: 30,
    paddingHorizontal: 4,
    borderColor: "transparent",
  };
  const mobile = () => width() < 525;
  const firstInset = () => (compact && !mobile() ? 6 : 2);
  function closeJar() {
    jar.set(null);
    setTimeout(() => {
      if (owns()) opener?.focus();
    }, 0);
  }
  return (
    <Scroll style={{ flex: 1 }}>
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{ paddingTop: 10, paddingBottom: 14, gap: 10 }}
      >
        <View
          style={{
            borderWidth: 1,
            borderColor: colors().line,
            borderRadius: cornerRadius + 1,
            backgroundColor: colors().bg,
            overflow: "hidden",
          }}
        >
          <Scroll horizontal>
            <View style={{ width: Math.max(460, width() - 2) }}>
          <View
            style={{
              ...row,
              paddingHorizontal: 10,
              minHeight: 34,
              gap: 6,
              backgroundColor: colors().subtle,
            }}
          >
            <View style={{ ...row, ...cell, gap: 6, paddingLeft: firstInset() }}>
              <If when={compact}>
                {() => (
                  <ShareCheck
                    label={"启用全部 " + label + " 参数"}
                    on={aggregate().checked}
                    mixed={aggregate().indeterminate}
                    size={15}
                    disabled={aggregate().disabled}
                    change={() =>
                      write(
                        rows().map((v) => ({
                          ...v,
                          enabled: !aggregate().checked,
                        })),
                      )
                    }
                  />
                )}
              </If>
              <Label
                size={12}
                color={colors().muted}
                style={{ fontWeight: "500" }}
              >
                参数名
              </Label>
            </View>
            <View style={{ ...row, ...cell, gap: 4 }}>
              <Label
                size={12}
                color={colors().muted}
                style={{ fontWeight: "500" }}
              >
                参数值
              </Label>
            </View>
            <Label
              size={12}
              color={colors().muted}
              style={{ ...cell, fontWeight: "500" }}
            >
              描述
            </Label>
          </View>
          <Each
            of={Array.from({ length: rows().length + 1 }, (_, i) => i)}
            key={(i) => i}
          >
            {(pos) => {
              const i = () => pos(),
                pending = () => i() === rows().length,
                item = (): RecordData => rows()[i()] || {};
              const value = () =>
                pending() ? blank() : String(item().key ?? "");
              const nameLabel = () =>
                pending() ? "新" + label + "参数名" : "参数名";
              const actions = () => (
                <PairCommands
                  w={w}
                  group={group}
                  index={i()}
                  entry={item()}
                  buttonStyle={smallButton}
                  open={dialog.set}
                  remove={() => write(rows().filter((_, j) => j !== i()))}
                />
              );
              return (
                <View
                  style={{
                    borderTopWidth: 1,
                    borderColor: colors().line,
                    paddingHorizontal: 10,
                    paddingVertical: 2,
                    gap: 2,
                  }}
                >
                  <View style={{ ...row, gap: 6, minHeight: 32 }}>
                    <View
                      style={{ ...row, ...cell, gap: 4, paddingLeft: firstInset() }}
                    >
                      <If
                        when={compact || !pending()}
                        else={
                          <Button
                            title={"添加" + label + "参数"}
                            icon="add"
                            size={14}
                            color={colors().blue}
                            style={{
                              height: 25,
                              width: 26,
                              paddingHorizontal: 0,
                            }}
                            onPress={() => refs.get(i())?.focus()}
                          />
                        }
                      >
                        {() => (
                          <ShareCheck
                            size={15}
                            label={
                              pending()
                                ? "启用新 " + label + " 参数"
                                : "启用参数"
                            }
                            on={
                              pending()
                                ? nextEnabled()
                                : item().enabled !== false
                            }
                            change={() =>
                              pending()
                                ? nextEnabled.set(!nextEnabled())
                                : patch(i(), {
                                    enabled: item().enabled === false,
                                  })
                            }
                          />
                        )}
                      </If>
                      <Field
                        id={"debug-" + group + "-key-" + i()}
                        label={nameLabel()}
                        value={value()}
                        bind={(v) => refs.set(i(), v)}
                        change={(value) => name(i(), value)}
                        revealStart
                        style={fieldStyle}
                      />
                    </View>
                    <View style={cell}>
                      <If when={!pending()}>
                        {() => (
                          <Field
                            id={"debug-" + group + "-value-" + i()}
                            label="参数值"
                            placeholder="参数值 / {{变量}}"
                            value={String(item().value ?? "")}
                            change={(value) => patch(i(), { value })}
                            revealStart
                            style={{ ...fieldStyle, flex: undefined }}
                          />
                        )}
                      </If>
                    </View>
                    <View style={{ ...cell, alignItems: "stretch" }}>
                      <If
                        when={pending()}
                        else={
                          <>
                            <If when={!!item().description}>
                              {() => (
                                <Label wrap size={12}>
                                  {item().description}
                                </Label>
                              )}
                            </If>
                            <If when={!mobile()}>{actions}</If>
                          </>
                        }
                      >
                        {() => (
                          <Button
                            label="字典"
                            title="从字典添加"
                            size={12}
                            style={{ ...smallButton, alignSelf: "flex-end" }}
                            onPress={() =>
                              dialog.set({ mode: "choose", index: -1 })
                            }
                          />
                        )}
                      </If>
                    </View>
                  </View>
                  <If when={!pending() && mobile()}>{actions}</If>
                </View>
              );
            }}
          </Each>
            </View>
          </Scroll>
        </View>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Button
            id="cookie-manager"
            label="Cookie管理器"
            outline
            bind={(v) => (opener = v)}
            style={{ height: 35 }}
            onPress={() => jar.set(w.environment())}
          />
          <Label wrap color={colors().muted}>
            按项目与环境隔离，默认关闭
          </Label>
        </View>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Label>参数表 Cookie 编码</Label>
          <Choice
            label="参数表 Cookie 编码"
            value={r().cookieEncoding || "raw"}
            options={encoding}
            style={{
              height: 36,
              minWidth: 178,
              maxWidth: "100%",
              flexShrink: 1,
              borderWidth: 1,
              borderRadius: cornerRadius,
              borderColor: colors().edge,
            }}
            change={(cookieEncoding) => w.edit({ cookieEncoding })}
          />
        </View>
        <Label wrap color={colors().muted}>
          只作用于参数表，不重写显式 Cookie 请求头或 Cookie 管理器内容。
        </Label>
        <If when={jar() !== null && jar() === w.environment()}>
          {() => (
            <CookieLibrary
              w={w}
              environment={jar()!}
              current={() => owns() && jar() === w.environment()}
              close={closeJar}
            />
          )}
        </If>
        <If when={dialog()}>
          {() => (
            <PairDialog
              w={w}
              group={group}
              command={dialog()!}
              close={() => dialog.set(null)}
            />
          )}
        </If>
      </View>
    </Scroll>
  );
}
