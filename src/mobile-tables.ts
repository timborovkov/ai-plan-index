interface TableColumn {
  header: HTMLTableCellElement;
  label: string;
}
interface PlainTableConfig {
  columns: number[];
  numeric: number[];
  initial: Sort<number>;
  // Columns whose first click should put the largest value on top.
  descending?: number[];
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
    columns: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    numeric: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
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
  planBody: {
    columns: [0, 1, 2, 3],
    numeric: [1, 2, 3],
    initial: [2, -1],
    descending: [2, 3],
  },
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
  const descending = new Set(config.descending);
  for (const index of config.columns) {
    if (!state.columns[index]) continue;
    const { header, label } = state.columns[index];
    const first = descending.has(index) ? -1 : 1;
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
            : first,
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
      // A dash means no data: phone cards drop those cells instead of listing them.
      cell.classList.toggle(
        "is-blank",
        cell.cellIndex > 0 && cell.textContent?.trim() === "—",
      );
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

function catalogAllowanceRows(plan: Plan) {
  return planAllowanceRows(plan.name).filter(
    (row) => !row.historicalSnapshot || row.id === "sol",
  );
}
function catalogAllowance(plan: Plan) {
  return comparisonRow(
    plan,
    (row) => Number(positive(row.high)),
    false,
    "High",
    catalogAllowanceRows(plan),
  );
}
// Models share one pool, so the largest single-model allowance is an
// alternative to the headline, never an addition to it.
function catalogLargestAllowance(plan: Plan, headline?: ComparableAllowance) {
  const shown = usageAmounts(headline);
  if (!shown) return null;
  let amounts: readonly [number, number] | null = null;
  let models: string[] = [];
  for (const row of catalogAllowanceRows(plan)) {
    const pair = usageAmounts(row);
    if (!pair || !row.model) continue;
    if (!amounts || pair[1] > amounts[1]) {
      amounts = pair;
      models = [row.model];
    } else if (pair[0] === amounts[0] && pair[1] === amounts[1])
      models.push(row.model);
  }
  // Name every model that reaches the largest allowance, never just the first row.
  const named = [...new Set(models)];
  return amounts &&
    amounts[1] > shown[1] &&
    !(named.length === 1 && named[0] === headline?.model)
    ? { amounts, models: named }
    : null;
}

function usageAmounts(allowance?: ComparableAllowance) {
  return positive(allowance?.low) && positive(allowance?.high)
    ? ([allowance.low, allowance.high] as const)
    : null;
}
// Usage divided by the fee, across the same range as the usage estimate.
function feeMultiple(plan: Plan, allowance?: ComparableAllowance) {
  const amounts = usageAmounts(allowance);
  if (plan.metered || !positive(plan.price) || !amounts) return null;
  return [amounts[0] / plan.price, amounts[1] / plan.price] as const;
}
const feeMultipleNumber = (n: number) =>
  n < 10 ? String(Number(n.toFixed(1))) : int.format(Math.round(n));
function feeMultipleText(pair: readonly [number, number] | null) {
  return pair ? budgetRange(pair, feeMultipleNumber) + "×" : "—";
}
function catalogPlans(maxFee = monthlyFeeLimit()) {
  const query = $("planSearch").value;
  const category = $("planCategory").value;
  const hosted = $("planCloud").checked;
  const agent = $("planAgent").checked;
  return data.catalog.filter(
    (plan) =>
      plan.price <= maxFee &&
      (!category || category === plan.cat) &&
      (!hosted || plan.cloud === "Hosted") &&
      (!agent || !!plan.personalAgent) &&
      matchesPlanSearch(plan, query),
  );
}
// Each chip says how many plans the other filters leave at that budget.
function renderPlanBudgets() {
  const selected = monthlyFeeLimit();
  for (const chip of $("planBudgets").querySelectorAll<HTMLButtonElement>(
    "[data-plan-budget]",
  )) {
    const limit =
      chip.dataset.planBudget === ""
        ? Infinity
        : Number(chip.dataset.planBudget);
    const count = catalogPlans(limit).length;
    chip.setAttribute("aria-pressed", String(limit === selected));
    workspaceQuery("span", chip).textContent = String(count);
    chip.setAttribute(
      "aria-label",
      (limit === Infinity
        ? "Any monthly fee"
        : "Up to $" + limit + " a month") +
        ", " +
        count +
        (count === 1 ? " plan" : " plans"),
    );
  }
}
function catalogCloud(plan: Plan) {
  const label =
    plan.cloud === "Hosted"
      ? "Hosted cloud agents"
      : plan.cloud === "Verify"
        ? "Cloud agents: verify access"
        : "";
  return label
    ? esc(label) + (plan.cloudNote ? " · " + esc(plan.cloudNote) : "")
    : "";
}
function catalogFact(title: string, body: string) {
  return body
    ? "<div><dt>" + esc(title) + "</dt><dd>" + body + "</dd></div>"
    : "";
}
function catalogDetail(
  plan: Plan,
  allowance: ComparableAllowance | undefined,
  open: boolean,
) {
  const restriction = data.planInclusions[plan.name]?.modelLimits;
  const restrictionHint = restriction
    ? ' title="' +
      esc(restriction.label) +
      '" aria-label="' +
      esc("Sources and terms. " + restriction.label) +
      '"'
    : "";
  const sampled = allowance?.evidence?.sampledOn;
  const reviewed = allowance?.evidence?.reviewedOn;
  const estimate = allowance
    ? "<b>" +
      esc(allowanceEvidence(allowance)) +
      "</b>" +
      (allowance.method ? "<p>" + esc(allowance.method) + "</p>" : "") +
      (sampled || reviewed
        ? "<p>" +
          esc(
            [
              sampled && "Sampled " + sampled,
              reviewed && "reviewed " + reviewed,
            ]
              .filter(Boolean)
              .join(" · "),
          ) +
          "</p>"
        : "")
    : "";
  const links = [
    link(plan.src, "Provider pricing"),
    plan.src !== plan.feature && link(plan.feature, "Feature details"),
    link(plan.checkout, "Open checkout"),
    allowance?.source !== plan.src && link(allowance?.source, "Usage evidence"),
    allowance?.methodSource !== allowance?.source &&
      allowance?.methodSource !== plan.src &&
      link(allowance?.methodSource, "Method"),
  ].filter(Boolean);
  return (
    '<details class="inline catalog-detail"' +
    (open ? " open" : "") +
    "><summary" +
    restrictionHint +
    '>Sources and terms</summary><div class="catalog-strip"><dl>' +
    catalogFact(
      "Category",
      esc(plan.audience || plan.cat) +
        (plan.personalAgent ? " · " + esc(plan.personalAgent) : ""),
    ) +
    catalogFact("Models", esc(plan.models)) +
    catalogFact(
      "Usage terms",
      esc(plan.usage) +
        (restriction
          ? "<p>" +
            esc(restriction.label) +
            (restriction.detail ? ". " + esc(restriction.detail) : "") +
            "</p>"
          : ""),
    ) +
    catalogFact("How it was estimated", estimate) +
    catalogFact(
      "Also included",
      [plan.extras, plan.auditNote]
        .filter(Boolean)
        .map((text) => "<p>" + esc(text) + "</p>")
        .join(""),
    ) +
    '</dl><p class="catalog-links"><span>Sources</span>' +
    links.join("") +
    "</p></div></details>"
  );
}

// The three preset price points, one bar per provider's plan at that price.
let tierMeasure: "multiple" | "value" = "multiple";
function setTierMeasure(value: string | undefined) {
  if (value === "multiple" || value === "value") tierMeasure = value;
}
const tierMoney = (n: number) =>
  n < 1000
    ? "$" + int.format(n)
    : "$" + Number((n / 1000).toFixed(n < 10000 ? 1 : 0)) + "K";
function renderTierChart() {
  const byMultiple = tierMeasure === "multiple";
  for (const button of $("tierMeasure").querySelectorAll("button"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.tierMeasure === tierMeasure),
    );
  $("tierChartNote").textContent = byMultiple
    ? "Included monthly usage at API prices, divided by the fee."
    : "A month of included usage at API prices.";
  const groups = (
    [
      ["Around $20 a month", data.comparisons.starter],
      ["Around $100 a month", data.comparisons.midrange],
      ["Around $200 a month", data.comparisons.premium],
    ] as const
  ).map(([title, names]) => ({
    title,
    bars: names
      .map((name) => planByName.get(name))
      .filter(present)
      .map((plan) => {
        const allowance = catalogAllowance(plan);
        const multiple = feeMultiple(plan, allowance);
        const amounts = usageAmounts(allowance);
        return {
          plan,
          allowance,
          multiple,
          amounts,
          shown: byMultiple ? multiple : amounts,
        };
      }),
  }));
  const scale = Math.max(
    0,
    ...groups.flatMap(({ bars }) => bars.map(({ shown }) => shown?.[1] ?? 0)),
  );
  $("tierGroups").innerHTML = groups
    .map(({ title, bars }) => {
      const columns = bars
        .map(({ plan, allowance, multiple, amounts, shown }) => {
          const usage = amounts
            ? "≈ " + budgetRange(amounts, formats.money) + " of usage"
            : "Usage not quantified";
          const label = shown
            ? byMultiple
              ? feeMultipleText(multiple)
              : "≈ " + budgetRange(shown, tierMoney)
            : "—";
          const facts = [
            planPrice(plan),
            usage,
            multiple ? feeMultipleText(multiple) + " the fee" : "",
            allowance?.model || "",
          ].filter(Boolean);
          return (
            '<button type="button" class="tier-column" data-tier-plan="' +
            esc(plan.name) +
            '" style="--tier-ink:' +
            planInk(plan.name) +
            '" aria-label="' +
            esc(plan.name + ": " + facts.join(", ") + ". Show this plan.") +
            '"><span class="tier-value">' +
            esc(label) +
            "</span>" +
            (shown && scale
              ? '<span class="tier-bar" style="--tier-share:' +
                shown[1] / scale +
                '">' +
                (shown[1] > shown[0]
                  ? '<i style="block-size:' +
                    ((shown[1] - shown[0]) / shown[1]) * 100 +
                    '%"></i>'
                  : "") +
                "</span>"
              : "") +
            '<span class="tier-tip" aria-hidden="true"><b>' +
            esc(plan.name) +
            "</b>" +
            facts.map((fact) => "<span>" + esc(fact) + "</span>").join("") +
            "</span></button>"
          );
        })
        .join("");
      const names = bars
        .map(
          ({ plan }) =>
            "<span>" + providerMark(plan.name) + esc(plan.name) + "</span>",
        )
        .join("");
      return (
        '<div class="tier-group" role="group" aria-label="' +
        esc(title) +
        '" style="--tier-count:' +
        Math.max(1, bars.length) +
        '"><div class="tier-plot">' +
        columns +
        '</div><div class="tier-names" aria-hidden="true">' +
        names +
        '</div><p class="tier-caption">' +
        esc(title) +
        "</p></div>"
      );
    })
    .join("");
}

function renderGuideCatalog() {
  const query = $("planSearch").value;
  const filtered = catalogPlans();
  renderPlanBudgets();
  renderTierChart();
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
  const rows = (
    exactPlan
      ? [exactPlan]
      : [...pinned, ...filtered.filter((plan) => !isComparedPlan(plan.name))]
  ).map((plan) => ({ plan, allowance: catalogAllowance(plan) }));
  // Bars share one scale: the largest estimate among the rows shown.
  const scale = Math.max(
    0,
    ...rows.map(({ allowance }) => usageAmounts(allowance)?.[1] ?? 0),
  );
  $("planBody").innerHTML =
    rows
      .map(({ plan, allowance }) => {
        const amounts = usageAmounts(allowance);
        const figure = amounts
          ? "≈ " + budgetRange(amounts, formats.money)
          : "Not quantified";
        const value =
          link(allowance?.source, figure) || "<span>" + esc(figure) + "</span>";
        const scenario = [
          allowance?.model,
          allowance?.projectionBasis === "shared-pool"
            ? "estimated from " + (allowance.anchorModel || "shared pool")
            : allowance?.basis,
        ]
          .filter(Boolean)
          .join(" · ");
        const largest = catalogLargestAllowance(plan, allowance);
        const upTo = largest
          ? '<small class="catalog-up-to">Up to ≈ ' +
            esc(budgetRange(largest.amounts, formats.money)) +
            " on " +
            esc(
              largest.models.length > 2
                ? largest.models.slice(0, 2).join(", ") +
                    " and " +
                    (largest.models.length - 2) +
                    " more"
                : largest.models.join(" and "),
            ) +
            "</small>"
          : "";
        const bar =
          amounts && scale
            ? '<span class="catalog-bar" aria-hidden="true"><i style="inline-size:' +
              (amounts[0] / scale) * 100 +
              '%"></i>' +
              (amounts[1] > amounts[0]
                ? '<i class="catalog-bar-range" style="inline-size:' +
                  ((amounts[1] - amounts[0]) / scale) * 100 +
                  '%"></i>'
                : "") +
              "</span>"
            : "";
        const multiple = feeMultiple(plan, allowance);
        const cloud = catalogCloud(plan);
        return (
          "<tr" +
          (isComparedPlan(plan.name) ? ' class="is-compared"' : "") +
          '><td class="name" data-sort-value="' +
          esc(plan.name) +
          '"><b class="record-primary catalog-plan-name">' +
          providerMark(plan.name) +
          planNameLink(plan.name) +
          "</b>" +
          (cloud ? '<small class="catalog-cloud">' + cloud + "</small>" : "") +
          "</td>" +
          '<td class="num" data-sort-value="' +
          esc(plan.metered ? "" : (plan.price ?? "")) +
          '">' +
          planPrice(plan) +
          "</td>" +
          '<td class="catalog-value' +
          (amounts ? "" : " is-unknown") +
          '" data-sort-value="' +
          esc(amounts ? amounts[0] : "") +
          '">' +
          value +
          bar +
          "<small>" +
          esc(scenario) +
          "</small>" +
          upTo +
          '</td><td class="catalog-multiple" data-sort-value="' +
          esc(multiple ? multiple[0] : "") +
          '">' +
          (multiple ? "<b>" + esc(feeMultipleText(multiple)) + "</b>" : na) +
          '</td><td class="catalog-terms">' +
          catalogDetail(plan, allowance, plan === exactPlan) +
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
