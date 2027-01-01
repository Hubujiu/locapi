import { expect, open, test, type StubRequest } from "nsh/test";
import { chooseConfirmAction } from "./confirm-dialog-helper";
import { workspaceTreeFixture } from "../../../tests/workspace-tree-fixture.js";
import { clearField, origin, request, fixtureProject, server, launch, openProjectExport } from "./workbench-helpers";

const imagePNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC";
const imageJPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8Ab//Z";
const oversizedImageScan = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAH0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAACAdwMgAAABSBpdZAAAAABJRU5ErkJggg==";
const imageBytes = (source: string) =>
  Uint8Array.from(atob(source), (character) => character.charCodeAt(0));

for (const fixture of [
  { name: "truncated PNG", mime: "image/png", bytes: imageBytes(imagePNG).slice(0, 33) },
  { name: "same-length corrupt PNG", mime: "image/png", bytes: imageBytes(imagePNG).map((byte, index) => index === 44 ? byte ^ 1 : byte) },
  { name: "excess inflated PNG data", mime: "image/png", bytes: imageBytes(oversizedImageScan) },
  { name: "truncated JPEG", mime: "image/jpeg", bytes: imageBytes(imageJPEG).slice(0, -2) },
  { name: "same-length corrupt JPEG", mime: "image/jpeg", bytes: imageBytes(imageJPEG).map((byte, index, all) => index === all.length - 1 ? 0 : byte) },
]) {
  test("offline document image rejects " + fixture.name + " after header validation", async () => {
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
    });
    await app.waitFor("id:sidebar-document-pixel");
    await app.press("id:sidebar-document-pixel");
    await app.press("id:workspace-document-toggle");
    const field = "id:workspace-document-text";
    await app.waitFor(field);
    app.onPick(() => [{ name: fixture.name, type: fixture.mime, data: fixture.bytes }]);
    await app.press("id:document-tool-image");
    await app.waitFor("text:图片内容无法解码");
    expect(app.value(field)).toBe("");
    expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
  });
}

test("offline document image saves decoded PNG and JPEG at the editor selection", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
  });
  await app.waitFor("id:sidebar-document-pixel");
  await app.press("id:sidebar-document-pixel");
  await app.press("id:workspace-document-toggle");
  const field = "id:workspace-document-text";
  await app.waitFor(field);
  await app.type(field, "intro");
  for (const fixture of [
    { name: "pixel.png", mime: "image/png", body: imagePNG },
    { name: "pixel.jpg", mime: "image/jpeg", body: imageJPEG },
  ]) {
    app.onPick(() => [{ name: fixture.name, type: fixture.mime, data: imageBytes(fixture.body) }]);
    await app.press("id:document-tool-image");
    await app.waitUntil(() => !!app.value(field)?.includes("data:" + fixture.mime + ";base64," + fixture.body));
  }
  const content = "intro\n\n![图片](data:image/png;base64," + imagePNG + ")\n\n![图片](data:image/jpeg;base64," + imageJPEG + ")";
  expect(app.value(field)).toBe(content);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((entry) => entry.method === "PUT"));
  const saved = JSON.parse(app.requests().filter((entry) => entry.method === "PUT").at(-1)!.body!);
  expect(saved.documents[0].content).toBe(content);
  await app.press("id:workspace-document-toggle");
  await app.waitFor("id:document-preview");
  await app.press("id:workspace-document-toggle");
  await app.waitFor(field);
  expect(app.value(field)).toBe(content);
});

test("native global variable reset stays in the draft until confirmed", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({
      globalVariables: { count: false },
      globalVariableDefinitions: {
        count: { initialValue: { items: [0] }, description: "保留说明" },
      },
    }),
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("label:环境与服务");
  await app.press("label:初始值 / 当前值 >> nth=1");
  await app.waitFor("label:当前值 JSON");
  expect(app.value("label:当前值 JSON")).toBe("false");
  await app.press("label:从初始值恢复");
  expect(app.value("label:当前值 JSON")).toBe('{"items":[0]}');
  await app.keyboard.press("Escape");
  await app.waitFor("id:project-form", { state: "gone" });
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await app.press("label:初始值 / 当前值 >> nth=1");
  expect(app.value("label:当前值 JSON")).toBe("false");
  await clearField(app, "label:初始值 JSON");
  await app.type("label:初始值 JSON", "{");
  await app.press("label:从初始值恢复");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form-error");
  expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  await clearField(app, "label:初始值 JSON");
  await app.type("label:初始值 JSON", '{"items":[0]}');
  await app.press("label:从初始值恢复");
  await app.press("id:project-form-submit");
  await app.waitFor("id:project-form", { state: "gone" });
  await app.keyboard.press("mod+s");
  await app.waitFor("text:已保存到本地");
  const payload = JSON.parse(
    app.requests().find((r) => r.method === "PUT")!.body!,
  );
  expect(payload.globalVariables).toEqual({ count: { items: [0] } });
  expect(payload.globalVariableDefinitions.count).toEqual({
    initialValue: { items: [0] },
    description: "保留说明",
  });
  await app.setViewport(714, 766);
  const actions = "id:environment-actions-dev";
  await app.waitUntil(() => {
    const group = app.layout(actions);
    const remove = app.layout(actions + " >> label:删除");
    const cookies = app.layout(actions + " >> label:管理 默认环境 的 Cookie");
    return !!group && !!remove && !!cookies && group.x + group.width < 714 &&
      remove.x + remove.width <= group.x + group.width + 1 &&
      cookies.x + cookies.width <= group.x + group.width + 1;
  });
});

test("existing script modes survive editing without exposing compatibility controls", async () => {
  const scripts = {
    scriptDialect: "apipost8",
    scriptURLMode: "sdk",
    inheritSharedScripts: false,
    beforeScript: "// 保留前置脚本",
    afterScript: "// 保留后置脚本",
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, ...scripts }] }),
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  expect(app.shows("label:脚本兼容模式")).toBe(false);
  expect(app.shows("label:URL 脚本模式")).toBe(false);
  expect(app.value("id:script-code")).toBe(scripts.beforeScript);
  await app.press("id:param-after");
  expect(app.value("id:script-code")).toBe(scripts.afterScript);
  expect(app.shows("label:脚本与高级设置")).toBe(false);
  expect(app.requests().some((r) => r.method === "PUT" || r.url.endsWith("/execute"))).toBe(false);
  await app.press("id:send");
  await app.waitUntil(() => app.requests().some((r) => r.url.endsWith("/execute")));
  const dispatched = app.requests().find((r) => r.url.endsWith("/execute"))!;
  expect(JSON.parse(dispatched.body!).request).toMatchObject({
    ...scripts,
    scriptURLMode: "sdk",
    scriptDialect: "apipost8",
  });
});

