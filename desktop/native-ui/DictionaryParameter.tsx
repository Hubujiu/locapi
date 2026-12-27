import { CodeField } from "./CodeEditor";
import { signal, View } from "nsh";
import {
  effectiveParameterDictionary,
  dictionaryValue,
  matchesDictionarySearch,
} from "../../src/shared/dictionary-parameter-model.js";
import {
  formFileRepresentation,
  formTextExample,
} from "../../src/shared/form-field-types.js";
import { assertModelSchema } from "../../src/shared/model-edit.js";
import { queryTypeSchema } from "../../src/shared/design-query-model.js";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import { Check, Button, Choice, Field, Label, colors, row } from "./controls";
import { ShareWindow } from "./ShareWindow";
import type { RecordData, Workspace } from "./workspace";

export function DictionaryParameter(p: {
  w: Workspace;
  group: string;
  index: number;
  mode: "choose" | "define";
  source?: { entry: RecordData; apply: (row: RecordData) => void };
  close: () => void;
}) {
  const w = p.w,
    request = p.source ? undefined : w.current()!,
    project = w.project()!,
    group = p.group,
    initial = request?.[group] || [],
    entry = p.source?.entry ?? initial[p.index] ?? {};
  const entries = (): RecordData[] =>
    effectiveParameterDictionary(w.project() || {});
  const chosen = signal(entries()[0]?.id || ""),
    search = signal(""),
    desc = signal(entry.description || ""),
    required = signal(entry.required === true),
    raw = signal(JSON.stringify(entry.schema ?? { type: "string" }, null, 2)),
    error = signal("");
  const visibleEntries = () => entries().filter((e) => matchesDictionarySearch(e, search()));
  const selectedEntry = () => visibleEntries().find((e) => e.id === chosen());
  const suggestions = (): RecordData[] =>
    [...(project.settings?.parameterDescriptions || [])].sort(
      (a, b) => Number(b.key === entry.key) - Number(a.key === entry.key),
    );
  const suggestion = signal("");
  let firstField: { focus: () => void } | undefined;
  const suggestedDescription = () =>
    suggestions().find((entry) => entry.key === suggestion())?.description || "";
  function save(dismiss: () => void) {
    try {
      if (
        w.project()?.id !== project.id ||
        (!p.source &&
          (w.current() !== request || (request?.[group] || initial) !== initial))
      )
        throw Error("参数草稿已变化，请重新打开");
      const next = initial.slice();
      let replacement: RecordData,
        capture: RecordData | null = null;
      if (p.mode === "choose") {
        const item = selectedEntry();
        if (!item) throw Error("请选择字典参数");
        if (group === "form" && formFileRepresentation(entry))
          throw Error("请先将文件字段切换为文本");
        const val = dictionaryValue(item);
        replacement = {
          enabled: true,
          ...entry,
          key: item.key,
          value: typeof val === "object" ? JSON.stringify(val) : String(val),
          description: item.description,
          required: item.required === true,
          schema: {
            ...queryTypeSchema(item.type),
            ...(item.type === "array" && item.hints?.uniqueItems ? { uniqueItems: true } : {}),
            ...(item.enum ? { enum: item.enum } : {}),
          },
        };
      } else {
        const schema = JSON.parse(raw());
        assertModelSchema(schema);
        replacement = {
          ...entry,
          description: desc(),
          required: required(),
          schema,
        };
        if (replacement.key && replacement.description)
          capture = {
            key: replacement.key,
            type: schema?.type || "string",
            description: desc(),
            example:
              group === "form"
                ? formTextExample(replacement)
                : replacement.value,
          };
      }
      delete replacement.schemaDefined;
      if (p.source) {
        p.source.apply(replacement);
      } else {
        if (p.index < 0) next.push(replacement);
        else next[p.index] = replacement;
        w.edit({ [group]: next });
        if (capture) w.rememberParameter(capture);
      }
      dismiss();
    } catch (e) {
      error.set((e as Error).message);
    }
  }
  return (
    <ShareWindow
      title={p.mode === "choose" ? "参数字典" : "参数定义"}
      form
      stacked={!!p.source}
      width={570}
      height={p.mode === "choose" ? 306 : suggestions().length ? 443 : 397}
      action={p.mode === "choose" ? "应用" : "保存"}
      submitDisabled={p.mode === "choose" && !selectedEntry()}
      focus={() => firstField?.focus()}
      close={p.close}
      submit={save}
    >
      <If
        when={p.mode === "choose"}
        else={
          <View style={{ gap: 7 }}>
            <Label>说明</Label>
            <Field
              label="参数说明"
              bind={(v) => (firstField = v)}
              value={desc()}
              change={desc.set}
            />
            <If when={suggestions().length}>
              {() => (
                <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
                  <Choice
                    id="parameter-description-library"
                    customNames label="参数说明库条目"
                    value={suggestion()}
                    options={[
                      { value: "", label: "选择说明库条目" },
                      ...suggestions().map((v) => ({
                        value: v.key,
                        label: v.key + " · " + v.description.slice(0, 120),
                      })),
                    ]}
                    change={suggestion.set}
                    style={{ flex: 1, minWidth: 170 }}
                  />
                  <View style={{ ...row, flexShrink: 0, gap: 6 }}>
                    <Button
                      id="parameter-description-replace"
                      label="替换说明"
                      tooltip="用所选条目替换当前说明"
                      disabled={!suggestion()}
                      onPress={() => desc.set(suggestedDescription())}
                    />
                    <Button
                      id="parameter-description-append"
                      label="追加说明"
                      tooltip="保留当前说明，在末尾追加所选条目"
                      disabled={!suggestion()}
                      onPress={() => desc.set(desc() + suggestedDescription())}
                    />
                  </View>
                </View>
              )}
            </If>
            <View style={row}>
              <Check
                layout="cell"
                label="必填"
                checked={required()}
                onChange={() => required.set(!required())}
              />
              <Label>必填</Label>
            </View>
            <Label>JSON Schema</Label>
            <CodeField
              label="参数 JSON Schema"
              language="json"
              value={raw()}
              change={raw.set}
              style={{ height: 140, }}
            />
          </View>
        }
      >
        {() => (
          <View style={{ gap: 7 }}>
            <Field
              label="查找字典参数"
              bind={(v) => (firstField = v)}
              placeholder="搜索名称、备注或描述"
              value={search()}
              change={(v) => {
                search.set(v);
                error.set("");
                const visible = visibleEntries();
                if (!visible.some((e) => e.id === chosen()))
                  chosen.set(visible[0]?.id || "");
              }}
            />
            <If when={visibleEntries().length} else={
              <View style={{
                padding: 12,
                marginTop: 2,
                borderRadius: cornerRadius,
                backgroundColor: colors().panel,
              }}>
                <Label color={colors().muted} wrap>
                  {entries().length ? "暂无匹配参数" : "当前项目暂无字典参数"}
                </Label>
              </View>
            }>
              {() => (
                <Choice
                  customNames label="选择字典参数"
                  options={visibleEntries().map((e) => ({
                    value: e.id,
                    label: e.key + " · " + e.type + (e.description ? " · " + e.description : ""),
                  }))}
                  value={chosen()}
                  change={chosen.set}
                />
              )}
            </If>
          </View>
        )}
      </If>
      <If when={error()}>
        {() => (
          <Label color={colors().red} wrap>
            {error()}
          </Label>
        )}
      </If>
    </ShareWindow>
  );
}
