// __ATLAS_TABLE_HELPERS__
const data: IndexData = loadIndexData();
for (const placeholder of document.querySelectorAll("[data-skeleton]"))
  placeholder.remove();

// A hidden section renders when it is next shown, so a change of state or a
// page load costs one render of the visible section rather than all of them.
const pendingSectionRenders = new Map<() => void, HTMLElement>();
function deferWhileHidden(pane: string, render: () => void) {
  const element = document.getElementById(pane);
  if (!element?.hidden) return false;
  pendingSectionRenders.set(render, element);
  return true;
}
function renderShownSections() {
  for (const [render, element] of pendingSectionRenders) {
    if (element.hidden) continue;
    pendingSectionRenders.delete(render);
    render();
  }
}

const modelDb = new Map(data.models.map((r) => [r.id, r]));
const distinct = <T>(xs: Iterable<T>) => [...new Set(xs)];
// Model identities are immutable within a loaded data snapshot.
const modelKeyCache = new Map<string, string>();
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const rateNumber = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
const money = (n: number | null | undefined) =>
  n == null ? "—" : currency.format(n);
const fee = (n: number | null | undefined) =>
  n == null ? "Regional" : money(n);
const moneyRounded = (n: number) => "$" + int.format(n);
const priceRate = (n: number | null | undefined) =>
  n == null ? "—" : "$" + rateNumber.format(n);
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      (
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }) as Record<string, string>
      )[c],
  );
const link = (url: string | null | undefined, label: unknown, cssClass = "") =>
  /^https:\/\//.test(url || "")
    ? "<a" +
      (cssClass ? ' class="' + esc(cssClass) + '"' : "") +
      ' target="_blank" rel="noopener noreferrer" href="' +
      esc(url) +
      '">' +
      esc(label) +
      "</a>"
    : "";
// Missing results stay visible but recede behind measured values.
const na = '<span class="na">—</span>';
function currentSnapshot(row: {
  historicalSnapshot?: boolean;
  id?: string;
  model?: string;
}) {
  return !row.historicalSnapshot || row.id === "sol";
}
function provisionalBasisLabel(basis: string) {
  const first = basis.split(/(?<=\.)\s+/)[0] || basis;
  return first.replace(/\s+measurement\.?$/i, "").replace(/\.$/, "");
}
function titledBasis(
  row: { basis?: string; provisional?: boolean },
  tag = "b",
) {
  const full = row.basis || "";
  const label = row.provisional && full ? provisionalBasisLabel(full) : full;
  if (!full || label === full)
    return "<" + tag + ">" + esc(label) + "</" + tag + ">";
  return (
    "<" +
    tag +
    ' title="' +
    esc(full) +
    '" aria-label="' +
    esc(full) +
    '">' +
    esc(label) +
    "</" +
    tag +
    ">"
  );
}
const withLinks = (...bits: (string | boolean | null | undefined)[]) =>
  bits.filter(Boolean).join(" · ");
const hostLabel = (value: string | undefined) =>
  value === "Hosted"
    ? "Hosted"
    : value === "Verify"
      ? "Verify access"
      : value === "—"
        ? "—"
        : value;
const measure = (n: number) =>
  n < 0.01 ? "$" + n.toFixed(4) : "$" + n.toFixed(2);
const costRatio = (n: number) => "$" + n.toFixed(n < 0.01 ? 4 : n < 1 ? 3 : 2);
const formats: Record<Format, (n: number) => string> = {
  price: (n) => money(n),
  money: (n) => (n > 0 && n < 100 ? money(n) : moneyRounded(n)),
  ratio: costRatio,
  count: (n) => int.format(n),
  percent: (n) => n.toFixed(1) + "%",
};
type Format = "price" | "money" | "ratio" | "count" | "percent";
type UsageMetric =
  | "price"
  | "base"
  | "reset"
  | "aa"
  | "frontier"
  | "solved"
  | "turns"
  | "solveCost"
  | "coding";
