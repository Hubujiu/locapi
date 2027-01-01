import { expect, test, open } from "nsh/test";
import { origin, replaceField, request, server } from "./workbench-helpers";

const url = origin + "/edited";
const close = "id:close-tab-http/first";
const start = (network = server()) => open("./workbench-fixture.tsx", {
  width: 1188, height: 848, platform: "linux", clock: {}, network,
});
const writes = (app: Awaited<ReturnType<typeof start>>) =>
  app.requests().filter((r) => r.method === "PUT").map((r) => JSON.parse(r.body!));

test("undo restores the saved request without losing later edits", async () => {
  const app = await start();
  await app.waitFor("id:url");
  await replaceField(app, "id:url", url);
  await app.press("id:save");
  await app.waitFor("text:接口保存成功");
  const width = app.layout("id:save-countdown")!.width;
  await app.wait(350);
  expect(app.layout("id:save-countdown")!.width).toBeLessThan(width);
  await replaceField(app, "id:url", url + "/later");
  await app.press("id:undo-request-save");
  await app.waitFor("text:已撤回保存，编辑内容仍在当前标签");
  expect(writes(app)[0].requests[0].url).toBe(url);
  expect(writes(app)[1].requests[0].url).toBe(request.url);
  expect(app.value("id:url")).toBe(url + "/later");
  expect(app.shows("id:unsaved-dot-http/first")).toBe(true);
  await app.press(close);
  await app.press("id:confirm-dialog-action-cancel");
  expect(app.value("id:url")).toBe(url + "/later");
  await app.press(close);
  await app.press("id:confirm-dialog-action-close");
  await app.waitFor(close, { state: "gone" });
  await app.press("id:tree-request-first");
  await app.waitFor("id:url");
  expect(app.value("id:url")).toBe(request.url);
  expect(writes(app)).toHaveLength(2);
});

test("save and close persists a changed existing tab", async () => {
  const app = await start();
  await app.waitFor("id:url");
  await replaceField(app, "id:url", url);
  await app.press(close);
  await app.press("id:confirm-dialog-action-save");
  await app.waitFor(close, { state: "gone" });
  expect(writes(app)[0].requests[0].url).toBe(url);
});

test("undo first save returns a new request to a draft and the next toast expires", async () => {
  const app = await start();
  await app.waitFor("id:url");
  await app.press("label:新建接口标签页");
  await app.press("id:new-request");
  await app.type("id:url", url);
  await app.press("id:save");
  await app.waitFor("id:undo-request-save");
  await app.press("id:undo-request-save");
  await app.waitFor("text:已撤回保存，编辑内容仍在当前标签");
  expect(writes(app)[1].requests).toHaveLength(1);
  expect(app.value("id:url")).toBe(url);
  await app.press("id:save");
  await app.waitFor("id:undo-request-save");
  await app.wait(5200);
  expect(app.shows("id:undo-request-save")).toBe(false);
  expect(app.shows("text:接口保存成功")).toBe(false);
});

test("closing a changed document saves only that tab and leaves the request dirty", async () => {
  const doc = { id: "guide", title: "项目说明", content: "before", folder: "" };
  const app = await start(server({ documents: [doc] }));
  await app.waitFor("id:url");
  await replaceField(app, "id:url", url);
  await app.press("id:sidebar-document-guide");
  await app.press("id:workspace-document-toggle");
  await replaceField(app, "id:workspace-document-text", "after");
  await app.press("id:close-tab-doc/guide");
  await app.press("id:confirm-dialog-action-save");
  await app.waitFor("id:url");
  expect(writes(app)[0].documents[0].content).toBe("after");
  expect(writes(app)[0].requests[0].url).toBe(request.url);
  expect(app.value("id:url")).toBe(url);
  expect(app.shows("id:unsaved-dot-http/first")).toBe(true);
});
