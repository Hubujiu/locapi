import { signal, View, type JSX } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { iconSize, Field, Glyph, Label, caption, colors, row } from "./controls";
import { ResponseExpectationSelect } from "./ResponsePresetField";

type Fields = { name: string; status: string; media: string; delay: string };

export function ExpectationSettingsForm(p: {
  id: string;
  fields: Fields;
  creation?: boolean;
  readonly?: boolean;
  change: (patch: Partial<Fields>) => void;
  submit?: () => void;
  children?: JSX.Element;
}) {
  const width = signal(860);
  const columns = () => (p.creation ? 1 : width() >= 670 ? 4 : width() >= 330 ? 2 : 1);
  function field(label: string, control: JSX.Element) {
    return (
      <View
        style={{
          width: Math.floor(
            Math.max(0, (width() - (columns() - 1) * 8) / columns()),
          ),
          gap: 10,
        }}
      >
        <View style={{ ...row, gap: 2 }}>
          <Glyph name="asterisk" size={iconSize.mark} color={colors().red} />
          <Label size={12} color={colors().secondary} wrap>
            {caption(label)}
          </Label>
        </View>
        {control}
      </View>
    );
  }
  return (
    <View
      testID={p.id + "-form"}
      style={{
        backgroundColor: colors().subtle,
        borderRadius: cornerRadius,
        padding: 12,
        gap: 10,
      }}
    >
      <View
        onLayout={(event) => width.set(event.bounds.size.width)}
        style={{ ...row, flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}
      >
        {field(
          "期望名称",
          <Field
            id={p.id + "-description"}
            label={caption("期望名称")}
            value={p.fields.name}
            readonly={p.readonly}
            change={(name) => p.change({ name })}
            submit={p.submit}
            style={{ height: 32 }}
          />,
        )}
        {field(
          "返回HTTP状态码",
          p.creation ? <ResponseExpectationSelect
            id={p.id + "-status"}
            label="状态码"
            kind="status"
            value={p.fields.status}
            change={(status) => p.change({ status })}
            submit={p.submit}
          /> :
          <Field
            id={p.id + "-status"}
            label={caption("返回HTTP状态码")}
            value={p.fields.status}
            readonly={p.readonly}
            change={(status) => p.change({ status })}
            submit={p.submit}
            style={{ height: 32 }}
          />,
        )}
        {field(
          "返回内容格式",
          <ResponseExpectationSelect
            id={p.id + "-media"}
            label="返回内容格式"
            kind="media"
            value={p.fields.media}
            disabled={p.readonly}
            change={(media) => p.change({ media })}
            submit={p.submit}
          />,
        )}
        {field(
          "返回延迟",
          <View style={{ height: 32 }}>
            <Field
              id={p.id + "-delay"}
              label={caption("返回延迟")}
              value={p.fields.delay}
              readonly={p.readonly}
              change={(delay) => p.change({ delay })}
              submit={p.submit}
              style={{ height: 32, paddingRight: 34 }}
            />
            <View
              style={{
                pointerEvents: "none",
                position: "absolute",
                right: 10,
                top: 0,
                bottom: 0,
                justifyContent: "center",
              }}
            >
              <Label size={11} color={colors().muted}>
                ms
              </Label>
            </View>
          </View>,
        )}
      </View>
      {p.children}
    </View>
  );
}
