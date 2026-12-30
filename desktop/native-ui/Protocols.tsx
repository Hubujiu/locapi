import { SidePanel } from "./SidePanel";
import { GrpcBrowser } from "./GrpcBrowser";
import { WireHeading, WireMetadata } from "./WireDesign";
import { codeFontFamily } from "./typography";
import { CodeField, CodePreview } from "./CodeEditor";
import { Scroll, View, cleanup, effect, signal, windowSize } from "nsh";
import { cornerRadius } from "../../src/shared/workbench-geometry.js";
import {
  caption,
  Button,
  Choice,
  Field,
  Label,
  colors,
  options,
  row,
} from "./controls";
import {
  grpcSchemaServices,
  grpcSchemaSource,
} from "../../src/shared/grpc-schema-model.js";
import type { RecordData, Workspace } from "./workspace";
import { openSavedShare } from "./share-data";
import { createNativeGrpcStream } from "./grpc-stream";
import { GrpcStream } from "./GrpcStream";
import { ProtoImport, type GrpcDraft } from "./GrpcCreation";
import { createNativeSocketIO } from "./socketio";
import { SocketIOEditor } from "./SocketIOEditor";
import { SSERequestEditor } from "./SSERequestEditor";
import { SSEResponse } from "./SSEResponse";
import { WebSocketWorkspace } from "./WebSocketWorkspace";
import { createWireDesign, wireDescription, wireOrganization, wireRevision, wireExpectations } from "./wire-design";
import { TCPSettings } from "./TCPSettings";
import { TCPMethod } from "./TCPMethod";
import {
  createSSERequest,
  sseDefinition,
  sseScripts,
  sseSessionInput,
} from "./sse-request";
import {
  createWebSocketRequest,
  websocketDefaults,
  websocketLimits,
  websocketDefinition,
  websocketSessionInput,
} from "./websocket-request";
import {
  createTCPWorkspace,
  framedTCP,
  tcpDefinition,
  tcpScripts,
  type TCPMetadata,
  type TCPParentDraft,
} from "./tcp-workspace";

import { wireMessage, wireTabTitles } from "../../src/shared/protocol-tab-model.js";
import { checkTCPProcessing } from "../../src/shared/tcp-method-options.js";
import { sameProjectData } from "../../src/shared/project-data-copy.js";

export const protocolNames: Record<string, string> = {
  sse: "Event Stream Request",
  websocket: "WebSocket",
  tcp: "TCP客户端",
  socketio: "Socket.IO",
  grpc: "gRPC",
};
const typeOf = (name: string) =>
  Object.keys(protocolNames).find((k) => protocolNames[k] === name) || "";
export function createWireTab(
  project: string,
  kind: string,
  saved?: RecordData,
  draft: { folder?: string; url?: string; grpc?: GrpcDraft; duplicate?: RecordData; tcpMethod?: boolean } = {},
  editor?: RecordData,
  tcpMetadata?: TCPMetadata,
  tcpParent?: TCPParentDraft,
) {
  const type = typeOf(kind),
    id = saved?.id || crypto.randomUUID();
  const original = saved ? { ...saved } : null;
  if (original && (type === "grpc" || type === "socketio"))
    delete original.type;
  const initialTCP = tcpParent?.definition();
  const def = signal<RecordData>(
    original || {
      name: (wireTabTitles as Record<string, string>)[tcpParent ? "tcp-method" : type] || kind,
      folder: draft.folder || "",
      ...(type === "grpc"
        ? { target: "", proto: "", service: "", method: "", timeoutMs: 5000, ...draft.grpc }
        : type === "socketio"
          ? {
              url: draft.url || "",
              path: "/socket.io/",
              events: [],
              version: 4,
              transport: "websocket",
            }
          : {
              type,
              url: initialTCP?.url || draft.url || "",
              ...(type === "tcp" ? {
                port: initialTCP?.port || 0,
                completion: initialTCP?.completion || "first-data",
                duration: initialTCP ? Number(tcpParent!.timeout()) * 1000 : 10000,
                ...(initialTCP?.delimiterHex === undefined ? {} : { delimiterHex: initialTCP.delimiterHex }),
                ...(initialTCP?.frameBytes === undefined ? {} : { frameBytes: initialTCP.frameBytes }),
                ...(initialTCP?.receiveEncoding === undefined ? {} : { receiveEncoding: initialTCP.receiveEncoding }),
              } : {}),
              ...(type === "sse" ? { method: "POST" } : {}),
            }),
      ...draft.duplicate,
      id,
    },
  );
  return {
    id,
    tabId: type + "/" + id,
    project,
    type,
    focusURL: !saved,
    def,
    design: createWireDesign(type, saved, editor),
    savedGrpc: signal<RecordData | null>(type === "grpc" ? original : null),
    sse: type === "sse" ? createSSERequest(def(), editor) : undefined,
    websocket: type === "websocket" ? createWebSocketRequest(def(), editor) : undefined,
    tcp: type === "tcp" ? createTCPWorkspace(def(), !!saved, tcpMetadata, tcpParent, editor, !!draft.tcpMethod) : undefined,
    stream: type === "grpc" ? createNativeGrpcStream(project, id) : undefined,
    socket:
      type === "socketio"
        ? createNativeSocketIO(project, def(), !!saved, editor)
        : undefined,
    streamMode: signal(false),
    inspectSession: signal(""),
    session: signal(""),
    text: signal(""),
    output: signal<RecordData | null>(null),
    pending: signal(false),
    dirty: signal(!saved),
    status: signal(""),
    services: signal<RecordData[]>([]),
  };
}
export type Wire = ReturnType<typeof createWireTab>;

async function persistWireEditor(
  w: Workspace,
  tab: Wire,
  definition: RecordData,
  owned: string[],
  apply: (own: RecordData) => void,
) {
  const matches = (item: RecordData) =>
    item.type === tab.type && item.id === tab.id;
  await w.commitProjectField(
    "wireTabEditors",
    "settings",
    (previous: RecordData | undefined) => {
      const editors = { ...previous };
      const own = { ...editors[tab.id] };
      apply(own);
      if (tab.design.description()) own.description = tab.design.description();
      else delete own.description;
      if (Object.keys(own).length) editors[tab.id] = own;
      else delete editors[tab.id];
      return editors;
    },
    (project, saved) => {
      const incoming = saved ? saved.protocols?.find(matches) : definition;
      if (
        !incoming || incoming.deletedAt ||
        owned.some((key) => !sameProjectData(incoming[key], definition[key]))
      )
        throw Error("定义保存回执不匹配");
      const protocols: RecordData[] = project.protocols || [];
      return {
        ...project,
        protocols: protocols.some(matches)
          ? protocols.map((entry) => matches(entry) ? incoming : entry)
          : [...protocols, incoming],
      };
    },
  );
  return w.project()?.protocols?.find(matches);
}

