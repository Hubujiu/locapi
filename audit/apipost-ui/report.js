const statusLabels = {
  refined: "二遍已复验",
  gap: "首遍有差异",
  paired: "首遍已核",
  different: "场景或结果有差异",
  single: "仅有单侧截图",
  planned: "待核",
};

const columnLabels = ["组件与触发步骤", "Apipost 实拍", "Local API 实拍", "功能、UX 与 UI 记录"];
const rows = [];
const pages = [];

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function addPhotos(cell, side, files, title, caption, labels) {
  for (const [position, file] of (files || []).entries()) {
    const link = element("a", "", "photo");
    link.href = "screenshots/" + side + "/" + file + ".jpg";
    link.target = "_blank";
    link.rel = "noopener";
    const image = element("img");
    image.src = link.href;
    image.loading = "lazy";
    const label = labels?.[file];
    const description = label ? caption + " · " + label : caption + (files.length > 1 ? " " + (position + 1) : "");
    image.alt = title + " · " + description;
    link.append(image, element("span", description));
    cell.append(link);
  }
}

function makeRow(item) {
  const refCount = item.apipost?.length || 0;
  const workCount = item.workbench?.length || 0;
  const refinedCount = item.refined?.length || 0;
  const bothSides = Boolean(refCount && (workCount || refinedCount));
  const paired = bothSides && !item.different;
  const rechecked = Boolean(item.recheck && refinedCount);
  let status = refCount || workCount || refinedCount ? "single" : "planned";
  if (bothSides && item.different) status = "different";
  if (paired && item.function && item.ux && item.ui) status = "paired";
  if (paired && item.gap) status = "gap";
  if (paired && rechecked) status = "refined";

  const line = element("tr");
  line.id = item.id;
  const step = element("th", item.title);
  step.scope = "row";
  step.append(element("p", item.action));
  const ref = element("td");
  ref.dataset.label = columnLabels[1];
  addPhotos(ref, "apipost", item.apipost, item.title, "Apipost", item.photoLabels);
  if (!refCount) ref.append(element("span", "待取证", "empty"));
  const local = element("td");
  local.dataset.label = columnLabels[2];
  addPhotos(local, "workbench", item.workbench, item.title, "首遍", item.photoLabels);
  addPhotos(local, "refined", item.refined, item.title, "二遍", item.photoLabels);
  if (!workCount && !refinedCount) local.append(element("span", "待取证", "empty"));
  const notes = element("td");
  notes.append(element("span", statusLabels[status], "status " + status));
  if (rechecked && status !== "refined") {
    notes.append(element("span", statusLabels.refined, "status refined"));
  }
  const list = element("ul");
  for (const [label, content] of [
    ["功能", item.function], ["UX", item.ux], ["UI", item.ui],
    ["二遍", item.recheck], ["待核", item.next],
  ]) {
    if (!content) continue;
    const note = element("li");
    note.append(element("strong", label), "　" + content);
    list.append(note);
  }
  if (list.childElementCount) notes.append(list);
  if (item.reference) {
    const reference = element("a", item.reference.label);
    reference.href = item.reference.url;
    reference.target = "_blank";
    reference.rel = "noopener";
    const source = element("p");
    source.append(reference);
    notes.append(source);
  }
  line.append(step, ref, local, notes);
  const followup = !bothSides || Boolean(item.next) || status === "gap" ||
    !(item.function && item.ux && item.ui);
  return { line, status, bothSides, paired, rechecked, followup, searchText: line.textContent.toLowerCase() };
}

for (const page of window.uiAuditChecklist) {
  const group = element("details");
  group.id = page.id;
  const summary = element("summary", page.title);
  const number = element("small");
  summary.append(number);
  const body = element("div", "", "page-body");
  body.append(element("p", page.route, "route"));
  const table = element("table");
  table.setAttribute("aria-label", page.title);
  const headerRow = element("tr");
  for (const [index, label] of columnLabels.entries()) {
    const cell = element("th", label);
    cell.scope = "col";
    cell.style.width = (index === 0 ? 21 : index === 3 ? 31 : 24) + "%";
    headerRow.append(cell);
  }
  const head = element("thead");
  head.append(headerRow);
  const content = element("tbody");
  const states = page.states.map(makeRow);
  content.append(...states.map(({ line }) => line));
  table.append(head, content);
  body.append(table);
  group.append(summary, body);
  document.getElementById("checklist").append(group);
  const jump = element("a", page.title);
  jump.href = "#" + page.id;
  jump.addEventListener("click", () => { group.open = true; });
  const count = element("small");
  jump.append(count);
  document.getElementById("pages").append(jump);
  pages.push({ group, jump, count, number, states, title: page.title, route: page.route });
  rows.push(...states);
}

const photoCount = new Set(
  Array.from(document.querySelectorAll(".photo[href]"), (photo) => photo.href),
).size;
document.getElementById("totals").textContent =
  pages.length + " 个页面 · " + rows.length + " 个核对项 · " +
  rows.filter((row) => row.bothSides).length + " 项有双侧实拍（" +
  rows.filter((row) => row.paired).length + " 项状态对齐）· " +
  rows.filter((row) => row.rechecked).length + " 项二遍已复验 · " +
  photoCount + " 张截图";
document.getElementById("followup-total").textContent =
  rows.filter((row) => row.followup).length + " 项仍有待核状态 · " +
  rows.filter((row) => row.status === "different").length + " 项场景或结果有差异 · " +
  rows.filter((row) => !row.bothSides).length + " 项待补双侧实拍";

const search = document.getElementById("search");
const filter = document.getElementById("status-filter");
function applyFilters() {
  const term = search.value.trim().toLowerCase();
  const wanted = filter.value;
  let visiblePages = 0;
  for (const { group, jump, count, number, states, title, route } of pages) {
    const pageText = (title + " " + route).toLowerCase();
    let visible = 0;
    let photographed = 0;
    for (const state of states) {
      const matchesText = !term || pageText.includes(term) || state.searchText.includes(term);
      const matchesStatus = wanted === "all" || state.status === wanted ||
        (wanted === "missing-photos" && !state.bothSides) ||
        (wanted === "unpaired" && !state.paired) ||
        (wanted === "refined" && state.rechecked) ||
        (wanted === "followup" && state.followup);
      state.line.hidden = !(matchesText && matchesStatus);
      if (state.line.hidden) continue;
      visible += 1;
      photographed += Number(state.bothSides);
    }
    group.hidden = jump.hidden = visible === 0;
    if (visible && (term || wanted !== "all")) group.open = true;
    visiblePages += Number(visible !== 0);
    number.textContent = visible + " 项 · " + photographed + " 项有双侧实拍";
    count.textContent = photographed + " / " + visible;
  }
  document.getElementById("no-matches").hidden = visiblePages > 0;
}

function showAnchor() {
  const anchor = document.getElementById(location.hash.slice(1));
  if (!anchor) return;
  const page = anchor.closest("details");
  if (page) page.open = true;
  anchor.scrollIntoView();
}

search.addEventListener("input", applyFilters);
filter.addEventListener("change", applyFilters);
window.addEventListener("hashchange", showAnchor);
applyFilters();
if (pages.length) pages[0].group.open = true;
if (location.hash) showAnchor();
