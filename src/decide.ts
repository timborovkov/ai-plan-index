// Budget-first answer: what a monthly budget buys, ranked from the same
// allowance, score and cost evidence as the comparison chart.
type DecideOption = {
  plan: PublishedPlan;
  model: string;
  effort: string;
  score: number;
  source?: string | null;
  apiCost: number | null;
  value: ValueRange | null;
  unit: ValueRange | null;
  tasks: ValueRange | null;
  multiple: ValueRange | null;
  row?: ComparableAllowance;
  open: boolean | null;
  // The plan's usage is known but T3 Code has no turn data for this model.
  noTurnData?: boolean;
};
type DecideApiRun = {
  model: string;
  effort: string;
  score: number;
  cost: number;
  source?: string | null;
};

const decideWeights = new Map(
  data.openWeights.models.map((row) => [frontierKey(row.model, ""), row]),
);
let decideExpanded = "";

function decideOpenWeight(model: string | undefined) {
  const record = decideWeights.get(frontierKey(model, ""));
  return record ? record.openWeights : null;
}
function decideBudgetValue() {
  const value = Number($("decideBudget").value);
  return finite(value) && value > 0 ? value : 200;
}
// "Overall" blends three benchmarks so a visitor does not have to choose one.
// Each score is taken as a share of the best indexed score on that benchmark
// and the shares are averaged. A configuration needs all of them: averaging
// over fewer would flatter one that skipped the benchmark it is weakest on.
const decideOverallParts = ["frontier", "terminal", "intelligence51"];
const decideOverallMinimum = decideOverallParts.length;
const decideEvaluationNames: Record<string, string> = {
  overall: "overall",
  frontier: "FrontierCode",
  codingIndex: "AA Coding Agent Index",
  terminal: "Terminal-Bench",
  intelligence51: "AA Intelligence Index v5.1",
};
function decideScoreSuffix(evaluation: string) {
  return ["overall", "codingIndex", "intelligence51"].includes(evaluation)
    ? ""
    : "%";
}
function decideScoreText(score: number, evaluation: string) {
  return (
    score.toFixed(
      ["overall", "codingIndex", "atlas"].includes(evaluation) ? 0 : 1,
    ) + decideScoreSuffix(evaluation)
  );
}
function decideScoreLabel(evaluation: string) {
  return evaluation === "overall" ? "Overall score" : "Coding score";
}
// Work is counted in one of two units. A benchmark task is the same piece of
// work for every model, so it is the default. A coding turn is an average T3
// Code turn: real usage, but its size follows the session, not the work.
function decideWorkUnit() {
  return $("decideWork").value === "turns" ? "turns" : "tasks";
}
function decideNoun() {
  return decideWorkUnit() === "turns"
    ? { one: "turn", many: "turns", long: "coding turn", Long: "Coding turns" }
    : {
        one: "task",
        many: "tasks",
        long: "benchmark task",
        Long: "Benchmark tasks",
      };
}
function decideTurnCost(model: string, effort: string) {
  const cost = budgetBenchmarks.get(frontierKey(model, effort))?.turnCost;
  return positive(cost) ? cost : null;
}
const decideGeoMean = (values: number[]) =>
  Math.exp(values.reduce((sum, n) => sum + Math.log(n), 0) / values.length);
const decideRunKey = (o: { model: string; effort: string }) =>
  o.model + "|" + o.effort;
function decideCount(n: number) {
  if (n < 10) return n.toFixed(1).replace(/\.0$/, "");
  if (n < 1000) return String(Math.round(n));
  return estimateCount.format(n);
}
function decideCountRange(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map(decideCount);
  return low === high ? low : low + "–" + high;
}
function decideMoneyRange(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map((n) => "$" + decideCount(n));
  return low === high ? low : low + "–" + high;
}
function decideUnitText(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map(taskCostMoney);
  return low === high ? low : low + "–" + high;
}
function decideMultipleText(pair: ValueRange | null) {
  if (!pair) return "—";
  const text = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  const [low, high] = pair.map(text);
  return (low === high ? low : low + "–" + high) + "×";
}

// One configuration per plan: the Compare page's automatic model and effort
// when it has a score on this benchmark, otherwise the best scored alternative.
function decidePlanOptions(plan: PublishedPlan, evaluation: string) {
  const options: DecideOption[] = [];
  const turns = decideWorkUnit() === "turns";
  for (const model of comparisonModels(plan)) {
    for (const effort of modelEfforts(plan, model)) {
      const candidates = scoreCandidates(plan, { model, effort })
        .rows.map((row) => {
          const item = budgetScenario(row, effort);
          const result = plotScore(item, evaluation);
          return {
            row,
            item,
            result,
            unit: plotAmounts(
              item,
              evaluation,
              turns ? "turnCost" : "subscriptionCost",
              plan.price,
            ),
          };
        })
        // One agent for every Terminal-Bench score, so a vendor harness cannot win the ranking.
        .filter(
          (c) =>
            finite(c.result.score) &&
            (evaluation !== "terminal" ||
              c.result.context?.toLowerCase() === "mini-swe-agent"),
        )
        .sort(
          (a, b) =>
            Number(!a.unit) - Number(!b.unit) ||
            comparisonEvidencePriority(a.row) -
              comparisonEvidencePriority(b.row),
        );
      const best = candidates[0];
      if (!best || !finite(best.result.score)) continue;
      const unit = best.unit?.every(positive) ? best.unit : null;
      // Turns can count observed resets (Compare's setting). Show the usage
      // those turns were computed from, not the base allowance alone.
      const extra =
        turns && usageIncludesResets ? (best.row.reset || 0) * share : 0;
      const usage: ValueRange | null = best.item.value
        ? [best.item.value[0] + extra, best.item.value[1] + extra]
        : null;
      options.push({
        plan,
        model,
        effort,
        score: best.result.score,
        source: best.result.source,
        apiCost: turns
          ? decideTurnCost(model, effort)
          : positive(best.result.cost)
            ? best.result.cost
            : null,
        value: unit ? usage : null,
        unit,
        tasks: unit ? [plan.price / unit[1], plan.price / unit[0]] : null,
        multiple:
          unit && usage ? [usage[0] / plan.price, usage[1] / plan.price] : null,
        row: best.row,
        open: decideOpenWeight(model),
        noTurnData:
          turns &&
          !unit &&
          !decideTurnCost(model, effort) &&
          Boolean(
            plotAmounts(best.item, evaluation, "subscriptionCost", plan.price),
          ),
      });
    }
  }
  return options;
}
// The best score on each blended benchmark, over every indexed plan. Usage
// estimates play no part, so the scale does not move when one is switched off.
function decideOverallBest() {
  return new Map(
    decideOverallParts.map((part) => [
      part,
      Math.max(
        -1,
        ...[...decideOptions(part).values()].flat().map((o) => o.score),
      ),
    ]),
  );
}
function decideOverallOptions(plan: PublishedPlan) {
  const best = decideOverallBest();
  const runs = new Map<string, { part: string; option: DecideOption }[]>();
  for (const part of decideOverallParts)
    for (const option of decideOptions(part).get(plan.name) ?? []) {
      const key = decideRunKey(option);
      runs.set(key, [...(runs.get(key) ?? []), { part, option }]);
    }
  const options: DecideOption[] = [];
  for (const entries of runs.values()) {
    const scored = entries.filter(({ part }) => (best.get(part) ?? 0) > 0);
    if (scored.length < decideOverallMinimum) continue;
    const first = scored[0].option;
    // Work is only stated when every blended benchmark has a usage estimate.
    const priced = scored.every(({ option }) => option.tasks && option.unit);
    const tasks: ValueRange | null = priced
      ? [
          decideGeoMean(scored.map(({ option }) => option.tasks?.[0] ?? 1)),
          decideGeoMean(scored.map(({ option }) => option.tasks?.[1] ?? 1)),
        ]
      : null;
    const costs = scored.map(({ option }) => option.apiCost);
    options.push({
      ...first,
      score:
        (100 *
          scored.reduce(
            (sum, { part, option }) =>
              sum + option.score / (best.get(part) ?? 1),
            0,
          )) /
        scored.length,
      source: null,
      apiCost: costs.every(positive) ? decideGeoMean(costs) : null,
      value: tasks ? first.value : null,
      unit: tasks ? [plan.price / tasks[1], plan.price / tasks[0]] : null,
      tasks,
      multiple: tasks ? first.multiple : null,
    });
  }
  return options;
}
const decideCache = new Map<string, Map<string, DecideOption[]>>();
function decideOptions(evaluation: string) {
  const key = [
    evaluation,
    decideWorkUnit(),
    share,
    $("allowEffortEstimates").checked,
    usageIncludesResets,
  ].join("|");
  let plans = decideCache.get(key);
  if (!plans) {
    plans = new Map(
      data.catalog
        .filter((plan) => plan.billingUnit !== "seat")
        .map((plan) => [
          plan.name,
          evaluation === "overall"
            ? decideOverallOptions(plan)
            : decidePlanOptions(plan, evaluation),
        ]),
    );
    decideCache.set(key, plans);
  }
  return plans;
}
// A priority is a floor on capability, relative to the best score the budget
// can buy. Above the floor, the configuration covering the most work wins.
const decidePriorities: Record<
  string,
  {
    floor: number;
    kicker: string;
    why: string;
  }