const stages: {
  id: UsageMetric;
  short: string;
  name: string;
  unit: string;
  fmt: Format;
  desc: string;
  calc: string;
  source?: "aa" | "frontier" | "t3";
}[] = [
  {
    id: "price",
    short: "Plan fee",
    name: "Monthly plan fee",
    unit: "USD / month",
    fmt: "price",
    desc: "Listed fee for one seat. API top-ups are labeled separately.",
    calc: "Monthly subscription fee",
  },
  {
    id: "base",
    short: "API value",
    name: "Monthly API value",
    unit: "API USD / month",
    fmt: "money",
    desc: "What the included usage would cost at the model’s API rates.",
    calc: "Base plan capacity × allowance used",
  },
  {
    id: "reset",
    short: "With resets",
    name: "API value with observed resets",
    unit: "API USD / month",
    fmt: "money",
    desc: "Hatching marks extra usage from documented resets in a historical 30-day window.",
    calc: "(Base capacity + observed reset allowance) × allowance used",
  },
  {
    id: "aa",
    short: "AA tasks",
    name: "Artificial Analysis Index tasks",
    unit: "Benchmark tasks / month",
    fmt: "count",
    desc: "Estimated task count using API costs from the Artificial Analysis Intelligence Index.",
    calc: "API value with resets ÷ API cost per AA task",
    source: "aa",
  },
  {
    id: "frontier",
    short: "FrontierCode attempts",
    name: "FrontierCode 2.0 task attempts",
    unit: "Benchmark tasks / month",
    fmt: "count",
    desc: "How many benchmark attempts the allowance could cover at the measured effort.",
    calc: "API value with resets ÷ API cost per FrontierCode task",
    source: "frontier",
  },
  {
    id: "solved",
    short: "FrontierCode score",
    name: "FrontierCode 2.0 full-credit equivalents",
    unit: "Full-credit task equivalents / month",
    fmt: "count",
    desc: "Two half-credit attempts count as one full-credit equivalent.",
    calc: "Estimated monthly API value ÷ API cost per attempt × mean rubric score",
    source: "frontier",
  },
  {
    id: "turns",
    short: "Coding turns",
    name: "Estimated T3 turns per month",
    unit: "Coding turns / month",
    fmt: "count",
    desc: "Uses the average API cost of a turn in recorded T3 Code sessions. A coding task can take several turns. Turns per month use the real T3 Code cost per turn, while cost per benchmark task uses that benchmark’s own token usage per task, so the two measure different work and can rank models differently.",
    calc: "API value with resets ÷ measured API cost per turn",
    source: "t3",
  },
  {
    id: "solveCost",
    short: "Cost per task",
    name: "Cost per score-adjusted task",
    unit: "Subscription USD / full-credit task equivalent",
    fmt: "ratio",
    desc: "Lower is better. Uses the same model effort and allowance as the score-adjusted FrontierCode view.",
    calc: "Monthly fee ÷ score-adjusted FrontierCode tasks",
    source: "frontier",
  },
  {
    id: "coding",
    short: "Coding score",
    name: "FrontierCode coding score",
    unit: "Mean rubric score",
    fmt: "percent",
    desc: "Artificial Analysis tested the listed models and reasoning settings on repository coding tasks.",
    calc: "Mean FrontierCode-AA 2.0 score at the displayed model and effort",
    source: "frontier",
  },
];
let capSort: Sort<keyof CapacityRow> = ["high", -1];
let capacityPlanFilter: string[] = [];
let modelSort: Sort<keyof ModelRate> = ["name", 1];
let exactModel = "";
let benchmarkSort: Sort<keyof BenchmarkCost> = ["model", 1];

const providerPatterns: readonly (readonly [RegExp, string])[] = [
  [/^(ChatGPT|OpenAI|GPT-)/i, "openai"],
  [/^(Claude|Anthropic|Opus|Sonnet|Haiku|Fable)/i, "claude"],
  [/^(X \/ Cursor|Cursor)/i, "cursor"],
  [/^(xAI|Grok)/i, "xai"],
  [/^GitHub/i, "github"],
  [/^(Google|Gemini)/i, "google"],
  [/^(Kimi|Moonshot)/i, "kimi"],
  [/^OpenCode/i, "opencode"],
  [/^MiniMax/i, "minimax"],
  [/^Mistral/i, "mistral"],
  [/^Qwen/i, "qwen"],
  [/^DeepSeek/i, "deepseek"],
  [/^(Z[.]?ai|GLM)/i, "zai"],
  [/^(Meta|Muse)/i, "meta"],
  [/^Poe\b/i, "poe"],
  [/^Perplexity/i, "perplexity"],
  [/^Devin/i, "devin"],
  [/^Amp\b/i, "amp"],
  [/^Kiro/i, "kiro"],
  [/^OpenRouter/i, "openrouter"],
  [/^(MiMo|Xiaomi)/i, "xiaomimimo"],
  [/^Ollama/i, "ollama"],
  [/^Venice/i, "venice"],
  [/^Command Code/i, "commandcode"],
  [/^Zed/i, "zed"],
  [/^Warp/i, "warp"],
];
function providerKey(name: string) {
  return providerPatterns.find(([pattern]) => pattern.test(name))?.[1] || "";
}
function providerMark(name: string) {
  const provider = providerKey(name);
  const asset = providerMarks[provider];
  return asset
    ? '<img class="provider-mark provider-' +
        provider +
        '" alt="" decoding="async" width="20" height="20" src="data:image/svg+xml;base64,' +
        asset +
        '">'
    : "";
}

