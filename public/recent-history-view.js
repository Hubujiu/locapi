import {
  groupRecentHistory,
  matchesRecentHistoryName,
} from "./recent-history-model.js";
export { groupRecentHistory, matchesRecentHistoryName };
import { uiHTML, uiText } from "./workbench-language.js";
import { icon } from "./icons.js";
import { validateSavedVersionSummary } from "./recent-saved-versions.js";

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

function renderRow({ record, time }) {
  const method =
    typeof record.request?.method === "string" ? record.request.method : "";
  const status = record.response?.status;
  const hasStatus = Number.isInteger(status) && status >= 100 && status <= 599;
  return `<li class="recent-history-row" data-recent-history-row><div class="recent-history-item"><button type="button" class="recent-history-open" aria-haspopup="dialog" data-history="${esc(record.id)}" ${record.id ? "" : "disabled"}><span class="recent-history-icon" aria-hidden="true">${icon("▤")}</span><span class="method ${/^[A-Z]+$/.test(method) ? method : ""}">${esc(method || "—")}</span><strong data-recent-history-name>${esc(record.name || "未命名请求")}</strong></button></div><div class="recent-history-meta">${time ? `<time datetime="${esc(time.iso)}">${esc(time.label)}</time>` : uiHTML('<span class="muted">未记录时间</span>')}<span class="${hasStatus && status < 400 ? "success" : "failed"}">${hasStatus ? status : "ERROR"}</span></div></li>`;
}

const timeline = (groups, row) =>
  groups
    .map(
      (group) =>
        `<details class="recent-history-day" open><summary>${esc(uiText(group.label))}</summary><ol>${group.rows.map(row).join("")}</ol></details>`,
    )
    .join("");

function savedRow({ record, time }, selectable) {
  const id = esc(record.requestId);
  const name = esc(record.name || uiText("未命名接口"));
  const action = (key, label, glyph, disabled = false) =>
    uiHTML`<button type="button" class="ghost" data-recent-saved-action="${key}" data-request-id="${id}" aria-label="${esc(uiText(label))} ${name}" title="${esc(uiText(label))}"${disabled ? " disabled" : ""}>${icon(glyph)}</button>`;
  return uiHTML`<li class="recent-history-row recent-saved-row" data-recent-history-row>
    <div class="recent-history-item">
      ${selectable ? uiHTML`<input type="checkbox" class="recent-saved-checkbox" data-recent-saved-select="${id}" aria-label="选择 ${name}">` : ""}
      <button type="button" class="recent-history-open" aria-haspopup="dialog" data-recent-saved-preview="${id}">
        <span class="recent-history-icon" aria-hidden="true">${icon("protocol-http")}</span>
        <span class="recent-saved-kind">接口</span><strong data-recent-history-name>${name}</strong>
      </button>
    </div>
    <div class="recent-history-meta recent-saved-meta">
      <span class="recent-saved-avatar" aria-hidden="true">${icon("user-circle")}</span>
      <span>local ${uiText("最后更新于")} <time datetime="${esc(time.iso)}">${esc(time.label)}</time></span>
    </div>
    <div class="recent-saved-actions">
      ${action("debug", "调试", "curl-code")}
      ${action("share", "分享", "share")}
      ${action("trash", "删除", "♲", !selectable)}
    </div>
  </li>`;
}

const emptyHistory = (hidden = false) =>
  uiHTML`<div class="recent-history-empty muted"${hidden ? " hidden" : ""}><span aria-hidden="true">${icon("body-empty")}</span><p>暂无数据</p></div>`;

