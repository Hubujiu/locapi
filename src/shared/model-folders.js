import {
  validateModelFolders,
  orderedModelItems,
} from "./model-folder-model.js";
export {
  validateModelFolders,
  orderedModelItems,
  modelFolderPath,
} from "./model-folder-model.js";
import { uiHTML } from "./workbench-language.js";
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function modelCards(project) {
  const folders = validateModelFolders(project);
  const models = (project.dictionary || []).map((model, index) => ({
    model,
    index,
  }));
  function group(parentId) {
    const cards = orderedModelItems(
      models.filter(({ model }) => (model.folderId || "") === parentId),
      ({ model }) => model.sort,
    )
      .map(
        ({ model, index }) =>
          uiHTML`<div class="card"><div class="row"><strong class="grow">${esc(model.name)}</strong><button data-edit-dictionary="${index}">编辑</button><button data-use-dictionary="${index}">应用到当前接口</button></div><pre>${esc(JSON.stringify(model.schema, null, 2))}</pre></div>`,
      )
      .join("");
    const children = orderedModelItems(
      folders.filter((folder) => (folder.parentId || "") === parentId),
      (folder) => folder.sort,
    )
      .map(
        (folder) =>
          uiHTML`<details class="model-folder" data-model-folder="${esc(folder.id)}" open><summary><span>${esc(folder.name)}</span><span class="model-folder-actions"><button data-edit-model-folder="${esc(folder.id)}">编辑目录</button><button data-delete-model-folder="${esc(folder.id)}" class="danger" ${folders.some((f) => f.parentId === folder.id) || models.some(({ model }) => model.folderId === folder.id) ? 'disabled title="只能删除空目录"' : ""}>删除空目录</button></span></summary>${folder.description ? `<p class="muted">${esc(folder.description)}</p>` : ""}<div class="model-folder-content">${group(folder.id) || uiHTML('<p class="muted">空模型目录</p>')}</div></details>`,
      )
      .join("");
    return cards + children;
  }
  return group("") || uiHTML('<div class="empty"><p>暂无数据模型</p></div>');
}
