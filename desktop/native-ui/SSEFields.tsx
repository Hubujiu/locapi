import { postSample } from "./project-api";
import { View, cleanup, computed, signal } from "nsh";
import { Label, caption, colors, points } from "./controls";
import { BodySelector } from "./BodySelector";
import { BinaryBody } from "./BodyFields";
import { RawRequestBody } from "./RawRequestBody";
import { RequestAuth } from "./requests/RequestAuth";
import { RequestSchema } from "./requests/RequestSchema";
import { WireParameters } from "./WireParameters";
import { EmptyState } from "./primitives";
import { wireDesignWorkspace } from "./wire-design";
import type { Wire } from "./Protocols";
import type { RecordData, Workspace } from "./workspace";

const tabs = [
  { key: "schema", label: "数据结构", id: "design-body-schema" },
  { key: "example", label: "示例", id: "design-body-example" },
];
export function SSEAuth(p: { w: Workspace; tab: Wire }) {
  const { tab } = p, state = tab.sse!;
  return (
    <View style={{ gap: 6 }}>
      <RequestAuth w={p.w} eventStream draft={{
        auth: state.auth,
        methods: state.methods,
        editable: () => !tab.pending(),
        change: (auth) => {
          const type = auth.type || "none";
          const authValue = type === "bearer" ? auth.token || "" :
            type === "basic" ? (auth.username || "") + ":" + (auth.password || "") : "";
          state.auth.set(auth);
          state.draft.set({ ...state.draft(), authType: type, authValue });
        },
      }} />
      <Label color={colors().muted} size={12} wrap>
        {caption("事件流支持无需认证、Basic 和 Bearer。其他方式仅供查看和编辑，认证内容不会写入项目。")}
      </Label>
    </View>
  );
}

// Adapt only the stream body and schema. Using the HTTP tab's setters here
// would silently overwrite whichever request happened to be selected last.
function streamWorkspace(w: Workspace, tab: Wire): Workspace {
  const state = tab.sse!, fields = state.draft;
  const design = wireDesignWorkspace(w, tab);
  let mounted = true;
  cleanup(() => { mounted = false; });
  const current = computed(() => {
    const { bodyType, body } = fields();
    const raw = ["text", "xml", "javascript", "html"].includes(bodyType);
    return {
      ...tab.design.http(), body, headers: [],
      bodyType: raw ? "raw" : bodyType, rawFormat: bodyType === "text" ? "plain" : bodyType,
    };
  });
  const edit = (patch: RecordData) => {
    if (!mounted || tab.pending() || w.project()?.id !== tab.project) return;
    if ("schema" in patch) design.edit({ schema: patch.schema });
    if (!("body" in patch) && !("bodyType" in patch)) return;
    const value = patch.bodyType === "raw" ? patch.rawFormat || "plain" : patch.bodyType;
    fields.set({ ...fields(), bodyType: value === "plain" ? "text" : value ?? fields().bodyType,
      body: patch.body ?? fields().body });
    tab.dirty.set(true);
  };
  return {
    ...design, current, edit, selected: signal(tab.id),
    mode: signal(tab.design.mode() === "design" ? "设计" : "调试"),
    async generateBody() {
      const source: RecordData = current();
      const result = await postSample(w.api, w.projectPath(), { schema: source.schema || {} });
      if (current() !== source || !mounted || tab.pending() || w.project()?.id !== tab.project)
        throw Error(caption("接口、项目或草稿已变化，请重新生成正文"));
      edit({ bodyType: "json", body: JSON.stringify(result.sample, null, 2) });
    },
  };
}

export function SSEBody(p: { w: Workspace; tab: Wire; width: number }) {
  const { tab } = p, state = tab.sse!;
  const w = streamWorkspace(p.w, tab);
  const type = () => state.draft().bodyType;
  const design = () => tab.design.mode() === "design";
  const allowed = () => !["HEAD", "GET"].includes(tab.def().method || "GET");
  const view = signal("schema");
  const none = () => <EmptyState compact icon="body-empty" iconSize={28} title="当前请求未包含 Body"
    titleColor={colors().muted} style={{ height: 118, paddingVertical: 0 }} />;
  return (
    <If when={allowed()} else={none()}>
      {() => (
        <View style={{ gap: 7 }}>
          <BodySelector w={w} split={false} compact={p.width < points(615)} />
          <Each of={[type() + "/" + tab.design.mode()]} key={(key) => key}>
            {() => {
              if (type() === "none") return none();
              if (type() === "binary")
                return <View style={{ minHeight: 134 }}><BinaryBody w={w} eventStream /></View>;
              if (type() === "form-data" || type() === "urlencoded")
                return <WireParameters w={w} tab={tab} id="sse-body" label={caption("表单")}
                  kind="form" value={state.draft().body} change={(body) => w.edit({ body })}
                  placeholder="name=value" disabled={tab.pending()} />;
              if (design() && type() !== "msgpack")
                return <RequestSchema w={w} tabs={tabs} view={view()} onSelect={view.set}
                  example={(header) => <RawRequestBody w={w} design header={header} inputId="sse-body" />} />;
              return <View style={{ height: 230 }}>
                <RawRequestBody w={w} inputId="sse-body" dense />
              </View>;
            }}
          </Each>
        </View>
      )}
    </If>
  );
}
