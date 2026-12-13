interface TableColumn {
  header: HTMLTableCellElement;
  label: string;
}
interface PlainTableConfig {
  columns: number[];
  numeric: number[];
  initial: Sort<number>;
  search?: string;
}
interface PlainTable {
  sort: Sort<number>;
  config: PlainTableConfig;
  records: HTMLTableRowElement[];
  search?: HTMLInputElement;
  empty?: HTMLTableRowElement;
}
type TableSortControl = TableColumn & { button: HTMLButtonElement };
interface MobileTable {
  body: HTMLTableSectionElement;
  columns: TableColumn[];
  plain?: PlainTable;
  sort?: { select: HTMLSelectElement; sorts: TableSortControl[] };
}
const mobileTableStates = new Map<string, MobileTable>();
const mobileTableSortSelector =
  "button[data-sort], button[data-model-sort], button[data-bench-sort], button[data-table-sort]";
const plainGuideTables: Record<string, PlainTableConfig> = {
  overviewBody: {
    columns: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    numeric: [2, 3, 4, 5, 6, 7, 8, 9],
    initial: [0, 1],
    search: "Search models, plans or effort",
  },
  creditBody: {
    columns: [0, 1, 2, 3],
    numeric: [1, 2],
    initial: [0, 1],
    search: "Search credit terms",
  },
  repositoryBody: {
    columns: [0, 1, 2, 3, 4],
    numeric: [3, 4],
    initial: [3, -1],
    search: "Search models, efforts or agents",
  },
  benchBody: {
    columns: [0, 1, 2],
    numeric: [2],
    initial: [2, -1],
    search: "Search models or harnesses",
  },
  planBody: { columns: [0, 1, 2, 3], numeric: [1, 2], initial: [0, 1] },
};

function setupMobileTables() {
  for (const body of document.querySelectorAll<HTMLTableSectionElement>(
    "tbody[id]",
  )) {
    if (
      body.id === "mixBody" ||
      body.id === "budgetExplorerRows" ||
      mobileTableStates.has(body.id)
    )
      continue;
    const table = body.closest("table");
    const head = table?.tHead;
    const headerRow = head?.rows[0];
    if (!table || !head || !headerRow) continue;

    const wrapper = table.closest(".tablebox");
    wrapper?.classList.add("mobile-data-wrap");
    const placement = wrapper || table;
    const tableLabel = wrapper?.getAttribute("aria-label");
    if (
      tableLabel &&
      !table.caption &&
      !table.hasAttribute("aria-labelledby") &&
      !table.hasAttribute("aria-label")
    ) {
      table.setAttribute("aria-label", tableLabel);
    }

    table.classList.add("data-table");
    table.setAttribute("role", "table");
    head.setAttribute("role", "rowgroup");
    headerRow.setAttribute("role", "row");
    body.setAttribute("role", "rowgroup");

    const columns = Array.from(headerRow.cells, (header, index) => {
      header.setAttribute("role", "columnheader");
      if (!header.id) header.id = `${body.id}-column-${index + 1}`;
      return { header, label: header.textContent.replace(/↕/g, "").trim() };
    });

    const state: MobileTable = { body, columns };
    mobileTableStates.set(body.id, state);
    if (plainGuideTables[body.id])
      setupPlainGuideTable(state, placement, plainGuideTables[body.id]);

    const sorts = columns.flatMap(({ header, label }) => {
      const button = header.querySelector<HTMLButtonElement>(
        mobileTableSortSelector,
      );
      return button ? [{ header, label, button }] : [];
    });
    if (sorts.length) {
      for (const { button, label } of sorts) {
        button.innerHTML =
          esc(label) +
          ' <svg class="sort-icon" viewBox="0 0 12 12" aria-hidden="true"><path class="sort-up" d="m3 5 3-3 3 3"/><path class="sort-down" d="m3 7 3 3 3-3"/></svg>';
        button.setAttribute("aria-label", "Sort by " + label);
      }
      setupMobileTableSort(state, sorts, placement, tableLabel);
    }
    refreshMobileTable(body.id);
  }
  setupGuidePlanToggles();
}

