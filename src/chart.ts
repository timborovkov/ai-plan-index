let share = 1;
let usageMetric = stages.findIndex((stage) => stage.id === "base");
let usageIncludesResets = false;

const usageEvidenceLabels = {
  aa: "Artificial Analysis Index",
  frontier: "FrontierCode",
  t3: "T3 Code",
};
const usageTickPositions = [0, 25, 50, 75, 100];
const comparisonEvidencePriority = (row: ComparableAllowance) =>
  row.projectionBasis === "effort-transfer"
    ? 5
    : row.projectionBasis === "subscription-value-ratio"
      ? 1.5
      : row.id === "sol"
        ? -1
        : row.historicalSnapshot
          ? 3
          : row.category === "published"
            ? 0
            : row.category === "observed"
              ? 1
              : 2;

function frontierKey(
  model: string | null | undefined,
  effort: string | null | undefined,
) {
  // AA omits the initial 1.0 suffix on these two Muse releases.
  const aliases: Record<string, string> = {
    "Muse Wonder 1.0": "Muse Wonder",
    "Muse Ember 1.0": "Muse Ember",
  };
  return (
    modelKey((aliases[model ?? ""] || model || "").replace(/^Claude\s+/i, "")) +
    "/" +
    (effort ?? "").toLowerCase()
  );
}

const estimateCount = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
});
const chartEfforts = [
  "Reasoning",
  "Low",
  "Medium",
  "High",
  "Xhigh",
  "Max",
  "Default",
  "Non-reasoning",
  "None",
  "Max + fallback",
];
// High breaks ties when equally many plans have usable evidence.
const knownChartEfforts = new Set(chartEfforts);
const preferredEfforts = [
  "High",
  "Medium",
  "Xhigh",
  "Low",
  "Max",
  "Default",
  "Non-reasoning",
  "None",
  "Max + fallback",
  "Reasoning",
];
function closestEfforts(target: string) {
  const ordered = ["Low", "Medium", "High", "Xhigh", "Max"];
  const distance = (effort: string) =>
    effort === target
      ? 0
      : ordered.includes(target) && ordered.includes(effort)
        ? Math.abs(ordered.indexOf(effort) - ordered.indexOf(target))
        : Infinity;
  return [...preferredEfforts].sort((a, b) => distance(a) - distance(b));
}
function shownRange(
  low: number | null | undefined,
  high: number | null | undefined,
  format: Format,
) {
  if (!finite(low) || !finite(high)) return "—";
  const start = formats[format](low);
  const end = formats[format](high);
  return start === end ? start : start + "–" + end;
}

function allowanceMatches(
  row:
    | Pick<
        ComparableAllowance,
        "fixedAllowance" | "projectionBasis" | "sampleEffort"
      >
    | null
    | undefined,
  effort: string | null | undefined,
) {
  return Boolean(
    row &&
      (row.fixedAllowance ||
        row.projectionBasis === "subscription-value-ratio" ||
        row.projectionBasis === "effort-transfer" ||
        (effort && row.sampleEffort === effort)),
  );
}
function planAllowanceRows(name: string) {
  return data.capacity.filter((row) => row.plan === name);
}
function allowanceGap(row: ComparableAllowance, effort: string | undefined) {
  const samples = planAllowanceRows(row.plan ?? "").filter(
    (r) =>
      positive(r.low) &&
      (!r.historicalSnapshot || r.id === "sol") &&
      frontierKey(r.workloadModel, "") === frontierKey(row.workloadModel, ""),
  );
  const efforts = chartEfforts.filter((level) =>
    samples.some((r) => r.sampleEffort === level),
  );
  const coverage = efforts.length
    ? "estimates at " + efforts.join(" and ")
    : "sample effort unreported";
  return (
    "No " + effort + "-effort allowance estimate for this model · " + coverage
  );
}
// Only named models from the plan's own listing may supply a score-only fallback.
const listedBenchModels = [
  ...new Set(
    [
      ...data.benchmarkCosts,
      ...data.ramp,
      ...data.deepswe,
      ...data.aaTerminalRuns,
      ...data.codingAgentIndex,
      ...data.terminalTrials.map((r) => ({ model: r[0] })),
    ].map((r) => r.model),
  ),
].sort((a, b) => b.length - a.length);
function planListsModel(plan: Plan, model: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/[- ]+/g, " ");
  const canonical: Record<string, string> = {
    "Muse Wonder": "Muse Wonder 1.0",
    "Muse Ember": "Muse Ember 1.0",
  };
  const name = normalize((canonical[model] || model).replace(/^Claude /i, ""));
  const listing = normalize(plan.models);
  for (
    let start = listing.indexOf(name);
    start >= 0;
    start = listing.indexOf(name, start + name.length)
  ) {
    const before = listing.slice(0, start);
    const after = listing.slice(start + name.length);
    if (
      !/[a-z0-9.]$/.test(before) &&
      /^(?:$|[,;/]| and | in | on | with | under | via | \/ )/.test(after)
    )
      return true;
  }
  return false;
}
function listedScoreRows(plan: Plan): ComparableAllowance[] {
  return listedBenchModels
    .filter((model) => planListsModel(plan, model))
    .map((model) => ({
      plan: plan.name,
      workloadModel: model,
      model,
      source: plan.feature || plan.src,
      basis: "Plan listing · allowance unverified",
      category: "unknown",
      listing: plan.models,
    }));
}

function comparisonCandidates(
  plan: Plan,
  includeResets = false,
): ComparableAllowance[] {
  const allowance = planAllowanceRows(plan.name).filter(
    (r) => !r.historicalSnapshot || r.id === "sol" || includeResets,
  );
  const meteredModels = plan.metered
    ? data.capacity
        .filter((r) => r.plan === plan.name && r.metered)
        .map((r) => ({
          plan: r.plan,
          model: r.model,
          workloadModel: r.workloadModel,
          source: r.planSource,
          basis: "Pay as you go",
        }))
    : [];
  return [...allowance, ...meteredModels, ...listedScoreRows(plan)];
}
function comparisonRow(
  plan: Plan,
  coverage: (row: ComparableAllowance) => number,
  includeResets = false,
  effort = "High",
  candidates = comparisonCandidates(plan, includeResets),
) {
  // Coverage is based on the selected metric, never on the size of a score or quota.
  const ranked = candidates.map((row) => ({ row, coverage: coverage(row) }));
  ranked.sort(
    (a, b) =>
      b.coverage - a.coverage ||
      Number(allowanceMatches(b.row, effort)) -
        Number(allowanceMatches(a.row, effort)) ||
      (includeResets
        ? Number(positive(b.row.reset)) - Number(positive(a.row.reset))
        : 0) ||
      Number(positive(b.row.low)) - Number(positive(a.row.low)) ||
      comparisonEvidencePriority(a.row) - comparisonEvidencePriority(b.row),
  );
  return ranked[0]?.row;
}

function monthlyTurnEstimate(
  row: ComparableAllowance | null | undefined,
  coding: BenchmarkCost | null | undefined,
  effort: string,
): [number, number, number] | null {
  const turnCost = coding?.turnCost;
  if (
    !row ||
    (!allowanceMatches(row, effort) &&
      row.turnProjectionBasis !== "token-mix") ||
    row.metered ||
    row.taskCostComparable === false ||
    !finite(row.low) ||
    !positive(row.high) ||
    !finite(row.high) ||
    !positive(turnCost)
  )
    return null;
  const reset = usageIncludesResets ? row.reset || 0 : 0;
  return [
    ((row.low + reset) * share) / turnCost,
    ((row.high + reset) * share) / turnCost,
    (reset * share) / turnCost,
  ];
}

function usageChartValues(
  plan: Plan,
  row: ComparableAllowance | undefined,
  metric: UsageMetric,
  coding: BenchmarkCost | null | undefined,
  effort: string,
): [number | null, number | null, number] {
  const missing: [null, null, number] = [null, null, 0];
  if (metric === "turns")
    return monthlyTurnEstimate(row, coding, effort) || missing;
  if (metric === "price")
    return plan.metered ? missing : [plan.price, plan.price, 0];
  if (metric === "coding")
    return finite(coding?.pass) ? [coding.pass, coding.pass, 0] : missing;
  if (row?.low == null || row.high == null) return missing;

  const low = row.low * share;
  const high = row.high * share;
  const reset = (row.reset || 0) * share;
  if (metric === "base") return [low, high, 0];
  if (metric === "reset") return [low + reset, high + reset, reset];

  const price = plan.metered ? null : plan.price;
  if (metric === "solveCost" && price == null) return missing;

  if (
    !allowanceMatches(row, effort) ||
    !coding ||
    row.taskCostComparable === false
  )
    return missing;
  if (metric === "solved" && coding.pass === 0 && positive(coding.fcTask))
    return [0, 0, 0];
  const scoreAdjusted =
    positive(coding.pass) && finite(coding.fcTask)
      ? coding.fcTask / (coding.pass / 100)
      : null;
  const divisor = {
    aa: coding.aaTask,
    frontier: coding.fcTask,
    solved: scoreAdjusted,
    solveCost: scoreAdjusted,
  }[metric];
  if (!finite(divisor) || divisor <= 0 || high <= 0) return missing;
  const extra = usageIncludesResets ? reset : 0;
  if (metric === "solveCost") {
    return low + extra > 0 && price != null
      ? [
          (price * divisor) / (high + extra),
          (price * divisor) / (low + extra),
          0,
        ]
      : missing;
  }
  return [(low + extra) / divisor, (high + extra) / divisor, extra / divisor];
}

function usageAxisMaximum(value: number) {
  const exponent = 10 ** Math.floor(Math.log10(value));
  const rounded = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(
    (factor) => factor * exponent >= value,
  );
  return (rounded ?? 10) * exponent;
}

function usageAxisLabel(value: number, format: Format) {
  if (format === "percent") return int.format(value) + "%";
  if (!value) return "0";
  if (format === "ratio" && value < 1)
    return Number((value * 100).toPrecision(2)) + "¢";
  if (value >= 1000)
    return (
      (format === "count" ? "" : "$") + Number((value / 1000).toFixed(2)) + "k"
    );
  return format === "count"
    ? int.format(value)
    : money(Number(value.toPrecision(3)));
}

function usageChartEvidence(
  plan: Plan,
  row: ComparableAllowance | undefined,
  metric: UsageMetric,
  available: boolean,
  coding: BenchmarkCost | null | undefined,
  level: string,
): [string, string | null | undefined, string] {
  if (metric === "coding")
    return finite(coding?.pass)
      ? [coding.effort + " effort", coding.fcSource, "FrontierCode"]
      : [
          "No score at " + level + " effort",
          data.sources.frontier,
          "FrontierCode",
        ];
  if (!available) {
    const credits =
      metric === "base" &&
      row?.display &&
      data.credits.find((item) => item.plan === plan.name && item.unitRate);
    if (credits)
      return [
        money(credits.value) + " at add-on rates · API conversion unpublished",
        credits.source,
        "Credit terms",
      ];
    if (
      row &&
      positive(row.low) &&
      !allowanceMatches(row, level) &&
      !["price", "base", "reset"].includes(metric)
    )
      return [allowanceGap(row, level), row.source, "Allowance evidence"];
    const label = plan.metered
      ? "Metered API"
      : metric === "price"
        ? "Check provider price"
        : !row
          ? "No verified allowance"
          : row.low == null || row.high == null
            ? row.basis || "Allowance unpublished"
            : row.taskCostComparable === false
              ? "Allowance uses different API rates"
              : "No matching cost at " + level + " effort";
    return [label, plan.src, "Plan terms"];
  }
  if (metric === "price") {
    return [
      plan.billingUnit === "seat" ? "Per seat" : "Listed monthly fee",
      plan.src,
      "Plan terms",
    ];
  }

  const effort = " · " + level;
  if (!row) return ["No verified allowance", plan.src, "Plan terms"];
  switch (metric) {
    case "reset":
      return row.reset
        ? [
            "+" + moneyRounded(row.reset * share) + " in observed resets",
            row.resetSource || row.source,
            "Evidence",
          ]
        : ["Base allowance", row.source, "Evidence"];
    case "aa":
      if (coding?.aaTask)
        return [
          measure(coding?.aaTask) + " API / task" + effort,
          coding?.aaSource || row.source,
          "Evidence",
        ];
      break;
    case "frontier":
      if (coding?.fcTask)
        return [
          measure(coding.fcTask) + " / attempt" + effort,
          coding.aaSource || coding.fcSource || row.source,
          "Evidence",
        ];
      break;
    case "solved":
    case "solveCost":
      if (finite(coding?.pass))
        return [
          int.format(coding.pass) + "% benchmark score" + effort,
          coding?.fcSource || row.source,
          "Evidence",
        ];
      break;
    case "turns":
      if (coding?.turnCost)
        return [
          measure(coding?.turnCost) + " API / turn" + effort,
          coding?.turnSource || row.source,
          "Evidence",
        ];
      break;
  }
  const basis =
    row.id === "sol"
      ? "Scaled from Pro 100 · Nov 27"
      : row.historicalSnapshot
        ? "Historical estimate"
        : row.basis || "Estimated usage";
  return [
    basis + (row.sampleEffort ? " · " + row.sampleEffort + " allowance" : ""),
    row.source,
    "Evidence",
  ];
}

function usageChartMark(
  low: number | null,
  high: number | null,
  reset: number,
  maximum: number,
  color: string,
) {
  if (!finite(high))
    return '<div class="chart-mark is-unavailable" aria-hidden="true"></div>';
  const fill = maximum > 0 ? (high / maximum) * 100 : 0;
  const range = high > 0 ? ((high - (low ?? 0)) / high) * 100 : 0;
  const extra = high > 0 ? (reset / high) * 100 : 0;
  const hatch =
    range > 0
      ? '<span class="chart-hatch" style="width:' +
        range +
        "%;inset-inline-end:" +
        extra +
        '%"></span>'
      : "";
  const supplement =
    extra > 0
      ? '<span class="chart-hatch chart-reset" style="width:' +
        extra +
        '%"></span>'
      : "";
  return (
    '<div class="chart-mark" aria-hidden="true"><div class="chart-track"><span class="chart-fill" style="--bar-width:' +
    fill +
    "%;--bar-color:" +
    color +
    ';">' +
    hatch +
    supplement +
    "</span></div></div>"
  );
}

const chartPalette = ["slate", "rust", "blue", "teal", "ochre", "plum"];
function planInk(name: string) {
  const family = /^(ChatGPT|OpenAI)/i.test(name)
    ? "slate"
    : /^(Claude|Anthropic)/i.test(name)
      ? "rust"
      : /^Google/i.test(name)
        ? "blue"
        : /^(X \/ Cursor|Cursor|Grok|xAI)/i.test(name)
          ? "teal"
          : null;
  const hash = Array.from(name).reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0,
  );
  return (
    "var(--series-" + (family || chartPalette[hash % chartPalette.length]) + ")"
  );
}

let scoreSelection = "";
// Point highlights are independent of the plan's model/effort defaults.
let scoreHighlights: Map<string, [string, string, string]> | null = null;
let scoreFocus = "";
let plottedScorePoints: ScorePoint[] = [];
const scorePointKey = (point: PointIdentity) =>
  JSON.stringify([point.plan.name, frontierKey(point.model, point.effort)]);