test("offline document image ignores a read from before the editor reopened", async () => {
  const app = await open("./document-image-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    clock: {},
    network: server({ documents: [{ id: "pixel", title: "pixel", content: "" }] }),
  });
  const field = "id:workspace-document-text";
  const toggle = "id:workspace-document-toggle";
  let picked = false;
  app.onPick(() => {
    picked = true;
    return [{ name: "delayed.png", type: "image/png", data: imageBytes(imagePNG) }];
  });
  await app.waitFor("id:sidebar-document-pixel");
  await app.press("id:sidebar-document-pixel");
  await app.press(toggle);
  await app.waitFor(field);
  await app.press("id:document-tool-image");
  await app.waitUntil(() => picked);
  await app.wait(100);
  await app.press(toggle);
  await app.waitFor("id:workspace-document-preview");
  await app.press(toggle);
  await app.waitFor(field);
  await app.wait(1600);
  expect(app.value(field)).toBe("");
  expect(app.requests().some((request) => request.method === "PUT")).toBe(false);
  app.onPick(() => [{ name: "current.png", type: "image/png", data: imageBytes(imagePNG) }]);
  await app.press("id:document-tool-image");
  await app.waitUntil(() => !!app.value(field)?.includes(imagePNG));
});

test("saved plan history displays skipped and contradictory assertions distinctly", async () => {
  const run = {
    id: "history-assertions",
    planName: "断言核对",
    createdAt: "2026-01-01T00:00:00Z",
    status: "failed",
    results: [{
      name: "读取记录",
      status: "failed",
      assertions: [
        { name: "<skip>", passed: true, skipped: true, phase: "after" },
        { name: "冲突结果", passed: false, skipped: true, phase: "before" },
        { name: "普通通过", passed: true },
      ],
    }],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ runs: [run] }),
  });
  await app.waitFor("id:top-plans");
  await app.press("id:top-plans");
  await app.press("id:plan-tab-runs");
  await app.press("label:执行记录 断言核对");
  await app.waitFor("text:跳过 · 后置 · <skip>");
  expect(app.shows("text:× 前置 · 冲突结果")).toBe(true);
  expect(app.shows("text:✓ 普通通过")).toBe(true);
  expect(app.requests().some((r) => r.method === "POST" && r.url.endsWith("/run"))).toBe(false);
});

for (const location of ["tab", "workspace"] as const) {
  test(`plan history discards a held refresh after returning to the same ${location}`, async () => {
    const record = (id: string) => ({
      id,
      planName: id,
      createdAt: "2026-01-01T00:00:00Z",
      status: "passed",
      results: [],
    });
    const original = fixtureProject({ runs: [record("existing-history")] });
    const endpoint = origin + "/api/projects/demo";
    let auditRead = 0;
    let armed = false;
    const app = await open("./workbench-fixture.tsx", {
      width: 1188,
      height: 848,
      platform: "linux",
      clock: {},
      network: {
        ...server(original),
        ["GET " + endpoint]: () => {
          if (!armed) return { body: original };
          auditRead++;
          return {
            delay: auditRead === 1 ? 500 : 0,
            body: {
              ...original,
              name: "different project metadata",
              configRevision: 99,
              runs: [record(auditRead === 1 ? "late-history" : "fresh-history")],
            },
          };
        },
      },
    });
    await app.waitFor("id:url");
    await clearField(app, "id:url");
    await app.type("id:url", "/owned-history-draft");
    await app.press("id:top-plans");
    await app.press("id:plan-tab-runs");
    await app.waitFor("text:业务流程执行 · existing-history");
    armed = true;
    const refresh = "label:刷新执行记录";
    await app.press(refresh);
    await app.waitUntil(() => auditRead === 1);
    expect(app.enabled(refresh)).toBe(false);
    if (location === "tab") {
      await app.press("id:plan-tab-plans");
      await app.press("id:plan-tab-runs");
    } else {
      await app.press("id:page-apis");
      await app.press("id:top-plans");
      if (!app.shows(refresh)) await app.press("id:plan-tab-runs");
    }
    await app.wait(600);
    expect(app.shows("text:业务流程执行 · existing-history")).toBe(true);
    expect(app.shows("text:业务流程执行 · late-history")).toBe(false);
    expect(auditRead).toBe(1);
    await app.press(refresh);
    await app.waitFor("text:业务流程执行 · fresh-history");
    expect(auditRead).toBe(2);
    expect(app.shows("text:different project metadata")).toBe(false);
    await app.press("id:page-apis");
    expect(app.value("id:url")).toBe("/owned-history-draft");
    expect(app.requests().filter((r) => r.method !== "GET")).toEqual([]);
  });
}

for (const outcome of ["withdraw","close","changed receipt"]) {
  test("native scoped final read is single-use after " + outcome, async () => {
    const selected = [{kind:"api",id:"verification"}];
    const document = {apis:[{name:"Verification"}]};
    const preview = {
      projectId:"demo",format:"apipost",configRevision:5,
      documentBytes:new TextEncoder().encode(JSON.stringify(document)).length,
      warnings:["保留所选定义"],options:{modelNameMode:"namespaced",databaseMode:null},
      scope:{requested:selected,dependencies:[],included:selected,omitted:["history"],digest:"a".repeat(64)},
    };
    const endpoint = origin + "/api/projects/demo/export-selection";
    const app = await open("./binary-response-fixture.tsx",{
      platform:"linux",width:1188,height:848,
      network:{
        ...server({...workspaceTreeFixture(origin),configRevision:5}),
        ["POST "+origin+"/api/projects/demo/export-preview"]:{body:preview},
        ["POST "+endpoint]:{delay:700,body:{...preview,document,warnings:outcome==="changed receipt"?["回执已变化"]:preview.warnings}},
      },
    });
    const finals = () => app.requests().filter(r=>r.url===endpoint);
    await openProjectExport(app);
    await app.waitFor("id:scoped-export-selection");
    await app.press("id:export-clear");
    await app.press("id:scoped-export-resource-api/verification");
    await app.press("id:preview-project-export");
    await app.waitFor("id:scoped-export-confirmation");
    await app.press("id:scoped-export-accept");
    await app.press("id:project-form-submit");
    await app.waitUntil(()=>finals().length===1);
    if (outcome==="withdraw") {
      expect(app.enabled("id:scoped-export-accept")).toBe(true);
      await app.press("id:scoped-export-accept");
      await app.waitFor("text:/已撤回导出确认/");
    } else if (outcome==="close") {
      await app.keyboard.press("Escape");
      await app.waitFor("id:scoped-export-confirmation",{state:"gone"});
      await app.wait(800);
    } else {
      await app.waitFor("text:/导出结果与已确认的预览不一致/");
    }
    if(outcome!=="close") {
      expect(app.enabled("id:project-form-submit")).toBe(false);
      await app.keyboard.press("mod+s");
    }
    expect(finals().length).toBe(1);
    expect(app.storage()["picked-response"]).toBe(undefined);
  });
}

