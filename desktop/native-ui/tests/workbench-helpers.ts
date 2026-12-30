import { open, type StubRequest } from "nsh/test";

export const origin = "http://127.0.0.1:4318";
export const formCodeRoute = origin + "/api/desktop/form-code";
export const formCodeStub = (entry: StubRequest) => {
  const request = JSON.parse(entry.body!);
  if (!request.format)
    return { body: [
      { value: "cjson", label: "C (cJSON)", options: [] },
      { value: "typescript", label: "TypeScript", options: [
        { key: "just-types", label: "仅生成接口", initial: false },
        { key: "readonly", label: "使用只读类型成员", initial: false },
      ] },
      { value: "schema", label: "JSON Schema", options: [] },
    ] };
  if (request.name === "interface")
    return { status: 400, body: { error: "请输入有效的 TypeScript 模型名称" } };
  return { body: [{
    name: request.name + (request.format === "schema" ? ".schema.json" : ".txt"),
    text: request.format === "schema" ? JSON.stringify(request.schema) : JSON.stringify(request),
  }] };
};
export const modelCodeRequests = (app: Awaited<ReturnType<typeof open>>) => app.requests()
  .filter((entry) => entry.url === formCodeRoute)
  .map((entry) => JSON.parse(entry.body!));
export const request = {
  id: "first",
  name: "创建用户",
  method: "POST",
  url: origin + "/mock/user",
  bodyType: "json",
  body: '{\n  "id": 1,\n  "text": "&quot; <tag> & 数据"\n}',
  folder: "示例接口",
  headers: [],
  query: [],
  cookies: [],
  form: [],
  examples: [],
  assertions: [],
  extractors: [],
};
export function fixtureProject(overrides = {}) {
  return {
    id: "demo",
    revision: 1,
    name: "默认项目",
    requests: [request],
    settings: {},
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    folders: [],
    documents: [],
    plans: [],
    cases: [],
    protocols: [],
    history: [],
    dictionary: [],
    runs: [],
    ...overrides,
  };
}
export function server(overrides = {}) {
  let project: any = fixtureProject(overrides);
  return {
    ["POST " + formCodeRoute]: formCodeStub,
    ["GET " + origin + "/api/session"]: {
      body: {
        token: "a".repeat(64),
        instanceId: "local-fixture",
        version: "0.1.1",
      },
    },
    ["GET " + origin + "/api/projects"]: {
      body: [{ id: "demo", name: "默认项目" }],
    },
    ["GET " + origin + "/api/projects/demo"]: () => ({ body: project }),
    ["GET " + origin + "/api/projects/demo/location"]: {
      body: {
        directory: "/local/默认项目",
        path: "/local/默认项目/project.json",
      },
    },
    ["PUT " + origin + "/api/projects/demo"]: (req: any) => {
      const revision = project.revision + 1;
      project = {
        ...JSON.parse(req.body),
        revision,
        configRevision: revision,
        _diskFingerprint: String(revision),
        updatedAt: new Date().toISOString(),
      };
      return { body: project };
    },
    ["POST " + origin + "/api/projects/demo/cases"]: (req: any) => {
      const form = JSON.parse(req.body);
      const item = {
        ...form,
        createdAt: form.createdAt || "2026-01-01",
        request: { ...form.request, serviceSnapshot: true },
        functions: form.functions || [],
      };
      const revision = project.revision + 1;
      project = {
        ...project,
        cases: [...project.cases.filter((v: any) => v.id !== item.id), item],
        revision,
        configRevision: revision,
        _diskFingerprint: String(revision),
      };
      return { body: { item, project } };
    },
    ["GET " + origin + "/api/mcp/config"]: {
      body: { enabled: false, activities: [] },
    },
    ["POST " + origin + "/api/projects/demo/curl"]: {
      body: { curl: "curl --request POST http://127.0.0.1/mock/user" },
    },
    ["POST " + origin + "/api/projects/demo/code-generation"]: (req: StubRequest) => {
      const { target, client } = JSON.parse(req.body!);
      return {
        body: {
          target,
          client,
          code: target === "swift"
            ? "import Foundation\nlet (data, response) = try await URLSession.shared.data(for: request)"
            : "curl --request POST http://127.0.0.1/mock/user",
        },
      };
    },
    ["POST " + origin + "/api/projects/demo/protocol-sessions"]: {
      body: { id: "native-wire", state: "open", events: [] },
    },
    ["GET " + origin + "/api/projects/demo/protocol-sessions/native-wire?view=live"]: {
      body: { id: "native-wire", state: "open", events: [] },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/send?view=live"]: {
      body: {
        id: "native-wire",
        state: "open",
        events: [{ direction: "out", data: "收到 🌱" }],
      },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/stop?view=live"]: {
      body: { id: "native-wire", state: "closed" },
    },
    ["POST " + origin + "/api/projects/demo/grpc-draft-run"]: {
      body: {
        id: "fixture-grpc",
        status: { code: 0 },
        messages: [{ ok: true }],
      },
    },
    ["POST " + origin + "/api/projects/demo/execute"]: () => ({
      body: {
        status: 200,
        duration: 12,
        size: 11,
        body: '{"ok":true}',
        headers: [],
        assertions: [],
      },
    }),
  };
}
export const launch = (width = 1188, height = 848) =>
  open("./workbench-fixture.tsx", {
    width,
    height,
    platform: "linux",
    network: server(),
  });
export async function openManualImport(app: Awaited<ReturnType<typeof open>>) {
  await app.press("id:add-request");
  await app.press("label:其他文件导入");
}

export async function openProjectExport(app: Awaited<ReturnType<typeof open>>) {
  await app.press("id:page-settings");
  await app.press("id:settings-nav-export");
}
export async function openEnvironmentCookies(app: Awaited<ReturnType<typeof launch>>) {
  await app.press("id:open-environment-manager");
  await app.press("label:Cookie 管理器");
}

export async function clearField(app: Awaited<ReturnType<typeof open>>, field: string) {
  // A controlled field can restore its previous value on the first focus render.
  await app.clear(field);
  if (app.value(field) !== "") await app.clear(field);
  await app.waitUntil(() => app.value(field) === "");
}

export async function replaceField(app: Awaited<ReturnType<typeof open>>, field: string, value: string) {
  await clearField(app, field);
  await app.type(field, value);
  await app.waitUntil(() => app.value(field) === value);
}
