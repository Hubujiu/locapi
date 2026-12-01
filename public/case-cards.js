// @browser-only
import { escapeHTML as esc } from "./html-escape.js";
import { createCaseTree } from "./case-folders.js";

export function caseCards(
  project,
  sourceRequestId,
  results = new Map(),
  busy = false,
  selected = new Set(),
  collapsedResults = new Set(),
) {
  const tree = createCaseTree(project);
  function group(node) {
    return (
      node.cases
        .map(
          (c) =>
            `<article class="interface-case-row${selected.has(c.id) ? " case-row-selected" : ""}"><div class="case-list-row-head"><input type="checkbox" data-select-case="${esc(c.id)}" aria-label="选择用例 ${esc(c.name)}" ${selected.has(c.id) ? "checked" : ""} ${busy ? "disabled" : ""}><span class="method ${esc(c.request.method)}">${esc(c.request.method)}</span><strong class="case-list-name">${esc(c.name)}</strong><div class="case-list-row-actions"><details class="case-row-address"><summary aria-label="${esc(c.name)} 的快照地址">地址</summary><code>${esc(c.request.url)}</code></details><button data-run-case="${esc(c.id)}" ${busy ? "disabled" : ""}>运行用例</button><button data-edit-case="${esc(c.id)}" ${busy ? "disabled" : ""}>编辑快照</button><button data-delete-case="${esc(c.id)}" class="danger" ${busy ? "disabled" : ""}>删除</button></div></div>${results.has(c.id) ? (collapsedResults.has(c.id) ? `<details class="case-result" data-case-result="${esc(c.id)}"><summary>${results.get(c.id)?.outcome === "passed" ? "通过" : results.get(c.id)?.outcome === "error" ? "调用错误" : results.get(c.id)?.outcome === "not-run" ? "本批次未运行" : "未通过"} · ${results.get(c.id)?.status != null ? "HTTP " + esc(results.get(c.id).status) : results.get(c.id)?.outcome === "not-run" ? "未发送" : "未取得HTTP响应"}${results.get(c.id)?.evidenceTruncated ? " · 摘要" : ""}</summary><pre data-case-result-body>${esc(JSON.stringify(results.get(c.id), null, 2))}</pre></details>` : `<pre data-case-result-body>${esc(JSON.stringify(results.get(c.id), null, 2))}</pre>`) : ""}</article>`,
        )
        .join("") +
      node.folders
        .map((child) => {
          const f = child.folder;
          return `<details class="model-folder" data-case-folder="${esc(f.id)}" open><summary><span>${esc(f.name)}</span><span class="model-folder-actions"><button data-edit-case-folder="${esc(f.id)}">编辑分组</button><button data-delete-case-folder="${esc(f.id)}" class="danger" ${child.folders.length || child.cases.length ? 'disabled title="只能删除空分组"' : ""}>删除空分组</button></span></summary><div class="model-folder-content">${group(child) || '<p class="muted">空用例分组</p>'}</div></details>`;
        })
        .join("")
    );
  }
  return (
    group(tree.root(sourceRequestId)) ||
    '<div class="notice">尚无用例。可分别验证成功、参数缺失和认证失败等场景。</div>'
  );
}
