/* global acquireVsCodeApi */
"use strict";

const vscode = acquireVsCodeApi();
const list = document.getElementById("endpoint-list");
const results = document.querySelector(".results");
const search = document.getElementById("search");
const clearSearch = document.getElementById("clear-search");
const clearFilters = document.getElementById("clear-filters");
const filterOptions = document.getElementById("filter-options");
const filterValues = document.getElementById("filter-values");
const filterLabel = document.getElementById("filter-label");
const toggleFilterAll = document.getElementById("toggle-filter-all");
const resultCount = document.getElementById("result-count");
const empty = document.getElementById("empty");
const emptyMessage = document.getElementById("empty-message");
const emptyAction = document.getElementById("empty-action");
const rowTemplate = document.getElementById("endpoint-row");
const feedback = document.getElementById("feedback");
const modes = document.querySelectorAll("[data-mode]");

const facets = {
  modules: { label: "模块", field: "moduleName" },
  methods: { label: "HTTP 方法" },
  controllers: { label: "Controller", field: "controller" },
};
const facetKeys = Object.keys(facets);
const saved = vscode.getState();
const state = {
  query: saved?.query ?? "",
  mode: saved?.mode === "grouped" ? "grouped" : "flat",
  filters: { modules: [], methods: [], controllers: [], ...saved?.filters },
};

let endpoints = [];
let methods = [];
let scanStatus;
let openFacet;
let resultFrame;
const rowsById = new Map();
const expandedGroups = new Map();

for (const [key, facet] of Object.entries(facets)) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "filter-button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "filter-options");
  button.append(facet.label);
  const count = document.createElement("span");
  count.className = "filter-count";
  button.append(count);
  button.addEventListener("click", () => showFacet(openFacet === key ? undefined : key));
  clearFilters.before(button);
  facet.button = button;
  facet.count = count;
}

function compareAscii(left, right) {
  return left === right ? 0 : left < right ? -1 : 1;
}

function compareEndpoints(left, right) {
  return compareAscii(left.path, right.path)
    || compareAscii(left.method, right.method)
    || compareAscii(left.moduleName, right.moduleName)
    || compareAscii(left.controller, right.controller)
    || compareAscii(left.handler, right.handler)
    || compareAscii(left.id, right.id);
}

function hasFilters() {
  return Boolean(state.query.trim() || facetKeys.some((key) => restrictedValues(key).length));
}

function restrictedValues(key) {
  const selection = state.filters[key];
  return selection === "all" ? [] : selection;
}

function updateControls() {
  if (search.value !== state.query) {
    search.value = state.query;
  }
  clearSearch.hidden = !state.query;
  clearFilters.hidden = !hasFilters() && !facetKeys.some((key) => state.filters[key] === "all");
  for (const [key, { button, count, label }] of Object.entries(facets)) {
    const selected = restrictedValues(key).length;
    button.classList.toggle("is-filtered", selected > 0);
    button.setAttribute("aria-expanded", String(openFacet === key));
    button.setAttribute("aria-label", selected ? label + "，已选 " + selected + " 项" : label);
    count.hidden = selected === 0;
    count.textContent = String(selected);
  }
  if (openFacet) {
    toggleFilterAll.textContent = state.filters[openFacet] === "all" ? "取消全选" : "全选";
  }
  for (const button of modes) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
  }
}

function applyFilters() {
  vscode.setState(state);
  updateControls();
  results.scrollTop = 0;
  scheduleResults();
}

function resetFilters() {
  state.query = "";
  for (const key of facetKeys) {
    state.filters[key] = [];
  }
  showFacet(undefined);
  applyFilters();
  search.focus();
}

function showFacet(key) {
  openFacet = key;
  filterOptions.hidden = !key;
  updateControls();
  if (key) {
    renderOptions();
  }
}

function renderOptions() {
  const key = openFacet;
  const facet = facets[key];
  filterLabel.textContent = facet.label;
  filterOptions.setAttribute("aria-label", facet.label + "筛选选项");
  filterValues.classList.toggle("methods", key === "methods");

  const values = key === "methods" ? methods : endpoints.map((endpoint) => endpoint[facet.field]);
  const selection = state.filters[key];
  const options = [...new Set([...values, ...restrictedValues(key)])];
  if (key !== "methods") {
    options.sort(compareAscii);
  }
  filterValues.replaceChildren();
  toggleFilterAll.disabled = options.length === 0;
  if (options.length === 0) {
    const message = document.createElement("p");
    message.className = "filter-empty";
    message.textContent = "暂无可筛选的选项";
    filterValues.append(message);
  }
  for (const value of options) {
    const label = document.createElement("label");
    label.className = "filter-option";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = selection === "all" || selection.includes(value);
    label.append(input, value);
    filterValues.append(label);
  }
}