async function saveSSE(w: Workspace, tab: Wire, fields: RecordData) {
  const editor = tab.sse!;
  const current = tab.def(),
    authored = editor.draft(),
    examples = editor.examples();
  const definition = sseDefinition(fields, authored);
  const design = tab.design;
  if (Object.keys(design.inputs.schemaInputs()).length ||
      Object.keys(design.inputs.designInputs()).length)
    throw Error("请先完成请求或响应参数编辑");
  definition.name = definition.name.trim() || wireTabTitles.sse;
  sseScripts(authored);
  const saved = await persistWireEditor(w, tab, definition, ["name", "url", "method", "bodyType", "body"], (own) => {
    for (const key of ["before", "after"] as const) {
      if (authored[key]) own[key] = authored[key];
      else delete own[key];
    }
    if (examples.length) own.examples = examples;
    else delete own.examples;
    delete own.requestSchema;
    delete own.expectations;
    delete own.responseExamples;
    Object.assign(own, wireExpectations(tab));
  });
  if (
    !saved || w.project()?.id !== tab.project ||
    tab.def() !== current || editor.draft() !== authored || editor.examples() !== examples
  )
    throw Error("协议草稿已经变化，请核对保存结果");
  tab.def.set({ ...saved, url: current.url });
  tab.dirty.set(false);
}

async function saveWebSocket(w: Workspace, tab: Wire, fields: RecordData) {
  const editor = tab.websocket!;
  const current = tab.def(),
    authored = editor.fields(),
    messages = editor.messages();
  const definition = websocketDefinition(fields, authored, messages);
  websocketLimits(authored);
  definition.name = definition.name.trim() || wireTabTitles.websocket;
  const saved = await persistWireEditor(w, tab, definition, ["name", "url", "message"], (own) => {
    if (messages.length > 1 || messages.some((entry) =>
      entry.body || entry.name !== "消息" || entry.format !== "Text" || entry.requestSchema || entry.response
    )) own.messages = messages;
    else delete own.messages;
    if (authored.subprotocols.trim()) own.subprotocols = authored.subprotocols;
    else delete own.subprotocols;
    const connection = Object.fromEntries(
      (Object.keys(websocketDefaults) as Array<keyof typeof websocketDefaults>)
        .filter((key) => authored[key] !== websocketDefaults[key])
        .map((key) => [key, authored[key]]),
    );
    if (Object.keys(connection).length) own.connection = connection;
    else delete own.connection;
  });
  if (!saved || w.project()?.id !== tab.project || tab.def() !== current ||
    editor.fields() !== authored || editor.messages() !== messages)
    throw Error("协议草稿已经变化，请核对保存结果");
  tab.def.set({ ...saved, url: current.url });
  tab.dirty.set(false);
}

async function saveTCP(w: Workspace, tab: Wire, fields: RecordData) {
  const editor = tab.tcp!;
  const current = tab.def();
  const parent = editor.parent;
  const parentDraft = parent?.definition();
  const definition = tcpDefinition(
    editor.parentId ? fields : { ...fields, folder: current.folder || "" },
    editor.timeout(), editor.method,
  );
  const message = editor.message(),
    after = editor.after(),
    examples = editor.examples();
  if (editor.method) {
    checkTCPProcessing(editor.processing());
    tcpScripts(editor.before, after);
    if (Object.keys(tab.design.inputs.schemaInputs()).length || Object.keys(tab.design.inputs.designInputs()).length)
      throw Error("请先完成请求或响应参数编辑");
    const payload = editor.payload();
    if (payload === undefined) delete definition.message;
    else definition.message = payload;
  }
  const match = (item: RecordData, id: string) =>
    item.type === "tcp" && !item.deletedAt && item.id === id;
  const ownFields = ["name", "url", "port", "folder", "duration", "completion", "delimiterHex", "frameBytes", "receiveEncoding", "message"];
  let newParent: RecordData | undefined;
  let methodEditor: RecordData | undefined;
  await w.commitProjectField(
    "tcpWorkspaces",
    "settings",
    (previous: RecordData | undefined, snapshot) => {
      const references = { ...previous };
      if (editor.parentId) {
        const stored = snapshot.protocols?.find((item: RecordData) => match(item, editor.parentId));
        if (references[editor.parentId]?.parentId)
          throw Error("上级 TCP 客户端已变化，请重新打开方法");
        if (!stored) {
          if (!parent || !parentDraft || parent.persisted() || parent.busy() || parent.definition() !== parentDraft)
            throw Error("上级 TCP 客户端已变化，请重新打开方法");
          newParent = tcpDefinition(parentDraft, parent.timeout(), false);
          references[parent.id] = parent.details();
        }
        definition.folder = (stored || newParent).folder;
      }
      if (!editor.method || editor.parentId) references[tab.id] = editor.details();
      else delete references[tab.id];
      if (editor.method) {
        const own = { ...snapshot.settings?.wireTabEditors?.[tab.id] };
        for (const key of ["requestSchema", "responseExamples", "expectations", "description", "tcpForm", "tcpProcessing"])
          delete own[key];
        Object.assign(own, wireDescription(tab), wireExpectations(tab), editor.authoring());
        if (after) own.after = after;
        else delete own.after;
        if (examples.length) own.examples = examples;
        else delete own.examples;
        if (message.format === "Text" || message.format === "JSON") own.messageFormat = message.format;
        else delete own.messageFormat;
        if (Object.keys(own).length) methodEditor = own;
      }
      return references;
    },
    (project, saved) => {
      const update = (before: RecordData[], candidate: RecordData) => {
        const matches = (item: RecordData) => match(item, candidate.id);
        const incoming = saved ? saved.protocols?.find(matches) : candidate;
        if (!incoming || ownFields.some((key) => !sameProjectData(incoming[key], candidate[key])))
          throw Error("TCP 保存回执不匹配");
        return before.some(matches)
          ? before.map((item) => matches(item) ? incoming : item)
          : [...before, incoming];
      };
      const before = project.protocols || [];
      const editors = project.settings?.wireTabEditors;
      if (editor.method && saved && !sameProjectData(saved.settings?.wireTabEditors?.[tab.id], methodEditor))
        throw Error("TCP 方法编辑器的保存回执不匹配");
      const nextEditors = { ...editors };
      if (methodEditor) nextEditors[tab.id] = methodEditor;
      else if (editor.method) delete nextEditors[tab.id];
      return {
        ...project,
        protocols: update(newParent ? update(before, newParent) : before, definition),
        ...(editor.method && (editors || methodEditor) ? {
          settings: { ...project.settings, wireTabEditors: nextEditors },
        } : {}),
      };
    },
  );
  const saved = w.project()?.protocols?.find((item: RecordData) => match(item, tab.id));
  if (!saved || w.project()?.id !== tab.project || tab.def() !== current ||
    editor.message() !== message || editor.after() !== after || editor.examples() !== examples)
    throw Error("协议草稿已经变化，请核对保存结果");
  if (newParent && parent && parentDraft) {
    const persistedParent = w.project()?.protocols?.find((item: RecordData) => match(item, parent.id));
    if (persistedParent) parent.accept(parentDraft, persistedParent);
  }
  tab.def.set(saved);
  editor.persisted.set(true);
  tab.dirty.set(false);
}

