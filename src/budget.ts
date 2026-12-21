const budgetBenchmarks = new Map(
  data.benchmarkCosts.map((b) => [frontierKey(b.model, b.effort), b]),
);
const terminalByEffort = new Map<string, TerminalRun>(
  data.terminalTrials.map(([name, effort, harness, solved, trials, cost]) => {
    return [
      frontierKey(name, effort),
      {
        model: name,
        effort,
        harness,
        solved,
        trials,
        cost,
        fraction: solved / trials,
        costPerTrial: cost / trials,
        source: data.sources.terminalSource,
      },
    ];
  }),
);
// Prefer a common harness for comparisons. Retain leaderboard coverage for other efforts.
for (const run of data.aaTerminalRuns)
  terminalByEffort.set(frontierKey(run.model, run.effort), run);
const budgetHeaders =
  document.querySelectorAll<HTMLButtonElement>("[data-budget-sort]");
const budgetRows = [...data.capacity, ...data.sharedPoolProjections].filter(
  (row): row is CapacityRow & { price: number } =>
    !row.alternativeTo &&
    !row.inactiveAsOf &&
    positive(row.high) &&
    finite(row.price) &&
    (!row.historicalSnapshot || row.id === "sol"),
);
const planProvider = (row: CapacityRow) =>
  row.plan.startsWith("Grok ")
    ? "Grok"
    : row.provider === "Devin"
      ? "Cognition"
      : row.provider;
function budgetModelName(row: CapacityRow) {
  return row.workloadModel.replace(/^Qwen4-Max$/, "Qwen4 Max");
}
function populateBudgetSelect(select: HTMLSelectElement, labels: string[]) {
  const previous = select.value;
  select.length = 1;
  for (const name of distinct(labels).sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  ))
    select.add(new Option(name, name));
  if (labels.includes(previous)) select.value = previous;
}
function updateBudgetModels() {
  const provider = $("budgetProvider").value;
  populateBudgetSelect(
    $("budgetModel"),
    budgetRows
      .filter((r) => !provider || planProvider(r) === provider)
      .map(budgetModelName),
  );
}
populateBudgetSelect($("budgetProvider"), budgetRows.map(planProvider));
updateBudgetModels();
$("budgetProvider").addEventListener("change", () => {
  updateBudgetModels();
  renderBudgetExplorer();
});

const refinePanel = $("budgetRefine");
const refineToggle = $("budgetFiltersToggle");
function showBudgetFilters(open: boolean) {
  refinePanel.hidden = !open;
  refineToggle.setAttribute("aria-expanded", String(open));
}
// HTMLElement.hidden is boolean | string. The getter returns false when the
// panel is shown, true when it is concealed, and "until-found" for the
// find-in-page hidden state. Other strings are not concealed states.
function budgetPanelIsConcealed(
  hidden: boolean | string,
): hidden is true | "until-found" {
  return hidden === true || hidden === "until-found";
}
refineToggle.addEventListener("click", () =>
  showBudgetFilters(budgetPanelIsConcealed(refinePanel.hidden)),
);
refinePanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    showBudgetFilters(false);
    refineToggle.focus();
  }
});
$("budgetReset").addEventListener("click", () => {
  $("budgetProvider").value = "";
  updateBudgetModels();
  $("budgetModel").value = "";
  $("budgetPublished").checked = false;
  renderBudgetExplorer();
  $("budgetProvider").focus();
});
$("budgetDirection").addEventListener("click", () => {
  $("budgetDirection").value =
    $("budgetDirection").value === "desc" ? "asc" : "desc";
  renderBudgetExplorer();
});

function budgetEffort(row: ComparableAllowance) {
  if (row.sampleEffort) return row.sampleEffort;
  // For a score-only row or a fixed dollar pool, show an actual tested effort.
  // Prefer a run covering both columns, with stable ties independent of scores.
  const efforts = [
    ...new Set(
      [
        row.scenarioEffort,
        "Default",
        "High",
        "Max",
        "Xhigh",
        "Medium",
        "Low",
        "None",
        "Non-reasoning",
        "Max + fallback",
      ].filter(present),
    ),
  ];
  const coverage = (effort: string) => {
    const key = frontierKey(row.workloadModel, effort);
    return (
      Number(terminalByEffort.has(key)) +
      Number(finite(budgetBenchmarks.get(key)?.aaScore))
    );
  };
  return (
    efforts
      .sort((a, b) => coverage(b) - coverage(a))
      .find((e) => coverage(e) > 0) ||
    row.scenarioEffort ||
    ""
  );
}
function budgetScenario<Row extends ComparableAllowance>(
  sourceRow: Row,
  effort = budgetEffort(sourceRow),
) {
  const row =
    sourceRow.sampleEfforts?.length &&
    !sourceRow.projectionBasis &&
    $("allowEffortEstimates").checked
      ? projectedEffortAllowance(sourceRow)
      : sourceRow;
  const model = row.workloadModel;
  const key = effort && frontierKey(model, effort);
  const benchmark = budgetBenchmarks.get(key);
  const terminal = terminalByEffort.get(key);
  const value: ValueRange | null =
    finite(row.low) && finite(row.high)
      ? [row.low * share, row.high * share]
      : null;
  // Use the cost of the entire benchmark run, including unsuccessful trials.
  // Only use an allowance for a task projection where its API-rate basis is comparable.
  const cost = terminal?.costPerTrial;
  const tasks =
    value &&
    terminal &&
    allowanceMatches(row, effort) &&
    positive(cost) &&
    row.taskCostComparable !== false
      ? value.map((n) => (n * terminal.fraction) / cost)
      : null;
  const resolved = terminal ? terminal.fraction * 100 : null;
  return {
    row,
    model,
    effort,
    benchmark,
    terminal,
    value,
    tasks,
    resolved,
    intelligence: benchmark?.aaScore,
  };
}