function scheduleResults() {
  if (resultFrame === undefined) {
    resultFrame = requestAnimationFrame(() => {
      resultFrame = undefined;
      renderResults();
    });
  }
}

function renderResults() {
  const query = state.query.trim().toLowerCase();
  const selectedMethods = restrictedValues("methods");
  const modules = restrictedValues("modules");
  const controllers = restrictedValues("controllers");
  const matching = endpoints.filter((endpoint) =>
    (!query || endpoint.searchText.includes(query))
    && (!selectedMethods.length || endpoint.httpMethods.some((method) => method === "*" || selectedMethods.includes(method)))
    && (!modules.length || modules.includes(endpoint.moduleName))
    && (!controllers.length || controllers.includes(endpoint.controller)),
  );
  const fragment = document.createDocumentFragment();
  if (state.mode === "grouped") {
    renderGroups(fragment, matching);
  } else {
    for (const endpoint of matching) {
      fragment.append(renderRow(endpoint));
    }
  }
  list.replaceChildren(fragment);

  const count = hasFilters() ? matching.length + " / " + endpoints.length : String(endpoints.length);
  const progress = scanStatus?.scanning ? " · 扫描中" : scanStatus?.failed ? " · 扫描失败" : "";
  resultCount.textContent = endpoints.length ? count + " 个端点" + progress : "";
  empty.hidden = matching.length > 0;
  if (!empty.hidden) {
    renderEmpty();
  }
}

function renderEmpty() {
  emptyAction.hidden = true;
  if (!scanStatus) {
    emptyMessage.textContent = "正在加载端点…";
  } else if (!scanStatus.hasWorkspace) {
    emptyMessage.textContent = "打开 Java Spring 项目即可查找端点。";
    emptyAction.dataset.action = "openFolder";
    emptyAction.textContent = "打开文件夹";
    emptyAction.hidden = false;
  } else if (scanStatus.scanning) {
    emptyMessage.textContent = "正在扫描 Spring 端点…";
  } else if (scanStatus.failed) {
    emptyMessage.textContent = "扫描失败，可以重新扫描。";
    emptyAction.dataset.action = "refresh";
    emptyAction.textContent = "重新扫描";
    emptyAction.hidden = false;
  } else if (endpoints.length) {
    emptyMessage.textContent = "没有匹配的端点";
  } else {
    emptyMessage.textContent = "当前工作区没有找到 Spring MVC 端点。";
  }
}

function renderRow(endpoint) {
  const cached = rowsById.get(endpoint.id);
  if (cached) {
    return cached;
  }
  const row = rowTemplate.content.firstElementChild.cloneNode(true);
  row.dataset.id = endpoint.id;
  const method = row.querySelector(".method");
  method.dataset.method = endpoint.httpMethods.length === 1 ? endpoint.httpMethods[0] : "";
  method.textContent = endpoint.method === "*" ? "ANY" : endpoint.httpMethods.length === 1
    ? endpoint.method
    : endpoint.httpMethods[0] + " +" + (endpoint.httpMethods.length - 1);
  const metadata = endpoint.moduleName + " · " + endpoint.controller + "#" + endpoint.handler;
  row.querySelector(".endpoint-path").textContent = endpoint.path;
  row.querySelector(".endpoint-meta").textContent = metadata;
  row.querySelector(".endpoint-open").title =
    [endpoint.method + " " + endpoint.path, metadata, endpoint.source].join("\n");
  rowsById.set(endpoint.id, row);
  return row;
}

function groupBy(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const key = row[field];
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(row);
  }
  return [...groups.entries()].sort(([left], [right]) => compareAscii(left, right));
}

function renderGroups(fragment, rows) {
  const modules = groupBy(rows, "moduleName");
  for (const [moduleName, moduleRows] of modules) {
    let target = fragment;
    if (modules.length > 1) {
      target = createGroup("module", moduleName, moduleRows.length, moduleName, rows.length <= 120);
      fragment.append(target);
    }
    for (const [controller, controllerRows] of groupBy(moduleRows, "controller")) {
      const group = createGroup(
        "controller",
        controller,
        controllerRows.length,
        JSON.stringify([moduleName, controller]),
        rows.length <= 80,
      );
      for (const endpoint of controllerRows) {
        group.append(renderRow(endpoint));
      }
      target.append(group);
    }
  }
}