// __ATLAS_CHART__
function includes(query: string, ...parts: unknown[]) {
  const terms = searchText(query).split(" ").filter(Boolean);
  const str = searchText(parts.join(" "));
  const compact = str.replaceAll(" ", "");
  return terms.every((term) => str.includes(term) || compact.includes(term));
}
function searchText(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function searchRank(query: string, ...identities: unknown[]) {
  const needle = searchText(query).replaceAll(" ", "");
  if (!needle) return 0;
  const names = identities
    .filter(Boolean)
    .map((value) => searchText(String(value)).replaceAll(" ", ""));
  if (names.some((name) => name === needle)) return 0;
  if (names.some((name) => name.startsWith(needle))) return 1;
  if (identities.some((name) => includes(query, name))) return 2;
  if (includes(query, ...identities)) return 3;
  return 4;
}
function rankSearch<T>(
  rows: T[],
  query: string,
  identity: (row: T) => unknown[],
) {
  if (!query.trim()) return rows;
  return rows
    .map((row) => ({ row, rank: searchRank(query, ...identity(row)) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ row }) => row);
}
// __ATLAS_BUDGET__
function formatCapacity(r: ComparableAllowance) {
  return shownRange(r.low, r.high, "money");
}
const byAlpha = (x: unknown, y: unknown) =>
  String(x).localeCompare(String(y), "en", { numeric: true });
function sortRows<T, Key>(
  rows: T[],
  sort: Sort<Key>,
  value: (row: T, key: Key) => unknown,
) {
  const [key, dir] = sort;
  return [...rows].sort((a, b) => {
    const x = value(a, key),
      y = value(b, key);
    if (x == null) return y == null ? 0 : 1;
    if (y == null) return -1;
    return typeof x === "number" ? (x - Number(y)) * dir : byAlpha(x, y) * dir;
  });
}
function evidence(r: ComparableAllowance) {
  const sources = withLinks(
    link(r.source, "Evidence"),
    r.methodSource !== r.source && link(r.methodSource, "Method"),
    r.planSource !== r.source && link(r.planSource, "Plan terms"),
  );
  const dates =
    (r.validFrom ? "From " + r.validFrom : "") +
    (r.validThrough ? " through " + r.validThrough : "");
  return (
    titledBasis(r) +
    (dates
      ? "<small>" +
        esc(dates) +
        (r.inactiveAsOf ? " · Not current" : "") +
        "</small>"
      : "") +
    '<details class="inline"><summary>Scope and sources</summary><p>' +
    esc(r.method) +
    "</p><p>" +
    sources +
    "</p></details>"
  );
}
function updateSortAria(attr: string, sort: Sort<string>) {
  for (const button of document.querySelectorAll("button[" + attr + "]")) {
    const current = button.getAttribute(attr) === sort[0];
    if (current)
      button.parentElement?.setAttribute(
        "aria-sort",
        sort[1] === 1 ? "ascending" : "descending",
      );
    else button.parentElement?.removeAttribute("aria-sort");
  }
}
function renderCapacity() {
  if (deferWhileHidden("allowances", renderCapacity)) return;
  renderGuideCapacity();
}
function renderCredits() {
  const body = $("creditBody");
  body.replaceChildren();
  for (const credit of data.credits) {
    const row = body.insertRow();
    const name = row.insertCell();
    name.className = "name";
    const heading = document.createElement("b");
    heading.className = "record-primary";
    heading.append(
      evidenceAnchor(
        planByName.get(credit.plan)?.src,
        credit.plan,
        "plan-name-link",
      ) ?? credit.plan,
    );
    name.append(heading);
    const price = row.insertCell();
    price.className = "num";
    price.textContent = fee(credit.price);
    const value = row.insertCell();
    value.className = "num";
    value.dataset.sortValue = credit.unitRate ? "" : String(credit.value);
    value.append(labeledElement("b", credit.display || money(credit.value)));
    if (credit.unitRate)
      value.append(
        labeledElement(
          "small",
          money(credit.value) + " at add-on rates",
          "rate-period",
        ),
      );
    const kind = row.insertCell();
    kind.className = "more";
    kind.append(
      labeledElement("b", credit.kind),
      document.createElement("br"),
      credit.method,
    );
    const evidence = row.insertCell();
    const terms = evidenceAnchor(credit.source, "Credit terms");
    const method = evidenceAnchor(credit.methodSource, "Method");
    if (terms) evidence.append(terms);
    if (method) evidence.append(terms ? " · " : "", method);
  }
  refreshMobileTable("creditBody");
}
function renderModelOverview() {
  const body = $("overviewBody");
  if (body.querySelector("td.name")) return;

  const configurations = new Map<
    string,
    { name: string; effort: string; modelId: string }
  >();
  const names = new Map<string, string>();
  function add(name: string, effort: string) {
    const modelId = frontierKey(name, "");
    if (!names.has(modelId)) names.set(modelId, name);
    const key = frontierKey(name, effort);
    if (!configurations.has(key))
      configurations.set(key, {
        name: names.get(modelId) ?? name,
        effort,
        modelId,
      });
  }
  for (const rate of data.models) {
    const modelId = frontierKey(rate.name, "");
    if (!names.has(modelId)) names.set(modelId, rate.name);
    if (knownChartEfforts.has(rate.effort)) add(rate.name, rate.effort);
  }
  for (const run of [
    ...data.benchmarkCosts,
    ...data.ramp,
    ...data.deepswe,
    ...data.intelligence51,
    ...gdpPdfResults(),
    ...data.aaTerminalRuns,
    ...data.codingAgentIndex,
  ])
    add(run.model, run.effort);
  for (const [model, effort] of data.terminalTrials)
    add(model, effort[0].toUpperCase() + effort.slice(1));
  const configured = new Set(
    [...configurations.values()].map((r) => r.modelId),
  );
  for (const [id, name] of names) if (!configured.has(id)) add(name, "");

  const workloads = new Map<string, Map<string, string>>();
  for (const row of data.capacity) {
    if (
      !row.workloadModel ||
      row.alternativeTo ||
      row.historicalSnapshot ||
      row.inactiveAsOf ||
      !positive(row.high)
    )
      continue;
    const modelId = frontierKey(row.workloadModel, "");
    const plans = workloads.get(modelId) ?? new Map<string, string>();
    workloads.set(modelId, plans);
    if (!plans.has(row.plan) || row.category !== "modeled")
      plans.set(row.plan, row.category);
  }
  const plansByModel = new Map();
  for (const [modelId, name] of names) {
    const links = [];
    for (const plan of data.catalog) {
      const listed = planListsModel(plan, name);
      const workload = workloads.get(modelId)?.get(plan.name);
      if (!listed && !workload) continue;
      const note =
        !listed && workload === "modeled"
          ? " <small>Modeled workload</small>"
          : "";
      links.push(
        '<div><a href="#plans" data-model-plan="' +
          esc(plan.name) +
          '">' +
          esc(plan.name) +
          "</a>" +
          note +
          "</div>",
      );
    }
    const html =
      links.length > 1
        ? '<details class="inline"><summary>' +
          links.length +
          ' plans</summary><div class="model-plan-links">' +
          links.join("") +
          "</div></details>"
        : links[0] || na;
    plansByModel.set(
      modelId,
      '<td data-sort-value="' + links.length + '">' + html + "</td>",
    );
  }
  const ratings = new Map(
    data.models
      .filter(
        (r) => finite(r.aa) && r.aaSource && knownChartEfforts.has(r.effort),
      )
      .map((r) => [frontierKey(r.name, r.effort), r]),
  );
  body.innerHTML = [...configurations.values()]
    .map(({ name, effort, modelId }) => {
      const scenario = budgetScenario({ workloadModel: name }, effort);
      const cells = Object.keys(plotEvaluations).map((evaluation) => {
        let { score, source, context } = plotScore(scenario, evaluation);
        if (evaluation === "intelligence" && score == null) {
          const rate = ratings.get(frontierKey(name, effort));
          score = rate?.aa;
          source = rate?.aaSource;
        }
        const result = finite(score)
          ? link(
              source,
              score.toFixed(
                ["codingIndex", "atlas"].includes(evaluation) ? 0 : 1,
              ) + (pointScale(evaluation) ? "" : "%"),
            )
          : "";
        return (
          '<td class="num" data-sort-value="' +
          (result ? score : "") +
          '">' +
          (result || na) +
          (result && context && ["codingIndex", "atlas"].includes(evaluation)
            ? "<small>" + esc(context) + "</small>"
            : "") +
          "</td>"
        );
      });
      return (
        '<tr><td class="name"><b>' +
        esc(name) +
        "</b></td><td>" +
        esc(effort || "—") +
        "</td>" +
        plansByModel.get(modelId) +
        cells.join("") +
        "</tr>"
      );
    })
    .join("");
  refreshMobileTable("overviewBody");
}
function renderModels() {
  if (deferWhileHidden("rates", renderModels)) return;
  const route = $("modelRoute").value;
  const query = $("modelSearch").value;
  const filtered = data.models.filter(
    (r) =>
      (!route || r.routeKind === route) &&
      (exactModel
        ? modelKey(r.name) === exactModel
        : includes(query, r.name, r.effort, r.provider, r.routeLabel)),
  );
  const prices = new Map<string, ModelRate & { efforts: Set<string> }>();
  for (const row of filtered) {
    const key = JSON.stringify([
      row.name,
      row.routeKind,
      row.routeLabel,
      row.provider,
      row.input,
      row.cache,
      row.output,
      row.rateSource,
      row.ratesNote,
      row.routerSlug,
    ]);
    if (!prices.has(key)) prices.set(key, { ...row, efforts: new Set() });
    prices.get(key)?.efforts.add(row.effort);
  }
  const ordered = rankSearch(
    sortRows([...prices.values()], modelSort, (r, key) => r[key]),
    query,
    (r) => [r.name, r.provider],
  );
  $("modelBody").innerHTML =
    ordered
      .map((r) => {
        const label =
          r.routeKind === "openrouter"
            ? r.routeLabel
            : (r.routeLabel || r.provider) +
              " · " +
              [...r.efforts].filter(Boolean).join(", ");
        const compareRoutes =
          r.routerSlug && !exactModel
            ? '<button type="button" class="catalog-compare route-compare" data-route-model="' +
              esc(r.name) +
              '" aria-label="Compare pricing routes for ' +
              esc(r.name) +
              '">Compare rates</button>'
            : "";
        const providerRates = link(
          r.rateSource,
          r.routeKind === "openrouter" ? "Endpoint prices" : "Provider rates",
        );
        return (
          '<tr><td class="name"><div class="model-identity"><span>' +
          modelNameLink(r.name, r.routerSlug) +
          "<small>" +
          esc(label) +
          "</small></span>" +
          compareRoutes +
          "</div></td>" +
          '<td class="num">' +
          priceRate(r.input) +
          '</td><td class="num">' +
          priceRate(r.cache) +
          '</td><td class="num">' +
          priceRate(r.output) +
          "</td>" +
          '<td class="more"><details class="inline"><summary>Rate source</summary><p>' +
          providerRates +
          (r.ratesNote ? " · " + esc(r.ratesNote) : "") +
          "</p></details></td></tr>"
        );
      })
      .join("") ||
    '<tr><td colspan="5" class="empty">No matching model prices. Clear the search or choose another pricing route.</td></tr>';
  $("modelCount").textContent = ordered.length + " matching model prices.";
  updateSortAria("data-model-sort", modelSort);
  refreshMobileTable("modelBody");
}
function renderBenchmarkCosts() {
  if (deferWhileHidden("rates", renderBenchmarkCosts)) return;
  const filtered = data.benchmarkCosts.filter((r) =>
    includes($("benchmarkSearch").value, r.model, r.effort),
  );
  const rows = rankSearch(
    sortRows(filtered, benchmarkSort, (r, key) => r[key]),
    $("benchmarkSearch").value,
    (r) => [r.model],
  );
  const linkedCost = (
    n: number | null | undefined,
    src: string | null | undefined,
  ) => (n == null ? na : link(src, measure(n)));
  const indexScore = (r: BenchmarkCost) =>
    r.aaScore == null ? na : link(r.aaSource, r.aaScore.toFixed(1));
  $("benchmarkBody").innerHTML =
    rows
      .map(
        (r) =>
          '<tr><td class="name">' +
          modelNameLink(r.model) +
          "<small>" +
          esc(r.effort) +
          '</small></td><td class="num">' +
          indexScore(r) +
          '</td><td class="num">' +
          linkedCost(r.aaTask, r.aaSource) +
          '</td><td class="num">' +
          linkedCost(r.fcTask, r.fcSource) +
          '</td><td class="num">' +
          (r.pass == null ? na : link(r.fcSource, r.pass.toFixed(1) + "%")) +
          '</td><td class="num">' +
          linkedCost(r.turnCost, r.turnSource) +
          '</td><td class="more">' +
          (r.sampleNote
            ? '<details class="inline"><summary>Measurement notes</summary><p>' +
              esc(r.sampleNote) +
              "</p></details>"
            : na) +
          "</td></tr>",
      )
      .join("") ||
    '<tr><td colspan="7" class="empty">No matching benchmark costs.</td></tr>';
  $("benchmarkCount").textContent =
    rows.length +
    " of " +
    data.benchmarkCosts.length +
    " benchmark configurations.";
  updateSortAria("data-bench-sort", benchmarkSort);
  refreshMobileTable("benchmarkBody");
}
function renderCloud() {
  if (deferWhileHidden("cloud", renderCloud)) return;
  const rows = data.cloud.filter(([title, plans, host, workflow, billing]) =>
    includes($("cloudSearch").value, title, plans, host, workflow, billing),
  );
  window.planIndexViews.renderCloudAgents(
    rankSearch(rows, $("cloudSearch").value, (r) => [r[0]]),
  );
}
function renderPlans() {
  if (deferWhileHidden("plans", renderPlans)) return;
  renderGuideCatalog();
}

function configureMix(preferred: string) {
  const rows =
    preferred === "budget"
      ? [
          ["DeepSeek V4.1 Flash", "Max", 60, 100, 2],
          ["Kimi K3.1 Pro", "Default", 25, 100, 3],
          ["Gemini 4 Hydrogen", "High", 15, 100, 2],
        ]
      : [
          ["GPT-6.2 Sol", "High", 50, 100, 2],
          ["Gemini 4 Neon", "High", 30, 100, 3],
          ["Kimi K3.1 Pro", "Default", 20, 100, 2],
        ];
  const options = [...data.models]
    .filter((r) => [r.input, r.cache, r.output].every(finite))
    .sort((a, b) => byAlpha(a.name, b.name));
  $("mixBody").innerHTML = rows
    .map(([name, effort, pct, input, output], i) => {
      const choices = options
        .map(
          (r) =>
            '<option value="' +
            esc(r.id) +
            '"' +
            (r.name === name && r.effort === effort ? " selected" : "") +
            ">" +
            esc(
              r.name +
                " · " +
                (r.routeKind === "openrouter" ? r.routeLabel : r.effort),
            ) +
            "</option>",
        )
        .join("");
      return (
        '<tr><td><select aria-label="Model and effort for row ' +
        (i + 1) +
        '" class="control model-pick">' +
        choices +
        '</select></td><td data-label="Share %"><input aria-label="Percent share for row ' +
        (i + 1) +
        '" class="control mix-share" type="number" min="0" max="100" value="' +
        pct +
        '"></td><td data-label="Input · M"><input aria-label="Millions of input tokens for row ' +
        (i + 1) +
        '" class="control mix-input" type="number" min="0" step="any" value="' +
        input +
        '"></td><td data-label="Output · M"><input aria-label="Millions of output tokens for row ' +
        (i + 1) +
        '" class="control mix-output-field" type="number" min="0" step="any" value="' +
        output +
        '"></td></tr>'
      );
    })
    .join("");
  renderMix();
}
function safeNumber(el: HTMLInputElement, max = Infinity) {
  return Math.max(0, Math.min(max, Number(el.value) || 0));
}
function renderMix() {
  if (deferWhileHidden("workload", renderMix)) return;
  const cached = safeNumber($("cacheMix"), 100) / 100;
  const budget =
    $("budgetMix").value.trim() === "" ? null : safeNumber($("budgetMix"));
  let total = 0,
    sum = 0;
  const notes = [];
  for (const tr of $("mixBody").rows) {
    const r = modelDb.get(
      workspaceQuery<HTMLSelectElement>(".model-pick", tr).value,
    );
    if (!r || r.input == null || r.cache == null || r.output == null) continue;
    const pct = safeNumber(
      workspaceQuery<HTMLInputElement>(".mix-share", tr),
      100,
    );
    const input = safeNumber(
      workspaceQuery<HTMLInputElement>(".mix-input", tr),
    );
    const output = safeNumber(
      workspaceQuery<HTMLInputElement>(".mix-output-field", tr),
    );
    const contribution =
      (pct / 100) *
      (input * ((1 - cached) * r.input + cached * r.cache) + output * r.output);
    total += contribution;
    sum += pct;
    if (pct) notes.push({ model: r, contribution });
  }
  const balanced = Math.abs(sum - 100) < 0.001;
  $("mixTotal").textContent = balanced ? money(total) + "/mo" : "—";
  const budgetNote = $("mixBudget");
  budgetNote.hidden = balanced && budget === null;
  budgetNote.textContent = balanced
    ? budget === null
      ? ""
      : total === budget
        ? "Matches the budget."
        : money(Math.abs(budget - total)) +
          (total < budget ? " below" : " over") +
          " your " +
          money(budget) +
          " budget."
    : "Model shares total " + sum + "%. Set them to 100% to estimate the bill.";
  $("mixDetail").textContent =
    "Input and output show a full month at each model’s intensity, then get weighted by its share. The starting mix and token counts are editable examples.";
  $("mixNotes").innerHTML = balanced
    ? notes
        .map(
          ({ model, contribution }) =>
            '<div class="mix-breakdown"><span>' +
            link(model.rateSource, model.name + " " + model.effort) +
            "</span><b>" +
            money(contribution) +
            "</b>" +
            '<i aria-hidden="true" style="--share:' +
            (total ? (contribution / total) * 100 : 0) +
            '%"></i></div>',
        )
        .join("") +
      "<p>Uses the listed price bands. Cache writes, long-context premiums and hosted execution fees can add cost.</p>"
    : "";
}

function renderMethods() {
  window.planIndexViews.renderMethods(data.methodology, data.sources);
}

const changeDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
function changeLine(note: IndexData["changes"][number], brief = false) {
  const text =
    '<time datetime="' +
    esc(note.date) +
    '">' +
    esc(changeDay.format(new Date(note.date))) +
    "</time> <b>" +
    esc(note.subject) +
    "</b>" +
    (brief ? "" : " " + esc(note.change));
  return note.plan
    ? '<a href="#plans" data-model-plan="' +
        esc(note.plan) +
        '">' +
        text +
        "</a>"
    : "<span>" + text + "</span>";
}
// The home page shows the last two weeks; Sources keeps the whole log.
function renderChanges() {
  const snapshot = new Date(data.updated).getTime();
  const recent = data.changes.filter(
    (note) => snapshot - new Date(note.date).getTime() <= 14 * 864e5,
  );
  $("recentChanges").hidden = !recent.length;
  $("recentChanges").innerHTML =
    '<span class="recent-changes-label">Recent changes</span>' +
    recent
      .slice(0, 3)
      .map((note) => changeLine(note, true))
      .join("") +
    '<a class="recent-changes-all" href="#sources">All changes</a>';
  $("changeLog").hidden = !data.changes.length;
  $("changeLogList").innerHTML =
    "<li>" +
    data.changes.map((note) => changeLine(note)).join("</li><li>") +
    "</li>";
}

$("findHostedBudget").addEventListener("click", () => {
  $("planSearch").value = "";
  $("budgetMax").value = "";
  $("budgetProvider").value = "";
  updateBudgetModels();
  $("budgetModel").value = "";
  $("budgetPublished").checked = false;
  $("planCloud").checked = true;
  $("planAgent").checked = false;
  $("planCategory").value = "";
  renderPlans();
  renderBudgetExplorer();
});
for (const id of ["budgetMetric", "budgetModel", "budgetPublished"]) {
  $(id).addEventListener("change", renderBudgetExplorer);
}
$("capSearch").addEventListener("input", () => {
  capacityPlanFilter = [];
  renderCapacity();
});
for (const id of ["capType", "capCloud", "capCurrent"])
  $(id).addEventListener("change", renderCapacity);
$("modelSearch").addEventListener("input", () => {
  exactModel = "";
  renderModels();
});
$("modelRoute").addEventListener("change", renderModels);
$("modelBody").addEventListener("click", (event) => {
  const button =
    eventElement(event)?.closest<HTMLButtonElement>("[data-route-model]");
  if (!button?.dataset.routeModel) return;
  exactModel = modelKey(button.dataset.routeModel);
  $("modelSearch").value = button.dataset.routeModel;
  $("modelRoute").value = "";
  renderModels();
  $("modelSearch").focus({ preventScroll: true });
});
$("benchmarkSearch").addEventListener("input", renderBenchmarkCosts);
$("cloudSearch").addEventListener("input", renderCloud);
for (const id of [
  "planSearch",
  "budgetMax",
  "planCategory",
  "planCloud",
  "planAgent",
]) {
  $(id).addEventListener(
    ["planSearch", "budgetMax"].includes(id) ? "input" : "change",
    () => {
      renderPlans();
      renderBudgetExplorer();
    },
  );
}
$("tierMeasure").addEventListener("click", (event) => {
  const button = eventElement(event)?.closest<HTMLElement>(
    "[data-tier-measure]",
  );
  if (!button) return;
  setTierMeasure(button.dataset.tierMeasure);
  renderTierChart();
});
// A bar opens its plan in the list below, with its sources unfolded.
$("tierGroups").addEventListener("click", (event) => {
  const name =
    eventElement(event)?.closest<HTMLElement>("[data-tier-plan]")?.dataset
      .tierPlan;
  if (!name) return;
  $("planSearch").value = name;
  $("budgetMax").value = "";
  $("planCategory").value = "";
  $("planCloud").checked = false;
  $("planAgent").checked = false;
  renderPlans();
  renderBudgetExplorer();
  $("planBody").closest(".tablebox")?.scrollIntoView({ block: "nearest" });
});
$("planBudgets").addEventListener("click", (event) => {
  const chip = eventElement(event)?.closest<HTMLElement>("[data-plan-budget]");
  if (!chip) return;
  $("budgetMax").value = chip.dataset.planBudget ?? "";
  renderPlans();
  renderBudgetExplorer();
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-sort]",
))
  button.addEventListener("click", () => {
    const key = button.dataset.sort as keyof CapacityRow;
    capSort = [key, capSort[0] === key ? -capSort[1] : key === "high" ? -1 : 1];
    renderCapacity();
  });
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-model-sort]",
))
  button.addEventListener("click", () => {
    const key = button.dataset.modelSort as keyof ModelRate;
    modelSort = [
      key,
      modelSort[0] === key
        ? -modelSort[1]
        : key === "aa" || key === "arena"
          ? -1
          : 1,
    ];
    renderModels();
  });
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-bench-sort]",
))
  button.addEventListener("click", () => {
    const key = button.dataset.benchSort as keyof BenchmarkCost;
    benchmarkSort = [
      key,
      benchmarkSort[0] === key
        ? -benchmarkSort[1]
        : ["aaScore", "pass"].includes(key)
          ? -1
          : 1,
    ];
    renderBenchmarkCosts();
  });
