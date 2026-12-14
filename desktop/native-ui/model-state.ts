import { signal } from "nsh";
import { confirmDialog } from "./ConfirmDialog";
import { assertModelSchema, saveModel } from "../../src/shared/model-edit.js";
import {
  copyProjectData,
  sameProjectData,
} from "../../src/shared/project-data-copy.js";
import { componentSchemaReference } from "../../src/shared/schema-edit-model.js";
import type { Workspace, RecordData } from "./workspace";

type Draft = {
  key: string;
  owner: string;
  base: RecordData | null;
  name: string;
  alias: string;
  folderId: string;
  schema: any;
  pending: { id: string; name: string }[];
  changed: boolean;
};

function modelIndex(list: RecordData[], base: RecordData) {
  return list.findIndex((value) =>
    base.id ? value.id === base.id : !value.id && value.name === base.name,
  );
}

function usesModel(value: unknown, reference: string): boolean {
  const queue: unknown[] = [value];
  const seen = new Set<object>();
  while (queue.length) {
    const item = queue.pop();
    if (!item || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item);
    const ref = (item as RecordData).$ref;
    if (
      typeof ref === "string" &&
      (ref === reference || ref.startsWith(reference + "/"))
    )
      return true;
    for (const child of Object.values(item)) queue.push(child);
  }
  return false;
}