for (const oldStatus of [200, 400]) {
  test(`editing a dynamic draft discards an earlier preview receipt (${oldStatus})`, async () => {
    const marker = "{{@value:example}}";
    const endpoint = origin + "/api/projects/demo/dynamic-preview";
    let previews = 0;
    const app = await open("./workbench-fixture.tsx", {
      width: 1363,
      height: 1023,
      platform: "linux",
      clock: {},
      network: {
        ...server({
          requests: [
            {
              ...request,
              body: marker,
              bodyDynamic: {
                example: { source: "fixed", value: "before", format: "json" },
              },
            },
          ],
        }),
        ["POST " + endpoint]: () => {
          if (++previews > 1) return { body: { value: "fresh preview" } };
          return {
            delay: 800,
            status: oldStatus,
            body: { value: "stale preview", error: "stale error" },
          };
        },
      },
    });
    await app.waitFor("id:raw-helper-toggle");
    await app.press("id:raw-helper-toggle");
    await app.press("id:raw-tab-dynamic");
    await app.press("label:编辑 example");
    await app.press("label:预览");
    await app.waitUntil(() => previews === 1);
    await clearField(app, "label:动态值内容");
    await app.type("label:动态值内容", '"after"');
    await app.wait(900);
    expect(app.enabled("label:预览")).toBe(true);
    expect(app.shows("text:尚未预览")).toBe(true);
    expect(app.shows('text:"stale preview"')).toBe(false);
    expect(app.shows("text:stale error")).toBe(false);
    await app.press("label:预览");
    await app.waitFor('text:"fresh preview"');
    expect(app.value("label:动态值内容")).toBe('"after"');
    const calls = app.requests().filter((r) => r.url === endpoint);
    expect(calls.map((r) => JSON.parse(r.body!).spec.value)).toEqual([
      "before",
      "after",
    ]);
    expect(app.requests().some((r) => r.method === "PUT")).toBe(false);
  });
}

test("native URL Query clears invalid input when leaving its field", async () => {
  const url = origin + "/echo?tag=A%2Bb&flag#frag";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, url }] }),
  });
  await app.waitFor("id:param-query");
  await app.press("id:param-query");
  const field = "id:literal-value-0";
  await app.waitFor(field);
  for (const key of ["Escape", "Tab"]) {
    await app.type(field, "%");
    expect(app.value(field)).toBe("A%2Bb%");
    await app.waitFor("text:需输入有效的 URL 编码值，例如 %2B。");
    await app.keyboard.press(key);
    expect(app.value(field)).toBe("A%2Bb");
    expect(app.value("id:url")).toBe(url);
    expect(app.shows("text:需输入有效的 URL 编码值，例如 %2B。")).toBe(false);
  }
  expect(
    app.requests().some((r) => r.method === "PUT" || r.url.endsWith("/execute")),
  ).toBe(false);
});

test("a late function preview error cannot overwrite changed native input", async () => {
  const endpoint = origin + "/api/projects/demo/function-preview";
  let previews = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server({ configRevision: 1, _diskFingerprint: "project-base" }),
      ["POST " + endpoint]: () =>
        previews++ === 0
          ? { status: 400, body: { error: "old preview error" }, delay: 1300 }
          : { body: { value: "current preview", logs: [] } },
    },
  });
  await app.waitFor("id:url");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-functions");
  await app.press("id:new-functions");
  await app.type("id:resource-input-name", "identity");
  await app.press("text:测试函数");
  await app.waitUntil(() => app.requests().some((r) => r.url === endpoint));
  await clearField(app, "id:resource-input-body");
  await app.type("id:resource-input-body", "return 'new';");
  await app.waitUntil(() => app.enabled("text:测试函数"));
  expect(app.shows("text:old preview error")).toBe(false);
  await app.press("text:测试函数");
  await app.waitFor('text:"current preview"');
  const calls = app.requests().filter((r) => r.url === endpoint);
  expect(calls).toHaveLength(2);
  expect(JSON.parse(calls[1].body!).function.body).toBe("return 'new';");
  expect(app.requests().filter((r) => r.method === "PUT")).toHaveLength(0);
});

test("empty native startup uses one bootstrap request without a follow-up write", async () => {
  const bootstrap = origin + "/api/bootstrap-project";
  const projects = origin + "/api/projects";
  let created = false;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...server(),
      ["GET " + projects]: () => ({
        body: created ? [{ id: "demo", name: "默认项目" }] : [],
      }),
      ["POST " + bootstrap]: () => {
        created = true;
        return { body: { id: "demo" } };
      },
    },
  });
  await app.waitFor("id:url");
  expect(
    app.requests()
      .filter((r) => r.method === "POST" || r.method === "PUT")
      .map((r) => [r.method, r.url]),
  ).toEqual([["POST", bootstrap]]);
});

test("response example ignores preedit and retains its row while a save is pending", async () => {
  const fixtures = server();
  const route = "PUT " + origin + "/api/projects/demo";
  const save = fixtures[route] as (input: unknown) => { body: unknown };
  let writes = 0;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: {
      ...fixtures,
      [route]: (input) => ({
        ...save(input),
        delay: ++writes === 1 ? 1400 : 0,
      }),
    },
  });
  const body = "id:debug-example-body";
  const savedExamples = () =>
    app
      .requests()
      .filter((r) => r.method === "PUT")
      .map((r) => JSON.parse(r.body!).requests[0].examples);
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.press("id:example-choice-failure");
  await app.compose(body, "weijieshu");
  expect(app.value(body)).toBe("");
  expect(app.shows("id:example-choice-0")).toBe(false);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  expect(savedExamples()).toHaveLength(0);
  await app.compose(body, "");
  await app.type(body, " \n");
  expect(app.shows("id:example-choice-0")).toBe(false);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  // The first nonblank character turns the preset into an editable row.
  await app.type(body, "已");
  await app.waitFor("id:example-choice-0");
  expect(app.value(body)).toBe(" \n已");
  await app.type(body, "提交");
  expect(app.value(body)).toBe(" \n已提交");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => savedExamples().length === 1);
  expect(savedExamples()[0]).toEqual([
    {
      name: "失败",
      status: 404,
      body: " \n已提交",
      headers: { "content-type": "text/plain" },
    },
  ]);
  await app.clear(body);
  expect(app.shows("id:example-choice-0")).toBe(true);
  expect(app.value(body)).toBe("");
  expect(app.accessibility("id:save-project")?.description).toBe("未保存");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => savedExamples().length === 2);
  await app.waitUntil(
    () => app.accessibility("id:save-project")?.description === "保存",
  );
  expect(savedExamples()[1]).toEqual([
    { ...savedExamples()[0][0], body: "" },
  ]);
  expect(app.shows("id:example-choice-0")).toBe(true);
  expect(app.requests().some((r) => r.method === "POST")).toBe(false);
});

