import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";

const origin = "http://127.0.0.1:4318";
const request = {
  id: "first",
  name: "创建用户 副本",
  method: "POST",
  url: origin + "/mock/user",
  bodyType: "json",
  body: '{\n  "name": "alice"\n}',
  folder: "示例接口",
  headers: [],
  query: [],
  cookies: [],
  form: [],
  examples: [],
  assertions: [],
  extractors: [],
};

function stubServer() {
  const project = {
    id: "demo",
    revision: 1,
    name: "默认项目",
    folders: ["示例接口"],
    requests: [request],
    documents: [],
    plans: [],
    cases: [],
    protocols: [],
    history: [],
    dictionary: [],
    runs: [],
    environments: [{ id: "dev", name: "默认环境", variables: {} }],
    activeEnvironmentId: "dev",
    settings: {},
  };
  const second = {
    ...project,
    id: "other",
    name: "第二个项目",
    folders: [],
    requests: [],
  };
  return {
    [`GET ${origin}/api/session`]: {
      body: {
        token: "a".repeat(64),
        instanceId: "local-fixture",
        version: "0.1.1",
      },
    },
    [`GET ${origin}/api/projects`]: {
      body: [
        { id: project.id, name: project.name },
        { id: second.id, name: second.name },
      ],
    },
    [`GET ${origin}/api/projects/demo`]: { body: project },
    [`GET ${origin}/api/projects/other`]: { body: second },
    [`PUT ${origin}/api/projects/demo`]: { body: project },
    [`GET ${origin}/api/preferences`]: { body: {} },
    [`PUT ${origin}/api/preferences`]: { body: {} },
    [`GET ${origin}/api/mcp/status`]: {
      body: { enabled: false, running: 0, available: true },
    },
  };
}

test("tab close and project switch dialogs place Cancel and Don't Save as neutral actions and Save as primary", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 1200,
    height: 760,
    network: stubServer(),
  });
  await app.waitFor("id:url");

  // 1. Dirty folder tab close dialog: 取消 | 不保存 | 保存并关闭
  await app.press("label:新建接口标签页");
  await app.press("id:new-folder");
  await app.waitFor("id:directory-heading");
  await app.clear("id:directory-heading");
  await app.type("id:directory-heading", "未保存目录");
  await app.press("label:关闭 未保存目录");

  const tabPrompt = await waitConfirmDialog(app);
  expect(tabPrompt.title).toBe("关闭标签");
  expect(tabPrompt.message).toContain("未保存目录");
  expect(app.accessibility("id:confirm-dialog-action-cancel")?.name).toBe("取消");
  expect(app.accessibility("id:confirm-dialog-action-close")?.name).toBe("不保存");
  expect(app.accessibility("id:confirm-dialog-action-save")?.name).toBe("保存并关闭");

  const tabCancel = app.layout("id:confirm-dialog-action-cancel")!;
  const tabDiscard = app.layout("id:confirm-dialog-action-close")!;
  const tabSave = app.layout("id:confirm-dialog-action-save")!;
  expect(tabCancel.x + tabCancel.width).toBeLessThan(tabDiscard.x);
  expect(tabDiscard.x + tabDiscard.width).toBeLessThan(tabSave.x);

  // Neutral background for 不保存, primary blue for 保存并关闭
  const discardStyle = app.viewStyle("id:confirm-dialog-action-close");
  const saveStyle = app.viewStyle("id:confirm-dialog-action-save");
  expect(discardStyle?.backgroundColor).toBe("#ffffffff");
  expect(saveStyle?.backgroundColor).toBe("#3b5bdbff");

  // Escape dismisses safely without losing the tab
  await app.keyboard.press("Escape");
  await app.waitFor("id:confirm-dialog", { state: "gone" });
  expect(app.shows("id:directory-heading")).toBe(true);

  // 2. Switch project with unsaved changes: 取消 | 不保存 | 保存并切换
  await app.press("text:默认项目");
  await app.press("text:第二个项目");
  const switchPrompt = await waitConfirmDialog(app);
  expect(switchPrompt.title).toBe("切换项目");
  expect(app.accessibility("id:confirm-dialog-action-cancel")?.name).toBe("取消");
  expect(app.accessibility("id:confirm-dialog-action-discard")?.name).toBe("不保存");
  expect(app.accessibility("id:confirm-dialog-action-save")?.name).toBe("保存并切换");

  const swCancel = app.layout("id:confirm-dialog-action-cancel")!;
  const swDiscard = app.layout("id:confirm-dialog-action-discard")!;
  const swSave = app.layout("id:confirm-dialog-action-save")!;
  expect(swCancel.x + swCancel.width).toBeLessThan(swDiscard.x);
  expect(swDiscard.x + swDiscard.width).toBeLessThan(swSave.x);
  expect(app.viewStyle("id:confirm-dialog-action-discard")?.backgroundColor).toBe("#ffffffff");
  expect(app.viewStyle("id:confirm-dialog-action-save")?.backgroundColor).toBe("#3b5bdbff");

  await chooseConfirmAction(app, "cancel");
  expect(app.shows("id:confirm-dialog")).toBe(false);
});

