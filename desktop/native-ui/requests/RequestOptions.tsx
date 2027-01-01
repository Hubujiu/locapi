import { codeFontFamily } from "../typography";
import { View, signal, windowSize, type JSX } from "nsh";
import { Check, Button, Choice, Field, Label, caption, colors, row } from "../controls";
import type { RecordData, Workspace } from "../workspace";

const tlsFields = [
  ["ca", "自定义 CA（PEM）"],
  ["proxyCa", "HTTPS代理 CA（PEM，与目标站点CA分开）"],
  ["cert", "客户端证书（PEM）"],
  ["key", "客户端私钥（PEM）"],
  ["passphrase", "私钥口令"],
];
function Option(p: { label: string; narrow: boolean; children: JSX.Element }) {
  return (
    <View
      style={{
        flexDirection: p.narrow ? "column" : "row",
        alignItems: p.narrow ? "stretch" : "flex-start",
        gap: 7,
      }}
    >
      <Label
        wrap
        color={colors().secondary}
        style={{
          width: p.narrow ? undefined : 176,
          paddingTop: p.narrow ? 0 : 6,
        }}
      >
        {p.label}
      </Label>
      <View style={{ flex: p.narrow ? undefined : 1, minWidth: 0, gap: 4 }}>
        {p.children}
      </View>
    </View>
  );
}
export function RequestOptions(p: { w: Workspace }) {
  const w = p.w,
    r = () => w.current()!;
  const containerWidth = signal(0);
  const narrow = () =>
    containerWidth() > 0 ? containerWidth() < 480 : windowSize().width < 760;
  const invalid = (key: string) => w.designInputs()[r().id]?.[key];
  function parse(key: string, text: string, edit: () => void) {
    try {
      edit();
      w.pendingDesign(r().id, key);
    } catch (e) {
      w.pendingDesign(r().id, key, { text, error: (e as Error).message });
    }
  }
  function issue(key: string) {
    return (
      <If when={!!invalid(key)}>
        {() => (
          <View style={{ ...row, gap: 6 }}>
            <Label wrap color={colors().red} style={{ flex: 1 }}>
              {invalid(key)?.error}
            </Label>
            <Button
              label="撤回输入"
              onPress={() => w.pendingDesign(r().id, key)}
            />
          </View>
        )}
      </If>
    );
  }
  return (
    <View
      onLayout={(e) => containerWidth.set(e.bounds.size.width)}
      style={{ gap: 10 }}
    >
      <Option label={caption("绑定服务")} narrow={narrow()}>
        <Choice
          id="request-option-service"
          customNames label={caption("绑定服务")}
          options={[
            { value: "", label: caption("完整 URL 直连 / 相对路径继承目录") },
            ...(w.project()?.servers || []).map((server: RecordData) => ({
              value: server.id,
              label: server.name,
            })),
          ]}
          value={r().serviceId || ""}
          change={(serviceId) => w.edit({ serviceId })}
          style={{ height: 32, borderWidth: 1, borderColor: colors().edge }}
        />
      </Option>
      <Option label="全局请求参数" narrow={narrow()}>
        <View style={row}>
          <Check
            layout="cell"
            label="继承项目及目录公共参数"
            checked={r().inheritGlobalParameters !== false}
            onChange={() =>
              w.edit({
                inheritGlobalParameters: r().inheritGlobalParameters === false,
              })
            }
          />
          <Label wrap style={{ flex: 1, minWidth: 0 }}>
            继承项目及目录 Header / Query / Cookie / 表单参数
          </Label>
        </View>
      </Option>
      <Option label="超时（ms）" narrow={narrow()}>
        <Field
          label="超时（ms）"
          value={invalid("timeout")?.text ?? String(r().timeout ?? 15000)}
          change={(v) =>
            parse("timeout", v, () => {
              const n = Number(v);
              if (!Number.isInteger(n) || n < 100 || n > 60000)
                throw Error("超时须为 100 至 60000 毫秒");
              w.edit({ timeout: n });
            })
          }
        />
        {issue("timeout")}
      </Option>
      <Option label="HTTP/HTTPS 代理" narrow={narrow()}>
        <Field
          label="HTTP/HTTPS 代理"
          placeholder="http://127.0.0.1:8080"
          value={r().proxy || ""}
          change={(proxy) => w.edit({ proxy })}
        />
      </Option>
      <Each of={tlsFields} key={(f) => f[0]}>
        {(f) => (
          <Option label={f()[1]} narrow={narrow()}>
            <Field
              label={f()[1]}
              value={r().tls?.[f()[0]] || ""}
              multiline={f()[0] !== "passphrase"}
              secret={f()[0] === "passphrase"}
              style={
                f()[0] === "passphrase"
                  ? {}
                  : { height: 74, fontFamily: codeFontFamily }
              }
              change={(v) => w.edit({ tls: { ...r().tls, [f()[0]]: v } })}
            />
          </Option>
        )}
      </Each>
      <Label wrap color={colors().muted}>
        TLS 校验始终开启，可粘贴自定义
        CA。保存接口会将证书和私钥写入本地项目，导出前请删除敏感凭据。执行计划保存独立快照。
      </Label>
    </View>
  );
}