> = {
  balanced: {
    floor: 0.85,
    kicker: "Best balance",
    why: "It covers the most work per month among plans scoring at least 85% of the best score you can afford.",
  },
  capable: {
    floor: 0.95,
    kicker: "Most capable",
    why: "It covers the most work per month among plans scoring within 5% of the best score you can afford.",
  },
  volume: {
    floor: 0.75,
    kicker: "Most work",
    why: "It covers the most work per month among plans scoring at least 75% of the best score you can afford.",
  },
};
function decidePriority() {
  const value = $("decidePriority").value;
  return decidePriorities[value] ? value : "balanced";
}
function decideTop(options: DecideOption[]) {
  const priced = options.filter((o) => o.tasks);
  return Math.max(
    -1,
    ...(priced.length ? priced : options).map((o) => o.score),
  );
}
// Plans rank on the middle of their work range, on a log scale, so a wide
// range is not judged by its pessimistic end alone.
const decideWork = (o: DecideOption) =>
  o.tasks ? Math.sqrt(o.tasks[0] * o.tasks[1]) : -1;
// Cross-benchmark guard: a configuration that looks strong on the chosen
// benchmark but falls below this share of the best affordable score on another
// coding benchmark is a single-benchmark outlier, and is not named as a pick.
// A configuration without a score on the other benchmark is not penalized.
const decideGuardBenchmarks = ["frontier", "codingIndex", "terminal"];
const decideGuardFloor = 0.7;
let decideWeak = new Set<DecideOption>();
function decideGuard(
  options: DecideOption[],
  evaluation: string,
  budget: number,
) {
  const weak = new Set<DecideOption>();
  const key = (o: DecideOption) => [o.plan.name, o.model, o.effort].join("|");
  for (const other of decideGuardBenchmarks) {
    if (other === evaluation) continue;
    const pool = [...decideOptions(other).values()]
      .flat()
      .filter((o) => o.plan.price <= budget);
    const top = decideTop(pool);
    if (top <= 0) continue;
    const scores = new Map(pool.map((o) => [key(o), o.score]));
    for (const option of options) {
      const score = scores.get(key(option));
      if (score !== undefined && score < top * decideGuardFloor - 1e-9)
        weak.add(option);
    }
  }
  return weak;
}
function decideClearsFloor(
  option: DecideOption,
  top: number,
  priority: string,
) {
  return (
    Boolean(option.tasks) &&
    option.score >= top * decidePriorities[priority].floor - 1e-9
  );
}
function decideEligible(option: DecideOption, top: number, priority: string) {
  return decideClearsFloor(option, top, priority) && !decideWeak.has(option);
}
function decideBest(
  options: DecideOption[],
  top: number,
  priority: string,
): DecideOption | undefined {
  let eligible = options.filter((o) => decideEligible(o, top, priority));
  // When the guard leaves nothing, the floor alone decides.
  if (!eligible.length)
    eligible = options.filter((o) => decideClearsFloor(o, top, priority));
  if (eligible.length)
    return eligible.sort(
      (a, b) =>
        decideWork(b) - decideWork(a) ||
        b.score - a.score ||
        a.plan.price - b.plan.price,
    )[0];
  const priced = options.filter((o) => o.tasks);
  return [...(priced.length ? priced : options)].sort(
    (a, b) => b.score - a.score || decideWork(b) - decideWork(a),
  )[0];
}
// Plans sold for open-weight models, such as OpenCode Go, also list a few
// models from the frontier labs with small caps. Nobody buys them for those,
// so picks and levels on such a plan come from its other models when it has any.
const decideFrontierLab = /^(GPT|Gemini|Grok|Claude|Haiku|Sonnet|Opus|Fable)\b/;
function decideLikely(options: DecideOption[]) {
  if (options[0]?.plan.cat !== "Model subscriptions") return options;
  const likely = options.filter((o) => !decideFrontierLab.test(o.model));
  return likely.length ? likely : options;
}
// The provider's own estimate of the requests a month covers on this model.
function decideRequests(option: DecideOption | undefined) {
  const monthly = option?.row?.publishedRequests?.monthly;
  return monthly ? monthly * share : null;
}
function decideRequestsText(option: DecideOption | undefined) {
  const requests = decideRequests(option);
  return requests ? "≈ " + decideCount(requests) + " requests" : "";
}
// The three capability levels every plan is compared at. They are the three
// priorities: a level is a floor on the score, on one scale for every plan.
const decideLevels: [string, string, string][] = [
  ["capable", "Top", "within 5% of the best"],
  ["balanced", "Strong", "within 15% of the best"],
  ["volume", "Good enough", "within 25% of the best"],
];
type DecidePlanRow = {
  plan: PublishedPlan;
  options: DecideOption[];
  levels: Record<string, DecideOption | undefined>;
  best: DecideOption;
};
// The run on one plan that covers the most work at a level. Without a usage
// estimate the plan can still reach the level; its work then stays unknown,
// and the cheapest run at the level is named, which is the one more usage
// would favour too.
function decideLevelBest(options: DecideOption[], top: number, level: string) {
  let eligible = options.filter((o) => decideEligible(o, top, level));
  if (!eligible.length)
    eligible = options.filter((o) => decideClearsFloor(o, top, level));
  if (eligible.length)
    return eligible.sort(
      (a, b) => decideWork(b) - decideWork(a) || b.score - a.score,
    )[0];
  return options
    .filter(
      (o) => !o.tasks && o.score >= top * decidePriorities[level].floor - 1e-9,
    )
    .sort(
      (a, b) =>
        (a.apiCost ?? Number.POSITIVE_INFINITY) -
          (b.apiCost ?? Number.POSITIVE_INFINITY) || b.score - a.score,
    )[0];
}
function decidePlanRow(options: DecideOption[], top: number): DecidePlanRow {
  const likely = decideLikely(options);
  return {
    plan: options[0].plan,
    // Likely models first, each model's levels together, best score on top.
    options: [...options].sort(
      (a, b) =>
        Number(likely.includes(b)) - Number(likely.includes(a)) ||
        b.score - a.score,
    ),
    levels: Object.fromEntries(
      decideLevels.map(([level]) => [
        level,
        decideLevelBest(likely, top, level),
      ]),
    ),
    best: [...likely].sort(
      (a, b) => b.score - a.score || decideWork(b) - decideWork(a),
    )[0],
  };
}
// A model limited to part of the plan's allowance, such as Fable on Claude.
function decideCapShare(option: DecideOption | undefined) {
  const part = option?.row?.mixedUsage?.components.find(
    (c) => c.model === option.model,
  );
  return part && part.quotaShare < 1 ? part.quotaShare : null;
}
function decideSingleRun(model: string, effort: string, evaluation: string) {
  const key = frontierKey(model, effort);
  const benchmark = budgetBenchmarks.get(key);
  const terminal = terminalByEffort.get(key);
  return plotScore(
    {
      model,
      effort,
      benchmark,
      terminal,
      resolved: terminal ? terminal.fraction * 100 : null,
      intelligence: benchmark?.aaScore,
    },
    evaluation,
  );
}
function decideModelRun(
  model: string,
  effort: string,
  evaluation: string,
): ScoreResult {
  const turnCost =
    decideWorkUnit() === "turns" ? decideTurnCost(model, effort) : undefined;
  if (evaluation !== "overall") {
    const run = decideSingleRun(model, effort, evaluation);
    return turnCost === undefined ? run : { ...run, cost: turnCost };
  }
  const best = decideOverallBest();
  const runs = decideOverallParts
    .map((part) => ({
      part,
      top: best.get(part) ?? 0,
      ...decideSingleRun(model, effort, part),
    }))
    // The same shared-harness rule as the subscription path.
    .filter(
      (run): run is typeof run & { score: number } =>
        finite(run.score) &&
        run.top > 0 &&
        (run.part !== "terminal" ||
          run.context?.toLowerCase() === "mini-swe-agent"),
    );
  if (runs.length < decideOverallMinimum) return {};
  const costs = runs.map((run) => run.cost);
  return {
    score:
      (100 * runs.reduce((sum, run) => sum + run.score / run.top, 0)) /
      runs.length,
    cost:
      turnCost !== undefined
        ? turnCost
        : costs.every(positive)
          ? decideGeoMean(costs)
          : null,
  };
}
// Pay-per-token reference: the best-scoring measured effort of each open model.
function decideOpenApiRuns(evaluation: string) {
  const runs: DecideApiRun[] = [];
  for (const record of data.openWeights.models) {
    if (!record.openWeights) continue;
    const measured = chartEfforts
      .map((effort) => ({
        effort,
        ...decideModelRun(record.model, effort, evaluation),
      }))
      .filter(
        (run): run is typeof run & { score: number; cost: number } =>
          finite(run.score) && positive(run.cost),
      )
      .sort((a, b) => b.score - a.score || a.cost - b.cost)[0];
    if (measured)
      runs.push({
        model: record.model,
        effort: measured.effort,
        score: measured.score,
        cost: measured.cost,
        source: measured.source,
      });
  }
  return runs.sort((a, b) => b.score - a.score || a.cost - b.cost);
}

