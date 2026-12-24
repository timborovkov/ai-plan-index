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
  row.projectionBasis === "effort-transfer" ||
  row.projectionBasis === "shared-pool"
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

const frontierModelCache = new Map<string, string>();
function frontierKey(
  model: string | null | undefined,
  effort: string | null | undefined,
) {
  // AA omits the initial 1.0 suffix on these two Muse releases.
  const aliases: Record<string, string> = {
    "Muse Wonder 1.0": "Muse Wonder",
    "Muse Ember 1.0": "Muse Ember",
  };
  const name = model ?? "";
  let key = frontierModelCache.get(name);
  if (key === undefined) {
    key = modelKey((aliases[name] || name).replace(/^Claude\s+/i, ""));
    frontierModelCache.set(name, key);
  }
  return key + "/" + (effort ?? "").toLowerCase();
}

const estimateCount = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
});
const scoreDifferenceNumber = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
const chartEfforts = [
  "Minimal",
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
  "Minimal",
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

function includeModeledRow(row: { provisional?: boolean } | null | undefined) {
  return !row?.provisional || $("allowEffortEstimates").checked;
}
function allowanceMatches(
  row:
    | Pick<
        ComparableAllowance,
        | "fixedAllowance"
        | "projectionBasis"
        | "sampleEffort"
        | "reading"
        | "provisional"
        | "turnProjectionBasis"
      >
    | null
    | undefined,
  effort: string | null | undefined,
) {
  if (!includeModeledRow(row)) return false;
  if (row?.projectionBasis === "shared-pool")
    return $("allowEffortEstimates").checked;
  // Credit allowances modeled from a fixed token mix carry no reasoning level;
  // apply them to every effort only as a disclosed estimate.
  if (
    row?.turnProjectionBasis === "token-mix" &&
    !row.sampleEffort &&
    !row.fixedAllowance &&
    !row.projectionBasis
  )
    return $("allowEffortEstimates").checked;
  if (row?.reading === "own" && /fallback/i.test(effort || "")) return false;
  return Boolean(
    row &&
      (row.fixedAllowance ||
        row.projectionBasis === "subscription-value-ratio" ||
        row.projectionBasis === "effort-transfer" ||
        (effort && row.sampleEffort === effort)),
  );
}
function planAllowanceRows(name: string) {
  return [...data.capacity, ...data.sharedPoolProjections].filter(
    (row) => row.plan === name && !row.alternativeTo && !row.inactiveAsOf,
  );
}
function allowanceGap(row: ComparableAllowance, effort: string | undefined) {
  if (tokenMixEstimate(row))
    return (
      "Allowance modeled from a token mix · include quota estimates to apply it at " +
      effort
    );
  if (row.sampleEfforts?.length)
    return (
      "Quota sample mixes " +
      row.sampleEfforts?.join(" / ") +
      " · no separate " +
      effort +
      " allowance"
    );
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
      ...data.intelligence51,
      ...data.aaTerminalRuns,
      ...data.codingAgentIndex,
      ...data.terminalTrials.map((r) => ({ model: r[0] })),
    ]
      .filter(currentSnapshot)
      .map((r) => r.model),
  ),
].sort((a, b) => b.length - a.length);
function sameAccessModel(listed: string, model: string) {
  return frontierKey(listed, "") === frontierKey(model, "");
}
function planListsModel(plan: Plan, model: string) {
  const same = (name: string) => sameAccessModel(name, model);
  if (plan.modelAccess?.unavailable?.some(same)) return false;
  if (plan.modelAccess?.extraUsage?.some(same)) return false;
  if (plan.modelAccess?.included?.some(same)) return true;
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
// Charts, Auto, value picks and plan pickers use included only. Catalog prose
// can still mention partner access without plotting those models as this plan.
function planComparesModel(plan: Plan, model: string) {
  if (!plan.modelAccess) return planListsModel(plan, model);
  const same = (name: string) => sameAccessModel(name, model);
  return (
    !plan.modelAccess.unavailable?.some(same) &&
    !plan.modelAccess.extraUsage?.some(same) &&
    plan.modelAccess.included.some(same)
  );
}
const listedScoreCache = new WeakMap<Plan, ComparableAllowance[]>();
function listedScoreRows(plan: Plan): ComparableAllowance[] {
  const cached = listedScoreCache.get(plan);
  if (cached) return cached;
  const rows: ComparableAllowance[] = listedBenchModels
    .filter((model) => planComparesModel(plan, model))
    .map((model) => ({
      plan: plan.name,
      workloadModel: model,
      model,
      source: plan.modelAccess?.source || plan.feature || plan.src,
      basis: "Plan listing · allowance unverified",
      category: "unknown",
      listing: plan.modelAccess?.note || plan.models,
    }));
  listedScoreCache.set(plan, rows);
  return rows;
}

function comparisonCandidates(
  plan: Plan,
  includeResets = false,
): ComparableAllowance[] {
  const allowance = planAllowanceRows(plan.name).filter(
    (r) =>
      includeModeledRow(r) &&
      (!r.historicalSnapshot ||
        r.id === "sol" ||
        (includeResets && positive(r.reset))),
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
  const rows: ComparableAllowance[] = [
    ...allowance,
    ...meteredModels,
    ...listedScoreRows(plan),
  ];
  return rows.map((row) =>
    row.sampleEfforts?.length && $("allowEffortEstimates").checked
      ? projectedEffortAllowance(row)
      : row,
  );
}
function comparisonRow(
  plan: Plan,
  coverage: (row: ComparableAllowance) => number,
  includeResets = false,
  effort = "High",
  candidates = comparisonCandidates(plan, includeResets),
) {
  // Coverage is based on the selected metric, never on the size of a quota.
  // Rows that still tie go to the strongest coding model, as Auto does, so a
  // plan's headline never depends on the order of rows in the data files.
  const ranked = candidates.map((row) => ({
    row,
    coverage: coverage(row),
    model: row.workloadModel || row.model,
  }));
  const byStrength = codingStrengthOrder(
    ranked.map((entry) => entry.model).filter(present),
  );
  ranked.sort(
    (a, b) =>
      b.coverage - a.coverage ||
      Number(allowanceMatches(b.row, effort)) -
        Number(allowanceMatches(a.row, effort)) ||
      (includeResets
        ? Number(positive(b.row.reset)) - Number(positive(a.row.reset))
        : 0) ||
      Number(positive(b.row.low)) - Number(positive(a.row.low)) ||
      comparisonEvidencePriority(a.row) - comparisonEvidencePriority(b.row) ||
      byStrength(a.model, b.model),
  );
  return ranked[0]?.row;
}
// A model's peak score, then its High-effort score (-1 if unscored).
type CodingStrength = [peak: number, high: number];
const codingStrengthCache = new Map<
  string,
  { index: CodingStrength; frontier: CodingStrength }
>();
function modelCodingStrength(model: string) {
  let strength = codingStrengthCache.get(model);
  if (!strength) {
    const measure = (
      score: (effort: string) => number | null | undefined,
    ): CodingStrength => [
      Math.max(-1, ...chartEfforts.map(score).filter(finite)),
      score("High") ?? -1,
    ];
    strength = {
      index: measure((effort) => codingAgentRun({ model, effort })?.score),
      frontier: measure(
        (effort) => budgetBenchmarks.get(frontierKey(model, effort))?.pass,
      ),
    };
    codingStrengthCache.set(model, strength);
  }
  return strength;
}
// New releases that replaced an indexed model before the Coding Agent Index ran
// them. An entry stops having any effect once its index run is imported.
const awaitingCodingIndex = new Set<string>();
// Ranks models on the Coding Agent Index. A release still waiting for its run
// would always lose, so a set holding one is ranked on FrontierCode instead,
// one of the index's three benchmarks.
function codingStrengthOrder(models: string[]) {
  const pending = models.some(
    (model) =>
      awaitingCodingIndex.has(model.replace(/^Claude\s+/i, "")) &&
      modelCodingStrength(model).index[0] < 0,
  );
  const measures = pending
    ? (["frontier", "index"] as const)
    : (["index"] as const);
  const unscored: CodingStrength = [-1, -1];
  return (
    a: string | null | undefined,
    b: string | null | undefined,
  ): number => {
    for (const measure of measures) {
      const x = a ? modelCodingStrength(a)[measure] : unscored;
      const y = b ? modelCodingStrength(b)[measure] : unscored;
      const order = y[0] - x[0] || y[1] - x[1];
      if (order) return order;
    }
    return 0;
  };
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
let scorePreviewPoint: ScorePoint | null = null;
let scoreGuideFormat: ((value: number) => string) | null = null;
const scorePointKey = (point: PointIdentity) =>
  JSON.stringify([point.plan.name, frontierKey(point.model, point.effort)]);
type ScoreAxisGuide = {
  key: string;
  x: number;
  y: number;
  color: string;
  scoreText: string;
  costText: string;
  preview: boolean;
  hideY?: boolean;
  hideX?: boolean;
  yShift?: number;
  xShift?: number;
};
function guideMidpoint(point: ScorePoint) {
  return scoreFigure.classList.contains("log-axis") &&
    point.low > 0 &&
    point.high > 0
    ? Math.sqrt(point.low) * Math.sqrt(point.high)
    : (point.low + point.high) / 2;
}
function guideCostText(point: ScorePoint) {
  const format =
    scoreGuideFormat ||
    plotAxis(point.metric, plotEvaluations[$("plotBenchmark").value].unit)
      .format;
  return format(guideMidpoint(point));
}
function collapseIdenticalAxisTags(guides: ScoreAxisGuide[]) {
  const byY = [...guides].sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 1; i < byY.length; i++) {
    const prev = byY[i - 1],
      cur = byY[i];
    if (cur.scoreText === prev.scoreText && Math.abs(cur.y - prev.y) < 2.5)
      cur.hideY = true;
  }
  const byX = [...guides].sort((a, b) => a.x - b.x || a.y - b.y);
  for (let i = 1; i < byX.length; i++) {
    const prev = byX[i - 1],
      cur = byX[i];
    if (cur.costText === prev.costText && Math.abs(cur.x - prev.x) < 2.5)
      cur.hideX = true;
  }
}
function packTagCenters(
  items: { natural: number; size: number }[],
  span: number,
  gap: number,
) {
  const n = items.length;
  if (!n) return [] as number[];
  const centers = items.map((item) =>
    Math.max(item.size / 2, Math.min(span - item.size / 2, item.natural)),
  );
  // Left → right: keep separation (may temporarily exceed the right bound).
  for (let i = 1; i < n; i++) {
    const sep = items[i - 1].size / 2 + items[i].size / 2 + gap;
    centers[i] = Math.max(
      items[i].size / 2,
      Math.max(centers[i], centers[i - 1] + sep),
    );
  }
  // Right → left: pull overflowing tags back and propagate the edge shift.
  const right = span - items[n - 1].size / 2;
  if (centers[n - 1] > right) centers[n - 1] = right;
  for (let i = n - 2; i >= 0; i--) {
    const sep = items[i].size / 2 + items[i + 1].size / 2 + gap;
    centers[i] = Math.min(centers[i], centers[i + 1] - sep);
    centers[i] = Math.max(items[i].size / 2, centers[i]);
  }
  return centers;
}
function layoutScoreAxisTags() {
  const host = scoreFigure.querySelector<HTMLElement>(".score-axis-guides");
  const area = scoreFigure.querySelector<HTMLElement>(".score-area");
  if (!host || !area) return;
  const height = area.clientHeight;
  const width = area.clientWidth;
  if (!height || !width) return;
  const gap = 8;
  const yItems = [
    ...host.querySelectorAll<HTMLElement>(".score-y-tag"),
  ].flatMap((tag) => {
    const guide = tag.closest<HTMLElement>(".score-axis-guide");
    if (!guide) return [];
    return [
      {
        tag,
        guide,
        natural:
          (parseFloat(guide.style.getPropertyValue("--guide-y")) / 100) *
          height,
        size: Math.max(tag.offsetHeight, 14),
      },
    ];
  });
  yItems.sort((a, b) => a.natural - b.natural);
  const yCenters = packTagCenters(yItems, height, gap);
  for (let i = 0; i < yItems.length; i++) {
    const shift = yItems[i].natural - yCenters[i];
    yItems[i].guide.style.setProperty("--y-tag-shift", shift + "px");
    yItems[i].tag.classList.toggle("is-offset", Math.abs(shift) > 1);
  }
  const xItems = [
    ...host.querySelectorAll<HTMLElement>(".score-x-tag"),
  ].flatMap((tag) => {
    const guide = tag.closest<HTMLElement>(".score-axis-guide");
    if (!guide) return [];
    return [
      {
        tag,
        guide,
        natural:
          (parseFloat(guide.style.getPropertyValue("--guide-x")) / 100) * width,
        size: Math.max(tag.offsetWidth, 28),
      },
    ];
  });
  xItems.sort((a, b) => a.natural - b.natural);
  const xCenters = packTagCenters(xItems, width, gap);
  for (let i = 0; i < xItems.length; i++) {
    const shift = xCenters[i] - xItems[i].natural;
    xItems[i].guide.style.setProperty("--x-tag-shift", shift + "px");
    xItems[i].tag.classList.toggle("is-offset", Math.abs(shift) > 1);
  }
}
function syncScoreAxisGuides() {
  const host = scoreFigure.querySelector<HTMLElement>(".score-axis-guides");
  if (!host) return;
  const guides: ScoreAxisGuide[] = [];
  const seen = new Set<string>();
  for (const point of plottedScorePoints) {
    if (!scoreHighlights?.has(scorePointKey(point))) continue;
    if (!finite(point.x) || !finite(point.y)) continue;
    const key = scorePointKey(point);
    seen.add(key);
    guides.push({
      key,
      x: point.x ?? 0,
      y: point.y ?? 0,
      color: planInk(point.plan.name),
      scoreText: point.scoreText,
      costText: guideCostText(point),
      preview: false,
    });
  }
  if (
    scorePreviewPoint &&
    finite(scorePreviewPoint.x) &&
    finite(scorePreviewPoint.y)
  ) {
    const key = scorePointKey(scorePreviewPoint);
    if (!seen.has(key))
      guides.push({
        key,
        x: scorePreviewPoint.x ?? 0,
        y: scorePreviewPoint.y ?? 0,
        color: planInk(scorePreviewPoint.plan.name),
        scoreText: scorePreviewPoint.scoreText,
        costText: guideCostText(scorePreviewPoint),
        preview: true,
      });
  }
  collapseIdenticalAxisTags(guides);
  host.innerHTML = guides
    .map(
      (guide) =>
        '<div class="score-axis-guide' +
        (guide.preview ? " is-preview" : "") +
        '" data-guide-key="' +
        esc(guide.key) +
        '" style="--guide-x:' +
        guide.x +
        "%;--guide-y:" +
        guide.y +
        "%;--guide-color:" +
        guide.color +
        ';--y-tag-shift:0px;--x-tag-shift:0px"><i class="score-guide-h"></i><i class="score-guide-v"></i>' +
        (guide.hideY
          ? ""
          : '<span class="score-y-tag">' + esc(guide.scoreText) + "</span>") +
        (guide.hideX
          ? ""
          : '<span class="score-x-tag">' + esc(guide.costText) + "</span>") +
        "</div>",
    )
    .join("");
  layoutScoreAxisTags();
}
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
  } else resetPointInspection();
}
function resetPointInspection() {
  scoreFocus = "";
  scoreSelection = "";
  $("scoreReadout").innerHTML = "";
  highlightComparedPlan(null);
  for (const card of scoreFigure.querySelectorAll("[data-editor-plan]")) {
    card.classList.remove("is-active");
    card.querySelector(".rank-plan")?.setAttribute("aria-expanded", "false");
  }
  for (const dot of scoreFigure.querySelectorAll(".level-point"))
    dot.classList.remove("is-active");
  for (const button of scoreFigure.querySelectorAll(
    ".score-key button[data-score-plan], .score-mobile-legend button, .score-without-cost button",
  ))
    button.setAttribute("aria-pressed", "false");
  hideScorePreview();
  syncScoreAxisGuides();
  syncT3ProvisionalNote(null);
}
function comparisonCostRatio(
  a: ValueRange | null,
  b: ValueRange | null,
): ValueRange | null {
  if (
    !a ||
    !b ||
    ![...a, ...b].every(Number.isFinite) ||
    a[0] <= 0 ||
    a[1] < a[0] ||
    b[0] < 0 ||
    b[1] < b[0]
  )
    return null;
  const ratio: ValueRange = [b[0] / a[1], b[1] / a[0]];
  return ratio.every(Number.isFinite) ? ratio : null;
}
function selectedPointComparison() {
  const selected = [...(scoreHighlights?.keys() ?? [])].map((key) =>
    plottedScorePoints.find((p) => scorePointKey(p) === key),
  );
  if (!selected.length) return "";
  if (selected.length !== 2)
    return (
      '<p class="selection-hint">' +
      (selected.length > 2
        ? "Keep two points selected to compare them."
        : "Select one more point to compare them.") +
      "</p>"
    );
  const [a, b] = selected;
  if (!a || !b)
    return '<p class="selection-hint">Comparison unavailable: both selected points need measurements in this view.</p>';
  const evaluation = $("plotBenchmark").value,
    metric = $("plotValue").value;
  const costMetric = ["attemptCost", "fee", "turnCost"].includes(metric)
    ? metric
    : metric === "turns"
      ? "turnCost"
      : "subscriptionCost";
  const costs = (p: ScorePoint): ValueRange | null =>
    p.metric === costMetric
      ? [p.low, p.high]
      : p.metric === "turns" && costMetric === "turnCost"
        ? positive(p.low) && positive(p.high) && positive(p.plan.price)
          ? [p.plan.price / p.high, p.plan.price / p.low]
          : null
        : plotAmounts(
            budgetScenario(p.row, p.effort),
            evaluation,
            costMetric,
            p.plan.metered ? null : p.plan.price,
          );
  const costA = costs(a),
    costB = costs(b);
  const independent = comparisonCostRatio(costA, costB);
  // Two runs priced from the same allowance row share its uncertainty: if the
  // plan's usage is at the low end for one, it is for the other too. Pair the
  // ends instead of treating them as two independent ranges.
  const paired: ValueRange | null =
    independent && costA && costB && a.row === b.row
      ? [costB[0] / costA[0], costB[1] / costA[1]]
      : null;
  const ratio = paired?.every((n) => Number.isFinite(n) && n > 0)
    ? ([Math.min(...paired), Math.max(...paired)] as ValueRange)
    : independent;
  const delta = b.score - a.score;
  const unit = pointScale(evaluation) ? "points" : "percentage points";
  const name = (p: ScorePoint, other: ScorePoint) =>
    p.model.replace(/^Claude\s+/i, "") +
    " " +
    p.effort +
    (p.plan.name === other.plan.name ? "" : " on " + p.plan.name);
  const nameA = name(a, b),
    nameB = name(b, a);
  const gap =
    (Math.abs(delta) < 0.1
      ? "<0.1"
      : scoreDifferenceNumber.format(Math.abs(delta))) +
    " " +
    unit;
  const per =
    costMetric === "attemptCost"
      ? "per attempt"
      : costMetric === "fee"
        ? "a month"
        : "per " + subscriptionCostUnit(costMetric);
  const range = (r: ValueRange, f: (n: number) => string) =>
    f(r[0]) === f(r[1]) ? f(r[0]) : f(r[0]) + "–" + f(r[1]);
  const percent = (n: number) => Math.round(n * 100) + "%";
  // How much cheaper the cheaper option is, given its cost relative to the other one.
  const savings = (r: ValueRange) =>
    range([1 - r[1], 1 - r[0]], percent) + " cheaper " + per;
  const higher = delta > 0 ? nameB : nameA;
  let headline: string, detail: string;
  if (!ratio) {
    headline = delta === 0 ? "Same score" : higher + " scores higher";
    detail =
      delta === 0 ? "No cost comparison." : "+" + gap + ", no cost comparison.";
  } else {
    const bCheaper = ratio[1] < 1,
      aCheaper = ratio[0] > 1;
    if (!bCheaper && !aCheaper) {
      const equal = ratio[0] === 1 && ratio[1] === 1;
      headline =
        delta === 0
          ? "No difference"
          : equal
            ? higher + " wins"
            : higher + " scores higher";
      detail =
        (delta === 0 ? "Same score" : "+" + gap) +
        (equal ? ", same cost." : ", cost difference unclear.");
    } else {
      const cheaper = bCheaper ? nameB : nameA,
        cheaperRatio: ValueRange = bCheaper
          ? ratio
          : [1 / ratio[1], 1 / ratio[0]];
      if (delta === 0 || delta > 0 === bCheaper) {
        headline = cheaper + " wins";
        detail =
          (delta === 0 ? "Same score, " : "+" + gap + ", ") +
          savings(cheaperRatio) +
          ".";
      } else {
        headline = "Trade-off";
        detail =
          cheaper + " is " + savings(cheaperRatio) + " but " + gap + " lower.";
      }
    }
  }
  return (
    '<section class="point-comparison" aria-label="Selected point comparison"><p><strong>' +
    esc(headline) +
    ":</strong> " +
    esc(detail) +
    "</p></section>"
  );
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
    chips.innerHTML = [...(scoreHighlights ?? [])]
      .map(([key, [name, model, effort]], index) => {
        const point = plottedScorePoints.find((p) => scorePointKey(p) === key);
        const axis = plotAxis(
          point?.metric ?? "",
          plotEvaluations[$("plotBenchmark").value].unit,
        );
        return (
          '<div class="point-chip' +
          (point ? "" : " is-unavailable") +
          '" style="--point-color:' +
          planInk(name) +
          '">' +
          (scoreHighlights?.size === 2
            ? '<span class="point-reference">' +
              (index === 0 ? "A" : "B") +
              "</span>"
            : "") +
          '<button type="button" data-inspect-point="' +
          esc(key) +
          '"' +
          (point ? "" : " disabled") +
          '><span class="pinned-identity"><strong>' +
          esc(model.replace(/^Claude\s+/i, "") + " " + effort) +
          "</strong><small>" +
          esc(name) +
          "</small>" +
          (point
            ? '<small class="pinned-evidence">' +
              esc(pointCostEvidence(point)) +
              '</small><small class="pinned-evidence">' +
              esc(pointAllowanceSource(point)) +
              "</small>"
            : "") +
          "</span>" +
          (point
            ? '<span class="pinned-metric"><small>Score</small><strong>' +
              esc(point.scoreText) +
              '</strong></span><span class="pinned-metric"><small>' +
              esc(
                isSubscriptionCost(point.metric)
                  ? "Est. cost / " + subscriptionCostUnit(point.metric)
                  : point.metric === "attemptCost"
                    ? "API / attempt"
                    : axis.label.replace(/ \(log scale\)/, ""),
              ) +
              "</small><strong>" +
              esc(
                (isSubscriptionCost(point.metric) ? "≈ " : "") +
                  budgetRange([point.low, point.high], axis.format),
              ) +
              "</strong></span>"
            : '<span class="pinned-missing">Unavailable for this view</span>') +
          '</button><button type="button" data-remove-point="' +
          esc(key) +
          '" aria-label="' +
          esc("Unselect " + name + ", " + model + " " + effort) +
          '"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button></div>'
        );
      })
      .join("");
  const comparison = scoreFigure.querySelector("#scorePairComparison");
  if (comparison) comparison.innerHTML = selectedPointComparison();
  const clear = scoreFigure.querySelector<HTMLButtonElement>(
    "#clearScoreHighlights",
  );
  if (clear) clear.disabled = !scoreHighlights?.size;
  positionScoreLabels();
  syncScoreAxisGuides();
}
function hideScorePreview() {
  const peek = scoreFigure.querySelector<HTMLElement>("#scorePeek");
  if (peek) peek.hidden = true;
  scorePreviewPoint = null;
  syncScoreAxisGuides();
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
    esc(
      (isSubscriptionCost(point.metric) ? "≈ " : "") +
        budgetRange([point.low, point.high], axis.format),
    ) +
    "</strong><small>" +
    esc(
      isSubscriptionCost(point.metric)
        ? "Estimated / " + subscriptionCostUnit(point.metric)
        : point.metric === "attemptCost"
          ? "API / attempt"
          : axis.label.replace(/ \(log scale\)/, ""),
    ) +
    "</small></span>";
  if (isSubscriptionCost(point.metric))
    peek.insertAdjacentHTML(
      "beforeend",
      '<small class="peek-basis">' +
        esc(costBasisSummary(point.row)) +
        "</small>",
    );
  scorePreviewPoint = point;
  syncScoreAxisGuides();
}