export async function saveWire(w: Workspace, t: Wire) {
  if (t.pending()) throw Error("请等待协议操作完成");
  if (t.design.exampleDrafts.pending([t.design.http()]))
    throw Error("请先修正或撤回响应示例的无效正文");
  const draft = t.def(),
    project = w.project();
  if (project?.id !== t.project) throw Error("协议项目已变化");
  const { folder, statusId, tags, ...editable } = draft;
  const fields = {
    ...editable,
    ...wireOrganization(w, t),
  };
  t.pending.set(true);
  try {
    if (t.sse) return await saveSSE(w, t, fields);
    if (t.websocket) return await saveWebSocket(w, t, fields);
    if (t.tcp) return await saveTCP(w, t, fields);
    if (t.socket) {
      const editor = { ...t.socket.editorData(), ...wireDescription(t) };
      await w.commitProjectField(
        "wireTabEditors",
        "settings",
        (previous) => ({ ...previous, [t.id]: editor }),
        (project, saved) => {
          const incoming = saved
            ? saved.settings?.socketioDefinitions?.find(
                (d: RecordData) => d.id === t.id,
              )
            : fields;
          if (!incoming) throw Error("定义保存回执不匹配");
          const list: RecordData[] =
            project.settings?.socketioDefinitions || [];
          return {
            ...project,
            settings: {
              ...project.settings,
              socketioDefinitions: list.some((d) => d.id === t.id)
                ? list.map((d) => (d.id === t.id ? incoming : d))
                : [...list, incoming],
            },
          };
        },
      );
      const saved = w
        .project()
        ?.settings?.socketioDefinitions?.find((d: RecordData) => d.id === t.id);
      if (w.project()?.id !== t.project || !saved || t.def() !== draft)
        throw Error("协议草稿已经变化，请核对保存结果");
      t.def.set(saved);
      t.socket.acceptSaved(saved);
      t.dirty.set(false);
      return;
    }
    if (t.type === "grpc") {
      const expected = t.savedGrpc();
      const change = JSON.parse(JSON.stringify(fields));
      await w.commitProjectField("grpcDefinitions", "settings", (previous) => {
        const list: RecordData[] = previous || [];
        const old = list.find((d) => d.id === t.id);
        if (!sameProjectData(old || null, expected))
          throw Error("协议定义已变化，请刷新核对");
        return old ? list.map((d) => d.id === t.id ? change : d) : [...list, change];
      });
      const receipt = w.project()?.settings?.grpcDefinitions?.find((d: RecordData) => d.id === t.id);
      if (!receipt || w.project()?.id !== t.project) throw Error("定义保存回执不匹配");
      t.savedGrpc.set(receipt);
      if (t.def() !== draft) throw Error("协议草稿已经变化，请核对保存结果");
      t.def.set(receipt);
      t.dirty.set(false);
    } else {
      if (w.dirty()) await w.save();
      if (w.dirty() || w.project()?.id !== t.project) throw Error("请先保存当前项目");
      const list: RecordData[] = w.project()!.protocols || [];
      const matches = (item: RecordData) =>
        item.id === t.id && item.type === t.type;
      const next = list.some(matches)
        ? list.map((x) => (matches(x) ? fields : x))
        : [...list, fields];
      w.updateProject({ protocols: next });
      await w.save();
      if (w.project()?.id === t.project && t.def() === draft && !w.dirty()) {
        t.def.set(fields);
        t.dirty.set(false);
      }
    }
    w.say("已保存到本地");
  } finally {
    if (!t.dirty() && (t.sse || t.tcp) && w.project()?.id === t.project)
      for (const example of t.design.http().examples) t.design.exampleDrafts.keepExample(example);
    if (!t.dirty() && (t.websocket || t.sse || t.socket) && w.project()?.id === t.project) {
      const versions = t.design.versions();
      const data = wireRevision(w, t);
      if (!sameProjectData(versions.at(-1)?.data, data))
        t.design.versions.set([...versions.slice(-19), { at: Date.now(), data }]);
      t.design.organization.set({});
    }
    t.pending.set(false);
  }
}