$("mixBody").addEventListener("input", renderMix);
$("budgetMix").addEventListener("input", renderMix);
$("cacheMix").addEventListener("input", renderMix);
$("generalMix").addEventListener("click", () => configureMix("mixed"));
$("kimiMix").addEventListener("click", () => configureMix("budget"));
// __ATLAS_NAVIGATION__
// __ATLAS_COMPARATOR__
// __ATLAS_DECIDE__
// __ATLAS_BENCHMARKS__
// __ATLAS_SELECT__
$("openDockPicker").addEventListener("click", () => openComparePicker());
setupMobileTables();
for (const [name, harness, score, source] of data.benchRows) {
  const slug = data.openRouterSlugs[modelKey(name.split(" · ")[0])];
  const row = $("benchBody").insertRow();
  const title = row.insertCell();
  const heading = document.createElement("b");
  heading.className = "record-primary";
  heading.append(
    (slug && evidenceAnchor("https://openrouter.ai/" + slug, name)) || name,
  );
  title.append(heading);
  if (!slug) {
    const directory = evidenceAnchor(
      "https://openrouter.ai/models",
      "OpenRouter directory",
    );
    if (directory) title.append(directory);
  }
  row.insertCell().textContent = harness;
  const result = row.insertCell();
  result.className = "num";
  result.textContent = score.toFixed(1) + "%";
  const sourceLink = evidenceAnchor(
    source,
    source.includes("/models/") ? "Model card" : "Leaderboard",
  );
  if (sourceLink) row.insertCell().append(sourceLink);
  else row.insertCell();
}
refreshMobileTable("benchBody");
function renderRepositoryRuns() {
  if (deferWhileHidden("rates", renderRepositoryRuns)) return;
  const id = $("repositoryBenchmark").value === "ramp" ? "ramp" : "deepswe";
  const method =
    id === "ramp"
      ? "500 tasks per model using the provider’s coding agent."
      : "113 tasks. Datacurve reports scored attempts in mini-swe-agent. Additional pass rates link to the publisher and identify the tested effort.";
  $("repositoryMethod").innerHTML =
    method +
    " " +
    link(data.sources[id], "Leaderboard") +
    (id === "ramp"
      ? " · " + link(data.sources.rampResults, "Per-task results")
      : "");
  $("repositoryBody").innerHTML = data[id]
    .map(
      (r) =>
        "<tr><td>" +
        modelNameLink(r.model) +
        "</td><td>" +
        esc(r.effort) +
        "</td><td>" +
        esc(r.harness || "Unreported") +
        "</td><td>" +
        link(
          r.source || data.sources[id],
          repositoryPercent(r).toFixed(1) + "%",
        ) +
        "<small>" +
        esc(r.publisher || r.passed + " / " + r.attempts + " attempts") +
        (r.samples ? " · " + r.samples + " samples" : "") +
        "</small></td><td>" +
        (r.costPerAttempt == null ? "—" : measure(r.costPerAttempt)) +
        "</td></tr>",
    )
    .join("");
  refreshMobileTable("repositoryBody");
}
$("repositoryBenchmark").addEventListener("change", renderRepositoryRuns);
$("planCategory").insertAdjacentHTML(
  "beforeend",
  distinct(data.catalog.map((r) => r.cat))
    .sort(byAlpha)
    .map((c) => "<option>" + esc(c) + "</option>")
    .join(""),
);
renderCredits();
renderChanges();
configureMix("mixed");
renderMethods();

// __ATLAS_URL_STATE__
startGuide();