function restoreScoreHighlights(value: string) {
  let entries: unknown;
  try {
    entries = JSON.parse(value);
  } catch {
    return;
  }
  if (!Array.isArray(entries)) return;
  scoreHighlights = new Map();
  for (const entry of entries.slice(0, 200)) {
    if (!Array.isArray(entry) || entry.length !== 3) continue;
    const [name, model, effort] = entry;
    const plan = planByName.get(name);
    if (!plan || typeof model !== "string" || typeof effort !== "string")
      continue;
    const matched = comparisonModels(plan).find(
      (m) => frontierKey(m, "") === frontierKey(model, ""),
    );
    if (matched && new Set(modelEfforts(plan, matched)).has(effort))
      scoreHighlights?.set(scorePointKey({ plan, model: matched, effort }), [
        name,
        matched,
        effort,
      ]);
  }
}
function toggleScoreHighlight(point: ScorePoint) {
  const key = scorePointKey(point);
  if (scoreHighlights?.has(key)) {
    scoreHighlights?.delete(key);
    if (scoreFocus === key)
      scoreFocus =
        [...(scoreHighlights?.keys() ?? [])].findLast((id) =>
          plottedScorePoints.some((p) => scorePointKey(p) === id),
        ) || "";
  } else {
    scoreHighlights?.set(key, [point.plan.name, point.model, point.effort]);
    scoreFocus = key;
  }
  refreshScoreHighlights();
  const focused = plottedScorePoints.find(
    (p) => scorePointKey(p) === scoreFocus,
  );
  if (focused) {
    selectScorePoint(focused.plan.name, focused);
    previewScorePoint(focused);
  } else {
    hideScorePreview();
    scoreFigure
      .querySelector<HTMLElement>(".score-crosshair")
      ?.setAttribute("hidden", "");
  }
}
function refreshScoreHighlights() {
  const visible = plottedScorePoints.filter((p) =>
    scoreHighlights?.has(scorePointKey(p)),
  );
  scoreFigure.classList.toggle("has-highlights", visible.length > 0);
  for (const button of scoreFigure.querySelectorAll<HTMLElement>(
    "button[data-point-key]",
  )) {
    const selected = scoreHighlights?.has(button.dataset.pointKey ?? "");
    button.setAttribute("aria-pressed", String(selected));
    button.closest(".score-dot")?.classList.toggle("active", selected);
  }
  for (const button of scoreFigure.querySelectorAll<HTMLElement>(
    ".variant-coverage [data-level-plan]",
  )) {
    button.setAttribute(
      "aria-pressed",
      String(
        scoreHighlights?.has(
          scorePointKey({
            plan: { name: button.dataset.levelPlan },
            model: button.dataset.levelModel,
            effort: button.dataset.level,
          }),
        ),
      ),
    );
  }
  for (const line of scoreFigure.querySelectorAll<HTMLElement>(
    ".level-trails polyline",
  )) {
    line.classList.toggle(
      "highlighted",
      visible.some(
        (p) => line.dataset.series === p.plan.name + " · " + p.model,
      ),
    );
  }
  const chips = scoreFigure.querySelector("#scoreHighlights");
  if (chips)
    chips.innerHTML =
      [...(scoreHighlights ?? [])]
        .map(([key, [name, model, effort]]) => {
          const point = plottedScorePoints.find(
            (p) => scorePointKey(p) === key,
          );
          const axis = plotAxis(
            point?.metric ?? "",
            plotEvaluations[$("plotBenchmark").value].unit,
          );
          return (
            '<div class="point-chip' +
            (point ? "" : " is-unavailable") +
            '" style="--point-color:' +
            planInk(name) +
            '"><button type="button" data-inspect-point="' +
            esc(key) +
            '"' +
            (point ? "" : " disabled") +
            '><span class="pinned-identity"><strong>' +
            esc(model.replace(/^Claude\s+/i, "") + " " + effort) +
            "</strong><small>" +
            esc(name) +
            "</small></span>" +
            (point
              ? '<span class="pinned-metric"><small>Score</small><strong>' +
                esc(point.scoreText) +
                '</strong></span><span class="pinned-metric"><small>' +
                esc(
                  point.metric === "subscriptionCost"
                    ? "Est. cost / task"
                    : point.metric === "attemptCost"
                      ? "API / attempt"
                      : axis.label.replace(/ \(log scale\)/, ""),
                ) +
                "</small><strong>" +
                esc(budgetRange([point.low, point.high], axis.format)) +
                "</strong></span>"
              : '<span class="pinned-missing">Unavailable for this view</span>') +
            '</button><button type="button" data-remove-point="' +
            esc(key) +
            '" aria-label="' +
            esc("Unselect " + name + ", " + model + " " + effort) +
            '"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button></div>'
          );
        })
        .join("") ||
      '<span class="selection-hint">Select points to compare models and levels.</span>';
  const clear = scoreFigure.querySelector<HTMLButtonElement>(
    "#clearScoreHighlights",
  );
  if (clear) clear.disabled = !scoreHighlights?.size;
  positionScoreLabels();
}
function hideScorePreview() {
  const peek = scoreFigure.querySelector<HTMLElement>("#scorePeek");
  if (peek) peek.hidden = true;
  scoreFigure
    .querySelector<HTMLElement>(".score-crosshair")
    ?.setAttribute("hidden", "");
}
function previewScorePoint(point: ScorePoint) {
  const peek = scoreFigure.querySelector<HTMLElement>("#scorePeek");
  if (!peek) return;
  peek.hidden = false;
  peek.dataset.horizontal = (point.x ?? 0) > 50 ? "left" : "right";
  peek.dataset.vertical = (point.y ?? 0) < 50 ? "top" : "bottom";
  const axis = plotAxis(
    point.metric,
    plotEvaluations[$("plotBenchmark").value].unit,
  );
  peek.innerHTML =
    '<span class="peek-model"><strong>' +
    esc(point.model.replace(/^Claude\s+/i, "") + " " + point.effort) +
    "</strong><small>" +
    esc(point.plan.name) +
    "</small></span><span><strong>" +
    esc(point.scoreText) +
    "</strong><small>Score</small></span><span><strong>" +
    esc(budgetRange([point.low, point.high], axis.format)) +
    "</strong><small>" +
    esc(
      point.metric === "subscriptionCost"
        ? "Estimated / task"
        : point.metric === "attemptCost"
          ? "API / attempt"
          : axis.label.replace(/ \(log scale\)/, ""),
    ) +
    "</small></span>";
  const crosshair = scoreFigure.querySelector<HTMLElement>(".score-crosshair");
  if (crosshair) {
    crosshair.hidden = false;
    const area = scoreFigure.querySelector<HTMLElement>(".score-area");
    area?.style.setProperty("--selected-x", point.x + "%");
    area?.style.setProperty("--selected-y", point.y + "%");
    area?.style.setProperty("--selected-color", planInk(point.plan.name));
  }
}

let scoreRank = "score";
let scorePoints: ScorePoint[] = [];
let scoreUnavailable: UnavailableScore[] = [];
let scoreValuePick: ReturnType<typeof valueRecommendation<ScorePoint>> = null;
const scoreChoices = new Map<string, ScoreChoice>();
let resolvedScoreChoices = new Map<string, ScoreChoice>();
const scoreFigure = $("scoreFigure");
const repositoryRuns: Record<string, Map<string, RepositoryRun>> = {
  ramp: new Map(
    data.ramp.map((run) => [frontierKey(run.model, run.effort), run]),
  ),
  deepswe: new Map(
    data.deepswe.map((run) => [frontierKey(run.model, run.effort), run]),
  ),
};
const codingIndexSource =
  "https://artificialanalysis.ai/methodology/coding-agents-benchmarking/";
const codingIndexRuns = new Map<string, CodingAgentRun[]>();
for (const run of data.codingAgentIndex) {
  const key = frontierKey(run.model, run.effort);
  if (!codingIndexRuns.has(key)) codingIndexRuns.set(key, []);
  codingIndexRuns.get(key)?.push(run);
}
function codingAgentRun(item: { model: string; effort: string }) {
  const runs = codingIndexRuns.get(frontierKey(item.model, item.effort)) || [];
  // Reference harness is explicit, not whichever agent achieved the best score.
  const reference = /^GPT-/.test(item.model)
    ? "Codex"
    : /^(Claude |Opus |Sonnet |Haiku |Fable )/.test(item.model)
      ? "Claude Code"
      : /^Gemini /.test(item.model)
        ? "Antigravity CLI"
        : /^Grok /.test(item.model)
          ? "Grok Build"
          : /^Muse /.test(item.model)
            ? "Muse Code"
            : /^Mistral /.test(item.model)
              ? "Mistral Vibe"
              : /^Kimi /.test(item.model)
                ? "Kimi Code CLI"
                : /^GLM-/.test(item.model)
                  ? "ZCode"
                  : /^DeepSeek /.test(item.model)
                    ? "DeepSeek Harness"
                    : null;
  return (
    runs.find((r) => r.harness === reference) ||
    (runs.length === 1 ? runs[0] : null)
  );
}
const plotEvaluations: Record<
  string,
  { name: string; axis: string; unit: string; source: string }
> = {
  codingIndex: {
    name: "AA Coding Agent Index v2.1",
    axis: "Coding Index points",
    unit: "benchmark attempts",
    source: codingIndexSource,
  },
  atlas: {
    name: "SWE-Atlas-QnA-AA",
    axis: "Repository understanding score",
    unit: "full-credit task equivalents",
    source: codingIndexSource,
  },
  ramp: {
    name: "Ramp SWE-Bench v2.1",
    axis: "Ramp task pass rate",
    unit: "resolved tasks",
    source: data.sources.ramp,
  },
  deepswe: {
    name: "DeepSWE v1.1",
    axis: "DeepSWE pass@1",
    unit: "resolved tasks",
    source: data.sources.deepswe,
  },
  frontier: {
    name: "FrontierCode-AA 2.0",
    axis: "Repository coding score",
    unit: "full-credit task equivalents",
    source: data.sources.frontierBenchmark,
  },
  terminal: {
    name: "Terminal-Bench 4.1",
    axis: "Trials resolved",
    unit: "resolved tasks",
    source: data.sources.terminalSource,
  },
  intelligence: {
    name: "AA Intelligence Index",
    axis: "Intelligence Index points",
    unit: "weighted task attempts",
    source: data.sources.aa,
  },
};
const plotNumber = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 3,
});
function repositoryPercent(run: RepositoryRun) {
  return run.reportedPercent ?? (100 * (run.passed ?? 0)) / (run.attempts ?? 0);
}
function plotScore(
  item: Pick<ScoreScenario, "model" | "effort"> & Partial<ScoreScenario>,
  evaluation: string,
): ScoreResult {
  if (evaluation === "codingIndex" || evaluation === "atlas") {
    const run = codingAgentRun(item);
    return run
      ? {
          score:
            evaluation === "codingIndex" ? run.score : run.components.atlas,
          source: run.source,
          context: [run.harness, run.settings].filter(Boolean).join(" · "),
          cost: evaluation === "codingIndex" ? run.costPerTask : null,
          components: run.components,
          precision: run.precision,
        }
      : {};
  }
  if (repositoryRuns[evaluation]) {
    const run = repositoryRuns[evaluation].get(
      frontierKey(item.model, item.effort),
    );
    return run
      ? {
          score: repositoryPercent(run),
          source: run.source || plotEvaluations[evaluation].source,
          context: [run.publisher, run.harness].filter(Boolean).join(" · "),
          cost: run.costPerAttempt,
        }
      : {};
  }
  if (evaluation === "terminal")
    return {
      score: item.resolved,
      source: item.terminal?.source,
      context: item.terminal?.harness,
      cost: item.terminal?.costPerTrial,
    };
  if (evaluation === "intelligence")
    return {
      score: item.intelligence,
      source: item.benchmark?.aaSource,
      cost: item.benchmark?.aaTask,
    };
  return {
    score: item.benchmark?.pass,
    source: item.benchmark?.fcSource,
    cost: item.benchmark?.fcTask,
  };
}
function scoreAllowanceCandidates(plan: Plan): ComparableAllowance[] {
  const rows: ComparableAllowance[] = [
    ...data.subscriptionProjections.filter((row) => row.plan === plan.name),
    ...comparisonCandidates(plan),
  ];
  if (!$("allowEffortEstimates").checked) return rows;
  // Transfer only the same model's API-valued allowance. Never transfer a score,
  // benchmark cost, model identity, incompatible rate basis or unknown allowance.
  const transfers = rows
    .filter(
      (row) =>
        row.sampleEffort &&
        !row.fixedAllowance &&
        !row.projectionBasis &&
        !row.metered &&
        row.taskCostComparable !== false &&
        positive(row.low) &&
        finite(row.high) &&
        ["observed", "modeled"].includes(row.category ?? "") &&
        (!row.historicalSnapshot || row.id === "sol"),
    )
    .map((row) => ({
      ...row,
      projectionBasis: "effort-transfer" as const,
      transferEffort: row.sampleEffort,
      sampleEffort: null,
      scenarioEffort: null,
      category: "modeled",
      basis: "Allowance extrapolated from " + row.sampleEffort,
      transferBasis: row.basis,
    }));
  return [...rows, ...transfers];
}
function comparisonModels(plan: Plan) {
  return [
    ...new Map(
      scoreAllowanceCandidates(plan)
        .filter((row) => row.workloadModel)
        .map((row) => [
          frontierKey(row.workloadModel, ""),
          row.workloadModel.replace(/^Claude\s+/i, ""),
        ]),
    ).values(),
  ];
}
function modelEfforts(plan: Plan, model: string) {
  const same = (name: string) =>
    name && frontierKey(name, "") === frontierKey(model, "");
  const levels = new Set(
    scoreAllowanceCandidates(plan)
      .filter((row) => same(row.workloadModel))
      .map((row) => row.sampleEffort),
  );
  for (const effort of chartEfforts) {
    const key = frontierKey(model, effort);
    if (
      codingAgentRun({ model, effort }) ||
      budgetBenchmarks.has(key) ||
      terminalByEffort.has(key) ||
      Object.values(repositoryRuns).some((runs) => runs.has(key))
    )
      levels.add(effort);
  }
  return chartEfforts.filter((effort) => levels.has(effort));
}
// Auto is a capability choice, independent of quota, x-axis or current benchmark.
// Prefer High within the chosen model when measured; effort names across vendors
// are not equivalent compute budgets.
const automaticScoreChoices = new Map<
  string,
  { model?: string; effort: string }
