import { postSample } from "./project-api";
import { View, cleanup, computed, signal } from "nsh";
import {
  graphQLResponseFormats,
  prepareGraphQLNamedQueryChange,
  readGraphQLNamedQueries,
  readGraphQLNamedResponse,
} from "../../src/shared/graphql-named-queries.js";
import { Button, Label, MenuChoice, caption, colors, options, row } from "./controls";
import { CodeField } from "./CodeEditor";
import { ShareWindow } from "./ShareWindow";
import { GraphQLBody } from "./BodyFields";
import { RequestSchema } from "./requests/RequestSchema";
import { RawRequestBody } from "./RawRequestBody";
import { DesignResponses } from "./DesignResponses";
import type { RecordData, Workspace } from "./workspace";

const tabs = [
  { key: "schema", label: "数据结构", id: "graphql-response-schema" },
  { key: "example", label: "示例", id: "graphql-response-example" },
];
const bodyKey = "graphql-response-example";

export function GraphQLDesign(p: { w: Workspace }) {
  const w = p.w;
  const active = () => readGraphQLNamedQueries(w.current())?.activeId;
  const extra = signal(!!w.current()?.examples?.length);
  return (
    <View style={{ gap: 10 }}>
      <GraphQLBody w={w} design />
      <Each of={active() ? [active()!] : []} key={(id) => id}>
        {(id) => <QueryResponse w={w} query={id()} />}
      </Each>
      <Button id="graphql-http-responses" label={caption("HTTP 响应示例")}
        expanded={extra()} icon={extra() ? "chevron-down" : "chevron-right"}
        style={{ alignSelf: "flex-start" }} onPress={() => extra.set(!extra())} />
      <If when={extra()}>{() => <DesignResponses w={w} />}</If>
    </View>
  );
}

function QueryResponse(p: { w: Workspace; query: string }) {
  const { w, query } = p;
  const request = w.selected();
  const project = w.project()?.id;
  const response = computed<RecordData>(() => readGraphQLNamedResponse(w.current(), query) ?? { format: "JSON", body: "" });
  const draft = () => w.designInputs()[request]?.[bodyKey];
  const format = () => response().format;
  const structured = () => ["JSON", "XML"].includes(format());
  const view = signal(draft() || !structured() ? "example" : "schema");
  const helper = signal(false);
  const expanded = signal(false);
  const example = signal("");
  let editor: { focus(): void } | undefined;
  let mounted = true;
  cleanup(() => { mounted = false; });
  // A named query's example and schema are independent of the POST body.
  const current = computed(() => ({
    id: request,
    schema: response().schema ?? {},
    body: draft()?.text ?? response().body,
    bodyType: format() === "JSON" ? "json" : "raw",
    rawFormat: format() === "XML" ? "xml" : format() === "HTML" ? "html" : "plain",
  }));
  function edit(patch: RecordData) {
    const source = w.current();
    if (!mounted || project !== w.project()?.id || request !== source?.id ||
        readGraphQLNamedQueries(source)?.activeId !== query) return;
    const next = { ...response() };
    if ("format" in patch) next.format = patch.format;
    if ("schema" in patch) {
      if (patch.schema === true) delete next.schema;
      else next.schema = patch.schema;
    }
    if ("body" in patch) next.body = patch.body;
    let change;
    try {
      change = prepareGraphQLNamedQueryChange(source, { type: "response", id: query, response: next });
    } catch (failure) {
      if (!("body" in patch) || "schema" in patch) throw failure;
      w.pendingDesign(request, bodyKey, { text: patch.body, error: (failure as Error).message });
      return;
    }
    if (change) w.edit(change);
    if ("body" in patch) w.pendingDesign(request, bodyKey);
  }
  const scoped: Workspace = {
    ...w, current, edit,
    async generateBody() {
      const source = current();
      const result = await postSample(w.api, w.projectPath(), { schema: source.schema });
      if (!mounted || current() !== source) throw Error("响应示例已变化，请重新生成");
      edit({ body: JSON.stringify(result.sample, null, 2) });
    },
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ ...row, gap: 8 }}>
        <Label bold>{caption("响应")}</Label>
        <MenuChoice id="graphql-response-format" label={caption("响应格式")}
          value={format()} options={options(graphQLResponseFormats)} bordered
          disabled={!!w.schemaInputs()[request] || !!w.designInputs()[request]?.["request-schema-field"]}
          change={(format) => w.act(() => {
            edit({ format, body: current().body });
            if (draft() || !structured()) view.set("example");
          })} style={{ width: 110 }} />
      </View>
      <If when={draft()}>
        {() => <View style={{ ...row, gap: 8 }}>
          <Label color={colors().red} style={{ flex: 1 }} wrap>{draft()?.error}</Label>
          <Button label="撤回" onPress={() => w.pendingDesign(request, bodyKey)} />
        </View>}
      </If>
      <RequestSchema w={scoped} response tabs={tabs} view={view()} onSelect={view.set}
        example={(header) => <RawRequestBody w={scoped} design inputId="graphql-response-body"
          expand={() => { example.set(current().body); expanded.set(true); }}
          header={header} helperOpen={helper()} onHelperChange={helper.set} />} />
      <If when={expanded()}>
        {() => (
          <ShareWindow title={caption("编辑响应示例")} splitEditor form width={900} height={556}
            action="应用到正文" focus={() => editor?.focus()} close={() => expanded.set(false)}
            submit={(dismiss) => {
              if (example() !== current().body) edit({ body: example() });
              dismiss();
            }}>
            <CodeField id="graphql-expanded-example" label={caption("响应示例")} lineNumbers
              bind={(value) => { editor = value; }}
              language={format() === "JSON" ? "json" : current().rawFormat}
              value={example()} change={example.set}
              style={{ flex: 1, minHeight: 0 }} />
          </ShareWindow>
        )}
      </If>
    </View>
  );
}
