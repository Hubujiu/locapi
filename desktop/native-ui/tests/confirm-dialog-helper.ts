import type { App } from "nsh/test";

export async function waitConfirmDialog(app: App) {
  await app.waitFor("id:confirm-dialog");
  const node = app.accessibility("id:confirm-dialog");
  return {
    title: node?.label || node?.name || "",
    message: node?.description || "",
  };
}

export async function chooseConfirmAction(app: App, actionId: string) {
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-action-" + actionId);
  await app.waitFor("id:confirm-dialog", { state: "gone" });
}