>();
function effectiveScoreChoice(plan: Plan, override?: ScoreChoice) {
  const manual = override || scoreChoices.get(plan.name) || {};
  const key = plan.name + "\0" + (manual.model || "");
  if (!automaticScoreChoices.has(key)) {
    const models = manual.model ? [manual.model] : comparisonModels(plan);
    const ranked = models
      .map((model) => {
        const runs = chartEfforts
          .map((effort) => codingAgentRun({ model, effort }))
          .filter(present);
        return {
          model,
          runs,
          peak: Math.max(-1, ...runs.map((r) => r.score)),
          high: runs.find((r) => r.effort === "High")?.score ?? -1,
        };
      })
      .sort((a, b) => b.peak - a.peak || b.high - a.high);
    const best = ranked[0];
    const levels = best?.runs.length
      ? best.runs.map((r) => r.effort)
      : best
        ? modelEfforts(plan, best.model)
        : [];
    const levelSet = new Set(levels);
    automaticScoreChoices.set(key, {
      model: best?.model,
      effort: preferredEfforts.find((e) => levelSet.has(e)) || "High",
    });
  }
  return {
    ...automaticScoreChoices.get(key),
    ...manual,
    ...(manual.effort
      ? {}
      : { effort: automaticScoreChoices.get(key)?.effort ?? "High" }),
  };
}
function scoreCandidates(plan: Plan, override?: ScoreChoice) {
  const choice = effectiveScoreChoice(plan, override);
  return {
    choice,
    rows: scoreAllowanceCandidates(plan).filter(
      (row) =>
        !choice.model ||
        frontierKey(row.workloadModel, "") === frontierKey(choice.model, ""),
    ),
  };
}
function restoreScoreChoices(value: string) {
  let entries: unknown;
  try {
    entries = JSON.parse(value);
  } catch {
    return;
  }
  if (!Array.isArray(entries)) return;
  scoreChoices.clear();
  for (const entry of entries) {
    if (!Array.isArray(entry)) continue;
    const [name, model, effort] = entry;
    const plan = planByName.get(name);
    if (!plan || typeof model !== "string") continue;
    const matched = comparisonModels(plan).find(
      (candidate) => frontierKey(candidate, "") === frontierKey(model, ""),
    );
    if (!matched) continue;
    scoreChoices.set(name, {
      model: matched,
      effort: new Set(modelEfforts(plan, matched)).has(effort) ? effort : "",
    });
  }
}
function comparisonCoverage(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
  overrides = new Map<string, ScoreChoice>(),
) {
  return plans.filter((plan) => {
    const { choice, rows } = scoreCandidates(plan, overrides.get(plan.name));
    return rows.some((row) =>
      [choice.effort].some((effort) => {
        const item = budgetScenario(row, effort),
          result = plotScore(item, evaluation);
        const amounts = plotAmounts(
          item,
          evaluation,
          metric,
          plan.metered ? null : plan.price,
        );
        return (
          finite(result.score) &&
          amounts?.every(finite) &&
          (metric !== "value" ||
            allowanceMatches(row, effort) ||
            row.turnProjectionBasis === "token-mix")
        );
      }),
    );
  }).length;
}
function scoreModelControls(
  plans: PublishedPlan[],
  subscriptionCost: boolean,
  incomplete: UnavailableScore[] = [],
) {
  if (!plans.length) return "";
  const evaluation = $("plotBenchmark").value,
    metric = $("plotValue").value;
  const result = (name: string) =>
    scorePoints.find((p) => p.plan.name === name) ||
    incomplete.find((p) => p.plan.name === name);
  const ranked = [...plans].sort((a, b) => {
    const x = result(a.name),
      y = result(b.name);
    const value = (p: ScorePoint | UnavailableScore) =>
      scoreRank === "fee"
        ? p.plan.price
        : scoreRank === "cost" && "low" in p
          ? p.low
          : p.score;
    const av = x && value(x),
      bv = y && value(y);
    return (
      Number(finite(bv)) - Number(finite(av)) ||
      (finite(av) && finite(bv)
        ? scoreRank === "score" ||
          (scoreRank === "cost" &&
            ["value", "turns", "tasks", "perDollar"].includes(metric))
          ? bv - av
          : av - bv
        : 0) ||
      plans.indexOf(a) - plans.indexOf(b)
    );
  });
  const cards = ranked
    .map((plan, index) => {
      const controlIndex = plans.indexOf(plan);
      const chosen = resolvedScoreChoices.get(plan.name);
      const choice = scoreChoices.get(plan.name) || {};
      const models = comparisonModels(plan);
      const model = choice.model || chosen?.model?.replace(/^Claude\s+/i, "");
      const efforts = model ? modelEfforts(plan, model) : [];
      const pointIndex = scorePoints.findIndex(
        (p) => p.plan.name === plan.name,
      );
      const point = scorePoints[pointIndex],
        gap = incomplete.find((p) => p.plan.name === plan.name),
        run = point || gap;
      const option = (value: string, label: string, selected: boolean) =>
        '<option value="' +
        esc(value) +
        '"' +
        (selected ? " selected" : "") +
        ">" +
        esc(label) +
        "</option>";
      const availability = (model: string, effort = "") => {
        const options = new Map([[plan.name, { model, effort }]]);
        if (comparisonCoverage([plan], evaluation, metric, options)) return "";
        return comparisonCoverage([plan], evaluation, "fee", options)
          ? " · " +
              (["turns", "value", "tasks", "perDollar"].includes(metric)
                ? "usage estimate missing"
                : "cost estimate missing")
          : " · score not indexed";
      };
      const score = finite(run?.score) ? run.scoreText : "—";
      const cost = point
        ? budgetRange(
            [point.low, point.high],
            plotAxis(metric, plotEvaluations[evaluation].unit).format,
          )
        : ["turns", "value", "tasks", "perDollar"].includes(metric)
          ? "Usage not estimated"
          : "Cost not estimated";
      return (
        '<fieldset class="score-model-card" data-editor-plan="' +
        esc(plan.name) +
        '" style="--point-color:' +
        planInk(plan.name) +
        '"><legend class="sr">' +
        esc(plan.name) +
        "</legend>" +
        '<button type="button" class="rank-plan" data-score-plan="' +
        esc(plan.name) +
        '" aria-expanded="false"><span class="rank-position">' +
        (index + 1) +
        '</span><span class="rank-identity">' +
        providerMark(plan.name) +
        "<span><strong>" +
        esc(plan.name) +
        "</strong><small>" +
        esc([model, chosen?.effort].filter(Boolean).join(" ")) +
        '</small></span></span><span class="rank-score">' +
        esc(score) +
        "</span></button>" +
        '<div class="rank-bar" aria-hidden="true"><i style="width:' +
        Math.max(0, Math.min(100, run?.score || 0)) +
        '%"></i></div>' +
        '<div class="rank-value"><span>' +
        esc(planPrice(plan)) +
        "</span><span>" +
        esc(cost) +
        (point
          ? subscriptionCost
            ? " / task"
            : metric === "turns"
              ? " turns/mo"
              : ""
          : "") +
        (point?.row.projectionBasis &&
        metric !== "fee" &&
        metric !== "attemptCost"
          ? " · est."
          : "") +
        "</span></div>" +
        (scoreValuePick?.point.plan.name === plan.name
          ? valuePickButton(
              scoreValuePick.point,
              "Value pick" +
                (isValuePick(plan, model ?? "", chosen?.effort || "")
                  ? ""
                  : ": " +
                    esc(
                      scoreValuePick.point.model.replace(/^Claude\s+/i, "") +
                        " " +
                        scoreValuePick.point.effort,
                    )),
              "value-pick-badge",
            )
          : "") +
        '<p class="score-inspected-point" hidden></p><div class="score-model-fields"><label for="scoreModel' +
        controlIndex +
        '">Ranking model<select class="control" id="scoreModel' +
        controlIndex +
        '" data-model-plan="' +
        esc(plan.name) +
        '"' +
        (!models.length ? " disabled" : "") +
        ">" +
        option(
          "",
          model ? "Auto · " + model : "No indexed models",
          !choice.model,
        ) +
        models
          .map((m) => option(m, m + availability(m), m === choice.model))
          .join("") +
        "</select></label>" +
        '<label for="scoreEffort' +
        controlIndex +
        '">Ranking level<select class="control" id="scoreEffort' +
        controlIndex +
        '" data-effort-plan="' +
        esc(plan.name) +
        '"' +
        (!efforts.length ? " disabled" : "") +
        ">" +
        option(
          "",
          efforts.length
            ? "Auto" + (chosen?.effort ? " · " + chosen.effort : "")
            : "No indexed levels",
          !choice.effort,
        ) +
        efforts
          .map((e) =>
            option(e, e + availability(model ?? "", e), e === choice.effort),
          )
          .join("") +
        "</select></label></div>" +
        (!point
          ? '<p class="score-card-gap">' +
            (gap?.valueFact || "No matching evidence for this selection.") +
            "</p>"
          : "") +
        "</fieldset>"
      );
    })
    .join("");
  return (
    '<section class="score-models" aria-labelledby="scoreModelsTitle"><div class="score-models-heading"><h3 id="scoreModelsTitle">Plans</h3><span>' +
    plans.length +
    " compared</span></div>" +
    '<label class="rank-sort">Rank by <select class="control" id="scoreRank" aria-label="Rank plans by"><option value="score"' +
    (scoreRank === "score" ? " selected" : "") +
    '>Benchmark score</option><option value="cost"' +
    (scoreRank === "cost" ? " selected" : "") +
    ">" +
    esc(
      plotAxis(metric, plotEvaluations[evaluation].unit)
        .label.replace(/^Estimated /, "")
        .replace("subscription $ / task attempt (log scale)", "cost per task"),
    ) +
    '</option><option value="fee"' +
    (scoreRank === "fee" ? " selected" : "") +
    ">Monthly fee</option></select></label>" +
    '<div class="score-key">' +
    cards +
    '</div><button type="button" class="rank-add text-button">Add or remove plans <span aria-hidden="true">+</span></button><small class="score-control-note">Rankings use the model and level below each plan. Pin any chart points to compare them independently. Levels are provider-specific; they do not represent equal compute.</small></section>'
  );
}
function layoutScoreDetails() {
  const main = scoreFigure.querySelector(".score-main");
  if (main)
    main.insertAdjacentHTML(
      "afterbegin",
      '<div class="explorer-plot-heading"><h3>' +
        esc($("scoreFigureTitle").textContent) +
        '</h3><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6m-10 0h10v10"/></svg> Top right is better</span></div>',
    );
  const readout = $("scoreReadout");
  if (readout) scoreFigure.append(readout);
  if (main)
    (
      main.querySelector(".score-plot > .score-x-title") || main
    ).insertAdjacentHTML(
      main.querySelector(".score-plot > .score-x-title")
        ? "afterend"
        : "beforeend",
      '<div class="point-selection"><div id="scoreHighlights" aria-label="Selected points"></div><button type="button" class="text-button" id="clearScoreHighlights">Clear</button></div>',
    );
  const area = scoreFigure.querySelector<HTMLElement>(".score-area");
  if (area)
    area.insertAdjacentHTML(
      "beforeend",
      '<div id="scorePeek" class="score-peek" hidden></div>',
    );
  refreshScoreHighlights();
  const method = scoreFigure.querySelector(".plot-method");
  if (method) scoreFigure.append(method);
}
function scoreRecovery(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
  empty: boolean,
  hasScores = true,
) {
  if (!plans.length || metric !== "subscriptionCost") return "";
  const apiCount = comparisonCoverage(plans, evaluation, "attemptCost");
  const alternatives = Object.keys(plotEvaluations)
    .filter((key) => key !== evaluation)
    .map((key) => ({ key, count: comparisonCoverage(plans, key, metric) }))
    .sort((a, b) => b.count - a.count);
  const alternative = alternatives.find(
    (item) => item.count > scorePoints.length,
  );
  const moreAPI = apiCount > scorePoints.length;
  if (!empty && !alternative && !moreAPI) return "";
  return (
    '<div class="score-recovery" role="status"><span class="score-coverage">' +
    scorePoints.length +
    " of " +
    plans.length +
    " subscription estimates available</span>" +
    (empty
      ? hasScores
        ? "<h3>Scores are available. Subscription costs aren’t.</h3><p>These runs lack matching subscription allowances or task costs. Use the available comparisons below, or change a model or effort.</p>"
        : "<h3>No comparable results for these selections.</h3><p>Try another model, effort or benchmark. Your current choices are kept until you change them.</p>"
      : "<p>Some selections lack matching subscription evidence. Their available measurements are kept below.</p>") +
    '<div class="score-recovery-actions">' +
    (moreAPI
      ? '<button type="button" class="text-button" data-score-recover="attemptCost">Compare API cost <span>' +
        apiCount +
        "/" +
        plans.length +
        " plans</span></button>"
      : "") +
    (alternative
      ? '<button type="button" class="text-button" data-score-benchmark="' +
        alternative.key +
        '">Use ' +
        esc(plotEvaluations[alternative.key].name) +
        " <span>" +
        alternative.count +
        "/" +
        plans.length +
        " estimates</span></button>"
      : "") +
    "</div>" +
    (moreAPI
      ? "<small>API cost is pay-as-you-go inference cost, not your subscription cost. Model choices stay unchanged.</small>"
      : "") +
    (empty
      ? '<button type="button" class="text-button score-model-jump">Edit models &amp; effort ↓</button>'
      : "") +
    "</div>"
  );
}
scoreFigure.addEventListener("change", (event) => {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement)) return;
  if (select.id === "scoreRank") {
    scoreRank = select.value;
    renderChart();
    document.getElementById("scoreRank")?.focus();
    return;
  }
  const name = select.dataset.modelPlan || select.dataset.effortPlan;
  if (!name) return;
  if (select.dataset.modelPlan) {
    if (select.value)
      scoreChoices.set(name, { model: select.value, effort: "" });
    else scoreChoices.delete(name);
  } else {
    const model =
      scoreChoices.get(name)?.model ||
      resolvedScoreChoices.get(name)?.model?.replace(/^Claude\s+/i, "");
    if (model) scoreChoices.set(name, { model, effort: select.value });
  }
  const id = select.id;
  scoreSelection = name;
  renderChart();
  const point = scorePoints.find((p) => p.plan.name === name);
  if (point) {
    scoreHighlights?.set(scorePointKey(point), [
      name,
      point.model,
      point.effort,
    ]);
    refreshScoreHighlights();
    selectScorePoint(name, point);
  } else selectScorePoint(name);
  document.getElementById(id)?.focus({ preventScroll: true });
});
type PlotInput = Pick<ScoreScenario, "model" | "effort" | "row" | "value"> &
  Partial<ScoreScenario>;
function plotAmounts(
  item: PlotInput,
  evaluation: string,
  metric: string,
  price: number | null,
): ValueRange | null {
  if (metric === "turns") {
    const estimate = monthlyTurnEstimate(item.row, item.benchmark, item.effort);
    return estimate ? [estimate[0], estimate[1]] : null;
  }
  if (metric === "attemptCost") {
    const { cost } = plotScore(item, evaluation);
    return finite(cost) && cost > 0 ? [cost, cost] : null;
  }
  if (metric === "value") return item.value;
  if (metric === "fee") return finite(price) ? [price, price] : null;
  if (
    !allowanceMatches(item.row, item.effort) ||
    !item.value ||
    item.row.taskCostComparable === false
  )
    return null;
  const { cost, score } = plotScore(item, evaluation);
  if (!positive(cost) || !finite(score)) return null;
  if (metric === "subscriptionCost") {
    // A task is an attempt, not a success-weighted completion. Reverse the
    // allowance endpoints because a larger allowance means a smaller unit cost.
    if (
      !positive(price) ||
      !finite(price) ||
      !finite(cost) ||
      !item.value.every((n) => finite(n) && n > 0)
    )
      return null;
    return [(price * cost) / item.value[1], (price * cost) / item.value[0]];
  }
  const weight = ["intelligence", "codingIndex"].includes(evaluation)
    ? 1
    : score / 100;
  const tasks: ValueRange = [
    (item.value[0] * weight) / cost,
    (item.value[1] * weight) / cost,
  ];
  if (metric === "tasks") return tasks;
  return positive(price) ? [tasks[0] / price, tasks[1] / price] : null;
}
function allowanceEffortLabel(row: ComparableAllowance) {
  if (row.projectionBasis === "effort-transfer")
    return (
      "Allowance extrapolated from " +
      row.transferEffort +
      " · same-model assumption"
    );
  if (row.projectionBasis === "subscription-value-ratio")
    return "Modeled across efforts · token-mix assumption";
  if (row.fixedAllowance) return "Fixed dollar allowance";
  if (row.sampleEffort) return row.sampleEffort + " effort";
  return row.valueEffortDescription || "Effort unreported";
}
const taskCostMoney = (n: number) => "$" + plotNumber.format(n);
const estimateMoney = (n: number) => "$" + estimateCount.format(n);
function subscriptionLogScale(pairs: ValueRange[]) {
  const values = pairs.flat().filter((n) => finite(n) && n > 0);
  let min = Math.floor(Math.log10(Math.min(...values)));
  let max = Math.ceil(Math.log10(Math.max(...values)));
  if (!values.length) {
    min = -2;
    max = 1;
  }
  if (min === max) {
    min--;
    max++;
  }
  const position = (n: number) => ((Math.log10(n) - min) / (max - min)) * 100;
  const ticks = [];
  for (let exponent = min; exponent <= max; exponent++) {
    if (
      exponent === min ||
      exponent === max ||
      (exponent - min) % Math.max(1, Math.ceil((max - min) / 4)) === 0
    )
      ticks.push({ value: 10 ** exponent, position: position(10 ** exponent) });
  }
  return { min: 10 ** min, max: 10 ** max, position, ticks };
}
function positiveLogScale(pairs: ValueRange[]) {
  const values = pairs.flat().filter((n) => n > 0 && finite(n));
  const low = Math.min(...values),
    high = Math.max(...values);
  const candidates = [];
  for (
    let exponent = Math.floor(Math.log10(low)) - 1;
    exponent <= Math.ceil(Math.log10(high)) + 1;
    exponent++
  )
    for (const multiplier of [1, 2, 5])
      candidates.push(multiplier * 10 ** exponent);
  const min = candidates.filter((n) => n <= low)[
    candidates.filter((n) => n <= low).length - 1
  ];
  const max = candidates.find((n) => n >= high && n > min) ?? high;
  const position = (n: number) =>
    (100 * Math.log(n / min)) / Math.log(max / min);
  const inside = candidates.filter((n) => n >= min && n <= max);
  const step = Math.max(1, Math.ceil((inside.length - 1) / 4));
  return {
    min,
    max,
    position,
    ticks: inside
      .filter((_, i) => i % step === 0 || i === inside.length - 1)
      .map((value) => ({ value, position: position(value) })),
  };
}
function plotAxis(
  metric: string,
  unit: string,
): { label: string; format: (n: number) => string } {
  if (metric === "subscriptionCost")
    return {
      label: "Estimated subscription $ / task attempt (log scale)",
      format: estimateMoney,
    };
  if (metric === "turns")
    return {
      label: "Estimated T3 turns per month",
      format: estimateCount.format,
    };
  if (metric === "attemptCost")
    return {
      label: "API cost per benchmark attempt",
      format: (n) => (n === 0 ? "$0" : measure(n)),
    };
  if (metric === "value")
    return { label: "Estimated monthly API value", format: money };
  if (metric === "fee") return { label: "Monthly plan fee", format: money };
  return {
    label:
      "Estimated " +
      unit +
      (metric === "perDollar" ? " per $1 paid" : " per month"),
    format: (n) => plotNumber.format(n),
  };
}
$("scoreScenario").addEventListener("click", () =>
  $("scenarioDialog").showModal(),
);
for (const select of [
  $("plotBenchmark"),
  $("plotValue"),
  $("showLevels"),
  $("allowEffortEstimates"),
  $("plotScale"),
])
  select.addEventListener("change", () => {
    if (["plotBenchmark", "plotValue", "plotScale"].includes(select.id))
      $("scoreOptions").open = false;
    renderChart();
  });

