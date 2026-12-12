import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";
import { parseDocument } from "../DocumentPreview";
import {
  directoryClipboardFixture,
  directoryListFixture,
} from "../../../tests/directory-list-fixture.js";
import { workspaceTreeFixture } from "../../../tests/workspace-tree-fixture.js";
import { sidebarRowGap } from "../../../src/shared/workbench-geometry.js";
import config from "../nsh.json";
const origin = "http://127.0.0.1:4318";
const formCodeRoute = origin + "/api/desktop/form-code";
const formCodeStub = (entry: StubRequest) => {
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
const modelCodeRequests = (app: Awaited<ReturnType<typeof open>>) => app.requests()
  .filter((entry) => entry.url === formCodeRoute)
  .map((entry) => JSON.parse(entry.body!));
const request = {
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
function fixtureProject(overrides = {}) {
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
function server(overrides = {}) {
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
    ["GET " + origin + "/api/projects/demo/protocol-sessions/native-wire"]: {
      body: { id: "native-wire", state: "open", events: [] },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/send"]: {
      body: {
        id: "native-wire",
        state: "open",
        events: [{ direction: "out", data: "收到 🌱" }],
      },
    },
    ["POST " +
    origin +
    "/api/projects/demo/protocol-sessions/native-wire/stop"]: {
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
test("Locapi Computer Use sandbox", async () => {
  const route = origin + "/api/projects/demo/cookies";
  let jar = { enabled: false, captureEnabled: false, revision: 1, domains: ["example.test"], cookies: [] as { key: string; value: string; domain: string; path: string; hostOnly: boolean }[] };
  const app = await open("./workbench-fixture.tsx", { width: 1180, height: 820, network: {
    ...server({ name: "环境管理 Computer Use 审计" }),
    ["GET " + route + "?environmentId=dev"]: () => ({ body: jar }),
    ["POST " + route]: (req) => {
      const op = JSON.parse(req.body!);
      jar = { ...jar, revision: jar.revision + 1 };
      if (op.operation === "configure") Object.assign(jar, { enabled: op.enabled ?? jar.enabled, captureEnabled: op.captureEnabled ?? jar.captureEnabled });
      if (op.operation === "add-domain") jar.domains.push(op.domain);
      if (op.operation === "set") jar.cookies.push({ key: op.cookie.split("=")[0], value: "audit-only", domain: new URL(op.url).hostname, path: "/", hostOnly: true });
      return { body: jar };
    }
  } });
  await app.waitFor("id:open-environment-manager");
  await new Promise((resolve) => setTimeout(resolve, 180000));
}, 205000);