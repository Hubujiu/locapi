import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { View, cleanup, effect, signal } from "nsh";
import { Button, Choice, Label, colors, row } from "./controls";
import { CookieLibrary } from "./CookieLibrary";
import { RequestForm } from "./RequestForm";
import type { Workspace } from "./workspace";

const encoding = [
  { value: "raw", label: "保持原值" },
  { value: "apipost", label: "名称和值：避免重复编码" },
  { value: "apipost-name", label: "仅名称：避免重复编码" },
];

export function CookiePairs(p: { w: Workspace }) {
  const w = p.w,
    owner = w.project()!.id,
    id = w.selected(),
    r = () => w.current()!;
  const jar = signal<string | null>(null);
  let opener: { focus: () => void } | undefined,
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
    w.parameter() === "cookies";
  effect(() => {
    if (jar() !== null && (!owns() || jar() !== w.environment())) jar.set(null);
  });
  function closeJar() {
    jar.set(null);
    setTimeout(() => {
      if (owns()) opener?.focus();
    }, 0);
  }
  return (
    <RequestForm
      w={w}
      group="cookies"
      footer={
        <View style={{ gap: 10 }}>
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
        </View>
      }
    />
  );
}