// Keep the data marks at their exact coordinates. Only their text labels move.
function positionScoreLabels() {
  const area = scoreFigure.querySelector<HTMLElement>(".score-area");
  if (!area) return;
  const { clientWidth: width, clientHeight: height } = area;
  if (!width) return;
  const labels = [
    ...area.querySelectorAll<HTMLElement>(".point-annotation"),
  ].flatMap((label) => {
    const dot = label.parentElement;
    if (!dot) return [];
    return [
      {
        label,
        dot,
        x: dot.offsetLeft,
        y: dot.offsetTop,
        w: label.offsetWidth,
        h: label.offsetHeight,
      },
    ];
  });
  const occupied = labels.map(({ x, y }) => ({
    left: x - 7,
    right: x + 7,
    top: y - 7,
    bottom: y + 7,
  }));
  for (const { label, dot, x, y, w, h } of labels) {
    label.dataset.peekSide = x > width / 2 ? "left" : "right";
    if (!dot.classList.contains("active")) {
      dot.style.setProperty("--leader-length", "0px");
      continue;
    }
    const preferRight = x + w + 12 < width;
    const offsets = preferRight ? [10, -w - 10] : [-w - 10, 10];
    // A free label can sit beside its point, a chart edge or another label.
    const clamp = (value: number, max: number) =>
      Math.max(0, Math.min(max, value));
    const xs = offsets
      .map((dx) => x + dx)
      .concat(
        0,
        width - w,
        occupied.flatMap((box) => [box.left - w - 3, box.right + 3]),
      );
    const ys = [
      y - h / 2,
      0,
      height - h,
      ...occupied.flatMap((box) => [box.top - h - 3, box.bottom + 3]),
    ];
    let best: { left: number; top: number } | undefined;
    let nearest = Infinity;
    for (const rawX of xs)
      for (const rawY of ys) {
        const left = clamp(rawX, width - w),
          top = clamp(rawY, height - h);
        const distance = Math.hypot(left + w / 2 - x, top + h / 2 - y);
        if (
          distance >= nearest ||
          occupied.some(
            (box) =>
              left + w + 2 > box.left &&
              left < box.right + 2 &&
              top + h + 2 > box.top &&
              top < box.bottom + 2,
          )
        )
          continue;
        best = { left, top };
        nearest = distance;
      }
    const { left, top } = best || {
      left: clamp(x + offsets[0], width - w),
      top: clamp(y - h / 2, height - h),
    };
    occupied.push({ left, right: left + w, top, bottom: top + h });
    label.style.left = left - x + "px";
    label.style.top = top - y + "px";
    const dx = Math.max(left, Math.min(x, left + w)) - x;
    const dy = Math.max(top, Math.min(y, top + h)) - y;
    const distance = Math.hypot(dx, dy);
    dot.style.setProperty(
      "--leader-length",
      distance > 14 ? distance + "px" : "0px",
    );
    dot.style.setProperty("--leader-angle", Math.atan2(dy, dx) + "rad");
  }
}
new ResizeObserver(positionScoreLabels).observe(scoreFigure);
document.fonts.ready.then(positionScoreLabels);

function allowanceEvidence(row: ComparableAllowance | undefined) {
  if (row?.projectionBasis === "effort-transfer")
    return "Cross-effort estimate";
  if (row?.projectionBasis === "subscription-value-ratio")
    return "Modeled estimate";
  return (
    (
      {
        published: "Published allowance",
        observed: "Observed allowance",
        modeled: "Modeled allowance",
      } as Record<string, string>
    )[row?.category ?? ""] || "Allowance evidence unavailable"
  );
}

// Compare unrounded endpoints. Overlapping ranges are not confidence intervals;
// they only bound the allowance scenarios supplied by the source data.
function tradeoffFrontier<T extends PointRange>(
  points: T[],
): FrontierResult<T>[] {
  const valid = points.filter(
    (p) =>
      finite(p.score) &&
      finite(p.low) &&
      finite(p.high) &&
      positive(p.low) &&
      p.high >= p.low,
  );
  const validPoints = new Set(valid);
  return points.map((point) => {
    if (!validPoints.has(point))
      return { state: "unavailable", alternatives: [] };
    if (valid.length < 2) return { state: "uncompared", alternatives: [] };
    const others = valid.filter((p) => p !== point && p.score >= point.score);
    const definite = others.filter(
      (p) =>
        p.high <= point.low && (p.score > point.score || p.high < point.low),
    );
    const possible = others.filter(
      (p) =>
        p.low <= point.high && (p.score > point.score || p.low < point.high),
    );
    const alternatives = (definite.length ? definite : possible).sort(
      (a, b) => a.high - b.high || b.score - a.score,
    );
    return {
      state: definite.length
        ? "outperformed"
        : possible.length
          ? "uncertain"
          : "strong",
      alternatives,
    };
  });
}
// A disclosed near-top-quality rule, not a score/cost composite or a universal winner.
function valueRecommendation<
  Point extends PointRange & {
    model: string;
    plan: { name: string; price: number };
  },
>(points: Point[], metric: string) {
  if (metric === "fee") return null;
  const valid = points.filter(
    (p) =>
      finite(p.score) &&
      finite(p.low) &&
      finite(p.high) &&
      positive(p.low) &&
      p.high >= p.low,
  );
  const validPoints = new Set(valid);
  if (new Set(valid.map((p) => p.plan.name)).size < 2) return null;
  const bestScore = Math.max(...valid.map((p) => p.score));
  const eligible = valid.filter((p) => p.score >= bestScore - 3);
  const lowerCost = ["subscriptionCost", "attemptCost"].includes(metric);
  const alreadyPerDollar = metric === "perDollar";
  if (
    !lowerCost &&
    !alreadyPerDollar &&
    eligible.some((p) => !positive(p.plan.price))
  )
    return null;
  const ranked = eligible
    .map((point) => {
      const divisor = alreadyPerDollar ? 1 : point.plan.price;
      return {
        point,
        worst: lowerCost ? 1 / point.high : point.low / divisor,
        best: lowerCost ? 1 / point.low : point.high / divisor,
      };
    })
    .sort(
      (a, b) =>
        b.worst - a.worst ||
        b.point.score - a.point.score ||
        a.point.model.localeCompare(b.point.model),
    );
  const winner = ranked[0];
  const competitors = ranked
    .filter((p) => p.point.plan.name !== winner.point.plan.name)
    .sort((a, b) => b.best - a.best);
  const runner = competitors[0];
  if (
    !runner ||
    !finite(winner.worst) ||
    !(runner.best > 0) ||
    winner.worst / runner.best < 1.1
  )
    return null;
  return {
    point: winner.point,
    runner: runner.point,
    bestScore,
    ratio: winner.worst / runner.best,
    metric,
  };
}
function isValuePick(plan: PublishedPlan, model: string, effort: string) {
  const pick = scoreValuePick?.point;
  return (
    pick?.plan.name === plan.name &&
    frontierKey(pick.model, pick.effort) === frontierKey(model, effort)
  );
}
function valuePickButton(point: ScorePoint, label: string, className: string) {
  return (
    '<button type="button" class="' +
    className +
    '" aria-label="' +
    esc(
      "Select " +
        point.plan.name +
        ", " +
        point.model +
        " " +
        point.effort +
        " value pick",
    ) +
    '" data-level-plan="' +
    esc(point.plan.name) +
    '" data-level-model="' +
    esc(point.model.replace(/^Claude\s+/i, "")) +
    '" data-level="' +
    esc(point.effort) +
    '">' +
    label +
    "</button>"
  );
}
function valuePickSummary(incomplete: UnavailableScore[]) {
  if (!scoreValuePick) return "";
  const { point, runner, bestScore, ratio, metric } = scoreValuePick;
  const units = {
    turns: "estimated turns",
    tasks: "estimated benchmark tasks",
    perDollar: "estimated benchmark tasks",
    value: "API-equivalent allowance",
    subscriptionCost: "estimated task attempts",
    attemptCost: "API task attempts",
  }[metric];
  const gap = Number((bestScore - point.score).toFixed(1));
  const quality = gap
    ? gap + " score points below the highest plotted score"
    : "at the highest plotted score";
  return (
    '<aside class="value-insight" aria-label="Comparison value pick" style="--pick-color:' +
    planInk(point.plan.name) +
    '">' +
    '<div><span class="value-eyebrow">' +
    (metric === "attemptCost" ? "API value pick" : "Value pick") +
    " · near-top score</span><h4>" +
    valuePickButton(point, esc(point.plan.name), "value-pick-link") +
    "</h4><p>" +
    esc(point.model.replace(/^Claude\s+/i, "") + " " + point.effort) +
    " · " +
    esc(quality) +
    ".</p></div>" +
    '<p class="value-advantage"><b>≈ ' +
    ratio.toFixed(1) +
    "×</b><span>" +
    esc(units) +
    " per dollar versus " +
    esc(runner.plan.name) +
    ".</span></p>" +
    "<details><summary>How this pick is chosen</summary><p>Among the models and levels currently plotted, keep results within 3 score points of the highest score. Pick a plan only if its value per dollar is at least 10% better than every other qualifying plan, comparing its least favorable estimate with competitors’ most favorable estimates. Ties and overlapping ranges produce no pick.</p><p>Monthly usage is divided by the plan fee; cost-per-task and per-dollar axes already include that normalization. This is a rule of thumb, not a measured overall ranking. Usage assumptions and benchmark choice can change the result. Different agents or provider-specific reasoning levels may not be directly equivalent.</p>" +
    (incomplete.length
      ? "<p>" +
        incomplete.length +
        " selected plan" +
        (incomplete.length === 1 ? " has" : "s have") +
        " incomplete measurements. This recommendation covers plotted results only.</p>"
      : "") +
    "<p>Select the plan name to inspect this exact model, level and its source calculation.</p></details></aside>"
  );
}
const frontierLabels = {
  strong: "Strong trade-off",
  uncertain: "Cost ranges overlap",
  outperformed: "Stronger alternative",
  uncompared: "One comparable plan",
};
function frontierReadout(point: ScorePoint) {
  const result = point.frontier;
  if (!result || result.state === "unavailable") return "";
  const alternative = result.alternatives[0]?.plan.name;
  const explanation = {
    strong:
      "No other selected configuration offers a strictly better combination of reported score and estimated cost within these ranges.",
    uncertain:
      "The cost range overlaps " +
      alternative +
      ", which has an equal or higher reported score. The cost ordering is unresolved.",
    outperformed:
      alternative +
      " matches or beats this score without costing more across the displayed cost ranges.",
    uncompared:
      "Select another plan with matching score and cost evidence to compare trade-offs.",
  }[result.state];
  return (
    '<div class="frontier-readout" data-frontier="' +
    result.state +
    '"><span class="frontier-status">' +
    frontierLabels[result.state] +
    "</span><p>" +
    esc(explanation) +
    "</p></div>"
  );
}