function decideRank(rows: DecidePlanRow[], sort: string, priority: string) {
  const at = (row: DecidePlanRow) => row.levels[priority];
  const work = (o: DecideOption | undefined) => (o ? decideWork(o) : -2);
  const by: Record<string, (a: DecidePlanRow, b: DecidePlanRow) => number> = {
    value: (a, b) => work(at(b)) - work(at(a)) || b.best.score - a.best.score,
    score: (a, b) => b.best.score - a.best.score || work(at(b)) - work(at(a)),
    tasks: (a, b) =>
      work(b.levels.volume) - work(a.levels.volume) ||
      b.best.score - a.best.score,
    unit: (a, b) =>
      (at(a)?.unit?.[1] ?? Number.POSITIVE_INFINITY) -
        (at(b)?.unit?.[1] ?? Number.POSITIVE_INFINITY) ||
      b.best.score - a.best.score,
    fee: (a, b) => a.plan.price - b.plan.price || b.best.score - a.best.score,
  };
  return [...rows].sort(
    (a, b) =>
      (by[sort] || by.value)(a, b) ||
      a.plan.price - b.plan.price ||
      byAlpha(a.plan.name, b.plan.name),
  );
}
function decideTier(score: number, best: number) {
  const ratio = best > 0 ? score / best : 0;
  return ratio >= 0.94
    ? "Top tier"
    : ratio >= 0.8
      ? "Strong"
      : ratio >= 0.6
        ? "Capable"
        : "Basic";
}
function decideMeter(score: number, ceiling: number, label: string) {
  const width =
    ceiling > 0 ? Math.max(2, Math.min(100, (100 * score) / ceiling)) : 0;
  return (
    '<span class="decide-meter" role="img" aria-label="' +
    esc(label) +
    '"><i style="inline-size:' +
    width.toFixed(1) +
    '%"></i></span>'
  );
}
function decideModelLabel(option: DecideOption) {
  return esc(option.model) + " · " + esc(option.effort);
}
function decideEvidenceLabel(option: DecideOption) {
  const row = option.row;
  if (!row) return "";
  const kind = row.provisional
    ? "Provisional estimate, not measured yet"
    : row.projectionBasis === "subscription-value-ratio"
      ? "Modeled from measured accounts"
      : row.projectionBasis
        ? "Estimated from a related measurement"
        : row.category === "published"
          ? "Published by the provider"
          : row.category === "observed"
            ? "Measured on a real account"
            : "Modeled estimate";
  const main = link(row.source, kind) || esc(kind);
  const cross = row.crossCheck;
  if (!cross || !row.apiValueRatio) return main;
  // Two independent readings of the same plan: show both, rank between them.
  const first = (row.price ?? 0) * row.apiValueRatio;
  return (
    main +
    ". Two sources: Priors about " +
    money(first) +
    " and " +
    link(cross.source, esc(cross.publisher)) +
    " about " +
    money(cross.monthlyValue) +
    " of usage a month" +
    (cross.basis === "derived" ? " (scaled from another tier)" : "") +
    "; ranked on the middle of the two"
  );
}