test("invalid response example survives navigation and blocks reload or replacement until cleared", async () => {
  const stored = {
    name: "原响应",
    status: 200,
    body: '{"code":1}',
    headers: { "content-type": "application/json" },
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    platform: "linux",
    network: server({ requests: [{ ...request, examples: [stored] }] }),
  });
  const body = "id:debug-example-body";
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await clearField(app, body);
  await app.type(body, "{");
  await app.press("label:设计");
  await app.press("label:Mock");
  await app.press("id:mock-edit-0");
  await clearField(app, "label:示例名称");
  await app.type("label:示例名称", "不应替换");
  await app.keyboard.press("mod+s");
  await app.waitFor("text:/请返回调试的响应示例/");
  await app.keyboard.press("Escape");
  await app.press("label:调试");
  await app.press("id:response-响应示例");
  expect(app.value(body)).toBe("{");
  const reads = () =>
    app
      .requests()
      .filter((r) => r.method === "GET" && r.url.endsWith("/projects/demo"))
      .length;
  const before = reads();
  await app.press("label:重新加载项目");
  expect(app.shows("id:confirm-dialog")).toBe(false);
  expect(reads()).toBe(before);
  expect(app.value(body)).toBe("{");
  await app.type(body, " ");
  await app.keyboard.press("Escape");
  expect(app.value(body)).toBe(stored.body);
  expect(app.accessibility("id:save-project")?.description).toBe("保存");
  await clearField(app, body);
  await app.type(body, "{");
  await app.press("label:Mock");
  await app.press("id:mock-delete-0");
  await chooseConfirmAction(app, "delete");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((r) => r.method === "PUT"));
  const saved = JSON.parse(app.requests().find((r) => r.method === "PUT")!.body!);
  expect(saved.requests[0].examples).toEqual([]);
});

test("native Socket.IO definition save uses project CAS and preserves another dirty tab", async () => {
  const path = origin + "/api/projects/demo";
  const definition = {
    id: "socket-save",
    name: "Socket save fixture",
    type: "socketio",
    url: origin,
    path: "/socket.io/",
    version: 4,
    transport: "websocket",
    events: [],
  };
  let disk = {
    ...fixtureProject({
      configRevision: 1,
      _diskFingerprint: "socket-original",
    }),
    settings: { socketioDefinitions: [definition] },
  };
  let conflict = true;
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 848,
    network: {
      ...server(disk),
      ["GET " + path]: () => ({ body: disk }),
      ["PUT " + path]: (req: StubRequest) => {
        if (conflict)
          return { status: 409, body: { error: "Socket CAS stale" } };
        disk = {
          ...JSON.parse(req.body!),
          revision: 2,
          configRevision: 2,
          _diskFingerprint: "socket-saved",
        };
        return { body: disk };
      },
    },
  });
  await app.waitFor("id:url");
  await clearField(app, "id:url");
  await app.type("id:url", origin + "/unsaved-http");
  await app.press("id:tree-socketio-socket-save");
  await clearField(app, "id:protocol-url");
  await app.type("id:protocol-url", origin + "/socket-draft");
  await app.press("id:socketio-save");
  await app.waitFor("text:Socket CAS stale");
  expect(app.value("id:protocol-url")).toBe(origin + "/socket-draft");
  expect(disk.settings.socketioDefinitions[0].url).toBe(origin);
  const mutations = () => app.requests().filter((r) => r.method !== "GET");
  expect(mutations().length).toBe(1);

  conflict = false;
  await app.press("id:socketio-save");
  await app.waitFor("text:项目设置已保存");
  expect(mutations().map((r) => [r.method, r.url])).toEqual([
    ["PUT", path],
    ["PUT", path],
  ]);
  for (const mutation of mutations()) {
    const sent = JSON.parse(mutation.body!);
    expect(sent.configRevision).toBe(1);
    expect(sent._diskFingerprint).toBe("socket-original");
    expect(sent.requests[0].url).toBe(request.url);
    expect(sent.settings.socketioDefinitions[0].url).toBe(
      origin + "/socket-draft",
    );
  }
  expect(disk.settings.socketioDefinitions[0].url).toBe(
    origin + "/socket-draft",
  );
  await app.press("id:http-tab-first");
  expect(app.value("id:url")).toBe(origin + "/unsaved-http");
});