function budgetRange(
  pair: readonly (number | null | undefined)[] | null,
  format: (value: number) => string,
) {
  if (!pair?.every(finite)) return "—";
  const [low, high] = pair.map(format);
  return low === high ? low : low + "–" + high;
}

function renderBudgetRow(item: ReturnType<typeof budgetScenario<CapacityRow>>) {
  const {
    row: r,
    model,
    effort,
    benchmark,
    terminal,
    value,
    tasks,
    resolved,
    intelligence,
  } = item;
  const dollars = budgetRange(value, formats.money);
  const estimates = budgetRange(tasks, (n) =>
    n > 0 && n < 1 ? "&lt;1" : int.format(n),
  );
  const effortNote = effort
    ? " · " + effort + (r.sampleEffort ? " effort" : " benchmark")
    : "";
  const allowanceNote =
    effort && !r.sampleEffort && !r.fixedAllowance && value
      ? "projectionBasis" in r && r.projectionBasis === "shared-pool"
        ? " · shared-quota estimate"
        : r.sampleEfforts?.length
          ? " · mixed " + r.sampleEfforts.join(" / ") + " quota estimate"
          : r.turnProjectionBasis === "token-mix" && tasks
            ? " · token-mix estimate across efforts"
            : " · allowance effort unreported"
      : "";
  const rate =
    money(r.price) +
    (r.metered
      ? " top-up"
      : (r.billingUnit || planByName.get(r.plan)?.billingUnit) === "seat"
        ? "/seat/mo"
        : "/mo");
  const rates = data.models.some((entry) => includes(model, entry.name))
    ? '<a href="#tokenPanel" data-budget-rates="' +
      esc(model) +
      '">Token rates</a>'
    : "";
  const evidence = withLinks(
    rates,
    link(r.source, "Allowance evidence"),
    r.methodSource !== r.source && link(r.methodSource, "Method"),
    r.planSource !== r.source && link(r.planSource, "Plan terms"),
  );
  const taskMethod =
    !tasks || !terminal
      ? ""
      : terminal.trials
        ? "<p>Benchmark inference cost " +
          money(terminal.cost) +
          " across " +
          terminal.trials +
          " trials, including failures. Projected resolutions = usable API value × " +
          terminal.solved +
          " ÷ " +
          money(terminal.cost) +
          ".</p>"
        : "<p>Estimated resolutions = usable API value × " +
          formats.percent(terminal.fraction * 100) +
          " ÷ " +
          money(terminal.costPerTrial) +
          " per attempt. The cost per attempt is the model card’s Terminal-Bench cost contribution divided by its " +
          link(
            "https://artificialanalysis.ai/methodology/intelligence-benchmarking",
            "10% Index weight",
          ) +
          ".</p>";
  const solved = terminal
    ? link(terminal.source, formats.percent(terminal.fraction * 100))
    : "—";
  const intelligenceScore = finite(intelligence)
    ? link(benchmark?.aaSource, intelligence.toFixed(1))
    : "—";
  return (
    '<tr><th scope="row"><b class="record-primary">' +
    planNameLink(r.plan, r.planSource) +
    "</b><small>" +
    esc(rate + " · " + model + effortNote + allowanceNote) +
    "</small>" +
    '<details class="inline"><summary>' +
    esc(r.basis) +
    "</summary><p>" +
    esc(r.method) +
    "</p>" +
    ("projectionBasis" in r &&
    r.projectionBasis === "shared-pool" &&
    "poolAssumption" in r &&
    r.poolAssumption
      ? "<p>" + esc(String(r.poolAssumption)) + "</p>"
      : "") +
    taskMethod +
    "<p>" +
    evidence +
    "</p></details></th>" +
    '<td data-label="Monthly API value"><b>' +
    dollars +
    "</b></td>" +
    '<td data-label="Est. tasks resolved"><b>' +
    (tasks ? "≈ " + estimates : "—") +
    "</b><small>" +
    (tasks ? (r.metered ? "per top-up" : "per month") : "") +
    "</small></td>" +
    '<td data-label="Benchmark pass rate"><b>' +
    solved +
    "</b>" +
    (terminal
      ? '<i class="budget-pass" aria-hidden="true" style="--rate:' +
        resolved +
        "%;--ink-series:" +
        planInk(r.plan) +
        '"></i><small>' +
        (terminal.trials
          ? terminal.solved + " / " + terminal.trials + " trials · "
          : "") +
        esc(terminal.harness) +
        "</small>"
      : "") +
    "</td>" +
    '<td data-label="Intelligence Index"><b>' +
    intelligenceScore +
    "</b></td></tr>"
  );
}