function codingComponents(point: ScoreResult) {
  const { components } = point;
  if (!components) return "";
  return (
    '<details class="selected-calculation"><summary>Index components &amp; method</summary><p>' +
    (["frontier", "terminal", "atlas"] as const)
      .map(
        (key) =>
          ({
            frontier: "FrontierCode-AA 2.0",
            terminal: "Terminal-Bench 4.1",
            atlas: "SWE-Atlas-QnA-AA",
          })[key] +
          ": " +
          components[key],
      )
      .join(" · ") +
    ".</p><p>Each component has equal weight. " +
    esc(point.precision) +
    ". Scores and costs belong to this model, effort and agent configuration; they are not a measurement of the subscription itself.</p>" +
    link(codingIndexSource, "Published methodology") +
    "</details>"
  );
}
function selectScorePoint(name: string | undefined, override?: ScorePoint) {
  const point = override || scorePoints.find((p) => p.plan.name === name);
  const gap = scoreUnavailable.find((p) => p.plan.name === name);
  const ranking = scorePoints.find((p) => p.plan.name === name);
  if (!name || (!point && !gap)) return;
  scoreSelection = name;
  for (const dot of scoreFigure.querySelectorAll<HTMLElement>(".level-point"))
    dot.classList.toggle(
      "is-active",
      dot.dataset.levelPlan === name &&
        frontierKey(dot.dataset.levelModel, "") ===
          frontierKey(point?.model || gap?.model, ""),
    );
  highlightComparedPlan(name);
  for (const card of scoreFigure.querySelectorAll<HTMLElement>(
    "[data-editor-plan]",
  )) {
    const active = card.dataset.editorPlan === name;
    card.classList.toggle("is-active", active);
    card
      .querySelector(".rank-plan")
      ?.setAttribute("aria-expanded", String(active));
    const inspected = card.querySelector<HTMLElement>(".score-inspected-point");
    if (inspected) {
      inspected.hidden =
        !active ||
        !point ||
        scorePointKey(point) === scorePointKey(ranking || gap || point);
      inspected.textContent =
        inspected.hidden || !point
          ? ""
          : "Inspecting " +
            point.model.replace(/^Claude\s+/i, "") +
            " " +
            point.effort +
            " on the chart. Ranking configuration below is unchanged.";
    }
  }
  if (point) scoreFocus = scorePointKey(point);
  for (const button of scoreFigure.querySelectorAll<HTMLElement>(
    ".score-key button[data-score-plan]",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.scorePlan === name),
    );
  for (const button of scoreFigure.querySelectorAll<HTMLElement>(
    ".score-mobile-legend button",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.scorePlan === name),
    );
  for (const button of scoreFigure.querySelectorAll<HTMLElement>(
    ".score-without-cost button",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.scorePlan === name),
    );
  positionScoreLabels();
  const crosshair = scoreFigure.querySelector<HTMLElement>(".score-crosshair");
  if (crosshair)
    crosshair.hidden = !point || !scoreHighlights?.has(scorePointKey(point));
  if (!point && gap) {
    hideScorePreview();
    $("scoreReadout").innerHTML =
      "<strong>" +
      providerMark(name) +
      esc(name) +
      "</strong>" +
      '<dl class="score-facts"><div><dt>Benchmark score</dt><dd>' +
      (finite(gap.score) ? link(gap.source, gap.scoreText) : "Not indexed") +
      "</dd></div><div><dt>" +
      esc(
        gap.metric === "subscriptionCost"
          ? "Subscription / task"
          : gap.metric === "attemptCost"
            ? "API / attempt"
            : "Selected measure",
      ) +
      "</dt><dd>Unknown</dd></div><div><dt>Monthly fee</dt><dd>" +
      esc(planPrice(gap.plan)) +
      "</dd></div></dl>" +
      "<span>" +
      esc(gap.workload) +
      "</span><p>" +
      gap.valueFact +
      "</p>" +
      (positive(gap.apiCost)
        ? "<p>" +
          link(gap.source, taskCostMoney(gap.apiCost) + " API / attempt") +
          ". This is API pricing, not a subscription cost estimate.</p>"
        : "") +
      codingComponents(gap);
    return;
  }
  if (!point) return;
  const benchmark = [point.model, point.effort + " effort", point.context]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  if (
    point.metric === "subscriptionCost" &&
    point.usedAllowance &&
    positive(point.apiTaskCost)
  ) {
    const area = scoreFigure.querySelector<HTMLElement>(".score-area");
    area?.style.setProperty("--selected-x", point.x + "%");
    area?.style.setProperty("--selected-y", point.y + "%");
    area?.style.setProperty("--selected-color", planInk(point.plan.name));
    const apiTaskCost = point.apiTaskCost;
    const attempts = point.usedAllowance.map((n) => n / apiTaskCost);
    $("scoreReadout").innerHTML =
      "<strong>" +
      providerMark(point.plan.name) +
      esc(point.plan.name) +
      "</strong>" +
      '<dl class="score-facts"><div><dt>Benchmark score</dt><dd>' +
      link(point.source, point.scoreText) +
      '</dd></div><div><dt>Est. subscription / task</dt><dd><span class="estimate-sign" aria-label="approximately">≈ </span>' +
      esc(budgetRange([point.low, point.high], estimateMoney)) +
      "</dd></div><div><dt>Monthly fee</dt><dd>" +
      esc(planPrice(point.plan)) +
      "</dd></div></dl>" +
      frontierReadout(point) +
      "<span>" +
      benchmark +
      "</span>" +
      '<div class="estimate-evidence">' +
      link(point.valueSource, allowanceEvidence(point.row), "evidence-label") +
      "<span>" +
      esc(point.row.basis || "") +
      "</span></div>" +
      '<details class="selected-calculation"><summary>Calculation &amp; sources for this plan</summary>' +
      "<p>" +
      link(point.plan.src, planPrice(point.plan)) +
      " ÷ " +
      esc(budgetRange(attempts, plotNumber.format)) +
      " estimated attempts/month = " +
      esc(budgetRange([point.low, point.high], taskCostMoney)) +
      " per attempt.</p>" +
      "<p>" +
      link(
        point.valueSource,
        budgetRange(point.usedAllowance, money) +
          " usable API-equivalent allowance",
      ) +
      " at " +
      Math.round(share * 100) +
      "% use ÷ " +
      link(
        point.source,
        taskCostMoney(point.apiTaskCost) + " measured API cost per attempt",
      ) +
      ".</p>" +
      "<p>" +
      esc(point.row.basis || "Allowance estimate") +
      " · " +
      esc(allowanceEffortLabel(point.row)) +
      (point.tierNote ? " · " + esc(point.tierNote) : "") +
      ".</p>" +
      subscriptionProjectionMethod(point.row) +
      "</details>" +
      codingComponents(point) +
      selectedPlanTradeoffs(point.plan);
    return;
  }
  if (point.metric === "attemptCost") {
    $("scoreReadout").innerHTML =
      "<strong>" +
      providerMark(point.plan.name) +
      esc(point.plan.name) +
      "</strong>" +
      '<dl class="score-facts api-facts"><div><dt>Benchmark score</dt><dd>' +
      link(point.source, point.scoreText) +
      "</dd></div><div><dt>Measured API / attempt</dt><dd>" +
      esc(taskCostMoney(point.low)) +
      "</dd></div></dl>" +
      "<span>" +
      benchmark +
      "</span><p>Pay-as-you-go API cost for this benchmark run. It does not estimate the cost of using your subscription.</p>" +
      codingComponents(point) +
      link(point.source, "Benchmark source");
    return;
  }
  $("scoreReadout").innerHTML =
    "<strong>" +
    providerMark(point.plan.name) +
    esc(point.plan.name) +
    "</strong>" +
    '<dl class="score-facts"><div><dt>Benchmark score</dt><dd>' +
    link(point.source, point.scoreText) +
    "</dd></div><div><dt>" +
    esc(
      plotAxis(point.metric, plotEvaluations[$("plotBenchmark").value].unit)
        .label,
    ) +
    "</dt><dd>" +
    esc(
      budgetRange(
        [point.low, point.high],
        plotAxis(point.metric, plotEvaluations[$("plotBenchmark").value].unit)
          .format,
      ),
    ) +
    "</dd></div><div><dt>Monthly fee</dt><dd>" +
    esc(planPrice(point.plan)) +
    "</dd></div></dl>" +
    "<span>" +
    benchmark +
    "</span>" +
    (point.row.projectionBasis && point.metric !== "fee"
      ? '<div class="estimate-evidence">' +
        esc(allowanceEvidence(point.row)) +
        "</div>"
      : "") +
    '<details class="selected-calculation"><summary>Estimate assumptions &amp; sources</summary><p>' +
    link(point.valueSource, point.amountText) +
    "</p>" +
    (point.metric === "turns" ? "<p>" + point.turnCost + "</p>" : "") +
    subscriptionProjectionMethod(point.row) +
    "</details>";
}
// Resolve overlapping hit areas by distance to the actual mark; keyboard
// activation retains its exact identity. Annotations never receive pointer input.
function scorePointFromEvent(event: MouseEvent | FocusEvent) {
  const target = eventElement(event)?.closest<HTMLElement>("[data-point-key]");
  if (!target) return null;
  const direct = plottedScorePoints.find(
    (p) => scorePointKey(p) === target.dataset.pointKey,
  );
  if (
    !(event instanceof MouseEvent) ||
    (event.type === "click" && event.detail === 0)
  )
    return direct;
  const area = scoreFigure.querySelector<HTMLElement>(".score-area");
  if (!area) return direct;
  const bounds = area.getBoundingClientRect();
  let nearest = direct,
    distance = 15;
  for (const point of plottedScorePoints) {
    const d = Math.hypot(
      event.clientX -
        bounds.left -
        area.clientLeft -
        ((point.x ?? 0) / 100) * area.clientWidth,
      event.clientY -
        bounds.top -
        area.clientTop -
        (1 - (point.y ?? 0) / 100) * area.clientHeight,
    );
    if (d < distance) {
      nearest = point;
      distance = d;
    }
  }
  return nearest;
}
scoreFigure.addEventListener("click", (event) => {
  if (eventElement(event)?.closest<HTMLElement>("#clearScoreHighlights")) {
    scoreHighlights?.clear();
    scoreFocus = "";
    refreshScoreHighlights();
    hideScorePreview();
    scoreFigure
      .querySelector<HTMLElement>(".score-crosshair")
      ?.setAttribute("hidden", "");
    return;
  }
  const remove = eventElement(event)?.closest<HTMLElement>(
    "[data-remove-point]",
  );
  if (remove?.dataset.removePoint) {
    const point = plottedScorePoints.find(
      (p) => scorePointKey(p) === remove.dataset.removePoint,
    );
    if (point) toggleScoreHighlight(point);
    else {
      scoreHighlights?.delete(remove.dataset.removePoint);
      refreshScoreHighlights();
    }
    $("clearScoreHighlights").focus({ preventScroll: true });
    return;
  }
  const inspect = eventElement(event)?.closest<HTMLElement>(
    "[data-inspect-point]",
  );
  if (inspect) {
    const point = plottedScorePoints.find(
      (p) => scorePointKey(p) === inspect.dataset.inspectPoint,
    );
    if (point) {
      selectScorePoint(point.plan.name, point);
      previewScorePoint(point);
    }
    return;
  }
  const toggle = eventElement(event)?.closest<HTMLElement>("[data-point-key]");
  const level = eventElement(event)?.closest<HTMLElement>("[data-level-plan]");
  if (toggle || level) {
    const key =
      toggle?.dataset.pointKey ||
      scorePointKey({
        plan: { name: level?.dataset.levelPlan },
        model: level?.dataset.levelModel,
        effort: level?.dataset.level,
      });
    const point = toggle
      ? scorePointFromEvent(event)
      : plottedScorePoints.find((p) => scorePointKey(p) === key);
    if (point) {
      if (
        level?.matches(".value-pick-link,.value-pick-badge") &&
        scoreHighlights?.has(key)
      )
        selectScorePoint(point.plan.name, point);
      else toggleScoreHighlight(point);
    }
    return;
  }
  if (eventElement(event)?.closest<HTMLElement>(".rank-add")) {
    $("chooseFeatured").click();
    return;
  }
  const recovery = eventElement(event)?.closest<HTMLElement>(
    "[data-score-recover],[data-score-benchmark]",
  );
  if (recovery) {
    if (recovery.dataset.scoreRecover)
      $("plotValue").value = recovery.dataset.scoreRecover;
    else if (recovery.dataset.scoreBenchmark)
      $("plotBenchmark").value = recovery.dataset.scoreBenchmark;
    renderChart();
    $("scoreFigureTitle").focus({ preventScroll: true });
    $("scorePanel").scrollIntoView({ block: "start", behavior: "instant" });
    return;
  }
  if (eventElement(event)?.closest<HTMLElement>(".score-model-jump")) {
    const selects = [
      ...scoreFigure.querySelectorAll<HTMLElement>(
        "[data-model-plan]:not(:disabled)",
      ),
    ];
    const select =
      selects.find((el) => el.dataset.modelPlan === scoreSelection) ||
      selects[0];
    select?.scrollIntoView({ block: "center", behavior: "instant" });
    select?.focus({ preventScroll: true });
  }
  const mark = eventElement(event)?.closest<HTMLElement>("[data-score-plan]");
  if (mark) selectScorePoint(mark.dataset.scorePlan);
});
scoreFigure.addEventListener("pointermove", (event) => {
  const mark = eventElement(event)?.closest<HTMLElement>("[data-point-key]");
  const point = mark && scorePointFromEvent(event);
  if (point) previewScorePoint(point);
  else hideScorePreview();
});
scoreFigure.addEventListener("focusin", (event) => {
  const mark = eventElement(event)?.closest<HTMLElement>("[data-point-key]");
  const point =
    mark &&
    plottedScorePoints.find((p) => scorePointKey(p) === mark.dataset.pointKey);
  if (point) previewScorePoint(point);
});
scoreFigure.addEventListener("pointerleave", () => {
  hideScorePreview();
});
scoreFigure.addEventListener("focusout", hideScorePreview);
scoreFigure.addEventListener("pointerout", (event) => {
  if (
    eventElement(event)?.closest<HTMLElement>("[data-point-key]") &&
    !(
      event.relatedTarget instanceof Element &&
      event.relatedTarget.closest("[data-point-key]")
    )
  )
    hideScorePreview();
});

function t3TurnCost(
  coding: BenchmarkCost | null | undefined,
  effort: string | undefined,
) {
  const cost = finite(coding?.turnCost)
    ? link(coding.turnSource, "T3 " + measure(coding.turnCost) + "/turn")
    : "T3 cost/turn unavailable";
  return cost + " · " + esc(effort);
}

function subscriptionCostGap(
  plan: Plan,
  item: ScoreScenario | undefined,
  evaluation: string,
) {
  if (plan.metered) return "Metered API billing; no monthly subscription fee.";
  if (plan.price === 0)
    return "Free plan: $0 cannot be plotted on a logarithmic axis.";
  if (!positive(plan.price)) return "Monthly subscription fee unavailable.";
  if (!item?.value || !(item.value[0] > 0))
    return "Subscription allowance is unquantified; cost per task is unknown.";
  if (!allowanceMatches(item.row, item.effort))
    return link(item.row.source, allowanceGap(item.row, item.effort));
  if (item.row.taskCostComparable === false)
    return "Allowance and benchmark use incompatible API rates.";
  if (!positive(plotScore(item, evaluation).cost))
    return "API task cost is absent from this snapshot for the selected model and effort.";
  return "No matching score, task cost and allowance at the same model and effort.";
}
function usageEstimateGap(item: ScoreScenario | undefined, metric: string) {
  const row = item?.row,
    effort = item?.effort;
  if (!row || !finite(row.low) || !finite(row.high))
    return "The subscription allowance is not quantified for this model; monthly usage cannot be estimated.";
  if (row.taskCostComparable === false)
    return "The allowance and task measurements use incompatible API rates.";
  if (!allowanceMatches(row, effort) && row.turnProjectionBasis !== "token-mix")
    return (
      "Allowance measured at " +
      esc(row.sampleEffort || "an unspecified level") +
      ". Enable “Estimate across levels” in usage assumptions to extrapolate to " +
      esc(effort) +
      "."
    );
  if (metric === "turns" && !positive(item?.benchmark?.turnCost))
    return (
      "No T3 turn-cost sample in this snapshot for " +
      esc(item?.model + " " + effort) +
      ". A benchmark score alone does not determine monthly turns."
    );
  return "No matching usage estimate for this selection.";
}
function subscriptionCostMethod() {
  return (
    '<p class="score-note">The initial benchmark is chosen for the most plottable results across your selected plans and axis. Explicit benchmark choices in shared links stay fixed. ' +
    link(codingIndexSource, "AA Coding Agent Index v2.1") +
    " is also available; it equally weights FrontierCode-AA 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA-AA. It uses published scores, without filling missing results. Reference agent and fallback settings are shown for each run. Imported comparison tables report whole-point scores and costs rounded to cents (checked 5 Dec 2026).</p>" +
    '<p class="score-note"><b>Task = one benchmark attempt.</b> A task is not a chat turn or a guaranteed successful completion. Coding Agent Index uses the published average API task cost across its three benchmarks. Intelligence Index uses its weighted average task cost. Scores retain the selected benchmark’s units; index points are not success percentages.</p>' +
    '<p class="score-note">Monthly attempts = usable monthly API-equivalent allowance ÷ measured API cost per attempt. Subscription cost per task = monthly plan fee ÷ monthly attempts. The full fee is paid even when you use only part of the allowance.</p>' +
    '<p class="score-note">Scores and API task costs match the selected model, effort and agent. Allowance samples require the same effort; fixed dollar pools can cover any measured effort. Explicitly labeled modeled estimates transfer a sourced subscription/API value ratio to the selected run. That assumes a comparable token mix and billing behavior across efforts, not a measured quota at each effort. All usable allowance is assigned to this model; overages, separate API grants, historical resets and tax are excluded. Rate limits may prevent full use.</p>' +
    '<p class="score-note"><b>Trade-off frontier:</b> among the plotted plans, a strong trade-off has no potentially better combination of cost and reported score within these ranges. A stronger alternative must remain no more expensive across the full cost ranges, with a strict advantage in score or cost. Overlapping or touching cost ranges that leave the ordering unresolved are labeled separately. Exact ties are retained. The dotted line joins strong trade-offs; it does not imply intermediate plans. Reported scores are treated as given; cost ranges are not statistical confidence intervals. Access, limits and evidence quality still matter.</p>' +
    '<p class="score-note">Costs decrease from left to right, so the top right is better. The cost axis is logarithmic: equal distance means the same cost ratio. Ranges reflect allowance uncertainty; dots use the geometric midpoint. Missing or zero costs stay off the log axis. Open a plan’s calculation for its sources.</p>'
  );
}

function subscriptionProjectionMethod(row: ComparableAllowance) {
  if (row.projectionBasis === "effort-transfer")
    return (
      "<p><b>Estimated across reasoning levels, not measured at this level.</b> We reuse the " +
      esc(row.transferEffort) +
      " allowance for " +
      esc(row.workloadModel) +
      " and divide it by this model’s cost at the selected level.</p>" +
      "<p>" +
      link(
        row.source,
        budgetRange([row.low, row.high], money) + " API-equivalent allowance",
      ) +
      " · " +
      esc(row.transferBasis) +
      ". " +
      esc(row.method || "") +
      "</p>" +
      "<p>This assumes the subscription provides the same API-equivalent value at different reasoning levels. Caching, output length and provider quota rules can change the result. The benchmark score and API cost are never transferred from another level or model.</p>" +
      "<p>Turn off “Estimate across levels” in usage assumptions to require matched allowance evidence.</p>"
    );

  if (row.projectionBasis !== "subscription-value-ratio") return "";
  return (
    "<p><b>Modeled, not a measured subscription benchmark.</b> " +
    link(
      row.source,
      row.apiValueRatio + "× API value per subscription dollar",
    ) +
    " from " +
    esc(row.sample) +
    " (" +
    esc(row.period) +
    "); checked " +
    esc(row.checked) +
    ".</p>" +
    "<p>Estimated cost = benchmark API cost ÷ " +
    esc(String(row.apiValueRatio)) +
    " ÷ allowance-use fraction. The source publishes a rounded ratio; no uncertainty interval is available.</p>" +
    "<p>Source token mix: " +
    esc(row.tokenMix) +
    ". We assume this ratio transfers to the selected benchmark and effort. " +
    esc(row.limitations) +
    "</p>" +
    "<p>" +
    link(row.terms, "Provider usage terms") +
    "</p>"
  );
}