function renderDecidePick(
  pick: DecideOption | undefined,
  budget: number,
  evaluation: string,
  ceiling: number,
  priority: string,
  balanced?: DecideOption,
  close: DecideOption[] = [],
) {
  const host = $("decidePick");
  if (!pick) {
    host.innerHTML =
      '<div class="shelf-label is-empty"><p class="shelf-kicker">Nothing indexed up to ' +
      esc(moneyRounded(budget)) +
      "</p><p>Raise the budget to see plans with a measured coding score.</p></div>";
    return;
  }
  const name = pick.plan.name;
  const facts =
    "<dl>" +
    "<div><dt>Model</dt><dd>" +
    decideModelLabel(pick) +
    "</dd></div>" +
    "<div><dt>" +
    decideScoreLabel(evaluation) +
    "</dt><dd>" +
    (link(pick.source, decideScoreText(pick.score, evaluation)) ||
      esc(decideScoreText(pick.score, evaluation)) +
        (evaluation === "overall" ? " of 100" : "")) +
    " <small>" +
    esc(decideTier(pick.score, ceiling)) +
    "</small>" +
    decideMeter(
      pick.score,
      ceiling,
      "Score " + decideScoreText(pick.score, evaluation),
    ) +
    "</dd></div>" +
    (pick.value
      ? "<div><dt>Usage you get</dt><dd>≈ " +
        esc(decideMoneyRange(pick.value)) +
        " at API prices <small>" +
        esc(decideMultipleText(pick.multiple)) +
        " the fee</small></dd></div>" +
        "<div><dt>Work it covers</dt><dd>" +
        (decideRequests(pick)
          ? esc(decideRequestsText(pick)) +
            " a month <small>provider’s estimate · ≈ " +
            esc(decideCountRange(pick.tasks)) +
            " " +
            decideNoun().long +
            "s</small>"
          : "≈ " +
            esc(decideCountRange(pick.tasks)) +
            " " +
            decideNoun().long +
            "s a month") +
        "</dd></div>"
      : "<div><dt>Usage you get</dt><dd>Not published or measured yet</dd></div>") +
    "</dl>";
  host.innerHTML =
    '<article class="shelf-label" data-plan="' +
    esc(name) +
    '">' +
    '<p class="shelf-kicker">' +
    esc(pick.tasks ? decidePriorities[priority].kicker : "Most capable") +
    " up to " +
    esc(moneyRounded(budget)) +
    " a month</p>" +
    '<div class="shelf-head"><h2>' +
    providerMark(name) +
    "<span>" +
    esc(name) +
    '</span></h2><p class="shelf-fee">' +
    esc(planPrice(pick.plan)) +
    "</p></div>" +
    '<div class="shelf-body">' +
    (pick.unit
      ? '<p class="shelf-unit' +
        (decideUnitText(pick.unit).includes("–") ? " is-range" : "") +
        '"><b>' +
        esc(decideUnitText(pick.unit)) +
        "</b><span>per " +
        decideNoun().long +
        "</span></p>"
      : '<p class="shelf-unit is-unknown"><b>?</b><span>cost per ' +
        decideNoun().one +
        " unknown</span></p>") +
    facts +
    "</div>" +
    '<p class="shelf-why">' +
    esc(
      pick.tasks
        ? decidePriorities[priority].why
        : "No plan at this budget has a usable usage estimate, so this is the highest score.",
    ) +
    (balanced?.tasks && pick.tasks && balanced.tasks[0] >= pick.tasks[0] * 10
      ? " <b>That buys very little here: about " +
        esc(decideCountRange(pick.tasks)) +
        " " +
        decideNoun().many +
        " a month. " +
        esc(balanced.plan.name) +
        " covers " +
        Math.round(balanced.tasks[0] / pick.tasks[0]) +
        "× the work for " +
        (pick.score - balanced.score).toFixed(1) +
        " points less.</b>"
      : "") +
    // These are estimates, so a narrow lead is not a real one.
    (close.length
      ? " <b>It is a close call: " +
        close
          .map(
            (o) =>
              esc(o.plan.name) +
              " covers about " +
              esc(decideCountRange(o.tasks)) +
              " " +
              decideNoun().many +
              " on " +
              decideModelLabel(o),
          )
          .join(" and ") +
        ", within 15%.</b>"
      : "") +
    (pick.row
      ? '</p><details class="shelf-evidence"><summary>How the usage is estimated</summary><p>' +
        decideEvidenceLabel(pick) +
        ".</p></details>"
      : "</p>") +
    '<div class="shelf-actions">' +
    link(
      pick.plan.src,
      "See the plan at " + name.split(" ")[0],
      "button-primary",
    ) +
    '<button type="button" class="text-button" data-decide-compare>Chart the top plans</button></div>' +
    "</article>";
}

function decideDelta(
  other: DecideOption,
  pick: DecideOption,
  evaluation: string,
) {
  const points = other.score - pick.score;
  const scoreText =
    Math.abs(points) < 0.05
      ? "the same score"
      : Math.abs(points).toFixed(1).replace(/\.0$/, "") +
        " points " +
        (points > 0 ? "higher" : "lower") +
        (evaluation === "overall" ? " overall" : "");
  let workText = "usage unknown";
  let workTone = "";
  if (other.tasks && pick.tasks) {
    // The same midpoint the ranking uses. Low ends alone would mark a plan
    // down for having a wider estimate.
    const ratio = decideWork(other) / decideWork(pick);
    workTone = ratio >= 1.05 ? "is-up" : ratio <= 0.95 ? "is-down" : "";
    workText =
      ratio >= 1.05
        ? (ratio < 10 ? ratio.toFixed(1) : Math.round(ratio)) + "× the work"
        : ratio <= 0.95
          ? "about " +
            (ratio >= 0.1
              ? Math.round(ratio * 100) + "% of the work"
              : "1/" + Math.round(1 / ratio) + " of the work")
          : "about the same work";
  }
  return { scoreText, workText, workTone, points };
}
const decideProvider = (o: DecideOption) =>
  providerKey(o.plan.name) || o.plan.name.split(" ")[0];
