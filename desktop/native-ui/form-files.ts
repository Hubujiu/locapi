import { Picker, cleanup } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { prepareFormTypeChange } from "../../src/shared/form-field-types.js";
import { applySelectedFormFile } from "../../src/shared/form-file-selection.js";
import type { RecordData, Workspace } from "./workspace";

export function formFileControls(
  w: Workspace,
  draft?: { read: () => RecordData; write: (row: RecordData) => void },
  scoped?: { bodyType: string; read: (index: number) => RecordData; write: (index: number, row: RecordData) => void },
) {
  let mounted = true;
  cleanup(() => {
    mounted = false;
  });
  const latest = new WeakMap<RecordData, object>();

  function target(index: number) {
    if (scoped) {
      const field = scoped.read(index);
      if (!field) return;
      const ticket = {};
      latest.set(field, ticket);
      return {
        field, bodyType: scoped.bodyType,
        current: () => mounted && latest.get(field) === ticket && scoped.read(index) === field,
        apply: (row: RecordData) => scoped.write(index, row),
      };
    }
    const request = w.current();
    const isDraft = !!draft && index === (request?.form?.length || 0);
    const field = isDraft ? draft.read() : request?.form?.[index];
    if (!request || !field) return;
    const project = w.project()?.id,
      mode = w.mode(),
      activeParameter = mode === "设计" ? w.designParameter : w.parameter,
      parameter = activeParameter();
    const ticket = {};
    latest.set(field, ticket);
    const current = () =>
      mounted &&
      latest.get(field) === ticket &&
      w.pane() === "apis" &&
      w.project()?.id === project &&
      w.mode() === mode &&
      activeParameter() === parameter &&
      w.current()?.id === request.id &&
      w.current()?.bodyType === request.bodyType &&
      (isDraft
        ? index === (w.current()?.form?.length || 0) && draft.read() === field
        : w.current()?.form?.[index] === field);
    const apply = (row: RecordData) =>
      isDraft ? draft.write(row) : w.replacePair("form", index, row);
    return { field, bodyType: request.bodyType, current, apply };
  }
  async function change(
    index: number,
    type: string,
    configure?: (field: RecordData) => RecordData,
  ) {
    const t = target(index);
    if (!t) return;
    const update = prepareFormTypeChange(t.field, type, t.bodyType);
    if (!update) return;
    if (update.confirm) {
      const choice = await confirmDialog.show({
        tone: "warning",
        title: "更改字段类型",
        description: "切换类型将清除原字段值和文件。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "change", label: "更改", role: "destructive" },
        ],
      });
      if (choice.action !== "change") return;
    }
    if (t.current()) t.apply(configure ? configure(update.row) : update.row);
  }
  async function pick(index: number) {
    const t = target(index);
    if (!t || t.bodyType !== "form-data" || t.field.type !== "file") return;
    const [picked] = await Picker.pickFiles({
      multiple: false,
      maxSize: 6 * 1024 * 1024,
    });
    if (!picked || !t.current()) return;
    if (picked.status === "tooLarge") throw Error("文件不能超过 6 MiB");
    if (!picked.file) throw Error("未能读取文件");
    const next = { ...t.field };
    await applySelectedFormFile(picked.file, next, t.current, () =>
      t.apply(next),
    );
  }
  return { change, pick };
}