export function recentHistoryPage(
  history = [],
  { protocol = "", now = new Date() } = {},
) {
  return uiHTML`<div class="page recent-workspace"><section class="recent-http-history" aria-label="最近">
    <div class="recent-history-toolbar">
      <div class="recent-history-tabs" role="tablist" aria-label="最近活动">
        <span class="recent-history-indicator" aria-hidden="true"></span>
        <button id="recent-saved-tab" type="button" role="tab" aria-controls="recent-saved-panel" aria-selected="true">最近保存</button>
        <button id="recent-sent-tab" type="button" role="tab" aria-controls="recent-sent-panel" aria-selected="false" tabindex="-1">历史发送记录</button>
      </div>
      <span class="recent-history-count" id="recent-history-count" role="status" hidden></span>
      <label class="recent-history-search"><span class="search-field-icon" aria-hidden="true">${icon("search")}</span><input id="recent-history-query" type="search" aria-label="按已保存接口名称筛选" placeholder="请输入名称" maxlength="200" autocomplete="off"></label>
    </div>
    <div id="recent-saved-panel" class="recent-history-panel" role="tabpanel" aria-labelledby="recent-saved-tab">
      <div id="recent-saved-info"><p id="recent-saved-status" class="muted" role="status" hidden></p><button id="recent-saved-reload" type="button" hidden>重新读取已保存版本</button></div>
      <div id="recent-saved-selection" class="recent-saved-selection" hidden><span role="status" id="recent-saved-selection-count"></span><button type="button" id="recent-saved-trash">批量删除</button><button type="button" id="recent-saved-selection-cancel">取消</button></div>
      <div id="recent-saved-list" class="recent-history-timeline"></div>
    </div>
    <div id="recent-sent-panel" class="recent-history-panel" role="tabpanel" aria-labelledby="recent-sent-tab" hidden>
      <div class="recent-history-timeline">${timeline(groupRecentHistory(history, now), renderRow)}${emptyHistory(Boolean(history.length || protocol))}</div>
      ${protocol ? uiHTML`<details class="recent-protocol-history"><summary>已保存协议记录</summary>${protocol}</details>` : ""}
    </div>
  </section></div>`;
}