export function ProtocolEditor(p: {
  w: Workspace;
  tab: Wire;
  width: number;
  register: (actions: { connect: () => void; save: () => void }) => void;
  tcpMethods: RecordData[];
  newTCPMethod: () => void;
  openTCP: (id: string) => void;
  switchSocket: () => void;
  duplicate: () => void;
}) {
  const w = p.w,
    t = p.tab,
    def = t.def;
  if (t.socket)
    return (
      <SocketIOEditor
        w={w}
        duplicate={p.duplicate}
        tab={t}
        switchSocket={p.switchSocket}
        width={p.width}
        register={p.register}
        save={() => saveWire(w, t)}
      />
    );
  if (t.tcp?.method)
    return <TCPMethod w={w} tab={t} duplicate={p.duplicate} width={p.width} register={p.register} openTCP={p.openTCP} save={() => saveWire(w, t)} />;
  const root = "/projects/" + encodeURIComponent(t.project);
  const endpoint = "protocol-sessions";
  const httpWire = t.sse || t.websocket;
  const saved = () =>
    (t.type === "grpc" ? w.project()?.settings?.grpcDefinitions : w.project()?.protocols)
      ?.some((d: RecordData) => d.id === t.id && !d.deletedAt);
  const edit = (data: RecordData) => {
    if ("target" in data && data.target !== def().target) reflected.set([]);
    def.set({ ...def(), ...data });
    t.dirty.set(true);
  };
  const methods = () =>
    (t.services().find((service) => service.name === def().service)?.methods ||
      []) as RecordData[];
  async function inspectProto() {
    const current = def();
    const result = await w.api(
      root + "/grpc-schema",
      "POST",
      grpcSchemaSource(current),
    );
    if (disposed || def() !== current) return;
    const services: RecordData[] = grpcSchemaServices(result);
    t.services.set(services);
    const service =
      services.find((s) => s.name === current.service) || services[0];
    const method =
      service.methods.find((m: RecordData) => m.name === current.method)
        ?.name ||
      service.methods[0]?.name ||
      "";
    if (service.name !== current.service || method !== current.method)
      edit({ service: service.name, method });
  }
  async function createExample() {
    const current = def(),
      previous = t.text();
    const { service, method } = current;
    const result = await w.api(root + "/grpc-request-example", "POST", {
      ...grpcSchemaSource(current),
      service,
      method,
    });
    if (disposed || def() !== current || t.text() !== previous) return;
    if (
      result.service !== service ||
      result.method !== method ||
      !result.example ||
      typeof result.example !== "object" ||
      Array.isArray(result.example)
    )
      throw Error("请求示例回执不匹配");
    t.text.set(JSON.stringify(result.example, null, 2));
  }
  const connectionSettings = signal(false), runtimeMetadata = signal("");
  const importingProto = signal(false);
  const runtimeTLS = signal<Record<string, string>>({});
  const reflected = signal<string[]>([]), reflectedService = signal("");
  const activeRun = signal(""), cancelSent = signal(false);
  const rawUnaryReceipt = signal(false);
  const runtime = () => {
    const tls = Object.fromEntries(Object.entries(runtimeTLS()).filter(([, value]) => value));
    const metadata = runtimeMetadata().trim() ? JSON.parse(runtimeMetadata()) : undefined;
    if (metadata !== undefined && !Array.isArray(metadata)) throw Error("Metadata 须为 JSON 数组");
    return { ...(metadata === undefined ? {} : { metadata }), ...(Object.keys(tls).length ? { tls } : {}) };
  };
  function clearRuntime() {
    runtimeMetadata.set("");
    runtimeTLS.set({});
    connectionSettings.set(false);
  }
  async function reflect(service?: string) {
    const current = def(), runId = crypto.randomUUID();
    w.importGuard.assertCanStart(t.project, "execution");
    if (!current.target || (service !== undefined && !reflected().includes(service)))
      throw Error("请选择目标与反射服务");
    const payload = { target: current.target, timeoutMs: current.timeoutMs, ...runtime(), runId, ...(service ? { service } : {}) };
    activeRun.set(runId);
    cancelSent.set(false);
    try {
      const reply = await w.api(root + "/grpc-reflection", "POST", payload);
      if (disposed || def() !== current || t.streamMode()) return;
      if (reply.runId !== runId || reply.status?.code !== 0 || reply.complete !== true)
        throw Error(reply.status?.details || "反射未完成");
      if (service === undefined) {
        if (reply.mode !== "service-list" || reply.schema !== null || !Array.isArray(reply.services) ||
            reply.services.some((item: RecordData) => typeof item?.name !== "string" || !item.name))
          throw Error("反射服务列表无效");
        const names = reply.services.map((item: RecordData) => item.name);
        reflected.set(names);
        reflectedService.set(names.includes(current.service) ? current.service : names[0] || "");
      } else {
        const services: RecordData[] = grpcSchemaServices(reply);
        const selected = services.find((item) => item.name === service);
        if (reply.mode !== "service-schema" || !reply.schema || !selected) throw Error("反射定义回执不匹配");
        t.services.set(services);
        const method = selected.methods.find((m: RecordData) => m.name === current.method) || selected.methods[0];
        edit({ proto: undefined, files: undefined, protoName: undefined, schema: reply.schema, service, method: method?.name || "" });
      }
    } finally {
      activeRun.set("");
    }
  }
  async function cancelUnary() {
    const id = activeRun();
    if (!id || cancelSent()) return;
    cancelSent.set(true);
    await w.api("/cancel", "POST", { id });
  }
  const routes = (id = "", operation = "") =>
    root + "/" + endpoint + (id ? "/" + encodeURIComponent(id) : "") +
    operation + (id && httpWire ? "?view=live" : "");
  let disposed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let retryConnection: (() => void) | undefined;
  function cancelReconnect() {
    if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    retryConnection = undefined;
    t.websocket?.retrying.set(false);
  }
  // Only an explicit connect starts a retry budget. Never replay a message
  // or silently continue with a different address, environment or draft.
  function configureReconnect() {
    const ws = t.websocket;
    if (!ws) return;
    const fields = ws.fields(), draft = def(), environment = w.environment();
    const { attempts, interval } = websocketLimits(fields);
    if (!attempts) return;
    let remaining = attempts;
    const current = () => !disposed && !w.lifecycle() && !t.session() &&
      w.project()?.id === t.project && w.environment() === environment &&
      def() === draft && ws.fields() === fields;
    retryConnection = () => {
      if (remaining <= 0 || !current()) return cancelReconnect();
      remaining--;
      ws.retrying.set(true);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        ws.retrying.set(false);
        if (!current() || t.pending()) return cancelReconnect();
        void w.act(() => exclusive(async () => {
          if (!current()) return cancelReconnect();
          w.importGuard.assertCanStart(t.project, "execution");
          await execute(true);
        }));
      }, interval);
    };
  }
  cleanup(() => {
    disposed = true;
    cancelReconnect();
    clearRuntime();
  });
  effect(() => {
    const id = t.session();
    if (!id) return;
    let active = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const item = await w.api(routes(id));
        if (!active || disposed) return;
        if (httpWire && (item?.id !== id || (item.type && item.type !== t.type)))
          throw Error("协议连接回执不匹配");
        httpWire?.refreshError.set("");
        t.output.set(item);
        t.status.set(item.state || item.status || "");
        if (
          ["closed", "error", "completed", "failed", "stopped"].includes(
            item.state,
          )
        ) {
          t.session.set("");
          if (t.websocket && !item.overflow && !t.pending() &&
            (item.closeReason === "remote" || item.state === "error"))
            retryConnection?.();
          return;
        }
        timer = setTimeout(() => void poll(), 700);
      } catch (e) {
        if (active && !disposed) {
          t.status.set((e as Error).message);
          if (httpWire) {
            httpWire.refreshError.set((e as Error).message);
            timer = setTimeout(() => void poll(), 1400);
          }
        }
      }
    }
    void poll();
    cleanup(() => {
      active = false;
      if (timer) clearTimeout(timer);
    });
  });
  async function exclusive(action: () => Promise<void>) {
    if (t.pending()) return;
    t.pending.set(true);
    try {
      await action();
    } finally {
      t.pending.set(false);
    }
  }
  async function execute(retry = false) {
    if (!retry && t.websocket) {
      const cancelling = t.websocket.retrying();
      cancelReconnect();
      if (cancelling) return;
    }
    if (t.session()) {
      httpWire?.operation.set("stop");
      try {
        const id = t.session();
        const last = await w.api(routes(id, "/stop"), "POST", {});
        if (httpWire && (last?.id !== id || (last.type && last.type !== t.type)))
          throw Error("协议连接回执不匹配");
        httpWire?.refreshError.set("");
        t.session.set("");
        t.output.set(last);
        t.status.set(last.state || "已关闭");
        return;
      } finally {
        httpWire?.operation.set("");
      }
    }
    const fields = def();
    if (t.tcp && framedTCP(fields.completion))
      throw Error(caption("此接收条件适用于 TCP 方法，请在方法中发送报文。"));
    const saved = !t.dirty();
    if (httpWire) {
      const input = t.sse
        ? sseSessionInput(fields, t.sse.draft(), saved, w.environment())
        : websocketSessionInput(fields, t.websocket!.fields(), saved, w.environment());
      const stored: RecordData | undefined = saved
        ? w.project()?.protocols?.find((entry: RecordData) => entry.id === t.id && entry.type === t.type && !entry.deletedAt)
        : undefined;
      if (saved && !stored) throw Error("协议定义已变化，请刷新核对");
      httpWire.operation.set("start");
      try {
        const snapshot = await w.api(routes(), "POST", input);
        if (
          typeof snapshot?.id !== "string" || !snapshot.id ||
          (snapshot.type && snapshot.type !== t.type) ||
          (snapshot.projectId && snapshot.projectId !== t.project)
        )
          throw Error("协议连接回执不匹配");
        httpWire.actual.set(stored ? {
          type: t.type,
          url: stored.url,
          method: t.sse ? stored.method || "GET" : undefined,
          body: stored.body,
          bodyType: stored.bodyType,
          ...input,
        } : input);
        httpWire.response.set("result");
        t.sse?.selectedEvent.set("");
        t.sse?.aggregate.set(false);
        httpWire.refreshError.set("");
        if (!retry && !disposed && t.websocket) configureReconnect();
        t.session.set(snapshot.id);
        t.status.set(snapshot.state || "连接中");
        t.output.set(snapshot);
        return;
      } finally {
        httpWire.operation.set("");
      }
    }
    let snapshot;
    if (t.type === "grpc") {
      w.importGuard.assertCanStart(t.project, "execution");
      const originalText = t.text(), msg = JSON.parse(originalText || "{}");
      const runId = crypto.randomUUID();
      const payload = {
          ...(saved ? { definitionId: t.id } : { draft: fields }),
          ...runtime(),
          service: fields.service,
          method: fields.method,
          timeoutMs: Number(fields.timeoutMs) || 5000,
          messages: Array.isArray(msg) ? msg : [msg],
          runId,
      };
      const current = () => !disposed && !t.streamMode() && def() === fields && t.text() === originalText;
      const services: RecordData[] = t.services().length ? t.services() :
        grpcSchemaServices(await w.api(root + "/grpc-schema", "POST", grpcSchemaSource(fields)));
      if (!current()) return;
      const method = services.find((s) => s.name === fields.service)?.methods.find((m: RecordData) => m.name === fields.method);
      if (!method) throw Error("请选择有效的服务与方法");
      if (method.requestStream || method.responseStream) throw Error("流式方法请使用交互式流");
      w.importGuard.assertCanStart(t.project, "execution");
      activeRun.set(runId);
      cancelSent.set(false);
      rawUnaryReceipt.set(false);
      t.output.set(null);
      t.status.set("调用中");
      try {
        snapshot = await w.api(root + (saved ? "/grpc-run" : "/grpc-draft-run"), "POST", payload);
        if (!current() || snapshot.runId !== runId || !Number.isInteger(snapshot.status?.code)) {
          t.status.set("调用结果未知，请核对执行记录");
          return;
        }
        t.output.set(snapshot);
        t.status.set(String(snapshot.status.code));
      } catch {
        t.status.set("调用结果未知，请核对执行记录");
      } finally {
        activeRun.set("");
      }
      return;
    }
    let target: RecordData;
    if (saved) {
      target = { definitionId: t.id };
    } else {
      if (fields.handshake) throw Error("请先保存连接定义，以应用握手配置");
      target = { type: t.type, host: fields.url, port: Number(fields.port) };
      for (const key of [
        "templateMode",
        "receiveEncoding",
        "completion",
        "delimiterHex",
        "message",
      ])
        if (fields[key] !== undefined) target[key] = fields[key];
    }
    if (fields.templateMode === "variables")
      target.environmentId = w.environment();
    snapshot = await w.api(routes(), "POST", target);
    t.session.set(snapshot.id);
    t.status.set(snapshot.state || "连接中");
    t.output.set(snapshot);
  }
  async function transmit() {
    const id = t.session();
    if (!id || t.status() !== "open") return;
    const body = { message: t.websocket
      ? wireMessage(t.websocket.messages()[t.websocket.activeMessage()])
      : t.text() };
    const out = await w.api(routes(id, "/send"), "POST", body);
    if (id === t.session()) t.output.set(out);
  }
  const save = () => w.act(() => saveWire(w, t));
  let streamPrimary: (() => void) | undefined;
  const connect = () => w.act(() => exclusive(execute));
  p.register({
    save,
    connect: () =>
      t.streamMode() ? streamPrimary?.() : connect(),
  });
  const receiptStyle = () => ({
    borderTopWidth: 1,
    borderColor: colors().line,
    padding: 8,
  });
  const receipt = () => (
    <CodePreview
      label="协议响应"
      language="json"
      value={t.output() ? JSON.stringify(t.output(), null, 2) : ""}
    />
  );
  const unaryResponse = () => {
    const result = () => t.output();
    const status = () => result()?.status;
    const tone = () => status()?.code === 0 ? colors().green : colors().red;
    const messages = (): unknown[] => Array.isArray(result()?.messages)
      ? result()!.messages : [];
    return (
      <View testID="grpc-unary-response" style={{ ...receiptStyle(), paddingHorizontal: 0, gap: 8 }}>
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Label bold>{caption("响应")}</Label>
          <If when={result()}>
            {() => (
              <>
                <Label bold size={12} color={tone()} style={{
                  backgroundColor: tone() + "19",
                  borderRadius: cornerRadius,
                  paddingVertical: 3,
                  paddingHorizontal: 6,
                }}>
                  {"gRPC " + status()?.code + (status()?.code === 0 ? " · OK" : "")}
                </Label>
                <If when={Number.isFinite(result()?.durationMs)}>
                  {() => <Label size={12} color={colors().muted}>{Math.round(result()!.durationMs) + " ms"}</Label>}
                </If>
                <If when={result()?.path}>
                  {() => <Label size={12} color={colors().muted} style={{ fontFamily: codeFontFamily, flexShrink: 1 }}>{result()!.path}</Label>}
                </If>
                <View style={{ flex: 1 }} />
                <Button
                  id="grpc-unary-receipt"
                  label={caption(rawUnaryReceipt() ? "返回响应" : "查看原始回执")}
                  selected={rawUnaryReceipt()}
                  onPress={() => rawUnaryReceipt.set(!rawUnaryReceipt())}
                />
              </>
            )}
          </If>
        </View>
        <If when={result()} else={
          <Label size={13} color={colors().muted}>{caption(t.status() || "暂无响应消息")}</Label>
        }>
          {() => (
            <>
              <If when={status()?.code !== 0 && status()?.details}>
                {() => <Label wrap color={tone()}>{status()!.details}</Label>}
              </If>
              <View style={{
                padding: 10,
                backgroundColor: colors().subtle,
                borderRadius: cornerRadius,
                borderWidth: 1,
                borderColor: colors().line,
                gap: 6,
              }}>
                <If when={rawUnaryReceipt()} else={
                  <If when={messages().length} else={
                    <Label size={13} color={colors().muted}>{caption("暂无响应消息")}</Label>
                  }>
                    {() => (
                      <Each of={messages()}>
                        {(message) => (
                          <CodePreview
                            label="消息内容"
                            language="json"
                            value={JSON.stringify(message(), null, 2)}
                          />
                        )}
                      </Each>
                    )}
                  </If>
                }>
                  {receipt}
                </If>
              </View>
            </>
          )}
        </If>
      </View>
    );
  };
  if (t.sse) return (
    <Scroll
      testID="sse-workspace-scroll"
      style={{ flex: 1, minHeight: 0, padding: 13, backgroundColor: colors().bg }}
    >
      <View style={{ gap: 10 }}>
        <SSERequestEditor
          w={w}
          duplicate={p.duplicate}
          tab={t}
          width={p.width - 26}
          current={() => !disposed}
          connect={connect}
          save={() => saveWire(w, t)}
        />
        <If when={t.design.mode() === "debug"}>
          {() => <SSEResponse w={w} tab={t} />}
        </If>
      </View>
    </Scroll>
  );
  if (t.websocket) return (
    <WebSocketWorkspace
      w={w}
      duplicate={p.duplicate}
      tab={t}
      switchSocket={p.switchSocket}
      width={p.width}
      current={() => !disposed}
      connect={connect}
      send={() => w.act(() => exclusive(transmit))}
      save={() => saveWire(w, t)}
    />
  );
  // Populate the browser from the imported definition, never from a live endpoint.
  function listImportedMethods() {
    const source = def();
    requestAnimationFrame(() => {
      if (!disposed && source === def() && !t.pending() && !t.session())
        w.act(() => exclusive(inspectProto));
    });
  }
  if (t.stream && def().proto && !t.savedGrpc() && !t.services().length)
    listImportedMethods();
  const showReflection = signal(false);
  const reflectionControls = (panel: boolean) => (
    <View style={{ ...row, gap: 6, flexWrap: "wrap" }}>
      <Button id={panel ? "grpc-panel-list" : "grpc-reflect-list"} label="列出反射服务" disabled={t.pending() || !def().target}
        onPress={() => w.act(() => exclusive(() => reflect()))} />
      <If when={reflected().length}>
        {() => <Choice customNames label="反射服务" value={reflectedService()} options={options(reflected())} change={reflectedService.set} />}
      </If>
      <Button id={panel ? "grpc-panel-schema" : "grpc-reflect-schema"} label="读取所选服务定义" disabled={t.pending() || !reflected().length}
        onPress={() => w.act(() => exclusive(() => reflect(reflectedService())))} />
    </View>
  );
  const compactMethods = () => p.width < 780;
  const form = (short: boolean) => (
    <View style={{ ...(short ? {} : { flex: 1 }), minHeight: 0, gap: 10 }}>
      <If when={t.type === "grpc"}>
        {() => (
          <View style={{ gap: 7 }}>
            <If when={t.design.mode() === "design"}>
              {() => <WireMetadata w={w} tab={t} width={p.width - (compactMethods() ? 32 : 235)} disabled={t.pending()} />}
            </If>
            <View style={{ ...row, gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
              <Label bold>{caption("Proto 定义")}</Label>
              <Button id="grpc-import-proto" label={caption("导入 Proto 文件")} outline
                disabled={t.pending() || !!t.session()} onPress={() => importingProto.set(true)} />
            </View>
            <If when={importingProto()}>
              {() => (
                <ProtoImport
                  chooseDirectory={w.desktop?.chooseProtoDirectory}
                  close={() => importingProto.set(false)}
                  replacing={!!(def().proto || def().schema || def().files)}
                  apply={({ proto, protoName, files }) => {
                    t.services.set([]);
                    edit({ proto, schema: undefined, files, protoName, service: "", method: "" });
                    listImportedMethods();
                  }}
                />
              )}
            </If>
            <CodeField
              label={caption("Proto 定义")}
              language="proto"
              value={def().proto || ""}
              change={(proto) => {
                t.services.set([]);
                edit({ proto, schema: undefined });
              }}
              style={{ height: 100, backgroundColor: colors().panel }}
            />
            <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
              <Button
                label={caption("解析 Proto")}
                outline
                disabled={t.pending()}
                onPress={() => w.act(() => exclusive(inspectProto))}
              />
              <Button
                label={caption("生成请求示例")}
                disabled={
                  t.pending() || !methods().some((m) => m.name === def().method)
                }
                onPress={() => w.act(() => exclusive(createExample))}
              />
              <View style={{ flex: 1 }} />
              <Label color={colors().muted} size={12}>
                {caption("调用超时")}
              </Label>
              <Field
                label={caption("调用超时（毫秒）")}
                value={
                  Number.isFinite(Number(def().timeoutMs))
                    ? String(def().timeoutMs)
                    : ""
                }
                change={(v) => {
                  const trimmed = v.trim();
                  if (!trimmed) {
                    edit({ timeoutMs: 0 });
                    return;
                  }
                  const n = Number(trimmed);
                  if (Number.isFinite(n) && n >= 0) edit({ timeoutMs: n });
                }}
                style={{ width: 88, fontVariant: ["tabular-nums"] }}
              />
              <Label color={colors().muted} size={12}>
                ms
              </Label>
            </View>
            {reflectionControls(false)}
            <If when={showReflection()}>
              {() => (
                <SidePanel id="grpc-reflection" title={caption("服务反射")} width={490} modal
                  closePlacement="leading" close={() => showReflection.set(false)}>
                  <View style={{ padding: 16, gap: 10 }}>
                    <Label wrap>{def().target || caption("请先填写连接地址")}</Label>
                    {reflectionControls(true)}
                  </View>
                </SidePanel>
              )}
            </If>
            <If
              when={t.services().length}
              else={
                <View style={{ ...row, gap: 8 }}>
                  <Field
                    label={caption("服务")}
                    placeholder={caption("服务")}
                    value={def().service}
                    change={(service) => edit({ service })}
                    style={{ flex: 1 }}
                  />
                  <Field
                    label={caption("方法")}
                    placeholder={caption("方法")}
                    value={def().method}
                    change={(method) => edit({ method })}
                    style={{ flex: 1 }}
                  />
                </View>
              }
            >
              {() => (
                <View style={{ ...row, gap: 8 }}>
                  <Choice
                    customNames label={caption("服务")}
                    value={def().service}
                    options={options(t.services().map((s) => s.name))}
                    change={(service) =>
                      edit({
                        service,
                        method:
                          t.services().find((s) => s.name === service)
                            ?.methods[0]?.name || "",
                      })
                    }
                    style={{
                      flex: 1,
                      borderWidth: 1,
                      borderColor: colors().edge,
                    }}
                  />
                  <Choice
                    customNames label={caption("方法")}
                    value={def().method}
                    options={options(methods().map((m) => m.name))}
                    change={(method) => edit({ method })}
                    style={{
                      flex: 1,
                      borderWidth: 1,
                      borderColor: colors().edge,
                    }}
                  />
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={t.tcp}>
        {() => (
          <TCPSettings w={w} tab={t} methods={p.tcpMethods} edit={edit} open={p.openTCP} />
        )}
      </If>
      <If when={t.type === "grpc"}>
        {() => (
          <View style={{ gap: 5 }}>
            <Button
              label={caption("连接设置")}
              icon={connectionSettings() ? "chevron-down" : "chevron-right"}
              style={{ alignSelf: "flex-start" }}
              onPress={() => connectionSettings.set(!connectionSettings())}
            />
            <If when={connectionSettings()}>
              {() => (
                <View style={{ gap: 10, paddingVertical: 7 }}>
                  <View style={{ gap: 5 }}>
                    <Label bold>{caption("临时 Metadata（JSON 数组）")}</Label>
                    <CodeField
                      id="grpc-unary-metadata"
                      label={caption("临时 Metadata（JSON 数组）")}
                      placeholder="[]"
                      language="json"
                      value={runtimeMetadata()}
                      change={runtimeMetadata.set}
                      style={{ height: 55 }}
                    />
                  </View>
                  <View style={{ ...row, flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>
                    <Each of={[
                      ["ca", "临时 CA 证书"],
                      ["cert", "临时客户端证书"],
                      ["key", "临时客户端私钥"],
                    ] as const}>
                      {(field) => (
                        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 190, minWidth: 0, gap: 5 }}>
                          <Label color={colors().muted}>{caption(field()[1])}</Label>
                          <Field
                            id={"grpc-unary-" + field()[0]}
                            label={caption(field()[1])}
                            multiline
                            secret={field()[0] === "key"}
                            value={runtimeTLS()[field()[0]] || ""}
                            change={(value) => runtimeTLS.set({ ...runtimeTLS(), [field()[0]]: value })}
                            style={{ height: 55, fontFamily: codeFontFamily }}
                          />
                        </View>
                      )}
                    </Each>
                  </View>
                  <Label wrap size={12} color={colors().muted}>
                    {caption("请求、响应和错误详情会写入执行记录。临时凭据在离开面板时清除。")}
                  </Label>
                </View>
              )}
            </If>
          </View>
        )}
      </If>
      <If when={t.type !== "sse"}>
        {() => (
          <View style={{ ...row, gap: 6 }}>
            <CodeField
              label={caption("消息")}
              language={t.type === "grpc" ? "json" : undefined}
              placeholder={t.type === "grpc" ? "JSON 请求消息" : "消息内容"}
              value={t.text()}
              change={t.text.set}
              style={{ flex: 1, height: 72, }}
            />
            <If when={t.type !== "grpc"}>
              {() => (
                <Button
                  id="protocol-send"
                  label={caption("发送")}
                  outline
                  disabled={
                    !t.session() || t.status() !== "open" || t.pending()
                  }
                  onPress={() => w.act(() => exclusive(transmit))}
                />
              )}
            </If>
          </View>
        )}
      </If>
      <If when={t.type === "grpc" && t.output()?.recordSaved === false}>
        {() => <Label color={colors().amber}>{t.output()?.persistenceOutcome?.code === "PROJECT_COMMIT_UNCERTAIN"
          ? "执行记录保存结果未知，请重新加载核对" : "执行记录未保存"}</Label>}
      </If>
      <If
        when={t.type === "grpc"}
        else={
          <>
            <Label size={12} color={colors().muted}>{t.status() || "连接记录"}</Label>
            <If when={short} else={
              <Scroll style={{ flex: 1, ...receiptStyle() }}>{receipt()}</Scroll>
            }>
              {() => <View style={receiptStyle()}>{receipt()}</View>}
            </If>
          </>
        }
      >
        {unaryResponse}
      </If>
    </View>
  );
  return (
    <View
      style={{ flex: 1, minWidth: 0, minHeight: 0, gap: 10, padding: 16, backgroundColor: colors().bg }}
    >
      <If when={!!t.stream} else={
        <View style={{ ...row, gap: 8, flexWrap: "wrap" }}>
          <Label bold size={16}>
            {protocolNames[t.type]}
          </Label>
          <Field
            label="定义名称"
            disabled={t.pending()}
            value={def().name || ""}
            change={(name) => edit({ name })}
            maxLength={200}
            style={{ flexGrow: 1, flexShrink: 1, minWidth: 112, maxWidth: "100%" }}
          />
          <If when={t.tcp || saved()}>
            {() => (
              <Button
                id="protocol-share"
                icon={t.tcp ? "share" : undefined}
                title={caption("分享")}
                label={t.tcp ? undefined : caption("分享")}
                disabled={t.pending()}
                onPress={() => {
                  if (!saved()) w.say(caption("请先保存接口"));
                  else w.act(() => openSavedShare(w, t.type, t.id, () => !disposed));
                }}
              />
            )}
          </If>
          <If when={t.tcp}>
            {() => (
              <Button id="wire-new-method" label={caption("新建TCP方法")} outline disabled={t.pending()} onPress={p.newTCPMethod} />
            )}
          </If>
          <Button id="protocol-save" label={caption("保存")} primary={!!t.tcp} disabled={t.pending()} onPress={save} />
        </View>
      }>
        {() => (
          <WireHeading w={w} tab={t} prefix="grpc" width={p.width - 32}
            disabled={t.pending()} editName={(name) => edit({ name })}
            save={() => saveWire(w, t)} duplicate={p.duplicate} />
        )}
      </If>
      <View style={{ ...row, gap: 7, flexWrap: "wrap" }}>
        <If when={t.type === "grpc"}>
          {() => (
            <Choice
              id="grpc-transport"
              label="gRPC 协议"
              bordered
              disabled={t.pending() || !!t.session()}
              value={/^\s*grpcs:/i.test(def().target) ? "grpcs" : "grpc"}
              options={[
                { value: "grpc", label: "gRPC" },
                { value: "grpcs", label: "gRPC TLS" },
              ]}
              change={(scheme) => {
                const address = String(def().target || "").trim().replace(/^grpcs?:\/\//i, "");
                const target = scheme + "://" + address;
                if (target !== def().target) edit({ target });
              }}
              style={{ width: 118 }}
            />
          )}
        </If>
        <Field
          id="protocol-url"
          disabled={t.pending() || !!t.session()}
          label={caption("连接地址")}
          placeholder={t.type === "grpc" ? "grpc://主机:端口" : "连接地址"}
          value={String(t.type === "grpc" ? def().target : def().url)}
          change={(v) => edit(t.type === "grpc" ? { target: v } : { url: v })}
          style={{ flexGrow: 1, flexShrink: 1, minWidth: 104, maxWidth: "100%" }}
        />
        <If when={t.type === "tcp"}>
          {() => (
            <Field
              label={caption("端口")}
              placeholder={caption("端口")}
              value={
                def().port && Number.isFinite(Number(def().port))
                  ? String(def().port)
                  : ""
              }
              change={(v) => {
                const trimmed = v.trim();
                if (!trimmed) {
                  edit({ port: "" });
                  return;
                }
                const n = Number(trimmed);
                if (Number.isFinite(n) && n >= 0 && n <= 65535)
                  edit({ port: n });
              }}
              disabled={t.pending() || !!t.session()}
              style={{ width: 84, fontVariant: ["tabular-nums"] }}
            />
          )}
        </If>
        <If when={!t.streamMode()}>
          {() => (
            <Button
              id="protocol-connect"
              label={
                t.session() ? "关闭连接" : t.type === "grpc" ? "调用" : "连接"
              }
              primary
              disabled={t.pending() || (!t.session() && !!t.tcp && framedTCP(def().completion))}
              onPress={() => w.act(() => exclusive(execute))}
            />
          )}
        </If>
        <If when={!!t.stream}>
          {() => <Button id="protocol-save" label={caption("保存")} disabled={t.pending()} onPress={save} />}
        </If>
        <If when={!!activeRun()}>
          {() => <Button id="grpc-unary-cancel" label={cancelSent() ? "已请求取消，等待原操作回执" : "取消操作"}
            disabled={cancelSent()} onPress={() => w.act(cancelUnary)} />}
        </If>
      </View>
      <If when={t.stream}>
        {() => (
          <View
            style={{
              ...row,
              gap: 4,
              paddingBottom: 5,
              borderBottomWidth: 1,
              borderColor: colors().line,
            }}
          >
            <Button
              id="grpc-mode-call"
              label="调用配置"
              selected={!t.streamMode()}
              disabled={t.pending()}
              onPress={() => t.streamMode.set(false)}
            />
            <Button
              id="grpc-mode-stream"
              label="交互式流"
              selected={t.streamMode()}
              disabled={t.pending()}
              onPress={() => { clearRuntime(); t.streamMode.set(true); }}
            />
          </View>
        )}
      </If>
      <If
        when={t.streamMode()}
        else={
          <If
            when={t.tcp || t.type === "grpc" || windowSize().height <= 560}
            else={form(false)}
          >
            {() => (
              <View style={{ flex: 1, minHeight: 0, minWidth: 0, gap: 12,
                flexDirection: t.stream && !compactMethods() ? "row" : "column" }}>
                <If when={!!t.stream}>
                  {() => <GrpcBrowser tab={t} compact={compactMethods()}
                    select={(service, method) => edit({ service, method })}
                    reflect={() => showReflection.set(true)}
                    removeProto={() => {
                      t.services.set([]);
                      edit({ proto: undefined, files: undefined, protoName: undefined, schema: undefined, service: "", method: "" });
                    }}
                    importProto={() => importingProto.set(true)} />}
                </If>
                <Scroll testID="protocol-form-scroll" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
                  {form(true)}
                </Scroll>
              </View>
            )}
          </If>
        }
      >
        {() => (
          <GrpcStream
            w={w}
            tab={t}
            primary={(fn) => {
              streamPrimary = fn;
            }}
          />
        )}
      </If>
    </View>
  );
}