function setupPlainGuideTable(
  state: MobileTable,
  placement: Element,
  config: PlainTableConfig,
) {
  const plain: PlainTable = { sort: config.initial, config, records: [] };
  state.plain = plain;
  for (const index of config.columns) {
    if (!state.columns[index]) continue;
    const { header, label } = state.columns[index];
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.tableSort = String(index);
    button.textContent = `${label} ↕`;
    button.setAttribute("aria-label", `Sort by ${label}`);
    header.replaceChildren(button);
    button.addEventListener("click", () => {
      const [current, direction] = plain.sort;
      plain.sort = [
        index,
        index === current
          ? -direction
          : index === config.initial[0]
            ? config.initial[1]
            : 1,
      ];
      updatePlainGuideTable(state);
    });
  }
  if (config.search) {
    const filters = document.createElement("div");
    filters.className = "filters";
    const search = document.createElement("input");
    search.type = "search";
    search.className = "control search";
    search.placeholder = config.search;
    search.setAttribute("aria-label", config.search);
    search.setAttribute("aria-controls", state.body.id);
    search.addEventListener("input", () => updatePlainGuideTable(state));
    filters.append(search);
    placement.before(filters);
    plain.search = search;
  }
}

function sortableGuideCell(
  row: HTMLTableRowElement,
  index: number,
  numeric: boolean,
) {
  const cell = row.cells[index];
  if (!cell) return null;
  const value = cell.dataset.sortValue ?? cell.textContent.trim();
  if (!numeric) return value;
  if (value === "Free") return 0;
  const number = value.replaceAll(",", "").match(/-?\d+(?:\.\d+)?/);
  return number ? Number(number[0]) : null;
}

function updatePlainGuideTable(state: MobileTable) {
  const { body, columns, plain } = state;
  if (!plain) return;
  const [index, direction] = plain.sort;
  const numeric = plain.config.numeric.includes(index);
  const pinned = plain.records.filter((row) =>
    row.classList.contains("is-compared"),
  );
  const browse = sortRows(
    plain.records.filter((row) => !row.classList.contains("is-compared")),
    [index, direction],
    (sortable) => sortableGuideCell(sortable, index, numeric),
  );
  const query =
    plain.search?.value ||
    (body.id === "planBody" ? $("planSearch").value : "");
  const ordered = rankSearch([...pinned, ...browse], query, (row) => [
    row.querySelector(".catalog-plan-name")?.textContent ||
      row.cells[0]?.textContent,
  ]);
  for (const row of ordered) {
    const matches = body.id === "planBody" || includes(query, row.textContent);
    row.hidden = !matches;
  }
  if (ordered.length) body.append(...ordered);
  plain.empty?.remove();
  if (query.trim() && ordered.every((row) => row.hidden)) {
    const row = body.insertRow();
    row.setAttribute("role", "row");
    const cell = row.insertCell();
    cell.setAttribute("role", "cell");
    cell.colSpan = columns.length;
    cell.className = "empty";
    cell.textContent = "No matching rows.";
    plain.empty = row;
  }
  for (const { header } of columns) header.removeAttribute("aria-sort");
  columns[index]?.header.setAttribute(
    "aria-sort",
    direction === 1 ? "ascending" : "descending",
  );
  syncGuideSortSelect(state);
}

function setupMobileTableSort(
  state: MobileTable,
  sorts: TableSortControl[],
  placement: Element,
  tableLabel?: string | null,
) {
  const select = document.createElement("select");
  select.className = "mobile-table-sort control";
  select.setAttribute(
    "aria-label",
    tableLabel ? `Sort ${tableLabel.toLowerCase()}` : "Sort rows",
  );
  select.setAttribute("aria-controls", state.body.id);
  const placeholder = new Option("Sort by…", "");
  placeholder.disabled = true;
  select.add(placeholder);

  sorts.forEach(({ label }, index) => {
    select.add(new Option(`↑ ${label}`, `${index}:ascending`));
    select.add(new Option(`↓ ${label}`, `${index}:descending`));
  });
  const filters = placement.previousElementSibling;
  if (filters?.classList.contains("filters")) filters.append(select);
  else placement.before(select);
  state.sort = { select, sorts };

  select.addEventListener("change", () => {
    const [index, direction] = select.value.split(":");
    const sort = sorts[Number(index)];
    if (!sort || sort.header.getAttribute("aria-sort") === direction) return;
    sort.button.click();
    // Each header chooses its own starting direction when first selected.
    if (sort.header.getAttribute("aria-sort") !== direction)
      sort.button.click();
  });
}