test("new folder scripts stay disabled until the editor explicitly enables that scope", async () => {
  const legacyScript = "apt.setVar('legacy', 'on')";
  const folderScript = "apt.setVar('folder', 'on')";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188,
    height: 980,
    platform: "linux",
    network: server({
      settings: {
        globalScripts: { beforeScript: legacyScript },
        globalAuth: { type: "bearer", token: "project-fixture" },
      },
    }),
  });
  const saves = () => app.requests().filter((entry) => entry.method === "PUT");
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-more");
  await app.press("id:settings-nav-parameters");
  await app.waitFor("label:参数作用范围");
  await app.press("label:参数作用范围");
  await app.press("text:示例接口");
  await app.press("id:global-parameter-beforeScript");
  expect(app.value("label:预执行操作")).toBe("");
  await app.type("label:预执行操作", folderScript);
  await app.press("id:global-parameter-auth");
  await app.press("label:共享认证");
  expect(saves()).toHaveLength(0);
  await app.press("text:保存配置");
  await app.waitUntil(() => saves().length === 1);
  await app.waitFor("text:已保存到本地");
  const drafts = JSON.parse(saves()[0].body!).settings;
  expect(drafts.folderScripts["示例接口"]).toEqual({
    beforeScript: folderScript,
    enabled: false,
  });
  expect(drafts.globalScripts).toEqual({ beforeScript: legacyScript });
  expect(drafts.folderAuth).toEqual({ 示例接口: { type: "none" } });
  expect(drafts.globalAuth).toEqual({
    type: "bearer",
    token: "project-fixture",
  });

  await app.press("id:global-parameter-beforeScript");
  await app.press("label:共享前后置脚本");
  await app.press("text:保存配置");
  await app.waitUntil(() => saves().length === 2);
  expect(
    JSON.parse(saves()[1].body!).settings.folderScripts["示例接口"],
  ).toEqual({
    beforeScript: folderScript,
    enabled: true,
  });
});
test("Network settings align system authentication and certificate fields", async () => {
  const path = origin + "/api/workbench/network";
  const settings = {
    revision: 0,
    proxy: { mode: "system", host: "", port: "", http: true, https: false },
    ca: { enabled: false, name: "" },
    clients: [],
  };
  const app = await open("./workbench-fixture.tsx", {
    width: 1030,
    height: 700,
    platform: "windows",
    network: { ...server(), ["GET " + path]: { body: settings } },
  });
  await app.waitFor("id:appearance-settings");
  await app.press("id:appearance-settings");
  await app.press("id:settings-tab-proxy");
  await app.waitFor("id:proxy-env");
  await app.press("id:proxy-auth");
  await app.waitFor("id:proxy-save");
  const env = app.layout("id:proxy-env")!;
  const auth = app.layout("id:proxy-auth")!;
  expect(auth.x).toBe(env.x);
  expect(app.layout("id:proxy-save")!.x + app.layout("id:proxy-save")!.width).toBe(auth.x + auth.width);
  const user = app.layout("id:proxy-user")!;
  const password = app.layout("label:密码")!;
  expect(user.x).toBe(password.x);
  expect(user.width).toBe(password.width);
  expect(user.x + user.width).toBe(auth.x + auth.width);
  await app.press("label:显示或隐藏密码");
  expect(app.shows("text:已保存")).toBe(false);
  await app.press("id:settings-tab-certificate");
  await app.press("text:添加证书");
  await app.waitFor("id:client-submit");
  const host = app.layout("id:client-host")!;
  const port = app.layout("id:client-port")!;
  const submit = app.layout("id:client-submit")!;
  expect(host.y + host.height / 2).toBe(port.y + port.height / 2);
  expect(port.x + port.width).toBe(submit.x + submit.width);
  expect(app.layout("id:client-back")!.y).toBe(submit.y);
  expect(app.value("id:client-port")).toBe("443");
  await app.press("id:client-back");
  await app.waitFor("text:添加证书");
  await app.press("id:settings-tab-license");
  await app.waitFor("text:MIT License");
});

test("shared parameter tables allow editing empty rows and opening menus without changing JSON", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: "{}", inheritGlobalParameters: false }] }),
  });
  await app.waitFor("id:body-code");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.waitFor("id:description-param-type-0 >> text:string");
  await app.press("id:raw-body-reextract");
  await app.waitFor("id:description-param-row-0");
  await app.hover("id:description-param-description-0");
  await app.rightClick("id:description-param-grip-0");
  await app.waitFor("text:应用字典参数");
  await app.keyboard.press("Escape");
  await app.waitFor("text:应用字典参数", { state: "gone" });
  await app.press("id:description-param-check-all");
  expect(app.accessibility("id:description-param-enable-0")?.checked).toBe("false");
  await app.press("id:description-param-enable-0");
  await app.press("id:description-param-type-0");
  await app.press("text:/^integer$/");
  await app.press("id:description-param-required-0");
  await app.type("id:description-param-value-0", "42");
  await app.type("id:description-param-description-0", "编号");
  await app.type("id:description-param-key-0", "id");
  await app.waitFor("id:description-param-key-1");
  expect(app.value("id:description-param-value-0")).toBe("42");
  expect(app.value("id:description-param-description-0")).toBe("编号");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-dynamic-0");
  await app.waitFor("id:debug-form-dynamic-menu");
  await app.keyboard.press("Escape");
  await app.waitFor("id:debug-form-dynamic-menu", { state: "gone" });
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-description-library-0");
  await app.waitFor("id:description-param-description-library-entry-0");
  await app.keyboard.press("Escape");
  await app.waitFor("id:description-param-description-library-entry-0", { state: "gone" });
  await app.keyboard.press("Escape");
  await app.waitFor("id:raw-body-reextract", { state: "gone" });
  expect(app.value("id:body-code")).toBe("{}");
});

test("shared parameter tables support nested bulk edits and sorting in descriptions", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: '{"id":42}' }] }),
  });
  await app.waitFor("id:body-code");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-complete");
  await app.waitFor("id:form-bulk-source");
  expect(app.value("id:form-bulk-source")).toBe("id:42");
  await app.type("id:bulk-param-key-1", "name");
  await app.type("id:bulk-param-value-1", "Ada");
  expect(app.value("id:form-bulk-source")).toBe("id:42\nname:Ada");
  await app.press("label:确定");
  await app.waitFor("id:form-bulk-source", { state: "gone" });
  expect(app.value("id:description-param-value-1")).toBe("Ada");
  await app.rightClick("id:description-param-grip-1");
  await app.press("text:上移");
  expect(app.value("id:description-param-key-0")).toBe("name");
  await app.drag("id:description-param-grip-0", { x: 0, y: 40 });
  await app.waitUntil(() => app.value("id:description-param-key-0") === "id");
  await app.hover("id:description-param-row-1");
  await app.press("id:description-param-delete-1");
  expect(app.value("id:description-param-key-1")).toBe("");
  await app.hover("id:description-param-row-0");
  await app.press("id:description-param-columns");
  await app.waitFor("id:description-param-column-type");
  await app.keyboard.press("Escape");
  await app.press("id:raw-body-reextract");
  expect(app.value("id:description-param-key-0")).toBe("id");
  await app.keyboard.press("Escape");
  expect(app.value("id:body-code")).toBe('{"id":42}');
});