function scoreOnlyRail(incomplete: UnavailableScore[]) {
  const scored = incomplete.filter(
    (p): p is UnavailableScore & { score: number } => finite(p.score),
  );
  if (!scored.length) return "";
  return (
    '<aside class="score-without-cost" aria-label="Scores with unknown cost"><h3>Cost unknown</h3><p>These scores still count. They have no position on the cost axis.</p>' +
    scored
      .map(
        (p) =>
          '<button type="button" data-score-plan="' +
          esc(p.plan.name) +
          '"><strong>' +
          esc(p.plan.name) +
          "</strong><b>" +
          esc(p.scoreText) +
          "</b><span>" +
          esc(p.model + " · " + p.effort) +
          '</span><i aria-hidden="true" style="--score:' +
          Math.min(100, p.score) +
          "%;--point-color:" +
          planInk(p.plan.name) +
          '"></i></button>',
      )
      .join("") +
    "</aside>"
  );
}
function comparisonVariants(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
  includeCoverage = true,
) {
  if (!$("showLevels").checked) return { points: [], coverage: "" };
  const points: ScorePoint[] = [],
    coverage: string[] = [];
  for (const plan of plans) {
    const choice = effectiveScoreChoice(plan);
    for (const model of comparisonModels(plan)) {
      const levels = [];
      for (const effort of modelEfforts(plan, model)) {
        const { rows } = scoreCandidates(plan, { model, effort });
        const candidates = rows.map((row) => {
          const item = budgetScenario(row, effort),
            result = plotScore(item, evaluation);
          const compatible =
            metric !== "value" ||
            allowanceMatches(row, effort) ||
            row.turnProjectionBasis === "token-mix";
          return {
            row,
            item,
            result,
            amounts: compatible
              ? plotAmounts(
                  item,
                  evaluation,
                  metric,
                  plan.metered ? null : plan.price,
                )
              : null,
          };
        });
        const candidate = candidates
          .filter(
            (r) =>
              finite(r.result.score) &&
              r.amounts?.every(
                (n) =>
                  finite(n) && (metric === "subscriptionCost" ? n > 0 : n >= 0),
              ),
          )
          .sort(
            (a, b) =>
              comparisonEvidencePriority(a.row) -
              comparisonEvidencePriority(b.row),
          )[0];
        const selected =
          frontierKey(model, effort) ===
          frontierKey(choice.model, choice.effort);
        const reason = candidates.some((r) => finite(r.result.score))
          ? "No matching " +
            plotAxis(
              metric,
              plotEvaluations[evaluation].unit,
            ).label.toLowerCase()
          : "No result for this benchmark";
        levels.push(
          candidate
            ? '<button type="button" data-level-plan="' +
                esc(plan.name) +
                '" data-level-model="' +
                esc(model) +
                '" data-level="' +
                esc(effort) +
                '" aria-pressed="' +
                selected +
                '">' +
                esc(effort) +
                "</button>"
            : '<span class="unavailable-level" title="' +
                esc(reason) +
                '">' +
                esc(effort) +
                "<small>" +
                esc(reason) +
                "</small></span>",
        );
        if (candidate?.amounts && finite(candidate.result.score) && !selected) {
          const { row, item, result, amounts } = candidate;
          const axis = plotAxis(metric, plotEvaluations[evaluation].unit);
          points.push({
            plan,
            model,
            effort,
            xEffort: effort,
            metric,
            row,
            ...result,
            apiTaskCost: result.cost,
            usedAllowance: item.value,
            score: candidate.result.score,
            low: candidate.amounts[0],
            high: candidate.amounts[1],
            scoreText:
              candidate.result.score.toFixed(
                ["codingIndex", "atlas"].includes(evaluation) ? 0 : 1,
              ) +
              (["codingIndex", "intelligence"].includes(evaluation)
                ? " pts"
                : "%"),
            valueSource:
              metric === "attemptCost"
                ? result.source
                : metric === "fee"
                  ? plan.src
                  : row.source,
            amountText:
              budgetRange(candidate.amounts, axis.format) + " " + axis.label,
            valueEffort: allowanceEffortLabel(row),
            turnCost: t3TurnCost(item.benchmark, effort),
            tierNote: row.listing || row.tierNote,
          });
        }
      }
      if (includeCoverage)
        coverage.push(
          '<div class="variant-coverage-row"><strong>' +
            esc(model) +
            "<small>" +
            esc(plan.name) +
            "</small></strong><div>" +
            levels.join("") +
            "</div></div>",
        );
    }
  }
  return {
    points,
    coverage:
      '<details class="variant-coverage"><summary>Models &amp; levels · what can be plotted</summary><p>Available levels are selectable. Missing results or estimates are listed explicitly; they are never filled in from another model.</p>' +
      coverage.join("") +
      "</details>",
  };
}
function benchmarkPointCount(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
) {
  return (
    comparisonVariants(plans, evaluation, metric, false).points.length +
    comparisonCoverage(plans, evaluation, metric)
  );
}
function broadestBenchmark(plans: PublishedPlan[], metric: string) {
  return Object.keys(plotEvaluations)
    .map((key) => ({ key, count: benchmarkPointCount(plans, key, metric) }))
    .sort((a, b) => b.count - a.count)[0].key;
}
function renderScoreFigure(
  plans: PublishedPlan[],
  workloads = new Map<string, string | undefined>(),
) {
  const evaluation = $("plotBenchmark").value;
  const definition = plotEvaluations[evaluation];
  const valuePicker = $("plotValue");
  const options = [...valuePicker.options];
  let subscriptionCost = valuePicker.value === "subscriptionCost";
  const enabled = new Set();
  type Run = {
    item: ScoreScenario;
    result: ScoreResult;
    amounts: Map<string, ValueRange>;
  };
  const byPlan = new Map<PublishedPlan, Run[]>();
  for (const plan of plans) {
    const { choice, rows } = scoreCandidates(plan);
    const price = plan.metered ? null : plan.price;
    const runs = (choice?.effort ? [choice.effort] : preferredEfforts).flatMap(
      (effort) =>
        rows.map((row) => {
          const item = budgetScenario(row, effort);
          const result = plotScore(item, evaluation);
          const amounts = new Map();
          for (const { value } of options) {
            const pair = plotAmounts(item, evaluation, value, price);
            if (pair?.every(finite)) {
              amounts.set(value, pair);
              enabled.add(value);
            }
          }
          return { item, result, amounts };
        }),
    );
    byPlan.set(plan, runs);
  }
  // Preserve the chosen axis even when the selected run has no matching data.
  // Other models can still plot; missing measurements explain the selected gap.
  for (const option of options) option.disabled = false;
  valuePicker.disabled = false;
  const metric = valuePicker.value;
  const lowerIsBetter = ["subscriptionCost", "attemptCost", "fee"].includes(
    metric,
  );
  subscriptionCost = metric === "subscriptionCost";
  $("scoreFigureTitle").textContent = subscriptionCost
    ? "Score vs cost per task"
    : (
        {
          attemptCost: "Score vs API cost",
          turns: "Score vs monthly turns",
          value: "Score vs included value",
          fee: "Score vs monthly fee",
          tasks: "Score vs monthly tasks",
          perDollar: "Score vs tasks per dollar",
        } as Record<string, string>
      )[metric];
  $("scoreDirection").innerHTML =
    '<span class="score-better"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6m-10 0h10v10"/></svg> Top right is better</span><span>Higher score ↑ · ' +
    (lowerIsBetter ? "Lower cost" : "More usage / value") +
    " →</span>";
  $("scoreScenario").textContent = Math.round(share * 100) + "%";
  const usesAllowance = !["attemptCost", "fee"].includes(metric);
  $("scoreScenario").parentElement?.toggleAttribute("hidden", !usesAllowance);
  $("scoreSettingsSummary").textContent = usesAllowance
    ? Math.round(share * 100) + "% allowance use"
    : "Usage assumptions";
  for (const option of $("plotBenchmark").options) {
    const count = comparisonCoverage(plans, option.value, metric);
    option.textContent =
      plotEvaluations[option.value].name +
      " · " +
      count +
      "/" +
      plans.length +
      " " +
      (metric === "subscriptionCost" ? "cost estimates" : "plans") +
      ($("showLevels").checked
        ? " · " + benchmarkPointCount(plans, option.value, metric) + " points"
        : "");
  }
  scoreFigure.classList.toggle("subscription-cost", subscriptionCost);
  function paired(run: Run) {
    if (!finite(run.result.score) || !run.amounts.has(metric)) return false;
    const { row, effort } = run.item;
    return (
      metric !== "value" ||
      allowanceMatches(row, effort) ||
      row.turnProjectionBasis === "token-mix"
    );
  }
  const counts = new Map(preferredEfforts.map((e) => [e, 0]));
  for (const runs of byPlan.values()) {
    const levels = new Set(runs.filter(paired).map((run) => run.item.effort));
    for (const level of levels) counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  const common = [...preferredEfforts].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0),
  )[0];
  const nearest = closestEfforts(common);
  const axis = plotAxis(metric, definition.unit);
  const showsAllowance = metric === "value";
  const suffix = ["intelligence", "codingIndex"].includes(evaluation)
    ? " pts"
    : "%";
  scorePoints = [];
  resolvedScoreChoices = new Map();
  const incomplete: UnavailableScore[] = [];
  for (const plan of plans) {
    const runs = byPlan.get(plan) ?? [];
    const preferredModel = workloads.get(plan.name);
    // Usage metrics have independent sources. Benchmark-derived task and cost
    // metrics still belong to the scoring run that produced them.
    const independent = metric === "turns" || showsAllowance;
    const scoreByModel = new Map<string, Run>();
    for (const run of runs
      .filter((r) => finite(r.result.score))
      .sort(
        (a, b) =>
          nearest.indexOf(a.item.effort) - nearest.indexOf(b.item.effort),
      )) {
      if (!scoreByModel.has(run.item.model))
        scoreByModel.set(run.item.model, run);
    }
    const quality = (run: Run) => {
      if (paired(run)) return 4;
      if (run.amounts.has(metric))
        return independent && scoreByModel.has(run.item.model) ? 3 : 2;
      return Number(finite(run.result.score));
    };
    const [chosen] = runs.sort(
      (a, b) =>
        quality(b) - quality(a) ||
        nearest.indexOf(a.item.effort) - nearest.indexOf(b.item.effort) ||
        Number(b.item.model === preferredModel) -
          Number(a.item.model === preferredModel) ||
        comparisonEvidencePriority(a.item.row) -
          comparisonEvidencePriority(b.item.row),
    );
    const item = chosen?.item,
      row = item?.row,
      level = item?.effort;
    resolvedScoreChoices.set(plan.name, { model: item?.model, effort: level });
    const scored = finite(chosen?.result.score)
      ? chosen
      : scoreByModel.get(item?.model ?? "");
    const { score, source, context, components, precision } =
      scored?.result || {};
    const scoreEffort = scored?.item.effort;
    const amounts = chosen?.amounts.get(metric);
    const hasScore = finite(score),
      hasValue = !!amounts;
    const scoreText = hasScore
      ? score.toFixed(["codingIndex", "atlas"].includes(evaluation) ? 0 : 1) +
        suffix
      : "";
    const turns =
      metric === "turns" && hasValue && item
        ? { effort: level, coding: item.benchmark }
        : null;
    const valueEffort = turns
      ? turns.effort +
        " effort" +
        (row?.turnProjectionBasis === "token-mix" ? " · modeled token mix" : "")
      : showsAllowance && hasValue && row
        ? allowanceEffortLabel(row)
        : "";
    const amountText = hasValue
      ? budgetRange(amounts, axis.format) +
        (subscriptionCost
          ? " per task attempt" +
            (row?.projectionBasis === "subscription-value-ratio"
              ? " · modeled"
              : "")
          : " " +
            axis.label
              .replace(/^Estimated/, "estimated")
              .replace(/^Monthly/, "monthly"))
      : "";
    const valueSource =
      metric === "attemptCost"
        ? source
        : metric === "fee"
          ? plan.src
          : row?.source;
    if (
      hasValue &&
      hasScore &&
      chosen &&
      item &&
      row &&
      scoreEffort &&
      level &&
      (independent || paired(chosen))
    ) {
      const [low, high] = amounts;
      scorePoints.push({
        plan,
        low,
        high,
        score,
        source,
        context,
        components,
        precision,
        row,
        apiTaskCost: scored?.result.cost,
        usedAllowance: item.value,
        metric,
        model: item.model,
        effort: scoreEffort,
        xEffort: level,
        turnCost: t3TurnCost(item.benchmark, item.effort),
        valueSource,
        scoreText,
        amountText,
        valueEffort,
        tierNote:
          row.listing ||
          (["fee", "attemptCost"].includes(metric)
            ? null
            : row.tierNote ||
              (row.fixedAllowance && row.category === "modeled"
                ? row.basis
                : null)),
      });
    } else {
      const scoreFact = hasScore
        ? link(source, scoreText) +
          " <small>at " +
          esc(scoreEffort) +
          "</small>"
        : "No " +
          link(definition.source, definition.name) +
          " result in this snapshot for " +
          esc(item?.model || "this model") +
          " at " +
          esc(level || "the selected") +
          " effort";
      const shortAmount = hasValue ? budgetRange(amounts, axis.format) : "";
      const valueFact = hasValue
        ? link(valueSource, shortAmount) +
          '<span class="sr">' +
          esc(amountText.slice(shortAmount.length)) +
          "</span> <small>" +
          esc(valueEffort) +
          "</small>"
        : subscriptionCost
          ? subscriptionCostGap(plan, item, evaluation)
          : ["tasks", "perDollar"].includes(metric) &&
              row &&
              positive(row.low) &&
              !allowanceMatches(row, level)
            ? link(row?.source, allowanceGap(row, level))
            : ["turns", "value"].includes(metric)
              ? usageEstimateGap(item, metric)
              : esc(axis.label) + " unavailable";
      incomplete.push({
        plan,
        model: item?.model,
        effort: scoreEffort || level,
        scoreText,
        metric,
        components,
        precision,
        apiCost: scored?.result.cost,
        source,
        context,
        workload: [item?.model, level && level + " effort", context]
          .filter(Boolean)
          .join(" · "),
        scoreFact,
        valueFact,
        score,
        amounts: hasValue ? amounts : null,
        turnCost: turns ? t3TurnCost(turns.coding, turns.effort) : null,
      });
    }
  }
  scoreUnavailable = incomplete;
  const variants = comparisonVariants(plans, evaluation, metric);
  const alternatives = variants.points;
  const scalePoints = [...scorePoints, ...alternatives];
  plottedScorePoints = scalePoints;
  if (scoreHighlights === null) scoreHighlights = new Map();
  for (const [key, [name]] of scoreHighlights)
    if (!plans.some((p) => p.name === name)) scoreHighlights?.delete(key);
  scoreValuePick = valueRecommendation(scalePoints, metric);
  $("showLevels").disabled = false;
  const allPositive =
    scalePoints.length &&
    scalePoints.every((p) => positive(p.low) && positive(p.high));
  const spread = allPositive
    ? Math.max(...scalePoints.map((p) => p.high)) /
      Math.min(...scalePoints.map((p) => p.low))
    : 1;
  const logarithmic =
    subscriptionCost ||
    (allPositive &&
      ($("plotScale").value === "log" ||
        ($("plotScale").value === "auto" && spread >= 8)));
  $("plotScale").disabled = subscriptionCost;
  $("plotScale").hidden = subscriptionCost;
  $("costScaleNote").hidden = !subscriptionCost;
  workspaceQuery<HTMLOptionElement>("#plotScale [value=log]").disabled =
    !allPositive;
  workspaceQuery<HTMLOptionElement>("#plotScale [value=auto]").textContent =
    "Auto · " + (logarithmic ? "log" : "linear");
  const logScale = logarithmic
    ? (subscriptionCost ? subscriptionLogScale : positiveLogScale)(
        scalePoints.map((p) => [p.low, p.high]),
      )
    : null;
  scoreFigure.classList.toggle("log-axis", Boolean(logarithmic));
  const axisLabel =
    axis.label +
    (logarithmic && !subscriptionCost ? " (log scale)" : "") +
    (lowerIsBetter
      ? " · lower " + (metric === "fee" ? "fee" : "cost") + " →"
      : "");
  const highest = Math.max(
    0,
    ...scalePoints.map((p) => p.high),
    ...incomplete.map((p) => p.amounts?.[1] || 0),
  );
  const xMax = highest > 0 ? usageAxisMaximum(highest) : 1;
  const scoreScale =
    evaluation === "intelligence"
      ? Math.max(100, ...incomplete.map((p) => p.score || 0))
      : 100;
  const details = incomplete
    .map((p) => {
      const color = planInk(p.plan.name);
      const track =
        p.amounts && !subscriptionCost
          ? '<div class="unscored-axis" aria-hidden="true"><i style="width:' +
            (p.amounts[1] / xMax) * 100 +
            '%"></i><b style="width:' +
            (p.amounts[0] / xMax) * 100 +
            '%"></b></div>'
          : "";
      const scoreBar = finite(p.score)
        ? '<div class="measure-track" aria-hidden="true"><b style="width:' +
          (p.score / scoreScale) * 100 +
          '%"></b></div>'
        : "";
      return (
        '<li style="--ink-series:' +
        color +
        '"><strong>' +
        providerMark(p.plan.name) +
        esc(p.plan.name) +
        "</strong><small>" +
        esc(p.workload) +
        "</small>" +
        '<div class="separate-measures"><div><span>' +
        p.scoreFact +
        "</span>" +
        scoreBar +
        "</div><div><span>" +
        p.valueFact +
        "</span>" +
        track +
        "</div></div>" +
        codingComponents(p) +
        (p.turnCost ? "<small>" + p.turnCost + "</small>" : "") +
        "</li>"
      );
    })
    .join("");
  const hasScoreBars = incomplete.some((p) => finite(p.score));
  const hasValueBars = !subscriptionCost && incomplete.some((p) => p.amounts);
  const headers =
    '<div class="measure-head"><span>' +
    esc(definition.axis) +
    (hasScoreBars ? "<small>0–" + scoreScale + suffix + "</small>" : "") +
    '</span><span class="score-x-title">' +
    esc(axis.label) +
    (hasValueBars ? "<small>0–" + esc(axis.format(xMax)) + "</small>" : "") +
    "</span></div>";
  const missing = incomplete.length
    ? headers + '<div class="score-gaps"><ul>' + details + "</ul></div>"
    : "";
  $("scoreDirection").hidden = !scorePoints.length;
  if (!scorePoints.length && !alternatives.length) {
    highlightComparedPlan(null);
    scoreFigure.innerHTML =
      '<div class="score-main">' +
      (plans.length
        ? scoreRecovery(
            plans,
            evaluation,
            metric,
            true,
            incomplete.some((p) => finite(p.score)),
          ) ||
          '<p class="score-note">This view has no matching measurements. Change the benchmark or model to compare.</p>'
        : '<p class="score-empty">Choose plans to compare their scores and value.</p>') +
      '<div id="scoreReadout" aria-live="polite"></div>' +
      (missing
        ? '<section class="available-scores"><h3>Available measurements · ' +
          esc(definition.name) +
          "</h3>" +
          (subscriptionCost
            ? '<p class="score-note">Reported scores and API costs for the selected runs. These are not subscription cost estimates.</p><div class="score-gaps measured-results"><ul>' +
              incomplete
                .map(
                  (p) =>
                    '<li><div class="measured-plan"><strong>' +
                    providerMark(p.plan.name) +
                    esc(p.plan.name) +
                    "</strong><small>" +
                    esc(p.workload) +
                    "</small></div>" +
                    '<div class="measured-score"><span>Score</span><b>' +
                    p.scoreFact +
                    '</b></div><div class="measured-cost"><span>API / attempt</span><b>' +
                    (positive(p.apiCost)
                      ? link(p.source, taskCostMoney(p.apiCost))
                      : "Unavailable") +
                    "</b></div>" +
                    codingComponents(p) +
                    "</li>",
                )
                .join("") +
              "</ul></div>"
            : missing) +
          "</section>"
        : "") +
      variants.coverage +
      (subscriptionCost
        ? '<details class="plot-method"><summary>Assumptions &amp; calculation</summary>' +
          subscriptionCostMethod() +
          "</details>"
        : "") +
      "</div>" +
      scoreModelControls(plans, subscriptionCost, incomplete);
    layoutScoreDetails();
    selectScorePoint(
      incomplete.some((p) => p.plan.name === scoreSelection)
        ? scoreSelection
        : incomplete.find((p) => finite(p.score))?.plan.name,
    );
    return;
  }
  if (subscriptionCost) {
    tradeoffFrontier(scorePoints).forEach((result, index) => {
      scorePoints[index].frontier = result;
    });
    tradeoffFrontier(scalePoints)
      .slice(scorePoints.length)
      .forEach((result, index) => {
        alternatives[index].frontier = result;
      });
  }
  const yMax = Math.max(
    10,
    Math.ceil(Math.max(...scalePoints.map((p) => p.score)) / 10) * 10,
  );
  const yMin = Math.min(
    yMax - 10,
    Math.max(
      0,
      Math.floor(Math.min(...scalePoints.map((p) => p.score)) / 10) * 10,
    ),
  );
  // Mirror only the display coordinates. Costs, ranges and value rankings retain
  // their original units and ordering in the underlying data.
  const orientX = (position: number) =>
    lowerIsBetter ? 100 - position : position;
  const valueX = (value: number) =>
    orientX(logScale ? logScale.position(value) : (value / xMax) * 100);
  const pointX = (p: Pick<PointRange, "low" | "high">) =>
    valueX(
      logarithmic ? Math.sqrt(p.low) * Math.sqrt(p.high) : (p.low + p.high) / 2,
    );
  const axisTicks = (
    logScale
      ? logScale.ticks.map((t) => ({ ...t, position: orientX(t.position) }))
      : usageTickPositions.map((i) => ({
          position: orientX(i),
          value: (xMax * i) / 100,
        }))
  ).sort((a, b) => a.position - b.position);
  const ticks = axisTicks
    .map(
      (t, i) =>
        '<span class="score-x-tick ' +
        (i === 0
          ? "axis-start"
          : i === axisTicks.length - 1
            ? "axis-end"
            : "") +
        '" style="left:' +
        t.position +
        '%">' +
        esc(
          subscriptionCost
            ? taskCostMoney(t.value)
            : !logarithmic && ["value", "fee"].includes(metric)
              ? usageAxisLabel(t.value, "money")
              : axis.format(t.value),
        ) +
        "</span>",
    )
    .join("");
  const yTicks = [0, 20, 40, 60, 80, 100]
    .map(
      (i) =>
        '<span class="score-y-tick" style="bottom:' +
        i +
        '%">' +
        Number((yMin + ((yMax - yMin) * i) / 100).toFixed(1)) +
        (["intelligence", "codingIndex"].includes(evaluation) ? "" : "%") +
        "</span>",
    )
    .join("");
  const marks = scalePoints
    .map((point, index) => {
      const {
        plan,
        model,
        score,
        scoreText,
        amountText,
        valueEffort,
        effort,
        low,
        high,
      } = point;
      const variant = index >= scorePoints.length;
      const x = pointX({ low, high }),
        y = ((score - yMin) / (yMax - yMin)) * 100;
      point.x = x;
      point.y = y;
      const left = Math.min(valueX(low), valueX(high));
      const right = Math.max(valueX(low), valueX(high));
      const whisker =
        high > low
          ? '<span class="score-range" style="left:' +
            left +
            "%;bottom:" +
            y +
            "%;width:" +
            (right - left) +
            '%"></span>'
          : "";
      return (
        '<div class="point-series" style="--point-color:' +
        planInk(plan.name) +
        '">' +
        whisker +
        '<div class="score-dot' +
        (variant ? " variant-dot" : "") +
        (isValuePick(plan, model, effort) ? " is-value-pick" : "") +
        '"' +
        (subscriptionCost
          ? ' data-frontier="' + point.frontier?.state + '"'
          : "") +
        ' style="left:' +
        x +
        "%;bottom:" +
        y +
        '%">' +
        '<span class="score-pin" data-point-key="' +
        esc(scorePointKey(point)) +
        '" aria-hidden="true"></span><button type="button" class="point-toggle ' +
        (variant ? "level-point" : "score-label") +
        '" data-point-key="' +
        esc(scorePointKey(point)) +
        '" data-score-plan="' +
        esc(plan.name) +
        '"' +
        (variant
          ? ' data-level-plan="' +
            esc(plan.name) +
            '" data-level-model="' +
            esc(model) +
            '" data-level="' +
            esc(effort) +
            '"'
          : "") +
        ' aria-label="' +
        esc(
          "Toggle " +
            plan.name +
            ", " +
            model +
            " " +
            effort +
            ", " +
            scoreText +
            ", " +
            amountText,
        ) +
        '" aria-pressed="false"><span class="sr">' +
        esc(model.replace(/^Claude\s+/i, "") + " " + effort) +
        '</span></button><span class="point-annotation score-label-text" aria-hidden="true">' +
        esc(model.replace(/^Claude\s+/i, "") + " " + effort) +
        (new Set(
          scalePoints
            .filter((p) => frontierKey(p.model, "") === frontierKey(model, ""))
            .map((p) => p.plan.name),
        ).size > 1
          ? '<small class="point-effort">' + esc(plan.name) + "</small>"
          : "") +
        "</span></div></div>"
      );
    })
    .join("");
  const levelOrder = [
    "None",
    "Non-reasoning",
    "Default",
    "Low",
    "Medium",
    "High",
    "Xhigh",
    "Max",
    "Max + fallback",
  ];
  const trails = alternatives.length
    ? '<svg class="level-trails" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      [
        ...new Set(
          scalePoints.map((p) => p.plan.name + "\0" + frontierKey(p.model, "")),
        ),
      ]
        .map((series) => {
          const points = scalePoints
            .filter(
              (p) => p.plan.name + "\0" + frontierKey(p.model, "") === series,
            )
            .sort(
              (a, b) =>
                levelOrder.indexOf(a.effort) - levelOrder.indexOf(b.effort),
            );
          return (
            '<polyline data-series="' +
            esc(points[0].plan.name + " · " + points[0].model) +
            '" style="stroke:' +
            planInk(points[0].plan.name) +
            '" points="' +
            points
              .map(
                (p) =>
                  pointX(p) +
                  "," +
                  (100 - ((p.score - yMin) / (yMax - yMin)) * 100),
              )
              .join(" ") +
            '"/>'
          );
        })
        .join("") +
      "</svg>"
    : "";
  const strong = subscriptionCost
    ? scorePoints
        .filter((p) => p.frontier?.state === "strong")
        .sort((a, b) => (a.x ?? 0) - (b.x ?? 0))
    : [];
  const uncertain = subscriptionCost
    ? scorePoints.filter((p) => p.frontier?.state === "uncertain")
    : [];
  const vertices = [
    ...new Set(strong.map((p) => p.x + "," + (100 - (p.y ?? 0)))),
  ];
  const frontierLine =
    vertices.length > 1
      ? '<svg class="frontier-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="' +
        vertices.join(" ") +
        '"/></svg>'
      : "";
  const frontierLegend =
    subscriptionCost && scorePoints.length > 1
      ? '<div class="frontier-legend"><span><i class="frontier-strong-swatch" aria-hidden="true"></i>' +
        strong.length +
        " strong trade-off" +
        (strong.length === 1 ? "" : "s") +
        "</span>" +
        (uncertain.length
          ? '<span><i class="frontier-uncertain-swatch" aria-hidden="true"></i>' +
            uncertain.length +
            " with overlapping costs</span>"
          : "") +
        "<small>Among " +
        scorePoints.length +
        " ranking configurations</small></div>"
      : "";
  const notes =
    (subscriptionCost ? subscriptionCostMethod() : "") +
    (evaluation === "terminal"
      ? '<p class="score-note">' +
        (scalePoints.every((p) => p.context === "mini-swe-agent")
          ? "All plotted models ran in " +
            link(
              "https://artificialanalysis.ai/evaluations/terminalbench-4-1",
              "mini-swe-agent",
            ) +
            " at the displayed reasoning effort."
          : new Set(scalePoints.map((p) => p.context)).size > 1
            ? "These runs used different agents. Select a plan to see its agent and source."
            : "Agent: " + esc(scalePoints[0].context)) +
        "</p>"
      : "") +
    (scorePoints.some((p) => p.low !== p.high)
      ? '<p class="score-note">Horizontal lines span the estimated range. Dots mark the ' +
        (logarithmic ? "geometric midpoint on the log axis" : "midpoint") +
        ".</p>"
      : "") +
    (metric === "turns"
      ? '<p class="score-note">Monthly turns divide the plan’s usable API value by the average cost of a T3 Code turn at the labeled effort. A task can take several turns.</p>'
      : "") +
    (showsAllowance
      ? '<p class="score-note">Select a point to see its allowance basis and benchmark source.</p>'
      : "") +
    (["tasks", "perDollar"].includes(metric)
      ? '<p class="score-note">' +
        {
          frontier:
            "Full-credit equivalents weight estimated attempts by the model’s mean rubric score.",
          ramp: "Estimated resolutions use Ramp’s pass rate and cost per attempt in the listed native agent.",
          deepswe:
            "Estimated resolutions use DeepSWE’s pass@1 and mean API cost across scored attempts.",
          terminal:
            "Estimated resolutions use the measured pass rate and average inference cost per attempt.",
          intelligence:
            "Estimated attempts use the weighted average cost per Intelligence Index task.",
          codingIndex:
            "Estimated attempts use the published average API cost across the three Coding Agent Index benchmarks.",
          atlas:
            "Task cost for SWE-Atlas-QnA-AA is not imported; the composite task cost is not substituted.",
        }[evaluation] +
        "</p>"
      : "");
  const plottedCounts = new Map(
    preferredEfforts.map((e) => [
      e,
      scorePoints.filter((p) => p.effort === e).length,
    ]),
  );
  const mostFrequent = [...preferredEfforts].sort(
    (a, b) => (plottedCounts.get(b) ?? 0) - (plottedCounts.get(a) ?? 0),
  )[0];
  const effortSummary =
    plottedCounts.get(mostFrequent) === scorePoints.length
      ? mostFrequent + " effort"
      : plottedCounts.get(mostFrequent) +
        " of " +
        scorePoints.length +
        " plotted plans at " +
        mostFrequent +
        " effort";
  const key = scoreModelControls(plans, subscriptionCost, incomplete);
  const mobileLegend =
    '<div class="score-mobile-legend" aria-label="Chart plans">' +
    scorePoints
      .map(
        (p, index) =>
          '<button type="button" data-score-plan="' +
          esc(p.plan.name) +
          '" style="--point-color:' +
          planInk(p.plan.name) +
          '"><b>' +
          (index + 1) +
          "</b><span>" +
          esc(p.plan.name) +
          "<small>" +
          esc(p.model.replace(/^Claude\s+/i, "") + " " + p.effort) +
          "</small></span></button>",
      )
      .join("") +
    "</div>";
  scoreFigure.innerHTML =
    '<div class="score-main"><div class="score-plot-layout' +
    (subscriptionCost && incomplete.some((p) => finite(p.score))
      ? " has-score-only"
      : "") +
    '"><div class="score-plot"><div class="score-y-title">' +
    link(
      definition.source,
      definition.axis +
        " · " +
        ($("showLevels").checked
          ? scalePoints.length + " model / level results"
          : effortSummary),
    ) +
    '</div><div class="score-area' +
    (scorePoints.length > 4 ? " many-points" : "") +
    '">' +
    yTicks +
    ticks +
    trails +
    frontierLine +
    (logScale
      ? logScale.ticks
          .map(
            (t) =>
              '<i class="score-log-grid" style="left:' +
              orientX(t.position) +
              '%" aria-hidden="true"></i>',
          )
          .join("") +
        (subscriptionCost
          ? '<div class="score-crosshair" aria-hidden="true"></div>'
          : "")
      : "") +
    marks +
    "</div>" +
    '<div class="score-x-title">' +
    esc(axisLabel) +
    "</div>" +
    mobileLegend +
    frontierLegend +
    (alternatives.length
      ? '<p class="levels-caption">' +
        alternatives.length +
        " other model / level results · Click points to select or unselect. Lines connect effort levels.</p>"
      : "") +
    "</div>" +
    (subscriptionCost ? scoreOnlyRail(incomplete) : "") +
    "</div>" +
    valuePickSummary(incomplete) +
    variants.coverage +
    '<button type="button" class="text-button score-model-jump">Edit models &amp; effort ↓</button>' +
    '<div id="scoreReadout" aria-live="polite"></div>' +
    (incomplete.length ? scoreRecovery(plans, evaluation, metric, false) : "") +
    (missing
      ? '<details class="missing-measurements" open><summary>' +
        incomplete.length +
        " plan" +
        (incomplete.length === 1 ? "" : "s") +
        " without a plotted estimate</summary>" +
        missing +
        "</details>"
      : "") +
    (notes
      ? '<details class="plot-method"><summary>Assumptions &amp; calculation</summary>' +
        notes +
        "</details>"
      : "") +
    "</div>" +
    key;
  layoutScoreDetails();
  const focused =
    scalePoints.find((p) => scorePointKey(p) === scoreFocus) ||
    scalePoints.find(
      (p) =>
        scoreHighlights?.has(scorePointKey(p)) &&
        p.plan.name === scoreSelection,
    ) ||
    scalePoints.find((p) => scoreHighlights?.has(scorePointKey(p))) ||
    scorePoints.find((p) => p.plan.name === scoreSelection) ||
    scorePoints[0];
  if (focused) selectScorePoint(focused.plan.name, focused);
  else if (incomplete.some((p) => p.plan.name === scoreSelection))
    selectScorePoint(scoreSelection);
  else {
    hideScorePreview();
    scoreFigure
      .querySelector<HTMLElement>(".score-crosshair")
      ?.setAttribute("hidden", "");
  }
  positionScoreLabels();
}