function refreshMobileTable(bodyId: string) {
  const state = mobileTableStates.get(bodyId);
  if (!state) return;

  const rows = Array.from(state.body.rows);
  for (const row of rows) {
    row.setAttribute("role", "row");
    for (const cell of row.cells) {
      cell.setAttribute("role", "cell");
      const column = state.columns[cell.cellIndex];
      if (column && cell.colSpan === 1 && !cell.classList.contains("empty")) {
        cell.dataset.label = column.label;
        cell.setAttribute("headers", column.header.id);
      }
    }
  }
  // Right-align a header whose column holds numbers, so labels sit over values.
  const sample = rows.find((row) => !row.cells[0]?.classList.contains("empty"));
  state.columns.forEach((column, index) => {
    column?.header.classList.toggle(
      "num",
      !!sample?.cells[index]?.classList.contains("num"),
    );
  });
  if (state.plain) {
    state.plain.records = rows.filter(
      (row) => !row.cells[0]?.classList.contains("empty"),
    );
    updatePlainGuideTable(state);
  } else {
    syncGuideSortSelect(state);
  }
}

function syncGuideSortSelect(state: MobileTable) {
  if (state.sort) {
    const { select, sorts } = state.sort;
    const index = sorts.findIndex(({ header }) =>
      header.hasAttribute("aria-sort"),
    );
    select.value =
      index < 0
        ? ""
        : `${index}:${sorts[index].header.getAttribute("aria-sort")}`;
  }
}

function guidePlanToggleMarkup(name: string, rowId = "") {
  if (!planByName.has(name)) return "";
  const selected = isComparedPlan(name);
  const label = selected
    ? '<span class="selected-plan-marker">Selected</span>'
    : "Compare";
  return (
    '<button type="button" class="catalog-compare plan-selection-toggle" data-guide-plan="' +
    esc(name) +
    '" data-guide-row="' +
    esc(rowId) +
    '"' +
    ' aria-pressed="' +
    selected +
    '" aria-label="Compare ' +
    esc(name) +
    '">' +
    label +
    "</button>"
  );
}

function guideAllowanceAlternatives(rows: CapacityRow[] = []) {
  if (!rows.length) return "";
  return (
    '<details class="inline allowance-alternatives"><summary>Other examples (' +
    rows.length +
    ")</summary><ul>" +
    rows
      .map(
        (row) =>
          "<li><b>" +
          esc(row.model) +
          "</b> · " +
          formatCapacity(row) +
          "<div>" +
          evidence(row) +
          "</div></li>",
      )
      .join("") +
    "</ul></details>"
  );
}