// Four fixed questions. When the picked plan is also the answer to one, the
// card names the model and level to switch to, never the plan against itself.
function renderDecideTradeoffs(
  options: DecideOption[],
  pick: DecideOption | undefined,
  evaluation: string,
  priority: string,
) {
  const host = $("decideTradeoffs");
  const note = $("decideTradeNote");
  if (!pick) {
    host.innerHTML = "";
    note.textContent = "";
    return;
  }
  note.textContent =
    "Compared with " +
    pick.plan.name +
    " on " +
    pick.model +
    " · " +
    pick.effort +
    ". " +
    (evaluation === "overall"
      ? "Points are on the overall score out of 100, which averages FrontierCode, Terminal-Bench and the AA Intelligence Index v5.1."
      : "Points are on " + decideEvaluationNames[evaluation] + ".") +
    " Work is the estimated number of " +
    decideNoun().long +
    "s a month.";
  const top = decideTop(options);
  const rivals = options.filter(
    (o) => decideProvider(o) !== decideProvider(pick),
  );
  const rival = decideBest(rivals, top, priority);
  // The priority's floor can hide a run just below it that does far more work.
  const similar =
    rival && decideWork(rival) < decideWork(pick) * 0.9
      ? rivals
          .filter(
            (o) =>
              o.plan === rival.plan &&
              !decideWeak.has(o) &&
              decideWork(o) >= decideWork(pick) * 0.9,
          )
          .sort((a, b) => b.score - a.score || decideWork(b) - decideWork(a))[0]
      : undefined;
  const ceiling = pick.plan.price * 0.5;
  const limit = moneyRounded(Math.floor(ceiling));
  const cheaper = options.filter((o) => o.plan.price <= ceiling);
  const cards: {
    title: string;
    hint: string;
    none: string;
    option?: DecideOption;
    also?: DecideOption;
  }[] = [
    {
      title: "If you want the most capable model",
      hint: "Choose this when the hardest problems matter more than volume.",
      none: "",
      option: decideBest(options, top, "capable"),
    },
    {
      title: "If you want the most work done",
      hint: "Choose this for a high volume of routine tasks.",
      none: "",
      option: decideBest(options, top, "volume"),
    },
    {
      title: "If you want another provider",
      hint: "The best match for the same priority from anyone else.",
      none: "No other provider has a scored plan within this budget.",
      option: rival,
      also: similar,
    },
    {
      title: "If you want to spend less",
      hint: "The same priority at " + limit + " or under.",
      none: "No plan at half the price or less has a measured score.",
      option: decideBest(cheaper, decideTop(cheaper), priority),
    },
  ];
  // `against` names the plan the work is measured against, for cards that list
  // two runs and could be read as comparing them with each other.
  const chips = (option: DecideOption, against = "") => {
    const delta = decideDelta(option, pick, evaluation);
    return (
      '<p class="trade-delta"><span class="' +
      (delta.points > 0.05 ? "is-up" : delta.points < -0.05 ? "is-down" : "") +
      '">' +
      esc(delta.scoreText) +
      '</span><span class="' +
      delta.workTone +
      '">' +
      esc(
        delta.workText +
          (against &&
            (delta.workText.endsWith("same work") ? " as " : " of ")) +
          against,
      ) +
      "</span></p>"
    );
  };
  const tradeRun = (option: DecideOption) =>
    '<p class="trade-run">' + decideModelLabel(option) + "</p>";
  host.innerHTML = cards
    .map(({ title, hint, none, option, also }) => {
      const head = '<article class="trade"';
      const heading = "<h3>" + esc(title) + "</h3>";
      if (!option)
        return (
          head +
          ">" +
          heading +
          '<p class="trade-hint">' +
          esc(none) +
          "</p></article>"
        );
      const samePlan = option.plan === pick.plan;
      const name = '<p class="trade-plan">' + providerMark(option.plan.name);
      if (samePlan && decideRunKey(option) === decideRunKey(pick))
        return (
          head +
          ' data-same="pick">' +
          heading +
          name +
          "<b>Already your pick</b></p>" +
          '<p class="trade-hint">' +
          decideModelLabel(option) +
          " on " +
          esc(option.plan.name) +
          " is the answer here too.</p></article>"
        );
      return (
        head +
        (samePlan
          ? ' data-same="plan">'
          : ' data-plan="' + esc(option.plan.name) + '">') +
        heading +
        name +
        "<b>" +
        (samePlan ? decideModelLabel(option) : esc(option.plan.name)) +
        "</b><span>" +
        (samePlan ? "same plan" : esc(planPrice(option.plan))) +
        "</span></p>" +
        // Two runs on one plan: name each above its own numbers.
        (also ? tradeRun(option) : "") +
        chips(option, also && pick.plan.name) +
        (also ? tradeRun(also) + chips(also, pick.plan.name) : "") +
        '<p class="trade-hint">' +
        (samePlan
          ? "Stay on " + esc(option.plan.name) + " and change the setting. "
          : "") +
        esc(hint) +
        (samePlan || also ? "" : " " + decideModelLabel(option) + ".") +
        "</p></article>"
      );
    })
    .join("");
}