test("shared parameter tables keep errors visible and separate inherited, preview and request edits", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 960, platform: "windows",
    network: server({ requests: [{ ...request, body: "{}", inheritGlobalParameters: false }] }),
  });
  await app.waitFor("id:body-code");
  await clearField(app, "id:body-code");
  await app.type("id:body-code", "{");
  await app.hover("id:body-code");
  await app.press("id:raw-body-descriptions");
  await app.waitFor("text:请输入有效的 JSON 正文");
  expect(app.value("id:description-param-key-0")).toBe("");
  await app.keyboard.press("Escape");
  await app.press("label:设计");
  await app.press("id:design-tab-headers");
  await app.waitFor("id:public-param-type-0 >> text:string");
  await app.type("id:public-param-key-0", "X-Preview");
  await app.type("id:public-param-value-0", "test");
  expect(app.value("id:public-param-value-0")).toBe("test");
  await app.hover("id:design-headers-row-0");
  await app.press("id:design-headers-complete");
  await app.waitFor("id:bulk-param-type-0 >> text:string");
  expect(app.value("id:form-bulk-source")).toBe("");
  await app.type("id:form-bulk-source", "key:value");
  await app.waitFor("id:bulk-param-key-1");
  expect(app.value("id:bulk-param-key-0")).toBe("key");
  await app.clear("id:form-bulk-source");
  await app.waitFor("id:bulk-param-key-1", { state: "gone" });
  expect(app.value("id:bulk-param-key-0")).toBe("");
  await app.keyboard.press("Escape");
  expect(app.value("id:design-headers-key-0")).toBe("");
  expect(app.shows("id:design-headers-key-1")).toBe(false);
});

test("response example saves JSONC descriptions, reloads and tracks comment-only edits", async () => {
  const stored = { name: "成功", status: 200, body: "{}", headers: { "content-type": "application/json" } };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 980, platform: "windows",
    network: server({ requests: [{ ...request, examples: [stored] }] }),
  });
  const editor = "id:debug-example-body";
  const source = '{\n  "code": 200, // 业务状态码\n  "userId": 1001, // 用户编号\n  "name": "小林", // 用户昵称\n  "active": true // 是否启用\n}';
  const puts = () => app.requests().filter((r) => r.method === "PUT");
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.press("id:example-choice-failure");
  await app.hover(editor);
  await app.press("id:example-descriptions");
  await app.press("id:raw-body-reextract");
  await app.waitFor("id:description-param-type-0 >> text:string");
  expect(app.shows("text:未提取到字段")).toBe(false);
  const placeholder = app.layout("id:description-param-row-0")!;
  const star = app.layout("id:description-param-required-0")!;
  expect(star.y + star.height / 2).toBe(placeholder.y + placeholder.height / 2);
  await app.keyboard.press("Escape");
  await app.press("id:example-choice-0");
  await app.waitUntil(() => app.value(editor) === stored.body);
  await clearField(app, editor);
  await app.type(editor, source);
  await app.waitUntil(() => app.value(editor) === source);
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => puts().length === 1);
  const saved = JSON.parse(puts()[0].body!).requests[0].examples[0];
  expect(JSON.parse(saved.body)).toEqual({ code: 200, userId: 1001, name: "小林", active: true });
  expect(saved.bodyJsonc).toBe(source);
  await app.waitFor("text:接口保存成功");
  await app.press("label:重新加载项目");
  await app.waitUntil(() => app.requests().filter((r) => r.method === "GET" && r.url.endsWith("/projects/demo")).length > 1);
  await app.press("id:response-响应示例");
  await app.waitFor(editor);
  expect(app.value(editor)).toBe(source);
  await app.hover(editor);
  await app.press("id:example-descriptions");
  await app.waitFor("id:description-param-key-4");
  for (const [index, label] of ["业务状态码", "用户编号", "用户昵称", "是否启用"].entries())
    expect(app.value("id:description-param-description-" + index)).toBe(label);
  expect(app.value("id:description-param-key-4")).toBe("");
  await app.keyboard.press("Escape");
  await app.hover(editor);
  await app.press("id:example-more");
  await app.press("id:example-find");
  await app.type("id:example-find-input", "用户编号");
  await app.press("label:切换替换栏");
  await app.type("id:example-replace-input", "账户编号");
  await app.press("label:全部替换");
  await app.keyboard.press("Escape");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => puts().length === 2);
  const updated = JSON.parse(puts()[1].body!).requests[0].examples[0];
  expect(updated.body).toBe(saved.body);
  expect(updated.bodyJsonc).toBe(source.replace("用户编号", "账户编号"));
  await app.hover(editor);
  await app.press("id:example-more");
  await app.press("id:example-compact");
  expect(app.value(editor)).toContain('"userId":1001,// 账户编号');
});

test("response example toolbar follows editor hover and keeps helper edits isolated", async () => {
  const stored = { name: "成功", status: 200, body: '{"ok":true}', headers: { "content-type": "application/json" } };
  const app = await open("./workbench-fixture.tsx", {
    width: 1280, height: 980, platform: "windows",
    network: server({
      parameterDictionary: [{ id: "count", key: "count", type: "integer", example: 7 }],
      requests: [{ ...request, examples: [
        stored, { ...stored, name: "失败", status: 404 },
        { ...stored, name: "Synthetic audit fixture", status: 202 },
      ] }],
    }),
  });
  await app.waitFor("id:response-响应示例");
  await app.press("id:response-响应示例");
  await app.waitFor("id:debug-example-body");
  await app.hover("id:send");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(0);
  await app.hover("id:debug-example-body");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(1);
  await app.press("id:example-format");
  expect(app.value("id:debug-example-body")).toContain("\n");
  await app.hover("id:send");
  expect(app.viewStyle("id:example-tools")?.effectiveOpacity).toBe(0);
  await app.hover("id:debug-example-body");
  await app.press("id:example-more");
  await app.press("id:example-compact");
  expect(app.value("id:debug-example-body")).toBe(stored.body);
  await app.hover("id:debug-example-body");
  await app.press("id:example-descriptions");
  await app.waitFor("id:raw-body-reextract");
  await app.keyboard.press("Escape");
  await app.waitFor("id:raw-body-reextract", { state: "gone" });
  await app.press("id:example-helper-toggle");
  await app.waitFor("id:example-helper-panel");
  const help = app.layout("id:example-helper-panel >> id:raw-dictionary-help")!;
  expect(help.x + help.width).toBeLessThanOrEqual(app.layout("id:response-layout")!.x);
  await app.press("id:example-helper-panel >> id:raw-entry-count");
  const changed = app.value("id:debug-example-body")!;
  expect(JSON.parse(changed)).toEqual({ ok: true, count: 7 });
  expect(app.value("id:body-code")).toBe(request.body);
  await app.press("id:example-helper-toggle");
  await app.press("id:example-expand");
  await app.waitFor("id:example-expanded-body");
  await app.clear("id:example-expanded-body");
  await app.keyboard.press("Escape");
  await app.waitFor("id:example-expanded-body", { state: "gone" });
  expect(app.value("id:debug-example-body")).toBe(changed);
  await app.press("id:example-expand");
  await app.waitFor("id:example-expanded-body");
  await clearField(app, "id:example-expanded-body");
  await app.type("id:example-expanded-body", stored.body);
  await app.press("id:share-window >> label:确定");
  await app.waitFor("id:example-expanded-body", { state: "gone" });
  expect(app.value("id:debug-example-body")).toBe(stored.body);
  await app.press("id:response-layout");
  await app.press("label:左右分屏");
  await app.waitFor("id:debug-example-body");
  expect(app.layout("id:debug-example-body")!.x).toBeGreaterThan(app.layout("id:body-code")!.x);
  await app.press("id:response-layout");
  await app.press("label:上下分屏");
  await app.waitFor("id:debug-example-body");
  expect(app.layout("id:debug-example-body")!.y).toBeGreaterThan(app.layout("id:body-code")!.y);
});