function renderChart(names = comparedPlans) {
  const stage = stages[usageMetric];
  const usePercent = Math.round(share * 100) + "%";
  const benchmarkWithoutResets =
    stage.source && stage.id !== "coding" && !usageIncludesResets;
  $("chartDesc").textContent = stage.desc;
  $("formula").textContent = benchmarkWithoutResets
    ? stage.calc.replace("API value with resets", "Base API value")
    : stage.calc;
  $("scale").textContent = stage.unit;
  $("openScenario").textContent = usePercent;
  $("shareValue").textContent = usePercent;
  $("metricSelect").value = String(usageMetric);
  $("usageControl").hidden = ["price", "coding"].includes(stage.id);
  const foot = [
    stage.source &&
      link(
        stage.id === "coding"
          ? data.sources.frontierBenchmark
          : data.sources[stage.source],
        usageEvidenceLabels[stage.source],
      ),
    (stage.id === "reset" ||
      (stage.source && stage.id !== "coding" && usageIncludesResets)) &&
      link(data.sources.resetGoogle, "Reset history"),
    '<a href="#sources">Sources and assumptions</a>',
  ];
  $("chartFoot").innerHTML = withLinks(...foot);

  const plans = distinct(names)
    .map((name) => planByName.get(name))
    .filter(present);
  const includeResets =
    stage.id === "reset" ||
    (stage.source && stage.id !== "coding" && usageIncludesResets);
  const efforts = stage.source ? [...preferredEfforts] : ["High"];
  const coverage = new Map(efforts.map((level) => [level, 0]));
  const primaryTurnModels = new Map();
  const scenarios = plans.map((plan) => {
    const candidates = comparisonCandidates(plan, includeResets);
    if (
      stage.id === "turns" &&
      candidates[0]?.turnProjectionBasis === "token-mix"
    )
      primaryTurnModels.set(plan.name, candidates[0].workloadModel);
    return new Map(
      efforts.map((effort) => {
        const benchmarkFor = (row: ComparableAllowance) =>
          budgetBenchmarks.get(frontierKey(row.workloadModel, effort));
        const row = comparisonRow(
          plan,
          (candidate) => {
            const benchmark = benchmarkFor(candidate);
            const [value] = usageChartValues(
              plan,
              candidate,
              stage.id,
              benchmark,
              effort,
            );
            if (finite(value))
              return candidate.low === 0 && ["base", "reset"].includes(stage.id)
                ? 1
                : 3;
            return stage.source &&
              benchmark &&
              (positive(benchmark.fcTask) || finite(benchmark.pass))
              ? 1
              : 0;
          },
          includeResets,
          effort,
          candidates,
        );
        const coding = row ? benchmarkFor(row) : null;
        const [low, high, reset] = usageChartValues(
          plan,
          row,
          stage.id,
          coding,
          effort,
        );
        const available = finite(low) && finite(high);
        if (available) coverage.set(effort, (coverage.get(effort) ?? 0) + 1);
        return [
          effort,
          { plan, row, coding, effort, low, high, reset, available },
        ] as const;
      }),
    );
  });
  const ranked = efforts.sort(
    (a, b) => (coverage.get(b) ?? 0) - (coverage.get(a) ?? 0),
  );
  const best = ranked[0];
  const anyAvailable = (coverage.get(best) ?? 0) > 0;
  const nearest = closestEfforts(best).filter((e) => coverage.has(e));
  const autoLevels = scenarios.map((group) => {
    const planName = group.get(best)?.plan.name;
    const primary = planName && primaryTurnModels.get(planName);
    if (group.get(best)?.available && coverage.get(best) === plans.length)
      return best;
    return (
      (primary &&
        nearest.find(
          (e) =>
            group.get(e)?.available &&
            group.get(e)?.row?.workloadModel === primary,
        )) ||
      nearest.find((e) => group.get(e)?.available)
    );
  });
  const shared = new Set(autoLevels.filter(Boolean)).size === 1;
  const entries = scenarios.map((group, index) => {
    const level = autoLevels[index] || best;
    const { plan, row, coding, low, high, reset, available } = required(
      group.get(level),
      "Missing usage scenario for " + level,
    );
    const [basis, source, sourceLabel] = usageChartEvidence(
      plan,
      row,
      stage.id,
      available,
      coding,
      level,
    );
    const projection = stage.fmt === "count" && available;
    const value = projection
      ? "≈ " + budgetRange([low, high], estimateCount.format)
      : plan.metered && stage.id === "price"
        ? "Pay as you go"
        : !available && stage.id === "base" && row?.display
          ? row.display + " / mo"
          : shownRange(low, high, stage.fmt);
    return {
      plan,
      row,
      coding,
      level,
      low,
      high,
      reset,
      available,
      basis,
      source,
      sourceLabel,
      value,
    };
  });
  $("chartInputs").innerHTML =
    stage.source && stage.id !== "coding"
      ? entries
          .filter((e) => e.available && e.row)
          .map(
            ({ plan, row }) =>
              "<p><b>" +
              esc(plan.name) +
              "</b> · " +
              esc(row?.method) +
              " " +
              link(row?.source, "Allowance source") +
              "</p>",
          )
          .join("")
      : "";
  renderScoreFigure(
    entries.map((entry) => entry.plan),
    new Map(entries.map((e) => [e.plan.name, e.row?.workloadModel])),
  );
  if (!entries.length) {
    $("chart").innerHTML =
      '<p class="empty">Choose plans to see them here.</p>';
    $("chartAnnounce").textContent = "No plans selected.";
    return;
  }

  const maximumValue = Math.max(
    0,
    ...entries.map((entry) => (entry.available ? (entry.high ?? 0) : 0)),
  );
  const maximum =
    maximumValue > 0
      ? stage.id === "coding"
        ? 100
        : usageAxisMaximum(maximumValue)
      : 0;
  const axis =
    '<div class="usage-columns" aria-hidden="true"><span>Plan</span><span>Monthly fee</span><span>' +
    esc(stage.name) +
    "</span></div>";
  const lines = entries
    .map(
      ({
        plan,
        row,
        coding,
        level,
        low,
        high,
        reset,
        available,
        basis,
        source,
        sourceLabel,
        value,
      }) => {
        const modelName = coding?.model || row?.workloadModel || row?.model;
        const model =
          stage.id === "price"
            ? ""
            : [planPrice(plan), modelName].filter(Boolean).join(" · ");
        const evaluation = $("plotBenchmark").value;
        const sample = row ? budgetScenario(row, level) : null;
        const benchmarkScore = sample ? plotScore(sample, evaluation) : null;
        const scoreLabel = (
          {
            codingIndex: "Coding Index",
            atlas: "SWE-Atlas QnA",
            ramp: "Ramp",
            deepswe: "DeepSWE",
            frontier: "FrontierCode",
            terminal: "Terminal-Bench",
            intelligence: "AA Index",
          } as Record<string, string>
        )[evaluation];
        const score =
          (!stage.source || stage.id === "coding") &&
          finite(benchmarkScore?.score) &&
          (stage.id !== "coding" || evaluation !== "frontier")
            ? link(
                benchmarkScore.source,
                benchmarkScore.score.toFixed(1) +
                  (["intelligence", "codingIndex"].includes(evaluation)
                    ? " pts"
                    : "%") +
                  " " +
                  scoreLabel,
                "chart-coding-score",
              ) +
              " · " +
              esc(sample?.effort)
            : "";
        const turnLabel = t3TurnCost(coding, level);
        const turnModel =
          stage.id === "price" && modelName ? esc(modelName) + " · " : "";
        const projection = stage.source && stage.id !== "coding" && available;
        const resetAllowance = usageIncludesResets ? row?.reset || 0 : 0;
        const allowance =
          projection && row
            ? budgetRange(
                [row.low, row.high].map(
                  (n) => ((n ?? 0) + resetAllowance) * share,
                ),
                formats.money,
              )
            : "";
        const missingQuota =
          !available &&
          stage.source &&
          stage.id !== "coding" &&
          row &&
          positive(row.low) &&
          !allowanceMatches(row, level);
        const knownCost =
          missingQuota && stage.id === "frontier" && positive(coding?.fcTask)
            ? link(
                coding.aaSource || coding.fcSource,
                measure(coding.fcTask) + " / attempt",
              )
            : "";
        const tier =
          projection &&
          row &&
          stage.id === "turns" &&
          row?.turnProjectionBasis === "token-mix"
            ? " · modeled token mix"
            : projection && row?.id === "sol"
              ? " · 2× Pro 100 estimate"
              : projection && row?.tierNote
                ? " · " + esc(row.tierNote)
                : projection &&
                    row?.fixedAllowance &&
                    row.category === "modeled"
                  ? " · " + esc(row.basis)
                  : "";
        const attemptCost =
          stage.id === "solved" &&
          projection &&
          coding &&
          positive(coding.fcTask)
            ? link(
                coding.aaSource || coding.fcSource,
                measure(coding.fcTask) + " / attempt",
              )
            : "";
        const evidence = attemptCost
          ? link(row?.source, allowance + " est. API value") +
            " ÷ " +
            attemptCost +
            " × " +
            link(
              coding?.fcSource,
              coding?.pass?.toFixed(1) + "% rubric score",
            ) +
            tier
          : projection
            ? link(row?.source, allowance + " est. API value") +
              (["turns", "frontier", "aa"].includes(stage.id) ? " ÷ " : " · ") +
              link(source, basis.replace(" · " + level, "")) +
              tier
            : withLinks(
                knownCost,
                link(source, basis || sourceLabel) || esc(basis),
              );
        const amount =
          '<span class="chart-series-value' +
          (available ? "" : " is-unavailable") +
          '">' +
          esc(missingQuota ? "No estimate" : value) +
          "</span>";
        const evidenceKind = !available
          ? "Estimate unavailable"
          : stage.id === "coding"
            ? "Benchmark result"
            : row?.category === "published"
              ? "Published allowance"
              : row?.category === "observed"
                ? "Observed estimate"
                : "Modeled estimate";
        return (
          '<div class="chart-series usage-row" role="listitem"><div class="usage-summary">' +
          '<div class="chart-identity"><div class="chart-plan">' +
          providerMark(plan.name) +
          '<b class="record-primary">' +
          planNameLink(plan.name, row?.planSource) +
          "</b></div>" +
          '<small class="usage-mobile-price">' +
          esc(planPrice(plan)) +
          "</small></div>" +
          '<div class="usage-price">' +
          esc(planPrice(plan)) +
          "</div>" +
          '<div class="usage-amount">' +
          amount +
          usageChartMark(low, high, reset, maximum, planInk(plan.name)) +
          "</div></div>" +
          '<details class="usage-evidence"><summary><span>' +
          esc(stage.id === "price" ? "Plan terms" : evidenceKind) +
          '</span><span class="usage-evidence-action">Details</span><span class="sr"> for ' +
          esc(plan.name) +
          "</span></summary>" +
          '<div class="usage-evidence-body">' +
          (model
            ? '<small class="chart-series-model">' +
              esc(model + (stage.source ? " · " + level + " effort" : "")) +
              "</small>"
            : "") +
          (score
            ? '<small class="chart-series-model chart-score-line">' +
              score +
              "</small>"
            : "") +
          '<small class="chart-series-model chart-turn-cost">' +
          turnModel +
          turnLabel +
          "</small>" +
          '<small class="chart-series-evidence">' +
          evidence +
          "</small></div></details></div>"
        );
      },
    )
    .join("");
  $("chart").innerHTML =
    '<div class="chart-grid">' +
    axis +
    '<div class="chart-rows" role="list" aria-label="' +
    esc(stage.name) +
    '">' +
    lines +
    "</div></div>";

  const keys = [];
  if (stage.source && anyAvailable && !shared)
    keys.push("Effort varies by plan.");
  if (stage.source && !anyAvailable && plans.length)
    keys.push(
      "No selected plan has the data needed for this metric at any effort.",
    );
  if (
    entries.some(
      (entry) => entry.available && (entry.high ?? 0) > (entry.low ?? 0),
    )
  )
    keys.push("Hatching marks estimated ranges.");
  if (entries.some((entry) => positive(entry.reset)))
    keys.push("Tinted tips show observed reset usage.");
  if (keys.length) $("chartDesc").textContent += " " + keys.join(" ");
  $("chartAnnounce").textContent =
    stage.name +
    ". " +
    entries
      .map(
        (entry) =>
          entry.plan.name +
          ": " +
          (entry.plan.metered && stage.id === "price"
            ? "pay as you go"
            : entry.available || entry.value !== "—"
              ? withLinks(entry.value, entry.available ? "" : entry.basis)
              : entry.basis),
      )
      .join(". ");
}

