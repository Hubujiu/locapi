import { View, signal, type InputRef, type ViewStyle } from "nsh";
import { Button, Choice, Field, Label, caption, colors, row } from "./controls";

const statuses = [
  ["200", "成功", "请求成功并返回响应。"],
  ["201", "已创建", "请求成功并创建了资源。"],
  ["202", "已接受", "请求已接受，处理可以在稍后完成。"],
  ["204", "无内容", "请求成功，响应不携带正文。"],
  ["301", "永久重定向", "资源已迁移到新的位置。"],
  ["302", "临时重定向", "本次请求可转到新的位置。"],
  ["304", "未修改", "内容未变，可使用缓存中的副本。"],
  ["400", "错误请求", "检查请求语法、字段和参数。"],
  ["401", "需要认证", "请求需要有效的身份凭据。"],
  ["403", "禁止访问", "服务理解了请求，但拒绝处理。"],
  ["404", "未找到", "请求的资源不存在或未公开。"],
  ["409", "冲突", "请求与资源的当前状态冲突。"],
  ["415", "不支持的媒体类型", "服务不支持请求正文的媒体类型。"],
  ["422", "无法处理的内容", "请求内容可识别，但其中的指令无法处理。"],
  ["429", "请求过多", "请求频率超出服务限制。"],
  ["500", "内部错误", "服务遇到无法完成请求的错误。"],
  ["502", "网关错误", "网关收到了无效的上游响应。"],
  ["503", "服务不可用", "服务暂时无法处理请求。"],
  ["504", "网关超时", "网关未及时收到上游响应。"],
];

const mediaTypes = [
  ["application/json", "JSON"],
  ["application/xml", "XML"],
  ["text/html", "HTML"],
  ["text/plain", "纯文本"],
  ["application/octet-stream", "二进制"],
];

function responsePresets(kind: "status" | "media", short = false) {
  return kind === "status"
    ? statuses.map(([value, label, help]) => ({
        value,
        label: value + "  " + caption(label),
        help: caption(help),
      }))
    : mediaTypes.map(([value, label]) => ({
        value,
        label: caption(label) + (short ? "" : "  " + value),
      }));
}

export function ResponseExpectationSelect(p: {
  id: string;
  label: string;
  kind: "status" | "media";
  value: string;
  change: (value: string) => void;
  submit?: () => void;
  disabled?: boolean;
}) {
  const custom = signal(false);
  let input: InputRef | undefined;
  let choice: { focus(): void } | undefined;
  const chooseCustom = "__custom__";
  const options = () => {
    const presets = responsePresets(p.kind, true);
    return [
      ...presets,
      ...(p.value && !presets.some((item) => item.value === p.value)
        ? [{ value: p.value, label: p.value }]
        : []),
      { value: chooseCustom, label: caption("自定义") + "…" },
    ];
  };
  return (
    <If
      when={custom()}
      else={
        <Choice
          id={p.id + "-presets"}
          bind={(v) => (choice = v)}
          label={caption(p.label)}
          disabled={p.disabled}
          value={p.value}
          displayValue={p.kind === "status" ? p.value : undefined}
          options={options()}
          popupAlign="end"
          popupMinWidth={p.kind === "status" ? 192 : undefined}
          style={{ height: 32, borderWidth: 1, borderColor: colors().edge, backgroundColor: colors().bg }}
          change={(value) => {
            if (value !== chooseCustom) {
              p.change(value);
              return;
            }
            custom.set(true);
            requestAnimationFrame(() => {
              input?.focus();
              input?.setSelection(0, p.value.length);
            });
          }}
        />
      }
    >
      {() => (
        <View style={{ ...row, gap: 3 }}>
          <Field id={p.id} label={caption(p.label)} bind={(v) => (input = v)} disabled={p.disabled}
            value={p.value} change={p.change} submit={p.submit} style={{ flex: 1 }} />
          <Button icon="chevron-down" title={caption("返回预设")} disabled={p.disabled}
            onPress={() => {
              custom.set(false);
              requestAnimationFrame(() => choice?.focus());
            }} />
        </View>
      )}
    </If>
  );
}

export function ResponsePresetField(p: {
  id: string;
  label: string;
  kind: "status" | "media";
  value: string;
  change: (value: string) => void;
  style?: ViewStyle;
  bind?: (ref: { focus(): void }) => void;
}) {
  const isStatus = p.kind === "status";
  const menuLabel = caption(isStatus ? "常用状态码" : "常用内容格式");
  const presets = responsePresets(p.kind);
  return (
    <View style={{ gap: 4, ...p.style }}>
      <Label size={12} color={colors().secondary}>{caption(p.label)}</Label>
      <View style={{ ...row, gap: 4 }}>
        <Field
          id={p.id}
          label={p.label}
          placeholder={isStatus ? "200 / 4XX / default" : "application/json"}
          bind={p.bind}
          value={p.value}
          change={p.change}
          style={{ flex: 1, minWidth: 0 }}
        />
        <Choice
          id={p.id + "-presets"}
          label={menuLabel}
          value=""
          options={presets}
          change={p.change}
          valueTooltip={menuLabel}
          popupMinWidth={250}
          popupAlign="end"
          style={{
            width: 32,
            height: 32,
            borderWidth: 1,
            borderColor: colors().line,
            backgroundColor: colors().subtle,
          }}
        />
      </View>
    </View>
  );
}