// Every model and level the plan offers, with the level each one was chosen
// for, so the cost of a higher reasoning level sits next to its score.
function decideRunList(row: DecidePlanRow, evaluation: string) {
  const name = row.plan.name;
  const capped = row.options.find((o) => decideCapShare(o));
  let cap = "";
  const mix = capped?.row?.mixedUsage;
  if (capped && mix) {
    const rest = mix.components.find((c) => c.model !== capped.model);
    const restValue = rest
      ? rest.weeklyApiValue * mix.weeksPerMonth * share
      : 0;
    const restRun = rest
      ? [row.levels.balanced, row.levels.volume].find(
          (o) => o?.model === rest.model && o.apiCost,
        )
      : undefined;
    cap =
      '<p class="decide-cap"><b>' +
      esc(capped.model) +
      " can use up to " +
      Math.round((decideCapShare(capped) ?? 0) * 100) +
      "% of this plan’s weekly allowance.</b> Its figures stop at that cap." +
      (rest && restValue
        ? " The rest of the allowance still covers about " +
          esc(moneyRounded(restValue)) +
          " of " +
          esc(rest.model) +
          " usage a month" +
          (restRun?.apiCost
            ? ", roughly " +
              esc(decideCount(restValue / restRun.apiCost)) +
              " more " +
              decideNoun().many +
              " on " +
              decideModelLabel(restRun)
            : "") +
          "."
        : "") +
      "</p>";
  }
  const runs = row.options
    .map((run) => {
      const tags = decideLevels
        .filter(([level]) => row.levels[level] === run)
        .map(([, label]) => '<span class="tag tag-value">' + label + "</span>")
        .join("");
      return (
        '<div class="decide-run' +
        (tags ? " is-level" : "") +
        '" role="row"><span class="decide-run-name" role="cell"><b>' +
        decideModelLabel(run) +
        "</b>" +
        tags +
        '</span><span role="cell" data-label="Score">' +
        esc(decideScoreText(run.score, evaluation)) +
        '</span><span role="cell" data-label="Work per month">' +
        (decideRequests(run)
          ? esc(decideRequestsText(run)) +
            (run.tasks
              ? ' <small class="decide-run-sub">≈ ' +
                esc(decideCountRange(run.tasks)) +
                " " +
                decideNoun().many +
                "</small>"
              : "")
          : run.tasks
            ? "≈ " + esc(decideCountRange(run.tasks))
            : "—") +
        '</span><span role="cell" data-label="Cost per ' +
        decideNoun().one +
        '">' +
        esc(decideUnitText(run.unit)) +
        '</span><span role="cell" data-label="Usage at API prices">' +
        (run.value
          ? "≈ " +
            esc(decideMoneyRange(run.value)) +
            " <small>" +
            esc(decideMultipleText(run.multiple)) +
            " the fee</small>"
          : "—") +
        "</span></div>"
      );
    })
    .join("");
  return (
    cap +
    '<div class="decide-runs" role="table" aria-label="Models and reasoning levels on ' +
    esc(name) +
    '"><p class="decide-runs-title"><b>Every model and reasoning level on this plan</b> Each line is the whole month spent on that one setting. Higher levels think longer, so they score more and use the plan up faster. How much usage you get also depends on the model.' +
    (row.options.some((o) => decideRequests(o))
      ? " Requests are the provider’s own estimate for typical use of that model, the same at every level; a " +
        decideNoun().long +
        " is many requests."
      : "") +
    "</p>" +
    '<div class="decide-run decide-run-head" role="row"><span role="columnheader">Model · level</span><span role="columnheader">Score</span><span role="columnheader">Work per month</span><span role="columnheader">Cost per ' +
    decideNoun().one +
    '</span><span role="columnheader">Usage at API prices</span></div>' +
    runs +
    "</div>"
  );
}
function decideLevelCell(
  row: DecidePlanRow,
  level: string,
  label: string,
  active: boolean,
  evaluation: string,
  maxTasks: number,
) {
  const option = row.levels[level];
  const share = decideCapShare(option);
  // A plan below every level still says what its best model is.
  const below =
    level === "volume" && decideLevels.every(([key]) => !row.levels[key])
      ? row.best
      : undefined;
  return (
    '<span class="decide-cell decide-level' +
    (active ? " is-active" : "") +
    (option ? "" : " is-none") +
    '" data-level="' +
    level +
    '" data-label="' +
    label +
    '">' +
    (option
      ? (decideRequests(option)
          ? "<b>≈ " +
            esc(decideCount(decideRequests(option) ?? 0)) +
            " <small>requests</small></b>"
          : option.tasks
            ? "<b>≈ " +
              esc(decideCountRange(option.tasks)) +
              " <small>" +
              decideNoun().many +
              "</small></b>"
            : "<b><small>" +
              (option.noTurnData ? "No turn data yet" : "Usage not published") +
              "</small></b>") +
        '<span class="decide-level-model">' +
        decideModelLabel(option) +
        " <small>" +
        esc(decideScoreText(option.score, evaluation)) +
        (share ? " · " + Math.round(share * 100) + "% of allowance" : "") +
        (decideRequests(option) && option.tasks
          ? " · ≈ " +
            esc(decideCountRange(option.tasks)) +
            " " +
            decideNoun().many
          : "") +
        "</small></span>" +
        (option.tasks
          ? '<span class="decide-meter is-work" aria-hidden="true"><i style="inline-size:' +
            Math.max(1.5, (100 * option.tasks[0]) / maxTasks).toFixed(1) +
            '%"></i></span>'
          : "")
      : below
        ? "<small>Below these levels</small>" +
          '<span class="decide-level-model">' +
          decideModelLabel(below) +
          " <small>" +
          esc(decideScoreText(below.score, evaluation)) +
          (below.tasks
            ? " · ≈ " +
              esc(decideCountRange(below.tasks)) +
              " " +
              decideNoun().many
            : "") +
          "</small></span>"
        : "<small>No model at this level</small>") +
    "</span>"
  );
}
function decideRow(
  row: DecidePlanRow,
  index: number,
  pick: DecideOption | undefined,
  evaluation: string,
  priority: string,
  maxTasks: Record<string, number>,
) {
  const name = row.plan.name;
  const open = decideExpanded === name;
  const shown = row.levels[priority] ?? row.best;
  const features = data.planInclusions[name];
  const kind =
    shown.open === true ? '<span class="tag tag-open">Open weights</span>' : "";
  const picked = Boolean(pick && pick.plan === row.plan);
  const detail = open
    ? '<div class="decide-detail">' +
      decideRunList(row, evaluation) +
      "<dl>" +
      "<div><dt>Models</dt><dd>" +
      esc(row.plan.models || "See provider") +
      "</dd></div>" +
      "<div><dt>Usage evidence</dt><dd>" +
      (shown.row
        ? decideEvidenceLabel(shown) +
          (shown.row.method ? " · " + esc(shown.row.method) : "")
        : "No allowance estimate") +
      "</dd></div>" +
      (features?.limits?.summary
        ? "<div><dt>Limits</dt><dd>" +
          esc(features.limits.summary) +
          "</dd></div>"
        : "") +
      (shown.apiCost
        ? "<div><dt>Same " +
          decideNoun().one +
          " on the API</dt><dd>" +
          esc(taskCostMoney(shown.apiCost)) +
          " per " +
          decideNoun().one +
          " at list prices on " +
          decideModelLabel(shown) +
          "</dd></div>"
        : "") +
      "</dl>" +
      '<p class="decide-detail-actions">' +
      link(row.plan.src, "Provider pricing page") +
      ' <button type="button" class="text-button" data-decide-add="' +
      esc(name) +
      '">' +
      (isComparedPlan(name) ? "In your comparison" : "Add to comparison") +
      "</button></p></div>"
    : "";
  return (
    '<article class="decide-row' +
    (picked ? " is-pick" : "") +
    '" role="listitem" data-plan="' +
    esc(name) +
    '">' +
    '<button type="button" class="decide-row-main" aria-expanded="' +
    open +
    '">' +
    '<span class="decide-rank">' +
    (index + 1) +
    "</span>" +
    '<span class="decide-plan">' +
    providerMark(name) +
    "<span><b>" +
    esc(name) +
    '</b><small class="decide-fee">' +
    esc(planPrice(row.plan)) +
    "</small></span>" +
    (picked ? '<span class="tag tag-pick">The pick</span>' : "") +
    kind +
    "</span>" +
    decideLevels
      .map(([level, label]) =>
        decideLevelCell(
          row,
          level,
          label,
          level === priority,
          evaluation,
          maxTasks[level],
        ),
      )
      .join("") +
    '<svg class="decide-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>' +
    "</button>" +
    detail +
    "</article>"
  );
}