function createGroup(kind, name, length, key, defaultOpen) {
  const group = document.createElement("details");
  group.className = "endpoint-group " + kind + "-group";
  const groupKey = kind + ":" + key;
  group.open = expandedGroups.get(groupKey) ?? defaultOpen;
  const summary = document.createElement("summary");
  summary.title = name;
  const label = document.createElement("span");
  label.className = "group-name";
  label.textContent = name;
  const count = document.createElement("span");
  count.className = "group-count";
  count.textContent = String(length);
  summary.append(label, count);
  summary.addEventListener("click", () => expandedGroups.set(groupKey, !group.open));
  group.append(summary);
  return group;
}

function visibleResults() {
  return [...list.querySelectorAll(".endpoint-open")]
    .filter((button) => !button.closest("details:not([open])"));
}

search.addEventListener("input", () => {
  state.query = search.value;
  applyFilters();
});
search.addEventListener("keydown", (event) => {
  if (event.isComposing || !["ArrowDown", "Enter"].includes(event.key)) {
    return;
  }
  const [first] = visibleResults();
  if (first) {
    event.preventDefault();
    if (event.key === "Enter") {
      first.click();
    } else {
      first.focus();
    }
  }
});
clearSearch.addEventListener("click", () => {
  state.query = "";
  applyFilters();
  search.focus();
});
clearFilters.addEventListener("click", resetFilters);
toggleFilterAll.addEventListener("click", () => {
  state.filters[openFacet] = state.filters[openFacet] === "all" ? [] : "all";
  applyFilters();
  renderOptions();
});
filterValues.addEventListener("change", (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement) {
    const checkboxes = [...filterValues.querySelectorAll('input[type="checkbox"]')];
    const selected = checkboxes.filter((checkbox) => checkbox.checked).map((checkbox) => checkbox.value);
    state.filters[openFacet] = selected.length === checkboxes.length ? "all" : selected;
    applyFilters();
  }
});
for (const button of modes) {
  button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    applyFilters();
  });
}
document.addEventListener("keydown", (event) => {
  if (openFacet && event.key === "Escape" && !event.isComposing) {
    event.preventDefault();
    const { button } = facets[openFacet];
    showFacet(undefined);
    button.focus();
  }
});
list.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) {
    const row = button.closest(".endpoint-row");
    vscode.postMessage({ type: button.dataset.action, id: row.dataset.id });
  }
});
list.addEventListener("keydown", (event) => {
  if (event.isComposing || !event.target.matches(".endpoint-open")) {
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (!["ArrowUp", "ArrowDown"].includes(event.key)) {
    return;
  }
  const buttons = visibleResults();
  const index = buttons.indexOf(event.target);
  const next = event.key === "ArrowUp" ? buttons[index - 1] ?? search : buttons[index + 1];
  if (next) {
    event.preventDefault();
    next.focus();
  }
});
emptyAction.addEventListener("click", () => vscode.postMessage({ type: emptyAction.dataset.action }));

window.addEventListener("message", ({ data: message }) => {
  switch (message.type) {
    case "endpoints":
      endpoints = message.rows.sort(compareEndpoints);
      methods = message.methods;
      rowsById.clear();
      if (openFacet) {
        renderOptions();
      }
      scheduleResults();
      break;
    case "status":
      scanStatus = message;
      scheduleResults();
      break;
    case "focus":
      if (message.target === "clear") {
        resetFilters();
      } else if (message.target === "search") {
        search.focus();
        search.select();
      } else if (message.target === "filters") {
        facets.modules.button.focus();
      } else if (Object.hasOwn(facets, message.target)) {
        showFacet(message.target);
        facets[message.target].button.focus();
      }
      vscode.postMessage({ type: "focused", target: message.target });
      break;
    case "copied": {
      const row = rowsById.get(message.id);
      if (row) {
        const copy = row.querySelector(".copy-path");
        copy.classList.add("copied");
        feedback.textContent = "已复制端点路径";
        setTimeout(() => {
          copy.classList.remove("copied");
          feedback.textContent = "";
        }, 1200);
      }
      break;
    }
  }
});

updateControls();
vscode.postMessage({ type: "ready" });
