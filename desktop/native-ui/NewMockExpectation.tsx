import { signal } from "nsh";
import { customMockResponse } from "../../src/shared/mock-workspace-model.js";
import { validateMockResponse } from "../../src/shared/response-example.js";
import { isResponseMediaType } from "../../src/shared/response-media.js";
import { ExpectationSettingsForm } from "./ExpectationSettingsForm";
import { ShareWindow } from "./ShareWindow";
import { Label, caption, colors } from "./controls";
import type { RecordData } from "./workspace";

export function NewMockExpectation(p: { close: () => void; apply: (next: RecordData) => void }) {
  const draft = signal({ name: caption("新建响应期望"), status: "200", delay: "0", media: "application/json" });
  const error = signal("");
  let submit: (() => void) | undefined;
  function create(dismiss: () => void) {
    const value = draft();
    try {
      const media = value.media.trim();
      if (!value.name.trim() || value.name.length > 200) throw Error("期望名称须为 1 至 200 个字符");
      if (!isResponseMediaType(media)) throw Error("请输入有效的响应内容格式");
      const status = Number(value.status), delayMs = Number(value.delay);
      validateMockResponse({ status, delayMs, body: "", headers: { "content-type": media } });
      const result: RecordData = { ...customMockResponse(value.name.trim()), status, delayMs, media };
      if (media !== "application/json") {
        delete result.schema;
        result.body = "";
        if (media === "application/octet-stream") result.bodyEncoding = "base64";
      }
      p.apply(result);
      dismiss();
    } catch (failure) {
      error.set((failure as Error).message);
    }
  }
  return (
    <ShareWindow title="自定义响应期望" width={408} height={464} form
      action="确定" close={p.close} submit={create} bindSubmit={(fn) => { submit = fn; }}
      notice={error() ? <Label wrap color={colors().red}>{error()}</Label> : undefined}>
      <ExpectationSettingsForm id="mock-create" creation fields={draft()} submit={() => submit?.()}
        change={(patch) => { error.set(""); draft.set({ ...draft(), ...patch }); }} />
    </ShareWindow>
  );
}