function renderGuideCapacity() {
  const query = $("capSearch").value;
  const current = $("capCurrent").checked;
  const hosted = $("capCloud").checked;
  const category = $("capType").value;
  const selectedPlans = new Set(capacityPlanFilter);
  const filtered = data.capacity.filter(
    (row) =>
      (selectedPlans.size
        ? selectedPlans.has(row.plan)
        : includes(query, row.plan, row.model, row.method)) &&
      (!category || category === row.category) &&
      (!hosted || row.cloud === "Hosted") &&
      (!current || (!row.historicalSnapshot && !row.inactiveAsOf)),
  );
  const ordered = sortRows(filtered, capSort, (row, key) => row[key]);
  const pinned = comparedPlans.flatMap((name) => {
    const plan = planByName.get(name);
    if (!plan) return [];
    const row = ordered.find((candidate) => candidate.plan === name);
    return row ? [{ row, name, selected: true }] : [];
  });
  const pinnedNames = new Set(pinned.map(({ name }) => name));
  const examples = new Map(
    pinned.map(({ row, name }) => [
      name,
      ordered.filter(
        (example) => example.id !== row.id && example.plan === name,
      ),
    ]),
  );
  const browse = ordered
    .filter((row) => !pinnedNames.has(row.plan))
    .map((row) => ({ row, name: row.plan, selected: false }));
  const rows = [...pinned, ...browse];
  rows.sort(
    (a, b) =>
      searchRank(query, a.name, a.row.provider, a.row.model) -
      searchRank(query, b.name, b.row.provider, b.row.model),
  );
  $("capacityBody").innerHTML =
    rows
      .map(({ row, name, selected }) => {
        const label = row.model
          ? "<small>Example · " + esc(row.model) + "</small>"
          : "";
        const alternatives = selected
          ? guideAllowanceAlternatives(examples.get(name))
          : "";
        return (
          "<tr" +
          (selected ? ' class="is-compared"' : "") +
          '><td class="name"><div class="cap-identity"><div><b class="record-primary">' +
          planNameLink(name, row.planSource) +
          "</b>" +
          label +
          "</div>" +
          guidePlanToggleMarkup(name, row.id) +
          "</div></td>" +
          '<td class="num">' +
          fee(row.price) +
          (row.metered ? " top-up" : "") +
          '</td><td class="num"><b>' +
          formatCapacity(row) +
          "</b></td>" +
          "<td>" +
          esc(hostLabel(row.cloud)) +
          (planByName.get(row.plan)?.cloudNote
            ? "<small>" + esc(planByName.get(row.plan)?.cloudNote) + "</small>"
            : "") +
          '</td><td class="more">' +
          evidence(row) +
          alternatives +
          "</td></tr>"
        );
      })
      .join("") ||
    '<tr><td colspan="5" class="empty">No matching allowance rows.</td></tr>';
  $("capacityCount").textContent =
    filtered.length +
    " matching of " +
    data.capacity.length +
    " allowance examples." +
    (pinned.length ? " " + pinned.length + " compared plans pinned." : "");
  updateSortAria("data-sort", capSort);
  refreshMobileTable("capacityBody");
}

function catalogAllowance(plan: Plan) {
  return comparisonRow(
    plan,
    (row) => Number(positive(row.high)),
    false,
    "High",
    planAllowanceRows(plan.name).filter(
      (row) => !row.historicalSnapshot || row.id === "sol",
    ),
  );
}

