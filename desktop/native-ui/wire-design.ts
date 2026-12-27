import { createDebugExampleDrafts } from "../../src/shared/http-debug-example-model.js";
import { copyProjectData } from "../../src/shared/project-data-copy.js";
import { signal } from "nsh";
import { directoryResourceList, protocolOrganization } from "../../src/shared/protocol-organization.js";
import { createRequest } from "../../src/shared/request-data.js";
import { wireHTTPHeaders } from "../../src/shared/wire-http-model.js";
import type { RecordData, Workspace } from "./workspace";
import type { Wire } from "./Protocols";
import { sseDefinition } from "./sse-request";
import { createDesignInputs } from "./design-inputs";

export type Revision = { at: number; data: RecordData; tag?: string };
export function createWireDesign(type: string, saved?: RecordData, editor?: RecordData) {
  const description = typeof editor?.description === "string" ? editor.description : "";
  return {
    mode: signal("debug"),
    panel: signal(type === "socketio" ? "事件" : type === "sse" ? "body" : type === "tcp" ? "message" : "headers"),
    description: signal(description),
    http: signal<RecordData>({
      id: saved?.id || crypto.randomUUID(),
      responses: Array.isArray(editor?.expectations) ? copyProjectData(editor.expectations) : [],
      examples: Array.isArray(editor?.responseExamples) ? copyProjectData(editor.responseExamples) : [],
      schema: editor?.requestSchema || {},
    }),
    exampleDrafts: createDebugExampleDrafts(),
    exampleSelections: new Map<string, string>(),
    inputs: createDesignInputs(),
    parameterRows: new Map<string, { value: string; rows: RecordData[] }>(),
    responseViews: new Map<string, RecordData>(),
    organization: signal<RecordData>({}),
    versions: signal<Revision[]>(saved && ["sse", "websocket", "socketio"].includes(type)
      ? [{ at: 0, data: { ...saved, description } }] : []),
  };
}

export function wireDesignWorkspace(w: Workspace, tab: Wire): Workspace {
  const d = tab.design;
  return {
    ...w, ...d.inputs,
    mode: signal("设计"),
    current: d.http,
    designResponseViews: d.responseViews,
    edit: (patch) => {
      if (tab.pending()) throw Error("请等待协议操作完成");
      d.http.set({ ...d.http(), ...patch });
      tab.dirty.set(true);
    },
  };
}

export function wireExampleWorkspace(w: Workspace, tab: Wire): Workspace {
  const scope = wireDesignWorkspace(w, tab);
  const { exampleDrafts, exampleSelections } = tab.design;
  return {
    ...scope,
    selected: signal(tab.id),
    mode: signal("调试"),
    responseTab: signal("响应示例"),
    exampleDrafts,
    exampleSelections,
    activeResult: () => tab.output() || {},
    retractExampleBody: (row) => { exampleDrafts.clear(row); },
    editExampleBody: (row, key, body) => {
      if (tab.pending()) return;
      const request = tab.design.http();
      const draft = { ...request, examples: [...request.examples] };
      if (row && !draft.examples.includes(row)) throw Error("示例已变化，请重新选择");
      const restored = row && exampleDrafts.returnToPreset(draft, row, body);
      if (restored) {
        scope.edit({ examples: draft.examples });
        return restored;
      }
      const item = row || exampleDrafts.materializePreset(draft, key, body);
      if (!item) return;
      exampleDrafts.edit(draft, item, body);
      scope.edit({ examples: draft.examples });
      return String(draft.examples.indexOf(item));
    },
  };
}

export function wireExpectations(tab: Wire) {
  const { responses, examples, schema } = tab.design.http();
  return {
    ...(responses?.length && { expectations: responses }),
    ...(examples?.length && { responseExamples: copyProjectData(examples) }),
    ...(Object.keys(schema || {}).length && { requestSchema: schema }),
  };
}

export function savedWire(w: Workspace, tab: Wire) {
  const project = w.project();
  if (!project || project.id !== tab.project) return;
  return directoryResourceList(project, tab.type).find(
    (entry: RecordData) => entry.id === tab.id && !entry.deletedAt,
  );
}

// Keep moves and batch status updates from the tree unless this draft edits that field.
export function wireOrganization(w: Workspace, tab: Wire) {
  return protocolOrganization({
    ...(savedWire(w, tab) || tab.def()), ...tab.design.organization(),
  });
}

export function wireDescription(tab: Wire) {
  const description = tab.design.description();
  return description ? { description } : {};
}

export function wireRevision(w: Workspace, tab: Wire): RecordData {
  const { type, ...definition } = tab.def();
  return {
    ...definition, ...wireOrganization(w, tab), ...wireDescription(tab),
    ...(tab.sse && { bodyType: tab.sse.draft().bodyType, body: tab.sse.draft().body }),
    ...(tab.websocket && { messages: tab.websocket.messages() }),
    ...(tab.socket && { messages: tab.socket.messages(), events: tab.socket.snapshot().listenerRows }),
  };
}

// Build a separate HTTP export draft. Connection-only credentials stay out of generated code.
export function sseCodeRequest(tab: Wire) {
  const source = tab.def();
  const fields = tab.sse!.draft();
  const request = createRequest(source.name, source.folder);
  const headers = wireHTTPHeaders({ headers: fields.headers, cookies: "" });
  const body = sseDefinition(source, fields);
  const form = body.bodyType === "form-data" ? JSON.parse(body.body)
    : body.bodyType === "urlencoded" ? Array.from(new URLSearchParams(body.body)) : [];
  const row = ([key, value]: [string, unknown]) => ({ key, value, enabled: true });
  return {
    ...request, method: body.method, url: body.url,
    headers: Object.entries(headers).filter(([key]) =>
      !["authorization", "proxy-authorization", "cookie"].includes(key)).map(row),
    bodyType: body.bodyType === "text" ? "plain" : body.bodyType || "none",
    body: form.length ? "" : body.body || "", form: form.map(row),
  };
}
