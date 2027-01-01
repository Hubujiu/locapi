import { View, cleanup, computed, signal } from "nsh";
import { applyBodyEdit, rawBodyFormat } from "../../../src/shared/http-body-family.js";
import { Button, Label, caption, colors, row } from "../controls";
import { SegmentedTabs } from "../SegmentedTabs";
import { CodeField } from "../CodeEditor";
import { RequestAuth } from "../requests/RequestAuth";
import { ScopedRequestForm } from "../requests/RequestForm";
import { InlineScript, ScriptDialog, type Phase, type ScriptSource } from "../requests/RequestScript";
import type { NativePlans } from "./plan-state";
import type { RecordData, Workspace } from "../workspace";

const parts = [
  ["headers", "请求头"], ["query", "Query 参数"], ["path", "路径参数"],
  ["body", "请求体"], ["auth", "认证"], ["cookies", "Cookie"], ["script", "脚本"],
].map(([key, label]) => ({ key, label, id: "plan-detail-" + key }));

export function PlanStepRequest(p: {
  w: Workspace;
  s: NativePlans;
  id: string;
  active: () => boolean;
  edit: () => void;
}) {
  const { w, s, id } = p;
  const owner = s.selected(), project = w.project()?.id;
  const tab = signal("headers");
  const phase = signal<Phase>("before"), folded = signal(false), expanded = signal(false);
  let mounted = true;
  cleanup(() => { mounted = false; });
  const request = computed<RecordData>(() => s.current()?.steps.find((step: RecordData) => step.id === id)?.request || {});
  const editable = () => mounted && project === w.project()?.id && s.selected() === owner &&
    !!request().method && p.active();
  // Only replace the selected snapshot in the plan draft. HTTP tabs, inactive
  // auth selections and scripts on the original interface stay independent.
  function write(patch: RecordData) {
    if (!editable()) return;
    const plan = s.current()!;
    const next = applyBodyEdit(request(), patch);
    s.edit({ steps: plan.steps.map((step: RecordData) => step.id === id ? { ...step, request: next } : step) });
  }
  const scoped: Workspace = {
    ...w, current: request, selected: signal(id), inactiveAuth: new Map(), edit: write,
  };
  function source(key: Phase): ScriptSource {
    const field = key + "Script";
    return {
      step: true, read: () => request()[field] || "",
      editable: () => editable() && tab() === "script" && phase() === key,
      change: (text) => write({ [field]: text }),
    };
  }
  const group = () => tab() === "body" ? "form" : tab();
  const form = () => ["form-data", "urlencoded"].includes(request().bodyType);
  const textBody = () => ["raw", "json", "msgpack"].includes(request().bodyType) &&
    !request().graphqlEditorVersion && request().graphqlVariableTemplate === undefined && !request().postmanRawBody;
  return (
    <View testID={"plan-detail-" + id} style={{ gap: 9, padding: 8 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Label bold>{caption("请求")}</Label>
        <Button id="plan-edit-request" title={caption("编辑步骤")} icon="edit" disabled={!editable()} onPress={p.edit} />
      </View>
      <SegmentedTabs label="步骤请求明细" compact scrollable items={parts} selected={tab()} onSelect={tab.set} />
      <If when={["headers", "query", "path", "cookies"].includes(tab()) || (tab() === "body" && form())}>
        {() => <Each of={[group()]} key={(key) => key}>
          {(key) => <ScopedRequestForm w={scoped} source={{
            kind: key(), prefix: "plan-" + key(), tableId: "plan-values-" + key(), transient: true,
            formBodyType: key() === "form" ? request().bodyType : undefined,
            rows: request()[key()] || [], write: (items) => write({ [key()]: items }),
          }} />}
        </Each>}
      </If>
      <If when={tab() === "body" && !form()}>
        {() => <If when={textBody()} else={
          <View style={{ ...row, gap: 8 }}>
            <Label color={colors().muted}>{request().bodyType || "none"}</Label>
            <Button label={caption("编辑请求体")} disabled={!editable()} onPress={p.edit} />
          </View>
        }>
          {() => <CodeField id="plan-detail-body-code" label="快照请求体" value={request().body || ""}
            language={request().bodyType === "msgpack" ? "json" : rawBodyFormat(request())}
            disabled={!editable()} change={(body) => write({ body })} style={{ height: 192 }} />}
        </If>}
      </If>
      <If when={tab() === "auth"}>{() => <RequestAuth w={scoped} editable={editable} />}</If>
      <If when={tab() === "script"}>
        {() => <>
          <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
            <SegmentedTabs label="步骤脚本" compact items={[
              { key: "before", label: "前置脚本", id: "plan-before" },
              { key: "after", label: "后置脚本", id: "plan-after" },
            ]} selected={phase()} onSelect={(key) => phase.set(key as Phase)} />
            <Label size={12} wrap color={colors().muted}>{caption("脚本仅作用于本步骤")}</Label>
          </View>
          <Each of={[phase()]} key={(key) => key}>
            {(key) => <InlineScript w={scoped} phase={key()} folded={folded()} fold={folded.set}
              source={source(key())} expand={() => expanded.set(true)} />}
          </Each>
          <If when={expanded()}>
            {() => <ScriptDialog w={scoped} phase={phase()} source={source(phase())} close={() => expanded.set(false)} />}
          </If>
        </>}
      </If>
    </View>
  );
}
