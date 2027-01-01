import { signal } from "nsh";

export function createNotices(
  act: (fn: () => unknown) => void,
  disposed: () => boolean,
) {
  const notice = signal("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saveCountdown = signal(0);
  let undoSave: { id: string; run: () => Promise<void> } | undefined;
  function dismissNotice() {
    if (timer) clearTimeout(timer);
    undoSave = undefined;
    saveCountdown.set(0);
    notice.set("");
  }
  function undoLastSave() {
    const undo = undoSave;
    if (!undo) return;
    dismissNotice();
    act(undo.run);
  }
  function showSaveNotice(id: string, run: () => Promise<void>) {
    dismissNotice();
    notice.set("接口保存成功");
    undoSave = { id, run };
    const end = Date.now() + 5000;
    function tick() {
      const left = end - Date.now();
      if (left <= 0) return dismissNotice();
      saveCountdown.set(Math.min(1, left / 5000));
      timer = setTimeout(tick, Math.min(50, left));
    }
    tick();
  }
  function say(message: string) {
    if (disposed()) return;
    dismissNotice();
    notice.set(message);
    timer = setTimeout(() => notice.set(""), 3200);
  }

  function dispose() {
    if (timer) clearTimeout(timer);
  }
  function dismissForRequest(id: string) {
    if (undoSave?.id === id) dismissNotice();
  }
  return {
    notice,
    saveCountdown,
    undoLastSave,
    dismissNotice,
    showSaveNotice,
    say,
    dismissForRequest,
    dispose,
  };
}
