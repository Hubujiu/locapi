import { expect, type App } from "nsh/test";
import { chooseConfirmAction, waitConfirmDialog } from "./confirm-dialog-helper";

export async function exerciseWindowClose(app: App) {
  await app.waitFor("id:url");
  const draft = "http://127.0.0.1/close-cancellation-draft";
  await app.clear("id:url");
  await app.type("id:url", draft);

  await app.window("main").pressClose();
  const first = await waitConfirmDialog(app);
  expect(first.title).toBe("关闭工作台");
  expect(app.accessibility("id:confirm-dialog-action-cancel")?.name).toBe("取消");
  expect(app.accessibility("id:confirm-dialog-action-quit")?.name).toBe("不保存");
  expect(app.accessibility("id:confirm-dialog-action-save")?.name).toBe("保存并退出");
  const cancelBox = app.layout("id:confirm-dialog-action-cancel")!;
  const discardBox = app.layout("id:confirm-dialog-action-quit")!;
  const saveBox = app.layout("id:confirm-dialog-action-save")!;
  expect(cancelBox.x).toBeLessThan(discardBox.x);
  expect(discardBox.x).toBeLessThan(saveBox.x);
  await chooseConfirmAction(app, "cancel");
  expect(app.quit()).toBe(false);
  expect(app.value("id:url")).toBe(draft);

  await app.window("main").pressClose();
  const second = await waitConfirmDialog(app);
  expect(second.title).toBe("关闭工作台");
  await chooseConfirmAction(app, "quit");
  await app.waitUntil(() => app.quit());
}