export function bindRecentHistoryFilter(
  root,
  {
    projectId,
    active,
    loadSaved,
    canSelectSaved,
    confirmMoveSaved,
    previewSaved,
    debugSaved,
    shareSaved,
  } = {},
) {
  const search = root?.querySelector("#recent-history-query");
  if (!search) return;
  const sent = root.querySelector("#recent-sent-panel");
  const saved = root.querySelector("#recent-saved-panel");
  const summary = root.querySelector("#recent-saved-status");
  const list = root.querySelector("#recent-saved-list");
  const protocol = sent.querySelector(".recent-protocol-history");
  const batch = root.querySelector("#recent-saved-selection");
  const move = root.querySelector("#recent-saved-trash");
  const cancel = root.querySelector("#recent-saved-selection-cancel");
  const selectionCount = root.querySelector("#recent-saved-selection-count");
  const checks = () => [...list.querySelectorAll("[data-recent-saved-select]")];
  const selectedChecks = () =>
    checks().filter(
      (input) =>
        input.checked &&
        !input.disabled &&
        !input.closest("[data-recent-history-row]").hidden &&
        !input.closest(".recent-history-day").hidden &&
        input.closest(".recent-history-day").open,
    );
  let receipt,
    selectionVersion = 0,
    moved = false,
    activeRow,
    watchOutside;
  function clearActiveRow() {
    activeRow?.classList.remove("recent-saved-active");
    activeRow = undefined;
    watchOutside?.abort();
    watchOutside = undefined;
  }
  function activateRow(item) {
    if (activeRow === item) return;
    clearActiveRow();
    activeRow = item;
    item.classList.add("recent-saved-active");
    watchOutside = new AbortController();
    item.ownerDocument.addEventListener(
      "click",
      (event) => {
        if (
          !root.isConnected ||
          (!item.contains(event.target) &&
            !event.target.closest("#recent-preview .recent-preview-card"))
        )
          clearActiveRow();
      },
      { capture: true, signal: watchOutside.signal },
    );
  }
  const selectedIds = () =>
    selectedChecks().map((input) => input.dataset.recentSavedSelect);
  const updateSelection = () => {
    selectionVersion++;
    const chosen = new Set(selectedChecks());
    for (const input of checks()) {
      if (!chosen.has(input)) input.checked = false;
      input
        .closest("[data-recent-history-row]")
        .classList.toggle("recent-saved-selected", chosen.has(input));
    }
    batch.hidden = !chosen.size;
    selectionCount.textContent = `已选择 ${chosen.size} 项`;
    saved.classList.toggle("recent-saved-selecting", Boolean(chosen.size));
  };
  const clearSelection = () => {
    for (const input of checks()) input.checked = false;
    updateSelection();
  };
  cancel.addEventListener("click", () => {
    const first = selectedChecks()[0];
    clearSelection();
    first?.focus({ preventScroll: true });
  });
  list.addEventListener("click", (event) => {
    const item = event.target.closest(".recent-saved-row");
    if (
      !item ||
      event.target.closest("[data-recent-saved-select]") ||
      !ready ||
      !active() ||
      selected !== 1
    )
      return;
    const opener =
      event.target.closest("[data-recent-saved-action]") ||
      item.querySelector("[data-recent-saved-preview]");
    if (opener.disabled) return;
    const { recentSavedPreview, recentSavedAction, requestId } = opener.dataset;
    const row = receipt.rows.find(
      (entry) => entry.requestId === (recentSavedPreview || requestId),
    );
    if (!row) return;
    if (recentSavedPreview) {
      activateRow(item);
      previewSaved(opener, row, receipt);
    } else if (recentSavedAction === "debug") debugSaved?.(row);
    else if (recentSavedAction === "share") shareSaved?.(opener, row);
    else if (recentSavedAction === "trash") moveRows(opener, [row.requestId]);
  });
  list.addEventListener("change", (event) => {
    if (!event.target.matches("[data-recent-saved-select]")) return;
    if (!canSelectSaved?.(receipt)) event.target.checked = false;
    updateSelection();
  });
  list.addEventListener(
    "toggle",
    () => {
      if (
        selectedChecks().length !==
        checks().filter((input) => input.checked).length
      )
        updateSelection();
    },
    true,
  );
  function moveRows(opener, ids) {
    const previous = receipt;
    const version = selectionVersion;
    const current = () => {
      if (
        !root.isConnected ||
        !active() ||
        !ready ||
        selected !== 1 ||
        receipt !== previous ||
        selectionVersion !== version ||
        !canSelectSaved?.(previous)
      )
        return false;
      if (opener !== move)
        return (
          opener.isConnected &&
          !opener.closest("[hidden]") &&
          opener.closest(".recent-history-day").open
        );
      const latestIds = selectedIds();
      return (
        ids.length === latestIds.length &&
        ids.every((id, index) => id === latestIds[index])
      );
    };
    if (!ids.length || !current()) return;
    confirmMoveSaved({
      ids,
      receipt: previous,
      current,
      opener,
      applied: () => {
        moved = true;
        clearSelection();
        list.querySelectorAll("[data-recent-saved-select]").forEach((input) => {
          input.disabled = true;
        });
        list
          .querySelectorAll('[data-recent-saved-action="trash"]')
          .forEach((button) => {
            button.disabled = true;
          });
        summary.hidden = false;
        summary.textContent =
          "所选接口已在项目草稿中移到回收站；点击「保存项目」才会写入。";
      },
    });
  }
  move.addEventListener("click", () => moveRows(move, selectedIds()));
  const reload = root.querySelector("#recent-saved-reload");
  const counter = root.querySelector("#recent-history-count");
  const tabs = [
    root.querySelector("#recent-sent-tab"),
    root.querySelector("#recent-saved-tab"),
  ];
  const indicator = root.querySelector(".recent-history-indicator");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const drafts = ["", ""];
  const priorDisclosure = new WeakMap();
  let selected = 1,
    generation = 0,
    ready = false;
  const filter = () => {
    if (selected && !ready) return;
    const panel = selected ? saved : sent;
    const filtering = Boolean(search.value.trim());
    let count = 0,
      total = 0;
    for (const group of panel.querySelectorAll(".recent-history-day")) {
      let matched = false;
      for (const row of group.querySelectorAll("[data-recent-history-row]")) {
        total++;
        row.hidden = !matchesRecentHistoryName(
          row.querySelector("[data-recent-history-name]").textContent,
          search.value,
        );
        if (!row.hidden) {
          matched = true;
          count++;
        }
      }
      group.hidden = !matched;
      if (filtering) {
        if (!priorDisclosure.has(group)) priorDisclosure.set(group, group.open);
        if (matched) group.open = true;
      } else if (priorDisclosure.has(group)) {
        group.open = priorDisclosure.get(group);
        priorDisclosure.delete(group);
      }
    }
    counter.textContent = uiText("匹配 {count} / {total} 条记录", {
      count,
      total,
    });
    const empty = panel.querySelector(".recent-history-empty");
    if (!selected && protocol) protocol.hidden = filtering;
    empty.hidden = count !== 0 || (!selected && protocol && !filtering);
    empty.querySelector("p").textContent = uiText(
      filtering
        ? selected
          ? "暂无符合名称的已保存版本"
          : "暂无符合名称的发送记录"
        : "暂无数据",
    );
  };
  const refresh = async () => {
    const ticket = ++generation;
    const current = () =>
      root.isConnected && active() && selected === 1 && generation === ticket;
    ready = false;
    clearSelection();
    clearActiveRow();
    receipt = undefined;
    list.replaceChildren();
    summary.hidden = false;
    summary.textContent = uiText("正在读取已保存版本…");
    counter.hidden = true;
    reload.hidden = true;
    try {
      const response = await loadSaved(projectId);
      if (!current()) return;
      const data = (receipt = validateSavedVersionSummary(response, projectId));
      const selectable = Boolean(canSelectSaved?.(data));
      const rows = data.rows.map((row) => ({
        ...row,
        createdAt: row.currentCreatedAt,
      }));
      list.innerHTML =
        timeline(groupRecentHistory(rows), (row) => savedRow(row, selectable)) +
        emptyHistory(true);
      summary.hidden = !moved;
      summary.textContent = moved
        ? "所选接口已在项目草稿中移到回收站；点击「保存项目」才会写入。"
        : "";
      counter.hidden = false;
      ready = true;
      filter();
    } catch {
      if (current()) {
        summary.textContent = uiText("未能读取当前项目的已保存版本。");
        reload.hidden = false;
      }
    }
  };
  const select = (index, focus = false) => {
    if (selected !== index) {
      // Start a reversal at the position currently on screen.
      const from = reducedMotion.matches
        ? null
        : indicator.getBoundingClientRect();
      indicator.getAnimations().forEach((animation) => animation.cancel());
      if (selected) {
        clearSelection();
        clearActiveRow();
      }
      drafts[selected] = search.value;
      selected = index;
      generation++;
      search.value = drafts[index];
      search.setAttribute(
        "aria-label",
        uiText(index ? "按已保存接口名称筛选" : "按发送记录名称筛选"),
      );
      for (const [position, tab] of tabs.entries()) {
        tab.tabIndex = position === index ? 0 : -1;
        tab.setAttribute("aria-selected", String(position === index));
      }
      if (from) {
        const target = indicator.getBoundingClientRect();
        indicator.animate(
          [
            {
              transform: `translateX(${from.left - target.left}px) scaleX(${from.width / target.width})`,
            },
            { transform: "none" },
          ],
          {
            duration: 460,
            easing: getComputedStyle(indicator)
              .getPropertyValue("--navigation-spring")
              .trim(),
          },
        );
      }
      sent.hidden = index === 1;
      saved.hidden = index === 0;
      if (index) void refresh();
      else {
        counter.hidden = false;
        filter();
      }
    }
    if (focus) tabs[index].focus();
  };
  search.addEventListener("input", () => {
    if (selected) {
      clearSelection();
      clearActiveRow();
    }
    filter();
  });
  reload.addEventListener("click", () => {
    tabs[1].focus({ preventScroll: true });
    void refresh();
  });
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => select(index));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      select(
        event.key === "Home" ? 1 : event.key === "End" ? 0 : 1 - index,
        true,
      );
    });
  }
  void refresh();
}