test("response example imports the current response and replaces text only in the example", async () => {
  const app = await launch(1280, 980);
  await app.waitFor("id:send");
  await app.press("id:send");
  await app.waitFor("id:http-response-status >> text:200");
  await app.press("id:response-响应示例");
  await app.hover("id:debug-example-body");
  await app.press("id:example-import");
  expect(app.value("id:debug-example-body")).toBe('{"ok":true}');
  await app.hover("id:debug-example-body");
  await app.press("id:example-more");
  await app.press("id:example-find");
  await app.type("id:example-find-input", "true");
  await app.waitFor("text:1 处匹配");
  await app.press("label:切换替换栏");
  await app.type("id:example-replace-input", "false");
  await app.press("label:全部替换");
  await app.keyboard.press("Escape");
  expect(app.value("id:debug-example-body")).toBe('{"ok":false}');
  expect(app.value("id:body-code")).toBe(request.body);
});

test("operation cards drag across types and persist the displayed order", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  for (const key of ["wait", "assertions"]) {
    await app.press("id:add-request-operation");
    await app.press("id:add-request-operation-" + key);
  }
  await app.waitFor("id:assert-target-0");
  await app.type("id:assert-target-0", "$.ok");
  await app.drag("id:operation-drag-1", { x: 0, y: -99 });
  await app.press("id:param-before");
  await app.press("id:param-after");
  await app.waitFor("id:operation-drag-0");
  expect(app.value("id:assert-target-0")).toBe("$.ok");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0];
  expect(saved.operationLayout.after.map((row: any) => row.group)).toEqual([
    "assertions",
    "after",
  ]);
  expect(saved.after[0].milliseconds).toBe(1000);
});

test("database action inserts dynamic values, selects scopes and drags output rows", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 1080,
    platform: "windows",
    network: {
      ...server(),
      ["GET " + origin + "/api/projects/demo/database-connections"]: {
        body: [{ id: "db", name: "本地测试", type: "sqlite" }],
      },
    },
  });
  await app.waitFor("id:param-before");
  await app.press("id:param-before");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-database");
  await app.waitFor("id:db-select-0");
  await app.press("id:db-select-0");
  await app.press("text:本地测试");
  await app.type("id:db-sql-0", "SELECT ");
  await app.press("id:db-dynamic-0");
  await app.press("id:debug-form-dynamic-fixed");
  await app.waitFor("id:form-fixed-input");
  await app.type("id:form-fixed-input", "Ada");
  await app.press("label:插入");
  await app.press("id:db-print-0");
  await app.hover("id:db-result-row-0");
  await app.type("id:db-result-name-0", "first");
  await app.press("id:db-result-scope-0");
  await app.press("text:全局变量");
  await app.type("id:db-result-path-0", "$.rows");
  await app.type("id:db-result-name-0-1", "second");
  await app.press("id:db-result-scope-0-1");
  await app.press("text:环境变量");
  await app.hover("id:db-result-row-0-1");
  await app.drag("id:db-result-drag-0-1", { x: 0, y: -36 });
  expect(app.value("id:db-result-name-0")).toBe("second");
  await app.keyboard.press("mod+s");
  await app.waitUntil(() => app.requests().some((x) => x.method === "PUT"));
  const saved = JSON.parse(
    app.requests().find((x) => x.method === "PUT")!.body!,
  ).requests[0].before[0];
  expect(saved.outputs.map((v: any) => v.scope)).toEqual([
    "environment",
    "global",
  ]);
  expect(saved.sql).toBe("SELECT [[动态值1]]");
  expect(saved.bindings[1].value).toBe("Ada");
  expect(saved.printResult).toBe(true);
  expect(saved.connectionId).toBe("db");
});

test("action expansion keeps its grip centered and preserves the editor across folding", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-assertions");
  await app.waitFor("id:assert-target-0");
  await app.type("id:assert-target-0", "$.name");
  await app.wait(300);
  const height = () => app.layout("id:operation-drag-0")!.height;
  const before = height();
  expect(before).toBeGreaterThan(100);
  await app.press("label:折叠操作");
  await app.wait(320);
  expect(height()).toBeLessThan(50);
  await app.press("label:展开操作");
  await app.wait(320);
  expect(height()).toBe(before);
  expect(app.value("id:assert-target-0")).toBe("$.name");
  await app.press("id:assert-tool-0");
  await app.waitFor("id:path-expression");
  expect(app.value("id:path-expression")).toBe("$.name");
  await clearField(app, "id:path-input");
  await app.type("id:path-input", '{"name":"Ada"}');
  expect(app.value("id:path-result")).toBe('"Ada"');
});

test("a wide assertion choice opens a menu at least as wide as its trigger", async () => {
  const app = await launch();
  await app.waitFor("id:param-after");
  await app.press("id:param-after");
  await app.press("id:add-request-operation");
  await app.press("id:add-request-operation-assertions");
  const trigger = "id:assert-source-0";
  await app.waitFor(trigger);
  await app.wait(300);
  await app.press(trigger);
  const option = "role:option[Response XML]";
  await app.waitFor(option);
  const width = app.layout(trigger)!.width;
  expect(width).toBeGreaterThan(300);
  // Each option sits inside 4 px of padding and a 1 px border on each side.
  expect(app.layout(option)!.width + 10).toBeGreaterThanOrEqual(width);
});