test("confirm dialog adapts to dark theme cleanly", async () => {
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 1200,
    height: 760,
    network: stubServer(),
  });
  await app.waitFor("id:url");
  await app.press("id:theme");
  await app.clear("id:url");
  await app.type("id:url", "http://127.0.0.1/dark-draft");
  await app.press("text:默认项目");
  await app.press("text:第二个项目");
  await waitConfirmDialog(app);
  expect(app.viewStyle("id:confirm-dialog-action-discard")?.backgroundColor).toBe("#141821ff");
  expect(app.viewStyle("id:confirm-dialog-action-save")?.backgroundColor).toBe("#6380ffff");
  await chooseConfirmAction(app, "cancel");
});

test("saving and closing a new HTTP tab isolates other drafts and retains the tab on a rejected write", async () => {
  const invalidURL = "audit-invalid-url";
  const savedURL = origin + "/audit-tab-close";
  const otherURL = origin + "/other-unsaved";
  const writePath = `${origin}/api/projects/demo`;
  const app = await open("./workbench-fixture.tsx", {
    platform: "windows",
    width: 716,
    height: 612,
    network: {
      ...stubServer(),
      [`PUT ${writePath}`]: (request: StubRequest) => {
        const project = JSON.parse(request.body!);
        if (project.requests.some((item: { url: string }) => item.url === invalidURL))
          return { status: 400, body: { error: "仅支持 HTTP/HTTPS URL" } };
        return { body: { ...project, revision: 2, configRevision: 2, _diskFingerprint: "saved" } };
      },
    },
  });
  async function newHttpDraft(name: string, url: string) {
    await app.press("label:新建接口标签页");
    await app.press("id:new-request");
    await app.waitFor("id:request-name");
    await app.clear("id:request-name");
    await app.type("id:request-name", name);
    await app.type("id:url", url);
  }

  await app.waitFor("id:url");
  await newHttpDraft("未选中的草稿", otherURL);
  await newHttpDraft("关闭测试草稿", invalidURL);
  const close = "label:关闭 关闭测试草稿";
  await app.press(close);
  expect((await waitConfirmDialog(app)).title).toBe("关闭标签");
  await app.press("id:confirm-dialog-action-save");
  await app.waitFor("id:confirm-dialog-action-edit");
  const failure = await waitConfirmDialog(app);
  expect(failure.title).toBe("未能保存接口");
  expect(failure.message).toContain("仅支持 HTTP/HTTPS URL");
  await chooseConfirmAction(app, "edit");
  expect(app.value("id:url")).toBe(invalidURL);
  expect(app.shows(close)).toBe(true);

  await app.clear("id:url");
  await app.type("id:url", savedURL);
  await app.press(close);
  await chooseConfirmAction(app, "save");
  await app.waitFor(close, { state: "gone" });
  expect(app.shows("label:关闭 未选中的草稿")).toBe(true);
  const writes = app.requests().filter((call) => call.method === "PUT" && call.url === writePath);
  expect(writes.length).toBe(2);
  const saved = JSON.parse(writes[1].body!).requests;
  expect(saved.map((request: { url: string }) => request.url)).toEqual([request.url, savedURL]);
  const savedRequest = saved.at(-1);
  await app.press("id:tree-request-" + savedRequest.id);
  expect(app.value("id:url")).toBe(savedURL);
});