export function createModelState() {
  const tabs = signal<Draft[]>([]);
  const active = signal("");
  const draft = () => tabs().find((item) => item.key === active()) ?? null;
  const hasChanges = () => tabs().some((item) => item.changed);

  function change(patch: Partial<Draft>) {
    const current = draft();
    if (current)
      tabs.set(
        tabs().map((tab) =>
          tab === current ? { ...tab, ...patch, changed: true } : tab,
        ),
      );
  }

  function applyTabs(w: Workspace, entries: Draft[]) {
    if (!entries.length) return;
    const project = w.project();
    if (!project || entries.some((item) => item.owner !== project.id))
      throw Error("模型草稿所属项目已变化");
    const next = { ...project };
    const saved = new Map<string, RecordData>();
    for (const item of entries) {
      if (item.pending.length) throw Error("请先确认或取消正在添加的字段");
      const list: RecordData[] = next.dictionary || [];
      const index = item.base ? modelIndex(list, item.base) : -1;
      if (item.base && (index < 0 || !sameProjectData(list[index], item.base)))
        throw Error("数据模型已有修改，请重新打开编辑器");
      assertModelSchema(item.schema);
      const model: RecordData = saveModel(next, index < 0 ? undefined : index, item, item.key);
      const now = new Date().toISOString();
      if (index < 0) model.createdAt = now;
      model.updatedAt = now;
      model.updatedBy = "local";
      saved.set(item.key, model);
    }
    w.updateProject({
      dictionary: next.dictionary,
      ...(next.openapiComponents !== project.openapiComponents
        ? { openapiComponents: next.openapiComponents }
        : {}),
    });
    tabs.set(
      tabs().map((item) => {
        const model = saved.get(item.key);
        return model
          ? {
              ...item,
              base: model,
              name: model.name,
              alias: model.alias || "",
              changed: false,
            }
          : item;
      }),
    );
    w.say("模型已更新");
  }
  function apply(w: Workspace) {
    const current = draft();
    if (!current) throw Error("没有打开的模型");
    applyTabs(w, [current]);
  }
  function applyAll(w: Workspace) {
    applyTabs(
      w,
      tabs().filter((item) => item.changed),
    );
  }

  function removeTabs(keys: Set<string>) {
    const old = tabs();
    const current = active();
    const index = old.findIndex((item) => item.key === current);
    const remaining = old.filter((item) => !keys.has(item.key));
    tabs.set(remaining);
    if (keys.has(current)) {
      const next =
        old.slice(index + 1).find((item) => !keys.has(item.key)) ??
        old
          .slice(0, index)
          .reverse()
          .find((item) => !keys.has(item.key));
      active.set(next?.key ?? "");
    }
  }

  async function close(w: Workspace, keys: string[]) {
    const selected = new Set(keys);
    const project = w.project()?.id;
    const closing = tabs().filter((item) => selected.has(item.key));
    if (closing.some((item) => item.changed)) {
      const result = await confirmDialog.show({
        tone: "warning",
        title: "关闭模型标签",
        description: "选中的标签含有未应用的模型修改。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "discard", label: "放弃修改", tone: "secondary" },
          { id: "apply", label: "应用并关闭", tone: "primary" },
        ],
      });
      if (
        !["discard", "apply"].includes(result.action || "") ||
        w.project()?.id !== project ||
        closing.some((item) => !tabs().includes(item))
      )
        return false;
      if (result.action === "apply")
        applyTabs(
          w,
          closing.filter((item) => item.changed),
        );
    }
    removeTabs(selected);
    return true;
  }

  function refreshSaved(project: RecordData) {
    const list: RecordData[] = project.dictionary || [];
    const removed = new Set<string>();
    const next = tabs().map((item) => {
      if (item.owner !== project.id || !item.base || item.changed) return item;
      const model = list[modelIndex(list, item.base)];
      if (!model) {
        removed.add(item.key);
        return item;
      }
      if (sameProjectData(model, item.base)) return item;
      return {
        ...item,
        base: model,
        name: model.name,
        alias: model.alias || "",
        folderId: model.folderId || "",
        schema: copyProjectData(model.schema ?? { type: "object", properties: {} }),
      };
    });
    if (next.some((item, index) => item !== tabs()[index])) tabs.set(next);
    if (removed.size) removeTabs(removed);
  }

  function reset() {
    tabs.set([]);
    active.set("");
  }

  async function begin(
    w: Workspace,
    model: RecordData | null = null,
    folderId = "",
  ) {
    const owner = w.project()?.id;
    if (!owner) return false;
    const existing =
      model &&
      tabs().find(
        (item) =>
          item.owner === owner &&
          item.base &&
          (model.id
            ? item.base.id === model.id
            : !item.base.id && item.base.name === model.name),
      );
    if (existing) {
      active.set(existing.key);
      return true;
    }
    const key = model?.id || crypto.randomUUID();
    tabs.set([
      ...tabs(),
      {
        key,
        owner,
        base: model,
        name: model?.name || "",
        alias: typeof model?.alias === "string" ? model.alias : "",
        folderId: model?.folderId || folderId,
        schema: copyProjectData(
          model?.schema ?? { type: "object", properties: {} },
        ),
        pending: [],
        changed: false,
      },
    ]);
    active.set(key);
    return true;
  }

  async function removeModel(w: Workspace, model: RecordData) {
    const projectId = w.project()?.id;
    const result = await confirmDialog.show({
      title: "删除数据模型",
      description: "删除「" + model.name + "」？",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    const project = w.project();
    if (result.action !== "delete" || !project || project.id !== projectId)
      return false;
    const list: RecordData[] = project.dictionary || [];
    const index = modelIndex(list, model);
    if (index < 0 || !sameProjectData(list[index], model))
      throw Error("数据模型已有修改，请重新打开编辑器");
    const dictionary = list.filter((_, at) => at !== index);
    const { dictionary: _dictionary, openapiComponents, ...other } = project;
    const schemas = { ...openapiComponents?.schemas };
    const linked = !!model.id && Object.hasOwn(schemas, model.id);
    if (linked) delete schemas[model.id];
    const remainingComponents = linked
      ? { ...openapiComponents, schemas }
      : openapiComponents;
    const keys = new Set(
      tabs()
        .filter((item) => item.base && modelIndex([item.base], model) === 0)
        .map((item) => item.key),
    );
    if (
      model.id &&
      usesModel(
        {
          ...other,
          dictionary,
          openapiComponents: remainingComponents,
          drafts: tabs()
            .filter((item) => !keys.has(item.key))
            .map((item) => item.schema),
        },
        componentSchemaReference(model.id),
      )
    )
      throw Error("该模型仍被引用，请先移除相关引用");
    w.updateProject({
      dictionary,
      ...(linked ? { openapiComponents: remainingComponents } : {}),
    });
    removeTabs(keys);
    w.say("模型已删除");
    return true;
  }

  return {
    active,
    tabs,
    draft,
    change,
    hasChanges,
    apply,
    applyAll,
    close,
    reset,
    refreshSaved,
    begin,
    removeModel,
  };
}
export type NativeModelState = ReturnType<typeof createModelState>;