function monthlyFeeLimit() {
  return $("budgetMax").value.trim() === ""
    ? Infinity
    : safeNumber($("budgetMax"));
}
function renderBudgetExplorer() {
  if (deferWhileHidden("plans", renderBudgetExplorer)) return;
  const maxFee = monthlyFeeLimit();
  const query = $("planSearch").value;
  const metric = $("budgetMetric").value;
  const published = $("budgetPublished").checked;
  const hosted = $("planCloud").checked;
  const budgetAscending = $("budgetDirection").value === "asc";
  const provider = $("budgetProvider").value;
  const model = $("budgetModel").value;
  const candidates = budgetRows.filter(
    (r) =>
      r.price <= maxFee &&
      (!$("planCategory").value ||
        planByName.get(r.plan)?.cat === $("planCategory").value) &&
      (!$("planAgent").checked || !!planByName.get(r.plan)?.personalAgent) &&
      (!provider || planProvider(r) === provider) &&
      (!model || budgetModelName(r) === model) &&
      includes(query, r.plan, r.provider, r.model, r.workloadModel) &&
      (!published || r.category === "published") &&
      (!hosted || r.cloud === "Hosted"),
  );
  const rows = candidates.map((row) => budgetScenario(row));
  const score = (item: ScoreScenario) => {
    const result =
      item[metric as "value" | "tasks" | "resolved" | "intelligence"];
    return Array.isArray(result) ? result[0] : result;
  };
  const covered = rows.filter((item) => finite(score(item))).length;
  rows.sort((a, b) => {
    const relevance =
      searchRank(query, a.row.plan, a.row.provider, a.model) -
      searchRank(query, b.row.plan, b.row.provider, b.model);
    if (relevance) return relevance;
    const x = score(a),
      y = score(b);
    if (finite(x) !== finite(y)) return finite(x) ? -1 : 1;
    return (
      (finite(x) ? (budgetAscending ? x - (y ?? 0) : (y ?? 0) - x) : 0) ||
      a.row.price - b.row.price ||
      byAlpha(a.row.plan, b.row.plan)
    );
  });
  $("budgetExplorerRows").innerHTML =
    rows.map(renderBudgetRow).join("") ||
    '<tr><td colspan="5" class="empty">No workloads match these filters.</td></tr>';
  const facets = [
    provider,
    model,
    published ? "Published caps" : "",
    hosted ? "Cloud agents" : "",
  ].filter(Boolean);
  const count = [provider, model, published].filter(Boolean).length;
  $("budgetFilterCount").hidden = !count;
  $("budgetFilterCount").textContent = String(count);
  $("budgetReset").disabled = !count;
  const limit = finite(maxFee) ? "Up to " + money(maxFee) : "Any budget";
  $("budgetResultSummary").textContent = [
    rows.length + " workload" + (rows.length === 1 ? "" : "s"),
    limit,
    ...facets,
  ].join(" · ");
  const direction = $("budgetDirection");
  direction.textContent = budgetAscending ? "↑" : "↓";
  direction.title = budgetAscending
    ? "Lowest first. Switch to highest first."
    : "Highest first. Switch to lowest first.";
  direction.setAttribute("aria-label", direction.title);
  $("budgetContext").textContent =
    covered +
    " of " +
    rows.length +
    " matching workloads have this metric. API value and task estimates assume " +
    Math.round(share * 100) +
    "% allowance use.";
  for (const button of budgetHeaders) {
    const active = button.dataset.budgetSort === metric;
    if (active)
      button.parentElement?.setAttribute(
        "aria-sort",
        budgetAscending ? "ascending" : "descending",
      );
    else button.parentElement?.removeAttribute("aria-sort");
  }
}
for (const button of budgetHeaders)
  button.addEventListener("click", () => {
    const metric = button.dataset.budgetSort ?? "value";
    $("budgetDirection").value =
      $("budgetMetric").value === metric &&
      $("budgetDirection").value === "desc"
        ? "asc"
        : "desc";
    $("budgetMetric").value = metric;
    renderBudgetExplorer();
  });
$("budgetMetric").addEventListener("change", () => {
  $("budgetDirection").value = "desc";
});

$("budgetExplorerRows").addEventListener("click", (event) => {
  const anchor = eventElement(event)?.closest<HTMLAnchorElement>(
    "[data-budget-rates]",
  );
  if (
    !anchor?.dataset.budgetRates ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  exactModel = "";
  $("modelRoute").value = "";
  $("modelSearch").value = anchor.dataset.budgetRates;
  renderModels();
});