function renderDecideOpen(
  budget: number,
  evaluation: string,
  pick: DecideOption | undefined,
  inBudget: DecideOption[],
) {
  const section = $("decideOpen");
  const apiRuns = decideOpenApiRuns(evaluation);
  const openOptions = inBudget.filter((o) => o.open === true && o.tasks);
  const openPlan = openOptions.length
    ? decideBest(openOptions, decideTop(openOptions), "balanced")
    : undefined;
  const closedOptions = inBudget.filter((o) => o.open !== true && o.tasks);
  const closedPick =
    pick?.tasks && pick.open !== true
      ? pick
      : closedOptions.length
        ? decideBest(closedOptions, decideTop(closedOptions), "balanced")
        : undefined;
  const apiOpen = apiRuns[0];
  section.hidden = !closedPick || (!apiOpen && !openPlan);
  if (section.hidden || !closedPick?.tasks) return;
  type Bar = {
    label: string;
    sub: string;
    tasks: number;
    score: number;
    tone: string;
    multiple: string;
  };
  const bars: Bar[] = [
    {
      label: closedPick.plan.name + " subscription",
      sub: decideModelLabel(closedPick),
      tasks: closedPick.tasks[0],
      score: closedPick.score,
      tone: "sub",
      multiple: decideMultipleText(closedPick.multiple),
    },
  ];
  if (closedPick.apiCost)
    bars.push({
      label: "The same model, paid per token",
      sub: esc(moneyRounded(budget)) + " of API credit",
      tasks: budget / closedPick.apiCost,
      score: closedPick.score,
      tone: "api",
      multiple: "1×",
    });
  if (openPlan?.tasks)
    bars.push({
      label: openPlan.plan.name + " subscription",
      sub: decideModelLabel(openPlan) + " · open weights",
      tasks: openPlan.tasks[0],
      score: openPlan.score,
      tone: "open-sub",
      multiple: decideMultipleText(openPlan.multiple),
    });
  if (apiOpen)
    bars.push({
      label: apiOpen.model + ", paid per token",
      sub:
        "Best open-weight score · " +
        esc(moneyRounded(budget)) +
        " of API credit in a tool such as OpenCode",
      tasks: budget / apiOpen.cost,
      score: apiOpen.score,
      tone: "open-api",
      multiple: "1×",
    });
  const max = Math.max(...bars.map((b) => b.tasks));
  $("decideOpenChart").innerHTML =
    '<p class="open-chart-title">' +
    decideNoun().Long +
    " " +
    esc(moneyRounded(budget)) +
    " covers in a month</p>" +
    bars
      .map(
        (bar) =>
          '<div class="open-bar tone-' +
          bar.tone +
          '"><p><b>' +
          esc(bar.label) +
          "</b><small>" +
          bar.sub +
          '</small></p><div class="open-track" style="--share:' +
          Math.max(0.004, bar.tasks / max).toFixed(4) +
          '"><i></i><span>≈ ' +
          esc(decideCount(bar.tasks)) +
          " " +
          decideNoun().many +
          '</span></div><p class="open-meta"><span>Score ' +
          esc(decideScoreText(bar.score, evaluation)) +
          "</span><span>" +
          esc(bar.multiple) +
          " the money</span></p></div>",
      )
      .join("");
  const reference = apiOpen
    ? {
        tasks: budget / apiOpen.cost,
        score: apiOpen.score,
        name: apiOpen.model + " through an API",
      }
    : openPlan?.tasks
      ? {
          tasks: openPlan.tasks[0],
          score: openPlan.score,
          name: openPlan.plan.name,
        }
      : null;
  if (!reference) return;
  const workRatio = closedPick.tasks[0] / reference.tasks;
  const points = closedPick.score - reference.score;
  const times = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  const headline =
    workRatio >= 1 && points >= 0
      ? "No. At this budget the open route costs more per " +
        decideNoun().one +
        " and scores lower."
      : workRatio >= 1
        ? "Not at this budget. The open model scores higher here, but covers far less work."
        : points >= 0
          ? "For volume, yes. For capability, no."
          : "Yes. At this budget the open route is ahead on both counts.";
  $("decideOpenVerdict").innerHTML =
    '<p class="open-headline">' +
    esc(headline) +
    "</p><p>" +
    esc(closedPick.plan.name) +
    " covers about <b>" +
    esc(times(Math.max(workRatio, 1 / workRatio))) +
    "× " +
    (workRatio >= 1 ? "more" : "less") +
    "</b> work than " +
    esc(reference.name) +
    " for the same " +
    esc(moneyRounded(budget)) +
    ", and scores <b>" +
    esc(Math.abs(points).toFixed(1).replace(/\.0$/, "")) +
    " points " +
    (points >= 0 ? "higher" : "lower") +
    "</b>.</p>" +
    "<details><summary>Why</summary><p>The reason is subsidy. Frontier labs sell subscription usage far below their own API prices" +
    (closedPick.multiple
      ? ": this plan includes about " +
        esc(decideMultipleText(closedPick.multiple)) +
        " its fee in usage"
      : "") +
    ". Open-weight models are cheap per token, but pay-per-token access gives you exactly what you pay for" +
    (openPlan?.multiple
      ? ", and the best open-weight plan here, " +
        esc(openPlan.plan.name) +
        ", includes about " +
        esc(decideMultipleText(openPlan.multiple)) +
        " its fee"
      : "") +
    ".</p>" +
    "<p>Open models still make sense when you need to run the model yourself, keep data on your own hardware, or avoid a single vendor. They are not the cheaper way to get the same work done.</p>" +
    '<p class="decide-note">Open-weight status checked ' +
    esc(data.openWeights.checked) +
    ". Pay-per-token bars use the " +
    (decideWorkUnit() === "turns"
      ? "API cost of an average T3 Code turn on that model"
      : "measured API cost of a benchmark task") +
    " at the provider’s list prices.</p></details>";
}