function renderGuideCatalog() {
  const query = $("planSearch").value;
  const category = $("planCategory").value;
  const hosted = $("planCloud").checked;
  const maxFee = monthlyFeeLimit();
  const filtered = data.catalog.filter(
    (plan) =>
      plan.price <= maxFee &&
      (!category || category === plan.cat) &&
      (!hosted || plan.cloud === "Hosted") &&
      matchesPlanSearch(plan, query),
  );
  const exactPlan = filtered.find(
    (plan) => plan.name.toLowerCase() === query.trim().toLowerCase(),
  );
  const available = new Set(filtered);
  const pinned = exactPlan
    ? []
    : comparedPlans
        .map((name) => planByName.get(name))
        .filter(present)
        .filter((plan) => available.has(plan));
  const rows = exactPlan
    ? [exactPlan]
    : [...pinned, ...filtered.filter((plan) => !isComparedPlan(plan.name))];
  $("planBody").innerHTML =
    rows
      .map((plan) => {
        const allowance = catalogAllowance(plan);
        const value = link(
          allowance?.source,
          allowance?.low == null
            ? "Not quantified"
            : shownRange(allowance.low, allowance.high, "money"),
        );
        const scenario = [
          allowance?.model,
          allowance?.projectionBasis === "shared-pool"
            ? "estimated from " + (allowance.anchorModel || "shared pool")
            : allowance?.basis,
        ]
          .filter(Boolean)
          .join(" · ");
        const detailLinks = withLinks(
          link(plan.src, "Provider pricing"),
          plan.src !== plan.feature && link(plan.feature, "Feature details"),
          link(plan.checkout, "Open checkout"),
        );
        const restriction = data.planInclusions[plan.name]?.modelLimits;
        const restrictionHint = restriction
          ? ' title="' +
            esc(restriction.label) +
            '" aria-label="' +
            esc("Models and terms. " + restriction.label) +
            '"'
          : "";
        const restrictionNote = restriction
          ? "<p>" +
            esc(restriction.label) +
            (restriction.detail ? ". " + esc(restriction.detail) : "") +
            "</p>"
          : "";
        const detail =
          '<details class="inline catalog-detail"' +
          (plan === exactPlan ? " open" : "") +
          "><summary" +
          restrictionHint +
          ">Models and terms</summary><b>" +
          esc(plan.models) +
          "</b><p>" +
          esc(plan.usage) +
          "</p>" +
          (plan.extras ? "<p>" + esc(plan.extras) + "</p>" : "") +
          (plan.auditNote ? "<p>" + esc(plan.auditNote) + "</p>" : "") +
          restrictionNote +
          "<p>" +
          detailLinks +
          "</p></details>";
        return (
          "<tr" +
          (isComparedPlan(plan.name) ? ' class="is-compared"' : "") +
          '><td class="name" data-sort-value="' +
          esc(plan.name) +
          '"><b class="record-primary catalog-plan-name">' +
          providerMark(plan.name) +
          planNameLink(plan.name) +
          "</b><small>" +
          esc(plan.audience || plan.cat) +
          "</small></td>" +
          '<td class="num" data-sort-value="' +
          esc(plan.metered ? "" : (plan.price ?? "")) +
          '">' +
          planPrice(plan) +
          "</td>" +
          '<td class="catalog-value" data-sort-value="' +
          esc(allowance?.low) +
          '">' +
          value +
          "<small>" +
          esc(scenario) +
          '</small></td><td class="catalog-cloud">' +
          esc(hostLabel(plan.cloud)) +
          (plan.cloudNote ? "<small>" + esc(plan.cloudNote) + "</small>" : "") +
          '</td><td class="catalog-terms">' +
          detail +
          "</td>" +
          '<td class="catalog-action">' +
          guidePlanToggleMarkup(plan.name) +
          "</td></tr>"
        );
      })
      .join("") ||
    '<tr><td colspan="6" class="empty">No matching plans.</td></tr>';
  $("planCount").textContent =
    (exactPlan ? 1 : filtered.length) +
    " matching of " +
    data.catalog.length +
    " plans." +
    (pinned.length ? " " + pinned.length + " compared plans pinned." : "");
  refreshMobileTable("planBody");
}

let guidePlanTogglesReady = false;
function setupGuidePlanToggles() {
  if (guidePlanTogglesReady) return;
  guidePlanTogglesReady = true;
  const previous = window.onGuideSelectionChange;
  window.onGuideSelectionChange = () => {
    previous?.();
    renderCapacity();
    renderPlans();
  };
  for (const [bodyId, searchId] of [
    ["capacityBody", "capSearch"],
    ["planBody", "planSearch"],
  ]) {
    const body = document.getElementById(bodyId);
    body?.addEventListener("click", (event) => {
      const control =
        eventElement(event)?.closest<HTMLElement>("[data-guide-plan]");
      if (!control) return;
      const { guidePlan: name, guideRow: rowId } = control.dataset;
      if (!name) return;
      if (!toggleComparedPlan(name)) {
        openComparePicker(name);
        return;
      }
      const options = Array.from(
        body.querySelectorAll<HTMLButtonElement>(
          "tr:not([hidden]) [data-guide-plan]",
        ),
      ).filter((button) => button.dataset.guidePlan === name);
      const replacement =
        options.find((button) => button.dataset.guideRow === rowId) ||
        options[0] ||
        document.getElementById(searchId);
      replacement?.focus({ preventScroll: event.detail !== 0 });
    });
  }
}