function syncChartWithPlans(names: string[]) {
  const dockCount = $("dockCount");
  if (dockCount)
    dockCount.textContent = names.length ? String(names.length) : "";
  renderChart(names);
}

$("metricSelect").innerHTML = stages
  .map(
    (stage, index) =>
      '<option value="' + index + '">' + esc(stage.name) + "</option>",
  )
  .join("");
$("metricSelect").addEventListener("change", () => {
  usageMetric = Number($("metricSelect").value);
  renderChart();
});
$("openScenario").addEventListener("click", () =>
  $("scenarioDialog").showModal(),
);
$("useShare").addEventListener("input", () => {
  share = Number($("useShare").value) / 100;
  renderChart();
  renderCapacity();
  renderBudgetExplorer();
});
$("useTaskResets").addEventListener("change", () => {
  usageIncludesResets = $("useTaskResets").checked;
  renderChart();
});

scoreFigure.addEventListener("pointermove", (event) => {
  const button = eventElement(event)?.closest<HTMLElement>(".rank-plan");
  if (!button) return;
  for (const dot of scoreFigure.querySelectorAll<HTMLElement>(".score-dot"))
    dot.classList.toggle(
      "is-preview",
      dot.querySelector<HTMLElement>("[data-score-plan]")?.dataset.scorePlan ===
        button.dataset.scorePlan,
    );
});
scoreFigure.addEventListener("pointerout", (event) => {
  if (eventElement(event)?.closest<HTMLElement>(".rank-plan"))
    for (const dot of scoreFigure.querySelectorAll(".is-preview"))
      dot.classList.remove("is-preview");
});