let decideShowAll = false;
const decidePreview = 12;
function decideState() {
  const budget = decideBudgetValue();
  const evaluation = $("decideBenchmark").value;
  const priority = decidePriority();
  const plans = [...decideOptions(evaluation).values()].filter(
    (options) => options.length && options[0].plan.price <= budget,
  );
  const options = plans.flatMap(decideLikely);
  const top = decideTop(options);
  decideWeak = decideGuard(options, evaluation, budget);
  const pick = options.length ? decideBest(options, top, priority) : undefined;
  return {
    budget,
    evaluation,
    priority,
    plans,
    options,
    top,
    pick,
    weak: decideWeak,
  };
}
function renderDecide() {
  if (deferWhileHidden("decide", renderDecide)) return;
  const { budget, evaluation, priority, plans, options, top, pick } =
    decideState();
  const sort = $("decideSort").value;
  const kind = $("decideKind").value;
  for (const chip of document.querySelectorAll<HTMLButtonElement>(
    ".budget-chips [data-budget]",
  ))
    chip.setAttribute(
      "aria-pressed",
      String(Number(chip.dataset.budget) === budget),
    );
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-priority]",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.priority === priority),
    );
  const everything = [...decideOptions(evaluation).values()].flat();
  const ceiling = Math.max(1, ...everything.map((o) => o.score));
  // One row per plan, compared at the same three capability levels.
  const rows = plans.map((planOptions) => decidePlanRow(planOptions, top));
  const lead = pick?.tasks?.[0];
  renderDecidePick(
    pick,
    budget,
    evaluation,
    ceiling,
    priority,
    priority === "capable" && options.length
      ? decideBest(options, top, "balanced")
      : undefined,
    lead
      ? rows
          .filter((row) => row.plan !== pick.plan)
          .map((row) => row.levels[priority])
          .filter(
            (o): o is DecideOption =>
              Boolean(o?.tasks) && decideWork(o as DecideOption) >= lead * 0.85,
          )
          .sort((a, b) => decideWork(b) - decideWork(a))
          .slice(0, 2)
      : [],
  );
  renderDecideTradeoffs(options, pick, evaluation, priority);
  const turns = decideWorkUnit() === "turns";
  $("decideUnitTerm").textContent = "Cost per " + decideNoun().one;
  $("decideUnitLead").textContent = turns
    ? "The monthly fee divided by the coding turns the included usage covers."
    : "The monthly fee divided by the benchmark tasks the included usage could attempt.";
  $("decideUnitHow").textContent = turns
    ? "A turn is one request and everything the agent does to answer it, priced at the average size T3 Code users ran on that model and reasoning level in the latest week. Its cost mostly follows how much context the session carries, so turns do not compare one tool with another. Switch “Work measured in” to benchmark tasks for that."
    : "A task is the same piece of work for every model, which is why plans are ranked on it. It counts attempts, not successes, and runs in a benchmark harness, not the provider’s own agent, so everyday token use can differ. Switch “Work measured in” to coding turns to see how many prompts a typical user gets.";
  const unitSort = $("decideSort").querySelector('option[value="unit"]');
  if (unitSort) unitSort.textContent = "Lowest cost per " + decideNoun().one;
  $("decideScoreLead").textContent =
    evaluation === "overall"
      ? "How capable the model is, out of 100. Higher means it handles harder work with fewer corrections."
      : "The plan’s result on the benchmark chosen above. Higher means it handles harder work with fewer corrections.";
  $("decideScoreHow").textContent =
    evaluation === "overall"
      ? "It averages three public benchmarks, each counted as a share of the best score any indexed model reaches: FrontierCode for repository coding, Terminal-Bench for command line work and the AA Intelligence Index for general reasoning. Choose a single benchmark above to see whether the ranking holds."
      : "Change the benchmark to see whether the ranking holds.";
  const ranked = decideRank(
    rows.filter(
      (row) =>
        !kind || (row.levels[priority] ?? row.best).open === (kind === "open"),
    ),
    sort,
    priority,
  );
  const shown = decideShowAll ? ranked : ranked.slice(0, decidePreview);
  const maxTasks = Object.fromEntries(
    decideLevels.map(([level]) => [
      level,
      Math.max(1, ...ranked.map((row) => row.levels[level]?.tasks?.[0] ?? 0)),
    ]),
  );
  $("decideList").innerHTML = ranked.length
    ? '<div class="decide-row decide-row-head" aria-hidden="true"><span></span><span>Plan</span>' +
      decideLevels
        .map(
          ([level, label, hint]) =>
            '<span class="decide-level' +
            (level === priority ? " is-active" : "") +
            '"><b>' +
            label +
            "</b><small>" +
            hint +
            "</small></span>",
        )
        .join("") +
      "<span></span></div>" +
      shown
        .map((row, i) =>
          decideRow(row, i, pick, evaluation, priority, maxTasks),
        )
        .join("")
    : '<p class="empty">No plans match. Raise the budget or show all plans.</p>';
  const more = $("decideMore");
  more.hidden = ranked.length <= decidePreview;
  more.textContent = decideShowAll
    ? "Show the top " + decidePreview
    : "Show all " + ranked.length + " plans";
  more.setAttribute("aria-expanded", String(decideShowAll));
  const affordable = data.catalog.filter(
    (plan) => plan.billingUnit !== "seat" && plan.price <= budget,
  );
  const scored = new Set(plans.map((o) => o[0].plan.name));
  const unscored = affordable.filter((plan) => !scored.has(plan.name));
  $("decideListNote").textContent =
    plans.length +
    " of " +
    affordable.length +
    " plans up to " +
    moneyRounded(budget) +
    " have " +
    (evaluation === "overall"
      ? "an overall score"
      : "a " + decideEvaluationNames[evaluation] + " score") +
    ". Open a row for every model on the plan." +
    (evaluation === "terminal"
      ? " Only runs in the shared mini-swe-agent harness count here, so every model is scored the same way."
      : "");
  $("decideUnknown").innerHTML = unscored.length
    ? "<details><summary>" +
      unscored.length +
      (unscored.length === 1 ? " plan has" : " plans have") +
      " no score on this benchmark yet</summary><p>" +
      unscored.map((plan) => esc(plan.name)).join(", ") +
      ".</p></details>"
    : "";
  renderDecideOpen(budget, evaluation, pick, options);
}

for (const chip of document.querySelectorAll<HTMLButtonElement>(
  ".budget-chips [data-budget]",
))
  chip.addEventListener("click", () => {
    $("decideBudget").value = chip.dataset.budget ?? "200";
    renderDecide();
  });
$("decideBudget").addEventListener("input", renderDecide);
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-priority]",
))
  button.addEventListener("click", () => {
    $("decidePriority").value = button.dataset.priority ?? "balanced";
    renderDecide();
  });
$("decideMore").addEventListener("click", () => {
  decideShowAll = !decideShowAll;
  renderDecide();
});
for (const id of [
  "decideBenchmark",
  "decideWork",
  "decideSort",
  "decideKind",
] as const)
  $(id).addEventListener("change", renderDecide);
$("decide").addEventListener("click", (event) => {
  const target = eventElement(event);
  const add = target?.closest<HTMLElement>("[data-decide-add]");
  if (add) {
    toggleComparedPlan(add.dataset.decideAdd ?? "");
    renderDecide();
    return;
  }
  if (target?.closest("[data-decide-compare]")) {
    const { plans, top, priority, pick } = decideState();
    const names = decideRank(
      plans.map((options) => decidePlanRow(options, top)),
      "value",
      priority,
    ).map((row) => row.plan.name);
    const chosen = distinct([pick?.plan.name, ...names].filter(present)).slice(
      0,
      4,
    );
    if (chosen.length) setComparedPlans(chosen);
    openGuideRoute("compare");
    return;
  }
  const row = target?.closest<HTMLElement>(".decide-row-main");
  if (row) {
    const name = row.closest<HTMLElement>("[data-plan]")?.dataset.plan ?? "";
    decideExpanded = decideExpanded === name ? "" : name;
    renderDecide();
    document
      .querySelector<HTMLElement>(
        '.decide-row[data-plan="' + CSS.escape(name) + '"] .decide-row-main',
      )
      ?.focus();
  }
});