let scoreRank = "score";
let scorePoints: ScorePoint[] = [];
let scoreUnavailable: UnavailableScore[] = [];
let scoreValuePick: ReturnType<typeof valueRecommendation<ScorePoint>> = null;
let scoreValueCaution: ReturnType<
  typeof reviewedValueRecommendation<ScorePoint>
>["caution"] = null;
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
// GDP.pdf v1.1 comes from the imported feed: AA states a per-task cost for
// 69 of its 70 runs, so it can be priced like the coding benchmarks.
function gdpPdfResults() {
  return data.benchmarkFeed.results.filter((r) => r.benchmark === "aa-gdp-pdf");
}
const gdpPdfRuns = new Map(
  gdpPdfResults().map((run) => [frontierKey(run.model, run.effort), run]),
);
const intelligence51Runs = new Map(
  data.intelligence51.map((run) => [frontierKey(run.model, run.effort), run]),
);
// Index points, not success percentages: scores keep their published units.
function pointScale(evaluation: string) {
  return ["intelligence", "intelligence51", "codingIndex"].includes(evaluation);
}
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
  { name: string; measures: string; axis: string; unit: string; source: string }
> = {
  codingIndex: {
    name: "AA Coding Agent Index v2.1",
    measures: "blend of three coding benchmarks",
    axis: "Coding Index points",
    unit: "benchmark attempts",
    source: codingIndexSource,
  },
  atlas: {
    name: "SWE-Atlas-QnA-AA",
    measures: "questions about a codebase",
    axis: "Repository understanding score",
    unit: "full-credit task equivalents",
    source: codingIndexSource,
  },
  ramp: {
    name: "Ramp SWE-Bench v2.1",
    measures: "real repository fixes",
    axis: "Ramp task pass rate",
    unit: "resolved tasks",
    source: data.sources.ramp,
  },
  deepswe: {
    name: "DeepSWE v1.1",
    measures: "repository engineering tasks",
    axis: "DeepSWE pass@1",
    unit: "resolved tasks",
    source: data.sources.deepswe,
  },
  frontier: {
    name: "FrontierCode-AA 2.0",
    measures: "repository coding",
    axis: "Repository coding score",
    unit: "full-credit task equivalents",
    source: data.sources.frontierBenchmark,
  },
  terminal: {
    name: "Terminal-Bench 4.1",
    measures: "command line work",
    axis: "Trials resolved",
    unit: "resolved tasks",
    source: data.sources.terminalSource,
  },
  intelligence: {
    name: "AA Intelligence Index v5.0.2",
    measures: "general reasoning",
    axis: "Intelligence Index points",
    unit: "weighted task attempts",
    source: data.sources.aa,
  },
  intelligence51: {
    name: "AA Intelligence Index v5.1",
    measures: "general reasoning, current version",
    axis: "Intelligence Index v5.1 points",
    unit: "weighted task attempts",
    source: data.sources.aa,
  },
  gdpPdf: {
    name: "GDP.pdf v1.1",
    measures: "professional questions on work documents",
    axis: "GDP.pdf score",
    unit: "answered tasks",
    source: "https://artificialanalysis.ai/evaluations/gdp-pdf",
  },
};
const plotNumber = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 3,
});
function repositoryPercent(run: RepositoryRun) {
  return run.reportedPercent ?? (100 * (run.passed ?? 0)) / (run.attempts ?? 0);
}
function plotScore(
  item:
    | (Pick<ScoreScenario, "model" | "effort"> & Partial<ScoreScenario>)
    | undefined,
  evaluation: string,
): ScoreResult {
  if (!item) return {};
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
  if (evaluation === "gdpPdf") {
    const run = gdpPdfRuns.get(frontierKey(item.model, item.effort));
    return run ? { score: run.score, source: run.source, cost: run.cost } : {};
  }
  if (evaluation === "intelligence51") {
    const run = intelligence51Runs.get(frontierKey(item.model, item.effort));
    return run
      ? {
          score: run.score,
          source: run.source,
          context: run.configuration,
          cost: run.costPerTask,
        }
      : {};
  }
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
function projectedEffortAllowance<Row extends ComparableAllowance>(row: Row) {
  const transferEffort = row.sampleEffort || row.sampleEfforts?.join(" / ");
  return {
    ...row,
    projectionBasis: "effort-transfer" as const,
    transferEffort,
    sampleEffort: null,
    scenarioEffort: null,
    category: "modeled",
    basis: "Allowance extrapolated from " + transferEffort,
    transferBasis: row.basis,
  };
}
function scoreAllowanceCandidates(plan: Plan): ComparableAllowance[] {
  const rows: ComparableAllowance[] = [
    ...data.subscriptionProjections.filter(
      (row) => row.plan === plan.name && currentSnapshot(row),
    ),
    ...comparisonCandidates(plan),
  ].filter((row) => {
    if (!includeModeledRow(row)) return false;
    if (!plan.modelAccess) return true;
    const model = row.workloadModel || row.model;
    return !!model && planComparesModel(plan, model);
  });
  if (!$("allowEffortEstimates").checked) return rows;
  // Transfer only the same model's API-valued allowance. Never transfer a score,
  // benchmark cost, model identity, incompatible rate basis or unknown allowance.
  const transfers = rows
    .filter(
      (row) =>
        (row.sampleEffort || row.sampleEfforts?.length) &&
        !row.fixedAllowance &&
        !row.projectionBasis &&
        !row.metered &&
        row.taskCostComparable !== false &&
        positive(row.low) &&
        finite(row.high) &&
        ["observed", "modeled"].includes(row.category ?? "") &&
        (!row.historicalSnapshot || row.id === "sol"),
    )
    .map(projectedEffortAllowance);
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
    const best = [...models].sort(codingStrengthOrder(models))[0];
    const indexed = best
      ? chartEfforts.filter((effort) => codingAgentRun({ model: best, effort }))
      : [];
    const levels = indexed.length || !best ? indexed : modelEfforts(plan, best);
    const levelSet = new Set(levels);
    automaticScoreChoices.set(key, {
      model: best,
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
    const value = (p: ScorePoint | UnavailableScore) => {
      if (scoreRank === "fee") return p.plan.price;
      if (scoreRank === "cost") return "low" in p ? p.low : undefined;
      return p.score;
    };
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
      const amounts: ValueRange | null = point
        ? [point.low, point.high]
        : gap?.amounts || null;
      const allowance = point?.row || gap?.row;
      const knownCap =
        !amounts &&
        allowance?.category === "published" &&
        allowance.fixedAllowance &&
        positive(allowance.low) &&
        positive(allowance.high)
          ? { ...allowance, low: allowance.low, high: allowance.high }
          : null;
      const cost = amounts
        ? budgetRange(
            amounts,
            plotAxis(metric, plotEvaluations[evaluation].unit).format,
          )
        : metric === "turns"
          ? "T3 turns unavailable"
          : metric === "turnCost"
            ? "T3 turn cost unavailable"
            : ["value", "tasks", "perDollar"].includes(metric)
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
        esc((amounts && subscriptionCost ? "≈ " : "") + cost) +
        (amounts
          ? subscriptionCost
            ? " / " + subscriptionCostUnit(metric)
            : metric === "turns"
              ? " turns/mo"
              : ""
          : "") +
        (amounts &&
        (allowance?.projectionBasis ||
          allowance?.turnProjectionBasis === "token-mix") &&
        !["subscriptionCost", "turnCost", "fee", "attemptCost"].includes(metric)
          ? " · est."
          : "") +
        "</span></div>" +
        (knownCap
          ? '<p class="rank-known-allowance">Published model cap: ' +
            link(
              knownCap.source,
              budgetRange([knownCap.low, knownCap.high], money) + "/mo",
            ) +
            (knownCap.provider === "OpenCode"
              ? " at OpenCode rates.<small>Shared pool; five-hour and weekly limits apply.</small>"
              : "") +
            "</p>"
          : "") +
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
        '<div class="score-model-fields"><label for="scoreModel' +
        controlIndex +
        '">Model<select class="control" id="scoreModel' +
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
        '">Reasoning<select class="control" id="scoreEffort' +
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
        .replace(/^subscription \$ \/ (.+) \(log scale\)$/, "Cost per $1"),
    ) +
    '</option><option value="fee"' +
    (scoreRank === "fee" ? " selected" : "") +
    ">Monthly fee</option></select></label>" +
    '<div class="score-key">' +
    cards +
    '</div><button type="button" class="rank-add text-button">Add or remove plans <span aria-hidden="true">+</span></button></section>'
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
      '<div class="point-selection"><div class="point-selection-content"><div id="scoreHighlights" aria-label="Selected points"></div><div id="scorePairComparison" role="status" aria-live="polite" aria-atomic="true"></div></div><button type="button" class="text-button" id="clearScoreHighlights">Clear</button></div>',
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
function isSubscriptionCost(metric: string) {
  return metric === "subscriptionCost" || metric === "turnCost";
}
function subscriptionCostUnit(metric: string) {
  return metric === "turnCost" ? "T3 turn" : "benchmark task";
}
// Monthly fee ÷ estimated attempts (API-equivalent allowance ÷ API cost per
// task). A task is an attempt, not a success-weighted completion. Reverse the
// allowance endpoints because a larger allowance means a smaller unit cost.
function subscriptionTaskCost(
  allowance: ValueRange,
  cost: number | null | undefined,
  price: number | null,
): ValueRange | null {
  if (
    !positive(price) ||
    !finite(price) ||
    !positive(cost) ||
    !finite(cost) ||
    !allowance.every((n) => finite(n) && n > 0)
  )
    return null;
  return [(price * cost) / allowance[1], (price * cost) / allowance[0]];
}
function plotAmounts(
  item: PlotInput,
  evaluation: string,
  metric: string,
  price: number | null,
): ValueRange | null {
  if (metric === "turns" || metric === "turnCost") {
    const estimate = monthlyTurnEstimate(item.row, item.benchmark, item.effort);
    if (metric === "turns") return estimate ? [estimate[0], estimate[1]] : null;
    if (
      !positive(price) ||
      !finite(price) ||
      !estimate?.slice(0, 2).every((n) => finite(n) && n > 0)
    )
      return null;
    const costs: ValueRange = [price / estimate[1], price / estimate[0]];
    return costs.every((n) => finite(n) && n > 0) ? costs : null;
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
  if (!positive(cost)) return null;
  if (metric === "subscriptionCost")
    return subscriptionTaskCost(item.value, cost, price);
  const weight = pointScale(evaluation)
    ? 1
    : finite(score)
      ? score / 100
      : null;
  if (weight === null) return null;
  const tasks: ValueRange = [
    (item.value[0] * weight) / cost,
    (item.value[1] * weight) / cost,
  ];
  if (metric === "tasks") return tasks;
  return positive(price) ? [tasks[0] / price, tasks[1] / price] : null;
}
function allowanceEffortLabel(row: ComparableAllowance) {
  if (row.projectionBasis === "shared-pool")
    return "estimated from " + (row.anchorModel || "shared pool");
  if (row.projectionBasis === "effort-transfer")
    return (
      "Allowance extrapolated from " +
      row.transferEffort +
      " · same-model assumption"
    );
  if (
    row.projectionBasis === "subscription-value-ratio" ||
    tokenMixEstimate(row)
  )
    return "Modeled across efforts · token-mix assumption";
  if (row.sampleEfforts?.length)
    return "Mixed " + row.sampleEfforts?.join(" / ") + " quota sample";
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
  if (isSubscriptionCost(metric))
    return {
      label:
        "Estimated subscription $ / " +
        subscriptionCostUnit(metric) +
        " (log scale)",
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
  nameModels(area, occupied);
}

type LabelBox = { left: number; right: number; top: number; bottom: number };

// Tiers priced in proportion to their usage land on (almost) the same mark.
// Group one model and level across plans when the marks can't be told apart.
function coincidentPoints(points: ScorePoint[]) {
  const groups: ScorePoint[][] = [];
  for (const point of points) {
    const group = groups.find(
      ([first]) =>
        frontierKey(first.model, first.effort) ===
          frontierKey(point.model, point.effort) &&
        Math.abs((first.x ?? 0) - (point.x ?? 0)) < 0.3 &&
        Math.abs((first.y ?? 0) - (point.y ?? 0)) < 0.3,
    );
    if (group) group.push(point);
    else groups.push([point]);
  }
  return groups;
}
const groupPlans = (group: ScorePoint[]) => [
  ...new Set(group.map((p) => p.plan.name)),
];

// Name each model once per plan, at its best result that has room. Sparse charts
// also name the other reasoning levels. Selected points carry their own labels,
// so the rest go quiet until the selection is cleared; hover and focus still
// identify every point.
function nameModels(area: HTMLElement, occupied: LabelBox[]) {
  area.querySelector(".model-names")?.remove();
  const selected = (point: ScorePoint) =>
    scoreHighlights?.has(scorePointKey(point));
  if (plottedScorePoints.some(selected)) return;
  const { clientWidth: width, clientHeight: height } = area;
  const layer = document.createElement("div");
  layer.className = "model-names";
  layer.setAttribute("aria-hidden", "true");
  area.append(layer);
  const place = (point: ScorePoint, text: string, level: boolean) => {
    const name = document.createElement("span");
    name.className = level ? "model-name is-level" : "model-name";
    name.textContent = text;
    layer.append(name);
    const { offsetWidth: w, offsetHeight: h } = name;
    const x = ((point.x ?? 0) / 100) * width;
    const y = (1 - (point.y ?? 0) / 100) * height;
    const gap = 11;
    const spot = [
      [x + gap, y - h / 2],
      [x - w - gap, y - h / 2],
      [x - w / 2, y - h - gap + 2],
      [x - w / 2, y + gap - 2],
      [x + gap - 3, y - h - 3],
      [x - w - gap + 3, y - h - 3],
      [x + gap - 3, y + 3],
      [x - w - gap + 3, y + 3],
    ].find(
      ([left, top]) =>
        left >= 0 &&
        left + w <= width &&
        top >= 0 &&
        top + h <= height &&
        !occupied.some(
          (box) =>
            left + w + 2 > box.left &&
            left < box.right + 2 &&
            top + h > box.top &&
            top < box.bottom,
        ),
    );
    if (!spot) {
      name.remove();
      return false;
    }
    const [left, top] = spot;
    occupied.push({ left, right: left + w, top, bottom: top + h });
    name.style.left = left + "px";
    name.style.top = top + "px";
    return true;
  };
  const groups = coincidentPoints(plottedScorePoints).sort(
    (a, b) => b[0].score - a[0].score,
  );
  const series = new Map<string, ScorePoint[][]>();
  for (const group of groups) {
    const key =
      frontierKey(group[0].model, "") + "\0" + groupPlans(group).join("\0");
    series.set(key, [...(series.get(key) ?? []), group]);
  }
  const levels: ScorePoint[] = [];
  for (const members of series.values()) {
    const named = members.find(([point]) =>
      place(
        point,
        point.model.replace(/^Claude\s+/i, "") + " · " + point.effort,
        false,
      ),
    );
    if (named)
      levels.push(
        ...members.filter((g) => g !== named).map(([point]) => point),
      );
  }
  if (groups.length <= 12)
    for (const point of levels) place(point, point.effort, true);
}

// Split a shared mark between its plans' colors.
function paintSharedMarks() {
  for (const group of coincidentPoints(plottedScorePoints)) {
    const inks = [...new Set(groupPlans(group).map(planInk))];
    if (inks.length < 2) continue;
    const slice = 100 / inks.length;
    const fill =
      "conic-gradient(" +
      inks
        .map((ink, i) => ink + " " + i * slice + "% " + (i + 1) * slice + "%")
        .join(",") +
      ")";
    for (const point of group)
      for (const pin of scoreFigure.querySelectorAll<HTMLElement>(
        ".score-pin[data-point-key=" + CSS.escape(scorePointKey(point)) + "]",
      ))
        pin.style.background = fill;
  }
}
function sharedMarksCaption(points: ScorePoint[]) {
  const shared = new Set(
    coincidentPoints(points)
      .map(groupPlans)
      .filter((plans) => plans.length > 1)
      .map((plans) => plans.sort().join(" and ")),
  );
  return shared.size
    ? '<p class="levels-caption shared-marks">Plans sharing dots: ' +
        esc([...shared].join("; ")) +
        ". Same model, nearly the same cost.</p>"
    : "";
}
function layoutScoreOverlays() {
  positionScoreLabels();
  layoutScoreAxisTags();
}
new ResizeObserver(layoutScoreOverlays).observe(scoreFigure);
document.fonts.ready.then(layoutScoreOverlays);

// A credit allowance modeled from an assumed token mix, applied at every effort.
function tokenMixEstimate(
  row:
    | Pick<ComparableAllowance, "turnProjectionBasis" | "sampleEffort">
    | null
    | undefined,
) {
  return row?.turnProjectionBasis === "token-mix" && !row.sampleEffort;
}
function allowanceEvidence(row: ComparableAllowance | undefined) {
  if (row?.projectionBasis === "shared-pool") return "Shared-pool estimate";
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
  const lowerCost = ["subscriptionCost", "turnCost", "attemptCost"].includes(
    metric,
  );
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
type RecommendationPoint = PointRange & {
  model: string;
  plan: { name: string; price: number };
  row?: {
    evidence?: { blockers: string[] };
    projectionBasis?: ComparableAllowance["projectionBasis"];
    turnProjectionBasis?: ComparableAllowance["turnProjectionBasis"];
    sampleEffort?: ComparableAllowance["sampleEffort"];
  };
};
function pointEvidenceBlockers(point: Pick<RecommendationPoint, "row">) {
  const blockers = [
    ...(point.row?.evidence?.blockers || ["Evidence not reviewed"]),
  ];
  if (point.row?.projectionBasis === "shared-pool")
    blockers.push("Allowance transferred across models");
  if (point.row?.projectionBasis === "effort-transfer")
    blockers.push("Allowance extrapolated across reasoning levels");
  if (point.row?.projectionBasis === "subscription-value-ratio")
    blockers.push("Value ratio transferred to this benchmark");
  if (tokenMixEstimate(point.row))
    blockers.push("Allowance modeled from an assumed token mix");
  return [...new Set(blockers)];
}
function reviewedValueRecommendation<Point extends RecommendationPoint>(
  points: Point[],
  metric: string,
) {
  const pick = valueRecommendation(points, metric);
  if (!pick || metric === "attemptCost") return { pick, caution: null };
  // Do not silently discard a weakly evidenced competitor and crown another.
  const uncertain = points
    .filter((p) => Number.isFinite(p.score) && p.score >= pick.bestScore - 3)
    .map((point) => ({ point, reasons: pointEvidenceBlockers(point) }))
    .filter((entry) => entry.reasons.length);
  return uncertain.length
    ? { pick: null, caution: uncertain }
    : { pick, caution: null };
}
function allowanceReviewReadout(
  row: ComparableAllowance | undefined,
  benchmarkTransfer = true,
) {
  const evidence = row?.evidence;
  if (!row || !evidence) return "";
  const reasons = benchmarkTransfer
    ? pointEvidenceBlockers({ row })
    : evidence.blockers;
  return (
    '<details class="allowance-review"><summary>Allowance evidence · ' +
    (reasons.length ? "review needed" : "documented") +
    "</summary>" +
    "<p>Review status as of " +
    esc(data.updated) +
    ".</p>" +
    "<p>Sample date: " +
    esc(evidence.sampledOn || "not recorded") +
    " · Evidence reviewed: " +
    esc(evidence.reviewedOn || "not recorded") +
    ". A recent review does not make an old sample new.</p>" +
    (evidence.sourceDataOn
      ? "<p>Source record dated " +
        esc(evidence.sourceDataOn) +
        "; this is separate from the experiment date.</p>"
      : "") +
    "<p>Source plan: " +
    esc(evidence.samplePlan || "not recorded") +
    " · Recorded level: " +
    esc(row.sampleEffort || row.transferEffort || "not reported") +
    ".</p>" +
    "<p>" +
    esc(evidence.monthlyBasis || "Monthly conversion not documented") +
    "</p><p>Token mix: " +
    esc(evidence.tokenMix || "not recorded") +
    "</p>" +
    (evidence.uncertaintyFraction
      ? "<p>Displayed ranges include the source’s approximate ±" +
        Math.round(evidence.uncertaintyFraction * 100) +
        "% measurement uncertainty. This is not a confidence interval and does not bound workload or tier-transfer error.</p>"
      : "<p>No quantified error bound is available. A single amount is a scenario estimate, not a precise entitlement.</p>") +
    "<ul>" +
    [...new Set([...reasons, ...evidence.notes])]
      .map((note) => "<li>" + esc(note) + "</li>")
      .join("") +
    "</ul>" +
    "<p>" +
    link(evidence.source, "Allowance evidence source") +
    "</p></details>"
  );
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
// A reasoning curve must hold its allowance assumptions constant. Adjacent
// levels from separate quota samples are separate observations, not a curve.
function effortTrailBasis(point: ScorePoint) {
  if (["attemptCost", "fee"].includes(point.metric)) return point.context || "";
  return JSON.stringify([
    point.context,
    point.row?.id,
    point.row?.source,
    point.usedAllowance,
    point.row?.transferEffort || point.row?.sampleEffort || null,
  ]);
}
function pointAllowanceSource(point: ScorePoint) {
  if (["attemptCost", "fee"].includes(point.metric) || !point.usedAllowance)
    return "";
  let source = "Allowance source";
  try {
    source = new URL(point.valueSource ?? "").hostname.replace(/^www\./, "");
  } catch {}
  return (
    "≈ " +
    budgetRange(point.usedAllowance, estimateMoney) +
    " API value/month · " +
    source
  );
}
function costBasisSummary(row: ComparableAllowance | undefined) {
  if (row?.projectionBasis === "shared-pool")
    return "estimated from " + (row.anchorModel || "shared pool");
  if (row?.projectionBasis === "effort-transfer")
    return "Allowance reused from " + row.transferEffort + " reasoning";
  if (row?.projectionBasis === "subscription-value-ratio")
    return "Estimated from the subscription/API value ratio";
  if (row?.evidence?.samplePlan && row.evidence.samplePlan !== row.plan)
    return "Allowance scaled from " + row.evidence.samplePlan;
  return row?.category === "observed"
    ? "Based on a recorded usage sample"
    : row?.fixedAllowance && row?.category === "published"
      ? "Based on a published credit allowance"
      : "Based on an estimated monthly allowance";
}
function costEvidenceSummary(points: ScorePoint[]) {
  const usage = !isSubscriptionCost(points[0]?.metric ?? "");
  const plans = [...new Set(points.map((p) => p.plan.name))];
  const rows = plans
    .map((name) => {
      const matching = points.filter((p) => p.plan.name === name);
      const sources = [
        ...new Map(matching.map((p) => [p.valueSource, p])).values(),
      ];
      const basis = [
        ...new Set(
          matching.map((p) =>
            costBasisSummary(p.row).replace(
              /from (Low|Medium|High|Xhigh|Max) reasoning/,
              "across reasoning levels",
            ),
          ),
        ),
      ];
      return (
        "<li><strong>" +
        esc(name) +
        "</strong><span>" +
        esc(basis.join(". ")) +
        ".</span>" +
        sources
          .map((p) =>
            link(
              p.valueSource,
              sources.length > 1 ? p.model + " source" : "Allowance source",
            ),
          )
          .join(" · ") +
        "</li>"
      );
    })
    .join("");
  return (
    '<details class="value-evidence-note"><summary>About these ' +
    (usage ? "usage" : "cost") +
    " estimates</summary><p>" +
    (usage
      ? "Scores come from benchmark runs. Included usage is calculated from allowance samples and workload estimates."
      : points[0]?.metric === "turnCost"
        ? "Scores come from the selected benchmark. T3 turn costs use average T3 Code turn costs and estimated subscription allowances."
        : "Scores and API costs come from benchmark runs. Subscription costs are calculated from estimated monthly usage, so they are approximate.") +
    "</p>" +
    "<ul>" +
    rows +
    "</ul><p>No best-value recommendation: these allowance estimates are not precise enough to establish a reliable winner.</p></details>"
  );
}

function valuePickSummary(incomplete: UnavailableScore[]) {
  if (!scoreValuePick)
    return scoreValueCaution ? costEvidenceSummary(plottedScorePoints) : "";
  const { point, runner, bestScore, ratio, metric } = scoreValuePick;
  const units = {
    turns: "estimated turns",
    tasks: "estimated benchmark tasks",
    perDollar: "estimated benchmark tasks",
    value: "API-equivalent allowance",
    subscriptionCost: "estimated benchmark task attempts",
    turnCost: "estimated T3 turns",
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
    "<p>Subscription value picks also require recent, documented allowance evidence for all near-top contenders, without cross-plan or cross-effort extrapolation. Select the plan name to inspect this exact model, level and its source calculation.</p></details></aside>"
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
  syncT3ProvisionalNote(t3CodingFor(point || gap));
  for (const card of scoreFigure.querySelectorAll<HTMLElement>(
    "[data-editor-plan]",
  )) {
    const active = card.dataset.editorPlan === name;
    card.classList.toggle("is-active", active);
    card
      .querySelector(".rank-plan")
      ?.setAttribute("aria-expanded", String(active));
  }
  if (point && scoreHighlights?.has(scorePointKey(point)))
    scoreFocus = scorePointKey(point);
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
  syncScoreAxisGuides();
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
        isSubscriptionCost(gap.metric)
          ? "Subscription / " + subscriptionCostUnit(gap.metric)
          : gap.metric === "attemptCost"
            ? "API / attempt"
            : "Selected measure",
      ) +
      "</dt><dd>Unknown</dd></div><div><dt>Monthly fee</dt><dd>" +
      esc(planPrice(gap.plan)) +
      "</dd></div></dl>" +
      "<span>" +
      esc(gap.workload) +
      '</span><p class="coverage-gaps">' +
      esc(gap.gapLabels.join(" · ")) +
      "</p><p>" +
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
    const apiTaskCost = point.apiTaskCost;
    const attempts = point.usedAllowance.map((n) => n / apiTaskCost);
    $("scoreReadout").innerHTML =
      "<strong>" +
      providerMark(point.plan.name) +
      esc(point.plan.name) +
      "</strong>" +
      '<dl class="score-facts"><div><dt>Benchmark score</dt><dd>' +
      link(point.source, point.scoreText) +
      '</dd></div><div><dt>Est. subscription / benchmark task</dt><dd><span class="estimate-sign" aria-label="approximately">≈ </span>' +
      esc(budgetRange([point.low, point.high], estimateMoney)) +
      "</dd></div><div><dt>Monthly fee</dt><dd>" +
      esc(planPrice(point.plan)) +
      "</dd></div></dl>" +
      "<span>" +
      benchmark +
      "</span>" +
      '<div class="estimate-evidence">' +
      link(point.valueSource, allowanceEvidence(point.row), "evidence-label") +
      titledBasis(point.row, "span") +
      "</div>" +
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
      allowanceReviewReadout(point.row) +
      codingComponents(point) +
      selectedPlanTradeoffs(point.plan);
    return;
  }
  if (point.metric === "turnCost") {
    const turns = [point.plan.price / point.high, point.plan.price / point.low];
    $("scoreReadout").innerHTML =
      "<strong>" +
      providerMark(point.plan.name) +
      esc(point.plan.name) +
      '</strong><dl class="score-facts"><div><dt>Benchmark score</dt><dd>' +
      link(point.source, point.scoreText) +
      "</dd></div><div><dt>Est. subscription / T3 turn</dt><dd>≈ " +
      esc(budgetRange([point.low, point.high], estimateMoney)) +
      "</dd></div><div><dt>Monthly fee</dt><dd>" +
      esc(planPrice(point.plan)) +
      "</dd></div></dl><span>" +
      benchmark +
      '</span><details class="selected-calculation"><summary>Calculation &amp; sources for this plan</summary><p>' +
      link(point.plan.src, planPrice(point.plan)) +
      " ÷ " +
      esc(budgetRange(turns, estimateCount.format)) +
      " estimated T3 turns/month = " +
      esc(budgetRange([point.low, point.high], taskCostMoney)) +
      " per T3 turn.</p><p>" +
      (point.turnCost || "") +
      "</p><p>" +
      link(point.valueSource, allowanceEvidence(point.row)) +
      " · " +
      Math.round(share * 100) +
      "% model allowance use. " +
      esc(point.row.basis || "") +
      "</p>" +
      subscriptionProjectionMethod(point.row) +
      "</details>" +
      allowanceReviewReadout(point.row) +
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
    '<div class="estimate-evidence">' +
    link(point.valueSource, pointCostEvidence(point), "evidence-label") +
    "</div>" +
    '<details class="selected-calculation"><summary>Estimate assumptions &amp; sources</summary><p>' +
    link(point.valueSource, point.amountText) +
    "</p>" +
    (["turns", "turnCost"].includes(point.metric)
      ? "<p>" + point.turnCost + "</p>"
      : "") +
    subscriptionProjectionMethod(point.row) +
    "</details>" +
    (point.metric !== "fee" ? allowanceReviewReadout(point.row) : "");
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
    resetPointInspection();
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
      if (!scoreHighlights?.size) resetPointInspection();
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
    if (select) selectScorePoint(select.dataset.modelPlan);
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

function t3CodingFor(
  point?: { model?: string; effort?: string; xEffort?: string } | null,
) {
  if (!point?.model || !point.effort) return null;
  const effort = point.xEffort || point.effort;
  return (
    data.benchmarkCosts.find(
      (row) =>
        frontierKey(row.model, "") === frontierKey(point.model, "") &&
        row.effort === effort,
    ) ?? null
  );
}
function t3ProvisionalQualifier(coding?: BenchmarkCost | null) {
  if (!coding?.provisional) return "";
  return coding.basis
    ? " " + esc(coding.basis)
    : " This selection’s T3 cost is provisional.";
}
function selectedT3Coding() {
  const highlighted = [...(scoreHighlights?.values() ?? [])].at(-1);
  if (highlighted) {
    const [, model, effort] = highlighted;
    return t3CodingFor({ model, effort });
  }
  return t3CodingFor(
    scorePoints.find((p) => p.plan.name === scoreSelection) ||
      scoreUnavailable.find((p) => p.plan.name === scoreSelection),
  );
}
function syncT3ProvisionalNote(coding?: BenchmarkCost | null) {
  const note = document.getElementById("t3ProvisionalNote");
  if (!note) return;
  note.innerHTML = t3ProvisionalQualifier(coding ?? null);
}
function t3TurnCost(
  coding: BenchmarkCost | null | undefined,
  effort: string | undefined,
) {
  const cost = finite(coding?.turnCost)
    ? link(coding.turnSource, "T3 " + measure(coding.turnCost) + "/turn")
    : "T3 cost/turn unavailable";
  const sample = coding?.turnSample;
  const sampleDetail =
    sample &&
    typeof sample.turns === "number" &&
    typeof sample.users === "number"
      ? " · " +
        int.format(sample.turns) +
        " turns / " +
        int.format(sample.users) +
        " users · " +
        esc(sample.window)
      : "";
  const provisional =
    coding?.provisional && coding.basis
      ? " · " + esc(coding.basis)
      : coding?.provisional
        ? " · Provisional"
        : "";
  return cost + " · " + esc(effort) + sampleDetail + provisional;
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
  if (item?.row?.reading === "own" && /fallback/i.test(item.effort || ""))
    return "The Fable-only allowance cannot price a mixed-model fallback run.";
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
// A benchmark result, API task cost and usable subscription allowance are
// separate evidence. Report every missing prerequisite instead of "untested".
function comparisonGaps(
  plan: Plan,
  item: ScoreScenario | undefined,
  evaluation: string,
  metric: string,
) {
  const result = plotScore(item, evaluation),
    gaps = [];
  if (!finite(result.score)) gaps.push("Score not indexed");
  if (metric === "fee") {
    if (!Number.isFinite(plan.price) || plan.metered)
      gaps.push("Monthly fee unavailable");
    return gaps;
  }
  if (
    ["subscriptionCost", "attemptCost", "tasks", "perDollar"].includes(
      metric,
    ) &&
    !positive(result.cost)
  )
    gaps.push("API task cost unavailable");
  if (
    ["turns", "turnCost"].includes(metric) &&
    !positive(item?.benchmark?.turnCost)
  )
    gaps.push("Turn cost not indexed");
  if (metric !== "attemptCost") {
    if (!item?.value || !(item.value[0] > 0))
      gaps.push("Subscription allowance unknown");
    else if (
      !allowanceMatches(item.row, item.effort) &&
      !(
        ["turns", "turnCost", "value"].includes(metric) &&
        item.row.turnProjectionBasis === "token-mix"
      )
    )
      gaps.push("Allowance level mismatch");
    if (metric !== "value" && item?.row?.taskCostComparable === false)
      gaps.push("Incompatible cost basis");
    if (isSubscriptionCost(metric) && !positive(plan.price))
      gaps.push("Positive monthly fee required");
  }
  return gaps;
}
function pointCostEvidence(point: ScorePoint) {
  if (point.metric === "attemptCost") return "Reported API cost";
  if (point.metric === "fee") return "Published monthly fee";
  const measure = isSubscriptionCost(point.metric) ? "Cost" : "Usage";
  if (point.row?.projectionBasis === "shared-pool")
    return (
      measure + " estimated from " + (point.row.anchorModel || "shared pool")
    );
  if (point.row?.projectionBasis === "effort-transfer")
    return (
      measure + " estimated from " + point.row.transferEffort + " allowance"
    );
  if (point.row?.category === "observed" && !point.row?.projectionBasis)
    return measure + " based on a usage sample";
  if (point.row?.category === "published")
    return measure + " based on published allowance";
  return (
    "Estimated subscription " +
    (isSubscriptionCost(point.metric) ? "cost" : "usage")
  );
}
function usageEstimateGap(item: ScoreScenario | undefined, metric: string) {
  const row = item?.row,
    effort = item?.effort;
  if (!row || !finite(row.low) || !finite(row.high))
    return "The subscription allowance is not quantified for this model; monthly usage cannot be estimated.";
  if (row.taskCostComparable === false)
    return "The allowance and task measurements use incompatible API rates.";
  const tokenMixUsage =
    row.turnProjectionBasis === "token-mix" &&
    ["turns", "turnCost", "value"].includes(metric);
  if (!allowanceMatches(row, effort) && tokenMixEstimate(row) && !tokenMixUsage)
    return (
      "This allowance is modeled from published credits with an assumed token mix and has no reasoning level. Enable “Include quota estimates” in usage assumptions to apply it at " +
      esc(effort) +
      "."
    );
  if (!allowanceMatches(row, effort) && !tokenMixUsage)
    return (
      "Allowance measured at " +
      esc(
        row.sampleEffort ||
          row.sampleEfforts?.join(" / ") ||
          "an unspecified level",
      ) +
      ". Enable “Include quota estimates” in usage assumptions to extrapolate to " +
      esc(effort) +
      "."
    );
  if (
    ["turns", "turnCost"].includes(metric) &&
    !positive(item?.benchmark?.turnCost)
  )
    return (
      "No T3 turn-cost sample in this snapshot for " +
      esc(item?.model + " " + effort) +
      ". A benchmark score alone does not determine monthly turns."
    );
  return "No matching usage estimate for this selection.";
}
function subscriptionCostMethod(
  metric = "subscriptionCost",
  coding?: BenchmarkCost | null,
) {
  if (metric === "turnCost")
    return (
      '<p class="score-note"><b>T3 turn = one coding turn in the T3 Code dataset.</b> A benchmark task can take several turns. The score uses the selected benchmark; the turn cost uses the selected model and reasoning level’s T3 Code sample.<span id="t3ProvisionalNote">' +
      t3ProvisionalQualifier(coding) +
      '</span></p><p class="score-note">Monthly T3 turns = usable monthly API-equivalent allowance ÷ average T3 API cost per turn. Estimated subscription cost per T3 turn = monthly plan fee ÷ monthly T3 turns. The full fee is paid even when only part of the model allowance is used. Changing the score benchmark does not change this calculation for the same model, reasoning level and allowance source.</p><p class="score-note">Quota estimates and shared-pool assumptions are inherited from the selected allowance source. These are estimated coding-turn costs, not a guaranteed message quota. Costs decrease from left to right on a log scale; ranges reflect allowance uncertainty. Select a point for its calculation and sources.</p>'
    );

  return (
    '<p class="score-note">The initial benchmark is chosen for the most plottable results across your selected plans and axis. Explicit benchmark choices in shared links stay fixed. ' +
    link(codingIndexSource, "AA Coding Agent Index v2.1") +
    " is also available; it equally weights FrontierCode-AA 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA-AA. It uses published scores, without filling missing results. Reference agent and fallback settings are shown for each run. Imported comparison tables report whole-point scores and costs rounded to cents (checked 5 Dec 2026).</p>" +
    '<p class="score-note"><b>Task = one benchmark attempt.</b> A task is not a chat turn or a guaranteed successful completion. Coding Agent Index uses the published average API task cost across its three benchmarks. Intelligence Index uses its weighted average task cost. Scores retain the selected benchmark’s units; index points are not success percentages.</p>' +
    '<p class="score-note">Monthly attempts = usable monthly API-equivalent allowance ÷ measured API cost per attempt. Subscription cost per benchmark task = monthly plan fee ÷ monthly attempts. The full fee is paid even when you use only part of the allowance. Turns per month use the real T3 Code cost per turn, while cost per benchmark task uses that benchmark’s own token usage per task, so the two measure different work and can rank models differently.</p>' +
    '<p class="score-note">Scores and API task costs match the selected model, effort and agent. Allowance samples require the same effort; fixed dollar pools can cover any measured effort. Explicitly labeled modeled estimates transfer a sourced subscription/API value ratio to the selected run. That assumes a comparable token mix and billing behavior across efforts, not a measured quota at each effort. All usable allowance is assigned to this model; overages, separate API grants, historical resets and tax are excluded. Rate limits may prevent full use.</p>' +
    '<p class="score-note"><b>Trade-off frontier:</b> among the plotted plans, a strong trade-off has no potentially better combination of cost and reported score within these ranges. A stronger alternative must remain no more expensive across the full cost ranges, with a strict advantage in score or cost. Overlapping or touching cost ranges that leave the ordering unresolved are labeled separately. Exact ties are retained. The dotted line joins strong trade-offs; it does not imply intermediate plans. Reported scores are treated as given; cost ranges are not statistical confidence intervals. Access, limits and evidence quality still matter.</p>' +
    '<p class="score-note">Costs decrease from left to right, so the top right is better. The cost axis is logarithmic: equal distance means the same cost ratio. Ranges reflect allowance uncertainty; dots use the geometric midpoint. Missing or zero costs stay off the log axis. Open a plan’s calculation for its sources.</p>'
  );
}

function sharedPoolAnchorLinkLabel(row: ComparableAllowance) {
  const name = row.anchorModel || "anchor";
  const anchor = row.anchorId
    ? data.capacity.find((r) => r.id === row.anchorId)
    : undefined;
  // Only observed meter samples are "quota samples"; modeled anchors stay estimates.
  const kind =
    anchor?.category === "observed" ? "quota sample" : "allowance estimate";
  return "Same-plan " + name + " " + kind;
}
function subscriptionProjectionMethod(row: ComparableAllowance) {
  if (row.projectionBasis === "shared-pool")
    return (
      "<p><b>Shared-quota estimate, not a measured " +
      esc(row.workloadModel) +
      " allowance.</b> " +
      esc(row.method) +
      "</p>" +
      (row.poolAssumption ? "<p>" + esc(row.poolAssumption) + "</p>" : "") +
      "<p>" +
      link(row.source, sharedPoolAnchorLinkLabel(row)) +
      " · " +
      link(row.poolSource, "Documented shared-pool terms") +
      " · " +
      link(row.methodSource, "Equal debit-rate assumption") +
      "</p>" +
      "<p>Scores and API task costs use this exact model and reasoning level. Turn off “Include quota estimates” to require matched allowance evidence.</p>"
    );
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
      "<p>Turn off “Include quota estimates” in usage assumptions to require matched allowance evidence.</p>"
    );

  if (tokenMixEstimate(row) && !row.projectionBasis)
    return (
      "<p><b>Modeled across reasoning levels, not measured at this level.</b> " +
      "The provider publishes credits, not a dollar allowance. We convert them with an assumed token mix and apply the result at every reasoning level. Real reasoning output and cache hit rates change how far the credits go.</p>" +
      "<p>" +
      link(row.methodSource || row.source, "Token-mix method") +
      " · " +
      esc(row.method || "") +
      "</p>" +
      "<p>Turn off “Include quota estimates” in usage assumptions to hide these allowances on benchmark-task axes. Monthly T3 turns, cost per turn and API value always use the token-mix model.</p>"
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
    ". MyPriors is the default allowance source; tokenusage and SemiAnalysis figures are cross-checks.</p>" +
    "<p>Estimated cost = benchmark API cost ÷ " +
    esc(String(row.apiValueRatio)) +
    " ÷ allowance-use fraction. The source publishes a rounded ratio; no uncertainty interval is available.</p>" +
    (row.crossCheck && row.price
      ? "<p><b>Second reading.</b> " +
        link(row.crossCheck.source, esc(row.crossCheck.publisher)) +
        " puts this plan at about " +
        moneyRounded(row.crossCheck.monthlyValue) +
        " of API-equivalent usage a month (" +
        (row.crossCheck.basis === "derived"
          ? "scaled from another tier"
          : "measured on this plan") +
        (row.crossCheck.confirmed
          ? ", confirmed " + esc(row.crossCheck.confirmed)
          : ", no confirmation date") +
        "), against " +
        moneyRounded(row.price * (row.apiValueRatio ?? 0)) +
        " from the ratio above. The range shown runs between the two, so its other end is benchmark API cost × monthly fee ÷ that reading ÷ allowance-use fraction. " +
        esc(row.crossCheck.note) +
        "</p>"
      : "") +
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
// Older and smaller model lines answer no plan-choice question, so the extra
// level points leave them out unless a plan's own selected run uses one.
const secondaryChartModels =
  /\b(?:GPT-[\d.]+ (?:Terra|Luna)|Haiku [\d.]+|Gemini 4 (?:Carbon|Hydrogen))\b/i;
function comparisonVariants(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
  includeCoverage = true,
  everyLevel = false,
) {
  const points: ScorePoint[] = [],
    coverage: string[] = [];
  for (const plan of plans) {
    const choice = effectiveScoreChoice(plan);
    for (const model of comparisonModels(plan)) {
      if (
        !everyLevel &&
        secondaryChartModels.test(model) &&
        frontierKey(model, "") !== frontierKey(choice.model, "")
      )
        continue;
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
                  finite(n) && (isSubscriptionCost(metric) ? n > 0 : n >= 0),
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
        const gapOptions = candidates
          .map((r) => comparisonGaps(plan, r.item, evaluation, metric))
          .sort((a, b) => a.length - b.length);
        const reason =
          gapOptions[0]?.join(" · ") || "No compatible measurement";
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
              ) + (pointScale(evaluation) ? " pts" : "%"),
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
  const accessNotes = plans
    .filter(
      (
        p,
      ): p is PublishedPlan & {
        modelAccess: NonNullable<Plan["modelAccess"]>;
      } => p.modelAccess != null,
    )
    .map(
      (p) =>
        "<p><b>" +
        esc(p.name) +
        ":</b> " +
        esc(p.modelAccess.note) +
        " " +
        link(p.modelAccess.source, "Access terms") +
        " · checked " +
        esc(p.modelAccess.checked) +
        ".</p>",
    )
    .join("");
  return {
    points,
    coverage:
      '<details class="variant-coverage"><summary>Models &amp; levels · what can be plotted</summary><p>Available levels are selectable. “Score not indexed” means this snapshot has no matching result, not that the model has never been tested. API task costs and subscription allowances are separate: a published score alone cannot establish subscription value.</p>' +
      coverage.join("") +
      (accessNotes
        ? '<details class="coverage-access"><summary>Plan access &amp; limitations</summary>' +
          accessNotes +
          "</details>"
        : "") +
      "</details>",
  };
}
function benchmarkPointCount(
  plans: PublishedPlan[],
  evaluation: string,
  metric: string,
) {
  return (
    comparisonVariants(plans, evaluation, metric, false, true).points.length +
    comparisonCoverage(plans, evaluation, metric)
  );
}
function broadestBenchmark(plans: PublishedPlan[], metric: string) {
  return Object.keys(plotEvaluations)
    .map((key) => ({ key, count: benchmarkPointCount(plans, key, metric) }))
    .sort((a, b) => b.count - a.count)[0].key;
}
// Allowance dollars describe a usage scenario, not a benchmark run. Do not
// duplicate the same allowance once for every reasoning-level score. Include
// quota estimates is hidden here, so provisional rows stay in these scenarios
// without going through includeModeledRow. The stored checkbox preference is
// left unchanged and applies again after the user switches back to a cost axis.
const monthlyValueChoices = new Map<string, string>();
function monthlyValueScenarios(plan: Plan) {
  const allowances: ComparableAllowance[] = [
    ...planAllowanceRows(plan.name),
    ...data.subscriptionProjections.filter((r) => r.plan === plan.name),
  ];
  const rows = allowances
    .filter(
      (r) =>
        (!r.historicalSnapshot || r.id === "sol") &&
        finite(r.low) &&
        finite(r.high) &&
        r.high > 0,
    )
    .sort(
      (a, b) => comparisonEvidencePriority(a) - comparisonEvidencePriority(b),
    );
  const seen = new Set<string>();
  const scenarios: {
    key: string;
    row: ComparableAllowance;
    label: string;
    low: number;
    high: number;
    components: { model: string; value: number }[];
    mixed: boolean;
  }[] = [];
  for (const row of rows) {
    if (!finite(row.low) || !finite(row.high)) continue;
    const model = row.workloadModel || row.model || "";
    const identity = frontierKey(model, row.sampleEffort || "");
    if (seen.has(identity)) continue;
    seen.add(identity);
    const key = row.id || "projection:" + model;
    scenarios.push({
      key,
      row,
      label:
        model +
        (row.projectionBasis === "shared-pool"
          ? " · shared-quota estimate"
          : row.reading === "own"
            ? " only · unused remainder"
            : row.sampleEffort
              ? " · " + row.sampleEffort
              : ""),
      low: row.low * share,
      high: row.high * share,
      components: [{ model, value: row.low * share }],
      mixed: false,
    });
    if (row.mixedUsage) {
      const mix = row.mixedUsage;
      const components = mix.components.map((c) => ({
        ...c,
        value: c.weeklyApiValue * mix.weeksPerMonth * share,
      }));
      const total = components.reduce((sum, c) => sum + c.value, 0);
      scenarios.unshift({
        key: "mixed:" + model,
        row,
        label: mix.label,
        low: total,
        high: total,
        components,
        mixed: true,
      });
    }
  }
  return scenarios;
}
function renderMonthlyValue(plans: PublishedPlan[]) {
  scorePoints = [];
  scoreUnavailable = [];
  plottedScorePoints = [];
  scoreValuePick = null;
  scoreValueCaution = null;
  const rows = plans.map((plan) => {
    const options = monthlyValueScenarios(plan);
    const selected =
      options.find((r) => r.key === monthlyValueChoices.get(plan.name)) ||
      options[0];
    return { plan, options, selected };
  });
  const max = Math.max(1, ...rows.map((r) => r.selected?.high || 0));
  $("scoreFigureTitle").textContent = "Monthly API-equivalent usage";
  $("scoreDirection").textContent =
    "Longer bars mean more API-equivalent usage";
  $("scoreSettingsSummary").textContent =
    Math.round(share * 100) + "% of scenario usage";
  $("scoreScenario").textContent = Math.round(share * 100) + "%";
  $("scoreScenario").parentElement?.removeAttribute("hidden");
  scoreFigure.classList.remove("subscription-cost", "log-axis");
  scoreFigure.innerHTML =
    '<section class="monthly-value-view" aria-labelledby="monthlyValueTitle"><div class="monthly-value-heading"><div><h3 id="monthlyValueTitle">Monthly API value</h3><p>What your included usage would cost at API rates.</p></div></div>' +
    '<details class="monthly-value-context"><summary>How to read these estimates</summary><p>Choose a model or a shared-pool scenario for each plan. Model allowances share a plan’s limits; they cannot be added together. Reasoning levels do not create extra allowances. API-equivalent dollars are not cash credits or a measure of model quality. Longer bars mean more equivalent API spending, not necessarily a better plan.</p></details>' +
    (!rows.length
      ? "<p>Choose plans to compare their included usage.</p>"
      : "") +
    '<div class="monthly-value-rows">' +
    rows
      .map(({ plan, options, selected }, index) => {
        const row = selected?.row;
        const constraint = data.planInclusions[plan.name]?.modelLimits;
        const segments =
          selected?.components
            .map(
              (part, i) =>
                '<i class="monthly-value-segment segment-' +
                i +
                '" style="width:' +
                (part.value / max) * 100 +
                '%"></i>',
            )
            .join("") || "";
        const range =
          selected && selected.high > selected.low
            ? '<i class="monthly-value-range" style="left:' +
              (selected.low / max) * 100 +
              "%;width:" +
              ((selected.high - selected.low) / max) * 100 +
              '%"></i>'
            : "";
        return (
          '<article class="monthly-value-row" style="--point-color:' +
          planInk(plan.name) +
          '"><div class="monthly-value-identity"><h4>' +
          providerMark(plan.name) +
          esc(plan.name) +
          "</h4><span>" +
          esc(planPrice(plan)) +
          "</span></div>" +
          '<div class="monthly-value-measure"><label for="monthlyScenario' +
          index +
          '"><span class="sr">Usage scenario</span><select class="control" id="monthlyScenario' +
          index +
          '" data-monthly-plan="' +
          esc(plan.name) +
          '"' +
          (!options.length ? " disabled" : "") +
          ">" +
          (options.length
            ? options
                .map(
                  (option) =>
                    '<option value="' +
                    esc(option.key) +
                    '"' +
                    (option === selected ? " selected" : "") +
                    ">" +
                    esc(option.label) +
                    "</option>",
                )
                .join("")
            : "<option>Allowance not quantified</option>") +
          "</select></label><strong>" +
          esc(
            selected
              ? "≈ " + budgetRange([selected.low, selected.high], formats.money)
              : "Unknown",
          ) +
          "</strong>" +
          '<div class="monthly-value-track" aria-hidden="true">' +
          segments +
          range +
          "</div>" +
          (selected?.mixed
            ? '<div class="monthly-value-components">' +
              selected.components
                .map(
                  (c, i) =>
                    '<span><i class="segment-' +
                    i +
                    '"></i>' +
                    esc(c.model) +
                    " <b>" +
                    esc(formats.money(c.value)) +
                    "</b></span>",
                )
                .join("") +
              "</div>"
            : "") +
          (constraint
            ? '<p class="monthly-value-limit">' +
              esc(constraint.label) +
              ". " +
              (constraint.monthlyNote
                ? esc(constraint.monthlyNote)
                : selected?.mixed
                  ? "At full use: half the weekly quota for Fable, half for Opus."
                  : row?.reading === "own"
                    ? "100% here means all of Fable’s capped allowance; the other half of the plan is unused."
                    : "The remaining quota can be used with other included models.") +
              "</p>"
            : "") +
          (row
            ? '<details class="monthly-value-evidence"><summary>Estimate &amp; sources</summary><p>' +
              esc(
                selected.mixed
                  ? row.mixedUsage?.note
                  : row.method || row.limitations || row.basis,
              ) +
              "</p>" +
              (row.projectionBasis === "shared-pool" && row.poolAssumption
                ? "<p>" + esc(row.poolAssumption) + "</p>"
                : "") +
              "<p>Amounts scale to " +
              Math.round(share * 100) +
              "% of this scenario. Shared-pool scenarios split quota, not tokens or API dollars. Separate API credits are excluded.</p>" +
              link(row.source, "Allowance source") +
              (row.projectionBasis === "shared-pool"
                ? "<p>" +
                  link(row.poolSource, "Shared-quota terms") +
                  " · " +
                  link(row.methodSource, "Debit-rate assumption") +
                  "</p>"
                : "") +
              (selected.mixed
                ? "<p>Quota sample through " +
                  esc(row.evidence?.sampledOn) +
                  ". A single-account estimate with no quantified error bound; other workloads may differ.</p>"
                : allowanceReviewReadout(row, false)) +
              "</details>"
            : "<p>No quantified allowance source for this plan yet.</p>") +
          "</div></article>"
        );
      })
      .join("") +
    '</div><button type="button" class="text-button rank-add">Add or remove plans +</button></section>';
}
scoreFigure.addEventListener("change", (event) => {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement)) return;
  const name = select.dataset.monthlyPlan;
  if (!name) return;
  monthlyValueChoices.set(name, select.value);
  const id = select.id;
  renderChart();
  document.getElementById(id)?.focus({ preventScroll: true });
});

function renderScoreFigure(
  plans: PublishedPlan[],
  workloads = new Map<string, string | undefined>(),
) {
  const monthlyValue = $("plotValue").value === "value";
  scoreFigure.classList.toggle("monthly-value", monthlyValue);
  for (const id of ["plotBenchmark", "plotScale", "allowEffortEstimates"])
    $(id).closest("label")?.toggleAttribute("hidden", monthlyValue);
  $("allowEffortEstimates")
    .closest("label")
    ?.nextElementSibling?.toggleAttribute("hidden", monthlyValue);
  if (monthlyValue) {
    renderMonthlyValue(plans);
    return;
  }

  const evaluation = $("plotBenchmark").value;
  const definition = plotEvaluations[evaluation];
  const valuePicker = $("plotValue");
  const options = [...valuePicker.options];
  let subscriptionCost = isSubscriptionCost(valuePicker.value);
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
  const lowerIsBetter = [
    "subscriptionCost",
    "turnCost",
    "attemptCost",
    "fee",
  ].includes(metric);
  subscriptionCost = isSubscriptionCost(metric);
  $("scoreFigureTitle").textContent = subscriptionCost
    ? "Score vs " + subscriptionCostUnit(metric) + " cost"
    : (
        {
          attemptCost: "Score vs API cost",
          turns: "Score vs monthly turns",
          value: "Score vs included value",
          fee: "Score vs monthly fee",
          tasks:
            "Score vs monthly " +
            (pointScale(evaluation)
              ? "attempts"
              : evaluation === "frontier"
                ? "task equivalents"
                : "resolved tasks"),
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
    ? Math.round(share * 100) + "% model allowance use"
    : "Usage assumptions";
  // Say what each benchmark measures, and only list the ones with something to
  // plot for these plans and this axis. The selected one always stays listed.
  for (const option of $("plotBenchmark").options) {
    const count = comparisonCoverage(plans, option.value, metric);
    const empty = !count && !benchmarkPointCount(plans, option.value, metric);
    option.hidden = empty && !option.selected;
    option.textContent =
      plotEvaluations[option.value].name +
      " · " +
      plotEvaluations[option.value].measures +
      (empty
        ? " · no " +
          (isSubscriptionCost(metric) ? "cost data" : "data") +
          " for these plans"
        : !count
          ? " · other models and levels only"
          : count < plans.length
            ? " · " +
              count +
              "/" +
              plans.length +
              " " +
              (isSubscriptionCost(metric) ? "cost estimates" : "plans")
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
  const suffix = pointScale(evaluation) ? " pts" : "%";
  scorePoints = [];
  resolvedScoreChoices = new Map();
  const incomplete: UnavailableScore[] = [];
  for (const plan of plans) {
    const runs = byPlan.get(plan) ?? [];
    const preferredModel = workloads.get(plan.name);
    // Usage metrics have independent sources. Benchmark-derived task and cost
    // metrics still belong to the scoring run that produced them.
    const independent =
      ["turns", "turnCost"].includes(metric) || showsAllowance;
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
      ["turns", "turnCost"].includes(metric) && hasValue && item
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
          ? " per " +
            subscriptionCostUnit(metric) +
            (row?.projectionBasis === "subscription-value-ratio" ||
            tokenMixEstimate(row)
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
        : metric === "subscriptionCost"
          ? subscriptionCostGap(plan, item, evaluation)
          : ["tasks", "perDollar"].includes(metric) &&
              row &&
              positive(row.low) &&
              !allowanceMatches(row, level)
            ? link(row?.source, allowanceGap(row, level))
            : ["turns", "turnCost", "value"].includes(metric)
              ? usageEstimateGap(item, metric)
              : esc(axis.label) + " unavailable";
      const gapLabels = comparisonGaps(plan, item, evaluation, metric);
      incomplete.push({
        gapLabels,
        plan,
        row,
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
  const recommendation = reviewedValueRecommendation(scalePoints, metric);
  scoreValuePick = recommendation.pick;
  scoreValueCaution = recommendation.caution;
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
    pointScale(evaluation) && evaluation !== "codingIndex"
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
          subscriptionCostMethod(metric, selectedT3Coding()) +
          "</details>"
        : "") +
      "</div>" +
      scoreModelControls(plans, subscriptionCost, incomplete);
    layoutScoreDetails();
    if (incomplete.some((p) => p.plan.name === scoreSelection))
      selectScorePoint(scoreSelection);
    else resetPointInspection();
    return;
  }
  if (subscriptionCost) {
    tradeoffFrontier(scalePoints).forEach((result, index) => {
      scalePoints[index].frontier = result;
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
  scoreGuideFormat = (value: number) =>
    subscriptionCost
      ? taskCostMoney(value)
      : !logarithmic && ["value", "fee"].includes(metric)
        ? usageAxisLabel(value, "money")
        : axis.format(value);
  const ticks = axisTicks
    .map(
      (t, i) =>
        '<span class="score-x-tick ' +
        (i === 0
          ? "axis-start"
          : i === axisTicks.length - 1
            ? "axis-end"
            : "") +
        (t.position > 96 ? " tick-right" : t.position < 4 ? " tick-left" : "") +
        '" style="left:' +
        t.position +
        '%">' +
        esc(scoreGuideFormat?.(t.value) ?? axis.format(t.value)) +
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
        (pointScale(evaluation) ? "" : "%") +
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
          const segments: ScorePoint[][] = [];
          for (const point of points) {
            const last = segments.at(-1);
            if (
              last &&
              effortTrailBasis(last[last.length - 1]) ===
                effortTrailBasis(point)
            )
              last.push(point);
            else segments.push([point]);
          }
          return segments
            .filter((segment) => segment.length > 1)
            .map(
              (segment) =>
                '<polyline data-series="' +
                esc(points[0].plan.name + " · " + points[0].model) +
                '" data-levels="' +
                esc(segment.map((p) => p.effort).join(",")) +
                '"' +
                (segment.some(
                  (p) =>
                    p.row?.projectionBasis === "effort-transfer" ||
                    p.row?.projectionBasis === "shared-pool" ||
                    tokenMixEstimate(p.row),
                ) && !["attemptCost", "fee"].includes(metric)
                  ? ' stroke-dasharray="4 4"'
                  : "") +
                ' style="stroke:' +
                planInk(points[0].plan.name) +
                '" points="' +
                segment
                  .map(
                    (p) =>
                      pointX(p) +
                      "," +
                      (100 - ((p.score - yMin) / (yMax - yMin)) * 100),
                  )
                  .join(" ") +
                '"/>',
            )
            .join("");
        })
        .join("") +
      "</svg>"
    : "";
  const notes =
    (subscriptionCost
      ? subscriptionCostMethod(metric, selectedT3Coding())
      : "") +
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
          gdpPdf:
            "Estimated answers weight attempts by the share of GDP.pdf tasks that met every expert criterion, at Artificial Analysis’ measured cost per task.",
          intelligence51:
            "Estimated attempts use the weighted average cost per Intelligence Index v5.1 task, where Artificial Analysis publishes one for that exact setting.",
          codingIndex:
            "Estimated attempts use the published average API cost across the three Coding Agent Index benchmarks.",
          atlas:
            "Task cost for SWE-Atlas-QnA-AA is not imported; the composite task cost is not substituted.",
        }[evaluation] +
        "</p>"
      : "");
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
  scorePreviewPoint = null;
  scoreFigure.innerHTML =
    '<div class="score-main"><div class="score-plot-layout' +
    (subscriptionCost && incomplete.some((p) => finite(p.score))
      ? " has-score-only"
      : "") +
    '"><div class="score-plot"><div class="score-y-title">' +
    link(
      definition.source,
      definition.axis + " · " + scalePoints.length + " model / level results",
    ) +
    '</div><div class="score-area' +
    (scorePoints.length > 4 ? " many-points" : "") +
    '">' +
    yTicks +
    ticks +
    trails +
    (logScale
      ? logScale.ticks
          .map(
            (t) =>
              '<i class="score-log-grid" style="left:' +
              orientX(t.position) +
              '%" aria-hidden="true"></i>',
          )
          .join("")
      : "") +
    '<div class="score-axis-guides" aria-hidden="true"></div>' +
    marks +
    "</div>" +
    '<div class="score-x-title">' +
    esc(axisLabel) +
    "</div>" +
    mobileLegend +
    sharedMarksCaption(scalePoints) +
    (alternatives.length && !["attemptCost", "fee"].includes(metric)
      ? '<p class="levels-caption">Dashed lines reuse an allowance across levels.</p>'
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
  paintSharedMarks();
  layoutScoreDetails();
  const focused =
    scalePoints.find(
      (p) =>
        scorePointKey(p) === scoreFocus &&
        scoreHighlights?.has(scorePointKey(p)),
    ) ||
    scalePoints.find(
      (p) =>
        scoreHighlights?.has(scorePointKey(p)) &&
        p.plan.name === scoreSelection,
    ) ||
    scalePoints.find((p) => scoreHighlights?.has(scorePointKey(p))) ||
    scorePoints.find((p) => p.plan.name === scoreSelection);
  if (focused) selectScorePoint(focused.plan.name, focused);
  else if (incomplete.some((p) => p.plan.name === scoreSelection))
    selectScorePoint(scoreSelection);
  else resetPointInspection();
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
            intelligence: "AA Index v5.0.2",
            intelligence51: "AA Index v5.1",
            gdpPdf: "GDP.pdf",
          } as Record<string, string>
        )[evaluation];
        const score =
          (!stage.source || stage.id === "coding") &&
          finite(benchmarkScore?.score) &&
          (stage.id !== "coding" || evaluation !== "frontier")
            ? link(
                benchmarkScore.source,
                benchmarkScore.score.toFixed(1) +
                  (pointScale(evaluation) ? " pts" : "%") +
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
