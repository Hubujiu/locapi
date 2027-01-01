import { Scroll, signal } from "nsh";
import { Button, Label, caption, colors, points } from "./controls";
import { ParameterDraftTable } from "./requests/RequestForm";
import { rawBodyFields } from "./raw-body-json";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

export function RawBodyDescriptions(p: {
  w: Workspace;
  body: () => string;
  schema: () => RecordData | undefined;
  close: () => void;
}) {
  let revision = 0;
  function extract() {
    const key = ++revision;
    try {
      const rows = rawBodyFields(p.body(), p.schema()).map((field) => ({
        key: field.path,
        value: field.value,
        enabled: true,
        description: field.description,
        schema: { type: field.type },
      }));
      return { key, rows, error: "" };
    } catch (cause) {
      return { key, rows: [], error: (cause as Error).message };
    }
  }
  const result = signal(extract());
  const count = signal(result().rows.length);
  function reextract() {
    const next = extract();
    count.set(next.rows.length);
    result.set(next);
  }
  return (
    <ShareWindow
      title={caption("提取字段描述")}
      width={1000}
      height={Math.min(560, 177 + (count() + 1) * Math.max(38, points(27) + 11))}
      splitEditor
      splitStyle={{ paddingVertical: 10 }}
      close={p.close}
      action={caption("关闭")}
      submit="close"
      footerTools={
        <Button
          id="raw-body-reextract"
          label={caption("重新提取")}
          icon="restart"
          outline
          onPress={reextract}
        />
      }
    >
      <Each of={[result()]} key={(entry) => entry.key}>
        {(entry) => (
          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <If when={!!entry().error}>
              {() => <Label wrap color={colors().red}>{caption(entry().error)}</Label>}
            </If>
            <ParameterDraftTable
              w={p.w}
              prefix="description-param"
              initial={entry().rows}
              change={(rows) => count.set(rows.length)}
            />
          </Scroll>
        )}
      </Each>
    </ShareWindow>
  );
}