test("document share deselection clears row hover when the pointer leaves a focused checkbox", async () => {
  const id = "69efc06f-0813-48a0-ac81-1a70d74749ad";
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: server({
      settings: {
        documentShares: [{
          id, name: request.name, kind: "http", refs: ["http:first"],
          attributes: [], access: "public", period: "permanent",
          updatedAt: Date.now(), expiresAt: null,
        }],
      },
    }),
  });
  await app.waitFor("id:page-docs");
  await app.press("id:page-docs");
  await app.waitFor("id:share-new");
  expect(app.shows("label:预览项目文档")).toBe(false);
  expect(app.shows("label:导出文档")).toBe(false);
  const row = "id:share-row-" + id;
  const checkbox = "label:选择 " + request.name;
  const edit = "label:编辑 " + request.name;
  await app.waitFor(row);
  const idle = app.viewStyle(row)?.backgroundColor;
  await app.hover(checkbox);
  await app.press(checkbox);
  await app.waitFor("text:批量删除");
  await app.press(checkbox);
  await app.waitFor("id:share-new");
  await app.hover("id:share-new");
  await app.wait(180);
  expect(app.viewStyle(row)?.backgroundColor).toBe(idle);
  expect(app.viewStyle(edit)?.effectiveOpacity).toBe(0);
  await app.hover(checkbox);
  await app.wait(180);
  expect(app.viewStyle(edit)?.effectiveOpacity).toBe(1);
});

test("document shares page replaces dropdown filters with category underline tabs", async () => {
  const httpId = "69efc06f-0813-48a0-ac81-1a70d74749ad";
  const customId = "79efc06f-0813-48a0-ac81-1a70d74749ae";
  const app = await open("./workbench-fixture.tsx", {
    width: 1280,
    height: 848,
    platform: "windows",
    network: server({
      settings: {
        documentShares: [
          {
            id: httpId,
            name: "HTTP 接口分享",
            kind: "http",
            refs: ["http:first"],
            attributes: [],
            access: "public",
            period: "permanent",
            updatedAt: Date.now(),
            expiresAt: null,
          },
          {
            id: customId,
            name: "自定义组合分享",
            kind: "custom",
            refs: ["http:first"],
            attributes: [],
            access: "public",
            period: "permanent",
            updatedAt: Date.now(),
            expiresAt: null,
          },
        ],
      },
    }),
  });
  await app.waitFor("id:page-docs");
  await app.press("id:page-docs");
  await app.waitFor("id:share-kind-tabs");
  expect(app.shows("id:share-list-filters")).toBe(false);
  for (const key of [
    "all",
    "custom",
    "folder",
    "http",
    "sse",
    "document",
    "grpc",
    "tcp",
    "websocket",
    "socketio",
    "graphql",
  ]) {
    await app.waitFor("id:share-tab-" + key);
  }
  expect(app.shows("id:share-row-" + httpId)).toBe(true);
  expect(app.shows("id:share-row-" + customId)).toBe(true);
  await app.press("id:share-tab-http");
  await app.waitFor("id:share-row-" + httpId);
  expect(app.shows("id:share-row-" + customId)).toBe(false);
  await app.press("id:share-tab-graphql");
  await app.waitFor("text:暂无数据");
  await app.press("id:share-tab-all");
  await app.waitFor("id:share-row-" + customId);
});

test("settings interactions reorder code drafts and saved attribute rows with shared handles", async () => {
  const app = await open("./workbench-fixture.tsx", {
    width: 1188, height: 848, platform: "windows",
    network: server({settings:{
      statusCodes:[{code:"071",label:"first"},{code:"072",label:"last"}],
      attributes:[{key:"a",type:"string",label:"A"},{key:"b",type:"string",label:"B"}],
    }}),
  });
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statusCodes");
  expect(app.shows("label:JSON 高级编辑")).toBe(false);
  expect(app.shows("id:status-code-drag-2")).toBe(false);
  await app.drag("id:status-code-drag-0",{x:0,y:41});
  expect(app.value("id:status-code-0")).toBe("072");
  const writes=()=>app.requests().filter(r=>r.method==="PUT");
  expect(writes()).toHaveLength(0);
  await app.press("id:save-status-codes");
  await app.waitUntil(()=>writes().length===1);
  expect(JSON.parse(writes()[0].body!).settings.statusCodes[1].code).toBe("071");
  await app.press("id:settings-nav-attributes");
  expect(app.shows("label:JSON 高级编辑")).toBe(false);
  await app.drag("id:attribute-row-drag-1",{x:0,y:-43});
  await app.waitUntil(()=>writes().length===2);
  expect(JSON.parse(writes()[1].body!).settings.attributes[0].key).toBe("b");
});
test("settings interactions filter Mock expressions and insert the selected example", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-mockFieldRules");
  await app.press("id:new-mockFieldRules");
  await app.press("id:resource-input-mock");
  await app.waitFor("text:@telephone()");
  await app.type("id:resource-input-mock","integer");
  await app.waitFor("text:@integer(1,100)");
  expect(app.shows("text:@telephone()")).toBe(false);
  await app.press("label:@integer(1,100)");
  expect(app.value("id:resource-input-mock")).toBe("@integer(1,100)");
  expect(app.shows("id:debug-form-name-suggestions")).toBe(false);
});
test("settings interactions discard a new status or save it on Enter without an extra save action", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statuses");
  await app.press("id:new-interface-status");
  expect(app.enabled("id:interface-status-save")).toBe(true);
  await app.type("id:interface-status-name","discard");
  await app.press("id:delete-interface-status-draft");
  await app.press("id:new-interface-status");
  await app.type("id:interface-status-name","Review");
  await app.press("id:interface-status-palette");
  await app.press("id:interface-status-swatch-7354cc");
  expect(app.requests().some(r=>r.method==="PUT")).toBe(false);
  await app.waitUntil(()=>!app.shows("id:interface-status-color-picker"));
  await app.type("id:interface-status-name"," QA");
  await app.keyboard.press("Enter");
  await app.waitFor("text:Review QA");
  const writes=app.requests().filter(r=>r.method==="PUT");
  expect(writes).toHaveLength(1);
  expect(JSON.parse(writes[0].body!).settings.statuses.at(-1).color).toBe("#7354cc");
});

test("settings interactions save a named status on leaving the row", async () => {
  const app=await launch(1188,848);
  await app.waitFor("id:page-settings");
  await app.press("id:page-settings");
  await app.press("id:settings-nav-statuses");
  await app.press("id:new-interface-status");
  await app.type("id:interface-status-name","Review");
  await app.press("id:settings-nav-basic");
  await app.waitUntil(()=>app.requests().some(r=>r.method==="PUT"));
  await app.press("id:settings-nav-statuses");
  await app.waitFor("text:Review");
});
